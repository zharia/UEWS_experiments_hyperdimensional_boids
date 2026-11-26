/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import * as THREE from 'three';
import * as BufferGeometryUtils from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { calculateBranchCollarRadius } from './smoothMath';
import { PlantLeafType, SplatDescriptor } from './plantSplats';
import {
  GOLDEN_ANGLE,
  GOLDEN_DIVERGENCE,
  PHI,
  PlantGeometryResult,
  createHoldfastGeometry,
} from './plantMorphology';

export type GenomeLineage =
  | 'reef_branch'     // Area-preserving branching coral / xenotree
  | 'kelp_ribbon'     // Multi-stipe undulating ribbon macroalgae
  | 'lace_rosette'    // Fenestrated Madagascar-lace / arching rosette
  | 'gorgonian_fan'   // Planar anastomosing sea-fan lattice
  | 'helical_spire'   // Logarithmic spiral stalk with iridescent membrane sails
  | 'bladder_tower'   // Tethered buoyant gas-bladder colonial tower
  | 'mycelial_coral'; // Fractal branching stalks with bioluminescent gill/shelf caps

export const ALL_GENOME_LINEAGES: GenomeLineage[] = [
  'reef_branch',
  'kelp_ribbon',
  'lace_rosette',
  'gorgonian_fan',
  'helical_spire',
  'bladder_tower',
  'mycelial_coral',
];

export interface PlantGenome {
  seed: number;
  generation: number;
  lineage: GenomeLineage;
  alienness: number; // 0.0 (real-world botany) .. 1.0 (xenobotanical alien)
  commonName: string;
  scientificName: string;

  // Morphogenetic architecture parameters
  height: number;           // [1.8 .. 7.4]
  stemCount: number;        // [1 .. 14]
  branchDepth: number;      // [1 .. 4]
  branchingFactor: number;  // [2 .. 3]
  phyllotaxisAngle: number; // radians (~2.39996 golden angle +/- drift)
  divergencePitch: number;  // [0.28 .. 1.05]
  helicalTwist: number;     // [0.0 .. 3.4]
  archFactor: number;       // [0.1 .. 1.1]
  stemThickness: number;    // [0.03 .. 0.36]
  swayStrength: number;     // [0.15 .. 0.55]
  hasBladders: boolean;     // Buoyant pneumatocyst gas floats
  bladderScale: number;     // [0.6 .. 1.4]
  hasCapsOrPlates: boolean; // Tiered shelves or fungal gill umbrellas

  // Foliar splat DNA
  primaryLeafType: PlantLeafType;
  secondaryLeafType: PlantLeafType;
  leafWidth: number;
  leafLength: number;
  leafCurl: number;

  // Shader & optical DNA
  bioluminescence: number;  // [0.0 .. 1.0]
  iridescence: number;      // [0.0 .. 1.0]
  fenestration: number;     // [0.0 .. 1.0]
  serration: number;        // [0.0 .. 1.0]
  veinGlow: number;         // [0.0 .. 1.0]
  pulseSpeed: number;       // [0.9 .. 3.4]

  // Chromatic pigmentation (hex integers)
  baseColor: number;
  midColor: number;
  tipColor: number;
  subsurfaceColor: number;
  senescentColor: number;
}

export interface GenerateGenomeOptions {
  lineage?: GenomeLineage;
  aliennessBias?: number; // [0..1]
  generation?: number;
}

/**
 * Fast deterministic 32-bit PRNG (Mulberry32).
 */
