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
import { VolumetricEcologyField } from '../space/fields/VolumetricEcologyField';

export interface PlantAnchorTarget {
  id: string;
  origin: { x: number; y: number; z: number };
  group: THREE.Group;
}

export interface TubeSpongeAnchorTarget {
  mesh: THREE.Mesh;
  x: number;
  z: number;
  height: number;
}

export class LandscapeProjection {
  public readonly evolutionSystem: LandscapeEvolutionSystem;
  private cachedHeightGrid: Float32Array;
  private baseVertexPositions: Float32Array | null = null;
  private totalVertices: number = 65 * 33;
  private meshGridCols: number = 64;
  private meshGridRows: number = 32;
  private meshMinX: number = -14.18;
  private meshWidth: number = 28.36;
  private meshMinZ: number = -6.18;
  private meshDepth: number = 12.36;
  private lastProjectionTime: number = 0;
  private lastProjectedW: number = -999999;
  public minWDeltaThreshold: number = 0.035;
  public volumetricField?: VolumetricEcologyField;
  private erosionFrameCounter: number = 0;

  // Active projection instance for global queries (e.g. getSandBedHeight)
  private static activeInstance: LandscapeProjection | null = null;

  constructor(evolutionSystem: LandscapeEvolutionSystem) {
    this.evolutionSystem = evolutionSystem;
    this.cachedHeightGrid = new Float32Array(this.totalVertices);
    LandscapeProjection.activeInstance = this;
  }

