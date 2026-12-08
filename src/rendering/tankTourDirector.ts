/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import * as THREE from 'three';
import { BoidSimulation4D } from '../simulation/boids4D';
import { MicroFaunaSimulation } from '../simulation/microFauna';
import { Boid4D, MicroFaunaEntity } from '../types';
import { ThermalVentTelemetry } from './geologicalFormations';

export interface TourShotResult {
  position: THREE.Vector3;
  lookAt: THREE.Vector3;
  targetFov: number;
  label: string;
  focusEnvelope: number;
}

export function stepAutoFocusVignette(
  current: number,
  autoZoomFocusActive: boolean,
  cameraFov: number,
  cameraPosZ: number,
  shotFocusEnvelope: number,
  dt: number
): number {
  const safeDt = Math.max(0.0, Math.min(dt, 0.1));
  let target = 0.0;
  if (autoZoomFocusActive) {
    const fovZoom = THREE.MathUtils.clamp((42.0 - cameraFov) / 6.5, 0.0, 1.0);
    const distZoom = THREE.MathUtils.clamp((23.5 - cameraPosZ) / 9.5, 0.0, 1.0);
    const opticalZoom = THREE.MathUtils.clamp(
      0.45 + 0.55 * (0.55 * fovZoom + 0.45 * distZoom),
      0.45,
      1.0
    );
    target = opticalZoom * THREE.MathUtils.clamp(shotFocusEnvelope, 0.0, 1.0);
  }
  const rate = target > current ? 0.85 : 1.9;
  let next = current + (target - current) * (1.0 - Math.exp(-rate * safeDt));
  if (!autoZoomFocusActive && next < 0.002) {
    next = 0.0;
  }
  return THREE.MathUtils.clamp(next, 0.0, 1.0);
}

interface CuratedVignette {
  id: string;
  label: string;
  duration: number;
  startPos: [number, number, number];
  endPos: [number, number, number];
  startLook: [number, number, number];
  endLook: [number, number, number];
  fov: number;
  focusZone: [number, number, number];
  prefersNightOrLamp?: boolean;
  prefersVents?: boolean;
}

const CURATED_VIGNETTES: CuratedVignette[] = [
  {
    id: 'reef_anemone_drift',
    label: 'Coral Crest & Anemone Garden',
    duration: 13.5,
    startPos: [-7.2, -1.5, 13.8],
    endPos: [-2.4, -1.9, 14.3],
    startLook: [-4.6, -3.5, -0.4],
    endLook: [-2.0, -3.2, -0.8],
    fov: 36,
    focusZone: [-3.8, -3.4, -0.6],
  },
  {
    id: 'cleaning_arch_sweep',
    label: 'Limestone Arch & Reef Passage',
    duration: 13.0,
    startPos: [0.4, -2.1, 13.6],
    endPos: [4.4, -2.5, 14.2],
    startLook: [2.0, -4.4, -0.8],
    endLook: [2.5, -4.1, -0.6],
    fov: 35,
    focusZone: [2.2, -4.2, -0.8],
  },
  {
    id: 'garden_eel_meadow',
    label: 'Seagrass Meadow & Garden Eels',
    duration: 12.5,
    startPos: [-5.4, -3.1, 13.2],
    endPos: [-1.2, -2.9, 13.7],
    startLook: [-3.0, -5.2, 1.4],
    endLook: [-1.4, -4.9, 1.8],
    fov: 35,
    focusZone: [-2.4, -5.0, 1.6],
  },
  {
    id: 'hydrothermal_rift',
    label: 'Hydrothermal Smoker & Crystal Rift',
    duration: 13.0,
    startPos: [3.2, -1.2, 14.4],
    endPos: [7.6, -1.8, 14.0],
    startLook: [4.8, -3.5, -2.5],
    endLook: [5.4, -3.3, -2.4],
    fov: 36,
    focusZone: [4.8, -3.5, -2.6],
    prefersVents: true,
  },
  {
    id: 'sunken_relics_floor',
    label: 'Sunken Ruins & Benthic Crew',
    duration: 13.0,
    startPos: [-1.8, -2.8, 13.6],
    endPos: [3.8, -2.4, 14.0],
    startLook: [-0.4, -5.3, 3.8],
    endLook: [2.1, -5.1, 4.2],
    fov: 35,
    focusZone: [1.0, -5.2, 4.0],
  },
  {
    id: 'kelp_canopy_wreck',
    label: 'Kelp Canopy & Sunken Hull',
    duration: 13.0,
    startPos: [5.2, -1.6, 13.8],
    endPos: [9.4, -1.1, 14.6],
    startLook: [6.8, -3.8, 2.2],
    endLook: [8.4, -3.5, 1.6],
    fov: 36,
    focusZone: [7.5, -3.6, 2.0],
  },
  {
    id: 'lamp_firefly_corner',
    label: 'Desk Lamp Refraction & Firefly Drift',
    duration: 12.5,
    startPos: [-8.6, 0.8, 14.4],
    endPos: [-5.0, 0.2, 14.8],
    startLook: [-8.4, -0.4, 0.8],
    endLook: [-7.2, -0.8, 0.4],
    fov: 37,
    focusZone: [-8.0, -0.5, 0.6],
    prefersNightOrLamp: true,
  },
  {
    id: 'snell_surface_rays',
    label: 'Surface Ripples & Sunbeam Curtains',
    duration: 12.5,
    startPos: [-4.4, 1.1, 15.2],
    endPos: [2.4, 1.5, 15.0],
    startLook: [-1.5, 3.4, -0.2],
    endLook: [1.2, 3.6, -0.4],
    fov: 38,
    focusZone: [0.0, 3.4, -0.2],
  },
];

