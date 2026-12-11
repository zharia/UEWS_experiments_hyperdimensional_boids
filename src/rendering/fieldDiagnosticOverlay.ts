/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import * as THREE from 'three';
import {
  DiagnosticFieldChannelId,
  FIELD_CHANNEL_SPECS,
  isVolumetricChannel,
  packNormalizedSliceRGBA,
  sampleNormalizedFieldSlice,
} from '../inspection/PopulationFieldDiagnostics';
import { DiscreteEnvironmentalFieldGrid } from '../space/fields/EnvironmentalField';
import { VolumetricEcologyField } from '../space/fields/VolumetricEcologyField';

export interface FieldOverlayConfig {
  enabled: boolean;
  channel: DiagnosticFieldChannelId;
  sliceZNorm: number;
  opacity: number;
  scaleMode: 'domain' | 'relative';
}

export const DEFAULT_FIELD_OVERLAY_CONFIG: FieldOverlayConfig = {
  enabled: false,
  channel: 'nutrients',
  sliceZNorm: 0.5,
  opacity: 0.52,
  scaleMode: 'domain',
};

interface TextureSlot {
  width: number;
  height: number;
  rgba: Uint8Array;
  rawScratch: Float32Array;
  normScratch: Float32Array;
  texture: THREE.DataTexture;
}

function createTextureSlot(width: number, height: number): TextureSlot {
  const len = width * height;
  const rgba = new Uint8Array(len * 4);
  const texture = new THREE.DataTexture(
    rgba,
    width,
    height,
    THREE.RGBAFormat,
    THREE.UnsignedByteType
  );
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.generateMipmaps = false;
  texture.needsUpdate = true;

  return {
    width,
    height,
    rgba,
    rawScratch: new Float32Array(len),
    normScratch: new Float32Array(len),
    texture,
  };
}

/**
 * Non-intrusive, pre-allocated 3D slice overlay visualizing existing
 * DiscreteEnvironmentalFieldGrid and VolumetricEcologyField channels.
 *
 * When disabled, update() performs a single boolean check and returns immediately
 * with zero allocations, zero field reads, and zero simulation impact.
 */
export class FieldDiagnosticOverlay {
  public readonly mesh: THREE.Mesh;
  private readonly geometry: THREE.PlaneGeometry;
  private readonly material: THREE.MeshBasicMaterial;
  private config: FieldOverlayConfig = { ...DEFAULT_FIELD_OVERLAY_CONFIG };

  private envSlot: TextureSlot | null = null;
  private volXYSlot: TextureSlot | null = null;
  private volXZSlot: TextureSlot | null = null;

  private lastObservedMin: number = 0;
  private lastObservedMax: number = 0;
  private lastDomainMin: number = 0;
  private lastDomainMax: number = 1;
  private lastPlane: 'xy' | 'xz' = 'xy';
  private lastZWorld: number = 0;
  private lastUploadKey: string = '';

