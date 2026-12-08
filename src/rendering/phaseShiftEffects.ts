/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import * as THREE from 'three';
import { BoidSimulation4D } from '../simulation/boids4D';
import { aquariumAudio } from '../audio/aquariumAudio';

interface PhaseRingSlot {
  active: boolean;
  x: number;
  y: number;
  z: number;
  age: number;
  maxAge: number;
  baseScale: number;
  mode: number; // 0 = entering slice (cyan-gold), 1 = departing slice (violet), 2 = kuramoto resonance (emerald-aqua)
}

/**
 * Renders subtle iridescent 4D phase-shift contour rings when organisms phase across the active
 * temporal window or Chrono-Lens boundary, or when fireflies hit collective Kuramoto synchrony,
 * paired with soft spatialized harmonic chimes.
 */
export class PhaseShiftEffectsManager {
  public readonly mesh: THREE.InstancedMesh;
  private readonly geometry: THREE.RingGeometry;
  private readonly material: THREE.ShaderMaterial;
  private readonly stateAttr: THREE.InstancedBufferAttribute;
  private readonly stateData: Float32Array;
  private readonly maxRings = 24;
  private readonly slots: PhaseRingSlot[] = [];

  private prevAlpha: Float32Array = new Float32Array(0);
  private prevKuramoto: number = 0;
  private kuramotoCooldown: number = 0;
  private nextSlot: number = 0;
  private readonly dummy: THREE.Object3D = new THREE.Object3D();