type ActiveMode = 'curated' | 'follow_school' | 'follow_macro' | 'follow_medusa';

export class TankCloseUpTourDirector {
  private mode: ActiveMode = 'curated';
  private activeVignetteIdx: number = 0;
  private lastVignetteIdx: number = -1;
  private prevVignetteIdx: number = -1;
  private shotElapsed: number = 0;
  private shotDuration: number = 13.0;
  private shotsCompleted: number = 0;

  private trackedMacroId: string | null = null;
  private trackedMedusaId: string | null = null;

  // Smoothed camera rig state (zero-GC preallocated vectors)
  private smoothedPos: THREE.Vector3 = new THREE.Vector3(0, 1.8, 26.5);
  private smoothedLookAt: THREE.Vector3 = new THREE.Vector3(0, -0.2, 0);
  private desiredPos: THREE.Vector3 = new THREE.Vector3(0, 1.8, 26.5);
  private desiredLookAt: THREE.Vector3 = new THREE.Vector3(0, -0.2, 0);
  private smoothedFov: number = 42.0;
  private desiredFov: number = 36.0;
  private initialized: boolean = false;

  public reset(currentCamPos: THREE.Vector3, currentLookAt: THREE.Vector3, currentFov: number): void {
    this.smoothedPos.copy(currentCamPos);
    this.smoothedLookAt.copy(currentLookAt);
    this.smoothedFov = currentFov;
    this.shotElapsed = 0;
    this.shotsCompleted = 0;
    this.initialized = true;
    // Start straight into an engaging close-up vignette or school drift
    this.mode = 'curated';
    this.activeVignetteIdx = 0;
    this.shotDuration = CURATED_VIGNETTES[0].duration;
    this.trackedMacroId = null;
    this.trackedMedusaId = null;
  }