  constructor(scene?: THREE.Scene) {
    this.geometry = new THREE.PlaneGeometry(1, 1);
    this.material = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: this.config.opacity,
      side: THREE.DoubleSide,
      depthWrite: false,
      depthTest: true,
    });
    this.mesh = new THREE.Mesh(this.geometry, this.material);
    this.mesh.name = 'diagnostic_field_slice_overlay';
    this.mesh.visible = false;
    this.mesh.renderOrder = 18;
    this.mesh.frustumCulled = false;

    if (scene) {
      scene.add(this.mesh);
    }
  }

  public getConfig(): FieldOverlayConfig {
    return { ...this.config };
  }

  public isEnabled(): boolean {
    return this.config.enabled;
  }

  public setConfig(partial: Partial<FieldOverlayConfig>): FieldOverlayConfig {
    if (partial.enabled !== undefined) {
      this.config.enabled = Boolean(partial.enabled);
    }
    if (partial.channel !== undefined && FIELD_CHANNEL_SPECS[partial.channel]) {
      this.config.channel = partial.channel;
    }
    if (partial.sliceZNorm !== undefined && Number.isFinite(partial.sliceZNorm)) {
      this.config.sliceZNorm = Math.max(0, Math.min(1, partial.sliceZNorm));
    }
    if (partial.opacity !== undefined && Number.isFinite(partial.opacity)) {
      this.config.opacity = Math.max(0.05, Math.min(0.95, partial.opacity));
    }
    if (partial.scaleMode !== undefined) {
      this.config.scaleMode = partial.scaleMode;
    }

    this.material.opacity = this.config.opacity;
    if (!this.config.enabled) {
      this.mesh.visible = false;
    }
    // Force refresh on next enabled update
    this.lastUploadKey = '';
    return this.getConfig();
  }

  public getLastReadout(): {
    observedMin: number;
    observedMax: number;
    domainMin: number;
    domainMax: number;
    plane: 'xy' | 'xz';
    zWorld: number;
  } {
    return {
      observedMin: this.lastObservedMin,
      observedMax: this.lastObservedMax,
      domainMin: this.lastDomainMin,
      domainMax: this.lastDomainMax,
      plane: this.lastPlane,
      zWorld: this.lastZWorld,
    };
  }

  private ensureSlot(
    channel: DiagnosticFieldChannelId,
    fields: DiscreteEnvironmentalFieldGrid,
    volumetricField?: VolumetricEcologyField | null
  ): TextureSlot | null {
    if (isVolumetricChannel(channel)) {
      if (!volumetricField) return null;
      const isXZ =
        channel === 'shearStress' ||
        channel === 'erosionHeight' ||
        channel === 'columnNutrient';
      if (isXZ) {
        if (
          !this.volXZSlot ||
          this.volXZSlot.width !== volumetricField.nx ||
          this.volXZSlot.height !== volumetricField.nz
        ) {
          this.volXZSlot?.texture.dispose();
          this.volXZSlot = createTextureSlot(
            volumetricField.nx,
            volumetricField.nz
          );
        }
        return this.volXZSlot;
      }
      if (
        !this.volXYSlot ||
        this.volXYSlot.width !== volumetricField.nx ||
        this.volXYSlot.height !== volumetricField.ny
      ) {
        this.volXYSlot?.texture.dispose();
        this.volXYSlot = createTextureSlot(volumetricField.nx, volumetricField.ny);
      }
      return this.volXYSlot;
    }

    if (
      !this.envSlot ||
      this.envSlot.width !== fields.resX ||
      this.envSlot.height !== fields.resY
    ) {
      this.envSlot?.texture.dispose();
      this.envSlot = createTextureSlot(fields.resX, fields.resY);
    }
    return this.envSlot;
  }

  /**
   * Synchronizes the overlay texture & transform when enabled.
   * Returns true if a texture update was performed, false if disabled or unchanged.
   */
  public update(
    fields?: DiscreteEnvironmentalFieldGrid | null,
    volumetricField?: VolumetricEcologyField | null,
    envRevisionToken: number = 0
  ): boolean {
    if (!this.config.enabled) {
      if (this.mesh.visible) {
        this.mesh.visible = false;
      }
      return false;
    }
    if (!fields) {
      this.mesh.visible = false;
      return false;
    }

    const slot = this.ensureSlot(this.config.channel, fields, volumetricField);
    if (!slot) {
      this.mesh.visible = false;
      return false;
    }

    const revToken = isVolumetricChannel(this.config.channel)
      ? volumetricField?.revision ?? 0
      : envRevisionToken;
    const uploadKey = `${this.config.channel}:${this.config.sliceZNorm.toFixed(3)}:${this.config.scaleMode}:${revToken}`;

    if (this.material.map !== slot.texture) {
      this.material.map = slot.texture;
      this.material.needsUpdate = true;
    }
    this.mesh.visible = true;

    if (uploadKey === this.lastUploadKey) {
      return false;
    }

    const slice = sampleNormalizedFieldSlice(
      this.config.channel,
      fields,
      volumetricField,
      {
        zNorm: this.config.sliceZNorm,
        scaleMode: this.config.scaleMode,
        outRaw: slot.rawScratch,
        outNormalized: slot.normScratch,
      }
    );
    if (!slice) {
      this.mesh.visible = false;
      return false;
    }

    packNormalizedSliceRGBA(slice, slot.rgba, 232);
    slot.texture.needsUpdate = true;

    const minX =
      slice.source === 'volumetric_field' && volumetricField
        ? volumetricField.minX
        : fields.minX;
    const maxX =
      slice.source === 'volumetric_field' && volumetricField
        ? volumetricField.maxX
        : fields.maxX;
    const minY =
      slice.source === 'volumetric_field' && volumetricField
        ? volumetricField.minY
        : fields.minY;
    const maxY =
      slice.source === 'volumetric_field' && volumetricField
        ? volumetricField.maxY
        : fields.maxY;
    const minZ =
      slice.source === 'volumetric_field' && volumetricField
        ? volumetricField.minZ
        : fields.minZ;
    const maxZ =
      slice.source === 'volumetric_field' && volumetricField
        ? volumetricField.maxZ
        : fields.maxZ;

    const centerX = (minX + maxX) * 0.5;
    if (slice.plane === 'xz') {
      this.mesh.rotation.set(Math.PI / 2, 0, 0);
      this.mesh.position.set(centerX, -5.25, (minZ + maxZ) * 0.5);
      this.mesh.scale.set(maxX - minX, maxZ - minZ, 1);
    } else {
      this.mesh.rotation.set(0, 0, 0);
      this.mesh.position.set(centerX, (minY + maxY) * 0.5, slice.zWorld);
      this.mesh.scale.set(maxX - minX, maxY - minY, 1);
    }

    this.lastObservedMin = slice.observedMin;
    this.lastObservedMax = slice.observedMax;
    this.lastDomainMin = slice.domainMin;
    this.lastDomainMax = slice.domainMax;
    this.lastPlane = slice.plane;
    this.lastZWorld = slice.zWorld;
    this.lastUploadKey = uploadKey;
    return true;
  }

  public dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
    this.envSlot?.texture.dispose();
    this.volXYSlot?.texture.dispose();
    this.volXZSlot?.texture.dispose();
    this.envSlot = null;
    this.volXYSlot = null;
    this.volXZSlot = null;
  }
}
