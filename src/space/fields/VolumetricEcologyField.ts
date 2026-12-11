/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { DEFAULT_TANK_OBSTACLES, Obstacle3D } from '../../simulation/boids4D';
import { CurrentField, NutrientField } from '../../landscape/dynamicFields';
import { Landscape4DField } from '../../landscape/Landscape4DField';
import { Boid4D, ChronoLensState, FluidVortex, FoodPellet } from '../../types';
import { BotanicalPlant } from '../../simulation/plantLifecycle';
import { BiomeSample, createEmptyBiomeSample, sampleBiomeAt } from '../../biome/BiomeField4D';
import {
  InternalWaveField,
  InternalWaveSample,
  InternalWaveHorizontalSample,
  InternalWaveVerticalSample,
  createEmptyInternalWaveSample,
} from './InternalWaveField';

export interface VolumetricVentSource {
  x: number;
  y: number;
  z: number;
  intensity: number;
  heat: number;
  updraftVy: number;
  plumeRadius: number;
  kind: 'black_smoker' | 'white_smoker';
}

export interface VolumetricStepInput {
  dt: number;
  timeW: number;
  elapsedTime: number;
  globalFlow?: { x: number; y: number; z: number };
  turbidity?: number;
  abyssalGlow?: number;
  circadianNight?: number;
  lightIntensity?: number;
  deskLampEnabled?: boolean;
  schoolCenter?: { x: number; y: number; z: number };
  schoolActivity?: number;
  boids?: readonly Boid4D[];
  foodPellets?: readonly FoodPellet[];
  plants?: readonly BotanicalPlant[];
  biome?: BiomeSample;
  landscapeField?: Landscape4DField;
  vents?: readonly VolumetricVentSource[];
  vortices?: readonly FluidVortex[];
  chronoLens?: Readonly<ChronoLensState>;
  weatherShearBoost?: number;
  weatherBiolumBoost?: number;
  weatherBloomBoost?: number;
  internalWaveField?: InternalWaveField;
}

export interface ErosionCrestSample {
  x: number;
  y: number;
  z: number;
  flowX: number;
  flowZ: number;
  shear: number;
}

export interface VolumetricDiagnostics {
  meanBloom: number;
  meanSilt: number;
  meanBiolum: number;
  maxShear: number;
  erosionRms: number;
  activeObstacleVoxels: number;
}

export type VolumetricChannelId =
  | 'bloom'
  | 'silt'
  | 'biolum'
  | 'clarity'
  | 'shearStress'
  | 'erosionHeight'
  | 'columnNutrient';

export interface VolumetricChannelStats {
  channel: VolumetricChannelId;
  plane: 'xy' | 'xz';
  min: number;
  max: number;
  mean: number;
  stdDev: number;
  surfaceMean: number;
  benthicMean: number;
  activeCount: number;
}

export interface VolumetricFieldSlice2D {
  channel: VolumetricChannelId;
  plane: 'xy' | 'xz';
  width: number;
  height: number;
  zIndex: number;
  zWorld: number;
  min: number;
  max: number;
  values: Float32Array;
}

export const VOL_TANK_MIN_X = -14.1;
export const VOL_TANK_MAX_X = 14.1;
export const VOL_TANK_MIN_Y = -6.78;
export const VOL_TANK_MAX_Y = 6.78;
export const VOL_TANK_MIN_Z = -6.1;
export const VOL_TANK_MAX_Z = 6.1;

/**
 * Authoritative 3D Bio-Geomorphological Volumetric Ecology Field.
 *
 * Simulates on a fixed 28 x 14 x 12 voxel grid strictly bounded inside the glass aquarium:
 * 1. Obstacle-aware semi-Lagrangian fluid advection around rocks & brain corals
 * 2. Underwater phytoplankton & algae bloom reaction-diffusion (light x nutrients, self-shading, grazing)
 * 3. Shields-parameter hydraulic sand erosion, benthic silt resuspension & Stokes settling
 * 4. Shear-activated & abyssal bioluminescent plankton wakes
 * 5. Vertical Beer-Lambert optical column shadow integration for benthic floor caustics
 *
 * Pure TypeScript with zero WebGL dependencies & zero per-frame heap allocations.
 */
export class VolumetricEcologyField {
  public readonly nx = 28;
  public readonly ny = 14;
  public readonly nz = 12;
  public readonly totalVoxels: number;
  public readonly totalColumns: number;
  /** Monotonic version incremented after each completed field step. */
  public revision: number = 0;

  public readonly minX = VOL_TANK_MIN_X;
  public readonly maxX = VOL_TANK_MAX_X;
  public readonly minY = VOL_TANK_MIN_Y;
  public readonly maxY = VOL_TANK_MAX_Y;
  public readonly minZ = VOL_TANK_MIN_Z;
  public readonly maxZ = VOL_TANK_MAX_Z;
  public readonly dx: number;
  public readonly dy: number;
  public readonly dz: number;

  // Double-buffered 3D ecological scalar fields [0..1]
  public bloom: Float32Array;
  public silt: Float32Array;
  public biolum: Float32Array;
  public clarity: Float32Array;

  private nextBloom: Float32Array;
  private nextSilt: Float32Array;
  private nextBiolum: Float32Array;

  // Precomputed static obstacle mask & outward deflection normal field
  public readonly obstacleMask: Uint8Array;
  private readonly obstacleNormalX: Float32Array;
  private readonly obstacleNormalY: Float32Array;
  private readonly obstacleNormalZ: Float32Array;
  private readonly obstacleVoxelCount: number;

  // 2D Benthic geomorphology & vertical optical-depth shadow columns (nx * nz)
  public readonly bloomOpticalDepth: Float32Array;
  public readonly siltOpticalDepth: Float32Array;
  public readonly shearStress: Float32Array;
  public readonly erosionHeight: Float32Array;
  private readonly nextErosionHeight: Float32Array;
  private readonly bedFlowX: Float32Array;
  private readonly bedFlowZ: Float32Array;

  // Pre-allocated GPU packing buffers (RGBA8)
  public readonly volumeBytes: Uint8Array;
  public readonly columnBytes: Uint8Array;

  // Cached per-column surface nutrients, slope & ambient current to avoid redundant field queries
  private readonly columnNutrientCache: Float32Array;
  private readonly columnSlopeCache: Float32Array;
  private readonly columnBedElevationCache: Float32Array;
  private readonly cachedStaticCurrX: Float32Array;
  private readonly cachedStaticCurrY: Float32Array;
  private readonly cachedStaticCurrZ: Float32Array;
  // Exact double-precision trigonometric/attenuation invariants reused by the voxel pass.
  private readonly depthAttenuation: Float64Array = new Float64Array(this.ny);
  private readonly verticalWaveSin: Float64Array = new Float64Array(this.ny);
  private readonly columnWaveCos: Float64Array = new Float64Array(this.nx * this.nz);
  private readonly columnMilkyWave: Float64Array = new Float64Array(this.nx * this.nz);
  private lastCachedFieldW: number = -999999;
  private lastLandscapeField: Landscape4DField | undefined = undefined;
  private hasCachedStaticField: boolean = false;

  private readonly chronoLensBiomeCache: BiomeSample = createEmptyBiomeSample();
  private readonly defaultInternalWaveField: InternalWaveField = new InternalWaveField();
  private readonly iwSample: InternalWaveSample = createEmptyInternalWaveSample();
  private readonly iwHorizontalSamples: InternalWaveHorizontalSample[] = Array.from(
    { length: this.nx * this.nz },
    () => ({
      phase: 0,
      etaNorm: 0,
      dEtaDxNorm: 0,
      d2EtaDx2Norm: 0,
      troughConcentration: 0.5,
    })
  );
  private readonly iwVerticalSamples: InternalWaveVerticalSample[] = Array.from(
    { length: this.ny },
    () => ({ phi: 0, dPhiDy: 0 })
  );
  private readonly iwBedVerticalSample: InternalWaveVerticalSample = { phi: 0, dPhiDy: 0 };

