/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import * as THREE from 'three';

const MAX_EJECTA_PARTICLES = 192;

export const CALDERA_LOCAL_ORIGIN = { x: 0.0, y: 2.98, z: 0.0 } as const;
export const CHIMNEY_LOCAL_ORIGIN = { x: 0.98, y: 2.86, z: 0.52 } as const;
export const SPILLWAY_QUENCH_LOCAL = { x: 0.68, y: 0.42, z: 2.02 } as const;

interface EjectaParticle {
  active: boolean;
  kind: number; // 0 = lava bomb, 1 = steam/bubble, 2 = ember spark
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  size: number;
  heat: number;
  phase: number;
}

/**
 * Zero-allocation particle system attached inside VOLCANO_CALDERA_01 local space.
 * Renders:
 *  - kind 0: incandescent molten lava bombs / ballistic cinders arcing through water
 *  - kind 1: superheated boiling steam / gas bubbles rising from throat, chimney & lava toe
 *  - kind 2: swirling warm ash-ember motes riding the convective plume
 */
export class VolcanoEjectaSystem {
  public readonly mesh: THREE.Points;
  public readonly geometry: THREE.BufferGeometry;
  public readonly material: THREE.ShaderMaterial;

  private readonly particles: EjectaParticle[];
  private readonly positions: Float32Array;
  private readonly sizes: Float32Array;
  private readonly alphas: Float32Array;
  private readonly kinds: Float32Array;
  private readonly heats: Float32Array;
  private cursor = 0;
  private seed = 9187;
  private quenchAccum = 0;

