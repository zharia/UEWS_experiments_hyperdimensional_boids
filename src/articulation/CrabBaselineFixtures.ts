/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * CRAB-0.3 deterministic baseline fixture suite and machine-readable
 * telemetry capture for sideways-walking shore crabs (Carcinus maenas model).
 *
 * Zero Node-only imports; runs identically in Node (tsx/Vitest) and headless
 * Three.js environments without modifying production thresholds or ROM.
 */

import * as THREE from 'three';
import { BoidSimulation4D } from '../simulation/boids4D';
import { MicroFaunaSimulation } from '../simulation/microFauna';
import type { ProceduralFloraSimulation } from '../simulation/flora';
import { MicroFaunaRenderer } from '../rendering/microFaunaRender';
import { CRAB_GAIT_CONFIG } from '../simulation/crabGait';
import {
  CRAB_HINGE_LIMITS,
  CRAB_IK_OPERATIONAL_LIMITS,
  CRAB_LEG_LENGTH_SCALE,
  CRAB_TC_ROM_RAD,
  CRAB_WALKING_LEG_ANATOMY,
  getCrabHingeConstraint,
  type CrabLegRig,
} from './CrabLegArticulation';
import { readCrabSocketTangentCoordinates } from './CrabDlsIKSolver';
import { readCrabHingeCoordinate } from './CrabHingeCoordinates';

export const CRAB_BASELINE_SCHEMA_VERSION = '1.0.0';
export const CRAB_BASELINE_DEFAULT_SEED = 41027;
export const CRAB_BASELINE_DT = 1 / 60;

export const CRAB_BASELINE_GATES = {
  maxTipToTargetResidual: 0.08,
  maxStanceTipToAnchorError: 0.08,
  maxStanceAnchorDrift: 1e-6,
  maxAdjacentBoneDeltaAtDt60: Math.min(0.30, 18 * CRAB_BASELINE_DT),
  maxTcPolarRad: 0.34,
  maxSegmentLengthError: 1e-4,
  maxFrame0ProximalRiseToHorizontalRatio: 0.25,
  minFrame0ProximalRise: 0.035,
  minFrame0ProximalHorizontal: 0.30,
  declaredNumericTolerance: 1e-9,
} as const;

export type TerrainFixtureKind = 'flat' | 'undulating' | 'walkable_step';

export interface CrabScenarioDefinition {
  id: string;
  label: string;
  species: 'shore_crab';
  seed: number;
  dt: number;
  frameCount: number;
  sampleStride: number;
  state: 'foraging' | 'eating';
  speed: number;
  moveDirSign: -1 | 1;
  headingRad: number;
  startX: number;
  startZ: number;
  terrainKind: TerrainFixtureKind;
  terrainNotes: string;
}

export interface JointAngleSnapshot {
  tcU: number;
  tcV: number;
  tcPolar: number;
  cb: number;
  bm: number;
  mc: number;
  cp: number;
  pd: number;
}

export interface LegFrameTelemetry {
  side: -1 | 1;
  pairIndex: number;
  chainName: string;
  inSwing: boolean;
  anchorValid: boolean;
  limbPhase: number;
  swingFraction: number;
  targetWorld: [number, number, number];
  tipWorld: [number, number, number];
  stanceAnchorWorld: [number, number, number];
  substrateY: number;
  substrateClearance: number;
  tipToTargetResidual: number;
  tipToAnchorError: number;
  maxBoneDeltaRad: number;
  segmentLengths: [number, number, number, number, number, number];
  maxSegmentLengthError: number;
  joints: JointAngleSnapshot;
}

export interface ScenarioFrameSample {
  frame: number;
  timeSec: number;
  gaitPhase: number;
  bodyPos: [number, number, number];
  headingRad: number;
  legs: LegFrameTelemetry[];
}

export interface LegScenarioSummary {
  side: -1 | 1;
  pairIndex: number;
  chainName: string;
  swingFrames: number;
  stanceFrames: number;
  swingTransitions: number;
  touchdownTransitions: number;
  maxTipToTargetResidual: number;
  meanTipToTargetResidual: number;
  maxStanceTipToAnchorError: number;
  maxStanceAnchorDrift: number;
  maxBoneDeltaRad: number;
  maxTcPolarRad: number;
  maxSegmentLengthError: number;
  frame0ProximalHorizontal: number;
  frame0ProximalRise: number;
  frame0ProximalRiseRatio: number;
  residualGateExceededFrames: number;
  stanceErrorGateExceededFrames: number;
  continuityGateExceededFrames: number;
  tcPolarGateExceededFrames: number;
}

export interface StopRuleDeficitRecord {
  scenarioId: string;
  metric:
    | 'tip_to_target_residual'
    | 'stance_tip_to_anchor_error'
    | 'stance_anchor_drift'
    | 'bone_delta_rad'
    | 'tc_polar_rad'
    | 'segment_length_error'
    | 'frame0_proximal_knee_slope';
  gateThreshold: number;
  observedValue: number;
  frame: number;
  side: -1 | 1;
  pairIndex: number;
  chainName: string;
  details: string;
}

export interface CrabScenarioReport {
  definition: CrabScenarioDefinition;
  solverName: string;
  legCount: number;
  allBodiesFinite: boolean;
  maxTipToTargetResidual: number;
  meanTipToTargetResidual: number;
  maxStanceTipToAnchorError: number;
  maxStanceAnchorDrift: number;
  maxBoneDeltaRad: number;
  maxTcPolarRad: number;
  maxSegmentLengthError: number;
  maxFrame0ProximalRiseRatio: number;
  gateStatus: 'PASS' | 'FAIL';
  perLegSummary: LegScenarioSummary[];
  stopRuleDeficits: StopRuleDeficitRecord[];
  trajectorySamples: ScenarioFrameSample[];
}