  // Pre-allocated fluid vortex pool for interactive current painting (zero GC)
  private readonly vortexPool: FluidVortex[] = Array.from({ length: 6 }, () => ({
    x: 0,
    y: 0,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    radius: 3.5,
    strength: 0,
    age: 99,
    maxAge: 2.6,
  }));

  constructor(obstacles: readonly Obstacle3D[] = DEFAULT_TANK_OBSTACLES) {
    this.totalVoxels = this.nx * this.ny * this.nz;
    this.totalColumns = this.nx * this.nz;

    this.dx = (this.maxX - this.minX) / this.nx;
    this.dy = (this.maxY - this.minY) / this.ny;
    this.dz = (this.maxZ - this.minZ) / this.nz;

    this.bloom = new Float32Array(this.totalVoxels);
    this.silt = new Float32Array(this.totalVoxels);
    this.biolum = new Float32Array(this.totalVoxels);
    this.clarity = new Float32Array(this.totalVoxels);

    this.nextBloom = new Float32Array(this.totalVoxels);
    this.nextSilt = new Float32Array(this.totalVoxels);
    this.nextBiolum = new Float32Array(this.totalVoxels);

    this.obstacleMask = new Uint8Array(this.totalVoxels);
    this.obstacleNormalX = new Float32Array(this.totalVoxels);
    this.obstacleNormalY = new Float32Array(this.totalVoxels);
    this.obstacleNormalZ = new Float32Array(this.totalVoxels);

    this.bloomOpticalDepth = new Float32Array(this.totalColumns);
    this.siltOpticalDepth = new Float32Array(this.totalColumns);
    this.shearStress = new Float32Array(this.totalColumns);
    this.erosionHeight = new Float32Array(this.totalColumns);
    this.nextErosionHeight = new Float32Array(this.totalColumns);
    this.bedFlowX = new Float32Array(this.totalColumns);
    this.bedFlowZ = new Float32Array(this.totalColumns);

    this.columnNutrientCache = new Float32Array(this.totalColumns);
    this.columnSlopeCache = new Float32Array(this.totalColumns);
    this.columnBedElevationCache = new Float32Array(this.totalColumns);
    this.cachedStaticCurrX = new Float32Array(this.totalColumns);
    this.cachedStaticCurrY = new Float32Array(this.totalColumns);
    this.cachedStaticCurrZ = new Float32Array(this.totalColumns);

    this.volumeBytes = new Uint8Array(this.totalVoxels * 4);
    this.columnBytes = new Uint8Array(this.totalColumns * 4);

    this.obstacleVoxelCount = this.precomputeObstacles(obstacles);
    this.seedInitialEcology();
    this.packTextures();
  }

  private voxelIndex(ix: number, iy: number, iz: number): number {
    return (iz * this.ny + iy) * this.nx + ix;
  }

  private columnIndex(ix: number, iz: number): number {
    return iz * this.nx + ix;
  }

  private precomputeObstacles(obstacles: readonly Obstacle3D[]): number {
    let solidCount = 0;
    for (let iz = 0; iz < this.nz; iz++) {
      const wz = this.minZ + (iz + 0.5) * this.dz;
      for (let iy = 0; iy < this.ny; iy++) {
        const wy = this.minY + (iy + 0.5) * this.dy;
        for (let ix = 0; ix < this.nx; ix++) {
          const wx = this.minX + (ix + 0.5) * this.dx;
          const idx = this.voxelIndex(ix, iy, iz);

          let minD2 = 999.0;
          let gx = 0;
          let gy = 0;
          let gz = 0;

          for (let o = 0; o < obstacles.length; o++) {
            const obs = obstacles[o];
            const rx = Math.max(0.6, obs.rx * 0.52);
            const ry = Math.max(0.6, obs.ry * 0.52);
            const rz = Math.max(0.6, obs.rz * 0.52);

            const dx = (wx - obs.x) / rx;
            const dy = (wy - obs.y) / ry;
            const dz = (wz - obs.z) / rz;
            const d2 = dx * dx + dy * dy + dz * dz;
            if (d2 < minD2) {
              minD2 = d2;
              const len = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1.0;
              gx = dx / len;
              gy = dy / len;
              gz = dz / len;
            }
          }

          if (minD2 <= 0.72) {
            this.obstacleMask[idx] = 1;
            solidCount++;
          }
          if (minD2 < 1.55) {
            this.obstacleNormalX[idx] = gx;
            this.obstacleNormalY[idx] = gy;
            this.obstacleNormalZ[idx] = gz;
          }
        }
      }
    }
    return solidCount;
  }

  private seedInitialEcology(): void {
    for (let iz = 0; iz < this.nz; iz++) {
      const wz = this.minZ + (iz + 0.5) * this.dz;
      for (let iy = 0; iy < this.ny; iy++) {
        const wy = this.minY + (iy + 0.5) * this.dy;
        const yNorm = iy / Math.max(1, this.ny - 1);
        for (let ix = 0; ix < this.nx; ix++) {
          const wx = this.minX + (ix + 0.5) * this.dx;
          const idx = this.voxelIndex(ix, iy, iz);
          if (this.obstacleMask[idx] === 1) {
            this.bloom[idx] = 0;
            this.silt[idx] = 0;
            this.biolum[idx] = 0;
            this.clarity[idx] = 1;
            continue;
          }

          // Subtle natural background plankton stratified slightly near upper sunlit canopy
          const patch =
            0.5 +
            0.5 *
              Math.sin(wx * 0.28 + wz * 0.35) *
              Math.cos(wx * 0.16 - wz * 0.24);
          this.bloom[idx] = Math.max(0.02, (0.04 + 0.11 * yNorm) * patch);
          // Very faint benthic boundary-layer haze near sandbed
          this.silt[idx] = iy <= 2 ? (0.06 * (3 - iy)) / 3 : 0.01;
          this.biolum[idx] = 0.03 * patch;
          this.clarity[idx] = Math.max(0.15, 1.0 - this.bloom[idx] * 0.6 - this.silt[idx] * 0.6);
        }
      }
    }
  }

  /**
   * Injects a biological or sediment impulse at world coordinates (x, y, z).
   */
  public injectImpulse(
    channel: 'bloom' | 'silt' | 'biolum',
    x: number,
    y: number,
    z: number,
    radius: number,
    amount: number
  ): void {
    const r2 = Math.max(0.5, radius * radius);
    const target =
      channel === 'bloom' ? this.bloom : channel === 'silt' ? this.silt : this.biolum;

    for (let iz = 0; iz < this.nz; iz++) {
      const wz = this.minZ + (iz + 0.5) * this.dz;
      const dz = wz - z;
      if (dz * dz > r2) continue;
      for (let iy = 0; iy < this.ny; iy++) {
        const wy = this.minY + (iy + 0.5) * this.dy;
        const dy = wy - y;
        if (dy * dy + dz * dz > r2) continue;
        for (let ix = 0; ix < this.nx; ix++) {
          const wx = this.minX + (ix + 0.5) * this.dx;
          const dx = wx - x;
          const dist2 = dx * dx + dy * dy + dz * dz;
          if (dist2 > r2) continue;
          const idx = this.voxelIndex(ix, iy, iz);
          if (this.obstacleMask[idx] === 1) continue;
          const falloff = Math.exp(-dist2 / (r2 * 0.42));
          target[idx] = Math.min(1.0, Math.max(0.0, target[idx] + amount * falloff));
        }
      }
    }
  }

