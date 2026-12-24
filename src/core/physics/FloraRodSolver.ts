/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  InternalWaveField,
  InternalWaveSample,
  createEmptyInternalWaveSample,
} from '../../space/fields/InternalWaveField';
import type { FluidVortex } from '../../types';

export const PLANT_ROD_SEGMENTS = 4;
export const PLANT_ROD_NODE_COUNT = PLANT_ROD_SEGMENTS + 1;
export const MAX_PLANT_ROD_OFFSET = 2.6;

/** Matches THREE.Vector4 layout: (x, y, z, radius). */
export interface FloraRodCollider {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly w: number;
}

export interface Vector3LikeMut {
  set(x: number, y: number, z: number): unknown;
}

export interface FloraRodStepInput {
  dt: number;
  elapsedTime: number;
  flowX: number;
  flowY: number;
  flowZ: number;
  turbulence: number;
  growthScale?: number;
  internalWaveField?: InternalWaveField;
  internalWaveTime?: number;
  vortices?: readonly FluidVortex[];
  colliders?: readonly FloraRodCollider[];
  colliderCount?: number;
  impulseX?: number;
  impulseY?: number;
  impulseZ?: number;
}

export interface FloraRodSpec {
  rootX: number;
  rootY: number;
  rootZ: number;
  minY: number;
  maxY: number;
  swayStrength: number;
  growthScale?: number;
}

const DEFAULT_CONSTRAINT_ITERATIONS = 3;
const REFERENCE_STEP_HZ = 60.0;

/**
 * Headless 5-node pinned Verlet/PBD cantilevered rod solver for aquatic flora.
 *
 * Node 0 stays strictly pinned at the holdfast origin; nodes 1..4 flex under:
 *  - buoyant/elastic stem restoring forces
 *  - ambient laminar currents + deterministic multi-frequency turbulence gusts
 *  - Mode-1 internal wave velocities sampled at each node
 *  - interactive fluid vortices (swirl + translation)
 *  - analytic sphere-collider parting from nearby fish and benthic fauna
 *
 * Pure TypeScript with pre-allocated typed arrays (zero per-frame allocations
 * and zero Three.js/DOM dependencies).
 */
export class FloraRodChain {
  public readonly pos = new Float32Array(PLANT_ROD_NODE_COUNT * 3);
  public readonly prevPos = new Float32Array(PLANT_ROD_NODE_COUNT * 3);
  public readonly restPos = new Float32Array(PLANT_ROD_NODE_COUNT * 3);
  public readonly offsets = new Float32Array(PLANT_ROD_NODE_COUNT * 3);

  public rootX: number;
  public rootY: number;
  public rootZ: number;
  public minY: number;
  public maxY: number;
  public swayStrength: number;
  public growthScale: number;

  private readonly phaseSeed: number;
  private readonly iwScratch: InternalWaveSample = createEmptyInternalWaveSample();

  constructor(spec: FloraRodSpec) {
    this.rootX = spec.rootX;
    this.rootY = spec.rootY;
    this.rootZ = spec.rootZ;
    this.minY = spec.minY;
    this.maxY = Math.max(spec.minY + 0.2, spec.maxY);
    this.swayStrength = Math.max(0.05, Math.min(1.5, spec.swayStrength));
    this.growthScale = Math.max(0.05, Math.min(1.15, spec.growthScale ?? 1.0));
    this.phaseSeed = spec.rootX * 0.73 + spec.rootZ * 1.19 + spec.minY * 0.31;
    this.reset();
  }

  public get effectiveHeight(): number {
    return Math.max(0.15, (this.maxY - this.minY) * this.growthScale);
  }

  /** Resets all nodes cleanly onto the upright rest axis. */
  public reset(): void {
    const hTotal = this.effectiveHeight;
    for (let i = 0; i < PLANT_ROD_NODE_COUNT; i++) {
      const i3 = i * 3;
      const frac = i / PLANT_ROD_SEGMENTS;
      const x = this.rootX;
      const y = this.rootY + frac * hTotal;
      const z = this.rootZ;
      this.restPos[i3 + 0] = x;
      this.restPos[i3 + 1] = y;
      this.restPos[i3 + 2] = z;
      this.pos[i3 + 0] = x;
      this.pos[i3 + 1] = y;
      this.pos[i3 + 2] = z;
      this.prevPos[i3 + 0] = x;
      this.prevPos[i3 + 1] = y;
      this.prevPos[i3 + 2] = z;
      this.offsets[i3 + 0] = 0;
      this.offsets[i3 + 1] = 0;
      this.offsets[i3 + 2] = 0;
    }
  }

