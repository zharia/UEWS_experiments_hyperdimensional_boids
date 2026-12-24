/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  MicroFaunaCategory,
  MicroFaunaEntity,
  MicroFaunaPopulationConfig,
  MicroFaunaSpecies,
  MicroFaunaState,
} from '../types';
import { BoidSimulation4D } from './boids4D';
import { ProceduralFloraSimulation } from './flora';
import { aquariumAudio } from '../audio/aquariumAudio';
import { CRAB_GAIT_CONFIG, getCrabGaitDistanceCoefficient } from './crabGait';
import { LandscapeProjection } from '../landscape/LandscapeProjection';

/**
 * Calculates the exact seabed height at (x, z) to match the procedural sand dunes
 * or live 4D evolving landscape projection.
 */
export function getSandBedHeight(x: number, z: number): number {
  const activeProj = LandscapeProjection.getActive();
  if (activeProj) {
    return activeProj.getHeightAt(x, z);
  }
  const macroDunes = Math.sin(x * 0.25) * 0.35 + Math.cos(z * 0.4) * 0.25;
  const currentRipples = Math.sin(x * 1.6 + z * 0.8) * 0.12 + Math.cos(x * 2.4 - z * 1.2) * 0.06;
  const microHollows = Math.sin(x * 4.0 + z * 3.0) * 0.03;
  return -6.72 + macroDunes + currentRipples + microHollows;
}

export type MedusaSpecies = 'hydromedusa' | 'moon_jelly' | 'sea_nettle' | 'crown_jelly';

export interface MedusaLocomotionProfile {
  species: MedusaSpecies;
  displayName: string;
  sizeMin: number;
  sizeSpan: number;
  contractDuration: number;
  relaxMin: number;
  relaxSpan: number;
  escapeContractDuration: number;
  escapeRelaxDuration: number;
  kSpringContract: number;
  kSpringRelax: number;
  cDampContract: number;
  cDampRelax: number;
  bellAmp: number;
  parachuteFlare: number;
  thrustGain: number;
  refillBoost: number;
  negBuoyancy: number;
  baseDrag: number;
  minUpY: number;
  yawSpinRate: number;
  spiralStrength: number;
  spiralRate: number;
  preferredDepthBias: number;
}

export const MEDUSA_LOCOMOTION_PROFILES: Record<MedusaSpecies, MedusaLocomotionProfile> = {
  hydromedusa: {
    species: 'hydromedusa',
    displayName: 'Bioluminescent Hydromedusa',
    sizeMin: 0.85,
    sizeSpan: 0.30,
    contractDuration: 0.42,
    relaxMin: 1.25,
    relaxSpan: 0.95,
    escapeContractDuration: 0.28,
    escapeRelaxDuration: 0.46,
    kSpringContract: 88.0,
    kSpringRelax: 44.0,
    cDampContract: 12.0,
    cDampRelax: 5.4,
    bellAmp: 0.95,
    parachuteFlare: 0.0,
    thrustGain: 1.15,
    refillBoost: 0.24,
    negBuoyancy: 0.24,
    baseDrag: 0.62,
    minUpY: 0.62,
    yawSpinRate: 0.14,
    spiralStrength: 0.08,
    spiralRate: 0.45,
    preferredDepthBias: 0.0,
  },
  moon_jelly: {
    species: 'moon_jelly',
    displayName: 'Translucent Moon Jelly',
    sizeMin: 0.95,
    sizeSpan: 0.25,
    contractDuration: 0.52,
    relaxMin: 1.75,
    relaxSpan: 0.85,
    escapeContractDuration: 0.34,
    escapeRelaxDuration: 0.52,
    kSpringContract: 66.0,
    kSpringRelax: 30.0,
    cDampContract: 11.0,
    cDampRelax: 4.5,
    bellAmp: 0.85,
    parachuteFlare: -0.09,
    thrustGain: 1.08,
    refillBoost: 0.34,
    negBuoyancy: 0.14,
    baseDrag: 0.44,
    minUpY: 0.38,
    yawSpinRate: 0.09,
    spiralStrength: 0.16,
    spiralRate: 0.28,
    preferredDepthBias: 0.45,
  },
  sea_nettle: {
    species: 'sea_nettle',
    displayName: 'Pacific Sea Nettle',
    sizeMin: 1.02,
    sizeSpan: 0.22,
    contractDuration: 0.48,
    relaxMin: 1.90,
    relaxSpan: 0.95,
    escapeContractDuration: 0.30,
    escapeRelaxDuration: 0.48,
    kSpringContract: 96.0,
    kSpringRelax: 38.0,
    cDampContract: 12.5,
    cDampRelax: 4.9,
    bellAmp: 1.14,
    parachuteFlare: -0.10,
    thrustGain: 1.38,
    refillBoost: 0.28,
    negBuoyancy: 0.28,
    baseDrag: 0.68,
    minUpY: 0.66,
    yawSpinRate: 0.18,
    spiralStrength: 0.11,
    spiralRate: 0.36,
    preferredDepthBias: -0.15,
  },
  crown_jelly: {
    species: 'crown_jelly',
    displayName: 'Abyssal Crown Jelly',
    sizeMin: 0.80,
    sizeSpan: 0.20,
    contractDuration: 0.34,
    relaxMin: 0.78,
    relaxSpan: 0.50,
    escapeContractDuration: 0.22,
    escapeRelaxDuration: 0.34,
    kSpringContract: 118.0,
    kSpringRelax: 56.0,
    cDampContract: 13.5,
    cDampRelax: 6.2,
    bellAmp: 1.02,
    parachuteFlare: 0.0,
    thrustGain: 1.28,
    refillBoost: 0.20,
    negBuoyancy: 0.22,
    baseDrag: 0.58,
    minUpY: 0.48,
    yawSpinRate: 0.36,
    spiralStrength: 0.38,
    spiralRate: 0.85,
    preferredDepthBias: -0.85,
  },
};

export const MEDUSA_SPECIES_ORDER: MedusaSpecies[] = [
  'hydromedusa',
  'moon_jelly',
  'sea_nettle',
  'crown_jelly',
];

export function getMedusaLocomotionProfile(species: MicroFaunaSpecies): MedusaLocomotionProfile {
  if (species in MEDUSA_LOCOMOTION_PROFILES) {
    return MEDUSA_LOCOMOTION_PROFILES[species as MedusaSpecies];
  }
  return MEDUSA_LOCOMOTION_PROFILES.hydromedusa;
}

export class MicroFaunaSimulation {
  public entities: MicroFaunaEntity[] = [];
  public boidSim: BoidSimulation4D;
  public floraSim: ProceduralFloraSimulation;

  // Configuration counts
  public config: MicroFaunaPopulationConfig = {
    crabs: 4,
    snails: 4,
    shrimp: 4,
    medusae: 4,
  };

  // Callbacks for visual micro-effects (bubbles, particles, cleaner stations, sediment puffs)
  public onSpawnBubble?: (x: number, y: number, z: number, count?: number) => void;
  public onCleanerStationEvent?: (x: number, y: number, z: number) => void;
  public onSedimentPuff?: (x: number, z: number, strength?: number) => void;
  public surfaceHeightResolver?: (x: number, z: number, baseSandY: number) => number;
  /** Optional natural micro-ridge contact profile; excludes geological display meshes. */
  public crabFootingHeightResolver?: (x: number, z: number, baseSandY: number) => number;
  public deskLampState: { active: boolean; x: number; y: number; z: number } = {
    active: false,
    x: -11.2,
    y: 1.4,
    z: 1.2,
  };

  public simulationTime: number = 0;
  public isPaused: boolean = false;
  private entityIdCounter: number = 0;
  private waferIdCounter: number = 0;
  private lastGrazeTime: Map<string, number> = new Map();

  constructor(boidSim: BoidSimulation4D, floraSim: ProceduralFloraSimulation) {
    this.boidSim = boidSim;
    this.floraSim = floraSim;
    this.initPopulation();
  }

  public setPaused(paused: boolean): boolean {
    this.isPaused = Boolean(paused);
    return this.isPaused;
  }

  private sampleTerrainY(x: number, z: number): number {
    const sandY = getSandBedHeight(x, z);
    return this.surfaceHeightResolver ? this.surfaceHeightResolver(x, z, sandY) : sandY;
  }

  /**
   * Crabs are sand-dwelling benthic walkers, not climbers. Their footing follows
   * the actual seabed profile but deliberately ignores decorative/structural
   * elevation overrides (basalt columns and travertine terraces). Those remain
   * available to surface-attached snails through sampleTerrainY().
   */
  private sampleCrabTerrainY(x: number, z: number): number {
    return getSandBedHeight(x, z);
  }

  /** Bounded foot contact: natural ridges support planted legs, but decorative
   * formations cannot lift the crab body wholesale off the sand. */
  private sampleCrabFootingY(x: number, z: number): number {
    const sandY = getSandBedHeight(x, z);
    if (!this.crabFootingHeightResolver) return sandY;
    const resolvedY = this.crabFootingHeightResolver(x, z, sandY);
    if (!Number.isFinite(resolvedY)) return sandY;
    return Math.max(sandY, Math.min(resolvedY, sandY + 0.85));
  }

