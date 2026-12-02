/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import * as THREE from 'three';
import { getSandBedHeight } from '../simulation/microFauna';
import { Boid4D, MicroFaunaEntity } from '../types';
import { TaxonomicOrdersManager } from './taxonomicOrders';

export interface ContactShadowUpdateParams {
  rockMap?: Map<string, THREE.Mesh>;
  reefMap?: Map<string, THREE.Mesh>;
  microFaunaEntities?: MicroFaunaEntity[];
  ordersManager?: TaxonomicOrdersManager;
  boids?: Boid4D[];
  daylightStrength?: number;
  sandTint?: readonly [number, number, number];
}

const MAX_SHADOW_INSTANCES = 112;

/**
 * Single-draw-call instanced soft contact shadow projector on the aquarium sand bed.
 * Projects soft radial ambient occlusion quads hugging `getSandBedHeight(x, z)` beneath
 * rocks, reef formations, benthic invertebrates, and low-swimming fish/rays.
 */
export class ContactShadowManager {
  public readonly mesh: THREE.InstancedMesh;
  public readonly material: THREE.ShaderMaterial;
  private readonly geometry: THREE.BufferGeometry;
  private readonly alphaAttr: THREE.InstancedBufferAttribute;
  private readonly alphaArray: Float32Array;
  private readonly maxInstances: number = MAX_SHADOW_INSTANCES;

  // Reusable math temporaries (zero per-frame allocations)
  private readonly dummyMatrix = new THREE.Matrix4();
  private readonly dummyPos = new THREE.Vector3();
  private readonly dummyQuat = new THREE.Quaternion();
  private readonly dummyScale = new THREE.Vector3();
  private readonly upVec = new THREE.Vector3(0, 1, 0);
  private readonly slopeNormal = new THREE.Vector3(0, 1, 0);
  private readonly headingQuat = new THREE.Quaternion();

  constructor(parent: THREE.Object3D) {
    this.geometry = new THREE.PlaneGeometry(1, 1);
    this.geometry.rotateX(-Math.PI / 2);

    this.alphaArray = new Float32Array(this.maxInstances);
    this.alphaAttr = new THREE.InstancedBufferAttribute(this.alphaArray, 1);
    this.alphaAttr.setUsage(THREE.DynamicDrawUsage);
    this.geometry.setAttribute('aShadowAlpha', this.alphaAttr);

    this.material = new THREE.ShaderMaterial({
      uniforms: {
        uShadowColor: { value: new THREE.Color(0x04131d) },
        uOpacityScale: { value: 1.0 },
      },
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
      vertexShader: /* glsl */ `
        attribute float aShadowAlpha;
        varying vec2 vUv;
        varying float vAlpha;

        void main() {
          vUv = uv;
          vAlpha = aShadowAlpha;
          vec4 worldPos = modelMatrix * instanceMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * viewMatrix * worldPos;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uShadowColor;
        uniform float uOpacityScale;
        varying vec2 vUv;
        varying float vAlpha;

        void main() {
          vec2 p = vUv * 2.0 - 1.0;
          float r2 = dot(p, p);
          if (r2 > 1.0) discard;

          float radial = exp(-r2 * 4.1) * smoothstep(1.0, 0.18, sqrt(r2));
          float alpha = clamp(radial * vAlpha * uOpacityScale, 0.0, 0.72);
          if (alpha < 0.004) discard;

          gl_FragColor = vec4(uShadowColor, alpha);
        }
      `,
    });

    this.mesh = new THREE.InstancedMesh(this.geometry, this.material, this.maxInstances);
    this.mesh.name = 'benthic_contact_shadows';
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1;
    this.mesh.count = 0;
    parent.add(this.mesh);
  }

  private writeShadowInstance(
    index: number,
    x: number,
    z: number,
    radiusX: number,
    radiusZ: number,
    yaw: number,
    alpha: number
  ): number {
    if (index >= this.maxInstances || alpha <= 0.01) return index;
    // Clamp strictly inside tank glass walls
    if (x < -14.0 || x > 14.0 || z < -6.0 || z > 6.0) return index;

    const sandY = getSandBedHeight(x, z);
    // Finite-difference local sand slope normal so shadow hugs dunes without z-fighting
    const eps = 0.25;
    const hL = getSandBedHeight(x - eps, z);
    const hR = getSandBedHeight(x + eps, z);
    const hD = getSandBedHeight(x, z - eps);
    const hU = getSandBedHeight(x, z + eps);

    this.slopeNormal.set(hL - hR, 2.0 * eps, hD - hU).normalize();
    this.dummyQuat.setFromUnitVectors(this.upVec, this.slopeNormal);
    if (yaw !== 0) {
      this.headingQuat.setFromAxisAngle(this.upVec, yaw);
      this.dummyQuat.multiply(this.headingQuat);
    }

    this.dummyPos.set(x, sandY + 0.032, z);
    this.dummyScale.set(radiusX * 2.0, 1.0, radiusZ * 2.0);
    this.dummyMatrix.compose(this.dummyPos, this.dummyQuat, this.dummyScale);

    this.mesh.setMatrixAt(index, this.dummyMatrix);
    this.alphaArray[index] = alpha;
    return index + 1;
  }