  /**
   * Injects a persistent fluid current vortex (e.g. from dragging water currents across the glass).
   */
  public injectVortex(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    radius: number = 3.8,
    strength: number = 1.6,
    maxAge: number = 2.6
  ): void {
    let targetIdx = 0;
    let oldestAgeRatio = -1;
    for (let i = 0; i < this.vortexPool.length; i++) {
      const v = this.vortexPool[i];
      if (v.age >= v.maxAge) {
        targetIdx = i;
        break;
      }
      const ratio = v.age / Math.max(0.1, v.maxAge);
      if (ratio > oldestAgeRatio) {
        oldestAgeRatio = ratio;
        targetIdx = i;
      }
    }
    const slot = this.vortexPool[targetIdx];
    slot.x = x;
    slot.y = y;
    slot.z = z;
    slot.vx = vx;
    slot.vy = vy;
    slot.vz = vz;
    slot.radius = Math.max(1.2, radius);
    slot.strength = strength;
    slot.age = 0;
    slot.maxAge = Math.max(0.4, maxAge);
  }

  /**
   * Steps the coupled bio-geomorphological volumetric simulation forward by dt seconds.
   */
  public step(input: VolumetricStepInput): void {
    if (!Number.isFinite(input.dt) || input.dt <= 0) return;
    const dt = Math.min(0.1, input.dt);

    const w = Number.isFinite(input.timeW) ? input.timeW : 0;
    const elapsedTime = Number.isFinite(input.elapsedTime) ? input.elapsedTime : 0;
    const gFlowX = Number.isFinite(input.globalFlow?.x) ? Math.max(-5, Math.min(5, input.globalFlow!.x)) : 0.08;
    const gFlowY = Number.isFinite(input.globalFlow?.y) ? Math.max(-5, Math.min(5, input.globalFlow!.y)) : 0.0;
    const gFlowZ = Number.isFinite(input.globalFlow?.z) ? Math.max(-5, Math.min(5, input.globalFlow!.z)) : 0.0;
    const rawTurb = input.biome?.turbidity ?? input.turbidity ?? 0.1;
    const biomeTurb = Number.isFinite(rawTurb) ? Math.max(0, Math.min(1, rawTurb)) : 0.1;
    const rawGlow = input.biome?.abyssalGlow ?? input.abyssalGlow ?? 0.15;
    const abyssalGlow = Number.isFinite(rawGlow) ? Math.max(0, Math.min(1, rawGlow)) : 0.15;
    const rawNight = input.circadianNight ?? 0.1;
    const circadianNight = Number.isFinite(rawNight) ? Math.max(0, Math.min(1, rawNight)) : 0.1;
    const rawLight = input.lightIntensity ?? 1.0;
    const lightIntensity = Number.isFinite(rawLight) ? Math.max(0, Math.min(2.0, rawLight)) : 1.0;
    const deskLampOn = input.deskLampEnabled ?? true;
    const schoolX = Number.isFinite(input.schoolCenter?.x) ? input.schoolCenter!.x : 0;
    const schoolY = Number.isFinite(input.schoolCenter?.y) ? input.schoolCenter!.y : 0;
    const schoolZ = Number.isFinite(input.schoolCenter?.z) ? input.schoolCenter!.z : 0;
    const rawAct = input.schoolActivity ?? 0.35;
    const schoolAct = Number.isFinite(rawAct) ? Math.max(0, Math.min(2.0, rawAct)) : 0.35;

    // Advance internal vortex pool & excite bioluminescence / silt near active vortices
    for (let i = 0; i < this.vortexPool.length; i++) {
      const v = this.vortexPool[i];
      if (v.age < v.maxAge) {
        v.age += dt;
        const fade = Math.max(0, 1.0 - v.age / v.maxAge);
        if (fade > 0.1) {
          this.injectImpulse('biolum', v.x, v.y, v.z, v.radius * 0.72, dt * 0.42 * fade * v.strength);
        }
      }
    }
    if (input.vortices) {
      for (let i = 0; i < input.vortices.length; i++) {
        const v = input.vortices[i];
        if (v.age < v.maxAge) {
          const fade = Math.max(0, 1.0 - v.age / v.maxAge);
          if (fade > 0.15) {
            this.injectImpulse('biolum', v.x, v.y, v.z, v.radius * 0.65, dt * 0.36 * fade * v.strength);
          }
        }
      }
    }

    // Chrono-Lens localized volumetric time-portal glow (previews target biome planktons/blooms inside beam)
    if (input.chronoLens && input.chronoLens.active) {
      const targetBiome = sampleBiomeAt(w + input.chronoLens.offsetW, this.chronoLensBiomeCache);
      const lensR = Math.max(1.5, input.chronoLens.radius * 0.78);
      const biolumBoost = (0.14 + targetBiome.abyssalGlow * 0.45) * dt;
      const bloomBoost = (0.08 + (1.0 - targetBiome.abyssalGlow) * 0.18) * dt;
      this.injectImpulse('biolum', input.chronoLens.x, input.chronoLens.y, 0, lensR, biolumBoost);
      this.injectImpulse('bloom', input.chronoLens.x, input.chronoLens.y, 0, lensR, bloomBoost);
    }

    // -------------------------------------------------------------------------
    // 1. Evaluate 2D Benthic Bed Conditions: Nutrients, Dune Slope, Shear Stress
    // -------------------------------------------------------------------------
    const needFieldRefresh =
      !this.hasCachedStaticField ||
      input.landscapeField !== this.lastLandscapeField ||
      Math.abs(w - this.lastCachedFieldW) >= 0.04;

    const iwField = input.internalWaveField ?? this.defaultInternalWaveField;
    const wPhase = w * ((Math.PI * 2.0) / 100.0);
    // The Mode-1 vertical eigenfunction depends only on depth. Prepare the
    // regular voxel-centre profile once, rather than evaluating sin/cos in
    // every voxel sample. The benthic sampling depth is prepared separately.
    for (let iy = 0; iy < this.ny; iy++) {
      const wy = this.minY + (iy + 0.5) * this.dy;
      iwField.prepareVertical(wy, this.iwVerticalSamples[iy]);
    }
    iwField.prepareVertical(-6.35, this.iwBedVerticalSample);
    const weatherShear = input.weatherShearBoost ?? 0.0;

    for (let iz = 0; iz < this.nz; iz++) {
      const wz = this.minZ + (iz + 0.5) * this.dz;
      for (let ix = 0; ix < this.nx; ix++) {
        const wx = this.minX + (ix + 0.5) * this.dx;
        const cIdx = this.columnIndex(ix, iz);

        let bedElev: number;
        let slopeMag: number;
        let currX: number;
        let currZ: number;

        if (needFieldRefresh) {
          if (input.landscapeField) {
            bedElev = input.landscapeField.evaluateHeight(wx, wz, w);
            const grad = input.landscapeField.evaluateGradient(wx, wz, w);
            slopeMag = Math.sqrt(grad.dx * grad.dx + grad.dz * grad.dz);
          } else {
            bedElev = -6.8 + Math.sin(wx * 0.25 + wPhase) * 0.32 + Math.cos(wz * 0.4) * 0.22;
            slopeMag = Math.abs(Math.cos(wx * 0.25 + wPhase) * 0.08);
          }

          const curr = CurrentField.sample(wx, wz, w);
          currX = curr.vector.x;
          currZ = curr.vector.z;
          this.cachedStaticCurrX[cIdx] = currX;
          this.cachedStaticCurrY[cIdx] = curr.vector.y;
          this.cachedStaticCurrZ[cIdx] = currZ;
          this.columnSlopeCache[cIdx] = slopeMag;
          this.columnBedElevationCache[cIdx] = bedElev;
          this.columnNutrientCache[cIdx] = NutrientField.sample(wx, wz, w, bedElev);
        } else {
          bedElev = this.columnBedElevationCache[cIdx];
          slopeMag = this.columnSlopeCache[cIdx];
          currX = this.cachedStaticCurrX[cIdx];
          currZ = this.cachedStaticCurrZ[cIdx];
        }

        const iwHorizontal = iwField.prepareHorizontal(wx, wz, elapsedTime, this.iwHorizontalSamples[cIdx]);
        const iwBed = iwField.evaluateAt(wx, -6.35, wz, elapsedTime, this.iwSample, false, iwHorizontal, this.iwBedVerticalSample);
        const vx = currX * 0.55 + gFlowX * 1.4 + iwBed.vx * 0.45;
        const vz = currZ * 0.55 + gFlowZ * 1.4 + iwBed.vz * 0.45;
        const speedSq = vx * vx + vz * vz;

        // Shields hydraulic shear stress amplified over exposed sloping dune crests
        const slopeAmplify = 1.0 + Math.min(1.8, slopeMag * 2.2);
        const crestExpose = Math.max(0.75, 1.0 + (bedElev + 6.8) * 0.45);
        // Subtle vortex boost from school swimming near benthic bed
        const dSchoolBed2 = (wx - schoolX) ** 2 + (wz - schoolZ) ** 2 + (bedElev - schoolY) ** 2;
        const schoolBedStir = dSchoolBed2 < 24.0 ? (1.0 - dSchoolBed2 / 24.0) * schoolAct * 0.45 : 0.0;

        const tau = Math.min(
          1.5,
          speedSq * 0.68 * slopeAmplify * crestExpose + biomeTurb * 0.22 + schoolBedStir + weatherShear * 0.55
        );

        this.shearStress[cIdx] = this.shearStress[cIdx] * 0.85 + tau * 0.15;
        this.bedFlowX[cIdx] = vx;
        this.bedFlowZ[cIdx] = vz;
      }
    }

    if (needFieldRefresh) {
      this.lastCachedFieldW = w;
      this.lastLandscapeField = input.landscapeField;
      this.hasCachedStaticField = true;
    }

    // -------------------------------------------------------------------------
    // 2. Inject Biological & Feeding & Erosion Sources prior to Advection
    // -------------------------------------------------------------------------
    // A. Plant spores & flourishing canopies emit localized phytoplankton + bioluminescence
    if (input.plants) {
      for (let pIdx = 0; pIdx < input.plants.length; pIdx++) {
        const plant = input.plants[pIdx];
        const emit = plant.sporeEmit ?? 0;
        const presence = plant.biomePresence ?? 1.0;
        if (emit > 0.08 && presence > 0.25) {
          const py = plant.origin.y + 1.8 * (plant.growthScale || 0.7);
          this.injectImpulse('bloom', plant.origin.x, py, plant.origin.z, 2.3, emit * presence * dt * 0.42);
          this.injectImpulse('biolum', plant.origin.x, py, plant.origin.z, 2.0, emit * presence * dt * 0.35);
        }
      }
    }

    // B. Decaying food pellets enrich local dissolved nutrients -> algae bloom patch
    if (input.foodPellets) {
      for (let fIdx = 0; fIdx < input.foodPellets.length; fIdx++) {
        const pellet = input.foodPellets[fIdx];
        if (pellet.nutrition > 0) {
          this.injectImpulse('bloom', pellet.x, pellet.y, pellet.z, 1.9, dt * 0.28);
        }
      }
    }

    // C. Boid wake agitation (bioluminescent shear flash) & filter grazing on bloom
    if (input.boids) {
      const boids = input.boids;
      for (let bIdx = 0; bIdx < boids.length; bIdx++) {
        const b = boids[bIdx];
        if (b.temporalAlpha < 0.25) continue;
        const ix = this.worldToGridX(b.x);
        const iy = this.worldToGridY(b.y);
        const iz = this.worldToGridZ(b.z);
        const vIdx = this.voxelIndex(ix, iy, iz);
        if (this.obstacleMask[vIdx] === 1) continue;

        // Grazing consumption of suspended phytoplankton by passing meso-fish
        this.bloom[vIdx] = Math.max(0.0, this.bloom[vIdx] - dt * 0.08 * b.temporalAlpha);

        // High-speed burst or low-altitude tail wash excites dinoflagellates & benthic silt
        if (b.isBursting || b.speed > 4.0) {
          this.biolum[vIdx] = Math.min(1.0, this.biolum[vIdx] + dt * 0.85 * b.temporalAlpha);
          if (b.y < -4.4) {
            this.silt[vIdx] = Math.min(1.0, this.silt[vIdx] + dt * 0.36);
          }
        } else if (b.bioluminescence > 0.65) {
          this.biolum[vIdx] = Math.min(1.0, this.biolum[vIdx] + dt * 0.35 * b.temporalAlpha);
        }
      }
    }

    // D. Hydrothermal Vents & Seeps: inject mineral plumes, chemosynthetic bioluminescence & nutrient halo
    const vents = input.vents;
    if (vents && vents.length > 0) {
      for (let vIdx = 0; vIdx < vents.length; vIdx++) {
        const vent = vents[vIdx];
        if (vent.intensity <= 0.05) continue;
        const r = Math.max(0.8, vent.plumeRadius);
        if (vent.kind === 'black_smoker') {
          this.injectImpulse('silt', vent.x, vent.y + 0.55, vent.z, r * 1.15, vent.intensity * dt * 0.62);
          this.injectImpulse('bloom', vent.x, vent.y + 2.1, vent.z, r * 1.6, vent.intensity * dt * 0.24);
        } else {
          this.injectImpulse('silt', vent.x, vent.y + 0.45, vent.z, r, vent.intensity * dt * 0.38);
          this.injectImpulse('biolum', vent.x, vent.y + 0.85, vent.z, r * 1.35, vent.intensity * dt * 0.52);
          this.injectImpulse('bloom', vent.x, vent.y + 1.8, vent.z, r * 1.45, vent.intensity * dt * 0.28);
        }
      }
    }

    // -------------------------------------------------------------------------
    // 3. Semi-Lagrangian Obstacle-Aware Advection + Reaction-Diffusion
    // -------------------------------------------------------------------------
    const critShear = 0.34;
    const nyMinus1 = this.ny - 1;
    // Grid transforms and input-derived source strengths are invariant throughout
    // this voxel pass; hoist them out of the 4,704-voxel inner loop.
    const invSpanX = this.nx / (this.maxX - this.minX);
    const invSpanY = this.ny / (this.maxY - this.minY);
    const invSpanZ = this.nz / (this.maxZ - this.minZ);
    const maxFx = this.nx - 1.001;
    const maxFy = this.ny - 1.001;
    const maxFz = this.nz - 1.001;
    const strideZ = this.ny * this.nx;
    const weatherBloom = input.weatherBloomBoost ?? 0.0;
    const weatherBiolum = input.weatherBiolumBoost ?? 0.0;

    // These expressions depend only on depth or horizontal column, not on the
    // voxel's evolving scalar state. Cache them once per step in Float64 arrays
    // to preserve JavaScript Number precision while removing repeated trig/exp.
    for (let iy = 0; iy < this.ny; iy++) {
      const wy = this.minY + (iy + 0.5) * this.dy;
      const yNorm = iy / nyMinus1;
      this.depthAttenuation[iy] = Math.exp(-1.15 * (1.0 - yNorm));
      this.verticalWaveSin[iy] = Math.sin(wy * 0.4 + elapsedTime * 0.35);
    }
    for (let iz = 0; iz < this.nz; iz++) {
      const wz = this.minZ + (iz + 0.5) * this.dz;
      for (let ix = 0; ix < this.nx; ix++) {
        const wx = this.minX + (ix + 0.5) * this.dx;
        const cIdx = this.columnIndex(ix, iz);
        this.columnWaveCos[cIdx] = Math.cos(wx * 0.3 + wz * 0.3 + elapsedTime * 0.3);
        this.columnMilkyWave[cIdx] = 0.5 + 0.5 * Math.sin(wx * 0.32 + wz * 0.24 - elapsedTime * 1.35);
      }
    }

    for (let iz = 0; iz < this.nz; iz++) {
      const wz = this.minZ + (iz + 0.5) * this.dz;
      for (let ix = 0; ix < this.nx; ix++) {
        const wx = this.minX + (ix + 0.5) * this.dx;
        const cIdx = this.columnIndex(ix, iz);
        const bedShear = this.shearStress[cIdx];
        const baseNutrient = this.columnNutrientCache[cIdx];
        const cachedCurrX = this.cachedStaticCurrX[cIdx];
        const cachedCurrY = this.cachedStaticCurrY[cIdx];
        const cachedCurrZ = this.cachedStaticCurrZ[cIdx];

        // Reuse the horizontal wave shape prepared during the benthic column pass.
        const iwHorizontal = this.iwHorizontalSamples[cIdx];

        // These horizontal source offsets are constant throughout the vertical
        // column; only the vertical separation changes per voxel.
        const airDist2 = (wx + 8.0) ** 2 + (wz + 2.5) ** 2;
        const airUpdraft = airDist2 < 6.0 ? (1.0 - airDist2 / 6.0) * 1.15 : 0.0;
        const schoolDx = wx - schoolX;
        const schoolDz = wz - schoolZ;
        const schoolDxSq = schoolDx * schoolDx;
        const schoolDzSq = schoolDz * schoolDz;

        // Track downward optical attenuation for self-shading (top -> bottom)
        let overheadBloomSum = 0.0;
        let overheadSiltSum = 0.0;

        for (let iy = nyMinus1; iy >= 0; iy--) {
          const wy = this.minY + (iy + 0.5) * this.dy;
          const idx = this.voxelIndex(ix, iy, iz);
          const yNorm = iy / nyMinus1;

          if (this.obstacleMask[idx] === 1) {
            this.nextBloom[idx] = 0;
            this.nextSilt[idx] = 0;
            this.nextBiolum[idx] = 0;
            continue;
          }

          // Local 3D hydrodynamic velocity + divergence-free Mode-1 Internal Wave orbital flow
          const iw = iwField.evaluateAt(wx, wy, wz, elapsedTime, this.iwSample, false, iwHorizontal, this.iwVerticalSamples[iy]);
          let vx = cachedCurrX * 0.55 + gFlowX * 1.6 + iw.vx * 0.65 + this.verticalWaveSin[iy] * 0.12;
          let vy = cachedCurrY * 0.4 + gFlowY * 1.2 + iw.vy * 0.65 + this.columnWaveCos[cIdx] * 0.05;
          let vz = cachedCurrZ * 0.55 + gFlowZ * 1.6 + iw.vz * 0.65 + Math.cos(wy * 0.35 - elapsedTime * 0.28) * 0.10;

          // Airstone rising bubble upwelling plume near (-8.0, -2.5)
          vy += airUpdraft;

          // Hydrothermal vent convective thermal updraft plumes
          if (vents && vents.length > 0) {
            for (let vIdx = 0; vIdx < vents.length; vIdx++) {
              const vent = vents[vIdx];
              if (vent.intensity <= 0.05 || wy < vent.y - 0.5) continue;
              const vr2 = Math.max(0.8, vent.plumeRadius * vent.plumeRadius * 1.8);
              const vDist2 = (wx - vent.x) ** 2 + (wz - vent.z) ** 2;
              if (vDist2 < vr2) {
                const heightFade = Math.max(0.15, 1.0 - Math.max(0, wy - vent.y) / 9.5);
                vy += (1.0 - vDist2 / vr2) * vent.updraftVy * vent.intensity * heightFade;
              }
            }
          }

          // School kinetic swirl wake
          const sdy = wy - schoolY;
          const sDist2 = schoolDxSq + sdy * sdy + schoolDzSq;
          if (sDist2 < 18.0 && sDist2 > 0.05) {
            const swirl = (1.0 - sDist2 / 18.0) * schoolAct * 0.55;
            vx += -schoolDz * swirl * 0.35;
            vz += schoolDx * swirl * 0.35;
          }

          // Interactive user-painted fluid vortices (internal + external pool)
          for (let vp = 0; vp < this.vortexPool.length; vp++) {
            const vor = this.vortexPool[vp];
            if (vor.age >= vor.maxAge) continue;
            const vdx = wx - vor.x;
            const vdy = wy - vor.y;
            const vdz = wz - vor.z;
            const r2 = vor.radius * vor.radius;
            const d2 = vdx * vdx + vdy * vdy + vdz * vdz;
            if (d2 < r2 && d2 > 0.02) {
              const decay = 1.0 - vor.age / vor.maxAge;
              const falloff = (1.0 - d2 / r2) * decay * vor.strength;
              vx += (vor.vx - vdy * 0.55) * falloff;
              vy += (vor.vy + vdx * 0.55) * falloff;
              vz += (vor.vz + (vdx - vdy) * 0.25) * falloff;
            }
          }
          if (input.vortices) {
            for (let vp = 0; vp < input.vortices.length; vp++) {
              const vor = input.vortices[vp];
              if (vor.age >= vor.maxAge) continue;
              const vdx = wx - vor.x;
              const vdy = wy - vor.y;
              const vdz = wz - vor.z;
              const r2 = vor.radius * vor.radius;
              const d2 = vdx * vdx + vdy * vdy + vdz * vdz;
              if (d2 < r2 && d2 > 0.02) {
                const decay = 1.0 - vor.age / vor.maxAge;
                const falloff = (1.0 - d2 / r2) * decay * vor.strength;
                vx += (vor.vx - vdy * 0.55) * falloff;
                vy += (vor.vy + vdx * 0.55) * falloff;
                vz += (vor.vz + (vdx - vdy) * 0.25) * falloff;
              }
            }
          }

          // Obstacle normal tangential deflection
          const nxObs = this.obstacleNormalX[idx];
          const nyObs = this.obstacleNormalY[idx];
          const nzObs = this.obstacleNormalZ[idx];
          if (nxObs !== 0 || nyObs !== 0 || nzObs !== 0) {
            const vn = vx * nxObs + vy * nyObs + vz * nzObs;
            if (vn < 0) {
              vx -= nxObs * vn * 1.1;
              vy -= nyObs * vn * 1.1;
              vz -= nzObs * vn * 1.1;
            }
          }

          // Backtrace coordinates for bloom & biolum (neutrally buoyant -> identical grid cell & weights)
          const bx = wx - vx * dt;
          const by = wy - vy * dt;
          const bz = wz - vz * dt;

          const fxB = Math.max(0, Math.min(maxFx, (bx - this.minX) * invSpanX - 0.5));
          const fyB = Math.max(0, Math.min(maxFy, (by - this.minY) * invSpanY - 0.5));
          const fzB = Math.max(0, Math.min(maxFz, (bz - this.minZ) * invSpanZ - 0.5));
          const x0 = fxB | 0;
          const y0 = fyB | 0;
          const z0 = fzB | 0;
          const x1 = x0 + 1 < this.nx ? x0 + 1 : x0;
          const y1 = y0 + 1 < this.ny ? y0 + 1 : y0;
          const z1 = z0 + 1 < this.nz ? z0 + 1 : z0;
          const tx = fxB - x0;
          const ty = fyB - y0;
          const tz = fzB - z0;

          const row00 = z0 * strideZ + y0 * this.nx;
          const row10 = z0 * strideZ + y1 * this.nx;
          const row01 = z1 * strideZ + y0 * this.nx;
          const row11 = z1 * strideZ + y1 * this.nx;
          const i000 = row00 + x0;
          const i100 = row00 + x1;
          const i010 = row10 + x0;
          const i110 = row10 + x1;
          const i001 = row01 + x0;
          const i101 = row01 + x1;
          const i011 = row11 + x0;
          const i111 = row11 + x1;

          const bloomArr = this.bloom;
          const b00 = bloomArr[i000] + (bloomArr[i100] - bloomArr[i000]) * tx;
          const b10 = bloomArr[i010] + (bloomArr[i110] - bloomArr[i010]) * tx;
          const b01 = bloomArr[i001] + (bloomArr[i101] - bloomArr[i001]) * tx;
          const b11 = bloomArr[i011] + (bloomArr[i111] - bloomArr[i011]) * tx;
          const bc0 = b00 + (b10 - b00) * ty;
          const bc1 = b01 + (b11 - b01) * ty;
          let advBloom = bc0 + (bc1 - bc0) * tz;

          const bioArr = this.biolum;
          const e00 = bioArr[i000] + (bioArr[i100] - bioArr[i000]) * tx;
          const e10 = bioArr[i010] + (bioArr[i110] - bioArr[i010]) * tx;
          const e01 = bioArr[i001] + (bioArr[i101] - bioArr[i001]) * tx;
          const e11 = bioArr[i011] + (bioArr[i111] - bioArr[i011]) * tx;
          const ec0 = e00 + (e10 - e00) * ty;
          const ec1 = e01 + (e11 - e01) * ty;
          let advBiolum = ec0 + (ec1 - ec0) * tz;

          // Backtrace silt with Stokes downward settling velocity (-0.34)
          const siltSettlingVy = vy - 0.34;
          const fyS = Math.max(0, Math.min(maxFy, (wy - siltSettlingVy * dt - this.minY) * invSpanY - 0.5));
          const sy0 = fyS | 0;
          const sy1 = sy0 + 1 < this.ny ? sy0 + 1 : sy0;
          const sty = fyS - sy0;
          const sRow00 = z0 * strideZ + sy0 * this.nx;
          const sRow10 = z0 * strideZ + sy1 * this.nx;
          const sRow01 = z1 * strideZ + sy0 * this.nx;
          const sRow11 = z1 * strideZ + sy1 * this.nx;
          const siltArr = this.silt;
          const s00 = siltArr[sRow00 + x0] + (siltArr[sRow00 + x1] - siltArr[sRow00 + x0]) * tx;
          const s10 = siltArr[sRow10 + x0] + (siltArr[sRow10 + x1] - siltArr[sRow10 + x0]) * tx;
          const s01 = siltArr[sRow01 + x0] + (siltArr[sRow01 + x1] - siltArr[sRow01 + x0]) * tx;
          const s11 = siltArr[sRow11 + x0] + (siltArr[sRow11 + x1] - siltArr[sRow11 + x0]) * tx;
          const sc0 = s00 + (s10 - s00) * sty;
          const sc1 = s01 + (s11 - s01) * sty;
          let advSilt = sc0 + (sc1 - sc0) * tz;

          // Gentle isotropic neighbor diffusion (stabilizes & spreads soft gradients)
          const idxL = ix > 0 ? idx - 1 : idx;
          const idxR = ix + 1 < this.nx ? idx + 1 : idx;
          const idxD = iy > 0 ? idx - this.nx : idx;
          const idxU = iy + 1 < this.ny ? idx + this.nx : idx;
          const idxB = iz > 0 ? idx - strideZ : idx;
          const idxF = iz + 1 < this.nz ? idx + strideZ : idx;

          const lapBloom =
            (bloomArr[idxL] + bloomArr[idxR] + bloomArr[idxD] + bloomArr[idxU] + bloomArr[idxB] + bloomArr[idxF]) *
              (1.0 / 6.0) -
            advBloom;
          const lapSilt =
            (siltArr[idxL] + siltArr[idxR] + siltArr[idxD] + siltArr[idxU] + siltArr[idxB] + siltArr[idxF]) *
              (1.0 / 6.0) -
            advSilt;
          const lapBiolum =
            (bioArr[idxL] + bioArr[idxR] + bioArr[idxD] + bioArr[idxU] + bioArr[idxB] + bioArr[idxF]) *
              (1.0 / 6.0) -
            advBiolum;

          advBloom = Math.max(0, advBloom + lapBloom * 0.14 * dt);
          advSilt = Math.max(0, advSilt + lapSilt * 0.12 * dt);
          advBiolum = Math.max(0, advBiolum + lapBiolum * 0.12 * dt);

          // Beer-Lambert self-shaded light irradiance (top canopy + warm left desk lamp)
          const depthAtten = this.depthAttenuation[iy];
          const selfShade = Math.exp(-(overheadBloomSum * 0.24 + overheadSiltSum * 0.20));
          let deskBeam = 0.0;
          if (deskLampOn) {
            const dlx = wx - (-17.85);
            const dly = wy - 2.8;
            const dlz = wz - 1.65;
            const dDist = Math.sqrt(dlx * dlx + dly * dly + dlz * dlz) || 1.0;
            const spotAlign = (dlx * 0.91 + dly * -0.33 + dlz * -0.09) / dDist;
            if (spotAlign > 0.35) {
              deskBeam = ((spotAlign - 0.35) / 0.65) * Math.max(0, 1.0 - dDist / 26.0) * 0.55;
            }
          }
          const irradiance = Math.min(1.4, (lightIntensity * depthAtten + deskBeam) * selfShade);

          // Box 2 Eq. 7: Nutrients advect vertically along deformed isopycnals (y_eq = y - eta_up),
          // whereas Beer-Lambert solar irradiance stays strictly stationary in physical depth y (Eq. 6).
          const eqYNorm = Math.max(0.0, Math.min(1.0, (iw.isopycnalEquilibriumY - this.minY) / Math.max(1.0, this.maxY - this.minY)));
          const localNutrient = baseNutrient * (0.55 + 0.45 * (1.0 - eqYNorm * 0.6)) * (0.92 + iw.nutrients * 0.16);
          const bloomGrowth = (0.115 * irradiance * localNutrient + weatherBloom * 0.06) * (1.0 - advBloom) * (0.28 + advBloom);
          const bloomDecay = 0.042 * advBloom;
          const nextB = Math.min(0.95, Math.max(0.01, advBloom + (bloomGrowth - bloomDecay) * dt));

          // Benthic sand erosion silt injection into bottom voxels (iy <= 1)
          let siltResuspension = 0.0;
          if (iy === 0 && bedShear > critShear) {
            siltResuspension = Math.min(0.35, (bedShear - critShear) * 0.22);
          } else if (iy === 1 && bedShear > critShear * 1.15) {
            siltResuspension = Math.min(0.18, (bedShear - critShear * 1.15) * 0.12);
          }
          const siltDecay = iy === 0 ? 0.22 * advSilt : 0.14 * advSilt;
          const nextS = Math.min(0.95, Math.max(0.0, advSilt + (siltResuspension - siltDecay) * dt));

          // Bioluminescent plankton glow (abyssal + circadian night + travelling Milky Sea wave + internal wave shear)
          const nightDrive = Math.max(abyssalGlow, circadianNight * 0.85, weatherBiolum * 0.9);
          const milkyWave = this.columnMilkyWave[cIdx];
          const iwShearBoost = Math.min(0.28, Math.hypot(iw.vx, iw.vy) * 0.1);
          const biolumSource =
            (0.04 + (0.18 + weatherBiolum * 0.14) * nightDrive * (0.65 + 0.85 * milkyWave) * (1.0 + iwShearBoost)) * (0.4 + 0.6 * nextB);
          const biolumDecay = 0.18 * advBiolum;
          const nextBio = Math.min(0.95, Math.max(0.0, advBiolum + (biolumSource - biolumDecay) * dt));

          this.nextBloom[idx] = nextB;
          this.nextSilt[idx] = nextS;
          this.nextBiolum[idx] = nextBio;

          overheadBloomSum += nextB;
          overheadSiltSum += nextS;
        }
      }
    }

    // Swap double buffers
    const tmpB = this.bloom;
    this.bloom = this.nextBloom;
    this.nextBloom = tmpB;

    const tmpS = this.silt;
    this.silt = this.nextSilt;
    this.nextSilt = tmpS;

    const tmpBio = this.biolum;
    this.biolum = this.nextBiolum;
    this.nextBiolum = tmpBio;

    // -------------------------------------------------------------------------
    // 4. Update clarity, optical columns, and benthic erosion in one traversal.
    // -------------------------------------------------------------------------
    for (let iz = 0; iz < this.nz; iz++) {
      const row = iz * this.nx;
      for (let ix = 0; ix < this.nx; ix++) {
        const cIdx = row + ix;
        const bedIdx = this.voxelIndex(ix, 0, iz);
        let bSum = 0;
        let sSum = 0;

        for (let iy = 0; iy < this.ny; iy++) {
          const idx = this.voxelIndex(ix, iy, iz);
          const b = this.bloom[idx];
          const s = this.silt[idx];
          this.clarity[idx] = Math.max(0.1, 1.0 - b * 0.65 - s * 0.72);
          bSum += b;
          sSum += s;
        }

        this.bloomOpticalDepth[cIdx] = Math.min(1.0, (bSum / this.ny) * 2.2);
        this.siltOpticalDepth[cIdx] = Math.min(1.0, (sSum / this.ny) * 2.4);

        // Geomorphological sand scour/deposition shares this column traversal.
        const bedSilt = this.silt[bedIdx];
        const shear = this.shearStress[cIdx];
        const deltaH = shear > critShear
          ? -(shear - critShear) * 0.045
          : (critShear - shear) * 0.025 + bedSilt * 0.032;
        const curH = this.erosionHeight[cIdx];
        const restored = curH + (deltaH - curH * 0.04) * dt;
        this.nextErosionHeight[cIdx] = Math.max(-0.18, Math.min(0.18, restored));
      }
    }

    // Gentle 2D Laplacian smoothing on erosionHeight to keep terrain smooth & kink-free
    const smoothing = Math.min(0.35, dt * 1.2);
    for (let iz = 0; iz < this.nz; iz++) {
      const row = iz * this.nx;
      const rowDown = Math.max(0, iz - 1) * this.nx;
      const rowUp = Math.min(this.nz - 1, iz + 1) * this.nx;
      for (let ix = 0; ix < this.nx; ix++) {
        const cIdx = row + ix;
        const hC = this.nextErosionHeight[cIdx];
        const hL = this.nextErosionHeight[row + Math.max(0, ix - 1)];
        const hR = this.nextErosionHeight[row + Math.min(this.nx - 1, ix + 1)];
        const hD = this.nextErosionHeight[rowDown + ix];
        const hU = this.nextErosionHeight[rowUp + ix];
        const avg = (hL + hR + hD + hU) * 0.25;
        this.erosionHeight[cIdx] = hC + (avg - hC) * smoothing;
      }
    }

    this.packTextures();
    this.revision++;
  }