  public initPopulation() {
    this.entities = [];
    this.lastGrazeTime.clear();

    // 1. Crabs (Pacific Sand Shore Crabs & Banded Hermit Crabs)
    for (let i = 0; i < this.config.crabs; i++) {
      const isHermit = i % 2 === 1;
      const x = -10 + (i * 5.2) + (Math.random() - 0.5) * 2;
      const z = -3.5 + Math.random() * 7;
      const y = this.sampleCrabTerrainY(x, z) + 0.25;
      const sizeScale = isHermit
        ? 0.92 + (i % 2) * 0.12
        : 1.05 + (i % 3) * 0.08;
      const crabDominance = isHermit
        ? 0.65 + Math.random() * 0.30
        : 0.95 + Math.random() * 0.40;

      const crab: MicroFaunaEntity = {
        id: `crab_${i}_${++this.entityIdCounter}`,
        category: 'crab',
        species: isHermit ? 'hermit_crab' : 'shore_crab',
        name: isHermit ? 'Banded Hermit Crab' : 'Pacific Sand Shore Crab',
        x,
        y,
        z,
        vx: 0,
        vy: 0,
        vz: 0,
        rotationY: Math.random() * Math.PI * 2,
        pitch: 0,
        roll: 0,
        targetX: x,
        targetY: y,
        targetZ: z,
        state: 'foraging',
        stateTimer: 1.5 + Math.random() * 3.0,
        energy: 85,
        sizeScale,
        attachedSurface: 'sand',
        animCycle: Math.random() * 10,
        secondaryCycle: Math.random() * 10,
        alertness: 0,
        eyestalkFlick: Math.random() * 4.5,
        crabMoveDirSign: i % 2 === 0 ? 1 : -1,
        crabBurrowDepth: 0,
        crabCrouch: 0,
        crabRivalId: null,
        crabDominance,
        crabGaitPhase: Math.random() * Math.PI * 2,
        crabSiftPhase: Math.random() * Math.PI * 2,
        crabPosePitch: 0,
        crabDetourSign: 0,
        crabDetourTimer: 0,
        crabDetourObsIndex: -1,
        crabProgressTimer: 0,
        crabStuckTimer: 0,
        crabSeekBypassTimer: 0,
        crabBypassMemoryX: 0,
        crabBypassMemoryZ: 0,
        crabBypassMemorySign: 0,
        crabBypassMemoryTimer: 0,
      };

      const margin = this.getCrabHorizontalMargin(crab);
      this.resolveCrabObstaclePosition(crab, margin);
      crab.targetX = crab.x;
      crab.targetZ = crab.z;
      crab.crabProgressX = crab.x;
      crab.crabProgressZ = crab.z;
      crab.y = this.sampleCrabTerrainY(crab.x, crab.z) + 0.14;
      crab.targetY = crab.y;
      this.entities.push(crab);
    }

    // 2. Snails (Zebra Nerite & Golden Mystery Snails)
    // Open, elevated, grass-free foreground sand ridges verified clear of rocks/corals/turf
    const sandClearings: Array<[number, number]> = [
      [0.75, 3.5],
      [5.25, 3.2],
      [6.75, 3.5],
      [7.5, 3.5],
    ];
    let sandSnailIdx = 0;
    for (let i = 0; i < this.config.snails; i++) {
      const isNerite = i % 2 === 0;
      const useTwoSnailFrontGlass = this.config.snails <= 2 && i === 1;
      const surface: 'sand' | 'front_glass' | 'left_glass' | 'right_glass' =
        useTwoSnailFrontGlass || i === 3
          ? 'front_glass'
          : i === 2
            ? 'left_glass'
            : i >= 5 && i % 2 === 1
              ? 'right_glass'
              : 'sand';
      const sizeScale = isNerite ? 0.58 : 0.68;

      let x: number;
      let y: number;
      let z: number;
      let targetX: number;
      let targetY: number;
      let targetZ: number;
      let rotationY: number;
      let pitch: number;
      let roll: number;

      if (surface === 'front_glass') {
        x = useTwoSnailFrontGlass ? 3.6 : 7.6;
        y = useTwoSnailFrontGlass ? -1.2 : -2.2;
        z = 6.08;
        targetX = Math.max(-11.0, Math.min(11.0, x + (Math.random() - 0.5) * 2.8));
        targetY = Math.max(-4.5, Math.min(4.5, y + (Math.random() - 0.5) * 2.0));
        targetZ = z;
        const initAngle = Math.atan2(targetY - y, targetX - x);
        rotationY = Math.PI * 0.5;
        pitch = -initAngle;
        roll = -Math.PI * 0.5;
      } else if (surface === 'left_glass' || surface === 'right_glass') {
        x = surface === 'left_glass' ? -13.95 : 13.95;
        y = -1.6 + (Math.random() - 0.5) * 1.2;
        z = 2.4 + (Math.random() - 0.5) * 1.2;
        targetX = x;
        targetY = Math.max(-4.2, Math.min(3.8, y + (Math.random() - 0.5) * 2.0));
        targetZ = Math.max(-3.8, Math.min(4.2, z + (Math.random() - 0.5) * 2.2));
        const initAngle = Math.atan2(targetY - y, targetZ - z);
        rotationY = 0;
        pitch = -initAngle;
        roll = surface === 'left_glass' ? -Math.PI * 0.5 : Math.PI * 0.5;
      } else {
        const spot = sandClearings[sandSnailIdx % sandClearings.length];
        sandSnailIdx++;
        x = spot[0] + (Math.random() - 0.5) * 0.35;
        z = spot[1] + (Math.random() - 0.5) * 0.35;
        y = this.sampleTerrainY(x, z) + 0.058;
        targetX = Math.max(-9.5, Math.min(9.5, x - 0.65 + (Math.random() - 0.5) * 0.8));
        targetY = y;
        targetZ = Math.max(0.8, Math.min(4.3, z + 0.45 + (Math.random() - 0.5) * 0.7));
        const initAngle = Math.atan2(targetX - x, targetZ - z);
        rotationY = initAngle;
        pitch = 0;
        roll = 0;
      }

      const snail: MicroFaunaEntity = {
        id: `snail_${i}_${++this.entityIdCounter}`,
        category: 'snail',
        species: isNerite ? 'nerite_snail' : 'mystery_snail',
        name: isNerite ? 'Zebra Nerite Snail' : 'Golden Mystery Snail',
        x,
        y,
        z,
        vx: 0,
        vy: 0,
        vz: 0,
        rotationY,
        pitch,
        roll,
        targetX,
        targetY,
        targetZ,
        state: 'gliding',
        stateTimer: 4 + Math.random() * 5,
        energy: 90,
        sizeScale,
        attachedSurface: surface,
        animCycle: Math.random() * 10,
        secondaryCycle: Math.random() * 10,
        alertness: 0,
      };

      if (surface === 'sand') {
        const snailMargin = Math.max(0.45, sizeScale * 0.85);
        this.resolveCrabObstaclePosition(snail, snailMargin);
        snail.y = this.sampleTerrainY(snail.x, snail.z) + 0.058;
        snail.targetY = snail.y;
      }

      this.entities.push(snail);
    }

    // 3. Multi-Species Pelagic Jellyfish (Hydromedusa, Moon Jelly, Sea Nettle, Crown Jelly)
    for (let i = 0; i < this.config.medusae; i++) {
      const medusaSpecies = MEDUSA_SPECIES_ORDER[i % MEDUSA_SPECIES_ORDER.length];
      const profile = MEDUSA_LOCOMOTION_PROFILES[medusaSpecies];

      const x = -8 + i * 4.8 + (Math.random() - 0.5) * 2;
      const y = -1.2 + Math.random() * 4.8;
      const z = -3.5 + Math.random() * 7;

      const isInitiallyContracting = Math.random() > 0.65;
      const initYaw = Math.random() * Math.PI * 2;
      const tiltMag = (medusaSpecies === 'moon_jelly' ? 0.24 : 0.12) + Math.random() * 0.16;
      const hx = Math.sin(initYaw) * tiltMag;
      const hz = Math.cos(initYaw) * tiltMag;
      const hy = Math.sqrt(Math.max(0.1, 1.0 - hx * hx - hz * hz));

      this.entities.push({
        id: `medusa_${i}_${++this.entityIdCounter}`,
        category: 'medusa',
        species: medusaSpecies,
        name: profile.displayName,
        x,
        y,
        z,
        vx: hx * 0.18,
        vy: 0.08,
        vz: hz * 0.18,
        rotationY: initYaw,
        pitch: Math.asin(Math.max(-0.99, Math.min(0.99, hz))),
        roll: -Math.asin(Math.max(-0.99, Math.min(0.99, hx))),
        targetX: Math.max(-10, Math.min(10, x + hx * 4.0)),
        targetY: y,
        targetZ: Math.max(-3.8, Math.min(3.8, z + hz * 4.0)),
        state: isInitiallyContracting ? 'contracting' : 'relaxing',
        stateTimer: isInitiallyContracting
          ? profile.contractDuration * (0.45 + Math.random() * 0.5)
          : profile.relaxMin * (0.5 + Math.random() * 0.6),
        energy: 100,
        sizeScale: profile.sizeMin + Math.random() * profile.sizeSpan,
        attachedSurface: 'free_water',
        animCycle: Math.random() * Math.PI * 2,
        secondaryCycle: Math.random() * Math.PI * 2,
        alertness: 0,
        constriction: isInitiallyContracting ? 0.35 : -0.05,
        constrictionVel: 0,
        bellTarget: isInitiallyContracting ? 0.9 : 0,
        bellStrain: 0,
        bellStrainVel: 0,
        jetWakeStrength: isInitiallyContracting ? 0.45 : 0.1,
        swimHeadingX: hx,
        swimHeadingY: hy,
        swimHeadingZ: hz,
        strokePhase: 0,
        pulseIntensity: 1.0,
        escapePulsesRemaining: 0,
      });
    }

    // 4. Ghost Shrimp (Delicate translucent glass scavengers)
    for (let i = 0; i < this.config.shrimp; i++) {
      const onRock = i % 2 === 0;
      const x = onRock ? (-3.5 + i * 2.2 + (Math.random() - 0.5) * 1.5) : (-7 + i * 3.5 + (Math.random() - 0.5) * 2);
      const z = -2.5 + Math.random() * 5.0;
      const y = onRock ? (getSandBedHeight(x, z) + 0.8 + Math.random() * 0.5) : (getSandBedHeight(x, z) + 0.18);

      this.entities.push({
        id: `shrimp_${i}_${++this.entityIdCounter}`,
        category: 'shrimp',
        species: 'ghost_shrimp',
        name: 'Crystal Ghost Shrimp',
        x,
        y,
        z,
        vx: 0,
        vy: 0,
        vz: 0,
        rotationY: Math.random() * Math.PI * 2,
        pitch: 0,
        roll: 0,
        targetX: x,
        targetY: y,
        targetZ: z,
        state: onRock ? 'perched' : 'foraging',
        stateTimer: 3 + Math.random() * 4,
        energy: 90,
        sizeScale: 0.38 + Math.random() * 0.08,
        attachedSurface: onRock ? 'rock' : 'sand',
        animCycle: Math.random() * 10,
        secondaryCycle: Math.random() * 10,
        alertness: 0,
        pleopodPhase: Math.random() * Math.PI * 2,
        abdomenFlex: 0.2,
      });
    }
  }

  public setPopulationCounts(counts: Partial<MicroFaunaPopulationConfig>) {
    if (counts.crabs !== undefined) this.config.crabs = Math.max(0, Math.min(12, counts.crabs));
    if (counts.snails !== undefined) this.config.snails = Math.max(0, Math.min(6, counts.snails));
    if (counts.shrimp !== undefined) this.config.shrimp = Math.max(0, Math.min(12, counts.shrimp));
    if (counts.medusae !== undefined) this.config.medusae = Math.max(0, Math.min(10, counts.medusae));
    this.initPopulation();
  }

  public update(dt: number, dayNightPhase: number = 0.25) {
    if (this.isPaused || !Number.isFinite(dt) || dt <= 0) return;

    const clampedDt = Math.min(dt, 0.05);
    this.simulationTime += clampedDt;

    for (let i = 0; i < this.entities.length; i++) {
      const e = this.entities[i];
      e.animCycle += clampedDt * 3.5;
      e.secondaryCycle += clampedDt * 2.0;

      // Relax alertness gradually
      if (e.alertness > 0) {
        e.alertness = Math.max(0, e.alertness - clampedDt * 0.6);
      }

      switch (e.category) {
        case 'crab':
          this.updateCrab(e, clampedDt, dayNightPhase);
          break;
        case 'snail':
          this.updateSnail(e, clampedDt);
          break;
        case 'shrimp':
          this.updateShrimp(e, clampedDt);
          break;
        case 'medusa':
          this.updateMedusa(e, clampedDt, dayNightPhase);
          break;
      }
    }
  }

  // ==================== CRAB BEHAVIOR & COLLISION HELPERS ====================
  private normalizeAngleDiff(target: number, current: number): number {
    let diff = target - current;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    return diff;
  }

  private rotateTowardsAngle(current: number, target: number, maxStep: number): number {
    const diff = this.normalizeAngleDiff(target, current);
    if (Math.abs(diff) <= maxStep) return target;
    return current + Math.sign(diff) * maxStep;
  }

  private getCrabHorizontalMargin(crab: MicroFaunaEntity): number {
    const scale = (crab.sizeScale ?? 1.15) * 1.55;
    const isHermit = crab.species === 'hermit_crab';
    return (isHermit ? 0.52 : 0.66) * scale;
  }

  private isObstacleAtCrabHeight(
    obs: { y: number; rx: number; ry: number; rz: number },
    groundY: number
  ): boolean {
    if (obs.rx <= 0.02 || obs.ry <= 0.02 || obs.rz <= 0.02) return false;
    return obs.y - obs.ry <= groundY + 0.95 && obs.y + obs.ry >= groundY - 0.65;
  }

  private isPointClearOfCrabObstacles(x: number, z: number, margin: number): boolean {
    const groundY = getSandBedHeight(x, z);
    const baseObs = this.boidSim?.obstacles;
    const extraObs = this.boidSim?.extraObstacles;

    if (baseObs) {
      for (let i = 0; i < baseObs.length; i++) {
        const obs = baseObs[i];
        if (!this.isObstacleAtCrabHeight(obs, groundY)) continue;
        const erx = obs.rx + margin;
        const erz = obs.rz + margin;
        const nx = (x - obs.x) / erx;
        const nz = (z - obs.z) / erz;
        if (nx * nx + nz * nz < 1.0) return false;
      }
    }

    if (extraObs) {
      for (let i = 0; i < extraObs.length; i++) {
        const obs = extraObs[i];
        if (!this.isObstacleAtCrabHeight(obs, groundY)) continue;
        const erx = obs.rx + margin;
        const erz = obs.rz + margin;
        const nx = (x - obs.x) / erx;
        const nz = (z - obs.z) / erz;
        if (nx * nx + nz * nz < 1.0) return false;
      }
    }

    return true;
  }

  private resolveCrabObstaclePosition(crab: MicroFaunaEntity, margin: number): boolean {
    const baseObs = this.boidSim?.obstacles;
    const extraObs = this.boidSim?.extraObstacles;
    const baseCount = baseObs ? baseObs.length : 0;
    const extraCount = extraObs ? extraObs.length : 0;
    const totalCount = baseCount + extraCount;
    if (totalCount === 0) return false;

    let pushed = false;
    for (let pass = 0; pass < 2; pass++) {
      const groundY = getSandBedHeight(crab.x, crab.z);
      for (let i = 0; i < totalCount; i++) {
        const obs = i < baseCount ? baseObs![i] : extraObs![i - baseCount];
        if (!this.isObstacleAtCrabHeight(obs, groundY)) continue;

        const erx = obs.rx + margin;
        const erz = obs.rz + margin;
        const dx = crab.x - obs.x;
        const dz = crab.z - obs.z;
        const u = dx / erx;
        const v = dz / erz;
        const d2 = u * u + v * v;

        if (d2 < 1.0) {
          pushed = true;
          if (d2 < 1e-6) {
            crab.x = Math.max(-12.2, Math.min(12.2, obs.x + erx));
            crab.z = Math.max(-4.6, Math.min(4.6, obs.z));
          } else {
            const d = Math.sqrt(d2);
            const invD = 1.005 / d;
            crab.x = Math.max(-12.2, Math.min(12.2, obs.x + u * invD * erx));
            crab.z = Math.max(-4.6, Math.min(4.6, obs.z + v * invD * erz));

            // Remove inward velocity into the obstacle normal
            const nx = u / erx;
            const nz = v / erz;
            const nLen = Math.hypot(nx, nz) || 1;
            const ux = nx / nLen;
            const uz = nz / nLen;
            const vDotN = crab.vx * ux + crab.vz * uz;
            if (vDotN < 0) {
              crab.vx -= ux * vDotN;
              crab.vz -= uz * vDotN;
            }
          }
        }
      }
    }

    return pushed;
  }

  private pickWalkableCrabWaypoint(
    crab: MicroFaunaEntity,
    radius: number,
    avoidX?: number,
    avoidZ?: number
  ): { x: number; z: number } {
    const isHermit = crab.species === 'hermit_crab';
    const margin = this.getCrabHorizontalMargin(crab);
    const maxElevationAboveSand = isHermit ? 1.55 : 1.15;
    let bestX = Math.max(-11.8, Math.min(11.8, crab.x));
    let bestZ = Math.max(-4.5, Math.min(4.5, crab.z));
    let bestScore = -Infinity;

    const prevDirX = crab.crabSteerDirX ?? Math.sin(crab.rotationY);
    const prevDirZ = crab.crabSteerDirZ ?? Math.cos(crab.rotationY);

    for (let i = 0; i < 12; i++) {
      const ang = Math.random() * Math.PI * 2;
      const dist = i < 9 ? radius * (0.45 + Math.random() * 0.55) : radius * 1.4;
      const tx = Math.max(-11.8, Math.min(11.8, crab.x + Math.cos(ang) * dist));
      const tz = Math.max(-4.5, Math.min(4.5, crab.z + Math.sin(ang) * dist));
      const candDx = tx - crab.x;
      const candDz = tz - crab.z;
      const candLen = Math.hypot(candDx, candDz) || 1;

      const endClear = this.isPointClearOfCrabObstacles(tx, tz, margin + 0.15);
      const q1Clear = this.isPointClearOfCrabObstacles(
        crab.x + candDx * 0.28,
        crab.z + candDz * 0.28,
        margin
      );
      const midClear = this.isPointClearOfCrabObstacles(
        crab.x + candDx * 0.55,
        crab.z + candDz * 0.55,
        margin
      );
      const q3Clear = this.isPointClearOfCrabObstacles(
        crab.x + candDx * 0.78,
        crab.z + candDz * 0.78,
        margin
      );

      const terrainY = this.sampleCrabTerrainY(tx, tz);
      const sandY = getSandBedHeight(tx, tz);
      const elevDelta = Math.abs(terrainY - sandY);
      const gradX = Math.abs(this.sampleCrabTerrainY(tx + 0.5, tz) - this.sampleCrabTerrainY(tx - 0.5, tz));
      const gradZ = Math.abs(this.sampleCrabTerrainY(tx, tz + 0.5) - this.sampleCrabTerrainY(tx, tz - 0.5));
      const slopePenalty =
        (gradX + gradZ) * 1.5 +
        (elevDelta > maxElevationAboveSand ? 8.0 : elevDelta * 0.45) +
        (endClear ? 0 : 20.0) +
        (q1Clear ? 0 : 4.0) +
        (midClear ? 0 : 4.5) +
        (q3Clear ? 0 : 4.0);

      let score = -slopePenalty + Math.random() * 0.45;
      score += ((candDx / candLen) * prevDirX + (candDz / candLen) * prevDirZ) * 0.35;
      if (avoidX !== undefined && avoidZ !== undefined) {
        score += Math.hypot(tx - avoidX, tz - avoidZ) * 0.85;
      }
      if (this.deskLampState.active) {
        const lampDist = Math.hypot(tx - this.deskLampState.x, tz - this.deskLampState.z);
        if (lampDist < 5.0) {
          score -= (5.0 - lampDist) * (isHermit ? 0.15 : 0.35);
        }
      }
      if (score > bestScore) {
        bestScore = score;
        bestX = tx;
        bestZ = tz;
      }
    }

    return { x: bestX, z: bestZ };
  }