export function createSeededRng(seed: number): () => number {
  let a = (seed >>> 0) || 1;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

interface PalettePreset {
  label: string;
  alien: boolean;
  base: number;
  mid: number;
  tip: number;
  subsurface: number;
  senescent: number;
}

const PALETTE_PRESETS: PalettePreset[] = [
  // Earth / Real-world botanical & reef palettes
  { label: 'Emerald Lace', alien: false, base: 0x0f2d1c, mid: 0x1e8e4e, tip: 0x8ef5a8, subsurface: 0xa3e635, senescent: 0xa87624 },
  { label: 'Crimson Gorgonian', alien: false, base: 0x3b0d1b, mid: 0xc2274b, tip: 0xff859d, subsurface: 0xfda4af, senescent: 0x7d4924 },
  { label: 'Ochre Sea Fan', alien: false, base: 0x361c0b, mid: 0xc96a1c, tip: 0xfcd34d, subsurface: 0xfef08a, senescent: 0x785020 },
  { label: 'Jade Ribbon', alien: false, base: 0x0a2e2a, mid: 0x0d9488, tip: 0x5eead4, subsurface: 0x99f6e4, senescent: 0x8c6d23 },
  { label: 'Burgundy Crypt', alien: false, base: 0x291119, mid: 0x7a2844, tip: 0xd96b78, subsurface: 0xf4a89a, senescent: 0x6b451c },
  // Xenobotanical / Bioluminescent alien palettes
  { label: 'Abyssal Cyan-Violet', alien: true, base: 0x101336, mid: 0x3b4cca, tip: 0x38f8ff, subsurface: 0x7dd3fc, senescent: 0x5c4738 },
  { label: 'Ultraviolet Mycelia', alien: true, base: 0x1e0b36, mid: 0x7c2ae8, tip: 0xf472b6, subsurface: 0xe879f9, senescent: 0x6e4332 },
  { label: 'Verdigris Phosphor', alien: true, base: 0x072621, mid: 0x059669, tip: 0x6ee7ff, subsurface: 0x5eead4, senescent: 0x66582c },
  { label: 'Solaris Neon', alien: true, base: 0x2b0e24, mid: 0xdb2777, tip: 0xfde047, subsurface: 0xfef08a, senescent: 0x824c1d },
  { label: 'Opaline Glass', alien: true, base: 0x152538, mid: 0x38bdf8, tip: 0xf0abfc, subsurface: 0xc4b5fd, senescent: 0x5b5b4a },
];

const EARTH_GENERA: Record<GenomeLineage, [string, string][]> = {
  reef_branch: [['Acropora', 'Staghorn'], ['Seriatopora', 'Birdsnest'], ['Pocillopora', 'Cauliflower Coral']],
  kelp_ribbon: [['Macrocystis', 'Ribbon Kelp'], ['Nereocystis', 'Bull Kelp'], ['Undaria', 'Sea Mustard']],
  lace_rosette: [['Aponogeton', 'Lace Plant'], ['Cryptocoryne', 'Ruffled Sword'], ['Crinum', 'Onion Lily']],
  gorgonian_fan: [['Gorgonia', 'Venus Sea Fan'], ['Muricea', 'Spiny Sea Fan'], ['Subergorgia', 'Reticulated Fan']],
  helical_spire: [['Vallisneria', 'Corkscrew Tape'], ['Sargassum', 'Spiral Wrack'], ['Caulerpa', 'Feather Algae']],
  bladder_tower: [['Pelagophycus', 'Elkhorn Float'], ['Ascophyllum', 'Bladder Wrack'], ['Fucus', 'Rockweed']],
  mycelial_coral: [['Montipora', 'Plating Coral'], ['Turbinaria', 'Scroll Coral'], ['Pavona', 'Cactus Coral']],
};

const ALIEN_GENERA: Record<GenomeLineage, [string, string][]> = {
  reef_branch: [['Xenoflora', 'Prism Dendrite'], ['Vespercora', 'Lumen Stag'], ['Astracora', 'Nebula Branch']],
  kelp_ribbon: [['Thalassovela', 'Iridescent Veil'], ['Nyxphyta', 'Abyssal Sash'], ['Pelagolux', 'Aurora Kelp']],
  lace_rosette: [['Fenestraria', 'Filigree Crown'], ['Crystallophylla', 'Lattice Lotus'], ['Sideris', 'Starlace Rosette']],
  gorgonian_fan: [['Retiphylla', 'Void Sea-Lace'], ['Chrysalora', 'Gilded Harp'], ['Aetherogorgia', 'Photic Fan']],
  helical_spire: [['Spiravita', 'Helix Spire'], ['Chronophyton', 'Temporal Coil'], ['Vorticella', 'Glass Corkscrew']],
  bladder_tower: [['Siphonolux', 'Lumen Bladder'], ['Aerocystis', 'Tethered Lantern'], ['Bathyvesica', 'Abyssal Float']],
  mycelial_coral: [['Luminomyxa', 'Coral Mycelia'], ['Psilophora', 'Gill Canopy'], ['Noctiluca', 'Spore Umbrella']],
};

const EPITHETS = [
  'luminis', 'fenestrata', 'spiralis', 'iridescens', 'chrysos',
  'noctiflora', 'reticulata', 'pelagica', 'aetheria', 'mirabilis',
  'prismatica', 'vesiculosa', 'undulata', 'corallina', 'stellata',
];

function pickSpeciesNames(
  rng: () => number,
  lineage: GenomeLineage,
  alienness: number,
  paletteLabel: string,
  generation: number
): { commonName: string; scientificName: string } {
  const pool = alienness > 0.45 ? ALIEN_GENERA[lineage] : EARTH_GENERA[lineage];
  const [genus, commonBase] = pool[Math.floor(rng() * pool.length)];
  const epithet = EPITHETS[Math.floor(rng() * EPITHETS.length)];
  const genSuffix = generation > 1 ? ` · F${generation}` : '';
  const adj = paletteLabel.split(' ')[0];
  return {
    commonName: `${adj} ${commonBase}${genSuffix}`,
    scientificName: `${genus} ${epithet}`,
  };
}

/**
 * Generates a coherent, deterministic PlantGenome spanning realistic botany to xenobotany.
 */
export function generatePlantGenome(seed: number, options: GenerateGenomeOptions = {}): PlantGenome {
  const rng = createSeededRng(seed);
  const generation = options.generation ?? 1;

  // Choose alienness [0..1]
  const alienness = clamp(
    options.aliennessBias !== undefined
      ? options.aliennessBias + (rng() - 0.5) * 0.25
      : rng(),
    0,
    1
  );

  // Pick lineage weighted slightly toward exotic structures at high alienness
  const lineage: GenomeLineage = options.lineage ?? (() => {
    if (alienness > 0.62) {
      const exotic: GenomeLineage[] = ['helical_spire', 'bladder_tower', 'mycelial_coral', 'gorgonian_fan', 'lace_rosette'];
      return exotic[Math.floor(rng() * exotic.length)];
    }
    if (alienness < 0.35) {
      const earth: GenomeLineage[] = ['lace_rosette', 'gorgonian_fan', 'kelp_ribbon', 'reef_branch'];
      return earth[Math.floor(rng() * earth.length)];
    }
    return ALL_GENOME_LINEAGES[Math.floor(rng() * ALL_GENOME_LINEAGES.length)];
  })();

  // Select harmonious palette matching alienness bias
  const candidatePalettes = PALETTE_PRESETS.filter(p => (alienness >= 0.48 ? p.alien : !p.alien));
  const palette = candidatePalettes[Math.floor(rng() * candidatePalettes.length)] ?? PALETTE_PRESETS[0];

  const names = pickSpeciesNames(rng, lineage, alienness, palette.label, generation);

  // Lineage-specific architectural defaults + organic variation
  let height = 3.2 + rng() * 2.8;
  let stemCount = 3 + Math.floor(rng() * 5);
  let branchDepth = 2 + Math.floor(rng() * 2);
  let branchingFactor = 2 + (rng() > 0.65 ? 1 : 0);
  let phyllotaxisAngle = GOLDEN_ANGLE + (rng() - 0.5) * 0.35;
  let divergencePitch = 0.42 + rng() * 0.42;
  let helicalTwist = 0.25 + rng() * 1.1;
  let archFactor = 0.25 + rng() * 0.5;
  let stemThickness = 0.08 + rng() * 0.14;
  let swayStrength = 0.24 + rng() * 0.26;
  let hasBladders = rng() < (lineage === 'bladder_tower' ? 0.98 : alienness * 0.35);
  let bladderScale = 0.75 + rng() * 0.55;
  let hasCapsOrPlates = rng() < (lineage === 'mycelial_coral' ? 0.98 : alienness * 0.25);

  let primaryLeafType: PlantLeafType = 2;
  let secondaryLeafType: PlantLeafType = 3;
  let leafWidth = 0.72 + rng() * 0.45;
  let leafLength = 1.45 + rng() * 1.1;
  let leafCurl = 0.2 + rng() * 0.3;

  switch (lineage) {
    case 'lace_rosette':
      height = 2.6 + rng() * 2.0;
      stemCount = 9 + Math.floor(rng() * 6);
      branchDepth = 1;
      archFactor = 0.45 + rng() * 0.55;
      stemThickness = 0.04 + rng() * 0.025;
      swayStrength = 0.26 + rng() * 0.15;
      primaryLeafType = 5; // Fenestrated lace leaf!
      secondaryLeafType = 2;
      leafWidth = 0.75 + rng() * 0.35;
      leafLength = height * 0.92;
      break;
    case 'gorgonian_fan':
      height = 3.0 + rng() * 1.8;
      stemCount = 1;
      branchDepth = 3 + (rng() > 0.5 ? 1 : 0);
      branchingFactor = 2;
      divergencePitch = 0.48 + rng() * 0.32;
      helicalTwist = 0.08 + rng() * 0.2;
      stemThickness = 0.12 + rng() * 0.06;
      swayStrength = 0.2 + rng() * 0.15;
      primaryLeafType = 5; // Fenestrated sea-fan lattice!
      secondaryLeafType = 3;
      leafWidth = 0.8 + rng() * 0.35;
      leafLength = 1.05 + rng() * 0.4;
      break;
    case 'helical_spire':
      height = 3.8 + rng() * 2.6;
      stemCount = 2 + Math.floor(rng() * 3);
      branchDepth = 1;
      helicalTwist = 1.6 + rng() * 1.6;
      stemThickness = 0.055 + rng() * 0.03;
      swayStrength = 0.36 + rng() * 0.18;
      primaryLeafType = 6; // Iridescent helical membrane sail!
      secondaryLeafType = 0;
      leafWidth = 0.85 + rng() * 0.45;
      leafLength = 1.7 + rng() * 0.9;
      leafCurl = 0.32 + rng() * 0.25;
      break;
    case 'bladder_tower':
      height = 4.0 + rng() * 2.6;
      stemCount = 3 + Math.floor(rng() * 4);
      branchDepth = 2;
      helicalTwist = 0.65 + rng() * 0.85;
      stemThickness = 0.045 + rng() * 0.025;
      swayStrength = 0.42 + rng() * 0.16;
      hasBladders = true;
      bladderScale = 0.85 + rng() * 0.5;
      primaryLeafType = rng() > 0.4 ? 6 : 1;
      secondaryLeafType = 7;
      leafWidth = 0.6 + rng() * 0.3;
      leafLength = 1.6 + rng() * 0.8;
      break;
    case 'mycelial_coral':
      height = 2.6 + rng() * 1.8;
      stemCount = 3 + Math.floor(rng() * 4);
      branchDepth = 2 + (rng() > 0.5 ? 1 : 0);
      branchingFactor = 2;
      divergencePitch = 0.52 + rng() * 0.35;
      stemThickness = 0.11 + rng() * 0.07;
      swayStrength = 0.16 + rng() * 0.12;
      hasCapsOrPlates = true;
      primaryLeafType = 7; // Bioluminescent gill umbrella!
      secondaryLeafType = 3;
      leafWidth = 0.95 + rng() * 0.45;
      leafLength = 0.95 + rng() * 0.45;
      leafCurl = 0.35 + rng() * 0.2;
      break;
    case 'kelp_ribbon':
      height = 4.6 + rng() * 2.5;
      stemCount = 4 + Math.floor(rng() * 4);
      branchDepth = 1;
      helicalTwist = 0.55 + rng() * 0.7;
      stemThickness = 0.055 + rng() * 0.025;
      swayStrength = 0.4 + rng() * 0.15;
      primaryLeafType = 1;
      secondaryLeafType = 6;
      leafWidth = 0.68 + rng() * 0.25;
      leafLength = 2.0 + rng() * 0.7;
      break;
    case 'reef_branch':
    default:
      height = 2.8 + rng() * 1.4;
      stemCount = 1;
      branchDepth = 3;
      branchingFactor = 2 + (rng() > 0.55 ? 1 : 0);
      divergencePitch = GOLDEN_DIVERGENCE * (0.85 + rng() * 0.4);
      stemThickness = 0.22 + rng() * 0.1;
      swayStrength = 0.18 + rng() * 0.1;
      primaryLeafType = alienness > 0.55 ? 7 : 3;
      secondaryLeafType = 5;
      leafWidth = 0.65 + rng() * 0.3;
      leafLength = 0.7 + rng() * 0.35;
      break;
  }

  return {
    seed,
    generation,
    lineage,
    alienness,
    commonName: names.commonName,
    scientificName: names.scientificName,
    height,
    stemCount,
    branchDepth,
    branchingFactor,
    phyllotaxisAngle,
    divergencePitch,
    helicalTwist,
    archFactor,
    stemThickness,
    swayStrength,
    hasBladders,
    bladderScale,
    hasCapsOrPlates,
    primaryLeafType,
    secondaryLeafType,
    leafWidth,
    leafLength,
    leafCurl,
    bioluminescence: clamp(alienness * 0.75 + rng() * 0.28, 0.05, 1.0),
    iridescence: clamp(alienness * 0.8 + (rng() - 0.2) * 0.3, 0.0, 1.0),
    fenestration: lineage === 'lace_rosette' || lineage === 'gorgonian_fan'
      ? clamp(0.7 + rng() * 0.3, 0.5, 1.0)
      : clamp(rng() * 0.35 * (0.4 + alienness), 0.0, 0.85),
    serration: clamp(rng() * 0.85, 0.05, 0.95),
    veinGlow: clamp(0.18 + alienness * 0.72 + rng() * 0.2, 0.1, 1.0),
    pulseSpeed: 1.0 + rng() * 2.1,
    baseColor: palette.base,
    midColor: palette.mid,
    tipColor: palette.tip,
    subsurfaceColor: palette.subsurface,
    senescentColor: palette.senescent,
  };
}

function shiftHexHue(hex: number, deltaHue: number, deltaSat: number, deltaLight: number): number {
  const col = new THREE.Color(hex);
  const hsl = { h: 0, s: 0, l: 0 };
  col.getHSL(hsl);
  col.setHSL(
    (hsl.h + deltaHue + 1.0) % 1.0,
    clamp(hsl.s + deltaSat, 0.15, 0.98),
    clamp(hsl.l + deltaLight, 0.08, 0.85)
  );
  return col.getHex();
}

/**
 * Produces an evolutionary child genome from a parent plant (for spore colonization
 * or manual specimen mutation). Preserves recognizable lineage/palette while drifting
 * geometry & shader DNA and occasionally sparking a macro-mutation.
 */
export function mutateGenome(parent: PlantGenome, newSeed?: number): PlantGenome {
  const seed = newSeed ?? ((parent.seed * 1664525 + 1013904223) >>> 0);
  const rng = createSeededRng(seed);
  const generation = parent.generation + 1;

  // 22% chance of macro-mutation shifting lineage or alienness noticeably
  const isMacroMutation = rng() < 0.22;
  const alienness = clamp(
    parent.alienness + (rng() - 0.45) * (isMacroMutation ? 0.38 : 0.18),
    0,
    1
  );

  let lineage = parent.lineage;
  if (isMacroMutation && rng() < 0.55) {
    lineage = ALL_GENOME_LINEAGES[Math.floor(rng() * ALL_GENOME_LINEAGES.length)];
  }

  const hueShift = (rng() - 0.5) * (isMacroMutation ? 0.28 : 0.09);
  const baseColor = shiftHexHue(parent.baseColor, hueShift, (rng() - 0.5) * 0.08, (rng() - 0.5) * 0.04);
  const midColor = shiftHexHue(parent.midColor, hueShift, (rng() - 0.5) * 0.1, (rng() - 0.5) * 0.06);
  const tipColor = shiftHexHue(parent.tipColor, hueShift * 1.15, (rng() - 0.5) * 0.08, (rng() - 0.5) * 0.05);
  const subsurfaceColor = shiftHexHue(parent.subsurfaceColor, hueShift * 1.1, 0.0, 0.0);

  const leafPool: PlantLeafType[] = [0, 1, 2, 5, 6, 7];
  const primaryLeafType =
    isMacroMutation && rng() < 0.5
      ? leafPool[Math.floor(rng() * leafPool.length)]
      : parent.primaryLeafType;

  const paletteTag = alienness > 0.55 ? 'Mutant' : 'Variant';
  const names = pickSpeciesNames(rng, lineage, alienness, paletteTag, generation);

  return {
    ...parent,
    seed,
    generation,
    lineage,
    alienness,
    commonName: names.commonName,
    scientificName: names.scientificName,
    height: clamp(parent.height * (0.86 + rng() * 0.28), 1.9, 7.2),
    stemCount: clamp(Math.round(parent.stemCount + (rng() - 0.5) * 3), 1, 14),
    phyllotaxisAngle: parent.phyllotaxisAngle + (rng() - 0.5) * 0.22,
    divergencePitch: clamp(parent.divergencePitch + (rng() - 0.5) * 0.2, 0.25, 1.05),
    helicalTwist: clamp(parent.helicalTwist + (rng() - 0.5) * 0.65, 0.05, 3.4),
    archFactor: clamp(parent.archFactor + (rng() - 0.5) * 0.24, 0.12, 1.1),
    swayStrength: clamp(parent.swayStrength + (rng() - 0.5) * 0.1, 0.14, 0.55),
    hasBladders: isMacroMutation ? !parent.hasBladders : parent.hasBladders,
    bladderScale: clamp(parent.bladderScale * (0.85 + rng() * 0.3), 0.55, 1.45),
    hasCapsOrPlates: isMacroMutation && rng() < 0.45 ? !parent.hasCapsOrPlates : parent.hasCapsOrPlates,
    primaryLeafType,
    leafWidth: clamp(parent.leafWidth * (0.88 + rng() * 0.24), 0.45, 1.35),
    leafLength: clamp(parent.leafLength * (0.88 + rng() * 0.24), 0.7, 2.8),
    leafCurl: clamp(parent.leafCurl + (rng() - 0.5) * 0.16, 0.1, 0.65),
    bioluminescence: clamp(parent.bioluminescence + (rng() - 0.42) * 0.22, 0.05, 1.0),
    iridescence: clamp(parent.iridescence + (rng() - 0.42) * 0.24, 0.0, 1.0),
    fenestration: clamp(parent.fenestration + (rng() - 0.5) * 0.22, 0.0, 1.0),
    serration: clamp(parent.serration + (rng() - 0.5) * 0.22, 0.0, 1.0),
    veinGlow: clamp(parent.veinGlow + (rng() - 0.42) * 0.2, 0.08, 1.0),
    pulseSpeed: clamp(parent.pulseSpeed + (rng() - 0.5) * 0.5, 0.8, 3.5),
    baseColor,
    midColor,
    tipColor,
    subsurfaceColor,
  };
}

/**
 * Helper to create a collar-flared smooth tube segment between control points.
 */
function buildFlaredTube(
  curve: THREE.Curve<THREE.Vector3>,
  segments: number,
  radialSegments: number,
  baseRadius: number,
  tipRadius: number,
  parentRadius: number | null,
  length: number
): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  const posArr: number[] = [];
  const normArr: number[] = [];
  const uvArr: number[] = [];
  const idxArr: number[] = [];

  for (let s = 0; s <= segments; s++) {
    const t = s / segments;
    const pt = curve.getPoint(t);
    const tangent = curve.getTangent(t).normalize();

    let up = new THREE.Vector3(0, 1, 0);
    if (Math.abs(tangent.y) > 0.92) up = new THREE.Vector3(1, 0, 0);
    const binorm = new THREE.Vector3().crossVectors(tangent, up).normalize();
    const norm = new THREE.Vector3().crossVectors(binorm, tangent).normalize();

    let r = lerp(baseRadius, tipRadius, t);
    if (parentRadius !== null && t < 0.45) {
      r = calculateBranchCollarRadius(parentRadius, r, t * length, length * 0.45, 0.1);
    }

    for (let rIdx = 0; rIdx <= radialSegments; rIdx++) {
      const theta = (rIdx / radialSegments) * Math.PI * 2;
      const cosT = Math.cos(theta);
      const sinT = Math.sin(theta);

      const surfaceNorm = norm.clone().multiplyScalar(cosT).addScaledVector(binorm, sinT);
      const vertex = pt.clone().addScaledVector(surfaceNorm, r);

      posArr.push(vertex.x, vertex.y, vertex.z);
      normArr.push(surfaceNorm.x, surfaceNorm.y, surfaceNorm.z);
      uvArr.push(rIdx / radialSegments, t);
    }
  }

  for (let s = 0; s < segments; s++) {
    for (let rIdx = 0; rIdx < radialSegments; rIdx++) {
      const a = s * (radialSegments + 1) + rIdx;
      const b = (s + 1) * (radialSegments + 1) + rIdx;
      const c = (s + 1) * (radialSegments + 1) + (rIdx + 1);
      const d = s * (radialSegments + 1) + (rIdx + 1);
      idxArr.push(a, b, d, b, c, d);
    }
  }

  geo.setAttribute('position', new THREE.Float32BufferAttribute(posArr, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normArr, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvArr, 2));
  geo.setIndex(idxArr);
  return geo;
}