  private worldToGridX(x: number): number {
    const t = (x - this.minX) / (this.maxX - this.minX);
    return Math.max(0, Math.min(this.nx - 1, Math.floor(t * this.nx)));
  }

  private worldToGridY(y: number): number {
    const t = (y - this.minY) / (this.maxY - this.minY);
    return Math.max(0, Math.min(this.ny - 1, Math.floor(t * this.ny)));
  }

  private worldToGridZ(z: number): number {
    const t = (z - this.minZ) / (this.maxZ - this.minZ);
    return Math.max(0, Math.min(this.nz - 1, Math.floor(t * this.nz)));
  }

  /**
   * Packs 3D voxel channels and 2D benthic optical/erosion maps into RGBA8 Uint8Arrays.
   */
  public packTextures(): void {
    const vol = this.volumeBytes;
    for (let i = 0; i < this.totalVoxels; i++) {
      const i4 = i * 4;
      vol[i4 + 0] = Math.min(255, Math.max(0, Math.round(this.bloom[i] * 255)));
      vol[i4 + 1] = Math.min(255, Math.max(0, Math.round(this.silt[i] * 255)));
      vol[i4 + 2] = Math.min(255, Math.max(0, Math.round(this.biolum[i] * 255)));
      vol[i4 + 3] = Math.min(255, Math.max(0, Math.round(this.clarity[i] * 255)));
    }

    const col = this.columnBytes;
    for (let c = 0; c < this.totalColumns; c++) {
      const c4 = c * 4;
      col[c4 + 0] = Math.min(255, Math.max(0, Math.round(this.bloomOpticalDepth[c] * 255)));
      col[c4 + 1] = Math.min(255, Math.max(0, Math.round(this.siltOpticalDepth[c] * 255)));
      col[c4 + 2] = Math.min(255, Math.max(0, Math.round(Math.min(1.0, this.shearStress[c]) * 255)));
      const normErosion = (this.erosionHeight[c] + 0.18) / 0.36;
      col[c4 + 3] = Math.min(255, Math.max(0, Math.round(normErosion * 255)));
    }
  }

