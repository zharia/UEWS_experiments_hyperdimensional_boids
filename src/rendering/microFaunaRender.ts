/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import * as THREE from 'three';
import { MicroFaunaEntity } from '../types';
import { MicroFaunaSimulation } from '../simulation/microFauna';
import {
  createHighDetailCrabCarapaceGeometry,
  createHighDetailCrabLegGeometries,
  createHighDetailClawGeometries,
  createHighResolutionHermitShellGeometry,
  createSpiralSnailShellGeometry,
  createOrganicSnailFootGeometry,
  createSnailTentacleGeometry,
  createShrimpCarapaceGeometry,
  createShrimpSomiteGeometry,
  createShrimpTelsonGeometry,
  createShrimpUropodGeometry,
  createShrimpPereiopodSegmentGeometry,
} from './proceduralMorphology';
import { createMicroFaunaMaps } from './surfaceMaps';
import { CrabArticulationRig, CrabLegRig } from '../articulation/CrabLegArticulation';
import { CRAB_GAIT_CONFIG } from '../simulation/crabGait';
import { CrabChelipedArticulationRig } from '../articulation/CrabChelipedArticulation';
import { TerrainContactIndex } from '../articulation/TerrainContact';
import { applyShrimpPereiopodPose } from '../articulation/ShrimpArticulation';


/**
 * Enable directional shadow casting for every rigid component in a crab's
 * articulated hierarchy. Traversal is deliberate: legs, chelipeds, eye stalks
 * and (for hermits) the gastropod shelter shell are nested beneath bones/groups.
 */
export function enableCrabShadowCasters(root: THREE.Object3D): void {
  root.traverse((object) => {
    if (object instanceof THREE.Mesh) {
      object.castShadow = true;
    }
  });
}

type MedusaMorphSpecies = 'hydromedusa' | 'moon_jelly' | 'sea_nettle' | 'crown_jelly';

interface MedusaMorphSpec {
  species: MedusaMorphSpecies;
  rings: number;
  sectors: number;
  apexHeight: number;
  rimRadius: number;
  lappets: number;
  lappetRadialAmp: number;
  lappetYDrop: number;
  coronalGroove: number;
  numRadialCanals: number;
  bifurcatedCanals: boolean;
  numRhopalia: number;
  numTentacles: number;
  tentacleNodes: number;
  tentacleSegBase: number;
  tentacleSegVar: number;
  oralArmLength: number;
  oralArmWidth: number;
  oralArmTwists: number;
  oralArmRuffles: number;
  hasHorseshoeGonads: boolean;
  hasRadialGonadSacs: boolean;
  hasCoronalRing: boolean;
  hasHypertrophiedTentacle: boolean;
  bellRibCount: number;
  squeezeAmp: number;
  yStretchAmp: number;
  lipCurlAmp: number;
}

const MEDUSA_MORPH_SPECS: Record<MedusaMorphSpecies, MedusaMorphSpec> = {
  hydromedusa: {
    species: 'hydromedusa',
    rings: 22,
    sectors: 32,
    apexHeight: 0.44,
    rimRadius: 0.45,
    lappets: 4,
    lappetRadialAmp: 0.0,
    lappetYDrop: 0.0,
    coronalGroove: 0.0,
    numRadialCanals: 4,
    bifurcatedCanals: false,
    numRhopalia: 12,
    numTentacles: 12,
    tentacleNodes: 12,
    tentacleSegBase: 0.095,
    tentacleSegVar: 0.013,
    oralArmLength: 0.42,
    oralArmWidth: 0.048,
    oralArmTwists: 1.1,
    oralArmRuffles: 8,
    hasHorseshoeGonads: false,
    hasRadialGonadSacs: true,
    hasCoronalRing: false,
    hasHypertrophiedTentacle: false,
    bellRibCount: 4.0,
    squeezeAmp: 0.38,
    yStretchAmp: 0.21,
    lipCurlAmp: 0.036,
  },
  moon_jelly: {
    species: 'moon_jelly',
    rings: 24,
    sectors: 48,
    apexHeight: 0.27,
    rimRadius: 0.62,
    lappets: 8,
    lappetRadialAmp: 0.048,
    lappetYDrop: 0.016,
    coronalGroove: 0.0,
    numRadialCanals: 8,
    bifurcatedCanals: true,
    numRhopalia: 8,
    numTentacles: 24,
    tentacleNodes: 9,
    tentacleSegBase: 0.046,
    tentacleSegVar: 0.008,
    oralArmLength: 0.48,
    oralArmWidth: 0.092,
    oralArmTwists: 0.85,
    oralArmRuffles: 11,
    hasHorseshoeGonads: true,
    hasRadialGonadSacs: false,
    hasCoronalRing: false,
    hasHypertrophiedTentacle: false,
    bellRibCount: 8.0,
    squeezeAmp: 0.31,
    yStretchAmp: 0.16,
    lipCurlAmp: 0.028,
  },
  sea_nettle: {
    species: 'sea_nettle',
    rings: 24,
    sectors: 48,
    apexHeight: 0.52,
    rimRadius: 0.48,
    lappets: 16,
    lappetRadialAmp: 0.072,
    lappetYDrop: 0.024,
    coronalGroove: 0.0,
    numRadialCanals: 16,
    bifurcatedCanals: false,
    numRhopalia: 16,
    numTentacles: 16,
    tentacleNodes: 16,
    tentacleSegBase: 0.118,
    tentacleSegVar: 0.016,
    oralArmLength: 0.92,
    oralArmWidth: 0.082,
    oralArmTwists: 2.35,
    oralArmRuffles: 15,
    hasHorseshoeGonads: false,
    hasRadialGonadSacs: false,
    hasCoronalRing: false,
    hasHypertrophiedTentacle: false,
    bellRibCount: 16.0,
    squeezeAmp: 0.42,
    yStretchAmp: 0.27,
    lipCurlAmp: 0.044,
  },
  crown_jelly: {
    species: 'crown_jelly',
    rings: 24,
    sectors: 48,
    apexHeight: 0.46,
    rimRadius: 0.50,
    lappets: 16,
    lappetRadialAmp: 0.085,
    lappetYDrop: 0.026,
    coronalGroove: 0.19,
    numRadialCanals: 8,
    bifurcatedCanals: false,
    numRhopalia: 16,
    numTentacles: 16,
    tentacleNodes: 12,
    tentacleSegBase: 0.076,
    tentacleSegVar: 0.010,
    oralArmLength: 0.36,
    oralArmWidth: 0.056,
    oralArmTwists: 0.9,
    oralArmRuffles: 7,
    hasHorseshoeGonads: false,
    hasRadialGonadSacs: false,
    hasCoronalRing: true,
    hasHypertrophiedTentacle: true,
    bellRibCount: 16.0,
    squeezeAmp: 0.40,
    yStretchAmp: 0.22,
    lipCurlAmp: 0.040,
  },
};

function getMedusaMorphSpec(species: MicroFaunaEntity['species']): MedusaMorphSpec {
  if (species in MEDUSA_MORPH_SPECS) {
    return MEDUSA_MORPH_SPECS[species as MedusaMorphSpecies];
  }
  return MEDUSA_MORPH_SPECS.hydromedusa;
}

interface MedusaTentacleChain {
  line: THREE.Line;
  positions: Float32Array;
  nodes: THREE.Vector3[];
  prevNodes: THREE.Vector3[];
  localBase: THREE.Vector3;
  restSegLen: number;
  phaseOffset: number;
  radialDirX: number;
  radialDirZ: number;
  tipBulb?: THREE.Mesh;
  isHypertrophied?: boolean;
}

interface MedusaOralArmRig {
  mesh: THREE.Mesh;
  basePositions: Float32Array;
  baseAngle: number;
  phaseOffset: number;
  armLength: number;
}

interface MedusaBellUniforms {
  uTime: { value: number };
  uPhase: { value: number };
  uConstriction: { value: number };
  uAlertness: { value: number };
  uRibCount: { value: number };
  uCoronalBand: { value: number };
  uRimColor: { value: THREE.Color };
}

interface EntityRenderNode {
  group: THREE.Group;
  category: string;

  // Crab Rig Components
  leftClaw?: THREE.Bone;
  rightClaw?: THREE.Bone;
  leftDactyl?: THREE.Bone;
  rightDactyl?: THREE.Bone;
  crabChelipedRigs?: CrabChelipedArticulationRig[];
  crabLegs?: CrabLegRig[];
  crabArticulation?: CrabArticulationRig;
  crabAntennules?: THREE.Group;
  crabEyestalks?: THREE.Group[];
  hermitShell?: THREE.Mesh;

  // Snail Rig Components
  shell?: THREE.Mesh;
  foot?: THREE.Mesh;
  leftTentacle?: THREE.Mesh;
  rightTentacle?: THREE.Mesh;
  snailHead?: THREE.Group;
  snailOperculum?: THREE.Mesh;

  // Medusa Rig Components (Soft-Body Dynamic Mesoglea & Bioluminescence)
  medusaSpec?: MedusaMorphSpec;
  medusaBellMesh?: THREE.Mesh;
  medusaBasePositions?: Float32Array;
  medusaPrecomputed?: {
    rings: number;
    sectors: number;
    r0: Float32Array;
    y0: Float32Array;
    normV: Float32Array;
    marginWeight: Float32Array;
    azimuth4: Float32Array;
    cosAngle: Float32Array;
    sinAngle: Float32Array;
  };
  medusaRingCanal?: THREE.Mesh;
  medusaCoronalRing?: THREE.Mesh;
  medusaRadialCanals?: THREE.Mesh[];
  medusaGonads?: THREE.Mesh[];
  medusaRhopalia?: THREE.Mesh[];
  medusaRhopaliaPos?: Array<{ baseR: number; baseY: number; angle: number }>;
  medusaManubrium?: THREE.Group;
  medusaOralArms?: THREE.Mesh[];
  medusaOralArmRigs?: MedusaOralArmRig[];
  medusaTentacles?: MedusaTentacleChain[];

  // Entity-specific bioluminescent materials & uniforms
  medusaBellMat?: THREE.MeshStandardMaterial;
  medusaBellUniforms?: MedusaBellUniforms;
  medusaCanalsMat?: THREE.MeshStandardMaterial;
  medusaManubriumMat?: THREE.MeshStandardMaterial;
  medusaRhopaliaMat?: THREE.MeshStandardMaterial;
  medusaRhopaliaMats?: THREE.MeshStandardMaterial[];
  medusaTentacleMat?: THREE.LineBasicMaterial;

  // Ghost Shrimp Rig Components
  shrimpSomiteGroups?: THREE.Bone[];
  shrimpSkeleton?: THREE.Skeleton;
  shrimpPereiopods?: THREE.Bone[];
  shrimpPereiopodJoints?: THREE.Bone[][];
  shrimpPleopods?: THREE.Bone[];
  shrimpUropods?: THREE.Bone[];
  shrimpAntennae?: THREE.Line[];
}

export interface JellyfishPalette {
  name: string;
  bellColor: number;
  bellEmissive: number;
  canalsColor: number;
  canalsEmissive: number;
  manubriumColor: number;
  manubriumEmissive: number;
  rhopaliaColor: number;
  rhopaliaEmissive: number;
  tentacleColor: number;
}

export const JELLYFISH_PALETTES: JellyfishPalette[] = [
  // 1. Electric Cyan / Aquamarine (crystalline azure glow)
  {
    name: 'Electric Cyan',
    bellColor: 0xd8f8ff,
    bellEmissive: 0x06b6d4,
    canalsColor: 0x38bdf8,
    canalsEmissive: 0x0284c7,
    manubriumColor: 0xf59e0b,
    manubriumEmissive: 0xd97706,
    rhopaliaColor: 0x67e8f9,
    rhopaliaEmissive: 0x06b6d4,
    tentacleColor: 0x38bdf8,
  },
  // 2. Bioluminescent Violet / Amethyst (ethereal orchid & deep purple glow)
  {
    name: 'Bioluminescent Violet',
    bellColor: 0xf5eeff,
    bellEmissive: 0x9333ea,
    canalsColor: 0xc084fc,
    canalsEmissive: 0x7e22ce,
    manubriumColor: 0xf472b6,
    manubriumEmissive: 0xdb2777,
    rhopaliaColor: 0xe879f9,
    rhopaliaEmissive: 0xa855f7,
    tentacleColor: 0xc084fc,
  },
  // 3. Sunset Amber Sea Nettle (warm golden-orange dome & crimson-gold arms)
  {
    name: 'Pacific Amber',
    bellColor: 0xffedd5,
    bellEmissive: 0xea580c,
    canalsColor: 0xfb923c,
    canalsEmissive: 0xc2410c,
    manubriumColor: 0xfef08a,
    manubriumEmissive: 0xd97706,
    rhopaliaColor: 0xfdba74,
    rhopaliaEmissive: 0xf97316,
    tentacleColor: 0xfb923c,
  },
  // 4. Abyssal Crown (deep magenta-violet collar & electric sapphire burglar-alarm rim)
  {
    name: 'Abyssal Crown',
    bellColor: 0xf3e8ff,
    bellEmissive: 0x7e22ce,
    canalsColor: 0xf43f5e,
    canalsEmissive: 0xbe123c,
    manubriumColor: 0xfb7185,
    manubriumEmissive: 0x9f1239,
    rhopaliaColor: 0x38bdf8,
    rhopaliaEmissive: 0x0ea5e9,
    tentacleColor: 0xf43f5e,
  },
  // 5. Emerald Seafoam / Mint (glowing lagoon turquoise & mint)
  {
    name: 'Emerald Seafoam',
    bellColor: 0xdcfce7,
    bellEmissive: 0x10b981,
    canalsColor: 0x34d399,
    canalsEmissive: 0x059669,
    manubriumColor: 0xfbbf24,
    manubriumEmissive: 0xb45309,
    rhopaliaColor: 0x6ee7b7,
    rhopaliaEmissive: 0x10b981,
    tentacleColor: 0x34d399,
  },
];

function getPaletteForMedusa(entity: MicroFaunaEntity): JellyfishPalette {
  if (entity.species === 'moon_jelly') return JELLYFISH_PALETTES[1];
  if (entity.species === 'sea_nettle') return JELLYFISH_PALETTES[2];
  if (entity.species === 'crown_jelly') return JELLYFISH_PALETTES[3];

  let hash = 0;
  for (let i = 0; i < entity.id.length; i++) {
    hash = (hash << 5) - hash + entity.id.charCodeAt(i);
    hash |= 0;
  }
  const choices = [0, 4];
  return JELLYFISH_PALETTES[choices[Math.abs(hash) % choices.length]];
}

interface SharedGeometryCache {
  // Crab geometries
  shoreCrabCarapace: THREE.BufferGeometry;
  crabCoxa: THREE.BufferGeometry;
  crabMerus: THREE.BufferGeometry;
  crabCarpus: THREE.BufferGeometry;
  crabDactylus: THREE.BufferGeometry;
  crabClawPropodus: THREE.BufferGeometry;
  crabClawDactylus: THREE.BufferGeometry;
  crabEyeStem: THREE.BufferGeometry;
  crabEyeCornea: THREE.BufferGeometry;
  crabAntennule: THREE.BufferGeometry;
  hermitShell: THREE.BufferGeometry;