  /**
   * Updates holdfast anchor and/or biological growth scale while carrying node
   * positions smoothly so seabed shifts or growth never inject impulse spikes.
   */
  public syncAnchor(
    rootX: number,
    rootY: number,
    rootZ: number,
    minY: number,
    maxY: number,
    growthScale: number,
    swayStrength?: number
  ): void {
    const dx = rootX - this.rootX;
    const dy = rootY - this.rootY;
    const dz = rootZ - this.rootZ;
    const safeMaxY = Math.max(minY + 0.2, maxY);
    const safeGrowth = Math.max(0.05, Math.min(1.15, growthScale));

    this.rootX = rootX;
    this.rootY = rootY;
    this.rootZ = rootZ;
    this.minY = minY;
    this.maxY = safeMaxY;
    this.growthScale = safeGrowth;
    if (swayStrength !== undefined && Number.isFinite(swayStrength)) {
      this.swayStrength = Math.max(0.05, Math.min(1.5, swayStrength));
    }

    const hTotal = this.effectiveHeight;
    const shifted = Math.abs(dx) > 1e-6 || Math.abs(dy) > 1e-6 || Math.abs(dz) > 1e-6;
    for (let i = 0; i < PLANT_ROD_NODE_COUNT; i++) {
      const i3 = i * 3;
      const frac = i / PLANT_ROD_SEGMENTS;
      this.restPos[i3 + 0] = rootX;
      this.restPos[i3 + 1] = rootY + frac * hTotal;
      this.restPos[i3 + 2] = rootZ;
      if (shifted) {
        this.pos[i3 + 0] += dx;
        this.pos[i3 + 1] += dy;
        this.pos[i3 + 2] += dz;
        this.prevPos[i3 + 0] += dx;
        this.prevPos[i3 + 1] += dy;
        this.prevPos[i3 + 2] += dz;
      }
    }
    this.pos[0] = rootX;
    this.pos[1] = rootY;
    this.pos[2] = rootZ;
    this.prevPos[0] = rootX;
    this.prevPos[1] = rootY;
    this.prevPos[2] = rootZ;
  }