export interface CrabBaselineReport {
  schemaVersion: string;
  reportId: string;
  repositoryRevision: string;
  determinismContract: {
    prngAlgorithm: 'mul-lcg-32';
    defaultSeed: number;
    fixedDtSec: number;
    quantizedDecimals: number;
    declaredNumericTolerance: number;
    notes: string;
  };
  anatomySnapshot: {
    scale: number;
    referenceTcRomRad: number;
    podomereLengths: ReadonlyArray<{ id: string; segmentLength: number }>;
    hingeOperationalLimits: typeof CRAB_IK_OPERATIONAL_LIMITS;
    hingeAnatomicalLimits: typeof CRAB_HINGE_LIMITS;
    gaitConfig: typeof CRAB_GAIT_CONFIG.shore_crab;
  };
  gates: typeof CRAB_BASELINE_GATES;
  coverage: {
    scenarioCount: number;
    legPairsCovered: number[];
    sidesCovered: Array<-1 | 1>;
    travelDirectionsCovered: Array<-1 | 1>;
    speedsCovered: number[];
    terrainKindsCovered: TerrainFixtureKind[];
    headingsRadCovered: number[];
  };
  summary: {
    scenariosPassed: number;
    scenariosFailed: number;
    totalFramesSimulated: number;
    totalDeficitCategories: number;
    overallMaxTipToTargetResidual: number;
    overallMaxBoneDeltaRad: number;
    overallMaxTcPolarRad: number;
    overallMaxSegmentLengthError: number;
    overallMaxFrame0ProximalRiseRatio: number;
  };
  deficits: StopRuleDeficitRecord[];
  scenarios: CrabScenarioReport[];
}

type SolverConstraintLike = {
  _limits?: [number, number] | null;
  _polar?: [number, number] | null;
  _lastConstrainedAngle?: number | null;
  _boneDir?: THREE.Vector3;
  _swingFront?: THREE.Vector3;
  _swingRight?: THREE.Vector3;
  _swingUp?: THREE.Vector3;
};

type SolverLike = {
  constructor: { name: string };
  skeleton: THREE.Skeleton;
  _bindQuats: THREE.Quaternion[];
  _invBindQuats: THREE.Quaternion[];
  chains: Array<{
    name: string;
    chain: number[];
    constraints: Array<SolverConstraintLike | null>;
  }>;
};

type CrabRenderNodeLike = {
  group: THREE.Group;
  crabArticulation?: {
    legs: CrabLegRig[];
    skeleton: THREE.Skeleton;
    solver: SolverLike;
  };
};

const QUANTIZED_DECIMALS = 9;
const QUANTIZE_FACTOR = 10 ** QUANTIZED_DECIMALS;

function roundDeterministic(value: number): number {
  if (!Number.isFinite(value)) return value;
  const rounded = Math.round(value * QUANTIZE_FACTOR) / QUANTIZE_FACTOR;
  return Object.is(rounded, -0) ? 0 : rounded;
}

function roundVec3(vec: THREE.Vector3): [number, number, number] {
  return [roundDeterministic(vec.x), roundDeterministic(vec.y), roundDeterministic(vec.z)];
}

function worldPosition(object: THREE.Object3D): THREE.Vector3 {
  return object.getWorldPosition(new THREE.Vector3());
}

/**
 * Deterministic canonical suite covering:
 * - all 4 leg pairs x both sides (8 legs) in every scenario
 * - both sideways travel directions (+1 and -1)
 * - stationary, slow, nominal, and fast speeds
 * - flat, undulating, and walkable-rock stepped terrain
 * - five representative headings (0, pi/4, pi/2, pi, -3pi/4)
 */
