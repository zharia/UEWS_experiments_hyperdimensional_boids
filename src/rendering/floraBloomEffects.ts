/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import * as THREE from 'three';
import type { BotanicalPlant } from '../simulation/plantLifecycle';
import type { FloraPlantAnticState } from '../core/flora/FloraAnticsController';
import { GLSL_CEL_SHADING } from './smoothMath';

const MAX_FLOWER_PLANTS = 16;
const BLOSSOMS_PER_PLANT = 3;
const PETALS_PER_BLOSSOM = 6;
const MAX_BLOSSOMS = MAX_FLOWER_PLANTS * BLOSSOMS_PER_PLANT;
const MAX_PETALS = MAX_BLOSSOMS * PETALS_PER_BLOSSOM;
const MAX_FLORA_PARTICLES = 240;

const DIURNAL_PETAL_PALETTE = [
  0xff7a8a, // reef coral rose
  0xffb85c, // sunlit marigold
  0xf5e9d0, // pearl ivory
  0xe879b9, // sea-lily magenta
  0x7dd3fc, // lagoon bluebell
];

const NOCTURNAL_PETAL_PALETTE = [
  0x5eead4, // biolum mint
  0xa78bfa, // abyssal violet
  0x38bdf8, // twilight cyan
  0xfbbf24, // lantern amber
  0xf472b6, // deep orchid
];

interface FloraParticle {
  active: boolean;
  kind: number; // 0 = pollen mote, 1 = oxygen pearl bubble, 2 = coral spawn bead
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  size: number;
  r: number;
  g: number;
  b: number;
  phase: number;
}