  public step(input: FloraRodStepInput): void {
    const rawDt = input.dt;
    if (!Number.isFinite(rawDt) || rawDt <= 0) return;
    const dt = Math.min(0.05, rawDt);
    const dtSq = dt * dt;

    if (input.growthScale !== undefined && Math.abs(input.growthScale - this.growthScale) > 1e-4) {
      this.syncAnchor(
        this.rootX,
        this.rootY,
        this.rootZ,
        this.minY,
        this.maxY,
        input.growthScale,
        this.swayStrength
      );
    }

    const hTotal = this.effectiveHeight;
    const segLen = hTotal / PLANT_ROD_SEGMENTS;
    const swayGain = this.swayStrength;
    const flexNorm = Math.min(1.0, swayGain);
    // Stiffer corals/stems rebound briskly; flexible kelp trails gently.
    const restoringK = 18.0 * (1.28 - 0.62 * flexNorm);
    const damping = Math.pow(0.905 + 0.025 * flexNorm, dt * REFERENCE_STEP_HZ);
    const flowGain = 14.0 * (0.45 + swayGain * 1.65);
    const turb = Math.max(0, Math.min(1.5, input.turbulence));
    const t = input.elapsedTime;
    const iwField = input.internalWaveField;
    const iwTime = input.internalWaveTime ?? t;
    const vortices = input.vortices;
    const colliders = input.colliders;
    const colliderCount = Math.min(
      colliders ? colliders.length : 0,
      input.colliderCount ?? (colliders ? colliders.length : 0)
    );

    // 1. Pin root node strictly
    this.pos[0] = this.rootX;
    this.pos[1] = this.rootY;
    this.pos[2] = this.rootZ;
    this.prevPos[0] = this.rootX;
    this.prevPos[1] = this.rootY;
    this.prevPos[2] = this.rootZ;

    // 2. Verlet integration with buoyant restoring, fluid forcing & deterministic gusts
    for (let i = 1; i < PLANT_ROD_NODE_COUNT; i++) {
      const i3 = i * 3;
      const h = i / PLANT_ROD_SEGMENTS;
      const hWeight = 0.25 + 0.75 * h;

      let px = this.pos[i3 + 0];
      let py = this.pos[i3 + 1];
      let pz = this.pos[i3 + 2];
      const ppx = this.prevPos[i3 + 0];
      const ppy = this.prevPos[i3 + 1];
      const ppz = this.prevPos[i3 + 2];

      if (!Number.isFinite(px) || !Number.isFinite(py) || !Number.isFinite(pz)) {
        this.reset();
        return;
      }

      const vx = (px - ppx) * damping;
      const vy = (py - ppy) * damping;
      const vz = (pz - ppz) * damping;

      // Buoyant/elastic upright restoring force toward rest position
      const rx = this.restPos[i3 + 0];
      const ry = this.restPos[i3 + 1];
      const rz = this.restPos[i3 + 2];
      let ax = (rx - px) * restoringK;
      let ay = (ry - py) * restoringK * 1.15;
      let az = (rz - pz) * restoringK;

      // Ambient current + smooth deterministic multi-frequency hydrodynamic gust
      const phase = this.phaseSeed + h * 1.85;
      const gustX =
        Math.sin(t * 1.18 + phase) * 0.65 + Math.sin(t * 2.43 + phase * 1.37) * 0.35;
      const gustZ =
        Math.cos(t * 0.94 + phase * 1.13) * 0.65 + Math.sin(t * 2.11 - phase * 0.89) * 0.35;
      const gustScale = (0.45 + turb * 2.2) * swayGain * hWeight * 5.2;

      ax += input.flowX * flowGain * hWeight + gustX * gustScale + (input.impulseX ?? 0) * hWeight * 6.5;
      ay += input.flowY * flowGain * 0.35 * hWeight + (input.impulseY ?? 0) * hWeight * 2.5;
      az += input.flowZ * flowGain * hWeight + gustZ * gustScale + (input.impulseZ ?? 0) * hWeight * 6.5;

      // Mode-1 internal wave velocity sampled at the rod node
      if (iwField) {
        const iw = iwField.evaluateAt(px, py, pz, iwTime, this.iwScratch, false);
        ax += iw.vx * flowGain * 0.65 * hWeight;
        ay += iw.vy * flowGain * 0.25 * hWeight;
        az += iw.vz * flowGain * 0.65 * hWeight;
      }

      // Interactive fluid vortices (stirred water tool & wake swirls)
      if (vortices && vortices.length > 0) {
        for (let vi = 0; vi < vortices.length; vi++) {
          const v = vortices[vi]!;
          const maxAge = Math.max(0.05, v.maxAge);
          if (v.age >= maxAge) continue;
          const range = Math.max(0.5, v.radius * 1.45);
          const dx = px - v.x;
          const dy = py - v.y;
          const dz = pz - v.z;
          const dSq = dx * dx + dy * dy + dz * dz;
          if (dSq >= range * range) continue;
          const d = Math.sqrt(Math.max(1e-4, dSq));
          const falloff = (1.0 - d / range) * (1.0 - v.age / maxAge);
          const swirlPower = v.strength * falloff * hWeight * 8.5;
          const invD = 1.0 / d;
          // Tangential swirl around Y axis plus linear vortex drift
          ax += (-dz * invD * 0.75 + v.vx * 0.45) * swirlPower;
          ay += v.vy * 0.2 * swirlPower;
          az += (dx * invD * 0.75 + v.vz * 0.45) * swirlPower;
        }
      }

      this.prevPos[i3 + 0] = px;
      this.prevPos[i3 + 1] = py;
      this.prevPos[i3 + 2] = pz;

      px += vx + ax * dtSq;
      py += vy + ay * dtSq;
      pz += vz + az * dtSq;

      this.pos[i3 + 0] = px;
      this.pos[i3 + 1] = py;
      this.pos[i3 + 2] = pz;
    }

    // 3. PBD distance constraints + collider parting + seabed floor clamp
    const floorY = this.rootY - 0.12;
    for (let iter = 0; iter < DEFAULT_CONSTRAINT_ITERATIONS; iter++) {
      this.pos[0] = this.rootX;
      this.pos[1] = this.rootY;
      this.pos[2] = this.rootZ;

      for (let i = 1; i < PLANT_ROD_NODE_COUNT; i++) {
        const i3 = i * 3;
        const p3 = (i - 1) * 3;

        // Analytic sphere-collider parting inside the constraint loop
        if (iter === 0 && colliders && colliderCount > 0) {
          let px = this.pos[i3 + 0];
          let py = this.pos[i3 + 1];
          let pz = this.pos[i3 + 2];
          for (let ci = 0; ci < colliderCount; ci++) {
            const col = colliders[ci]!;
            const radius = col.w;
            if (radius <= 0.01) continue;
            const outerR = radius * 1.45;
            const dx = px - col.x;
            const dy = py - col.y;
            const dz = pz - col.z;
            const dSq = dx * dx + dy * dy + dz * dz;
            if (dSq >= outerR * outerR) continue;
            const d = Math.sqrt(Math.max(1e-5, dSq));
            const push = (outerR - d) * 0.65;
            const invD = 1.0 / d;
            px += dx * invD * push;
            py += dy * invD * push * 0.35;
            pz += dz * invD * push;
          }
          this.pos[i3 + 0] = px;
          this.pos[i3 + 1] = py;
          this.pos[i3 + 2] = pz;
        }

        const ax = this.pos[p3 + 0];
        const ay = this.pos[p3 + 1];
        const az = this.pos[p3 + 2];
        const bx = this.pos[i3 + 0];
        const by = this.pos[i3 + 1];
        const bz = this.pos[i3 + 2];

        const dx = bx - ax;
        const dy = by - ay;
        const dz = bz - az;
        const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
        if (dist > 1e-5) {
          const diff = (dist - segLen) / dist;
          // Root segment is fully pinned; distal segments split correction gently
          if (i === 1) {
            this.pos[i3 + 0] = bx - dx * diff;
            this.pos[i3 + 1] = by - dy * diff;
            this.pos[i3 + 2] = bz - dz * diff;
          } else {
            const wPrev = 0.2;
            const wCurr = 0.8;
            this.pos[p3 + 0] = ax + dx * diff * wPrev;
            this.pos[p3 + 1] = ay + dy * diff * wPrev;
            this.pos[p3 + 2] = az + dz * diff * wPrev;
            if (this.pos[p3 + 1] < floorY) {
              this.pos[p3 + 1] = floorY;
            }
            this.pos[i3 + 0] = bx - dx * diff * wCurr;
            this.pos[i3 + 1] = by - dy * diff * wCurr;
            this.pos[i3 + 2] = bz - dz * diff * wCurr;
          }
        }

        if (this.pos[i3 + 1] < floorY) {
          this.pos[i3 + 1] = floorY;
        }
      }
    }

    // 4. Recompute bounded world-space node displacement offsets (root strictly 0)
    this.offsets[0] = 0;
    this.offsets[1] = 0;
    this.offsets[2] = 0;
    const maxOffSq = MAX_PLANT_ROD_OFFSET * MAX_PLANT_ROD_OFFSET;
    for (let i = 1; i < PLANT_ROD_NODE_COUNT; i++) {
      const i3 = i * 3;
      let ox = this.pos[i3 + 0] - this.restPos[i3 + 0];
      let oy = this.pos[i3 + 1] - this.restPos[i3 + 1];
      let oz = this.pos[i3 + 2] - this.restPos[i3 + 2];
      const oSq = ox * ox + oy * oy + oz * oz;
      if (oSq > maxOffSq) {
        const s = MAX_PLANT_ROD_OFFSET / Math.sqrt(oSq);
        ox *= s;
        oy *= s;
        oz *= s;
      }
      this.offsets[i3 + 0] = ox;
      this.offsets[i3 + 1] = oy;
      this.offsets[i3 + 2] = oz;
    }
  }