  private sampleColumnBilinear(arr: Float32Array, wx: number, wz: number): number {
    const fx = Math.max(0, Math.min(this.nx - 1.001, ((wx - this.minX) / (this.maxX - this.minX)) * this.nx - 0.5));
    const fz = Math.max(0, Math.min(this.nz - 1.001, ((wz - this.minZ) / (this.maxZ - this.minZ)) * this.nz - 0.5));
    const x0 = Math.floor(fx);
    const z0 = Math.floor(fz);
    const x1 = Math.min(this.nx - 1, x0 + 1);
    const z1 = Math.min(this.nz - 1, z0 + 1);
    const tx = fx - x0;
    const tz = fz - z0;

    const a00 = arr[this.columnIndex(x0, z0)];
    const a10 = arr[this.columnIndex(x1, z0)];
    const a01 = arr[this.columnIndex(x0, z1)];
    const a11 = arr[this.columnIndex(x1, z1)];
    const a0 = a00 + (a10 - a00) * tx;
    const a1 = a01 + (a11 - a01) * tx;
    return a0 + (a1 - a0) * tz;
  }

  /**
   * Returns bounded hydraulic sand erosion/deposition displacement [-0.18, +0.18] at (x, z).
   */
  public getErosionDisplacementAt(x: number, z: number): number {
    return this.sampleColumnBilinear(this.erosionHeight, x, z);
  }

