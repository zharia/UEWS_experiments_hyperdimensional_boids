/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import * as THREE from 'three';
import { GLSL_SMOOTH_MATH } from './smoothMath';
import { getNeutralColumnTexture } from './sandTexture';

export interface PlantShaderParams {
  baseColor: THREE.Color;
  midColor: THREE.Color;
  tipColor: THREE.Color;
  senescentColor?: THREE.Color;
  minY: number;
  maxY: number;
  noiseScale?: number;
  swayStrength?: number;
  roughness?: number;
  bioluminescence?: number;
  iridescence?: number;
  pulseSpeed?: number;
  rootOrigin?: THREE.Vector3;
}

/**
 * Custom ShaderMaterial for aquatic plants, corals, and holdfasts.
 * Features:
 * 1. Mathematical smin / smax for organic junction fillets and crevice ambient occlusion.
 * 2. Multi-frequency procedural micro-relief (vascular channels, cellular chloroplasts, polyp verrucae).
 * 3. Botanical Lifecycle uniforms: uGrowthScale, uWiltAmount, uChlorosis, and uSporeEmit.
 * 4. Gravitational senescence wilting and chlorosis necrosis.
 * 5. Sub-surface translucent rim glow, thin-film iridescence, water caustics, and chlorophyll fluorescence.
 */