export const CRAB_BASELINE_SCENARIOS: ReadonlyArray<CrabScenarioDefinition> = [
  {
    id: 'flat_nominal_dir_pos_h0',
    label: 'Flat seabed, nominal cruise, dir +1 (right-leading), heading 0',
    species: 'shore_crab',
    seed: CRAB_BASELINE_DEFAULT_SEED,
    dt: CRAB_BASELINE_DT,
    frameCount: 120,
    sampleStride: 15,
    state: 'foraging',
    speed: 0.36,
    moveDirSign: 1,
    headingRad: 0,
    startX: 0,
    startZ: 0,
    terrainKind: 'flat',
    terrainNotes: 'Constant flat seabed at y = -6.6',
  },
  {
    id: 'flat_nominal_dir_neg_h0',
    label: 'Flat seabed, nominal cruise, dir -1 (left-leading), heading 0',
    species: 'shore_crab',
    seed: CRAB_BASELINE_DEFAULT_SEED,
    dt: CRAB_BASELINE_DT,
    frameCount: 120,
    sampleStride: 15,
    state: 'foraging',
    speed: 0.36,
    moveDirSign: -1,
    headingRad: 0,
    startX: 0,
    startZ: 0,
    terrainKind: 'flat',
    terrainNotes: 'Constant flat seabed at y = -6.6 with swapped leading/trailing sides',
  },
  {
    id: 'flat_stationary_eating',
    label: 'Flat seabed, stationary eating posture, speed 0',
    species: 'shore_crab',
    seed: CRAB_BASELINE_DEFAULT_SEED,
    dt: CRAB_BASELINE_DT,
    frameCount: 30,
    sampleStride: 10,
    state: 'eating',
    speed: 0,
    moveDirSign: 1,
    headingRad: 0,
    startX: 0,
    startZ: 0,
    terrainKind: 'flat',
    terrainNotes: 'Constant flat seabed at y = -6.6 while stationary (isMoving = false)',
  },
  {
    id: 'flat_slow_dir_pos_h0',
    label: 'Flat seabed, slow walk (0.18), dir +1, heading 0',
    species: 'shore_crab',
    seed: CRAB_BASELINE_DEFAULT_SEED,
    dt: CRAB_BASELINE_DT,
    frameCount: 220,
    sampleStride: 25,
    state: 'foraging',
    speed: 0.18,
    moveDirSign: 1,
    headingRad: 0,
    startX: 0,
    startZ: 0,
    terrainKind: 'flat',
    terrainNotes: 'Constant flat seabed at y = -6.6; 220 frames covers > 1 slow cycle',
  },
  {
    id: 'flat_fast_dir_pos_h0',
    label: 'Flat seabed, fast walk (0.56), dir +1, heading 0',
    species: 'shore_crab',
    seed: CRAB_BASELINE_DEFAULT_SEED,
    dt: CRAB_BASELINE_DT,
    frameCount: 80,
    sampleStride: 10,
    state: 'foraging',
    speed: 0.56,
    moveDirSign: 1,
    headingRad: 0,
    startX: 0,
    startZ: 0,
    terrainKind: 'flat',
    terrainNotes: 'Constant flat seabed at y = -6.6; 80 frames covers > 1 fast cycle',
  },
  {
    id: 'flat_heading_pi_4',
    label: 'Flat seabed, nominal cruise, dir +1, heading pi/4',
    species: 'shore_crab',
    seed: CRAB_BASELINE_DEFAULT_SEED,
    dt: CRAB_BASELINE_DT,
    frameCount: 105,
    sampleStride: 15,
    state: 'foraging',
    speed: 0.36,
    moveDirSign: 1,
    headingRad: Math.PI / 4,
    startX: 0,
    startZ: 0,
    terrainKind: 'flat',
    terrainNotes: 'Constant flat seabed at y = -6.6; body-aligned velocity rotated by pi/4',
  },
  {
    id: 'flat_heading_pi_2',
    label: 'Flat seabed, nominal cruise, dir +1, heading pi/2',
    species: 'shore_crab',
    seed: CRAB_BASELINE_DEFAULT_SEED,
    dt: CRAB_BASELINE_DT,
    frameCount: 105,
    sampleStride: 15,
    state: 'foraging',
    speed: 0.36,
    moveDirSign: 1,
    headingRad: Math.PI / 2,
    startX: 0,
    startZ: 0,
    terrainKind: 'flat',
    terrainNotes: 'Constant flat seabed at y = -6.6; body-aligned velocity rotated by pi/2',
  },
  {
    id: 'flat_heading_pi',
    label: 'Flat seabed, nominal cruise, dir +1, heading pi',
    species: 'shore_crab',
    seed: CRAB_BASELINE_DEFAULT_SEED,
    dt: CRAB_BASELINE_DT,
    frameCount: 105,
    sampleStride: 15,
    state: 'foraging',
    speed: 0.36,
    moveDirSign: 1,
    headingRad: Math.PI,
    startX: 0,
    startZ: 0,
    terrainKind: 'flat',
    terrainNotes: 'Constant flat seabed at y = -6.6; body-aligned velocity rotated by pi',
  },
  {
    id: 'flat_heading_neg_3pi_4',
    label: 'Flat seabed, nominal cruise, dir +1, heading -3pi/4',
    species: 'shore_crab',
    seed: CRAB_BASELINE_DEFAULT_SEED,
    dt: CRAB_BASELINE_DT,
    frameCount: 105,
    sampleStride: 15,
    state: 'foraging',
    speed: 0.36,
    moveDirSign: 1,
    headingRad: -3 * Math.PI / 4,
    startX: 0,
    startZ: 0,
    terrainKind: 'flat',
    terrainNotes: 'Constant flat seabed at y = -6.6; body-aligned velocity rotated by -3pi/4',
  },
  {
    id: 'irregular_undulating_seabed',
    label: 'Undulating analytical seabed, nominal cruise, dir +1, heading 0.2',
    species: 'shore_crab',
    seed: CRAB_BASELINE_DEFAULT_SEED,
    dt: CRAB_BASELINE_DT,
    frameCount: 120,
    sampleStride: 15,
    state: 'foraging',
    speed: 0.36,
    moveDirSign: 1,
    headingRad: 0.2,
    startX: -0.4,
    startZ: 0.15,
    terrainKind: 'undulating',
    terrainNotes: 'Continuous wavy heightfield y = -6.45 + 0.08 * sin(1.7x) * cos(1.3z)',
  },
  {
    id: 'irregular_walkable_step',
    label: 'Flat seabed + elevated registered walkable rock slab (TerrainContactIndex)',
    species: 'shore_crab',
    seed: CRAB_BASELINE_DEFAULT_SEED,
    dt: CRAB_BASELINE_DT,
    frameCount: 120,
    sampleStride: 15,
    state: 'foraging',
    speed: 0.36,
    moveDirSign: 1,
    headingRad: 0,
    startX: -0.45,
    startZ: 0,
    terrainKind: 'walkable_step',
    terrainNotes: 'Flat base y = -6.6 with BVH-registered walkable rock plane (+0.035 step)',
  },
];

function createScenarioHeightResolver(
  terrainKind: TerrainFixtureKind,
): (x: number, z: number, sampledY: number) => number {
  if (terrainKind === 'flat') {
    return () => -6.6;
  }
  if (terrainKind === 'undulating') {
    return (x: number, z: number) => -6.45 + 0.08 * Math.sin(x * 1.7) * Math.cos(z * 1.3);
  }
  return (_x: number, _z: number, sampledY: number) => Math.max(-6.6, sampledY);
}