  /**
   * Returns Shields bed shear stress at (x, z).
   */
  public getShearStressAt(x: number, z: number): number {
    return this.sampleColumnBilinear(this.shearStress, x, z);
  }

  /**
   * Zero-allocation query returning the highest-shear dune crests for continuous erosion plumes.
   */
  public getTopErosionCrests(out: ErosionCrestSample[], minShear: number = 0.34): number {
    const cap = out.length;
    if (cap === 0) return 0;

    let count = 0;
    for (let iz = 0; iz < this.nz; iz++) {
      const wz = this.minZ + (iz + 0.5) * this.dz;
      for (let ix = 0; ix < this.nx; ix++) {
        const cIdx = this.columnIndex(ix, iz);
        const shear = this.shearStress[cIdx];
        if (shear < minShear) continue;

        const wx = this.minX + (ix + 0.5) * this.dx;
        const wy = this.columnBedElevationCache[cIdx] + this.erosionHeight[cIdx] + 0.08;
        const flowX = this.bedFlowX[cIdx];
        const flowZ = this.bedFlowZ[cIdx];

        if (count < cap) {
          out[count].x = wx;
          out[count].y = wy;
          out[count].z = wz;
          out[count].flowX = flowX;
          out[count].flowZ = flowZ;
          out[count].shear = shear;
          count++;
        } else {
          // Replace weakest slot if this crest has higher shear
          let minIdx = 0;
          let minVal = out[0].shear;
          for (let k = 1; k < cap; k++) {
            if (out[k].shear < minVal) {
              minVal = out[k].shear;
              minIdx = k;
            }
          }
          if (shear > minVal) {
            out[minIdx].x = wx;
            out[minIdx].y = wy;
            out[minIdx].z = wz;
            out[minIdx].flowX = flowX;
            out[minIdx].flowZ = flowZ;
            out[minIdx].shear = shear;
          }
        }
      }
    }
    return count;
  }