export function createPlantShaderMaterial(params: PlantShaderParams): THREE.ShaderMaterial {
  const noiseScale = params.noiseScale ?? 1.25;
  const swayStrength = params.swayStrength ?? 0.35;
  const roughness = params.roughness ?? 0.65;
  const senescentColor = params.senescentColor ?? new THREE.Color(0xb5782a);
  const bioluminescence = params.bioluminescence ?? 0.08;
  const iridescence = params.iridescence ?? 0.0;
  const pulseSpeed = params.pulseSpeed ?? 1.8;

  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uGrowthScale: { value: 1.0 },   // 0.05 (sprout) to 1.0 (flourishing)
      uWiltAmount: { value: 0.0 },     // 0.0 (turgid) to 1.0 (drooping senescent)
      uChlorosis: { value: 0.0 },       // 0.0 (vibrant green) to 1.0 (decayed yellow/brown)
      uSporeEmit: { value: 0.0 },       // 0.0 to 1.0 gamete/spore release glow
      uCircadianNight: { value: 0.0 },  // 0.0 (day) to 1.0 (night)
      uBaseColor: { value: params.baseColor },
      uMidColor: { value: params.midColor },
      uTipColor: { value: params.tipColor },
      uSenescentColor: { value: senescentColor },
      uHeightRange: { value: new THREE.Vector2(params.minY, params.maxY) },
      uNoiseScale: { value: noiseScale },
      uSwayStrength: { value: swayStrength },
      uRoughness: { value: roughness },
      uBioluminescence: { value: bioluminescence },
      uIridescence: { value: iridescence },
      uPulseSpeed: { value: pulseSpeed },
      uLightDir: { value: new THREE.Vector3(0.2, 1.0, 0.2).normalize() },
      uLightColor: { value: new THREE.Color(0xd6f4ff) },
      uAmbientColor: { value: new THREE.Color(0x13303d) },
      uWaterFlow: { value: new THREE.Vector3(0.08, -0.01, 0.0) },
      uWaterTurbulence: { value: 0.15 },
      uRootOrigin: {
        value: params.rootOrigin
          ? params.rootOrigin.clone()
          : new THREE.Vector3(0, params.minY, 0),
      },
      uColumnFieldTex: { value: getNeutralColumnTexture() },
      uTankBoundsXZ: { value: new THREE.Vector4(-14.1, -6.1, 1.0 / 28.2, 1.0 / 12.2) },
    },
    vertexShader: `
      varying vec3 vWorldPos;
      varying vec3 vLocalPos;
      varying vec3 vNormal;
      varying vec2 vUv;
      varying float vHeightNorm;
      varying float vWiltSag;

      uniform float uTime;
      uniform vec2 uHeightRange;
      uniform float uSwayStrength;
      uniform float uGrowthScale;
      uniform float uWiltAmount;
      uniform vec3 uWaterFlow;
      uniform float uWaterTurbulence;
      uniform vec3 uRootOrigin;

      ${GLSL_SMOOTH_MATH}

      void main() {
        vUv = uv;
        
        // Base vertex in local space
        vec3 localPos = position;
        vLocalPos = localPos;

        // Normalized height factor along plant axis (0.0 at base to 1.0 at tip)
        float totalH = max(0.001, uHeightRange.y - uHeightRange.x);
        float h = clamp((localPos.y - uHeightRange.x) / totalH, 0.0, 1.0);
        vHeightNorm = h;

        // Dynamic Growth Scale: preserve 3D proportions from sprout to maturity,
        // while keeping subsurface holdfast/root anchors embedded in the seabed
        float growthT = clamp(uGrowthScale, 0.03, 1.05);
        float scaleY = growthT;
        float scaleXZ = growthT * (1.12 - 0.12 * clamp(growthT, 0.0, 1.0));
        float isSubsurface = step(localPos.y, uHeightRange.x);
        float effectiveScaleY = mix(scaleY, max(0.75, scaleY), isSubsurface);
        localPos.y = uHeightRange.x + (localPos.y - uHeightRange.x) * effectiveScaleY;
        localPos.x = uRootOrigin.x + (localPos.x - uRootOrigin.x) * scaleXZ;
        localPos.z = uRootOrigin.z + (localPos.z - uRootOrigin.z) * scaleXZ;

        // Gravitational Senescence Wilt: loss of turgor pressure causes stems to droop
        float wiltSag = pow(h, 2.2) * uWiltAmount * 1.4 * scaleY;
        vWiltSag = wiltSag;
        localPos.y -= wiltSag;
        localPos.x += sin(localPos.z * 1.5 + 0.8) * pow(h, 2.0) * uWiltAmount * 0.6 * scaleXZ;
        localPos.y = max(uRootOrigin.y - 0.24, localPos.y);

        // Base world position
        vec4 worldPos = modelMatrix * vec4(localPos, 1.0);

        // Hydrodynamic water current sway coupled to authoritative environmental field
        float swayAmt = h * h * uSwayStrength * growthT;
        float swayX = sin(uTime * 1.4 + worldPos.y * 0.35 + worldPos.z * 0.2) * (1.0 + uWaterTurbulence * 2.0) * swayAmt;
        float swayZ = cos(uTime * 1.1 + worldPos.y * 0.3 + worldPos.x * 0.2) * (1.0 + uWaterTurbulence * 2.0) * (swayAmt * 0.7);

        // Direct displacement from authoritative laminar current vector
        vec3 flowDisplacement = uWaterFlow * (h * h * 2.5 * growthT);

        worldPos.x += swayX + flowDisplacement.x;
        worldPos.y += flowDisplacement.y * 0.3;
        worldPos.z += swayZ + flowDisplacement.z;

        vWorldPos = worldPos.xyz;
        vec3 scaledNormal = normalize(vec3(normal.x / scaleXZ, normal.y / effectiveScaleY, normal.z / scaleXZ));
        vNormal = normalize(mat3(modelMatrix) * scaledNormal);

        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: `
      varying vec3 vWorldPos;
      varying vec3 vLocalPos;
      varying vec3 vNormal;
      varying vec2 vUv;
      varying float vHeightNorm;
      varying float vWiltSag;

      uniform vec3 uBaseColor;
      uniform vec3 uMidColor;
      uniform vec3 uTipColor;
      uniform vec3 uSenescentColor;
      uniform float uNoiseScale;
      uniform float uRoughness;
      uniform vec3 uLightDir;
      uniform vec3 uLightColor;
      uniform vec3 uAmbientColor;
      uniform float uTime;
      uniform float uGrowthScale;
      uniform float uWiltAmount;
      uniform float uChlorosis;
      uniform float uSporeEmit;
      uniform sampler2D uColumnFieldTex;
      uniform vec4 uTankBoundsXZ;

      ${GLSL_SMOOTH_MATH}

      // 3D Multi-frequency hash and noise functions
      float hash(vec3 p) {
        p = fract(p * 0.3183099 + 0.1);
        p *= 17.0;
        return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
      }

      float noise(vec3 x) {
        vec3 i = floor(x);
        vec3 f = fract(x);
        f = f * f * (3.0 - 2.0 * f);

        return mix(
          mix(mix(hash(i + vec3(0,0,0)), hash(i + vec3(1,0,0)), f.x),
              mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
          mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x),
              mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z);
      }

      // Multi-frequency Fractal Brownian Motion (FBM)
      float fbm(vec3 p) {
        float total = 0.0;
        float amp = 0.5;
        float freq = 1.0;
        for (int i = 0; i < 3; i++) {
          total += noise(p * freq) * amp;
          freq *= 2.05;
          amp *= 0.48;
        }
        return total;
      }

      // Smooth 2D Voronoi cellular parenchyma walls for close-up epidermis/bark micro-relief
      float voronoiPlantDome(vec2 p) {
        vec2 n = floor(p);
        vec2 f = fract(p);
        float d1 = 8.0;
        float d2 = 8.0;
        for (int j = -1; j <= 1; j++) {
          for (int i = -1; i <= 1; i++) {
            vec2 g = vec2(float(i), float(j));
            vec2 o = vec2(
              hash(vec3(n + g, 1.3)),
              hash(vec3(n + g, 7.9))
            );
            vec2 r = g + (0.24 + 0.52 * o) - f;
            float d = dot(r, r);
            if (d < d1) {
              d2 = d1;
              d1 = d;
            } else if (d < d2) {
              d2 = d;
            }
          }
        }
        float edgeGap = max(0.0, sqrt(d2) - sqrt(d1));
        return smoothstep(0.0, 0.28, edgeGap);
      }

      void main() {
        vec3 norm = normalize(vNormal);
        vec3 viewDir = normalize(cameraPosition - vWorldPos);

        // 1. Tissue-locked rest-pose micro-details (zero world-sway drift, zero pixel-quad aliasing)
        vec3 p = vLocalPos * uNoiseScale;
        float nMacro = fbm(p * 1.4);

        // Smooth longitudinal fibrous bark / vascular bundles with analytic derivatives & fwidth Nyquist fade
        float fiberWarp = noise(vec3(p.x * 2.2, p.y * 0.8, p.z * 2.2)) * 1.1;
        float ribPhase = vUv.x * 16.0 * 6.28318 + fiberWarp;
        float ribFade = 1.0 - smoothstep(1.2, 2.8, fwidth(ribPhase));
        float nVascular = mix(0.5, 0.5 + 0.5 * cos(ribPhase), ribFade);
        float dRibDu = -sin(ribPhase) * ribFade;

        // Transverse nodal stem growth rings & lenticel bands
        float nodePhase = vUv.y * 10.0 * 6.28318 + fiberWarp * 0.35;
        float nodeFade = 1.0 - smoothstep(1.2, 2.8, fwidth(nodePhase));
        float nodeCos = max(0.0, 0.5 + 0.5 * cos(nodePhase));
        float nodalRings = pow(nodeCos, 4.0) * nodeFade;
        float dNodeDv = -2.0 * pow(nodeCos, 3.0) * sin(nodePhase) * nodeFade;

        // Smooth Voronoi cortical cell domes evaluated purely in UV space with finite-difference analytic gradient
        vec2 cellUv = vUv * vec2(10.0, 18.0);
        float cellFade = 1.0 - smoothstep(0.35, 0.95, max(fwidth(cellUv.x), fwidth(cellUv.y)));
        float cellCenter = voronoiPlantDome(cellUv);
        float cellHx = voronoiPlantDome(cellUv + vec2(0.05, 0.0));
        float cellHy = voronoiPlantDome(cellUv + vec2(0.0, 0.05));
        float cellWall = mix(0.65, cellCenter, cellFade);

        // 2. Height-dependent biological color blending with sminFactor
        float h = vHeightNorm;
        float blendFactor = sminFactor(h, 0.48, 0.25);
        vec3 col = mix(uTipColor, mix(uBaseColor, uMidColor, smoothstep(0.0, 0.45, h)), blendFactor);

        // Modulate color cleanly by vascular ridges, nodal rings, and smooth cortical cells
        float texturePattern = (nMacro * 0.36 + nVascular * 0.38 + cellWall * 0.26);
        col *= (0.78 + texturePattern * 0.42 - nodalRings * 0.09);

        // Sediment / biofilm clinging to lower holdfast foot (h < 0.16)
        if (h < 0.18) {
          float sedT = sminFactor(h, 0.18, 0.08);
          vec3 sedimentColor = vec3(0.26, 0.20, 0.14);
          col = mix(sedimentColor, col, sedT);
        }

        // 3. Biological Lifecycle: Senescence & Chlorosis necrosis
        float senescentSpread = clamp(uChlorosis * 1.35 + (1.0 - h) * 0.5 * uChlorosis, 0.0, 1.0);
        vec3 necroticBrown = vec3(0.28, 0.18, 0.09);
        vec3 senescentCol = mix(uSenescentColor, necroticBrown, smoothstep(0.5, 1.0, senescentSpread));
        col = mix(col, senescentCol, smoothstep(0.12, 0.9, senescentSpread));

        // 3b. Analytic tangent-frame bump perturbation (immune to sway & screen-quad noise)
        vec3 upRef = abs(norm.y) > 0.94 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 1.0, 0.0);
        vec3 T = normalize(cross(upRef, norm));
        vec3 B = normalize(cross(norm, T));
        float dH_T = dRibDu * 0.34 + (cellHx - cellCenter) * 4.5 * cellFade * 0.26;
        float dH_B = dNodeDv * 0.28 + (cellHy - cellCenter) * 4.5 * cellFade * 0.26;
        norm = normalize(norm - T * (dH_T * 0.30) - B * (dH_B * 0.24));

        // 4. Lighting, Wet Cuticle Specular & Subsurface Translucency
        vec2 plantColUv = clamp((vWorldPos.xz - uTankBoundsXZ.xy) * uTankBoundsXZ.zw, 0.001, 0.999);
        vec4 plantColSample = texture2D(uColumnFieldTex, plantColUv);
        float canopyAtten = clamp(1.0 - plantColSample.r * 0.55 - plantColSample.g * 0.35, 0.25, 1.0);

        float NdotL = max(dot(norm, uLightDir), 0.0);
        vec3 diffuse = uLightColor * NdotL * 0.8 * canopyAtten;

        // Micro-roughness-driven wet cuticle specular highlight
        vec3 halfVec = normalize(uLightDir + viewDir);
        float specPow = mix(42.0, 12.0, clamp(uRoughness, 0.0, 1.0));
        float specMask = (0.45 + 0.55 * nVascular) * (1.0 - uChlorosis * 0.65);
        float spec = pow(max(0.0, dot(norm, halfVec)), specPow) * 0.24 * specMask * canopyAtten;

        // Subsurface translucency (backlight transmission through chlorophyll/coral tissue)
        float backLight = max(dot(-norm, uLightDir), 0.0);
        float translucency = pow(backLight, 2.2) * (0.12 + h * 0.48) * (1.0 - uChlorosis * 0.5) * canopyAtten;
        vec3 sss = uTipColor * translucency * 0.9;

        // Translucent Fresnel rim glow
        float fresnel = pow(1.0 - max(dot(viewDir, norm), 0.0), 3.0);
        vec3 rim = uTipColor * fresnel * (0.25 + h * 0.7);

        // Water caustics rippling across surface
        float caustics = sin(vWorldPos.x * 2.8 + uTime * 2.2) *
                         sin(vWorldPos.z * 2.8 - uTime * 1.6) * 0.5 + 0.5;
        caustics = pow(caustics, 3.0) * 0.28 * (0.4 + h * 0.6) * canopyAtten;

        // 5. Spore Emission & Nocturnal Chlorophyll Fluorescence
        vec3 sporeGlow = uTipColor * uSporeEmit * 0.6 * (0.5 + 0.5 * sin(uTime * 3.0 + h * 6.28));

        // Final Composite
        vec3 ambient = uAmbientColor * col;
        vec3 finalColor = ambient + col * diffuse + sss + rim + uLightColor * spec + vec3(caustics * 0.5) + sporeGlow;

        gl_FragColor = vec4(finalColor, 1.0);
      }
    `,
  });
}



/**
 * Build a depth-pass material that mirrors the visible botanical stem's vertex
 * deformation. Uniform objects are shared with the colour material so growth,
 * senescence, water current and sway remain phase-coherent in the shadow pass.
 */
export function createPlantShadowDepthMaterial(
  source: THREE.ShaderMaterial
): THREE.MeshDepthMaterial {
  const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  depth.customProgramCacheKey = () => 'aquarium-plant-shadow-depth-v1';
  depth.onBeforeCompile = (shader) => {
    const uniformNames = [
      'uTime',
      'uHeightRange',
      'uSwayStrength',
      'uGrowthScale',
      'uWiltAmount',
      'uWaterFlow',
      'uWaterTurbulence',
      'uRootOrigin',
    ] as const;
    for (const name of uniformNames) {
      shader.uniforms[name] = source.uniforms[name];
    }

    shader.vertexShader = shader.vertexShader.replace(
      '#include <common>',
      `#include <common>
      uniform float uTime;
      uniform vec2 uHeightRange;
      uniform float uSwayStrength;
      uniform float uGrowthScale;
      uniform float uWiltAmount;
      uniform vec3 uWaterFlow;
      uniform float uWaterTurbulence;
      uniform vec3 uRootOrigin;
      `
    );

    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      float plantTotalH = max(0.001, uHeightRange.y - uHeightRange.x);
      float plantH = clamp((position.y - uHeightRange.x) / plantTotalH, 0.0, 1.0);
      float plantGrowthT = clamp(uGrowthScale, 0.03, 1.05);
      float plantScaleY = plantGrowthT;
      float plantScaleXZ = plantGrowthT * (1.12 - 0.12 * clamp(plantGrowthT, 0.0, 1.0));
      float plantSubsurface = step(position.y, uHeightRange.x);
      float plantEffectiveScaleY = mix(plantScaleY, max(0.75, plantScaleY), plantSubsurface);
      transformed.y = uHeightRange.x + (transformed.y - uHeightRange.x) * plantEffectiveScaleY;
      transformed.x = uRootOrigin.x + (transformed.x - uRootOrigin.x) * plantScaleXZ;
      transformed.z = uRootOrigin.z + (transformed.z - uRootOrigin.z) * plantScaleXZ;

      float plantWiltSag = pow(plantH, 2.2) * uWiltAmount * 1.4 * plantScaleY;
      transformed.y -= plantWiltSag;
      transformed.x += sin(transformed.z * 1.5 + 0.8) * pow(plantH, 2.0) * uWiltAmount * 0.6 * plantScaleXZ;
      transformed.y = max(uRootOrigin.y - 0.24, transformed.y);

      vec4 plantShadowWorld = modelMatrix * vec4(transformed, 1.0);
      float plantSwayAmt = plantH * plantH * uSwayStrength * plantGrowthT;
      float plantSwayX = sin(uTime * 1.4 + plantShadowWorld.y * 0.35 + plantShadowWorld.z * 0.2)
        * (1.0 + uWaterTurbulence * 2.0) * plantSwayAmt;
      float plantSwayZ = cos(uTime * 1.1 + plantShadowWorld.y * 0.3 + plantShadowWorld.x * 0.2)
        * (1.0 + uWaterTurbulence * 2.0) * (plantSwayAmt * 0.7);
      vec3 plantFlowDisplacement = uWaterFlow * (plantH * plantH * 2.5 * plantGrowthT);
      plantShadowWorld.x += plantSwayX + plantFlowDisplacement.x;
      plantShadowWorld.y += plantFlowDisplacement.y * 0.3;
      plantShadowWorld.z += plantSwayZ + plantFlowDisplacement.z;
      // Botanical meshes are authored in aquarium world coordinates beneath
      // identity scene groups, so the world-space displacement is also local.
      transformed += vec3(
        plantSwayX + plantFlowDisplacement.x,
        plantFlowDisplacement.y * 0.3,
        plantSwayZ + plantFlowDisplacement.z
      );
      `
    );
  };
  return depth;
}