  private steerCrabAlongVector(
    crab: MicroFaunaEntity,
    dx: number,
    dz: number,
    dist: number,
    speed: number,
    dt: number,
    pickNewSideLead: boolean
  ) {
    const isHermit = crab.species === 'hermit_crab';
    const goalDirX = dx / dist;
    const goalDirZ = dz / dist;
    let desiredDirX = goalDirX;
    let desiredDirZ = goalDirZ;

    // Multi-obstacle lookahead with committed detour hysteresis & cluster clearance
    const margin = this.getCrabHorizontalMargin(crab);
    const farProbeDist = Math.min(dist, Math.max(0.75, 1.35 * (crab.sizeScale ?? 1.15)));
    const nearProbeDist = Math.min(dist, Math.max(0.35, margin * 0.72));
    const farProbeX = crab.x + goalDirX * farProbeDist;
    const farProbeZ = crab.z + goalDirZ * farProbeDist;
    const nearProbeX = crab.x + goalDirX * nearProbeDist;
    const nearProbeZ = crab.z + goalDirZ * nearProbeDist;
    const groundY = getSandBedHeight(crab.x, crab.z);
    const baseObs = this.boidSim?.obstacles;
    const extraObs = this.boidSim?.extraObstacles;
    const baseCount = baseObs ? baseObs.length : 0;
    const extraCount = extraObs ? extraObs.length : 0;
    const totalCount = baseCount + extraCount;

    let bestObsIdx = -1;
    let bestObsScore = Infinity;
    let bestObs: { x: number; y: number; z: number; rx: number; ry: number; rz: number } | null = null;
    let bestErx = 1;
    let bestErz = 1;

    const lockedObsIdx = (crab.crabDetourTimer ?? 0) > 0 ? (crab.crabDetourObsIndex ?? -1) : -1;

    for (let i = 0; i < totalCount; i++) {
      const obs = i < baseCount ? baseObs![i] : extraObs![i - baseCount];
      if (!this.isObstacleAtCrabHeight(obs, groundY)) continue;

      // Do not keep steering around an obstacle that has fallen behind the crab.
      // The old near/far probe test used the minimum distance to either probe; when
      // the crab was alongside a large hull, the near probe could remain inside its
      // expanded ellipse and renew the detour lock indefinitely. This forward test
      // releases that stale lock as soon as the crab is moving past the obstruction.
      const obstacleAhead = (obs.x - crab.x) * goalDirX + (obs.z - crab.z) * goalDirZ;
      const currentU = (crab.x - obs.x) / (obs.rx + margin + 0.18);
      const currentV = (crab.z - obs.z) / (obs.rz + margin + 0.18);
      const currentD2 = currentU * currentU + currentV * currentV;
      if (obstacleAhead < -0.12 && currentD2 >= 0.78) continue;

      const erx = obs.rx + margin + 0.18;
      const erz = obs.rz + margin + 0.18;
      const uFar = (farProbeX - obs.x) / erx;
      const vFar = (farProbeZ - obs.z) / erz;
      const d2Far = uFar * uFar + vFar * vFar;
      const uNear = (nearProbeX - obs.x) / erx;
      const vNear = (nearProbeZ - obs.z) / erz;
      const d2Near = uNear * uNear + vNear * vNear;
      const minD2 = Math.min(d2Far, d2Near);

      if (minD2 < 1.0) {
        const obsDistScore = minD2 - (i === lockedObsIdx ? 0.14 : 0);
        if (obsDistScore < bestObsScore) {
          bestObsScore = obsDistScore;
          bestObsIdx = i;
          bestObs = obs;
          bestErx = erx;
          bestErz = erz;
        }
      }
    }

    if (bestObs !== null) {
      const cu = (crab.x - bestObs.x) / bestErx;
      const cv = (crab.z - bestObs.z) / bestErz;
      const nx = cu / bestErx;
      const nz = cv / bestErz;
      const nLen = Math.hypot(nx, nz) || 1;
      const onx = nx / nLen;
      const onz = nz / nLen;

      // Tangent pair perpendicular to rock normal
      const t1x = -onz;
      const t1z = onx;
      const d2Crab = cu * cu + cv * cv;
      const tWeight = d2Crab < 1.0 ? 0.78 : 0.96;
      const nWeight = d2Crab < 1.0 ? 0.52 : 0.08;

      let detourSign: number;
      if ((crab.crabDetourTimer ?? 0) > 0 && (crab.crabDetourSign ?? 0) !== 0) {
        // Hold committed detour direction around obstacle/cluster to eliminate frame oscillation
        detourSign = crab.crabDetourSign! >= 0 ? 1 : -1;
        crab.crabDetourTimer = Math.max(crab.crabDetourTimer ?? 0, 0.72);
        crab.crabDetourObsIndex = bestObsIdx;
      } else {
        // Evaluate left (+1) vs right (-1) tangent candidates for goal alignment + open corridor clearance
        const prevSign = crab.crabDetourSign ?? 0;
        const evalSide = (s: number): number => {
          const candX = t1x * s * tWeight + onx * nWeight;
          const candZ = t1z * s * tWeight + onz * nWeight;
          const cLen = Math.hypot(candX, candZ) || 1;
          const ux = candX / cLen;
          const uz = candZ / cLen;
          const lookX = crab.x + ux * farProbeDist;
          const lookZ = crab.z + uz * farProbeDist;
          const inBounds = Math.abs(lookX) < 11.9 && Math.abs(lookZ) < 4.45;
          // Check a short corridor, not just its endpoint: a single clear sample
          // can otherwise select a tangent that immediately enters the next grass/
          // rock pocket, where the committed detour then oscillates against it.
          const sideClear =
            inBounds &&
            this.isPointClearOfCrabObstacles(crab.x + ux * farProbeDist * 0.38, crab.z + uz * farProbeDist * 0.38, margin * 0.88) &&
            this.isPointClearOfCrabObstacles(crab.x + ux * farProbeDist * 0.72, crab.z + uz * farProbeDist * 0.72, margin * 0.92) &&
            this.isPointClearOfCrabObstacles(lookX, lookZ, margin * 0.92);
          const align = (t1x * s) * goalDirX + (t1z * s) * goalDirZ;
          const memoryBonus = prevSign === s ? 0.22 : (prevSign === 0 && (crab.crabMoveDirSign ?? 1) === s ? 0.08 : 0);
          const bypassMemoryActive = (crab.crabBypassMemoryTimer ?? 0) > 0;
          const bypassMemoryMatches = bypassMemoryActive &&
            Math.hypot(bestObs!.x - (crab.crabBypassMemoryX ?? Infinity), bestObs!.z - (crab.crabBypassMemoryZ ?? Infinity)) <
              Math.max(2.0, margin * 2.5);
          const bypassMemoryBonus = bypassMemoryMatches
            ? ((crab.crabBypassMemorySign ?? 0) === s ? 0.42 : -0.28)
            : 0;
          return align + (sideClear ? 0.85 : -1.15) + memoryBonus + bypassMemoryBonus;
        };

        detourSign = evalSide(1) >= evalSide(-1) ? 1 : -1;
        crab.crabDetourSign = detourSign;
        crab.crabDetourTimer = 1.25;
        crab.crabDetourObsIndex = bestObsIdx;
      }

      let steerX = t1x * detourSign * tWeight + onx * nWeight;
      let steerZ = t1z * detourSign * tWeight + onz * nWeight;
      let sLen = Math.hypot(steerX, steerZ) || 1;
      desiredDirX = steerX / sLen;
      desiredDirZ = steerZ / sLen;

      // Secondary cluster check: if tangent would step into a neighboring obstacle, add its outward normal
      const stepCheckX = crab.x + desiredDirX * nearProbeDist;
      const stepCheckZ = crab.z + desiredDirZ * nearProbeDist;
      for (let i = 0; i < totalCount; i++) {
        if (i === bestObsIdx) continue;
        const obs2 = i < baseCount ? baseObs![i] : extraObs![i - baseCount];
        if (!this.isObstacleAtCrabHeight(obs2, groundY)) continue;
        const erx2 = obs2.rx + margin + 0.12;
        const erz2 = obs2.rz + margin + 0.12;
        const u2 = (stepCheckX - obs2.x) / erx2;
        const v2 = (stepCheckZ - obs2.z) / erz2;
        if (u2 * u2 + v2 * v2 < 1.0) {
          const n2x = ((crab.x - obs2.x) / erx2) / erx2;
          const n2z = ((crab.z - obs2.z) / erz2) / erz2;
          const n2Len = Math.hypot(n2x, n2z) || 1;
          steerX = desiredDirX * 0.65 + (n2x / n2Len) * 0.75;
          steerZ = desiredDirZ * 0.65 + (n2z / n2Len) * 0.75;
          sLen = Math.hypot(steerX, steerZ) || 1;
          desiredDirX = steerX / sLen;
          desiredDirZ = steerZ / sLen;
          break;
        }
      }
    } else {
      // Clearing the committed obstacle is a successful route event. Remember
      // its location and chosen tangent briefly so a later approach to the same
      // obstacle does not blindly repeat a previously rejected side.
      if (lockedObsIdx >= 0 && (crab.crabDetourSign ?? 0) !== 0) {
        const clearedObs = lockedObsIdx < baseCount
          ? baseObs![lockedObsIdx]
          : extraObs![lockedObsIdx - baseCount];
        const alreadyRemembered = (crab.crabBypassMemoryTimer ?? 0) > 0 &&
          Math.hypot(
            clearedObs.x - (crab.crabBypassMemoryX ?? Infinity),
            clearedObs.z - (crab.crabBypassMemoryZ ?? Infinity)
          ) < 0.5;
        if (!alreadyRemembered) {
          crab.crabBypassMemoryX = clearedObs.x;
          crab.crabBypassMemoryZ = clearedObs.z;
          crab.crabBypassMemorySign = crab.crabDetourSign;
          crab.crabBypassMemoryTimer = 8.0;
        }
      }

      // No obstacle intersects the forward corridor: release the commitment
      // promptly instead of retaining a stale tangent choice behind the crab.
      const nextTimer = Math.max(0, (crab.crabDetourTimer ?? 0) - dt * 2.5);
      crab.crabDetourTimer = nextTimer;
      if (nextTimer <= 0) {
        crab.crabDetourObsIndex = -1;
        crab.crabDetourSign = 0;
      }
    }

    // Low-pass smooth steering vector to prevent sudden heading jumps across tangent transitions
    const prevSteerX = crab.crabSteerDirX ?? desiredDirX;
    const prevSteerZ = crab.crabSteerDirZ ?? desiredDirZ;
    // Grass blades and clustered benthic geometry can produce rapidly changing local
    // contact normals. Treat those as noisy observations, not commands: a slower
    // low-pass filter prevents the crab from snapping between adjacent gaps.
    const blend = 1.0 - Math.exp(-dt * (bestObs !== null ? 3.8 : 3.2));
    let smoothX = prevSteerX + (desiredDirX - prevSteerX) * blend;
    let smoothZ = prevSteerZ + (desiredDirZ - prevSteerZ) * blend;
    let smoothLen = Math.hypot(smoothX, smoothZ);
    if (smoothLen < 1e-4) {
      smoothX = desiredDirX;
      smoothZ = desiredDirZ;
      smoothLen = 1;
    }
    const dirX = smoothX / smoothLen;
    const dirZ = smoothZ / smoothLen;
    crab.crabSteerDirX = dirX;
    crab.crabSteerDirZ = dirZ;

    const noseYaw = Math.atan2(dirX, dirZ);
    const sideAngleOffset = isHermit ? 0.42 : Math.PI * 0.5;

    let dirSign = crab.crabMoveDirSign ?? 1;
    if (pickNewSideLead) {
      const rightLeadYaw = noseYaw - sideAngleOffset;
      const leftLeadYaw = noseYaw + sideAngleOffset;
      const rightTurn = Math.abs(this.normalizeAngleDiff(rightLeadYaw, crab.rotationY));
      const leftTurn = Math.abs(this.normalizeAngleDiff(leftLeadYaw, crab.rotationY));
      // Require meaningful turn-savings deadband before flipping lateral leading side
      if (Math.abs(rightTurn - leftTurn) > 0.35) {
        dirSign = rightTurn <= leftTurn ? 1 : -1;
        crab.crabMoveDirSign = dirSign;
      }
    }

    const desiredYaw = noseYaw - dirSign * sideAngleOffset;
    crab.rotationY = this.rotateTowardsAngle(crab.rotationY, desiredYaw, dt * (isHermit ? 3.2 : 3.8));

    // Acceleration-limited velocity tracking is the second filter in the locomotion
    // chain. It prevents tiny obstacle-normal changes from becoming sharp lateral
    // impulses, while retaining enough authority to turn away from genuine barriers.
    const targetVx = dirX * speed;
    const targetVz = dirZ * speed;
    const dvx = targetVx - crab.vx;
    const dvz = targetVz - crab.vz;
    const deltaSpeed = Math.hypot(dvx, dvz);
    const maxDeltaSpeed = (isHermit ? 2.4 : 2.8) * dt;
    const velocityBlend = deltaSpeed > maxDeltaSpeed && deltaSpeed > 1e-6
      ? maxDeltaSpeed / deltaSpeed
      : 1.0;
    crab.vx += dvx * velocityBlend;
    crab.vz += dvz * velocityBlend;
  }

