/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import * as THREE from 'three';

export const MAX_WATER_RIPPLES = 8;

export interface WaterSurfaceUniforms {
  [uniform: string]: THREE.IUniform<unknown>;
  uTime: THREE.IUniform<number>;
  uChop: THREE.IUniform<number>;
  uRippleCount: THREE.IUniform<number>;
  uRipples: THREE.IUniform<THREE.Vector4[]>;
  uTopColor: THREE.IUniform<THREE.Color>;
  uDeepColor: THREE.IUniform<THREE.Color>;
  uTopLightColor: THREE.IUniform<THREE.Color>;
  uSunIntensity: THREE.IUniform<number>;
  uClarity: THREE.IUniform<number>;
  uNightGlow: THREE.IUniform<number>;
  uInternalWavePhase: THREE.IUniform<number>;
  uInternalWaveKVec: THREE.IUniform<THREE.Vector2>;
  uInternalWaveNonlinearity: THREE.IUniform<number>;
  uInternalWaveSlickStrength: THREE.IUniform<number>;
}

/**
 * Creates a GPU-displaced water surface ShaderMaterial combining:
 * 1. Analytical vertex wave & radial ripple displacement + normal calculation (zero CPU vertex loop).
 * 2. Physical underwater Snell's Window (critical angle ~48.6°, cos θc ≈ 0.661) with bright sky cone
 *    and silvered Total Internal Reflection (TIR) outside the cone.
 * 3. Above-water Fresnel surface reflection & specular wave crests for canopy/overhead views.
 */
