/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Project-owned crab anatomy and gait adapter over Three.js and IK-threejs.
 * FABRIK itself is supplied by @upf-gti/ikthree; this module owns only the
 * species anatomy, contact policy, gait phase and target selection.
 */

import * as THREE from 'three';
import { CRAB_GAIT_CONFIG, getCrabLegSwingFraction } from '../simulation/crabGait';
// @ts-ignore Vendored upstream solver is JavaScript; its runtime API is covered by project types.
import { FABRIKSolver } from '../../vendor/ikthree/js/IKSolver.js';
import { createIKSolver } from './IKSolverFactory';
import type { IKChainSolver } from './IKSolverFactory';
import {
  validateBrachyuranWalkingLegOntology,
  type CanonicalBrachyuranPodomereId,
  type SkeletalAnatomyDefinition,
} from './Anatomy';
import type { MicroFaunaEntity } from '../types';
import type { MicroFaunaSimulation } from '../simulation/microFauna';
import { getSandBedHeight } from '../simulation/microFauna';
import { isCrabWalkableSurfaceHit } from './TerrainContact';
import type { TerrainContactIndex } from './TerrainContact';

/** Published maximum TC ROM; retained as a reference, not imposed as the active gait envelope. */
export const CRAB_TC_ROM_RAD = 123 * Math.PI / 180;
export const CRAB_DISTAL_REACH_FRACTION = 0.88;

export const CRAB_HINGE_LIMITS = {
  // Mechanical joint ROM from Vidal-Gadea et al. (2008), Table 3.
  // The total widths are anatomical limits, not gait-cycle target amplitudes.
  basiischium: [-0.12, 138 * Math.PI / 180 - 0.12],
  merus: [-0.20, 26 * Math.PI / 180 - 0.20],
  carpus: [-0.35, 123 * Math.PI / 180 - 0.35],
  propodus: [-0.24, 79 * Math.PI / 180 - 0.24],
  dactylus: [-0.18, 151 * Math.PI / 180 - 0.18],
} as const;

export const CRAB_IK_OPERATIONAL_LIMITS = {
  // Use the full measured CB envelope in the foot-placement solve. The former
  // ±0.12 rad gait clamp effectively locked the proximal femur and made many
  // valid world-space footholds unreachable; continuity regularisation keeps
  // ordinary gait motion near the captured pose without falsifying joint ROM.
  basiischium: [...CRAB_HINGE_LIMITS.basiischium],
  merus: [-0.20, 0.20],
  carpus: [...CRAB_HINGE_LIMITS.carpus],
  propodus: [...CRAB_HINGE_LIMITS.propodus],
  dactylus: [...CRAB_HINGE_LIMITS.dactylus],
} as const;

export type CrabHingeJoint = keyof typeof CRAB_HINGE_LIMITS;

/** Joint axes are authored in each joint's canonical bind-local frame. */
export function getCrabHingeConstraint(joint: CrabHingeJoint, _side: -1 | 1, operational = false): Record<string, unknown> {
  const [minimum, maximum] = operational ? CRAB_IK_OPERATIONAL_LIMITS[joint] : CRAB_HINGE_LIMITS[joint];
  const isHorizontalPlane = joint === 'merus' || joint === 'propodus';
  // IK-threejs measures hinge angles from its canonical _swingRight vector,
  // not from zero rotation. With +Z as the bind bone direction, -X makes the
  // vertical-plane neutral angle 0; [0, -1, 0] (side = +1) makes the
  // horizontal-plane neutral angle π/2, and [0, +1, 0] (side = -1) makes it
  // 3π/2. Express the authored limits as excursions from those poses.
  const axis: [number, number, number] = isHorizontalPlane
    ? [0, -_side, 0]
    : [-1, 0, 0];
  // A hinge axis is an axial vector: reflecting the limb across the sagittal
  // plane reverses its Y component. With axis = [0, -_side, 0], the
  // corresponding bind-pose neutral swing coordinate is π/2 on side +1 and
  // 3π/2 on side -1, preserving the same mirrored rest pose.
  const neutralAngle = isHorizontalPlane
    ? (_side > 0 ? Math.PI * 0.5 : Math.PI * 1.5)
    : 0;
  const rawMin = neutralAngle + minimum;
  const rawMax = neutralAngle + maximum;
  // IK-threejs expects hinge angles in [0, 2π). A vertical-plane range
  // straddling its zero-angle bind pose must therefore be represented as a
  // wrapped interval (e.g. 5.933.. -> 1.25), not [-0.35, 1.25]. The negative
  // lower bound silently selects the wrong branch and can flip a distal joint
  // across its entire permitted range between adjacent frames.
  const min = rawMin < 0 ? rawMin + Math.PI * 2 : rawMin;
  const max = rawMax < 0 ? rawMax + Math.PI * 2 : rawMax;
  return {
    type: FABRIKSolver.JOINTTYPES.HINGE,
    axis,
    min,
    max,
    twist: [-0.04, 0.04],
  };
}

/** Two-DOF thorax-coxa joint: bounded polar excursion in the authored bind frame. */
export function getCrabCoxaConstraint(): Record<string, unknown> {
  return {
    type: FABRIKSolver.JOINTTYPES.BALLSOCKET,
    // +Z is the bind-pose bone direction in IK-threejs' canonical frame.
    // A narrow polar cone permits limited socket excursion; azimuth remains free.
    axis: [0, 0, 1],
    polar: [0, 0.34],
    twist: [-0.04, 0.04],
  };
}


/**
 * Compact presentation adjustment relative to the Carcinus-like reference.
 * The underlying six-podomere ratios remain unchanged; the complete walking
 * appendage is shortened uniformly so the carapace reads as the dominant mass.
 * This is a model-scale tuning factor, not a claim that real crabs share one
 * absolute leg/body ratio.
 */
export const CRAB_LEG_LENGTH_SCALE = 0.92;

/**
 * Per-pair yaw fan for the Carcinus-like four-pair walking-leg array.
 * Positive pair indices progress from posterior to anterior in the authored
 * body frame. The sign is chosen so each limb's lateral axis points away from
 * the longitudinal midline rather than converging toward it.
 */
export const CRAB_RADIAL_FAN_ANGLE_PER_PAIR = 0.26;

export const CRAB_REST_ANGLES = { coxa: 1.78, merus: 1.82, carpus: 0.78, dactylus: 0.55 } as const;

