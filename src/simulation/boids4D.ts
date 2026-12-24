/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  Boid4D,
  ChronoLensState,
  FireflyBoid4D,
  FireflyCycleConfig,
  FluidVortex,
  FoodPellet,
  ProcessRegimePreset,
  TankBounds,
} from '../types';
import { SPECIES_CONFIGS } from './species';
import { SeededRandom } from '../core/random/SeededRandom';
import { getSpeciesBiomeCenter } from '../biome/BiomeField4D';
import {
  CANONICAL_LAMBDA_W,
  CANONICAL_PERCEPTION_WEIGHTED_W_CUTOFF,
  CANONICAL_W_PERIOD,
  signedDeltaW,
  temporalSliceAlpha,
  toroidalDistanceW,
  wrapW,
} from '../space/Metric4D';
import {
  clampAdjacentStepW,
  clampComparisonOffsetW,
  clampSliceThicknessW,
  DEFAULT_PROJECTION_CONFIG,
  diagnoseBoidPairProximity,
  diagnoseOrganismNeighborhood,
  evaluateSliceProjection,
  MismatchScanResult,
  PairProximityDiagnosis,
  ProjectionConfig,
  scanProjectionMismatches,
  SliceProjectionMode,
  SliceProjectionSample,
  SliceProjectionSummary,
  SliceSelectionRule,
} from '../space/Projection4D';
import { generateMorphologicalSignature, SPECIES_BAUPLAN_PRIORS } from '../morphology/MorphologicalSignature';
import { GravityField } from '../space/fields/GravityField';
import {
  createEmptyInternalWaveSample,
  InternalWaveField,
  InternalWaveSample,
} from '../space/fields/InternalWaveField';

export interface Obstacle3D {
  id?: string;
  x: number;
  y: number;
  z: number;
  rx: number;
  ry: number;
  rz: number;
  repelStrength?: number;
}

export const DEFAULT_TANK_OBSTACLES: Obstacle3D[] = [
  // 5 Sculpted Natural Reef Rocks (createSculptedRockGeometry(0.72, 2) scaled by rockPositions)
  { id: 'rock_left_deep', x: -9.5, y: -5.8, z: -2.0, rx: 1.45, ry: 1.10, rz: 1.30, repelStrength: 1.3 },
  { id: 'rock_left_front', x: -7.0, y: -6.0, z: 1.5, rx: 1.15, ry: 0.95, rz: 1.05, repelStrength: 1.2 },
  { id: 'rock_right_deep', x: 7.5, y: -5.9, z: -1.5, rx: 1.60, ry: 1.20, rz: 1.38, repelStrength: 1.35 },
  { id: 'rock_right_front', x: 9.8, y: -5.6, z: 1.2, rx: 1.30, ry: 1.05, rz: 1.15, repelStrength: 1.25 },
  { id: 'rock_center_bed', x: -0.5, y: -6.2, z: -2.8, rx: 1.75, ry: 0.90, rz: 1.22, repelStrength: 1.4 },
  // 2 Diploria Brain Corals (Sphere radius 0.78 scaled by mesh transform, seated on seabed)
  { id: 'brain_coral_left', x: -6.5, y: -6.4, z: 0.5, rx: 0.92, ry: 0.76, rz: 0.84, repelStrength: 1.1 },
  { id: 'brain_coral_right', x: 6.2, y: -6.4, z: -1.0, rx: 0.76, ry: 0.68, rz: 0.72, repelStrength: 1.1 },
];

export class BoidSimulation4D {
  public boids: Boid4D[] = [];
  public fireflies: FireflyBoid4D[] = [];
  public random: SeededRandom;
  /** Shared physical gravity field; buoyancy is species-density dependent. */
  public readonly gravityField = new GravityField(2.4, 1.0);
  private foodIdCounter: number = 0;
  public obstacles: Obstacle3D[] = [...DEFAULT_TANK_OBSTACLES];

  public bounds: TankBounds = {
    minX: -14.0,
    maxX: 14.0,
    minY: -7.0,
    maxY: 7.0,
    minZ: -6.0,
    maxZ: 6.0,
    minW: 0.0,
    maxW: 100.0,
  };

  // Multi-scalar population targets - optimized defaults for 60 FPS
  public macroCount: number = 2;
  public mesoCount: number = 120;
  public fireflyCount: number = 150;
  public activePreset: ProcessRegimePreset = 'balanced';

  // Spatial Partitioning Grid for O(N) neighbor lookup and wake dispersion
  private readonly cellSize: number = 2.25;
  private readonly invCellSize: number = 1.0 / 2.25;
  private colsX: number = 7;
  private colsY: number = 4;
  private colsZ: number = 3;
  private totalCells: number = 84;
  private fishGrid: number[][] = [];
  public macroBoidsCache: Boid4D[] = [];

  // Separate Tunable Firefly Population Cycle (Biological bloom & ebb tide)
  public fireflyCycle: FireflyCycleConfig = {
    enabled: true,
    periodSeconds: 40.0, // 40-second continuous tide wave
    currentPhase: 0.0, // 0 to 2*PI
    minCount: 30, // Trough swarm
    maxCount: 240, // Peak bloom swarm
  };

  // 4D Temporal parameters (w coordinate, simulation clock, and pause state)
  public simulationTime: number = 0;
  public isPaused: boolean = false;
  public currentTimeW: number = 50.0;
  public timeFlowDirection: number = 1.0; // 1 = forward, -1 = reverse, 0 = paused w-traversal
  public timeSpeed: number = 0.45; // W units per second (~55s per biome at 1x)
  public temporalWindow: number = 18.0; // Visibility window around currentTimeW
  public showTemporalEchoes: boolean = false; // Show faint ghosts of past/future boids (user toggle)
  public biomeFireflyMultiplier: number = 1.0; // Modulated by 4D BiomeField
  public projectionConfig: ProjectionConfig = { ...DEFAULT_PROJECTION_CONFIG };
  private readonly projectionSampleTmp: SliceProjectionSample = {
    alpha: 0,
    band: 'outside',
    signedDwPrimary: 0,
    dwPrimary: 0,
    visualCue: 0,
  };

  // Flocking weights
  public separationWeight: number = 2.4;
  public alignmentWeight: number = 1.4;
  public cohesionWeight: number = 1.1;
  public boundaryWeight: number = 3.5;
  public foodWeight: number = 4.8;
  public temporalWeight: number = CANONICAL_LAMBDA_W; // Influence of 4th dimension in distance metric

  // Perception radii
  public neighborRadius: number = 4.2;
  public separationRadius: number = 1.6;
  public foodSenseRadius: number = 12.0;

  // Kuramoto Flash Synchronization for Micro-Fireflies
  public kuramotoEnabled: boolean = true;
  public kuramotoCoupling: number = 2.6; // Coupling constant K
  public kuramotoSync: number = 0.82; // Coherence order parameter r in [0, 1]

  // Active food pellets in the tank
  public foodPellets: FoodPellet[] = [];

  // Disturbance point (when user stirs water)
  public disturbance: { x: number; y: number; z: number; strength: number } | null = null;

  // 4D Chrono-Lens localized w-shift bubble
  public chronoLens: ChronoLensState = {
    active: false,
    x: 0,
    y: 0,
    z: 0,
    radius: 5.2,
    offsetW: 28.0,
  };

  // Pre-allocated telemetry for live Chrono-Lens readout (zero GC)
  public readonly chronoLensStats = {
    revealedFish: 0,
    phasedOutFish: 0,
    revealedFireflies: 0,
  };

  // Pre-allocated fluid vortex pool (drag-painted currents)
  public readonly fluidVortices: FluidVortex[] = Array.from({ length: 6 }, () => ({
    x: 0,
    y: 0,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    radius: 3.8,
    strength: 0,
    age: 99,
    maxAge: 2.6,
  }));

  // Light target for micro-firefly phototaxis
  public lightTarget: { x: number; y: number; z: number; intensity: number } = {
    x: -11.0,
    y: 1.5,
    z: 1.5,
    intensity: 1.1,
  };

  // Interactive Desk Lamp phototaxis state
  public deskLampState: { active: boolean; x: number; y: number; z: number } = {
    active: true,
    x: -11.2,
    y: 1.4,
    z: 1.2,
  };

  // Active rising bubble rings for playful fish curiosity
  public bubbleRingTargets: ReadonlyArray<{ x: number; y: number; z: number; radius: number }> = [];
  public onBubbleRingPlay?: (x: number, y: number, z: number, index: number) => void;
  private bubblePlayCooldown: number = 0;

  // Spatial clustering tracking for dynamic lighting
  public schoolCenter: { x: number; y: number; z: number } = { x: 0, y: 0, z: 0 };
  public schoolActivity: number = 0; // overall kinetic turbulence

  // Event callback when food is consumed
  public onFoodEaten?: (x: number, y: number, z: number) => void;

  // Dynamic geological formations: composite arch hulls, swim-through portals, cavern shelters & hot vents
  public extraObstacles: readonly Obstacle3D[] = [];
  public archPortals: ReadonlyArray<{ x: number; y: number; z: number; width: number; height: number }> = [];
  public shelterZones: ReadonlyArray<{ x: number; y: number; z: number; radius: number }> = [];
  public hotVentZones: ReadonlyArray<{ x: number; y: number; z: number; plumeRadius: number; intensity: number }> = [];

  // Mode-1 Internal Wave Physics (Garwood, Musgrave & Lucas 2020)
  public readonly internalWaveField: InternalWaveField = new InternalWaveField();
  public waveElapsedTime: number = 0;
  private readonly iwSample: InternalWaveSample = createEmptyInternalWaveSample();

  constructor(macroCount: number = 2, mesoCount: number = 120, fireflyCount: number = 150, seed?: number) {
    this.macroCount = macroCount;
    this.mesoCount = mesoCount;
    this.fireflyCount = fireflyCount;
    this.random = new SeededRandom(seed !== undefined ? seed : 5005);
    this.initSpatialGrid();
    this.initMultiScalarBoids();
  }

  public setObstacles(obstacles: Obstacle3D[]) {
    this.obstacles = obstacles;
  }

  public setGeologicalFeatures(
    obstacles: readonly Obstacle3D[],
    archPortals: ReadonlyArray<{ x: number; y: number; z: number; width: number; height: number }>,
    shelterZones: ReadonlyArray<{ x: number; y: number; z: number; radius: number }>,
    hotVentZones: ReadonlyArray<{ x: number; y: number; z: number; plumeRadius: number; intensity: number }>
  ) {
    this.extraObstacles = obstacles;
    this.archPortals = archPortals;
    this.shelterZones = shelterZones;
    this.hotVentZones = hotVentZones;
  }

  public setChronoLens(
    active: boolean,
    x: number = this.chronoLens.x,
    y: number = this.chronoLens.y,
    z: number = this.chronoLens.z,
    offsetW?: number,
    radius?: number
  ) {
    this.chronoLens.active = Boolean(active);
    if (Number.isFinite(x)) this.chronoLens.x = x;
    if (Number.isFinite(y)) this.chronoLens.y = y;
    if (Number.isFinite(z)) this.chronoLens.z = z;
    if (offsetW !== undefined && Number.isFinite(offsetW)) {
      this.chronoLens.offsetW = Math.max(-100, Math.min(100, offsetW));
    }
    if (radius !== undefined && Number.isFinite(radius)) {
      this.chronoLens.radius = Math.max(1.5, radius);
    }
  }

  public pause(): void {
    this.isPaused = true;
  }

  public resume(): void {
    this.isPaused = false;
  }

  public setPaused(paused: boolean): boolean {
    this.isPaused = Boolean(paused);
    return this.isPaused;
  }

  public togglePaused(): boolean {
    this.isPaused = !this.isPaused;
    return this.isPaused;
  }

  public scrubTimeW(w: number): number {
    if (Number.isFinite(w)) {
      this.currentTimeW = wrapW(w, this.bounds.minW, this.bounds.maxW);
      this.refreshSliceVisibility();
    }
    return this.currentTimeW;
  }

  public setTimeFlowDirection(direction: number): number {
    if (!Number.isFinite(direction)) return this.timeFlowDirection;
    this.timeFlowDirection = direction > 0 ? 1 : direction < 0 ? -1 : 0;
    return this.timeFlowDirection;
  }

  public setTimeSpeed(speed: number): number {
    if (!Number.isFinite(speed)) return this.timeSpeed;
    this.timeSpeed = Math.max(0, Math.min(20, speed));
    return this.timeSpeed;
  }

  public setTemporalEchoes(show: boolean): boolean {
    this.showTemporalEchoes = Boolean(show);
    this.refreshSliceVisibility();
    return this.showTemporalEchoes;
  }

  public setProjectionMode(mode: SliceProjectionMode): SliceProjectionMode {
    this.projectionConfig.mode = mode;
    this.refreshSliceVisibility();
    return this.projectionConfig.mode;
  }

  public setSliceSelectionRule(rule: SliceSelectionRule): SliceSelectionRule {
    this.projectionConfig.selectionRule = rule;
    this.refreshSliceVisibility();
    return this.projectionConfig.selectionRule;
  }

  public setTemporalWindow(windowW: number): number {
    const clamped = clampSliceThicknessW(windowW);
    this.temporalWindow = clamped;
    this.projectionConfig.sliceThicknessW = clamped;
    this.refreshSliceVisibility();
    return clamped;
  }

  public setAdjacentStepW(stepW: number): number {
    const clamped = clampAdjacentStepW(stepW);
    this.projectionConfig.adjacentStepW = clamped;
    this.refreshSliceVisibility();
    return clamped;
  }

  public setComparisonOffsetW(offsetW: number): number {
    const clamped = clampComparisonOffsetW(offsetW);
    this.projectionConfig.comparisonOffsetW = clamped;
    this.refreshSliceVisibility();
    return clamped;
  }

  public setTemporalWeight(lambdaW: number): number {
    if (!Number.isFinite(lambdaW)) return this.temporalWeight;
    this.temporalWeight = Math.max(0.0, Math.min(4.0, lambdaW));
    return this.temporalWeight;
  }

  public updateProjectionConfig(partial: Partial<ProjectionConfig>): ProjectionConfig {
    if (partial.mode) this.projectionConfig.mode = partial.mode;
    if (partial.selectionRule) this.projectionConfig.selectionRule = partial.selectionRule;
    if (partial.sliceThicknessW !== undefined) {
      const clamped = clampSliceThicknessW(partial.sliceThicknessW);
      this.temporalWindow = clamped;
      this.projectionConfig.sliceThicknessW = clamped;
    }
    if (partial.adjacentStepW !== undefined) {
      this.projectionConfig.adjacentStepW = clampAdjacentStepW(partial.adjacentStepW);
    }
    if (partial.comparisonOffsetW !== undefined) {
      this.projectionConfig.comparisonOffsetW = clampComparisonOffsetW(partial.comparisonOffsetW);
    }
    this.refreshSliceVisibility();
    return { ...this.projectionConfig };
  }

