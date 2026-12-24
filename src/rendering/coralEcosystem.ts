/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { computeWPresence } from '../biome/BiomeField4D';
import { LandscapeProjection } from '../landscape/LandscapeProjection';
import { BoidSimulation4D, Obstacle3D } from '../simulation/boids4D';
import { InspectedOrganism } from '../types';
import { BenthicCausticUniforms } from './sandTexture';
import { createCoralSkeletonMaps } from './surfaceMaps';
import { GLSL_CEL_SHADING } from './smoothMath';
import {
  InternalWaveField,
  InternalWaveSample,
  createEmptyInternalWaveSample,
} from '../space/fields/InternalWaveField';

export type CoralGrowthForm =
  | 'staghorn_cluster'
  | 'table_plate'
  | 'pillar_finger'
  | 'scroll_chalice'
  | 'organ_pipe'
  | 'brain_boulder'
  | 'lacy_sea_fan';

export interface CoralColonySpec {
  id: string;
  commonName: string;
  scientificName: string;
  growthForm: CoralGrowthForm;
  morphologyLabel: string;
  substrate: string;
  anchorX: number;
  anchorZ: number;
  preferredW: number;
  wBandwidth: number;
  minPresence: number;
  sizeScale: number;
  hullRadiusXZ: number;
  hullHeight: number;
  fluorescence: number;
  calcification: number;
  skeletonColorHex: string;
  coralliteColorHex: string;
  polypTipColorHex: string;
  seed: number;
}

export interface CoralColonyState {
  spec: CoralColonySpec;
  group: THREE.Group;
  worldX: number;
  worldY: number;
  worldZ: number;
  targetWorldX: number;
  targetWorldY: number;
  targetWorldZ: number;
  presence: number;
  polypExtension: number;
  baseScaleY: number;
  isFan: boolean;
  fanYaw: number;
  baseQuat: THREE.Quaternion;
  targetBaseQuat: THREE.Quaternion;
  polypGlowUniform: { value: number };
}

export interface CoralExclusionZone {
  x: number;
  z: number;
  radius: number;
}

function seededRand(seed: number): number {
  const s = Math.sin(seed * 12.9898 + 78.233) * 43758.5453123;
  return s - Math.floor(s);
}

/**
 * Attaches benthic water caustics, overhead bloom canopy shadows, biome tinting,
 * and subtle polyp bioluminescence driven by per-vertex attributes (`aCoralEmissive`, `aCoralGlowParams`)
 * so all 18 coral colonies share compiled WebGL programs across 3 materials instead of 36.
 */
function bindSharedCoralShader(
  mat: THREE.MeshStandardMaterial,
  benthicUniforms: BenthicCausticUniforms,
  sharedNightGlowUniform: { value: number }
): void {
  mat.customProgramCacheKey = () => 'coral-gpu-shared-v2';
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = benthicUniforms.uTime;
    shader.uniforms.uCausticStrength = benthicUniforms.uCausticStrength;
    shader.uniforms.uTurbidity = benthicUniforms.uTurbidity;
    shader.uniforms.uClarity = benthicUniforms.uClarity;
    shader.uniforms.uBiomeRockTint = benthicUniforms.uBiomeRockTint!;
    shader.uniforms.uBiomeCausticTint = benthicUniforms.uBiomeCausticTint!;
    shader.uniforms.uColumnFieldTex = benthicUniforms.uColumnFieldTex!;
    shader.uniforms.uTankBoundsXZ = benthicUniforms.uTankBoundsXZ!;
    shader.uniforms.uNightGlow = sharedNightGlowUniform;

    shader.vertexShader = `
      attribute vec3 aCoralEmissive;
      attribute vec2 aCoralGlowParams;
      uniform float uTime;
      uniform float uNightGlow;
      varying vec3 vWorldPosCoral;
      varying vec3 vCoralWorldNorm;
      varying float vLocalYCoral;
      varying vec3 vCoralEmissive;
      varying float vCoralGlow;
      ${shader.vertexShader}
    `.replace(
      '#include <worldpos_vertex>',
      `
      #include <worldpos_vertex>
      vLocalYCoral = transformed.y;
      vWorldPosCoral = (modelMatrix * vec4(transformed, 1.0)).xyz;
      vCoralWorldNorm = normalize(mat3(modelMatrix) * objectNormal);
      vCoralEmissive = aCoralEmissive;
      float cScalePresence = clamp(length(modelMatrix[1].xyz) * 1.05, 0.40, 1.0);
      float cPolypPulse = 0.84 + 0.16 * sin(uTime * 1.6 + aCoralGlowParams.y);
      vCoralGlow = aCoralGlowParams.x * (0.18 + 0.82 * uNightGlow) * (0.4 + 0.6 * cScalePresence) * cPolypPulse;
      `
    );

    shader.fragmentShader = `
      varying vec3 vWorldPosCoral;
      varying vec3 vCoralWorldNorm;
      varying float vLocalYCoral;
      varying vec3 vCoralEmissive;
      varying float vCoralGlow;
      uniform float uTime;
      uniform float uCausticStrength;
      uniform float uTurbidity;
      uniform float uClarity;
      uniform vec3 uBiomeRockTint;
      uniform vec3 uBiomeCausticTint;
      uniform sampler2D uColumnFieldTex;
      uniform vec4 uTankBoundsXZ;

      float hashCoral(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
      }

      float smoothNoiseCoral(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        float a = hashCoral(i);
        float b = hashCoral(i + vec2(1.0, 0.0));
        float c = hashCoral(i + vec2(0.0, 1.0));
        float d = hashCoral(i + vec2(1.0, 1.0));
        return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
      }

      float causticRibbonsCoral(vec2 p, float t) {
        vec2 uv1 = p * 0.45 + vec2(t * 0.14, t * 0.09);
        vec2 uv2 = p * 0.52 - vec2(t * 0.11, -t * 0.16);
        float n1 = smoothNoiseCoral(uv1);
        float n2 = smoothNoiseCoral(uv2);
        return pow(abs(sin(n1 * 6.28 + n2 * 6.28)), 3.2);
      }

      ${GLSL_CEL_SHADING}
      ${shader.fragmentShader}
    `
      .replace(
        '#include <emissivemap_fragment>',
        `
        #include <emissivemap_fragment>
        totalEmissiveRadiance += vCoralEmissive;
        `
      )
      .replace(
        '#include <dithering_fragment>',
        `
        vec2 coralColUv = clamp((vWorldPosCoral.xz - uTankBoundsXZ.xy) * uTankBoundsXZ.zw, 0.001, 0.999);
        vec4 coralColSample = texture2D(uColumnFieldTex, coralColUv);
        float coralBloomShade = coralColSample.r;
        float coralSiltShade = coralColSample.g;

        vec3 coralTint = mix(vec3(1.0), uBiomeRockTint, 0.34);
        gl_FragColor.rgb *= coralTint;
        gl_FragColor.rgb *= mix(vec3(1.0), vec3(0.80, 0.92, 0.84), clamp(coralBloomShade * 0.55, 0.0, 0.50));

        float cPat = causticRibbonsCoral(vWorldPosCoral.xz + vWorldPosCoral.yy * 0.3, uTime * 0.8);
        float cAtt = (1.0 - uTurbidity * 0.65) * uCausticStrength * uClarity;
        cAtt *= clamp(1.0 - coralBloomShade * 0.7 - coralSiltShade * 0.4, 0.15, 1.0);
        gl_FragColor.rgb += uBiomeCausticTint * (cPat * cAtt * 0.18);

        float tipFactor = clamp(smoothstep(0.18, 1.15, vLocalYCoral), 0.15, 1.0);
        gl_FragColor.rgb += gl_FragColor.rgb * (vCoralGlow * tipFactor * 0.85);

        vec3 coralV = normalize(cameraPosition - vWorldPosCoral);
        vec3 coralN = normalize(vCoralWorldNorm);
        if (!gl_FrontFacing) coralN = -coralN;
        float coralNdotV = max(0.0, dot(coralN, coralV));
        gl_FragColor.rgb = applyCelLuminance(gl_FragColor.rgb, 3.5, 0.46, 0.14);
        gl_FragColor.rgb = applyCelContour(gl_FragColor.rgb, coralNdotV, 0.28, 0.085, 0.46, vec3(0.015, 0.028, 0.052));

        #include <dithering_fragment>
        `
      );
  };
}