  // ==================== CRAB BEHAVIOR ====================
  private updateCrab(crab: MicroFaunaEntity, dt: number, dayNightPhase: number = 0.25) {
    if (dt <= 0) return;

    // State transitions may request a stop or a new gait directly. Capture the
    // frame-entry velocity so every path, not only steering calls, obeys the
    // same acceleration envelope.
    const frameStartVx = crab.vx;
    const frameStartVz = crab.vz;
    const isHermit = crab.species === 'hermit_crab';
    const maxCrabAcceleration = isHermit ? 2.4 : 2.8;
    const enforceFrameAccelerationLimit = () => {
      const dvx = crab.vx - frameStartVx;
      const dvz = crab.vz - frameStartVz;
      const delta = Math.hypot(dvx, dvz);
      const maxDelta = maxCrabAcceleration * dt;
      if (delta > maxDelta && delta > 1e-8) {
        const scale = maxDelta / delta;
        crab.vx = frameStartVx + dvx * scale;
        crab.vz = frameStartVz + dvz * scale;
      }
    };

    crab.stateTimer -= dt;
    crab.crabSeekBypassTimer = Math.max(0, (crab.crabSeekBypassTimer ?? 0) - dt);
    crab.crabBypassMemoryTimer = Math.max(0, (crab.crabBypassMemoryTimer ?? 0) - dt);
    crab.eyestalkFlick = ((crab.eyestalkFlick ?? 0) + dt) % 4.5;

    const dominance = crab.crabDominance ?? (isHermit ? 0.8 : 1.1);
    let burrowDepth = crab.crabBurrowDepth ?? 0;
    let crouch = crab.crabCrouch ?? 0;
    let posePitch = crab.crabPosePitch ?? 0;

    // 1. Hydrodynamic Fluid Vortex & Current Bracing
    let targetCrouch = 0;
    const vortices = this.boidSim?.fluidVortices;
    if (vortices) {
      for (let i = 0; i < vortices.length; i++) {
        const v = vortices[i];
        if (v.age >= v.maxAge || v.strength <= 0) continue;
        const vdx = crab.x - v.x;
        const vdz = crab.z - v.z;
        const vDistSq = vdx * vdx + vdz * vdz;
        if (vDistSq < 11.5) {
          const factor = 1.0 - Math.sqrt(vDistSq) / 3.4;
          targetCrouch = Math.max(targetCrouch, Math.min(0.85, factor * v.strength * 0.55));
        }
      }
    }
    if (this.boidSim?.disturbance) {
      const ddx = crab.x - this.boidSim.disturbance.x;
      const ddz = crab.z - this.boidSim.disturbance.z;
      const dDistSq = ddx * ddx + ddz * ddz;
      if (dDistSq < 16.0) {
        targetCrouch = Math.max(targetCrouch, 0.55);
      }
    }

    // 2. Predator / Macro-Fish Threat Detection
    if (
      crab.state !== 'buried' &&
      crab.state !== 'burrowing' &&
      crab.state !== 'defensive' &&
      crab.state !== 'retreating' &&
      crab.state !== 'eating' &&
      this.boidSim?.boids
    ) {
      const boids = this.boidSim.boids;
      for (let bIdx = 0; bIdx < boids.length; bIdx++) {
        const fish = boids[bIdx];
        if ((fish.physicalSliceAlpha ?? fish.temporalAlpha) < 0.35 || fish.y >= crab.y + 1.65) continue;
        const fdx = fish.x - crab.x;
        const fdz = fish.z - crab.z;
        const fDistSq = fdx * fdx + fdz * fdz;
        if (fDistSq < 4.5) {
          const fishSpeedSq = fish.vx * fish.vx + fish.vy * fish.vy + fish.vz * fish.vz;
          if (fish.regime === 'macro_pelagic' || fish.isBursting || (fish.scale > 1.35 && fishSpeedSq > 6.5)) {
            crab.alertness = 1.0;
            crab.crabThreatX = fish.x;
            crab.crabThreatZ = fish.z;
            crab.crabRivalId = null;

            if (isHermit || (dominance > 1.05 && fDistSq < 3.4)) {
              crab.state = 'defensive';
              crab.stateTimer = isHermit ? 2.2 : 1.9;
              if (!isHermit) aquariumAudio.playCrabSnap();
              this.onSpawnBubble?.(crab.x, crab.y + 0.28, crab.z, 2);
            } else {
              crab.state = 'retreating';
              crab.stateTimer = 1.65;
              const safe = this.pickWalkableCrabWaypoint(crab, 4.2, fish.x, fish.z);
              crab.targetX = safe.x;
              crab.targetZ = safe.z;
              this.onSedimentPuff?.(crab.x, crab.z, 0.42);
            }
            break;
          }
        }
      }
    }

    // 3. Conspecific Proximity, Separation & Territorial Sparring
    for (let j = 0; j < this.entities.length; j++) {
      const other = this.entities[j];
      if (other.category !== 'crab' || other.id === crab.id) continue;
      const cdx = crab.x - other.x;
      const cdz = crab.z - other.z;
      const cDistSq = cdx * cdx + cdz * cdz;

      if (cDistSq < 0.72 && cDistSq > 0.0004) {
        const cDist = Math.sqrt(cDistSq);
        const push = (0.85 - cDist) * 1.15;
        crab.vx += (cdx / cDist) * push;
        crab.vz += (cdz / cDist) * push;
      }

      if (
        cDistSq < 2.7 &&
        crab.state !== 'buried' &&
        crab.state !== 'burrowing' &&
        crab.state !== 'defensive' &&
        crab.state !== 'retreating' &&
        crab.state !== 'eating' &&
        crab.state !== 'sparring' &&
        other.state !== 'buried' &&
        other.state !== 'burrowing' &&
        other.state !== 'defensive' &&
        other.state !== 'retreating' &&
        other.state !== 'eating' &&
        other.state !== 'sparring'
      ) {
        const sparDur = 1.65 + Math.random() * 0.65;
        crab.state = 'sparring';
        crab.stateTimer = sparDur;
        crab.crabRivalId = other.id;
        crab.crabThreatX = other.x;
        crab.crabThreatZ = other.z;
        crab.alertness = Math.max(crab.alertness, 0.88);

        other.state = 'sparring';
        other.stateTimer = sparDur;
        other.crabRivalId = crab.id;
        other.crabThreatX = crab.x;
        other.crabThreatZ = crab.z;
        other.alertness = Math.max(other.alertness, 0.88);

        aquariumAudio.playCrabSnap();
        this.onSpawnBubble?.((crab.x + other.x) * 0.5, crab.y + 0.26, (crab.z + other.z) * 0.5, 2);
        break;
      }
    }

    // 4. Chemoreception: Detect sunken food flakes on the seabed
    if (
      (crab.crabSeekBypassTimer ?? 0) <= 0 &&
      (crab.state === 'foraging' ||
        crab.state === 'resting' ||
        crab.state === 'sifting' ||
        crab.state === 'buried' ||
        crab.state === 'burrowing' ||
        crab.state === 'seeking_food')
    ) {
      const nearbyPellet = this.findNearestSunkenFood(crab.x, crab.z, 8.5);
      if (nearbyPellet) {
        if (crab.state === 'buried' || crab.state === 'burrowing') {
          this.onSedimentPuff?.(crab.x, crab.z, 0.55);
        }
        const wasSeeking = crab.state === 'seeking_food';
        crab.state = 'seeking_food';
        crab.targetX = nearbyPellet.x;
        crab.targetZ = nearbyPellet.z;
        if (!wasSeeking) {
          crab.stateTimer = 8.0;
        }
      }
    }

    // 5. State Machine
    let targetPosePitch = 0;
    const isDaytime = dayNightPhase >= 0.14 && dayNightPhase <= 0.56;
    const lampDx = crab.x - this.deskLampState.x;
    const lampDz = crab.z - this.deskLampState.z;
    const nearDeskLamp =
      this.deskLampState.active &&
      lampDx * lampDx + lampDz * lampDz < 30.25;

    if (crab.state === 'seeking_food') {
      const dx = crab.targetX - crab.x;
      const dz = crab.targetZ - crab.z;
      const dist = Math.sqrt(dx * dx + dz * dz);

      if (dist < 0.65) {
        const pellet = this.findNearestSunkenFood(crab.x, crab.z, 1.35);
        if (pellet) {
          crab.state = 'eating';
          crab.stateTimer = 2.6;
          aquariumAudio.playCrabSnap();
          this.onSpawnBubble?.(crab.x, crab.y + 0.3, crab.z, 3);
          this.boidSim.removeFoodPellet(pellet.id);
        } else {
          crab.state = 'foraging';
          crab.stateTimer = 2.2;
          const wp = this.pickWalkableCrabWaypoint(crab, 3.8);
          crab.targetX = wp.x;
          crab.targetZ = wp.z;
        }
      } else {
        const moveSpeed = isHermit ? 1.05 : 1.45;
        this.steerCrabAlongVector(crab, dx, dz, dist, moveSpeed, dt, false);
      }
    } else if (crab.state === 'foraging') {
      const dx = crab.targetX - crab.x;
      const dz = crab.targetZ - crab.z;
      const dist = Math.sqrt(dx * dx + dz * dz);

      if (crab.stateTimer <= 0 || dist <= 0.42) {
        const roll = Math.random();
        const margin = this.getCrabHorizontalMargin(crab);
        const canBurrowHere = this.isPointClearOfCrabObstacles(crab.x, crab.z, margin + 0.2);
        const burrowBias = !canBurrowHere
          ? 0
          : !isHermit && (isDaytime || nearDeskLamp)
            ? 0.28
            : isHermit
              ? 0.10
              : 0.14;

        if (roll < burrowBias && burrowDepth < 0.12) {
          crab.state = 'burrowing';
          crab.stateTimer = 1.15;
          crab.vx = 0;
          crab.vz = 0;
          this.onSedimentPuff?.(crab.x, crab.z, 0.35);
        } else if (roll < burrowBias + (isHermit ? 0.42 : 0.30)) {
          crab.state = 'sifting';
          crab.stateTimer = 1.8 + Math.random() * 1.4;
          crab.vx = 0;
          crab.vz = 0;
        } else if (roll < burrowBias + (isHermit ? 0.64 : 0.52)) {
          crab.state = 'resting';
          crab.stateTimer = 1.6 + Math.random() * 2.4;
          crab.vx = 0;
          crab.vz = 0;
        } else if (roll < burrowBias + (isHermit ? 0.76 : 0.68)) {
          // Short self-maintenance episode: alternating cheliped/antenna grooming.
          crab.state = 'grooming';
          crab.stateTimer = 1.2 + Math.random() * 1.4;
          crab.vx = 0;
          crab.vz = 0;
        } else if (roll < burrowBias + (isHermit ? 0.84 : 0.76)) {
          crab.state = isHermit ? 'shell_inspection' : 'claw_waving';
          crab.stateTimer = 1.0 + Math.random() * 1.3;
          crab.vx = 0;
          crab.vz = 0;
        } else if (roll < burrowBias + (isHermit ? 0.91 : 0.84)) {
          crab.state = 'scavenging';
          crab.stateTimer = 1.5 + Math.random() * 1.8;
          crab.vx = 0;
          crab.vz = 0;
        } else {
          const wp = this.pickWalkableCrabWaypoint(crab, isHermit ? 3.8 : 4.8);
          crab.targetX = wp.x;
          crab.targetZ = wp.z;
          crab.stateTimer = 2.4 + Math.random() * 2.8;
          const ndx = crab.targetX - crab.x;
          const ndz = crab.targetZ - crab.z;
          const ndist = Math.hypot(ndx, ndz);
          if (ndist > 0.4) {
            this.steerCrabAlongVector(crab, ndx, ndz, ndist, isHermit ? 0.52 : 0.68, dt, true);
          }
        }
      } else {
        const moveSpeed = isHermit ? 0.52 : 0.68;
        this.steerCrabAlongVector(crab, dx, dz, dist, moveSpeed, dt, false);
        if (Math.random() < dt * 0.28) {
          this.onSedimentPuff?.(crab.x, crab.z, 0.18);
        }
      }
    } else if (crab.state === 'grooming' || crab.state === 'shell_inspection' || crab.state === 'claw_waving') {
      crab.vx *= 0.55;
      crab.vz *= 0.55;
      crab.crabSiftPhase = ((crab.crabSiftPhase ?? 0) + dt * (crab.state === 'claw_waving' ? 4.2 : 2.8)) % (Math.PI * 20);
      if (crab.state === 'shell_inspection') {
        targetPosePitch = 0.11 + Math.sin(crab.animCycle * 2.4) * 0.035;
      } else if (crab.state === 'claw_waving') {
        targetPosePitch = -0.10;
        crab.alertness = Math.max(crab.alertness, 0.12);
      } else {
        targetPosePitch = 0.045;
      }
      if (crab.stateTimer <= 0) {
        crab.state = 'foraging';
        crab.stateTimer = 2.0 + Math.random() * 2.5;
        const wp = this.pickWalkableCrabWaypoint(crab, 2.8);
        crab.targetX = wp.x;
        crab.targetZ = wp.z;
      }
    } else if (crab.state === 'scavenging') {
      crab.vx *= 0.62;
      crab.vz *= 0.62;
      crab.crabSiftPhase = ((crab.crabSiftPhase ?? 0) + dt * 3.8) % (Math.PI * 20);
      targetPosePitch = 0.12;
      if (Math.random() < dt * 0.7) this.onSedimentPuff?.(crab.x, crab.z, 0.16);
      if (crab.stateTimer <= 0) {
        crab.state = 'foraging';
        crab.stateTimer = 2.2 + Math.random() * 2.4;
        const wp = this.pickWalkableCrabWaypoint(crab, 3.2);
        crab.targetX = wp.x;
        crab.targetZ = wp.z;
      }
    } else if (crab.state === 'sifting') {
      crab.vx *= 0.72;
      crab.vz *= 0.72;
      crab.crabSiftPhase = ((crab.crabSiftPhase ?? 0) + dt * 5.2) % (Math.PI * 20);
      targetPosePitch = 0.06;
      if (Math.random() < dt * 0.85) {
        this.onSedimentPuff?.(crab.x, crab.z, 0.24);
      }
      if (crab.stateTimer <= 0) {
        crab.state = 'foraging';
        const wp = this.pickWalkableCrabWaypoint(crab, 3.6);
        crab.targetX = wp.x;
        crab.targetZ = wp.z;
        crab.stateTimer = 2.6 + Math.random() * 2.6;
        const ndx = wp.x - crab.x;
        const ndz = wp.z - crab.z;
        const ndist = Math.hypot(ndx, ndz);
        if (ndist > 0.3) {
          this.steerCrabAlongVector(crab, ndx, ndz, ndist, isHermit ? 0.52 : 0.68, dt, true);
        }
      }
    } else if (crab.state === 'burrowing') {
      crab.vx = 0;
      crab.vz = 0;
      const targetBurrow = isHermit ? 0.52 : 0.85;
      burrowDepth = Math.min(targetBurrow, burrowDepth + dt * 0.92);
      targetCrouch = Math.max(targetCrouch, 0.65);
      targetPosePitch = 0.14;
      // Emit a deterministic entry plume, then occasional smaller puffs while
      // sediment is being displaced. A burrow must visibly disturb the bed.
      if (burrowDepth <= dt * 0.92 + 1e-8) {
        this.onSedimentPuff?.(crab.x, crab.z, 0.35);
      } else if (Math.random() < dt * 2.8) {
        this.onSedimentPuff?.(crab.x, crab.z, 0.32);
      }
      if (crab.stateTimer <= 0 || burrowDepth >= targetBurrow - 0.02) {
        crab.state = 'buried';
        crab.stateTimer = isHermit ? 2.6 + Math.random() * 2.2 : 4.2 + Math.random() * 3.8;
      }
    } else if (crab.state === 'buried') {
      crab.vx = 0;
      crab.vz = 0;
      burrowDepth = isHermit ? 0.52 : 0.85;
      targetCrouch = Math.max(targetCrouch, 0.80);
      if (crab.stateTimer <= 0) {
        crab.state = 'foraging';
        this.onSedimentPuff?.(crab.x, crab.z, 0.50);
        const wp = this.pickWalkableCrabWaypoint(crab, 4.2);
        crab.targetX = wp.x;
        crab.targetZ = wp.z;
        crab.stateTimer = 3.0 + Math.random() * 3.0;
      }
    } else if (crab.state === 'sparring') {
      const rival = crab.crabRivalId
        ? this.entities.find((e) => e.id === crab.crabRivalId && e.category === 'crab')
        : undefined;
      const rx = (rival ? rival.x : (crab.crabThreatX ?? crab.x + 1)) - crab.x;
      const rz = (rival ? rival.z : (crab.crabThreatZ ?? crab.z)) - crab.z;
      const rDist = Math.hypot(rx, rz);

      if (rDist > 0.01) {
        const noseYaw = Math.atan2(rx, rz);
        crab.rotationY = this.rotateTowardsAngle(crab.rotationY, noseYaw, dt * 6.5);
        // Subtle sparring shuffle to hold optimal claw-display gap (~1.15 units)
        const nx = rx / rDist;
        const nz = rz / rDist;
        const radialAdjust = (rDist - 1.15) * 0.85;
        const strafe = Math.sin(crab.animCycle * 3.2) * 0.25;
        crab.vx = nx * radialAdjust - nz * strafe;
        crab.vz = nz * radialAdjust + nx * strafe;
      } else {
        crab.vx = 0;
        crab.vz = 0;
      }
      targetPosePitch = isHermit ? 0.04 : -0.18;

      if (crab.stateTimer <= 0) {
        const rivalScore = rival
          ? (rival.crabDominance ?? 1.0) + (rival.sizeScale ?? 1.0) * 0.5
          : 0;
        const myScore = dominance + (crab.sizeScale ?? 1.0) * 0.5;
        const lost = rival
          ? myScore < rivalScore || (Math.abs(myScore - rivalScore) < 1e-4 && crab.id > rival.id)
          : false;

        crab.crabRivalId = null;
        if (lost && rival) {
          crab.state = 'retreating';
          crab.stateTimer = 1.65;
          crab.crabThreatX = rival.x;
          crab.crabThreatZ = rival.z;
          const wp = this.pickWalkableCrabWaypoint(crab, 4.2, rival.x, rival.z);
          crab.targetX = wp.x;
          crab.targetZ = wp.z;
          this.onSedimentPuff?.(crab.x, crab.z, 0.40);
        } else {
          crab.state = 'foraging';
          crab.stateTimer = 2.8 + Math.random() * 2.5;
          const wp = this.pickWalkableCrabWaypoint(crab, 3.8, rival?.x, rival?.z);
          crab.targetX = wp.x;
          crab.targetZ = wp.z;
          this.onSpawnBubble?.(crab.x, crab.y + 0.28, crab.z, 2);
        }
      }
    } else if (crab.state === 'retreating') {
      const dx = crab.targetX - crab.x;
      const dz = crab.targetZ - crab.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 0.35) {
        this.steerCrabAlongVector(crab, dx, dz, dist, isHermit ? 1.12 : 1.65, dt, false);
      } else {
        crab.vx *= 0.7;
        crab.vz *= 0.7;
      }
      if (crab.stateTimer <= 0) {
        if (!isHermit && Math.random() < 0.38) {
          crab.state = 'burrowing';
          crab.stateTimer = 1.1;
          crab.vx = 0;
          crab.vz = 0;
          this.onSedimentPuff?.(crab.x, crab.z, 0.35);
        } else {
          crab.state = 'foraging';
          crab.stateTimer = 2.6 + Math.random() * 2.5;
          const wp = this.pickWalkableCrabWaypoint(crab, 3.8);
          crab.targetX = wp.x;
          crab.targetZ = wp.z;
        }
      }
    } else if (crab.state === 'eating') {
      crab.vx = 0;
      crab.vz = 0;
      targetPosePitch = 0.08;
      if (crab.stateTimer <= 0) {
        crab.state = 'foraging';
        crab.stateTimer = 3 + Math.random() * 3.5;
        const wp = this.pickWalkableCrabWaypoint(crab, 3.8);
        crab.targetX = wp.x;
        crab.targetZ = wp.z;
      }
    } else if (crab.state === 'defensive') {
      crab.vx = 0;
      crab.vz = 0;
      if (crab.crabThreatX !== undefined && crab.crabThreatZ !== undefined) {
        const tx = crab.crabThreatX - crab.x;
        const tz = crab.crabThreatZ - crab.z;
        if (tx * tx + tz * tz > 0.002) {
          const threatYaw = Math.atan2(tx, tz);
          crab.rotationY = this.rotateTowardsAngle(crab.rotationY, threatYaw, dt * 7.5);
        }
      }
      targetPosePitch = isHermit ? 0.12 : -0.26;
      if (isHermit) targetCrouch = Math.max(targetCrouch, 0.65);

      if (crab.stateTimer <= 0) {
        crab.state = Math.random() < 0.45 ? 'retreating' : 'foraging';
        crab.stateTimer = crab.state === 'retreating' ? 1.4 : 2.4;
        const wp = this.pickWalkableCrabWaypoint(crab, 3.8, crab.crabThreatX, crab.crabThreatZ);
        crab.targetX = wp.x;
        crab.targetZ = wp.z;
      }
    } else if (crab.state === 'resting') {
      crab.vx = 0;
      crab.vz = 0;
      if (crab.stateTimer <= 0) {
        crab.state = Math.random() < 0.35 ? 'sifting' : 'foraging';
        crab.stateTimer = crab.state === 'sifting' ? 2.0 : 3.0 + Math.random() * 3.0;
        if (crab.state === 'foraging') {
          const wp = this.pickWalkableCrabWaypoint(crab, 4.0);
          crab.targetX = wp.x;
          crab.targetZ = wp.z;
        }
      }
    } else {
      crab.state = 'foraging';
      crab.stateTimer = 2.0;
    }