/**
 * Helper to create a streamlined pneumatocyst gas-bladder bulb (LatheGeometry)
 * with smooth organic taper into the stipe — never harsh primitive spheres.
 */
function buildOrganicBladder(center: THREE.Vector3, radius: number, stretchY: number = 1.45): THREE.BufferGeometry {
  const pts: THREE.Vector2[] = [];
  const steps = 5;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps; // 0 bottom -> 1 top
    const profile = Math.sin(t * Math.PI) * (0.75 + 0.35 * t);
    pts.push(new THREE.Vector2(Math.max(0.004, radius * profile), (t - 0.5) * radius * 2.0 * stretchY));
  }
  const geo = new THREE.LatheGeometry(pts, 6);
  geo.translate(center.x, center.y, center.z);
  return geo;
}

/**
 * Helper to create a scalloped foliose shelf plate / fungal gill cap.
 */
function buildFolioseCap(center: THREE.Vector3, normalDir: THREE.Vector3, radius: number): THREE.BufferGeometry {
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(0.01, -radius * 0.18),
    new THREE.Vector2(radius * 0.45, -radius * 0.02),
    new THREE.Vector2(radius * 0.88, radius * 0.08),
    new THREE.Vector2(radius, -radius * 0.04),
    new THREE.Vector2(radius * 0.92, -radius * 0.08),
    new THREE.Vector2(0.01, -radius * 0.22),
  ];
  const geo = new THREE.LatheGeometry(pts, 8);
  const quat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), normalDir.clone().normalize());
  geo.applyQuaternion(quat);
  geo.translate(center.x, center.y, center.z);
  return geo;
}

