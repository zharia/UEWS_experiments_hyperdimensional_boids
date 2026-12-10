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
  private cachedBasePositions: Float32Array | null = null;
  private cachedBaseHeights: Float32Array | null = null;
  private lastProjectedGeo: THREE.BufferGeometry | null = null;
  private lastProjectionTime: number = 0;
  private lastProjectedW: number = -999999;
  public minWDeltaThreshold: number = 0.06;
  public keyframeStepW: number = 0.12;
  public volumetricField?: VolumetricEcologyField;
  private erosionFrameCounter: number = 0;
  private lastErosionRevision: number = -1;

  // Smooth keyframe interpolation buffers (zero per-frame allocations)
  private kfWA: number = 0;
  private kfWB: number = 0;
  private kfValidA: boolean = false;
  private kfValidB: boolean = false;
  private kfPosA: Float32Array | null = null;
  private kfPosB: Float32Array | null = null;
  private kfHeightsA: Float32Array | null = null;
  private kfHeightsB: Float32Array | null = null;
  private kfNormalsA: Float32Array | null = null;
  private kfNormalsB: Float32Array | null = null;
  private smoothedErosion: Float32Array | null = null;
  private erosionInitialized: boolean = false;
  private readonly tmpFloraTarget = new THREE.Vector3();
  private readonly tmpSpongePos = { x: 0, y: 0, z: 0 };

  // Active projection instance for global queries (e.g. getSandBedHeight)
  private static activeInstance: LandscapeProjection | null = null;

  constructor(evolutionSystem: LandscapeEvolutionSystem) {
    this.evolutionSystem = evolutionSystem;
    this.cachedHeightGrid = new Float32Array(this.totalVertices);
    LandscapeProjection.activeInstance = this;
  }

  public attachVolumetricField(field: VolumetricEcologyField): void {
    this.volumetricField = field;
    this.erosionInitialized = false;
    this.lastErosionRevision = -1;
  }

  public static getActive(): LandscapeProjection | null {
    return LandscapeProjection.activeInstance;
  }

  private evaluateMeshKeyframe(
    targetW: number,
    basePosY: number,
    vertexCount: number,
    geo: THREE.BufferGeometry,
    posAttr: THREE.BufferAttribute,
    normalAttr: THREE.BufferAttribute,
    outPos: Float32Array,
    outHeights: Float32Array,
    outNormals: Float32Array
  ): void {
    this.evolutionSystem.projectMeshVertices(
      this.baseVertexPositions!,
      vertexCount,
      targetW,
      basePosY,
      posAttr,
      outHeights
    );

    // Clamp interior vertices and pin outer perimeter rim flush to tank glass interior
    // so horizontal flow never pulls edges inward away from the glass walls.
    if (
      this.meshWidth > 20.0 &&
      this.meshWidth < 29.0 &&
      vertexCount === (this.meshGridCols + 1) * (this.meshGridRows + 1)
    ) {
      const maxHalfX = 14.18;
      const maxHalfZ = 6.18;
      const cols = this.meshGridCols;
      const rows = this.meshGridRows;
      const stride = cols + 1;
      const arr = posAttr.array as Float32Array;
      for (let i = 0; i < vertexCount; i++) {
        const i3 = i * 3;
        const ix = i % stride;
        const iy = Math.floor(i / stride);

        if (ix === 0) arr[i3] = -maxHalfX;
        else if (ix === cols) arr[i3] = maxHalfX;
        else if (arr[i3] < -maxHalfX) arr[i3] = -maxHalfX;
        else if (arr[i3] > maxHalfX) arr[i3] = maxHalfX;

        if (iy === 0) arr[i3 + 1] = maxHalfZ;
        else if (iy === rows) arr[i3 + 1] = -maxHalfZ;
        else if (arr[i3 + 1] < -maxHalfZ) arr[i3 + 1] = -maxHalfZ;
        else if (arr[i3 + 1] > maxHalfZ) arr[i3 + 1] = maxHalfZ;
      }
    }

    geo.computeVertexNormals();
    outPos.set(posAttr.array as Float32Array);
    outNormals.set(normalAttr.array as Float32Array);
  }

  private swapKeyframes(): void {
    const tmpW = this.kfWA;
    this.kfWA = this.kfWB;
    this.kfWB = tmpW;

    const tmpPos = this.kfPosA;
    this.kfPosA = this.kfPosB;
    this.kfPosB = tmpPos;

    const tmpH = this.kfHeightsA;
    this.kfHeightsA = this.kfHeightsB;
    this.kfHeightsB = tmpH;

    const tmpN = this.kfNormalsA;
    this.kfNormalsA = this.kfNormalsB;
    this.kfNormalsB = tmpN;
  }

  /**
   * Projects the authoritative 4D landscape state onto the Three.js sandMesh geometry.
   * Unified Spatial Transformation (GAP-003, Sections 7 & 8):
   * Uses smooth zero-allocation keyframe interpolation across adjacent w slices so vertices
   * and surface normals evolve seamlessly at 60 FPS with zero discrete snapping or edge popping.
   */
  public projectOntoMesh(mesh: THREE.Mesh, force: boolean = false): void {
    if (!mesh) return;
    const geo = mesh.geometry as THREE.BufferGeometry;
    if (!geo || !geo.attributes.position) return;

    const posAttr = geo.attributes.position as THREE.BufferAttribute;
    const vertexCount = posAttr.count;
    if (!geo.attributes.normal) {
      geo.computeVertexNormals();
    }
    const normalAttr = geo.attributes.normal as THREE.BufferAttribute;

    const currentW = this.evolutionSystem.time4D;
    const geoChanged = this.lastProjectedGeo !== geo;

    if (this.cachedHeightGrid.length !== vertexCount) {
      this.cachedHeightGrid = new Float32Array(vertexCount);
    }

    const needBufferResize =
      !this.kfPosA ||
      this.kfPosA.length !== vertexCount * 3 ||
      !this.kfNormalsA ||
      this.kfNormalsA.length !== vertexCount * 3 ||
      !this.kfHeightsA ||
      this.kfHeightsA.length !== vertexCount;

    if (needBufferResize) {
      this.kfPosA = new Float32Array(vertexCount * 3);
      this.kfPosB = new Float32Array(vertexCount * 3);
      this.kfHeightsA = new Float32Array(vertexCount);
      this.kfHeightsB = new Float32Array(vertexCount);
      this.kfNormalsA = new Float32Array(vertexCount * 3);
      this.kfNormalsB = new Float32Array(vertexCount * 3);
      this.cachedBasePositions = new Float32Array(vertexCount * 3);
      this.cachedBaseHeights = new Float32Array(vertexCount);
      this.smoothedErosion = new Float32Array(vertexCount);
      this.kfValidA = false;
      this.kfValidB = false;
      this.erosionInitialized = false;
      this.lastErosionRevision = -1;
    }

    // Preserve baseline undeformed logical vertex coordinates and grid bounds
    if (geoChanged || !this.baseVertexPositions || this.baseVertexPositions.length !== vertexCount * 3) {
      this.baseVertexPositions = new Float32Array(posAttr.array as Float32Array);
      const params = (
        geo as unknown as {
          parameters?: { width?: number; height?: number; widthSegments?: number; heightSegments?: number };
        }
      ).parameters;
      if (params && params.width && params.height && params.widthSegments && params.heightSegments) {
        this.meshWidth = params.width;
        this.meshDepth = params.height;
        this.meshMinX = -params.width * 0.5;
        this.meshMinZ = -params.height * 0.5;
        this.meshGridCols = params.widthSegments;
        this.meshGridRows = params.heightSegments;
        this.totalVertices = (params.widthSegments + 1) * (params.heightSegments + 1);
      }
      this.lastProjectedGeo = geo;
      this.kfValidA = false;
      this.kfValidB = false;
      this.erosionInitialized = false;
      this.lastErosionRevision = -1;
    }

    const basePosY = mesh.position.y; // Typically -6.8
    const stepW = Math.max(0.01, this.keyframeStepW);

    if (force || !this.kfValidA) {
      this.evaluateMeshKeyframe(
        currentW,
        basePosY,
        vertexCount,
        geo,
        posAttr,
        normalAttr,
        this.kfPosA!,
        this.kfHeightsA!,
        this.kfNormalsA!
      );
      this.kfWA = currentW;
      this.kfValidA = true;
      this.kfValidB = false;
    } else {
      // Handle 100-Tau periodic wrap seamlessly so keyframes never snap across 100 <-> 0
      let dwFromA = currentW - this.kfWA;
      if (dwFromA < -90.0) {
        this.kfWA -= 100.0;
        if (this.kfValidB) this.kfWB -= 100.0;
        dwFromA = currentW - this.kfWA;
      } else if (dwFromA > 90.0) {
        this.kfWA += 100.0;
        if (this.kfValidB) this.kfWB += 100.0;
        dwFromA = currentW - this.kfWA;
      }

      if (Math.abs(currentW - this.lastProjectedW) < 1e-7 && !this.volumetricField) {
        return;
      }

      if (!this.kfValidB) {
        if (Math.abs(dwFromA) <= stepW * 1.5 && Math.abs(dwFromA) > 1e-7) {
          const dir = dwFromA >= 0 ? 1 : -1;
          this.kfWB = this.kfWA + dir * stepW;
          this.evaluateMeshKeyframe(
            this.kfWB,
            basePosY,
            vertexCount,
            geo,
            posAttr,
            normalAttr,
            this.kfPosB!,
            this.kfHeightsB!,
            this.kfNormalsB!
          );
          this.kfValidB = true;
          if (dir < 0) {
            this.swapKeyframes();
          }
        } else if (Math.abs(dwFromA) > stepW * 1.5) {
          this.evaluateMeshKeyframe(
            currentW,
            basePosY,
            vertexCount,
            geo,
            posAttr,
            normalAttr,
            this.kfPosA!,
            this.kfHeightsA!,
            this.kfNormalsA!
          );
          this.kfWA = currentW;
          this.kfValidB = false;
        }
      } else {
        // kfValidA && kfValidB with kfWA < kfWB
        if (currentW > this.kfWB && currentW <= this.kfWB + stepW * 1.5) {
          this.swapKeyframes();
          this.kfWB = this.kfWA + stepW;
          this.evaluateMeshKeyframe(
            this.kfWB,
            basePosY,
            vertexCount,
            geo,
            posAttr,
            normalAttr,
            this.kfPosB!,
            this.kfHeightsB!,
            this.kfNormalsB!
          );
        } else if (currentW < this.kfWA && currentW >= this.kfWA - stepW * 1.5) {
          this.swapKeyframes();
          this.kfWA = this.kfWB - stepW;
          this.evaluateMeshKeyframe(
            this.kfWA,
            basePosY,
            vertexCount,
            geo,
            posAttr,
            normalAttr,
            this.kfPosA!,
            this.kfHeightsA!,
            this.kfNormalsA!
          );
        } else if (currentW < this.kfWA || currentW > this.kfWB) {
          this.evaluateMeshKeyframe(
            currentW,
            basePosY,
            vertexCount,
            geo,
            posAttr,
            normalAttr,
            this.kfPosA!,
            this.kfHeightsA!,
            this.kfNormalsA!
          );
          this.kfWA = currentW;
          this.kfValidB = false;
        }
      }
    }

    const span = this.kfValidB ? this.kfWB - this.kfWA : 0;
    const alpha = this.kfValidB && span > 1e-7 ? Math.max(0, Math.min(1, (currentW - this.kfWA) / span)) : 0;

    const pArr = posAttr.array as Float32Array;
    const nArr = normalAttr.array as Float32Array;

    if (alpha <= 1e-6) {
      pArr.set(this.kfPosA!);
      nArr.set(this.kfNormalsA!);
      this.cachedHeightGrid.set(this.kfHeightsA!);
    } else if (alpha >= 1.0 - 1e-6) {
      pArr.set(this.kfPosB!);
      nArr.set(this.kfNormalsB!);
      this.cachedHeightGrid.set(this.kfHeightsB!);
    } else {
      const oneMinusA = 1.0 - alpha;
      const pA = this.kfPosA!;
      const pB = this.kfPosB!;
      const nA = this.kfNormalsA!;
      const nB = this.kfNormalsB!;
      const hA = this.kfHeightsA!;
      const hB = this.kfHeightsB!;
      const hOut = this.cachedHeightGrid;

      for (let i = 0; i < vertexCount; i++) {
        const i3 = i * 3;
        pArr[i3] = pA[i3] * oneMinusA + pB[i3] * alpha;
        pArr[i3 + 1] = pA[i3 + 1] * oneMinusA + pB[i3 + 1] * alpha;
        pArr[i3 + 2] = pA[i3 + 2] * oneMinusA + pB[i3 + 2] * alpha;

        nArr[i3] = nA[i3] * oneMinusA + nB[i3] * alpha;
        nArr[i3 + 1] = nA[i3 + 1] * oneMinusA + nB[i3 + 1] * alpha;
        nArr[i3 + 2] = nA[i3 + 2] * oneMinusA + nB[i3 + 2] * alpha;

        hOut[i] = hA[i] * oneMinusA + hB[i] * alpha;
      }
    }

    // The benthic field advances at 30 Hz while this projection may run at
    // display refresh. Sample its bilinear erosion map only when the field
    // revision changes; continue applying the cached vertex displacement on
    // every projection so the 4D terrain interpolation remains smooth.
    if (this.volumetricField) {
      const smoothed = this.smoothedErosion!;
      const erosionChanged = this.volumetricField.revision !== this.lastErosionRevision;
      if (erosionChanged) {
        // 0.36 equals two successive 0.2 blends at 60 Hz, preserving the
        // former smoothing response over one nominal 30 Hz field interval.
        const blend = !this.erosionInitialized || force ? 1.0 : 0.36;
        for (let i = 0; i < vertexCount; i++) {
          const i3 = i * 3;
          const targetErosion = this.volumetricField.getErosionDisplacementAt(pArr[i3], -pArr[i3 + 1]);
          smoothed[i] = blend >= 1.0
            ? targetErosion
            : smoothed[i] + (targetErosion - smoothed[i]) * blend;
        }
        this.erosionInitialized = true;
        this.lastErosionRevision = this.volumetricField.revision;
      }

      for (let i = 0; i < vertexCount; i++) {
        const i3 = i * 3;
        const adjustedElev = this.cachedHeightGrid[i] + smoothed[i];
        this.cachedHeightGrid[i] = adjustedElev;
        pArr[i3 + 2] = adjustedElev - basePosY;
      }
    }

    this.erosionFrameCounter++;
    this.lastProjectedW = currentW;
    posAttr.needsUpdate = true;
    normalAttr.needsUpdate = true;

    if (typeof mesh.userData?.syncSkirt === 'function') {
      mesh.userData.syncSkirt();
    }

    // Record displacement metrics for diagnostics
    this.evolutionSystem.recordDisplacement(this.cachedHeightGrid);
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
  private static lerpAngle(current: number, target: number, t: number): number {
    const diff = Math.atan2(Math.sin(target - current), Math.cos(target - current));
    return current + diff * t;
  }

  /**
   * Projects authoritative 4D rock feature states onto renderer rock meshes (Section 13).
   * Drives position, scale, rotation, and visibility from M^4.
   */
  public projectRocks(
    rockMap: Map<string, THREE.Mesh> | Record<string, THREE.Mesh>,
    dampAlpha: number = 1.0
  ): void {
    if (!rockMap) return;

    const entries =
      rockMap instanceof Map ? rockMap.entries() : Object.entries(rockMap);

    for (const [id, mesh] of entries) {
      if (!mesh) continue;

      const state: LandscapeFeatureState | undefined =
        this.evolutionSystem.getFeatureState(id);
      if (!state) continue;

      const wasVisible = mesh.visible;
      mesh.visible = state.visible;

      if (state.visible) {
        if (!wasVisible || dampAlpha >= 0.999) {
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
        } else {
          mesh.position.x += (state.projectedPosition.x - mesh.position.x) * dampAlpha;
          mesh.position.y += (state.projectedPosition.y - mesh.position.y) * dampAlpha;
          mesh.position.z += (state.projectedPosition.z - mesh.position.z) * dampAlpha;
          mesh.scale.x += (state.projectedScale.x - mesh.scale.x) * dampAlpha;
          mesh.scale.y += (state.projectedScale.y - mesh.scale.y) * dampAlpha;
          mesh.scale.z += (state.projectedScale.z - mesh.scale.z) * dampAlpha;
          mesh.rotation.x = LandscapeProjection.lerpAngle(mesh.rotation.x, state.projectedRotation.x, dampAlpha);
          mesh.rotation.y = LandscapeProjection.lerpAngle(mesh.rotation.y, state.projectedRotation.y, dampAlpha);
          mesh.rotation.z = LandscapeProjection.lerpAngle(mesh.rotation.z, state.projectedRotation.z, dampAlpha);
        }
      }
    }
  }

  /**
   * Projects authoritative 4D reef structure states onto renderer meshes (Section 14).
   */
  public projectReefStructures(
    reefMap: Map<string, THREE.Mesh> | Record<string, THREE.Mesh>,
    dampAlpha: number = 1.0
  ): void {
    if (!reefMap) return;

    const entries =
      reefMap instanceof Map ? reefMap.entries() : Object.entries(reefMap);

    for (const [id, mesh] of entries) {
      if (!mesh) continue;

      const state: LandscapeFeatureState | undefined =
        this.evolutionSystem.getFeatureState(id);
      if (!state) continue;

      const wasVisible = mesh.visible;
      mesh.visible = state.visible;

      if (state.visible) {
        if (!wasVisible || dampAlpha >= 0.999) {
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
        } else {
          mesh.position.x += (state.projectedPosition.x - mesh.position.x) * dampAlpha;
          mesh.position.y += (state.projectedPosition.y - mesh.position.y) * dampAlpha;
          mesh.position.z += (state.projectedPosition.z - mesh.position.z) * dampAlpha;
          mesh.scale.x += (state.projectedScale.x - mesh.scale.x) * dampAlpha;
          mesh.scale.y += (state.projectedScale.y - mesh.scale.y) * dampAlpha;
          mesh.scale.z += (state.projectedScale.z - mesh.scale.z) * dampAlpha;
          mesh.rotation.x = LandscapeProjection.lerpAngle(mesh.rotation.x, state.projectedRotation.x, dampAlpha);
          mesh.rotation.y = LandscapeProjection.lerpAngle(mesh.rotation.y, state.projectedRotation.y, dampAlpha);
          mesh.rotation.z = LandscapeProjection.lerpAngle(mesh.rotation.z, state.projectedRotation.z, dampAlpha);
        }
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
  public projectFloraAnchors(plants: PlantAnchorTarget[], dampAlpha: number = 1.0): void {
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

      let tx: number;
      let ty: number;
      let tz: number;

      if (matchesAnchorCoords && anchorState) {
        const erosionDy = this.volumetricField
          ? this.volumetricField.getErosionDisplacementAt(
              anchorState.projectedPosition.x,
              anchorState.projectedPosition.z
            )
          : 0;
        const embedding = anchorState.embeddingDepth ?? 0.05;
        tx = anchorState.projectedPosition.x - p.origin.x;
        ty = anchorState.projectedPosition.y + embedding + erosionDy - p.origin.y;
        tz = anchorState.projectedPosition.z - p.origin.z;
      } else {
        const surf = this.evolutionSystem.resolveSurfaceDisplacement(p.origin.x, p.origin.z);
        const wx = p.origin.x + surf.flowDelta.x;
        const wz = p.origin.z + surf.flowDelta.z;
        const erosionDy = this.volumetricField
          ? this.volumetricField.getErosionDisplacementAt(wx, wz)
          : 0;
        const targetY = surf.elevation + erosionDy;
        tx = surf.flowDelta.x;
        ty = targetY - p.origin.y;
        tz = surf.flowDelta.z;
      }

      if (dampAlpha >= 0.999 || (p.group.position.x === 0 && p.group.position.y === 0 && p.group.position.z === 0)) {
        p.group.position.set(tx, ty, tz);
      } else {
        this.tmpFloraTarget.set(tx, ty, tz);
        p.group.position.lerp(this.tmpFloraTarget, dampAlpha);
      }
      // Keep plant stems phototropically upright (world-baked geometries must not rotate around 0,0,0)
      p.group.rotation.set(0, 0, 0);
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
  public projectTubeSponges(sponges: TubeSpongeAnchorTarget[], dampAlpha: number = 1.0): void {
    if (!sponges || !Array.isArray(sponges)) return;
    const tmp = this.tmpSpongePos;
    for (let i = 0; i < sponges.length; i++) {
      const sp = sponges[i];
      if (!sp || !sp.mesh) continue;
      this.resolveBenthicAnchorPoint(sp.x, sp.z, undefined, tmp);
      const targetY = tmp.y - 0.16 + sp.height * 0.5;
      if (dampAlpha >= 0.999 || (sp.mesh.position.x === 0 && sp.mesh.position.y === 0 && sp.mesh.position.z === 0)) {
        sp.mesh.position.set(tmp.x, targetY, tmp.z);
      } else {
        sp.mesh.position.x += (tmp.x - sp.mesh.position.x) * dampAlpha;
        sp.mesh.position.y += (targetY - sp.mesh.position.y) * dampAlpha;
        sp.mesh.position.z += (tmp.z - sp.mesh.position.z) * dampAlpha;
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