    // Smooth decay/interpolation for burrowing, crouch, pose pitch, and alertness
    if (crab.state !== 'burrowing' && crab.state !== 'buried') {
      burrowDepth = Math.max(0, burrowDepth - dt * 1.45);
    }
    crouch += (targetCrouch - crouch) * Math.min(1, dt * 6.5);
    posePitch += (targetPosePitch - posePitch) * Math.min(1, dt * 8.0);
    crab.alertness = Math.max(0, crab.alertness - dt * 0.22);

    // Enforce the same acceleration bound for state-machine velocity overrides
    // (e.g. eating/defensive stops) as for ordinary waypoint steering.
    enforceFrameAccelerationLimit();

    // 6. Apply motion, obstacle push-out, gait phase & strict full-leg-span seabed grounding
    crab.x = Math.max(-12.3, Math.min(12.3, crab.x + crab.vx * dt));
    crab.z = Math.max(-4.6, Math.min(4.6, crab.z + crab.vz * dt));

    const crabMargin = this.getCrabHorizontalMargin(crab);
    const hitObstacle = this.resolveCrabObstaclePosition(crab, crabMargin);
    if (hitObstacle && (crab.state === 'foraging' || crab.state === 'retreating')) {
      if (!this.isPointClearOfCrabObstacles(crab.targetX, crab.targetZ, crabMargin)) {
        const safeWp = this.pickWalkableCrabWaypoint(crab, 4.0, crab.targetX, crab.targetZ);
        crab.targetX = safeWp.x;
        crab.targetZ = safeWp.z;
      }
    }

    // Periodic net-progress / concave-pocket anti-oscillation recovery
    const isActivelyWalking =
      crab.state === 'foraging' || crab.state === 'retreating' || crab.state === 'seeking_food';
    const remDx = crab.targetX - crab.x;
    const remDz = crab.targetZ - crab.z;
    if (isActivelyWalking && remDx * remDx + remDz * remDz > 0.2304) {
      const progTimer = (crab.crabProgressTimer ?? 0) + dt;
      if (progTimer >= 0.42) {
        const anchorX = crab.crabProgressX ?? crab.x;
        const anchorZ = crab.crabProgressZ ?? crab.z;
        const moveDx = crab.x - anchorX;
        const moveDz = crab.z - anchorZ;
        crab.crabProgressX = crab.x;
        crab.crabProgressZ = crab.z;
        crab.crabProgressTimer = 0;

        if (moveDx * moveDx + moveDz * moveDz < 0.0196) {
          const nextStuck = (crab.crabStuckTimer ?? 0) + progTimer;
          crab.crabStuckTimer = nextStuck;
          if (nextStuck >= 0.8) {
            crab.crabStuckTimer = 0;
            crab.crabDetourSign = -(crab.crabDetourSign || 1);
            crab.crabDetourTimer = 1.4;
            const escapeWp = this.pickWalkableCrabWaypoint(crab, 4.2, crab.targetX, crab.targetZ);
            crab.targetX = escapeWp.x;
            crab.targetZ = escapeWp.z;
            if (crab.state === 'seeking_food') {
              crab.crabSeekBypassTimer = 1.35;
            }
            const edx = escapeWp.x - crab.x;
            const edz = escapeWp.z - crab.z;
            const eDist = Math.hypot(edx, edz);
            if (eDist > 0.25) {
              this.steerCrabAlongVector(crab, edx, edz, eDist, isHermit ? 0.62 : 0.78, dt, true);
            }
          }
        } else {
          crab.crabStuckTimer = Math.max(0, (crab.crabStuckTimer ?? 0) - 0.35);
        }
      } else {
        crab.crabProgressTimer = progTimer;
      }
    } else {
      crab.crabProgressX = crab.x;
      crab.crabProgressZ = crab.z;
      crab.crabProgressTimer = 0;
      crab.crabStuckTimer = 0;
    }

    // Stuck-recovery may invoke steering after position integration; constrain
    // that final velocity too, relative to the same frame-entry velocity.
    enforceFrameAccelerationLimit();

    const speed = Math.hypot(crab.vx, crab.vz);
    const gaitConfig = crab.species === 'hermit_crab' ? CRAB_GAIT_CONFIG.hermit_crab : CRAB_GAIT_CONFIG.shore_crab;
    const gaitDelta = crab.state === 'burrowing' ? dt * 9.5 : speed * dt * getCrabGaitDistanceCoefficient(gaitConfig);
    crab.crabGaitPhase = ((crab.crabGaitPhase ?? 0) + gaitDelta) % (Math.PI * 200);
    crab.crabBurrowDepth = burrowDepth;
    crab.crabCrouch = crouch;
    crab.crabPosePitch = posePitch;

    const scale = (crab.sizeScale ?? 1.15) * 1.55;
    const legReachX = (isHermit ? 0.78 : 1.02) * scale;
    const legReachZ = (isHermit ? 0.56 : 0.64) * scale;
    const cosY = Math.cos(crab.rotationY);
    const sinY = Math.sin(crab.rotationY);

    const sandH = this.sampleCrabTerrainY(crab.x, crab.z);

    // Sample full 13-point terrain footprint (center + inner belly ring + outer 8-leg & diagonal tips)
    const hRight = this.sampleCrabFootingY(crab.x + cosY * legReachX, crab.z - sinY * legReachX);
    const hLeft = this.sampleCrabFootingY(crab.x - cosY * legReachX, crab.z + sinY * legReachX);
    const hFront = this.sampleCrabFootingY(crab.x + sinY * legReachZ, crab.z + cosY * legReachZ);
    const hBack = this.sampleCrabFootingY(crab.x - sinY * legReachZ, crab.z - cosY * legReachZ);

    const diagX = legReachX * 0.72;
    const diagZ = legReachZ * 0.72;
    const hFR = this.sampleCrabFootingY(crab.x + cosY * diagX + sinY * diagZ, crab.z - sinY * diagX + cosY * diagZ);
    const hFL = this.sampleCrabFootingY(crab.x - cosY * diagX + sinY * diagZ, crab.z + sinY * diagX + cosY * diagZ);
    const hBR = this.sampleCrabFootingY(crab.x + cosY * diagX - sinY * diagZ, crab.z - sinY * diagX - cosY * diagZ);
    const hBL = this.sampleCrabFootingY(crab.x - cosY * diagX - sinY * diagZ, crab.z + sinY * diagX - cosY * diagZ);

    const innerX = legReachX * 0.48;
    const innerZ = legReachZ * 0.48;
    const hMidR = this.sampleCrabFootingY(crab.x + cosY * innerX, crab.z - sinY * innerX);
    const hMidL = this.sampleCrabFootingY(crab.x - cosY * innerX, crab.z + sinY * innerX);
    const hMidF = this.sampleCrabFootingY(crab.x + sinY * innerZ, crab.z + cosY * innerZ);
    const hMidB = this.sampleCrabFootingY(crab.x - sinY * innerZ, crab.z - cosY * innerZ);

    const highestSubstrate = Math.max(
      sandH,
      hRight,
      hLeft,
      hFront,
      hBack,
      hFR,
      hFL,
      hBR,
      hBL,
      hMidR,
      hMidL,
      hMidF,
      hMidB
    );

    const walkClearance = (isHermit ? 0.08 : 0.095) * scale;
    const baseElevation = Math.max(sandH + walkClearance, highestSubstrate + 0.055 * scale);
    const crouchDrop = crouch * 0.04 * scale;
    const burrowDrop = burrowDepth * 0.075 * scale;
    crab.y = Math.max(sandH + 0.06, highestSubstrate + 0.025, baseElevation - crouchDrop - burrowDrop);

    // Align crab orientation smoothly to terrain slope across its actual body/leg span
    const slopeSpanX = 0.65 * scale;
    const slopeSpanZ = 0.50 * scale;
    const sR = this.sampleCrabFootingY(crab.x + slopeSpanX, crab.z);
    const sL = this.sampleCrabFootingY(crab.x - slopeSpanX, crab.z);
    const sF = this.sampleCrabFootingY(crab.x, crab.z + slopeSpanZ);
    const sB = this.sampleCrabFootingY(crab.x, crab.z - slopeSpanZ);
    const slopeX = (sR - sL) / (2 * slopeSpanX);
    const slopeZ = (sF - sB) / (2 * slopeSpanZ);