  // Snail geometries
  neriteShell: THREE.BufferGeometry;
  mysteryShell: THREE.BufferGeometry;
  snailFoot: THREE.BufferGeometry;
  snailTentacle: THREE.BufferGeometry;
  snailOperculum: THREE.BufferGeometry;
  snailHeadLobe: THREE.BufferGeometry;
  snailOralVeil: THREE.BufferGeometry;
  snailEyeSpot: THREE.BufferGeometry;

  // Medusa geometries (Multi-Morphotype Pelagic Jellyfish)
  medusaBellBases: Record<MedusaMorphSpecies, THREE.BufferGeometry>;
  medusaRingCanals: Record<MedusaMorphSpecies, THREE.BufferGeometry>;
  medusaRadialCanals: Record<MedusaMorphSpecies, THREE.BufferGeometry>;
  medusaOralArms: Record<MedusaMorphSpecies, THREE.BufferGeometry>;
  medusaCoronalRing: THREE.BufferGeometry;
  medusaHorseshoeGonad: THREE.BufferGeometry;
  medusaRadialGonadSac: THREE.BufferGeometry;
  medusaRhopalium: THREE.BufferGeometry;
  medusaNematocystBulb: THREE.BufferGeometry;
  medusaManubriumTube: THREE.BufferGeometry;

  // Ghost Shrimp geometries
  shrimpCarapace: THREE.BufferGeometry;
  shrimpSomites: THREE.BufferGeometry[];
  shrimpTelson: THREE.BufferGeometry;
  shrimpUropodExo: THREE.BufferGeometry;
  shrimpUropodEndo: THREE.BufferGeometry;
  shrimpPereiopodSegments: THREE.BufferGeometry[];
  shrimpPleopod: THREE.BufferGeometry;
  shrimpEyeCornea: THREE.BufferGeometry;
  shrimpInternalOrgan: THREE.BufferGeometry;
}

function evalMedusaBellPoint(
  spec: MedusaMorphSpec,
  v: number,
  theta: number
): { r: number; y: number } {
  if (spec.species === 'hydromedusa') {
    const y = spec.apexHeight * (1.0 - Math.pow(v, 1.85));
    let rad = spec.rimRadius * Math.sin(v * Math.PI * 0.5);
    if (v > 0.90) {
      rad -= (v - 0.90) * 0.12;
    }
    return { r: rad, y };
  }

  if (spec.species === 'moon_jelly') {
    const lappetCos = Math.cos(spec.lappets * theta);
    const rimBlend = Math.pow(v, 2.4);
    const y =
      spec.apexHeight * (1.0 - Math.pow(v, 2.35)) -
      spec.lappetYDrop * Math.max(0, (v - 0.72) / 0.28) * (0.5 - 0.5 * lappetCos);
    let rad = spec.rimRadius * Math.sin(v * Math.PI * 0.5);
    rad *= 1.0 + spec.lappetRadialAmp * rimBlend * lappetCos;
    return { r: rad, y };
  }

  if (spec.species === 'sea_nettle') {
    const fluteCos = Math.cos(spec.lappets * theta);
    const ribBump = 1.0 + 0.048 * Math.sin(v * Math.PI) * fluteCos;
    const y =
      spec.apexHeight * (1.0 - Math.pow(v, 1.65)) -
      spec.lappetYDrop * Math.max(0, (v - 0.76) / 0.24) * (0.5 - 0.5 * fluteCos);
    let rad = spec.rimRadius * Math.sin(v * Math.PI * 0.5) * ribBump;
    rad *= 1.0 + spec.lappetRadialAmp * Math.pow(v, 2.8) * fluteCos;
    if (v > 0.93) {
      rad -= (v - 0.93) * 0.14;
    }
    return { r: rad, y };
  }

  // Crown Jelly (*Atolla wyvillei*): central saucer disc + coronal furrow + 16 fluted pedalia collar
  const pedaliaCos = Math.cos(spec.lappets * theta);
  const groove = Math.exp(-Math.pow((v - 0.46) / 0.075, 2.0));
  const collarBlend = v > 0.46 ? Math.min(1.0, (v - 0.46) / 0.36) : 0.0;
  const y =
    spec.apexHeight * (1.0 - Math.pow(v, 1.92)) -
    groove * 0.036 -
    spec.lappetYDrop * Math.max(0, (v - 0.80) / 0.20) * (0.5 - 0.5 * pedaliaCos);
  let rad = spec.rimRadius * Math.sin(v * Math.PI * 0.5);
  rad *= 1.0 - spec.coronalGroove * groove;
  rad *= 1.0 + spec.lappetRadialAmp * collarBlend * (0.55 + 0.45 * pedaliaCos);
  return { r: rad, y };
}

function evalMedusaMarginPoint(
  spec: MedusaMorphSpec,
  theta: number
): { r: number; y: number } {
  if (spec.species === 'hydromedusa') {
    return { r: 0.44, y: 0.01 };
  }
  const pt = evalMedusaBellPoint(spec, 1.0, theta);
  return { r: pt.r, y: pt.y + 0.01 };
}

