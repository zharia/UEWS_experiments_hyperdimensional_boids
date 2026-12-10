/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import * as THREE from 'three';
import { BoidSimulation4D } from '../simulation/boids4D';
import { LandscapeProjection } from '../landscape/LandscapeProjection';
import { BiomeSample, createEmptyBiomeSample, sampleBiomeAt } from '../biome/BiomeField4D';
import { GLSL_PERTURB_NORMAL } from './surfaceMaps';
import { toroidalDistanceW } from '../space/Metric4D';

interface BenthicAnchor {
  x: number;
  y: number;
  z: number;
  scale: number;
  rotY: number;
  phase: number;
  colorSeed: number;
  retract: number;
}

interface CombJellyState {
  x: number;
  y: number;
  z: number;
  w: number;
  vx: number;
  vy: number;
  vz: number;
  dirX: number;
  dirY: number;
  dirZ: number;
  squash: number;
  squashVel: number;
  scale: number;
  phase: number;
  hueOffset: number;
  temporalAlpha: number;
}

interface BubbleRingState {
  active: boolean;
  x: number;
  y: number;
  z: number;
  age: number;
  vy: number;
  wobblePhase: number;
  mesh: THREE.Mesh;
}

/**
 * Low-cost, high-reward biodiversity & 4D optical novelties:
 * 1. Hydrothermal Rift Tube Worms (44 instanced stalks around caldera & white-smoker vents)
 * 2. Sand Garden Eels (22 instanced eels in open front sand patches that duck into burrows when startled)
 * 3. Rainbow Comb Jellies / Ctenophores (8 translucent pelagic drifters with ciliary diffraction bands)
 * 4. 4D Chrono-Lens Refractive Probe Sphere (visual boundary of active local w-shift window)
 * 5. Rising Toroidal Bubble Rings (6 pooled rings emitted periodically from cavern & caldera seeps)
 */
export class BenthicAndPelagicNoveltiesManager {
  public readonly group: THREE.Group = new THREE.Group();

  // 1. Rift Tube Worms
  private tubeWormMesh!: THREE.InstancedMesh;
  private tubeWormMat!: THREE.ShaderMaterial;
  private tubeWormAttrRetract!: THREE.InstancedBufferAttribute;
  private tubeWormAttrSeed!: THREE.InstancedBufferAttribute;
  private tubeWormAttrPhase!: THREE.InstancedBufferAttribute;
  private tubeWorms: BenthicAnchor[] = [];

  // 2. Sand Garden Eels
  private gardenEelMesh!: THREE.InstancedMesh;
  private gardenEelMat!: THREE.ShaderMaterial;
  private gardenEelAttrRetract!: THREE.InstancedBufferAttribute;
  private gardenEelAttrSeed!: THREE.InstancedBufferAttribute;
  private gardenEelAttrPhase!: THREE.InstancedBufferAttribute;
  private gardenEels: BenthicAnchor[] = [];

  // 3. Rainbow Comb Jellies
  private combJellyMesh!: THREE.InstancedMesh;
  private combJellyMat!: THREE.ShaderMaterial;
  private combJellyAttrState!: THREE.InstancedBufferAttribute;
  private combJellies: CombJellyState[] = [];

  // 4. 4D Chrono-Lens Sphere
  private chronoLensMesh!: THREE.Mesh;
  private chronoLensMat!: THREE.ShaderMaterial;

  // 5. Rising Bubble Rings
  private bubbleRingGeo!: THREE.TorusGeometry;
  private bubbleRingMat!: THREE.MeshPhysicalMaterial;
  private bubbleRings: BubbleRingState[] = [];
  private bubbleRingTimer: number = 1.4;
  public readonly activeBubbleRingTargets: Array<{ x: number; y: number; z: number; radius: number }> = [];
  private readonly bubbleRingTargetPool: Array<{ x: number; y: number; z: number; radius: number }> = Array.from(
    { length: 6 },
    () => ({ x: 0, y: 0, z: 0, radius: 0.4 })
  );

  // Reusable math helpers (zero per-frame allocations)
  private readonly dummy: THREE.Object3D = new THREE.Object3D();
  private readonly _upVec: THREE.Vector3 = new THREE.Vector3(0, 1, 0);
  private readonly _dirVec: THREE.Vector3 = new THREE.Vector3(0, 1, 0);
  private readonly _spinQuat: THREE.Quaternion = new THREE.Quaternion();
  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly materials: THREE.Material[] = [];
  private readonly chronoBiomeCache: BiomeSample = createEmptyBiomeSample();

  constructor(scene: THREE.Scene, landscapeProjection?: LandscapeProjection) {
    this.group.name = 'benthic_pelagic_novelties';
    this.initTubeWorms(landscapeProjection);
    this.initGardenEels(landscapeProjection);
    this.initCombJellies();
    this.initChronoLensSphere();
    this.initBubbleRings();
    scene.add(this.group);
  }

  private deterministicRand(seed: number): number {
    const s = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
    return s - Math.floor(s);
  }