function readLegJointAngles(
  leg: CrabLegRig,
  solver: SolverLike,
): JointAngleSnapshot {
  const chain = solver.chains.find((entry) => entry.name === leg.chainName);
  if (!chain || chain.chain.length !== 7) {
    throw new Error(`Expected 7-frame solver chain for ${leg.chainName}`);
  }
  const hingeNames = ['dactylus', 'propodus', 'carpus', 'merus', 'basiischium'] as const;
  const readHinge = (arrayIndex: number): number => {
    const jointIndex = arrayIndex + 1;
    const boneIndex = chain.chain[jointIndex]!;
    const constraint = chain.constraints[jointIndex]!;
    const bone = solver.skeleton.bones[boneIndex]!;
    const authored = getCrabHingeConstraint(hingeNames[arrayIndex]!, leg.side as -1 | 1, true) as {
      min: number;
      max: number;
    };
    let min = constraint._limits?.[0] ?? authored.min;
    let max = constraint._limits?.[1] ?? authored.max;
    if (min > max) max += Math.PI * 2;
    const ref = constraint._lastConstrainedAngle ?? (min + max) * 0.5;
    return readCrabHingeCoordinate(
      bone.quaternion,
      {
        boneDirection: constraint._boneDir!,
        swingFront: constraint._swingFront!,
        swingRight: constraint._swingRight!,
        swingUp: constraint._swingUp!,
        bindRotation: solver._bindQuats[boneIndex]!,
        inverseBindRotation: solver._invBindQuats[boneIndex]!,
      },
      ref,
    );
  };

  const socketIndex = chain.chain[6]!;
  const socketConstraint = chain.constraints[6]!;
  const socketBone = solver.skeleton.bones[socketIndex]!;
  const [tcU, tcV] = readCrabSocketTangentCoordinates(
    socketBone.quaternion,
    solver._invBindQuats[socketIndex]!,
    {
      _boneDir: socketConstraint._boneDir!,
      _swingFront: socketConstraint._swingFront!,
      _swingRight: socketConstraint._swingRight!,
      _swingUp: socketConstraint._swingUp!,
    },
  );

  return {
    tcU: roundDeterministic(tcU),
    tcV: roundDeterministic(tcV),
    tcPolar: roundDeterministic(Math.hypot(tcU, tcV)),
    pd: roundDeterministic(readHinge(0)),
    cp: roundDeterministic(readHinge(1)),
    mc: roundDeterministic(readHinge(2)),
    bm: roundDeterministic(readHinge(3)),
    cb: roundDeterministic(readHinge(4)),
  };
}