  constructor(scene: THREE.Scene) {
    this.geometry = new THREE.RingGeometry(0.42, 0.50, 28);
    this.stateData = new Float32Array(this.maxRings * 2); // x = life01, y = mode
    this.stateAttr = new THREE.InstancedBufferAttribute(this.stateData, 2);
    this.geometry.setAttribute('aState', this.stateAttr);

    this.material = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
      },
      vertexShader: /* glsl */ `
        attribute vec2 aState;
        varying vec2 vState;
        varying vec2 vUv;
        void main() {
          vState = aState;
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        varying vec2 vState;
        varying vec2 vUv;

        void main() {
          float life = vState.x;
          float mode = vState.y;
          if (life <= 0.001) discard;

          vec3 enterCol = mix(vec3(0.18, 0.94, 0.98), vec3(1.0, 0.88, 0.42), 0.35 + 0.35 * sin(uTime * 6.0));
          vec3 exitCol = mix(vec3(0.68, 0.38, 1.0), vec3(0.98, 0.42, 0.84), 0.5);
          vec3 syncCol = mix(vec3(0.24, 1.0, 0.78), vec3(0.42, 0.86, 1.0), 0.5);

          vec3 col = enterCol;
          if (mode > 1.5) col = syncCol;
          else if (mode > 0.5) col = exitCol;

          float fade = sin(clamp(life, 0.0, 1.0) * 3.14159265);
          float alpha = fade * (mode > 1.5 ? 0.42 : 0.62);
          gl_FragColor = vec4(col * alpha * 1.4, alpha);
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });

    this.mesh = new THREE.InstancedMesh(this.geometry, this.material, this.maxRings);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 5;

    for (let i = 0; i < this.maxRings; i++) {
      this.slots.push({
        active: false,
        x: 0,
        y: -999,
        z: 0,
        age: 0,
        maxAge: 0.9,
        baseScale: 1,
        mode: 0,
      });
      this.dummy.position.set(0, -999, 0);
      this.dummy.scale.setScalar(0.001);
      this.dummy.updateMatrix();
      this.mesh.setMatrixAt(i, this.dummy.matrix);
    }

    scene.add(this.mesh);
  }

  public spawnRing(
    x: number,
    y: number,
    z: number,
    baseScale: number = 1.0,
    mode: number = 0,
    maxAge: number = 0.85
  ): void {
    const slot = this.slots[this.nextSlot];
    this.nextSlot = (this.nextSlot + 1) % this.maxRings;

    slot.active = true;
    slot.x = x;
    slot.y = y;
    slot.z = z;
    slot.age = 0;
    slot.maxAge = maxAge;
    slot.baseScale = baseScale;
    slot.mode = mode;
  }

  public update(
    dt: number,
    elapsedTime: number,
    boidSim: BoidSimulation4D,
    camera: THREE.Camera
  ): void {
    const clampedDt = Math.min(0.05, Math.max(0, dt));
    const boids = boidSim.boids;

    if (this.prevAlpha.length !== boids.length) {
      this.prevAlpha = new Float32Array(boids.length);
      for (let i = 0; i < boids.length; i++) {
        this.prevAlpha[i] = boids[i].temporalAlpha;
      }
    } else {
      for (let i = 0; i < boids.length; i++) {
        const b = boids[i];
        const prev = this.prevAlpha[i];
        const curr = b.temporalAlpha;
        this.prevAlpha[i] = curr;

        // Detect crossing the 0.5 temporal visibility threshold
        const entered = prev < 0.48 && curr >= 0.48;
        const exited = prev >= 0.48 && curr < 0.48;
        if (entered || exited) {
          const isMacro = b.regime === 'macro_pelagic';
          this.spawnRing(
            b.x,
            b.y,
            b.z,
            isMacro ? 2.4 : 0.72,
            entered ? 0 : 1,
            isMacro ? 1.15 : 0.8
          );
          if (isMacro || boidSim.chronoLens.active) {
            aquariumAudio.playPhaseShiftRipple(entered, THREE.MathUtils.clamp(b.x / 14.0, -0.85, 0.85));
          }
        }
      }
    }

    // Kuramoto synchrony crest harmonic resonance
    if (this.kuramotoCooldown > 0) {
      this.kuramotoCooldown = Math.max(0, this.kuramotoCooldown - clampedDt);
    }
    const sync = boidSim.kuramotoSync;
    if (sync >= 0.88 && this.prevKuramoto < 0.88 && this.kuramotoCooldown <= 0 && boidSim.fireflies.length > 15) {
      this.kuramotoCooldown = 6.0;
      // Average visible firefly centroid (zero-alloc)
      let fx = 0, fy = 0, fz = 0, fc = 0;
      const fireflies = boidSim.fireflies;
      for (let i = 0; i < fireflies.length; i++) {
        if (fireflies[i].temporalAlpha > 0.35) {
          fx += fireflies[i].x;
          fy += fireflies[i].y;
          fz += fireflies[i].z;
          fc++;
        }
      }
      if (fc > 0) {
        fx /= fc;
        fy /= fc;
        fz /= fc;
        this.spawnRing(fx, fy, fz, 3.6, 2, 1.6);
        aquariumAudio.playKuramotoHarmonicPulse(sync, THREE.MathUtils.clamp(fx / 14.0, -0.8, 0.8));
      }
    }
    this.prevKuramoto = sync;

    // Advance & billboard active rings
    for (let i = 0; i < this.maxRings; i++) {
      const slot = this.slots[i];
      if (!slot.active) {
        this.stateData[i * 2 + 0] = 0;
        continue;
      }

      slot.age += clampedDt;
      if (slot.age >= slot.maxAge) {
        slot.active = false;
        this.stateData[i * 2 + 0] = 0;
        this.dummy.position.set(0, -999, 0);
        this.dummy.scale.setScalar(0.001);
        this.dummy.updateMatrix();
        this.mesh.setMatrixAt(i, this.dummy.matrix);
        continue;
      }

      const life = slot.age / slot.maxAge;
      const scale = slot.baseScale * (0.45 + life * 1.45);
      this.dummy.position.set(slot.x, slot.y, slot.z);
      this.dummy.quaternion.copy(camera.quaternion);
      this.dummy.scale.setScalar(scale);
      this.dummy.updateMatrix();
      this.mesh.setMatrixAt(i, this.dummy.matrix);

      this.stateData[i * 2 + 0] = life;
      this.stateData[i * 2 + 1] = slot.mode;
    }

    this.mesh.instanceMatrix.needsUpdate = true;
    this.stateAttr.needsUpdate = true;
    this.material.uniforms.uTime.value = elapsedTime;
  }

  public dispose(scene: THREE.Scene): void {
    scene.remove(this.mesh);
    this.geometry.dispose();
    this.material.dispose();
  }
}