  public update(params: ContactShadowUpdateParams): void {
    const daylight = THREE.MathUtils.clamp(params.daylightStrength ?? 1.0, 0.15, 1.25);
    this.material.uniforms.uOpacityScale.value = 0.55 + 0.45 * daylight;

    if (params.sandTint) {
      this.material.uniforms.uShadowColor.value.setRGB(
        0.02 + params.sandTint[0] * 0.04,
        0.06 + params.sandTint[1] * 0.06,
        0.10 + params.sandTint[2] * 0.08
      );
    }

    let idx = 0;

    // 1. Visible rocks
    if (params.rockMap) {
      params.rockMap.forEach((rock) => {
        if (!rock.visible || idx >= this.maxInstances) return;
        const rx = rock.scale.x * 1.15;
        const rz = rock.scale.z * 1.15;
        idx = this.writeShadowInstance(idx, rock.position.x, rock.position.z, rx, rz, rock.rotation.y, 0.46);
      });
    }

    // 2. Visible reef formations
    if (params.reefMap) {
      params.reefMap.forEach((reef) => {
        if (!reef.visible || idx >= this.maxInstances) return;
        const rx = reef.scale.x * 1.35;
        const rz = reef.scale.z * 1.35;
        idx = this.writeShadowInstance(idx, reef.position.x, reef.position.z, rx, rz, reef.rotation.y, 0.42);
      });
    }

    // 3. Benthic micro-fauna (crabs, snails, shrimp near floor)
    if (params.microFaunaEntities) {
      const entities = params.microFaunaEntities;
      for (let i = 0; i < entities.length && idx < this.maxInstances; i++) {
        const e = entities[i];
        if (e.attachedSurface === 'front_glass' || e.attachedSurface === 'back_glass' || e.attachedSurface === 'left_glass' || e.attachedSurface === 'right_glass') {
          continue;
        }
        const sandY = getSandBedHeight(e.x, e.z);
        const alt = e.y - sandY;
        if (alt < -0.35 || alt > 1.7) continue;

        const baseRad =
          e.category === 'crab' ? 0.48 :
          e.category === 'snail' ? 0.34 :
          e.category === 'shrimp' ? 0.28 : 0.42;
        const fade = Math.max(0, 1.0 - Math.max(0, alt) / 1.7);
        const scale = (e.sizeScale || 1.0) * baseRad * (1.0 + Math.max(0, alt) * 0.32);
        idx = this.writeShadowInstance(
          idx,
          e.x,
          e.z,
          scale,
          scale * (e.category === 'shrimp' ? 1.35 : 1.0),
          e.rotationY || 0,
          0.38 * fade * fade
        );
      }
    }

    // 4. Taxonomic benthic & demersal orders (nudibranchs, sea stars, brittle stars, clams, cuttlefish)
    if (params.ordersManager) {
      const om = params.ordersManager;
      for (let i = 0; i < om.nudibranchs.length && idx < this.maxInstances; i++) {
        const n = om.nudibranchs[i];
        idx = this.writeShadowInstance(idx, n.x, n.z, 0.26 * n.scale, 0.42 * n.scale, n.heading, 0.36);
      }
      for (let i = 0; i < om.seaStars.length && idx < this.maxInstances; i++) {
        const s = om.seaStars[i];
        idx = this.writeShadowInstance(idx, s.x, s.z, 0.46 * s.scale, 0.46 * s.scale, s.heading, 0.38);
      }
      for (let i = 0; i < om.brittleStars.length && idx < this.maxInstances; i++) {
        const b = om.brittleStars[i];
        idx = this.writeShadowInstance(idx, b.x, b.z, 0.42 * b.scale, 0.42 * b.scale, b.rotY, 0.32);
      }
      for (let i = 0; i < om.giantClams.length && idx < this.maxInstances; i++) {
        const c = om.giantClams[i];
        idx = this.writeShadowInstance(idx, c.x, c.z, 0.62 * c.scale, 0.46 * c.scale, c.rotY, 0.48);
      }
      for (let i = 0; i < om.cuttlefish.length && idx < this.maxInstances; i++) {
        const cf = om.cuttlefish[i];
        const sandY = getSandBedHeight(cf.x, cf.z);
        const alt = cf.y - sandY;
        if (alt >= -0.2 && alt < 2.2) {
          const fade = Math.max(0, 1.0 - Math.max(0, alt) / 2.2);
          const yaw = Math.atan2(cf.dirX, cf.dirZ);
          idx = this.writeShadowInstance(
            idx,
            cf.x,
            cf.z,
            0.36 * cf.scale * (1.0 + alt * 0.22),
            0.58 * cf.scale * (1.0 + alt * 0.22),
            yaw,
            0.36 * fade * fade
          );
        }
      }
    }

    // 5. Low-altitude pelagic/benthic fish & rays hovering within 2.1 units of sand
    if (params.boids) {
      const boids = params.boids;
      for (let i = 0; i < boids.length && idx < this.maxInstances; i++) {
        const b = boids[i];
        if (b.temporalAlpha <= 0.28) continue;
        const sandY = getSandBedHeight(b.x, b.z);
        const alt = b.y - sandY;
        if (alt < -0.15 || alt > 2.1) continue;

        const fade = Math.max(0, 1.0 - Math.max(0, alt) / 2.1);
        const baseScale = Math.max(0.28, (b.scale || 0.7) * 0.52);
        const spread = 1.0 + Math.max(0, alt) * 0.28;
        const yaw = Math.atan2(b.vx, b.vz);
        idx = this.writeShadowInstance(
          idx,
          b.x,
          b.z,
          baseScale * spread * 0.85,
          baseScale * spread * 1.45,
          yaw,
          0.34 * fade * fade * Math.min(1.0, b.temporalAlpha)
        );
      }
    }

    this.mesh.count = idx;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.alphaAttr.needsUpdate = true;
  }

  public dispose(): void {
    if (this.mesh.parent) {
      this.mesh.parent.remove(this.mesh);
    }
    this.geometry.dispose();
    this.material.dispose();
  }
}