  private initTubeWorms(landscapeProjection?: LandscapeProjection): void {
    const count = 44;
    const geo = new THREE.CylinderGeometry(0.036, 0.048, 0.78, 7, 6, false);
    geo.translate(0, 0.39, 0);
    this.geometries.push(geo);

    const retractArr = new Float32Array(count);
    const seedArr = new Float32Array(count);
    const phaseArr = new Float32Array(count);

    this.tubeWormAttrRetract = new THREE.InstancedBufferAttribute(retractArr, 1);
    this.tubeWormAttrSeed = new THREE.InstancedBufferAttribute(seedArr, 1);
    this.tubeWormAttrPhase = new THREE.InstancedBufferAttribute(phaseArr, 1);
    geo.setAttribute('aRetract', this.tubeWormAttrRetract);
    geo.setAttribute('aColorSeed', this.tubeWormAttrSeed);
    geo.setAttribute('aPhase', this.tubeWormAttrPhase);

    this.tubeWormMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uNightGlow: { value: 0.25 },
      },
      vertexShader: `
        attribute float aRetract;
        attribute float aColorSeed;
        attribute float aPhase;
        uniform float uTime;
        varying float vH;
        varying float vSeed;
        varying float vRetract;
        varying vec3 vWorldPos;
        varying vec3 vNormalWorld;

        void main() {
          vH = clamp(position.y / 0.78, 0.0, 1.0);
          vSeed = aColorSeed;
          vRetract = aRetract;

          vec3 pos = position;
          // Retract gill crown down into chitinous tube when startled
          float crownMask = smoothstep(0.74, 0.86, vH);
          pos.y *= mix(1.0, 0.76, aRetract * crownMask);

          // Plume gill flare at tip when extended
          float flare = crownMask * (1.0 - aRetract * 0.85) * 1.9;
          pos.xz *= (1.0 + flare);

          // Gentle hydrothermal current sway
          float sway = sin(uTime * 1.8 + aPhase + vH * 2.1) * 0.065 * vH * vH;
          pos.x += sway;
          pos.z += cos(uTime * 1.4 + aPhase * 1.3) * 0.045 * vH * vH;

          vec4 worldPos = modelMatrix * instanceMatrix * vec4(pos, 1.0);
          vWorldPos = worldPos.xyz;
          vNormalWorld = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * normal);
          gl_Position = projectionMatrix * viewMatrix * worldPos;
        }
      `,
      fragmentShader: `
        uniform float uNightGlow;
        varying float vH;
        varying float vSeed;
        varying float vRetract;
        varying vec3 vWorldPos;
        varying vec3 vNormalWorld;

        ${GLSL_PERTURB_NORMAL}

        void main() {
          // Chitinous pale parchment stalk with banded rings
          float bandWave = sin(vH * 28.0);
          float band = 0.88 + 0.12 * bandWave;
          vec3 tubeCol = vec3(0.78, 0.74, 0.66) * band;

          // Vivid hydrothermal crimson / cyan-magenta gill crown
          vec3 crimson = vec3(0.96, 0.18, 0.22);
          vec3 electricCyan = vec3(0.18, 0.90, 0.98);
          vec3 crownCol = mix(crimson, electricCyan, step(0.62, vSeed));

          float isCrown = smoothstep(0.75, 0.84, vH) * (1.0 - vRetract * 0.9);
          vec3 col = mix(tubeCol, crownCol, isCrown);

          // Bump-mapped chitinous ring ridges & gill plume filaments
          vec3 N = chronosPerturbNormal(vWorldPos, normalize(vNormalWorld), bandWave * (1.0 - isCrown * 0.5), 0.024);
          vec3 L = normalize(vec3(0.25, 0.94, 0.22));
          vec3 V = normalize(cameraPosition - vWorldPos);
          float wrapDiff = max(0.0, (dot(N, L) + 0.45) / 1.45);
          float spec = pow(max(0.0, dot(N, normalize(L + V))), 24.0) * 0.18;

          vec3 lit = col * (0.42 + 0.68 * wrapDiff) + vec3(spec * (1.0 - isCrown));
          // Subtle nocturnal bioluminescent rim on extended gill plumes
          lit += crownCol * isCrown * (0.35 + uNightGlow * 0.75);
          gl_FragColor = vec4(lit, 1.0);
        }
      `,
    });
    this.materials.push(this.tubeWormMat);

    this.tubeWormMesh = new THREE.InstancedMesh(geo, this.tubeWormMat, count);
    this.tubeWormMesh.frustumCulled = false;

    const clusterCenters = [
      { x: 4.75, z: -2.75, rMin: 1.55, rMax: 2.35, n: 28 }, // Around VOLCANO_CALDERA_01 flanks
      { x: -5.8, z: -4.0, rMin: 1.05, rMax: 1.75, n: 16 }, // Around THERMAL_VENT_WHITE_01
    ];

    let idx = 0;
    for (let c = 0; c < clusterCenters.length; c++) {
      const cluster = clusterCenters[c];
      for (let k = 0; k < cluster.n && idx < count; k++) {
        const angle = (k / cluster.n) * Math.PI * 2 + this.deterministicRand(idx * 3.1) * 0.45;
        const radius = cluster.rMin + this.deterministicRand(idx * 5.7) * (cluster.rMax - cluster.rMin);
        const wx = THREE.MathUtils.clamp(cluster.x + Math.cos(angle) * radius, -13.2, 13.2);
        const wz = THREE.MathUtils.clamp(cluster.z + Math.sin(angle) * radius, -5.5, 5.3);
        const sandY = landscapeProjection ? landscapeProjection.getHeightAt(wx, wz) : -6.65;
        const wy = sandY - 0.04;
        const scale = 0.72 + this.deterministicRand(idx * 7.3) * 0.58;
        const phase = this.deterministicRand(idx * 11.9) * Math.PI * 2;
        const colorSeed = this.deterministicRand(idx * 17.3);

        this.tubeWorms.push({
          x: wx,
          y: wy,
          z: wz,
          scale,
          rotY: angle,
          phase,
          colorSeed,
          retract: 0,
        });

        seedArr[idx] = colorSeed;
        phaseArr[idx] = phase;
        retractArr[idx] = 0;
        idx++;
      }
    }

    this.tubeWormAttrSeed.needsUpdate = true;
    this.tubeWormAttrPhase.needsUpdate = true;
    this.tubeWormAttrRetract.needsUpdate = true;
    this.group.add(this.tubeWormMesh);
  }

  private initGardenEels(landscapeProjection?: LandscapeProjection): void {
    const count = 22;
    const geo = new THREE.CylinderGeometry(0.022, 0.036, 0.88, 7, 10, false);
    geo.translate(0, 0.44, 0);
    this.geometries.push(geo);

    const retractArr = new Float32Array(count);
    const seedArr = new Float32Array(count);
    const phaseArr = new Float32Array(count);

    this.gardenEelAttrRetract = new THREE.InstancedBufferAttribute(retractArr, 1);
    this.gardenEelAttrSeed = new THREE.InstancedBufferAttribute(seedArr, 1);
    this.gardenEelAttrPhase = new THREE.InstancedBufferAttribute(phaseArr, 1);
    geo.setAttribute('aRetract', this.gardenEelAttrRetract);
    geo.setAttribute('aColorSeed', this.gardenEelAttrSeed);
    geo.setAttribute('aPhase', this.gardenEelAttrPhase);

    this.gardenEelMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
      },
      vertexShader: `
        attribute float aRetract;
        attribute float aColorSeed;
        attribute float aPhase;
        uniform float uTime;
        varying float vH;
        varying float vSeed;
        varying vec3 vWorldPos;
        varying vec3 vNormalWorld;

        void main() {
          vH = clamp(position.y / 0.88, 0.0, 1.0);
          vSeed = aColorSeed;

          vec3 pos = position;
          // Duck down into burrow when startled (>0), stretch higher curiously when negative (<0)
          float emerge = clamp(1.0 - aRetract * 0.88, 0.12, 1.42);
          pos.y *= emerge;

          // Sinuous S-curve garden eel posture rising toward the current
          float wave = sin(uTime * 2.3 + aPhase - vH * 4.4) * 0.085 * vH * emerge;
          float arch = sin(vH * 2.4) * 0.11 * emerge;
          pos.x += wave + arch;
          pos.z += cos(uTime * 1.9 + aPhase * 1.2 - vH * 3.8) * 0.045 * vH * emerge;

          vec4 worldPos = modelMatrix * instanceMatrix * vec4(pos, 1.0);
          vWorldPos = worldPos.xyz;
          vNormalWorld = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * normal);
          gl_Position = projectionMatrix * viewMatrix * worldPos;
        }
      `,
      fragmentShader: `
        varying float vH;
        varying float vSeed;
        varying vec3 vWorldPos;
        varying vec3 vNormalWorld;

        ${GLSL_PERTURB_NORMAL}

        void main() {
          // Spotted heteroconcger / garden eel patterning (ivory-cream with speckled bands)
          vec3 ivory = vec3(0.92, 0.87, 0.72);
          vec3 darkSpot = vec3(0.24, 0.21, 0.18);
          float spotField = sin(vH * 34.0 + vSeed * 20.0) * cos(vH * 14.0);
          float spots = step(0.38, spotField);
          vec3 col = mix(ivory, darkSpot, spots * 0.65);

          // Tiny dark eye near snout tip
          float snoutMask = smoothstep(0.90, 0.97, vH);
          col = mix(col, vec3(0.10, 0.12, 0.16), snoutMask * 0.45);

          // Subtle dermal ring bump & wet underwater shading
          float eelBump = sin(vH * 52.0) * 0.35 + spotField * 0.25;
          vec3 N = chronosPerturbNormal(vWorldPos, normalize(vNormalWorld), eelBump, 0.015);
          vec3 L = normalize(vec3(0.25, 0.94, 0.22));
          vec3 V = normalize(cameraPosition - vWorldPos);
          float wrapDiff = max(0.0, (dot(N, L) + 0.50) / 1.50);
          float spec = pow(max(0.0, dot(N, normalize(L + V))), 32.0) * 0.24;

          gl_FragColor = vec4(col * (0.45 + 0.65 * wrapDiff) + vec3(spec), 1.0);
        }
      `,
    });
    this.materials.push(this.gardenEelMat);

    this.gardenEelMesh = new THREE.InstancedMesh(geo, this.gardenEelMat, count);
    this.gardenEelMesh.frustumCulled = false;

    const colonies = [
      { cx: -1.8, cz: 2.6, r: 1.5, n: 12 }, // Open front-center-left sand patch
      { cx: 7.4, cz: 2.9, r: 1.4, n: 10 },  // Open front-right sand patch
    ];

    let idx = 0;
    for (let c = 0; c < colonies.length; c++) {
      const col = colonies[c];
      for (let k = 0; k < col.n && idx < count; k++) {
        const a = this.deterministicRand(100 + idx * 4.7) * Math.PI * 2;
        const rad = 0.3 + Math.sqrt(this.deterministicRand(200 + idx * 8.3)) * col.r;
        const wx = THREE.MathUtils.clamp(col.cx + Math.cos(a) * rad, -13.0, 13.0);
        const wz = THREE.MathUtils.clamp(col.cz + Math.sin(a) * rad, -4.8, 5.2);
        const sandY = landscapeProjection ? landscapeProjection.getHeightAt(wx, wz) : -6.7;
        const scale = 0.8 + this.deterministicRand(300 + idx * 3.9) * 0.45;
        const phase = this.deterministicRand(400 + idx * 6.1) * Math.PI * 2;
        const colorSeed = this.deterministicRand(500 + idx * 9.3);

        this.gardenEels.push({
          x: wx,
          y: sandY - 0.05,
          z: wz,
          scale,
          rotY: 0.2 + this.deterministicRand(600 + idx) * 0.4,
          phase,
          colorSeed,
          retract: 0,
        });

        seedArr[idx] = colorSeed;
        phaseArr[idx] = phase;
        retractArr[idx] = 0;
        idx++;
      }
    }

    this.gardenEelAttrSeed.needsUpdate = true;
    this.gardenEelAttrPhase.needsUpdate = true;
    this.gardenEelAttrRetract.needsUpdate = true;
    this.group.add(this.gardenEelMesh);
  }

  private initCombJellies(): void {
    const count = 8;
    const geo = new THREE.SphereGeometry(0.24, 16, 12);
    geo.scale(0.85, 1.38, 0.85);
    this.geometries.push(geo);

    const stateArr = new Float32Array(count * 4);
    this.combJellyAttrState = new THREE.InstancedBufferAttribute(stateArr, 4);
    geo.setAttribute('aJellyState', this.combJellyAttrState);

    this.combJellyMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      uniforms: {
        uTime: { value: 0 },
      },
      vertexShader: `
        attribute vec4 aJellyState; // x: temporalAlpha, y: phase, z: hueOffset, w: pulse
        uniform float uTime;
        varying vec3 vLocalPos;
        varying vec3 vNormalDir;
        varying vec4 vState;

        void main() {
          vState = aJellyState;
          vec3 pos = position;
          // Soft-body peristaltic ciliary wave & gentle elastic lobe undulation
          float wavePhase = uTime * 2.1 + aJellyState.y - pos.y * 4.4;
          float wave = sin(wavePhase) * (0.065 + 0.045 * aJellyState.w);
          float lobeBias = smoothstep(0.32, -0.32, pos.y);
          pos.xz *= (1.0 + wave * (0.65 + 0.55 * lobeBias));
          pos.y += cos(wavePhase) * 0.018 * lobeBias;
          vLocalPos = pos;
          vNormalDir = normalize(normalMatrix * normal);

          vec4 mvPos = modelViewMatrix * instanceMatrix * vec4(pos, 1.0);
          gl_Position = projectionMatrix * mvPos;
        }
      `,
      fragmentShader: `
        uniform float uTime;
        varying vec3 vLocalPos;
        varying vec3 vNormalDir;
        varying vec4 vState;

        vec3 hsv2rgb(vec3 c) {
          vec4 K = vec4(1.0, 2.0/3.0, 1.0/3.0, 3.0);
          vec3 p = abs(fract(c.xxx + K.xyz) * 6.0 - K.www);
          return c.z * mix(K.xxx, clamp(p - K.xxx, 0.0, 1.0), c.y);
        }

        void main() {
          float alpha = vState.x;
          if (alpha <= 0.02) discard;

          float theta = atan(vLocalPos.z, vLocalPos.x);
          // 8 shimmering ciliary comb rows running meridionally along bell
          float combRow = pow(max(0.0, cos(theta * 4.0)), 6.0);
          float diffraction = fract(vLocalPos.y * 1.4 - uTime * 0.65 + vState.z);
          vec3 rainbow = hsv2rgb(vec3(diffraction, 0.92, 1.0));

          // Edge fresnel shell glow
          float fresnel = pow(1.0 - abs(vNormalDir.z), 2.2);
          vec3 bodyGlow = vec3(0.22, 0.72, 0.95) * fresnel * 0.55;
          vec3 col = bodyGlow + rainbow * combRow * (0.75 + 0.35 * sin(uTime * 4.0 + vState.y));

          float outAlpha = clamp((fresnel * 0.35 + combRow * 0.75) * alpha, 0.0, 0.92);
          gl_FragColor = vec4(col, outAlpha);
        }
      `,
    });
    this.materials.push(this.combJellyMat);

    this.combJellyMesh = new THREE.InstancedMesh(geo, this.combJellyMat, count);
    this.combJellyMesh.frustumCulled = false;

    for (let i = 0; i < count; i++) {
      const ivx = (this.deterministicRand(740 + i * 2) - 0.5) * 0.25;
      const ivy = 0.08 + (this.deterministicRand(750 + i * 3) - 0.5) * 0.14;
      const ivz = (this.deterministicRand(760 + i * 4) - 0.5) * 0.2;
      const len = Math.hypot(ivx, ivy, ivz) || 1;
      this.combJellies.push({
        x: (this.deterministicRand(700 + i * 3) - 0.5) * 20.0,
        y: -2.5 + this.deterministicRand(710 + i * 5) * 6.5,
        z: (this.deterministicRand(720 + i * 7) - 0.5) * 8.0,
        w: this.deterministicRand(730 + i * 11) * 100.0,
        vx: ivx,
        vy: ivy,
        vz: ivz,
        dirX: ivx / len,
        dirY: ivy / len,
        dirZ: ivz / len,
        squash: 0,
        squashVel: 0,
        scale: 0.85 + this.deterministicRand(770 + i * 5) * 0.55,
        phase: this.deterministicRand(780 + i * 6) * Math.PI * 2,
        hueOffset: this.deterministicRand(790 + i * 7),
        temporalAlpha: 1.0,
      });
    }
    this.group.add(this.combJellyMesh);
  }

  private initChronoLensSphere(): void {
    const geo = new THREE.SphereGeometry(1.0, 36, 28);
    this.geometries.push(geo);

    this.chronoLensMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      uniforms: {
        uTime: { value: 0 },
        uOffsetW: { value: 28.0 },
        uTargetWaterColor: { value: new THREE.Color(0.08, 0.25, 0.55) },
        uTargetCausticTint: { value: new THREE.Color(0.35, 0.78, 1.0) },
        uAbyssalGlow: { value: 0.4 },
      },
      vertexShader: `
        varying vec3 vNormalView;
        varying vec3 vViewPos;
        varying vec3 vLocalPos;
        void main() {
          vLocalPos = position;
          vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
          vViewPos = -mvPos.xyz;
          vNormalView = normalize(normalMatrix * normal);
          gl_Position = projectionMatrix * mvPos;
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform float uOffsetW;
        uniform vec3 uTargetWaterColor;
        uniform vec3 uTargetCausticTint;
        uniform float uAbyssalGlow;
        varying vec3 vNormalView;
        varying vec3 vViewPos;
        varying vec3 vLocalPos;

        void main() {
          vec3 V = normalize(vViewPos);
          float rim = 1.0 - abs(dot(normalize(vNormalView), V));
          float fresnel = pow(rim, 2.2);

          // Interior 4D biome water & temporal caustic ripples
          float angle = atan(vLocalPos.y, vLocalPos.x);
          float ticks = pow(max(0.0, cos(angle * 12.0 - uTime * (uOffsetW >= 0.0 ? 2.4 : -2.4))), 10.0);
          float causticRipple = sin(vLocalPos.x * 7.0 + uTime * 2.6) * cos(vLocalPos.y * 7.0 - uTime * 2.1);
          float interiorWaves = 0.5 + 0.5 * causticRipple;

          vec3 futureAccent = vec3(0.20, 0.96, 1.00);
          vec3 pastAccent = vec3(0.95, 0.45, 1.00);
          vec3 dirTint = uOffsetW >= 0.0 ? futureAccent : pastAccent;

          vec3 interiorCol = mix(uTargetWaterColor * 1.4, uTargetCausticTint, interiorWaves * 0.45);
          vec3 rimCol = mix(dirTint, uTargetCausticTint, 0.4) * (0.9 + 0.65 * ticks);

          vec3 finalCol = interiorCol * (0.28 + 0.45 * uAbyssalGlow) + rimCol * (fresnel * 1.55 + ticks * fresnel * 0.85);
          float alpha = clamp(0.14 + fresnel * 0.62 + ticks * fresnel * 0.25, 0.0, 0.85);
          gl_FragColor = vec4(finalCol, alpha);
        }
      `,
    });
    this.materials.push(this.chronoLensMat);

    this.chronoLensMesh = new THREE.Mesh(geo, this.chronoLensMat);
    this.chronoLensMesh.visible = false;
    this.group.add(this.chronoLensMesh);
  }

  private initBubbleRings(): void {
    this.bubbleRingGeo = new THREE.TorusGeometry(0.18, 0.032, 8, 22);
    this.geometries.push(this.bubbleRingGeo);

    this.bubbleRingMat = new THREE.MeshPhysicalMaterial({
      color: 0xcffafe,
      emissive: 0x0891b2,
      emissiveIntensity: 0.45,
      transparent: true,
      opacity: 0.62,
      roughness: 0.08,
      metalness: 0.05,
    });
    this.materials.push(this.bubbleRingMat);

    for (let i = 0; i < 6; i++) {
      const mesh = new THREE.Mesh(this.bubbleRingGeo, this.bubbleRingMat);
      mesh.rotation.x = Math.PI * 0.5;
      mesh.visible = false;
      this.group.add(mesh);
      this.bubbleRings.push({
        active: false,
        x: 0,
        y: -6.0,
        z: 0,
        age: 0,
        vy: 1.4,
        wobblePhase: i * 1.1,
        mesh,
      });
    }
  }

  public spawnBubbleRing(x: number, y: number, z: number): void {
    for (let i = 0; i < this.bubbleRings.length; i++) {
      const ring = this.bubbleRings[i];
      if (!ring.active) {
        ring.active = true;
        ring.x = x;
        ring.y = y;
        ring.z = z;
        ring.age = 0;
        ring.vy = 1.25 + (i % 3) * 0.18;
        ring.mesh.visible = true;
        return;
      }
    }
  }

  public triggerRingPlayImpulse(index: number): void {
    const ring = this.bubbleRings[index];
    if (!ring || !ring.active) return;
    ring.wobblePhase += 0.9;
    ring.vy = Math.min(2.1, ring.vy + 0.25);
  }

  public update(
    dt: number,
    elapsedTime: number,
    boidSim: BoidSimulation4D,
    landscapeProjection?: LandscapeProjection,
    onSurfacePop?: (x: number, z: number, strength: number) => void,
    nightGlow: number = 0.25
  ): void {
    const clampedDt = Math.min(0.05, Math.max(0.0, dt));
    const dummy = this.dummy;
    const macros = boidSim.macroBoidsCache;
    const dist = boidSim.disturbance;
    const vortices = boidSim.fluidVortices;

    // 1. Update Hydrothermal Rift Tube Worms
    this.tubeWormMat.uniforms.uTime.value = elapsedTime;
    this.tubeWormMat.uniforms.uNightGlow.value = nightGlow;
    const wormRetractArr = this.tubeWormAttrRetract.array as Float32Array;
    for (let i = 0; i < this.tubeWorms.length; i++) {
      const w = this.tubeWorms[i];
      if (landscapeProjection) {
        w.y = landscapeProjection.getHeightAt(w.x, w.z) - 0.04;
      }

      let startled = false;
      if (dist) {
        const d2 = (w.x - dist.x) ** 2 + (w.y - dist.y) ** 2 + (w.z - dist.z) ** 2;
        if (d2 < 14.0) startled = true;
      }
      if (!startled) {
        for (let m = 0; m < macros.length; m++) {
          const macro = macros[m];
          const d2 = (w.x - macro.x) ** 2 + (w.y - macro.y) ** 2 + (w.z - macro.z) ** 2;
          if (d2 < 12.0) {
            startled = true;
            break;
          }
        }
      }
      if (!startled) {
        for (let vp = 0; vp < vortices.length; vp++) {
          const v = vortices[vp];
          if (v.age >= v.maxAge) continue;
          const d2 = (w.x - v.x) ** 2 + (w.y - v.y) ** 2 + (w.z - v.z) ** 2;
          if (d2 < v.radius * v.radius) {
            startled = true;
            break;
          }
        }
      }

      const targetRetract = startled ? 1.0 : 0.0;
      const rate = startled ? 7.5 : 1.3;
      w.retract += (targetRetract - w.retract) * Math.min(1.0, clampedDt * rate);
      wormRetractArr[i] = w.retract;

      dummy.position.set(w.x, w.y, w.z);
      dummy.rotation.set(0, w.rotY, 0);
      dummy.scale.set(w.scale, w.scale, w.scale);
      dummy.updateMatrix();
      this.tubeWormMesh.setMatrixAt(i, dummy.matrix);
    }
    this.tubeWormMesh.instanceMatrix.needsUpdate = true;
    this.tubeWormAttrRetract.needsUpdate = true;

    // 2. Update Sand Garden Eels
    this.gardenEelMat.uniforms.uTime.value = elapsedTime;
    const eelRetractArr = this.gardenEelAttrRetract.array as Float32Array;
    for (let i = 0; i < this.gardenEels.length; i++) {
      const eel = this.gardenEels[i];
      if (landscapeProjection) {
        eel.y = landscapeProjection.getHeightAt(eel.x, eel.z) - 0.05;
      }

      let startled = false;
      if (dist) {
        const d2 = (eel.x - dist.x) ** 2 + (eel.y - dist.y) ** 2 + (eel.z - dist.z) ** 2;
        if (d2 < 18.0) startled = true;
      }
      if (!startled) {
        for (let m = 0; m < macros.length; m++) {
          const macro = macros[m];
          const d2 = (eel.x - macro.x) ** 2 + (eel.y - macro.y) ** 2 + (eel.z - macro.z) ** 2;
          if (d2 < 16.0) {
            startled = true;
            break;
          }
        }
      }

      let targetRetract = startled ? 1.0 : 0.0;
      if (!startled) {
        let curious = false;
        if (boidSim.chronoLens.active) {
          const clx = eel.x - boidSim.chronoLens.x;
          const clz = eel.z - boidSim.chronoLens.z;
          if (clx * clx + clz * clz < 20.0) {
            curious = true;
          }
        }
        if (!curious && boidSim.foodPellets.length > 0) {
          for (let f = 0; f < boidSim.foodPellets.length; f++) {
            const fp = boidSim.foodPellets[f];
            const fdx = eel.x - fp.x;
            const fdy = eel.y - fp.y;
            const fdz = eel.z - fp.z;
            if (fdx * fdx + fdy * fdy + fdz * fdz < 11.0) {
              curious = true;
              break;
            }
          }
        }
        if (curious) {
          targetRetract = -0.36;
        }
      }
      const rate = startled ? 8.5 : targetRetract < 0 ? 2.4 : 0.95;
      eel.retract += (targetRetract - eel.retract) * Math.min(1.0, clampedDt * rate);
      eelRetractArr[i] = eel.retract;

      dummy.position.set(eel.x, eel.y, eel.z);
      dummy.rotation.set(0, eel.rotY, 0);
      dummy.scale.set(eel.scale, eel.scale, eel.scale);
      dummy.updateMatrix();
      this.gardenEelMesh.setMatrixAt(i, dummy.matrix);
    }
    this.gardenEelMesh.instanceMatrix.needsUpdate = true;
    this.gardenEelAttrRetract.needsUpdate = true;

    // 3. Update Rainbow Comb Jellies (Ctenophores)
    this.combJellyMat.uniforms.uTime.value = elapsedTime;
    const jellyArr = this.combJellyAttrState.array as Float32Array;
    const wSpan = boidSim.bounds.maxW - boidSim.bounds.minW;
    for (let i = 0; i < this.combJellies.length; i++) {
      const cj = this.combJellies[i];
      const localW = boidSim.evaluateLocalTimeW(cj.x, cj.y, cj.z, wSpan);
      const dw = toroidalDistanceW(cj.w, localW, wSpan);
      if (dw < boidSim.temporalWindow * 1.4) {
        const ratio = dw / (boidSim.temporalWindow * 1.4);
        cj.temporalAlpha = Math.max(0.2, 1.0 - ratio * ratio);
      } else {
        cj.temporalAlpha = boidSim.showTemporalEchoes ? 0.25 : 0.08;
      }

      // Apply fluid vortices gently to drifting comb jellies
      let vortexExcited = 0;
      for (let vp = 0; vp < vortices.length; vp++) {
        const vor = vortices[vp];
        if (vor.age >= vor.maxAge) continue;
        const vdx = cj.x - vor.x;
        const vdy = cj.y - vor.y;
        const vdz = cj.z - vor.z;
        const d2 = vdx * vdx + vdy * vdy + vdz * vdz;
        const r2 = vor.radius * vor.radius;
        if (d2 < r2 && d2 > 0.04) {
          const falloff = (1.0 - d2 / r2) * (1.0 - vor.age / vor.maxAge) * vor.strength;
          cj.vx += (vor.vx - vdy * 0.4) * falloff * clampedDt;
          cj.vy += (vor.vy + vdx * 0.4) * falloff * clampedDt;
          cj.vz += vor.vz * falloff * clampedDt;
          vortexExcited += falloff * 0.6;
        }
      }

      // Smooth multi-harmonic ciliary propulsion + desk-lamp phototaxis + soft tank boundary steering
      let steerX = Math.sin(elapsedTime * 0.32 + cj.phase) * 0.16;
      let steerY = Math.cos(elapsedTime * 0.41 + cj.phase * 1.3) * 0.12;
      let steerZ = Math.sin(elapsedTime * 0.27 - cj.phase) * 0.14;

      let beamBoost = 0;
      if (boidSim.deskLampState.active) {
        const ldx = boidSim.deskLampState.x - cj.x;
        const ldy = boidSim.deskLampState.y - cj.y;
        const ldz = boidSim.deskLampState.z - cj.z;
        const lDist = Math.hypot(ldx, ldy, ldz) || 1.0;
        if (lDist > 1.8 && lDist < 18.0) {
          // Gentle radial attraction + warm orbital swirl around the desk lamp cone
          steerX += (ldx / lDist) * 0.14 - (ldz / lDist) * 0.09;
          steerY += (ldy / lDist) * 0.10;
          steerZ += (ldz / lDist) * 0.14 + (ldx / lDist) * 0.09;
        }
        beamBoost = Math.max(0, 1.0 - lDist / 7.5) * 0.35;
      }

      if (cj.x < -10.5) steerX += (-10.5 - cj.x) * 0.35;
      if (cj.x > 10.5) steerX -= (cj.x - 10.5) * 0.35;
      if (cj.y < -2.6) steerY += (-2.6 - cj.y) * 0.42;
      if (cj.y > 4.4) steerY -= (cj.y - 4.4) * 0.42;
      if (cj.z < -3.6) steerZ += (-3.6 - cj.z) * 0.38;
      if (cj.z > 3.6) steerZ -= (cj.z - 3.6) * 0.38;

      cj.vx += steerX * clampedDt;
      cj.vy += steerY * clampedDt;
      cj.vz += steerZ * clampedDt;

      // Hydrodynamic viscous damping & speed clamping
      const drag = Math.exp(-clampedDt * 0.55);
      cj.vx = THREE.MathUtils.clamp(cj.vx * drag, -0.75, 0.75);
      cj.vy = THREE.MathUtils.clamp(cj.vy * drag, -0.52, 0.52);
      cj.vz = THREE.MathUtils.clamp(cj.vz * drag, -0.60, 0.60);

      cj.x = THREE.MathUtils.clamp(cj.x + cj.vx * clampedDt, -12.4, 12.4);
      cj.y = THREE.MathUtils.clamp(cj.y + cj.vy * clampedDt, -3.6, 5.4);
      cj.z = THREE.MathUtils.clamp(cj.z + cj.vz * clampedDt, -4.8, 4.8);

      // Smooth body axis alignment along curved 3D swim velocity
      const spd = Math.hypot(cj.vx, cj.vy, cj.vz);
      if (spd > 0.02) {
        const alignAlpha = 1.0 - Math.exp(-clampedDt * 3.0);
        cj.dirX += (cj.vx / spd - cj.dirX) * alignAlpha;
        cj.dirY += (cj.vy / spd - cj.dirY) * alignAlpha;
        cj.dirZ += (cj.vz / spd - cj.dirZ) * alignAlpha;
        const dLen = Math.hypot(cj.dirX, cj.dirY, cj.dirZ) || 1.0;
        cj.dirX /= dLen;
        cj.dirY /= dLen;
        cj.dirZ /= dLen;
      }

      // Soft-body elastic squash/stretch spring driven by ciliary thrust & vortices
      const squashTarget = Math.sin(elapsedTime * 1.85 + cj.phase) * 0.08 + Math.min(0.14, spd * 0.14);
      const squashAcc = 38.0 * (squashTarget - cj.squash) - 6.2 * cj.squashVel + vortexExcited * 0.35;
      cj.squashVel += squashAcc * clampedDt;
      cj.squash = THREE.MathUtils.clamp(cj.squash + cj.squashVel * clampedDt, -0.18, 0.22);

      const stretchY = 1.0 + cj.squash;
      const radialScale = cj.scale / Math.sqrt(Math.max(0.65, stretchY));

      dummy.position.set(cj.x, cj.y, cj.z);
      this._dirVec.set(cj.dirX, cj.dirY, cj.dirZ).normalize();
      dummy.quaternion.setFromUnitVectors(this._upVec, this._dirVec);
      this._spinQuat.setFromAxisAngle(this._upVec, elapsedTime * 0.28 + cj.phase);
      dummy.quaternion.multiply(this._spinQuat);
      dummy.scale.set(radialScale, cj.scale * stretchY, radialScale);
      dummy.updateMatrix();
      this.combJellyMesh.setMatrixAt(i, dummy.matrix);

      const i4 = i * 4;
      jellyArr[i4 + 0] = cj.temporalAlpha;
      jellyArr[i4 + 1] = cj.phase;
      jellyArr[i4 + 2] = cj.hueOffset;
      jellyArr[i4 + 3] = Math.min(1.5, 0.45 + spd * 0.9 + Math.abs(cj.squash) * 2.5 + beamBoost);
    }
    this.combJellyMesh.instanceMatrix.needsUpdate = true;
    this.combJellyAttrState.needsUpdate = true;

    // 4. Update 4D Chrono-Lens Refractive Time-Portal
    if (boidSim.chronoLens.active) {
      this.chronoLensMesh.visible = true;
      this.chronoLensMesh.position.set(boidSim.chronoLens.x, boidSim.chronoLens.y, boidSim.chronoLens.z);
      const r = boidSim.chronoLens.radius;
      this.chronoLensMesh.scale.set(r, r, r * 0.52);

      const targetBiome = sampleBiomeAt(boidSim.currentTimeW + boidSim.chronoLens.offsetW, this.chronoBiomeCache);
      this.chronoLensMat.uniforms.uTime.value = elapsedTime;
      this.chronoLensMat.uniforms.uOffsetW.value = boidSim.chronoLens.offsetW;
      this.chronoLensMat.uniforms.uTargetWaterColor.value.setRGB(
        targetBiome.topWaterColor[0],
        targetBiome.topWaterColor[1],
        targetBiome.topWaterColor[2]
      );
      this.chronoLensMat.uniforms.uTargetCausticTint.value.setRGB(
        targetBiome.causticTint[0],
        targetBiome.causticTint[1],
        targetBiome.causticTint[2]
      );
      this.chronoLensMat.uniforms.uAbyssalGlow.value = targetBiome.abyssalGlow;
    } else {
      this.chronoLensMesh.visible = false;
    }

    // 5. Periodic Rising Toroidal Bubble Rings
    this.bubbleRingTimer -= clampedDt;
    if (this.bubbleRingTimer <= 0) {
      this.bubbleRingTimer = 2.8 + (Math.sin(elapsedTime * 3.1) * 0.5 + 0.5) * 1.8;
      // Alternate between Benthic Seep/Cavern and Caldera flank
      if (Math.sin(elapsedTime * 1.7) >= 0) {
        this.spawnBubbleRing(-1.0, -6.15, -2.2);
      } else {
        this.spawnBubbleRing(4.75, -3.55, -2.75);
      }
    }

    for (let i = 0; i < this.bubbleRings.length; i++) {
      const ring = this.bubbleRings[i];
      if (!ring.active) continue;
      ring.age += clampedDt;
      ring.y += ring.vy * clampedDt;
      const swayX = Math.sin(elapsedTime * 2.5 + ring.wobblePhase) * 0.14 * clampedDt;
      const swayZ = Math.cos(elapsedTime * 2.1 + ring.wobblePhase) * 0.12 * clampedDt;
      ring.x += swayX;
      ring.z += swayZ;

      const expand = 1.0 + ring.age * 0.28;
      ring.mesh.position.set(ring.x, ring.y, ring.z);
      ring.mesh.scale.set(expand, expand, expand * 0.85);
      ring.mesh.rotation.set(
        Math.PI * 0.5 + Math.sin(elapsedTime * 3.2 + ring.wobblePhase) * 0.14,
        elapsedTime * 0.6,
        Math.cos(elapsedTime * 2.8 + ring.wobblePhase) * 0.12
      );

      if (ring.y >= 6.55) {
        ring.active = false;
        ring.mesh.visible = false;
        onSurfacePop?.(ring.x, ring.z, 0.32);
      }
    }

    // Sync zero-GC bubble ring targets for boid curiosity play
    this.activeBubbleRingTargets.length = 0;
    for (let i = 0; i < this.bubbleRings.length; i++) {
      const ring = this.bubbleRings[i];
      if (!ring.active || ring.y < -4.2 || ring.y > 5.8) continue;
      const slot = this.bubbleRingTargetPool[i];
      slot.x = ring.x;
      slot.y = ring.y;
      slot.z = ring.z;
      slot.radius = 0.22 * (1.0 + ring.age * 0.28);
      this.activeBubbleRingTargets.push(slot);
    }
  }

  public dispose(): void {
    for (let i = 0; i < this.geometries.length; i++) {
      this.geometries[i].dispose();
    }
    for (let i = 0; i < this.materials.length; i++) {
      this.materials[i].dispose();
    }
    this.group.parent?.remove(this.group);
  }
}
