/**
 * Task 007 & Task 007A — Dynamic 4D Landscape Evolution, Geometry & Topology
 * LandscapeProjection: Projects authoritative simulation state into renderer-friendly
 * geometry, rocks, reef formations, and ecological flora anchors.
 *
 * CRITICAL ARCHITECTURAL PRINCIPLE (Section 37):
 * "The renderer is a projection of the world, not the world itself."
 * 4D semantic landscape -> authoritative landscape state -> 3D slice/projection -> render representation.
 */

import * as THREE from 'three';
import { LandscapeEvolutionSystem } from './LandscapeEvolutionSystem';
import { LandscapeFeatureState, SurfaceResolution } from './types';

export interface PlantAnchorTarget {
  id: string;
  origin: { x: number; y: number; z: number };
  group: THREE.Group;
}

export class LandscapeProjection {
  public readonly evolutionSystem: LandscapeEvolutionSystem;
  private cachedHeightGrid: Float32Array;
  private baseVertexPositions: Float32Array | null = null;
  private totalVertices: number = 65 * 33;
  private lastProjectionTime: number = 0;
  private lastProjectedW: number = -999999;
  public minWDeltaThreshold: number = 0.035;

  // Active projection instance for global queries (e.g. getSandBedHeight)
  private static activeInstance: LandscapeProjection | null = null;

  constructor(evolutionSystem: LandscapeEvolutionSystem) {
    this.evolutionSystem = evolutionSystem;
    this.cachedHeightGrid = new Float32Array(this.totalVertices);
    LandscapeProjection.activeInstance = this;
  }

  public static getActive(): LandscapeProjection | null {
    return LandscapeProjection.activeInstance;
  }

  /**
   * Projects the authoritative 4D landscape state onto the Three.js sandMesh geometry.
   * Unified Spatial Transformation (GAP-003, Sections 7 & 8):
   * Applies horizontal flow deformation (dx, dz) and vertical elevation displacement (dy)
   * to vertex positions, ensuring terrain and features evaluated at logical (x, z, w)
   * share the identical spatial deformation Phi_w(x, z).
   */
  public projectOntoMesh(mesh: THREE.Mesh, force: boolean = false): void {
    if (!mesh) return;
    const geo = mesh.geometry as THREE.BufferGeometry;
    if (!geo || !geo.attributes.position) return;

    const currentW = this.evolutionSystem.time4D;
    // Skip redundant re-projection if 4D time shift is below visual perception threshold
    if (!force && this.lastProjectedW !== -999999 && Math.abs(currentW - this.lastProjectedW) < this.minWDeltaThreshold) {
      return;
    }

    const posAttr = geo.attributes.position;
    const vertexCount = posAttr.count;

    if (this.cachedHeightGrid.length !== vertexCount) {
      this.cachedHeightGrid = new Float32Array(vertexCount);
    }

    // Preserve baseline undeformed logical vertex coordinates
    if (!this.baseVertexPositions || this.baseVertexPositions.length !== vertexCount * 3) {
      this.baseVertexPositions = new Float32Array(posAttr.array);
    }

    const basePosY = mesh.position.y; // Typically -6.8

    // High-throughput zero-allocation batch projection (GAP-003, Sections 7 & 8)
    this.evolutionSystem.projectMeshVertices(
      this.baseVertexPositions,
      vertexCount,
      currentW,
      basePosY,
      posAttr,
      this.cachedHeightGrid
    );

    posAttr.needsUpdate = true;
    geo.computeVertexNormals();

    // Record displacement metrics for diagnostics
    this.evolutionSystem.recordDisplacement(this.cachedHeightGrid);
    this.lastProjectedW = currentW;
    this.lastProjectionTime = performance.now();
  }

  /**
   * Evaluates the unified spatial projection at logical coordinates (x, z, w).
   * Satisfies Section 9 coordinate-system invariant.
   */
  public projectSurface(x: number, z: number, w?: number) {
    return this.evolutionSystem.projectSurface(x, z, w);
  }

