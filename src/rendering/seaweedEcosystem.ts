/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { computeWPresence } from '../biome/BiomeField4D';
import { LandscapeProjection } from '../landscape/LandscapeProjection';
import { BoidSimulation4D } from '../simulation/boids4D';
import { InspectedOrganism } from '../types';
import { BenthicCausticUniforms } from './sandTexture';
import {
  createFloraMicroTextures,
  ProceduralSurfaceMapSet,
} from './surfaceMaps';
import {
  createGrassSplatCloud,
  createMossSplatCloud,
  TurfSplatCloud,
  TurfSplatDescriptor,
} from './turfSplats';
import { GLSL_CEL_SHADING } from './smoothMath';

export type SeaweedGrowthForm =
  | 'bull_kelp'
  | 'sea_lettuce'
  | 'bladderwrack'
  | 'feather_caulerpa'
  | 'ribbon_eelgrass'
  | 'crimson_dulse'
  | 'sea_moss';

export interface SeaweedClumpSpec {
  id: string;
  commonName: string;
  scientificName: string;
  growthForm: SeaweedGrowthForm;
  morphologyLabel: string;
  substrate: string;
  anchorX: number;
  anchorZ: number;
  preferredW: number;
  wBandwidth: number;
  minPresence: number;
  canopyHeight: number;
  footprintRadius: number;
  bladeCount: number;
  buoyancyBladders: boolean;
  swayAmp: number;
  waveFreq: number;
  bioluminescence: number;
  baseColorHex: string;
  bladeColorHex: string;
  tipColorHex: string;
  seed: number;
}

export interface SeaweedClumpState {
  spec: SeaweedClumpSpec;
  group: THREE.Group;
  worldX: number;
  worldY: number;
  worldZ: number;
  targetWorldX: number;
  targetWorldY: number;
  targetWorldZ: number;
  baseQuat: THREE.Quaternion;
  targetBaseQuat: THREE.Quaternion;
  presence: number;
  scaleY: number;
  chlorophyllHealth: number;
  flowUniform: { value: THREE.Vector3 };
  bioGlowUniform: { value: number };
}

export interface SeaweedExclusionZone {
  x: number;
  z: number;
  radius: number;
}

function seededRand(seed: number): number {
  const s = Math.sin(seed * 12.9898 + 78.233) * 43758.5453123;
  return s - Math.floor(s);
}

/**
 * Attaches shared GPU hydrodynamic wave sway (with strictly grounded holdfast base),
 * benthic water caustics, overhead bloom attenuation, and subtle nocturnal tip glow
 * driven by per-vertex attributes (`aSeaweedParams`, `aSeaweedBio`) so all 20 clumps
 * share a single compiled WebGL shader program per material role.
 */
function bindSharedSeaweedShader(
  mat: THREE.MeshStandardMaterial,
  benthicUniforms: BenthicCausticUniforms,
  sharedFlowUniform: { value: THREE.Vector3 },
  sharedNightGlowUniform: { value: number },
  variant: 'stipe' | 'blade' | 'grass'
): void {
  const isStipe = variant === 'stipe';
  const isGrass = variant === 'grass';
  mat.customProgramCacheKey = () =>
    isStipe ? 'seaweed-stipe-micro-v5' : isGrass ? 'seaweed-grass-micro-v6' : 'seaweed-blade-micro-v5';
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = benthicUniforms.uTime;
    shader.uniforms.uCausticStrength = benthicUniforms.uCausticStrength;
    shader.uniforms.uTurbidity = benthicUniforms.uTurbidity;
    shader.uniforms.uClarity = benthicUniforms.uClarity;
    shader.uniforms.uBiomeRockTint = benthicUniforms.uBiomeRockTint!;
    shader.uniforms.uBiomeCausticTint = benthicUniforms.uBiomeCausticTint!;
    shader.uniforms.uColumnFieldTex = benthicUniforms.uColumnFieldTex!;
    shader.uniforms.uTankBoundsXZ = benthicUniforms.uTankBoundsXZ!;
    shader.uniforms.uFlowVec = sharedFlowUniform;
    shader.uniforms.uNightGlow = sharedNightGlowUniform;
    shader.uniforms.uIsStipe = { value: isStipe ? 1.0 : 0.0 };
    shader.uniforms.uIsGrass = { value: isGrass ? 1.0 : 0.0 };

    shader.vertexShader = `
      attribute vec4 aSeaweedParams;
      attribute float aSeaweedBio;
      uniform float uTime;
      uniform vec3 uFlowVec;
      uniform float uNightGlow;
      varying vec3 vWorldPosSeaweed;
      varying vec3 vSwWorldNorm;
      varying vec2 vUvSeaweed;
      varying float vHeightNormSeaweed;
      varying float vBioGlowSeaweed;
      ${shader.vertexShader}
    `.replace(
      '#include <begin_vertex>',
      `
      #include <begin_vertex>
      vUvSeaweed = uv;
      float swCanopyH = max(0.4, aSeaweedParams.x);
      float swSwayAmp = aSeaweedParams.y;
      float swWaveFreq = aSeaweedParams.z;
      float swPhase = aSeaweedParams.w;
      #ifdef USE_INSTANCING
        swPhase += dot(instanceMatrix[3].xz, vec2(1.73, 2.41));
      #endif

      float hNormSw = clamp(transformed.y / swCanopyH, 0.0, 1.0);
      vHeightNormSeaweed = hNormSw;
      float bendW = pow(hNormSw, 1.55);
      // Keep subsurface holdfasts (y <= 0.02) strictly locked into terrain
      float groundLock = step(0.02, transformed.y);
      bendW *= groundLock;

      float wave1 = sin(uTime * swWaveFreq + transformed.y * 1.65 + swPhase + transformed.x * 1.4);
      float wave2 = cos(uTime * (swWaveFreq * 0.78) + transformed.y * 1.25 - swPhase * 0.6 + transformed.z * 1.6);
      float flutterAmp = swWaveFreq < 1.6 ? 0.08 : 0.25;
      float flutter = sin(uTime * (swWaveFreq * 2.1) + transformed.y * 4.2 + transformed.x * 3.0) * flutterAmp;

      transformed.x += (wave1 + flutter) * swSwayAmp * bendW + uFlowVec.x * bendW * 0.45;
      transformed.z += wave2 * (swWaveFreq > 0.0 ? (swSwayAmp * 0.72) : 0.0) * bendW + uFlowVec.z * bendW * 0.45;
      transformed.y -= min(0.18 * swCanopyH, abs(wave1) * swSwayAmp * 0.14 * bendW);

      #ifdef USE_INSTANCING
        float swScalePresence = clamp(length(modelMatrix[1].xyz) * length(instanceMatrix[1].xyz) * 1.05, 0.40, 1.0);
      #else
        float swScalePresence = clamp(length(modelMatrix[1].xyz) * 1.05, 0.40, 1.0);
      #endif
      float swPulse = 0.86 + 0.14 * sin(uTime * 1.35 + swPhase * 0.89);
      vBioGlowSeaweed = aSeaweedBio * (0.16 + 0.84 * uNightGlow) * swScalePresence * swPulse;
      `
    ).replace(
      '#include <worldpos_vertex>',
      `
      #include <worldpos_vertex>
      #ifdef USE_INSTANCING
        vWorldPosSeaweed = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;
        vSwWorldNorm = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * objectNormal);
      #else
        vWorldPosSeaweed = (modelMatrix * vec4(transformed, 1.0)).xyz;
        vSwWorldNorm = normalize(mat3(modelMatrix) * objectNormal);
      #endif
      `
    );

    shader.fragmentShader = `
      varying vec3 vWorldPosSeaweed;
      varying vec3 vSwWorldNorm;
      varying vec2 vUvSeaweed;
      varying float vHeightNormSeaweed;
      varying float vBioGlowSeaweed;
      uniform float uTime;
      uniform float uCausticStrength;
      uniform float uTurbidity;
      uniform float uClarity;
      uniform float uIsStipe;
      uniform float uIsGrass;
      uniform vec3 uBiomeRockTint;
      uniform vec3 uBiomeCausticTint;
      uniform sampler2D uColumnFieldTex;
      uniform vec4 uTankBoundsXZ;

      float hashSw(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
      }

      float smoothNoiseSw(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        float a = hashSw(i);
        float b = hashSw(i + vec2(1.0, 0.0));
        float c = hashSw(i + vec2(0.0, 1.0));
        float d = hashSw(i + vec2(1.0, 1.0));
        return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
      }

      float causticRibbonsSw(vec2 p, float t) {
        vec2 uv1 = p * 0.46 + vec2(t * 0.14, t * 0.09);
        vec2 uv2 = p * 0.54 - vec2(t * 0.11, -t * 0.16);
        float n1 = smoothNoiseSw(uv1);
        float n2 = smoothNoiseSw(uv2);
        return pow(abs(sin(n1 * 6.28 + n2 * 6.28)), 3.0);
      }

      ${GLSL_CEL_SHADING}
      ${shader.fragmentShader}
    `
      .replace(
        '#include <color_fragment>',
        `
        #include <color_fragment>
        // Static UV-anchored midrib spine, oblique pinnate veins & lamina margin shading
        // (all fine cellular/vascular normal & roughness detail comes cleanly from hardware-mipmapped PBR maps)
        if (uIsStipe > 0.5) {
          float sedMask = smoothstep(0.14, 0.0, vHeightNormSeaweed);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.24, 0.20, 0.15), sedMask * 0.40);
        } else if (uIsGrass > 0.5) {
          float grassMidrib = exp(-pow((vUvSeaweed.x - 0.5) * 5.2, 2.0));
          float grassEdgeShade = smoothstep(0.68, 1.0, abs(vUvSeaweed.x - 0.5) * 2.0);
          diffuseColor.rgb *= (1.0 - grassEdgeShade * 0.26);
          diffuseColor.rgb += diffuseColor.rgb * (grassMidrib * 0.10);
        } else {
          float swMidrib = exp(-pow((vUvSeaweed.x - 0.5) * 6.8, 2.0));
          float veinPhase = (abs(vUvSeaweed.x - 0.5) * 10.0 - vUvSeaweed.y * 8.0) * 3.14159;
          float veinFade = 1.0 - smoothstep(1.2, 2.8, fwidth(veinPhase));
          float swLateralVein = pow(max(0.0, cos(veinPhase)), 8.0) * veinFade;
          float swEdgeShade = smoothstep(0.66, 1.0, abs(vUvSeaweed.x - 0.5) * 2.0);
          diffuseColor.rgb *= (1.0 - swEdgeShade * 0.28);
          diffuseColor.rgb += diffuseColor.rgb * (swMidrib * 0.14 + swLateralVein * 0.09);
        }
        `
      )
      .replace(
        '#include <dithering_fragment>',
      `
      vec2 swColUv = clamp((vWorldPosSeaweed.xz - uTankBoundsXZ.xy) * uTankBoundsXZ.zw, 0.001, 0.999);
      vec4 swColSample = texture2D(uColumnFieldTex, swColUv);
      float swBloomShade = swColSample.r;
      float swSiltShade = swColSample.g;

      vec3 swTint = mix(vec3(1.0), uBiomeRockTint, 0.28);
      gl_FragColor.rgb *= swTint;
      gl_FragColor.rgb *= mix(vec3(1.0), vec3(0.84, 0.94, 0.86), clamp(swBloomShade * 0.45, 0.0, 0.42));

      float cPat = causticRibbonsSw(vWorldPosSeaweed.xz + vWorldPosSeaweed.yy * 0.25, uTime * 0.8);
      float cAtt = (1.0 - uTurbidity * 0.62) * uCausticStrength * uClarity;
      cAtt *= clamp(1.0 - swBloomShade * 0.65 - swSiltShade * 0.40, 0.20, 1.0);
      gl_FragColor.rgb += uBiomeCausticTint * (cPat * cAtt * 0.16 * (0.35 + 0.65 * vHeightNormSeaweed));

      // Subtle translucent rim scatter & nocturnal sheen near upper fronds
      float tipGlow = smoothstep(0.25, 1.0, vHeightNormSeaweed);
      gl_FragColor.rgb += gl_FragColor.rgb * (vBioGlowSeaweed * tipGlow * 0.45);

      vec3 swV = normalize(cameraPosition - vWorldPosSeaweed);
      vec3 swN = normalize(vSwWorldNorm);
      if (!gl_FrontFacing) swN = -swN;
      float swNdotV = max(0.0, dot(swN, swV));
      gl_FragColor.rgb = applyCelLuminance(gl_FragColor.rgb, 3.0, 0.44, 0.14);
      gl_FragColor.rgb = applyCelContour(gl_FragColor.rgb, swNdotV, 0.26, 0.08, 0.34, vec3(0.008, 0.025, 0.032));

      #include <dithering_fragment>
      `
    );
  };
}

/**
 * Returns 32 curated seaweed, macroalgae, sea-grass, and sea-moss clumps across 7 distinct growth forms
 * placed in verified open seabed pockets with zero overlap against rocks, reefs, monuments,
 * anemones, corals, and existing botanical flora.
 */