  public getDiagnostics(): VolumetricDiagnostics {
    let sumB = 0;
    let sumS = 0;
    let sumBio = 0;
    let activeVoxels = 0;

    for (let i = 0; i < this.totalVoxels; i++) {
      if (this.obstacleMask[i] === 1) continue;
      sumB += this.bloom[i];
      sumS += this.silt[i];
      sumBio += this.biolum[i];
      activeVoxels++;
    }

    let maxShear = 0;
    let sumE2 = 0;
    for (let c = 0; c < this.totalColumns; c++) {
      if (this.shearStress[c] > maxShear) maxShear = this.shearStress[c];
      sumE2 += this.erosionHeight[c] * this.erosionHeight[c];
    }

    const denom = Math.max(1, activeVoxels);
    return {
      meanBloom: sumB / denom,
      meanSilt: sumS / denom,
      meanBiolum: sumBio / denom,
      maxShear,
      erosionRms: Math.sqrt(sumE2 / this.totalColumns),
      activeObstacleVoxels: this.obstacleVoxelCount,
    };
  }

  private isColumnChannel(channel: VolumetricChannelId): boolean {
    return (
      channel === 'shearStress' ||
      channel === 'erosionHeight' ||
      channel === 'columnNutrient'
    );
  }

  private getVolumeBuffer(
    channel: 'bloom' | 'silt' | 'biolum' | 'clarity'
  ): Float32Array {
    switch (channel) {
      case 'bloom':
        return this.bloom;
      case 'silt':
        return this.silt;
      case 'biolum':
        return this.biolum;
      case 'clarity':
        return this.clarity;
    }
  }

