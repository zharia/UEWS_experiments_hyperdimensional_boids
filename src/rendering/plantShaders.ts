/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import * as THREE from 'three';
import { GLSL_SMOOTH_MATH, GLSL_CEL_SHADING } from './smoothMath';
import { getNeutralColumnTexture } from './sandTexture';
import {
  MAX_FLORA_COLLIDERS,
  createEmptyFloraColliderUniforms,
} from './analyticColliders';
import { PLANT_ROD_NODE_COUNT } from '../core/physics/FloraRodSolver';

export function createEmptyFloraRodUniforms(): THREE.Vector3[] {
  return Array.from({ length: PLANT_ROD_NODE_COUNT }, () => new THREE.Vector3(0, 0, 0));
}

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
      uColliderSpheres: { value: createEmptyFloraColliderUniforms() },
      uColliderCount: { value: 0 },
      uRodOffsets: { value: createEmptyFloraRodUniforms() },
      uRodEnabled: { value: 0.0 },
      uStartleCurl: { value: 0.0 },
      uBioWavePos: { value: 1.4 },
      uBioWaveStrength: { value: 0.0 },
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
      uniform vec4 uColliderSpheres[${MAX_FLORA_COLLIDERS}];
      uniform int uColliderCount;
      uniform vec3 uRodOffsets[${PLANT_ROD_NODE_COUNT}];
      uniform float uRodEnabled;
      uniform float uStartleCurl;

      vec3 samplePlantRodOffset(float h) {
        float f = clamp(h, 0.0, 1.0) * 4.0;
        if (f <= 1.0) return mix(uRodOffsets[0], uRodOffsets[1], f);
        if (f <= 2.0) return mix(uRodOffsets[1], uRodOffsets[2], f - 1.0);
        if (f <= 3.0) return mix(uRodOffsets[2], uRodOffsets[3], f - 2.0);
        return mix(uRodOffsets[3], uRodOffsets[4], f - 3.0);
      }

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

        // Startle-curl: gently pull crown inward and slightly downward on shock/disturbance
        if (uStartleCurl > 0.001) {
          float curlW = h * h * clamp(uStartleCurl, 0.0, 1.0);
          localPos.x = mix(localPos.x, uRootOrigin.x, curlW * 0.24);
          localPos.z = mix(localPos.z, uRootOrigin.z, curlW * 0.24);
          localPos.y -= curlW * 0.28 * scaleY;
        }

        // Base world position
        vec4 worldPos = modelMatrix * vec4(localPos, 1.0);

        // Hydrodynamic water current sway coupled to authoritative environmental field
        float swayAmt = h * h * uSwayStrength * growthT;
        float swayX = sin(uTime * 1.4 + worldPos.y * 0.35 + worldPos.z * 0.2) * (1.0 + uWaterTurbulence * 2.0) * swayAmt;
        float swayZ = cos(uTime * 1.1 + worldPos.y * 0.3 + worldPos.x * 0.2) * (1.0 + uWaterTurbulence * 2.0) * (swayAmt * 0.7);

        // Direct displacement from authoritative laminar current vector or Verlet/PBD rod solver
        vec3 flowDisplacement = uWaterFlow * (h * h * 2.5 * growthT);
        if (uRodEnabled > 0.5) {
          vec3 rodDisp = samplePlantRodOffset(h);
          worldPos.x += rodDisp.x + swayX * 0.16;
          worldPos.y += rodDisp.y;
          worldPos.z += rodDisp.z + swayZ * 0.16;
        } else {
          worldPos.x += swayX + flowDisplacement.x;
          worldPos.y += flowDisplacement.y * 0.3;
          worldPos.z += swayZ + flowDisplacement.z;
        }

        // Analytic sphere-collider parting: holdfasts (h = 0) stay pinned, blades part laterally
        float partWeight = h * h * growthT * (uRodEnabled > 0.5 ? 0.55 : 1.0);
        if (uColliderCount > 0 && partWeight > 0.0001) {
          vec3 partOffset = vec3(0.0);
          for (int ci = 0; ci < ${MAX_FLORA_COLLIDERS}; ci++) {
            if (ci >= uColliderCount) break;
            vec4 col = uColliderSpheres[ci];
            vec3 delta = worldPos.xyz - col.xyz;
            float dist = max(0.001, length(delta));
            float outerR = max(0.01, col.w * 1.85);
            float innerR = col.w * 0.35;
            float influence = smoothstep(outerR, innerR, dist) * partWeight;
            vec3 dir = delta / dist;
            dir.y *= 0.35;
            partOffset += dir * (influence * 0.55);
          }
          float partLen = length(partOffset);
          if (partLen > 1.25) {
            partOffset *= 1.25 / partLen;
          }
          worldPos.xyz += partOffset;
        }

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
      uniform float uBioWavePos;
      uniform float uBioWaveStrength;
      uniform sampler2D uColumnFieldTex;
      uniform vec4 uTankBoundsXZ;

      ${GLSL_SMOOTH_MATH}
      ${GLSL_CEL_SHADING}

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
        float cellCenter = 0.65;
        float cellHx = 0.65;
        float cellHy = 0.65;
        if (cellFade > 0.001) {
          cellCenter = voronoiPlantDome(cellUv);
          cellHx = voronoiPlantDome(cellUv + vec2(0.05, 0.0));
          cellHy = voronoiPlantDome(cellUv + vec2(0.0, 0.05));
        }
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
        float stemCel = mix(NdotL, celDiffuse3(NdotL), 0.62);
        vec3 diffuse = uLightColor * stemCel * 0.80 * canopyAtten;

        // Micro-roughness-driven wet cuticle specular highlight (soft stylized band)
        vec3 halfVec = normalize(uLightDir + viewDir);
        float specPow = mix(42.0, 12.0, clamp(uRoughness, 0.0, 1.0));
        float specMask = (0.45 + 0.55 * nVascular) * (1.0 - uChlorosis * 0.65);
        float specRaw = pow(max(0.0, dot(norm, halfVec)), specPow);
        float spec = mix(specRaw, smoothstep(0.18, 0.34, specRaw), 0.45) * 0.22 * specMask * canopyAtten;

        // Subsurface translucency (backlight transmission through chlorophyll/coral tissue)
        float backLight = max(dot(-norm, uLightDir), 0.0);
        float translucency = pow(backLight, 2.2) * (0.10 + h * 0.42) * (1.0 - uChlorosis * 0.5) * canopyAtten;
        vec3 sss = uTipColor * translucency * 0.72;

        // Restrained translucent Fresnel rim glow
        float stemNdotV = max(dot(viewDir, norm), 0.0);
        float fresnel = pow(1.0 - stemNdotV, 3.0);
        vec3 rim = uTipColor * fresnel * (0.14 + h * 0.36);

        // Water caustics rippling across surface (subtle so stems read crisply)
        float caustics = sin(vWorldPos.x * 2.8 + uTime * 2.2) *
                         sin(vWorldPos.z * 2.8 - uTime * 1.6) * 0.5 + 0.5;
        caustics = pow(caustics, 3.0) * 0.18 * (0.4 + h * 0.6) * canopyAtten;

        // 5. Spore Emission, Traveling Bioluminescent Cascade & Nocturnal Fluorescence
        vec3 sporeGlow = uTipColor * uSporeEmit * 0.52 * (0.5 + 0.5 * sin(uTime * 3.0 + h * 6.28));
        float waveBand = exp(-pow((h - uBioWavePos) * 4.2, 2.0)) * uBioWaveStrength;
        vec3 cascadeGlow = mix(uTipColor, vec3(0.72, 0.96, 1.0), 0.35) * waveBand * 1.05;

        // Final Composite + subtle cool-teal grazing ink contour separating overlapping stems
        vec3 ambient = (uAmbientColor + vec3(0.015, 0.04, 0.055)) * col;
        vec3 finalColor = ambient + col * diffuse + sss + rim + uLightColor * spec + vec3(caustics * 0.45) + sporeGlow + cascadeGlow;
        finalColor = applyCelContour(finalColor, stemNdotV, 0.28, 0.08, 0.44, vec3(0.01, 0.03, 0.045));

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
      'uColliderSpheres',
      'uColliderCount',
      'uRodOffsets',
      'uRodEnabled',
      'uStartleCurl',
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
      uniform vec4 uColliderSpheres[${MAX_FLORA_COLLIDERS}];
      uniform int uColliderCount;
      uniform vec3 uRodOffsets[${PLANT_ROD_NODE_COUNT}];
      uniform float uRodEnabled;
      uniform float uStartleCurl;

      vec3 samplePlantShadowRodOffset(float h) {
        float f = clamp(h, 0.0, 1.0) * 4.0;
        if (f <= 1.0) return mix(uRodOffsets[0], uRodOffsets[1], f);
        if (f <= 2.0) return mix(uRodOffsets[1], uRodOffsets[2], f - 1.0);
        if (f <= 3.0) return mix(uRodOffsets[2], uRodOffsets[3], f - 2.0);
        return mix(uRodOffsets[3], uRodOffsets[4], f - 3.0);
      }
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
      if (uStartleCurl > 0.001) {
        float plantCurlW = plantH * plantH * clamp(uStartleCurl, 0.0, 1.0);
        transformed.x = mix(transformed.x, uRootOrigin.x, plantCurlW * 0.24);
        transformed.z = mix(transformed.z, uRootOrigin.z, plantCurlW * 0.24);
        transformed.y -= plantCurlW * 0.28 * plantScaleY;
      }

      vec4 plantShadowWorld = modelMatrix * vec4(transformed, 1.0);
      float plantSwayAmt = plantH * plantH * uSwayStrength * plantGrowthT;
      float plantSwayX = sin(uTime * 1.4 + plantShadowWorld.y * 0.35 + plantShadowWorld.z * 0.2)
        * (1.0 + uWaterTurbulence * 2.0) * plantSwayAmt;
      float plantSwayZ = cos(uTime * 1.1 + plantShadowWorld.y * 0.3 + plantShadowWorld.x * 0.2)
        * (1.0 + uWaterTurbulence * 2.0) * (plantSwayAmt * 0.7);
      vec3 plantFlowDisplacement = uWaterFlow * (plantH * plantH * 2.5 * plantGrowthT);
      vec3 plantMotionOffset = uRodEnabled > 0.5
        ? samplePlantShadowRodOffset(plantH) + vec3(plantSwayX * 0.16, 0.0, plantSwayZ * 0.16)
        : vec3(
            plantSwayX + plantFlowDisplacement.x,
            plantFlowDisplacement.y * 0.3,
            plantSwayZ + plantFlowDisplacement.z
          );
      plantShadowWorld.xyz += plantMotionOffset;
      vec3 plantPartOffset = vec3(0.0);
      float plantPartWeight = plantH * plantH * plantGrowthT * (uRodEnabled > 0.5 ? 0.55 : 1.0);
      if (uColliderCount > 0 && plantPartWeight > 0.0001) {
        for (int ci = 0; ci < ${MAX_FLORA_COLLIDERS}; ci++) {
          if (ci >= uColliderCount) break;
          vec4 col = uColliderSpheres[ci];
          vec3 delta = plantShadowWorld.xyz - col.xyz;
          float dist = max(0.001, length(delta));
          float outerR = max(0.01, col.w * 1.85);
          float innerR = col.w * 0.35;
          float influence = smoothstep(outerR, innerR, dist) * plantPartWeight;
          vec3 dir = delta / dist;
          dir.y *= 0.35;
          plantPartOffset += dir * (influence * 0.55);
        }
        float partLen = length(plantPartOffset);
        if (partLen > 1.25) {
          plantPartOffset *= 1.25 / partLen;
        }
      }
      // Botanical meshes are authored in aquarium world coordinates beneath
      // identity scene groups, so the world-space displacement is also local.
      transformed += plantMotionOffset + plantPartOffset;
      `
    );
  };
  return depth;
}