  public getNodeOffset(index: number): { x: number; y: number; z: number } {
    const i = Math.max(0, Math.min(PLANT_ROD_SEGMENTS, index)) * 3;
    return {
      x: this.offsets[i + 0]!,
      y: this.offsets[i + 1]!,
      z: this.offsets[i + 2]!,
    };
  }

  public writeOffsetsToVectorArray(out: readonly Vector3LikeMut[]): void {
    const count = Math.min(out.length, PLANT_ROD_NODE_COUNT);
    for (let i = 0; i < count; i++) {
      const i3 = i * 3;
      out[i]!.set(this.offsets[i3 + 0]!, this.offsets[i3 + 1]!, this.offsets[i3 + 2]!);
    }
  }
}

interface FloraRodPoolEntry {
  chain: FloraRodChain;
  lastStepStamp: number;
  lastSeenStamp: number;
}

/**
 * Shared pool of Verlet plant rods keyed by plant root & height span so a
 * plant's stem mesh and attached leaf/polyp splats always share one physical
 * rod and simulate exactly once per frame.
 */
export class FloraRodPool {
  private readonly entries = new Map<string, FloraRodPoolEntry>();
  private frameStamp = 0;

  public beginFrame(): void {
    this.frameStamp++;
    if ((this.frameStamp & 255) === 0) {
      this.pruneStale(360);
    }
  }

