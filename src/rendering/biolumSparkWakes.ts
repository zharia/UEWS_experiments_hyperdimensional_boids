/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import * as THREE from 'three';
import { BoidSimulation4D } from '../simulation/boids4D';
import { Vector3D } from '../space/physical/Vector3D';

export class BioluminescentSparkWakeSystem {
  public readonly mesh: THREE.Points;
  private readonly geometry: THREE.BufferGeometry;
  private readonly material: THREE.ShaderMaterial;
  private readonly maxSparks: number;

  private readonly positions: Float32Array;
  private readonly velocities: Float32Array;
  private readonly ages: Float32Array;
  private readonly maxAges: Float32Array;
  private readonly seeds: Float32Array;
  private readonly modes: Float32Array; // 0 = cyan-teal shear spark, 1 = violet-indigo vortex spark, 2 = pearl-gold cleaner/play mote
  private readonly alphasAttr: Float32Array;
  private readonly sizesAttr: Float32Array;

  private nextSlot: number = 0;
  private emitCooldown: number = 0;

  constructor(scene: THREE.Scene, maxSparks: number = 220) {
    this.maxSparks = maxSparks;
    this.geometry = new THREE.BufferGeometry();

    this.positions = new Float32Array(maxSparks * 3);
    this.velocities = new Float32Array(maxSparks * 3);
    this.ages = new Float32Array(maxSparks);
    this.maxAges = new Float32Array(maxSparks);
    this.seeds = new Float32Array(maxSparks);
    this.modes = new Float32Array(maxSparks);
    this.alphasAttr = new Float32Array(maxSparks);
    this.sizesAttr = new Float32Array(maxSparks);

    for (let i = 0; i < maxSparks; i++) {
      this.positions[i * 3 + 1] = -999;
      this.ages[i] = 99;
      this.maxAges[i] = 1.0;
      this.seeds[i] = (Math.sin(i * 19.37 + 3.1) * 0.5 + 0.5);
      this.alphasAttr[i] = 0;
      this.sizesAttr[i] = 0.25;
    }

    this.geometry.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    this.geometry.setAttribute('aAlpha', new THREE.BufferAttribute(this.alphasAttr, 1));
    this.geometry.setAttribute('aSize', new THREE.BufferAttribute(this.sizesAttr, 1));
    this.geometry.setAttribute('aSeed', new THREE.BufferAttribute(this.seeds, 1));
    this.geometry.setAttribute('aMode', new THREE.BufferAttribute(this.modes, 1));

    this.material = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uGlowStrength: { value: 0.75 },
      },
      vertexShader: /* glsl */ `
        attribute float aAlpha;
        attribute float aSize;
        attribute float aSeed;
        attribute float aMode;

        varying float vAlpha;
        varying float vSeed;
        varying float vMode;

        void main() {
          vAlpha = aAlpha;
          vSeed = aSeed;
          vMode = aMode;
          vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
          float px = aSize * (240.0 / max(1.0, -mvPos.z));
          gl_PointSize = clamp(px, 1.5, 24.0);
          gl_Position = projectionMatrix * mvPos;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform float uGlowStrength;

        varying float vAlpha;
        varying float vSeed;
        varying float vMode;

        void main() {
          if (vAlpha <= 0.005) discard;
          vec2 c = gl_PointCoord - vec2(0.5);
          float r2 = dot(c, c) * 4.0;
          if (r2 > 1.0) discard;

          float core = exp(-r2 * 5.2);
          float halo = exp(-r2 * 1.9) * (1.0 - smoothstep(0.65, 1.0, r2));
          float twinkle = 0.72 + 0.28 * sin(uTime * 11.0 + vSeed * 42.0);

          vec3 colCyan = mix(vec3(0.08, 0.95, 0.92), vec3(0.32, 1.0, 0.72), vSeed);
          vec3 colViolet = mix(vec3(0.28, 0.72, 1.0), vec3(0.74, 0.38, 1.0), vSeed);
          vec3 colPearl = mix(vec3(1.0, 0.92, 0.62), vec3(0.75, 0.98, 1.0), vSeed);

          vec3 col = colCyan;
          if (vMode > 1.5) {
            col = colPearl;
          } else if (vMode > 0.5) {
            col = colViolet;
          }

          float strength = (core * 1.15 + halo * 0.55) * vAlpha * twinkle * uGlowStrength;
          gl_FragColor = vec4(col * strength, clamp(strength, 0.0, 0.95));
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    this.mesh = new THREE.Points(this.geometry, this.material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 4;
    scene.add(this.mesh);
  }

  public emitSpark(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    size: number = 0.26,
    maxAge: number = 1.25,
    mode: number = 0
  ): void {
    const idx = this.nextSlot;
    this.nextSlot = (this.nextSlot + 1) % this.maxSparks;

    const i3 = idx * 3;
    this.positions[i3 + 0] = x;
    this.positions[i3 + 1] = y;
    this.positions[i3 + 2] = z;

    this.velocities[i3 + 0] = vx;
    this.velocities[i3 + 1] = vy;
    this.velocities[i3 + 2] = vz;

    this.ages[idx] = 0;
    this.maxAges[idx] = maxAge;
    this.sizesAttr[idx] = size;
    this.modes[idx] = mode;
    this.alphasAttr[idx] = 0.9;
  }

  public emitBurst(
    x: number,
    y: number,
    z: number,
    count: number = 8,
    mode: number = 2,
    spreadSpeed: number = 0.9
  ): void {
    for (let k = 0; k < count; k++) {
      const ang = (k / Math.max(1, count)) * Math.PI * 2 + Math.random() * 0.5;
      const up = (Math.random() - 0.3) * spreadSpeed;
      const rad = (0.35 + Math.random() * 0.65) * spreadSpeed;
      this.emitSpark(
        x + (Math.random() - 0.5) * 0.25,
        y + (Math.random() - 0.5) * 0.25,
        z + (Math.random() - 0.5) * 0.25,
        Math.cos(ang) * rad,
        up,
        Math.sin(ang) * rad,
        0.22 + Math.random() * 0.16,
        0.95 + Math.random() * 0.55,
        mode
      );
    }
  }

  public update(
    dt: number,
    elapsedTime: number,
    boidSim: BoidSimulation4D,
    flowVelocity: Vector3D,
    nightGlow: number,
    deskLampEnabled: boolean,
    weatherBiolumBoost: number = 0
  ): void {
    const clampedDt = Math.min(0.05, Math.max(0.0, dt));

    // 1. Emit shear sparks from active vortices, swimming fish wakes, and disturbances
    this.emitCooldown -= clampedDt;
    if (this.emitCooldown <= 0) {
      this.emitCooldown = 0.045;

      // Fluid vortices (Stir Water tool) paint luminous swirling cyan/violet ribbons
      const vortices = boidSim.fluidVortices;
      for (let v = 0; v < vortices.length; v++) {
        const vor = vortices[v];
        if (vor.age >= vor.maxAge) continue;
        const life = 1.0 - vor.age / vor.maxAge;
        if (life < 0.12) continue;
        const ang = elapsedTime * 6.5 + v * 2.1 + Math.random() * 1.8;
        const rad = (0.35 + Math.random() * 0.65) * vor.radius * 0.6;
        const sx = vor.x + Math.cos(ang) * rad;
        const sy = THREE.MathUtils.clamp(vor.y + (Math.random() - 0.5) * 1.4, -6.2, 6.4);
        const sz = vor.z + Math.sin(ang) * rad;
        this.emitSpark(
          sx,
          sy,
          sz,
          vor.vx * 0.4 - Math.sin(ang) * 0.85,
          vor.vy * 0.3 + 0.15,
          vor.vz * 0.4 + Math.cos(ang) * 0.85,
          0.26 + Math.random() * 0.18,
          1.1 + life * 0.65,
          Math.random() < 0.45 ? 1 : 0
        );
      }

      // Fast-moving macro pelagic giants & bursting meso fish leave subtle dinoflagellate wakes
      const boids = boidSim.boids;
      for (let i = 0; i < boids.length; i++) {
        const b = boids[i];
        if (b.temporalAlpha < 0.35) continue;
        const isMacro = b.regime === 'macro_pelagic';
        if (!isMacro && !b.isBursting && b.speed < 2.8) continue;
        if (!isMacro && (i % 5 !== Math.floor(elapsedTime * 12) % 5)) continue;

        const spd = Math.max(0.4, b.speed);
        const inv = 1.0 / spd;
        const tailOffset = isMacro ? 1.45 : 0.42;
        const sx = b.x - b.vx * inv * tailOffset + (Math.random() - 0.5) * 0.25;
        const sy = b.y - b.vy * inv * tailOffset + (Math.random() - 0.5) * 0.22;
        const sz = b.z - b.vz * inv * tailOffset + (Math.random() - 0.5) * 0.25;

        this.emitSpark(
          sx,
          sy,
          sz,
          -b.vx * 0.14 + (Math.random() - 0.5) * 0.35,
          -b.vy * 0.14 + 0.08,
          -b.vz * 0.14 + (Math.random() - 0.5) * 0.35,
          isMacro ? 0.32 + Math.random() * 0.14 : 0.18 + Math.random() * 0.1,
          isMacro ? 1.5 : 0.95,
          isMacro && b.speciesIndex === 1 ? 0 : b.speciesIndex === 5 ? 1 : 0
        );
      }

      // Ambient disturbance shock sparks
      if (boidSim.disturbance && boidSim.disturbance.strength > 0.25) {
        const d = boidSim.disturbance;
        for (let k = 0; k < 2; k++) {
          this.emitSpark(
            d.x + (Math.random() - 0.5) * 1.4,
            d.y + (Math.random() - 0.5) * 1.2,
            d.z + (Math.random() - 0.5) * 1.4,
            (Math.random() - 0.5) * 1.8,
            (Math.random() - 0.5) * 1.4,
            (Math.random() - 0.5) * 1.8,
            0.28,
            1.15,
            1
          );
        }
      }
    }

    // 2. Integrate active sparks with viscous water damping
    const drag = Math.exp(-clampedDt * 1.9);
    for (let i = 0; i < this.maxSparks; i++) {
      const age = this.ages[i];
      const maxAge = this.maxAges[i];
      if (age >= maxAge) {
        this.alphasAttr[i] = 0;
        this.positions[i * 3 + 1] = -999;
        continue;
      }

      const nextAge = age + clampedDt;
      this.ages[i] = nextAge;
      const i3 = i * 3;

      this.velocities[i3 + 0] = this.velocities[i3 + 0] * drag + flowVelocity.x * clampedDt * 0.45;
      this.velocities[i3 + 1] = this.velocities[i3 + 1] * drag + (flowVelocity.y + 0.06) * clampedDt * 0.45;
      this.velocities[i3 + 2] = this.velocities[i3 + 2] * drag + flowVelocity.z * clampedDt * 0.45;

      this.positions[i3 + 0] = THREE.MathUtils.clamp(this.positions[i3 + 0] + this.velocities[i3 + 0] * clampedDt, -13.6, 13.6);
      this.positions[i3 + 1] = THREE.MathUtils.clamp(this.positions[i3 + 1] + this.velocities[i3 + 1] * clampedDt, -6.4, 6.6);
      this.positions[i3 + 2] = THREE.MathUtils.clamp(this.positions[i3 + 2] + this.velocities[i3 + 2] * clampedDt, -5.6, 5.6);

      const t = nextAge / maxAge;
      // Quick flash-in, serene exponential glow tail
      const envelope = Math.min(1.0, t * 7.0) * Math.pow(Math.max(0.0, 1.0 - t), 1.65);
      this.alphasAttr[i] = envelope;
    }

    (this.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (this.geometry.attributes.aAlpha as THREE.BufferAttribute).needsUpdate = true;
    (this.geometry.attributes.aSize as THREE.BufferAttribute).needsUpdate = true;
    (this.geometry.attributes.aMode as THREE.BufferAttribute).needsUpdate = true;

    this.material.uniforms.uTime.value = elapsedTime;
    const darknessAmp = (0.34 + 0.82 * nightGlow + weatherBiolumBoost * 0.45) * (deskLampEnabled ? 0.82 : 1.22);
    this.material.uniforms.uGlowStrength.value = THREE.MathUtils.clamp(darknessAmp, 0.25, 1.45);
  }

  public dispose(scene: THREE.Scene): void {
    scene.remove(this.mesh);
    this.geometry.dispose();
    this.material.dispose();
  }
}