/**
 * Returns 18 curated stony, table, pillar, scroll, organ-pipe, brain, and sea-fan coral colonies
 * placed strictly in verified collision-free reef & seabed pockets across the entire aquarium.
 */
export function buildCoralColonyCatalog(): CoralColonySpec[] {
  const relativeScale = 1.35;
  const catalog: CoralColonySpec[] = [
    {
      id: 'CORAL_TABLE_SUNBURST',
      commonName: 'Sunburst Tiered Table Coral',
      scientificName: 'Acropora hyacinthus',
      growthForm: 'table_plate',
      morphologyLabel: 'Tiered Horizontal Shelf / Sunburst Growth Rim',
      substrate: 'central_coral_rubble',
      anchorX: -2.6,
      anchorZ: 0.4,
      preferredW: 14,
      wBandwidth: 48,
      minPresence: 0.68,
      sizeScale: 1.0,
      hullRadiusXZ: 0.72,
      hullHeight: 0.95,
      fluorescence: 0.55,
      calcification: 0.92,
      skeletonColorHex: '#5b3a2e',
      coralliteColorHex: '#e06336',
      polypTipColorHex: '#fde047',
      seed: 101,
    },
    {
      id: 'CORAL_STAGHORN_CRIMSON',
      commonName: 'Crimson Forked Staghorn Coral',
      scientificName: 'Acropora cervicornis',
      growthForm: 'staghorn_cluster',
      morphologyLabel: 'Dichotomous Antler Branches / Rose Axial Tips',
      substrate: 'western_shelf_sand',
      anchorX: -12.6,
      anchorZ: 4.4,
      preferredW: 24,
      wBandwidth: 46,
      minPresence: 0.65,
      sizeScale: 1.05,
      hullRadiusXZ: 0.72,
      hullHeight: 1.35,
      fluorescence: 0.62,
      calcification: 0.88,
      skeletonColorHex: '#4f1d28',
      coralliteColorHex: '#e11d48',
      polypTipColorHex: '#fda4af',
      seed: 202,
    },
    {
      id: 'CORAL_PILLAR_CATHEDRAL',
      commonName: 'Cathedral Pillar Coral',
      scientificName: 'Dendrogyra cylindrus',
      growthForm: 'pillar_finger',
      morphologyLabel: 'Clustered Calcareous Spires / Jade Polyp Crown',
      substrate: 'eastern_shelf_rubble',
      anchorX: 12.2,
      anchorZ: 2.0,
      preferredW: 32,
      wBandwidth: 48,
      minPresence: 0.66,
      sizeScale: 1.0,
      hullRadiusXZ: 0.64,
      hullHeight: 1.55,
      fluorescence: 0.50,
      calcification: 0.95,
      skeletonColorHex: '#3c4a3e',
      coralliteColorHex: '#0d9488',
      polypTipColorHex: '#a7f3d0',
      seed: 303,
    },
    {
      id: 'CORAL_SCROLL_ROSE',
      commonName: 'Ruffled Rose Scroll Coral',
      scientificName: 'Montipora capricornis',
      growthForm: 'scroll_chalice',
      morphologyLabel: 'Spiraling Whorled Folio Plates / Peach Margin',
      substrate: 'central_lagoon_sand',
      anchorX: -3.8,
      anchorZ: 4.6,
      preferredW: 18,
      wBandwidth: 44,
      minPresence: 0.56,
      sizeScale: 0.98,
      hullRadiusXZ: 0.64,
      hullHeight: 0.82,
      fluorescence: 0.66,
      calcification: 0.86,
      skeletonColorHex: '#5e233b',
      coralliteColorHex: '#db2777',
      polypTipColorHex: '#fed7aa',
      seed: 404,
    },
    {
      id: 'CORAL_ORGAN_PIPE_RUBY',
      commonName: 'Ruby Organ-Pipe Coral',
      scientificName: 'Tubipora musica',
      growthForm: 'organ_pipe',
      morphologyLabel: 'Crimson Stolon Tubes / Emerald Star Polyps',
      substrate: 'western_reef_margin',
      anchorX: -6.2,
      anchorZ: -1.6,
      preferredW: 22,
      wBandwidth: 50,
      minPresence: 0.64,
      sizeScale: 0.94,
      hullRadiusXZ: 0.56,
      hullHeight: 0.95,
      fluorescence: 0.58,
      calcification: 0.90,
      skeletonColorHex: '#6b121b',
      coralliteColorHex: '#b91c1c',
      polypTipColorHex: '#6ee7b7',
      seed: 505,
    },
    {
      id: 'CORAL_BRAIN_SOLAR',
      commonName: 'Solaris Grooved Brain Coral',
      scientificName: 'Symphyllia agaricia',
      growthForm: 'brain_boulder',
      morphologyLabel: 'Deep Meandering Valleys / Golden Ridge Crests',
      substrate: 'eastern_lagoon_sand',
      anchorX: 9.4,
      anchorZ: 4.6,
      preferredW: 8,
      wBandwidth: 50,
      minPresence: 0.70,
      sizeScale: 0.98,
      hullRadiusXZ: 0.66,
      hullHeight: 0.85,
      fluorescence: 0.48,
      calcification: 0.96,
      skeletonColorHex: '#263a2c',
      coralliteColorHex: '#d97706',
      polypTipColorHex: '#fef08a',
      seed: 606,
    },
    {
      id: 'CORAL_SEA_FAN_VIOLET',
      commonName: 'Royal Purple Lace Sea Fan',
      scientificName: 'Gorgonia ventalina',
      growthForm: 'lacy_sea_fan',
      morphologyLabel: 'Anastomosing Gorgonian Fan Lattice / Indigo-Pink',
      substrate: 'western_deep_flank',
      anchorX: -9.0,
      anchorZ: -4.6,
      preferredW: 46,
      wBandwidth: 44,
      minPresence: 0.52,
      sizeScale: 1.0,
      hullRadiusXZ: 0.60,
      hullHeight: 1.48,
      fluorescence: 0.72,
      calcification: 0.74,
      skeletonColorHex: '#2e1065',
      coralliteColorHex: '#7c3aed',
      polypTipColorHex: '#f0abfc',
      seed: 707,
    },
    {
      id: 'CORAL_STAGHORN_AQUA',
      commonName: 'Turquoise Ice Staghorn Coral',
      scientificName: 'Acropora formosa',
      growthForm: 'staghorn_cluster',
      morphologyLabel: 'Tapering Forked Spires / Glacial Cyan Tips',
      substrate: 'central_trench_flank',
      anchorX: -2.2,
      anchorZ: -4.7,
      preferredW: 30,
      wBandwidth: 48,
      minPresence: 0.62,
      sizeScale: 0.96,
      hullRadiusXZ: 0.64,
      hullHeight: 1.28,
      fluorescence: 0.68,
      calcification: 0.89,
      skeletonColorHex: '#133a47',
      coralliteColorHex: '#0284c7',
      polypTipColorHex: '#67e8f9',
      seed: 808,
    },
    {
      id: 'CORAL_CHALICE_ABYSSAL',
      commonName: 'Abyssal Neon Chalice Coral',
      scientificName: 'Echinophyllia aspera',
      growthForm: 'scroll_chalice',
      morphologyLabel: 'Fluted Bioluminescent Cup / Electric Rim',
      substrate: 'eastern_trench_flank',
      anchorX: 7.4,
      anchorZ: -4.7,
      preferredW: 76,
      wBandwidth: 34,
      minPresence: 0.28,
      sizeScale: 0.96,
      hullRadiusXZ: 0.60,
      hullHeight: 0.78,
      fluorescence: 0.94,
      calcification: 0.84,
      skeletonColorHex: '#1e1b4b',
      coralliteColorHex: '#4f46e5',
      polypTipColorHex: '#22d3ee',
      seed: 909,
    },
    {
      id: 'CORAL_TABLE_EMERALD',
      commonName: 'Emerald Pagoda Shelf Coral',
      scientificName: 'Acropora clathrata',
      growthForm: 'table_plate',
      morphologyLabel: 'Overlapping Jade Terraces / Chartreuse Rim',
      substrate: 'western_shelf_sand',
      anchorX: -12.6,
      anchorZ: -1.2,
      preferredW: 38,
      wBandwidth: 46,
      minPresence: 0.58,
      sizeScale: 0.94,
      hullRadiusXZ: 0.62,
      hullHeight: 0.92,
      fluorescence: 0.60,
      calcification: 0.91,
      skeletonColorHex: '#0b3b2c',
      coralliteColorHex: '#10b981',
      polypTipColorHex: '#bef264',
      seed: 1010,
    },
    {
      id: 'CORAL_FINGER_ORANGE',
      commonName: 'Tangerine Finger Porites',
      scientificName: 'Porites compressa',
      growthForm: 'pillar_finger',
      morphologyLabel: 'Rounded Clubbed Columns / Coral-Amber',
      substrate: 'eastern_reef_rubble',
      anchorX: 9.8,
      anchorZ: -1.2,
      preferredW: 12,
      wBandwidth: 52,
      minPresence: 0.68,
      sizeScale: 0.84,
      hullRadiusXZ: 0.48,
      hullHeight: 1.15,
      fluorescence: 0.52,
      calcification: 0.94,
      skeletonColorHex: '#522616',
      coralliteColorHex: '#f97316',
      polypTipColorHex: '#fde68a',
      seed: 1111,
    },
    {
      id: 'CORAL_ORGAN_PIPE_CYAN',
      commonName: 'Twilight Star-Pipe Coral',
      scientificName: 'Clavularia viridis',
      growthForm: 'organ_pipe',
      morphologyLabel: 'Amethyst Calyx Tubes / Neon Cyan Starbursts',
      substrate: 'western_shelf_rubble',
      anchorX: -7.8,
      anchorZ: -0.8,
      preferredW: 66,
      wBandwidth: 38,
      minPresence: 0.34,
      sizeScale: 0.84,
      hullRadiusXZ: 0.46,
      hullHeight: 0.84,
      fluorescence: 0.88,
      calcification: 0.82,
      skeletonColorHex: '#311042',
      coralliteColorHex: '#7e22ce',
      polypTipColorHex: '#38bdf8',
      seed: 1212,
    },
    {
      id: 'CORAL_BRAIN_AMETHYST',
      commonName: 'Amethyst Labyrinth Brain Coral',
      scientificName: 'Diploria labyrinthiformis',
      growthForm: 'brain_boulder',
      morphologyLabel: 'Deep Plum Septa Valleys / Violet-Mint Crests',
      substrate: 'eastern_lagoon_sand',
      anchorX: 13,
      anchorZ: 3.6,
      preferredW: 58,
      wBandwidth: 44,
      minPresence: 0.54,
      sizeScale: 0.82,
      hullRadiusXZ: 0.48,
      hullHeight: 0.72,
      fluorescence: 0.74,
      calcification: 0.95,
      skeletonColorHex: '#2e1045',
      coralliteColorHex: '#9333ea',
      polypTipColorHex: '#5eead4',
      seed: 1313,
    },
    {
      id: 'CORAL_SEA_FAN_SCARLET',
      commonName: 'Scarlet Lattice Sea Fan',
      scientificName: 'Melithaea ochracea',
      growthForm: 'lacy_sea_fan',
      morphologyLabel: 'Crimson-Gold Interwoven Gorgonian Lattice',
      substrate: 'western_shelf_sand',
      anchorX: -11.6,
      anchorZ: 0.6,
      preferredW: 16,
      wBandwidth: 50,
      minPresence: 0.64,
      sizeScale: 0.84,
      hullRadiusXZ: 0.46,
      hullHeight: 1.24,
      fluorescence: 0.56,
      calcification: 0.76,
      skeletonColorHex: '#63141c',
      coralliteColorHex: '#ef4444',
      polypTipColorHex: '#fbbf24',
      seed: 1414,
    },
    {
      id: 'CORAL_CHALICE_ORCHID',
      commonName: 'Orchid Scroll Cup Coral',
      scientificName: 'Turbinaria mesenterina',
      growthForm: 'scroll_chalice',
      morphologyLabel: 'Nested Orchid-Violet Petal Cups / Lime Rim',
      substrate: 'central_coral_rubble',
      anchorX: 0.6,
      anchorZ: 1.2,
      preferredW: 48,
      wBandwidth: 44,
      minPresence: 0.56,
      sizeScale: 0.82,
      hullRadiusXZ: 0.46,
      hullHeight: 0.68,
      fluorescence: 0.72,
      calcification: 0.88,
      skeletonColorHex: '#3b154d',
      coralliteColorHex: '#a855f7',
      polypTipColorHex: '#bef264',
      seed: 1515,
    },
    {
      id: 'CORAL_STAGHORN_GOLD',
      commonName: 'Sunfire Acropora Thicket',
      scientificName: 'Acropora florida',
      growthForm: 'staghorn_cluster',
      morphologyLabel: 'Branched Coral Cluster / Peach-Gold Verrucae',
      substrate: 'central_east_sand',
      anchorX: 3.4,
      anchorZ: 2.4,
      preferredW: 28,
      wBandwidth: 48,
      minPresence: 0.62,
      sizeScale: 0.82,
      hullRadiusXZ: 0.48,
      hullHeight: 1.05,
      fluorescence: 0.60,
      calcification: 0.90,
      skeletonColorHex: '#59281a',
      coralliteColorHex: '#fb7185',
      polypTipColorHex: '#fde047',
      seed: 1616,
    },
    {
      id: 'CORAL_PILLAR_BIOLUM',
      commonName: 'Abyssal Lantern Pillar Coral',
      scientificName: 'Stylophora pistillata',
      growthForm: 'pillar_finger',
      morphologyLabel: 'Deep Reef Columns / Phosphorescent Opal Crowns',
      substrate: 'trench_flank',
      anchorX: 2.6,
      anchorZ: -4.7,
      preferredW: 84,
      wBandwidth: 34,
      minPresence: 0.26,
      sizeScale: 0.84,
      hullRadiusXZ: 0.46,
      hullHeight: 1.18,
      fluorescence: 0.96,
      calcification: 0.87,
      skeletonColorHex: '#15253d',
      coralliteColorHex: '#3b82f6',
      polypTipColorHex: '#e879f9',
      seed: 1717,
    },
    {
      id: 'CORAL_TABLE_PLUM',
      commonName: 'Velvet Plum Shelf Coral',
      scientificName: 'Montipora foliosa',
      growthForm: 'table_plate',
      morphologyLabel: 'Sculpted Plum Terrace / Aquamarine Rim',
      substrate: 'central_lagoon_sand',
      anchorX: -1.8,
      anchorZ: 2.4,
      preferredW: 62,
      wBandwidth: 42,
      minPresence: 0.44,
      sizeScale: 0.80,
      hullRadiusXZ: 0.45,
      hullHeight: 0.72,
      fluorescence: 0.76,
      calcification: 0.89,
      skeletonColorHex: '#3a1638',
      coralliteColorHex: '#c026d3',
      polypTipColorHex: '#5eead4',
      seed: 1818,
    },
  ];
  return catalog.map((spec) => ({
    ...spec,
    // Scale geometry and its ecological/collision footprint together.
    sizeScale: spec.sizeScale * relativeScale,
    hullRadiusXZ: spec.hullRadiusXZ * relativeScale,
    hullHeight: spec.hullHeight * relativeScale,
  }));
}

