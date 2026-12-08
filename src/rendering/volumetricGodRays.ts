/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import * as THREE from 'three';
import { MAX_WATER_RIPPLES } from './waterSurfaceShader';

export interface VolumetricSunbeamsHandle {
  mesh: THREE.Mesh;
  material: THREE.ShaderMaterial;
  dispose: (scene: THREE.Scene) => void;
}

/**
 * Builds crossed translucent Volumetric Sunbeam Curtains inside the tank water column.
 * Ray curtains refract, bend, and split dynamically in response to live water-surface ripples
 * (`uRipples`), storm chop, fish school turbulence, and the external warm Desk Reading Lamp.
 */
export function createVolumetricSunbeams(scene: THREE.Scene): VolumetricSunbeamsHandle {
  const curtainConfigs = [
    { x: -7.6, z: -1.4, width: 11.5, rotY: 0.22, tiltZ: 0.14 },
    { x: -2.4, z: 0.8, width: 13.0, rotY: -0.18, tiltZ: 0.11 },
    { x: 2.8, z: -0.6, width: 13.0, rotY: 0.34, tiltZ: 0.13 },
    { x: 7.4, z: 1.0, width: 11.0, rotY: -0.28, tiltZ: 0.10 },
    { x: -0.5, z: -2.4, width: 18.0, rotY: 0.04, tiltZ: 0.09 },
    { x: 0.6, z: 1.9, width: 17.5, rotY: -0.06, tiltZ: 0.12 },
    { x: -9.8, z: 1.2, width: 9.0, rotY: 0.65, tiltZ: 0.18 },
  ];

  const height = 13.2; // From Y ≈ +6.6 down to Y ≈ -6.6
  const segX = 16;
  const segY = 12;

  const positions: number[] = [];
  const uvs: number[] = [];
  const curtainSeeds: number[] = [];
  const indices: number[] = [];

  let vertOffset = 0;
  for (let c = 0; c < curtainConfigs.length; c++) {
    const cfg = curtainConfigs[c];
    const cosY = Math.cos(cfg.rotY);
    const sinY = Math.sin(cfg.rotY);
    const seed = c * 1.73 + 0.4;

    for (let iy = 0; iy <= segY; iy++) {
      const v = iy / segY; // 0 = bottom (-6.6), 1 = surface (+6.6)
      const localY = -6.6 + v * height;
      // Rays fan gently outward & slant with depth
      const slantX = (1.0 - v) * cfg.tiltZ * 7.5;
      const fanWidth = cfg.width * (0.86 + (1.0 - v) * 0.24);

      for (let ix = 0; ix <= segX; ix++) {
        const u = ix / segX;
        const localX = (u - 0.5) * fanWidth + slantX;
        const wx = THREE.MathUtils.clamp(cfg.x + localX * cosY, -13.6, 13.6);
        const wz = THREE.MathUtils.clamp(cfg.z + localX * sinY, -5.6, 5.6);

        positions.push(wx, localY, wz);
        uvs.push(u, v);
        curtainSeeds.push(seed);
      }
    }

    const rowStride = segX + 1;
    for (let iy = 0; iy < segY; iy++) {
      for (let ix = 0; ix < segX; ix++) {
        const a = vertOffset + iy * rowStride + ix;
        const b = a + 1;
        const d = a + rowStride;
        const e = d + 1;
        indices.push(a, b, d, b, e, d);
      }
    }
    vertOffset += (segY + 1) * (segX + 1);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setAttribute('aCurtainSeed', new THREE.Float32BufferAttribute(curtainSeeds, 1));
  geo.setIndex(indices);

  const rippleArray: THREE.Vector4[] = [];
  for (let i = 0; i < MAX_WATER_RIPPLES; i++) {
    rippleArray.push(new THREE.Vector4(0, 0, 0, 0));
  }

  const material = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uSchoolCenter: { value: new THREE.Vector3(0, 0, 0) },
      uSchoolActivity: { value: 1.0 },
      uRayIntensity: { value: 1.0 },
      uWaterColor: { value: new THREE.Color(0x38bdf8) },
      uTopLightColor: { value: new THREE.Color(0xd4f6ff) },
      uChop: { value: 0.0 },
      uRippleCount: { value: 0 },
      uRipples: { value: rippleArray },
      uDeskLampGlow: { value: 1.0 },
    },
    vertexShader: /* glsl */ `
      attribute float aCurtainSeed;
      varying vec3 vWorldPos;
      varying vec2 vUv;
      varying float vSeed;

      void main() {
        vUv = uv;
        vSeed = aCurtainSeed;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      #define MAX_RIPPLES ${MAX_WATER_RIPPLES}

      varying vec3 vWorldPos;
      varying vec2 vUv;
      varying float vSeed;

      uniform float uTime;
      uniform vec3 uSchoolCenter;
      uniform float uSchoolActivity;
      uniform float uRayIntensity;
      uniform vec3 uWaterColor;
      uniform vec3 uTopLightColor;
      uniform float uChop;
      uniform int uRippleCount;
      uniform vec4 uRipples[MAX_RIPPLES];
      uniform float uDeskLampGlow;

      void main() {
        float depth = clamp((6.6 - vWorldPos.y) / 13.2, 0.0, 1.0);

        // Refract the curtain's horizontal phase using active surface ripples directly overhead
        float rippleBend = 0.0;
        float rippleFocus = 0.0;
        for (int i = 0; i < MAX_RIPPLES; i++) {
          if (i >= uRippleCount) break;
          vec4 r = uRipples[i];
          float dist = length(vWorldPos.xz - r.xy);
          float band = abs(dist - r.z);
          if (band < 2.6) {
            float env = smoothstep(2.6, 0.0, band);
            float wave = sin((dist - r.z) * 4.4);
            rippleBend += wave * r.w * env * (1.2 + depth * 2.4);
            rippleFocus += max(0.0, wave) * r.w * env * 5.2;
          }
        }

        // Organic refracted downwelling crepuscular shafts
        float rayCoord = vWorldPos.x * 0.62 + vWorldPos.z * 0.34 + depth * 1.45 + rippleBend * 2.1 + vSeed;
        float shaft1 = sin(rayCoord * 1.9 + uTime * (0.52 + uChop * 0.45));
        float shaft2 = cos(rayCoord * 3.3 - uTime * 0.38 + sin(vUv.x * 6.283 + uTime * 0.3) * 0.7);
        float shaft3 = sin((vWorldPos.x - vWorldPos.z) * 1.45 + rippleBend * 1.6 + uTime * 0.65);

        float shaftPattern = pow(clamp((shaft1 * 0.45 + shaft2 * 0.35 + shaft3 * 0.20) * 0.5 + 0.5, 0.0, 1.0), 3.1);
        float fineFlicker = 0.82 + 0.18 * sin(rayCoord * 7.5 - uTime * 1.8);

        // Smooth edge fading along curtain ends and top/bottom boundaries so zero polygon seams ever show
        float edgeFade = pow(sin(clamp(vUv.x, 0.0, 1.0) * 3.14159265), 1.35);
        float verticalFade = smoothstep(0.0, 0.16, 1.0 - depth) * smoothstep(0.0, 0.10, depth) * (1.0 - depth * 0.48);

        // Dynamic Mie-like particulate scatter boost where the active fish school swims through beams
        float distToSchool = length(vWorldPos - uSchoolCenter);
        float scatterBoost = 1.0 + clamp((8.5 - distToSchool) * 0.14 * uSchoolActivity, 0.0, 1.85);

        float sunAlpha = shaftPattern * fineFlicker * edgeFade * verticalFade * (0.145 + rippleFocus * 0.11) * uRayIntensity * scatterBoost;
        vec3 sunCol = mix(uWaterColor, uTopLightColor, 0.45 + shaftPattern * 0.4);

        // Subtle warm Desk Reading Lamp dust-cone scattering entering from left tank glass
        float lampDx = max(0.0, vWorldPos.x - (-13.6));
        float lampAxisY = 2.6 - lampDx * 0.32;
        float lampDistY = abs(vWorldPos.y - lampAxisY);
        float lampDistZ = abs(vWorldPos.z - 1.1);
        float lampCone = exp(-lampDx * 0.14) * smoothstep(4.2, 0.4, lampDistY) * smoothstep(3.8, 0.4, lampDistZ);
        float lampAlpha = lampCone * edgeFade * uDeskLampGlow * 0.065;
        vec3 lampCol = vec3(1.0, 0.86, 0.64);

        vec3 finalCol = sunCol * sunAlpha + lampCol * lampAlpha;
        float totalAlpha = clamp(sunAlpha + lampAlpha, 0.0, 0.42);
        if (totalAlpha < 0.002) discard;

        gl_FragColor = vec4(finalCol, totalAlpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });

  const mesh = new THREE.Mesh(geo, material);
  mesh.renderOrder = 2;
  mesh.frustumCulled = false;
  scene.add(mesh);

  return {
    mesh,
    material,
    dispose: (s: THREE.Scene) => {
      s.remove(mesh);
      geo.dispose();
      material.dispose();
    },
  };
}
