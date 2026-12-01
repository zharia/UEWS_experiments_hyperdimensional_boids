/**
 * Suspended Particle & Underwater Weather Ecology System.
 *
 * Implements the unified GPU particle layer in a single draw call:
 *  - Sparse suspended marine snow, micro-detritus, and organic flakes
 *  - Surface squall rain-entrained micro-bubbles near the upper meniscus
 *  - Benthic silt squall motes & tidal surge advection streaks
 *  - Bioluminescent plankton sparks swirling in eddies
 *  - Zero per-frame GC allocations & zero DOM canvas dependencies
 */

import * as THREE from 'three';
import { Vector3D } from '../space/physical/Vector3D';
import { UnderwaterWeatherSnapshot } from '../ecology/environment/UnderwaterWeatherSystem';

export class SuspendedParticleSystem {
  public mesh: THREE.Points;
  private _geometry: THREE.BufferGeometry;
  private _material: THREE.ShaderMaterial;
  private _positions: Float32Array;
  private _baseSizes: Float32Array;
  private _phases: Float32Array;
  private _kinds: Float32Array; // 0 = marine snow, 1 = silt/detritus, 2 = biolum spark, 3 = surface rain bubble
  private _sizesAttr: Float32Array;
  private _alphasAttr: Float32Array;
  private _maxParticles: number = 520;

  // Tank volume bounds
  private readonly minX = -13.5;
  private readonly maxX = 13.5;
  private readonly minY = -6.4;
  private readonly maxY = 6.55;
  private readonly minZ = -5.5;
  private readonly maxZ = 5.5;