export function buildSeaweedCatalog(): SeaweedClumpSpec[] {
  return [
    {
      id: 'SEAWEED_BULL_KELP_WEST',
      commonName: 'Giant Western Bull Kelp',
      scientificName: 'Nereocystis luetkeana',
      growthForm: 'bull_kelp',
      morphologyLabel: 'Stipe Forest / Buoyant Pneumatocyst Bladders',
      substrate: 'western_deep_basalt_margin',
      anchorX: -13.0,
      anchorZ: -5.0,
      preferredW: 16,
      wBandwidth: 54,
      minPresence: 0.68,
      canopyHeight: 4.8,
      footprintRadius: 0.46,
      bladeCount: 10,
      buoyancyBladders: true,
      swayAmp: 0.34,
      waveFreq: 1.35,
      bioluminescence: 0.18,
      baseColorHex: '#1b2e14',
      bladeColorHex: '#2f7a32',
      tipColorHex: '#94d84b',
      seed: 101,
    },
    {
      id: 'SEAWEED_BULL_KELP_EAST',
      commonName: 'Eastern Canopy Bull Kelp',
      scientificName: 'Nereocystis luetkeana',
      growthForm: 'bull_kelp',
      morphologyLabel: 'Sinuous Float Stipes / Trailing Oar Blades',
      substrate: 'eastern_deep_sand',
      anchorX: 12.6,
      anchorZ: -5.0,
      preferredW: 36,
      wBandwidth: 52,
      minPresence: 0.66,
      canopyHeight: 4.5,
      footprintRadius: 0.46,
      bladeCount: 9,
      buoyancyBladders: true,
      swayAmp: 0.32,
      waveFreq: 1.28,
      bioluminescence: 0.22,
      baseColorHex: '#163022',
      bladeColorHex: '#1f8a5b',
      tipColorHex: '#6ee7b7',
      seed: 202,
    },
    {
      id: 'SEAWEED_OARWEED_GOLDEN',
      commonName: 'Golden Canopy Oarweed Kelp',
      scientificName: 'Laminaria digitata',
      growthForm: 'bull_kelp',
      morphologyLabel: 'Amber Gas Floats / Broad Glossy Fronds',
      substrate: 'eastern_rear_trench',
      anchorX: 6,
      anchorZ: -5.1,
      preferredW: 24,
      wBandwidth: 50,
      minPresence: 0.62,
      canopyHeight: 3.9,
      footprintRadius: 0.44,
      bladeCount: 8,
      buoyancyBladders: true,
      swayAmp: 0.28,
      waveFreq: 1.42,
      bioluminescence: 0.16,
      baseColorHex: '#33240d',
      bladeColorHex: '#8d6e1f',
      tipColorHex: '#eab308',
      seed: 303,
    },
    {
      id: 'SEAWEED_BULL_KELP_MIDWEST',
      commonName: 'Emerald Pacific Macrocystis',
      scientificName: 'Macrocystis integrifolia',
      growthForm: 'bull_kelp',
      morphologyLabel: 'Clustered Gas-Float Stipes / Olive Ribbons',
      substrate: 'western_rear_sand',
      anchorX: -7.6,
      anchorZ: -5,
      preferredW: 50,
      wBandwidth: 48,
      minPresence: 0.58,
      canopyHeight: 4.1,
      footprintRadius: 0.44,
      bladeCount: 8,
      buoyancyBladders: true,
      swayAmp: 0.30,
      waveFreq: 1.32,
      bioluminescence: 0.24,
      baseColorHex: '#122b1b',
      bladeColorHex: '#15803d',
      tipColorHex: '#a3e635',
      seed: 404,
    },
    {
      id: 'SEAWEED_SEA_LETTUCE_WEST',
      commonName: 'Ruffled Jade Sea Lettuce',
      scientificName: 'Ulva lactuca',
      growthForm: 'sea_lettuce',
      morphologyLabel: 'Translucent Wavy-Margined Emerald Sheets',
      substrate: 'western_shelf_sand',
      anchorX: -13.0,
      anchorZ: 0.2,
      preferredW: 12,
      wBandwidth: 54,
      minPresence: 0.68,
      canopyHeight: 1.35,
      footprintRadius: 0.42,
      bladeCount: 8,
      buoyancyBladders: false,
      swayAmp: 0.16,
      waveFreq: 1.85,
      bioluminescence: 0.14,
      baseColorHex: '#144526',
      bladeColorHex: '#22c55e',
      tipColorHex: '#bef264',
      seed: 505,
    },
    {
      id: 'SEAWEED_SEA_LETTUCE_LAGOON',
      commonName: 'Chartreuse Velvet Sea Lettuce',
      scientificName: 'Ulva fasciata',
      growthForm: 'sea_lettuce',
      morphologyLabel: 'Cupped Translucent Rosette / Lime Frills',
      substrate: 'western_lagoon_sand',
      anchorX: -8.6,
      anchorZ: 2.6,
      preferredW: 20,
      wBandwidth: 52,
      minPresence: 0.66,
      canopyHeight: 1.15,
      footprintRadius: 0.40,
      bladeCount: 8,
      buoyancyBladders: false,
      swayAmp: 0.15,
      waveFreq: 1.95,
      bioluminescence: 0.16,
      baseColorHex: '#18421e',
      bladeColorHex: '#4ade80',
      tipColorHex: '#d9f99d',
      seed: 606,
    },
    {
      id: 'SEAWEED_SEA_LETTUCE_REEF',
      commonName: 'Dark Emerald Ulvaria',
      scientificName: 'Ulvaria obscura',
      growthForm: 'sea_lettuce',
      morphologyLabel: 'Flared Sea-Green Laminar Ribbon Cluster',
      substrate: 'central_west_rubble',
      anchorX: -5.4,
      anchorZ: -0.6,
      preferredW: 42,
      wBandwidth: 48,
      minPresence: 0.60,
      canopyHeight: 1.25,
      footprintRadius: 0.38,
      bladeCount: 7,
      buoyancyBladders: false,
      swayAmp: 0.16,
      waveFreq: 1.75,
      bioluminescence: 0.18,
      baseColorHex: '#0c382e',
      bladeColorHex: '#10b981',
      tipColorHex: '#6ee7b7',
      seed: 707,
    },
    {
      id: 'SEAWEED_SEA_LETTUCE_EAST',
      commonName: 'Sunlit Rim Ulva Cluster',
      scientificName: 'Ulva rigida',
      growthForm: 'sea_lettuce',
      morphologyLabel: 'Broad Crisp Undulating Fronds',
      substrate: 'eastern_shelf_sand',
      anchorX: 12.6,
      anchorZ: 0.6,
      preferredW: 30,
      wBandwidth: 52,
      minPresence: 0.64,
      canopyHeight: 1.30,
      footprintRadius: 0.40,
      bladeCount: 8,
      buoyancyBladders: false,
      swayAmp: 0.16,
      waveFreq: 1.80,
      bioluminescence: 0.15,
      baseColorHex: '#17401c',
      bladeColorHex: '#2ebb57',
      tipColorHex: '#a3e635',
      seed: 808,
    },
    {
      id: 'SEAWEED_BLADDERWRACK_TRENCH',
      commonName: 'Forked Olive Bladderwrack',
      scientificName: 'Fucus vesiculosus',
      growthForm: 'bladderwrack',
      morphologyLabel: 'Dichotomous Midribs / Paired Air Vesicles',
      substrate: 'central_trench_wall',
      anchorX: -3.6,
      anchorZ: -5.2,
      preferredW: 28,
      wBandwidth: 50,
      minPresence: 0.62,
      canopyHeight: 2.05,
      footprintRadius: 0.42,
      bladeCount: 10,
      buoyancyBladders: true,
      swayAmp: 0.22,
      waveFreq: 1.55,
      bioluminescence: 0.14,
      baseColorHex: '#2b2410',
      bladeColorHex: '#6c681c',
      tipColorHex: '#cbd543',
      seed: 909,
    },
    {
      id: 'SEAWEED_BLADDERWRACK_SHELF',
      commonName: 'Knotted Bronze Rockweed',
      scientificName: 'Ascophyllum nodosum',
      growthForm: 'bladderwrack',
      morphologyLabel: 'Amber-Olive Strap Fronds / Buoyant Pods',
      substrate: 'western_shelf_rubble',
      anchorX: -8.2,
      anchorZ: 0.2,
      preferredW: 44,
      wBandwidth: 48,
      minPresence: 0.58,
      canopyHeight: 1.85,
      footprintRadius: 0.38,
      bladeCount: 9,
      buoyancyBladders: true,
      swayAmp: 0.20,
      waveFreq: 1.62,
      bioluminescence: 0.20,
      baseColorHex: '#382510',
      bladeColorHex: '#9a7022',
      tipColorHex: '#facc15',
      seed: 1010,
    },
    {
      id: 'SEAWEED_BLADDERWRACK_EAST',
      commonName: 'Serrated Golden Wrack',
      scientificName: 'Fucus serratus',
      growthForm: 'bladderwrack',
      morphologyLabel: 'Forked Olive-Gold Blades / Vesicle Clusters',
      substrate: 'eastern_shelf_rubble',
      anchorX: 12.6,
      anchorZ: -1.4,
      preferredW: 60,
      wBandwidth: 46,
      minPresence: 0.54,
      canopyHeight: 1.95,
      footprintRadius: 0.40,
      bladeCount: 10,
      buoyancyBladders: true,
      swayAmp: 0.22,
      waveFreq: 1.50,
      bioluminescence: 0.22,
      baseColorHex: '#2b230f',
      bladeColorHex: '#847420',
      tipColorHex: '#bef264',
      seed: 1111,
    },
    {
      id: 'SEAWEED_CAULERPA_WEST',
      commonName: 'Emerald Feather Caulerpa',
      scientificName: 'Caulerpa sertularioides',
      growthForm: 'feather_caulerpa',
      morphologyLabel: 'Creeping Stolon Runner / Pinnate Fern Plumes',
      substrate: 'western_shelf_sand',
      anchorX: -11.2,
      anchorZ: -0.9,
      preferredW: 18,
      wBandwidth: 52,
      minPresence: 0.64,
      canopyHeight: 1.55,
      footprintRadius: 0.38,
      bladeCount: 8,
      buoyancyBladders: false,
      swayAmp: 0.18,
      waveFreq: 1.72,
      bioluminescence: 0.20,
      baseColorHex: '#0d331d',
      bladeColorHex: '#16a34a',
      tipColorHex: '#86efac',
      seed: 1212,
    },
    {
      id: 'SEAWEED_CAULERPA_EAST',
      commonName: 'Fine Maidenhair Bryopsis',
      scientificName: 'Bryopsis plumosa',
      growthForm: 'feather_caulerpa',
      morphologyLabel: 'Delicate Plumed Pinnate Fronds',
      substrate: 'eastern_reef_flank',
      anchorX: 11.0,
      anchorZ: -1.8,
      preferredW: 68,
      wBandwidth: 42,
      minPresence: 0.48,
      canopyHeight: 1.65,
      footprintRadius: 0.38,
      bladeCount: 8,
      buoyancyBladders: false,
      swayAmp: 0.20,
      waveFreq: 1.85,
      bioluminescence: 0.45,
      baseColorHex: '#092e29',
      bladeColorHex: '#0d9488',
      tipColorHex: '#5eead4',
      seed: 1313,
    },
    {
      id: 'SEAWEED_CAULERPA_TRENCH',
      commonName: 'Abyssal Turquoise Feather Weed',
      scientificName: 'Caulerpa taxifolia',
      growthForm: 'feather_caulerpa',
      morphologyLabel: 'Bioluminescent Pinnate Rachis / Teal Pinnae',
      substrate: 'trench_rear_margin',
      anchorX: 3.8,
      anchorZ: -5.0,
      preferredW: 78,
      wBandwidth: 38,
      minPresence: 0.36,
      canopyHeight: 1.80,
      footprintRadius: 0.40,
      bladeCount: 8,
      buoyancyBladders: false,
      swayAmp: 0.21,
      waveFreq: 1.65,
      bioluminescence: 0.72,
      baseColorHex: '#082738',
      bladeColorHex: '#06b6d4',
      tipColorHex: '#67e8f9',
      seed: 1414,
    },
    {
      id: 'SEAWEED_EELGRASS_SW',
      commonName: 'Lush Ribbon Turtle Grass',
      scientificName: 'Thalassia testudinum',
      growthForm: 'ribbon_eelgrass',
      morphologyLabel: 'Dense Arching Grass Tuft / Synchronous Sway',
      substrate: 'southwest_lagoon_sand',
      anchorX: -13.0,
      anchorZ: 2.6,
      preferredW: 8,
      wBandwidth: 56,
      minPresence: 0.72,
      canopyHeight: 1.90,
      footprintRadius: 0.42,
      bladeCount: 16,
      buoyancyBladders: false,
      swayAmp: 0.22,
      waveFreq: 1.60,
      bioluminescence: 0.12,
      baseColorHex: '#153618',
      bladeColorHex: '#259e48',
      tipColorHex: '#a3e635',
      seed: 1515,
    },
    {
      id: 'SEAWEED_EELGRASS_CENTRAL',
      commonName: 'Corkscrew Vallisneria Meadow',
      scientificName: 'Vallisneria spiralis',
      growthForm: 'ribbon_eelgrass',
      morphologyLabel: 'Spiraling Ribbon Blades / Meadow Cluster',
      substrate: 'central_west_sand',
      anchorX: -4.2,
      anchorZ: 1.8,
      preferredW: 26,
      wBandwidth: 54,
      minPresence: 0.68,
      canopyHeight: 1.45,
      footprintRadius: 0.38,
      bladeCount: 15,
      buoyancyBladders: false,
      swayAmp: 0.19,
      waveFreq: 1.70,
      bioluminescence: 0.15,
      baseColorHex: '#123820',
      bladeColorHex: '#22c55e',
      tipColorHex: '#bbf7d0',
      seed: 1616,
    },
    {
      id: 'SEAWEED_EELGRASS_FORE',
      commonName: 'Foreground Slender Eelgrass',
      scientificName: 'Zostera marina',
      growthForm: 'ribbon_eelgrass',
      morphologyLabel: 'Compact Tapered Meadow Blades',
      substrate: 'foreground_central_sand',
      anchorX: -2.2,
      anchorZ: 4.6,
      preferredW: 40,
      wBandwidth: 54,
      minPresence: 0.68,
      canopyHeight: 1.05,
      footprintRadius: 0.36,
      bladeCount: 16,
      buoyancyBladders: false,
      swayAmp: 0.14,
      waveFreq: 1.88,
      bioluminescence: 0.12,
      baseColorHex: '#16381c',
      bladeColorHex: '#16a34a',
      tipColorHex: '#86efac',
      seed: 1717,
    },
    {
      id: 'SEAWEED_EELGRASS_REAR',
      commonName: 'Deep Basin Tape Grass',
      scientificName: 'Zostera marina',
      growthForm: 'ribbon_eelgrass',
      morphologyLabel: 'Tall Silky Meadow Ribbons',
      substrate: 'central_trench_sand',
      anchorX: -0.8,
      anchorZ: -5.2,
      preferredW: 56,
      wBandwidth: 50,
      minPresence: 0.56,
      canopyHeight: 2.35,
      footprintRadius: 0.42,
      bladeCount: 16,
      buoyancyBladders: false,
      swayAmp: 0.24,
      waveFreq: 1.48,
      bioluminescence: 0.28,
      baseColorHex: '#0e3326',
      bladeColorHex: '#14b8a6',
      tipColorHex: '#99f6e4',
      seed: 1818,
    },
    {
      id: 'SEAWEED_DULSE_CRIMSON',
      commonName: 'Crimson Palmate Dulse',
      scientificName: 'Palmaria palmata',
      growthForm: 'crimson_dulse',
      morphologyLabel: 'Broad Forked Burgundy-Ruby Macroalgae Fronds',
      substrate: 'eastern_reef_sand',
      anchorX: 9.4,
      anchorZ: -2.4,
      preferredW: 22,
      wBandwidth: 52,
      minPresence: 0.64,
      canopyHeight: 1.48,
      footprintRadius: 0.38,
      bladeCount: 7,
      buoyancyBladders: false,
      swayAmp: 0.16,
      waveFreq: 1.65,
      bioluminescence: 0.20,
      baseColorHex: '#3f0e1c',
      bladeColorHex: '#be123c',
      tipColorHex: '#fb7185',
      seed: 1919,
    },
    {
      id: 'SEAWEED_DULSE_IRIDESCENT',
      commonName: 'Iridescent Twilight Nori',
      scientificName: 'Pyropia umbilicalis',
      growthForm: 'crimson_dulse',
      morphologyLabel: 'Curled Plum-Violet Blades / Neon Magenta Margins',
      substrate: 'eastern_rear_shelf',
      anchorX: 9.0,
      anchorZ: -5.0,
      preferredW: 84,
      wBandwidth: 38,
      minPresence: 0.34,
      canopyHeight: 1.75,
      footprintRadius: 0.40,
      bladeCount: 8,
      buoyancyBladders: false,
      swayAmp: 0.18,
      waveFreq: 1.58,
      bioluminescence: 0.78,
      baseColorHex: '#2e0b36',
      bladeColorHex: '#9333ea',
      tipColorHex: '#f472b6',
      seed: 2020,
    },
    // --- Expanded Sea-Grass Meadow Guild (6 Additional Seagrass Clumps) ---
    {
      id: 'SEAWEED_EELGRASS_EAST_FRONT',
      commonName: 'Shoal Meadow Sea-Grass',
      scientificName: 'Halodule wrightii',
      growthForm: 'ribbon_eelgrass',
      morphologyLabel: 'Dense Fine-Bladed Coastal Meadow Cluster',
      substrate: 'southeast_foreground_sand',
      anchorX: 12.0,
      anchorZ: 4.6,
      preferredW: 14,
      wBandwidth: 56,
      minPresence: 0.72,
      canopyHeight: 1.55,
      footprintRadius: 0.40,
      bladeCount: 18,
      buoyancyBladders: false,
      swayAmp: 0.21,
      waveFreq: 1.72,
      bioluminescence: 0.14,
      baseColorHex: '#133818',
      bladeColorHex: '#1ea84c',
      tipColorHex: '#a3e635',
      seed: 2121,
    },
    {
      id: 'SEAWEED_EELGRASS_MIDWEST_LAGOON',
      commonName: 'Sickle Turtle Sea-Grass',
      scientificName: 'Thalassia hemprichii',
      growthForm: 'ribbon_eelgrass',
      morphologyLabel: 'Broad Sweeping Emerald Meadow Blades',
      substrate: 'western_lagoon_flat',
      anchorX: -11.0,
      anchorZ: 1.8,
      preferredW: 32,
      wBandwidth: 54,
      minPresence: 0.70,
      canopyHeight: 1.78,
      footprintRadius: 0.40,
      bladeCount: 17,
      buoyancyBladders: false,
      swayAmp: 0.23,
      waveFreq: 1.58,
      bioluminescence: 0.16,
      baseColorHex: '#143820',
      bladeColorHex: '#16a34a',
      tipColorHex: '#bef264',
      seed: 2222,
    },
    {
      id: 'SEAWEED_EELGRASS_EAST_GARDEN',
      commonName: 'Neptune Posidonia Sea-Grass',
      scientificName: 'Posidonia oceanica',
      growthForm: 'ribbon_eelgrass',
      morphologyLabel: 'Tall Ribbon Meadow / Silky Leaf Sheaths',
      substrate: 'eastern_mid_sand',
      anchorX: 4.2,
      anchorZ: 0.5,
      preferredW: 22,
      wBandwidth: 52,
      minPresence: 0.68,
      canopyHeight: 1.68,
      footprintRadius: 0.38,
      bladeCount: 16,
      buoyancyBladders: false,
      swayAmp: 0.20,
      waveFreq: 1.64,
      bioluminescence: 0.18,
      baseColorHex: '#103524',
      bladeColorHex: '#15803d',
      tipColorHex: '#86efac',
      seed: 2323,
    },
    {
      id: 'SEAWEED_EELGRASS_SOUTH_SAND',
      commonName: 'Dwarf Foreground Sea-Grass',
      scientificName: 'Zostera japonica',
      growthForm: 'ribbon_eelgrass',
      morphologyLabel: 'Low Graceful Lawn / Narrow Jade Blades',
      substrate: 'foreground_west_sand',
      anchorX: -6.0,
      anchorZ: 4.4,
      preferredW: 46,
      wBandwidth: 54,
      minPresence: 0.70,
      canopyHeight: 1.12,
      footprintRadius: 0.38,
      bladeCount: 18,
      buoyancyBladders: false,
      swayAmp: 0.16,
      waveFreq: 1.88,
      bioluminescence: 0.15,
      baseColorHex: '#153a1d',
      bladeColorHex: '#22c55e',
      tipColorHex: '#bbf7d0',
      seed: 2424,
    },
    {
      id: 'SEAWEED_EELGRASS_NE_BASIN',
      commonName: 'Cylindrical Manatee Sea-Grass',
      scientificName: 'Syringodium filiforme',
      growthForm: 'ribbon_eelgrass',
      morphologyLabel: 'Slender Whip-Like Shoots / Teal-Jade Tips',
      substrate: 'northeast_basin_sand',
      anchorX: 11.4,
      anchorZ: -3.5,
      preferredW: 62,
      wBandwidth: 48,
      minPresence: 0.60,
      canopyHeight: 2.05,
      footprintRadius: 0.40,
      bladeCount: 18,
      buoyancyBladders: false,
      swayAmp: 0.25,
      waveFreq: 1.54,
      bioluminescence: 0.32,
      baseColorHex: '#0d3428',
      bladeColorHex: '#0d9488',
      tipColorHex: '#5eead4',
      seed: 2525,
    },
    {
      id: 'SEAWEED_EELGRASS_CENTRAL_NORTH',
      commonName: 'Widgeon Basin Sea-Grass',
      scientificName: 'Ruppia maritima',
      growthForm: 'ribbon_eelgrass',
      morphologyLabel: 'Fine Branching Meadow Ribbon Tuft',
      substrate: 'northern_basin_sand',
      anchorX: -5.6,
      anchorZ: -4.4,
      preferredW: 72,
      wBandwidth: 46,
      minPresence: 0.56,
      canopyHeight: 1.92,
      footprintRadius: 0.38,
      bladeCount: 16,
      buoyancyBladders: false,
      swayAmp: 0.22,
      waveFreq: 1.62,
      bioluminescence: 0.38,
      baseColorHex: '#0c302e',
      bladeColorHex: '#14b8a6',
      tipColorHex: '#99f6e4',
      seed: 2626,
    },
    // --- Dedicated Velvet & Tufted Sea-Moss Guild (6 Sea-Moss Cushions) ---
    {
      id: 'SEAWEED_MOSS_FORE_EAST',
      commonName: 'Velvet Marimo Sea-Moss',
      scientificName: 'Aegagropila linnaei',
      growthForm: 'sea_moss',
      morphologyLabel: 'Spongy Emerald Velvet Cushion / Fine Filaments',
      substrate: 'foreground_east_sand',
      anchorX: 3.2,
      anchorZ: 4.6,
      preferredW: 16,
      wBandwidth: 58,
      minPresence: 0.74,
      canopyHeight: 0.68,
      footprintRadius: 0.36,
      bladeCount: 28,
      buoyancyBladders: false,
      swayAmp: 0.09,
      waveFreq: 2.15,
      bioluminescence: 0.14,
      baseColorHex: '#113018',
      bladeColorHex: '#1f8a3e',
      tipColorHex: '#84cc16',
      seed: 2727,
    },
    {
      id: 'SEAWEED_MOSS_MID_BASIN',
      commonName: 'Velvet Finger Sea-Moss',
      scientificName: 'Codium fragile',
      growthForm: 'sea_moss',
      morphologyLabel: 'Dichotomous Spongy Moss Cushion / Velvet Bristles',
      substrate: 'central_basin_pocket',
      anchorX: 2.6,
      anchorZ: -1.2,
      preferredW: 34,
      wBandwidth: 56,
      minPresence: 0.72,
      canopyHeight: 0.84,
      footprintRadius: 0.36,
      bladeCount: 26,
      buoyancyBladders: false,
      swayAmp: 0.10,
      waveFreq: 1.92,
      bioluminescence: 0.18,
      baseColorHex: '#0f2d19',
      bladeColorHex: '#1e7844',
      tipColorHex: '#65d675',
      seed: 2828,
    },
    {
      id: 'SEAWEED_MOSS_WEST_RIDGE',
      commonName: 'Crimson Irish Sea-Moss',
      scientificName: 'Chondrus crispus',
      growthForm: 'sea_moss',
      morphologyLabel: 'Dense Crisped Ruby-Plum Turf Cushion',
      substrate: 'western_basalt_apron',
      anchorX: -4.0,
      anchorZ: -2.0,
      preferredW: 48,
      wBandwidth: 52,
      minPresence: 0.68,
      canopyHeight: 0.76,
      footprintRadius: 0.36,
      bladeCount: 28,
      buoyancyBladders: false,
      swayAmp: 0.11,
      waveFreq: 2.02,
      bioluminescence: 0.28,
      baseColorHex: '#340d20',
      bladeColorHex: '#9d174d',
      tipColorHex: '#f472b6',
      seed: 2929,
    },
    {
      id: 'SEAWEED_MOSS_NW_CARPET',
      commonName: 'Chartreuse Turf Sea-Moss',
      scientificName: 'Cladophora prolifera',
      growthForm: 'sea_moss',
      morphologyLabel: 'Sunlit Lime-Emerald Tufted Filament Mat',
      substrate: 'southwest_shelf_sand',
      anchorX: -10.2,
      anchorZ: 3.0,
      preferredW: 20,
      wBandwidth: 58,
      minPresence: 0.72,
      canopyHeight: 0.72,
      footprintRadius: 0.36,
      bladeCount: 30,
      buoyancyBladders: false,
      swayAmp: 0.10,
      waveFreq: 2.25,
      bioluminescence: 0.16,
      baseColorHex: '#183611',
      bladeColorHex: '#4d9e2a',
      tipColorHex: '#bef264',
      seed: 3030,
    },
    {
      id: 'SEAWEED_MOSS_NORTH_TRENCH',
      commonName: 'Abyssal Twilight Sea-Moss',
      scientificName: 'Hypnea musciformis',
      growthForm: 'sea_moss',
      morphologyLabel: 'Bioluminescent Cushion Tufts / Cyan-Violet Tips',
      substrate: 'deep_central_trench',
      anchorX: 0.8,
      anchorZ: -5.0,
      preferredW: 80,
      wBandwidth: 44,
      minPresence: 0.48,
      canopyHeight: 0.86,
      footprintRadius: 0.36,
      bladeCount: 28,
      buoyancyBladders: false,
      swayAmp: 0.12,
      waveFreq: 1.88,
      bioluminescence: 0.74,
      baseColorHex: '#131d3a',
      bladeColorHex: '#1d6f8a',
      tipColorHex: '#67e8f9',
      seed: 3131,
    },
    {
      id: 'SEAWEED_MOSS_EAST_SHELF',
      commonName: 'Golden Branching Sea-Moss',
      scientificName: 'Eucheuma cottonii',
      growthForm: 'sea_moss',
      morphologyLabel: 'Crisp Amber-Olive Cartilaginous Moss Tuft',
      substrate: 'eastern_shelf_pocket',
      anchorX: 8.8,
      anchorZ: -3.5,
      preferredW: 58,
      wBandwidth: 50,
      minPresence: 0.62,
      canopyHeight: 0.78,
      footprintRadius: 0.36,
      bladeCount: 26,
      buoyancyBladders: false,
      swayAmp: 0.10,
      waveFreq: 1.96,
      bioluminescence: 0.24,
      baseColorHex: '#2e240e',
      bladeColorHex: '#7d8a22',
      tipColorHex: '#fde047',
      seed: 3232,
    },
  ];
}