  public attachVolumetricField(field: VolumetricEcologyField): void {
    this.volumetricField = field;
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
    const wShifted =
      this.lastProjectedW === -999999 ||
      Math.abs(currentW - this.lastProjectedW) >= this.minWDeltaThreshold;
    this.erosionFrameCounter++;
    const erosionRefresh = Boolean(this.volumetricField) && this.erosionFrameCounter % 4 === 0;

    // Skip redundant re-projection if 4D time shift and erosion refresh are below threshold
    if (!force && !wShifted && !erosionRefresh) {
      return;
    }

    const posAttr = geo.attributes.position;
    const vertexCount = posAttr.count;

    if (this.cachedHeightGrid.length !== vertexCount) {
      this.cachedHeightGrid = new Float32Array(vertexCount);
    }

    // Preserve baseline undeformed logical vertex coordinates and grid bounds
    if (!this.baseVertexPositions || this.baseVertexPositions.length !== vertexCount * 3) {
      this.baseVertexPositions = new Float32Array(posAttr.array);
      const params = (geo as unknown as { parameters?: { width?: number; height?: number; widthSegments?: number; heightSegments?: number } }).parameters;
      if (params && params.width && params.height && params.widthSegments && params.heightSegments) {
        this.meshWidth = params.width;
        this.meshDepth = params.height;
        this.meshMinX = -params.width * 0.5;
        this.meshMinZ = -params.height * 0.5;
        this.meshGridCols = params.widthSegments;
        this.meshGridRows = params.heightSegments;
        this.totalVertices = (params.widthSegments + 1) * (params.heightSegments + 1);
      }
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

    // Layer live Shields hydraulic sand scour / deposition displacement from VolumetricEcologyField
    if (this.volumetricField) {
      for (let i = 0; i < vertexCount; i++) {
        const vx = posAttr.getX(i);
        const vz = -posAttr.getY(i);
        const erosionDy = this.volumetricField.getErosionDisplacementAt(vx, vz);
        const adjustedElev = this.cachedHeightGrid[i] + erosionDy;
        this.cachedHeightGrid[i] = adjustedElev;
        posAttr.setZ(i, adjustedElev - basePosY);
      }
    }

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

      // Only bind to an explicit FLORA_ANCHOR_* if its 4D placement matches this plant's origin;
      // otherwise sample terrain directly at p.origin so relocated/colonist plants never teleport into rocks.
      const matchesAnchorCoords =
        anchorState &&
        anchorState.visible &&
        Math.hypot(
          anchorState.position4D.x - p.origin.x,
          anchorState.position4D.z - p.origin.z
        ) < 0.75;

      if (matchesAnchorCoords && anchorState) {
        const erosionDy = this.volumetricField
          ? this.volumetricField.getErosionDisplacementAt(
              anchorState.projectedPosition.x,
              anchorState.projectedPosition.z
            )
          : 0;
        // anchorState.projectedPosition.y has baseEmbedding (0.05) subtracted; add it back so origin.y sits
        // flush on surface + erosionDy while holdfast roots extend -0.22m into the substrate.
        const embedding = anchorState.embeddingDepth ?? 0.05;
        p.group.position.set(
          anchorState.projectedPosition.x - p.origin.x,
          anchorState.projectedPosition.y + embedding + erosionDy - p.origin.y,
          anchorState.projectedPosition.z - p.origin.z
        );
        // Keep plant stems phototropically upright (world-baked geometries must not rotate around 0,0,0)
        p.group.rotation.set(0, 0, 0);
      } else {
        // Authoritative surface displacement query directly at the plant's root (x, z)
        const surf = this.evolutionSystem.resolveSurfaceDisplacement(p.origin.x, p.origin.z);
        const wx = p.origin.x + surf.flowDelta.x;
        const wz = p.origin.z + surf.flowDelta.z;
        const erosionDy = this.volumetricField
          ? this.volumetricField.getErosionDisplacementAt(wx, wz)
          : 0;
        const targetY = surf.elevation + erosionDy;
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
   * Resolves the authoritative benthic surface point (x', y', z') for a logical (x, z) anchor,
   * taking into account sand displacement, live erosion, reef coral domes (REEF_001/002, STRUCTURE_001),
   * and optional reef boulders (rockMap).
   */
  public resolveBenthicAnchorPoint(
    x: number,
    z: number,
    reefMap?: Map<string, THREE.Mesh> | Record<string, THREE.Mesh>,
    out?: { x: number; y: number; z: number },
    rockMap?: Map<string, THREE.Mesh> | Record<string, THREE.Mesh>
  ): { x: number; y: number; z: number } {
    const target = out ?? { x: 0, y: 0, z: 0 };
    const surf = this.evolutionSystem.resolveSurfaceDisplacement(x, z);
    const wx = x + surf.flowDelta.x;
    const wz = z + surf.flowDelta.z;
    const erosionDy = this.volumetricField
      ? this.volumetricField.getErosionDisplacementAt(wx, wz)
      : 0;
    let surfaceY = surf.elevation + erosionDy;

    if (
      this.cachedHeightGrid &&
      this.cachedHeightGrid.length === this.totalVertices &&
      this.meshWidth > 0 &&
      this.meshDepth > 0
    ) {
      const gridY = this.getHeightAt(wx, wz);
      if (gridY < surfaceY) {
        surfaceY = gridY;
      }
    }

    if (reefMap) {
      const entries =
        reefMap instanceof Map ? reefMap.entries() : Object.entries(reefMap);
      for (const [id, mesh] of entries) {
        if (!mesh || !mesh.visible) continue;
        if (id === 'REEF_001' || id === 'REEF_002') {
          const rx = 0.78 * mesh.scale.x;
          const ry = 0.78 * mesh.scale.y;
          const rz = 0.78 * mesh.scale.z;
          if (rx <= 0.01 || rz <= 0.01) continue;
          const dx = (wx - mesh.position.x) / rx;
          const dz = (wz - mesh.position.z) / rz;
          const r2 = dx * dx + dz * dz;
          if (r2 < 0.92) {
            const domeY = mesh.position.y + Math.sqrt(Math.max(0, 1.0 - r2)) * ry;
            if (domeY > surfaceY) {
              surfaceY = domeY;
            }
          }
        } else if (id === 'STRUCTURE_001') {
          // Tapered calcified reef mound: top radius 0.65, bottom radius 0.95, half-height 0.36
          const rx = 0.85 * mesh.scale.x;
          const rz = 0.85 * mesh.scale.z;
          if (rx <= 0.01 || rz <= 0.01) continue;
          const dx = (wx - mesh.position.x) / rx;
          const dz = (wz - mesh.position.z) / rz;
          const r = Math.sqrt(dx * dx + dz * dz);
          if (r < 0.95) {
            const plateauFactor = r < 0.65 ? 1.0 : Math.max(0, 1.0 - (r - 0.65) / 0.32);
            const moundY = mesh.position.y + (-0.36 + 0.72 * plateauFactor) * mesh.scale.y;
            if (moundY > surfaceY) {
              surfaceY = moundY;
            }
          }
        }
      }
    }

    if (rockMap) {
      const entries =
        rockMap instanceof Map ? rockMap.entries() : Object.entries(rockMap);
      for (const [, mesh] of entries) {
        if (!mesh || !mesh.visible) continue;
        const rx = 0.68 * mesh.scale.x;
        const ry = 0.66 * mesh.scale.y;
        const rz = 0.68 * mesh.scale.z;
        if (rx <= 0.01 || rz <= 0.01) continue;
        const dx = (wx - mesh.position.x) / rx;
        const dz = (wz - mesh.position.z) / rz;
        const r2 = dx * dx + dz * dz;
        if (r2 < 0.88) {
          const rockY = mesh.position.y + Math.sqrt(Math.max(0, 1.0 - r2)) * ry;
          if (rockY > surfaceY) {
            surfaceY = rockY;
          }
        }
      }
    }

    target.x = wx;
    target.y = surfaceY;
    target.z = wz;
    return target;
  }

  private readonly tmpNormalSampleA = { x: 0, y: 0, z: 0 };
  private readonly tmpNormalSampleB = { x: 0, y: 0, z: 0 };

  /**
   * Zero-allocation finite-difference benthic normal estimator for orienting sessile organisms on slopes/domes.
   */
  public estimateBenthicNormal(
    x: number,
    z: number,
    reefMap?: Map<string, THREE.Mesh> | Record<string, THREE.Mesh>,
    outNormal?: THREE.Vector3,
    rockMap?: Map<string, THREE.Mesh> | Record<string, THREE.Mesh>
  ): THREE.Vector3 {
    const out = outNormal ?? new THREE.Vector3(0, 1, 0);
    const eps = 0.18;
    const hL = this.resolveBenthicAnchorPoint(x - eps, z, reefMap, this.tmpNormalSampleA, rockMap).y;
    const hR = this.resolveBenthicAnchorPoint(x + eps, z, reefMap, this.tmpNormalSampleB, rockMap).y;
    const dhdx = (hR - hL) / (2 * eps);

    const hD = this.resolveBenthicAnchorPoint(x, z - eps, reefMap, this.tmpNormalSampleA, rockMap).y;
    const hU = this.resolveBenthicAnchorPoint(x, z + eps, reefMap, this.tmpNormalSampleB, rockMap).y;
    const dhdz = (hU - hD) / (2 * eps);

    out.set(-dhdx, 1.0, -dhdz).normalize();
    return out;
  }

  /**
   * Projects tube sponges so their bases remain firmly embedded in the evolving sand bed.
   */
  public projectTubeSponges(sponges: TubeSpongeAnchorTarget[]): void {
    if (!sponges || !Array.isArray(sponges)) return;
    const tmp = { x: 0, y: 0, z: 0 };
    for (let i = 0; i < sponges.length; i++) {
      const sp = sponges[i];
      if (!sp || !sp.mesh) continue;
      this.resolveBenthicAnchorPoint(sp.x, sp.z, undefined, tmp);
      sp.mesh.position.set(tmp.x, tmp.y - 0.16 + sp.height * 0.5, tmp.z);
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
    if (
      w === undefined &&
      this.cachedHeightGrid &&
      this.cachedHeightGrid.length === this.totalVertices &&
      this.meshWidth > 0 &&
      this.meshDepth > 0
    ) {
      const cols = this.meshGridCols;
      const rows = this.meshGridRows;
      const stride = cols + 1;
      const u = (x - this.meshMinX) * (cols / this.meshWidth);
      const v = (z - this.meshMinZ) * (rows / this.meshDepth);
      if (u >= 0 && u <= cols && v >= 0 && v <= rows) {
        const c0 = Math.floor(u);
        const r0 = Math.floor(v);
        const c1 = Math.min(cols, c0 + 1);
        const r1 = Math.min(rows, r0 + 1);
        const fu = u - c0;
        const fv = v - r0;
        const grid = this.cachedHeightGrid;
        const row0 = r0 * stride;
        const row1 = r1 * stride;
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
