/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Zero-allocation analytic sphere-collider proxy for live WebGL flora parting.
 * Selects the closest moving fish and benthic fauna around each plant cluster's
 * root origin and packs them into a fixed `vec4[MAX_FLORA_COLLIDERS]` uniform.
 */

import * as THREE from 'three';

export const MAX_FLORA_COLLIDERS = 8;

export interface FloraColliderSource {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly radius: number;
}

/**
 * Reusable selector buffer keeping zero heap allocations per frame.
 */
export class FloraColliderSelector {
  private readonly bestDistSq = new Float32Array(MAX_FLORA_COLLIDERS);
  private readonly bestX = new Float32Array(MAX_FLORA_COLLIDERS);
  private readonly bestY = new Float32Array(MAX_FLORA_COLLIDERS);
  private readonly bestZ = new Float32Array(MAX_FLORA_COLLIDERS);
  private readonly bestR = new Float32Array(MAX_FLORA_COLLIDERS);
  private candX = new Float32Array(256);
  private candY = new Float32Array(256);
  private candZ = new Float32Array(256);
  private candR = new Float32Array(256);
  private candCount = 0;
  private count = 0;

  private ensureCandidateCapacity(needed: number): void {
    if (needed <= this.candX.length) return;
    let nextCap = this.candX.length * 2;
    while (nextCap < needed) nextCap *= 2;
    this.candX = new Float32Array(nextCap);
    this.candY = new Float32Array(nextCap);
    this.candZ = new Float32Array(nextCap);
    this.candR = new Float32Array(nextCap);
  }

  /**
   * Filter visible boids and benthic entities into reusable flat scratch arrays
   * once per frame so multiple plant materials share the same O(N) pass.
   */
  public prepareFrame(
    boids: ReadonlyArray<{ x: number; y: number; z: number; scale?: number; temporalAlpha?: number }>,
    microEntities: ReadonlyArray<{ x: number; y: number; z: number; sizeScale?: number; scale?: number }>
  ): number {
    this.ensureCandidateCapacity(boids.length + microEntities.length);
    let write = 0;

    for (let i = 0; i < boids.length; i++) {
      const b = boids[i]!;
      if (b.temporalAlpha !== undefined && b.temporalAlpha <= 0.05) continue;
      this.candX[write] = b.x;
      this.candY[write] = b.y;
      this.candZ[write] = b.z;
      this.candR[write] = 0.55 + Math.max(0.2, b.scale ?? 0.5) * 0.45;
      write++;
    }

    for (let i = 0; i < microEntities.length; i++) {
      const e = microEntities[i]!;
      this.candX[write] = e.x;
      this.candY[write] = e.y;
      this.candZ[write] = e.z;
      this.candR[write] = 0.45 + Math.max(0.2, e.sizeScale ?? e.scale ?? 0.6) * 0.35;
      write++;
    }

    this.candCount = write;
    return write;
  }

  /**
   * Populate `targetUniform` from the candidate arrays populated by `prepareFrame`.
   */
  public selectNearestFromPrepared(
    rootX: number,
    rootY: number,
    rootZ: number,
    maxRange: number,
    targetUniform: THREE.Vector4[]
  ): number {
    this.count = 0;
    const maxRangeSq = maxRange * maxRange;

    for (let i = 0; i < this.candCount; i++) {
      const x = this.candX[i]!;
      const y = this.candY[i]!;
      const z = this.candZ[i]!;
      const dx = x - rootX;
      const dy = y - rootY;
      const dz = z - rootZ;
      const dSq = dx * dx + dy * dy + dz * dz;
      if (dSq > maxRangeSq) continue;

      // Insertion into fixed-size ascending buffer.
      let insertAt = this.count;
      if (insertAt < MAX_FLORA_COLLIDERS) {
        this.count++;
      } else if (dSq >= this.bestDistSq[MAX_FLORA_COLLIDERS - 1]!) {
        continue;
      } else {
        insertAt = MAX_FLORA_COLLIDERS - 1;
      }
      while (insertAt > 0 && dSq < this.bestDistSq[insertAt - 1]!) {
        this.bestDistSq[insertAt] = this.bestDistSq[insertAt - 1]!;
        this.bestX[insertAt] = this.bestX[insertAt - 1]!;
        this.bestY[insertAt] = this.bestY[insertAt - 1]!;
        this.bestZ[insertAt] = this.bestZ[insertAt - 1]!;
        this.bestR[insertAt] = this.bestR[insertAt - 1]!;
        insertAt--;
      }
      this.bestDistSq[insertAt] = dSq;
      this.bestX[insertAt] = x;
      this.bestY[insertAt] = y;
      this.bestZ[insertAt] = z;
      this.bestR[insertAt] = this.candR[i]!;
    }

    for (let i = 0; i < targetUniform.length && i < MAX_FLORA_COLLIDERS; i++) {
      if (i < this.count) {
        targetUniform[i]!.set(this.bestX[i]!, this.bestY[i]!, this.bestZ[i]!, this.bestR[i]!);
      } else {
        targetUniform[i]!.set(0, -999, 0, 0);
      }
    }
    return this.count;
  }

  /**
   * Populate `targetUniform` (`THREE.Vector4[]` of length MAX_FLORA_COLLIDERS)
   * with the closest moving organisms within `maxRange` of `(rootX, rootY, rootZ)`.
   * Returns the active collider count written.
   */
  public selectNearest(
    rootX: number,
    rootY: number,
    rootZ: number,
    maxRange: number,
    boids: ReadonlyArray<{ x: number; y: number; z: number; scale?: number; temporalAlpha?: number }>,
    microEntities: ReadonlyArray<{ x: number; y: number; z: number; sizeScale?: number; scale?: number }>,
    targetUniform: THREE.Vector4[]
  ): number {
    this.prepareFrame(boids, microEntities);
    return this.selectNearestFromPrepared(rootX, rootY, rootZ, maxRange, targetUniform);
  }
}

export function createEmptyFloraColliderUniforms(): THREE.Vector4[] {
  const arr: THREE.Vector4[] = [];
  for (let i = 0; i < MAX_FLORA_COLLIDERS; i++) {
    arr.push(new THREE.Vector4(0, -999, 0, 0));
  }
  return arr;
}