/**
 * Procedurally constructs and manages 18 multi-morphology coral colonies across the aquarium,
 * with benthic substrate grounding, caustics, 4D Tau evolution, Chrono-Lens response,
 * boid collision hulls, and click-to-inspect coral dossiers.
 */
export class CoralEcosystem {
  public readonly group: THREE.Group;
  public readonly colonies: CoralColonyState[] = [];

  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly materials: THREE.Material[] = [];
  private readonly obstacleHulls: Obstacle3D[] = [];
  private readonly exclusionZones: CoralExclusionZone[] = [];

  private readonly tmpAnchor = { x: 0, y: 0, z: 0 };
  private readonly tmpNormal = new THREE.Vector3(0, 1, 0);
  private readonly tmpUp = new THREE.Vector3(0, 1, 0);
  private readonly tmpQuat = new THREE.Quaternion();

  private readonly sharedNightGlowUniform = { value: 0.2 };
  private readonly sharedSkeletonFrontMat: THREE.MeshStandardMaterial;
  private readonly sharedSkeletonDoubleMat: THREE.MeshStandardMaterial;
  private readonly sharedPolypMat: THREE.MeshStandardMaterial;
  private lastAnchorW: number = -999999;
  private anchorsInitialized: boolean = false;
  private lastElapsedTime: number = 0;
  private readonly iwSample: InternalWaveSample = createEmptyInternalWaveSample();