export function createWaterSurfaceShaderMaterial(): THREE.ShaderMaterial & {
  uniforms: WaterSurfaceUniforms;
} {
  const rippleArray: THREE.Vector4[] = [];
  for (let i = 0; i < MAX_WATER_RIPPLES; i++) {
    rippleArray.push(new THREE.Vector4(0, 0, 0, 0));
  }

  const uniforms: WaterSurfaceUniforms = {
    uTime: { value: 0 },
    uChop: { value: 0 },
    uRippleCount: { value: 0 },
    uRipples: { value: rippleArray },
    uTopColor: { value: new THREE.Color(0x1f8fb8) },
    uDeepColor: { value: new THREE.Color(0x062033) },
    uTopLightColor: { value: new THREE.Color(0xd4f6ff) },
    uSunIntensity: { value: 1.0 },
    uClarity: { value: 0.9 },
    uNightGlow: { value: 0.0 },
    uInternalWavePhase: { value: 0.0 },
    uInternalWaveKVec: { value: new THREE.Vector2(0.45, 0.06) },
    uInternalWaveNonlinearity: { value: 0.65 },
    uInternalWaveSlickStrength: { value: 0.72 },
  };

  return new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      #define MAX_RIPPLES ${MAX_WATER_RIPPLES}

      uniform float uTime;
      uniform float uChop;
      uniform int uRippleCount;
      uniform vec4 uRipples[MAX_RIPPLES];

      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      varying vec2 vPlaneUv;

      float calcWaterDisp(float px, float py, float t, float chop) {
        float waveAmp1 = 0.032 + chop * 0.082;
        float waveAmp2 = 0.022 + chop * 0.062;
        float speedMul = 1.0 + chop * 1.15;

        float disp =
          sin(px * 0.75 + t * 2.2 * speedMul) * waveAmp1 +
          cos(py * 1.10 - t * 1.8 * speedMul) * waveAmp2 +
          sin(px * 1.55 - py * 1.35 + t * 2.65 * speedMul) * (0.011 + chop * 0.022);

        if (chop > 0.12) {
          disp += sin((px + py) * 1.85 + t * 4.1) * (chop * 0.032);
        }

        // PlaneGeometry rotated -PI/2 around X maps local (x, y) -> world (x, -y)
        for (int i = 0; i < MAX_RIPPLES; i++) {
          if (i >= uRippleCount) break;
          vec4 r = uRipples[i];
          float dx = px - r.x;
          float dz = -py - r.y;
          float dist = sqrt(dx * dx + dz * dz);
          float band = abs(dist - r.z);
          if (band < 2.2) {
            float envelope = smoothstep(2.2, 0.0, band);
            float phase = (dist - r.z) * 4.6;
            disp += sin(phase) * r.w * envelope * exp(-dist * 0.08);
          }
        }
        // Smoothly bound combined swell + ripple crest height inside tank headroom
        return (disp * 0.24) / (0.24 + abs(disp));
      }

      void main() {
        vPlaneUv = uv;
        float px = position.x;
        float py = position.y;
        float eps = 0.065;

        float dCenter = calcWaterDisp(px, py, uTime, uChop);
        float dDx = (calcWaterDisp(px + eps, py, uTime, uChop) - dCenter) / eps;
        float dDy = (calcWaterDisp(px, py + eps, uTime, uChop) - dCenter) / eps;

        vec3 displaced = vec3(px, py, position.z + dCenter);
        vec3 localNormal = normalize(vec3(-dDx, -dDy, 1.0));

        vec4 worldPos = modelMatrix * vec4(displaced, 1.0);
        vWorldPos = worldPos.xyz;
        vWorldNormal = normalize((modelMatrix * vec4(localNormal, 0.0)).xyz);

        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uChop;
      uniform vec3 uTopColor;
      uniform vec3 uDeepColor;
      uniform vec3 uTopLightColor;
      uniform float uSunIntensity;
      uniform float uClarity;
      uniform float uNightGlow;
      uniform float uInternalWavePhase;
      uniform vec2 uInternalWaveKVec;
      uniform float uInternalWaveNonlinearity;
      uniform float uInternalWaveSlickStrength;

      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      varying vec2 vPlaneUv;

      void main() {
        // Ensure upward surface normal (+Y) regardless of face culling side
        vec3 Nup = normalize(vWorldNormal);
        if (Nup.y < 0.0) {
          Nup = -Nup;
        }

        vec3 toCam = normalize(cameraPosition - vWorldPos);
        vec3 sunDir = normalize(vec3(0.22, 0.94, 0.25));
        float sunStrength = clamp(uSunIntensity, 0.14, 1.6);

        // Ewing (1950a,b) internal wave surface slick banding over convergent troughs:
        // concentrates buoyant films and dampens capillary ripples while crests remain rough.
        float iwPhase = dot(vWorldPos.xz, uInternalWaveKVec) - uInternalWavePhase;
        float linTrough = 0.5 - 0.5 * cos(iwPhase);
        float halfCos = cos(iwPhase * 0.5);
        float wnlTrough = halfCos * halfCos;
        float troughFilm = clamp(mix(linTrough, wnlTrough, clamp(uInternalWaveNonlinearity, 0.0, 1.0)), 0.0, 1.0);
        float slickMask = smoothstep(0.42, 0.92, troughFilm) * clamp(uInternalWaveSlickStrength, 0.0, 1.0);
        float capillaryDamp = 1.0 - slickMask * 0.78;

        // Micro-capillary shimmer in normal space (damped smoothly inside surface slick bands)
        float micro1 = sin(vWorldPos.x * 3.8 + uTime * 2.1) * cos(vWorldPos.z * 4.3 - uTime * 1.7);
        float micro2 = sin(vWorldPos.x * 7.2 - vWorldPos.z * 6.4 + uTime * 3.4);
        vec3 microN = normalize(
          Nup + vec3(micro1 * 0.045, 0.0, micro2 * 0.045) * (1.0 + uChop * 0.8) * capillaryDamp
        );

        // Edge meniscus glow along tank glass perimeter
        float edgeX = min(vPlaneUv.x, 1.0 - vPlaneUv.x);
        float edgeZ = min(vPlaneUv.y, 1.0 - vPlaneUv.y);
        float minEdge = min(edgeX, edgeZ);
        float meniscusRim = smoothstep(0.032, 0.0, minEdge);

        bool isUnderwater = cameraPosition.y < vWorldPos.y;

        if (isUnderwater) {
          // Ray traveling upward from underwater camera to surface
          vec3 rayUp = -toCam;
          float cosTheta = clamp(dot(rayUp, microN), 0.0, 1.0);

          // Water (n1=1.333) -> Air (n2=1.0): critical angle cos(theta_c) ≈ 0.6612
          float snellCone = smoothstep(0.59, 0.72, cosTheta);
          float criticalRing = smoothstep(0.57, 0.66, cosTheta) * (1.0 - smoothstep(0.66, 0.75, cosTheta));

          // Overhead canopy sky + refracted caustic shimmer inside Snell's Window
          float overheadShimmer = 0.5 + 0.5 * sin(vWorldPos.x * 1.9 + uTime * 2.2) * cos(vWorldPos.z * 2.1 - uTime * 1.9);
          vec3 skyTransmit = mix(uTopColor * 1.35, uTopLightColor * 1.32, 0.68 + overheadShimmer * 0.18);
          skyTransmit *= (0.45 + 0.55 * sunStrength) * mix(0.65, 1.08, uClarity);

          // Total Internal Reflection (TIR) outside Snell's cone: silvered liquid mirror
          vec3 reflectRay = reflect(rayUp, microN);
          float skyBounce = clamp(0.5 + 0.5 * reflectRay.y, 0.0, 1.0);
          float crestGlint = pow(max(1e-4, clamp(dot(reflectRay, -sunDir), 0.0, 1.0)), 18.0);
          float waveSlope = clamp(length(microN.xz) * 4.2, 0.0, 1.0);

          vec3 tirColor = mix(uDeepColor * 1.25, uTopColor * 1.45, 0.35 + skyBounce * 0.45);
          tirColor += mix(uTopColor, vec3(0.75, 0.96, 1.0), 0.65) * (waveSlope * 0.42 * sunStrength);
          tirColor += uTopLightColor * (crestGlint * 0.55 * sunStrength);

          // Subtle spectral cyan/warm dispersion ring right at the critical angle boundary
          vec3 dispersionRing = mix(vec3(0.28, 0.92, 1.0), uTopLightColor, 0.5) * criticalRing * (0.45 * sunStrength);

          vec3 col = mix(tirColor, skyTransmit, snellCone) + dispersionRing;
          col += mix(uTopColor, vec3(0.62, 0.94, 1.0), 0.55) * (meniscusRim * 0.32);
          col += uTopLightColor * (slickMask * 0.08 * (1.0 - snellCone * 0.65) * sunStrength);

          // Night bioluminescent tint
          col += vec3(0.04, 0.22, 0.30) * uNightGlow * (0.35 + 0.4 * (1.0 - snellCone));
          col = max(vec3(0.0), col);

          // Outside Snell cone is much more opaque/mirrored than clear center window
          float alpha = mix(0.68, 0.30, snellCone);
          alpha = clamp(alpha + criticalRing * 0.16 + waveSlope * 0.12 + meniscusRim * 0.22, 0.22, 0.88);

          gl_FragColor = vec4(col, alpha);
        } else {
          // Above-water surface view (e.g., Canopy preset)
          float NdotV = clamp(dot(microN, toCam), 0.0, 1.0);
          float fresnel = 0.025 + 0.975 * pow(max(1e-4, 1.0 - NdotV), 4.2);

          vec3 H = normalize(sunDir + toCam);
          float NdotH = max(1e-4, dot(microN, H));
          float spec = pow(NdotH, mix(72.0, 130.0, slickMask)) * (1.25 * sunStrength);
          float sparkle = pow(NdotH, 18.0) * 0.18 * sunStrength * (1.0 - slickMask * 0.55);

          vec3 waterBody = mix(uDeepColor * 1.1, uTopColor * 1.15, 0.45 + 0.3 * NdotV);
          vec3 skyRefl = mix(uTopColor * 1.25, uTopLightColor * 1.1, 0.65 + slickMask * 0.18);

          vec3 col = mix(waterBody, skyRefl, clamp(fresnel * (0.85 + slickMask * 0.14), 0.0, 1.0)) + uTopLightColor * (spec + sparkle);
          col += mix(uTopColor, vec3(0.68, 0.95, 1.0), 0.5) * (meniscusRim * 0.28);
          col = max(vec3(0.0), col);

          float alpha = clamp(0.32 + fresnel * 0.45 + meniscusRim * 0.18 + clamp(spec, 0.0, 0.3), 0.28, 0.86);
          gl_FragColor = vec4(col, alpha);
        }
      }
    `,
  }) as THREE.ShaderMaterial & { uniforms: WaterSurfaceUniforms };
}