  public step(
    dt: number,
    elapsedTime: number,
    boidSim: BoidSimulation4D,
    microFaunaSim: MicroFaunaSimulation | undefined,
    deskLampEnabled: boolean,
    vents: ThermalVentTelemetry[] | undefined,
    outCamPos: THREE.Vector3,
    outLookAt: THREE.Vector3
  ): TourShotResult {
    const safeDt = Math.max(0.001, Math.min(dt, 0.05));
    if (!this.initialized) {
      this.reset(outCamPos, outLookAt, 42.0);
    }

    this.shotElapsed += safeDt;

    if (this.shotElapsed >= this.shotDuration) {
      this.advanceToNextShot(boidSim, microFaunaSim, deskLampEnabled, vents);
    }

    const t = THREE.MathUtils.clamp(this.shotElapsed / Math.max(1.0, this.shotDuration), 0, 1);
    // Smooth cosine S-curve progress for velvety slow drift
    const easeT = 0.5 - 0.5 * Math.cos(t * Math.PI);
    const breathX = Math.sin(elapsedTime * 0.22) * 0.35;
    const breathY = Math.cos(elapsedTime * 0.17) * 0.22;

    if (this.mode === 'follow_macro') {
      const target = this.findMacroTarget(boidSim);
      if (target) {
        const leadX = Math.sign(target.vx || 1) * 1.4;
        this.desiredLookAt.set(
          THREE.MathUtils.clamp(target.x + leadX * 0.6, -11.5, 11.5),
          THREE.MathUtils.clamp(target.y, -5.2, 4.8),
          THREE.MathUtils.clamp(target.z, -4.0, 4.0)
        );
        this.desiredPos.set(
          THREE.MathUtils.clamp(target.x - leadX * 0.8 + (easeT - 0.5) * 3.0, -11.5, 11.5),
          THREE.MathUtils.clamp(target.y + 0.85 + breathY, -4.2, 5.2),
          THREE.MathUtils.clamp(target.z + 12.4 + Math.sin(t * Math.PI) * 1.4, 12.6, 17.5)
        );
        this.desiredFov = 36.5;
      } else {
        this.mode = 'follow_school';
      }
    } else if (this.mode === 'follow_medusa') {
      const medusa = this.findMedusaTarget(microFaunaSim);
      if (medusa) {
        this.desiredLookAt.set(
          THREE.MathUtils.clamp(medusa.x, -10.5, 10.5),
          THREE.MathUtils.clamp(medusa.y - 0.15, -4.8, 4.5),
          THREE.MathUtils.clamp(medusa.z, -3.8, 3.8)
        );
        this.desiredPos.set(
          THREE.MathUtils.clamp(medusa.x + (easeT - 0.5) * 3.4 + breathX, -11.0, 11.0),
          THREE.MathUtils.clamp(medusa.y + 0.4 + breathY, -4.2, 5.0),
          THREE.MathUtils.clamp(medusa.z + 11.8, 12.4, 16.5)
        );
        this.desiredFov = 35.0;
      } else {
        this.mode = 'follow_school';
      }
    }

    if (this.mode === 'follow_school') {
      const sc = boidSim.schoolCenter;
      const sx = THREE.MathUtils.clamp(sc.x, -9.0, 9.0);
      const sy = THREE.MathUtils.clamp(sc.y, -4.0, 3.6);
      const sz = THREE.MathUtils.clamp(sc.z, -3.0, 3.0);
      this.desiredLookAt.set(sx + breathX * 0.6, sy + breathY * 0.5, sz);
      this.desiredPos.set(
        THREE.MathUtils.clamp(sx * 0.85 + (easeT - 0.5) * 5.2, -11.5, 11.5),
        THREE.MathUtils.clamp(sy + 0.9 + Math.sin(t * Math.PI) * 0.9, -3.8, 5.0),
        THREE.MathUtils.clamp(15.2 + Math.cos(t * Math.PI) * 1.6, 12.8, 17.8)
      );
      this.desiredFov = 38.0;
    } else if (this.mode === 'curated') {
      const v = CURATED_VIGNETTES[this.activeVignetteIdx] || CURATED_VIGNETTES[0];
      this.desiredPos.set(
        THREE.MathUtils.lerp(v.startPos[0], v.endPos[0], easeT) + breathX,
        THREE.MathUtils.lerp(v.startPos[1], v.endPos[1], easeT) + breathY,
        THREE.MathUtils.lerp(v.startPos[2], v.endPos[2], easeT)
      );
      this.desiredLookAt.set(
        THREE.MathUtils.lerp(v.startLook[0], v.endLook[0], easeT),
        THREE.MathUtils.lerp(v.startLook[1], v.endLook[1], easeT),
        THREE.MathUtils.lerp(v.startLook[2], v.endLook[2], easeT)
      );
      this.desiredFov = v.fov;
    }

    // Clamp camera safely outside front glass (z >= 12.4) and well above desk surface (y >= -4.4)
    this.desiredPos.x = THREE.MathUtils.clamp(this.desiredPos.x, -12.4, 12.4);
    this.desiredPos.y = THREE.MathUtils.clamp(this.desiredPos.y, -4.4, 6.2);
    this.desiredPos.z = THREE.MathUtils.clamp(this.desiredPos.z, 12.4, 24.0);

    // Critically gentle exponential damping so vignette switches glide effortlessly
    const posAlpha = 1.0 - Math.exp(-0.55 * safeDt);
    const lookAlpha = 1.0 - Math.exp(-0.72 * safeDt);
    const fovAlpha = 1.0 - Math.exp(-0.5 * safeDt);

    this.smoothedPos.lerp(this.desiredPos, posAlpha);
    this.smoothedLookAt.lerp(this.desiredLookAt, lookAlpha);
    this.smoothedFov += (this.desiredFov - this.smoothedFov) * fovAlpha;

    outCamPos.copy(this.smoothedPos);
    outLookAt.copy(this.smoothedLookAt);

    const focusEnvelope = 0.72 + 0.28 * Math.sin(t * Math.PI);

    return {
      position: outCamPos,
      lookAt: outLookAt,
      targetFov: this.smoothedFov,
      label: this.getActiveLabel(),
      focusEnvelope,
    };
  }

  public getCurrentLabel(): string {
    return this.getActiveLabel();
  }