/**
 * Synthesizes full 3D stem geometry + GPU splat descriptors from a PlantGenome.
 */
export function buildGeometryFromGenome(origin: THREE.Vector3, genome: PlantGenome): PlantGeometryResult {
  const rng = createSeededRng(genome.seed);
  const geometries: THREE.BufferGeometry[] = [];
  const splats: SplatDescriptor[] = [];
  let minY = origin.y;
  let maxY = origin.y + genome.height;

  // Base organic holdfast
  const holdfast = createHoldfastGeometry(
    origin,
    Math.max(0.12, genome.stemThickness * 1.15),
    genome.lineage === 'lace_rosette' ? 5 : 6,
    genome.lineage === 'lace_rosette' ? 0.7 : 1.05
  );
  geometries.push(holdfast);

  if (genome.lineage === 'gorgonian_fan') {
    // --- PLANAR ANASTOMOSING SEA FAN LATTICE ---
    const fanYaw = rng() * Math.PI * 2;
    const fanPlaneAxis = new THREE.Vector3(Math.cos(fanYaw), 0, Math.sin(fanYaw)).normalize();
    const fanNormal = new THREE.Vector3(-fanPlaneAxis.z, 0.15, fanPlaneAxis.x).normalize();

    const addFanBranch = (
      start: THREE.Vector3,
      dir: THREE.Vector3,
      length: number,
      radius: number,
      parentRadius: number | null,
      depth: number,
      idx: number
    ) => {
      if (depth > genome.branchDepth || radius < 0.018) return;
      const mid = start
        .clone()
        .addScaledVector(dir, length * 0.5)
        .addScaledVector(fanNormal, Math.sin(idx * 1.7) * length * 0.08);
      const end = start.clone().addScaledVector(dir, length);
      maxY = Math.max(maxY, end.y);

      const curve = new THREE.QuadraticBezierCurve3(start, mid, end);
      geometries.push(buildFlaredTube(curve, 5, 5, radius, radius * 0.68, parentRadius, length));

      if (depth >= 1) {
        splats.push({
          position: mid.clone(),
          direction: dir.clone().normalize(),
          normal: fanNormal.clone(),
          width: genome.leafWidth * (0.95 - depth * 0.15),
          length: length * 1.15,
          leafType: genome.primaryLeafType,
          curl: genome.leafCurl * 0.6,
          phyllotaxisIndex: idx,
          ageOffset: depth / (genome.branchDepth + 1),
        });
      }

      const spread = genome.divergencePitch * (0.85 - depth * 0.1);
      for (const sign of [-1, 1]) {
        const childDir = dir
          .clone()
          .applyAxisAngle(fanNormal, sign * spread * (0.8 + rng() * 0.35))
          .add(new THREE.Vector3(0, 0.12, 0))
          .normalize();
        addFanBranch(end, childDir, length * 0.72, radius * 0.68, radius, depth + 1, idx * 2 + (sign > 0 ? 1 : 2));
      }
    };

    const trunkDir = new THREE.Vector3(0, 1, 0).addScaledVector(fanNormal, 0.08).normalize();
    addFanBranch(origin.clone(), trunkDir, genome.height * 0.36, genome.stemThickness, null, 0, 1);

  } else if (genome.lineage === 'lace_rosette') {
    // --- ARCHING LACE / CRYPTOCORYNE ROSETTE ---
    const count = Math.min(14, Math.max(6, genome.stemCount));
    for (let i = 0; i < count; i++) {
      const ageFactor = i / count;
      const angle = i * genome.phyllotaxisAngle;
      const arch = genome.archFactor * (0.4 + ageFactor * 0.65);
      const leafH = genome.height * (1.0 - ageFactor * 0.32);

      const base = origin.clone().add(new THREE.Vector3(Math.cos(angle) * 0.12, -0.04, Math.sin(angle) * 0.12));
      const mid = base.clone().add(new THREE.Vector3(Math.cos(angle) * arch * 1.15, leafH * 0.55 + 0.04, Math.sin(angle) * arch * 1.15));
      const end = base.clone().add(new THREE.Vector3(Math.cos(angle) * arch * 2.1, leafH * 0.88 + 0.04, Math.sin(angle) * arch * 2.1));
      maxY = Math.max(maxY, end.y);

      const curve = new THREE.QuadraticBezierCurve3(base, mid, end);
      geometries.push(buildFlaredTube(curve, 6, 4, genome.stemThickness, genome.stemThickness * 0.45, null, leafH));

      const tangent = end.clone().sub(base).normalize();
      splats.push({
        position: base.clone().addScaledVector(tangent, 0.08),
        direction: tangent,
        normal: new THREE.Vector3(-Math.sin(angle) * 0.2, 1, Math.cos(angle) * 0.2).normalize(),
        width: genome.leafWidth * (0.82 + (1 - ageFactor) * 0.35),
        length: leafH * 0.96,
        leafType: genome.primaryLeafType,
        curl: genome.leafCurl + ageFactor * 0.18,
        phyllotaxisIndex: i,
        ageOffset: ageFactor,
      });
    }

  } else if (genome.lineage === 'helical_spire' || genome.lineage === 'bladder_tower' || genome.lineage === 'kelp_ribbon') {
    // --- SPIRAL STALKS, MEMBRANE SAILS & BUOYANT BLADDER TOWERS ---
    const stalks = Math.min(8, Math.max(2, genome.stemCount));
    for (let i = 0; i < stalks; i++) {
      const rootAngle = i * genome.phyllotaxisAngle;
      const rootDist = Math.sqrt((i + 0.25) / stalks) * 0.72;
      const rx = origin.x + Math.cos(rootAngle) * rootDist;
      const rz = origin.z + Math.sin(rootAngle) * rootDist;
      const h = genome.height * (0.76 + 0.3 * Math.sin(i * 2.3 + genome.seed));
      maxY = Math.max(maxY, origin.y + h);

      const pts: THREE.Vector3[] = [];
      const steps = 14;
      for (let s = 0; s <= steps; s++) {
        const t = s / steps;
        const theta = t * Math.PI * (0.9 + genome.helicalTwist);
        const spiralR = (genome.lineage === 'helical_spire' ? 0.34 : 0.22) * (0.4 + t * 0.9);
        const py = s === 0 ? origin.y - 0.20 : origin.y + t * h;
        pts.push(
          new THREE.Vector3(
            rx + Math.cos(rootAngle + theta) * spiralR,
            py,
            rz + Math.sin(rootAngle + theta) * spiralR
          )
        );
      }
      const curve = new THREE.CatmullRomCurve3(pts);
      geometries.push(buildFlaredTube(curve, 14, 5, genome.stemThickness, genome.stemThickness * 0.35, null, h));

      const nodes = 5;
      for (let n = 1; n <= nodes; n++) {
        const t = 0.2 + (n / (nodes + 1)) * 0.75;
        const nodePos = curve.getPoint(t);
        const leafAngle = rootAngle + n * genome.phyllotaxisAngle + t * genome.helicalTwist;
        const outward = new THREE.Vector3(Math.cos(leafAngle), 0.38, Math.sin(leafAngle)).normalize();

        if (genome.hasBladders && (n % 2 === 0 || n === nodes)) {
          const bladderPos = nodePos.clone().addScaledVector(outward, 0.14);
          geometries.push(buildOrganicBladder(bladderPos, 0.13 * genome.bladderScale * (1.1 - t * 0.3), 1.55));
        }

        const leafNormal = new THREE.Vector3(-outward.z, 0.36, outward.x).normalize();
        splats.push({
          position: nodePos.clone(),
          direction: outward,
          normal: leafNormal,
          width: genome.leafWidth * (1.0 - t * 0.25),
          length: genome.leafLength * (1.0 - t * 0.2),
          leafType: genome.primaryLeafType,
          curl: genome.leafCurl,
          phyllotaxisIndex: i * 10 + n,
          ageOffset: 1.0 - t,
        });
      }

      if (genome.hasBladders) {
        const tip = curve.getPoint(1.0);
        geometries.push(buildOrganicBladder(tip.clone().add(new THREE.Vector3(0, 0.16, 0)), 0.18 * genome.bladderScale, 1.45));
      }
    }

  } else {
    // --- BRANCHING REEF OR MYCELIAL CORAL ---
    const rootStems = genome.lineage === 'mycelial_coral' ? Math.min(3, Math.max(2, genome.stemCount)) : 1;

    const addBranch = (
      start: THREE.Vector3,
      dir: THREE.Vector3,
      length: number,
      radius: number,
      parentRadius: number | null,
      depth: number,
      idx: number
    ) => {
      if (depth > genome.branchDepth || radius < 0.03) return;
      const swirl = new THREE.Vector3(
        Math.sin(idx * genome.phyllotaxisAngle) * length * 0.15 * genome.helicalTwist * 0.4,
        length * 0.52,
        Math.cos(idx * genome.phyllotaxisAngle) * length * 0.15 * genome.helicalTwist * 0.4
      );
      const mid = start.clone().add(swirl);
      const end = start.clone().addScaledVector(dir, length);
      maxY = Math.max(maxY, end.y);
      minY = Math.min(minY, end.y);

      const curve = new THREE.QuadraticBezierCurve3(start, mid, end);
      const segs = depth >= 2 ? 3 : 4;
      const radSegs = depth >= 2 ? 4 : 5;
      geometries.push(buildFlaredTube(curve, segs, radSegs, radius, radius * 0.72, parentRadius, length));

      const isTip = depth >= genome.branchDepth - 1 || radius < 0.07;
      if (isTip) {
        if (genome.hasCapsOrPlates) {
          geometries.push(buildFolioseCap(end, dir, radius * 3.8));
        }
        if (genome.hasBladders) {
          geometries.push(buildOrganicBladder(end.clone().addScaledVector(dir, radius), radius * 1.45 * genome.bladderScale, 1.3));
        }

        splats.push({
          position: end.clone(),
          direction: dir.clone().normalize(),
          normal: new THREE.Vector3(0, 1, 0),
          width: genome.leafWidth * (0.75 + radius * 2.2),
          length: genome.leafLength * (0.7 + radius * 1.8),
          leafType: genome.primaryLeafType,
          curl: genome.leafCurl,
          phyllotaxisIndex: idx,
          ageOffset: depth / (genome.branchDepth + 1),
        });
      }

      const children = depth === 0 ? genome.branchingFactor : 2;
      for (let c = 0; c < children; c++) {
        const childIdx = idx * 3 + c + 1;
        const azimuth = childIdx * genome.phyllotaxisAngle;
        const pitch = genome.divergencePitch * Math.pow(PHI, -depth * 0.2) * (0.85 + 0.3 * Math.cos(c * GOLDEN_ANGLE));

        let up = new THREE.Vector3(0, 1, 0);
        if (Math.abs(dir.y) > 0.92) up = new THREE.Vector3(1, 0, 0);
        const tangent = new THREE.Vector3().crossVectors(dir, up).normalize();

        const rotated = dir
          .clone()
          .applyAxisAngle(tangent, pitch)
          .applyAxisAngle(dir, azimuth)
          .normalize();

        addBranch(
          end,
          rotated,
          length * (1 / PHI) * (0.9 + 0.16 * Math.sin(childIdx)),
          radius * Math.pow(PHI, -0.65),
          radius,
          depth + 1,
          childIdx
        );
      }
    };

    for (let r = 0; r < rootStems; r++) {
      const ang = r * genome.phyllotaxisAngle;
      const offsetR = rootStems === 1 ? 0 : 0.25 + (r / rootStems) * 0.3;
      const start = origin.clone().add(new THREE.Vector3(Math.cos(ang) * offsetR, -0.16, Math.sin(ang) * offsetR));
      const dir = new THREE.Vector3(Math.cos(ang) * 0.22, 1, Math.sin(ang) * 0.22).normalize();
      addBranch(start, dir, genome.height * 0.44 + 0.16, genome.stemThickness, null, 0, r + 1);
    }
  }

  const merged = BufferGeometryUtils.mergeGeometries(geometries, false);
  merged.computeVertexNormals();
  geometries.forEach(g => g.dispose());

  return {
    stemGeometry: merged,
    splats,
    bounds: { minY, maxY },
  };
}
