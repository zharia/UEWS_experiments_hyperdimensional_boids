/**
 * Benthic Sediment & Sand Erosion Plume System.
 *
 * Simulates fine sediment puffs kicked up from the substrate during:
 *  - Continuous Shields-shear erosion wisps saltating off exposed dune crests
 *  - Feeding events near the tank bottom
 *  - External or hydrodynamic disturbance
 *  - Benthic organism foraging
 *
 * Uses soft radial ShaderMaterial clouds with per-particle size & alpha curves
 * so plumes look organic and atmospheric rather than hard sprites.
 */

import * as THREE from 'three';
import { Vector3D } from '../space/physical/Vector3D';

interface SedimentParticle {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  size: number;
  baseAlpha: number;
  shade: number; // 0 = sand silt, -1 = dark volcanic ash, +1 = pale carbonate mineral
}

export class SedimentPlumeSystem {
  public mesh: THREE.Points;
  private _geometry: THREE.BufferGeometry;
  private _material: THREE.ShaderMaterial;
  private _particles: SedimentParticle[] = [];
  private _positions: Float32Array;
  private _sizes: Float32Array;
  private _alphas: Float32Array;
  private _shades: Float32Array;
  private _maxParticles: number = 140;

  constructor(scene: THREE.Scene, maxParticles: number = 140) {
    this._maxParticles = maxParticles;
    this._geometry = new THREE.BufferGeometry();
    this._positions = new Float32Array(this._maxParticles * 3);
    this._sizes = new Float32Array(this._maxParticles);
    this._alphas = new Float32Array(this._maxParticles);
    this._shades = new Float32Array(this._maxParticles);

    for (let i = 0; i < this._maxParticles; i++) {
      this._particles.push({
        active: false,
        x: 0,
        y: -100,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        life: 0,
        maxLife: 1.0,
        size: 0.4,
        baseAlpha: 0.35,
        shade: 0,
      });
      this._positions[i * 3 + 0] = 0;
      this._positions[i * 3 + 1] = -100;
      this._positions[i * 3 + 2] = 0;
      this._sizes[i] = 0.0;
      this._alphas[i] = 0.0;
      this._shades[i] = 0.0;
    }

    this._geometry.setAttribute('position', new THREE.BufferAttribute(this._positions, 3));
    this._geometry.setAttribute('aSize', new THREE.BufferAttribute(this._sizes, 1));
    this._geometry.setAttribute('aAlpha', new THREE.BufferAttribute(this._alphas, 1));
    this._geometry.setAttribute('aShade', new THREE.BufferAttribute(this._shades, 1));

    this._material = new THREE.ShaderMaterial({
      uniforms: {
        uSiltColor: { value: new THREE.Color(0xcfb895) },
        uShadowColor: { value: new THREE.Color(0x7c6a52) },
      },
      vertexShader: `
        attribute float aSize;
        attribute float aAlpha;
        attribute float aShade;
        varying float vAlpha;
        varying float vShade;
        void main() {
          vAlpha = aAlpha;
          vShade = aShade;
          vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = clamp(aSize * (280.0 / max(1.0, -mvPosition.z)), 2.0, 48.0);
          gl_Position = projectionMatrix * mvPosition;
        }
      `,
      fragmentShader: `
        varying float vAlpha;
        varying float vShade;
        uniform vec3 uSiltColor;
        uniform vec3 uShadowColor;
        void main() {
          vec2 c = gl_PointCoord - vec2(0.5);
          float r2 = dot(c, c) * 4.0;
          if (r2 > 1.0) discard;
          float soft = exp(-r2 * 2.6) * (1.0 - smoothstep(0.55, 1.0, r2));
          vec3 col = mix(uShadowColor, uSiltColor, soft);
          if (vShade < -0.1) {
            vec3 darkAsh = vec3(0.11, 0.09, 0.10);
            vec3 emberAsh = vec3(0.88, 0.34, 0.07);
            col = mix(col, mix(darkAsh, emberAsh, pow(soft, 1.35)), clamp(-vShade, 0.0, 1.0));
          } else if (vShade > 0.1) {
            vec3 whiteMin = vec3(0.75, 0.88, 0.94);
            col = mix(col, whiteMin, clamp(vShade, 0.0, 1.0));
          }
          gl_FragColor = vec4(col, soft * vAlpha);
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
   * Spawns a localized puff of sediment at the given tank bottom location.
   */
  public spawnPuff(x: number, z: number, intensity: number = 0.5): void {
    const count = Math.min(16, Math.round(6 + intensity * 9));
    let spawned = 0;

    for (let i = 0; i < this._maxParticles && spawned < count; i++) {
      const p = this._particles[i];
      if (!p.active) {
        p.active = true;
        p.x = x + (Math.random() - 0.5) * 0.9;
        p.y = -6.5 + Math.random() * 0.22;
        p.z = z + (Math.random() - 0.5) * 0.9;
        p.vx = (Math.random() - 0.5) * 0.35;
        p.vy = 0.38 + Math.random() * 0.48 * intensity;
        p.vz = (Math.random() - 0.5) * 0.35;
        p.life = 0.0;
        p.maxLife = 2.6 + Math.random() * 2.2;
        p.size = 0.65 + Math.random() * 0.65;
        p.baseAlpha = 0.32 + Math.min(0.28, intensity * 0.24);
        p.shade = 0;
        spawned++;
      }
    }
  }

  /**
   * Emits a continuous fine bedload saltation wisp from a high-shear eroding sand crest.
   */
  public emitErosionWisp(
    x: number,
    y: number,
    z: number,
    flowX: number,
    flowZ: number,
    shear: number
  ): void {
    for (let i = 0; i < this._maxParticles; i++) {
      const p = this._particles[i];
      if (!p.active) {
        p.active = true;
        p.x = x + (Math.random() - 0.5) * 0.7;
        p.y = y + Math.random() * 0.14;
        p.z = z + (Math.random() - 0.5) * 0.7;
        p.vx = flowX * 0.75 + (Math.random() - 0.5) * 0.16;
        p.vy = 0.16 + Math.min(0.32, shear * 0.24) + Math.random() * 0.12;
        p.vz = flowZ * 0.75 + (Math.random() - 0.5) * 0.16;
        p.life = 0.0;
        p.maxLife = 2.2 + Math.random() * 1.8;
        p.size = 0.55 + Math.random() * 0.55;
        p.baseAlpha = Math.min(0.36, 0.14 + shear * 0.22);
        p.shade = 0;
        return;
      }
    }
  }

  /**
   * Emits a buoyant thermal mineral/ash wisp from a hydrothermal black-smoker or white-smoker chimney.
   */
  public emitVentSmokeWisp(
    x: number,
    y: number,
    z: number,
    updraftVy: number,
    intensity: number,
    isBlackSmoker: boolean
  ): void {
    for (let i = 0; i < this._maxParticles; i++) {
      const p = this._particles[i];
      if (!p.active) {
        p.active = true;
        p.x = x + (Math.random() - 0.5) * 0.28;
        p.y = y + Math.random() * 0.15;
        p.z = z + (Math.random() - 0.5) * 0.28;
        p.vx = (Math.random() - 0.5) * 0.22;
        p.vy = Math.max(0.55, updraftVy * (0.65 + intensity * 0.45) + Math.random() * 0.25);
        p.vz = (Math.random() - 0.5) * 0.22;
        p.life = 0.0;
        p.maxLife = 2.6 + Math.random() * 1.9;
        p.size = isBlackSmoker ? 0.95 + Math.random() * 0.72 : 0.70 + Math.random() * 0.52;
        p.baseAlpha = Math.min(0.64, (isBlackSmoker ? 0.46 : 0.34) * (0.45 + 0.55 * intensity));
        p.shade = isBlackSmoker ? -1.0 : 0.9;
        return;
      }
    }
  }

  public setBiomeTint(sandTint: [number, number, number]): void {
    this._material.uniforms.uSiltColor.value.setRGB(
      Math.min(1.0, 0.81 * sandTint[0]),
      Math.min(1.0, 0.72 * sandTint[1]),
      Math.min(1.0, 0.58 * sandTint[2])
    );
    this._material.uniforms.uShadowColor.value.setRGB(
      Math.min(1.0, 0.48 * sandTint[0]),
      Math.min(1.0, 0.41 * sandTint[1]),
      Math.min(1.0, 0.32 * sandTint[2])
    );
  }

  public update(dt: number, flowVelocity: Vector3D): void {
    const posAttr = this._geometry.attributes.position as THREE.BufferAttribute;
    const sizeAttr = this._geometry.attributes.aSize as THREE.BufferAttribute;
    const alphaAttr = this._geometry.attributes.aAlpha as THREE.BufferAttribute;
    const shadeAttr = this._geometry.attributes.aShade as THREE.BufferAttribute;
    const pos = posAttr.array as Float32Array;

    for (let i = 0; i < this._maxParticles; i++) {
      const p = this._particles[i];
      if (!p.active) {
        pos[i * 3 + 1] = -100;
        this._alphas[i] = 0;
        continue;
      }

      p.life += dt;
      if (p.life >= p.maxLife) {
        p.active = false;
        pos[i * 3 + 1] = -100;
        this._alphas[i] = 0;
        continue;
      }

      // Thermal vent wisps rise with slight thermal deceleration; sand wisps settle downward
      if (p.shade !== 0) {
        p.vy *= Math.exp(-0.22 * dt);
      } else {
        p.vy -= 0.18 * dt;
      }
      p.vx += (flowVelocity.x * 0.55 - p.vx) * dt * 2.0;
      p.vz += (flowVelocity.z * 0.55 - p.vz) * dt * 2.0;

      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;

      if (p.y <= -6.72 || p.y >= 6.6) {
        p.active = false;
        pos[i * 3 + 1] = -100;
        this._alphas[i] = 0;
        continue;
      }

      const lifeT = p.life / p.maxLife;
      const envelope = Math.sin(lifeT * Math.PI);
      pos[i * 3 + 0] = p.x;
      pos[i * 3 + 1] = p.y;
      pos[i * 3 + 2] = p.z;
      this._sizes[i] = p.size * (0.75 + lifeT * 1.15);
      this._alphas[i] = p.baseAlpha * envelope;
      this._shades[i] = p.shade;
    }

    posAttr.needsUpdate = true;
    sizeAttr.needsUpdate = true;
    alphaAttr.needsUpdate = true;
    shadeAttr.needsUpdate = true;
  }

  public destroy(scene: THREE.Scene): void {
    scene.remove(this.mesh);
    this._geometry.dispose();
    this._material.dispose();
  }
}