  private getColumnBuffer(
    channel: 'shearStress' | 'erosionHeight' | 'columnNutrient'
  ): Float32Array {
    switch (channel) {
      case 'shearStress':
        return this.shearStress;
      case 'erosionHeight':
        return this.erosionHeight;
      case 'columnNutrient':
        return this.columnNutrientCache;
    }
  }

  /**
   * Computes non-mutating spatial statistics across active voxels (or benthic columns)
   * for any supported volumetric field channel.
   */
  public getChannelStats(channel: VolumetricChannelId): VolumetricChannelStats {
    if (this.isColumnChannel(channel)) {
      const buf = this.getColumnBuffer(
        channel as 'shearStress' | 'erosionHeight' | 'columnNutrient'
      );
      let min = Infinity;
      let max = -Infinity;
      let sum = 0;
      let sumSq = 0;
      let count = 0;

      for (let c = 0; c < this.totalColumns; c++) {
        const v = buf[c];
        if (!Number.isFinite(v)) continue;
        count++;
        if (v < min) min = v;
        if (v > max) max = v;
        sum += v;
        sumSq += v * v;
      }

      if (count === 0) {
        return {
          channel,
          plane: 'xz',
          min: 0,
          max: 0,
          mean: 0,
          stdDev: 0,
          surfaceMean: 0,
          benthicMean: 0,
          activeCount: 0,
        };
      }

      const mean = sum / count;
      const variance = Math.max(0, sumSq / count - mean * mean);
      return {
        channel,
        plane: 'xz',
        min,
        max,
        mean,
        stdDev: Math.sqrt(variance),
        surfaceMean: mean,
        benthicMean: mean,
        activeCount: count,
      };
    }

    const buf = this.getVolumeBuffer(
      channel as 'bloom' | 'silt' | 'biolum' | 'clarity'
    );
    let min = Infinity;
    let max = -Infinity;
    let sum = 0;
    let sumSq = 0;
    let surfaceSum = 0;
    let surfaceCount = 0;
    let benthicSum = 0;
    let benthicCount = 0;
    let activeCount = 0;
    const topY = this.ny - 1;

    for (let iz = 0; iz < this.nz; iz++) {
      for (let iy = 0; iy < this.ny; iy++) {
        for (let ix = 0; ix < this.nx; ix++) {
          const idx = this.voxelIndex(ix, iy, iz);
          if (this.obstacleMask[idx] === 1) continue;
          const v = buf[idx];
          if (!Number.isFinite(v)) continue;
          activeCount++;
          if (v < min) min = v;
          if (v > max) max = v;
          sum += v;
          sumSq += v * v;
          if (iy === topY) {
            surfaceSum += v;
            surfaceCount++;
          }
          if (iy === 0) {
            benthicSum += v;
            benthicCount++;
          }
        }
      }
    }

    if (activeCount === 0) {
      return {
        channel,
        plane: 'xy',
        min: 0,
        max: 0,
        mean: 0,
        stdDev: 0,
        surfaceMean: 0,
        benthicMean: 0,
        activeCount: 0,
      };
    }

    const mean = sum / activeCount;
    const variance = Math.max(0, sumSq / activeCount - mean * mean);
    return {
      channel,
      plane: 'xy',
      min,
      max,
      mean,
      stdDev: Math.sqrt(variance),
      surfaceMean: surfaceCount > 0 ? surfaceSum / surfaceCount : mean,
      benthicMean: benthicCount > 0 ? benthicSum / benthicCount : mean,
      activeCount,
    };
  }

  public getAllChannelSummaries(): Record<VolumetricChannelId, VolumetricChannelStats> {
    return {
      bloom: this.getChannelStats('bloom'),
      silt: this.getChannelStats('silt'),
      biolum: this.getChannelStats('biolum'),
      clarity: this.getChannelStats('clarity'),
      shearStress: this.getChannelStats('shearStress'),
      erosionHeight: this.getChannelStats('erosionHeight'),
      columnNutrient: this.getChannelStats('columnNutrient'),
    };
  }

  /**
   * Extracts a 2D diagnostic slice (XY for 3D fields at zIndex, XZ for 2D benthic maps)
   * into caller-provided storage when available. Does not mutate simulation state.
   */
  public extractSlice2D(
    channel: VolumetricChannelId,
    zIndex?: number,
    outValues?: Float32Array
  ): VolumetricFieldSlice2D {
    if (this.isColumnChannel(channel)) {
      const buf = this.getColumnBuffer(
        channel as 'shearStress' | 'erosionHeight' | 'columnNutrient'
      );
      const len = this.nx * this.nz;
      const values =
        outValues && outValues.length >= len ? outValues : new Float32Array(len);
      let min = Infinity;
      let max = -Infinity;
      for (let i = 0; i < len; i++) {
        const val = Number.isFinite(buf[i]) ? buf[i] : 0;
        values[i] = val;
        if (val < min) min = val;
        if (val > max) max = val;
      }
      return {
        channel,
        plane: 'xz',
        width: this.nx,
        height: this.nz,
        zIndex: 0,
        zWorld: 0,
        min: Number.isFinite(min) ? min : 0,
        max: Number.isFinite(max) ? max : 0,
        values,
      };
    }

    const buf = this.getVolumeBuffer(
      channel as 'bloom' | 'silt' | 'biolum' | 'clarity'
    );
    const resolvedZ = Math.max(
      0,
      Math.min(
        this.nz - 1,
        zIndex !== undefined ? Math.round(zIndex) : Math.floor((this.nz - 1) * 0.5)
      )
    );
    const len = this.nx * this.ny;
    const values =
      outValues && outValues.length >= len ? outValues : new Float32Array(len);
    let min = Infinity;
    let max = -Infinity;

    for (let iy = 0; iy < this.ny; iy++) {
      const rowOffset = iy * this.nx;
      for (let ix = 0; ix < this.nx; ix++) {
        const idx = this.voxelIndex(ix, iy, resolvedZ);
        const raw = this.obstacleMask[idx] === 1 ? 0 : buf[idx];
        const safe = Number.isFinite(raw) ? raw : 0;
        values[rowOffset + ix] = safe;
        if (this.obstacleMask[idx] === 0) {
          if (safe < min) min = safe;
          if (safe > max) max = safe;
        }
      }
    }

    const zWorld = this.minZ + (resolvedZ + 0.5) * this.dz;
    return {
      channel,
      plane: 'xy',
      width: this.nx,
      height: this.ny,
      zIndex: resolvedZ,
      zWorld,
      min: Number.isFinite(min) ? min : 0,
      max: Number.isFinite(max) ? max : 0,
      values,
    };
  }
}