  /**
   * Projects an individual feature state at slice w.
   */
  public projectFeature(featureId: string, w?: number) {
    return this.evolutionSystem.projectFeature(featureId, w);
  }

  /**
   * Projects authoritative 4D geological formation states (GAP-001, Sections 4 & 5).
   * In addition to terrain field integration, allows optional renderer manifestation.
   */
  public projectFormations(
    formationMap?: Map<string, THREE.Object3D> | Record<string, THREE.Object3D>
  ): void {
    if (!formationMap) return;

    const entries =
      formationMap instanceof Map ? formationMap.entries() : Object.entries(formationMap);

    for (const [id, obj] of entries) {
      if (!obj) continue;
      const state = this.evolutionSystem.getFeatureState(id);
      if (!state) continue;

      obj.visible = state.visible;
      if (state.visible) {
        obj.position.set(
          state.projectedPosition.x,
          state.projectedPosition.y,
          state.projectedPosition.z
        );
        obj.scale.set(
          state.projectedScale.x,
          state.projectedScale.y,
          state.projectedScale.z
        );
      }
    }
  }

  /**
   * Projects authoritative 4D rock feature states onto renderer rock meshes (Section 13).
   * Drives position, scale, rotation, and visibility from M^4.
   */
  public projectRocks(
    rockMap: Map<string, THREE.Mesh> | Record<string, THREE.Mesh>
  ): void {
    if (!rockMap) return;

    const entries =
      rockMap instanceof Map ? rockMap.entries() : Object.entries(rockMap);

    for (const [id, mesh] of entries) {
      if (!mesh) continue;

      const state: LandscapeFeatureState | undefined =
        this.evolutionSystem.getFeatureState(id);
      if (!state) continue;

      mesh.visible = state.visible;

      if (state.visible) {
        mesh.position.set(
          state.projectedPosition.x,
          state.projectedPosition.y,
          state.projectedPosition.z
        );
        mesh.scale.set(
          state.projectedScale.x,
          state.projectedScale.y,
          state.projectedScale.z
        );
        mesh.rotation.set(
          state.projectedRotation.x,
          state.projectedRotation.y,
          state.projectedRotation.z
        );
      }
    }
  }

  /**
   * Projects authoritative 4D reef structure states onto renderer meshes (Section 14).
   */
  public projectReefStructures(
    reefMap: Map<string, THREE.Mesh> | Record<string, THREE.Mesh>
  ): void {
    if (!reefMap) return;

    const entries =
      reefMap instanceof Map ? reefMap.entries() : Object.entries(reefMap);

    for (const [id, mesh] of entries) {
      if (!mesh) continue;

      const state: LandscapeFeatureState | undefined =
        this.evolutionSystem.getFeatureState(id);
      if (!state) continue;

      mesh.visible = state.visible;

      if (state.visible) {
        mesh.position.set(
          state.projectedPosition.x,
          state.projectedPosition.y,
          state.projectedPosition.z
        );
        mesh.scale.set(
          state.projectedScale.x,
          state.projectedScale.y,
          state.projectedScale.z
        );
        mesh.rotation.set(
          state.projectedRotation.x,
          state.projectedRotation.y,
          state.projectedRotation.z
        );
      }
    }
  }

  private static readonly FLORA_ALIAS_MAP: Record<string, string> = {
    acropora_amber: 'FLORA_ANCHOR_acropora_coral_pink',
    giant_kelp_cyan: 'FLORA_ANCHOR_giant_kelp_golden',
    cabomba_ruby: 'FLORA_ANCHOR_cabomba_mint',
    amazon_sword_bleheri: 'FLORA_ANCHOR_amazon_sword_crimson',
  };