  constructor(
    parentGroup: THREE.Group,
    rockTexture: THREE.Texture,
    _rockBumpTexture: THREE.Texture,
    benthicUniforms: BenthicCausticUniforms,
    coralMaps?: { normalMap: THREE.Texture; roughnessMap?: THREE.Texture }
  ) {
    this.group = new THREE.Group();
    this.group.name = 'coralEcosystem';

    const resolvedMaps = coralMaps ?? createCoralSkeletonMaps(256);

    this.sharedSkeletonFrontMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        vertexColors: true,
        map: rockTexture,
        normalMap: resolvedMaps.normalMap,
        normalScale: new THREE.Vector2(1.05, 1.05),
        roughnessMap: resolvedMaps.roughnessMap,
        roughness: 0.84,
        metalness: 0.05,
        emissive: 0x000000,
        emissiveIntensity: 1.0,
        side: THREE.FrontSide,
      })
    );
    bindSharedCoralShader(this.sharedSkeletonFrontMat, benthicUniforms, this.sharedNightGlowUniform);

    this.sharedSkeletonDoubleMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        vertexColors: true,
        map: rockTexture,
        normalMap: resolvedMaps.normalMap,
        normalScale: new THREE.Vector2(1.05, 1.05),
        roughnessMap: resolvedMaps.roughnessMap,
        roughness: 0.84,
        metalness: 0.05,
        emissive: 0x000000,
        emissiveIntensity: 1.0,
        side: THREE.DoubleSide,
      })
    );
    bindSharedCoralShader(this.sharedSkeletonDoubleMat, benthicUniforms, this.sharedNightGlowUniform);

    this.sharedPolypMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        vertexColors: true,
        normalMap: resolvedMaps.normalMap,
        normalScale: new THREE.Vector2(0.42, 0.42),
        roughness: 0.36,
        metalness: 0.06,
        emissive: 0x000000,
        emissiveIntensity: 1.0,
      })
    );
    bindSharedCoralShader(this.sharedPolypMat, benthicUniforms, this.sharedNightGlowUniform);

    const catalog = buildCoralColonyCatalog();

    for (let i = 0; i < catalog.length; i++) {
      const spec = catalog[i];
      const polypGlowUniform = { value: spec.fluorescence * 0.25 };
      const colonyGroup = this.buildColonyGroup(spec);

      colonyGroup.position.set(spec.anchorX, -6.65, spec.anchorZ);
      this.group.add(colonyGroup);

      const fanYaw = (seededRand(spec.seed + 9) - 0.5) * 1.4;
      if (spec.growthForm === 'lacy_sea_fan') {
        colonyGroup.rotation.y = fanYaw;
      }

      this.colonies.push({
        spec,
        group: colonyGroup,
        worldX: spec.anchorX,
        worldY: -6.65,
        worldZ: spec.anchorZ,
        targetWorldX: spec.anchorX,
        targetWorldY: -6.65,
        targetWorldZ: spec.anchorZ,
        presence: 1.0,
        polypExtension: 0.85,
        baseScaleY: 1.0,
        isFan: spec.growthForm === 'lacy_sea_fan',
        fanYaw,
        baseQuat: new THREE.Quaternion(),
        targetBaseQuat: new THREE.Quaternion(),
        polypGlowUniform,
      });

      this.obstacleHulls.push({
        id: spec.id,
        x: spec.anchorX,
        y: -6.65 + spec.hullHeight * 0.5,
        z: spec.anchorZ,
        rx: spec.hullRadiusXZ,
        ry: spec.hullHeight * 0.55,
        rz: spec.hullRadiusXZ,
        repelStrength: 1.05,
      });

      this.exclusionZones.push({
        x: spec.anchorX,
        z: spec.anchorZ,
        radius: spec.hullRadiusXZ + 0.55,
      });
    }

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

  private applyVerticalGradientVertexColors(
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
    const cOut = new THREE.Color();
    const span = Math.max(0.1, maxY - minY);

    for (let i = 0; i < pos.count; i++) {
      const t = Math.max(0, Math.min(1, (pos.getY(i) - minY) / span));
      if (t < 0.55) {
        cOut.copy(cBase).lerp(cMid, t / 0.55);
      } else {
        cOut.copy(cMid).lerp(cTip, (t - 0.55) / 0.45);
      }
      colors[i * 3 + 0] = cOut.r;
      colors[i * 3 + 1] = cOut.g;
      colors[i * 3 + 2] = cOut.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  }

  private mergeBucketGeometry(
    meshes: THREE.Mesh[],
    fallbackColor: THREE.Color,
    emissiveColor: THREE.Color,
    glowWeight: number,
    seedPhase: number
  ): THREE.BufferGeometry | null {
    if (meshes.length === 0) return null;
    const parts: THREE.BufferGeometry[] = [];
    const allowedAttrs = new Set(['position', 'normal', 'uv', 'color', 'aCoralEmissive', 'aCoralGlowParams']);

    for (let i = 0; i < meshes.length; i++) {
      const m = meshes[i];
      const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
      g.applyMatrix4(m.matrixWorld);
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

      const emArr = new Float32Array(vCount * 3);
      const glArr = new Float32Array(vCount * 2);
      for (let k = 0; k < vCount; k++) {
        emArr[k * 3 + 0] = emissiveColor.r;
        emArr[k * 3 + 1] = emissiveColor.g;
        emArr[k * 3 + 2] = emissiveColor.b;
        glArr[k * 2 + 0] = glowWeight;
        glArr[k * 2 + 1] = seedPhase;
      }
      g.setAttribute('aCoralEmissive', new THREE.BufferAttribute(emArr, 3));
      g.setAttribute('aCoralGlowParams', new THREE.BufferAttribute(glArr, 2));

      for (const attrName of Object.keys(g.attributes)) {
        if (!allowedAttrs.has(attrName)) {
          g.deleteAttribute(attrName);
        }
      }
      parts.push(g);
    }

    const merged = mergeGeometries(parts, false);
    for (let i = 0; i < parts.length; i++) {
      parts[i].dispose();
    }
    return merged;
  }

  private buildColonyGroup(spec: CoralColonySpec): THREE.Group {
    const group = new THREE.Group();
    group.name = spec.id;

    const scratchGroup = new THREE.Group();
    const skeletonMat =
      spec.growthForm === 'scroll_chalice' ? this.sharedSkeletonDoubleMat : this.sharedSkeletonFrontMat;
    const polypMat = this.sharedPolypMat;
    const geoStartIdx = this.geometries.length;

    switch (spec.growthForm) {
      case 'staghorn_cluster':
        this.buildStaghorn(scratchGroup, spec, skeletonMat, polypMat);
        break;
      case 'table_plate':
        this.buildTablePlate(scratchGroup, spec, skeletonMat, polypMat);
        break;
      case 'pillar_finger':
        this.buildPillarFinger(scratchGroup, spec, skeletonMat, polypMat);
        break;
      case 'scroll_chalice':
        this.buildScrollChalice(scratchGroup, spec, skeletonMat, polypMat);
        break;
      case 'organ_pipe':
        this.buildOrganPipe(scratchGroup, spec, skeletonMat, polypMat);
        break;
      case 'brain_boulder':
        this.buildBrainBoulder(scratchGroup, spec, skeletonMat, polypMat);
        break;
      case 'lacy_sea_fan':
        this.buildLacySeaFan(scratchGroup, spec, skeletonMat, polypMat);
        break;
    }

    scratchGroup.updateMatrixWorld(true);
    const skelMeshes: THREE.Mesh[] = [];
    const polypMeshes: THREE.Mesh[] = [];
    scratchGroup.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) {
        const mesh = child as THREE.Mesh;
        if (mesh.material === polypMat) {
          polypMeshes.push(mesh);
        } else {
          skelMeshes.push(mesh);
        }
      }
    });

    const skelColor = new THREE.Color(spec.skeletonColorHex);
    const skelEmissive = skelColor.clone().multiplyScalar(0.24);
    const polypColor = new THREE.Color(spec.polypTipColorHex);
    const polypEmissive = polypColor.clone().multiplyScalar(0.34);
    const seedPhase = spec.seed * 0.13;

    const mergedSkel = this.mergeBucketGeometry(
      skelMeshes,
      skelColor,
      skelEmissive,
      spec.fluorescence * 0.45,
      seedPhase
    );
    const mergedPolyp = this.mergeBucketGeometry(
      polypMeshes,
      polypColor,
      polypEmissive,
      spec.fluorescence,
      seedPhase
    );

    // Dispose raw unmerged scratch geometries created during colony assembly
    const rawGeos = this.geometries.splice(geoStartIdx);
    for (let i = 0; i < rawGeos.length; i++) {
      rawGeos[i].dispose();
    }

    if (mergedSkel) {
      this.trackGeo(mergedSkel);
      const skelMesh = new THREE.Mesh(mergedSkel, skeletonMat);
      skelMesh.name = `${spec.id}_skeleton`;
      group.add(skelMesh);
    }
    if (mergedPolyp) {
      this.trackGeo(mergedPolyp);
      const polypMesh = new THREE.Mesh(mergedPolyp, polypMat);
      polypMesh.name = `${spec.id}_polyps`;
      group.add(polypMesh);
    }

    return group;
  }

  private addHoldfastBase(
    group: THREE.Group,
    spec: CoralColonySpec,
    skeletonMat: THREE.MeshStandardMaterial,
    radius: number,
    height: number
  ): void {
    const profile = [
      new THREE.Vector2(radius * 1.12, -0.26),
      new THREE.Vector2(radius * 1.0, 0.0),
      new THREE.Vector2(radius * 0.72, height * 0.65),
      new THREE.Vector2(radius * 0.35, height),
      new THREE.Vector2(0.0, height * 1.05),
    ];
    const geo = this.trackGeo(new THREE.LatheGeometry(profile, 18));
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const vx = p.getX(i);
      const vy = p.getY(i);
      const vz = p.getZ(i);
      const th = Math.atan2(vz, vx);
      const bump = 1.0 + Math.sin(th * 5.0 + spec.seed) * 0.12;
      p.setXYZ(i, vx * bump, vy, vz * bump);
    }
    geo.computeVertexNormals();
    this.applyVerticalGradientVertexColors(
      geo,
      spec.skeletonColorHex,
      spec.coralliteColorHex,
      spec.coralliteColorHex,
      -0.24,
      height
    );
    group.add(new THREE.Mesh(geo, skeletonMat));
  }

  private buildStaghorn(
    group: THREE.Group,
    spec: CoralColonySpec,
    skeletonMat: THREE.MeshStandardMaterial,
    polypMat: THREE.MeshStandardMaterial
  ): void {
    const s = spec.sizeScale;
    this.addHoldfastBase(group, spec, skeletonMat, 0.42 * s, 0.22 * s);

    const tipGeo = this.trackGeo(new THREE.SphereGeometry(0.048 * s, 10, 8));
    const armCount = 7;

    for (let a = 0; a < armCount; a++) {
      const ang = (a / armCount) * Math.PI * 2 + seededRand(spec.seed + a) * 0.35;
      const spread = (0.28 + seededRand(spec.seed + a * 3) * 0.24) * s;
      const h1 = (0.65 + seededRand(spec.seed + a * 5) * 0.38) * s;

      const p0 = new THREE.Vector3(Math.cos(ang) * 0.08 * s, 0.04 * s, Math.sin(ang) * 0.08 * s);
      const p1 = new THREE.Vector3(Math.cos(ang) * spread * 0.72, h1 * 0.56, Math.sin(ang) * spread * 0.72);
      const p2 = new THREE.Vector3(Math.cos(ang) * spread * 1.15, h1, Math.sin(ang) * spread * 1.15);

      const mainCurve = new THREE.CatmullRomCurve3([p0, p1, p2]);
      const mainGeo = this.trackGeo(new THREE.TubeGeometry(mainCurve, 12, 0.056 * s, 8, false));
      const mPos = mainGeo.attributes.position;
      for (let v = 0; v < mPos.count; v++) {
        const py = mPos.getY(v);
        const taper = 1.0 - Math.max(0, Math.min(0.45, (py / Math.max(0.2, h1)) * 0.42));
        const cx = p0.x + (p2.x - p0.x) * Math.min(1, py / Math.max(0.2, h1));
        const cz = p0.z + (p2.z - p0.z) * Math.min(1, py / Math.max(0.2, h1));
        mPos.setX(v, cx + (mPos.getX(v) - cx) * taper);
        mPos.setZ(v, cz + (mPos.getZ(v) - cz) * taper);
      }
      mainGeo.computeVertexNormals();
      this.applyVerticalGradientVertexColors(
        mainGeo,
        spec.skeletonColorHex,
        spec.coralliteColorHex,
        spec.polypTipColorHex,
        0,
        h1
      );
      group.add(new THREE.Mesh(mainGeo, skeletonMat));

      const tip = new THREE.Mesh(tipGeo, polypMat);
      tip.position.copy(p2);
      tip.scale.set(0.82, 1.15, 0.82);
      group.add(tip);

      // Forked secondary tine off mid-branch
      const forkAng = ang + (a % 2 === 0 ? 0.55 : -0.55);
      const forkTip = new THREE.Vector3(
        p1.x + Math.cos(forkAng) * 0.28 * s,
        p1.y + 0.42 * s,
        p1.z + Math.sin(forkAng) * 0.28 * s
      );
      const forkMid = new THREE.Vector3(
        (p1.x + forkTip.x) * 0.5,
        p1.y + 0.20 * s,
        (p1.z + forkTip.z) * 0.5
      );
      const forkCurve = new THREE.CatmullRomCurve3([p1, forkMid, forkTip]);
      const forkGeo = this.trackGeo(new THREE.TubeGeometry(forkCurve, 8, 0.038 * s, 7, false));
      this.applyVerticalGradientVertexColors(
        forkGeo,
        spec.coralliteColorHex,
        spec.coralliteColorHex,
        spec.polypTipColorHex,
        p1.y,
        forkTip.y
      );
      group.add(new THREE.Mesh(forkGeo, skeletonMat));

      const forkCap = new THREE.Mesh(tipGeo, polypMat);
      forkCap.position.copy(forkTip);
      forkCap.scale.set(0.68, 0.95, 0.68);
      group.add(forkCap);
    }
  }

  private buildTablePlate(
    group: THREE.Group,
    spec: CoralColonySpec,
    skeletonMat: THREE.MeshStandardMaterial,
    polypMat: THREE.MeshStandardMaterial
  ): void {
    const s = spec.sizeScale;
    // Deeply grounded stout calcareous stem
    const stemProfile = [
      new THREE.Vector2(0.32 * s, -0.25),
      new THREE.Vector2(0.24 * s, 0.0),
      new THREE.Vector2(0.16 * s, 0.34 * s),
      new THREE.Vector2(0.22 * s, 0.56 * s),
      new THREE.Vector2(0.0, 0.58 * s),
    ];
    const stemGeo = this.trackGeo(new THREE.LatheGeometry(stemProfile, 18));
    this.applyVerticalGradientVertexColors(
      stemGeo,
      spec.skeletonColorHex,
      spec.coralliteColorHex,
      spec.coralliteColorHex,
      -0.25,
      0.58 * s
    );
    group.add(new THREE.Mesh(stemGeo, skeletonMat));

    const tiers = [
      { y: 0.48 * s, r: 0.66 * s, ox: 0.0, oz: 0.0, lobes: 7 },
      { y: 0.68 * s, r: 0.46 * s, ox: 0.14 * s, oz: -0.08 * s, lobes: 6 },
      { y: 0.32 * s, r: 0.36 * s, ox: -0.18 * s, oz: 0.14 * s, lobes: 5 },
    ];

    for (let t = 0; t < tiers.length; t++) {
      const tier = tiers[t];
      const plateProfile = [
        new THREE.Vector2(0.0, -0.05 * s),
        new THREE.Vector2(tier.r * 0.45, -0.03 * s),
        new THREE.Vector2(tier.r * 0.88, 0.01 * s),
        new THREE.Vector2(tier.r * 1.0, 0.045 * s),
        new THREE.Vector2(tier.r * 0.92, 0.065 * s),
        new THREE.Vector2(tier.r * 0.4, 0.035 * s),
        new THREE.Vector2(0.0, 0.025 * s),
      ];
      const plateGeo = this.trackGeo(new THREE.LatheGeometry(plateProfile, 32));
      const pPos = plateGeo.attributes.position;
      const colors = new Float32Array(pPos.count * 3);
      const cInner = new THREE.Color(spec.skeletonColorHex).lerp(new THREE.Color(spec.coralliteColorHex), 0.72);
      const cOuter = new THREE.Color(spec.polypTipColorHex);
      const cTmp = new THREE.Color();

      for (let i = 0; i < pPos.count; i++) {
        const vx = pPos.getX(i);
        const vy = pPos.getY(i);
        const vz = pPos.getZ(i);
        const r = Math.hypot(vx, vz);
        const th = Math.atan2(vz, vx);
        const rn = r / Math.max(0.01, tier.r);

        const ruffle = Math.sin(th * tier.lobes + spec.seed + t * 1.7) * 0.045 * s * rn;
        const radialRipple = 1.0 + Math.cos(th * (tier.lobes + 2) + t) * 0.09 * rn;
        pPos.setXYZ(i, vx * radialRipple, vy + ruffle, vz * radialRipple);

        cTmp.copy(cInner).lerp(cOuter, Math.pow(Math.min(1, rn), 1.65));
        colors[i * 3 + 0] = cTmp.r;
        colors[i * 3 + 1] = cTmp.g;
        colors[i * 3 + 2] = cTmp.b;
      }
      plateGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      plateGeo.computeVertexNormals();

      const plateMesh = new THREE.Mesh(plateGeo, skeletonMat);
      plateMesh.position.set(tier.ox, tier.y, tier.oz);
      group.add(plateMesh);

      // Glowing peripheral polyp growth rim ring
      const rimGeo = this.trackGeo(new THREE.TorusGeometry(tier.r * 0.96, 0.022 * s, 6, 28));
      rimGeo.rotateX(Math.PI * 0.5);
      const rPos = rimGeo.attributes.position;
      for (let i = 0; i < rPos.count; i++) {
        const vx = rPos.getX(i);
        const vy = rPos.getY(i);
        const vz = rPos.getZ(i);
        const th = Math.atan2(vz, vx);
        const ruffle = Math.sin(th * tier.lobes + spec.seed + t * 1.7) * 0.045 * s;
        const radialRipple = 1.0 + Math.cos(th * (tier.lobes + 2) + t) * 0.09;
        rPos.setXYZ(i, vx * radialRipple, vy + ruffle, vz * radialRipple);
      }
      rimGeo.computeVertexNormals();
      const rimMesh = new THREE.Mesh(rimGeo, polypMat);
      rimMesh.position.set(tier.ox, tier.y + 0.042 * s, tier.oz);
      group.add(rimMesh);
    }
  }

  private buildPillarFinger(
    group: THREE.Group,
    spec: CoralColonySpec,
    skeletonMat: THREE.MeshStandardMaterial,
    polypMat: THREE.MeshStandardMaterial
  ): void {
    const s = spec.sizeScale;
    this.addHoldfastBase(group, spec, skeletonMat, 0.48 * s, 0.26 * s);

    const spireCount = 9;
    const capGeo = this.trackGeo(new THREE.SphereGeometry(1.0, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.58));

    for (let i = 0; i < spireCount; i++) {
      const isCenter = i === 0;
      const ang = (i / (spireCount - 1)) * Math.PI * 2 + spec.seed * 0.2;
      const dist = isCenter ? 0 : (0.19 + seededRand(spec.seed + i * 3) * 0.16) * s;
      const h = (isCenter ? 1.42 : 0.65 + seededRand(spec.seed + i * 7) * 0.58) * s;
      const rad = (isCenter ? 0.145 : 0.085 + seededRand(spec.seed + i * 11) * 0.035) * s;

      const colGeo = this.trackGeo(new THREE.CylinderGeometry(rad * 0.78, rad * 1.08, h + 0.15, 10, 5));
      const p = colGeo.attributes.position;
      for (let v = 0; v < p.count; v++) {
        const vx = p.getX(v);
        const vy = p.getY(v);
        const vz = p.getZ(v);
        const th = Math.atan2(vz, vx);
        const flute = 1.0 + Math.sin(th * 7.0 + vy * 3.5) * 0.07;
        p.setXYZ(v, vx * flute, vy, vz * flute);
      }
      colGeo.computeVertexNormals();
      this.applyVerticalGradientVertexColors(
        colGeo,
        spec.skeletonColorHex,
        spec.coralliteColorHex,
        spec.polypTipColorHex,
        -h * 0.5,
        h * 0.5
      );

      const spireGroup = new THREE.Group();
      const colMesh = new THREE.Mesh(colGeo, skeletonMat);
      colMesh.position.y = h * 0.5 - 0.08;
      spireGroup.add(colMesh);

      const capMesh = new THREE.Mesh(capGeo, polypMat);
      capMesh.scale.set(rad * 0.82, rad * 1.1, rad * 0.82);
      capMesh.position.y = h - 0.09;
      spireGroup.add(capMesh);

      spireGroup.position.set(Math.cos(ang) * dist, 0, Math.sin(ang) * dist);
      if (!isCenter) {
        spireGroup.rotation.z = -Math.cos(ang) * 0.16;
        spireGroup.rotation.x = Math.sin(ang) * 0.16;
      }
      group.add(spireGroup);
    }
  }

  private buildScrollChalice(
    group: THREE.Group,
    spec: CoralColonySpec,
    skeletonMat: THREE.MeshStandardMaterial,
    polypMat: THREE.MeshStandardMaterial
  ): void {
    const s = spec.sizeScale;
    this.addHoldfastBase(group, spec, skeletonMat, 0.34 * s, 0.18 * s);

    const whorls = [
      { rBottom: 0.12 * s, rTop: 0.58 * s, h: 0.44 * s, y: 0.08 * s, waves: 5, ox: 0.0, oz: 0.0 },
      { rBottom: 0.10 * s, rTop: 0.44 * s, h: 0.56 * s, y: 0.18 * s, waves: 4, ox: 0.07 * s, oz: -0.05 * s },
      { rBottom: 0.08 * s, rTop: 0.28 * s, h: 0.64 * s, y: 0.26 * s, waves: 3, ox: -0.05 * s, oz: 0.06 * s },
    ];

    for (let wIdx = 0; wIdx < whorls.length; wIdx++) {
      const wh = whorls[wIdx];
      const cupGeo = this.trackGeo(
        new THREE.CylinderGeometry(wh.rTop, wh.rBottom, wh.h, 30, 6, true)
      );
      const pos = cupGeo.attributes.position;
      const colors = new Float32Array(pos.count * 3);
      const cBase = new THREE.Color(spec.skeletonColorHex);
      const cMid = new THREE.Color(spec.coralliteColorHex);
      const cRim = new THREE.Color(spec.polypTipColorHex);
      const cTmp = new THREE.Color();

      for (let i = 0; i < pos.count; i++) {
        const vx = pos.getX(i);
        const vy = pos.getY(i);
        const vz = pos.getZ(i);
        const ht = Math.max(0, Math.min(1, (vy + wh.h * 0.5) / wh.h));
        const th = Math.atan2(vz, vx);

        const flare = 1.0 + Math.sin(th * wh.waves + spec.seed + wIdx) * 0.24 * ht;
        const rimWave = Math.cos(th * wh.waves * 2.0 + wIdx * 1.3) * 0.085 * s * ht;
        pos.setXYZ(i, vx * flare, vy + wh.h * 0.5 + rimWave, vz * flare);

        if (ht < 0.72) {
          cTmp.copy(cBase).lerp(cMid, ht / 0.72);
        } else {
          cTmp.copy(cMid).lerp(cRim, (ht - 0.72) / 0.28);
        }
        colors[i * 3 + 0] = cTmp.r;
        colors[i * 3 + 1] = cTmp.g;
        colors[i * 3 + 2] = cTmp.b;
      }
      cupGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      cupGeo.computeVertexNormals();

      const cupMesh = new THREE.Mesh(cupGeo, skeletonMat);
      cupMesh.position.set(wh.ox, wh.y, wh.oz);
      group.add(cupMesh);

      // Contrasting pale glowing edge rim around top petal edge
      const rimGeo = this.trackGeo(new THREE.TorusGeometry(wh.rTop, 0.018 * s, 6, 30));
      rimGeo.rotateX(Math.PI * 0.5);
      const rPos = rimGeo.attributes.position;
      for (let i = 0; i < rPos.count; i++) {
        const vx = rPos.getX(i);
        const vy = rPos.getY(i);
        const vz = rPos.getZ(i);
        const th = Math.atan2(vz, vx);
        const flare = 1.0 + Math.sin(th * wh.waves + spec.seed + wIdx) * 0.24;
        const rimWave = Math.cos(th * wh.waves * 2.0 + wIdx * 1.3) * 0.085 * s;
        rPos.setXYZ(i, vx * flare, vy + rimWave, vz * flare);
      }
      rimGeo.computeVertexNormals();
      const rimMesh = new THREE.Mesh(rimGeo, polypMat);
      rimMesh.position.set(wh.ox, wh.y + wh.h, wh.oz);
      group.add(rimMesh);
    }
  }

  private buildOrganPipe(
    group: THREE.Group,
    spec: CoralColonySpec,
    skeletonMat: THREE.MeshStandardMaterial,
    polypMat: THREE.MeshStandardMaterial
  ): void {
    const s = spec.sizeScale;
    this.addHoldfastBase(group, spec, skeletonMat, 0.42 * s, 0.16 * s);

    // Horizontal calcareous stolon plate linking pipes midway
    const collarGeo = this.trackGeo(new THREE.CylinderGeometry(0.36 * s, 0.34 * s, 0.055 * s, 16));
    this.applyVerticalGradientVertexColors(
      collarGeo,
      spec.skeletonColorHex,
      spec.coralliteColorHex,
      spec.coralliteColorHex,
      -0.03 * s,
      0.03 * s
    );
    const collar = new THREE.Mesh(collarGeo, skeletonMat);
    collar.position.y = 0.26 * s;
    group.add(collar);

    const pipeCount = 13;
    const petalGeo = this.trackGeo(new THREE.ConeGeometry(0.036 * s, 0.095 * s, 5));
    petalGeo.rotateX(Math.PI * 0.38);

    for (let i = 0; i < pipeCount; i++) {
      const ring = i === 0 ? 0 : i < 6 ? 1 : 2;
      const ang = ring === 0 ? 0 : (i / (ring === 1 ? 5 : 7)) * Math.PI * 2 + ring * 0.4;
      const dist = ring === 0 ? 0 : (ring === 1 ? 0.16 : 0.31) * s;
      const h = (0.44 + seededRand(spec.seed + i * 5) * 0.36 + (ring === 0 ? 0.14 : 0)) * s;
      const r = 0.048 * s;

      const pipeGeo = this.trackGeo(new THREE.CylinderGeometry(r * 1.05, r * 0.92, h + 0.14, 10, 1));
      this.applyVerticalGradientVertexColors(
        pipeGeo,
        spec.skeletonColorHex,
        spec.coralliteColorHex,
        spec.coralliteColorHex,
        -h * 0.5,
        h * 0.5
      );
      const px = Math.cos(ang) * dist;
      const pz = Math.sin(ang) * dist;
      const pipe = new THREE.Mesh(pipeGeo, skeletonMat);
      pipe.position.set(px, h * 0.5 - 0.07, pz);
      pipe.rotation.z = -Math.cos(ang) * 0.08 * ring;
      pipe.rotation.x = Math.sin(ang) * 0.08 * ring;
      group.add(pipe);

      // 6-petal star polyp calyx crowning each organ pipe mouth
      const crown = new THREE.Group();
      crown.position.set(px + Math.cos(ang) * 0.03 * ring * s, h - 0.01, pz + Math.sin(ang) * 0.03 * ring * s);
      for (let p = 0; p < 6; p++) {
        const pa = (p / 6) * Math.PI * 2 + i * 0.3;
        const petal = new THREE.Mesh(petalGeo, polypMat);
        petal.position.set(Math.cos(pa) * 0.04 * s, 0.02 * s, Math.sin(pa) * 0.04 * s);
        petal.rotation.y = -pa + Math.PI * 0.5;
        crown.add(petal);
      }
      group.add(crown);
    }
  }

  private buildBrainBoulder(
    group: THREE.Group,
    spec: CoralColonySpec,
    skeletonMat: THREE.MeshStandardMaterial,
    polypMat: THREE.MeshStandardMaterial
  ): void {
    const s = spec.sizeScale;
    this.addHoldfastBase(group, spec, skeletonMat, 0.52 * s, 0.15 * s);

    const domeGeo = this.trackGeo(new THREE.SphereGeometry(0.56 * s, 38, 26));
    const pos = domeGeo.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    const cValley = new THREE.Color(spec.skeletonColorHex);
    const cSlope = new THREE.Color(spec.coralliteColorHex);
    const cCrest = new THREE.Color(spec.polypTipColorHex);
    const cTmp = new THREE.Color();
    const v = new THREE.Vector3();
    const nrm = new THREE.Vector3();

    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i);
      const len = v.length();
      const phi = Math.atan2(v.z, v.x);
      const cosVal = len > 0.0001 ? Math.max(-1, Math.min(1, v.y / len)) : 0;
      const theta = Math.acos(cosVal);

      const ridgeWave = Math.sin(phi * 9.0 + Math.cos(theta * 7.0) * 3.2 + spec.seed * 0.1);
      const ridgeDisp = ridgeWave * 0.055 * s;
      if (len > 0.0001) {
        nrm.copy(v).normalize();
        v.addScaledVector(nrm, ridgeDisp);
      }
      // Flatten underside slightly and embed cleanly
      v.y = v.y < 0 ? v.y * 0.45 : v.y * 0.92;
      pos.setXYZ(i, v.x, v.y + 0.24 * s, v.z);

      const ridgeT = ridgeWave * 0.5 + 0.5;
      if (ridgeT < 0.5) {
        cTmp.copy(cValley).lerp(cSlope, ridgeT * 2.0);
      } else {
        cTmp.copy(cSlope).lerp(cCrest, (ridgeT - 0.5) * 2.0);
      }
      colors[i * 3 + 0] = cTmp.r;
      colors[i * 3 + 1] = cTmp.g;
      colors[i * 3 + 2] = cTmp.b;
    }
    domeGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    domeGeo.computeVertexNormals();
    group.add(new THREE.Mesh(domeGeo, skeletonMat));

    // Tiny satellite encrusting coral bud on shoulder
    const budGeo = this.trackGeo(new THREE.SphereGeometry(0.18 * s, 16, 12));
    const bud = new THREE.Mesh(budGeo, polypMat);
    bud.position.set(0.38 * s, 0.14 * s, 0.28 * s);
    bud.scale.set(1.1, 0.72, 0.95);
    group.add(bud);
  }

  private buildLacySeaFan(
    group: THREE.Group,
    spec: CoralColonySpec,
    skeletonMat: THREE.MeshStandardMaterial,
    polypMat: THREE.MeshStandardMaterial
  ): void {
    const s = spec.sizeScale;
    this.addHoldfastBase(group, spec, skeletonMat, 0.34 * s, 0.18 * s);

    // Main dichotomous planar fan ribs (7 ribs spanning -0.58..+0.58 in local X, up to 1.38 in Y)
    const fanAngles = [-0.62, -0.40, -0.18, 0.0, 0.18, 0.40, 0.62];
    const ribTips: THREE.Vector3[] = [];
    const ribMids: THREE.Vector3[] = [];

    for (let i = 0; i < fanAngles.length; i++) {
      const a = fanAngles[i];
      const h = (1.32 - Math.abs(a) * 0.42) * s;
      const spreadX = Math.sin(a) * h * 0.92;
      const cupZ = Math.cos(a) * 0.08 * s - 0.04 * s;

      const p0 = new THREE.Vector3(0, 0.04 * s, 0);
      const p1 = new THREE.Vector3(spreadX * 0.48, h * 0.48, cupZ * 0.5);
      const p2 = new THREE.Vector3(spreadX, h, cupZ);
      ribMids.push(p1);
      ribTips.push(p2);

      const ribCurve = new THREE.CatmullRomCurve3([p0, p1, p2]);
      const ribGeo = this.trackGeo(new THREE.TubeGeometry(ribCurve, 12, (0.032 - Math.abs(a) * 0.01) * s, 6, false));
      this.applyVerticalGradientVertexColors(
        ribGeo,
        spec.skeletonColorHex,
        spec.coralliteColorHex,
        spec.polypTipColorHex,
        0,
        h
      );
      group.add(new THREE.Mesh(ribGeo, skeletonMat));
    }

    // Anastomosing cross-vein filaments connecting adjacent ribs into a lacy gorgonian fan
    for (let i = 0; i < fanAngles.length - 1; i++) {
      const tLevels = [0.35, 0.58, 0.80];
      for (const lv of tLevels) {
        const ax = ribMids[i].x * (lv / 0.48) * 0.85;
        const ay = ribTips[i].y * lv;
        const az = ribMids[i].z;
        const bx = ribMids[i + 1].x * (lv / 0.48) * 0.85;
        const by = ribTips[i + 1].y * lv + 0.04 * s;
        const bz = ribMids[i + 1].z;

        const bridgeCurve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(ax, ay, az),
          new THREE.Vector3((ax + bx) * 0.5, (ay + by) * 0.5 + 0.03 * s, (az + bz) * 0.5 + 0.02 * s),
          new THREE.Vector3(bx, by, bz),
        ]);
        const bridgeGeo = this.trackGeo(new THREE.TubeGeometry(bridgeCurve, 6, 0.014 * s, 5, false));
        group.add(new THREE.Mesh(bridgeGeo, polypMat));
      }
    }
  }

  /**
   * Synchronizes all coral colonies onto live 4D terrain, evaluates 4D Tau presence
   * (including Chrono-Lens localized time), updates polyp fluorescence, and updates boid hulls.
   */
  public update(
    elapsedTime: number,
    w: number,
    landscapeProjection?: LandscapeProjection,
    boidSim?: BoidSimulation4D,
    nightGlow: number = 0.2,
    localWResolver?: (x: number, y: number, z: number) => number,
    internalWaveField?: InternalWaveField
  ): void {
    const currentW = boidSim ? boidSim.currentTimeW : w;
    this.sharedNightGlowUniform.value = nightGlow;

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

    for (let i = 0; i < this.colonies.length; i++) {
      const c = this.colonies[i];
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
        // Keep corals mostly upright (75% world-up) while hugging gentle seabed slopes
        this.tmpNormal.lerp(this.tmpUp, 0.72).normalize();
        c.targetBaseQuat.setFromUnitVectors(this.tmpUp, this.tmpNormal);

        c.targetWorldX = this.tmpAnchor.x;
        c.targetWorldY = this.tmpAnchor.y - 0.06;
        c.targetWorldZ = this.tmpAnchor.z;

        if (snapAnchors) {
          c.worldX = c.targetWorldX;
          c.worldY = c.targetWorldY;
          c.worldZ = c.targetWorldZ;
          c.baseQuat.copy(c.targetBaseQuat);
          c.group.position.set(c.worldX, c.worldY, c.worldZ);
          if (!c.isFan) {
            c.group.quaternion.copy(c.baseQuat);
          }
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
          if (!c.isFan) {
            c.group.quaternion.copy(c.baseQuat);
          }
        }
      }

      const iw = internalWaveField
        ? internalWaveField.evaluateAt(
            c.worldX,
            c.worldY + 0.35,
            c.worldZ,
            boidSim ? boidSim.waveElapsedTime : elapsedTime,
            this.iwSample
          )
        : null;

      if (c.isFan) {
        c.group.quaternion.copy(c.baseQuat);
        const waveSway = iw ? iw.uProp * 0.11 : 0.0;
        const sway = Math.sin(elapsedTime * 1.45 + spec.seed) * 0.045 + waveSway;
        c.group.rotateY(c.fanYaw);
        c.group.rotateX(sway);
      }

      const localW = localWResolver
        ? localWResolver(c.worldX, c.worldY + 0.5, c.worldZ)
        : currentW;

      c.presence = computeWPresence(localW, spec.preferredW, spec.wBandwidth, spec.minPresence);
      const scaleXZ = 0.58 + 0.42 * c.presence;
      const scaleY = 0.46 + 0.54 * c.presence;
      c.baseScaleY = scaleY;
      c.group.scale.set(scaleXZ, scaleY, scaleXZ);

      const iwPlanktonPulse = iw
        ? Math.min(0.45, Math.abs(iw.uProp) * 0.55 + iw.troughConcentration * 0.2)
        : 0.0;
      const polypPulse = 0.84 + 0.16 * Math.sin(elapsedTime * 1.6 + spec.seed * 0.13);
      c.polypExtension = Math.min(1.0, (0.35 + 0.65 * c.presence) * polypPulse * (1.0 + iwPlanktonPulse * 0.22));
      c.polypGlowUniform.value =
        spec.fluorescence *
        (0.18 + 0.82 * nightGlow) *
        (0.4 + 0.6 * c.presence) *
        polypPulse *
        (1.0 + iwPlanktonPulse * 0.25);

      // Sync collision hull for fish avoidance
      const hull = this.obstacleHulls[i];
      hull.x = c.worldX;
      hull.y = c.worldY + spec.hullHeight * 0.5 * scaleY;
      hull.z = c.worldZ;
      hull.rx = spec.hullRadiusXZ * scaleXZ;
      hull.ry = spec.hullHeight * 0.55 * scaleY;
      hull.rz = spec.hullRadiusXZ * scaleXZ;
    }

    if (refreshAnchors) {
      this.lastAnchorW = currentW;
      this.anchorsInitialized = true;
    }
  }

  public getObstacleHulls(): readonly Obstacle3D[] {
    return this.obstacleHulls;
  }

  public getExclusionZones(): readonly CoralExclusionZone[] {
    return this.exclusionZones;
  }

  public raycast(ray: THREE.Ray): { colony: CoralColonyState; score: number } | null {
    let best: CoralColonyState | null = null;
    let bestScore = Infinity;
    const tmpCenter = new THREE.Vector3();

    for (let i = 0; i < this.colonies.length; i++) {
      const c = this.colonies[i];
      tmpCenter.set(
        c.worldX,
        c.worldY + c.spec.hullHeight * 0.5 * c.baseScaleY,
        c.worldZ
      );
      const distToRay = ray.distanceToPoint(tmpCenter);
      const hitRadius = Math.max(0.75, c.spec.hullRadiusXZ * 1.15);
      if (distToRay < hitRadius) {
        const depthDist = ray.origin.distanceTo(tmpCenter);
        const score = distToRay * 2.5 + depthDist * 0.35;
        if (score < bestScore) {
          bestScore = score;
          best = c;
        }
      }
    }

    return best ? { colony: best, score: bestScore } : null;
  }

  public toInspectedOrganism(colony: CoralColonyState): InspectedOrganism {
    const spec = colony.spec;
    const state =
      colony.presence > 0.86
        ? 'Full Polyp Extension'
        : colony.presence > 0.62
        ? 'Active Calcification'
        : '4D Dormant Reef Colony';

    const formLabel = spec.growthForm.replace(/_/g, ' ');
    const substrateLabel = spec.substrate.replace(/_/g, ' ');

    return {
      id: spec.id,
      type: 'coral',
      name: spec.commonName,
      scientificName: spec.scientificName,
      category: 'Anthozoa · Reef Coral',
      description: `${spec.morphologyLabel} (${formLabel}) anchored on ${substrateLabel}, peaking near τ = ${spec.preferredW}.`,
      x: colony.worldX,
      y: colony.worldY + spec.hullHeight * 0.5 * colony.baseScaleY,
      z: colony.worldZ,
      vx: 0,
      vy: 0,
      vz: 0,
      speed: 0,
      w: parseFloat(spec.preferredW.toFixed(1)),
      scale: parseFloat((spec.sizeScale * colony.baseScaleY).toFixed(2)),
      state,
      energy: Math.round(62 + colony.presence * 38),
      alertness: 0,
      colorHex: spec.polypTipColorHex,
      coralMorphology: {
        growthForm: spec.growthForm,
        morphologyLabel: spec.morphologyLabel,
        substrate: spec.substrate,
        polypExtensionPct: Math.round(colony.polypExtension * 100),
        fluorescence: parseFloat(spec.fluorescence.toFixed(2)),
        calcification: parseFloat(spec.calcification.toFixed(2)),
        skeletonColorHex: spec.skeletonColorHex,
        coralliteColorHex: spec.coralliteColorHex,
        polypTipColorHex: spec.polypTipColorHex,
      },
    };
  }

  public dispose(): void {
    for (let i = 0; i < this.geometries.length; i++) {
      this.geometries[i].dispose();
    }
    for (let i = 0; i < this.materials.length; i++) {
      this.materials[i].dispose();
    }
    this.group.parent?.remove(this.group);
  }
}