interface MeadowTuftPlacement {
  x: number;
  z: number;
  yaw: number;
  scaleXZ: number;
  scaleY: number;
  preferredW: number;
  paletteIdx: number;
  bioStrength: number;
  seed: number;
}

const MEADOW_STATIC_EXCLUSIONS: ReadonlyArray<{ x: number; z: number; r: number }> = [
  { x: -9.5, z: -2.0, r: 1.3 },
  { x: -7.0, z: 1.5, r: 1.0 },
  { x: 7.5, z: -1.5, r: 1.4 },
  { x: 9.8, z: 1.2, r: 1.1 },
  { x: -0.5, z: -2.8, r: 1.4 },
  { x: -6.5, z: 0.5, r: 0.85 },
  { x: 6.2, z: -1.0, r: 0.72 },
  { x: 0.0, z: -1.0, r: 1.45 },
  { x: -8.0, z: -2.5, r: 0.85 },
  { x: 4.8, z: -2.6, r: 1.45 },
  { x: -5.8, z: -4.0, r: 0.95 },
  { x: 0.8, z: 3.4, r: 1.5 },
  { x: -11.4, z: -4.1, r: 0.9 },
  { x: 5.8, z: 3.2, r: 1.55 },
  { x: -8.6, z: 4.2, r: 1.1 },
];

const GRASS_SPLATS_PER_TUFT = 3;
const GRASS_SPLATS_PER_HERO = 3;
const MOSS_SPLATS_PER_CUSHION = 4;
const MOSS_SPLATS_PER_HERO = 5;

/**
 * Procedurally constructs and animates 32 grounded multi-part seaweed, kelp, sea-grass, and sea-moss
 * clumps across 7 distinct growth forms plus an expanded instanced sea-grass & sea-moss seabed carpet
 * layered with creative grass blade-cluster and volumetric velvet moss splats,
 * GPU hydrodynamic wave motion, benthic caustics, 4D Tau presence & Chrono-Lens response,
 * and click-to-inspect biological dossiers.
 */