  constructor(scene: THREE.Scene, maxParticles: number = 520) {
    this._maxParticles = maxParticles;
    this._geometry = new THREE.BufferGeometry();
    this._positions = new Float32Array(this._maxParticles * 3);
    this._baseSizes = new Float32Array(this._maxParticles);
    this._phases = new Float32Array(this._maxParticles);
    this._kinds = new Float32Array(this._maxParticles);
    this._sizesAttr = new Float32Array(this._maxParticles);
    this._alphasAttr = new Float32Array(this._maxParticles);

    for (let i = 0; i < this._maxParticles; i++) {
      this._positions[i * 3 + 0] = this.minX + Math.random() * (this.maxX - this.minX);
      this._positions[i * 3 + 1] = this.minY + Math.random() * (this.maxY - this.minY);
      this._positions[i * 3 + 2] = this.minZ + Math.random() * (this.maxZ - this.minZ);
      this._baseSizes[i] = 0.18 + Math.random() * 0.24;
      this._phases[i] = Math.random() * Math.PI * 2;

      // Stratified natural particle mix
      const r = Math.random();
      if (r < 0.48) this._kinds[i] = 0.0; // Marine snow
      else if (r < 0.72) this._kinds[i] = 1.0; // Fine silt / detritus
      else if (r < 0.88) this._kinds[i] = 2.0; // Bioluminescent plankton spark
      else this._kinds[i] = 3.0; // Upper-column micro-bubble

      this._sizesAttr[i] = this._baseSizes[i];
      this._alphasAttr[i] = 0.45;
    }

    this._geometry.setAttribute('position', new THREE.BufferAttribute(this._positions, 3));
    this._geometry.setAttribute('aSize', new THREE.BufferAttribute(this._sizesAttr, 1));
    this._geometry.setAttribute('aAlpha', new THREE.BufferAttribute(this._alphasAttr, 1));
    this._geometry.setAttribute('aPhase', new THREE.BufferAttribute(this._phases, 1));
    this._geometry.setAttribute('aKind', new THREE.BufferAttribute(this._kinds, 1));

    this._material = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uOpacity: { value: 0.45 },
        uSizeScale: { value: 1.0 },
        uStreakVec: { value: new THREE.Vector2(0, 0) },
        uSnowWeight: { value: 0.5 },
        uSiltWeight: { value: 0.1 },
        uBiolumWeight: { value: 0.15 },
        uStormWeight: { value: 0.0 },
        uThunderFlash: { value: 0.0 },
      },
      vertexShader: `
        attribute float aSize;
        attribute float aAlpha;
        attribute float aPhase;
        attribute float aKind;
        uniform float uSizeScale;
        varying float vAlpha;
        varying float vPhase;
        varying float vKind;
        void main() {
          vAlpha = aAlpha;
          vPhase = aPhase;
          vKind = aKind;
          vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
          float px = aSize * uSizeScale * (210.0 / max(1.0, -mvPosition.z));
          gl_PointSize = clamp(px, 1.5, 22.0);
          gl_Position = projectionMatrix * mvPosition;
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform float uOpacity;
        uniform vec2 uStreakVec;
        uniform float uSnowWeight;
        uniform float uSiltWeight;
        uniform float uBiolumWeight;
        uniform float uStormWeight;
        uniform float uThunderFlash;
        varying float vAlpha;
        varying float vPhase;
        varying float vKind;
        void main() {
          if (vAlpha <= 0.005) discard;
          vec2 c = gl_PointCoord - vec2(0.5);

          // Gentle velocity-aligned micro-streak for surging particles & rain bubbles
          float streakMag = length(uStreakVec);
          if (streakMag > 0.02) {
            vec2 dir = uStreakVec / streakMag;
            float along = dot(c, dir);
            vec2 perp = c - dir * along;
            float compress = 1.0 / (1.0 + min(1.3, streakMag * 1.4));
            c = perp + dir * (along * compress);
          }

          float r2 = dot(c, c) * 4.0;
          if (r2 > 1.0) discard;

          float soft = exp(-r2 * 2.7) * (1.0 - smoothstep(0.6, 1.0, r2));

          // Color by particle sub-population
          vec3 snowCol = vec3(0.84, 0.94, 0.99);
          vec3 siltCol = vec3(0.84, 0.74, 0.56);
          float shimmer = 0.5 + 0.5 * sin(uTime * 3.4 + vPhase * 2.7);
          vec3 bioCol = mix(vec3(0.12, 0.92, 0.88), vec3(0.45, 0.65, 1.0), shimmer);
          vec3 bubbleCol = vec3(0.86, 0.97, 1.0);

          vec3 col = snowCol;
          float kindAlpha = 1.0;

          if (vKind > 2.5) {
            // Surface rain-entrained micro-bubbles (bright rim during squalls)
            float ring = smoothstep(0.25, 0.75, r2) * (1.0 - smoothstep(0.75, 1.0, r2));
            col = bubbleCol;
            soft = max(soft * 0.65, ring * 0.95);
            kindAlpha = 0.35 + uStormWeight * 0.95;
          } else if (vKind > 1.5) {
            // Bioluminescent plankton spark
            col = mix(snowCol * 0.85, bioCol, clamp(0.35 + uBiolumWeight * 0.85, 0.0, 1.0));
            kindAlpha = (0.45 + 0.55 * shimmer) * (0.45 + uBiolumWeight * 0.95);
          } else if (vKind > 0.5) {
            // Suspended quartz/detritus silt
            col = mix(snowCol * 0.85, siltCol, clamp(0.4 + uSiltWeight * 0.85, 0.0, 1.0));
            kindAlpha = 0.65 + uSiltWeight * 0.6;
          } else {
            // Feathery marine snow flake
            col = snowCol;
            kindAlpha = 0.75 + uSnowWeight * 0.65;
          }

          col += vec3(0.25, 0.35, 0.45) * uThunderFlash * 0.45;
          float finalAlpha = clamp(soft * vAlpha * uOpacity * kindAlpha, 0.0, 0.95);
          gl_FragColor = vec4(col, finalAlpha);
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.NormalBlending,
    });

    this.mesh = new THREE.Points(this._geometry, this._material);
    this.mesh.frustumCulled = false;
    scene.add(this.mesh);
  }

  /**
   * Updates particle positions based on authoritative environmental flow, turbulence, and weather snapshot.
   */
  public update(
    dt: number,
    simTime: number,
    flowVelocity: Vector3D,
    turbulence: number,
    targetCount: number,
    opacity: number,
    sizeScale: number,
    weather?: UnderwaterWeatherSnapshot
  ): void {
    const posAttr = this._geometry.attributes.position as THREE.BufferAttribute;
    const sizeAttr = this._geometry.attributes.aSize as THREE.BufferAttribute;
    const alphaAttr = this._geometry.attributes.aAlpha as THREE.BufferAttribute;
    const pos = posAttr.array as Float32Array;

    const snowBoost = weather ? weather.snowDensityBoost : 0;
    const count = Math.min(this._maxParticles, Math.max(20, Math.round(targetCount + snowBoost)));
    const turbMag = turbulence * 0.55;
    const fallSpeed = weather ? weather.snowFallSpeed : 0.015;
    const wSizeScale = weather ? weather.snowSizeScale : 1.0;

    const stormMode = weather?.particleMode === 'storm' ? 1.0 : 0.0;
    const siltMode = weather?.particleMode === 'silt' ? 1.0 : 0.0;
    const biolumMode = weather?.particleMode === 'biolum' ? 1.0 : 0.0;

    for (let i = 0; i < this._maxParticles; i++) {
      if (i >= count) {
        pos[i * 3 + 1] = -100;
        this._alphasAttr[i] = 0.0;
        continue;
      }

      const phase = this._phases[i];
      const kind = this._kinds[i];

      // Subtle 3D harmonic micro-eddy curl
      const eddyX = Math.sin(simTime * 1.25 + phase) * turbMag;
      let eddyY = Math.cos(simTime * 0.95 + phase * 1.3) * (turbMag * 0.55) - fallSpeed;
      const eddyZ = Math.cos(simTime * 1.1 + phase * 0.7) * turbMag;

      let flowMul = 1.0;
      if (kind > 2.5) {
        // Upper-surface rain-entrained bubbles plunge downward during squalls, otherwise drift gently upward
        if (stormMode > 0.5 || (weather && weather.bubbleEffervescence > 0.35)) {
          eddyY = -0.75 - Math.abs(Math.sin(phase)) * 0.65;
          flowMul = 0.7;
        } else {
          eddyY += 0.08;
        }
      } else if (kind > 1.5 && biolumMode > 0.5) {
        // Bioluminescent sparks swirl gracefully with slight buoyancy
        eddyY += Math.sin(simTime * 1.8 + phase) * 0.14;
      } else if (kind > 0.5 && kind < 1.5 && siltMode > 0.5) {
        // Silt motes stay biased slightly lower & swirl faster near the bed
        flowMul = 1.25;
      }

      pos[i * 3 + 0] += (flowVelocity.x * flowMul + eddyX) * dt;
      pos[i * 3 + 1] += (flowVelocity.y + eddyY) * dt;
      pos[i * 3 + 2] += (flowVelocity.z * flowMul + eddyZ) * dt;

      // Wrap boundaries smoothly
      if (pos[i * 3 + 0] > this.maxX) {
        pos[i * 3 + 0] = this.minX + 0.1;
        pos[i * 3 + 1] = this.minY + Math.random() * (this.maxY - this.minY);
      } else if (pos[i * 3 + 0] < this.minX) {
        pos[i * 3 + 0] = this.maxX - 0.1;
        pos[i * 3 + 1] = this.minY + Math.random() * (this.maxY - this.minY);
      }

      if (kind > 2.5 && (stormMode > 0.5 || (weather && weather.bubbleEffervescence > 0.35))) {
        // Rain bubbles stay concentrated in upper 45% of water column
        if (pos[i * 3 + 1] < 0.8 || pos[i * 3 + 1] > this.maxY) {
          pos[i * 3 + 1] = this.maxY - Math.random() * 0.45;
          pos[i * 3 + 0] = this.minX + Math.random() * (this.maxX - this.minX);
          pos[i * 3 + 2] = this.minZ + Math.random() * (this.maxZ - this.minZ);
        }
      } else if (kind > 0.5 && kind < 1.5 && siltMode > 0.5) {
        // Silt squall motes concentrate in lower 55% of water column
        if (pos[i * 3 + 1] < this.minY || pos[i * 3 + 1] > 0.9) {
          pos[i * 3 + 1] = this.minY + 0.15 + Math.random() * 3.8;
          pos[i * 3 + 0] = this.minX + Math.random() * (this.maxX - this.minX);
          pos[i * 3 + 2] = this.minZ + Math.random() * (this.maxZ - this.minZ);
        }
      } else {
        if (pos[i * 3 + 1] < this.minY) {
          pos[i * 3 + 1] = this.maxY - 0.15;
          pos[i * 3 + 0] = this.minX + Math.random() * (this.maxX - this.minX);
          pos[i * 3 + 2] = this.minZ + Math.random() * (this.maxZ - this.minZ);
        } else if (pos[i * 3 + 1] > this.maxY) {
          pos[i * 3 + 1] = this.minY + 0.2;
        }
      }

      if (pos[i * 3 + 2] > this.maxZ) {
        pos[i * 3 + 2] = this.minZ + 0.1;
      } else if (pos[i * 3 + 2] < this.minZ) {
        pos[i * 3 + 2] = this.maxZ - 0.1;
      }

      this._sizesAttr[i] = this._baseSizes[i] * (kind === 0.0 ? 1.12 : kind > 2.5 ? 0.85 : 0.95);
      // Soft fade near tank glass edges
      const yFade = Math.min(1.0, (pos[i * 3 + 1] - this.minY) * 0.7);
      this._alphasAttr[i] = Math.max(0.25, yFade);
    }

    posAttr.needsUpdate = true;
    sizeAttr.needsUpdate = true;
    alphaAttr.needsUpdate = true;

    const u = this._material.uniforms;
    u.uTime.value = simTime;
    u.uOpacity.value = Math.max(0.2, Math.min(0.9, opacity + (weather ? weather.turbidityBoost * 0.5 : 0)));
    u.uSizeScale.value = Math.max(0.75, Math.min(1.9, sizeScale * wSizeScale));
    u.uStreakVec.value.set(flowVelocity.x, stormMode > 0.5 ? -0.45 : flowVelocity.y);
    u.uSnowWeight.value = weather?.particleMode === 'snow' ? 0.95 : 0.45;
    u.uSiltWeight.value = siltMode * 0.9 + (weather ? weather.benthicShearBoost * 0.5 : 0);
    u.uBiolumWeight.value = biolumMode * 0.9 + (weather ? weather.biolumBoost * 0.8 : 0);
    u.uStormWeight.value = weather ? weather.bubbleEffervescence : 0;
    u.uThunderFlash.value = weather ? weather.thunderFlash : 0;
  }

  public destroy(scene: THREE.Scene): void {
    scene.remove(this.mesh);
    this._geometry.dispose();
    this._material.dispose();
  }
}