    const localSlopeZ = slopeX * sinY + slopeZ * cosY;
    const localSlopeX = slopeX * cosY - slopeZ * sinY;

    const targetPitch = -Math.atan(Math.max(-0.55, Math.min(0.55, localSlopeZ))) + posePitch;
    const targetRoll = Math.atan(Math.max(-0.55, Math.min(0.55, localSlopeX)));
    crab.pitch += (targetPitch - crab.pitch) * Math.min(1, dt * 8.0);
    crab.roll += (targetRoll - crab.roll) * Math.min(1, dt * 8.0);
  }

  // ==================== SNAIL BEHAVIOR ====================
  private updateSnail(snail: MicroFaunaEntity, dt: number) {
    snail.stateTimer -= dt;

    if (snail.state === 'retracted') {
      // Retracted within shell: strictly stationary
      snail.vx = 0;
      snail.vy = 0;
      snail.vz = 0;
      if (snail.stateTimer <= 0) {
        snail.state = 'gliding';
        snail.stateTimer = 5 + Math.random() * 5;
      }
      return;
    }

    // Radula Scraping Cycle: Crawl forward -> rasp radula -> hesitation check
    snail.radulaPhase = ((snail.radulaPhase ?? 0) + dt * 0.9) % 1.0;
    let radulaSpeedFactor = 1.0;
    if (snail.radulaPhase > 0.45 && snail.radulaPhase <= 0.85) {
      radulaSpeedFactor = 0.24; // Head dips down, rasping radula against biofilm
    } else if (snail.radulaPhase > 0.85) {
      radulaSpeedFactor = 0.55; // Micro-hesitation before next thrust
    }

    if (snail.attachedSurface === 'front_glass') {
      // Front glass pane grazing: slow, steady, authentic gastropod glide
      const crawlSpeed = 0.06 * radulaSpeedFactor;
      const dx = snail.targetX - snail.x;
      const dy = snail.targetY - snail.y;
      const dist = Math.sqrt(dx * dx + dy * dy);

      if (dist > 0.25) {
        let targetAngle = Math.atan2(dy, dx);

        // Avert glass perimeter
        if (snail.x < -11.0) targetAngle = 0;
        else if (snail.x > 11.0) targetAngle = Math.PI;
        if (snail.y < -4.5) targetAngle = Math.PI * 0.5;
        else if (snail.y > 4.5) targetAngle = -Math.PI * 0.5;

        // Current XY heading stored via (-snail.pitch) in YXZ Euler glass orientation
        let heading = Number.isFinite(snail.pitch) ? -snail.pitch : 0;
        const diff = this.normalizeAngleDiff(targetAngle, heading);
        heading += diff * Math.min(1.0, dt * 1.6);

        snail.vx = Math.cos(heading) * crawlSpeed;
        snail.vy = Math.sin(heading) * crawlSpeed;
        snail.x += snail.vx * dt;
        snail.y += snail.vy * dt;
        snail.pitch = -heading;
      } else {
        snail.vx = 0;
        snail.vy = 0;
        if (snail.stateTimer <= 0) {
          // Pick next gentle grazing destination on glass
          snail.targetX = Math.max(-11.0, Math.min(11.0, snail.x + (Math.random() - 0.5) * 3.5));
          snail.targetY = Math.max(-4.8, Math.min(4.8, snail.y + (Math.random() - 0.5) * 2.5));
          snail.stateTimer = 4 + Math.random() * 5;
        }
      }

      // Proper glass alignment in YXZ order:
      // sole (-Y) pressed flat against front glass (+Z), shell (+Y) pointing into tank (-Z), head (+Z) aligned with (vx, vy)
      snail.rotationY = Math.PI * 0.5;
      snail.roll = -Math.PI * 0.5;
      snail.z = 6.08;
      snail.x = Math.max(-12.0, Math.min(12.0, snail.x));
      snail.y = Math.max(-5.2, Math.min(5.2, snail.y));

      // Active Algae Grazing! (tracked in simulationTime seconds)
      const now = this.simulationTime;
      const lastGraze = this.lastGrazeTime.get(snail.id);
      if ((lastGraze === undefined || now - lastGraze >= 1.2) && snail.radulaPhase > 0.45 && snail.radulaPhase < 0.85) {
        this.lastGrazeTime.set(snail.id, now);
        const canvasX = ((snail.x - -14.2) / 28.4) * this.floraSim.width;
        const canvasY = ((7.2 - snail.y) / 14.4) * this.floraSim.height;
        this.floraSim.cleanRadius(canvasX, canvasY, 10);
        aquariumAudio.playSnailGraze();
        this.onSpawnBubble?.(snail.x, snail.y + 0.05, snail.z - 0.05, 1);
      }
    } else if (snail.attachedSurface === 'left_glass' || snail.attachedSurface === 'right_glass') {
      // Side glass pane grazing: sole pressed flush against ±X glass, dorsal body & shell facing into tank
      const crawlSpeed = 0.06 * radulaSpeedFactor;
      const dy = snail.targetY - snail.y;
      const dz = snail.targetZ - snail.z;
      const dist = Math.sqrt(dy * dy + dz * dz);

      if (dist > 0.25) {
        let targetAngle = Math.atan2(dy, dz);
        if (snail.z < -4.4) targetAngle = 0;
        else if (snail.z > 4.4) targetAngle = Math.PI;
        if (snail.y < -4.6) targetAngle = Math.PI * 0.5;
        else if (snail.y > 4.0) targetAngle = -Math.PI * 0.5;

        let heading = Number.isFinite(snail.pitch) ? -snail.pitch : 0;
        const diff = this.normalizeAngleDiff(targetAngle, heading);
        heading += diff * Math.min(1.0, dt * 1.6);

        snail.vx = 0;
        snail.vy = Math.sin(heading) * crawlSpeed;
        snail.vz = Math.cos(heading) * crawlSpeed;
        snail.y += snail.vy * dt;
        snail.z += snail.vz * dt;
        snail.pitch = -heading;
      } else {
        snail.vx = 0;
        snail.vy = 0;
        snail.vz = 0;
        if (snail.stateTimer <= 0) {
          snail.targetY = Math.max(-4.5, Math.min(3.8, snail.y + (Math.random() - 0.5) * 2.4));
          snail.targetZ = Math.max(-4.2, Math.min(4.2, snail.z + (Math.random() - 0.5) * 3.0));
          snail.stateTimer = 4 + Math.random() * 5;
        }
      }

      snail.rotationY = 0;
      snail.roll = snail.attachedSurface === 'left_glass' ? -Math.PI * 0.5 : Math.PI * 0.5;
      snail.x = snail.attachedSurface === 'left_glass' ? -13.95 : 13.95;
      snail.y = Math.max(-4.8, Math.min(4.2, snail.y));
      snail.z = Math.max(-4.6, Math.min(4.6, snail.z));
    } else {
      // Substrate / Sand bed crawling: calm glide aligned with +Z head axis & terrain contour clamping
      const snailMargin = Math.max(0.45, snail.sizeScale * 0.85);
      const crawlSpeed = 0.07 * radulaSpeedFactor;
      const dx = snail.targetX - snail.x;
      const dz = snail.targetZ - snail.z;
      const dist = Math.sqrt(dx * dx + dz * dz);

      if (dist > 0.25) {
        const targetAngle = Math.atan2(dx, dz);
        const diff = this.normalizeAngleDiff(targetAngle, snail.rotationY);
        snail.rotationY += diff * Math.min(1.0, dt * 1.8);

        snail.vx = Math.sin(snail.rotationY) * crawlSpeed;
        snail.vz = Math.cos(snail.rotationY) * crawlSpeed;
        snail.x += snail.vx * dt;
        snail.z += snail.vz * dt;
      } else {
        snail.vx = 0;
        snail.vz = 0;
        if (snail.stateTimer <= 0) {
          // Pick bright foreground/midground open sand target, avoiding deep troughs
          let nextX = snail.x;
          let nextZ = snail.z;
          for (let attempt = 0; attempt < 6; attempt++) {
            const candX = Math.max(-9.5, Math.min(9.5, snail.x + (Math.random() - 0.5) * 3.8));
            const candZ = Math.max(-1.0, Math.min(4.3, snail.z + (Math.random() - 0.5) * 2.8));
            if (
              this.isPointClearOfCrabObstacles(candX, candZ, snailMargin) &&
              this.sampleTerrainY(candX, candZ) > -6.95
            ) {
              nextX = candX;
              nextZ = candZ;
              break;
            }
          }
          snail.targetX = nextX;
          snail.targetZ = nextZ;
          snail.stateTimer = 4 + Math.random() * 5;
        }
      }

      const pushed = this.resolveCrabObstaclePosition(snail, snailMargin);
      if (pushed && !this.isPointClearOfCrabObstacles(snail.targetX, snail.targetZ, snailMargin)) {
        snail.targetX = Math.max(-9.5, Math.min(9.5, snail.x + (Math.random() - 0.5) * 3.0));
        snail.targetZ = Math.max(0.5, Math.min(4.2, snail.z + (Math.random() - 0.5) * 2.4));
      }

      snail.x = Math.max(-12.0, Math.min(12.0, snail.x));
      snail.z = Math.max(-4.5, Math.min(4.5, snail.z));

      const footSpan = Math.max(0.24, snail.sizeScale * 0.52);
      const hCenter = this.sampleTerrainY(snail.x, snail.z);
      const hR = this.sampleTerrainY(snail.x + footSpan, snail.z);
      const hL = this.sampleTerrainY(snail.x - footSpan, snail.z);
      const hF = this.sampleTerrainY(snail.x, snail.z + footSpan);
      const hB = this.sampleTerrainY(snail.x, snail.z - footSpan);
      const maxFootH = Math.max(hCenter, hR, hL, hF, hB);
      const targetY = Math.max(hCenter + 0.052, maxFootH + 0.028);
      snail.y += (targetY - snail.y) * Math.min(1.0, dt * 8.0);
      if (snail.y < maxFootH + 0.022) {
        snail.y = maxFootH + 0.022;
      }

      // Align snail sole to seabed slope
      const cosY = Math.cos(snail.rotationY);
      const sinY = Math.sin(snail.rotationY);
      const slopeX = (hR - hL) / (2 * footSpan);
      const slopeZ = (hF - hB) / (2 * footSpan);
      const localSlopeZ = slopeX * sinY + slopeZ * cosY;
      const localSlopeX = slopeX * cosY - slopeZ * sinY;
      const targetPitch = -Math.atan(Math.max(-0.45, Math.min(0.45, localSlopeZ)));
      const targetRoll = Math.atan(Math.max(-0.45, Math.min(0.45, localSlopeX)));
      snail.pitch += (targetPitch - snail.pitch) * Math.min(1.0, dt * 6.0);
      snail.roll += (targetRoll - snail.roll) * Math.min(1.0, dt * 6.0);
    }
  }

  // ==================== GHOST SHRIMP BEHAVIOR ====================
  private updateShrimp(shrimp: MicroFaunaEntity, dt: number) {
    shrimp.stateTimer -= dt;
    shrimp.animCycle += dt * 3.0;

    // Pleopod flutter frequency
    const isHovering = shrimp.state === 'hovering' || shrimp.state === 'escape_dart' || shrimp.state === 'cleaning';
    const pleopodRate = shrimp.state === 'escape_dart' ? 32.0 : shrimp.state === 'cleaning' ? 22.0 : (isHovering ? 16.0 : 4.0);
    shrimp.pleopodPhase = ((shrimp.pleopodPhase ?? 0) + dt * pleopodRate) % (Math.PI * 2);

    // Threat detection: Crab approaching or fast fish triggers Caridoid Escape Reaction
    if (shrimp.state !== 'escape_dart') {
      for (let j = 0; j < this.entities.length; j++) {
        const other = this.entities[j];
        if (
          (other.category === 'crab' && other.state !== 'buried') ||
          (other.category === 'shrimp' && other.id !== shrimp.id)
        ) {
          const dx = shrimp.x - other.x;
          const dz = shrimp.z - other.z;
          const dSq = dx * dx + dz * dz;
          const dy = Math.abs(shrimp.y - other.y);
          if (dSq < (other.category === 'crab' ? 2.5 : 0.8) && dy < 1.2 && dSq > 0.001) {
            const dist = Math.sqrt(dSq);
            this.triggerShrimpEscape(shrimp, dx / dist, dz / dist);
            break;
          }
        }
      }
    }

    if (shrimp.state === 'escape_dart') {
      // Rapid retro-propulsion with hydrodynamic decay
      shrimp.x += shrimp.vx * dt;
      shrimp.y += shrimp.vy * dt;
      shrimp.z += shrimp.vz * dt;

      shrimp.vx *= (1.0 - 2.2 * dt);
      shrimp.vz *= (1.0 - 2.2 * dt);
      shrimp.vy -= 1.4 * dt;

      // Abdomen flex: curled under cephalothorax, then opening
      shrimp.abdomenFlex = Math.max(0.2, (shrimp.abdomenFlex ?? 1.2) - dt * 2.0);

      if (shrimp.stateTimer <= 0) {
        shrimp.state = 'hovering';
        shrimp.stateTimer = 1.6 + Math.random() * 2.0;
      }
    } else if (shrimp.state === 'hovering') {
      // Graceful midwater hovering with neutral buoyancy
      shrimp.abdomenFlex = 0.22;

      const dx = shrimp.targetX - shrimp.x;
      const dz = shrimp.targetZ - shrimp.z;
      const dist = Math.sqrt(dx * dx + dz * dz);

      if (dist > 0.3) {
        const hoverSpd = 0.65;
        const targetHeading = Math.atan2(dz, dx);
        let diff = targetHeading - shrimp.rotationY;
        while (diff < -Math.PI) diff += Math.PI * 2;
        while (diff > Math.PI) diff -= Math.PI * 2;
        shrimp.rotationY += diff * Math.min(1.0, dt * 2.5);

        shrimp.vx = Math.cos(shrimp.rotationY) * hoverSpd;
        shrimp.vz = Math.sin(shrimp.rotationY) * hoverSpd;
      } else {
        shrimp.vx *= 0.85;
        shrimp.vz *= 0.85;
      }

      // Neutral buoyancy gentle undulating
      shrimp.vy = Math.sin(shrimp.animCycle * 1.8) * 0.25;

      shrimp.x += shrimp.vx * dt;
      shrimp.y += shrimp.vy * dt;
      shrimp.z += shrimp.vz * dt;

      if (shrimp.stateTimer <= 0) {
        if (Math.random() < 0.5) {
          shrimp.state = 'perched';
          shrimp.stateTimer = 2.5 + Math.random() * 4.0;
        } else {
          shrimp.targetX = Math.max(-10, Math.min(10, shrimp.x + (Math.random() - 0.5) * 4.0));
          shrimp.targetZ = Math.max(-4, Math.min(4, shrimp.z + (Math.random() - 0.5) * 3.5));
          shrimp.stateTimer = 2.0 + Math.random() * 3.0;
        }
      }
    } else if (shrimp.state === 'foraging') {
      // Substrate / Rock foraging with chelae plucking
      shrimp.abdomenFlex = 0.32;
      const dx = shrimp.targetX - shrimp.x;
      const dz = shrimp.targetZ - shrimp.z;
      const dist = Math.sqrt(dx * dx + dz * dz);

      if (dist > 0.25) {
        const scuttleSpd = 0.55;
        const targetHeading = Math.atan2(dz, dx);
        let diff = targetHeading - shrimp.rotationY;
        while (diff < -Math.PI) diff += Math.PI * 2;
        while (diff > Math.PI) diff -= Math.PI * 2;
        shrimp.rotationY += diff * Math.min(1.0, dt * 3.5);

        shrimp.vx = Math.cos(shrimp.rotationY) * scuttleSpd;
        shrimp.vz = Math.sin(shrimp.rotationY) * scuttleSpd;
      } else {
        shrimp.vx = 0;
        shrimp.vz = 0;
        if (shrimp.stateTimer <= 0) {
          if (Math.random() < 0.4) {
            shrimp.state = 'hovering';
            shrimp.stateTimer = 2.0 + Math.random() * 3.0;
          } else {
            shrimp.targetX = Math.max(-11, Math.min(11, shrimp.x + (Math.random() - 0.5) * 3.0));
            shrimp.targetZ = Math.max(-4.2, Math.min(4.2, shrimp.z + (Math.random() - 0.5) * 3.0));
            shrimp.stateTimer = 2.0 + Math.random() * 3.0;
          }
        }
      }

      shrimp.x += shrimp.vx * dt;
      shrimp.z += shrimp.vz * dt;
      const sandY = getSandBedHeight(shrimp.x, shrimp.z) + 0.18;
      shrimp.y += (sandY - shrimp.y) * Math.min(1.0, dt * 5.0);
    } else if (shrimp.state === 'cleaning') {
      // Symbiotic Cleaner-Shrimp Station: lively antenna wave & gentle hover while attending a nearby fish
      shrimp.vx *= 0.82;
      shrimp.vz *= 0.82;
      shrimp.vy = Math.sin(shrimp.animCycle * 4.5) * 0.16;
      shrimp.abdomenFlex = 0.24 + Math.sin(shrimp.animCycle * 5.0) * 0.08;
      shrimp.y += shrimp.vy * dt;

      if (Math.random() < dt * 2.2) {
        this.onSpawnBubble?.(shrimp.x, shrimp.y + 0.15, shrimp.z, 1);
      }

      if (shrimp.stateTimer <= 0) {
        shrimp.state = 'perched';
        shrimp.stateTimer = 2.4 + Math.random() * 2.5;
      }
    } else {
      // Perched
      shrimp.vx = 0;
      shrimp.vy = 0;
      shrimp.vz = 0;
      shrimp.abdomenFlex = 0.28;

      if (shrimp.stateTimer <= 0) {
        shrimp.state = Math.random() < 0.6 ? 'foraging' : 'hovering';
        shrimp.stateTimer = 2.5 + Math.random() * 3.5;
        shrimp.targetX = Math.max(-10, Math.min(10, shrimp.x + (Math.random() - 0.5) * 4.0));
        shrimp.targetZ = Math.max(-4, Math.min(4, shrimp.z + (Math.random() - 0.5) * 3.5));
      }
    }

    // Cleaner-Shrimp Station invitation: detect calm passing meso-fish near perched/foraging shrimp
    if ((shrimp.state === 'perched' || shrimp.state === 'foraging') && this.boidSim?.boids) {
      const boids = this.boidSim.boids;
      for (let bIdx = 0; bIdx < boids.length; bIdx++) {
        const fish = boids[bIdx];
        if (
          fish.regime === 'macro_pelagic' ||
          (fish.physicalSliceAlpha ?? fish.temporalAlpha) < 0.4 ||
          fish.isBursting ||
          (fish.cleaningTimer ?? 0) > 0
        ) {
          continue;
        }
        const fdx = fish.x - shrimp.x;
        const fdy = fish.y - shrimp.y;
        const fdz = fish.z - shrimp.z;
        const fDistSq = fdx * fdx + fdy * fdy + fdz * fdz;
        if (fDistSq < 2.7) {
          shrimp.state = 'cleaning';
          shrimp.stateTimer = 1.55;
          shrimp.alertness = 0.72;
          shrimp.rotationY = Math.atan2(fdz, fdx);
          fish.cleaningTimer = 1.5;
          fish.bioluminescence = Math.min(1.0, fish.bioluminescence + 0.3);
          this.onSpawnBubble?.(shrimp.x, shrimp.y + 0.16, shrimp.z, 2);
          this.onCleanerStationEvent?.(
            (shrimp.x + fish.x) * 0.5,
            (shrimp.y + fish.y) * 0.5,
            (shrimp.z + fish.z) * 0.5
          );
          break;
        }
      }
    }

    // Boundaries
    shrimp.x = Math.max(-12, Math.min(12, shrimp.x));
    shrimp.z = Math.max(-4.5, Math.min(4.5, shrimp.z));
    const minY = getSandBedHeight(shrimp.x, shrimp.z) + 0.16;
    if (shrimp.y < minY) {
      shrimp.y = minY;
      if (shrimp.state === 'escape_dart') shrimp.vy = Math.abs(shrimp.vy) * 0.4;
    }
    if (shrimp.y > 4.8) {
      shrimp.y = 4.8;
      if (shrimp.state === 'escape_dart') shrimp.vy = -0.2;
    }
  }

  private triggerShrimpEscape(shrimp: MicroFaunaEntity, repelDirX: number, repelDirZ: number) {
    shrimp.state = 'escape_dart';
    shrimp.stateTimer = 0.38;
    shrimp.alertness = 1.0;
    shrimp.abdomenFlex = 1.35; // Instant tail curl snap
    const dartSpeed = 5.4;
    shrimp.vx = repelDirX * dartSpeed;
    shrimp.vz = repelDirZ * dartSpeed;
    shrimp.vy = 1.7 + Math.random() * 0.6;
    shrimp.rotationY = Math.atan2(-repelDirZ, -repelDirX);
    this.onSpawnBubble?.(shrimp.x, shrimp.y, shrimp.z, 2);
  }

  // ==================== MULTI-SPECIES MEDUSA SOFT-BODY & HYDRODYNAMIC LOCOMOTION ====================
  private updateMedusa(medusa: MicroFaunaEntity, dt: number, dayNightPhase: number = 0.25) {
    if (dt <= 0) return;
    medusa.stateTimer -= dt;

    const profile = getMedusaLocomotionProfile(medusa.species);

    // Initialize soft-body state defensively (handles externally constructed entities)
    let c = medusa.constriction ?? 0;
    let cVel = medusa.constrictionVel ?? 0;
    let strain = medusa.bellStrain ?? 0;
    let strainVel = medusa.bellStrainVel ?? 0;
    let wake = medusa.jetWakeStrength ?? 0;
    let hx = medusa.swimHeadingX ?? 0;
    let hy = medusa.swimHeadingY ?? 1;
    let hz = medusa.swimHeadingZ ?? 0;
    const pulseIntensity = medusa.pulseIntensity ?? 1.0;

    // 1. Diel Vertical Migration: Species-tinted Phototaxis Depth Layer
    const isDaylight = dayNightPhase >= 0.15 && dayNightPhase <= 0.45;
    const isNight = dayNightPhase >= 0.65 || dayNightPhase < 0.10;
    let preferredDepth = -0.4 + profile.preferredDepthBias;
    if (isDaylight) {
      preferredDepth = -2.4 + profile.preferredDepthBias + Math.sin(medusa.secondaryCycle * 0.25) * 0.85;
    } else if (isNight) {
      preferredDepth = 2.1 + profile.preferredDepthBias * 0.5 + Math.sin(medusa.secondaryCycle * 0.25) * 1.05;
    } else {
      preferredDepth = -0.3 + profile.preferredDepthBias + Math.sin(medusa.secondaryCycle * 0.25) * 0.95;
    }

    // 2. Bioluminescent Startle Flash & Escape Trigger from fast fish wakes
    if (this.boidSim && this.boidSim.boids) {
      const boids = this.boidSim.boids;
      for (let bIdx = 0; bIdx < boids.length; bIdx += 4) {
        const fish = boids[bIdx];
        if ((fish.physicalSliceAlpha ?? fish.temporalAlpha) <= 0.15) continue;
        const fdx = medusa.x - fish.x;
        const fdy = medusa.y - fish.y;
        const fdz = medusa.z - fish.z;
        const fDistSq = fdx * fdx + fdy * fdy + fdz * fdz;
        if (fDistSq < 4.2 && fish.speed > 2.2) {
          medusa.alertness = 1.0;
          medusa.pulseIntensity = 1.65;
          medusa.escapePulsesRemaining = Math.max(medusa.escapePulsesRemaining ?? 0, 3);
          const fDist = Math.max(0.25, Math.sqrt(fDistSq));
          medusa.targetX = Math.max(-10.5, Math.min(10.5, medusa.x + (fdx / fDist) * 4.5));
          medusa.targetZ = Math.max(-3.8, Math.min(3.8, medusa.z + (fdz / fDist) * 4.5));
          if (medusa.state !== 'contracting') {
            medusa.state = 'contracting';
            medusa.stateTimer = profile.escapeContractDuration;
          }
          break;
        }
      }
    }

    // 3. Smooth 3D Heading Steering (wander, helical spiral bias, diel depth, tank margins, avoidance)
    const sandFloor = this.sampleTerrainY(medusa.x, medusa.z) + 1.25;
    const isEscaping = (medusa.escapePulsesRemaining ?? 0) > 0;

    const idSeed = medusa.id.charCodeAt(medusa.id.length - 1) || 0;
    const wanderAngle = medusa.secondaryCycle * 0.22 + idSeed;
    const spiralAngle = medusa.secondaryCycle * profile.spiralRate + idSeed * 1.7;
    const spiralX = Math.cos(spiralAngle) * profile.spiralStrength;
    const spiralZ = Math.sin(spiralAngle) * profile.spiralStrength;

    const toTargetX = (medusa.targetX - medusa.x) * 0.14 + Math.cos(wanderAngle) * 0.18 + spiralX;
    const toTargetZ = (medusa.targetZ - medusa.z) * 0.14 + Math.sin(wanderAngle * 0.87) * 0.18 + spiralZ;
    let desiredX = toTargetX;
    let desiredZ = toTargetZ;

    // Moon jellies cruise more horizontally when near preferred depth; sea nettles maintain more vertical poise
    const uprightBias = profile.species === 'moon_jelly' ? 0.44 : profile.species === 'sea_nettle' ? 0.82 : 0.72;
    let desiredY = uprightBias + (preferredDepth - medusa.y) * 0.16;

    // Gentle desk-lamp negative phototaxis
    if (this.deskLampState.active) {
      const ldx = medusa.x - this.deskLampState.x;
      const ldy = medusa.y - this.deskLampState.y;
      const ldz = medusa.z - this.deskLampState.z;
      const lDistSq = ldx * ldx + ldy * ldy + ldz * ldz;
      if (lDistSq < 110.0 && lDistSq > 0.04) {
        const lDist = Math.sqrt(lDistSq);
        const shadePush = (1.0 - lDist / 10.5) * 0.44;
        desiredX += (ldx / lDist) * shadePush;
        desiredZ += (ldz / lDist) * shadePush * 0.6;
      }
    }

    // Soft glass & terrain boundary turn-away steering
    if (medusa.x > 9.4) desiredX -= (medusa.x - 9.4) * 0.55;
    if (medusa.x < -9.4) desiredX += (-9.4 - medusa.x) * 0.55;
    if (medusa.z > 3.2) desiredZ -= (medusa.z - 3.2) * 0.65;
    if (medusa.z < -3.2) desiredZ += (-3.2 - medusa.z) * 0.65;
    if (medusa.y > 4.2) desiredY -= (medusa.y - 4.2) * 0.75;
    if (medusa.y < sandFloor + 1.0) desiredY += (sandFloor + 1.0 - medusa.y) * 1.15;

    // Conspecific gentle avoidance
    for (let j = 0; j < this.entities.length; j++) {
      const other = this.entities[j];
      if (other.category === 'medusa' && other.id !== medusa.id) {
        const odx = medusa.x - other.x;
        const ody = medusa.y - other.y;
        const odz = medusa.z - other.z;
        const oDistSq = odx * odx + ody * ody + odz * odz;
        if (oDistSq < 3.6 && oDistSq > 0.001) {
          const oDist = Math.sqrt(oDistSq);
          const rep = (1.0 - oDist / 1.9) * 0.55;
          desiredX += (odx / oDist) * rep;
          desiredY += (ody / oDist) * rep * 0.6;
          desiredZ += (odz / oDist) * rep;
        }
      }
    }

    // Species-calibrated max natural bell tilt angle
    const minUpY = isEscaping ? Math.min(0.35, profile.minUpY) : profile.minUpY;
    const desHoriz = Math.sqrt(desiredX * desiredX + desiredZ * desiredZ);
    const desLen = Math.sqrt(desiredX * desiredX + desiredY * desiredY + desiredZ * desiredZ) || 1.0;
    let normDesX = desiredX / desLen;
    let normDesY = desiredY / desLen;
    let normDesZ = desiredZ / desLen;
    if (normDesY < minUpY && desHoriz > 0.0001) {
      normDesY = minUpY;
      const scaleH = Math.sqrt(Math.max(0, 1.0 - minUpY * minUpY)) / (desHoriz / desLen);
      normDesX *= scaleH;
      normDesZ *= scaleH;
    } else if (normDesY < minUpY) {
      normDesX = 0;
      normDesY = 1;
      normDesZ = 0;
    }

    // Steer heading smoothly
    const turnRate =
      medusa.state === 'contracting'
        ? (isEscaping ? 4.2 : profile.species === 'crown_jelly' ? 3.1 : 2.3)
        : (profile.species === 'moon_jelly' ? 1.35 : 1.05);
    const turnAlpha = 1.0 - Math.exp(-dt * turnRate);
    hx += (normDesX - hx) * turnAlpha;
    hy += (normDesY - hy) * turnAlpha;
    hz += (normDesZ - hz) * turnAlpha;
    const hLen = Math.sqrt(hx * hx + hy * hy + hz * hz) || 1.0;
    hx /= hLen;
    hy /= hLen;
    hz /= hLen;

    // 4. Phase State Machine Driving Continuous Muscular Target (Species Cadence + Parachute Diastole)
    let bellTarget = 0;
    if (medusa.state === 'contracting') {
      const duration = isEscaping ? profile.escapeContractDuration : profile.contractDuration;
      const progress = Math.max(0, Math.min(1.0, 1.0 - medusa.stateTimer / duration));
      const envelope = Math.sin(progress * Math.PI * 0.65);
      bellTarget = envelope * (profile.bellAmp * pulseIntensity);
      medusa.strokePhase = progress * 0.35;

      if (medusa.stateTimer <= 0) {
        medusa.state = 'relaxing';
        if (medusa.escapePulsesRemaining && medusa.escapePulsesRemaining > 0) {
          medusa.escapePulsesRemaining--;
          medusa.stateTimer = profile.escapeRelaxDuration;
        } else {
          medusa.stateTimer = profile.relaxMin + Math.random() * profile.relaxSpan;
          medusa.pulseIntensity = 1.0;
        }
        // Pick next drift waypoint smoothly (Moon jellies pick wider horizontal arcs)
        const wanderRadiusX = profile.species === 'moon_jelly' ? 6.8 : 4.2;
        const wanderRadiusZ = profile.species === 'moon_jelly' ? 4.6 : 3.4;
        medusa.targetX = Math.max(-10.5, Math.min(10.5, medusa.x + (Math.random() - 0.5) * wanderRadiusX));
        medusa.targetZ = Math.max(-3.6, Math.min(3.6, medusa.z + (Math.random() - 0.5) * wanderRadiusZ));
      }
    } else {
      const relaxDuration = isEscaping ? profile.escapeRelaxDuration : profile.relaxMin + profile.relaxSpan * 0.5;
      const progress = Math.max(0, Math.min(1.0, 1.0 - medusa.stateTimer / relaxDuration));
      // Late diastole parachute widening for gliding/drifting morphotypes
      bellTarget = !isEscaping && progress > 0.58 ? profile.parachuteFlare * Math.sin((progress - 0.58) / 0.42 * Math.PI) : 0;
      medusa.strokePhase = 0.35 + progress * 0.65;

      if (medusa.stateTimer <= 0) {
        medusa.state = 'contracting';
        const nextEscaping = (medusa.escapePulsesRemaining ?? 0) > 0;
        medusa.stateTimer = nextEscaping ? profile.escapeContractDuration : profile.contractDuration;
        if (!nextEscaping) {
          medusa.pulseIntensity = 1.0;
        }
        aquariumAudio.playMedusaPulse();
      }
    }
    medusa.bellTarget = bellTarget;

    // 5. 2nd-Order Viscoelastic Bell Spring-Damper + Mesoglea Rim Strain ODE
    const subSteps = 2;
    const subDt = dt / subSteps;
    let totalThrustImpulse = 0;
    let totalRefillBoost = 0;

    const kSpring =
      medusa.state === 'contracting'
        ? (isEscaping ? profile.kSpringContract * 1.42 : profile.kSpringContract)
        : profile.kSpringRelax;
    const cDamp = medusa.state === 'contracting' ? profile.cDampContract : profile.cDampRelax;
    const kStrain = 115.0;
    const cStrainDamp = 4.8;

    for (let s = 0; s < subSteps; s++) {
      const prevCVel = cVel;
      const elasticRestoring = kSpring * (bellTarget - c) - 18.0 * c * c * c;
      const accC = elasticRestoring - cDamp * cVel;
      cVel += accC * subDt;
      c += cVel * subDt;
      c = Math.max(-0.52, Math.min(1.85, c));

      const cJerk = (cVel - prevCVel) / Math.max(1e-4, subDt);
      const accStrain = -kStrain * strain - cStrainDamp * strainVel - cJerk * 0.022;
      strainVel += accStrain * subDt;
      strain += strainVel * subDt;
      strain = Math.max(-0.5, Math.min(0.5, strain));

      if (cVel > 0.02) {
        const squeezeEff = cVel * (0.45 + 0.55 * Math.max(0, c));
        totalThrustImpulse += squeezeEff * profile.thrustGain * subDt;
      } else if (cVel < -0.05 && c > -0.18) {
        totalRefillBoost += (-cVel) * profile.refillBoost * subDt;
      }
    }

    // Apply jet thrust + stopping-vortex boost along true 3D tilted bell axis (hx, hy, hz)
    const axialPush = totalThrustImpulse + totalRefillBoost;
    medusa.vx += hx * axialPush;
    medusa.vy += hy * axialPush;
    medusa.vz += hz * axialPush;

    // Smooth vortex wake energy accumulator
    const activeSqueeze = Math.max(0, cVel);
    wake = wake * Math.exp(-dt * 2.1) + activeSqueeze * dt * 0.95;
    wake = Math.min(2.6, wake);

    // 6. Mild Negative Buoyancy + Ambient Water Eddies + Painted Fluid Vortices + Hydrodynamic Drag
    medusa.vy -= profile.negBuoyancy * dt;

    const flowPhase = medusa.secondaryCycle * 0.35;
    medusa.vx += Math.sin(flowPhase + medusa.y * 0.3) * 0.045 * dt;
    medusa.vz += Math.cos(flowPhase * 0.8 + medusa.x * 0.2) * 0.045 * dt;

    if (this.boidSim) {
      const vortices = this.boidSim.fluidVortices;
      for (let vp = 0; vp < vortices.length; vp++) {
        const vor = vortices[vp];
        if (vor.age >= vor.maxAge) continue;
        const vdx = medusa.x - vor.x;
        const vdy = medusa.y - vor.y;
        const vdz = medusa.z - vor.z;
        const d2 = vdx * vdx + vdy * vdy + vdz * vdz;
        const r2 = vor.radius * vor.radius;
        if (d2 < r2 && d2 > 0.04) {
          const decay = 1.0 - vor.age / vor.maxAge;
          const falloff = (1.0 - d2 / r2) * decay * vor.strength * 0.95;
          medusa.vx += (vor.vx - vdy * 0.45) * falloff * dt;
          medusa.vy += (vor.vy + vdx * 0.45) * falloff * dt;
          medusa.vz += vor.vz * falloff * dt;
          hx += (vor.vx - vdy * 0.25) * falloff * 0.18 * dt;
          hz += vor.vz * falloff * 0.18 * dt;
          strainVel += falloff * 0.35 * dt;
        }
      }
      if (this.boidSim.disturbance) {
        const distObj = this.boidSim.disturbance;
        const ddx = medusa.x - distObj.x;
        const ddy = medusa.y - distObj.y;
        const ddz = medusa.z - distObj.z;
        const d2 = ddx * ddx + ddy * ddy + ddz * ddz;
        if (d2 < 16.0 && d2 > 0.02) {
          const d = Math.sqrt(d2);
          const f = (1.0 - d / 4.0) * distObj.strength * 2.2 * dt;
          medusa.vx += (ddx / d) * f;
          medusa.vy += (ddy / d) * f;
          medusa.vz += (ddz / d) * f;
        }
      }
    }

    // Soft cushion near upper water surface & seabed before hard bounds
    if (medusa.y > 4.6) {
      medusa.vy -= (medusa.y - 4.6) * 1.4 * dt;
    }
    if (medusa.y < sandFloor + 0.35) {
      medusa.vy += (sandFloor + 0.35 - medusa.y) * 2.2 * dt;
      if (medusa.state !== 'contracting' && medusa.y < sandFloor + 0.1) {
        medusa.state = 'contracting';
        medusa.stateTimer = profile.contractDuration;
        aquariumAudio.playMedusaPulse();
      }
    }

    // Frame-rate independent added-mass & quadratic hydrodynamic drag
    const speed = Math.sqrt(medusa.vx * medusa.vx + medusa.vy * medusa.vy + medusa.vz * medusa.vz);
    const dragCoeff = profile.baseDrag + 0.85 * speed + Math.max(0, -c) * 0.35;
    const dragFactor = Math.exp(-dt * dragCoeff);
    medusa.vx *= dragFactor;
    medusa.vy *= dragFactor;
    medusa.vz *= dragFactor;

    medusa.x += medusa.vx * dt;
    medusa.y += medusa.vy * dt;
    medusa.z += medusa.vz * dt;

    if (medusa.y > 5.2) {
      medusa.y = 5.2;
      medusa.vy = Math.min(0, medusa.vy);
    }
    if (medusa.y < sandFloor) {
      medusa.y = sandFloor;
      medusa.vy = Math.max(0, medusa.vy);
    }
    if (medusa.x > 12) { medusa.x = 12; medusa.vx = Math.min(0, medusa.vx); }
    if (medusa.x < -12) { medusa.x = -12; medusa.vx = Math.max(0, medusa.vx); }
    if (medusa.z > 4.5) { medusa.z = 4.5; medusa.vz = Math.min(0, medusa.vz); }
    if (medusa.z < -4.5) { medusa.z = -4.5; medusa.vz = Math.max(0, medusa.vz); }

    // 7. Smooth Hydrodynamic Bell Orientation Aligned to World (hx, hy, hz) in 'YXZ' Euler Frame
    const activeYawRate = profile.yawSpinRate * (medusa.state === 'contracting' ? 1.35 : 0.85);
    medusa.rotationY += dt * activeYawRate;
    const cy = Math.cos(medusa.rotationY);
    const sy = Math.sin(medusa.rotationY);
    const localHx = hx * cy - hz * sy;
    const localHz = hx * sy + hz * cy;
    const targetRoll = Math.max(-1.05, Math.min(1.05, -Math.asin(Math.max(-0.98, Math.min(0.98, localHx)))));
    const targetPitch = Math.max(-1.05, Math.min(1.05, Math.atan2(localHz, Math.max(0.1, hy))));
    const rotAlpha = 1.0 - Math.exp(-dt * 6.5);
    medusa.pitch += (targetPitch - medusa.pitch) * rotAlpha;
    medusa.roll += (targetRoll - medusa.roll) * rotAlpha;

    medusa.constriction = c;
    medusa.constrictionVel = cVel;
    medusa.bellStrain = strain;
    medusa.bellStrainVel = strainVel;
    medusa.jetWakeStrength = wake;
    medusa.swimHeadingX = hx;
    medusa.swimHeadingY = hy;
    medusa.swimHeadingZ = hz;
  }

  // ==================== INTERACTIONS & EVENTS ====================
  public startleNearby(worldX: number, worldY: number, worldZ: number, radius: number = 4.5) {
    const rSq = radius * radius;

    for (const e of this.entities) {
      const dx = e.x - worldX;
      const dy = e.y - worldY;
      const dz = e.z - worldZ;
      const distSq = dx * dx + dy * dy + dz * dz;

      if (distSq < rSq) {
        e.alertness = 1.0;

        if (e.category === 'crab') {
          e.crabThreatX = worldX;
          e.crabThreatZ = worldZ;
          e.crabRivalId = null;
          if (e.state === 'buried' || e.state === 'burrowing') {
            this.onSedimentPuff?.(e.x, e.z, 0.65);
            e.crabBurrowDepth = Math.min(e.crabBurrowDepth ?? 0, 0.28);
          }
          const isBoldShore = e.species !== 'hermit_crab' && (e.crabDominance ?? 1.0) > 1.05;
          if (e.species === 'hermit_crab' || distSq < 6.25 || isBoldShore) {
            e.state = 'defensive';
            e.stateTimer = 2.4;
            aquariumAudio.playCrabSnap();
            this.onSpawnBubble?.(e.x, e.y + 0.3, e.z, 2);
          } else {
            e.state = 'retreating';
            e.stateTimer = 1.65;
            const safe = this.pickWalkableCrabWaypoint(e, 4.4, worldX, worldZ);
            e.targetX = safe.x;
            e.targetZ = safe.z;
            this.onSedimentPuff?.(e.x, e.z, 0.45);
          }
        } else if (e.category === 'snail') {
          e.state = 'retracted';
          e.stateTimer = 2.2;
        } else if (e.category === 'shrimp') {
          const dist = Math.max(0.3, Math.sqrt(distSq));
          this.triggerShrimpEscape(e, dx / dist, dz / dist);
        } else if (e.category === 'medusa') {
          const profile = getMedusaLocomotionProfile(e.species);
          e.state = 'contracting';
          e.stateTimer = profile.escapeContractDuration;
          e.pulseIntensity = 1.65;
          e.escapePulsesRemaining = 3;
          const dist = Math.max(0.3, Math.sqrt(distSq));
          const rx = dx / dist;
          const ry = Math.max(0.35, dy / dist + 0.45);
          const rz = dz / dist;
          const rLen = Math.sqrt(rx * rx + ry * ry + rz * rz) || 1;
          e.swimHeadingX = rx / rLen;
          e.swimHeadingY = ry / rLen;
          e.swimHeadingZ = rz / rLen;
          e.targetX = Math.max(-10.5, Math.min(10.5, e.x + rx * 4.5));
          e.targetZ = Math.max(-3.6, Math.min(3.6, e.z + rz * 4.5));
          e.vx += (rx / rLen) * 0.85;
          e.vy += (ry / rLen) * 0.85;
          e.vz += (rz / rLen) * 0.85;
          aquariumAudio.playMedusaPulse();
          this.onSpawnBubble?.(e.x, e.y - 0.2, e.z, 2);
        }
      }
    }
  }

  public dropSubstrateWafer(screenX?: number, screenZ?: number) {
    const x = screenX ?? (Math.random() - 0.5) * 16;
    const z = screenZ ?? (Math.random() - 0.5) * 6;
    const y = getSandBedHeight(x, z) + 0.1;

    // Drop as sinking food pellet into the tank
    this.boidSim.foodPellets.push({
      id: `wafer_${++this.waferIdCounter}`,
      x,
      y: -5.8,
      z,
      w: this.boidSim.currentTimeW,
      vx: 0,
      vy: -0.8,
      vz: 0,
      radius: 0.35,
      nutrition: 2.5,
      createdAt: this.simulationTime,
      ageSeconds: 0,
    });

    aquariumAudio.playFoodDrop();
    this.onSpawnBubble?.(x, y + 0.2, z, 3);
  }

  private findNearestSunkenFood(x: number, z: number, maxDist: number) {
    let nearest = null;
    let minDist = maxDist;

    for (const p of this.boidSim.foodPellets) {
      if (p.y < -5.0) {
        const dx = p.x - x;
        const dz = p.z - z;
        const dist = Math.sqrt(dx * dx + dz * dz);
        if (dist < minDist) {
          minDist = dist;
          nearest = p;
        }
      }
    }
    return nearest;
  }
}