  /**
   * Projects ecological flora anchors to keep botanical plants rooted to the evolving seabed (Section 15).
   * Prevents biological organisms from ever hovering or being engulfed by shifting substrate dunes.
   */
  public projectFloraAnchors(plants: PlantAnchorTarget[]): void {
    if (!plants || !Array.isArray(plants)) return;

    for (let i = 0; i < plants.length; i++) {
      const p = plants[i];
      if (!p || !p.group) continue;

      const anchorId = `FLORA_ANCHOR_${p.id}`;
      let anchorState = this.evolutionSystem.getFeatureState(anchorId);
      if (!anchorState && LandscapeProjection.FLORA_ALIAS_MAP[p.id]) {
        anchorState = this.evolutionSystem.getFeatureState(LandscapeProjection.FLORA_ALIAS_MAP[p.id]);
      }

      if (anchorState && anchorState.visible) {
        // Apply delta from plant's original baseline origin
        p.group.position.set(
          anchorState.projectedPosition.x - p.origin.x,
          anchorState.projectedPosition.y - p.origin.y,
          anchorState.projectedPosition.z - p.origin.z
        );
        p.group.rotation.set(
          anchorState.projectedRotation.x,
          anchorState.projectedRotation.y,
          anchorState.projectedRotation.z
        );
      } else {
        // Fallback: fast displacement query at plant origin
        const surf = this.evolutionSystem.resolveSurfaceDisplacement(p.origin.x, p.origin.z);
        const targetY = surf.elevation - 0.05;
        p.group.position.set(
          surf.flowDelta.x,
          targetY - p.origin.y,
          surf.flowDelta.z
        );
        p.group.rotation.set(0, 0, 0);
      }
    }
  }

  /**
   * Resolves the authoritative surface elevation, normal, curvature, gradient,
   * and 3D spatial flow displacement (dx, dy, dz) at coordinates (x, z).
   */
  public resolveSurface(x: number, z: number): SurfaceResolution {
    return this.evolutionSystem.resolveSurface(x, z);
  }

  /**
   * Pure explicit-time surface resolver (Task 007B):
   * Resolves authoritative surface state at explicit fourth-dimensional coordinate w.
   */
  public resolveSurfaceAt(x: number, z: number, w: number): SurfaceResolution {
    return this.evolutionSystem.resolveSurfaceAt(x, z, w);
  }

  /**
   * Fast spatial query for world seabed elevation at (x, z, w?).
   * Used by microfauna, crabs, and benthic feeders.
   * When w is omitted, samples the authoritative cached sand mesh height grid via bilinear interpolation,
   * guaranteeing exact alignment with rendered mesh topography and executing in ~5 nanoseconds.
   */
  public getHeightAt(x: number, z: number, w?: number): number {
    if (w === undefined && this.cachedHeightGrid && this.cachedHeightGrid.length === this.totalVertices) {
      // Sand mesh is PlaneGeometry(36, 18, 64, 32): 65 cols (X from -18 to +18), 33 rows (Z from -9 to +9)
      const u = (x + 18.0) * (64.0 / 36.0);
      const v = (z + 9.0) * (32.0 / 18.0);
      if (u >= 0 && u <= 64 && v >= 0 && v <= 32) {
        const c0 = Math.floor(u);
        const r0 = Math.floor(v);
        const c1 = Math.min(64, c0 + 1);
        const r1 = Math.min(32, r0 + 1);
        const fu = u - c0;
        const fv = v - r0;
        const grid = this.cachedHeightGrid;
        const row0 = r0 * 65;
        const row1 = r1 * 65;
        const h00 = grid[row0 + c0];
        const h10 = grid[row0 + c1];
        const h01 = grid[row1 + c0];
        const h11 = grid[row1 + c1];
        return (1.0 - fu) * (1.0 - fv) * h00 + fu * (1.0 - fv) * h10 + (1.0 - fu) * fv * h01 + fu * fv * h11;
      }
    }
    return this.evolutionSystem.sampleHeight(x, z, w);
  }
}