  private getActiveLabel(): string {
    if (this.mode === 'follow_macro') return 'Pelagic Giant Close-Up';
    if (this.mode === 'follow_medusa') return 'Hydromedusa Drift';
    if (this.mode === 'follow_school') return 'Schooling Heart';
    return CURATED_VIGNETTES[this.activeVignetteIdx]?.label ?? 'Reef Close-Up';
  }

  private findMacroTarget(boidSim: BoidSimulation4D): Boid4D | null {
    const boids = boidSim.boids;
    if (this.trackedMacroId) {
      for (let i = 0; i < boids.length; i++) {
        const b = boids[i];
        if (b.id === this.trackedMacroId && b.temporalAlpha > 0.35) return b;
      }
    }
    let best: Boid4D | null = null;
    let bestAlpha = 0.4;
    for (let i = 0; i < boids.length; i++) {
      const b = boids[i];
      if (b.regime === 'macro_pelagic' && b.temporalAlpha > bestAlpha) {
        best = b;
        bestAlpha = b.temporalAlpha;
      }
    }
    if (best) this.trackedMacroId = best.id ?? null;
    return best;
  }

  private findMedusaTarget(microFaunaSim: MicroFaunaSimulation | undefined): MicroFaunaEntity | null {
    if (!microFaunaSim) return null;
    const entities = microFaunaSim.entities;
    if (this.trackedMedusaId) {
      for (let i = 0; i < entities.length; i++) {
        if (entities[i].id === this.trackedMedusaId && entities[i].category === 'medusa') {
          return entities[i];
        }
      }
    }
    for (let i = 0; i < entities.length; i++) {
      if (entities[i].category === 'medusa') {
        this.trackedMedusaId = entities[i].id;
        return entities[i];
      }
    }
    return null;
  }

  private advanceToNextShot(
    boidSim: BoidSimulation4D,
    microFaunaSim: MicroFaunaSimulation | undefined,
    deskLampEnabled: boolean,
    vents: ThermalVentTelemetry[] | undefined
  ): void {
    this.shotElapsed = 0;
    this.shotsCompleted++;

    // Alternate organically between curated reef close-ups and live subject tracking
    const cycleSlot = this.shotsCompleted % 4;
    if (cycleSlot === 1) {
      this.trackedMacroId = null;
      const macro = this.findMacroTarget(boidSim);
      if (macro) {
        this.mode = 'follow_macro';
        this.shotDuration = 11.5;
        return;
      }
      this.mode = 'follow_school';
      this.shotDuration = 11.0;
      return;
    }

    if (cycleSlot === 3) {
      this.trackedMedusaId = null;
      const medusa = this.findMedusaTarget(microFaunaSim);
      if (medusa && (this.shotsCompleted % 8 === 3)) {
        this.mode = 'follow_medusa';
        this.shotDuration = 11.5;
        return;
      }
      this.mode = 'follow_school';
      this.shotDuration = 11.0;
      return;
    }

    // Score curated reef vignettes by live local activity and avoid immediate repeats
    this.mode = 'curated';
    let bestIdx = (this.activeVignetteIdx + 1) % CURATED_VIGNETTES.length;
    let bestScore = -Infinity;

    const boids = boidSim.boids;
    const hasActiveVent = Boolean(vents && vents.some((v) => v.intensity > 0.25));

    for (let i = 0; i < CURATED_VIGNETTES.length; i++) {
      if (i === this.activeVignetteIdx || i === this.lastVignetteIdx || i === this.prevVignetteIdx) {
        continue;
      }
      const v = CURATED_VIGNETTES[i];
      let score = Math.sin(this.shotsCompleted * 1.9 + i * 2.3) * 0.45;

      if (v.prefersNightOrLamp && deskLampEnabled) score += 0.65;
      if (v.prefersVents && hasActiveVent) score += 0.75;

      // Bonus for live visible fish swimming near that reef vignette
      const [fx, fy, fz] = v.focusZone;
      let nearbyFish = 0;
      for (let bIdx = 0; bIdx < boids.length; bIdx += 4) {
        const b = boids[bIdx];
        if (b.temporalAlpha < 0.3) continue;
        const dx = b.x - fx;
        const dy = b.y - fy;
        const dz = b.z - fz;
        if (dx * dx + dy * dy + dz * dz < 28.0) {
          nearbyFish++;
        }
      }
      score += Math.min(1.4, nearbyFish * 0.14);

      if (score > bestScore) {
        bestScore = score;
        bestIdx = i;
      }
    }

    this.prevVignetteIdx = this.lastVignetteIdx;
    this.lastVignetteIdx = this.activeVignetteIdx;
    this.activeVignetteIdx = bestIdx;
    this.shotDuration = CURATED_VIGNETTES[bestIdx].duration;
  }
}
