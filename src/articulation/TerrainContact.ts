/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Explicit registry for static, walkable Three.js surfaces. Only geometry
 * registered by the scene owner is queried; decorative coral/grass is never
 * silently promoted to a physical support surface.
 */

import * as THREE from 'three';
import { acceleratedRaycast, computeBoundsTree, disposeBoundsTree } from 'three-mesh-bvh';

type BVHGeometry = THREE.BufferGeometry & { boundsTree?: unknown };
type BVHMesh = THREE.Mesh & { raycast: typeof acceleratedRaycast };

export interface TerrainContactHit {
  readonly point: THREE.Vector3;
  readonly normal: THREE.Vector3;
  object: THREE.Mesh | null;
  distance: number;
}

/** A terrain hit is a crab support only when explicitly registered and height-resolved. */
export function isCrabWalkableSurfaceHit(
  hit: TerrainContactHit | null,
  resolvedY: number,
  tolerance = 0.06
): boolean {
  return !!hit && hit.object?.userData.crabWalkableSurface === true &&
    Math.abs(hit.point.y - resolvedY) <= tolerance;
}

export class TerrainContactIndex {
  private readonly meshes: THREE.Mesh[] = [];
  private readonly ownedGeometries = new Set<THREE.BufferGeometry>();
  private readonly raycaster = new THREE.Raycaster();
  private readonly intersections: THREE.Intersection[] = [];
  private readonly normalMatrix = new THREE.Matrix3();
  private readonly origin = new THREE.Vector3();
  private readonly direction = new THREE.Vector3(0, -1, 0);
  private readonly hit: TerrainContactHit = {
    point: new THREE.Vector3(),
    normal: new THREE.Vector3(0, 1, 0),
    object: null,
    distance: 0,
  };

  constructor() {
    // Standard three-mesh-bvh integration. The accelerated method falls back
    // to ordinary mesh raycasting for geometry without a bounds tree.
    (THREE.Mesh.prototype as unknown as BVHMesh).raycast = acceleratedRaycast;
  }

  public register(mesh: THREE.Mesh): void {
    if (this.meshes.includes(mesh)) return;
    // Registration is the explicit walkability declaration consumed by the
    // contact classifier. Keep the marker on the same mesh returned by raycast.
    mesh.userData.crabWalkableSurface = true;
    const geometry = mesh.geometry as BVHGeometry;
    if (!geometry.boundsTree) {
      computeBoundsTree.call(geometry);
      this.ownedGeometries.add(geometry);
    }
    this.meshes.push(mesh);
  }

  public refit(mesh: THREE.Mesh): void {
    if (!this.meshes.includes(mesh)) return;
    const tree = (mesh.geometry as BVHGeometry).boundsTree as { refit?: () => void } | undefined;
    tree?.refit?.();
  }

  public unregister(mesh: THREE.Mesh): void {
    const index = this.meshes.indexOf(mesh);
    if (index >= 0) this.meshes.splice(index, 1);
  }

  /**
   * Casts a bounded downward ray. Returned vectors and hit record are reused;
   * callers must consume/copy them before the next query.
   */
  public raycastDown(
    x: number,
    originY: number,
    z: number,
    maxDistance = 8,
    minUpDot = 0.55
  ): TerrainContactHit | null {
    if (this.meshes.length === 0 || !(maxDistance > 0)) return null;
    for (const mesh of this.meshes) mesh.updateWorldMatrix(true, false);
    this.origin.set(x, originY, z);
    this.raycaster.set(this.origin, this.direction);
    this.raycaster.near = 0;
    this.raycaster.far = maxDistance;
    this.intersections.length = 0;
    this.raycaster.intersectObjects(this.meshes, false, this.intersections);

    for (const intersection of this.intersections) {
      if (!intersection.face) continue;
      this.normalMatrix.getNormalMatrix(intersection.object.matrixWorld);
      this.hit.normal.copy(intersection.face.normal).applyMatrix3(this.normalMatrix).normalize();
      if (this.hit.normal.y < minUpDot) continue;
      this.hit.point.copy(intersection.point);
      this.hit.object = intersection.object as THREE.Mesh;
      this.hit.distance = intersection.distance;
      return this.hit;
    }
    return null;
  }

  /**
   * Search a fixed, deterministic neighbourhood for a reachable point on the
   * exact same registered support mesh. This is intended for swing commitment
   * only; it is not a per-frame terrain planner. The returned hit uses the
   * index's reusable storage and must be consumed before another query.
   */
  public findReachablePointOnSupport(
    x: number,
    z: number,
    support: THREE.Mesh,
    anchor: THREE.Vector3,
    maxReach: number,
    searchRadius = 0.16
  ): TerrainContactHit | null {
    if (!this.meshes.includes(support) || !(maxReach > 0) || !(searchRadius > 0)) return null;
    const queryOriginY = anchor.y + maxReach + 0.5;
    const queryDistance = maxReach * 2 + 1;
    const maxReachSq = maxReach * maxReach;
    let bestX = 0;
    let bestZ = 0;
    let bestOffsetSq = Number.POSITIVE_INFINITY;

    // Two fixed radii × eight directions: bounded work, stable tie-breaking,
    // and no candidate-array allocation. The nearest reachable same-mesh
    // point wins; adjacent meshes are never treated as interchangeable.
    for (let ring = 1; ring <= 2; ring++) {
      const radius = searchRadius * ring / 2;
      for (let directionIndex = 0; directionIndex < 8; directionIndex++) {
        const angle = directionIndex * Math.PI / 4;
        const candidateX = x + Math.cos(angle) * radius;
        const candidateZ = z + Math.sin(angle) * radius;
        const hit = this.raycastDown(candidateX, queryOriginY, candidateZ, queryDistance);
        if (!hit || hit.object !== support) continue;

        const dx = hit.point.x - anchor.x;
        const dy = hit.point.y - anchor.y;
        const dz = hit.point.z - anchor.z;
        if (dx * dx + dy * dy + dz * dz > maxReachSq) continue;
        const offsetX = hit.point.x - x;
        const offsetZ = hit.point.z - z;
        const offsetSq = offsetX * offsetX + offsetZ * offsetZ;
        // Treat numerically equal radii as ties so iteration order remains the
        // deterministic tie-break rather than floating-point trig noise.
        if (offsetSq < bestOffsetSq - 1e-12) {
          bestOffsetSq = offsetSq;
          bestX = hit.point.x;
          bestZ = hit.point.z;
        }
      }
    }

    return Number.isFinite(bestOffsetSq)
      ? this.raycastDown(bestX, queryOriginY, bestZ, queryDistance)
      : null;
  }

  public dispose(): void {
    this.meshes.length = 0;
    for (const geometry of this.ownedGeometries) {
      disposeBoundsTree.call(geometry);
    }
    this.ownedGeometries.clear();
    this.intersections.length = 0;
  }
}