function hashId(id: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function buildCuppedPetalGeometry(): THREE.BufferGeometry {
  const geo = new THREE.PlaneGeometry(0.14, 0.28, 3, 5);
  // Shift pivot to base of petal (y = 0) and sculpt a gentle cupped lotus silhouette.
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const yRaw = Math.max(0, pos.getY(i) + 0.14); // [0..0.28]
    const v = Math.max(0, Math.min(1, yRaw / 0.28));
    const widthProfile = Math.sin(Math.pow(v, 0.72) * Math.PI) * (0.45 + 0.75 * Math.sin(v * 2.2));
    const px = x * Math.max(0.15, widthProfile) * 1.45;
    const cupZ = (Math.abs(x) / 0.07) ** 2 * 0.032 * Math.sin(v * Math.PI);
    const archZ = -Math.sin(v * Math.PI * 0.85) * 0.038 + v * v * 0.055;
    pos.setXYZ(i, px, yRaw, cupZ + archZ);
  }
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

export interface FloraBloomPlantInfo {
  plant: BotanicalPlant;
  antic?: FloraPlantAnticState;
  rodOffsets?: readonly THREE.Vector3[];
}

/**
 * Low-cost, high-reward 3D underwater flower bloom & particle system:
 *  - 1 InstancedMesh draw call for all animated cupped flower petals
 *  - 1 InstancedMesh draw call for all glowing blossom stamen cores
 *  - 1 Points draw call for pollen sneezes, oxygen pearling micro-bubbles & coral mass spawning
 */
export class FloraBloomEffects {
  public readonly group: THREE.Group;
  public readonly petalMesh: THREE.InstancedMesh;
  public readonly coreMesh: THREE.InstancedMesh;
  public readonly particleMesh: THREE.Points;

  private readonly petalGeo: THREE.BufferGeometry;
  private readonly petalMat: THREE.MeshStandardMaterial;
  private readonly coreGeo: THREE.BufferGeometry;
  private readonly coreMat: THREE.MeshBasicMaterial;
  private readonly particleGeo: THREE.BufferGeometry;
  private readonly particleMat: THREE.ShaderMaterial;

  private readonly particles: FloraParticle[];
  private readonly positions: Float32Array;
  private readonly sizes: Float32Array;
  private readonly alphas: Float32Array;
  private readonly kinds: Float32Array;
  private readonly colors: Float32Array;
  private cursor = 0;
  private seed = 31337;

  // Reusable math scratch (zero per-frame allocations)
  private readonly tmpMat = new THREE.Matrix4();
  private readonly tmpPos = new THREE.Vector3();
  private readonly tmpQuat = new THREE.Quaternion();
  private readonly tmpScale = new THREE.Vector3();
  private readonly tmpEuler = new THREE.Euler(0, 0, 0, 'YXZ');
  private readonly tmpColor = new THREE.Color();
  private readonly tmpBlossomPos = new THREE.Vector3();

  constructor(scene?: THREE.Scene, maxParticles: number = MAX_FLORA_PARTICLES) {
    this.group = new THREE.Group();
    this.group.name = 'FLORA_BLOOM_EFFECTS_01';

    this.petalGeo = buildCuppedPetalGeometry();
    this.petalMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.48,
      metalness: 0.04,
      emissive: 0x100814,
      emissiveIntensity: 0.30,
      side: THREE.DoubleSide,
    });
    this.petalMat.customProgramCacheKey = () => 'flora-petal-cel-v1';
    this.petalMat.onBeforeCompile = (shader) => {
      shader.vertexShader = `
        varying vec2 vPetalUv;
        ${shader.vertexShader}
      `.replace(
        '#include <begin_vertex>',
        `
        #include <begin_vertex>
        vPetalUv = vec2(clamp(position.x / 0.20 + 0.5, 0.0, 1.0), clamp(position.y / 0.28, 0.0, 1.0));
        `
      );
      shader.fragmentShader = `
        varying vec2 vPetalUv;
        ${GLSL_CEL_SHADING}
        ${shader.fragmentShader}
      `.replace(
        '#include <dithering_fragment>',
        `
        gl_FragColor.rgb = applyCelLuminance(gl_FragColor.rgb, 3.0, 0.56, 0.14);
        float petalEdge = smoothstep(0.36, 0.50, abs(vPetalUv.x - 0.5)) * 0.45 + smoothstep(0.86, 1.0, vPetalUv.y) * 0.35;
        gl_FragColor.rgb = mix(gl_FragColor.rgb, gl_FragColor.rgb * 0.32 + vec3(0.02, 0.02, 0.045), clamp(petalEdge, 0.0, 0.48));
        #include <dithering_fragment>
        `
      );
    };
    this.petalMesh = new THREE.InstancedMesh(this.petalGeo, this.petalMat, MAX_PETALS);
    this.petalMesh.name = 'FLORA_BLOOM_PETALS_01';
    this.petalMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.petalMesh.count = 0;
    this.petalMesh.frustumCulled = false;
    this.group.add(this.petalMesh);

    this.coreGeo = new THREE.SphereGeometry(0.055, 8, 6);
    this.coreMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      toneMapped: false,
    });
    this.coreMesh = new THREE.InstancedMesh(this.coreGeo, this.coreMat, MAX_BLOSSOMS);
    this.coreMesh.name = 'FLORA_BLOOM_CORES_01';
    this.coreMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.coreMesh.count = 0;
    this.coreMesh.frustumCulled = false;
    this.group.add(this.coreMesh);

    this.particles = Array.from({ length: maxParticles }, () => ({
      active: false,
      kind: 0,
      x: 0,
      y: -100,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      life: 0,
      maxLife: 1,
      size: 0.1,
      r: 1,
      g: 0.9,
      b: 0.5,
      phase: 0,
    }));
    this.positions = new Float32Array(maxParticles * 3);
    this.sizes = new Float32Array(maxParticles);
    this.alphas = new Float32Array(maxParticles);
    this.kinds = new Float32Array(maxParticles);
    this.colors = new Float32Array(maxParticles * 3);
    for (let i = 0; i < maxParticles; i++) {
      this.positions[i * 3 + 1] = -100;
    }

    this.particleGeo = new THREE.BufferGeometry();
    this.particleGeo.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    this.particleGeo.setAttribute('aSize', new THREE.BufferAttribute(this.sizes, 1));
    this.particleGeo.setAttribute('aAlpha', new THREE.BufferAttribute(this.alphas, 1));
    this.particleGeo.setAttribute('aKind', new THREE.BufferAttribute(this.kinds, 1));
    this.particleGeo.setAttribute('aColor', new THREE.BufferAttribute(this.colors, 3));

    this.particleMat = new THREE.ShaderMaterial({
      uniforms: {},
      vertexShader: /* glsl */ `
        attribute float aSize;
        attribute float aAlpha;
        attribute float aKind;
        attribute vec3 aColor;
        varying float vAlpha;
        varying float vKind;
        varying vec3 vColor;
        void main() {
          vAlpha = aAlpha;
          vKind = aKind;
          vColor = aColor;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = clamp(aSize * (300.0 / max(1.0, -mv.z)), 1.5, 28.0);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        varying float vAlpha;
        varying float vKind;
        varying vec3 vColor;
        void main() {
          if (vAlpha <= 0.005) discard;
          vec2 c = gl_PointCoord - vec2(0.5);
          float r = length(c) * 2.0;
          if (r > 1.0) discard;

          if (vKind > 0.5 && vKind < 1.5) {
            // Oxygen pearling micro-bubble: crisp Fresnel rim + tiny specular dot
            float rim = smoothstep(0.55, 0.88, r) * (1.0 - smoothstep(0.88, 1.0, r));
            float spec = exp(-dot(c - vec2(-0.18, 0.18), c - vec2(-0.18, 0.18)) * 38.0);
            vec3 bCol = mix(vec3(0.75, 0.94, 1.0), vec3(1.0), spec);
            gl_FragColor = vec4(bCol, (rim * 0.85 + spec * 0.9 + 0.10) * vAlpha);
          } else {
            // Pollen mote (kind 0) or coral spawn bead (kind 2)
            float soft = exp(-r * r * (vKind > 1.5 ? 2.4 : 3.2));
            gl_FragColor = vec4(vColor, soft * vAlpha);
          }
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.NormalBlending,
    });

    this.particleMesh = new THREE.Points(this.particleGeo, this.particleMat);
    this.particleMesh.name = 'FLORA_BLOOM_PARTICLES_01';
    this.particleMesh.frustumCulled = false;
    this.group.add(this.particleMesh);

    if (scene) {
      scene.add(this.group);
    }
  }

  private rand(): number {
    this.seed = (this.seed + 0x6d2b79f5) >>> 0;
    let t = this.seed;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  private alloc(): FloraParticle {
    const len = this.particles.length;
    for (let a = 0; a < len; a++) {
      const idx = (this.cursor + a) % len;
      if (!this.particles[idx].active) {
        this.cursor = (idx + 1) % len;
        return this.particles[idx];
      }
    }
    const p = this.particles[this.cursor];
    this.cursor = (this.cursor + 1) % len;
    return p;
  }

  private sampleRodOffsetInto(
    rodOffsets: readonly THREE.Vector3[] | undefined,
    h: number,
    out: THREE.Vector3
  ): void {
    if (!rodOffsets || rodOffsets.length < 5) {
      out.set(0, 0, 0);
      return;
    }
    const f = Math.max(0, Math.min(1, h)) * 4;
    const i0 = Math.min(3, Math.floor(f));
    const t = f - i0;
    const a = rodOffsets[i0];
    const b = rodOffsets[i0 + 1];
    out.set(
      a.x + (b.x - a.x) * t,
      a.y + (b.y - a.y) * t,
      a.z + (b.z - a.z) * t
    );
  }

  public spawnPollenBurst(x: number, y: number, z: number, count: number, colorHex: number): void {
    this.tmpColor.setHex(colorHex);
    for (let i = 0; i < count; i++) {
      const p = this.alloc();
      const ang = this.rand() * Math.PI * 2;
      const rad = 0.08 + this.rand() * 0.42;
      p.active = true;
      p.kind = 0;
      p.x = x + Math.cos(ang) * 0.08;
      p.y = y + 0.05;
      p.z = z + Math.sin(ang) * 0.08;
      p.vx = Math.cos(ang) * rad;
      p.vy = 0.18 + this.rand() * 0.48;
      p.vz = Math.sin(ang) * rad;
      p.life = 0;
      p.maxLife = 2.4 + this.rand() * 2.2;
      p.size = 0.14 + this.rand() * 0.16;
      p.r = Math.min(1.5, this.tmpColor.r * 1.35);
      p.g = Math.min(1.5, this.tmpColor.g * 1.35);
      p.b = Math.min(1.5, this.tmpColor.b * 1.35);
      p.phase = this.rand() * Math.PI * 2;
    }
  }

  public spawnOxygenPearl(x: number, y: number, z: number, count: number = 1): void {
    for (let i = 0; i < count; i++) {
      const p = this.alloc();
      p.active = true;
      p.kind = 1;
      p.x = x + (this.rand() - 0.5) * 0.32;
      p.y = y + this.rand() * 0.12;
      p.z = z + (this.rand() - 0.5) * 0.32;
      p.vx = (this.rand() - 0.5) * 0.06;
      p.vy = 0.58 + this.rand() * 0.45;
      p.vz = (this.rand() - 0.5) * 0.06;
      p.life = 0;
      p.maxLife = 4.2 + this.rand() * 2.8;
      p.size = 0.12 + this.rand() * 0.11;
      p.r = 0.85;
      p.g = 0.96;
      p.b = 1.0;
      p.phase = this.rand() * Math.PI * 2;
    }
  }

  public spawnCoralMassWave(
    colonies: ReadonlyArray<{ worldX: number; worldY: number; worldZ: number; presence: number }>,
    intensity: number = 1.0
  ): void {
    const palette = [0xffa6b8, 0xffd28a, 0xff8fab];
    for (let c = 0; c < colonies.length; c++) {
      const col = colonies[c];
      if (col.presence < 0.25) continue;
      const beads = Math.max(2, Math.round(3 + intensity * 3));
      const tintHex = palette[c % palette.length];
      this.tmpColor.setHex(tintHex);
      for (let i = 0; i < beads; i++) {
        const p = this.alloc();
        const ang = this.rand() * Math.PI * 2;
        const r = this.rand() * 0.65;
        p.active = true;
        p.kind = 2;
        p.x = col.worldX + Math.cos(ang) * r;
        p.y = col.worldY + 0.35 + this.rand() * 0.45;
        p.z = col.worldZ + Math.sin(ang) * r;
        p.vx = (this.rand() - 0.5) * 0.14;
        p.vy = 0.16 + this.rand() * 0.28;
        p.vz = (this.rand() - 0.5) * 0.14;
        p.life = 0;
        p.maxLife = 5.5 + this.rand() * 3.5;
        p.size = 0.16 + this.rand() * 0.12;
        p.r = Math.min(1.4, this.tmpColor.r * 1.2);
        p.g = Math.min(1.4, this.tmpColor.g * 1.2);
        p.b = Math.min(1.4, this.tmpColor.b * 1.2);
        p.phase = this.rand() * Math.PI * 2;
      }
    }
  }

  public update(
    dt: number,
    elapsedTime: number,
    circadianNight: number,
    flowX: number,
    flowZ: number,
    plants: readonly FloraBloomPlantInfo[]
  ): void {
    let petalIdx = 0;
    let coreIdx = 0;

    const maxP = Math.min(plants.length, MAX_FLOWER_PLANTS);
    for (let i = 0; i < maxP; i++) {
      const { plant, antic } = plants[i];
      const growthT = Math.max(0.03, Math.min(1.05, plant.growthScale));
      if (growthT < 0.42 || plant.wiltAmount > 0.55) continue;

      const uRoot = plant.stemMaterial.uniforms.uRootOrigin?.value as THREE.Vector3 | undefined;
      const uRange = plant.stemMaterial.uniforms.uHeightRange?.value as THREE.Vector2 | undefined;
      const rodOffsets = plant.stemMaterial.uniforms.uRodOffsets?.value as THREE.Vector3[] | undefined;
      const rootX = uRoot ? uRoot.x : plant.origin.x;
      const rootY = uRoot ? uRoot.y : plant.origin.y;
      const rootZ = uRoot ? uRoot.z : plant.origin.z;
      const minY = uRange ? uRange.x : rootY;
      const maxY = uRange ? uRange.y : rootY + 3.0;
      const totalH = Math.max(0.4, maxY - minY);

      const idHash = hashId(plant.id);
      const isNocturnal = (plant.genome?.bioluminescence ?? 0.15) >= 0.45;
      const palette = isNocturnal ? NOCTURNAL_PETAL_PALETTE : DIURNAL_PETAL_PALETTE;
      const petalHex = palette[idHash % palette.length];

      const effectiveOpen = antic ? antic.effectiveOpen : 0.65;
      const shiver = antic ? antic.shiver : 0.0;
      const bioBoost = antic ? antic.bioWaveStrength : 0.0;
      const budScale = Math.min(1.0, (growthT - 0.42) / 0.35) * (0.78 + effectiveOpen * 0.42) * (1.0 - plant.wiltAmount * 0.65);

      const blossomCount = plant.morphology === 'amazon_sword' || plant.morphology === 'giant_kelp' ? 2 : BLOSSOMS_PER_PLANT;
      for (let b = 0; b < blossomCount; b++) {
        if (coreIdx >= MAX_BLOSSOMS || petalIdx + PETALS_PER_BLOSSOM > MAX_PETALS) break;
        const seedB = idHash + b * 7919;
        const hFrac = 0.64 + b * 0.14 + ((seedB % 100) / 100 - 0.5) * 0.06;
        const ang = (b * 2.25 + (seedB % 360) * 0.01745);
        const rad = (0.14 + (b === 0 ? 0.0 : 0.14 + ((seedB % 50) / 50) * 0.18)) * growthT;

        this.sampleRodOffsetInto(rodOffsets, hFrac, this.tmpBlossomPos);
        const bx = rootX + Math.cos(ang) * rad + this.tmpBlossomPos.x;
        const by = minY + totalH * hFrac * growthT - Math.pow(hFrac, 2.2) * plant.wiltAmount * 1.4 * growthT + this.tmpBlossomPos.y;
        const bz = rootZ + Math.sin(ang) * rad + this.tmpBlossomPos.z;

        // Spawn one-shot pollen & oxygen pearling from the lead blossom
        if (dt > 0 && b === 0 && antic) {
          if (antic.pollenBurstCount > 0) {
            this.spawnPollenBurst(bx, by, bz, antic.pollenBurstCount, petalHex);
          }
          if (antic.pearlBubbleCount > 0) {
            this.spawnOxygenPearl(bx, by, bz, antic.pearlBubbleCount);
          }
        }

        // Stamen core glow
        const coreGlow = 0.62 + effectiveOpen * 0.55 + (isNocturnal ? circadianNight * 0.85 : 0.15) + bioBoost * 0.9;
        this.tmpPos.set(bx, by + 0.03 * budScale, bz);
        this.tmpEuler.set(0, elapsedTime * 0.4 + ang, 0);
        this.tmpQuat.setFromEuler(this.tmpEuler);
        const coreS = budScale * (0.65 + 0.55 * effectiveOpen);
        this.tmpScale.set(coreS, coreS, coreS);
        this.tmpMat.compose(this.tmpPos, this.tmpQuat, this.tmpScale);
        this.coreMesh.setMatrixAt(coreIdx, this.tmpMat);
        if (isNocturnal) {
          this.tmpColor.setHex(petalHex).multiplyScalar(0.95 + coreGlow * 0.6);
        } else {
          this.tmpColor.setHex(0xffdf7a).multiplyScalar(0.75 + coreGlow * 0.45);
        }
        this.coreMesh.setColorAt(coreIdx, this.tmpColor);
        coreIdx++;

        // 6 cupped petals opening smoothly from tight bud (tilt ~ 0.18 rad) -> full bloom (tilt ~ 1.24 rad)
        const shiverWobble = shiver * Math.sin(elapsedTime * 34.0 + b * 1.9) * 0.14;
        const tilt = 0.18 + effectiveOpen * 1.06 + shiverWobble;
        const tiltX = Math.sin(elapsedTime * 1.2 + b + (seedB % 13)) * 0.08;
        this.tmpColor.setHex(petalHex).multiplyScalar(
          0.72 + effectiveOpen * 0.32 + (isNocturnal ? circadianNight * 0.55 : 0.0) + bioBoost * 0.55
        );

        for (let k = 0; k < PETALS_PER_BLOSSOM; k++) {
          const pAng = ang + (k / PETALS_PER_BLOSSOM) * Math.PI * 2;
          this.tmpPos.set(bx, by, bz);
          this.tmpEuler.set(tilt + tiltX, pAng, 0, 'YXZ');
          this.tmpQuat.setFromEuler(this.tmpEuler);
          this.tmpScale.set(budScale, budScale * (0.85 + effectiveOpen * 0.25), budScale);
          this.tmpMat.compose(this.tmpPos, this.tmpQuat, this.tmpScale);
          this.petalMesh.setMatrixAt(petalIdx, this.tmpMat);
          this.petalMesh.setColorAt(petalIdx, this.tmpColor);
          petalIdx++;
        }
      }
    }

    this.petalMesh.count = petalIdx;
    this.petalMesh.instanceMatrix.needsUpdate = true;
    if (this.petalMesh.instanceColor) this.petalMesh.instanceColor.needsUpdate = true;

    this.coreMesh.count = coreIdx;
    this.coreMesh.instanceMatrix.needsUpdate = true;
    if (this.coreMesh.instanceColor) this.coreMesh.instanceColor.needsUpdate = true;

    // Update shared pollen / pearling / coral spawn particles
    let dirty = false;
    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i];
      if (!p.active) {
        if (this.alphas[i] !== 0) {
          this.positions[i * 3 + 1] = -100;
          this.alphas[i] = 0;
          dirty = true;
        }
        continue;
      }
      dirty = true;
      if (dt > 0) {
        p.life += dt;
        if (p.life >= p.maxLife || p.y > 6.65) {
          p.active = false;
          this.positions[i * 3 + 1] = -100;
          this.alphas[i] = 0;
          continue;
        }
        const swirl = Math.sin(elapsedTime * 3.1 + p.phase) * 0.25;
        if (p.kind === 1) {
          // Rising oxygen pearling micro-bubble
          p.vx += (flowX * 0.25 + swirl * 0.45 - p.vx) * dt * 2.4;
          p.vz += (flowZ * 0.25 + Math.cos(elapsedTime * 2.7 + p.phase) * 0.1 - p.vz) * dt * 2.4;
          p.vy = Math.min(1.4, p.vy + 0.08 * dt);
        } else if (p.kind === 2) {
          // Reverse-snow coral spawning bead
          p.vx += (flowX * 0.35 + swirl * 0.3 - p.vx) * dt * 1.4;
          p.vz += (flowZ * 0.35 - p.vz) * dt * 1.4;
          p.vy *= Math.exp(-0.08 * dt);
        } else {
          // Drifting glowing pollen mote
          p.vx += (flowX * 0.45 + swirl * 0.5 - p.vx) * dt * 1.8;
          p.vz += (flowZ * 0.45 + Math.cos(elapsedTime * 2.4 + p.phase) * 0.18 - p.vz) * dt * 1.8;
          p.vy = p.vy * Math.exp(-0.55 * dt) + 0.03 * dt;
        }
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.z += p.vz * dt;
      }

      const lifeT = p.life / Math.max(0.05, p.maxLife);
      const env = Math.sin(lifeT * Math.PI);
      this.positions[i * 3 + 0] = p.x;
      this.positions[i * 3 + 1] = p.y;
      this.positions[i * 3 + 2] = p.z;
      this.sizes[i] = p.size * (p.kind === 1 ? 0.8 + lifeT * 0.4 : 0.9 + lifeT * 0.5);
      this.alphas[i] = env * (p.kind === 1 ? 0.72 : 0.88);
      this.kinds[i] = p.kind;
      this.colors[i * 3 + 0] = p.r;
      this.colors[i * 3 + 1] = p.g;
      this.colors[i * 3 + 2] = p.b;
    }

    if (dirty) {
      (this.particleGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
      (this.particleGeo.attributes.aSize as THREE.BufferAttribute).needsUpdate = true;
      (this.particleGeo.attributes.aAlpha as THREE.BufferAttribute).needsUpdate = true;
      (this.particleGeo.attributes.aKind as THREE.BufferAttribute).needsUpdate = true;
      (this.particleGeo.attributes.aColor as THREE.BufferAttribute).needsUpdate = true;
    }
  }

  public getActiveParticleCount(): number {
    let n = 0;
    for (let i = 0; i < this.particles.length; i++) {
      if (this.particles[i].active) n++;
    }
    return n;
  }

  public dispose(): void {
    this.group.parent?.remove(this.group);
    this.petalGeo.dispose();
    this.petalMat.dispose();
    this.coreGeo.dispose();
    this.coreMat.dispose();
    this.particleGeo.dispose();
    this.particleMat.dispose();
  }
}