  constructor(maxParticles: number = MAX_EJECTA_PARTICLES) {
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
      heat: 1,
      phase: 0,
    }));

    this.positions = new Float32Array(maxParticles * 3);
    this.sizes = new Float32Array(maxParticles);
    this.alphas = new Float32Array(maxParticles);
    this.kinds = new Float32Array(maxParticles);
    this.heats = new Float32Array(maxParticles);

    for (let i = 0; i < maxParticles; i++) {
      this.positions[i * 3 + 1] = -100;
    }

    this.geometry = new THREE.BufferGeometry();
    this.geometry.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    this.geometry.setAttribute('aSize', new THREE.BufferAttribute(this.sizes, 1));
    this.geometry.setAttribute('aAlpha', new THREE.BufferAttribute(this.alphas, 1));
    this.geometry.setAttribute('aKind', new THREE.BufferAttribute(this.kinds, 1));
    this.geometry.setAttribute('aHeat', new THREE.BufferAttribute(this.heats, 1));

    this.material = new THREE.ShaderMaterial({
      uniforms: {},
      vertexShader: /* glsl */ `
        attribute float aSize;
        attribute float aAlpha;
        attribute float aKind;
        attribute float aHeat;
        varying float vAlpha;
        varying float vKind;
        varying float vHeat;
        void main() {
          vAlpha = aAlpha;
          vKind = aKind;
          vHeat = aHeat;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = clamp(aSize * (340.0 / max(1.0, -mv.z)), 1.5, 42.0);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        varying float vAlpha;
        varying float vKind;
        varying float vHeat;
        void main() {
          if (vAlpha <= 0.005) discard;
          vec2 c = gl_PointCoord - vec2(0.5);
          float r = length(c) * 2.0;
          if (r > 1.0) discard;

          if (vKind < 0.5) {
            // Molten lava bomb: bright HDR yellow-gold core cooling to dark crusted cherry rim
            float core = exp(-r * r * 3.8);
            float crust = smoothstep(0.95, 0.35, r);
            vec3 darkCrust = vec3(0.18, 0.03, 0.015);
            vec3 cherry = vec3(1.15, 0.18, 0.02);
            vec3 hotGold = vec3(1.85, 1.05, 0.24);
            vec3 col = mix(darkCrust, cherry, clamp(vHeat * 1.4, 0.0, 1.0));
            col = mix(col, hotGold, clamp(core * (0.28 + 0.95 * vHeat), 0.0, 1.0));
            gl_FragColor = vec4(col, crust * vAlpha);
          } else if (vKind < 1.5) {
            // Superheated steam / boiling bubble: crisp Fresnel rim + soft misty interior
            float rim = smoothstep(0.45, 0.85, r) * (1.0 - smoothstep(0.85, 1.0, r));
            float haze = exp(-r * r * 2.2) * 0.42;
            vec3 steamCol = mix(vec3(0.68, 0.88, 0.96), vec3(1.0, 0.82, 0.62), vHeat * 0.38);
            float a = (rim * 0.82 + haze) * vAlpha;
            gl_FragColor = vec4(steamCol, a);
          } else {
            // Incandescent ember mote / ash spark
            float glow = exp(-r * r * 5.2);
            vec3 sparkCol = mix(vec3(1.05, 0.24, 0.03), vec3(1.75, 0.98, 0.26), vHeat);
            gl_FragColor = vec4(sparkCol, glow * vAlpha);
          }
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.NormalBlending,
    });

    this.mesh = new THREE.Points(this.geometry, this.material);
    this.mesh.name = 'VOLCANO_EJECTA_SYSTEM_01';
    this.mesh.frustumCulled = false;
  }

  private rand(): number {
    this.seed = (this.seed + 0x6d2b79f5) >>> 0;
    let t = this.seed;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  private allocateSlot(): EjectaParticle {
    const len = this.particles.length;
    for (let attempt = 0; attempt < len; attempt++) {
      const idx = (this.cursor + attempt) % len;
      if (!this.particles[idx].active) {
        this.cursor = (idx + 1) % len;
        return this.particles[idx];
      }
    }
    const recycled = this.particles[this.cursor];
    this.cursor = (this.cursor + 1) % len;
    return recycled;
  }

  public spawnBurst(
    originKind: 'caldera' | 'chimney',
    bombCount: number,
    steamCount: number,
    emberCount: number,
    power: number = 1.0
  ): void {
    const src = originKind === 'chimney' ? CHIMNEY_LOCAL_ORIGIN : CALDERA_LOCAL_ORIGIN;
    const spreadBase = originKind === 'chimney' ? 0.16 : 0.34;
    const pScale = 0.72 + Math.max(0.1, power) * 0.55;

    for (let i = 0; i < bombCount; i++) {
      const p = this.allocateSlot();
      const angle = this.rand() * Math.PI * 2;
      const radial = (0.35 + this.rand() * 1.45) * pScale;
      p.active = true;
      p.kind = 0;
      p.x = src.x + Math.cos(angle) * spreadBase * this.rand();
      p.y = src.y + 0.04;
      p.z = src.z + Math.sin(angle) * spreadBase * this.rand();
      p.vx = Math.cos(angle) * radial + (originKind === 'chimney' ? 0.35 : 0);
      p.vy = (2.1 + this.rand() * 2.8) * pScale;
      p.vz = Math.sin(angle) * radial + (originKind === 'chimney' ? 0.25 : 0);
      p.life = 0;
      p.maxLife = 1.6 + this.rand() * 1.5;
      p.size = 0.24 + this.rand() * 0.26;
      p.heat = 0.85 + this.rand() * 0.35;
      p.phase = this.rand() * Math.PI * 2;
    }

    for (let i = 0; i < steamCount; i++) {
      const p = this.allocateSlot();
      const angle = this.rand() * Math.PI * 2;
      p.active = true;
      p.kind = 1;
      p.x = src.x + Math.cos(angle) * spreadBase * 1.15 * this.rand();
      p.y = src.y + this.rand() * 0.18;
      p.z = src.z + Math.sin(angle) * spreadBase * 1.15 * this.rand();
      p.vx = Math.cos(angle) * (0.25 + this.rand() * 0.55);
      p.vy = (1.1 + this.rand() * 1.6) * pScale;
      p.vz = Math.sin(angle) * (0.25 + this.rand() * 0.55);
      p.life = 0;
      p.maxLife = 1.8 + this.rand() * 1.7;
      p.size = 0.32 + this.rand() * 0.36;
      p.heat = 0.65 + this.rand() * 0.35;
      p.phase = this.rand() * Math.PI * 2;
    }

    for (let i = 0; i < emberCount; i++) {
      const p = this.allocateSlot();
      const angle = this.rand() * Math.PI * 2;
      p.active = true;
      p.kind = 2;
      p.x = src.x + Math.cos(angle) * spreadBase * 1.2 * this.rand();
      p.y = src.y + 0.08 + this.rand() * 0.2;
      p.z = src.z + Math.sin(angle) * spreadBase * 1.2 * this.rand();
      p.vx = Math.cos(angle) * (0.45 + this.rand() * 0.85);
      p.vy = (0.95 + this.rand() * 1.85) * pScale;
      p.vz = Math.sin(angle) * (0.45 + this.rand() * 0.85);
      p.life = 0;
      p.maxLife = 1.9 + this.rand() * 1.9;
      p.size = 0.14 + this.rand() * 0.15;
      p.heat = 0.75 + this.rand() * 0.35;
      p.phase = this.rand() * Math.PI * 2;
    }
  }

  public spawnQuenchSteam(count: number = 1, heat: number = 0.7): void {
    for (let i = 0; i < count; i++) {
      const p = this.allocateSlot();
      p.active = true;
      p.kind = 1;
      p.x = SPILLWAY_QUENCH_LOCAL.x + (this.rand() - 0.5) * 0.55;
      p.y = SPILLWAY_QUENCH_LOCAL.y + this.rand() * 0.22;
      p.z = SPILLWAY_QUENCH_LOCAL.z + (this.rand() - 0.5) * 0.45;
      p.vx = (this.rand() - 0.5) * 0.18;
      p.vy = 0.65 + this.rand() * 0.75;
      p.vz = (this.rand() - 0.5) * 0.18;
      p.life = 0;
      p.maxLife = 1.5 + this.rand() * 1.3;
      p.size = 0.24 + this.rand() * 0.22;
      p.heat = Math.min(1, heat * 0.55);
      p.phase = this.rand() * Math.PI * 2;
    }
  }

  public step(dt: number, elapsedTime: number, activityLevel: number, volcanoPresence: number): void {
    if (dt > 0 && volcanoPresence > 0.2) {
      // Ambient boiling hiss along the lava-water quench toe (speeds up during surges)
      this.quenchAccum += dt * (2.2 + activityLevel * 5.5);
      if (this.quenchAccum >= 1.0) {
        const emit = Math.min(3, Math.floor(this.quenchAccum));
        this.quenchAccum -= emit;
        this.spawnQuenchSteam(emit, 0.35 + activityLevel * 0.65);
      }
    }

    const activeCount = this.particles.length;
    let dirty = false;

    for (let i = 0; i < activeCount; i++) {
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
        if (p.life >= p.maxLife) {
          p.active = false;
          this.positions[i * 3 + 1] = -100;
          this.alphas[i] = 0;
          continue;
        }

        if (p.kind === 0) {
          // Ballistic lava bombs arc upward then sink through dense water
          p.vy -= 3.85 * dt;
          const drag = Math.exp(-1.15 * dt);
          p.vx *= drag;
          p.vz *= drag;
          p.heat = Math.max(0.05, p.heat - dt * 0.42);
          if (p.y < -0.15) {
            p.y = -0.15;
            p.vy = 0;
            p.vx *= Math.exp(-6.0 * dt);
            p.vz *= Math.exp(-6.0 * dt);
            p.heat = Math.max(0.02, p.heat - dt * 0.85);
          }
        } else if (p.kind === 1) {
          // Superheated steam bubbles accelerate gently upward and wobble
          const wobble = Math.sin(elapsedTime * 5.2 + p.phase) * 0.55;
          p.vx += wobble * dt * 0.4;
          p.vz += Math.cos(elapsedTime * 4.4 + p.phase) * dt * 0.35;
          const drag = Math.exp(-0.9 * dt);
          p.vx *= drag;
          p.vz *= drag;
          p.vy = Math.min(2.6, p.vy + 0.32 * dt);
          p.heat = Math.max(0, p.heat - dt * 0.35);
        } else {
          // Convective ember sparks swirl upward inside the plume
          const swirlAngle = elapsedTime * 2.8 + p.phase;
          p.vx += Math.cos(swirlAngle) * dt * 0.9;
          p.vz += Math.sin(swirlAngle) * dt * 0.9;
          const drag = Math.exp(-1.4 * dt);
          p.vx *= drag;
          p.vz *= drag;
          p.vy *= Math.exp(-0.35 * dt);
          p.heat = Math.max(0.08, p.heat - dt * 0.32);
        }

        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.z += p.vz * dt;
      }

      const lifeT = p.life / Math.max(0.05, p.maxLife);
      const env = p.kind === 0
        ? (1.0 - Math.max(0, (lifeT - 0.65) / 0.35))
        : Math.sin(lifeT * Math.PI);
      const sizeScale = p.kind === 1 ? 0.68 + lifeT * 1.35 : 1.0 - lifeT * 0.42;

      this.positions[i * 3 + 0] = p.x;
      this.positions[i * 3 + 1] = p.y;
      this.positions[i * 3 + 2] = p.z;
      this.sizes[i] = p.size * sizeScale;
      this.alphas[i] = Math.max(0, env * (p.kind === 1 ? 0.52 : 0.95) * volcanoPresence);
      this.kinds[i] = p.kind;
      this.heats[i] = p.heat;
    }

    if (dirty) {
      (this.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
      (this.geometry.attributes.aSize as THREE.BufferAttribute).needsUpdate = true;
      (this.geometry.attributes.aAlpha as THREE.BufferAttribute).needsUpdate = true;
      (this.geometry.attributes.aKind as THREE.BufferAttribute).needsUpdate = true;
      (this.geometry.attributes.aHeat as THREE.BufferAttribute).needsUpdate = true;
    }
  }

  public getActiveCount(): number {
    let n = 0;
    for (let i = 0; i < this.particles.length; i++) {
      if (this.particles[i].active) n++;
    }
    return n;
  }

  public dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
  }
}

export function createVolcanoShockRing(): {
  mesh: THREE.Mesh;
  geometry: THREE.PlaneGeometry;
  material: THREE.ShaderMaterial;
} {
  const geometry = new THREE.PlaneGeometry(1.0, 1.0);
  geometry.rotateX(-Math.PI * 0.5);

  const material = new THREE.ShaderMaterial({
    uniforms: {
      uProgress: { value: 0.0 },
      uIntensity: { value: 0.0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec2 vUv;
      uniform float uProgress;
      uniform float uIntensity;
      void main() {
        vec2 p = (vUv - 0.5) * 2.0;
        float r = length(p);
        float ringCenter = 0.25 + uProgress * 0.65;
        float thickness = mix(0.18, 0.07, uProgress);
        float ring = exp(-pow((r - ringCenter) / thickness, 2.0));
        float fade = (1.0 - uProgress) * (1.0 - uProgress) * uIntensity;
        float alpha = ring * fade * smoothstep(1.0, 0.72, r);
        if (alpha < 0.01) discard;
        vec3 col = mix(vec3(1.15, 0.42, 0.08), vec3(0.75, 0.90, 1.0), smoothstep(0.15, 0.75, uProgress));
        gl_FragColor = vec4(col * alpha * 1.15, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });

  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'VOLCANO_SHOCK_RING_01';
  mesh.position.set(CALDERA_LOCAL_ORIGIN.x, CALDERA_LOCAL_ORIGIN.y + 0.08, CALDERA_LOCAL_ORIGIN.z);
  mesh.visible = false;
  return { mesh, geometry, material };
}

export function createChimneyFlareMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uFlare: { value: 0.12 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec2 vUv;
      uniform float uTime;
      uniform float uFlare;
      void main() {
        vec2 p = (vUv - 0.5) * 2.0;
        float r = length(p);
        if (r > 1.0) discard;
        float pulse = 0.78 + 0.22 * sin(uTime * 6.5 + r * 4.0);
        float core = exp(-r * r * 2.8);
        vec3 col = mix(vec3(1.05, 0.28, 0.03), vec3(1.85, 1.05, 0.25), core * clamp(uFlare, 0.0, 1.0));
        float alpha = smoothstep(1.0, 0.12, r) * pulse * clamp(uFlare, 0.0, 1.0);
        gl_FragColor = vec4(col * (0.65 + 0.9 * uFlare), alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
}