function createSoftBodyMedusaGeometry(spec: MedusaMorphSpec): THREE.BufferGeometry {
  const rings = spec.rings;
  const sectors = spec.sectors;
  const vertices: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let r = 0; r <= rings; r++) {
    const v = r / rings; // 0 = apex, 1 = margin rim
    for (let s = 0; s <= sectors; s++) {
      const u = s / sectors;
      const theta = u * Math.PI * 2;
      const pt = evalMedusaBellPoint(spec, v, theta);
      vertices.push(pt.r * Math.cos(theta), pt.y, pt.r * Math.sin(theta));
      uvs.push(u, v);
    }
  }

  for (let r = 0; r < rings; r++) {
    for (let s = 0; s < sectors; s++) {
      const a = r * (sectors + 1) + s;
      const b = (r + 1) * (sectors + 1) + s;
      const c = (r + 1) * (sectors + 1) + (s + 1);
      const d = r * (sectors + 1) + (s + 1);

      indices.push(a, b, d);
      indices.push(b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function createCurvedRadialCanalGeometry(spec: MedusaMorphSpec): THREE.BufferGeometry {
  const pts: THREE.Vector3[] = [];
  const steps = 14;
  for (let i = 0; i <= steps; i++) {
    const v = 0.08 + (i / steps) * 0.88;
    const pt = evalMedusaBellPoint(spec, v, 0);
    // Hug the inner subumbrella surface cleanly
    pts.push(new THREE.Vector3(pt.r * 0.94, pt.y * 0.96, 0));
  }
  const curve = new THREE.CatmullRomCurve3(pts);
  return new THREE.TubeGeometry(curve, 14, spec.species === 'sea_nettle' ? 0.006 : 0.008, 6, false);
}

function createRuffledOralArmGeometry(spec: MedusaMorphSpec): THREE.BufferGeometry {
  const rows = 24;
  const cols = 4;
  const vertices: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let r = 0; r <= rows; r++) {
    const t = r / rows; // 0 = base near manubrium, 1 = trailing tip
    const y = -t * spec.oralArmLength;
    const envWidth = spec.oralArmWidth * Math.sin(Math.pow(t, 0.55) * Math.PI * 0.92 + 0.18);
    const twist = t * spec.oralArmTwists * Math.PI * 2;
    const ruffleWave = Math.sin(t * spec.oralArmRuffles * Math.PI * 2);
    const spineX = Math.sin(t * Math.PI * 2.2) * (0.025 + t * 0.03);
    const spineZ = Math.cos(t * Math.PI * 1.9) * (0.018 + t * 0.025);

    for (let c = 0; c <= cols; c++) {
      const u = c / cols;
      const lat = (u - 0.5) * 2.0; // -1..1 across ribbon width
      const edgeAmp = lat * envWidth * (1.0 + Math.abs(lat) * 0.45 * ruffleWave);
      const pleatZ = Math.abs(lat) * ruffleWave * envWidth * 0.48;
      const rx = edgeAmp * Math.cos(twist) - pleatZ * Math.sin(twist);
      const rz = edgeAmp * Math.sin(twist) + pleatZ * Math.cos(twist);

      vertices.push(spineX + rx, y, spineZ + rz);
      uvs.push(u, t);
    }
  }

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const a = r * (cols + 1) + c;
      const b = (r + 1) * (cols + 1) + c;
      const d = (r + 1) * (cols + 1) + (c + 1);
      const e = r * (cols + 1) + (c + 1);
      indices.push(a, b, e);
      indices.push(b, d, e);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function bindMedusaBellShader(mat: THREE.MeshStandardMaterial, uniforms: MedusaBellUniforms): void {
  mat.customProgramCacheKey = () => 'medusa_mesoglea_v1';
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uniforms.uTime;
    shader.uniforms.uPhase = uniforms.uPhase;
    shader.uniforms.uConstriction = uniforms.uConstriction;
    shader.uniforms.uAlertness = uniforms.uAlertness;
    shader.uniforms.uRibCount = uniforms.uRibCount;
    shader.uniforms.uCoronalBand = uniforms.uCoronalBand;
    shader.uniforms.uRimColor = uniforms.uRimColor;

    shader.vertexShader = `
      varying vec2 vBellUv;
      ${shader.vertexShader}
    `.replace(
      '#include <begin_vertex>',
      `
      #include <begin_vertex>
      vBellUv = uv;
      `
    );

    shader.fragmentShader = `
      varying vec2 vBellUv;
      uniform float uTime;
      uniform float uPhase;
      uniform float uConstriction;
      uniform float uAlertness;
      uniform float uRibCount;
      uniform float uCoronalBand;
      uniform vec3 uRimColor;
      ${shader.fragmentShader}
    `
      .replace(
        '#include <emissivemap_fragment>',
        `
        #include <emissivemap_fragment>
        float bellNdotV = abs(dot(normalize(vNormal), normalize(vViewPosition)));
        float bellFresnel = pow(1.0 - clamp(bellNdotV, 0.0, 1.0), 1.85);
        float bellRib = 0.5 + 0.5 * cos(vBellUv.x * 6.2831853 * uRibCount);
        float wavePos = fract(uPhase);
        float bellPulseWave = exp(-pow((vBellUv.y - wavePos) / 0.14, 2.0)) * (0.32 + uAlertness * 0.90);
        float bellCoronal = uCoronalBand * exp(-pow((vBellUv.y - 0.46) / 0.055, 2.0));
        float bellRimBand = smoothstep(0.76, 1.0, vBellUv.y);
        totalEmissiveRadiance += uRimColor * (
          bellFresnel * (0.62 + max(0.0, uConstriction) * 0.25) +
          bellRib * 0.14 * smoothstep(0.15, 0.90, vBellUv.y) +
          bellPulseWave * 0.68 +
          bellCoronal * 1.15 +
          bellRimBand * 0.36
        );
        `
      )
      .replace(
        '#include <dithering_fragment>',
        `
        float alphaNdotV = abs(dot(normalize(vNormal), normalize(vViewPosition)));
        float alphaFresnel = pow(1.0 - clamp(alphaNdotV, 0.0, 1.0), 1.85);
        float alphaRim = smoothstep(0.76, 1.0, vBellUv.y);
        float alphaCoronal = uCoronalBand * exp(-pow((vBellUv.y - 0.46) / 0.055, 2.0));
        gl_FragColor.a = clamp(gl_FragColor.a * (0.58 + alphaFresnel * 0.90 + alphaRim * 0.24 + alphaCoronal * 0.35), 0.10, 0.94);
        #include <dithering_fragment>
        `
      );
  };
}

export class MicroFaunaRenderer {
  public group: THREE.Group;
  private scene: THREE.Scene;
  private sim: MicroFaunaSimulation;
  private nodes: Map<string, EntityRenderNode> = new Map();
  private frameCounter: number = 0;
  private terrainContact = new TerrainContactIndex();

  // Zero-allocation reusable scratch objects
  private static readonly _activeIdSet = new Set<string>();
  private static readonly _tmpInvQuat = new THREE.Quaternion();
  private static readonly _tmpLocalMargin = new THREE.Vector3();
  private static readonly _tmpWorldAnchor = new THREE.Vector3();
  private static readonly _tmpDiff = new THREE.Vector3();
  private static readonly _tmpLocalPt = new THREE.Vector3();
  private static readonly _tmpBellUp = new THREE.Vector3();
  private static readonly _tmpRadialWorld = new THREE.Vector3();
  private static readonly _tmpPrevPt = new THREE.Vector3();
  private static readonly _tmpStepVel = new THREE.Vector3();
  private static readonly _tmpTangent = new THREE.Vector3();
  private static readonly _tmpLocalVel = new THREE.Vector3();

  // Pre-allocated static geometry cache
  private geoCache!: SharedGeometryCache;

  // Shared high-fidelity PBR Materials
  private materials!: {
    shoreCrabCarapace: THREE.MeshStandardMaterial;
    hermitCrabBody: THREE.MeshStandardMaterial;
    hermitShell: THREE.MeshStandardMaterial;
    crabLeg: THREE.MeshStandardMaterial;
    crabLegJoint: THREE.MeshStandardMaterial;
    crabClawTip: THREE.MeshStandardMaterial;
    crabEye: THREE.MeshStandardMaterial;
    neriteShell: THREE.MeshStandardMaterial;
    mysteryShell: THREE.MeshStandardMaterial;
    neriteFoot: THREE.MeshStandardMaterial;
    snailFoot: THREE.MeshStandardMaterial;
    neriteHead: THREE.MeshStandardMaterial;
    snailHead: THREE.MeshStandardMaterial;
    neriteTentacle: THREE.MeshStandardMaterial;
    snailTentacle: THREE.MeshStandardMaterial;
    snailOperculum: THREE.MeshStandardMaterial;
    medusaBell: THREE.MeshStandardMaterial;
    medusaCanals: THREE.MeshStandardMaterial;
    medusaManubrium: THREE.MeshStandardMaterial;
    medusaRhopalia: THREE.MeshStandardMaterial;
    medusaTentacle: THREE.LineBasicMaterial;
    shrimpExoskeleton: THREE.MeshStandardMaterial;
    shrimpInternal: THREE.MeshStandardMaterial;
    shrimpEye: THREE.MeshStandardMaterial;
    shrimpAntenna: THREE.LineBasicMaterial;
  };

  constructor(scene: THREE.Scene, sim: MicroFaunaSimulation) {
    this.scene = scene;
    this.sim = sim;
    this.group = new THREE.Group();
    this.scene.add(this.group);

    this.initGeometries();
    this.initMaterials();
    this.rebuildMeshes();
  }

  private initGeometries() {
    // Generate high-detail crab leg & claw components
    const crabLegParts = createHighDetailCrabLegGeometries();
    const crabClawParts = createHighDetailClawGeometries();

    // Crab eyestalks & antennules
    const crabEyeStem = new THREE.CylinderGeometry(0.024, 0.028, 0.16, 12);
    const crabEyeCornea = new THREE.SphereGeometry(0.044, 12, 10);
    const crabAntennule = new THREE.CylinderGeometry(0.009, 0.004, 0.24, 8);

    // Snail operculum & cephalic head/snout components
    const snailOperculum = new THREE.CylinderGeometry(0.072, 0.072, 0.010, 18);
    snailOperculum.scale(0.84, 1.0, 1.14);

    const snailHeadLobe = new THREE.SphereGeometry(0.068, 16, 12);
    snailHeadLobe.scale(1.06, 0.56, 1.16);

    const snailOralVeil = new THREE.SphereGeometry(0.044, 12, 10);
    snailOralVeil.scale(1.12, 0.36, 0.84);

    const snailEyeSpot = new THREE.SphereGeometry(0.014, 8, 8);

    // Multi-Species Medusa Geometries
    const speciesKeys: MedusaMorphSpecies[] = ['hydromedusa', 'moon_jelly', 'sea_nettle', 'crown_jelly'];
    const medusaBellBases = {} as Record<MedusaMorphSpecies, THREE.BufferGeometry>;
    const medusaRingCanals = {} as Record<MedusaMorphSpecies, THREE.BufferGeometry>;
    const medusaRadialCanals = {} as Record<MedusaMorphSpecies, THREE.BufferGeometry>;
    const medusaOralArms = {} as Record<MedusaMorphSpecies, THREE.BufferGeometry>;

    for (const sp of speciesKeys) {
      const spec = MEDUSA_MORPH_SPECS[sp];
      medusaBellBases[sp] = createSoftBodyMedusaGeometry(spec);
      const ringRadius = sp === 'hydromedusa' ? 0.44 : spec.rimRadius * (1.0 - spec.lappetRadialAmp * 0.25);
      const ringGeo = new THREE.TorusGeometry(ringRadius, sp === 'moon_jelly' ? 0.009 : 0.011, 8, 40);
      ringGeo.rotateX(Math.PI * 0.5);
      medusaRingCanals[sp] = ringGeo;
      medusaRadialCanals[sp] = createCurvedRadialCanalGeometry(spec);
      medusaOralArms[sp] = createRuffledOralArmGeometry(spec);
    }

    const crownGroovePt = evalMedusaBellPoint(MEDUSA_MORPH_SPECS.crown_jelly, 0.46, 0);
    const medusaCoronalRing = new THREE.TorusGeometry(crownGroovePt.r * 0.99, 0.014, 8, 40);
    medusaCoronalRing.rotateX(Math.PI * 0.5);

    const medusaHorseshoeGonad = new THREE.TorusGeometry(0.086, 0.018, 8, 18, Math.PI * 1.48);
    medusaHorseshoeGonad.rotateX(Math.PI * 0.5);

    const medusaRadialGonadSac = new THREE.SphereGeometry(0.028, 10, 8);
    medusaRadialGonadSac.scale(0.85, 1.35, 0.85);

    const medusaRhopalium = new THREE.SphereGeometry(0.020, 8, 8);
    const medusaNematocystBulb = new THREE.SphereGeometry(0.014, 6, 6);

    const medusaManubriumTube = new THREE.CylinderGeometry(0.036, 0.068, 0.20, 14);
    medusaManubriumTube.translate(0, 0.10, 0);

    // Ghost Shrimp Geometries
    const shrimpCarapace = createShrimpCarapaceGeometry();
    const shrimpSomites: THREE.BufferGeometry[] = [];
    for (let s = 0; s < 6; s++) {
      shrimpSomites.push(createShrimpSomiteGeometry(s));
    }
    const shrimpTelson = createShrimpTelsonGeometry();
    const shrimpUropodExo = createShrimpUropodGeometry(true);
    const shrimpUropodEndo = createShrimpUropodGeometry(false);
    const shrimpPereiopodSegments = [
      createShrimpPereiopodSegmentGeometry(0, 0.34),
      createShrimpPereiopodSegmentGeometry(0.34, 0.68),
      createShrimpPereiopodSegmentGeometry(0.68, 1),
    ];
    const shrimpPleopod = new THREE.CylinderGeometry(0.007, 0.002, 0.15, 6);
    shrimpPleopod.translate(0, -0.075, 0);
    const shrimpEyeCornea = new THREE.SphereGeometry(0.034, 10, 8);
    const shrimpInternalOrgan = new THREE.SphereGeometry(0.048, 12, 10);
    shrimpInternalOrgan.scale(0.85, 0.9, 1.4);

    this.geoCache = {
      shoreCrabCarapace: createHighDetailCrabCarapaceGeometry(),
      crabCoxa: crabLegParts.coxa,
      crabMerus: crabLegParts.merus,
      crabCarpus: crabLegParts.carpusPropodus,
      crabDactylus: crabLegParts.dactylus,
      crabClawPropodus: crabClawParts.propodus,
      crabClawDactylus: crabClawParts.dactylus,
      crabEyeStem,
      crabEyeCornea,
      crabAntennule,
      hermitShell: createHighResolutionHermitShellGeometry(),

      neriteShell: createSpiralSnailShellGeometry(true),
      mysteryShell: createSpiralSnailShellGeometry(false),
      snailFoot: createOrganicSnailFootGeometry(),
      snailTentacle: createSnailTentacleGeometry(),
      snailOperculum,
      snailHeadLobe,
      snailOralVeil,
      snailEyeSpot,

      medusaBellBases,
      medusaRingCanals,
      medusaRadialCanals,
      medusaOralArms,
      medusaCoronalRing,
      medusaHorseshoeGonad,
      medusaRadialGonadSac,
      medusaRhopalium,
      medusaNematocystBulb,
      medusaManubriumTube,

      shrimpCarapace,
      shrimpSomites,
      shrimpTelson,
      shrimpUropodExo,
      shrimpUropodEndo,
      shrimpPereiopodSegments,
      shrimpPleopod,
      shrimpEyeCornea,
      shrimpInternalOrgan,
    };
  }

  private ownedSurfaceTextures: THREE.Texture[] = [];

  private initMaterials() {
    const faunaMaps = createMicroFaunaMaps(256);
    this.ownedSurfaceTextures.push(faunaMaps.crab.normalMap, faunaMaps.snail.normalMap);
    if (faunaMaps.crab.roughnessMap) this.ownedSurfaceTextures.push(faunaMaps.crab.roughnessMap);
    if (faunaMaps.snail.roughnessMap) this.ownedSurfaceTextures.push(faunaMaps.snail.roughnessMap);

    this.materials = {
      shoreCrabCarapace: new THREE.MeshStandardMaterial({
        color: 0xa83c26, // Deep rich carcinus terracotta rust
        normalMap: faunaMaps.crab.normalMap,
        normalScale: new THREE.Vector2(0.85, 0.85),
        roughnessMap: faunaMaps.crab.roughnessMap,
        roughness: 0.42,
        metalness: 0.14,
        side: THREE.DoubleSide,
      }),
      hermitCrabBody: new THREE.MeshStandardMaterial({
        color: 0xd96b27, // Warm banded intertidal hermit orange-terracotta
        normalMap: faunaMaps.crab.normalMap,
        normalScale: new THREE.Vector2(0.75, 0.75),
        roughnessMap: faunaMaps.crab.roughnessMap,
        roughness: 0.38,
        metalness: 0.10,
        side: THREE.DoubleSide,
      }),
      hermitShell: new THREE.MeshStandardMaterial({
        color: 0xffffff, // Tinted by mottled calcareous vertex colors
        vertexColors: true,
        normalMap: faunaMaps.snail.normalMap,
        normalScale: new THREE.Vector2(0.95, 0.95),
        roughnessMap: faunaMaps.snail.roughnessMap,
        roughness: 0.44,
        metalness: 0.08,
        side: THREE.DoubleSide,
      }),
      crabLeg: new THREE.MeshStandardMaterial({
        color: 0xc25e36,
        normalMap: faunaMaps.crab.normalMap,
        normalScale: new THREE.Vector2(0.55, 0.55),
        roughness: 0.44,
        metalness: 0.08,
        side: THREE.DoubleSide,
      }),
      crabLegJoint: new THREE.MeshStandardMaterial({
        color: 0x8a321c,
        roughness: 0.5,
        side: THREE.DoubleSide,
      }),
      crabClawTip: new THREE.MeshStandardMaterial({
        color: 0x2e120c,
        normalMap: faunaMaps.crab.normalMap,
        normalScale: new THREE.Vector2(0.45, 0.45),
        roughness: 0.28,
        metalness: 0.3,
        side: THREE.DoubleSide,
      }),
      crabEye: new THREE.MeshStandardMaterial({
        color: 0x08080a,
        roughness: 0.06,
        metalness: 0.95,
      }),
      neriteShell: new THREE.MeshStandardMaterial({
        color: 0xffffff,
        vertexColors: true,
        normalMap: faunaMaps.snail.normalMap,
        normalScale: new THREE.Vector2(0.85, 0.85),
        roughnessMap: faunaMaps.snail.roughnessMap,
        roughness: 0.28,
        metalness: 0.12,
        side: THREE.DoubleSide,
      }),
      mysteryShell: new THREE.MeshStandardMaterial({
        color: 0xffffff,
        vertexColors: true,
        normalMap: faunaMaps.snail.normalMap,
        normalScale: new THREE.Vector2(0.70, 0.70),
        roughnessMap: faunaMaps.snail.roughnessMap,
        roughness: 0.24,
        metalness: 0.10,
        side: THREE.DoubleSide,
      }),
      neriteFoot: new THREE.MeshStandardMaterial({
        color: 0x8d826e, // Authentic smoky taupe-olive Zebra Nerite soft body
        vertexColors: true,
        emissive: 0x241f16,
        emissiveIntensity: 0.16,
        roughness: 0.38,
        metalness: 0.04,
        transparent: false,
        opacity: 1.0,
        depthWrite: true,
        side: THREE.DoubleSide,
      }),
      snailFoot: new THREE.MeshStandardMaterial({
        color: 0xf4cf94, // Iconic warm creamy-gold Mystery Snail soft body
        vertexColors: true,
        emissive: 0x3b260f,
        emissiveIntensity: 0.18,
        roughness: 0.34,
        metalness: 0.04,
        transparent: false,
        opacity: 1.0,
        depthWrite: true,
        side: THREE.DoubleSide,
      }),
      neriteHead: new THREE.MeshStandardMaterial({
        color: 0x827764,
        emissive: 0x221d15,
        emissiveIntensity: 0.16,
        roughness: 0.38,
        metalness: 0.04,
        transparent: false,
        opacity: 1.0,
        depthWrite: true,
        side: THREE.DoubleSide,
      }),
      snailHead: new THREE.MeshStandardMaterial({
        color: 0xe6be80,
        emissive: 0x38220c,
        emissiveIntensity: 0.18,
        roughness: 0.36,
        metalness: 0.04,
        transparent: false,
        opacity: 1.0,
        depthWrite: true,
        side: THREE.DoubleSide,
      }),
      neriteTentacle: new THREE.MeshStandardMaterial({
        color: 0x998e7a,
        emissive: 0x241f16,
        emissiveIntensity: 0.16,
        roughness: 0.38,
        transparent: false,
        opacity: 1.0,
        depthWrite: true,
        side: THREE.DoubleSide,
      }),
      snailTentacle: new THREE.MeshStandardMaterial({
        color: 0xf0ca8e,
        emissive: 0x38220c,
        emissiveIntensity: 0.18,
        roughness: 0.36,
        transparent: false,
        opacity: 1.0,
        depthWrite: true,
        side: THREE.DoubleSide,
      }),
      snailOperculum: new THREE.MeshStandardMaterial({
        color: 0x523e2c,
        roughness: 0.65,
        metalness: 0.05,
      }),
      medusaBell: new THREE.MeshStandardMaterial({
        color: 0xd6f4fa,
        roughness: 0.18,
        metalness: 0.05,
        transparent: true,
        opacity: 0.55,
        depthWrite: false,
        emissive: 0x0284c7,
        emissiveIntensity: 0.35,
      }),
      medusaCanals: new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        emissive: 0x0284c7,
        emissiveIntensity: 0.50,
        transparent: true,
        opacity: 0.80,
        depthWrite: false,
      }),
      medusaManubrium: new THREE.MeshStandardMaterial({
        color: 0xf59e0b,
        emissive: 0xb45309,
        emissiveIntensity: 0.35,
        roughness: 0.3,
        transparent: true,
        opacity: 0.85,
        depthWrite: false,
      }),
      medusaRhopalia: new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        emissive: 0x0284c7,
        emissiveIntensity: 0.45,
      }),
      medusaTentacle: new THREE.LineBasicMaterial({
        color: 0x7dd3fc,
        transparent: true,
        opacity: 0.65,
        depthWrite: false,
      }),
      shrimpExoskeleton: new THREE.MeshStandardMaterial({
        color: 0xebf8ff,
        roughness: 0.16,
        metalness: 0.05,
        transparent: true,
        opacity: 0.58,
        depthWrite: false,
      }),
      shrimpInternal: new THREE.MeshStandardMaterial({
        color: 0xd97706,
        roughness: 0.35,
        metalness: 0.1,
        emissive: 0xb45309,
        emissiveIntensity: 0.3,
      }),
      shrimpEye: new THREE.MeshStandardMaterial({
        color: 0x09090b,
        roughness: 0.1,
        metalness: 0.9,
      }),
      shrimpAntenna: new THREE.LineBasicMaterial({
        color: 0xc7d2fe,
        transparent: true,
        opacity: 0.7,
        depthWrite: false,
      }),
    };
  }

  private disposeNode(node: EntityRenderNode) {
    node.crabArticulation?.dispose();
    if (node.medusaBellMesh) {
      node.medusaBellMesh.geometry.dispose();
    }
    if (node.medusaOralArmRigs) {
      for (const armRig of node.medusaOralArmRigs) {
        armRig.mesh.geometry.dispose();
      }
    }
    if (node.medusaTentacles) {
      for (const t of node.medusaTentacles) {
        t.line.geometry.dispose();
      }
    }
    if (node.shrimpAntennae) {
      for (const ant of node.shrimpAntennae) {
        ant.geometry.dispose();
      }
    }
    if (node.medusaBellMat) node.medusaBellMat.dispose();
    if (node.medusaCanalsMat) node.medusaCanalsMat.dispose();
    if (node.medusaManubriumMat) node.medusaManubriumMat.dispose();
    if (node.medusaRhopaliaMat) node.medusaRhopaliaMat.dispose();
    if (node.medusaRhopaliaMats) {
      for (const m of node.medusaRhopaliaMats) {
        m.dispose();
      }
    }
    if (node.medusaTentacleMat) node.medusaTentacleMat.dispose();
  }

  /** Register an explicitly walkable static surface for BVH-accelerated crab foot queries. */
  public registerWalkableSurface(mesh: THREE.Mesh): void {
    this.terrainContact.register(mesh);
  }

  public unregisterWalkableSurface(mesh: THREE.Mesh): void {
    this.terrainContact.unregister(mesh);
  }

  /** Refit the BVH after the registered terrain's vertex positions change. */
  public refitWalkableSurface(mesh: THREE.Mesh): void {
    this.terrainContact.refit(mesh);
  }

  public rebuildMeshes() {
    for (const [, node] of this.nodes.entries()) {
      this.disposeNode(node);
    }

    while (this.group.children.length > 0) {
      this.group.remove(this.group.children[0]);
    }
    this.nodes.clear();

    for (const entity of this.sim.entities) {
      let node: EntityRenderNode | null = null;
      switch (entity.category) {
        case 'crab':
          node = this.buildCrabMesh(entity);
          break;
        case 'snail':
          node = this.buildSnailMesh(entity);
          break;
        case 'medusa':
          node = this.buildMedusaMesh(entity);
          break;
        case 'shrimp':
          node = this.buildShrimpMesh(entity);
          break;
      }

      if (node) {
        this.nodes.set(entity.id, node);
        this.group.add(node.group);
      }
    }
  }

  // ==========================================================================
  // 1. HIGH-FIDELITY ANATOMICALLY SCULPTED CRAB RIG
  // ==========================================================================
  private buildCrabMesh(entity: MicroFaunaEntity): EntityRenderNode {
    const root = new THREE.Group();
    const isHermit = entity.species === 'hermit_crab';
    const bodyMat = isHermit ? this.materials.hermitCrabBody : this.materials.shoreCrabCarapace;

    // 1. Anatomically sculpted carapace (compact calcified cephalic shield tucked inside shell mouth for hermits)
    const shellMesh = new THREE.Mesh(this.geoCache.shoreCrabCarapace, bodyMat);
    shellMesh.position.set(0, isHermit ? 0.048 : 0.08, isHermit ? 0.075 : 0);
    if (isHermit) {
      shellMesh.scale.set(0.24, 0.56, 0.54);
    }
    root.add(shellMesh);

    // Conical Gastropod Shelter Shell wrapping directly around the hermit crab's rear body
    let hermitShell: THREE.Mesh | undefined;
    if (isHermit) {
      hermitShell = new THREE.Mesh(this.geoCache.hermitShell, this.materials.hermitShell);
      hermitShell.position.set(0, 0.0, 0.0);
      hermitShell.scale.set(1.22, 1.22, 1.22);
      root.add(hermitShell);
    }

    // 2. Eyestalks & Antennules
    const eyestalkGroups: THREE.Group[] = [];
    const eyeSpread = isHermit ? 0.042 : 0.10;
    const eyeY = isHermit ? 0.102 : 0.18;
    const eyeZ = isHermit ? 0.18 : 0.22;
    [-eyeSpread, eyeSpread].forEach((xOffset) => {
      const eyeGrp = new THREE.Group();
      eyeGrp.position.set(xOffset, eyeY, eyeZ);

      const stem = new THREE.Mesh(this.geoCache.crabEyeStem, this.materials.crabLeg);
      stem.rotation.x = isHermit ? 0.62 : 0.35;
      if (isHermit) stem.scale.set(0.85, 0.80, 0.85);
      eyeGrp.add(stem);

      const cornea = new THREE.Mesh(this.geoCache.crabEyeCornea, this.materials.crabEye);
      cornea.position.set(0, isHermit ? 0.072 : 0.09, isHermit ? 0.036 : 0.04);
      if (isHermit) cornea.scale.set(0.88, 0.88, 0.88);
      eyeGrp.add(cornea);

      root.add(eyeGrp);
      eyestalkGroups.push(eyeGrp);
    });

    // Twin exploratory antennules between the eyestalks
    const antennuleGroup = new THREE.Group();
    antennuleGroup.position.set(0, isHermit ? 0.088 : 0.16, isHermit ? 0.20 : 0.26);
    [-0.03, 0.03].forEach((x) => {
      const ant = new THREE.Mesh(this.geoCache.crabAntennule, this.materials.crabLeg);
      ant.position.set(isHermit ? x * 0.72 : x, 0.04, 0.04);
      ant.rotation.x = isHermit ? 1.12 : 0.5;
      ant.rotation.z = x * 3.0;
      if (isHermit) ant.scale.set(0.75, 0.72, 0.75);
      antennuleGroup.add(ant);
    });
    root.add(antennuleGroup);

    // 3. Chelipeds (Claws): Articulated Arm, Swollen Propodus Palm & Hinged Dactylus Pivot
    const buildClaw = (isLeft: boolean, clawScale: number): {
      clawGroup: THREE.Bone;
      propodus: THREE.Bone;
      dactyl: THREE.Bone;
    } => {
      const clawGroup = new THREE.Bone();
      const side = isLeft ? -1 : 1;
      const armScale = isHermit ? clawScale * 0.72 : clawScale;
      const palmScale = isHermit ? clawScale * 0.84 : clawScale;
      const armRotation = isHermit
        ? new THREE.Euler(0.86, side * 0.14, -side * 0.24, 'YXZ')
        : new THREE.Euler(-0.30, 0, -side * 0.56, 'YXZ');
      const palmRotation = isHermit
        ? new THREE.Euler(0.22, -side * 0.18, -side * 0.10, 'YXZ')
        : new THREE.Euler(0.12, side * 0.28, -side * 0.15, 'YXZ');
      const dactylOffset = isHermit
        ? new THREE.Vector3(0, 0.038 * clawScale, 0.024 * clawScale)
        : new THREE.Vector3(0, 0.05 * clawScale, 0.04 * clawScale);

      // The proximal bone carries the existing merus mesh and preserves the
      // established posture animation at the body attachment.
      const arm = new THREE.Mesh(this.geoCache.crabMerus, this.materials.crabLeg);
      arm.rotation.copy(armRotation);
      arm.scale.setScalar(armScale);
      clawGroup.add(arm);

      const armLength = 0.32 * armScale;
      const armTip = new THREE.Vector3(0, armLength, 0).applyEuler(armRotation);
      const palmQuaternion = new THREE.Quaternion().setFromEuler(palmRotation);

      // Propodus is a true child joint at the distal end of the merus.
      const propodus = new THREE.Bone();
      propodus.name = `crab.cheliped.${isLeft ? 'left' : 'right'}.propodus`;
      propodus.position.copy(armTip);
      propodus.rotation.copy(palmRotation);
      clawGroup.add(propodus);

      const palm = new THREE.Mesh(this.geoCache.crabClawPropodus, bodyMat);
      palm.scale.setScalar(palmScale);
      propodus.add(palm);

      // Express the dactyl hinge offset in propodus-local coordinates so its
      // world-space rest pose matches the former independently-parented pivot.
      const dactyl = new THREE.Bone();
      dactyl.name = `crab.cheliped.${isLeft ? 'left' : 'right'}.dactylus`;
      dactyl.position.copy(dactylOffset).applyQuaternion(palmQuaternion.clone().invert());
      propodus.add(dactyl);

      const dactylMesh = new THREE.Mesh(this.geoCache.crabClawDactylus, this.materials.crabLeg);
      dactylMesh.scale.setScalar(palmScale);
      dactyl.add(dactylMesh);

      if (isHermit) clawGroup.position.set(side * 0.082, 0.072, 0.165);
      else clawGroup.position.set(side * 0.26, 0.06, 0.16);
      clawGroup.name = `crab.cheliped.${isLeft ? 'left' : 'right'}.merus`;
      root.add(clawGroup);

      return { clawGroup, propodus, dactyl };
    };

    // Hermit crabs exhibit pronounced right-handed major cheliped asymmetry
    const left = buildClaw(true, isHermit ? 0.58 : 1.15);
    const right = buildClaw(false, isHermit ? 0.86 : 1.15);

    // 4. Skeletal walking-leg articulation. Constrained full-chain CCD solves
    // footholds; gait and contact policy remain project-owned.
    const scale = entity.sizeScale * 1.55;
    root.scale.setScalar(scale);
    const crabArticulation = new CrabArticulationRig(
      root,
      this.sim,
      entity,
      {
        coxa: this.geoCache.crabCoxa,
        merus: this.geoCache.crabMerus,
        carpus: this.geoCache.crabCarpus,
        dactylus: this.geoCache.crabDactylus,
      },
      {
        coxa: this.materials.crabLegJoint,
        merus: this.materials.crabLeg,
        dactylus: this.materials.crabClawTip,
      },
      {
        isHermit,
        terrainContact: this.terrainContact,
        ...CRAB_GAIT_CONFIG[isHermit ? 'hermit_crab' : 'shore_crab'],
        swingHeight: isHermit ? 0.16 : 0.20,
      }
    );
    const crabLegs = crabArticulation.legs;
    const crabChelipedRigs = [
      new CrabChelipedArticulationRig(left.clawGroup, left.propodus, left.dactyl),
      new CrabChelipedArticulationRig(right.clawGroup, right.propodus, right.dactyl),
    ];

    // Every anatomical mesh casts: the walking legs and articulated claws are
    // as important to the crab's substrate silhouette as its carapace.
    enableCrabShadowCasters(root);

    return {
      group: root,
      category: 'crab',
      leftClaw: left.clawGroup,
      rightClaw: right.clawGroup,
      leftDactyl: left.dactyl,
      rightDactyl: right.dactyl,
      crabLegs,
      crabArticulation,
      crabChelipedRigs,
      crabAntennules: antennuleGroup,
      crabEyestalks: eyestalkGroups,
      shell: shellMesh,
      hermitShell,
    };
  }

  // ==========================================================================
  // 2. HIGH-RESOLUTION GASTROPOD SNAIL RIG
  // ==========================================================================
  private buildSnailMesh(entity: MicroFaunaEntity): EntityRenderNode {
    const root = new THREE.Group();
    const isNerite = entity.species === 'nerite_snail';

    // 1. Helicospiral Shell (seated snugly over visceral hump, aperture opening forward onto neck)
    const shellGeo = isNerite ? this.geoCache.neriteShell : this.geoCache.mysteryShell;
    const shellMat = isNerite ? this.materials.neriteShell : this.materials.mysteryShell;
    const shellMesh = new THREE.Mesh(shellGeo, shellMat);
    if (isNerite) {
      shellMesh.scale.set(0.92, 0.92, 0.92);
      shellMesh.position.set(0, 0.004, -0.02);
    } else {
      shellMesh.scale.set(0.96, 0.96, 0.96);
      shellMesh.position.set(0, 0.002, -0.04);
    }
    root.add(shellMesh);

    // 2. Smooth Continuous Gastropod Soft Body (Sleek Creeping Sole + Muscular Neck + Visceral Stalk)
    const footMat = isNerite ? this.materials.neriteFoot : this.materials.snailFoot;
    const headMat = isNerite ? this.materials.neriteHead : this.materials.snailHead;
    const tentacleMat = isNerite ? this.materials.neriteTentacle : this.materials.snailTentacle;
    const footMesh = new THREE.Mesh(this.geoCache.snailFoot, footMat);
    root.add(footMesh);

    // 3. Operculum (Flat horny trapdoor nestled cleanly atop the dorsal tail under rear shell lip)
    const operculum = new THREE.Mesh(this.geoCache.snailOperculum, this.materials.snailOperculum);
    operculum.position.set(0.0, 0.042, -0.32);
    operculum.rotation.x = 0.14;
    root.add(operculum);

    // 4. Sculpted Cephalic Head Hood, Snout Veil, Basal Eyes & Slender Sweeping Tentacles
    const snailHead = new THREE.Group();
    snailHead.position.set(0, 0.056, 0.33);

    const headLobe = new THREE.Mesh(this.geoCache.snailHeadLobe, headMat);
    headLobe.position.set(0, 0.004, 0.015);
    snailHead.add(headLobe);

    const oralVeil = new THREE.Mesh(this.geoCache.snailOralVeil, tentacleMat);
    oralVeil.position.set(0, -0.018, 0.076);
    snailHead.add(oralVeil);

    const leftTentacle = new THREE.Mesh(this.geoCache.snailTentacle, tentacleMat);
    leftTentacle.position.set(-0.046, 0.012, 0.060);
    leftTentacle.rotation.y = -0.42;
    leftTentacle.rotation.x = 0.05;
    snailHead.add(leftTentacle);

    const rightTentacle = new THREE.Mesh(this.geoCache.snailTentacle, tentacleMat);
    rightTentacle.position.set(0.046, 0.012, 0.060);
    rightTentacle.rotation.y = 0.42;
    rightTentacle.rotation.x = 0.05;
    snailHead.add(rightTentacle);

    const leftEye = new THREE.Mesh(this.geoCache.snailEyeSpot, this.materials.crabEye);
    leftEye.position.set(-0.058, 0.018, 0.058);
    snailHead.add(leftEye);

    const rightEye = new THREE.Mesh(this.geoCache.snailEyeSpot, this.materials.crabEye);
    rightEye.position.set(0.058, 0.018, 0.058);
    snailHead.add(rightEye);

    if (!isNerite) {
      // Mystery snail delicate labial palps flanking the oral snout
      const leftPalp = new THREE.Mesh(this.geoCache.snailTentacle, tentacleMat);
      leftPalp.scale.set(0.70, 0.70, 0.38);
      leftPalp.position.set(-0.040, -0.012, 0.082);
      leftPalp.rotation.y = -0.28;
      leftPalp.rotation.x = 0.30;
      snailHead.add(leftPalp);

      const rightPalp = new THREE.Mesh(this.geoCache.snailTentacle, tentacleMat);
      rightPalp.scale.set(0.70, 0.70, 0.38);
      rightPalp.position.set(0.040, -0.012, 0.082);
      rightPalp.rotation.y = 0.28;
      rightPalp.rotation.x = 0.30;
      snailHead.add(rightPalp);
    }

    root.add(snailHead);

    const scale = entity.sizeScale * 1.15;
    root.scale.set(scale, scale, scale);

    return {
      group: root,
      category: 'snail',
      shell: shellMesh,
      foot: footMesh,
      leftTentacle,
      rightTentacle,
      snailHead,
      snailOperculum: operculum,
    };
  }

  // ==========================================================================
  // 3. MULTI-MORPHOTYPE JELLYFISH RIG (Hydromedusa, Moon Jelly, Sea Nettle, Crown Jelly)
  // ==========================================================================
  private buildMedusaMesh(entity: MicroFaunaEntity): EntityRenderNode {
    const root = new THREE.Group();
    const spec = getMedusaMorphSpec(entity.species);
    const palette = getPaletteForMedusa(entity);

    const bellUniforms: MedusaBellUniforms = {
      uTime: { value: 0 },
      uPhase: { value: 0 },
      uConstriction: { value: 0 },
      uAlertness: { value: 0 },
      uRibCount: { value: spec.bellRibCount },
      uCoronalBand: { value: spec.hasCoronalRing ? 1.0 : 0.0 },
      uRimColor: { value: new THREE.Color(palette.canalsColor) },
    };

    const bellMat = new THREE.MeshStandardMaterial({
      color: palette.bellColor,
      roughness: spec.species === 'moon_jelly' ? 0.14 : 0.19,
      metalness: 0.04,
      transparent: true,
      opacity: spec.species === 'moon_jelly' ? 0.52 : spec.species === 'crown_jelly' ? 0.66 : 0.58,
      depthWrite: false,
      emissive: palette.bellEmissive,
      emissiveIntensity: 0.36,
      side: THREE.DoubleSide,
    });
    bindMedusaBellShader(bellMat, bellUniforms);

    const canalsMat = new THREE.MeshStandardMaterial({
      color: palette.canalsColor,
      emissive: palette.canalsEmissive,
      emissiveIntensity: 0.65,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
    });

    const manubriumMat = new THREE.MeshStandardMaterial({
      color: palette.manubriumColor,
      emissive: palette.manubriumEmissive,
      emissiveIntensity: 0.45,
      roughness: 0.28,
      transparent: true,
      opacity: 0.88,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

    const rhopaliaMat = new THREE.MeshStandardMaterial({
      color: palette.rhopaliaColor,
      emissive: palette.rhopaliaEmissive,
      emissiveIntensity: 0.70,
    });

    const tentacleMat = new THREE.LineBasicMaterial({
      color: palette.tentacleColor,
      transparent: true,
      opacity: spec.species === 'moon_jelly' ? 0.58 : 0.76,
      depthWrite: false,
    });

    // 1. Soft-Body Deformable Bell Mesh (Species-specific dome/saucer/coronal sculpture)
    const bellGeo = this.geoCache.medusaBellBases[spec.species].clone();
    const basePositions = Float32Array.from(bellGeo.attributes.position.array);

    const vCount = bellGeo.attributes.position.count;
    const r0Arr = new Float32Array(vCount);
    const y0Arr = new Float32Array(vCount);
    const normVArr = new Float32Array(vCount);
    const mwArr = new Float32Array(vCount);
    const az4Arr = new Float32Array(vCount);
    const cosArr = new Float32Array(vCount);
    const sinArr = new Float32Array(vCount);

    for (let i = 0; i < vCount; i++) {
      const x0 = basePositions[i * 3];
      const y0 = basePositions[i * 3 + 1];
      const z0 = basePositions[i * 3 + 2];
      const r0 = Math.sqrt(x0 * x0 + z0 * z0);
      const rIdx = Math.floor(i / (spec.sectors + 1));
      const normV = rIdx / spec.rings;
      const marginWeight = spec.hasCoronalRing
        ? normV < 0.45
          ? Math.pow(normV / 0.45, 1.5) * 0.48
          : 0.48 + Math.pow((normV - 0.45) / 0.55, 1.15) * 0.52
        : Math.pow(normV, 1.35);
      const angle = Math.atan2(z0, x0);

      r0Arr[i] = r0;
      y0Arr[i] = y0;
      normVArr[i] = normV;
      mwArr[i] = marginWeight;
      az4Arr[i] = Math.cos(Math.min(8, spec.lappets) * angle);
      cosArr[i] = Math.cos(angle);
      sinArr[i] = Math.sin(angle);
    }

    const medusaPrecomputed = {
      rings: spec.rings,
      sectors: spec.sectors,
      r0: r0Arr,
      y0: y0Arr,
      normV: normVArr,
      marginWeight: mwArr,
      azimuth4: az4Arr,
      cosAngle: cosArr,
      sinAngle: sinArr,
    };

    const bellMesh = new THREE.Mesh(bellGeo, bellMat);
    root.add(bellMesh);

    // 2. Marginal Ring Canal
    const ringMesh = new THREE.Mesh(this.geoCache.medusaRingCanals[spec.species], canalsMat);
    ringMesh.position.y = 0.01;
    root.add(ringMesh);

    // 2b. Optional Coronal Furrow Luminescent Collar (*Atolla* Crown Jelly)
    let coronalRing: THREE.Mesh | undefined;
    if (spec.hasCoronalRing) {
      coronalRing = new THREE.Mesh(this.geoCache.medusaCoronalRing, canalsMat);
      const groovePt = evalMedusaBellPoint(spec, 0.46, 0);
      coronalRing.position.y = groovePt.y;
      root.add(coronalRing);
    }

    // 3. Curved Meridian Radiating Canals
    const radialCanals: THREE.Mesh[] = [];
    const canalGeo = this.geoCache.medusaRadialCanals[spec.species];
    for (let c = 0; c < spec.numRadialCanals; c++) {
      const canal = new THREE.Mesh(canalGeo, canalsMat);
      canal.rotation.y = (c / spec.numRadialCanals) * Math.PI * 2;
      root.add(canal);
      radialCanals.push(canal);

      if (spec.bifurcatedCanals) {
        const branchL = new THREE.Mesh(canalGeo, canalsMat);
        branchL.rotation.y = canal.rotation.y + Math.PI / (spec.numRadialCanals * 2);
        branchL.scale.set(0.92, 0.92, 0.7);
        root.add(branchL);
        radialCanals.push(branchL);
      }
    }

    // 3b. Species-Characteristic Gonads (4 Horseshoe Clover Gonads on Moon Jelly; 4 Radial Sacs on Hydromedusa)
    const gonads: THREE.Mesh[] = [];
    if (spec.hasHorseshoeGonads) {
      for (let g = 0; g < 4; g++) {
        const ang = (g * Math.PI) / 2 + Math.PI / 4;
        const horseshoe = new THREE.Mesh(this.geoCache.medusaHorseshoeGonad, manubriumMat);
        horseshoe.position.set(Math.cos(ang) * 0.17, 0.17, Math.sin(ang) * 0.17);
        horseshoe.rotation.y = -ang + Math.PI * 0.5;
        root.add(horseshoe);
        gonads.push(horseshoe);
      }
    } else if (spec.hasRadialGonadSacs) {
      for (let g = 0; g < 4; g++) {
        const ang = (g * Math.PI) / 2;
        const sac = new THREE.Mesh(this.geoCache.medusaRadialGonadSac, manubriumMat);
        sac.position.set(Math.cos(ang) * 0.22, 0.27, Math.sin(ang) * 0.22);
        root.add(sac);
        gonads.push(sac);
      }
    }

    // 4. Marginal Rhopalia Statocyst Beads
    const rhopalia: THREE.Mesh[] = [];
    const rhopaliaPos: Array<{ baseR: number; baseY: number; angle: number }> = [];
    const rhopaliaMats: THREE.MeshStandardMaterial[] | undefined = spec.hasCoronalRing ? [] : undefined;

    for (let r = 0; r < spec.numRhopalia; r++) {
      // Place moon jelly rhopalia inside the 8 scalloped cleft notches
      const angle =
        spec.species === 'moon_jelly'
          ? ((r + 0.5) / spec.numRhopalia) * Math.PI * 2
          : (r / spec.numRhopalia) * Math.PI * 2;
      const mPt = evalMedusaMarginPoint(spec, angle);
      const rhopMat = spec.hasCoronalRing ? rhopaliaMat.clone() : rhopaliaMat;
      if (rhopaliaMats) rhopaliaMats.push(rhopMat);

      const rhop = new THREE.Mesh(this.geoCache.medusaRhopalium, rhopMat);
      rhop.position.set(Math.cos(angle) * mPt.r, mPt.y, Math.sin(angle) * mPt.r);
      root.add(rhop);
      rhopalia.push(rhop);
      rhopaliaPos.push({ baseR: mPt.r, baseY: mPt.y, angle });
    }

    // 5. Central Manubrium & 4 Ruffled Silk Oral Arm Curtains
    const manubriumGroup = new THREE.Group();
    const manubriumY = spec.species === 'moon_jelly' ? 0.11 : spec.species === 'sea_nettle' ? 0.22 : 0.16;
    manubriumGroup.position.set(0, manubriumY, 0);

    const tube = new THREE.Mesh(this.geoCache.medusaManubriumTube, manubriumMat);
    tube.position.set(0, -0.05, 0);
    manubriumGroup.add(tube);

    const oralArms: THREE.Mesh[] = [];
    const oralArmRigs: MedusaOralArmRig[] = [];
    const armTemplate = this.geoCache.medusaOralArms[spec.species];

    for (let a = 0; a < 4; a++) {
      const armGeo = armTemplate.clone();
      const basePos = Float32Array.from(armGeo.attributes.position.array);
      const arm = new THREE.Mesh(armGeo, manubriumMat);
      const baseAngle = (a * Math.PI) / 2 + Math.PI / 4;
      arm.position.set(Math.cos(baseAngle) * 0.04, -0.03, Math.sin(baseAngle) * 0.04);
      arm.rotation.y = baseAngle;
      manubriumGroup.add(arm);
      oralArms.push(arm);
      oralArmRigs.push({
        mesh: arm,
        basePositions: basePos,
        baseAngle,
        phaseOffset: a * 1.57,
        armLength: spec.oralArmLength,
      });
    }
    root.add(manubriumGroup);

    // 6. Trailing Soft-Body Verlet Tentacles (+ Nematocyst Tip Bulbs & Hypertrophied Lure)
    const tentacleChains: MedusaTentacleChain[] = [];
    const numTentacles = spec.numTentacles;
    const rootScale = entity.sizeScale * 1.3;

    for (let t = 0; t < numTentacles; t++) {
      const isHypertrophied = spec.hasHypertrophiedTentacle && t === 0;
      const numNodes = isHypertrophied ? 20 : spec.tentacleNodes;
      const angle = (t / numTentacles) * Math.PI * 2;
      const cosA = Math.cos(angle);
      const sinA = Math.sin(angle);
      const marginPt = evalMedusaMarginPoint(spec, angle);
      const localBase = new THREE.Vector3(cosA * marginPt.r, marginPt.y, sinA * marginPt.r);
      const restSegLen = (isHypertrophied ? 0.132 : spec.tentacleSegBase + (t % 3) * spec.tentacleSegVar) * rootScale;

      const positions = new Float32Array(numNodes * 3);
      const nodes: THREE.Vector3[] = [];
      const prevNodes: THREE.Vector3[] = [];

      for (let j = 0; j < numNodes; j++) {
        const worldPt = new THREE.Vector3(
          entity.x + localBase.x * rootScale,
          entity.y + localBase.y * rootScale - j * restSegLen,
          entity.z + localBase.z * rootScale
        );
        nodes.push(worldPt);
        prevNodes.push(worldPt.clone());

        positions[j * 3] = localBase.x;
        positions[j * 3 + 1] = localBase.y - (j * restSegLen) / rootScale;
        positions[j * 3 + 2] = localBase.z;
      }

      const lineGeo = new THREE.BufferGeometry();
      lineGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      const line = new THREE.Line(lineGeo, tentacleMat);
      line.frustumCulled = false;
      root.add(line);

      let tipBulb: THREE.Mesh | undefined;
      if (isHypertrophied || (spec.species !== 'moon_jelly' && t % 3 === 0)) {
        tipBulb = new THREE.Mesh(this.geoCache.medusaNematocystBulb, rhopaliaMat);
        tipBulb.position.set(
          positions[(numNodes - 1) * 3],
          positions[(numNodes - 1) * 3 + 1],
          positions[(numNodes - 1) * 3 + 2]
        );
        if (isHypertrophied) tipBulb.scale.setScalar(1.55);
        root.add(tipBulb);
      }

      tentacleChains.push({
        line,
        positions,
        nodes,
        prevNodes,
        localBase,
        restSegLen,
        phaseOffset: t * 0.65 + (t % 2) * 0.4,
        radialDirX: cosA,
        radialDirZ: sinA,
        tipBulb,
        isHypertrophied,
      });
    }

    root.scale.set(rootScale, rootScale, rootScale);

    return {
      group: root,
      category: 'medusa',
      medusaSpec: spec,
      medusaBellMesh: bellMesh,
      medusaBasePositions: basePositions,
      medusaPrecomputed,
      medusaRingCanal: ringMesh,
      medusaCoronalRing: coronalRing,
      medusaRadialCanals: radialCanals,
      medusaGonads: gonads,
      medusaRhopalia: rhopalia,
      medusaRhopaliaPos: rhopaliaPos,
      medusaManubrium: manubriumGroup,
      medusaOralArms: oralArms,
      medusaOralArmRigs: oralArmRigs,
      medusaTentacles: tentacleChains,
      medusaBellMat: bellMat,
      medusaBellUniforms: bellUniforms,
      medusaCanalsMat: canalsMat,
      medusaManubriumMat: manubriumMat,
      medusaRhopaliaMat: rhopaliaMat,
      medusaRhopaliaMats: rhopaliaMats,
      medusaTentacleMat: tentacleMat,
    };
  }

  // ==========================================================================
  // 4. HIGH-RESOLUTION GHOST SHRIMP RIG (PALAEMONETES TRANSLUCENT CARIDOID)
  // ==========================================================================
  private buildShrimpMesh(entity: MicroFaunaEntity): EntityRenderNode {
    const root = new THREE.Group();
    const scale = entity.sizeScale * 1.35;
    root.scale.setScalar(scale);

    // 1. Translucent Carapace with Serrated Rostrum
    const carapaceMesh = new THREE.Mesh(this.geoCache.shrimpCarapace, this.materials.shrimpExoskeleton);
    root.add(carapaceMesh);

    // Internal Visceral Organ / Hepatopancreas (Amber Glowing Gem inside Glass Cephalothorax)
    const organMesh = new THREE.Mesh(this.geoCache.shrimpInternalOrgan, this.materials.shrimpInternal);
    organMesh.position.set(0, 0.02, -0.04);
    root.add(organMesh);

    // 2. Dark Compound Stalked Eyes
    const eyeL = new THREE.Mesh(this.geoCache.shrimpEyeCornea, this.materials.shrimpEye);
    eyeL.position.set(-0.065, 0.05, 0.16);
    root.add(eyeL);

    const eyeR = new THREE.Mesh(this.geoCache.shrimpEyeCornea, this.materials.shrimpEye);
    eyeR.position.set(0.065, 0.05, 0.16);
    root.add(eyeR);

    // 3. Long Sweeping Sensory Antennae
    const shrimpAntennae: THREE.Line[] = [];
    const buildAntenna = (isLeft: boolean) => {
      const numPts = 14;
      const pts: THREE.Vector3[] = [];
      const side = isLeft ? -1 : 1;
      for (let i = 0; i < numPts; i++) {
        const t = i / (numPts - 1);
        const z = 0.18 + Math.sin(t * Math.PI * 0.4) * 0.12 - t * 0.85;
        const x = side * (0.05 + Math.sin(t * Math.PI * 0.6) * 0.18);
        const y = 0.06 + Math.sin(t * Math.PI * 0.8) * 0.14 - t * 0.05;
        pts.push(new THREE.Vector3(x, y, z));
      }
      const lineGeo = new THREE.BufferGeometry().setFromPoints(pts);
      const line = new THREE.Line(lineGeo, this.materials.shrimpAntenna);
      root.add(line);
      shrimpAntennae.push(line);
    };
    buildAntenna(true);
    buildAntenna(false);

    // 4. Ventral Pereiopods (walking legs with miniature chelae).
    // Preserve the existing mesh rest transforms while making the limb base a
    // first-class joint in the shrimp skeleton.
    const shrimpPereiopods: THREE.Bone[] = [];
    const shrimpPereiopodJoints: THREE.Bone[][] = [];
    const numLegs = 5;
    for (let l = 0; l < numLegs; l++) {
      const zOffset = 0.08 - l * 0.055;
      const makeLeg = (side: -1 | 1): THREE.Bone => {
        const rootJoint = new THREE.Bone();
        rootJoint.name = `shrimp.pereiopod.${l}.${side < 0 ? 'left' : 'right'}.coxa`;
        rootJoint.position.set(side * 0.06, -0.04, zOffset);
        rootJoint.rotation.z = -side * 0.28;
        rootJoint.rotation.x = -0.15 + l * 0.08;
        const chain = [rootJoint];
        let parent: THREE.Bone = rootJoint;
        const bounds: Array<[number, number]> = [[0, 0.34], [0.34, 0.68], [0.68, 1]];
        for (let segment = 0; segment < bounds.length; segment++) {
          const [startT, endT] = bounds[segment];
          const segmentBone = segment === 0 ? rootJoint : new THREE.Bone();
          if (segment > 0) {
            segmentBone.name = `shrimp.pereiopod.${l}.${side < 0 ? 'left' : 'right'}.${segment === 1 ? 'merus' : 'dactylus'}`;
            const length = (startT - bounds[segment - 1][0]) * 0.26;
            const curveDelta = (Math.sin(startT * Math.PI * 0.6) - Math.sin(bounds[segment - 1][0] * Math.PI * 0.6)) * 0.04;
            segmentBone.position.set(0, -length, curveDelta);
            parent.add(segmentBone);
            parent = segmentBone;
            chain.push(segmentBone);
          }
          parent.add(new THREE.Mesh(this.geoCache.shrimpPereiopodSegments[segment], this.materials.shrimpExoskeleton));
        }
        root.add(rootJoint);
        shrimpPereiopods.push(rootJoint);
        shrimpPereiopodJoints.push(chain);
        return rootJoint;
      };
      makeLeg(-1);
      makeLeg(1);
    }

    // 5. Hierarchically Articulated 6 Abdominal Somites (Chained Tail Engine)
    const shrimpSomiteGroups: THREE.Bone[] = [];
    const shrimpPleopods: THREE.Bone[] = [];
    let currentParent: THREE.Object3D = root;

    for (let s = 0; s < 6; s++) {
      const somiteGroup = new THREE.Bone();
      if (s === 0) {
        somiteGroup.position.set(0, 0, -0.22);
      } else {
        somiteGroup.position.set(0, -0.015, -0.14);
      }

      const somiteMesh = new THREE.Mesh(this.geoCache.shrimpSomites[s], this.materials.shrimpExoskeleton);
      somiteGroup.add(somiteMesh);

      // Ventral swimmerets (pleopods) under somites 0 to 4
      if (s < 5) {
        const pleopodL = new THREE.Bone();
        pleopodL.name = `shrimp.pleopod.${s}.left`;
        pleopodL.position.set(-0.035, -0.06, 0);
        pleopodL.rotation.z = 0.25;
        pleopodL.add(new THREE.Mesh(this.geoCache.shrimpPleopod, this.materials.shrimpExoskeleton));
        somiteGroup.add(pleopodL);
        shrimpPleopods.push(pleopodL);

        const pleopodR = new THREE.Bone();
        pleopodR.name = `shrimp.pleopod.${s}.right`;
        pleopodR.position.set(0.035, -0.06, 0);
        pleopodR.rotation.z = -0.25;
        pleopodR.add(new THREE.Mesh(this.geoCache.shrimpPleopod, this.materials.shrimpExoskeleton));
        somiteGroup.add(pleopodR);
        shrimpPleopods.push(pleopodR);
      }

      currentParent.add(somiteGroup);
      shrimpSomiteGroups.push(somiteGroup);
      currentParent = somiteGroup;
    }

    // 6. Tail Fan: Telson Spine + Articulated Uropods
    const telsonMesh = new THREE.Mesh(this.geoCache.shrimpTelson, this.materials.shrimpExoskeleton);
    telsonMesh.position.set(0, 0, -0.08);
    currentParent.add(telsonMesh);

    const shrimpUropods: THREE.Bone[] = [];
    const addUropod = (
      name: string,
      geometry: THREE.BufferGeometry,
      x: number,
      y: number,
      z: number,
      restYaw: number,
      side: number
    ) => {
      const bone = new THREE.Bone();
      bone.name = name;
      bone.position.set(x, y, z);
      bone.rotation.y = restYaw;
      bone.userData.restYaw = restYaw;
      bone.userData.side = side;
      bone.add(new THREE.Mesh(geometry, this.materials.shrimpExoskeleton));
      currentParent.add(bone);
      shrimpUropods.push(bone);
    };

    addUropod('shrimp.uropod.exopod.left', this.geoCache.shrimpUropodExo, -0.03, -0.01, -0.06, 0.32, 1);
    addUropod('shrimp.uropod.exopod.right', this.geoCache.shrimpUropodExo, 0.03, -0.01, -0.06, -0.32, -1);
    addUropod('shrimp.uropod.endopod.left', this.geoCache.shrimpUropodEndo, -0.015, -0.005, -0.06, 0.16, 1);
    addUropod('shrimp.uropod.endopod.right', this.geoCache.shrimpUropodEndo, 0.015, -0.005, -0.06, -0.16, -1);

    // One skeleton now covers the abdominal chain and all rigid appendage roots.
    // Traversal preserves parent-before-child order for the branched pleopods.
    root.updateWorldMatrix(true, true);
    const shrimpBones: THREE.Bone[] = [];
    root.traverse((object) => {
      if (object instanceof THREE.Bone) shrimpBones.push(object);
    });
    const shrimpSkeleton = new THREE.Skeleton(shrimpBones);
    shrimpSkeleton.calculateInverses();

    return {
      group: root,
      category: 'shrimp',
      shrimpSomiteGroups,
      shrimpSkeleton,
      shrimpPereiopods,
      shrimpPereiopodJoints,
      shrimpPleopods,
      shrimpUropods,
      shrimpAntennae,
    };
  }

  // ==========================================================================
  // RENDER LOOP & REAL-TIME ANATOMICAL ANIMATION
  // ==========================================================================
  public update(dt: number) {
    this.frameCounter++;
    const currentEntityIds = MicroFaunaRenderer._activeIdSet;
    currentEntityIds.clear();
    for (let i = 0; i < this.sim.entities.length; i++) {
      currentEntityIds.add(this.sim.entities[i].id);
    }

    // Remove defunct entities
    for (const [id, node] of this.nodes.entries()) {
      if (!currentEntityIds.has(id)) {
        this.disposeNode(node);
        this.group.remove(node.group);
        this.nodes.delete(id);
      }
    }

    // Update active entities
    for (const entity of this.sim.entities) {
      let node = this.nodes.get(entity.id);
      if (!node) {
        switch (entity.category) {
          case 'crab':
            node = this.buildCrabMesh(entity);
            break;
          case 'snail':
            node = this.buildSnailMesh(entity);
            break;
          case 'medusa':
            node = this.buildMedusaMesh(entity);
            break;
          case 'shrimp':
            node = this.buildShrimpMesh(entity);
            break;
        }
        if (node) {
          this.nodes.set(entity.id, node);
          this.group.add(node.group);
        }
      }

      if (!node) continue;

      // Synchronize world transform
      node.group.position.set(entity.x, entity.y, entity.z);
      node.group.rotation.set(entity.pitch, entity.rotationY, entity.roll, 'YXZ');

      switch (entity.category) {
        case 'crab':
          this.animateCrab(node, entity, dt);
          break;
        case 'snail':
          this.animateSnail(node, entity);
          break;
        case 'medusa':
          this.animateMedusa(node, entity, dt);
          break;
        case 'shrimp':
          this.animateShrimp(node, entity);
          break;
      }
    }
  }

  private animateCrab(node: EntityRenderNode, entity: MicroFaunaEntity, dt: number) {
    const cycle = entity.animCycle;
    const isMoving = Math.abs(entity.vx) > 0.05 || Math.abs(entity.vz) > 0.05;
    const gait = entity.crabGaitPhase ?? cycle * 3.4;
    const isHermit = entity.species === 'hermit_crab';

    // 0. Hermit Crab Gastropod Shell Bob & Shell-Tuck Defense (keeps shell snugly seated over rear thorax)
    if (node.hermitShell) {
      if (entity.state === 'defensive' || entity.state === 'buried') {
        node.hermitShell.position.set(0, -0.008, 0.04);
        node.hermitShell.rotation.set(0.08, 0.0, 0.0);
      } else {
        const shellBob = isMoving ? Math.sin(gait * 2.0) * 0.025 : Math.sin(cycle * 1.4) * 0.010;
        node.hermitShell.position.set(0, Math.max(0, shellBob * 0.25), 0);
        node.hermitShell.rotation.set(
          shellBob * 0.6,
          0,
          Math.cos(gait) * (isMoving ? 0.028 : 0)
        );
      }
    }

    // 1. Stance-aware multi-joint leg IK. Simulation state remains authoritative.
    node.crabArticulation?.update(entity, dt);

    // 2. Cheliped Claws Posture & Hinged Pincer Snapping / Sparring / Sifting / Shell-Tuck
    if (node.leftClaw && node.rightClaw) {
      if (entity.state === 'defensive') {
        if (isHermit) {
          // Hermit crab tucks major right claw as an operculum-like shield across shell aperture
          node.leftClaw.rotation.z = -0.20;
          node.leftClaw.rotation.x = 0.24;
          node.rightClaw.rotation.z = 0.26;
          node.rightClaw.rotation.x = 0.16;
          if (node.leftDactyl) node.leftDactyl.rotation.z = 0.06;
          if (node.rightDactyl) node.rightDactyl.rotation.z = -0.06;
        } else {
          // Shore crab dramatic meral spread: high wide claws & snapping pincers
          node.leftClaw.rotation.z = -0.98;
          node.leftClaw.rotation.x = -0.62 + Math.sin(cycle * 5.2) * 0.16;
          node.rightClaw.rotation.z = 0.98;
          node.rightClaw.rotation.x = -0.62 + Math.cos(cycle * 5.2) * 0.16;

          const snap = Math.pow(Math.max(0, Math.sin(cycle * 5.5)), 2);
          if (node.leftDactyl) node.leftDactyl.rotation.z = -0.35 - snap * 0.45;
          if (node.rightDactyl) node.rightDactyl.rotation.z = 0.35 + snap * 0.45;
        }
      } else if (entity.state === 'sparring') {
        // Conspecific territorial standoff: asymmetric threat waving & periodic snaps
        const wave = Math.sin(cycle * 4.8);
        const snapL = Math.pow(Math.max(0, Math.sin(cycle * 6.5)), 3);
        const snapR = Math.pow(Math.max(0, Math.cos(cycle * 6.5)), 3);
        node.leftClaw.rotation.z = -0.76 + wave * 0.14;
        node.rightClaw.rotation.z = 0.84 - wave * 0.14;
        node.leftClaw.rotation.x = -0.42 + wave * 0.20;
        node.rightClaw.rotation.x = -0.46 - wave * 0.20;

        if (node.leftDactyl) node.leftDactyl.rotation.z = -0.25 - snapL * 0.52;
        if (node.rightDactyl) node.rightDactyl.rotation.z = 0.25 + snapR * 0.52;
      } else if (entity.state === 'claw_waving' || entity.state === 'courtship_dance') {
        // Deliberate asymmetric cheliped signal; distinct from aggressive sparring.
        const wave = Math.sin(cycle * (entity.state === 'courtship_dance' ? 3.1 : 4.4));
        node.leftClaw.rotation.z = -0.34 + wave * 0.16;
        node.rightClaw.rotation.z = 0.72 + Math.max(0, wave) * 0.38;
        node.leftClaw.rotation.x = -0.12;
        node.rightClaw.rotation.x = -0.34 + wave * 0.18;
        if (node.leftDactyl) node.leftDactyl.rotation.z = -0.08;
        if (node.rightDactyl) node.rightDactyl.rotation.z = 0.12 + Math.max(0, wave) * 0.42;
      } else if (entity.state === 'grooming' || entity.state === 'shell_inspection' || entity.state === 'scavenging') {
        const grooming = Math.sin((entity.crabSiftPhase ?? cycle * 3.0) * 1.15);
        node.leftClaw.rotation.z = -0.18 + grooming * 0.12;
        node.rightClaw.rotation.z = 0.18 - grooming * 0.12;
        node.leftClaw.rotation.x = -0.20 + Math.max(0, grooming) * 0.22;
        node.rightClaw.rotation.x = -0.20 + Math.max(0, -grooming) * 0.22;
        if (node.leftDactyl) node.leftDactyl.rotation.z = -Math.max(0, grooming) * 0.30;
        if (node.rightDactyl) node.rightDactyl.rotation.z = Math.max(0, -grooming) * 0.30;
      } else if (entity.state === 'sifting') {
        // Deposit feeding: alternating rapid claw dips from substrate to mouthparts
        const sift = entity.crabSiftPhase ?? cycle * 5.0;
        const leftScoop = Math.sin(sift);
        const rightScoop = Math.sin(sift + Math.PI);
        node.leftClaw.rotation.z = -0.28 + leftScoop * 0.16;
        node.rightClaw.rotation.z = 0.28 - rightScoop * 0.16;
        node.leftClaw.rotation.x = 0.06 + leftScoop * 0.26;
        node.rightClaw.rotation.x = 0.06 + rightScoop * 0.26;

        if (node.leftDactyl) node.leftDactyl.rotation.z = -Math.max(0, leftScoop) * 0.36;
        if (node.rightDactyl) node.rightDactyl.rotation.z = Math.max(0, rightScoop) * 0.36;
      } else if (entity.state === 'burrowing' || entity.state === 'buried') {
        // Claws folded tightly across rostrum to shield mouthparts in sand
        node.leftClaw.rotation.z = -0.16;
        node.rightClaw.rotation.z = 0.16;
        node.leftClaw.rotation.x = 0.18;
        node.rightClaw.rotation.x = 0.18;
        if (node.leftDactyl) node.leftDactyl.rotation.z = 0.04;
        if (node.rightDactyl) node.rightDactyl.rotation.z = -0.04;
      } else if (entity.state === 'eating') {
        // Alternating pincers bringing food to mouthparts
        node.leftClaw.rotation.z = -0.22 + Math.sin(cycle * 4.4) * 0.22;
        node.rightClaw.rotation.z = 0.22 - Math.cos(cycle * 4.4) * 0.22;
        node.leftClaw.rotation.x = -0.18;
        node.rightClaw.rotation.x = -0.18;

        if (node.leftDactyl) node.leftDactyl.rotation.z = -Math.max(0, Math.sin(cycle * 7.0)) * 0.38;
        if (node.rightDactyl) node.rightDactyl.rotation.z = Math.max(0, Math.cos(cycle * 7.0)) * 0.38;
      } else if (entity.state === 'foraging' && isMoving) {
        // Walking sand-probing sweep
        node.leftClaw.rotation.z = -0.36;
        node.rightClaw.rotation.z = 0.36;
        node.leftClaw.rotation.x = 0.14 + Math.sin(gait * 0.85) * 0.12;
        node.rightClaw.rotation.x = 0.14 + Math.cos(gait * 0.85) * 0.12;

        if (node.leftDactyl) node.leftDactyl.rotation.z = -Math.max(0, Math.sin(cycle * 3.0)) * 0.22;
        if (node.rightDactyl) node.rightDactyl.rotation.z = Math.max(0, Math.cos(cycle * 3.0)) * 0.22;
      } else if (entity.state === 'retreating') {
        // Claws drawn inward for streamlined sideways/diagonal sprint
        node.leftClaw.rotation.z = -0.45;
        node.rightClaw.rotation.z = 0.45;
        node.leftClaw.rotation.x = -0.12;
        node.rightClaw.rotation.x = -0.12;
        if (node.leftDactyl) node.leftDactyl.rotation.z = 0;
        if (node.rightDactyl) node.rightDactyl.rotation.z = 0;
      } else if (!isMoving) {
        // Idle Grooming: claws tuck in and rub mouthparts / maxillipeds
        node.leftClaw.rotation.z = -0.18 + Math.sin(cycle * 3.0) * 0.06;
        node.rightClaw.rotation.z = 0.18 - Math.sin(cycle * 3.0) * 0.06;
        node.leftClaw.rotation.x = -0.22;
        node.rightClaw.rotation.x = -0.22;

        if (node.leftDactyl) node.leftDactyl.rotation.z = 0;
        if (node.rightDactyl) node.rightDactyl.rotation.z = 0;
      } else {
        node.leftClaw.rotation.z = -0.32 + Math.sin(cycle * 1.2) * 0.05;
        node.rightClaw.rotation.z = 0.32 - Math.sin(cycle * 1.2) * 0.05;
        node.leftClaw.rotation.x = 0.06;
        node.rightClaw.rotation.x = 0.06;

        if (node.leftDactyl) node.leftDactyl.rotation.z = 0;
        if (node.rightDactyl) node.rightDactyl.rotation.z = 0;
      }
    }

    // Apply anatomical cheliped hinge limits after the state machine selects poses.
    node.crabChelipedRigs?.forEach((rig) => rig.update());

    // 3. Eyestalks & Antennules: Periscope Threat/Food Scanning + Socket Flick
    if (node.crabEyestalks && node.crabEyestalks.length >= 2) {
      const flickTime = entity.eyestalkFlick ?? 0;
      const isFlickingL = flickTime > 0.1 && flickTime < 0.38;
      const isFlickingR = flickTime > 2.1 && flickTime < 2.38;
      const buryPeriscope = entity.state === 'buried' ? 0.04 : 0;
      const baseEyeY = isHermit ? 0.102 : 0.18;
      node.crabEyestalks[0].position.y = (isFlickingL ? baseEyeY - 0.06 : baseEyeY) + buryPeriscope;
      node.crabEyestalks[1].position.y = (isFlickingR ? baseEyeY - 0.05 : baseEyeY) + buryPeriscope;

      const scanAmp = entity.alertness > 0.3 ? 0.24 : 0.14;
      node.crabEyestalks[0].rotation.y = Math.sin(cycle * 1.9) * scanAmp;
      node.crabEyestalks[1].rotation.y = Math.sin(cycle * 2.3 + 0.9) * scanAmp;
      node.crabEyestalks[0].rotation.x = Math.cos(cycle * 1.5) * 0.08;
      node.crabEyestalks[1].rotation.x = Math.cos(cycle * 1.7 + 0.5) * 0.08;
    }

    if (node.crabAntennules) {
      const quiverFreq = entity.state === 'seeking_food' || entity.state === 'sifting' ? 14.0 : 9.0;
      const quiverScale = entity.state === 'buried' ? 0.25 : 1.0;
      node.crabAntennules.rotation.x = 0.15 + Math.sin(cycle * quiverFreq) * 0.12 * quiverScale;
      node.crabAntennules.rotation.y = Math.cos(cycle * (quiverFreq * 0.78)) * 0.10 * quiverScale;
    }
  }

  private animateSnail(node: EntityRenderNode, entity: MicroFaunaEntity) {
    const cycle = entity.animCycle;
    const isMoving = Math.abs(entity.vx) > 0.01 || Math.abs(entity.vy) > 0.01 || Math.abs(entity.vz) > 0.01;
    const radulaPhase = entity.radulaPhase ?? 0;
    const isRasping = radulaPhase > 0.45 && radulaPhase <= 0.85;

    // 1. Cephalic Ommatophore Tentacle Sensation & Retraction
    if (node.leftTentacle && node.rightTentacle) {
      if (entity.state === 'retracted') {
        node.leftTentacle.scale.set(0.15, 0.15, 0.15);
        node.rightTentacle.scale.set(0.15, 0.15, 0.15);
        if (node.snailHead) node.snailHead.scale.set(0.45, 0.45, 0.45);
        if (node.foot) node.foot.scale.set(0.78, 0.72, 0.58);
        if (node.snailOperculum) node.snailOperculum.position.y = 0.036;
      } else {
        node.leftTentacle.scale.set(1, 1, 1);
        node.rightTentacle.scale.set(1, 1, 1);
        if (node.snailHead) node.snailHead.scale.set(1, 1, 1);
        if (node.foot) {
          if (isMoving) {
            const wave = Math.sin(cycle * 2.2);
            node.foot.scale.set(1.0 - wave * 0.010, 1.0 + wave * 0.015, 1.0 + wave * 0.016);
          } else {
            node.foot.scale.set(1, 1, 1);
          }
        }
        if (node.snailOperculum) node.snailOperculum.position.y = 0.042;

        // Graceful sweeping forward & lateral chemoreceptive probing (-Y for -X left, +Y for +X right)
        const splay = isRasping ? 0.14 : 0;
        node.leftTentacle.rotation.y = -0.42 - splay - Math.sin(cycle * 2.5) * 0.14;
        node.leftTentacle.rotation.x = 0.05 + Math.cos(cycle * 2.1) * 0.08;

        node.rightTentacle.rotation.y = 0.42 + splay + Math.cos(cycle * 3.1) * 0.14;
        node.rightTentacle.rotation.x = 0.05 + Math.sin(cycle * 2.4) * 0.08;
      }
    }

    // 2. Keep ventral creeping sole flush on substrate/glass during pedal glide
    if (node.foot) {
      node.foot.rotation.x = 0;
    }

    if (node.snailHead) {
      if (isRasping) {
        // Head dips gently toward substrate, rasping biofilm
        node.snailHead.position.y = 0.044;
        node.snailHead.rotation.x = 0.12 + Math.sin(cycle * 6.0) * 0.04;
      } else {
        node.snailHead.position.y = 0.056;
        node.snailHead.rotation.x = isMoving ? Math.sin(cycle * 2.2 + 0.8) * 0.04 : 0;
      }
    }

    // 3. Gravitational Shell Torque
    if (node.shell) {
      if (entity.attachedSurface === 'front_glass') {
        // Subtle gravity sag on the heavy shell whorls while foot sole stays pressed flush on glass
        node.shell.rotation.z = Math.sin(cycle * 0.8) * 0.03;
        node.shell.rotation.x = 0.08 + Math.cos(cycle * 0.8) * 0.02;
      } else {
        node.shell.rotation.z = 0;
        node.shell.rotation.x = 0;
      }
    }
  }

  // ==========================================================================
  // GHOST SHRIMP KINEMATICS & METACHRONAL PLEOPOD SWIMMING
  // ==========================================================================
  private animateShrimp(node: EntityRenderNode, entity: MicroFaunaEntity) {
    const cycle = entity.animCycle;
    const isDarting = entity.state === 'escape_dart';
    const isMoving = Math.abs(entity.vx) > 0.05 || Math.abs(entity.vz) > 0.05 || Math.abs(entity.vy) > 0.05;

    // 1. Pleopod (Swimmeret) Metachronal Paddling Wave
    if (node.shrimpPleopods) {
      const pleopodPhase = entity.pleopodPhase ?? (cycle * 6.0);
      for (let i = 0; i < node.shrimpPleopods.length; i++) {
        const pairIdx = Math.floor(i / 2);
        const phase = pleopodPhase - pairIdx * 0.7;
        const wave = Math.sin(phase);
        node.shrimpPleopods[i].rotation.x = isDarting ? 0.85 : wave * 0.55;
      }
    }

    // 2. Chained Somite Abdominal Articulation
    if (node.shrimpSomiteGroups) {
      const flexTarget = isDarting ? (entity.abdomenFlex ?? 1.2) : (entity.state === 'foraging' ? 0.35 : 0.22);
      const somitePitch = flexTarget * 0.18;
      for (let s = 0; s < node.shrimpSomiteGroups.length; s++) {
        const humpFactor = (s === 1 || s === 2) ? 1.35 : 1.0;
        node.shrimpSomiteGroups[s].rotation.x = somitePitch * humpFactor;
        node.shrimpSomiteGroups[s].rotation.y = isMoving ? Math.sin(cycle * 4.0 - s * 0.4) * 0.04 : 0;
      }
    }

    // 3. Pereiopod Walking Legs
    if (node.shrimpPereiopods) {
      for (let p = 0; p < node.shrimpPereiopods.length; p++) {
        const leg = node.shrimpPereiopods[p];
        const legIdx = Math.floor(p / 2);
        const gaitPhase = cycle * (entity.state === 'foraging' && isMoving ? 7.0 : 1.5) + legIdx * 1.1;
        const coxa = isDarting
          ? 0.55
          : entity.state === 'foraging' && isMoving
            ? -0.15 + Math.sin(cycle * 7.0 + legIdx * 1.1) * 0.24
            : -0.15 + Math.sin(cycle * 1.5 + legIdx * 0.5) * 0.06;
        const flex = isDarting ? 0.48 : Math.sin(gaitPhase + 0.7) * 0.16;
        const joints = node.shrimpPereiopodJoints?.[p];
        if (joints && joints.length === 3) {
          applyShrimpPereiopodPose(joints, {
            coxa,
            merus: flex,
            dactylus: isDarting ? -0.62 : -0.18 - flex * 0.45,
          });
        } else {
          leg.rotation.x = Number.isFinite(coxa) ? coxa : 0;
        }
      }
    }

    // 4. Tail-fan splay: restrained at rest, broader during escape darting.
    if (node.shrimpUropods) {
      for (let i = 0; i < node.shrimpUropods.length; i++) {
        const uropod = node.shrimpUropods[i];
        const restYaw = Number(uropod.userData.restYaw ?? 0);
        const side = Number(uropod.userData.side ?? (i % 2 === 0 ? 1 : -1));
        const phase = cycle * 2.6 + Math.floor(i / 2) * 0.45;
        const splay = isDarting ? 0.12 : Math.sin(phase) * 0.025;
        uropod.rotation.y = restYaw + side * splay;
        uropod.rotation.x = isDarting ? -0.10 : Math.sin(phase + 0.8) * 0.018;
      }
    }

    // 5. Sweeping Antennae Fluid Drag
    if (node.shrimpAntennae) {
      const spd = Math.sqrt(entity.vx * entity.vx + entity.vy * entity.vy + entity.vz * entity.vz);
      for (let a = 0; a < node.shrimpAntennae.length; a++) {
        const antenna = node.shrimpAntennae[a];
        const side = a === 0 ? -1 : 1;
        antenna.rotation.z = side * (0.05 + Math.sin(cycle * 2.0) * 0.04);
        antenna.rotation.x = -spd * 0.08 + Math.cos(cycle * 1.6) * 0.03;
      }
    }
  }

  // ==========================================================================
  // REAL-TIME HYDRODYNAMIC MEDUSA ANIMATION (Multi-Species Bell, Oral Curtains & Verlet Tentacles)
  // ==========================================================================
  private animateMedusa(node: EntityRenderNode, entity: MicroFaunaEntity, dt: number) {
    const cycle = entity.animCycle;
    const c = entity.constriction ?? 0;
    const cVel = entity.constrictionVel ?? 0;
    const strain = entity.bellStrain ?? 0;
    const wake = entity.jetWakeStrength ?? 0;
    const spec = node.medusaSpec ?? MEDUSA_MORPH_SPECS.hydromedusa;

    // 1. Soft-Body Bell Dynamic Hydrodynamic Vertex Deformation (Species-Calibrated Wave + Rim Curl)
    const yScale = 1.0 + c * spec.yStretchAmp - strain * 0.05;
    const rimLocalC = c - cVel * 0.045 + strain * 0.28;
    const marginDeform = Math.max(0.36, Math.min(1.28, 1.0 - rimLocalC * spec.squeezeAmp));
    const rimYOffset = -rimLocalC * spec.lipCurlAmp;
    const rimY = 0.01 * yScale + rimYOffset;

    if (node.medusaBellMesh && node.medusaPrecomputed) {
      const geo = node.medusaBellMesh.geometry;
      const posAttr = geo.attributes.position as THREE.BufferAttribute;
      const normAttr = geo.attributes.normal as THREE.BufferAttribute;
      const posArr = posAttr.array as Float32Array;
      const normArr = normAttr.array as Float32Array;
      const { rings, sectors, r0, y0, normV, marginWeight, azimuth4, cosAngle, sinAngle } = node.medusaPrecomputed;
      const count = posAttr.count;

      for (let i = 0; i < count; i++) {
        const v = normV[i];
        const mw = marginWeight[i];
        const localC = c - cVel * 0.045 * v + strain * 0.28 * mw;
        const azWave = 1.0 + strain * 0.026 * mw * azimuth4[i];
        const radialScale = Math.max(0.36, Math.min(1.28, 1.0 - localC * mw * spec.squeezeAmp)) * azWave;

        const lipFactor = v > 0.72 ? (v - 0.72) / 0.28 : 0;
        const r = r0[i] * radialScale;
        const y = y0[i] * yScale - localC * spec.lipCurlAmp * lipFactor + strain * 0.012 * mw * azimuth4[i];

        const idx3 = i * 3;
        posArr[idx3] = r * cosAngle[i];
        posArr[idx3 + 1] = y;
        posArr[idx3 + 2] = r * sinAngle[i];
      }
      posAttr.needsUpdate = true;

      // Analytic central-difference grid normals across variable rings x sectors mesh
      const rowStride = sectors + 1;
      for (let rIdx = 0; rIdx <= rings; rIdx++) {
        const rPrev = rIdx > 0 ? rIdx - 1 : 0;
        const rNext = rIdx < rings ? rIdx + 1 : rings;
        for (let sIdx = 0; sIdx <= sectors; sIdx++) {
          const i = rIdx * rowStride + sIdx;
          const idx3 = i * 3;
          const p3 = (rPrev * rowStride + sIdx) * 3;
          const n3 = (rNext * rowStride + sIdx) * 3;
          const cosA = cosAngle[i];
          const sinA = sinAngle[i];

          const radPrev = posArr[p3] * cosA + posArr[p3 + 2] * sinA;
          const radNext = posArr[n3] * cosA + posArr[n3 + 2] * sinA;
          const dR = radNext - radPrev;
          const dY = posArr[n3 + 1] - posArr[p3 + 1];

          const nx = -dY * cosA;
          const ny = dR;
          const nz = -dY * sinA;
          const invLen = 1.0 / (Math.hypot(nx, ny, nz) || 1.0);
          normArr[idx3] = nx * invLen;
          normArr[idx3 + 1] = ny * invLen;
          normArr[idx3 + 2] = nz * invLen;
        }
      }
      normAttr.needsUpdate = true;
    }

    // 2. Synchronize Ring Canal, Coronal Groove Collar & Radial Canals with Deformed Bell
    if (node.medusaRingCanal) {
      node.medusaRingCanal.position.y = rimY;
      node.medusaRingCanal.scale.set(marginDeform, 1.0, marginDeform);
    }

    if (node.medusaCoronalRing) {
      const grooveV = 0.46;
      const grooveMW = 0.48 + Math.pow((grooveV - 0.45) / 0.55, 1.15) * 0.52;
      const grooveC = c - cVel * 0.045 * grooveV + strain * 0.28 * grooveMW;
      const grooveDeform = Math.max(0.45, Math.min(1.22, 1.0 - grooveC * grooveMW * spec.squeezeAmp));
      const groovePt = evalMedusaBellPoint(spec, grooveV, 0);
      node.medusaCoronalRing.position.y = groovePt.y * yScale;
      node.medusaCoronalRing.scale.set(grooveDeform, 1.0, grooveDeform);
    }

    if (node.medusaRadialCanals) {
      for (let ci = 0; ci < node.medusaRadialCanals.length; ci++) {
        const canal = node.medusaRadialCanals[ci];
        const isBranch = spec.bifurcatedCanals && ci % 2 === 1;
        const rScale = marginDeform * (isBranch ? 0.92 : 1.0);
        canal.scale.set(rScale, yScale, isBranch ? marginDeform * 0.7 : marginDeform);
      }
    }

    if (node.medusaGonads) {
      const gonadRadial = 1.0 - c * 0.22;
      for (const gonad of node.medusaGonads) {
        gonad.scale.set(gonadRadial, yScale, gonadRadial);
      }
    }

    // 3. Synchronize Marginal Rhopalia onto Exact Deformed Lappet Clefts/Rim + Crown Chase Wave
    if (node.medusaRhopalia && node.medusaRhopaliaPos) {
      const numRhop = node.medusaRhopalia.length;
      for (let r = 0; r < numRhop; r++) {
        const rp = node.medusaRhopaliaPos[r];
        const rhopR = rp.baseR * marginDeform;
        const localY = (rp.baseY - 0.01) * yScale + rimY;
        node.medusaRhopalia[r].position.set(
          Math.cos(rp.angle) * rhopR,
          localY,
          Math.sin(rp.angle) * rhopR
        );
      }
    }

    // 4. Central Manubrium & Dynamic Silk-Wave Ruffled Oral Arm Curtains
    const rootPos = node.group.position;
    const rootQuat = node.group.quaternion;
    const invQuat = MicroFaunaRenderer._tmpInvQuat.copy(rootQuat).invert();
    const localVel = MicroFaunaRenderer._tmpLocalVel
      .set(entity.vx, entity.vy, entity.vz)
      .applyQuaternion(invQuat);

    if (node.medusaManubrium) {
      const manBaseY = spec.species === 'moon_jelly' ? 0.11 : spec.species === 'sea_nettle' ? 0.22 : 0.16;
      node.medusaManubrium.position.y = manBaseY * yScale;
      const swayZ = -localVel.x * 0.26 + Math.sin(cycle * 0.9) * 0.08;
      const swayX = localVel.z * 0.26 + Math.cos(cycle * 0.78) * 0.08;
      node.medusaManubrium.rotation.z = Math.max(-0.48, Math.min(0.48, swayZ));
      node.medusaManubrium.rotation.x = Math.max(-0.48, Math.min(0.48, swayX));

      if (node.medusaOralArms) {
        const armFlare = 0.08 - c * 0.09 + strain * 0.06;
        for (let a = 0; a < node.medusaOralArms.length; a++) {
          const arm = node.medusaOralArms[a];
          const phase = cycle * 1.15 + a * 1.57;
          arm.rotation.z = armFlare + Math.sin(phase) * 0.08;
          arm.rotation.x = Math.cos(phase * 0.85) * 0.07;
        }
      }

      if (node.medusaOralArmRigs) {
        const waveAmp = 0.032 + wake * 0.042;
        const dragX = Math.max(-0.18, Math.min(0.18, -localVel.x * 0.12));
        const dragZ = Math.max(-0.18, Math.min(0.18, -localVel.z * 0.12));
        for (let a = 0; a < node.medusaOralArmRigs.length; a++) {
          const rig = node.medusaOralArmRigs[a];
          const posAttr = rig.mesh.geometry.attributes.position as THREE.BufferAttribute;
          const posArr = posAttr.array as Float32Array;
          const base = rig.basePositions;
          const len = posAttr.count;
          const invLen = 1.0 / Math.max(0.05, rig.armLength);

          for (let v = 0; v < len; v++) {
            const v3 = v * 3;
            const t = Math.min(1.0, Math.max(0.0, -base[v3 + 1] * invLen));
            const flex = t * t;
            const wavePhase = cycle * 2.2 - t * 5.2 + rig.phaseOffset;
            posArr[v3] = base[v3] + (Math.sin(wavePhase) * waveAmp + dragX) * flex;
            posArr[v3 + 1] = base[v3 + 1];
            posArr[v3 + 2] = base[v3 + 2] + (Math.cos(wavePhase * 0.88) * waveAmp + dragZ) * flex;
          }
          posAttr.needsUpdate = true;
        }
      }
    }

    // 5. Living Bioluminescent Glow + Traveling Bell Wave + Crown Burglar-Alarm Rim Chase
    const alertness = entity.alertness ?? 0;
    const flashMultiplier = 1.0 + alertness * 2.0;
    const slightGlow =
      (0.36 + Math.max(0, c) * 0.22 + Math.min(0.18, wake * 0.08) + Math.sin(cycle * 0.85) * 0.04) *
      flashMultiplier;

    if (node.medusaBellUniforms) {
      node.medusaBellUniforms.uTime.value = cycle;
      node.medusaBellUniforms.uPhase.value = entity.strokePhase ?? 0;
      node.medusaBellUniforms.uConstriction.value = c;
      node.medusaBellUniforms.uAlertness.value = alertness;
    }
    if (node.medusaBellMat) {
      node.medusaBellMat.emissiveIntensity = slightGlow;
    }
    if (node.medusaCanalsMat) {
      node.medusaCanalsMat.emissiveIntensity = slightGlow * 1.5;
    }
    if (node.medusaManubriumMat) {
      node.medusaManubriumMat.emissiveIntensity = slightGlow * 1.2;
    }
    if (node.medusaRhopaliaMat) {
      node.medusaRhopaliaMat.emissiveIntensity = slightGlow * 1.65;
    }
    if (node.medusaRhopaliaMats && node.medusaRhopaliaMats.length > 0) {
      const nRhop = node.medusaRhopaliaMats.length;
      const chaseSpeed = 4.2 + alertness * 7.5;
      for (let r = 0; r < nRhop; r++) {
        const ringWave = 0.5 + 0.5 * Math.sin((r / nRhop) * Math.PI * 2 - cycle * chaseSpeed);
        node.medusaRhopaliaMats[r].emissiveIntensity =
          slightGlow * (1.2 + Math.pow(ringWave, 3.0) * (1.4 + alertness * 2.2));
      }
    }

    // 6. Trailing Soft-Body Verlet Tentacles (Species Hydrodynamics & Tip Nematocyst Bulbs)
    if (node.medusaTentacles && node.group) {
      const rootScale = entity.sizeScale * 1.3;
      const invRootScale = 1.0 / rootScale;
      const simDt = Math.max(0.001, Math.min(dt, 0.033));
      const bellUp = MicroFaunaRenderer._tmpBellUp.set(0, 1, 0).applyQuaternion(rootQuat);
      const bux = bellUp.x;
      const buy = bellUp.y;
      const buz = bellUp.z;
      const baseDragExp = spec.species === 'sea_nettle' ? 0.89 : spec.species === 'moon_jelly' ? 0.84 : 0.87;
      const verletDamping = Math.pow(baseDragExp, simDt * 60);
      const forceScale = simDt * simDt * 18.0;
      const iq = invQuat;

      for (let t = 0; t < node.medusaTentacles.length; t++) {
        const tentacle = node.medusaTentacles[t];
        const nodes = tentacle.nodes;
        const prevNodes = tentacle.prevNodes;
        const numNodes = nodes.length;
        const segLen = tentacle.restSegLen;

        // Anchor node[0] strictly to exact deformed bell margin point (including scalloped lappets)
        const localMargin = MicroFaunaRenderer._tmpLocalMargin.set(
          tentacle.localBase.x * marginDeform * rootScale,
          ((tentacle.localBase.y - 0.01) * yScale + rimY) * rootScale,
          tentacle.localBase.z * marginDeform * rootScale
        );
        const worldAnchor = MicroFaunaRenderer._tmpWorldAnchor
          .copy(localMargin)
          .applyQuaternion(rootQuat)
          .add(rootPos);
        const wax = worldAnchor.x;
        const way = worldAnchor.y;
        const waz = worldAnchor.z;

        if (nodes[0].distanceToSquared(worldAnchor) > 4.0) {
          for (let j = 0; j < numNodes; j++) {
            nodes[j].set(wax - bux * j * segLen, way - buy * j * segLen, waz - buz * j * segLen);
            prevNodes[j].copy(nodes[j]);
          }
        }
        nodes[0].set(wax, way, waz);
        prevNodes[0].set(wax, way, waz);

        const radialWorld = MicroFaunaRenderer._tmpRadialWorld
          .set(tentacle.radialDirX, 0, tentacle.radialDirZ)
          .applyQuaternion(rootQuat);
        const rwx = radialWorld.x;
        const rwy = radialWorld.y;
        const rwz = radialWorld.z;

        const axialWakeMul = spec.species === 'sea_nettle' ? 1.15 : spec.species === 'moon_jelly' ? 0.85 : 1.0;
        const radialWakeMul = spec.species === 'moon_jelly' ? 0.92 : 0.65;

        for (let j = 1; j < numNodes; j++) {
          const curr = nodes[j];
          const prev = prevNodes[j];
          const frac = j / (numNodes - 1);

          const cx = curr.x;
          const cy = curr.y;
          const cz = curr.z;

          const vx = (cx - prev.x) * verletDamping;
          const vy = (cy - prev.y) * verletDamping;
          const vz = (cz - prev.z) * verletDamping;

          const axialWake = (0.34 + wake * (1.45 - frac * 0.45) * 1.35) * axialWakeMul;
          const tipTaper = 1.0 - 0.55 * frac * frac;
          const radialWake = wake * (frac - 0.30) * tipTaper * radialWakeMul;
          const eddyPhase = cycle * (spec.species === 'sea_nettle' ? 0.52 : 0.65) - j * 0.42 + tentacle.phaseOffset;
          const eddyAmp = (0.12 + 0.16 * frac) * (tentacle.isHypertrophied ? 1.45 : 1.0);
          const eddyX = Math.sin(eddyPhase) * eddyAmp;
          const eddyZ = Math.cos(eddyPhase * 0.86) * eddyAmp;

          curr.x = cx + vx + (-bux * axialWake + rwx * radialWake + eddyX) * forceScale;
          curr.y = cy + vy + (-0.34 - buy * axialWake + rwy * radialWake) * forceScale;
          curr.z = cz + vz + (-buz * axialWake + rwz * radialWake + eddyZ) * forceScale;

          prev.x = cx;
          prev.y = cy;
          prev.z = cz;
        }

        const rootBias = Math.max(-0.2, -c * 0.35);
        for (let j = 1; j < numNodes; j++) {
          const bendStiffness = 0.045 + 0.14 * Math.pow(1.0 - j / numNodes, 1.4);
          if (bendStiffness > 0.005) {
            let tx: number;
            let ty: number;
            let tz: number;
            if (j === 1) {
              tx = -bux + rwx * rootBias;
              ty = -buy + rwy * rootBias;
              tz = -buz + rwz * rootBias;
            } else {
              tx = nodes[j - 1].x - nodes[j - 2].x;
              ty = nodes[j - 1].y - nodes[j - 2].y;
              tz = nodes[j - 1].z - nodes[j - 2].z;
            }
            const tLen = Math.hypot(tx, ty, tz);
            if (tLen > 1e-4) {
              const invT = segLen / tLen;
              const targetX = nodes[j - 1].x + tx * invT;
              const targetY = nodes[j - 1].y + ty * invT;
              const targetZ = nodes[j - 1].z + tz * invT;
              nodes[j].x += (targetX - nodes[j].x) * bendStiffness;
              nodes[j].y += (targetY - nodes[j].y) * bendStiffness;
              nodes[j].z += (targetZ - nodes[j].z) * bendStiffness;
            }
          }
        }

        for (let iter = 0; iter < 2; iter++) {
          nodes[0].set(wax, way, waz);
          for (let j = 1; j < numNodes; j++) {
            const prevNode = nodes[j - 1];
            const currNode = nodes[j];
            const dx = currNode.x - prevNode.x;
            const dy = currNode.y - prevNode.y;
            const dz = currNode.z - prevNode.z;
            const dist = Math.hypot(dx, dy, dz);
            if (dist > 1e-5) {
              const corr = (dist - segLen) / dist;
              if (j === 1) {
                currNode.x -= dx * corr;
                currNode.y -= dy * corr;
                currNode.z -= dz * corr;
              } else {
                prevNode.x += dx * corr * 0.25;
                prevNode.y += dy * corr * 0.25;
                prevNode.z += dz * corr * 0.25;
                currNode.x -= dx * corr * 0.75;
                currNode.y -= dy * corr * 0.75;
                currNode.z -= dz * corr * 0.75;
              }
            }
          }
        }

        const posAttr = tentacle.line.geometry.attributes.position as THREE.BufferAttribute;
        const posArr = posAttr.array as Float32Array;
        for (let j = 0; j < numNodes; j++) {
          const localPt = MicroFaunaRenderer._tmpLocalPt
            .set(nodes[j].x - rootPos.x, nodes[j].y - rootPos.y, nodes[j].z - rootPos.z)
            .applyQuaternion(iq);
          const j3 = j * 3;
          posArr[j3] = localPt.x * invRootScale;
          posArr[j3 + 1] = localPt.y * invRootScale;
          posArr[j3 + 2] = localPt.z * invRootScale;
        }
        posAttr.needsUpdate = true;

        if (tentacle.tipBulb) {
          const lastIdx = (numNodes - 1) * 3;
          tentacle.tipBulb.position.set(posArr[lastIdx], posArr[lastIdx + 1], posArr[lastIdx + 2]);
        }
      }
    }
  }

  public destroy() {
    this.scene.remove(this.group);
    this.dispose();
  }

  public dispose() {
    for (const [, node] of this.nodes.entries()) {
      this.disposeNode(node);
    }
    for (const value of Object.values(this.geoCache)) {
      if (Array.isArray(value)) {
        value.forEach((g) => g.dispose());
      } else if (value && typeof (value as THREE.BufferGeometry).dispose === 'function') {
        (value as THREE.BufferGeometry).dispose();
      } else if (value && typeof value === 'object') {
        for (const subGeo of Object.values(value as Record<string, THREE.BufferGeometry>)) {
          subGeo.dispose();
        }
      }
    }
    for (const mat of Object.values(this.materials)) {
      mat.dispose();
    }
    for (const tex of this.ownedSurfaceTextures) {
      tex.dispose();
    }
    this.ownedSurfaceTextures = [];
    this.terrainContact.dispose();
  }
}