export class SeaweedEcosystem {
  public readonly group: THREE.Group;
  public readonly clumps: SeaweedClumpState[] = [];
  public meadowGrassMesh!: THREE.InstancedMesh;
  public meadowMossMesh!: THREE.InstancedMesh;
  public grassSplatMesh!: THREE.Mesh;
  public mossSplatMesh!: THREE.Mesh;

  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly materials: THREE.Material[] = [];
  private readonly exclusionZones: SeaweedExclusionZone[] = [];
  private readonly grassPlacements: MeadowTuftPlacement[] = [];
  private readonly mossPlacements: MeadowTuftPlacement[] = [];
  private grassClumpIndices: number[] = [];
  private mossClumpIndices: number[] = [];
  private grassSplatCloud?: TurfSplatCloud;
  private mossSplatCloud?: TurfSplatCloud;
  private readonly benthicUniforms: BenthicCausticUniforms;

  private readonly sharedFlowUniform = { value: new THREE.Vector3(0.08, 0, 0) };
  private readonly sharedNightGlowUniform = { value: 0.2 };
  private readonly sharedChronoLensUniform = { value: new THREE.Vector4(0, 0, 0, 5.2) };
  private readonly sharedChronoDataUniform = { value: new THREE.Vector3(0, 50.0, 28.0) };
  private readonly sharedStipeMat: THREE.MeshStandardMaterial;
  private readonly sharedBladeMat: THREE.MeshStandardMaterial;
  private readonly sharedGrassMat: THREE.MeshStandardMaterial;
  private readonly floraMaps: {
    foliage: ProceduralSurfaceMapSet;
    grass: ProceduralSurfaceMapSet;
    stipe: ProceduralSurfaceMapSet;
  };

  private lastAnchorW: number = -999999;
  private anchorsInitialized: boolean = false;
  private lastElapsedTime: number = 0;

  private readonly tmpAnchor = { x: 0, y: 0, z: 0 };
  private readonly tmpNormal = new THREE.Vector3(0, 1, 0);
  private readonly tmpTerrainNormal = new THREE.Vector3(0, 1, 0);
  private readonly tmpUp = new THREE.Vector3(0, 1, 0);
  private readonly tmpQuat = new THREE.Quaternion();
  private readonly tmpYawQuat = new THREE.Quaternion();
  private readonly tmpPos = new THREE.Vector3();
  private readonly tmpScale = new THREE.Vector3();
  private readonly tmpMatrix = new THREE.Matrix4();