  public getProjectionSummary(): SliceProjectionSummary {
    const wSpan = this.bounds.maxW - this.bounds.minW || CANONICAL_W_PERIOD;
    const thickness = clampSliceThicknessW(this.temporalWindow);
    this.projectionConfig.sliceThicknessW = thickness;
    const primaryW = wrapW(this.currentTimeW, this.bounds.minW, this.bounds.minW + wSpan);
    const compOffset = clampComparisonOffsetW(this.projectionConfig.comparisonOffsetW);
    const adjStep = clampAdjacentStepW(this.projectionConfig.adjacentStepW);
    const comparisonW = wrapW(primaryW + compOffset, this.bounds.minW, this.bounds.minW + wSpan);
    const adjacentPastW = wrapW(primaryW - adjStep, this.bounds.minW, this.bounds.minW + wSpan);
    const adjacentFutureW = wrapW(primaryW + adjStep, this.bounds.minW, this.bounds.minW + wSpan);

    let primaryCount = 0;
    let secondaryCount = 0;
    let echoCount = 0;

    for (let i = 0; i < this.boids.length; i++) {
      const band = this.boids[i].projectionBand;
      if (band === 'primary' || band === 'overlap') primaryCount++;
      else if (band === 'past_adjacent' || band === 'future_adjacent' || band === 'comparison' || band === 'diagnostic_all') secondaryCount++;
      else if (band === 'echo') echoCount++;
    }
    for (let i = 0; i < this.fireflies.length; i++) {
      const band = this.fireflies[i].projectionBand;
      if (band === 'primary' || band === 'overlap') primaryCount++;
      else if (band === 'past_adjacent' || band === 'future_adjacent' || band === 'comparison' || band === 'diagnostic_all') secondaryCount++;
      else if (band === 'echo') echoCount++;
    }

    const mismatch = this.scanProjectionMismatches(12);
    const safeLambda = this.temporalWeight > 0 ? this.temporalWeight : 0;
    const maxFlockDeltaWMeso = safeLambda > 0 ? this.neighborRadius / Math.sqrt(safeLambda) : wSpan * 0.5;
    const maxFlockDeltaWMacro = safeLambda > 0 ? 6.0 / Math.sqrt(safeLambda) : wSpan * 0.5;
    const perceptionMaxDeltaW = CANONICAL_PERCEPTION_WEIGHTED_W_CUTOFF / CANONICAL_LAMBDA_W;

    return {
      mode: this.projectionConfig.mode,
      selectionRule: this.projectionConfig.selectionRule,
      primaryW,
      comparisonW,
      adjacentPastW,
      adjacentFutureW,
      sliceThicknessW: thickness,
      lambdaW: this.temporalWeight,
      maxFlockDeltaWMeso,
      maxFlockDeltaWMacro,
      perceptionMaxDeltaW,
      primaryCount,
      secondaryCount,
      echoCount,
      visualOverlapNonInteractingCount: mismatch.visualOverlapNonInteracting.length,
      separatedButInteractingCount: mismatch.separatedButInteracting.length,
    };
  }

  public diagnosePair(idA: string, idB: string): PairProximityDiagnosis | null {
    const a = this.boids.find((b, idx) => (b.id ?? `boid_${idx}`) === idA);
    const b = this.boids.find((item, idx) => (item.id ?? `boid_${idx}`) === idB);
    if (!a || !b) return null;
    return diagnoseBoidPairProximity(a, b, {
      lambdaW: this.temporalWeight,
      periodW: this.bounds.maxW - this.bounds.minW || CANONICAL_W_PERIOD,
      mesoNeighborRadius: this.neighborRadius,
    });
  }

  public diagnoseOrganism(id: string): PairProximityDiagnosis[] {
    const focal = this.boids.find((b, idx) => (b.id ?? `boid_${idx}`) === id);
    if (!focal) return [];
    return diagnoseOrganismNeighborhood(focal, this.boids, {
      lambdaW: this.temporalWeight,
      periodW: this.bounds.maxW - this.bounds.minW || CANONICAL_W_PERIOD,
      mesoNeighborRadius: this.neighborRadius,
    });
  }

  public scanProjectionMismatches(maxPairsPerCategory: number = 6): MismatchScanResult {
    return scanProjectionMismatches(this.boids, {
      lambdaW: this.temporalWeight,
      periodW: this.bounds.maxW - this.bounds.minW || CANONICAL_W_PERIOD,
      mesoNeighborRadius: this.neighborRadius,
      maxPairsPerCategory,
    });
  }

  public setKuramotoEnabled(enabled: boolean): boolean {
    this.kuramotoEnabled = Boolean(enabled);
    return this.kuramotoEnabled;
  }

  public setKuramotoCoupling(coupling: number): number {
    if (!Number.isFinite(coupling)) return this.kuramotoCoupling;
    this.kuramotoCoupling = Math.max(0, Math.min(10, coupling));
    return this.kuramotoCoupling;
  }

  public refreshSliceVisibility(): void {
    const wSpan = this.bounds.maxW - this.bounds.minW;
    this.projectionConfig.sliceThicknessW = clampSliceThicknessW(this.temporalWindow);
    const sample = this.projectionSampleTmp;

    for (let i = 0; i < this.boids.length; i++) {
      const b = this.boids[i];
      const localW = this.evaluateLocalTimeW(b.x, b.y, b.z, wSpan);
      evaluateSliceProjection(
        b.w,
        localW,
        this.projectionConfig,
        this.showTemporalEchoes,
        0.06,
        wSpan,
        sample
      );
      b.temporalAlpha = sample.alpha;
      b.projectionBand = sample.band;
      b.projectionCue = sample.visualCue;

      const dwPhys = toroidalDistanceW(b.w, this.currentTimeW, wSpan);
      b.physicalSliceAlpha = temporalSliceAlpha(dwPhys, 18.0, 0.0);
    }
    for (let i = 0; i < this.fireflies.length; i++) {
      const fb = this.fireflies[i];
      const localW = this.evaluateLocalTimeW(fb.x, fb.y, fb.z, wSpan);
      evaluateSliceProjection(
        fb.w,
        localW,
        this.projectionConfig,
        this.showTemporalEchoes,
        0.05,
        wSpan,
        sample
      );
      fb.temporalAlpha = sample.alpha;
      fb.projectionBand = sample.band;
      fb.projectionCue = sample.visualCue;
    }
  }

  public addFluidVortex(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    strength: number = 1.6,
    radius: number = 3.8,
    maxAge: number = 2.6
  ) {
    let targetIdx = 0;
    let maxRatio = -1;
    for (let i = 0; i < this.fluidVortices.length; i++) {
      const slot = this.fluidVortices[i];
      if (slot.age >= slot.maxAge) {
        targetIdx = i;
        break;
      }
      const r = slot.age / Math.max(0.1, slot.maxAge);
      if (r > maxRatio) {
        maxRatio = r;
        targetIdx = i;
      }
    }
    const target = this.fluidVortices[targetIdx];
    target.x = x;
    target.y = y;
    target.z = z;
    target.vx = vx;
    target.vy = vy;
    target.vz = vz;
    target.strength = strength;
    target.radius = Math.max(1.2, radius);
    target.age = 0;
    target.maxAge = Math.max(0.4, maxAge);
  }

  /**
   * Returns [0..1] portal strength for world point (x, y, z).
   * Projects a full-depth viewing cylinder along the camera Z axis with a crisp flat-top plateau
   * so all fish/fireflies visible through the circular portal circle experience the full Δw shift.
   */
  public getChronoLensBlend(x: number, y: number, z: number): number {
    if (!this.chronoLens.active || this.chronoLens.radius <= 0.01) {
      return 0.0;
    }
    const dx = x - this.chronoLens.x;
    const dy = y - this.chronoLens.y;
    // Gentle Z weighting (0.22) covers virtually the full front-to-back tank depth behind the lens
    const dz = (z - this.chronoLens.z) * 0.22;
    const r2 = this.chronoLens.radius * this.chronoLens.radius;
    const d2 = dx * dx + dy * dy + dz * dz;
    if (d2 >= r2) {
      return 0.0;
    }
    const rNorm = Math.sqrt(d2 / r2);
    if (rNorm <= 0.72) {
      return 1.0;
    }
    const edgeT = (1.0 - rNorm) / 0.28;
    return edgeT * edgeT * (3.0 - 2.0 * edgeT);
  }

  /**
   * Resolves effective local 4D time coordinate at (x, y, z), smoothly shifted inside active Chrono-Lens.
   */
  public evaluateLocalTimeW(x: number, y: number, z: number, wSpan: number): number {
    const safeMaxW = this.bounds.minW + wSpan;
    const blend = this.getChronoLensBlend(x, y, z);
    if (blend <= 0.001) {
      return wrapW(this.currentTimeW, this.bounds.minW, safeMaxW);
    }
    return wrapW(
      this.currentTimeW + this.chronoLens.offsetW * blend,
      this.bounds.minW,
      safeMaxW
    );
  }

  private initSpatialGrid() {
    const spanX = this.bounds.maxX - this.bounds.minX;
    const spanY = this.bounds.maxY - this.bounds.minY;
    const spanZ = this.bounds.maxZ - this.bounds.minZ;
    this.colsX = Math.max(1, Math.ceil(spanX / this.cellSize));
    this.colsY = Math.max(1, Math.ceil(spanY / this.cellSize));
    this.colsZ = Math.max(1, Math.ceil(spanZ / this.cellSize));
    this.totalCells = this.colsX * this.colsY * this.colsZ;
    this.fishGrid = [];
    for (let i = 0; i < this.totalCells; i++) {
      this.fishGrid.push([]);
    }
  }

  public initMultiScalarBoids() {
    this.boids = [];
    this.fireflies = [];

    // 1. Spawn Macro Pelagic Giants (Species 0 & 1: Titan Leviathan, Celestial Ray)
    const macroSpeciesCount = 2;
    for (let i = 0; i < this.macroCount; i++) {
      const speciesIndex = i % macroSpeciesCount;
      const cfg = SPECIES_CONFIGS[speciesIndex];

      const x = (this.random.next() - 0.5) * 22.0;
      const y = -4.5 + this.random.next() * 8.0; // Grazes between bottom reef & mid column
      const z = (this.random.next() - 0.5) * 8.0;
      const biomeCenter = getSpeciesBiomeCenter(speciesIndex);
      const spread = (this.random.next() - 0.5 + (this.random.next() - 0.5)) * 26.0;
      const w = wrapW(biomeCenter + spread, this.bounds.minW, this.bounds.maxW);

      const theta = this.random.next() * Math.PI * 2;
      const speed = 1.6 + this.random.next() * 0.5;
      const vx = Math.cos(theta) * speed;
      const vy = (this.random.next() - 0.5) * 0.3;
      const vz = Math.sin(theta) * speed;
      const hLen = Math.hypot(vx, vy, vz) || 1;

      this.boids.push({
        id: `macro_agent_${i + 1}`,
        x,
        y,
        z,
        w,
        vx,
        vy,
        vz,
        vw: (this.random.next() - 0.5) * 1.5, // Slow, dignified temporal drift
        speciesIndex,
        regime: 'macro_pelagic',
        scale: cfg.baseScale * (0.95 + this.random.next() * 0.15),
        swimPhase: this.random.next() * Math.PI * 2,
        speed,
        temporalAlpha: 1.0,
        bioluminescence: 0.8 + this.random.next() * 0.2,
        mass: 7.5, // High inertia
        burstPhase: this.random.next(),
        burstIntensity: 0.55,
        isBursting: true,
        curiosityTimer: 0,
        headingX: vx / hLen,
        headingY: vy / hLen,
        headingZ: vz / hLen,
        smoothBank: 0,
        wakeDraftFactor: 0,
        turnCurvature: 0,
        targetSpeedRatio: speed / Math.max(0.5, cfg.maxSpeed),
      });
    }

    // Cache macro boids for instant avoidance & wake lookup without per-frame allocations
    this.macroBoidsCache = this.boids.filter(b => b.regime === 'macro_pelagic');

    // 2. Spawn Meso Schooling Teleosts (Species 2..5: Tetras, Guppies, Discus, Tangs)
    for (let i = 0; i < this.mesoCount; i++) {
      const speciesIndex = 2 + Math.floor(this.random.next() * (SPECIES_CONFIGS.length - 2));
      const cfg = SPECIES_CONFIGS[speciesIndex];

      const x = this.bounds.minX + this.random.next() * (this.bounds.maxX - this.bounds.minX);
      const y = this.bounds.minY + this.random.next() * (this.bounds.maxY - this.bounds.minY);
      const z = this.bounds.minZ + this.random.next() * (this.bounds.maxZ - this.bounds.minZ);
      const biomeCenter = getSpeciesBiomeCenter(speciesIndex);
      const spread = (this.random.next() - 0.5 + (this.random.next() - 0.5)) * 28.0;
      const w = wrapW(biomeCenter + spread, this.bounds.minW, this.bounds.maxW);

      const theta = this.random.next() * Math.PI * 2;
      const phi = (this.random.next() - 0.5) * Math.PI * 0.42;
      const speed = 1.8 + this.random.next() * (cfg.maxSpeed - 1.8);
      const vx = Math.cos(theta) * Math.cos(phi) * speed;
      const vy = Math.sin(phi) * speed * 0.55;
      const vz = Math.sin(theta) * Math.cos(phi) * speed * 0.85;
      const hLen = Math.hypot(vx, vy, vz) || 1;
      const initBurstPhase = this.random.next();

      this.boids.push({
        id: `meso_agent_${i + 1}`,
        x,
        y,
        z,
        w,
        vx,
        vy,
        vz,
        vw: (this.random.next() - 0.5) * 4.5,
        speciesIndex,
        regime: 'meso_schooling',
        scale: cfg.baseScale * (0.85 + this.random.next() * 0.3),
        swimPhase: this.random.next() * Math.PI * 2,
        speed,
        temporalAlpha: 1.0,
        bioluminescence: 0.5 + this.random.next() * 0.5,
        mass: 1.0,
        burstPhase: initBurstPhase,
        burstIntensity: initBurstPhase < 0.42 ? 0.8 : 0.15,
        isBursting: initBurstPhase < 0.42,
        curiosityTimer: 0,
        headingX: vx / hLen,
        headingY: vy / hLen,
        headingZ: vz / hLen,
        smoothBank: 0,
        wakeDraftFactor: 0,
        turnCurvature: 0,
        targetSpeedRatio: speed / Math.max(0.5, cfg.maxSpeed),
      });
    }

    // 3. Spawn Micro-Firefly Bioluminescent Plankton
    for (let i = 0; i < this.fireflyCount; i++) {
      // Cluster organically near bottom plants, rocks, and water center
      const angle = this.random.next() * Math.PI * 2;
      const radius = 2.0 + this.random.next() * 10.0;
      const x = Math.cos(angle) * radius;
      const y = -5.8 + this.random.next() * 9.5;
      const z = (this.random.next() - 0.5) * 9.0;
      const w = this.bounds.minW + this.random.next() * (this.bounds.maxW - this.bounds.minW);

      const colorRand = this.random.next();
      const colorType = colorRand < 0.6 ? 0 : colorRand < 0.85 ? 1 : 2;
      const guild = i % 2 === 0 ? 'depth_keeping' : 'passive';

      this.fireflies.push({
        id: i,
        x,
        y,
        z,
        w,
        vx: (this.random.next() - 0.5) * 0.5,
        vy: (this.random.next() - 0.5) * 0.3,
        vz: (this.random.next() - 0.5) * 0.5,
        vw: (this.random.next() - 0.5) * 2.0,
        flashPhase: this.random.next() * Math.PI * 2,
        naturalFrequency: 2.1 + (this.random.next() - 0.5) * 0.7, // ~0.35 Hz natural cycle
        flashIntensity: 0.1,
        scale: 0.12 + this.random.next() * 0.12, // Micro scale
        colorType,
        temporalAlpha: 1.0,
        planktonGuild: guild,
        targetDepthY: y,
        exposedIrradiance: this.internalWaveField.sampleUnperturbedIrradiance(y),
        exposedTempDelta: 0,
        stokesDriftAccumX: 0,
      });
    }
  }