export function runCrabBaselineScenario(scenario: CrabScenarioDefinition): CrabScenarioReport {
  const originalRandom = Math.random;
  let randomState = scenario.seed >>> 0;
  Math.random = () => {
    randomState = (Math.imul(1664525, randomState) + 1013904223) >>> 0;
    return randomState / 0x1_0000_0000;
  };

  const boid = new BoidSimulation4D(scenario.seed);
  boid.obstacles = [];
  boid.extraObstacles = [];
  boid.boids.length = 0;
  boid.foodPellets.length = 0;
  const flora = {
    width: 512,
    height: 256,
    cleanRadius: () => undefined,
  } as unknown as ProceduralFloraSimulation;

  const sim = new MicroFaunaSimulation(boid, flora);
  sim.setPopulationCounts({ crabs: 1, snails: 0, shrimp: 0, medusae: 0 });
  sim.crabFootingHeightResolver = createScenarioHeightResolver(scenario.terrainKind);

  const scene = new THREE.Scene();
  const renderer = new MicroFaunaRenderer(scene, sim);

  try {
    let stepPlatform: THREE.Mesh | null = null;
    if (scenario.terrainKind === 'walkable_step') {
      stepPlatform = new THREE.Mesh(
        new THREE.PlaneGeometry(1.6, 2.2),
        new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }),
      );
      stepPlatform.rotation.x = -Math.PI / 2;
      stepPlatform.position.set(0.2, -6.565, 0);
      stepPlatform.updateMatrixWorld(true);
      scene.add(stepPlatform);
      renderer.registerWalkableSurface(stepPlatform);
    }

    const crab = sim.entities.find((entity) => entity.species === 'shore_crab');
    if (!crab) {
      throw new Error('Failed to spawn shore_crab entity in baseline fixture');
    }

    const vxConst = scenario.speed > 0
      ? scenario.moveDirSign * scenario.speed * Math.cos(scenario.headingRad)
      : 0;
    const vzConst = scenario.speed > 0
      ? -scenario.moveDirSign * scenario.speed * Math.sin(scenario.headingRad)
      : 0;

    crab.state = scenario.state;
    crab.stateTimer = 1000;
    crab.x = scenario.startX;
    crab.z = scenario.startZ;
    crab.rotationY = scenario.headingRad;
    crab.pitch = 0;
    crab.roll = 0;
    crab.vx = vxConst;
    crab.vz = vzConst;
    crab.crabMoveDirSign = scenario.moveDirSign;
    crab.crabGaitPhase = 0;
    crab.sizeScale = 1.15;

    const nodes = (renderer as unknown as { nodes: Map<string, CrabRenderNodeLike> }).nodes;
    const expectedPodomeres = [0.14, 0.11, 0.32, 0.09, 0.23, 0.26] as const;

    type LegAccum = {
      side: -1 | 1;
      pairIndex: number;
      chainName: string;
      swingFrames: number;
      stanceFrames: number;
      swingTransitions: number;
      touchdownTransitions: number;
      maxTipToTargetResidual: number;
      sumResidual: number;
      maxStanceTipToAnchorError: number;
      maxStanceAnchorDrift: number;
      maxBoneDeltaRad: number;
      maxTcPolarRad: number;
      maxSegmentLengthError: number;
      frame0ProximalHorizontal: number;
      frame0ProximalRise: number;
      frame0ProximalRiseRatio: number;
      residualGateExceededFrames: number;
      stanceErrorGateExceededFrames: number;
      continuityGateExceededFrames: number;
      tcPolarGateExceededFrames: number;
      prevWasSwing: boolean | null;
      prevAnchorValid: boolean;
      prevAnchor: THREE.Vector3;
      prevBoneQuats: THREE.Quaternion[] | null;
    };

    const legAccums = new Map<string, LegAccum>();
    const deficits: StopRuleDeficitRecord[] = [];
    const peakResidualDeficitByLeg = new Map<string, StopRuleDeficitRecord>();
    const peakStanceDeficitByLeg = new Map<string, StopRuleDeficitRecord>();
    const trajectorySamples: ScenarioFrameSample[] = [];

    let solverName = 'unknown';
    let allBodiesFinite = true;
    const frameCap = Math.min(0.30, 18 * scenario.dt);

    for (let frame = 0; frame < scenario.frameCount; frame++) {
      crab.state = scenario.state;
      crab.stateTimer = 1000;
      crab.vx = vxConst;
      crab.vz = vzConst;
      crab.rotationY = scenario.headingRad;
      crab.crabMoveDirSign = scenario.moveDirSign;
      if (scenario.terrainKind !== 'walkable_step') {
        crab.targetX = crab.x + vxConst * 10;
        crab.targetZ = crab.z + vzConst * 10;
      }

      sim.update(scenario.dt);

      // Re-assert exact prescribed kinematic cruise state while keeping
      // authoritative sim-derived position (x, y, z), terrain attitude, and gait phase.
      crab.state = scenario.state;
      crab.vx = vxConst;
      crab.vz = vzConst;
      crab.rotationY = scenario.headingRad;
      crab.crabMoveDirSign = scenario.moveDirSign;

      renderer.update(scenario.dt);

      const node = nodes.get(crab.id);
      if (!node || !node.crabArticulation) {
        throw new Error(`Missing crabArticulation for entity ${crab.id}`);
      }
      node.group.updateWorldMatrix(true, true);
      const rig = node.crabArticulation;
      solverName = rig.solver.constructor.name;

      if (!Number.isFinite(crab.x + crab.y + crab.z + crab.rotationY + crab.pitch + crab.roll)) {
        allBodiesFinite = false;
      }

      const captureSample =
        frame === 0 ||
        frame === scenario.frameCount - 1 ||
        frame % scenario.sampleStride === 0;
      const frameLegs: LegFrameTelemetry[] = [];

      for (const leg of rig.legs) {
        let accum = legAccums.get(leg.chainName);
        if (!accum) {
          accum = {
            side: leg.side as -1 | 1,
            pairIndex: leg.pairIndex,
            chainName: leg.chainName,
            swingFrames: 0,
            stanceFrames: 0,
            swingTransitions: 0,
            touchdownTransitions: 0,
            maxTipToTargetResidual: 0,
            sumResidual: 0,
            maxStanceTipToAnchorError: 0,
            maxStanceAnchorDrift: 0,
            maxBoneDeltaRad: 0,
            maxTcPolarRad: 0,
            maxSegmentLengthError: 0,
            frame0ProximalHorizontal: 0,
            frame0ProximalRise: 0,
            frame0ProximalRiseRatio: 0,
            residualGateExceededFrames: 0,
            stanceErrorGateExceededFrames: 0,
            continuityGateExceededFrames: 0,
            tcPolarGateExceededFrames: 0,
            prevWasSwing: null,
            prevAnchorValid: false,
            prevAnchor: new THREE.Vector3(),
            prevBoneQuats: null,
          };
          legAccums.set(leg.chainName, accum);
        }

        const legBones = [
          leg.coxaGroup,
          leg.basiischiumBone,
          leg.merusBone,
          leg.kneeGroup,
          leg.propodusBone,
          leg.ankleGroup,
          leg.footTipGroup,
        ] as const;

        const targetWorldVec = worldPosition(leg.target);
        const tipWorldVec = worldPosition(leg.footTipGroup);
        if (
          ![
            targetWorldVec.x,
            targetWorldVec.y,
            targetWorldVec.z,
            tipWorldVec.x,
            tipWorldVec.y,
            tipWorldVec.z,
          ].every(Number.isFinite)
        ) {
          allBodiesFinite = false;
        }

        const substrateY = sim.crabFootingHeightResolver
          ? sim.crabFootingHeightResolver(
              tipWorldVec.x,
              tipWorldVec.z,
              stepPlatform &&
                Math.abs(tipWorldVec.x - stepPlatform.position.x) <= 0.8 &&
                Math.abs(tipWorldVec.z - stepPlatform.position.z) <= 1.1
                ? stepPlatform.position.y
                : -6.6,
            )
          : -6.6;

        const residual = tipWorldVec.distanceTo(targetWorldVec);
        const tipToAnchorError = leg.anchorValid
          ? tipWorldVec.distanceTo(leg.stanceAnchorWorld)
          : residual;

        const legScale = node.group.scale.x * CRAB_LEG_LENGTH_SCALE;
        const segmentLengths: number[] = [];
        let maxSegErr = 0;
        for (let s = 0; s < 6; s++) {
          const d = worldPosition(legBones[s]!).distanceTo(worldPosition(legBones[s + 1]!));
          const expected = expectedPodomeres[s]! * legScale;
          segmentLengths.push(roundDeterministic(d));
          maxSegErr = Math.max(maxSegErr, Math.abs(d - expected));
        }

        let maxBoneDelta = 0;
        if (frame >= 1 && accum.prevBoneQuats) {
          for (let b = 0; b < legBones.length; b++) {
            const delta = legBones[b]!.quaternion.angleTo(accum.prevBoneQuats[b]!);
            maxBoneDelta = Math.max(maxBoneDelta, delta);
          }
        }
        accum.prevBoneQuats = legBones.map((b) => b.quaternion.clone());

        const joints = readLegJointAngles(leg, rig.solver);

        if (frame === 0) {
          const socket = worldPosition(leg.coxaGroup);
          const knee = worldPosition(leg.kneeGroup);
          const horiz = Math.hypot(knee.x - socket.x, knee.z - socket.z);
          const rise = knee.y - socket.y;
          const ratio = horiz > 1e-8 ? rise / horiz : 0;
          accum.frame0ProximalHorizontal = horiz;
          accum.frame0ProximalRise = rise;
          accum.frame0ProximalRiseRatio = ratio;
          if (ratio >= CRAB_BASELINE_GATES.maxFrame0ProximalRiseToHorizontalRatio) {
            deficits.push({
              scenarioId: scenario.id,
              metric: 'frame0_proximal_knee_slope',
              gateThreshold: CRAB_BASELINE_GATES.maxFrame0ProximalRiseToHorizontalRatio,
              observedValue: roundDeterministic(ratio),
              frame,
              side: leg.side as -1 | 1,
              pairIndex: leg.pairIndex,
              chainName: leg.chainName,
              details: `Frame-0 proximal rise/horizontal = ${ratio.toFixed(6)} >= ${CRAB_BASELINE_GATES.maxFrame0ProximalRiseToHorizontalRatio}`,
            });
          }
        }

        if (leg.wasSwing) {
          accum.swingFrames++;
        } else {
          accum.stanceFrames++;
          if (accum.prevWasSwing === false && accum.prevAnchorValid && leg.anchorValid) {
            const drift = leg.stanceAnchorWorld.distanceTo(accum.prevAnchor);
            accum.maxStanceAnchorDrift = Math.max(accum.maxStanceAnchorDrift, drift);
            if (scenario.speed > 0.035 && drift > CRAB_BASELINE_GATES.maxStanceAnchorDrift) {
              deficits.push({
                scenarioId: scenario.id,
                metric: 'stance_anchor_drift',
                gateThreshold: CRAB_BASELINE_GATES.maxStanceAnchorDrift,
                observedValue: roundDeterministic(drift),
                frame,
                side: leg.side as -1 | 1,
                pairIndex: leg.pairIndex,
                chainName: leg.chainName,
                details: `Consecutive stance anchor drifted by ${drift.toExponential(4)} > ${CRAB_BASELINE_GATES.maxStanceAnchorDrift}`,
              });
            }
          }
          accum.maxStanceTipToAnchorError = Math.max(accum.maxStanceTipToAnchorError, tipToAnchorError);
          if (tipToAnchorError > CRAB_BASELINE_GATES.maxStanceTipToAnchorError) {
            accum.stanceErrorGateExceededFrames++;
            const existing = peakStanceDeficitByLeg.get(leg.chainName);
            if (!existing || tipToAnchorError > existing.observedValue) {
              peakStanceDeficitByLeg.set(leg.chainName, {
                scenarioId: scenario.id,
                metric: 'stance_tip_to_anchor_error',
                gateThreshold: CRAB_BASELINE_GATES.maxStanceTipToAnchorError,
                observedValue: roundDeterministic(tipToAnchorError),
                frame,
                side: leg.side as -1 | 1,
                pairIndex: leg.pairIndex,
                chainName: leg.chainName,
                details: `Peak stance contact error > ${CRAB_BASELINE_GATES.maxStanceTipToAnchorError} at frame ${frame}`,
              });
            }
          }
        }

        if (accum.prevWasSwing === false && leg.wasSwing) accum.swingTransitions++;
        if (accum.prevWasSwing === true && !leg.wasSwing) accum.touchdownTransitions++;
        accum.prevWasSwing = leg.wasSwing;
        accum.prevAnchorValid = leg.anchorValid;
        accum.prevAnchor.copy(leg.stanceAnchorWorld);

        accum.maxTipToTargetResidual = Math.max(accum.maxTipToTargetResidual, residual);
        accum.sumResidual += residual;
        accum.maxBoneDeltaRad = Math.max(accum.maxBoneDeltaRad, maxBoneDelta);
        accum.maxTcPolarRad = Math.max(accum.maxTcPolarRad, joints.tcPolar);
        accum.maxSegmentLengthError = Math.max(accum.maxSegmentLengthError, maxSegErr);

        if (residual > CRAB_BASELINE_GATES.maxTipToTargetResidual) {
          accum.residualGateExceededFrames++;
          const existing = peakResidualDeficitByLeg.get(leg.chainName);
          if (!existing || residual > existing.observedValue) {
            peakResidualDeficitByLeg.set(leg.chainName, {
              scenarioId: scenario.id,
              metric: 'tip_to_target_residual',
              gateThreshold: CRAB_BASELINE_GATES.maxTipToTargetResidual,
              observedValue: roundDeterministic(residual),
              frame,
              side: leg.side as -1 | 1,
              pairIndex: leg.pairIndex,
              chainName: leg.chainName,
              details: `Peak terminal target residual > ${CRAB_BASELINE_GATES.maxTipToTargetResidual} at frame ${frame}`,
            });
          }
        }
        if (maxBoneDelta > frameCap + 1e-5) {
          accum.continuityGateExceededFrames++;
          deficits.push({
            scenarioId: scenario.id,
            metric: 'bone_delta_rad',
            gateThreshold: roundDeterministic(frameCap),
            observedValue: roundDeterministic(maxBoneDelta),
            frame,
            side: leg.side as -1 | 1,
            pairIndex: leg.pairIndex,
            chainName: leg.chainName,
            details: `Adjacent-frame bone rotation exceeded ${frameCap.toFixed(6)} rad`,
          });
        }
        if (joints.tcPolar > CRAB_BASELINE_GATES.maxTcPolarRad + 1e-5) {
          accum.tcPolarGateExceededFrames++;
          deficits.push({
            scenarioId: scenario.id,
            metric: 'tc_polar_rad',
            gateThreshold: CRAB_BASELINE_GATES.maxTcPolarRad,
            observedValue: joints.tcPolar,
            frame,
            side: leg.side as -1 | 1,
            pairIndex: leg.pairIndex,
            chainName: leg.chainName,
            details: `TC polar radius exceeded ${CRAB_BASELINE_GATES.maxTcPolarRad} rad`,
          });
        }
        if (maxSegErr > CRAB_BASELINE_GATES.maxSegmentLengthError) {
          deficits.push({
            scenarioId: scenario.id,
            metric: 'segment_length_error',
            gateThreshold: CRAB_BASELINE_GATES.maxSegmentLengthError,
            observedValue: roundDeterministic(maxSegErr),
            frame,
            side: leg.side as -1 | 1,
            pairIndex: leg.pairIndex,
            chainName: leg.chainName,
            details: `Podomere segment length drifted by ${maxSegErr.toExponential(3)}`,
          });
        }

        if (captureSample) {
          const gait = crab.crabGaitPhase ?? 0;
          const limbPhase = ((gait / (Math.PI * 2) + leg.phaseOffset) % 1 + 1) % 1;
          frameLegs.push({
            side: leg.side as -1 | 1,
            pairIndex: leg.pairIndex,
            chainName: leg.chainName,
            inSwing: leg.wasSwing,
            anchorValid: leg.anchorValid,
            limbPhase: roundDeterministic(limbPhase),
            swingFraction: roundDeterministic(leg.swingFraction),
            targetWorld: roundVec3(targetWorldVec),
            tipWorld: roundVec3(tipWorldVec),
            stanceAnchorWorld: roundVec3(leg.stanceAnchorWorld),
            substrateY: roundDeterministic(substrateY),
            substrateClearance: roundDeterministic(tipWorldVec.y - substrateY),
            tipToTargetResidual: roundDeterministic(residual),
            tipToAnchorError: roundDeterministic(tipToAnchorError),
            maxBoneDeltaRad: roundDeterministic(maxBoneDelta),
            segmentLengths: segmentLengths as [number, number, number, number, number, number],
            maxSegmentLengthError: roundDeterministic(maxSegErr),
            joints,
          });
        }
      }

      if (captureSample) {
        trajectorySamples.push({
          frame,
          timeSec: roundDeterministic((frame + 1) * scenario.dt),
          gaitPhase: roundDeterministic(crab.crabGaitPhase ?? 0),
          bodyPos: [roundDeterministic(crab.x), roundDeterministic(crab.y), roundDeterministic(crab.z)],
          headingRad: roundDeterministic(crab.rotationY),
          legs: frameLegs,
        });
      }
    }

    for (const record of peakResidualDeficitByLeg.values()) {
      deficits.push(record);
    }
    for (const record of peakStanceDeficitByLeg.values()) {
      deficits.push(record);
    }

    const perLegSummary: LegScenarioSummary[] = Array.from(legAccums.values()).map((accum) => ({
      side: accum.side,
      pairIndex: accum.pairIndex,
      chainName: accum.chainName,
      swingFrames: accum.swingFrames,
      stanceFrames: accum.stanceFrames,
      swingTransitions: accum.swingTransitions,
      touchdownTransitions: accum.touchdownTransitions,
      maxTipToTargetResidual: roundDeterministic(accum.maxTipToTargetResidual),
      meanTipToTargetResidual: roundDeterministic(accum.sumResidual / scenario.frameCount),
      maxStanceTipToAnchorError: roundDeterministic(accum.maxStanceTipToAnchorError),
      maxStanceAnchorDrift: roundDeterministic(accum.maxStanceAnchorDrift),
      maxBoneDeltaRad: roundDeterministic(accum.maxBoneDeltaRad),
      maxTcPolarRad: roundDeterministic(accum.maxTcPolarRad),
      maxSegmentLengthError: roundDeterministic(accum.maxSegmentLengthError),
      frame0ProximalHorizontal: roundDeterministic(accum.frame0ProximalHorizontal),
      frame0ProximalRise: roundDeterministic(accum.frame0ProximalRise),
      frame0ProximalRiseRatio: roundDeterministic(accum.frame0ProximalRiseRatio),
      residualGateExceededFrames: accum.residualGateExceededFrames,
      stanceErrorGateExceededFrames: accum.stanceErrorGateExceededFrames,
      continuityGateExceededFrames: accum.continuityGateExceededFrames,
      tcPolarGateExceededFrames: accum.tcPolarGateExceededFrames,
    }));

    // Replace first-occurrence residual/stance deficits with the leg's worst
    // observed value in the summary deficit list while retaining exact frame!
    const maxTipToTargetResidual = Math.max(...perLegSummary.map((l) => l.maxTipToTargetResidual));
    const meanTipToTargetResidual =
      perLegSummary.reduce((sum, l) => sum + l.meanTipToTargetResidual, 0) / perLegSummary.length;
    const maxStanceTipToAnchorError = Math.max(...perLegSummary.map((l) => l.maxStanceTipToAnchorError));
    const maxStanceAnchorDrift = Math.max(...perLegSummary.map((l) => l.maxStanceAnchorDrift));
    const maxBoneDeltaRad = Math.max(...perLegSummary.map((l) => l.maxBoneDeltaRad));
    const maxTcPolarRad = Math.max(...perLegSummary.map((l) => l.maxTcPolarRad));
    const maxSegmentLengthError = Math.max(...perLegSummary.map((l) => l.maxSegmentLengthError));
    const maxFrame0ProximalRiseRatio = Math.max(...perLegSummary.map((l) => l.frame0ProximalRiseRatio));

    return {
      definition: {
        ...scenario,
        headingRad: roundDeterministic(scenario.headingRad),
      },
      solverName,
      legCount: perLegSummary.length,
      allBodiesFinite,
      maxTipToTargetResidual: roundDeterministic(maxTipToTargetResidual),
      meanTipToTargetResidual: roundDeterministic(meanTipToTargetResidual),
      maxStanceTipToAnchorError: roundDeterministic(maxStanceTipToAnchorError),
      maxStanceAnchorDrift: roundDeterministic(maxStanceAnchorDrift),
      maxBoneDeltaRad: roundDeterministic(maxBoneDeltaRad),
      maxTcPolarRad: roundDeterministic(maxTcPolarRad),
      maxSegmentLengthError: roundDeterministic(maxSegmentLengthError),
      maxFrame0ProximalRiseRatio: roundDeterministic(maxFrame0ProximalRiseRatio),
      gateStatus: deficits.length === 0 ? 'PASS' : 'FAIL',
      perLegSummary,
      stopRuleDeficits: deficits,
      trajectorySamples,
    };
  } finally {
    renderer.destroy();
    Math.random = originalRandom;
  }
}