  public getOrCreate(spec: FloraRodSpec): FloraRodChain {
    const key = buildRodKey(spec.rootX, spec.rootZ, spec.minY, spec.maxY);
    let entry = this.entries.get(key);
    if (!entry) {
      entry = {
        chain: new FloraRodChain(spec),
        lastStepStamp: -1,
        lastSeenStamp: this.frameStamp,
      };
      this.entries.set(key, entry);
    } else {
      entry.lastSeenStamp = this.frameStamp;
    }
    return entry.chain;
  }

  /**
   * Ensures the rod for `spec` is stepped at most once during the current frame,
   * syncs its anchor/growth, and writes the latest offsets into `outOffsets`.
   */
  public stepOnceAndWrite(
    spec: FloraRodSpec,
    input: FloraRodStepInput,
    outOffsets: readonly Vector3LikeMut[]
  ): FloraRodChain {
    const key = buildRodKey(spec.rootX, spec.rootZ, spec.minY, spec.maxY);
    let entry = this.entries.get(key);
    if (!entry) {
      entry = {
        chain: new FloraRodChain(spec),
        lastStepStamp: -1,
        lastSeenStamp: this.frameStamp,
      };
      this.entries.set(key, entry);
    }
    entry.lastSeenStamp = this.frameStamp;

    if (entry.lastStepStamp !== this.frameStamp) {
      entry.chain.syncAnchor(
        spec.rootX,
        spec.rootY,
        spec.rootZ,
        spec.minY,
        spec.maxY,
        spec.growthScale ?? input.growthScale ?? entry.chain.growthScale,
        spec.swayStrength
      );
      entry.chain.step(input);
      entry.lastStepStamp = this.frameStamp;
    }

    entry.chain.writeOffsetsToVectorArray(outOffsets);
    return entry.chain;
  }

  public get size(): number {
    return this.entries.size;
  }

  public pruneStale(maxIdleFrames: number): number {
    let removed = 0;
    for (const [key, entry] of this.entries.entries()) {
      if (this.frameStamp - entry.lastSeenStamp > maxIdleFrames) {
        this.entries.delete(key);
        removed++;
      }
    }
    return removed;
  }

  public reset(): void {
    this.entries.clear();
    this.frameStamp = 0;
  }
}

function buildRodKey(rootX: number, rootZ: number, minY: number, maxY: number): string {
  return `${Math.round(rootX * 50)}:${Math.round(rootZ * 50)}:${Math.round(minY * 50)}:${Math.round(maxY * 50)}`;
}