  public applyRegimePreset(preset: ProcessRegimePreset) {
    this.activePreset = preset;
    switch (preset) {
      case 'balanced':
        this.macroCount = 3;
        this.mesoCount = 190;
        this.fireflyCount = 240;
        this.kuramotoCoupling = 2.6;
        this.kuramotoEnabled = true;
        break;
      case 'firefly_bloom':
        this.macroCount = 1;
        this.mesoCount = 60;
        this.fireflyCount = 450;
        this.kuramotoCoupling = 4.2; // Intense flash synchronization!
        this.kuramotoEnabled = true;
        break;
      case 'leviathan_abyss':
        this.macroCount = 5;
        this.mesoCount = 100;
        this.fireflyCount = 140;
        this.kuramotoCoupling = 1.8;
        this.kuramotoEnabled = true;
        break;
      case 'schooling_frenzy':
        this.macroCount = 2;
        this.mesoCount = 340;
        this.fireflyCount = 120;
        this.kuramotoCoupling = 2.0;
        this.kuramotoEnabled = true;
        break;
    }
    // Update firefly cycle bounds according to preset
    if (preset === 'firefly_bloom') {
      this.fireflyCycle.minCount = 160;
      this.fireflyCycle.maxCount = 480;
      this.fireflyCycle.periodSeconds = 30.0;
    } else if (preset === 'balanced') {
      this.fireflyCycle.minCount = 35;
      this.fireflyCycle.maxCount = 380;
      this.fireflyCycle.periodSeconds = 40.0;
    } else if (preset === 'leviathan_abyss') {
      this.fireflyCycle.minCount = 20;
      this.fireflyCycle.maxCount = 180;
      this.fireflyCycle.periodSeconds = 50.0;
    } else if (preset === 'schooling_frenzy') {
      this.fireflyCycle.minCount = 20;
      this.fireflyCycle.maxCount = 160;
      this.fireflyCycle.periodSeconds = 45.0;
    }
    this.initMultiScalarBoids();
  }

  public spawnSingleFirefly(id: number): FireflyBoid4D {
    const angle = this.random.next() * Math.PI * 2;
    const radius = 2.0 + this.random.next() * 10.0;
    const x = Math.cos(angle) * radius;
    const y = -5.8 + this.random.next() * 9.5;
    const z = (this.random.next() - 0.5) * 9.0;
    const w = this.bounds.minW + this.random.next() * (this.bounds.maxW - this.bounds.minW);

    const colorRand = this.random.next();
    const colorType = colorRand < 0.6 ? 0 : colorRand < 0.85 ? 1 : 2;
    const guild = id % 2 === 0 ? 'depth_keeping' : 'passive';

    return {
      id,
      x,
      y,
      z,
      w,
      vx: (this.random.next() - 0.5) * 0.5,
      vy: (this.random.next() - 0.5) * 0.3,
      vz: (this.random.next() - 0.5) * 0.5,
      vw: (this.random.next() - 0.5) * 2.0,
      flashPhase: this.random.next() * Math.PI * 2,
      naturalFrequency: 2.1 + (this.random.next() - 0.5) * 0.7,
      flashIntensity: 0.05,
      scale: 0.12 + this.random.next() * 0.12,
      colorType,
      temporalAlpha: 0.05, // Spawn with faint alpha to prevent sudden pop
      planktonGuild: guild,
      targetDepthY: y,
      exposedIrradiance: this.internalWaveField.sampleUnperturbedIrradiance(y),
      exposedTempDelta: 0,
      stokesDriftAccumX: 0,
    };
  }

  public smoothAdjustFireflies(targetCount: number) {
    targetCount = Math.max(0, Math.min(targetCount, 520));
    this.fireflyCount = targetCount;
    const current = this.fireflies.length;

    if (current < targetCount) {
      const diff = targetCount - current;
      const toAdd = Math.min(diff, 10); // Smoothly stream in up to 10 fireflies per frame
      for (let i = 0; i < toAdd; i++) {
        this.fireflies.push(this.spawnSingleFirefly(current + i));
      }
    } else if (current > targetCount) {
      const diff = current - targetCount;
      const toRemove = Math.min(diff, 10);
      for (let i = 0; i < toRemove; i++) {
        this.fireflies.pop();
      }
    }
  }

  public setFireflyCycleEnabled(enabled: boolean) {
    this.fireflyCycle.enabled = enabled;
  }

  public setFireflyCyclePeriod(periodSeconds: number) {
    this.fireflyCycle.periodSeconds = Math.max(8.0, Math.min(periodSeconds, 300.0));
  }

  public setFireflyCycleMinMax(minCount: number, maxCount: number) {
    this.fireflyCycle.minCount = Math.max(0, Math.min(minCount, 250));
    this.fireflyCycle.maxCount = Math.max(this.fireflyCycle.minCount + 20, Math.min(maxCount, 500));
  }