  constructor(
    parentGroup: THREE.Group,
    benthicUniforms: BenthicCausticUniforms
  ) {
    this.benthicUniforms = benthicUniforms;
    this.group = new THREE.Group();
    this.group.name = 'seaweedEcosystem';

    this.floraMaps = createFloraMicroTextures(512);

    this.sharedStipeMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        vertexColors: true,
        map: this.floraMaps.stipe.map,
        normalMap: this.floraMaps.stipe.normalMap,
        normalScale: new THREE.Vector2(0.85, 0.85),
        roughnessMap: this.floraMaps.stipe.roughnessMap,
        roughness: 0.82,
        metalness: 0.04,
      })
    );
    bindSharedSeaweedShader(
      this.sharedStipeMat,
      benthicUniforms,
      this.sharedFlowUniform,
      this.sharedNightGlowUniform,
      'stipe'
    );

    this.sharedBladeMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        vertexColors: true,
        map: this.floraMaps.foliage.map,
        normalMap: this.floraMaps.foliage.normalMap,
        normalScale: new THREE.Vector2(0.90, 0.90),
        roughnessMap: this.floraMaps.foliage.roughnessMap,
        roughness: 0.42, // Glossy wet macroalgal cuticle modulated by cellular roughnessMap
        metalness: 0.06,
        side: THREE.DoubleSide,
      })
    );
    bindSharedSeaweedShader(
      this.sharedBladeMat,
      benthicUniforms,
      this.sharedFlowUniform,
      this.sharedNightGlowUniform,
      'blade'
    );

    this.sharedGrassMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        vertexColors: true,
        map: this.floraMaps.grass.map,
        normalMap: this.floraMaps.grass.normalMap,
        normalScale: new THREE.Vector2(0.28, 0.28),
        roughnessMap: this.floraMaps.grass.roughnessMap,
        roughness: 0.54, // Satin-smooth grass cuticle without sub-pixel specular flicker
        metalness: 0.02,
        side: THREE.DoubleSide,
      })
    );
    bindSharedSeaweedShader(
      this.sharedGrassMat,
      benthicUniforms,
      this.sharedFlowUniform,
      this.sharedNightGlowUniform,
      'grass'
    );

    const catalog = buildSeaweedCatalog();

    for (let i = 0; i < catalog.length; i++) {
      const spec = catalog[i];
      const flowUniform = { value: new THREE.Vector3(0.08, 0, 0) };
      const bioGlowUniform = { value: spec.bioluminescence * 0.25 };

      const clumpGroup = this.buildClumpGroup(spec);
      clumpGroup.position.set(spec.anchorX, -6.65, spec.anchorZ);
      this.group.add(clumpGroup);

      this.clumps.push({
        spec,
        group: clumpGroup,
        worldX: spec.anchorX,
        worldY: -6.65,
        worldZ: spec.anchorZ,
        targetWorldX: spec.anchorX,
        targetWorldY: -6.65,
        targetWorldZ: spec.anchorZ,
        baseQuat: new THREE.Quaternion(),
        targetBaseQuat: new THREE.Quaternion(),
        presence: 1.0,
        scaleY: 1.0,
        chlorophyllHealth: 1.0,
        flowUniform,
        bioGlowUniform,
      });

      if (spec.growthForm === 'ribbon_eelgrass') {
        this.grassClumpIndices.push(i);
      } else if (spec.growthForm === 'sea_moss') {
        this.mossClumpIndices.push(i);
      }

      this.exclusionZones.push({
        x: spec.anchorX,
        z: spec.anchorZ,
        radius: spec.footprintRadius + 0.15,
      });
    }

    this.initMeadowCarpet(catalog);

    parentGroup.add(this.group);
  }

  private trackGeo<T extends THREE.BufferGeometry>(geo: T): T {
    this.geometries.push(geo);
    return geo;
  }

  private trackMat<T extends THREE.Material>(mat: T): T {
    this.materials.push(mat);
    return mat;
  }

  private applyGradientColors(
    geo: THREE.BufferGeometry,
    baseHex: string,
    midHex: string,
    tipHex: string,
    minY: number,
    maxY: number
  ): void {
    const pos = geo.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    const cBase = new THREE.Color(baseHex);
    const cMid = new THREE.Color(midHex);
    const cTip = new THREE.Color(tipHex);
    const cTmp = new THREE.Color();
    const span = Math.max(0.05, maxY - minY);

    for (let i = 0; i < pos.count; i++) {
      const t = Math.max(0, Math.min(1, (pos.getY(i) - minY) / span));
      if (t < 0.5) {
        cTmp.copy(cBase).lerp(cMid, t * 2.0);
      } else {
        cTmp.copy(cMid).lerp(cTip, (t - 0.5) * 2.0);
      }
      colors[i * 3 + 0] = cTmp.r;
      colors[i * 3 + 1] = cTmp.g;
      colors[i * 3 + 2] = cTmp.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  }

  private mergeMeshParts(
    meshes: THREE.Mesh[],
    spec: SeaweedClumpSpec,
    targetMat: THREE.MeshStandardMaterial
  ): THREE.Mesh | null {
    if (meshes.length === 0) return null;
    const bakedGeos: THREE.BufferGeometry[] = [];
    const fallbackColor = new THREE.Color(spec.tipColorHex);

    for (let i = 0; i < meshes.length; i++) {
      const m = meshes[i];
      m.updateMatrix();
      let g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
      g.applyMatrix4(m.matrix);
      if (!g.attributes.normal) {
        g.computeVertexNormals();
      }
      const vCount = g.attributes.position.count;
      if (!g.attributes.uv) {
        g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(vCount * 2), 2));
      }
      if (!g.attributes.color) {
        const colArr = new Float32Array(vCount * 3);
        for (let k = 0; k < vCount; k++) {
          colArr[k * 3 + 0] = fallbackColor.r;
          colArr[k * 3 + 1] = fallbackColor.g;
          colArr[k * 3 + 2] = fallbackColor.b;
        }
        g.setAttribute('color', new THREE.BufferAttribute(colArr, 3));
      }
      // Strip any extra non-shared attributes (e.g. tangent) so mergeGeometries never fails
      for (const attrName of Object.keys(g.attributes)) {
        if (attrName !== 'position' && attrName !== 'normal' && attrName !== 'uv' && attrName !== 'color') {
          g.deleteAttribute(attrName);
        }
      }
      bakedGeos.push(g);
    }

    const merged = mergeGeometries(bakedGeos, false);
    for (let i = 0; i < bakedGeos.length; i++) {
      bakedGeos[i].dispose();
    }
    if (!merged) return null;

    const count = merged.attributes.position.count;
    const paramsArr = new Float32Array(count * 4);
    const bioArr = new Float32Array(count);
    const phase = spec.seed * 0.19;
    for (let i = 0; i < count; i++) {
      paramsArr[i * 4 + 0] = spec.canopyHeight;
      paramsArr[i * 4 + 1] = spec.swayAmp;
      paramsArr[i * 4 + 2] = spec.waveFreq;
      paramsArr[i * 4 + 3] = phase;
      bioArr[i] = spec.bioluminescence;
    }
    merged.setAttribute('aSeaweedParams', new THREE.BufferAttribute(paramsArr, 4));
    merged.setAttribute('aSeaweedBio', new THREE.BufferAttribute(bioArr, 1));
    this.trackGeo(merged);
    return new THREE.Mesh(merged, targetMat);
  }

  private addHoldfastClaw(
    group: THREE.Group,
    spec: SeaweedClumpSpec,
    stipeMat: THREE.MeshStandardMaterial,
    radius: number,
    height: number
  ): void {
    const profile = [
      new THREE.Vector2(radius * 1.15, -0.26),
      new THREE.Vector2(radius * 0.98, 0.0),
      new THREE.Vector2(radius * 0.52, height * 0.65),
      new THREE.Vector2(radius * 0.22, height),
      new THREE.Vector2(0.0, height * 1.04),
    ];
    const hubGeo = this.trackGeo(new THREE.LatheGeometry(profile, 14));
    this.applyGradientColors(hubGeo, spec.baseColorHex, spec.baseColorHex, spec.bladeColorHex, -0.24, height);
    group.add(new THREE.Mesh(hubGeo, stipeMat));

    const clawCount = 5;
    for (let i = 0; i < clawCount; i++) {
      const ang = (i / clawCount) * Math.PI * 2 + spec.seed * 0.3;
      const reach = radius * (1.25 + seededRand(spec.seed + i) * 0.45);
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(Math.cos(ang) * radius * 0.25, height * 0.55, Math.sin(ang) * radius * 0.25),
        new THREE.Vector3(Math.cos(ang) * reach * 0.65, 0.01, Math.sin(ang) * reach * 0.65),
        new THREE.Vector3(Math.cos(ang) * reach, -0.20, Math.sin(ang) * reach),
      ]);
      const clawGeo = this.trackGeo(new THREE.TubeGeometry(curve, 6, radius * 0.15, 5, false));
      this.applyGradientColors(clawGeo, spec.baseColorHex, spec.baseColorHex, spec.bladeColorHex, -0.22, height);
      group.add(new THREE.Mesh(clawGeo, stipeMat));
    }
  }

  /**
   * Builds a single contoured ribbon/blade geometry growing along +Y in clump space
   * with custom width profile, arch bend, ruffle waves, and vertex color gradient.
   */
  private createSculptedBladeGeo(
    spec: SeaweedClumpSpec,
    length: number,
    maxWidth: number,
    baseOffsetX: number,
    baseOffsetY: number,
    baseOffsetZ: number,
    yaw: number,
    leanOut: number,
    ruffleAmp: number,
    ruffleFreq: number,
    twistTurns: number,
    taperProfile: (t: number) => number,
    segY: number = 14,
    segX: number = 4
  ): THREE.BufferGeometry {
    const geo = this.trackGeo(new THREE.PlaneGeometry(1.0, length, segX, segY));
    const pos = geo.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    const cBase = new THREE.Color(spec.baseColorHex);
    const cMid = new THREE.Color(spec.bladeColorHex);
    const cTip = new THREE.Color(spec.tipColorHex);
    const cTmp = new THREE.Color();

    const cosY = Math.cos(yaw);
    const sinY = Math.sin(yaw);

    for (let i = 0; i < pos.count; i++) {
      const ux = pos.getX(i); // [-0.5 .. +0.5]
      const uy = pos.getY(i) + length * 0.5; // [0 .. length]
      const t = Math.max(0, Math.min(1, uy / Math.max(0.05, length)));

      const wScale = Math.max(0.02, taperProfile(t)) * maxWidth;
      const localX = ux * wScale;
      const edgeNorm = Math.abs(ux) * 2.0; // 0 at midrib, 1 at edge

      // Ruffled organic margin + gentle concave midrib V-fold
      const marginWave = Math.sin(t * Math.PI * ruffleFreq + spec.seed) * ruffleAmp * edgeNorm;
      const midribCup = -edgeNorm * edgeNorm * maxWidth * 0.14;
      const twist = t * Math.PI * 2.0 * twistTurns;

      const archZ = Math.pow(t, 1.35) * leanOut + marginWave + midribCup;
      const archY = uy * (1.0 - Math.min(0.28, leanOut * 0.14 * t));

      const rx = localX * Math.cos(twist) - archZ * Math.sin(twist);
      const rz = localX * Math.sin(twist) + archZ * Math.cos(twist);

      const wx = baseOffsetX + rx * cosY + rz * sinY;
      const wy = baseOffsetY + archY;
      const wz = baseOffsetZ - rx * sinY + rz * cosY;

      pos.setXYZ(i, wx, wy, wz);

      if (t < 0.45) {
        cTmp.copy(cBase).lerp(cMid, t / 0.45);
      } else {
        cTmp.copy(cMid).lerp(cTip, (t - 0.45) / 0.55);
      }
      colors[i * 3 + 0] = cTmp.r;
      colors[i * 3 + 1] = cTmp.g;
      colors[i * 3 + 2] = cTmp.b;
    }

    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    return geo;
  }

  private buildClumpGroup(spec: SeaweedClumpSpec): THREE.Group {
    const tempGroup = new THREE.Group();
    const stipeMat = this.sharedStipeMat;
    const bladeMat = spec.growthForm === 'ribbon_eelgrass' ? this.sharedGrassMat : this.sharedBladeMat;
    // Tag bladder meshes using a distinct temporary marker material so they merge into glossy bladeMat with vertex colors
    const bladderMarkerMat = bladeMat;

    switch (spec.growthForm) {
      case 'bull_kelp':
        this.buildBullKelp(tempGroup, spec, stipeMat, bladeMat, bladderMarkerMat);
        break;
      case 'sea_lettuce':
        this.buildSeaLettuce(tempGroup, spec, stipeMat, bladeMat);
        break;
      case 'bladderwrack':
        this.buildBladderwrack(tempGroup, spec, stipeMat, bladeMat, bladderMarkerMat);
        break;
      case 'feather_caulerpa':
        this.buildFeatherCaulerpa(tempGroup, spec, stipeMat, bladeMat);
        break;
      case 'ribbon_eelgrass':
        this.buildRibbonEelgrass(tempGroup, spec, stipeMat, bladeMat);
        break;
      case 'crimson_dulse':
        this.buildCrimsonDulse(tempGroup, spec, stipeMat, bladeMat);
        break;
      case 'sea_moss':
        this.buildSeaMoss(tempGroup, spec, stipeMat, bladeMat);
        break;
    }

    const stipeMeshes: THREE.Mesh[] = [];
    const bladeMeshes: THREE.Mesh[] = [];
    const rawGeos = new Set<THREE.BufferGeometry>();

    tempGroup.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const m = obj as THREE.Mesh;
        rawGeos.add(m.geometry);
        if (m.material === stipeMat) {
          stipeMeshes.push(m);
        } else {
          bladeMeshes.push(m);
        }
      }
    });

    const clumpGroup = new THREE.Group();
    clumpGroup.name = spec.id;

    const mergedStipe = this.mergeMeshParts(stipeMeshes, spec, stipeMat);
    if (mergedStipe) clumpGroup.add(mergedStipe);

    const mergedBlade = this.mergeMeshParts(bladeMeshes, spec, bladeMat);
    if (mergedBlade) clumpGroup.add(mergedBlade);

    // Dispose raw unmerged sub-geometries immediately (only the merged geometries remain tracked)
    for (const rawGeo of rawGeos) {
      rawGeo.dispose();
    }
    for (let i = this.geometries.length - 1; i >= 0; i--) {
      if (rawGeos.has(this.geometries[i])) {
        this.geometries.splice(i, 1);
      }
    }

    return clumpGroup;
  }

  private buildBullKelp(
    group: THREE.Group,
    spec: SeaweedClumpSpec,
    stipeMat: THREE.MeshStandardMaterial,
    bladeMat: THREE.MeshStandardMaterial,
    bladderMat: THREE.MeshStandardMaterial
  ): void {
    this.addHoldfastClaw(group, spec, stipeMat, 0.28, 0.24);

    const stipeCount = 4;
    const bladderGeo = this.trackGeo(new THREE.SphereGeometry(0.088, 12, 10));
    this.applyGradientColors(bladderGeo, spec.bladeColorHex, spec.tipColorHex, spec.tipColorHex, -0.09, 0.09);

    for (let sIdx = 0; sIdx < stipeCount; sIdx++) {
      const ang = (sIdx / stipeCount) * Math.PI * 2 + seededRand(spec.seed + sIdx) * 0.4;
      const h = spec.canopyHeight * (0.76 + seededRand(spec.seed + sIdx * 3) * 0.26);
      const rSpread = 0.14 + seededRand(spec.seed + sIdx * 5) * 0.16;

      const p0 = new THREE.Vector3(Math.cos(ang) * 0.05, 0.02, Math.sin(ang) * 0.05);
      const p1 = new THREE.Vector3(Math.cos(ang + 0.4) * rSpread, h * 0.36, Math.sin(ang + 0.4) * rSpread);
      const p2 = new THREE.Vector3(Math.cos(ang - 0.3) * rSpread * 1.25, h * 0.72, Math.sin(ang - 0.3) * rSpread * 1.25);
      const p3 = new THREE.Vector3(Math.cos(ang) * rSpread * 0.9, h * 0.88, Math.sin(ang) * rSpread * 0.9);

      const curve = new THREE.CatmullRomCurve3([p0, p1, p2, p3]);
      const stipeGeo = this.trackGeo(new THREE.TubeGeometry(curve, 16, 0.024, 6, false));
      this.applyGradientColors(stipeGeo, spec.baseColorHex, spec.bladeColorHex, spec.tipColorHex, 0, h);
      group.add(new THREE.Mesh(stipeGeo, stipeMat));

      // Floating pneumatocyst gas bladder at stipe crown
      const bladder = new THREE.Mesh(bladderGeo, bladderMat);
      bladder.position.copy(p3);
      bladder.scale.set(0.85, 1.35, 0.85);
      group.add(bladder);

      // Trailing ribbon blades fanning out from bladder
      const bladesPerStipe = sIdx < 2 ? 3 : 2;
      for (let b = 0; b < bladesPerStipe; b++) {
        const bYaw = ang + (b - 1) * 0.85 + seededRand(spec.seed + sIdx * 7 + b) * 0.35;
        const bLen = (0.75 + seededRand(spec.seed + sIdx * 11 + b) * 0.45) * Math.min(1.3, spec.canopyHeight * 0.28);
        const bladeGeo = this.createSculptedBladeGeo(
          spec,
          bLen,
          0.24,
          p3.x,
          p3.y - 0.02,
          p3.z,
          bYaw,
          0.52,
          0.075,
          6.0,
          0.28,
          (t) => Math.sin(Math.pow(t, 0.55) * Math.PI) * 0.95 + 0.05,
          12,
          4
        );
        group.add(new THREE.Mesh(bladeGeo, bladeMat));
      }
    }
  }

  private buildSeaLettuce(
    group: THREE.Group,
    spec: SeaweedClumpSpec,
    stipeMat: THREE.MeshStandardMaterial,
    bladeMat: THREE.MeshStandardMaterial
  ): void {
    this.addHoldfastClaw(group, spec, stipeMat, 0.22, 0.14);

    for (let i = 0; i < spec.bladeCount; i++) {
      const ang = (i / spec.bladeCount) * Math.PI * 2 + seededRand(spec.seed + i * 3) * 0.3;
      const len = spec.canopyHeight * (0.72 + seededRand(spec.seed + i * 5) * 0.34);
      const width = 0.38 + seededRand(spec.seed + i * 7) * 0.16;
      const geo = this.createSculptedBladeGeo(
        spec,
        len,
        width,
        Math.cos(ang) * 0.06,
        0.03,
        Math.sin(ang) * 0.06,
        ang,
        0.34 + seededRand(spec.seed + i * 11) * 0.22,
        0.095,
        7.5,
        0.18,
        (t) => Math.sin(Math.pow(t, 0.48) * Math.PI * 0.92) * 0.92 + 0.14,
        14,
        5
      );
      group.add(new THREE.Mesh(geo, bladeMat));
    }
  }

  private buildBladderwrack(
    group: THREE.Group,
    spec: SeaweedClumpSpec,
    stipeMat: THREE.MeshStandardMaterial,
    bladeMat: THREE.MeshStandardMaterial,
    bladderMat: THREE.MeshStandardMaterial
  ): void {
    this.addHoldfastClaw(group, spec, stipeMat, 0.25, 0.18);
    const podGeo = this.trackGeo(new THREE.SphereGeometry(0.044, 8, 6));
    this.applyGradientColors(podGeo, spec.bladeColorHex, spec.tipColorHex, spec.tipColorHex, -0.05, 0.05);

    const mainFronds = Math.max(5, Math.floor(spec.bladeCount * 0.6));
    for (let i = 0; i < mainFronds; i++) {
      const ang = (i / mainFronds) * Math.PI * 2 + seededRand(spec.seed + i) * 0.35;
      const len = spec.canopyHeight * (0.76 + seededRand(spec.seed + i * 5) * 0.26);
      const lean = 0.28 + seededRand(spec.seed + i * 7) * 0.24;

      const geo = this.createSculptedBladeGeo(
        spec,
        len,
        0.18,
        Math.cos(ang) * 0.05,
        0.04,
        Math.sin(ang) * 0.05,
        ang,
        lean,
        0.042,
        5.5,
        0.14,
        (t) => 0.35 + 0.65 * Math.sin(Math.pow(t, 0.65) * Math.PI * 0.9),
        12,
        3
      );
      group.add(new THREE.Mesh(geo, bladeMat));

      // Dichotomous forked sub-blade sprouting halfway up
      const forkY = len * 0.42;
      const forkLen = len * 0.56;
      const forkGeo = this.createSculptedBladeGeo(
        spec,
        forkLen,
        0.14,
        Math.cos(ang) * 0.12,
        forkY,
        Math.sin(ang) * 0.12,
        ang + (i % 2 === 0 ? 0.55 : -0.55),
        lean * 0.9,
        0.036,
        5.0,
        0.12,
        (t) => 0.4 + 0.6 * Math.sin(t * Math.PI * 0.9),
        10,
        3
      );
      group.add(new THREE.Mesh(forkGeo, bladeMat));

      // Paired buoyant air vesicles along midrib
      for (const hFrac of [0.46, 0.74]) {
        const vx = Math.cos(ang) * (0.05 + lean * Math.pow(hFrac, 1.35) * 0.35);
        const vz = Math.sin(ang) * (0.05 + lean * Math.pow(hFrac, 1.35) * 0.35);
        const vy = len * hFrac * 0.92;
        const podL = new THREE.Mesh(podGeo, bladderMat);
        podL.position.set(vx - Math.sin(ang) * 0.04, vy, vz + Math.cos(ang) * 0.04);
        podL.scale.set(0.85, 1.25, 0.85);
        group.add(podL);

        const podR = new THREE.Mesh(podGeo, bladderMat);
        podR.position.set(vx + Math.sin(ang) * 0.04, vy, vz - Math.cos(ang) * 0.04);
        podR.scale.set(0.85, 1.25, 0.85);
        group.add(podR);
      }
    }
  }

  private buildFeatherCaulerpa(
    group: THREE.Group,
    spec: SeaweedClumpSpec,
    stipeMat: THREE.MeshStandardMaterial,
    bladeMat: THREE.MeshStandardMaterial
  ): void {
    this.addHoldfastClaw(group, spec, stipeMat, 0.22, 0.12);

    // Creeping stolon runner hugging the sand bed
    const stolonCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.30, 0.015, -0.08),
      new THREE.Vector3(-0.10, 0.025, 0.06),
      new THREE.Vector3(0.12, 0.025, -0.04),
      new THREE.Vector3(0.32, 0.015, 0.08),
    ]);
    const stolonGeo = this.trackGeo(new THREE.TubeGeometry(stolonCurve, 12, 0.022, 5, false));
    this.applyGradientColors(stolonGeo, spec.baseColorHex, spec.bladeColorHex, spec.bladeColorHex, 0, 0.06);
    group.add(new THREE.Mesh(stolonGeo, stipeMat));

    for (let i = 0; i < spec.bladeCount; i++) {
      const frac = i / Math.max(1, spec.bladeCount - 1);
      const ox = (frac - 0.5) * 0.46;
      const oz = Math.sin(frac * Math.PI * 2 + spec.seed) * 0.14;
      const yaw = (frac - 0.5) * 1.4 + seededRand(spec.seed + i) * 0.5;
      const len = spec.canopyHeight * (0.70 + Math.sin(frac * Math.PI) * 0.34);

      const geo = this.createSculptedBladeGeo(
        spec,
        len,
        0.24,
        ox,
        0.02,
        oz,
        yaw,
        0.22,
        0.032,
        8.0,
        0.08,
        // Serrated pinnate silhouette modulating width along rachis
        (t) => {
          const env = Math.sin(Math.pow(t, 0.6) * Math.PI);
          const serrate = 0.58 + 0.42 * Math.abs(Math.sin(t * Math.PI * 14.0));
          return Math.max(0.08, env * serrate);
        },
        22,
        3
      );
      group.add(new THREE.Mesh(geo, bladeMat));
    }
  }

  private buildRibbonEelgrass(
    group: THREE.Group,
    spec: SeaweedClumpSpec,
    stipeMat: THREE.MeshStandardMaterial,
    bladeMat: THREE.MeshStandardMaterial
  ): void {
    this.addHoldfastClaw(group, spec, stipeMat, 0.24, 0.12);
    const isCorkscrew = spec.scientificName.includes('Vallisneria');

    for (let i = 0; i < spec.bladeCount; i++) {
      const ring = i < 5 ? 0.06 : 0.18 + seededRand(spec.seed + i * 3) * 0.12;
      const ang = (i / spec.bladeCount) * Math.PI * 2 + seededRand(spec.seed + i) * 0.45;
      const ox = Math.cos(ang) * ring;
      const oz = Math.sin(ang) * ring;
      const len = spec.canopyHeight * (0.68 + seededRand(spec.seed + i * 7) * 0.36);

      const geo = this.createSculptedBladeGeo(
        spec,
        len,
        0.085,
        ox,
        0.02,
        oz,
        ang,
        0.18 + seededRand(spec.seed + i * 11) * 0.22,
        0.022,
        isCorkscrew ? 6.5 : 3.0,
        isCorkscrew ? 1.35 : 0.16,
        (t) => Math.max(0.06, 1.0 - Math.pow(t, 1.8) * 0.92),
        14,
        2
      );
      group.add(new THREE.Mesh(geo, bladeMat));
    }
  }

  private buildCrimsonDulse(
    group: THREE.Group,
    spec: SeaweedClumpSpec,
    stipeMat: THREE.MeshStandardMaterial,
    bladeMat: THREE.MeshStandardMaterial
  ): void {
    this.addHoldfastClaw(group, spec, stipeMat, 0.22, 0.16);

    for (let i = 0; i < spec.bladeCount; i++) {
      const ang = (i / spec.bladeCount) * Math.PI * 2 + seededRand(spec.seed + i) * 0.35;
      const len = spec.canopyHeight * (0.74 + seededRand(spec.seed + i * 5) * 0.28);
      const geo = this.createSculptedBladeGeo(
        spec,
        len,
        0.34,
        Math.cos(ang) * 0.05,
        0.03,
        Math.sin(ang) * 0.05,
        ang,
        0.32,
        0.065,
        6.0,
        0.20,
        // Palmate hand-lobed widening upward into ruffled fronds
        (t) => {
          const lobe = 0.85 + 0.15 * Math.sin(t * Math.PI * 6.0);
          return Math.max(0.10, (0.22 + 0.88 * Math.sin(Math.pow(t, 0.72) * Math.PI * 0.85)) * lobe);
        },
        14,
        4
      );
      group.add(new THREE.Mesh(geo, bladeMat));
    }
  }

  private buildSeaMoss(
    group: THREE.Group,
    spec: SeaweedClumpSpec,
    stipeMat: THREE.MeshStandardMaterial,
    bladeMat: THREE.MeshStandardMaterial
  ): void {
    this.addHoldfastClaw(group, spec, stipeMat, 0.25, 0.10);

    // Low velvety cushion pillow hugging the substrate
    const pillowGeo = this.trackGeo(new THREE.SphereGeometry(0.28, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.62));
    pillowGeo.scale(1.15, 0.44, 1.15);
    pillowGeo.translate(0, -0.02, 0);
    this.applyGradientColors(pillowGeo, spec.baseColorHex, spec.baseColorHex, spec.bladeColorHex, -0.08, 0.14);
    group.add(new THREE.Mesh(pillowGeo, stipeMat));

    // Dense velvety radial moss tufts & forked filaments
    const tuftCount = Math.max(18, spec.bladeCount);
    for (let i = 0; i < tuftCount; i++) {
      const ringFrac = (i % 3) / 2;
      const radial = 0.04 + ringFrac * 0.22 + seededRand(spec.seed + i * 3) * 0.05;
      const ang = (i / tuftCount) * Math.PI * 2.0 * 2.3 + seededRand(spec.seed + i * 5) * 0.45;
      const ox = Math.cos(ang) * radial;
      const oz = Math.sin(ang) * radial;

      // Keep central filaments taller to form an organic mossy dome silhouette
      const domeWeight = 1.0 - ringFrac * 0.34;
      const len = spec.canopyHeight * domeWeight * (0.76 + seededRand(spec.seed + i * 7) * 0.28);
      const width = 0.085 + seededRand(spec.seed + i * 11) * 0.05;

      const geo = this.createSculptedBladeGeo(
        spec,
        len,
        width,
        ox,
        0.02,
        oz,
        ang + (i % 2 === 0 ? 0.35 : -0.35),
        0.10 + ringFrac * 0.18,
        0.032,
        7.5,
        0.35,
        (t) => {
          const branchLobe = 0.72 + 0.28 * Math.abs(Math.sin(t * Math.PI * 5.0));
          return Math.max(0.14, Math.sin(Math.pow(t, 0.55) * Math.PI * 0.9) * branchLobe);
        },
        8,
        2
      );
      group.add(new THREE.Mesh(geo, bladeMat));
    }
  }

  private buildMeadowTuftGeometry(isGrass: boolean): THREE.BufferGeometry {
    const parts: THREE.BufferGeometry[] = [];
    const cBase = new THREE.Color(0x6d9174);
    const cMid = new THREE.Color(0xc2e6c8);
    const cTip = new THREE.Color(0xffffff);
    const cTmp = new THREE.Color();

    if (isGrass) {
      const bladeCount = 5;
      for (let i = 0; i < bladeCount; i++) {
        const ang = (i / bladeCount) * Math.PI * 2 + i * 0.42;
        const len = 0.54 + (i % 3) * 0.14;
        const width = 0.070;
        const g = new THREE.PlaneGeometry(1.0, len, 2, 6);
        const pos = g.attributes.position;
        const colors = new Float32Array(pos.count * 3);
        const cosY = Math.cos(ang);
        const sinY = Math.sin(ang);
        const ox = cosY * (i === 0 ? 0.02 : 0.065);
        const oz = sinY * (i === 0 ? 0.02 : 0.065);
        const lean = 0.12 + (i % 3) * 0.06;

        for (let v = 0; v < pos.count; v++) {
          const ux = pos.getX(v);
          const uy = pos.getY(v) + len * 0.5 - 0.10; // rooted below sand
          const t = Math.max(0, Math.min(1, (uy + 0.10) / len));
          const wScale = Math.max(0.18, 1.0 - Math.pow(t, 1.65) * 0.82) * width;
          const rx = ux * wScale;
          const vCup = -Math.abs(ux) * Math.abs(ux) * width * 0.22;
          const rz = Math.pow(t, 1.4) * lean + vCup;
          const wx = ox + rx * cosY + rz * sinY;
          const wz = oz - rx * sinY + rz * cosY;
          pos.setXYZ(v, wx, uy, wz);

          if (t < 0.45) {
            cTmp.copy(cBase).lerp(cMid, t / 0.45);
          } else {
            cTmp.copy(cMid).lerp(cTip, (t - 0.45) / 0.55);
          }
          colors[v * 3 + 0] = cTmp.r;
          colors[v * 3 + 1] = cTmp.g;
          colors[v * 3 + 2] = cTmp.b;
        }
        g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
        g.computeVertexNormals();
        parts.push(g);
      }
    } else {
      // Plush sea-moss cushion base + radial velvet micro-tufts
      const dome = new THREE.SphereGeometry(0.18, 9, 6, 0, Math.PI * 2, 0, Math.PI * 0.65);
      dome.scale(1.2, 0.48, 1.2);
      dome.translate(0, -0.02, 0);
      const nonIdxDome = dome.toNonIndexed();
      dome.dispose();
      const dPos = nonIdxDome.attributes.position;
      const dCol = new Float32Array(dPos.count * 3);
      for (let v = 0; v < dPos.count; v++) {
        const t = Math.max(0, Math.min(1, (dPos.getY(v) + 0.08) / 0.20));
        cTmp.copy(cBase).lerp(cMid, t);
        dCol[v * 3 + 0] = cTmp.r;
        dCol[v * 3 + 1] = cTmp.g;
        dCol[v * 3 + 2] = cTmp.b;
      }
      nonIdxDome.setAttribute('color', new THREE.BufferAttribute(dCol, 3));
      parts.push(nonIdxDome);

      const tuftCount = 9;
      for (let i = 0; i < tuftCount; i++) {
        const ang = (i / tuftCount) * Math.PI * 2 + 0.25;
        const ring = i < 3 ? 0.03 : 0.11;
        const len = i < 3 ? 0.30 : 0.22;
        const g = new THREE.PlaneGeometry(1.0, len, 2, 4);
        const pos = g.attributes.position;
        const colors = new Float32Array(pos.count * 3);
        const cosY = Math.cos(ang);
        const sinY = Math.sin(ang);
        const ox = cosY * ring;
        const oz = sinY * ring;

        for (let v = 0; v < pos.count; v++) {
          const ux = pos.getX(v);
          const uy = pos.getY(v) + len * 0.5 - 0.04;
          const t = Math.max(0, Math.min(1, (uy + 0.04) / len));
          const lobe = Math.max(0.18, Math.sin(Math.pow(t, 0.55) * Math.PI * 0.9) * 0.075);
          const rx = ux * lobe;
          const rz = Math.pow(t, 1.3) * (i < 3 ? 0.04 : 0.10);
          pos.setXYZ(v, ox + rx * cosY + rz * sinY, uy, oz - rx * sinY + rz * cosY);
          cTmp.copy(cMid).lerp(cTip, t);
          colors[v * 3 + 0] = cTmp.r;
          colors[v * 3 + 1] = cTmp.g;
          colors[v * 3 + 2] = cTmp.b;
        }
        g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
        g.computeVertexNormals();
        parts.push(g);
      }
    }

    const baked = parts.map((p) => {
      const g = p.index ? p.toNonIndexed() : p;
      if (g !== p) p.dispose();
      if (!g.attributes.uv) {
        g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
      }
      return g;
    });

    const merged = mergeGeometries(baked, false)!;
    for (let i = 0; i < baked.length; i++) baked[i].dispose();

    const count = merged.attributes.position.count;
    const paramsArr = new Float32Array(count * 4);
    const bioArr = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      paramsArr[i * 4 + 0] = isGrass ? 0.78 : 0.34;
      paramsArr[i * 4 + 1] = isGrass ? 0.15 : 0.065;
      paramsArr[i * 4 + 2] = isGrass ? 1.55 : 2.15;
      paramsArr[i * 4 + 3] = isGrass ? 0.4 : 1.1;
      bioArr[i] = isGrass ? 0.14 : 0.18;
    }
    merged.setAttribute('aSeaweedParams', new THREE.BufferAttribute(paramsArr, 4));
    merged.setAttribute('aSeaweedBio', new THREE.BufferAttribute(bioArr, 1));
    return this.trackGeo(merged);
  }

  private isMeadowSpotClear(x: number, z: number, pad: number): boolean {
    if (x < -13.4 || x > 13.4 || z < -5.3 || z > 5.2) return false;
    for (let i = 0; i < MEADOW_STATIC_EXCLUSIONS.length; i++) {
      const o = MEADOW_STATIC_EXCLUSIONS[i];
      if (Math.hypot(x - o.x, z - o.z) < o.r + pad) return false;
    }
    return true;
  }

  private initMeadowCarpet(catalog: SeaweedClumpSpec[]): void {
    // 1. Expanded lush sea-grass meadow sweeps across sand flats, ridges, and eelgrass hubs (440 tufts)
    const grassHubs = catalog.filter((c) => c.growthForm === 'ribbon_eelgrass');
    const grassTarget = 440;
    let seedIdx = 1;
    while (this.grassPlacements.length < grassTarget && seedIdx < 6400) {
      seedIdx++;
      const roll = seedIdx % 10;
      let gx = 0;
      let gz = 0;
      let prefW = 28;
      let scaleBoost = 1.0;
      let paletteIdx = seedIdx % 5;
      let bioStrength = 0.14;

      if (roll < 6 && grassHubs.length > 0) {
        // Sweeping meadow ribbons expanding outward from the 10 hero eelgrass hubs
        const hub = grassHubs[seedIdx % grassHubs.length];
        const ang = seededRand(seedIdx * 17.3) * Math.PI * 2;
        const rad = 0.44 + seededRand(seedIdx * 31.7) * 2.35;
        gx = hub.anchorX + Math.cos(ang) * rad;
        gz = hub.anchorZ + Math.sin(ang) * rad;
        prefW = hub.preferredW;
        scaleBoost = rad < 1.2 ? 1.08 : 0.92;
        bioStrength = hub.bioluminescence;
      } else if (roll < 8) {
        // Gentle meadow corridors along front/mid undulating sand shelves
        const corridorSeed = seededRand(seedIdx * 23.1);
        gx = (corridorSeed - 0.5) * 25.4;
        gz = Math.sin(gx * 0.42 + 0.7) * 2.2 + (seededRand(seedIdx * 43.9) - 0.5) * 2.4;
        prefW = 16 + seededRand(seedIdx * 47.3) * 58;
        bioStrength = 0.16;
      } else {
        // Scattered pioneering sea-grass tufts across open terrain pockets
        gx = (seededRand(seedIdx * 13.7) - 0.5) * 26.4;
        gz = (seededRand(seedIdx * 29.1) - 0.5) * 10.2;
        prefW = seededRand(seedIdx * 41.3) * 85;
        scaleBoost = 0.85;
      }

      if (!this.isMeadowSpotClear(gx, gz, 0.22)) continue;
      // Avoid sitting directly on top of hero clump center
      let clearOfClumps = true;
      for (let c = 0; c < catalog.length; c++) {
        if (Math.hypot(gx - catalog[c].anchorX, gz - catalog[c].anchorZ) < catalog[c].footprintRadius + 0.08) {
          clearOfClumps = false;
          break;
        }
      }
      if (!clearOfClumps) continue;

      this.grassPlacements.push({
        x: gx,
        z: gz,
        yaw: seededRand(seedIdx * 7.1) * Math.PI * 2,
        scaleXZ: (0.82 + seededRand(seedIdx * 11.3) * 0.62) * scaleBoost,
        scaleY: (0.72 + seededRand(seedIdx * 19.7) * 0.82) * scaleBoost,
        preferredW: prefW,
        paletteIdx,
        bioStrength,
        seed: seedIdx * 0.37,
      });
    }

    // 2. Dense velvety sea-moss cushions hugging boulders, reef bases, monument aprons, & floor pockets (380 cushions)
    const mossHubs = catalog.filter((c) => c.growthForm === 'sea_moss');
    const mossTarget = 380;
    let mossSeed = 5000;
    while (this.mossPlacements.length < mossTarget && mossSeed < 12000) {
      mossSeed++;
      let mx = 0;
      let mz = 0;
      let prefW = 36;
      let bioStrength = 0.18;
      let scaleBoost = 1.0;
      const mode = mossSeed % 10;

      if (mode < 4 && mossHubs.length > 0) {
        // Plush carpets blooming around hero sea-moss cushions
        const hub = mossHubs[mossSeed % mossHubs.length];
        const ang = seededRand(mossSeed * 19.1) * Math.PI * 2;
        const rad = 0.38 + seededRand(mossSeed * 23.9) * 1.95;
        mx = hub.anchorX + Math.cos(ang) * rad;
        mz = hub.anchorZ + Math.sin(ang) * rad;
        prefW = hub.preferredW;
        bioStrength = hub.bioluminescence;
      } else if (mode < 8) {
        // Hug boulders, reefs, volcano, & sunken monuments tightly along their sloped skirts
        const obsIdx = mossSeed % MEADOW_STATIC_EXCLUSIONS.length;
        const obs = MEADOW_STATIC_EXCLUSIONS[obsIdx];
        const ang = seededRand(mossSeed * 37.3) * Math.PI * 2;
        const rad = obs.r + 0.08 + seededRand(mossSeed * 43.1) * 0.82;
        mx = obs.x + Math.cos(ang) * rad;
        mz = obs.z + Math.sin(ang) * rad;
        prefW = 24 + (obsIdx * 9) % 60;
        scaleBoost = 1.05;
      } else {
        // Low moss colonies dotting sandy hollows & ridge crests
        mx = (seededRand(mossSeed * 11.9) - 0.5) * 26.4;
        mz = (seededRand(mossSeed * 31.3) - 0.5) * 10.2;
        prefW = seededRand(mossSeed * 53.7) * 90;
        scaleBoost = 0.92;
      }

      if (!this.isMeadowSpotClear(mx, mz, 0.06)) continue;
      let clearOfClumps = true;
      for (let c = 0; c < catalog.length; c++) {
        if (Math.hypot(mx - catalog[c].anchorX, mz - catalog[c].anchorZ) < catalog[c].footprintRadius + 0.06) {
          clearOfClumps = false;
          break;
        }
      }
      if (!clearOfClumps) continue;

      this.mossPlacements.push({
        x: mx,
        z: mz,
        yaw: seededRand(mossSeed * 13.1) * Math.PI * 2,
        scaleXZ: (0.86 + seededRand(mossSeed * 29.3) * 0.68) * scaleBoost,
        scaleY: (0.76 + seededRand(mossSeed * 37.9) * 0.66) * scaleBoost,
        preferredW: prefW,
        paletteIdx: mossSeed % 6,
        bioStrength,
        seed: mossSeed * 0.43,
      });
    }

    const grassGeo = this.buildMeadowTuftGeometry(true);
    this.meadowGrassMesh = new THREE.InstancedMesh(
      grassGeo,
      this.sharedGrassMat,
      Math.max(1, this.grassPlacements.length)
    );
    this.meadowGrassMesh.name = 'seabed_seagrass_carpet';
    this.meadowGrassMesh.count = this.grassPlacements.length;
    this.meadowGrassMesh.frustumCulled = false;

    const grassPalette = [
      new THREE.Color('#22c55e'),
      new THREE.Color('#16a34a'),
      new THREE.Color('#4ade80'),
      new THREE.Color('#14b8a6'),
      new THREE.Color('#84cc16'),
    ];
    const grassBasePalette = [
      new THREE.Color('#12361a'),
      new THREE.Color('#0f3117'),
      new THREE.Color('#18421e'),
      new THREE.Color('#0d342b'),
      new THREE.Color('#1b3b15'),
    ];
    const grassTipPalette = [
      new THREE.Color('#86efac'),
      new THREE.Color('#a3e635'),
      new THREE.Color('#bef264'),
      new THREE.Color('#5eead4'),
      new THREE.Color('#d9f99d'),
    ];

    for (let i = 0; i < this.grassPlacements.length; i++) {
      const p = this.grassPlacements[i];
      this.tmpYawQuat.setFromAxisAngle(this.tmpUp, p.yaw);
      this.tmpPos.set(p.x, -6.65, p.z);
      this.tmpScale.set(p.scaleXZ, p.scaleY, p.scaleXZ);
      this.tmpMatrix.compose(this.tmpPos, this.tmpYawQuat, this.tmpScale);
      this.meadowGrassMesh.setMatrixAt(i, this.tmpMatrix);
      this.meadowGrassMesh.setColorAt(i, grassPalette[p.paletteIdx % grassPalette.length]);
    }
    this.meadowGrassMesh.instanceMatrix.needsUpdate = true;
    if (this.meadowGrassMesh.instanceColor) this.meadowGrassMesh.instanceColor.needsUpdate = true;
    this.group.add(this.meadowGrassMesh);

    const mossGeo = this.buildMeadowTuftGeometry(false);
    this.meadowMossMesh = new THREE.InstancedMesh(
      mossGeo,
      this.sharedBladeMat,
      Math.max(1, this.mossPlacements.length)
    );
    this.meadowMossMesh.name = 'seabed_seamoss_carpet';
    this.meadowMossMesh.count = this.mossPlacements.length;
    this.meadowMossMesh.frustumCulled = false;

    const mossPalette = [
      new THREE.Color('#1f8a3e'),
      new THREE.Color('#4d9e2a'),
      new THREE.Color('#166534'),
      new THREE.Color('#65a30d'),
      new THREE.Color('#9d174d'),
      new THREE.Color('#0f766e'),
    ];
    const mossBasePalette = [
      new THREE.Color('#0d2a16'),
      new THREE.Color('#173510'),
      new THREE.Color('#0a2416'),
      new THREE.Color('#21320d'),
      new THREE.Color('#340d20'),
      new THREE.Color('#092927'),
    ];
    const mossTipPalette = [
      new THREE.Color('#84cc16'),
      new THREE.Color('#bef264'),
      new THREE.Color('#4ade80'),
      new THREE.Color('#d9f99d'),
      new THREE.Color('#f472b6'),
      new THREE.Color('#5eead4'),
    ];

    for (let i = 0; i < this.mossPlacements.length; i++) {
      const p = this.mossPlacements[i];
      this.tmpYawQuat.setFromAxisAngle(this.tmpUp, p.yaw);
      this.tmpPos.set(p.x, -6.65, p.z);
      this.tmpScale.set(p.scaleXZ, p.scaleY, p.scaleXZ);
      this.tmpMatrix.compose(this.tmpPos, this.tmpYawQuat, this.tmpScale);
      this.meadowMossMesh.setMatrixAt(i, this.tmpMatrix);
      this.meadowMossMesh.setColorAt(i, mossPalette[p.paletteIdx % mossPalette.length]);
    }
    this.meadowMossMesh.instanceMatrix.needsUpdate = true;
    if (this.meadowMossMesh.instanceColor) this.meadowMossMesh.instanceColor.needsUpdate = true;
    this.group.add(this.meadowMossMesh);

    // 3. Build creative multi-layered Turf Splat Clouds for lush body, basal thatch, velvet cushions & crown depth
    const grassSplats: TurfSplatDescriptor[] = [];
    for (let i = 0; i < this.grassPlacements.length; i++) {
      const p = this.grassPlacements[i];
      const pal = p.paletteIdx % grassPalette.length;
      const colA = grassBasePalette[pal];
      const colB = grassTipPalette[pal];
      // Role 0.0: Root-thatch outer collar fanned radially
      grassSplats.push({
        x: p.x,
        y: -6.65,
        z: p.z,
        nx: 0,
        ny: 1,
        nz: 0,
        yaw: p.yaw + 0.35,
        scaleXZ: p.scaleXZ * 1.15,
        scaleY: p.scaleY * 0.92,
        seed: p.seed + 1.1,
        layerRole: 0.0,
        preferredW: p.preferredW,
        bioStrength: p.bioStrength * 0.5,
        spreadRadius: 0.42,
        colorA: colA,
        colorB: grassPalette[pal],
      });
      // Role 0.5: Mid-canopy 4-blade cluster offset 120 deg around tuft center
      grassSplats.push({
        x: p.x,
        y: -6.65,
        z: p.z,
        nx: 0,
        ny: 1,
        nz: 0,
        yaw: p.yaw + 2.44,
        scaleXZ: p.scaleXZ,
        scaleY: p.scaleY,
        seed: p.seed + 3.7,
        layerRole: 0.5,
        preferredW: p.preferredW,
        bioStrength: p.bioStrength,
        spreadRadius: 0.65,
        colorA: colA,
        colorB: colB,
      });
      // Role 1.0: Tall arching sunlit crown cluster offset 240 deg around tuft center
      grassSplats.push({
        x: p.x,
        y: -6.65,
        z: p.z,
        nx: 0,
        ny: 1,
        nz: 0,
        yaw: p.yaw + 4.53,
        scaleXZ: p.scaleXZ * 0.94,
        scaleY: p.scaleY * 1.18,
        seed: p.seed + 7.9,
        layerRole: 1.0,
        preferredW: p.preferredW,
        bioStrength: p.bioStrength * 1.35,
        spreadRadius: 0.92,
        colorA: grassPalette[pal],
        colorB: colB,
      });
    }
    // Also enrich each hero ribbon_eelgrass clump with 3 lush splats around its holdfast
    for (let h = 0; h < this.grassClumpIndices.length; h++) {
      const spec = catalog[this.grassClumpIndices[h]];
      const colA = new THREE.Color(spec.baseColorHex);
      const colMid = new THREE.Color(spec.bladeColorHex);
      const colB = new THREE.Color(spec.tipColorHex);
      const hScaleY = Math.max(0.95, spec.canopyHeight * 0.82);
      const hScaleXZ = 1.25 + (h % 3) * 0.14;
      for (let k = 0; k < GRASS_SPLATS_PER_HERO; k++) {
        const role = k === 0 ? 0.0 : k === 1 ? 0.5 : 1.0;
        grassSplats.push({
          x: spec.anchorX,
          y: -6.65,
          z: spec.anchorZ,
          nx: 0,
          ny: 1,
          nz: 0,
          yaw: spec.seed * 0.31 + k * 1.05,
          scaleXZ: hScaleXZ * (k === 0 ? 1.25 : 1.05),
          scaleY: hScaleY * (k === 0 ? 0.78 : k === 2 ? 1.15 : 0.96),
          seed: spec.seed + k * 11.3,
          layerRole: role,
          preferredW: spec.preferredW,
          bioStrength: spec.bioluminescence,
          spreadRadius: 0.72 + k * 0.18,
          colorA: k === 2 ? colMid : colA,
          colorB: k === 0 ? colMid : colB,
        });
      }
    }

    this.grassSplatCloud = createGrassSplatCloud(
      grassSplats,
      this.benthicUniforms,
      this.sharedFlowUniform,
      this.sharedNightGlowUniform,
      this.sharedChronoLensUniform,
      this.sharedChronoDataUniform
    );
    this.grassSplatMesh = this.grassSplatCloud.mesh;
    this.group.add(this.grassSplatMesh);

    const mossSplats: TurfSplatDescriptor[] = [];
    for (let i = 0; i < this.mossPlacements.length; i++) {
      const p = this.mossPlacements[i];
      const pal = p.paletteIdx % mossPalette.length;
      const colA = mossBasePalette[pal];
      const colMid = mossPalette[pal];
      const colB = mossTipPalette[pal];
      // Role 0.0: Grounded substrate-hugging basal lichen/moss mat
      mossSplats.push({
        x: p.x,
        y: -6.65,
        z: p.z,
        nx: 0,
        ny: 1,
        nz: 0,
        yaw: p.yaw,
        scaleXZ: p.scaleXZ * 1.18,
        scaleY: p.scaleY,
        seed: p.seed + 0.5,
        layerRole: 0.0,
        preferredW: p.preferredW,
        bioStrength: p.bioStrength * 0.5,
        spreadRadius: 0.0,
        colorA: colA,
        colorB: colMid,
      });
      // Role 0.5: Main plump volumetric cushion puff
      mossSplats.push({
        x: p.x,
        y: -6.65,
        z: p.z,
        nx: 0,
        ny: 1,
        nz: 0,
        yaw: p.yaw + 0.7,
        scaleXZ: p.scaleXZ,
        scaleY: p.scaleY,
        seed: p.seed + 2.9,
        layerRole: 0.5,
        preferredW: p.preferredW,
        bioStrength: p.bioStrength,
        spreadRadius: 0.04,
        colorA: colA,
        colorB: colB,
      });
      // Role 0.58: Secondary asymmetric moss lobe adding organic mound silhouette
      mossSplats.push({
        x: p.x,
        y: -6.65,
        z: p.z,
        nx: 0,
        ny: 1,
        nz: 0,
        yaw: p.yaw + 2.35,
        scaleXZ: p.scaleXZ * 0.86,
        scaleY: p.scaleY * 0.88,
        seed: p.seed + 6.1,
        layerRole: 0.58,
        preferredW: p.preferredW,
        bioStrength: p.bioStrength,
        spreadRadius: 0.14,
        colorA: colA,
        colorB: colB,
      });
      // Role 1.0: Upper sunlit velvet crown lobe with oxygen micro-pearls
      mossSplats.push({
        x: p.x,
        y: -6.65,
        z: p.z,
        nx: 0,
        ny: 1,
        nz: 0,
        yaw: p.yaw - 1.15,
        scaleXZ: p.scaleXZ * 0.84,
        scaleY: p.scaleY * 0.94,
        seed: p.seed + 9.7,
        layerRole: 1.0,
        preferredW: p.preferredW,
        bioStrength: p.bioStrength * 1.4,
        spreadRadius: 0.06,
        colorA: colMid,
        colorB: colB,
      });
    }
    // Enrich hero sea_moss clumps with 5 plush multi-lobe volumetric splats
    for (let h = 0; h < this.mossClumpIndices.length; h++) {
      const spec = catalog[this.mossClumpIndices[h]];
      const colA = new THREE.Color(spec.baseColorHex);
      const colMid = new THREE.Color(spec.bladeColorHex);
      const colB = new THREE.Color(spec.tipColorHex);
      const hScaleXZ = 1.42 + (h % 2) * 0.16;
      const hScaleY = 1.38 + (h % 3) * 0.12;
      const heroRoles = [0.0, 0.48, 0.56, 0.64, 1.0];
      const heroSpreads = [0.0, 0.04, 0.15, 0.16, 0.05];
      for (let k = 0; k < MOSS_SPLATS_PER_HERO; k++) {
        mossSplats.push({
          x: spec.anchorX,
          y: -6.65,
          z: spec.anchorZ,
          nx: 0,
          ny: 1,
          nz: 0,
          yaw: spec.seed * 0.27 + k * 1.38,
          scaleXZ: hScaleXZ * (k === 0 ? 1.24 : 0.96),
          scaleY: hScaleY * (k === 4 ? 1.08 : 0.95),
          seed: spec.seed + k * 13.7,
          layerRole: heroRoles[k],
          preferredW: spec.preferredW,
          bioStrength: spec.bioluminescence * (k === 4 ? 1.4 : 1.0),
          spreadRadius: heroSpreads[k],
          colorA: k === 4 ? colMid : colA,
          colorB: k === 0 ? colMid : colB,
        });
      }
    }

    this.mossSplatCloud = createMossSplatCloud(
      mossSplats,
      this.benthicUniforms,
      this.sharedFlowUniform,
      this.sharedNightGlowUniform,
      this.sharedChronoLensUniform,
      this.sharedChronoDataUniform
    );
    this.mossSplatMesh = this.mossSplatCloud.mesh;
    this.group.add(this.mossSplatMesh);
  }

  /**
   * Anchors every seaweed clump onto live 4D terrain, applies current vector lean,
   * updates cyclical 4D Tau presence (including Chrono-Lens), and adjusts bioluminescence.
   */
  public update(
    elapsedTime: number,
    w: number,
    landscapeProjection?: LandscapeProjection,
    boidSim?: BoidSimulation4D,
    nightGlow: number = 0.2,
    localWResolver?: (x: number, y: number, z: number) => number,
    waterFlow?: { x: number; y: number; z: number }
  ): void {
    const currentW = boidSim ? boidSim.currentTimeW : w;
    const fx = waterFlow ? waterFlow.x : 0.08 + Math.sin(elapsedTime * 0.35) * 0.04;
    const fy = waterFlow ? waterFlow.y : 0.0;
    const fz = waterFlow ? waterFlow.z : Math.cos(elapsedTime * 0.28) * 0.03;

    this.sharedFlowUniform.value.set(fx, fy, fz);
    this.sharedNightGlowUniform.value = nightGlow;
    if (boidSim?.chronoLens?.active) {
      const cl = boidSim.chronoLens;
      this.sharedChronoLensUniform.value.set(cl.x, cl.y, cl.z, cl.radius);
      this.sharedChronoDataUniform.value.set(1.0, currentW, cl.offsetW);
    } else {
      this.sharedChronoDataUniform.value.set(0.0, currentW, 0.0);
    }

    const refreshAnchors =
      Boolean(landscapeProjection) &&
      (!this.anchorsInitialized || Math.abs(currentW - this.lastAnchorW) >= 0.03);
    const frameDt =
      !this.anchorsInitialized || elapsedTime <= 0
        ? 0
        : Math.min(0.05, Math.max(0.001, elapsedTime - this.lastElapsedTime));
    this.lastElapsedTime = elapsedTime;
    const snapAnchors = !this.anchorsInitialized || frameDt === 0;
    const anchorDamp = snapAnchors ? 1.0 : 1.0 - Math.exp(-16.0 * frameDt);

    for (let i = 0; i < this.clumps.length; i++) {
      const c = this.clumps[i];
      const spec = c.spec;

      if (refreshAnchors && landscapeProjection) {
        landscapeProjection.resolveBenthicAnchorPoint(
          spec.anchorX,
          spec.anchorZ,
          undefined,
          this.tmpAnchor
        );
        landscapeProjection.estimateBenthicNormal(
          spec.anchorX,
          spec.anchorZ,
          undefined,
          this.tmpNormal
        );
        // Seaweed grows strongly buoyantly upward (84% world-up) while hugging substrate slope
        this.tmpNormal.lerp(this.tmpUp, 0.84).normalize();
        c.targetBaseQuat.setFromUnitVectors(this.tmpUp, this.tmpNormal);

        c.targetWorldX = this.tmpAnchor.x;
        c.targetWorldY = this.tmpAnchor.y - 0.07;
        c.targetWorldZ = this.tmpAnchor.z;

        if (snapAnchors) {
          c.worldX = c.targetWorldX;
          c.worldY = c.targetWorldY;
          c.worldZ = c.targetWorldZ;
          c.baseQuat.copy(c.targetBaseQuat);
          c.group.position.set(c.worldX, c.worldY, c.worldZ);
          c.group.quaternion.copy(c.baseQuat);
        }
      }

      if (!snapAnchors && this.anchorsInitialized) {
        const dx = c.targetWorldX - c.worldX;
        const dy = c.targetWorldY - c.worldY;
        const dz = c.targetWorldZ - c.worldZ;
        if (Math.abs(dx) + Math.abs(dy) + Math.abs(dz) > 1e-5) {
          c.worldX += dx * anchorDamp;
          c.worldY += dy * anchorDamp;
          c.worldZ += dz * anchorDamp;
          c.baseQuat.slerp(c.targetBaseQuat, anchorDamp);
          c.group.position.set(c.worldX, c.worldY, c.worldZ);
          c.group.quaternion.copy(c.baseQuat);
        }
      }

      const localW = localWResolver
        ? localWResolver(c.worldX, c.worldY + spec.canopyHeight * 0.4, c.worldZ)
        : currentW;

      c.presence = computeWPresence(localW, spec.preferredW, spec.wBandwidth, spec.minPresence);
      const scaleXZ = 0.65 + 0.35 * c.presence;
      const scaleY = 0.44 + 0.56 * c.presence;
      c.scaleY = scaleY;
      c.group.scale.set(scaleXZ, scaleY, scaleXZ);

      c.flowUniform.value.set(fx, fy, fz);
      const pulse = 0.86 + 0.14 * Math.sin(elapsedTime * 1.35 + spec.seed * 0.17);
      c.chlorophyllHealth = Math.min(1.0, (0.52 + 0.48 * c.presence) * pulse);
      c.bioGlowUniform.value =
        spec.bioluminescence * (0.16 + 0.84 * nightGlow) * (0.45 + 0.55 * c.presence) * pulse;
    }

    if (refreshAnchors && landscapeProjection) {
      this.syncMeadowCarpetInstances(
        this.meadowGrassMesh,
        this.grassPlacements,
        landscapeProjection,
        currentW,
        0.88,
        this.grassSplatCloud,
        GRASS_SPLATS_PER_TUFT
      );
      this.syncMeadowCarpetInstances(
        this.meadowMossMesh,
        this.mossPlacements,
        landscapeProjection,
        currentW,
        0.42,
        this.mossSplatCloud,
        MOSS_SPLATS_PER_CUSHION
      );
      this.syncHeroTurfSplats(landscapeProjection);
    }

    if (refreshAnchors) {
      this.lastAnchorW = currentW;
      this.anchorsInitialized = true;
    }
  }

  private syncHeroTurfSplats(landscapeProjection: LandscapeProjection): void {
    if (this.grassSplatCloud) {
      const baseIdx = this.grassPlacements.length * GRASS_SPLATS_PER_TUFT;
      for (let h = 0; h < this.grassClumpIndices.length; h++) {
        const clump = this.clumps[this.grassClumpIndices[h]];
        landscapeProjection.estimateBenthicNormal(
          clump.spec.anchorX,
          clump.spec.anchorZ,
          undefined,
          this.tmpTerrainNormal
        );
        const scaleMod = 0.65 + 0.35 * clump.presence;
        for (let k = 0; k < GRASS_SPLATS_PER_HERO; k++) {
          this.grassSplatCloud.updateInstanceAnchor(
            baseIdx + h * GRASS_SPLATS_PER_HERO + k,
            clump.targetWorldX,
            clump.targetWorldY + 0.04,
            clump.targetWorldZ,
            this.tmpTerrainNormal.x,
            this.tmpTerrainNormal.y,
            this.tmpTerrainNormal.z,
            scaleMod
          );
        }
      }
      this.grassSplatCloud.commitAnchors();
    }

    if (this.mossSplatCloud) {
      const baseIdx = this.mossPlacements.length * MOSS_SPLATS_PER_CUSHION;
      for (let h = 0; h < this.mossClumpIndices.length; h++) {
        const clump = this.clumps[this.mossClumpIndices[h]];
        landscapeProjection.estimateBenthicNormal(
          clump.spec.anchorX,
          clump.spec.anchorZ,
          undefined,
          this.tmpTerrainNormal
        );
        const scaleMod = 0.72 + 0.28 * clump.presence;
        for (let k = 0; k < MOSS_SPLATS_PER_HERO; k++) {
          this.mossSplatCloud.updateInstanceAnchor(
            baseIdx + h * MOSS_SPLATS_PER_HERO + k,
            clump.targetWorldX,
            clump.targetWorldY + 0.05,
            clump.targetWorldZ,
            this.tmpTerrainNormal.x,
            this.tmpTerrainNormal.y,
            this.tmpTerrainNormal.z,
            scaleMod
          );
        }
      }
      this.mossSplatCloud.commitAnchors();
    }
  }

  private syncMeadowCarpetInstances(
    mesh: THREE.InstancedMesh,
    placements: MeadowTuftPlacement[],
    landscapeProjection: LandscapeProjection,
    currentW: number,
    upBias: number,
    splatCloud?: TurfSplatCloud,
    splatsPerPlacement: number = 0
  ): void {
    if (!mesh || placements.length === 0) return;
    for (let i = 0; i < placements.length; i++) {
      const p = placements[i];
      landscapeProjection.resolveBenthicAnchorPoint(p.x, p.z, undefined, this.tmpAnchor);
      landscapeProjection.estimateBenthicNormal(p.x, p.z, undefined, this.tmpTerrainNormal);
      this.tmpNormal.copy(this.tmpTerrainNormal).lerp(this.tmpUp, upBias).normalize();
      this.tmpQuat.setFromUnitVectors(this.tmpUp, this.tmpNormal);
      this.tmpYawQuat.setFromAxisAngle(this.tmpUp, p.yaw);
      this.tmpQuat.multiply(this.tmpYawQuat);

      const presence = computeWPresence(currentW, p.preferredW, 56, 0.68);
      const scaleMod = 0.72 + 0.28 * presence;
      this.tmpPos.set(this.tmpAnchor.x, this.tmpAnchor.y - 0.03, this.tmpAnchor.z);
      this.tmpScale.set(p.scaleXZ * scaleMod, p.scaleY * scaleMod, p.scaleXZ * scaleMod);
      this.tmpMatrix.compose(this.tmpPos, this.tmpQuat, this.tmpScale);
      mesh.setMatrixAt(i, this.tmpMatrix);

      if (splatCloud && splatsPerPlacement > 0) {
        const sBase = i * splatsPerPlacement;
        for (let k = 0; k < splatsPerPlacement; k++) {
          splatCloud.updateInstanceAnchor(
            sBase + k,
            this.tmpAnchor.x,
            this.tmpAnchor.y - 0.015,
            this.tmpAnchor.z,
            this.tmpTerrainNormal.x,
            this.tmpTerrainNormal.y,
            this.tmpTerrainNormal.z,
            scaleMod
          );
        }
      }
    }
    mesh.instanceMatrix.needsUpdate = true;
  }

  public getExclusionZones(): readonly SeaweedExclusionZone[] {
    return this.exclusionZones;
  }

  public raycast(ray: THREE.Ray): { clump: SeaweedClumpState; score: number } | null {
    let best: SeaweedClumpState | null = null;
    let bestScore = Infinity;
    const tmpCenter = new THREE.Vector3();

    for (let i = 0; i < this.clumps.length; i++) {
      const c = this.clumps[i];
      const effH = c.spec.canopyHeight * c.scaleY;
      tmpCenter.set(c.worldX, c.worldY + effH * 0.45, c.worldZ);
      const distToRay = ray.distanceToPoint(tmpCenter);
      const hitRadius = Math.max(0.65, c.spec.footprintRadius * 1.45, effH * 0.32);
      if (distToRay < hitRadius) {
        const depthDist = ray.origin.distanceTo(tmpCenter);
        const score = distToRay * 2.5 + depthDist * 0.35;
        if (score < bestScore) {
          bestScore = score;
          best = c;
        }
      }
    }

    return best ? { clump: best, score: bestScore } : null;
  }

  public toInspectedOrganism(clump: SeaweedClumpState): InspectedOrganism {
    const spec = clump.spec;
    const state =
      clump.presence > 0.85
        ? 'Peak Photosynthetic Canopy'
        : clump.presence > 0.60
        ? 'Current-Swept Growth'
        : '4D Dormant Holdfast';

    const formLabel = spec.growthForm.replace(/_/g, ' ');
    const substrateLabel = spec.substrate.replace(/_/g, ' ');
    const effHeight = parseFloat((spec.canopyHeight * clump.scaleY).toFixed(2));

    const category =
      spec.growthForm === 'ribbon_eelgrass'
        ? 'Marine Angiosperm · Sea-Grass Meadow'
        : spec.growthForm === 'sea_moss'
        ? 'Velvet Turf · Benthic Sea-Moss'
        : 'Macroalgae · Benthic Flora';

    return {
      id: spec.id,
      type: 'seaweed',
      name: spec.commonName,
      scientificName: spec.scientificName,
      category,
      description: `${spec.morphologyLabel} (${formLabel}) rooted in ${substrateLabel}, flourishing near τ = ${spec.preferredW}.`,
      x: clump.worldX,
      y: clump.worldY + effHeight * 0.45,
      z: clump.worldZ,
      vx: clump.flowUniform.value.x,
      vy: 0,
      vz: clump.flowUniform.value.z,
      speed: parseFloat(Math.hypot(clump.flowUniform.value.x, clump.flowUniform.value.z).toFixed(2)),
      w: parseFloat(spec.preferredW.toFixed(1)),
      scale: parseFloat(clump.scaleY.toFixed(2)),
      state,
      energy: Math.round(64 + clump.presence * 36),
      alertness: 0,
      colorHex: spec.tipColorHex,
      seaweedBiology: {
        growthForm: spec.growthForm,
        morphologyLabel: spec.morphologyLabel,
        substrate: spec.substrate,
        bladeCount: spec.bladeCount,
        canopyHeightM: effHeight,
        chlorophyllPct: Math.round(clump.chlorophyllHealth * 100),
        buoyancyBladders: spec.buoyancyBladders,
        baseColorHex: spec.baseColorHex,
        bladeColorHex: spec.bladeColorHex,
        tipColorHex: spec.tipColorHex,
      },
    };
  }

  public getMicroTextures(): THREE.Texture[] {
    const out: THREE.Texture[] = [];
    for (const set of [this.floraMaps.foliage, this.floraMaps.grass, this.floraMaps.stipe]) {
      if (set.map) out.push(set.map);
      out.push(set.normalMap);
      if (set.roughnessMap) out.push(set.roughnessMap);
      if (set.bumpMap) out.push(set.bumpMap);
    }
    return out;
  }

  public dispose(): void {
    for (let i = 0; i < this.geometries.length; i++) {
      this.geometries[i].dispose();
    }
    for (let i = 0; i < this.materials.length; i++) {
      this.materials[i].dispose();
    }
    for (const tex of this.getMicroTextures()) {
      tex.dispose();
    }
    this.grassSplatCloud?.dispose();
    this.mossSplatCloud?.dispose();
    this.group.parent?.remove(this.group);
  }
}