/** Stable per-animal/per-limb variation: organic, reproducible, and allocation-free at runtime. */
function crabLegVariation(entityId: string, side: number, pairIndex: number, channel: string): number {
  let hash = 2166136261;
  const key = `${entityId}:${side}:${pairIndex}:${channel}`;
  for (let i = 0; i < key.length; i++) {
    hash ^= key.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  // Avalanche the FNV result. Without this finalizer, adjacent pair indices
  // alter only the low-order suffix of the string and produce highly
  // correlated values; same-side legs consequently receive almost identical
  // phase offsets despite appearing to have per-leg variation.
  hash ^= hash >>> 16;
  hash = Math.imul(hash, 0x7feb352d);
  hash ^= hash >>> 15;
  hash = Math.imul(hash, 0x846ca68b);
  hash ^= hash >>> 16;
  return (hash >>> 0) / 0xffffffff;
}

function wrapUnitPhase(value: number): number {
  return ((value % 1) + 1) % 1;
}

export interface CrabLegGaitProfile {
  phaseOffset: number;
  strideScale: number;
  swingScale: number;
  swingFraction: number;
}

/**
 * Smooth, monotonic time-warp for a cautious swing: the foot advances unevenly
 * through the arc, with a subtle hesitation before touchdown, while preserving
 * exact lift-off and landing endpoints.
 */
/**
 * Required amplitude for a sine-shaped swing arc to clear sampled terrain.
 * Samples are interior path points; start and touchdown remain exact anchors.
 */
export function computeObstacleAwareSwingClearance(
  startY: number,
  endY: number,
  samples: ReadonlyArray<{ progress: number; pathProgress?: number; surfaceY: number }>,
  baseClearance: number,
  margin = 0.07
): number {
  let clearance = Math.max(0, baseClearance);
  for (const sample of samples) {
    const t = THREE.MathUtils.clamp(sample.progress, 0, 1);
    const arc = Math.pow(Math.sin(t * Math.PI), 0.85);
    if (arc < 1e-4 || !Number.isFinite(sample.surfaceY)) continue;
    const pathProgress = THREE.MathUtils.clamp(sample.pathProgress ?? t, 0, 1);
    const baseline = THREE.MathUtils.lerp(startY, endY, pathProgress);
    clearance = Math.max(clearance, (sample.surfaceY + margin - baseline) / arc);
  }
  return clearance;
}

export function getCautiousSwingProgress(progress: number): number {
  const t = THREE.MathUtils.clamp(progress, 0, 1);
  const hesitation = 0.024 * Math.sin(t * Math.PI * 2) * Math.sin(t * Math.PI) ** 2;
  const u = THREE.MathUtils.clamp(t + hesitation, 0, 1);
  return u * u * u * (u * (u * 6 - 15) + 10);
}

/** Stable gait staggering and restrained limb-to-limb variation. */
export function getCrabLegGaitProfile(
  entityId: string,
  side: -1 | 1,
  pairIndex: number,
  isHermit: boolean,
  baseSwingFraction: number
): CrabLegGaitProfile {
  const phaseVariation = crabLegVariation(entityId, side, pairIndex, 'phase');
  const strideVariation = crabLegVariation(entityId, side, pairIndex, 'stride');
  const swingVariation = crabLegVariation(entityId, side, pairIndex, 'swing');
  // Brachyuran sideways walking uses an alternating tetrapod pattern:
  // left P2/P4 + right P3/P5 form one support group; the opposing legs
  // form the other. Hermit crabs retain a distinct diagonal progression.
  const brachyuranGroup = ((pairIndex % 2) === (side > 0 ? 1 : 0)) ? 0 : 0.5;
  const pairProgression = pairIndex * 0.22;
  // Hermit crabs use a diagonal three-pair progression; offset both sides
  // away from the brachyuran tetrapod phase classes.
  const hermitContralateralOffset = side > 0 ? 0.75 : 0.25;
  const basePhase = isHermit ? pairProgression + hermitContralateralOffset : brachyuranGroup;
  // Preserve the alternating tetrapod support classes without cloning the
  // trajectories of limbs that share a class. Brachyuran phase dispersion is
  // intentionally wider than hermit progression; it is a deterministic
  // model of individual timing differences, not a measured universal range.
  const phaseJitter = isHermit
    ? (phaseVariation - 0.5) * 0.10
    : (() => {
        // Four deterministic phase slots within each brachyuran support
        // class prevent ipsilateral P2/P4 or P3/P5 pairs from collapsing to
        // one oscillator. A per-animal rotation/reflection changes the order
        // without changing the alternating support classes.
        const groupSlot = Math.floor(pairIndex / 2) + (side > 0 ? 2 : 0);
        const phaseRotation = Math.floor(crabLegVariation(entityId, 0, 0, 'phase-order') * 4);
        const phaseDirection = crabLegVariation(entityId, 0, 0, 'phase-direction') < 0.5 ? -1 : 1;
        const slot = (groupSlot + phaseRotation) % 4;
        const withinGroupOffset = (slot - 1.5) * 0.065 * phaseDirection;
        const microJitter = (phaseVariation - 0.5) * 0.02;
        return withinGroupOffset + microJitter;
      })();
  const strideScale = 0.94 + strideVariation * 0.12;
  return {
    phaseOffset: wrapUnitPhase(basePhase + phaseJitter),
    strideScale,
    swingScale: 0.84 + swingVariation * 0.32,
    // A limb with a longer step spends proportionally less of the cycle
    // swinging, so stance travel remains exactly matched to its stride length.
    swingFraction: getCrabLegSwingFraction(baseSwingFraction, strideScale),
  };
}

const VIDAL_GADEA_2008_TABLE3 = 'https://doi.org/10.1016/j.asd.2007.06.002 (Table 3, Carcinus maenas)';
const DEWELL_BELANGER_2008 = 'https://doi.org/10.1007/s00359-008-0374-7';

export const CRAB_PODOMERE_LENGTHS: Readonly<Record<CanonicalBrachyuranPodomereId, number>> = {
  coxa: 0.14,
  basiischium: 0.11,
  merus: 0.32,
  carpus: 0.09,
  propodus: 0.23,
  dactylus: 0.26,
} as const;

export const CRAB_TOTAL_LEG_LENGTH =
  CRAB_PODOMERE_LENGTHS.coxa +
  CRAB_PODOMERE_LENGTHS.basiischium +
  CRAB_PODOMERE_LENGTHS.merus +
  CRAB_PODOMERE_LENGTHS.carpus +
  CRAB_PODOMERE_LENGTHS.propodus +
  CRAB_PODOMERE_LENGTHS.dactylus;

export function getCrabPodomereLength(id: CanonicalBrachyuranPodomereId): number {
  return CRAB_PODOMERE_LENGTHS[id];
}

const HORIZONTAL_FRAME = (frameId: string) => ({
  frameId,
  handedness: 'right_handed' as const,
  longitudinalAxis: [0, 0, 1] as const,
  normalAxis: [0, 1, 0] as const,
});

const VERTICAL_FRAME = (frameId: string) => ({
  frameId,
  handedness: 'right_handed' as const,
  longitudinalAxis: [0, 0, 1] as const,
  normalAxis: [-1, 0, 0] as const,
});

export const CRAB_WALKING_LEG_ANATOMY: SkeletalAnatomyDefinition = {
  id: 'brachyuran-six-podomere-walking-leg-v2',
  species: 'shore_crab|hermit_crab',
  appendageClass: 'walking_pereopod',
  rootJointId: 'coxa',
  joints: [
    { id: 'coxa', parentId: null, segmentLength: 0, kind: 'ball_socket', axis: [0, 0, 1], angularLimits: [-0.34, 0.34] },
    { id: 'basiischium', parentId: 'coxa', segmentLength: CRAB_PODOMERE_LENGTHS.coxa, kind: 'hinge', axis: [-1, 0, 0], angularLimits: [...CRAB_HINGE_LIMITS.basiischium] },
    { id: 'merus', parentId: 'basiischium', segmentLength: CRAB_PODOMERE_LENGTHS.basiischium, kind: 'hinge', axis: [0, 1, 0], angularLimits: [...CRAB_HINGE_LIMITS.merus] },
    { id: 'carpus', parentId: 'merus', segmentLength: CRAB_PODOMERE_LENGTHS.merus, kind: 'hinge', axis: [-1, 0, 0], angularLimits: [...CRAB_HINGE_LIMITS.carpus] },
    { id: 'propodus', parentId: 'carpus', segmentLength: CRAB_PODOMERE_LENGTHS.carpus, kind: 'hinge', axis: [0, 1, 0], angularLimits: [...CRAB_HINGE_LIMITS.propodus] },
    { id: 'dactylus', parentId: 'propodus', segmentLength: CRAB_PODOMERE_LENGTHS.propodus, kind: 'hinge', axis: [-1, 0, 0], angularLimits: [...CRAB_HINGE_LIMITS.dactylus] },
    { id: 'foot_tip', parentId: 'dactylus', segmentLength: CRAB_PODOMERE_LENGTHS.dactylus, kind: 'fixed' },
  ],
  podomeres: [
    {
      id: 'coxa',
      segmentLength: CRAB_PODOMERE_LENGTHS.coxa,
      proximalJointId: 'coxa',
      distalJointId: 'basiischium',
      localFrame: VERTICAL_FRAME('crab.podomere.coxa'),
      bindPoseAngleRad: CRAB_REST_ANGLES.coxa,
    },
    {
      id: 'basiischium',
      segmentLength: CRAB_PODOMERE_LENGTHS.basiischium,
      proximalJointId: 'basiischium',
      distalJointId: 'merus',
      localFrame: VERTICAL_FRAME('crab.podomere.basiischium'),
      bindPoseAngleRad: CRAB_REST_ANGLES.coxa,
    },
    {
      id: 'merus',
      segmentLength: CRAB_PODOMERE_LENGTHS.merus,
      proximalJointId: 'merus',
      distalJointId: 'carpus',
      localFrame: HORIZONTAL_FRAME('crab.podomere.merus'),
      bindPoseAngleRad: CRAB_REST_ANGLES.merus,
    },
    {
      id: 'carpus',
      segmentLength: CRAB_PODOMERE_LENGTHS.carpus,
      proximalJointId: 'carpus',
      distalJointId: 'propodus',
      localFrame: VERTICAL_FRAME('crab.podomere.carpus'),
      bindPoseAngleRad: CRAB_REST_ANGLES.carpus,
    },
    {
      id: 'propodus',
      segmentLength: CRAB_PODOMERE_LENGTHS.propodus,
      proximalJointId: 'propodus',
      distalJointId: 'dactylus',
      localFrame: HORIZONTAL_FRAME('crab.podomere.propodus'),
      bindPoseAngleRad: CRAB_REST_ANGLES.carpus,
    },
    {
      id: 'dactylus',
      segmentLength: CRAB_PODOMERE_LENGTHS.dactylus,
      proximalJointId: 'dactylus',
      distalJointId: 'foot_tip',
      localFrame: VERTICAL_FRAME('crab.podomere.dactylus'),
      bindPoseAngleRad: CRAB_REST_ANGLES.dactylus,
    },
  ],
  articulations: [
    {
      id: 'TC',
      proximalPodomereId: null,
      distalPodomereId: 'coxa',
      jointId: 'coxa',
      jointType: 'ball_socket',
      plane: 'horizontal',
      degreesOfFreedom: 2,
      axis: [0, 0, 1],
      localFrame: HORIZONTAL_FRAME('crab.joint.TC'),
      bindPoseNeutralRad: 0,
      limits: [-0.34, 0.34],
      measuredRom: {
        totalRomRad: CRAB_TC_ROM_RAD,
        uncertaintyRad: 24 * Math.PI / 180,
        endpointAllocationStatus: 'heuristic_provisional',
        evidenceClass: 'direct_measurement',
        sourceLocator: VIDAL_GADEA_2008_TABLE3,
      },
      muscleActuation: {
        status: 'evidenced_active',
        sourceLocator: DEWELL_BELANGER_2008,
        note: 'Included in the five joints reported as contributing to walking output; solver polar bound is narrower than total anatomical ROM.',
      },
      gaitRole: {
        role: 'mixed_context_dependent',
        sourceLocator: DEWELL_BELANGER_2008,
        note: 'Motor/strut contribution varies with leading/trailing walking role and context.',
      },
      solverParticipation: {
        participatingInProductionIK: true,
        solverKind: 'dls',
        coordinateParameterization: 'tangent_plane_disk_2d',
        operationalLimitsRad: [-0.34, 0.34],
        note: 'Solved as nonsingular 2D tangent-plane coordinates bounded to polar radius <= 0.34 rad.',
      },
    },
    {
      id: 'CB',
      proximalPodomereId: 'coxa',
      distalPodomereId: 'basiischium',
      jointId: 'basiischium',
      jointType: 'hinge',
      plane: 'vertical',
      degreesOfFreedom: 1,
      axis: [-1, 0, 0],
      localFrame: VERTICAL_FRAME('crab.joint.CB'),
      bindPoseNeutralRad: 0,
      limits: [...CRAB_HINGE_LIMITS.basiischium],
      measuredRom: {
        totalRomRad: 138 * Math.PI / 180,
        uncertaintyRad: 15 * Math.PI / 180,
        endpointAllocationStatus: 'heuristic_provisional',
        evidenceClass: 'direct_measurement',
        sourceLocator: VIDAL_GADEA_2008_TABLE3,
      },
      muscleActuation: {
        status: 'evidenced_active',
        sourceLocator: DEWELL_BELANGER_2008,
        note: 'Elevation/depression hinge included in the five joints contributing to walking output.',
      },
      gaitRole: {
        role: 'mixed_context_dependent',
        sourceLocator: DEWELL_BELANGER_2008,
        note: 'Contributes to limb lift/lowering and postural support during sideways walking.',
      },
      solverParticipation: {
        participatingInProductionIK: true,
        solverKind: 'dls',
        coordinateParameterization: 'hinge_angle_1d',
        operationalLimitsRad: [...CRAB_IK_OPERATIONAL_LIMITS.basiischium],
        note: 'Active 1D hinge in seven-frame CrabDlsIKSolver using full configured CB interval.',
      },
    },
    {
      id: 'BM',
      proximalPodomereId: 'basiischium',
      distalPodomereId: 'merus',
      jointId: 'merus',
      jointType: 'hinge',
      plane: 'horizontal',
      degreesOfFreedom: 1,
      axis: [0, 1, 0],
      localFrame: HORIZONTAL_FRAME('crab.joint.BM'),
      bindPoseNeutralRad: 0,
      limits: [...CRAB_HINGE_LIMITS.merus],
      measuredRom: {
        totalRomRad: 26 * Math.PI / 180,
        uncertaintyRad: 6 * Math.PI / 180,
        endpointAllocationStatus: 'heuristic_provisional',
        evidenceClass: 'direct_measurement',
        sourceLocator: VIDAL_GADEA_2008_TABLE3,
      },
      muscleActuation: {
        status: 'unresolved',
        sourceLocator: VIDAL_GADEA_2008_TABLE3,
        note: 'Anatomically present and contributes to resting stance posture; absent from Dewell & Belanger (2008) five-joint walking-output account and representative dynamic traces. Cyclic actuation is unresolved, not proven absent.',
      },
      gaitRole: {
        role: 'posture_orientation_hypothesis',
        sourceLocator: VIDAL_GADEA_2008_TABLE3,
        note: 'Treated as a posture/orientation hypothesis pending time-resolved neuromuscular evidence; never inferred from solver participation.',
      },
      solverParticipation: {
        participatingInProductionIK: true,
        solverKind: 'dls',
        coordinateParameterization: 'hinge_angle_1d',
        operationalLimitsRad: [...CRAB_IK_OPERATIONAL_LIMITS.merus],
        note: 'Engineering participation bounded to [-0.20, 0.20] rad; does not establish cyclic biological actuation.',
      },
    },
    {
      id: 'MC',
      proximalPodomereId: 'merus',
      distalPodomereId: 'carpus',
      jointId: 'carpus',
      jointType: 'hinge',
      plane: 'vertical',
      degreesOfFreedom: 1,
      axis: [-1, 0, 0],
      localFrame: VERTICAL_FRAME('crab.joint.MC'),
      bindPoseNeutralRad: 0,
      limits: [...CRAB_HINGE_LIMITS.carpus],
      measuredRom: {
        totalRomRad: 123 * Math.PI / 180,
        uncertaintyRad: 22 * Math.PI / 180,
        endpointAllocationStatus: 'heuristic_provisional',
        evidenceClass: 'direct_measurement',
        sourceLocator: VIDAL_GADEA_2008_TABLE3,
      },
      muscleActuation: {
        status: 'evidenced_active',
        sourceLocator: DEWELL_BELANGER_2008,
        note: 'Primary flexion/extension hinge in the five-joint walking-output account.',
      },
      gaitRole: {
        role: 'mixed_context_dependent',
        sourceLocator: DEWELL_BELANGER_2008,
        note: 'Leading/trailing motor and load-bearing roles differ by walking direction.',
      },
      solverParticipation: {
        participatingInProductionIK: true,
        solverKind: 'dls',
        coordinateParameterization: 'hinge_angle_1d',
        operationalLimitsRad: [...CRAB_IK_OPERATIONAL_LIMITS.carpus],
        note: 'Active 1D hinge in seven-frame CrabDlsIKSolver.',
      },
    },
    {
      id: 'CP',
      proximalPodomereId: 'carpus',
      distalPodomereId: 'propodus',
      jointId: 'propodus',
      jointType: 'hinge',
      plane: 'horizontal',
      degreesOfFreedom: 1,
      axis: [0, 1, 0],
      localFrame: HORIZONTAL_FRAME('crab.joint.CP'),
      bindPoseNeutralRad: 0,
      limits: [...CRAB_HINGE_LIMITS.propodus],
      measuredRom: {
        totalRomRad: 79 * Math.PI / 180,
        uncertaintyRad: 11 * Math.PI / 180,
        endpointAllocationStatus: 'heuristic_provisional',
        evidenceClass: 'direct_measurement',
        sourceLocator: VIDAL_GADEA_2008_TABLE3,
      },
      muscleActuation: {
        status: 'evidenced_active',
        sourceLocator: DEWELL_BELANGER_2008,
        note: 'Included in the five-joint walking-output account.',
      },
      gaitRole: {
        role: 'mixed_context_dependent',
        sourceLocator: DEWELL_BELANGER_2008,
        note: 'Modulates distal leg azimuth/reach during sideways stepping.',
      },
      solverParticipation: {
        participatingInProductionIK: true,
        solverKind: 'dls',
        coordinateParameterization: 'hinge_angle_1d',
        operationalLimitsRad: [...CRAB_IK_OPERATIONAL_LIMITS.propodus],
        note: 'Active 1D hinge in seven-frame CrabDlsIKSolver.',
      },
    },
    {
      id: 'PD',
      proximalPodomereId: 'propodus',
      distalPodomereId: 'dactylus',
      jointId: 'dactylus',
      jointType: 'hinge',
      plane: 'vertical',
      degreesOfFreedom: 1,
      axis: [-1, 0, 0],
      localFrame: VERTICAL_FRAME('crab.joint.PD'),
      bindPoseNeutralRad: 0,
      limits: [...CRAB_HINGE_LIMITS.dactylus],
      measuredRom: {
        totalRomRad: 151 * Math.PI / 180,
        uncertaintyRad: 11 * Math.PI / 180,
        endpointAllocationStatus: 'heuristic_provisional',
        evidenceClass: 'direct_measurement',
        sourceLocator: VIDAL_GADEA_2008_TABLE3,
      },
      muscleActuation: {
        status: 'evidenced_active',
        sourceLocator: DEWELL_BELANGER_2008,
        note: 'Terminal dactyl hinge included in the five-joint walking-output account.',
      },
      gaitRole: {
        role: 'mixed_context_dependent',
        sourceLocator: DEWELL_BELANGER_2008,
        note: 'Acts as distal strut/thrust element depending on stance/swing and load.',
      },
      solverParticipation: {
        participatingInProductionIK: true,
        solverKind: 'dls',
        coordinateParameterization: 'hinge_angle_1d',
        operationalLimitsRad: [...CRAB_IK_OPERATIONAL_LIMITS.dactylus],
        note: 'Active 1D hinge in seven-frame CrabDlsIKSolver.',
      },
    },
  ],
};

export interface CrabLegRig {
  /** Anatomical coxa joint / body attachment. */
  coxaGroup: THREE.Bone;
  /** Merus-to-carpus joint. */
  kneeGroup: THREE.Bone;
  /** Dactylus root / distal ankle articulation. */
  ankleGroup: THREE.Bone;
  /** Terminal dactyl tip; this is the actual ground-contact IK effector. */
  footTipGroup: THREE.Bone;
  merusBone: THREE.Bone;
  basiischiumBone: THREE.Bone;
  carpusBone: THREE.Bone;
  propodusBone: THREE.Bone;
  side: number;
  pairIndex: number;
  target: THREE.Object3D;
  stanceAnchorWorld: THREE.Vector3;
  wasSwing: boolean;
  anchorValid: boolean;
  homeLocal: THREE.Vector3;
  swingStartLocal: THREE.Vector3;
  swingStartWorld: THREE.Vector3;
  swingEndWorld: THREE.Vector3;
  swingReferenceQuaternion: THREE.Quaternion;
  swingReferencePosition: THREE.Vector3;
  swingStartValid: boolean;
  scratchWorld: THREE.Vector3;
  scratchLocal: THREE.Vector3;
  phaseOffset: number;
  strideScale: number;
  swingScale: number;
  swingFraction: number;
  /** Per-step world-space lift selected from terrain sampled along the committed swing path. */
  swingClearance: number;
  /** Set only when the inter-leg solver displaced this swing target this frame. */
  clearanceAdjustedThisFrame: boolean;
  chainName: string;
}

export interface CrabLegGeometrySet {
  coxa: THREE.BufferGeometry;
  merus: THREE.BufferGeometry;
  carpus: THREE.BufferGeometry;
  dactylus: THREE.BufferGeometry;
}

export interface CrabLegMaterialSet {
  coxa: THREE.Material;
  merus: THREE.Material;
  dactylus: THREE.Material;
}

export interface CrabArticulationOptions {
  isHermit: boolean;
  terrainContact?: TerrainContactIndex;
  strideLength?: number;
  swingFraction?: number;
  swingHeight?: number;
}

/**
 * A render-side articulated crab rig. Simulation position/velocity remain
 * authoritative; bone transforms are presentation state only.
 */
export class CrabArticulationRig {
  public readonly legs: CrabLegRig[] = [];
  public readonly skeleton: THREE.Skeleton;
  public solver!: IKChainSolver;
  public solverAlgorithm: 'dls' | 'ccd' = 'dls';

  private readonly root: THREE.Group;
  private readonly sim: MicroFaunaSimulation;
  private readonly terrainContact?: TerrainContactIndex;
  private readonly strideLength: number;
  private readonly swingFraction: number;
  private readonly swingHeight: number;
  private readonly bones: THREE.Bone[] = [];
  private readonly _world = new THREE.Vector3();
  private readonly _local = new THREE.Vector3();
  private readonly _normal = new THREE.Vector3();
  private readonly _quaternion = new THREE.Quaternion();
  private readonly _inverseQuaternion = new THREE.Quaternion();
  private readonly _originalContact = new THREE.Vector3();
  private readonly _rayOrigin = new THREE.Vector3();
  private _lastGroundQueryX = Number.NaN;
  private _lastGroundQueryZ = Number.NaN;
  private _lastGroundQueryHeight = Number.NaN;
  private _lastGroundQueryObject: THREE.Mesh | null = null;
  private _lastGroundQueryIsWalkableSupport = false;
  private readonly _rayHit?: THREE.Vector3;

  constructor(
    root: THREE.Group,
    sim: MicroFaunaSimulation,
    entity: MicroFaunaEntity,
    geometries: CrabLegGeometrySet,
    materials: CrabLegMaterialSet,
    options: CrabArticulationOptions
  ) {
    const anatomyErrors = validateBrachyuranWalkingLegOntology(CRAB_WALKING_LEG_ANATOMY);
    if (anatomyErrors.length > 0) throw new Error(`Invalid crab leg anatomy: ${anatomyErrors.join('; ')}`);
    this.root = root;
    this.sim = sim;
    this.terrainContact = options.terrainContact;
    this.strideLength = options.strideLength ?? CRAB_GAIT_CONFIG.shore_crab.strideLength;
    this.swingFraction = options.swingFraction ?? CRAB_GAIT_CONFIG.shore_crab.swingFraction;
    this.swingHeight = options.swingHeight ?? 0.18;

    const legPairs = options.isHermit ? 3 : 4;
    for (const side of [-1, 1]) {
      for (let pairIndex = 0; pairIndex < legPairs; pairIndex++) {
        const legZ = options.isHermit ? 0.065 + pairIndex * 0.052 : -0.22 + pairIndex * 0.13;
        const legX = side * (options.isHermit ? 0.095 : 0.34 - Math.abs(legZ) * 0.12);
        const baseYaw = options.isHermit
          ? -side * (0.28 + pairIndex * 0.22)
          : -side * (pairIndex - (legPairs - 1) * 0.5) * CRAB_RADIAL_FAN_ANGLE_PER_PAIR;

        const coxa = new THREE.Bone();
        coxa.name = `crab.${entity.id}.leg.${side}.${pairIndex}.coxa`;
        coxa.position.set(legX, options.isHermit ? 0.030 : 0.04, legZ);
        coxa.rotation.y = baseYaw;
        // Keep the socket fixed at the carapace while shortening the complete
        // articulated limb. Scaling the root bone preserves all joint ratios.
        coxa.scale.setScalar(CRAB_LEG_LENGTH_SCALE);

        const { coxa: coxaAngle, merus: merusAngle, carpus: carpusAngle, dactylus: dactylAngle } = CRAB_REST_ANGLES;
        const offset = (length: number, angle: number) =>
          new THREE.Vector3(side * length * Math.sin(angle), -length * Math.cos(angle), 0);

        // The coxa, basiischium and merus form a shallow outward/upward thigh.
        const coxaMesh = new THREE.Mesh(geometries.coxa, materials.coxa);
        coxaMesh.rotation.z = -side * (Math.PI - coxaAngle);
        coxa.add(coxaMesh);

        const basiischiumBone = new THREE.Bone();
        basiischiumBone.name = `crab.${entity.id}.leg.${side}.${pairIndex}.basiischium`;
        basiischiumBone.position.copy(offset(CRAB_PODOMERE_LENGTHS.coxa, coxaAngle));
        coxa.add(basiischiumBone);
        const basisMesh = new THREE.Mesh(geometries.coxa, materials.coxa);
        basisMesh.rotation.z = -side * (Math.PI - coxaAngle);
        basisMesh.scale.setScalar(0.78);
        basiischiumBone.add(basisMesh);

        const merus = new THREE.Bone();
        merus.name = `crab.${entity.id}.leg.${side}.${pairIndex}.merus`;
        merus.position.copy(offset(CRAB_PODOMERE_LENGTHS.basiischium, coxaAngle));
        basiischiumBone.add(merus);
        const merusMesh = new THREE.Mesh(geometries.merus, materials.merus);
        merusMesh.rotation.z = -side * (Math.PI - merusAngle);
        merus.add(merusMesh);

        const knee = new THREE.Bone();
        knee.name = `crab.${entity.id}.leg.${side}.${pairIndex}.carpus`;
        knee.position.copy(offset(CRAB_PODOMERE_LENGTHS.merus, merusAngle));
        merus.add(knee);
        const carpusMesh = new THREE.Mesh(geometries.carpus, materials.merus);
        carpusMesh.rotation.z = -side * (Math.PI - carpusAngle);
        carpusMesh.scale.y = CRAB_PODOMERE_LENGTHS.carpus / 0.34;
        knee.add(carpusMesh);

        const propodus = new THREE.Bone();
        propodus.name = `crab.${entity.id}.leg.${side}.${pairIndex}.propodus`;
        propodus.position.copy(offset(CRAB_PODOMERE_LENGTHS.carpus, carpusAngle));
        knee.add(propodus);
        const propodusMesh = new THREE.Mesh(geometries.carpus, materials.merus);
        propodusMesh.rotation.z = -side * (Math.PI - carpusAngle);
        propodusMesh.scale.y = CRAB_PODOMERE_LENGTHS.propodus / 0.34;
        propodus.add(propodusMesh);
        const ankle = new THREE.Bone();
        ankle.name = `crab.${entity.id}.leg.${side}.${pairIndex}.dactylus`;
        ankle.position.copy(offset(CRAB_PODOMERE_LENGTHS.propodus, carpusAngle));
        propodus.add(ankle);
        const dactylMesh = new THREE.Mesh(geometries.dactylus, materials.dactylus);
        dactylMesh.rotation.z = -side * (Math.PI - dactylAngle);
        ankle.add(dactylMesh);

        const footTip = new THREE.Bone();
        footTip.name = `crab.${entity.id}.leg.${side}.${pairIndex}.foot-tip`;
        footTip.position.copy(offset(CRAB_PODOMERE_LENGTHS.dactylus, dactylAngle));
        ankle.add(footTip);
        root.add(coxa);
        const target = new THREE.Object3D();
        target.name = `crab.${entity.id}.leg.${side}.${pairIndex}.foot-target`;
        target.visible = false;
        root.add(target);

        const bones = [coxa, basiischiumBone, merus, knee, propodus, ankle, footTip];
        const baseIndex = this.bones.length;
        this.bones.push(...bones);
        const homeLocal = new THREE.Vector3();
        // Each limb receives a stable phase and amplitude; no frame-random noise.
        const gaitProfile = getCrabLegGaitProfile(
          entity.id,
          side as -1 | 1,
          pairIndex,
          options.isHermit,
          this.swingFraction
        );

        this.legs.push({
          coxaGroup: coxa,
          merusBone: merus,
          basiischiumBone,
          carpusBone: knee,
          propodusBone: propodus,
          kneeGroup: knee,
          ankleGroup: ankle,
          footTipGroup: footTip,
          side,
          pairIndex,
          target,
          stanceAnchorWorld: new THREE.Vector3(),
          wasSwing: false,
          anchorValid: false,
          homeLocal,
          swingStartLocal: new THREE.Vector3(),
          swingStartWorld: new THREE.Vector3(),
          swingEndWorld: new THREE.Vector3(),
          swingReferenceQuaternion: new THREE.Quaternion(),
          swingReferencePosition: new THREE.Vector3(),
          swingStartValid: false,
          scratchWorld: new THREE.Vector3(),
          scratchLocal: new THREE.Vector3(),
          ...gaitProfile,
          swingClearance: this.swingHeight * gaitProfile.swingScale,
          clearanceAdjustedThisFrame: false,
          chainName: `leg.${side}.${pairIndex}`,
        });

        // Solve the complete anatomical leg: PD/CP/MC/BM/CB/TC.
        // The proximal socket and basiischium are necessary to place the
        // dactyl on the seabed without forcing the distal joints out of ROM.
        this.pendingChains.push({
          indices: [
            baseIndex + 6, // terminal dactyl tip (effector)
            baseIndex + 5, // dactylus / PD
            baseIndex + 4, // propodus / CP
            baseIndex + 3, // carpus / MC
            baseIndex + 2, // merus / BM
            baseIndex + 1, // basiischium / CB
            baseIndex,     // coxa / TC
          ],
          name: `leg.${side}.${pairIndex}`,
          side: side as -1 | 1,
        });
      }
    }

    root.updateWorldMatrix(true, true);
    // Derive footholds from the transformed hierarchy, then retain a flexion
    // reserve. A fully extended bind pose leaves FABRIK no room to accommodate
    // small terrain-height changes and encourages straightened/inverted limbs.
    // The 0.88 reach fraction is measured from each actual coxa socket, so it
    // respects hermit socket scaling and each leg's yaw.
    for (const leg of this.legs) {
      leg.coxaGroup.getWorldPosition(leg.scratchWorld);
      leg.scratchLocal.copy(leg.scratchWorld);
      root.worldToLocal(leg.scratchLocal);

      // Derive the nominal foothold from the coxa socket and complete
      // podomere chain, retaining the 88% flexion reserve.
      leg.coxaGroup.getWorldPosition(leg.scratchWorld);
      const coxaLocal = root.worldToLocal(leg.scratchWorld.clone());
      leg.footTipGroup.getWorldPosition(leg.homeLocal);
      root.worldToLocal(leg.homeLocal);
      leg.homeLocal.sub(coxaLocal).multiplyScalar(CRAB_DISTAL_REACH_FRACTION).add(coxaLocal);
    }
    this.skeleton = new THREE.Skeleton(this.bones);
    // Start with the new bounded DLS/QP method. The same anatomical chains,
    // joint constraints and target objects can be rebound to legacy CCD at
    // runtime for an apples-to-apples laboratory comparison.
    this.setSolverAlgorithm('dls');

    // Anchors are intentionally left invalid here: the renderer assigns the
    // entity's world transform after building the node. The first update seeds
    // stance contacts only after that authoritative transform is in place.
  }

  private pendingChains: Array<{ indices: number[]; name: string; side: -1 | 1 }> = [];

  /** Rebind the identical anatomical chains to either the new DLS/QP solver or legacy CCD. */
  public setSolverAlgorithm(algorithm: 'dls' | 'ccd'): void {
    if (this.solver && this.solverAlgorithm === algorithm) return;
    this.solver?.removeAllChains();
    const solver = createIKSolver(this.skeleton, algorithm, {
      iterations: algorithm === 'dls' ? 8 : 12,
      thresholdTargetSq: 0.0009,
      thresholdIterSqDist: 0.000001,
      constraintsEnabler: true,
    });
    for (const chain of this.pendingChains) {
      solver.createChain(
        chain.indices,
        [
          null, // terminal dactyl tip is the effector
          getCrabHingeConstraint('dactylus', chain.side, true),
          getCrabHingeConstraint('propodus', chain.side, true),
          getCrabHingeConstraint('carpus', chain.side, true),
          getCrabHingeConstraint('merus', chain.side, true),
          getCrabHingeConstraint('basiischium', chain.side, true),
          getCrabCoxaConstraint(),
        ],
        this.legs.find((leg) => leg.chainName === chain.name)!.target,
        chain.name
      );
    }
    this.solver = solver;
    this.solverAlgorithm = algorithm;
  }

  private groundHeight(x: number, z: number, referenceY: number): number {
    const hit = this.terrainContact?.raycastDown(x, referenceY + 2.0, z, 5.0, 0.58);
    const sandY = hit?.point.y ?? getSandBedHeight(x, z);
    const resolvedY = this.sim.crabFootingHeightResolver
      ? this.sim.crabFootingHeightResolver(x, z, sandY)
      : sandY;
    // clearFootTarget follows this query at the same coordinates. Retain the
    // support classification so it need not cast a second, almost identical
    // ray merely to decide whether the contact is an explicitly walkable rock.
    this._lastGroundQueryX = x;
    this._lastGroundQueryZ = z;
    this._lastGroundQueryHeight = resolvedY;
    this._lastGroundQueryObject = hit?.object ?? null;
    this._lastGroundQueryIsWalkableSupport = isCrabWalkableSurfaceHit(hit, resolvedY);
    return resolvedY;
  }

  private pushOutsideObstacles(
    obstacles: ReadonlyArray<{ x: number; y: number; z: number; rx: number; ry: number; rz: number }>,
    side: number
  ): void {
    for (const obstacle of obstacles) {
      if (Math.abs(this._world.y - obstacle.y) > obstacle.ry + 0.48) continue;
      const rx = obstacle.rx + 0.16;
      const rz = obstacle.rz + 0.16;
      const nx = (this._world.x - obstacle.x) / rx;
      const nz = (this._world.z - obstacle.z) / rz;
      const d2 = nx * nx + nz * nz;
      if (d2 >= 1.0) continue;
      const inv = 1.0 / Math.sqrt(Math.max(d2, 1e-5));
      const outX = d2 < 1e-4 ? side : nx * inv;
      const outZ = d2 < 1e-4 ? 0 : nz * inv;
      this._world.x = obstacle.x + outX * rx * 1.035;
      this._world.z = obstacle.z + outZ * rz * 1.035;
    }
  }

  private clearFootTarget(x: number, z: number, y: number, side: number): void {
    this._world.set(x, y, z);
    // A contact on an explicitly registered elevated support surface is a
    // legitimate foothold, not a collision to repel horizontally around.
    // Keep ordinary seabed contacts subject to the existing obstacle hulls.
    const queryMatches = Math.abs(this._lastGroundQueryX - x) <= 1e-6 &&
      Math.abs(this._lastGroundQueryZ - z) <= 1e-6 &&
      Math.abs(this._lastGroundQueryHeight - y) <= 0.06;
    const isElevatedSupport = queryMatches
      ? this._lastGroundQueryIsWalkableSupport
      : (() => {
          const support = this.terrainContact?.raycastDown(x, y + 0.08, z, 0.16, 0.58);
          return support?.object?.userData.crabWalkableSurface === true &&
            Math.abs(support.point.y - y) <= 0.06;
        })();
    if (isElevatedSupport) return;
    this.pushOutsideObstacles(this.sim.boidSim.obstacles, side);
    this.pushOutsideObstacles(this.sim.boidSim.extraObstacles, side);
  }

  /**
   * Project footholds into the actual IK chain workspace. The production
   * chain starts at the merus/BM joint, not at the coxa socket; using total
   * leg length here can therefore issue targets that the active chain cannot
   * reach even though they lie inside the complete anatomical limb envelope.
   */
  private constrainTargetToActiveChain(leg: CrabLegRig, lift: number, allowSupportSearch = false): void {
    leg.coxaGroup.getWorldPosition(this._normal);
    const activeChainLength =
      CRAB_TOTAL_LEG_LENGTH *
      this.root.scale.x *
      CRAB_LEG_LENGTH_SCALE;
    const maximumReach = activeChainLength * CRAB_DISTAL_REACH_FRACTION;
    // A registered elevated support is an explicit landing surface. During
    // swing commitment only, permit a small deterministic search on that
    // exact mesh. Ordinary stance and per-frame swing updates never enumerate
    // candidates, and an unsuccessful search leaves the residual visible.
    const queryMatchesTarget =
      Math.abs(this._lastGroundQueryX - this._world.x) <= 1e-6 &&
      Math.abs(this._lastGroundQueryZ - this._world.z) <= 1e-6 &&
      Math.abs(this._lastGroundQueryHeight - (this._world.y - 0.025 - lift)) <= 0.06;
    if (queryMatchesTarget && this._lastGroundQueryIsWalkableSupport) {
      if (!allowSupportSearch || !this.terrainContact || !this._lastGroundQueryObject) return;
      const vertical = this._world.y - this._normal.y;
      const horizontalReachSq = Math.max(0, maximumReach * maximumReach - vertical * vertical);
      const dx = this._world.x - this._normal.x;
      const dz = this._world.z - this._normal.z;
      if (dx * dx + dz * dz <= horizontalReachSq) return;

      const candidate = this.terrainContact.findReachablePointOnSupport(
        this._world.x,
        this._world.z,
        this._lastGroundQueryObject,
        this._normal,
        maximumReach
      );
      if (candidate?.object) {
        this._world.copy(candidate.point);
        this._world.y += 0.025 + lift;
        this._lastGroundQueryX = candidate.point.x;
        this._lastGroundQueryZ = candidate.point.z;
        this._lastGroundQueryHeight = candidate.point.y;
        this._lastGroundQueryObject = candidate.object;
        this._lastGroundQueryIsWalkableSupport = candidate.object.userData.crabWalkableSurface === true;
      }
      return;
    }
    const originalX = this._world.x;
    const originalY = this._world.y;
    const originalZ = this._world.z;
    const originalSupport = queryMatchesTarget ? this._lastGroundQueryObject : null;
    const vertical = this._world.y - this._normal.y;
    const horizontalReachSq = Math.max(0, maximumReach * maximumReach - vertical * vertical);
    const dx = this._world.x - this._normal.x;
    const dz = this._world.z - this._normal.z;
    const horizontalSq = dx * dx + dz * dz;
    if (horizontalSq > horizontalReachSq && horizontalSq > 1e-10) {
      const ratio = Math.sqrt(horizontalReachSq / horizontalSq);
      this._world.x = this._normal.x + dx * ratio;
      this._world.z = this._normal.z + dz * ratio;
      this._world.y = this.groundHeight(this._world.x, this._world.z, this._world.y) + 0.025 + lift;
      // Reach projection is allowed only when it preserves the exact support
      // mesh. A neighbouring rock, sand patch or empty ray is not an
      // interchangeable foothold.
      if (this._lastGroundQueryObject !== originalSupport) {
        this._world.set(originalX, originalY, originalZ);
      }
    }
  }

  private setGroundTarget(leg: CrabLegRig, localX: number, localZ: number, lift: number, allowSupportSearch = false): void {
    this._local.set(localX, leg.homeLocal.y, localZ);
    this.root.localToWorld(this._world.copy(this._local));
    const initialX = this._world.x;
    const initialZ = this._world.z;
    const initialGroundY = this.groundHeight(initialX, initialZ, this._world.y);
    this.clearFootTarget(initialX, initialZ, initialGroundY, leg.side);
    // Re-sample only if obstacle projection changed X/Z; ordinary footholds
    // therefore require one BVH query rather than two.
    const wasProjected = Math.abs(this._world.x - initialX) + Math.abs(this._world.z - initialZ) > 1e-5;
    const contactY = wasProjected
      ? this.groundHeight(this._world.x, this._world.z, this._world.y)
      : initialGroundY;
    this._world.y = contactY + 0.025 + lift;

    // Keep the requested contact inside the complete coxa-to-dactyl workspace.
    this._originalContact.copy(this._world);
    const originalSupport = this._lastGroundQueryObject;
    const originalSupportIsWalkable = this._lastGroundQueryIsWalkableSupport;
    leg.coxaGroup.getWorldPosition(this._normal);
    const fullLegReach = CRAB_TOTAL_LEG_LENGTH * this.root.scale.x * CRAB_LEG_LENGTH_SCALE * CRAB_DISTAL_REACH_FRACTION;
    const vertical = this._world.y - this._normal.y;
    const horizontalReachSq = Math.max(0, fullLegReach * fullLegReach - vertical * vertical);
    const dx = this._world.x - this._normal.x;
    const dz = this._world.z - this._normal.z;
    const horizontalSq = dx * dx + dz * dz;
    if (horizontalSq > horizontalReachSq && horizontalSq > 1e-10) {
      const ratio = Math.sqrt(horizontalReachSq / horizontalSq);
      this._world.x = this._normal.x + dx * ratio;
      this._world.z = this._normal.z + dz * ratio;
      // Projection is a reach correction, not permission to change support.
      // If the projected point does not hit the same mesh, retain the original
      // contact; the constrained IK residual will then expose the reach limit.
      this._world.y = this.groundHeight(this._world.x, this._world.z, this._world.y) + 0.025 + lift;
      if (this._lastGroundQueryObject !== originalSupport) {
        this._world.copy(this._originalContact);
        // Restore the single-query support cache as well: the active-chain
        // guard immediately below must classify the retained original point,
        // not the rejected projection's last ray hit.
        this._lastGroundQueryX = this._world.x;
        this._lastGroundQueryZ = this._world.z;
        this._lastGroundQueryHeight = this._world.y - 0.025 - lift;
        this._lastGroundQueryObject = originalSupport;
        this._lastGroundQueryIsWalkableSupport = originalSupportIsWalkable;
      }
    }
    this.constrainTargetToActiveChain(leg, lift, allowSupportSearch);
    leg.scratchWorld.copy(this._world);
    leg.scratchLocal.copy(this._world);
    this.root.worldToLocal(leg.scratchLocal);
    leg.target.position.copy(leg.scratchLocal);
  }

  private setAnchorTarget(leg: CrabLegRig): void {
    leg.scratchLocal.copy(leg.stanceAnchorWorld);
    this.root.worldToLocal(leg.scratchLocal);
    leg.target.position.copy(leg.scratchLocal);
  }

  private setSwingWorldTarget(leg: CrabLegRig, x: number, z: number, lift: number, referenceY: number): void {
    const initialGroundY = this.groundHeight(x, z, referenceY);
    this.clearFootTarget(x, z, initialGroundY, leg.side);
    const wasProjected = Math.abs(this._world.x - x) + Math.abs(this._world.z - z) > 1e-5;
    const contactY = wasProjected
      ? this.groundHeight(this._world.x, this._world.z, this._world.y)
      : initialGroundY;
    this._world.y = contactY + 0.025 + lift;
    this.constrainTargetToActiveChain(leg, lift);
    leg.scratchWorld.copy(this._world);
    leg.scratchLocal.copy(this._world);
    this.root.worldToLocal(leg.scratchLocal);
    leg.target.position.copy(leg.scratchLocal);
  }


  /**
   * Coordinate swing footholds against every other limb's current target.
   * Stance anchors are immutable: only a leg in swing may yield. This is a
   * target-space clearance constraint, deliberately applied before IK so the
   * solver receives a coordinated set of footholds rather than eight
   * independent requests that can occupy the same patch of seabed.
   */
  private resolveInterLegFootClearance(): void {
    const minimumDistance = 0.19;
    const minimumDistanceSq = minimumDistance * minimumDistance;

    // Snapshot target positions once. Each bounded Jacobi pass then works
    // from the preceding pass' corrected positions; reading the Object3D
    // targets again inside every pass would discard prior corrections.
    for (const leg of this.legs) {
      leg.target.getWorldPosition(leg.scratchWorld);
      leg.scratchLocal.set(0, 0, 0);
      leg.clearanceAdjustedThisFrame = false;
    }

    for (let pass = 0; pass < 3; pass++) {
      for (const leg of this.legs) {
        leg.scratchLocal.set(0, 0, 0);
      }

      for (let i = 0; i < this.legs.length; i++) {
        const a = this.legs[i];
        for (let j = i + 1; j < this.legs.length; j++) {
          const b = this.legs[j];
          if (!a.wasSwing && !b.wasSwing) continue;
          const dx = a.scratchWorld.x - b.scratchWorld.x;
          const dz = a.scratchWorld.z - b.scratchWorld.z;
          const distanceSq = dx * dx + dz * dz;
          if (distanceSq >= minimumDistanceSq) continue;

          let distance = Math.sqrt(distanceSq);
          let nx: number;
          let nz: number;
          if (distance < 1e-4) {
            // Deterministic separation is authored in the crab's body frame.
            // Treating side/pair identity as world X/Z made coincident-foot
            // resolution change direction when the animal turned, violating
            // rotational covariance and injecting a heading-dependent shove.
            let localX = a.side === b.side ? a.side : (a.side > b.side ? 1 : -1);
            let localZ = (a.pairIndex - b.pairIndex) * 0.25;
            if (Math.abs(localX) + Math.abs(localZ) < 1e-4) localZ = i % 2 === 0 ? 1 : -1;
            this.root.getWorldQuaternion(this._quaternion);
            this._normal.set(localX, 0, localZ).applyQuaternion(this._quaternion);
            nx = this._normal.x;
            nz = this._normal.z;
            distance = Math.hypot(nx, nz);
            if (distance < 1e-4) {
              nx = localX;
              nz = localZ;
              distance = Math.hypot(nx, nz);
            }
            nx /= distance;
            nz /= distance;
          } else {
            nx = dx / distance;
            nz = dz / distance;
          }

          const correction = Math.min((minimumDistance - distance) * 0.62, 0.055);
          if (a.wasSwing && b.wasSwing) {
            a.scratchLocal.x += nx * correction * 0.5;
            a.scratchLocal.z += nz * correction * 0.5;
            b.scratchLocal.x -= nx * correction * 0.5;
            b.scratchLocal.z -= nz * correction * 0.5;
            a.clearanceAdjustedThisFrame = true;
            b.clearanceAdjustedThisFrame = true;
          } else if (a.wasSwing) {
            a.scratchLocal.x += nx * correction;
            a.scratchLocal.z += nz * correction;
            a.clearanceAdjustedThisFrame = true;
          } else {
            b.scratchLocal.x -= nx * correction;
            b.scratchLocal.z -= nz * correction;
            b.clearanceAdjustedThisFrame = true;
          }
        }
      }

      for (const leg of this.legs) {
        if (!leg.wasSwing) continue;
        leg.scratchWorld.add(leg.scratchLocal);
      }
    }

    for (const leg of this.legs) {
      // Most swing targets are already well separated. Avoid a terrain BVH
      // query and another reach projection unless this solver actually moved
      // the foothold. This is the common path in uncongested terrain.
      if (!leg.wasSwing || !leg.clearanceAdjustedThisFrame) continue;
      const groundY = this.groundHeight(leg.scratchWorld.x, leg.scratchWorld.z, leg.scratchWorld.y);
      const lift = Math.max(0, leg.scratchWorld.y - groundY - 0.025);
      leg.scratchWorld.y = groundY + 0.025 + lift;
      this._world.copy(leg.scratchWorld);
      this.constrainTargetToActiveChain(leg, lift);
      leg.scratchWorld.copy(this._world);
      leg.scratchLocal.copy(leg.scratchWorld);
      this.root.worldToLocal(leg.scratchLocal);
      leg.target.position.copy(leg.scratchLocal);
    }
  }

  public update(entity: MicroFaunaEntity, deltaSeconds = 1 / 60): void {
    const speed = Math.hypot(entity.vx, entity.vz);
    const isBurrowing = entity.state === 'burrowing';
    const isMoving = speed > 0.035 || isBurrowing;
    const gait = entity.crabGaitPhase ?? entity.animCycle * 3.4;
    const direction = entity.crabMoveDirSign ?? 1;
    const stride = this.strideLength * direction;

    this.root.updateWorldMatrix(true, true);
    for (const leg of this.legs) {
      if (!isMoving || entity.state === 'buried') {
        this.setGroundTarget(leg, leg.homeLocal.x, leg.homeLocal.z, 0);
        leg.stanceAnchorWorld.copy(leg.scratchWorld);
        leg.anchorValid = true;
        leg.wasSwing = false;
        continue;
      }

      const phase = ((gait / (Math.PI * 2) + leg.phaseOffset) % 1 + 1) % 1;
      const inSwing = phase < leg.swingFraction;
      if (inSwing) {
        const progress = phase / leg.swingFraction;
        // Sideways walking advances the foot along the travel axis. Do not
        // add a permanent side-dependent outward bias: stance width comes from
        // the leg's articulated pose and its planted contact, not a forced
        // lateral shove on every swing.
        const endX = leg.homeLocal.x + stride * 0.5 * leg.strideScale;
        const endZ = leg.homeLocal.z;
        if (!leg.wasSwing || !leg.swingStartValid) {
          // Preserve the committed world foothold exactly at lift-off. Project
          // the landing point once, then interpolate in world space; projecting
          // each intermediate sample can teleport a planted foot when the
          // moving knee crosses the distal reach boundary.
          if (leg.anchorValid) {
            // Start from the target's actual rendered world position. The
            // committed anchor is authoritative for stance, but the target
            // can differ slightly after terrain projection or body transforms;
            // using it here guarantees a C0-continuous lift-off trajectory.
            leg.target.getWorldPosition(leg.swingStartWorld);
          } else {
            this._local.set(
              leg.homeLocal.x - stride * 0.5 * leg.strideScale,
              leg.homeLocal.y,
              leg.homeLocal.z
            );
            this.root.localToWorld(leg.swingStartWorld.copy(this._local));
          }
          this.setGroundTarget(leg, endX, endZ, 0, true);
          leg.swingEndWorld.copy(leg.scratchWorld);
          // Sample the committed world-space path before lift-off. The
          // resulting arc clears low registered rock tops without globally
          // exaggerating every step or changing the gait duty factor.
          const terrainSamples: Array<{ progress: number; pathProgress: number; surfaceY: number }> = [];
          // Match the actual non-uniform swing trajectory: terrain position
          // uses the eased path parameter, while arc height uses gait phase.
          // Nine interior samples reduce the chance of skipping a narrow rock
          // crown without changing the gait's temporal profile.
          for (let sampleIndex = 1; sampleIndex <= 9; sampleIndex++) {
            const sampleProgress = sampleIndex / 10;
            const pathProgress = getCautiousSwingProgress(sampleProgress);
            const sampleX = THREE.MathUtils.lerp(leg.swingStartWorld.x, leg.swingEndWorld.x, pathProgress);
            const sampleZ = THREE.MathUtils.lerp(leg.swingStartWorld.z, leg.swingEndWorld.z, pathProgress);
            const referenceY = THREE.MathUtils.lerp(leg.swingStartWorld.y, leg.swingEndWorld.y, pathProgress);
            terrainSamples.push({
              progress: sampleProgress,
              pathProgress,
              surfaceY: this.groundHeight(sampleX, sampleZ, referenceY),
            });
          }
          leg.swingClearance = computeObstacleAwareSwingClearance(
            leg.swingStartWorld.y,
            leg.swingEndWorld.y,
            terrainSamples,
            this.swingHeight * leg.swingScale * this.root.scale.y
          );
          this.root.getWorldQuaternion(leg.swingReferenceQuaternion);
          this.root.getWorldPosition(leg.swingReferencePosition);
          leg.swingStartValid = true;
        }
        // Rotate the latched world-space swing path with the crab's current
        // heading. This preserves a planted lift-off while ensuring the
        // stride axis remains body-relative if heading changes mid-swing.
        this.root.getWorldQuaternion(this._quaternion);
        this.root.getWorldPosition(this._world);
        this._inverseQuaternion.copy(leg.swingReferenceQuaternion).invert();
        this._quaternion.multiply(this._inverseQuaternion);
        this._local.copy(leg.swingStartWorld).sub(leg.swingReferencePosition).applyQuaternion(this._quaternion).add(this._world);
        const startX = this._local.x;
        const startY = this._local.y;
        const startZ = this._local.z;
        this._local.copy(leg.swingEndWorld).sub(leg.swingReferencePosition).applyQuaternion(this._quaternion).add(this._world);
        // A slightly longer, non-uniform swing with a restrained hesitation
        // around the middle of the arc. The time warp is smooth, monotonic and
        // returns exactly to both endpoints, avoiding lift-off/touchdown snaps.
        const easedProgress = getCautiousSwingProgress(progress);
        const targetX = THREE.MathUtils.lerp(startX, this._local.x, easedProgress);
        const targetZ = THREE.MathUtils.lerp(startZ, this._local.z, easedProgress);
        const referenceY = THREE.MathUtils.lerp(startY, this._local.y, easedProgress);
        const lift = Math.pow(Math.sin(progress * Math.PI), 0.85) * leg.swingClearance;
        this.setSwingWorldTarget(leg, targetX, targetZ, lift, referenceY);
        leg.wasSwing = true;
      } else {
        if (leg.wasSwing || !leg.anchorValid) {
          // Commit the projected swing endpoint itself. Reconstructing it from
          // the nominal home pose can shift the target at touchdown.
          if (leg.wasSwing && leg.swingStartValid) {
            leg.stanceAnchorWorld.copy(leg.swingEndWorld);
          } else {
            this.setGroundTarget(leg, leg.homeLocal.x + stride * 0.5 * leg.strideScale, leg.homeLocal.z, 0);
            leg.stanceAnchorWorld.copy(leg.scratchWorld);
          }
          leg.anchorValid = true;
          leg.wasSwing = false;
          leg.swingStartValid = false;
        }
        this.setAnchorTarget(leg);
      }
    }

    // Resolve inter-limb target conflicts before solving any chain. Swing legs
    // yield around stance anchors; planted contacts are never displaced.
    this.resolveInterLegFootClearance();

    // Constraints are applied by the solver during the distal-chain solve.
    // Do not post-edit joint quaternions: such edits invalidate the solved
    // terminal contact and create discontinuities on the next frame.
    this.root.updateWorldMatrix(true, true);
    this.solver.update(deltaSeconds);
    this.root.updateWorldMatrix(true, true);

    // A planted stance anchor is a world-space constraint. Never rewrite it
    // merely because the current pose solver has residual error: doing so
    // converts solver error into visible foot sliding and violates stance.
    // The next solve must continue to pursue the original contact point.

  }

  public dispose(): void {
    this.solver.removeAllChains();
    this.legs.length = 0;
    this.bones.length = 0;
    this.pendingChains.length = 0;
  }
}