  public setFireflyCyclePhase(phase: number) {
    this.fireflyCycle.currentPhase = ((phase % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
    const tide = (1 - Math.cos(this.fireflyCycle.currentPhase)) * 0.5;
    const target = Math.round(
      this.fireflyCycle.minCount + (this.fireflyCycle.maxCount - this.fireflyCycle.minCount) * tide
    );
    this.smoothAdjustFireflies(target);
  }

  public setMacroCount(count: number) {
    this.macroCount = Math.max(0, Math.min(count, 8));
    this.initMultiScalarBoids();
  }

  public setMesoCount(count: number) {
    this.mesoCount = Math.max(20, Math.min(count, 500));
    this.initMultiScalarBoids();
  }

  public setFireflyCount(count: number) {
    this.fireflyCount = Math.max(0, Math.min(count, 500));
    // If cycle is currently on, disable it so manual slider holds
    this.fireflyCycle.enabled = false;
    this.smoothAdjustFireflies(count);
  }

  public addFood(x: number, y: number, z: number) {
    this.foodPellets.push({
      id: `food_${++this.foodIdCounter}`,
      x,
      y,
      z,
      w: this.currentTimeW, // dropped into current temporal hyperplane
      vx: (this.random.next() - 0.5) * 0.3,
      vy: -0.6 - this.random.next() * 0.5, // slowly sinking
      vz: (this.random.next() - 0.5) * 0.3,
      radius: 0.22,
      nutrition: 1.0,
      createdAt: this.simulationTime,
      ageSeconds: 0,
    });
  }

  public removeFoodPellet(id: string) {
    const idx = this.foodPellets.findIndex((p) => p.id === id);
    if (idx !== -1) {
      const p = this.foodPellets[idx];
      this.onFoodEaten?.(p.x, p.y, p.z);
      this.foodPellets.splice(idx, 1);
    }
  }

  public update(dt: number, flowVector?: { x: number; y: number; z: number }) {
    if (this.isPaused || !Number.isFinite(dt) || dt < 0) {
      return;
    }
    if (dt === 0) {
      this.refreshSliceVisibility();
      for (let i = 0; i < this.fireflies.length; i++) {
        const fb = this.fireflies[i];
        const sinPhase = Math.max(0.0, Math.sin(fb.flashPhase));
        fb.flashIntensity = Math.min(
          1.45,
          Math.max(0.06, Math.pow(sinPhase, 12.0) * this.biomeFireflyMultiplier)
        );
      }
      return;
    }

    const clampedDt = Math.min(dt, 0.05);
    this.simulationTime += clampedDt;
    this.waveElapsedTime += clampedDt;

    // 1. Advance 4D hyperplane slice coordinate w along the tank's cyclic [minW, maxW) dimension
    this.currentTimeW += this.timeFlowDirection * this.timeSpeed * clampedDt;
    const wSpan = this.bounds.maxW - this.bounds.minW;
    this.currentTimeW = wrapW(this.currentTimeW, this.bounds.minW, this.bounds.maxW);

    // 1b. Advance Separate Firefly Quantity Cycle (Biological Bloom & Ebb)
    if (this.fireflyCycle.enabled && this.fireflyCycle.periodSeconds > 0) {
      this.fireflyCycle.currentPhase += (clampedDt / this.fireflyCycle.periodSeconds) * Math.PI * 2;
      if (this.fireflyCycle.currentPhase > Math.PI * 2) {
        this.fireflyCycle.currentPhase -= Math.PI * 2;
      }
      const tide = (1 - Math.cos(this.fireflyCycle.currentPhase)) * 0.5;
      const targetCount = Math.round(
        this.fireflyCycle.minCount + (this.fireflyCycle.maxCount - this.fireflyCycle.minCount) * tide
      );
      this.smoothAdjustFireflies(targetCount);
    }

    // 2. Update food pellets (sink gently with water drag)
    for (let i = this.foodPellets.length - 1; i >= 0; i--) {
      const food = this.foodPellets[i];
      // Food pellets are dense particulate matter, not neutrally buoyant fish.
      // A bounded terminal-speed approximation keeps settling perceptible.
      const previousY = food.y;
      food.vy = Math.max(-2.4, (food.vy - 2.4 * clampedDt) * Math.exp(-0.9 * clampedDt));
      food.x += food.vx * clampedDt;
      food.y += food.vy * clampedDt;
      food.z += food.vz * clampedDt;

      food.vx += (this.random.next() - 0.5) * 0.2 * clampedDt;
      food.vz += (this.random.next() - 0.5) * 0.2 * clampedDt;
      const pelletDamp = Math.exp(-1.2 * clampedDt);
      food.vx *= pelletDamp;
      food.vz *= pelletDamp;

      // Check if food pellet hits tank substrate floor
      if (food.y < this.bounds.minY + 0.3) {
        food.y = this.bounds.minY + 0.3;
        food.vy = 0;
        food.vx = 0;
        food.vz = 0;
      }

      // Check if food pellet settles on top surface of any rock/coral obstacle
      for (let o = 0; o < this.obstacles.length; o++) {
        const obs = this.obstacles[o];
        if (obs.rx <= 0.05 || obs.ry <= 0.05 || obs.rz <= 0.05) continue;
        const nx = (food.x - obs.x) / obs.rx;
        const nz = (food.z - obs.z) / obs.rz;
        const horizDistSq = nx * nx + nz * nz;
        if (horizDistSq < 1.0) {
          // Resolve the swept vertical segment against the ellipsoid crest.
          const surfaceY = obs.y + obs.ry * Math.sqrt(Math.max(0, 1.0 - horizDistSq));
          const clearance = Math.max(0.025, (food.radius ?? 0.15) * 0.35);
          if (previousY >= surfaceY - clearance && food.y <= surfaceY + clearance) {
            food.y = surfaceY + clearance;
            food.vy = 0;
            food.vx *= 0.8;
            food.vz *= 0.8;
            break;
          }
        } else if (horizDistSq < 1.18 && food.y < obs.y + obs.ry * 0.5) {
          // Deflect around lower shoulders without creating a mid-water shelf.
          const invLen = 1 / Math.max(0.001, Math.sqrt(horizDistSq));
          food.vx += nx * invLen * 0.45 * clampedDt;
          food.vz += nz * invLen * 0.45 * clampedDt;
        }
      }

      food.ageSeconds = (food.ageSeconds ?? 0) + clampedDt;
      if (food.ageSeconds > 35.0) {
        this.foodPellets.splice(i, 1);
      }
    }

    // 3. Fade disturbance, fluid vortices & bubble play cooldown
    if (this.bubblePlayCooldown > 0) {
      this.bubblePlayCooldown = Math.max(0, this.bubblePlayCooldown - clampedDt);
    }
    if (this.disturbance) {
      this.disturbance.strength *= Math.pow(0.92, clampedDt * 60);
      if (this.disturbance.strength < 0.05) {
        this.disturbance = null;
      }
    }
    for (let i = 0; i < this.fluidVortices.length; i++) {
      const v = this.fluidVortices[i];
      if (v.age < v.maxAge) {
        v.age += clampedDt;
      }
    }

    // 4. Update Fish Boids (Macro & Meso)
    this.updateFishBoids(clampedDt, wSpan, flowVector);

    // 5. Update Micro-Firefly Swarm (Kuramoto sync, wake reaction, Brownian drift)
    this.updateFireflies(clampedDt, wSpan, flowVector);
  }

  private updateFishBoids(clampedDt: number, wSpan: number, flowVector?: { x: number; y: number; z: number }) {
    let sumX = 0, sumY = 0, sumZ = 0;
    let visibleCount = 0;
    let totalKinetic = 0;
    const nowSec = this.simulationTime;

    const boidCount = this.boids.length;
    const neighborDistSq = this.neighborRadius * this.neighborRadius;
    const separationDistSq = this.separationRadius * this.separationRadius;
    const gammaW = this.temporalWeight;
    this.chronoLensStats.revealedFish = 0;
    this.chronoLensStats.phasedOutFish = 0;

    // 0. Populate spatial partition grid for ultra-fast O(N) neighbor lookup
    for (let c = 0; c < this.totalCells; c++) {
      this.fishGrid[c].length = 0;
    }
    for (let i = 0; i < boidCount; i++) {
      const b = this.boids[i];
      const cx = Math.max(0, Math.min(this.colsX - 1, Math.floor((b.x - this.bounds.minX) * this.invCellSize)));
      const cy = Math.max(0, Math.min(this.colsY - 1, Math.floor((b.y - this.bounds.minY) * this.invCellSize)));
      const cz = Math.max(0, Math.min(this.colsZ - 1, Math.floor((b.z - this.bounds.minZ) * this.invCellSize)));
      const cellIdx = (cx * this.colsY + cy) * this.colsZ + cz;
      this.fishGrid[cellIdx].push(i);
    }

    for (let i = 0; i < boidCount; i++) {
      const b = this.boids[i];
      const cfg = SPECIES_CONFIGS[b.speciesIndex];
      const isMacro = b.regime === 'macro_pelagic';

      // Lazily seed individual morphological hydrodynamics if not yet set by BoidMorphologyManager
      if (b.hydroDragCoeff === undefined || b.turnAuthority === undefined || b.glideEfficiency === undefined) {
        const sig = generateMorphologicalSignature(b.id !== undefined ? b.id : i, b.speciesIndex, 5005);
        b.hydroDragCoeff = sig.dragCoefficient;
        b.turnAuthority = sig.turnAuthority;
        b.glideEfficiency = sig.glideEfficiency;
      }
      const turnAuth = b.turnAuthority;
      const glideEff = b.glideEfficiency;
      const hydroDrag = b.hydroDragCoeff;

      // 4D temporal distance (locally warped when inside active 4D Chrono-Lens)
      this.projectionConfig.sliceThicknessW = clampSliceThicknessW(this.temporalWindow);
      const lensBlend = this.getChronoLensBlend(b.x, b.y, b.z);
      const localTimeW = this.evaluateLocalTimeW(b.x, b.y, b.z, wSpan);
      const projSample = this.projectionSampleTmp;
      evaluateSliceProjection(
        b.w,
        localTimeW,
        this.projectionConfig,
        this.showTemporalEchoes,
        0.06,
        wSpan,
        projSample
      );
      const dw = projSample.dwPrimary;
      b.temporalAlpha = projSample.alpha;
      b.projectionBand = projSample.band;
      b.projectionCue = projSample.visualCue;

      const dwNow = toroidalDistanceW(b.w, this.currentTimeW, wSpan);
      const physicalAlpha = temporalSliceAlpha(dwNow, 18.0, 0.0);
      b.physicalSliceAlpha = physicalAlpha;

      if (lensBlend > 0.15) {
        const wasHiddenNow = dwNow >= this.temporalWindow * 0.85;
        if (dw < this.temporalWindow && wasHiddenNow) {
          // Materialize hidden past/future fish brightly inside Chrono-Lens!
          b.temporalAlpha = Math.max(b.temporalAlpha, 0.85 * lensBlend);
          b.bioluminescence = 1.0;
          this.chronoLensStats.revealedFish++;
        } else if (dw >= this.temporalWindow && !wasHiddenNow) {
          // Present-time fish visibly phase into ghostly temporal echoes inside the lens
          if (this.projectionConfig.mode === 'current_slice') {
            b.temporalAlpha = Math.max(0.14, b.temporalAlpha);
          }
          this.chronoLensStats.phasedOutFish++;
        }
      }

      if (physicalAlpha > 0.15) {
        sumX += b.x;
        sumY += b.y;
        sumZ += b.z;
        visibleCount++;
      }

      // Acceleration accumulators
      let ax = 0, ay = 0, az = 0, aw = 0;
      let isInspectingClose = false;

      // Symbiosis (Limestone Arch Cleaning Station) & Macro-Meso Avoidance / Defensive Bait-Balling
      const archPortal = this.archPortals.length > 0 ? this.archPortals[0] : null;
      if (isMacro && archPortal) {
        const adx = archPortal.x - b.x;
        const ady = archPortal.y - b.y;
        const adz = archPortal.z - b.z;
        const aDist2 = adx * adx + ady * ady + adz * adz;
        if (aDist2 < 14.5) {
          // Pause/slow gently at Limestone Arch cleaning station while cleaner fish attend
          ax -= b.vx * 0.42;
          ay -= b.vy * 0.35;
          az -= b.vz * 0.42;
          b.bioluminescence = Math.min(1.0, b.bioluminescence + clampedDt * 0.65);
        }
      }

      if (!isMacro) {
        for (let m = 0; m < this.macroBoidsCache.length; m++) {
          const macro = this.macroBoidsCache[m];
          const mdx = b.x - macro.x;
          const mdy = b.y - macro.y;
          const mdz = b.z - macro.z;
          const distSq = mdx * mdx + mdy * mdy + mdz * mdz;
          const macroDw = toroidalDistanceW(b.w, macro.w, wSpan);
          const distSq4D = distSq + gammaW * macroDw * macroDw;

          let isCleaningSymbiosis = false;
          if (archPortal) {
            const madx = macro.x - archPortal.x;
            const mady = macro.y - archPortal.y;
            const madz = macro.z - archPortal.z;
            if (
              madx * madx + mady * mady + madz * madz < 11.5 &&
              macroDw < 18.0 &&
              distSq4D < 13.0 &&
              distSq > 0.2
            ) {
              // Cleaning Station Mutualism: meso cleaner orbits macro giant gently instead of fleeing
              isCleaningSymbiosis = true;
              const dist = Math.sqrt(distSq);
              const orbitTanX = -mdz / dist;
              const orbitTanZ = mdx / dist;
              const radialError = dist - 1.75;
              ax += orbitTanX * 3.8 - (mdx / dist) * radialError * 2.2;
              ay -= (mdy / dist) * radialError * 1.4;
              az += orbitTanZ * 3.8 - (mdz / dist) * radialError * 2.2;
              b.bioluminescence = Math.min(1.0, b.bioluminescence + clampedDt * 0.85);
            }
          }

          if (!isCleaningSymbiosis) {
            const clearanceRadius = 5.4;
            if (distSq4D < clearanceRadius * clearanceRadius && distSq > 0.001) {
              const dist = Math.sqrt(distSq);
              const repelStrength = (clearanceRadius - dist) * 8.2;
              // Radial pushback
              ax += (mdx / dist) * repelStrength;
              ay += (mdy / dist) * repelStrength * 0.55;
              az += (mdz / dist) * repelStrength;

              // Lateral fountain split + Defensive Toroidal Bait-Ball Swirl around giant
              const mSpeed = Math.sqrt(macro.vx * macro.vx + macro.vz * macro.vz) || 0.01;
              const lateralX = -macro.vz / mSpeed;
              const lateralZ = macro.vx / mSpeed;
              const sideDot = (mdx * lateralX + mdz * lateralZ) >= 0 ? 1 : -1;
              ax += lateralX * sideDot * repelStrength * 0.55;
              az += lateralZ * sideDot * repelStrength * 0.55;

              const swirlX = -mdz / dist;
              const swirlZ = mdx / dist;
              const swirlStrength = (1.0 - dist / clearanceRadius) * 6.2;
              ax += swirlX * swirlStrength;
              az += swirlZ * swirlStrength;

              // Pull toward global school center to tighten defensive bait-ball sphere
              const scdx = this.schoolCenter.x - b.x;
              const scdy = this.schoolCenter.y - b.y;
              const scdz = this.schoolCenter.z - b.z;
              const scLen = Math.sqrt(scdx * scdx + scdy * scdy + scdz * scdz) || 1.0;
              ax += (scdx / scLen) * 2.1;
              ay += (scdy / scLen) * 1.6;
              az += (scdz / scLen) * 2.1;

              b.isBursting = true;
              b.bioluminescence = Math.min(1.0, b.bioluminescence + clampedDt * 0.7);
            }
          }
        }

        // Reef & Substrate Curiosity Hovering (fish break off briefly to inspect rock/plants/glass)
        if (b.curiosityTimer === undefined) b.curiosityTimer = 0;
        if (b.curiosityTimer > 0) {
          b.curiosityTimer -= clampedDt;
          if (b.curiosityTarget) {
            const cdx = b.curiosityTarget.x - b.x;
            const cdy = b.curiosityTarget.y - b.y;
            const cdz = b.curiosityTarget.z - b.z;
            const cDist = Math.sqrt(cdx * cdx + cdy * cdy + cdz * cdz) || 1;
            if (cDist > 0.75) {
              ax += (cdx / cDist) * 2.3;
              ay += (cdy / cDist) * 1.65;
              az += (cdz / cDist) * 2.3;
            } else {
              // Gentle orbital loitering around reef/coral/glass target without velocity chatter
              isInspectingClose = true;
              const orbitTanX = -cdz / cDist;
              const orbitTanZ = cdx / cDist;
              ax += orbitTanX * 1.15 + (cdx / cDist) * 0.35 - b.vx * 0.75;
              ay += (cdy / cDist) * 0.45 - b.vy * 1.1;
              az += orbitTanZ * 1.15 + (cdz / cDist) * 0.35 - b.vz * 0.75;
            }
          }
        } else {
          // Subtle probability to explore a reef crevice, swim through an arch portal, inspect plant fronds, or glass
          if (this.random.next() < 0.0028 && this.foodPellets.length === 0) {
            b.curiosityTimer = 2.2 + this.random.next() * 2.5;
            const pick = this.random.next();
            if (pick < 0.24 && this.archPortals.length > 0) {
              // Pick an active swim-through arch or temple colonnade portal
              const startIdx = Math.floor(this.random.next() * this.archPortals.length);
              let chosenPortal = this.archPortals[startIdx];
              for (let p = 0; p < this.archPortals.length; p++) {
                const cand = this.archPortals[(startIdx + p) % this.archPortals.length];
                if (cand.width > 0.1 && cand.height > 0.1) {
                  chosenPortal = cand;
                  break;
                }
              }
              if (chosenPortal && chosenPortal.width > 0.1 && chosenPortal.height > 0.1) {
                const sideOffset = b.z >= chosenPortal.z ? -1.4 : 1.4;
                const targetZ = Math.max(
                  this.bounds.minZ + 0.55,
                  Math.min(this.bounds.maxZ - 0.55, chosenPortal.z + sideOffset)
                );
                b.curiosityTarget = {
                  x: chosenPortal.x + (this.random.next() - 0.5) * 0.45,
                  y: chosenPortal.y + (this.random.next() - 0.5) * 0.45,
                  z: targetZ,
                };
              }
            } else if (pick < 0.52) {
              // Central rock cluster crevices (hovering gracefully above rock surface)
              const cx = -4.0 + this.random.next() * 8.0;
              const cz = -2.0 + this.random.next() * 4.0;
              let safeY = -3.2 + this.random.next() * 1.5;
              for (let o = 0; o < this.obstacles.length; o++) {
                const obs = this.obstacles[o];
                if (obs.rx <= 0.05 || obs.ry <= 0.05 || obs.rz <= 0.05) continue;
                const nx = (cx - obs.x) / obs.rx;
                const nz = (cz - obs.z) / obs.rz;
                const hSq = nx * nx + nz * nz;
                if (hSq < 1.0) {
                  const rockCrest = obs.y + obs.ry * Math.sqrt(1.0 - hSq);
                  safeY = Math.max(safeY, rockCrest + 0.6);
                }
              }
              b.curiosityTarget = { x: cx, y: safeY, z: cz };
            } else if (pick < 0.82) {
              // Lateral plant fronds
              b.curiosityTarget = {
                x: (this.random.next() > 0.5 ? 6.5 : -6.5) + (this.random.next() - 0.5) * 3.0,
                y: -3.8 + this.random.next() * 3.5,
                z: -2.5 + this.random.next() * 4.0,
              };
            } else {
              // Front glass inspection
              b.curiosityTarget = {
                x: -7.0 + this.random.next() * 14.0,
                y: -3.5 + this.random.next() * 6.0,
                z: 4.8 + this.random.next() * 0.8,
              };
            }
          }
        }

        // Startled fish near cavern or shipwreck shelter seek cover inside pocket
        if (this.disturbance && this.shelterZones.length > 0) {
          let bestSh: { x: number; y: number; z: number; radius: number } | null = null;
          let bestDist2 = 42.0;
          for (let s = 0; s < this.shelterZones.length; s++) {
            const cand = this.shelterZones[s];
            if (cand.radius <= 0.1) continue;
            const d2 =
              (cand.x - b.x) * (cand.x - b.x) +
              (cand.y - b.y) * (cand.y - b.y) +
              (cand.z - b.z) * (cand.z - b.z);
            if (d2 < bestDist2) {
              bestDist2 = d2;
              bestSh = cand;
            }
          }
          if (bestSh && bestDist2 > 0.35) {
            const sDist = Math.sqrt(bestDist2);
            const seek = (1.0 - sDist / 6.5) * 3.2;
            ax += ((bestSh.x - b.x) / sDist) * seek;
            ay += ((bestSh.y - b.y) / sDist) * seek * 0.8;
            az += ((bestSh.z - b.z) / sDist) * seek;
          }
        }
      }

      // 4D Flocking forces + Bergmann-Iollo Wake Vortex Drafting (Slides 45-49, 59)
      let neighborCount = 0;
      let avgVx = 0, avgVy = 0, avgVz = 0, avgVw = 0;
      let centerX = 0, centerY = 0, centerZ = 0, centerW = 0;
      let sepX = 0, sepY = 0, sepZ = 0, sepW = 0;
      let bestWakeDraft = 0;
      let wakeLeaderPhase = b.swimPhase;
      let wakeLeaderVx = 0, wakeLeaderVz = 0;

      const maxNeighbors = isMacro ? 8 : 18;
      const nRadius = isMacro ? 6.0 : this.neighborRadius;
      const sepDist = isMacro ? 4.5 : this.separationRadius;
      const sepDistSq = sepDist * sepDist;

      const bcx = Math.max(0, Math.min(this.colsX - 1, Math.floor((b.x - this.bounds.minX) * this.invCellSize)));
      const bcy = Math.max(0, Math.min(this.colsY - 1, Math.floor((b.y - this.bounds.minY) * this.invCellSize)));
      const bcz = Math.max(0, Math.min(this.colsZ - 1, Math.floor((b.z - this.bounds.minZ) * this.invCellSize)));

      // Query the complete radius in cell space. The old fixed 3x3x3
      // stencil was only correct while every interaction radius fit within
      // one cell; a finer grid must expand the stencil or it can miss neighbours.
      const cellRange = Math.ceil(nRadius * this.invCellSize);
      cellLoop:
      for (let ox = -cellRange; ox <= cellRange; ox++) {
        const nx = bcx + ox;
        if (nx < 0 || nx >= this.colsX) continue;
        for (let oy = -cellRange; oy <= cellRange; oy++) {
          const ny = bcy + oy;
          if (ny < 0 || ny >= this.colsY) continue;
          for (let oz = -cellRange; oz <= cellRange; oz++) {
            const nz = bcz + oz;
            if (nz < 0 || nz >= this.colsZ) continue;

            const cell = this.fishGrid[(nx * this.colsY + ny) * this.colsZ + nz];
            const cLen = cell.length;
            for (let k = 0; k < cLen; k++) {
              const j = cell[k];
              if (i === j) continue;
              const other = this.boids[j];

              // Macro giants do not flock with meso minnows
              if (isMacro && other.regime !== 'macro_pelagic') continue;

              const dx = other.x - b.x;
              if (dx > nRadius || dx < -nRadius) continue;
              const dy = other.y - b.y;
              if (dy > nRadius || dy < -nRadius) continue;
              const dz = other.z - b.z;
              if (dz > nRadius || dz < -nRadius) continue;

              const deltaW = signedDeltaW(b.w, other.w, wSpan);
              if (deltaW * deltaW * gammaW > neighborDistSq) continue;

              const d3Sq = dx * dx + dy * dy + dz * dz;
              const distSq4D = d3Sq + gammaW * (deltaW * deltaW);

              if (distSq4D < neighborDistSq && distSq4D > 0.0001) {
                const dist4D = Math.sqrt(distSq4D);

                if (distSq4D < sepDistSq) {
                  const force = (1.0 - dist4D / sepDist) / dist4D;
                  sepX -= dx * force;
                  sepY -= dy * force;
                  sepZ -= dz * force;
                  sepW -= deltaW * force * 0.5;
                }

                // Inverted von Karman wake cone detection (L/D ~ 1.5 - 2.0 trailing cone, Slide 48-49)
                if (!isMacro && other.regime !== 'macro_pelagic' && distSq4D > 0.65 && distSq4D < 10.5 && Math.abs(dy) < 0.9) {
                  const dot = dx * other.vx + dy * other.vy + dz * other.vz;
                  if (dot > 0) {
                    const oSpeedSq = other.vx * other.vx + other.vy * other.vy + other.vz * other.vz;
                    if (d3Sq > 1e-6 && oSpeedSq > 1e-4 && dot * dot > 0.64 * d3Sq * oSpeedSq) {
                      const dist3D = Math.sqrt(d3Sq);
                      const oSpeed = Math.sqrt(oSpeedSq);
                      const rearAlign = dot / (dist3D * oSpeed);
                      if (rearAlign > 0.80) {
                        const coneFactor = (rearAlign - 0.80) / 0.20;
                        const distNorm = (dist3D - 1.85) / 1.05;
                        const optDistBell = Math.exp(-(distNorm * distNorm));
                        const draft = coneFactor * optDistBell;
                        if (draft > bestWakeDraft) {
                          bestWakeDraft = draft;
                          wakeLeaderPhase = other.swimPhase;
                          wakeLeaderVx = other.vx;
                          wakeLeaderVz = other.vz;
                        }
                      }
                    }
                  }
                }

                avgVx += other.vx;
                avgVy += other.vy;
                avgVz += other.vz;
                avgVw += other.vw;

                centerX += other.x;
                centerY += other.y;
                centerZ += other.z;
                centerW += b.w + deltaW;

                neighborCount++;
                if (neighborCount >= maxNeighbors) break cellLoop;
              }
            }
          }
        }
      }

      const prevWakeDraft = b.wakeDraftFactor ?? 0;
      const wakeAlpha = 1.0 - Math.exp(-clampedDt / 0.16);
      b.wakeDraftFactor = prevWakeDraft + (bestWakeDraft - prevWakeDraft) * wakeAlpha;

      if (neighborCount > 0) {
        const alignWt = isMacro ? 0.6 : this.alignmentWeight;
        const cohesWt = isMacro ? 0.3 : this.cohesionWeight;
        const sepWt = isMacro ? 3.5 : this.separationWeight;

        avgVx /= neighborCount;
        avgVy /= neighborCount;
        avgVz /= neighborCount;
        avgVw /= neighborCount;
        ax += (avgVx - b.vx) * alignWt * turnAuth;
        ay += (avgVy - b.vy) * alignWt * turnAuth;
        az += (avgVz - b.vz) * alignWt * turnAuth;
        aw += (avgVw - b.vw) * (alignWt * 0.6);

        // Gentle wake-vortex entrainment along leader's thrust jet (Slides 46-49)
        if (b.wakeDraftFactor > 0.08) {
          ax += (wakeLeaderVx - b.vx) * b.wakeDraftFactor * 0.45;
          az += (wakeLeaderVz - b.vz) * b.wakeDraftFactor * 0.45;
        }

        centerX /= neighborCount;
        centerY /= neighborCount;
        centerZ /= neighborCount;
        centerW /= neighborCount;
        ax += (centerX - b.x) * cohesWt * 0.15 * turnAuth;
        ay += (centerY - b.y) * cohesWt * 0.15 * turnAuth;
        az += (centerZ - b.z) * cohesWt * 0.15 * turnAuth;
        const cdw = signedDeltaW(
          b.w,
          wrapW(centerW, this.bounds.minW, this.bounds.maxW),
          wSpan
        );
        aw += cdw * cohesWt * 0.08;

        ax += sepX * sepWt * turnAuth;
        ay += sepY * sepWt * turnAuth * 0.85;
        az += sepZ * sepWt * turnAuth;
        aw += sepW * (sepWt * 0.5);
      }

      // Natural Horizontal Schooling Strata Damping (Bergmann Slide 57-58 quasi-2D turn efficiency)
      if (!isMacro) {
        ay -= b.vy * 0.34;
      } else {
        ay -= b.vy * 0.52;
      }

      // Food Attraction
      let closestFood: FoodPellet | null = null;
      let minFoodDistSq = this.foodSenseRadius * this.foodSenseRadius;

      for (let f = 0; f < this.foodPellets.length; f++) {
        const food = this.foodPellets[f];
        const fdx = food.x - b.x;
        const fdy = food.y - b.y;
        const fdz = food.z - b.z;
        const fdw = toroidalDistanceW(b.w, food.w, wSpan);

        const fDistSq = fdx * fdx + fdy * fdy + fdz * fdz + gammaW * (fdw * fdw);
        if (fDistSq < minFoodDistSq) {
          minFoodDistSq = fDistSq;
          closestFood = food;
        }

        const nibbleDist = isMacro ? 1.8 : 0.64;
        if (fDistSq < nibbleDist) {
          food.nutrition -= isMacro ? 0.8 : 0.35;
          b.bioluminescence = 1.0;
          if (food.nutrition <= 0) {
            const eatenX = food.x;
            const eatenY = food.y;
            const eatenZ = food.z;
            this.foodPellets.splice(f, 1);
            this.onFoodEaten?.(eatenX, eatenY, eatenZ);
            break;
          }
        }
      }

      if (closestFood) {
        const fdx = closestFood.x - b.x;
        const fdy = closestFood.y - b.y;
        const fdz = closestFood.z - b.z;
        const fdist = Math.sqrt(fdx * fdx + fdy * fdy + fdz * fdz) || 1;
        const foodPower = (isMacro ? 2.5 : this.foodWeight) * turnAuth;
        const steerStrength = foodPower * Math.min(1.0, 5.0 / fdist);
        ax += (fdx / fdist) * steerStrength;
        ay += (fdy / fdist) * steerStrength;
        az += (fdz / fdist) * steerStrength;

        const fdw = signedDeltaW(b.w, closestFood.w, wSpan);
        aw += fdw * 0.8;
      }

      // Interactive Phototaxis: Diurnal species gather gently near warm Desk Lamp pool; Nocturnal Tangs prefer shaded water until lamp clicks off
      if (this.deskLampState.active && !closestFood && !this.disturbance && physicalAlpha > 0.25) {
        const ldx = this.deskLampState.x - b.x;
        const ldy = this.deskLampState.y - b.y;
        const ldz = this.deskLampState.z - b.z;
        const lDistSq = ldx * ldx + ldy * ldy + ldz * ldz;
        const lDist = Math.sqrt(lDistSq) || 1.0;

        if (!isMacro && (b.speciesIndex === 2 || b.speciesIndex === 3)) {
          // Neon Tetra & Golden Guppy: warm phototactic attraction toward lamp cone (gentle, non-clumping ring)
          if (lDist > 2.4 && lDist < 16.0) {
            const pull = 0.28 * turnAuth;
            ax += (ldx / lDist) * pull;
            ay += (ldy / lDist) * pull * 0.65;
            az += (ldz / lDist) * pull;
          }
        } else if (!isMacro && b.speciesIndex === 5) {
          // Bioluminescent Tang: gentle negative phototaxis (prefers quieter duskier side when lamp shines)
          if (lDist < 10.5) {
            const push = (1.0 - lDist / 10.5) * 0.58 * turnAuth;
            ax -= (ldx / lDist) * push;
            ay -= (ldy / lDist) * push * 0.35;
            az -= (ldz / lDist) * push;
          }
        }
      }

      // Bubble-Ring Curiosity & Play: agile meso fish playfully dart through rising bubble rings
      if (
        !isMacro &&
        (b.speciesIndex === 2 || b.speciesIndex === 3) &&
        !closestFood &&
        !this.disturbance &&
        physicalAlpha > 0.35 &&
        this.bubbleRingTargets.length > 0 &&
        !(b.cleaningTimer && b.cleaningTimer > 0)
      ) {
        for (let rIdx = 0; rIdx < this.bubbleRingTargets.length; rIdx++) {
          const ring = this.bubbleRingTargets[rIdx];
          const rdx = ring.x - b.x;
          const rdy = ring.y - b.y;
          const rdz = ring.z - b.z;
          const rDistSq = rdx * rdx + rdy * rdy + rdz * rdz;
          if (rDistSq < 10.5) {
            const rDist = Math.sqrt(rDistSq) || 0.01;
            if (rDist < 0.68) {
              // Threaded right through the torus! Playful speed pop + bioluminescent flash
              b.isBursting = true;
              b.bioluminescence = Math.min(1.0, b.bioluminescence + 0.4);
              ax += b.vx * 1.4;
              az += b.vz * 1.4;
              if (this.bubblePlayCooldown <= 0) {
                this.bubblePlayCooldown = 0.55;
                this.onBubbleRingPlay?.(ring.x, ring.y, ring.z, rIdx);
              }
            } else if ((i + rIdx) % 3 === 0) {
              const pull = (1.0 - rDist / 3.25) * 1.65 * turnAuth;
              ax += (rdx / rDist) * pull;
              ay += (rdy / rDist) * pull;
              az += (rdz / rDist) * pull;
            }
            break;
          }
        }
      }

      // Cleaner-shrimp station gentle hover pause
      if (b.cleaningTimer && b.cleaningTimer > 0) {
        b.cleaningTimer = Math.max(0, b.cleaningTimer - clampedDt);
        ax -= b.vx * 2.2;
        ay -= b.vy * 2.2;
        az -= b.vz * 2.2;
      }

      // Boundary Soft Avoidance + Smooth Anticipatory Tangential Wall Turn
      const margin = isMacro ? 3.8 : 2.3;
      const bWeight = isMacro ? 5.8 : this.boundaryWeight;

      if (b.x < this.bounds.minX + margin) {
        const u = (this.bounds.minX + margin - b.x) / margin;
        ax += u * u * bWeight;
        if (b.vx < 0) {
          const turnDirZ = b.vz >= 0 ? 1 : -1;
          az += turnDirZ * u * bWeight * 0.42 * turnAuth;
        }
      }
      if (b.x > this.bounds.maxX - margin) {
        const u = (b.x - (this.bounds.maxX - margin)) / margin;
        ax -= u * u * bWeight;
        if (b.vx > 0) {
          const turnDirZ = b.vz >= 0 ? 1 : -1;
          az += turnDirZ * u * bWeight * 0.42 * turnAuth;
        }
      }

      if (b.y < this.bounds.minY + margin + 0.8) {
        const u = (this.bounds.minY + margin + 0.8 - b.y) / margin;
        ay += u * u * (bWeight * 1.3);
      }
      if (b.y > this.bounds.maxY - margin - 0.4) {
        const u = (b.y - (this.bounds.maxY - margin - 0.4)) / margin;
        ay -= u * u * (bWeight * 1.5);
      }

      if (b.z < this.bounds.minZ + margin) {
        const u = (this.bounds.minZ + margin - b.z) / margin;
        az += u * u * bWeight;
        if (b.vz < 0) {
          const turnDirX = b.vx >= 0 ? 1 : -1;
          ax += turnDirX * u * bWeight * 0.42 * turnAuth;
        }
      }
      if (b.z > this.bounds.maxZ - margin) {
        const u = (b.z - (this.bounds.maxZ - margin)) / margin;
        az -= u * u * bWeight;
        if (b.vz > 0) {
          const turnDirX = b.vx >= 0 ? 1 : -1;
          ax += turnDirX * u * bWeight * 0.42 * turnAuth;
        }
      }

      // Rock & Solid Reef Obstacle Avoidance (Anticipatory Horizon, Smooth Contour Steering & Outward Repulsion)
      const lookaheadDist = isMacro ? 3.0 : 1.8;
      const currentSpeed = Math.sqrt(b.vx * b.vx + b.vy * b.vy + b.vz * b.vz) || 0.01;
      const headingX = b.vx / currentSpeed;
      const headingY = b.vy / currentSpeed;
      const headingZ = b.vz / currentSpeed;
      const aheadX = b.x + headingX * lookaheadDist;
      const aheadY = b.y + headingY * lookaheadDist;
      const aheadZ = b.z + headingZ * lookaheadDist;

      const baseObsCount = this.obstacles.length;
      const totalObsCount = baseObsCount + this.extraObstacles.length;
      for (let o = 0; o < totalObsCount; o++) {
        const obs = o < baseObsCount ? this.obstacles[o] : this.extraObstacles[o - baseObsCount];
        if (obs.rx <= 0.05 || obs.ry <= 0.05 || obs.rz <= 0.05) continue;
        const maxReach = Math.max(obs.rx, obs.ry, obs.rz) * 1.65 + lookaheadDist;
        if (
          Math.abs(b.x - obs.x) > maxReach ||
          Math.abs(b.y - obs.y) > maxReach ||
          Math.abs(b.z - obs.z) > maxReach
        ) {
          continue;
        }

        const nx = (b.x - obs.x) / obs.rx;
        const ny = (b.y - obs.y) / obs.ry;
        const nz = (b.z - obs.z) / obs.rz;
        const distSq = nx * nx + ny * ny + nz * nz;
        const dist = Math.sqrt(Math.max(0.0001, distSq));

        const aheadNx = (aheadX - obs.x) / obs.rx;
        const aheadNy = (aheadY - obs.y) / obs.ry;
        const aheadNz = (aheadZ - obs.z) / obs.rz;
        const aheadDistSq = aheadNx * aheadNx + aheadNy * aheadNy + aheadNz * aheadNz;

        const awarenessDist = isMacro ? 1.65 : 1.45; // Awareness safety margin outside rock surface

        if (distSq < awarenessDist * awarenessDist || aheadDistSq < 1.35 * 1.35) {
          // Outward surface normal gradient (∇F / |∇F|)
          const gx = nx / obs.rx;
          const gy = ny / obs.ry;
          const gz = nz / obs.rz;
          const gLen = Math.sqrt(gx * gx + gy * gy + gz * gz) || 1;
          const normX = gx / gLen;
          const normY = gy / gLen;
          const normZ = gz / gLen;

          // Non-linear repulsion ramp as fish approaches rock surface
          const penetration = dist < awarenessDist ? (awarenessDist - dist) / (awarenessDist - 1.0) : 0;
          const aheadPenetration = aheadDistSq < 1.35 * 1.35 ? (1.35 - Math.sqrt(aheadDistSq)) / 0.35 : 0;
          const totalUrgency = Math.max(penetration, aheadPenetration * 0.7);

          const strength = (obs.repelStrength ?? 1.0) * (isMacro ? 24.0 : 16.0);
          const repelForce = Math.pow(Math.max(0, totalUrgency), 1.6) * strength;
          const massScale = isMacro ? b.mass : 1.0;

          // 1. Normal repulsive force
          if (penetration > 0) {
            ax += normX * repelForce * massScale;
            // Bias vertical repulsion upward to swim over the top / out into open water
            ay += (normY >= 0 ? normY * 1.1 : normY * 0.35) * repelForce * massScale;
            az += normZ * repelForce * massScale;
          }

          // 2. Tangential Contour Steering: deflect velocity smoothly around the rock
          const vDotN = (b.vx * normX + b.vy * normY + b.vz * normZ);
          if (vDotN < 0 || aheadPenetration > 0) {
            // Heading toward obstacle: project velocity onto tangent plane
            let tanVx = b.vx - vDotN * normX;
            let tanVy = b.vy - vDotN * normY;
            let tanVz = b.vz - vDotN * normZ;
            let tanSpeed = Math.sqrt(tanVx * tanVx + tanVy * tanVy + tanVz * tanVz);

            if (tanSpeed > 0.02) {
              tanVx /= tanSpeed;
              tanVy /= tanSpeed;
              tanVz /= tanSpeed;
            } else {
              // Direct head-on collision: induce horizontal lateral slip or crest lift
              tanVx = -normZ;
              tanVy = normY > 0 ? 0.7 : 0.0;
              tanVz = normX;
              const len = Math.sqrt(tanVx * tanVx + tanVy * tanVy + tanVz * tanVz) || 1;
              tanVx /= len;
              tanVy /= len;
              tanVz /= len;
            }

            // Encourage swimming over top or around sides rather than pitching downward into sand
            if (normY > -0.2 && tanVy < 0) {
              tanVy = Math.max(0.1, -tanVy * 0.5);
            }

            const deflectStrength = (obs.repelStrength ?? 1.0) * (isMacro ? 18.0 : 12.0) * totalUrgency * turnAuth;
            ax += tanVx * deflectStrength * massScale;
            ay += tanVy * deflectStrength * massScale;
            az += tanVz * deflectStrength * massScale;
          }
        }
      }

      // Active hydrothermal vent superheated throat deflection + gentle thermal updraft
      for (let v = 0; v < this.hotVentZones.length; v++) {
        const vz = this.hotVentZones[v];
        if (vz.intensity <= 0.08) continue;
        const vdx = b.x - vz.x;
        const vdy = b.y - vz.y;
        const vdz = b.z - vz.z;
        const rad = Math.max(0.8, vz.plumeRadius * 1.15);
        const horDistSq = vdx * vdx + vdz * vdz;
        if (horDistSq < rad * rad && vdy > -0.5 && vdy < 3.2) {
          const horDist = Math.sqrt(horDistSq) || 0.01;
          const proximity = 1.0 - horDist / rad;
          const push = proximity * vz.intensity * (isMacro ? 5.0 : 8.5);
          ax += (vdx / horDist) * push;
          az += (vdz / horDist) * push;
          ay += proximity * vz.intensity * 3.5;
        }
      }

      // Temporal boundaries
      b.w = wrapW(b.w, this.bounds.minW, this.bounds.maxW);

      // Disturbance avoidance (Macro is resilient, Meso executes dynamic flash expansion)
      if (this.disturbance && !isMacro) {
        const ddx = b.x - this.disturbance.x;
        const ddy = b.y - this.disturbance.y;
        const ddz = b.z - this.disturbance.z;
        const distDisturbSq = ddx * ddx + ddy * ddy + ddz * ddz;
        if (distDisturbSq < 36.0 && distDisturbSq > 0.01) {
          const ddist = Math.sqrt(distDisturbSq);
          const force = (1.0 - ddist / 6.0) * this.disturbance.strength * 12.0;
          // Radial explosive scatter
          ax += (ddx / ddist) * force;
          ay += (ddy / ddist) * force * 0.7;
          az += (ddz / ddist) * force;
          // Lateral fountain curling split
          ax += (-ddz / ddist) * force * 0.4;
          az += (ddx / ddist) * force * 0.4;

          b.isBursting = true;
          b.bioluminescence = Math.min(1.0, b.bioluminescence + 0.5);
        }
      }

      // Painted fluid vortices (current drag + rotational curl)
      for (let vp = 0; vp < this.fluidVortices.length; vp++) {
        const vor = this.fluidVortices[vp];
        if (vor.age >= vor.maxAge) continue;
        const vdx = b.x - vor.x;
        const vdy = b.y - vor.y;
        const vdz = b.z - vor.z;
        const r2 = vor.radius * vor.radius;
        const d2 = vdx * vdx + vdy * vdy + vdz * vdz;
        if (d2 < r2 && d2 > 0.02) {
          const decay = 1.0 - vor.age / vor.maxAge;
          const falloff = (1.0 - d2 / r2) * decay * vor.strength * (isMacro ? 0.35 : 1.4);
          ax += (vor.vx - vdy * 0.75) * falloff;
          ay += (vor.vy + vdx * 0.75) * falloff;
          az += (vor.vz + (vdx - vdy) * 0.3) * falloff;
          b.bioluminescence = Math.min(1.0, b.bioluminescence + clampedDt * 0.45 * decay);
        }
      }

      // Bergmann & Iollo (2010) Eq. 24 Vision-Angle Turning Curvature + Velocity-Threshold Burst-and-Coast Gait
      const prior = SPECIES_BAUPLAN_PRIORS[
        ((Math.floor(b.speciesIndex) % SPECIES_BAUPLAN_PRIORS.length) + SPECIES_BAUPLAN_PRIORS.length) %
          SPECIES_BAUPLAN_PRIORS.length
      ];
      const preSteerHorizSpeed = Math.hypot(b.vx, b.vz);
      const nearBoundaryMargin =
        b.x < this.bounds.minX + margin ||
        b.x > this.bounds.maxX - margin ||
        b.z < this.bounds.minZ + margin ||
        b.z > this.bounds.maxZ - margin;

      if (preSteerHorizSpeed > 0.18) {
        const hx = b.vx / preSteerHorizSpeed;
        const hz = b.vz / preSteerHorizSpeed;
        const aForward = ax * hx + az * hz;
        const aSide = -ax * hz + az * hx; // + = right turn

        // Vision bearing angle theta_f between current velocity and desired steering vector
        const forwardMomentum = Math.max(0.35, preSteerHorizSpeed * preSteerHorizSpeed * 0.55 + aForward);
        const thetaF = Math.atan2(aSide, forwardMomentum);
        const thetaBar = Math.PI * 0.25; // Bergmann Eq. 24 default pi/4
        const uTheta = Math.min(1.0, Math.abs(thetaF) / thetaBar);
        // Quadratic ramp r(theta_f) = r_bar * (theta_bar / theta_f)^2 -> kappa = sign(theta_f)/r_bar * min(1, |theta_f|/theta_bar)^2
        const kappaMax = 1.0 / 0.5; // r_bar = 0.5 normalized minimum turn radius
        const eq24Kappa = Math.sign(thetaF) * kappaMax * uTheta * uTheta;

        // Smoothly record normalized Eq. 24 curvature on boid (drives C-bend spine & bank anticipation)
        const targetCurv = Math.max(-1.5, Math.min(1.5, (eq24Kappa / kappaMax) * 1.45));
        const prevCurv = b.turnCurvature ?? 0;
        b.turnCurvature = prevCurv + (targetCurv - prevCurv) * (1.0 - Math.exp(-clampedDt / 0.08));

        // When clear of tank walls, shape lateral steering via Eq. 24 centripetal arc law to eliminate low-angle jitter
        if (!nearBoundaryMargin && closestFood === null && this.disturbance === null) {
          const shapedSide = Math.sign(aSide) * Math.min(Math.abs(aSide), Math.abs(eq24Kappa) * Math.max(0.75, preSteerHorizSpeed) * 1.15 + Math.abs(aSide) * 0.25);
          ax = hx * aForward - hz * shapedSide;
          az = hz * aForward + hx * shapedSide;
        }

        // Slide 57-58 Quasi-2D 3D Turning Efficiency: gently damp vertical pitch excursions during tight lateral turns
        if (Math.abs(b.turnCurvature) > 0.22 && !closestFood) {
          ay -= b.vy * (0.28 + 0.42 * Math.min(1.0, Math.abs(b.turnCurvature)));
        }
      } else {
        b.turnCurvature = (b.turnCurvature ?? 0) * Math.exp(-clampedDt / 0.12);
      }

      // Macro cruising rhythm: graceful heading-relative lateral figure-eight glide & buoyant undulation
      if (isMacro) {
        const horizSpeed = Math.hypot(b.vx, b.vz) || 0.01;
        const perpX = -b.vz / horizSpeed;
        const perpZ = b.vx / horizSpeed;
        const glideArc =
          Math.sin(nowSec * 0.42 + i * 2.1 + b.speciesIndex * 1.7) * 0.72 +
          Math.sin(nowSec * 0.19 + b.x * 0.14 - b.z * 0.18 + i) * 0.35;
        const turnTorque = glideArc * (b.speciesIndex === 1 ? 0.68 : 0.56);
        ax += perpX * turnTorque;
        az += perpZ * turnTorque;
        ay += Math.cos(nowSec * 0.58 + i * 1.4) * 0.28;
      }

      // Bergmann-Iollo Burst-and-Coast Gait (Slides 34-40) & Smooth Meandering Arcs
      const curSpeedNow = Math.sqrt(b.vx * b.vx + b.vy * b.vy + b.vz * b.vz) || 0.01;
      const speedRatio = curSpeedNow / Math.max(0.5, cfg.maxSpeed);
      b.targetSpeedRatio = speedRatio;
      const wakeSavings = 1.0 - 0.16 * (b.wakeDraftFactor ?? 0); // Up to 16% energy savings in leader wake (Slide 49)

      if (!isMacro) {
        if (b.burstPhase === undefined) b.burstPhase = this.random.next();
        if (b.burstIntensity === undefined) b.burstIntensity = 0.32;
        const burstPeriod = 1.9 + (b.speciesIndex % 4) * 0.24;
        b.burstPhase = (b.burstPhase + clampedDt / burstPeriod) % 1.0;

        const isAlarmed = (this.disturbance !== null) || ((b.fearDrive ?? 0) > 0.45);
        const isForaging = closestFood !== null;
        const isExploring = b.curiosityTimer !== undefined && b.curiosityTimer > 0 && !isInspectingClose;

        // Slide 40: Peaceful velocity-threshold burst-and-coast during calm cruising;
        // Reserve strong bursts for true startle/disturbance, keeping foraging/curiosity smooth & graceful.
        let targetBurst = 0.14;
        if (isAlarmed) {
          b.isBursting = true;
          targetBurst = 0.95 * wakeSavings;
        } else if (isForaging) {
          b.isBursting = true;
          targetBurst = 0.64 * wakeSavings;
        } else {
          // Schmitt velocity hysteresis between prior.burstLowRatio (alpha_i) and prior.burstHighRatio (alpha_f)
          const reenterThreshold = prior.burstLowRatio + (prior.burstHighRatio - prior.burstLowRatio) * 0.85;
          if (!b.isBursting && (speedRatio <= prior.burstLowRatio || (b.burstPhase < 0.32 && speedRatio <= reenterThreshold))) {
            b.isBursting = true;
          } else if (b.isBursting && (speedRatio >= prior.burstHighRatio || (b.burstPhase >= 0.44 && speedRatio >= prior.burstLowRatio + 0.05))) {
            b.isBursting = false;
          }

          if (b.isBursting) {
            const duty = 0.46;
            const phaseNorm = Math.min(1.0, (b.burstPhase % duty) / duty);
            // Velvety raised-cosine cruise stroke + Slide 35 gentle amplitude regulation
            const pulse = 0.5 - 0.5 * Math.cos(phaseNorm * Math.PI * 2.0);
            const regulatorGain = Math.max(0.45, Math.min(0.82, (prior.burstHighRatio - speedRatio + 0.20) * 1.65));
            const exploreBoost = isExploring ? 0.10 : 0.0;
            targetBurst = (0.24 + 0.42 * pulse + exploreBoost) * regulatorGain * wakeSavings;
          } else {
            // Peaceful streamlined glide: minimal gentle tail poise while decelerating smoothly toward alpha_i
            targetBurst = 0.12 + 0.06 * Math.exp(-Math.max(0, speedRatio - prior.burstLowRatio) * 3.0);
          }
        }

        // Asymmetric silky damping: smooth 240ms ramp-up, relaxed 340ms fade into coasting glide
        const burstTau = targetBurst > b.burstIntensity ? 0.24 : 0.34;
        const burstAlpha = 1.0 - Math.exp(-clampedDt / burstTau);
        b.burstIntensity = Math.max(0.0, Math.min(1.0, b.burstIntensity + (targetBurst - b.burstIntensity) * burstAlpha));

        // Organic 3D Curl-Meander: continuous heading-relative weaving arcs so schools carve curves instead of straight lines
        if (!isInspectingClose && !(b.cleaningTimer && b.cleaningTimer > 0)) {
          const horizSpeed = Math.hypot(b.vx, b.vz) || 0.01;
          const perpX = -b.vz / horizSpeed;
          const perpZ = b.vx / horizSpeed;
          const spatialEddy = Math.sin(b.x * 0.24 + b.z * 0.28 + nowSec * 0.65);
          const indivWeave = Math.sin(nowSec * (1.05 + (b.speciesIndex % 3) * 0.24) + i * 1.37);
          const wanderMix = (spatialEddy * 0.65 + indivWeave * 0.42) * (0.72 + 0.32 * (1.0 - b.burstIntensity));
          const wanderStrength = (closestFood ? 0.32 : 0.74) * turnAuth;
          ax += perpX * wanderMix * wanderStrength;
          az += perpZ * wanderMix * wanderStrength;
          ay += Math.cos(nowSec * 0.88 + i * 0.83 + b.x * 0.18) * (closestFood ? 0.12 : 0.24);
        }

        // Gentle thrust modulation at 2x tail-beat frequency (smooth momentum glide without jerky surges)
        const tailStrokePulse = 0.94 + 0.12 * (0.5 + 0.5 * Math.cos(b.swimPhase * 2.0));
        const burstThrust = (isAlarmed ? 1.08 : 0.78) * b.burstIntensity * tailStrokePulse * (0.85 + turnAuth * 0.15);
        const coastDecay = (1.0 - b.burstIntensity) * (0.30 / glideEff);
        ax += (b.vx / curSpeedNow) * burstThrust - b.vx * coastDecay;
        ay += (b.vy / curSpeedNow) * (burstThrust * 0.26) - b.vy * coastDecay;
        az += (b.vz / curSpeedNow) * burstThrust - b.vz * coastDecay;
      } else {
        // Macro pelagic Slide 35 serene amplitude-regulated glide
        const macroStrokePulse = 0.95 + 0.10 * Math.cos(b.swimPhase * 2.0);
        const macroThrust = 0.17 * glideEff * macroStrokePulse;
        const dragDecay = hydroDrag * curSpeedNow * 0.06;
        const speedErr = Math.max(-0.20, Math.min(0.35, prior.burstHighRatio - speedRatio));
        b.burstIntensity = Math.max(
          0.22,
          Math.min(0.75, 0.42 + 0.16 * Math.sin(nowSec * 0.95 + i * 1.9) + speedErr * 0.42)
        );
        ax += (b.vx / curSpeedNow) * macroThrust - b.vx * dragDecay;
        ay += (b.vy / curSpeedNow) * (macroThrust * 0.42) - b.vy * dragDecay;
        az += (b.vz / curSpeedNow) * macroThrust - b.vz * dragDecay;
      }

      // Continuous quadratic hydrodynamic form drag for all morphologies
      const preDragSpeed = Math.sqrt(b.vx * b.vx + b.vy * b.vy + b.vz * b.vz);
      if (preDragSpeed > 0.01) {
        const quadDrag = hydroDrag * preDragSpeed * 0.04;
        ax -= b.vx * quadDrag;
        ay -= b.vy * quadDrag;
        az -= b.vz * quadDrag;
      }

      // Environmental fluid current advection + Garwood Mode-1 internal wave orbital swell & trough foraging
      if (flowVector) {
        const flowCoupling = isMacro ? 0.35 : 0.85;
        ax += (flowVector.x - b.vx * 0.15) * flowCoupling;
        ay += (flowVector.y - b.vy * 0.15) * flowCoupling;
        az += (flowVector.z - b.vz * 0.15) * flowCoupling;
      }

      const iwFish = this.internalWaveField.evaluateAt(b.x, b.y, b.z, this.waveElapsedTime, this.iwSample);
      b.internalWaveTroughBias = iwFish.troughConcentration;
      const iwCoupling = isMacro ? 0.18 : 0.38;
      ax += iwFish.vx * iwCoupling;
      ay += iwFish.vy * (iwCoupling * 0.75);
      az += iwFish.vz * iwCoupling;

      // Higher-trophic schooling attraction toward internal-wave prey convergence troughs (Kingsford & Choat 1986; Bertrand et al. 2008)
      if (!isMacro && closestFood === null && this.disturbance === null && !isInspectingClose) {
        const surfConv = iwFish.surfaceConvergence;
        const propX = this.internalWaveField.propDirX;
        const propZ = this.internalWaveField.propDirZ;
        // Drift gently toward peak trough concentration when cruising mid-to-upper water column
        if (b.y > -2.0 && iwFish.troughConcentration > 0.35) {
          const forageCue = Math.max(-0.4, Math.min(0.4, surfConv * 0.35));
          ax += propX * forageCue;
          az += propZ * forageCue;
        }
      }

      // Sanitize pre-integration velocity and safe mass
      if (!Number.isFinite(b.vx) || !Number.isFinite(b.vy) || !Number.isFinite(b.vz)) {
        b.vx = 0; b.vy = 0; b.vz = 0;
      }
      if (!Number.isFinite(b.vw)) b.vw = 0;
      const safeMass = Number.isFinite(b.mass) && b.mass > 0.1 ? b.mass : 1.0;

      // Mass inertia division & bounded acceleration guard
      ax = Number.isFinite(ax) ? Math.max(-120, Math.min(120, ax / safeMass)) : 0;
      ay = Number.isFinite(ay) ? Math.max(-120, Math.min(120, ay / safeMass)) : 0;
      az = Number.isFinite(az) ? Math.max(-120, Math.min(120, az / safeMass)) : 0;
      aw = Number.isFinite(aw) ? Math.max(-60, Math.min(60, aw / safeMass)) : 0;

      // Gravity and Archimedean buoyancy act on acceleration, not inertial
      // mass. Species density controls slow settling/rising while swimming
      // forces remain free to maintain preferred depth.
      ay += this.gravityField.netVerticalAcceleration(cfg.relativeDensity ?? 1.0);

      // Clamp incoming extreme speeds prior to quadratic drag step to avoid sign-flip/overflow
      const maxIntegrationSpeed = cfg.maxSpeed * 4.0;
      const rawInSpeed = Math.hypot(b.vx, b.vy, b.vz);
      if (rawInSpeed > maxIntegrationSpeed) {
        const preScale = maxIntegrationSpeed / rawInSpeed;
        b.vx *= preScale;
        b.vy *= preScale;
        b.vz *= preScale;
      }

      // Velocity integration
      b.vx += ax * clampedDt;
      b.vy += ay * clampedDt;
      b.vz += az * clampedDt;
      b.vw += aw * clampedDt;

      // Timestep-invariant exponential damping on 4D velocity vw (matches 0.98 per 1/60s frame)
      b.vw *= Math.exp(-1.212 * clampedDt);
      b.vw += Math.sin(b.x * 0.2 + b.z * 0.2 + nowSec) * 0.25 * clampedDt;
      b.vw = Math.max(-25.0, Math.min(25.0, b.vw));

      // Speed clamping (allows gentle low-speed hovering while inspecting coral/glass or at cleaner-shrimp station)
      const isBeingCleaned = (b.cleaningTimer ?? 0) > 0;
      const newSpeed = Math.sqrt(b.vx * b.vx + b.vy * b.vy + b.vz * b.vz);
      const targetMax = isBeingCleaned ? 0.52 : cfg.maxSpeed * (closestFood ? 1.35 : 1.0);
      const minSpeed = isMacro ? 0.88 : isBeingCleaned ? 0.14 : (isInspectingClose ? 0.26 : 0.55);
      if (!Number.isFinite(newSpeed) || newSpeed <= 1e-6) {
        b.vx = minSpeed;
        b.vy = 0;
        b.vz = 0;
      } else if (newSpeed > targetMax) {
        const scale = targetMax / newSpeed;
        b.vx *= scale;
        b.vy *= scale;
        b.vz *= scale;
      } else if (newSpeed < minSpeed) {
        const scale = minSpeed / newSpeed;
        b.vx *= scale;
        b.vy *= scale;
        b.vz *= scale;
      }
      b.speed = Math.max(minSpeed, Math.min(Number.isFinite(newSpeed) ? newSpeed : minSpeed, targetMax));

      // Position integration
      b.x += b.vx * clampedDt;
      b.y += b.vy * clampedDt;
      b.z += b.vz * clampedDt;
      b.w = wrapW(b.w + b.vw * clampedDt, this.bounds.minW, this.bounds.maxW);

      // Smooth tangential tank-glass & water-surface deflection (prevents sharp 180-deg wall bounce snaps)
      if (b.x < this.bounds.minX) {
        b.x = this.bounds.minX;
        if (b.vx < 0) b.vx = Math.abs(b.vx) * 0.25;
      }
      if (b.x > this.bounds.maxX) {
        b.x = this.bounds.maxX;
        if (b.vx > 0) b.vx = -Math.abs(b.vx) * 0.25;
      }
      const bottomFloor = isMacro ? this.bounds.minY + 1.2 : this.bounds.minY + 0.5;
      if (b.y < bottomFloor) {
        b.y = bottomFloor;
        if (b.vy < 0) b.vy = Math.abs(b.vy) * 0.22;
      }
      if (b.y > this.bounds.maxY - 0.4) {
        b.y = this.bounds.maxY - 0.4;
        if (b.vy > 0) b.vy = -Math.abs(b.vy) * 0.22;
      }
      if (b.z < this.bounds.minZ) {
        b.z = this.bounds.minZ;
        if (b.vz < 0) b.vz = Math.abs(b.vz) * 0.25;
      }
      if (b.z > this.bounds.maxZ) {
        b.z = this.bounds.maxZ;
        if (b.vz > 0) b.vz = -Math.abs(b.vz) * 0.25;
      }

      // Obstacle penetration clamp: multi-pass projection ensures clean resolution across compound/adjacent obstacles
      for (let pass = 0; pass < 3; pass++) {
        let maxPenetration = 0;
        let deepestObs: Obstacle3D | null = null;
        let deepestNx = 0;
        let deepestNy = 0;
        let deepestNz = 0;
        let deepestDist = 1;

        for (let o = 0; o < this.obstacles.length; o++) {
          const obs = this.obstacles[o];
          if (obs.rx <= 0.05 || obs.ry <= 0.05 || obs.rz <= 0.05) continue;
          if (
            Math.abs(b.x - obs.x) > obs.rx ||
            Math.abs(b.y - obs.y) > obs.ry ||
            Math.abs(b.z - obs.z) > obs.rz
          ) {
            continue;
          }

          const nx = (b.x - obs.x) / obs.rx;
          const ny = (b.y - obs.y) / obs.ry;
          const nz = (b.z - obs.z) / obs.rz;
          const distSq = nx * nx + ny * ny + nz * nz;
          if (distSq < 1.0) {
            const dist = Math.sqrt(Math.max(0.0001, distSq));
            const pen = 1.0 - dist;
            if (pen > maxPenetration) {
              maxPenetration = pen;
              deepestObs = obs;
              deepestNx = nx;
              deepestNy = ny;
              deepestNz = nz;
              deepestDist = dist;
            }
          }
        }

        if (!deepestObs) break;

        const pushOut = 1.025 / deepestDist;
        b.x = deepestObs.x + deepestNx * pushOut * deepestObs.rx;
        b.y = deepestObs.y + deepestNy * pushOut * deepestObs.ry;
        b.z = deepestObs.z + deepestNz * pushOut * deepestObs.rz;

        // Eliminate and deflect velocity directed into rock interior
        const gx = deepestNx / deepestObs.rx;
        const gy = deepestNy / deepestObs.ry;
        const gz = deepestNz / deepestObs.rz;
        const gLen = Math.sqrt(gx * gx + gy * gy + gz * gz) || 1;
        const normX = gx / gLen;
        const normY = gy / gLen;
        const normZ = gz / gLen;
        const vDotN = b.vx * normX + b.vy * normY + b.vz * normZ;
        if (vDotN < 0) {
          b.vx -= vDotN * normX * 1.25;
          b.vy -= vDotN * normY * 1.25;
          b.vz -= vDotN * normZ * 1.25;
        }
      }

      // Continuous Swim Phase + Inverted von Karman Wake Phase-Locking (Slide 49)
      if (!isMacro) {
        const strokeMultiplier = 0.42 + 0.62 * (b.burstIntensity ?? (b.isBursting ? 1.0 : 0.0));
        b.swimPhase += b.speed * cfg.tailWagFrequency * strokeMultiplier * clampedDt;
        if (b.wakeDraftFactor && b.wakeDraftFactor > 0.05) {
          b.swimPhase += Math.sin(wakeLeaderPhase - b.swimPhase) * b.wakeDraftFactor * 3.6 * clampedDt;
        }
      } else {
        b.swimPhase += b.speed * cfg.tailWagFrequency * clampedDt;
      }
      b.bioluminescence = Math.max(0.35, b.bioluminescence - clampedDt * 0.2);

      totalKinetic += b.speed;
    }

    if (visibleCount > 0) {
      const targetCenterX = sumX / visibleCount;
      const targetCenterY = sumY / visibleCount;
      const targetCenterZ = sumZ / visibleCount;

      this.schoolCenter.x += (targetCenterX - this.schoolCenter.x) * 0.08;
      this.schoolCenter.y += (targetCenterY - this.schoolCenter.y) * 0.08;
      this.schoolCenter.z += (targetCenterZ - this.schoolCenter.z) * 0.08;
      this.schoolActivity = totalKinetic / (boidCount || 1);
    }
  }

  private updateFireflies(clampedDt: number, wSpan: number, flowVector?: { x: number; y: number; z: number }) {
    const fireflyCount = this.fireflies.length;
    if (fireflyCount === 0) return;

    // 1. Mean-Field Kuramoto Synchronization (O(N) global coupling)
    let sumCos = 0;
    let sumSin = 0;
    for (let i = 0; i < fireflyCount; i++) {
      sumCos += Math.cos(this.fireflies[i].flashPhase);
      sumSin += Math.sin(this.fireflies[i].flashPhase);
    }
    const meanCos = sumCos / fireflyCount;
    const meanSin = sumSin / fireflyCount;
    const orderR = Math.min(1.0, Math.sqrt(meanCos * meanCos + meanSin * meanSin));
    const meanPhase = Math.atan2(meanSin, meanCos);
    this.kuramotoSync = orderR;
    const K = this.kuramotoEnabled ? this.kuramotoCoupling : 0;
    const gammaW = this.temporalWeight;
    const nowSec = this.simulationTime;
    this.chronoLensStats.revealedFireflies = 0;

    const ffSample = this.projectionSampleTmp;
    for (let i = 0; i < fireflyCount; i++) {
      const fb = this.fireflies[i];

      // 4D temporal distance (locally warped inside active Chrono-Lens)
      const lensBlend = this.getChronoLensBlend(fb.x, fb.y, fb.z);
      const localFireflyTimeW = this.evaluateLocalTimeW(fb.x, fb.y, fb.z, wSpan);
      evaluateSliceProjection(
        fb.w,
        localFireflyTimeW,
        this.projectionConfig,
        this.showTemporalEchoes,
        0.05,
        wSpan,
        ffSample
      );
      const dw = ffSample.dwPrimary;
      fb.temporalAlpha = ffSample.alpha;
      fb.projectionBand = ffSample.band;
      fb.projectionCue = ffSample.visualCue;

      let lensFlashBoost = 0;
      if (lensBlend > 0.15 && dw < this.temporalWindow) {
        const dwNow = toroidalDistanceW(fb.w, this.currentTimeW, wSpan);
        if (dwNow >= this.temporalWindow * 0.85) {
          fb.temporalAlpha = Math.max(fb.temporalAlpha, 0.92 * lensBlend);
          lensFlashBoost = 0.72 * lensBlend;
          this.chronoLensStats.revealedFireflies++;
        }
      }

      // Advance Kuramoto phase with travelling spatial "Milky Sea" wave modulation
      if (K > 0) {
        const spatialWaveOffset = Math.sin(fb.x * 0.28 + fb.z * 0.22 - nowSec * 1.25) * 0.85;
        const phaseCouplingDelta = K * orderR * Math.sin(meanPhase + spatialWaveOffset - fb.flashPhase);
        fb.flashPhase += (fb.naturalFrequency + phaseCouplingDelta) * clampedDt;
      } else {
        fb.flashPhase += fb.naturalFrequency * clampedDt;
      }
      if (fb.flashPhase > Math.PI * 2) {
        fb.flashPhase -= Math.PI * 2;
      } else if (fb.flashPhase < 0) {
        fb.flashPhase += Math.PI * 2;
      }

      // Flash pulse profile: sharp photophore flare at phase peak scaled by active biome
      const sinPhase = Math.max(0.0, Math.sin(fb.flashPhase));
      fb.flashIntensity = Math.min(1.45, Math.max(0.06 + lensFlashBoost, Math.pow(sinPhase, 12.0) * this.biomeFireflyMultiplier + lensFlashBoost));

      // Forces on micro-firefly
      let ax = 0, ay = 0, az = 0;

      // 1. Hydrodynamic Wake Dispersal (macro giants + local spatial cell fish, 4D-gated)
      for (let m = 0; m < this.macroBoidsCache.length; m++) {
        const macro = this.macroBoidsCache[m];
        const fdx = fb.x - macro.x;
        const fdy = fb.y - macro.y;
        const fdz = fb.z - macro.z;
        const fDistSq = fdx * fdx + fdy * fdy + fdz * fdz;
        const fdw = toroidalDistanceW(fb.w, macro.w, wSpan);
        const fDistSq4D = fDistSq + gammaW * fdw * fdw;
        const wakeRadius = 4.2;
        if (fDistSq4D < wakeRadius * wakeRadius && fDistSq > 0.001) {
          const fDist = Math.sqrt(fDistSq);
          const pushForce = (1.0 - fDist / wakeRadius) * 8.5;
          ax += (fdx / fDist) * pushForce;
          ay += (fdy / fDist) * pushForce;
          az += (fdz / fDist) * pushForce;
          fb.flashIntensity = Math.min(1.0, fb.flashIntensity + 0.4);
        }
      }

      const fcx = Math.max(0, Math.min(this.colsX - 1, Math.floor((fb.x - this.bounds.minX) * this.invCellSize)));
      const fcy = Math.max(0, Math.min(this.colsY - 1, Math.floor((fb.y - this.bounds.minY) * this.invCellSize)));
      const fcz = Math.max(0, Math.min(this.colsZ - 1, Math.floor((fb.z - this.bounds.minZ) * this.invCellSize)));
      const fCell = this.fishGrid[(fcx * this.colsY + fcy) * this.colsZ + fcz];
      if (fCell) {
        const fCellLen = fCell.length;
        for (let k = 0; k < fCellLen; k++) {
          const fish = this.boids[fCell[k]];
          if (fish.regime === 'macro_pelagic') continue; // already checked above
          const fdx = fb.x - fish.x;
          const fdy = fb.y - fish.y;
          const fdz = fb.z - fish.z;
          const fDistSq = fdx * fdx + fdy * fdy + fdz * fdz;
          const fdw = toroidalDistanceW(fb.w, fish.w, wSpan);
          const fDistSq4D = fDistSq + gammaW * fdw * fdw;
          const wakeRadius = 2.0;
          if (fDistSq4D < wakeRadius * wakeRadius && fDistSq > 0.001) {
            const fDist = Math.sqrt(fDistSq);
            const pushForce = (1.0 - fDist / wakeRadius) * 4.5;
            ax += (fdx / fDist) * pushForce;
            ay += (fdy / fDist) * pushForce;
            az += (fdz / fDist) * pushForce;
            fb.flashIntensity = Math.min(1.0, fb.flashIntensity + 0.3);
          }
        }
      }

      // Gravity separates passive sinking plankton from active depth-keeping guilds.
      const planktonRelativeDensity = fb.planktonGuild === 'depth_keeping' ? 0.985 : 1.16;
      ay += this.gravityField.netVerticalAcceleration(planktonRelativeDensity);

      // 2. Brownian Thermal Flutter
      ax += (this.random.next() - 0.5) * 1.2;
      ay += (this.random.next() - 0.5) * 0.9;
      az += (this.random.next() - 0.5) * 1.2;

      // 3. Mode-1 Internal Wave Advection, Depth-Keeping vs Passive Guild Bifurcation & Box 2 Exposure (Garwood et al. 2020)
      const iw = this.internalWaveField.evaluateAt(fb.x, fb.y, fb.z, this.waveElapsedTime, this.iwSample);
      fb.exposedIrradiance = iw.irradiance;
      fb.exposedTempDelta = iw.temperatureAnomaly;
      const propSpeed =
        iw.vx * this.internalWaveField.propDirX + iw.vz * this.internalWaveField.propDirZ;
      fb.stokesDriftAccumX = (fb.stokesDriftAccumX ?? 0) + propSpeed * clampedDt;

      // Both passive and depth-keeping plankton experience horizontal internal-wave currents (Eq. 2)
      ax += iw.vx * 3.2;
      az += iw.vz * 3.2;
      if (flowVector) {
        ax += flowVector.x * 1.1;
        az += flowVector.z * 1.1;
      }

      if (fb.planktonGuild === 'depth_keeping') {
        // Strong vertically swimming larvae/copepods oppose internal-wave w_iw to stay at targetDepthY (Fig. 1)
        const targetY = fb.targetDepthY ?? fb.y;
        ay += (targetY - fb.y) * 2.8 - fb.vy * 0.75;
        // Accumulate subtle photophore shimmer inside concentrated wave troughs (surface slick prey bands)
        if (iw.troughConcentration > 0.62) {
          fb.flashIntensity = Math.min(1.45, fb.flashIntensity + (iw.troughConcentration - 0.62) * 0.45);
        }
      } else {
        // Passive phytoplankton are moved both horizontally & vertically by internal wave currents (Eqs. 1 & 2)
        ay += iw.vy * 3.2 + Math.sin(fb.x * 0.35 + nowSec) * 0.16;
        if (flowVector) {
          ay += flowVector.y * 1.0;
        }
      }

      // 4. Phototaxis (Swirling halo attraction toward Desk Lamp beam when ON; free reef dispersion when OFF)
      const ldx = this.lightTarget.x - fb.x;
      const ldy = this.lightTarget.y - fb.y;
      const ldz = this.lightTarget.z - fb.z;
      const lDist = Math.sqrt(ldx * ldx + ldy * ldy + ldz * ldz) || 1;
      if (this.deskLampState.active) {
        const pull = lDist > 1.8 ? 0.36 * this.lightTarget.intensity : 0.04;
        ax += (ldx / lDist) * pull - (ldz / lDist) * 0.26;
        if (fb.planktonGuild !== 'depth_keeping') {
          ay += (ldy / lDist) * (pull * 0.85);
        }
        az += (ldz / lDist) * pull + (ldx / lDist) * 0.26;
        if (lDist < 4.5) {
          fb.flashIntensity = Math.min(1.45, fb.flashIntensity + (1.0 - lDist / 4.5) * 0.18);
        }
      } else {
        ax += (ldx / lDist) * 0.08 * this.lightTarget.intensity;
        if (fb.planktonGuild !== 'depth_keeping') {
          ay += (ldy / lDist) * 0.08 * this.lightTarget.intensity;
        }
        az += (ldz / lDist) * 0.08 * this.lightTarget.intensity;
      }

      // 5. Water Stir Disturbance
      if (this.disturbance) {
        const ddx = fb.x - this.disturbance.x;
        const ddy = fb.y - this.disturbance.y;
        const ddz = fb.z - this.disturbance.z;
        const dDistSq = ddx * ddx + ddy * ddy + ddz * ddz;
        if (dDistSq < 16.0 && dDistSq > 0.01) {
          const ddist = Math.sqrt(dDistSq);
          const force = (1.0 - ddist / 4.0) * this.disturbance.strength * 7.0;
          ax += (ddx / ddist) * force;
          ay += (ddy / ddist) * force;
          az += (ddz / ddist) * force;
        }
      }

      // 6. Painted fluid vortices
      for (let vp = 0; vp < this.fluidVortices.length; vp++) {
        const vor = this.fluidVortices[vp];
        if (vor.age >= vor.maxAge) continue;
        const vdx = fb.x - vor.x;
        const vdy = fb.y - vor.y;
        const vdz = fb.z - vor.z;
        const r2 = vor.radius * vor.radius;
        const d2 = vdx * vdx + vdy * vdy + vdz * vdz;
        if (d2 < r2 && d2 > 0.02) {
          const decay = 1.0 - vor.age / vor.maxAge;
          const falloff = (1.0 - d2 / r2) * decay * vor.strength * 2.2;
          ax += (vor.vx - vdy * 0.85) * falloff;
          ay += (vor.vy + vdx * 0.85) * falloff;
          az += (vor.vz + (vdx - vdy) * 0.35) * falloff;
          fb.flashIntensity = Math.min(1.45, fb.flashIntensity + 0.35 * decay);
        }
      }

      // Velocity integration with micro-fluidic viscous exponential damping & bounded speeds
      if (!Number.isFinite(fb.vx) || !Number.isFinite(fb.vy) || !Number.isFinite(fb.vz)) {
        fb.vx = 0; fb.vy = 0; fb.vz = 0;
      }
      if (!Number.isFinite(fb.vw)) fb.vw = 0;
      const safeAx = Number.isFinite(ax) ? Math.max(-80, Math.min(80, ax)) : 0;
      const safeAy = Number.isFinite(ay) ? Math.max(-80, Math.min(80, ay)) : 0;
      const safeAz = Number.isFinite(az) ? Math.max(-80, Math.min(80, az)) : 0;
      const fDrag = Math.pow(0.92, clampedDt * 60);
      fb.vx = (fb.vx + safeAx * clampedDt) * fDrag;
      fb.vy = (fb.vy + safeAy * clampedDt) * fDrag;
      fb.vz = (fb.vz + safeAz * clampedDt) * fDrag;
      const fSpeed = Math.hypot(fb.vx, fb.vy, fb.vz);
      if (fSpeed > 15.0) {
        const fScale = 15.0 / fSpeed;
        fb.vx *= fScale;
        fb.vy *= fScale;
        fb.vz *= fScale;
      }
      fb.vw = Math.max(
        -25.0,
        Math.min(25.0, (fb.vw + (this.random.next() - 0.5) * 0.3 * clampedDt) * Math.exp(-2.45 * clampedDt))
      );

      // Position update
      fb.x += fb.vx * clampedDt;
      fb.y += fb.vy * clampedDt;
      fb.z += fb.vz * clampedDt;
      fb.w += fb.vw * clampedDt;

      // Boundaries soft bounce
      if (fb.x < this.bounds.minX + 0.5) { fb.x = this.bounds.minX + 0.5; fb.vx = Math.abs(fb.vx); }
      if (fb.x > this.bounds.maxX - 0.5) { fb.x = this.bounds.maxX - 0.5; fb.vx = -Math.abs(fb.vx); }
      if (fb.y < this.bounds.minY + 0.4) { fb.y = this.bounds.minY + 0.4; fb.vy = Math.abs(fb.vy); }
      if (fb.y > this.bounds.maxY - 0.5) { fb.y = this.bounds.maxY - 0.5; fb.vy = -Math.abs(fb.vy); }
      if (fb.z < this.bounds.minZ + 0.5) { fb.z = this.bounds.minZ + 0.5; fb.vz = Math.abs(fb.vz); }
      if (fb.z > this.bounds.maxZ - 0.5) { fb.z = this.bounds.maxZ - 0.5; fb.vz = -Math.abs(fb.vz); }

      // Obstacle penetration clamp for plankton
      for (let o = 0; o < this.obstacles.length; o++) {
        const obs = this.obstacles[o];
        const nx = (fb.x - obs.x) / obs.rx;
        const ny = (fb.y - obs.y) / obs.ry;
        const nz = (fb.z - obs.z) / obs.rz;
        const distSq = nx * nx + ny * ny + nz * nz;
        if (distSq < 1.0 && distSq > 0.0001) {
          const dist = Math.sqrt(distSq);
          const pushOut = 1.02 / dist;
          fb.x = obs.x + nx * pushOut * obs.rx;
          fb.y = obs.y + ny * pushOut * obs.ry;
          fb.z = obs.z + nz * pushOut * obs.rz;
        }
      }

      fb.w = wrapW(fb.w, this.bounds.minW, this.bounds.maxW);
    }

    // Compute Kuramoto Order Parameter: r = |(1/N) * sum(e^(i*theta_j))|
    this.kuramotoSync = Math.sqrt(sumCos * sumCos + sumSin * sumSin) / fireflyCount;
  }
}