export function generateCrabBaselineReport(options?: {
  repositoryRevision?: string;
  scenarios?: ReadonlyArray<CrabScenarioDefinition>;
}): CrabBaselineReport {
  const scenarioDefs = options?.scenarios ?? CRAB_BASELINE_SCENARIOS;
  const scenarios = scenarioDefs.map((scenario) => runCrabBaselineScenario(scenario));
  const deficits = scenarios.flatMap((s) => s.stopRuleDeficits);

  const uniqueSorted = (values: number[]) =>
    Array.from(new Set(values.map((v) => roundDeterministic(v)))).sort((a, b) => a - b);

  const legPairsCovered = uniqueSorted(scenarios.flatMap((s) => s.perLegSummary.map((l) => l.pairIndex)));
  const sidesCovered = uniqueSorted(scenarios.flatMap((s) => s.perLegSummary.map((l) => l.side))) as Array<-1 | 1>;
  const travelDirectionsCovered = uniqueSorted(scenarios.map((s) => s.definition.moveDirSign)) as Array<-1 | 1>;
  const speedsCovered = uniqueSorted(scenarios.map((s) => s.definition.speed));
  const headingsRadCovered = uniqueSorted(scenarios.map((s) => s.definition.headingRad));
  const terrainKindsCovered = Array.from(new Set(scenarios.map((s) => s.definition.terrainKind)));

  const scenariosPassed = scenarios.filter((s) => s.gateStatus === 'PASS').length;
  const scenariosFailed = scenarios.length - scenariosPassed;

  return {
    schemaVersion: CRAB_BASELINE_SCHEMA_VERSION,
    reportId: `crab-0.3-shore-crab-${CRAB_BASELINE_DEFAULT_SEED}`,
    repositoryRevision: options?.repositoryRevision ?? 'working-tree-no-git',
    determinismContract: {
      prngAlgorithm: 'mul-lcg-32',
      defaultSeed: CRAB_BASELINE_DEFAULT_SEED,
      fixedDtSec: roundDeterministic(CRAB_BASELINE_DT),
      quantizedDecimals: QUANTIZED_DECIMALS,
      declaredNumericTolerance: CRAB_BASELINE_GATES.declaredNumericTolerance,
      notes: 'Wall-clock timestamps excluded so identical code, seed, and scenario configs regenerate bit-for-bit identically.',
    },
    anatomySnapshot: {
      scale: CRAB_LEG_LENGTH_SCALE,
      referenceTcRomRad: roundDeterministic(CRAB_TC_ROM_RAD),
      podomereLengths: (CRAB_WALKING_LEG_ANATOMY.podomeres ?? []).map((p) => ({
        id: p.id,
        segmentLength: roundDeterministic(p.segmentLength),
      })),
      hingeOperationalLimits: CRAB_IK_OPERATIONAL_LIMITS,
      hingeAnatomicalLimits: CRAB_HINGE_LIMITS,
      gaitConfig: CRAB_GAIT_CONFIG.shore_crab,
    },
    gates: CRAB_BASELINE_GATES,
    coverage: {
      scenarioCount: scenarios.length,
      legPairsCovered,
      sidesCovered,
      travelDirectionsCovered,
      speedsCovered,
      terrainKindsCovered,
      headingsRadCovered,
    },
    summary: {
      scenariosPassed,
      scenariosFailed,
      totalFramesSimulated: scenarios.reduce((sum, s) => sum + s.definition.frameCount, 0),
      totalDeficitCategories: new Set(deficits.map((d) => `${d.scenarioId}:${d.metric}`)).size,
      overallMaxTipToTargetResidual: roundDeterministic(
        Math.max(...scenarios.map((s) => s.maxTipToTargetResidual)),
      ),
      overallMaxBoneDeltaRad: roundDeterministic(
        Math.max(...scenarios.map((s) => s.maxBoneDeltaRad)),
      ),
      overallMaxTcPolarRad: roundDeterministic(
        Math.max(...scenarios.map((s) => s.maxTcPolarRad)),
      ),
      overallMaxSegmentLengthError: roundDeterministic(
        Math.max(...scenarios.map((s) => s.maxSegmentLengthError)),
      ),
      overallMaxFrame0ProximalRiseRatio: roundDeterministic(
        Math.max(...scenarios.map((s) => s.maxFrame0ProximalRiseRatio)),
      ),
    },
    deficits,
    scenarios,
  };
}

export function formatCrabBaselineJson(report: CrabBaselineReport): string {
  return JSON.stringify(report, null, 2) + '\n';
}
