/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import * as THREE from 'three';
import { BoidSimulation4D } from '../simulation/boids4D';
import { LandscapeProjection } from '../landscape/LandscapeProjection';
import { InspectedOrganism } from '../types';
import { GLSL_PERTURB_NORMAL } from './surfaceMaps';
import { GLSL_CEL_SHADING } from './smoothMath';
import { toroidalDistanceW } from '../space/Metric4D';

export type AnemoneMorphology =
  | 'bubble_tip'
  | 'magnificent_crown'
  | 'cerianthid_tube'
  | 'carpet_skirt'
  | 'corkscrew_curlicue'
  | 'abyssal_pompom';

export type AnemonePatternMode =
  | 'smooth_gradient'
  | 'nematocyst_rings'
  | 'dappled_mottle'
  | 'radial_stripes'
  | 'luminous_tip';

export interface AnemonePhenotypeSpec {
  id: string;
  commonName: string;
  scientificName: string;
  morphology: AnemoneMorphology;
  morphLabel: string;
  patternMode: AnemonePatternMode;
  substrate: 'reef_dome' | 'reef_mound' | 'rock' | 'sand_basin' | 'trench_flank';
  anchorX: number;
  anchorZ: number;
  preferredW: number;
  wBandwidth: number;
  sizeScale: number;
  columnHeight: number;
  discRadius: number;
  ruffleAmp: number;
  tentacleCount: number;
  tentacleLength: number;
  tentacleRadius: number;
  bulbCenter: number;
  bulbStrength: number;
  taperPower: number;
  beadAmp: number;
  beadFreq: number;
  spiralTurns: number;
  archOutward: number;
  swayAmp: number;
  bioluminescence: number;
  iridescence: number;
  baseColorHex: string;
  discColorHex: string;
  tipColorHex: string;
  innerWhorlColorHex?: string;
}

export interface AnemoneIndividualState {
  spec: AnemonePhenotypeSpec;
  worldX: number;
  worldY: number;
  worldZ: number;
  targetWorldX: number;
  targetWorldY: number;
  targetWorldZ: number;
  normalX: number;
  normalY: number;
  normalZ: number;
  alignQuat: THREE.Quaternion;
  targetAlignQuat: THREE.Quaternion;
  retract: number;
  expansion: number;
  phase: number;
  tentacleStartIdx: number;
  tentacleCount: number;
}

interface TentacleAttachment {
  anemoneIndex: number;
  localOffset: THREE.Vector3;
  localQuat: THREE.Quaternion;
  radialAngle: number;
  isInnerWhorl: boolean;
}

const PATTERN_MODE_INDEX: Record<AnemonePatternMode, number> = {
  smooth_gradient: 0.0,
  nematocyst_rings: 1.0,
  dappled_mottle: 2.0,
  radial_stripes: 3.0,
  luminous_tip: 4.0,
};

const SPECIES_COLUMN_MODE: Record<AnemoneMorphology, number> = {
  bubble_tip: 0.0,
  magnificent_crown: 0.0,
  corkscrew_curlicue: 0.0,
  cerianthid_tube: 1.0,
  carpet_skirt: 2.0,
  abyssal_pompom: 3.0,
};

function seededRand(seed: number): number {
  const s = Math.sin(seed * 12.9898 + 78.233) * 43758.5453123;
  return s - Math.floor(s);
}

/**
 * Generates 30 distinct anemone individuals spanning 6 morphologies and 14+ pigment & structural phenotypes,
 * distributed across brain corals, reef rocks, central carbonate mound, sandy basins, and abyssal flanks.
 */
export function buildAnemonePhenotypeCatalog(): AnemonePhenotypeSpec[] {
  const catalog: AnemonePhenotypeSpec[] = [];
  const relativeScale = 1.30;

  const presets: Array<Omit<AnemonePhenotypeSpec, 'id' | 'sizeScale'>> = [
    // --- 1. BUBBLE-TIP ANEMONES (Entacmaea quadricolor) ---
    {
      commonName: 'Rose Bubble-Tip Anemone',
      scientificName: 'Entacmaea quadricolor',
      morphology: 'bubble_tip',
      morphLabel: 'Rose Vesicle / Neon Lime Tip',
      patternMode: 'luminous_tip',
      substrate: 'reef_dome',
      anchorX: -6.45,
      anchorZ: 0.55,
      preferredW: 22,
      wBandwidth: 68,
      columnHeight: 0.30,
      discRadius: 0.34,
      ruffleAmp: 0.09,
      tentacleCount: 30,
      tentacleLength: 0.72,
      tentacleRadius: 0.052,
      bulbCenter: 0.72,
      bulbStrength: 1.65,
      taperPower: 0.75,
      beadAmp: 0.06,
      beadFreq: 3.0,
      spiralTurns: 0.0,
      archOutward: 0.42,
      swayAmp: 0.14,
      bioluminescence: 0.38,
      iridescence: 0.35,
      baseColorHex: '#5b0e2d',
      discColorHex: '#ff3864',
      tipColorHex: '#c8ff57',
    },
    {
      commonName: 'Rainbow Sunset Bubble-Tip',
      scientificName: 'Entacmaea quadricolor var. aurora',
      morphology: 'bubble_tip',
      morphLabel: 'Sunset Tangerine & Violet Bulb',
      patternMode: 'smooth_gradient',
      substrate: 'reef_dome',
      anchorX: 6.18,
      anchorZ: -0.92,
      preferredW: 28,
      wBandwidth: 72,
      columnHeight: 0.28,
      discRadius: 0.36,
      ruffleAmp: 0.11,
      tentacleCount: 32,
      tentacleLength: 0.68,
      tentacleRadius: 0.055,
      bulbCenter: 0.70,
      bulbStrength: 1.85,
      taperPower: 0.72,
      beadAmp: 0.04,
      beadFreq: 2.5,
      spiralTurns: 0.0,
      archOutward: 0.48,
      swayAmp: 0.15,
      bioluminescence: 0.42,
      iridescence: 0.58,
      baseColorHex: '#4a1248',
      discColorHex: '#ff6b35',
      tipColorHex: '#fde047',
    },
    {
      commonName: 'Acid Emerald Bubble-Tip',
      scientificName: 'Entacmaea quadricolor var. viridis',
      morphology: 'bubble_tip',
      morphLabel: 'Emerald Stalk / Chartreuse Vesicle',
      patternMode: 'dappled_mottle',
      substrate: 'rock',
      anchorX: -9.35,
      anchorZ: -1.85,
      preferredW: 12,
      wBandwidth: 75,
      columnHeight: 0.26,
      discRadius: 0.31,
      ruffleAmp: 0.08,
      tentacleCount: 28,
      tentacleLength: 0.62,
      tentacleRadius: 0.050,
      bulbCenter: 0.74,
      bulbStrength: 1.55,
      taperPower: 0.80,
      beadAmp: 0.08,
      beadFreq: 4.0,
      spiralTurns: 0.0,
      archOutward: 0.40,
      swayAmp: 0.13,
      bioluminescence: 0.45,
      iridescence: 0.40,
      baseColorHex: '#0b3b2e',
      discColorHex: '#10b981',
      tipColorHex: '#bef264',
    },
    {
      commonName: 'Black-Widow Crimson Bubble-Tip',
      scientificName: 'Entacmaea quadricolor var. rubra',
      morphology: 'bubble_tip',
      morphLabel: 'Crimson Webbing / Electric Coral Bulb',
      patternMode: 'radial_stripes',
      substrate: 'reef_mound',
      anchorX: -0.65,
      anchorZ: -0.78,
      preferredW: 36,
      wBandwidth: 78,
      columnHeight: 0.32,
      discRadius: 0.38,
      ruffleAmp: 0.10,
      tentacleCount: 30,
      tentacleLength: 0.74,
      tentacleRadius: 0.054,
      bulbCenter: 0.72,
      bulbStrength: 1.75,
      taperPower: 0.75,
      beadAmp: 0.05,
      beadFreq: 3.0,
      spiralTurns: 0.0,
      archOutward: 0.45,
      swayAmp: 0.14,
      bioluminescence: 0.36,
      iridescence: 0.32,
      baseColorHex: '#2b0912',
      discColorHex: '#e11d48',
      tipColorHex: '#fda4af',
    },
    {
      commonName: 'Sherman Magenta Bubble-Tip',
      scientificName: 'Entacmaea quadricolor var. rosea',
      morphology: 'bubble_tip',
      morphLabel: 'Deep Plum / Pearl-Pink Vesicle',
      patternMode: 'luminous_tip',
      substrate: 'rock',
      anchorX: 7.55,
      anchorZ: -1.42,
      preferredW: 18,
      wBandwidth: 76,
      columnHeight: 0.25,
      discRadius: 0.33,
      ruffleAmp: 0.12,
      tentacleCount: 28,
      tentacleLength: 0.65,
      tentacleRadius: 0.048,
      bulbCenter: 0.75,
      bulbStrength: 1.50,
      taperPower: 0.70,
      beadAmp: 0.06,
      beadFreq: 3.5,
      spiralTurns: 0.0,
      archOutward: 0.46,
      swayAmp: 0.15,
      bioluminescence: 0.40,
      iridescence: 0.50,
      baseColorHex: '#3b0764',
      discColorHex: '#ec4899',
      tipColorHex: '#fbcfe8',
    },

    // --- 2. MAGNIFICENT CROWN ANEMONES (Heteractis magnifica) ---
    {
      commonName: 'Royal Purple Crown Anemone',
      scientificName: 'Heteractis magnifica',
      morphology: 'magnificent_crown',
      morphLabel: 'Violet Pedestal / Electric Cyan Tips',
      patternMode: 'luminous_tip',
      substrate: 'reef_mound',
      anchorX: 0.55,
      anchorZ: -1.15,
      preferredW: 26,
      wBandwidth: 75,
      columnHeight: 0.46,
      discRadius: 0.46,
      ruffleAmp: 0.15,
      tentacleCount: 40,
      tentacleLength: 0.88,
      tentacleRadius: 0.042,
      bulbCenter: 0.0,
      bulbStrength: 0.0,
      taperPower: 0.35,
      beadAmp: 0.02,
      beadFreq: 2.0,
      spiralTurns: 0.0,
      archOutward: 0.62,
      swayAmp: 0.21,
      bioluminescence: 0.35,
      iridescence: 0.48,
      baseColorHex: '#3b0a64',
      discColorHex: '#7c3aed',
      tipColorHex: '#38bdf8',
    },
    {
      commonName: 'Burgundy & Gold Crown Anemone',
      scientificName: 'Heteractis magnifica var. ritteri',
      morphology: 'magnificent_crown',
      morphLabel: 'Burgundy Skirt / Marigold Finger Tips',
      patternMode: 'luminous_tip',
      substrate: 'reef_dome',
      anchorX: -6.82,
      anchorZ: 0.22,
      preferredW: 16,
      wBandwidth: 74,
      columnHeight: 0.42,
      discRadius: 0.42,
      ruffleAmp: 0.14,
      tentacleCount: 38,
      tentacleLength: 0.82,
      tentacleRadius: 0.040,
      bulbCenter: 0.0,
      bulbStrength: 0.0,
      taperPower: 0.32,
      beadAmp: 0.03,
      beadFreq: 2.0,
      spiralTurns: 0.0,
      archOutward: 0.58,
      swayAmp: 0.19,
      bioluminescence: 0.26,
      iridescence: 0.30,
      baseColorHex: '#500724',
      discColorHex: '#be123c',
      tipColorHex: '#fef08a',
    },
    {
      commonName: 'Seafoam Crown Host Anemone',
      scientificName: 'Heteractis crispa',
      morphology: 'magnificent_crown',
      morphLabel: 'Seafoam Teal / Flamingo Coral Tips',
      patternMode: 'smooth_gradient',
      substrate: 'rock',
      anchorX: -6.95,
      anchorZ: 1.55,
      preferredW: 8,
      wBandwidth: 76,
      columnHeight: 0.38,
      discRadius: 0.44,
      ruffleAmp: 0.13,
      tentacleCount: 38,
      tentacleLength: 0.78,
      tentacleRadius: 0.039,
      bulbCenter: 0.0,
      bulbStrength: 0.0,
      taperPower: 0.42,
      beadAmp: 0.04,
      beadFreq: 3.0,
      spiralTurns: 0.0,
      archOutward: 0.64,
      swayAmp: 0.20,
      bioluminescence: 0.30,
      iridescence: 0.42,
      baseColorHex: '#0f3d3e',
      discColorHex: '#14b8a6',
      tipColorHex: '#fb7185',
    },
    {
      commonName: 'Ivory Pastel Magnificent Anemone',
      scientificName: 'Heteractis aurora',
      morphology: 'magnificent_crown',
      morphLabel: 'Ochre Column / Pearl-Lavender Crown',
      patternMode: 'nematocyst_rings',
      substrate: 'rock',
      anchorX: 9.75,
      anchorZ: 1.15,
      preferredW: 32,
      wBandwidth: 75,
      columnHeight: 0.40,
      discRadius: 0.40,
      ruffleAmp: 0.12,
      tentacleCount: 36,
      tentacleLength: 0.74,
      tentacleRadius: 0.038,
      bulbCenter: 0.0,
      bulbStrength: 0.0,
      taperPower: 0.38,
      beadAmp: 0.12,
      beadFreq: 6.0,
      spiralTurns: 0.0,
      archOutward: 0.56,
      swayAmp: 0.18,
      bioluminescence: 0.34,
      iridescence: 0.55,
      baseColorHex: '#6b4226',
      discColorHex: '#c084fc',
      tipColorHex: '#fef3c7',
    },
    {
      commonName: 'Solaris Mint Crown Anemone',
      scientificName: 'Heteractis malu',
      morphology: 'magnificent_crown',
      morphLabel: 'Jade Base / Spearmint & Rose Tips',
      patternMode: 'luminous_tip',
      substrate: 'reef_dome',
      anchorX: 6.42,
      anchorZ: -1.18,
      preferredW: 4,
      wBandwidth: 72,
      columnHeight: 0.36,
      discRadius: 0.39,
      ruffleAmp: 0.11,
      tentacleCount: 36,
      tentacleLength: 0.72,
      tentacleRadius: 0.038,
      bulbCenter: 0.0,
      bulbStrength: 0.0,
      taperPower: 0.40,
      beadAmp: 0.05,
      beadFreq: 3.0,
      spiralTurns: 0.0,
      archOutward: 0.55,
      swayAmp: 0.19,
      bioluminescence: 0.32,
      iridescence: 0.46,
      baseColorHex: '#134e4a',
      discColorHex: '#2dd4bf',
      tipColorHex: '#f472b6',
    },

    // --- 3. CERIANTHID TUBE ANEMONES (Cerianthus membranaceus) ---
    {
      commonName: 'Violet & Amber Tube Anemone',
      scientificName: 'Cerianthus membranaceus',
      morphology: 'cerianthid_tube',
      morphLabel: 'Double-Whorl / Violet Outer & Amber Oral',
      patternMode: 'smooth_gradient',
      substrate: 'sand_basin',
      anchorX: -2.4,
      anchorZ: 3.6,
      preferredW: 15,
      wBandwidth: 80,
      columnHeight: 0.82,
      discRadius: 0.32,
      ruffleAmp: 0.025,
      tentacleCount: 40,
      tentacleLength: 1.05,
      tentacleRadius: 0.024,
      bulbCenter: 0.0,
      bulbStrength: 0.0,
      taperPower: 1.35,
      beadAmp: 0.0,
      beadFreq: 1.0,
      spiralTurns: 0.0,
      archOutward: 0.92,
      swayAmp: 0.28,
      bioluminescence: 0.52,
      iridescence: 0.62,
      baseColorHex: '#63584b',
      discColorHex: '#8b5cf6',
      tipColorHex: '#e879f9',
      innerWhorlColorHex: '#fbbf24',
    },
    {
      commonName: 'Ice-Cyan Cerianthid Tube',
      scientificName: 'Cerianthus filiformis',
      morphology: 'cerianthid_tube',
      morphLabel: 'Double-Whorl / Glacial Cyan & Orchid',
      patternMode: 'radial_stripes',
      substrate: 'sand_basin',
      anchorX: 3.8,
      anchorZ: 3.4,
      preferredW: 48,
      wBandwidth: 80,
      columnHeight: 0.88,
      discRadius: 0.32,
      ruffleAmp: 0.025,
      tentacleCount: 40,
      tentacleLength: 1.12,
      tentacleRadius: 0.023,
      bulbCenter: 0.0,
      bulbStrength: 0.0,
      taperPower: 1.40,
      beadAmp: 0.0,
      beadFreq: 1.0,
      spiralTurns: 0.0,
      archOutward: 0.95,
      swayAmp: 0.30,
      bioluminescence: 0.65,
      iridescence: 0.70,
      baseColorHex: '#525b66',
      discColorHex: '#06b6d4',
      tipColorHex: '#bae6fd',
      innerWhorlColorHex: '#f472b6',
    },
    {
      commonName: 'Fluorescent Fire Tube Anemone',
      scientificName: 'Cerianthus lloydii',
      morphology: 'cerianthid_tube',
      morphLabel: 'Double-Whorl / Vermilion & Gold',
      patternMode: 'smooth_gradient',
      substrate: 'sand_basin',
      anchorX: -8.2,
      anchorZ: 3.5,
      preferredW: 30,
      wBandwidth: 78,
      columnHeight: 0.76,
      discRadius: 0.32,
      ruffleAmp: 0.025,
      tentacleCount: 38,
      tentacleLength: 0.98,
      tentacleRadius: 0.024,
      bulbCenter: 0.0,
      bulbStrength: 0.0,
      taperPower: 1.30,
      beadAmp: 0.0,
      beadFreq: 1.0,
      spiralTurns: 0.0,
      archOutward: 0.88,
      swayAmp: 0.27,
      bioluminescence: 0.58,
      iridescence: 0.45,
      baseColorHex: '#6b5648',
      discColorHex: '#f97316',
      tipColorHex: '#fde047',
      innerWhorlColorHex: '#ef4444',
    },
    {
      commonName: 'Ghost Pearl Cerianthid',
      scientificName: 'Pachycerianthus fimbriatus',
      morphology: 'cerianthid_tube',
      morphLabel: 'Double-Whorl / Opalescent Pearl & Indigo',
      patternMode: 'nematocyst_rings',
      substrate: 'trench_flank',
      anchorX: 1.8,
      anchorZ: -3.4,
      preferredW: 68,
      wBandwidth: 82,
      columnHeight: 0.90,
      discRadius: 0.34,
      ruffleAmp: 0.025,
      tentacleCount: 40,
      tentacleLength: 1.15,
      tentacleRadius: 0.022,
      bulbCenter: 0.0,
      bulbStrength: 0.0,
      taperPower: 1.42,
      beadAmp: 0.06,
      beadFreq: 7.0,
      spiralTurns: 0.0,
      archOutward: 0.96,
      swayAmp: 0.31,
      bioluminescence: 0.72,
      iridescence: 0.80,
      baseColorHex: '#4f5565',
      discColorHex: '#cbd5e1',
      tipColorHex: '#f8fafc',
      innerWhorlColorHex: '#6366f1',
    },
    {
      commonName: 'Abyssal Neon Lime Tube Anemone',
      scientificName: 'Arachnanthus nocturnus',
      morphology: 'cerianthid_tube',
      morphLabel: 'Double-Whorl / Chartreuse & Emerald',
      patternMode: 'luminous_tip',
      substrate: 'sand_basin',
      anchorX: 8.8,
      anchorZ: 3.3,
      preferredW: 85,
      wBandwidth: 82,
      columnHeight: 0.80,
      discRadius: 0.32,
      ruffleAmp: 0.025,
      tentacleCount: 38,
      tentacleLength: 1.02,
      tentacleRadius: 0.024,
      bulbCenter: 0.0,
      bulbStrength: 0.0,
      taperPower: 1.32,
      beadAmp: 0.0,
      beadFreq: 1.0,
      spiralTurns: 0.0,
      archOutward: 0.90,
      swayAmp: 0.28,
      bioluminescence: 0.68,
      iridescence: 0.55,
      baseColorHex: '#4d5c4c',
      discColorHex: '#10b981',
      tipColorHex: '#a3e635',
      innerWhorlColorHex: '#22d3ee',
    },

    // --- 4. CARPET / MINI-MAXI SKIRTED ANEMONES (Stichodactyla haddoni / tapetum) ---
    {
      commonName: 'Electric Haddoni Carpet Anemone',
      scientificName: 'Stichodactyla haddoni',
      morphology: 'carpet_skirt',
      morphLabel: 'Lobed Velvet Disc / Neon Mint Papillae',
      patternMode: 'dappled_mottle',
      substrate: 'sand_basin',
      anchorX: -0.9,
      anchorZ: 1.9,
      preferredW: 10,
      wBandwidth: 84,
      columnHeight: 0.14,
      discRadius: 0.72,
      ruffleAmp: 0.34,
      tentacleCount: 54,
      tentacleLength: 0.14,
      tentacleRadius: 0.036,
      bulbCenter: 0.75,
      bulbStrength: 0.65,
      taperPower: 0.25,
      beadAmp: 0.28,
      beadFreq: 4.5,
      spiralTurns: 0.0,
      archOutward: 0.18,
      swayAmp: 0.04,
      bioluminescence: 0.40,
      iridescence: 0.38,
      baseColorHex: '#064e3b',
      discColorHex: '#10b981',
      tipColorHex: '#6ee7b7',
    },
    {
      commonName: 'Tie-Dye Mini-Maxi Carpet',
      scientificName: 'Stichodactyla tapetum',
      morphology: 'carpet_skirt',
      morphLabel: 'Ruffled Velvet / Magenta-Teal Striation',
      patternMode: 'radial_stripes',
      substrate: 'sand_basin',
      anchorX: 5.3,
      anchorZ: 2.2,
      preferredW: 25,
      wBandwidth: 84,
      columnHeight: 0.13,
      discRadius: 0.64,
      ruffleAmp: 0.32,
      tentacleCount: 50,
      tentacleLength: 0.13,
      tentacleRadius: 0.034,
      bulbCenter: 0.78,
      bulbStrength: 0.58,
      taperPower: 0.28,
      beadAmp: 0.26,
      beadFreq: 4.0,
      spiralTurns: 0.0,
      archOutward: 0.16,
      swayAmp: 0.04,
      bioluminescence: 0.38,
      iridescence: 0.65,
      baseColorHex: '#4c1d95',
      discColorHex: '#f43f5e',
      tipColorHex: '#2dd4bf',
    },
    {
      commonName: 'Gigantea Rust & Turquoise Carpet',
      scientificName: 'Stichodactyla gigantea',
      morphology: 'carpet_skirt',
      morphLabel: 'Deeply Folded Skirt / Rust & Cyan Rim',
      patternMode: 'dappled_mottle',
      substrate: 'sand_basin',
      anchorX: -5.2,
      anchorZ: 2.8,
      preferredW: 40,
      wBandwidth: 82,
      columnHeight: 0.15,
      discRadius: 0.76,
      ruffleAmp: 0.36,
      tentacleCount: 56,
      tentacleLength: 0.16,
      tentacleRadius: 0.035,
      bulbCenter: 0.72,
      bulbStrength: 0.52,
      taperPower: 0.30,
      beadAmp: 0.24,
      beadFreq: 4.5,
      spiralTurns: 0.0,
      archOutward: 0.22,
      swayAmp: 0.05,
      bioluminescence: 0.30,
      iridescence: 0.42,
      baseColorHex: '#7c2d12',
      discColorHex: '#ea580c',
      tipColorHex: '#38bdf8',
    },
    {
      commonName: 'Golden Ochre Carpet Anemone',
      scientificName: 'Stichodactyla mertensii',
      morphology: 'carpet_skirt',
      morphLabel: 'Broad Ochre Velvet / Jade Oral Disc',
      patternMode: 'smooth_gradient',
      substrate: 'sand_basin',
      anchorX: -2.2,
      anchorZ: -1.8,
      preferredW: 55,
      wBandwidth: 84,
      columnHeight: 0.14,
      discRadius: 0.68,
      ruffleAmp: 0.30,
      tentacleCount: 48,
      tentacleLength: 0.14,
      tentacleRadius: 0.036,
      bulbCenter: 0.76,
      bulbStrength: 0.60,
      taperPower: 0.26,
      beadAmp: 0.25,
      beadFreq: 4.0,
      spiralTurns: 0.0,
      archOutward: 0.18,
      swayAmp: 0.04,
      bioluminescence: 0.34,
      iridescence: 0.35,
      baseColorHex: '#451a03',
      discColorHex: '#d97706',
      tipColorHex: '#a7f3d0',
    },
    {
      commonName: 'Ultraviolet Pizza Carpet Anemone',
      scientificName: 'Cryptodendrum adhaesivum',
      morphology: 'carpet_skirt',
      morphLabel: 'Dual-Zone Marginal Rim / Indigo & Rose',
      patternMode: 'radial_stripes',
      substrate: 'sand_basin',
      anchorX: 2.5,
      anchorZ: 1.6,
      preferredW: 92,
      wBandwidth: 84,
      columnHeight: 0.12,
      discRadius: 0.62,
      ruffleAmp: 0.35,
      tentacleCount: 52,
      tentacleLength: 0.13,
      tentacleRadius: 0.033,
      bulbCenter: 0.75,
      bulbStrength: 0.62,
      taperPower: 0.25,
      beadAmp: 0.30,
      beadFreq: 5.0,
      spiralTurns: 0.0,
      archOutward: 0.20,
      swayAmp: 0.04,
      bioluminescence: 0.44,
      iridescence: 0.68,
      baseColorHex: '#1e1b4b',
      discColorHex: '#8b5cf6',
      tipColorHex: '#fb7185',
    },

    // --- 5. CORKSCREW CURLY-CUE ANEMONES (Bartholomea / Macrodactyla) ---
    {
      commonName: 'Ringed Curly-Cue Anemone',
      scientificName: 'Bartholomea annulata',
      morphology: 'corkscrew_curlicue',
      morphLabel: 'Helical Spiral / Amber & Pearl Rings',
      patternMode: 'nematocyst_rings',
      substrate: 'rock',
      anchorX: -0.55,
      anchorZ: -2.65,
      preferredW: 20,
      wBandwidth: 78,
      columnHeight: 0.22,
      discRadius: 0.30,
      ruffleAmp: 0.07,
      tentacleCount: 24,
      tentacleLength: 0.92,
      tentacleRadius: 0.032,
      bulbCenter: 0.0,
      bulbStrength: 0.0,
      taperPower: 1.05,
      beadAmp: 0.14,
      beadFreq: 10.0,
      spiralTurns: 3.8,
      archOutward: 0.56,
      swayAmp: 0.22,
      bioluminescence: 0.34,
      iridescence: 0.52,
      baseColorHex: '#451a03',
      discColorHex: '#f59e0b',
      tipColorHex: '#fef9c3',
    },
    {
      commonName: 'Sea-Glass Corkscrew Anemone',
      scientificName: 'Macrodactyla doreensis',
      morphology: 'corkscrew_curlicue',
      morphLabel: 'Helical Spiral / Aquamarine & Ivory Bands',
      patternMode: 'nematocyst_rings',
      substrate: 'reef_mound',
      anchorX: 0.12,
      anchorZ: -0.45,
      preferredW: 38,
      wBandwidth: 78,
      columnHeight: 0.24,
      discRadius: 0.32,
      ruffleAmp: 0.08,
      tentacleCount: 26,
      tentacleLength: 0.96,
      tentacleRadius: 0.034,
      bulbCenter: 0.0,
      bulbStrength: 0.0,
      taperPower: 0.98,
      beadAmp: 0.12,
      beadFreq: 9.0,
      spiralTurns: 3.4,
      archOutward: 0.60,
      swayAmp: 0.24,
      bioluminescence: 0.42,
      iridescence: 0.60,
      baseColorHex: '#0f3d38',
      discColorHex: '#2dd4bf',
      tipColorHex: '#f0fdfa',
    },
    {
      commonName: 'Midnight Banded Corkscrew',
      scientificName: 'Bartholomea lucida',
      morphology: 'corkscrew_curlicue',
      morphLabel: 'Helical Spiral / Indigo & Electric Cyan Rings',
      patternMode: 'nematocyst_rings',
      substrate: 'rock',
      anchorX: 7.25,
      anchorZ: -1.68,
      preferredW: 62,
      wBandwidth: 80,
      columnHeight: 0.21,
      discRadius: 0.28,
      ruffleAmp: 0.06,
      tentacleCount: 22,
      tentacleLength: 0.88,
      tentacleRadius: 0.030,
      bulbCenter: 0.0,
      bulbStrength: 0.0,
      taperPower: 1.10,
      beadAmp: 0.16,
      beadFreq: 11.0,
      spiralTurns: 4.2,
      archOutward: 0.54,
      swayAmp: 0.21,
      bioluminescence: 0.58,
      iridescence: 0.68,
      baseColorHex: '#1e1b4b',
      discColorHex: '#4f46e5',
      tipColorHex: '#22d3ee',
    },
    {
      commonName: 'Coral-Rose Spiral Anemone',
      scientificName: 'Macrodactyla aspera',
      morphology: 'corkscrew_curlicue',
      morphLabel: 'Helical Spiral / Rose-Peach & Gold Rings',
      patternMode: 'nematocyst_rings',
      substrate: 'reef_dome',
      anchorX: -6.15,
      anchorZ: 0.72,
      preferredW: 6,
      wBandwidth: 76,
      columnHeight: 0.22,
      discRadius: 0.29,
      ruffleAmp: 0.07,
      tentacleCount: 24,
      tentacleLength: 0.84,
      tentacleRadius: 0.031,
      bulbCenter: 0.0,
      bulbStrength: 0.0,
      taperPower: 1.02,
      beadAmp: 0.15,
      beadFreq: 9.5,
      spiralTurns: 3.6,
      archOutward: 0.58,
      swayAmp: 0.22,
      bioluminescence: 0.36,
      iridescence: 0.48,
      baseColorHex: '#701a32',
      discColorHex: '#fb7185',
      tipColorHex: '#fde68a',
    },
    {
      commonName: 'Jade Zebra Curly-Cue',
      scientificName: 'Bartholomea viridiana',
      morphology: 'corkscrew_curlicue',
      morphLabel: 'Helical Spiral / Jade & Chartreuse Rings',
      patternMode: 'nematocyst_rings',
      substrate: 'rock',
      anchorX: -9.65,
      anchorZ: -2.15,
      preferredW: 82,
      wBandwidth: 80,
      columnHeight: 0.23,
      discRadius: 0.31,
      ruffleAmp: 0.07,
      tentacleCount: 24,
      tentacleLength: 0.90,
      tentacleRadius: 0.031,
      bulbCenter: 0.0,
      bulbStrength: 0.0,
      taperPower: 1.06,
      beadAmp: 0.14,
      beadFreq: 10.5,
      spiralTurns: 4.0,
      archOutward: 0.56,
      swayAmp: 0.23,
      bioluminescence: 0.48,
      iridescence: 0.56,
      baseColorHex: '#052e16',
      discColorHex: '#16a34a',
      tipColorHex: '#d9f99d',
    },

    // --- 6. ABYSSAL BIOLUMINESCENT POM-POM / DEEP FLOWER ANEMONES (Bolocera / Actinoscyphia) ---
    {
      commonName: 'Abyssal Orchid Pom-Pom',
      scientificName: 'Actinoscyphia aurelia',
      morphology: 'abyssal_pompom',
      morphLabel: 'Chalice Stalk / Luminous Terminal Orbs',
      patternMode: 'luminous_tip',
      substrate: 'trench_flank',
      anchorX: 3.1,
      anchorZ: -3.2,
      preferredW: 72,
      wBandwidth: 76,
      columnHeight: 0.42,
      discRadius: 0.42,
      ruffleAmp: 0.14,
      tentacleCount: 26,
      tentacleLength: 0.86,
      tentacleRadius: 0.030,
      bulbCenter: 0.89,
      bulbStrength: 2.05,
      taperPower: 0.90,
      beadAmp: 0.06,
      beadFreq: 5.0,
      spiralTurns: 0.0,
      archOutward: 0.74,
      swayAmp: 0.18,
      bioluminescence: 0.92,
      iridescence: 0.78,
      baseColorHex: '#1e1b4b',
      discColorHex: '#8b5cf6',
      tipColorHex: '#38bdf8',
    },
    {
      commonName: 'Phosphorescent Jade Flower Anemone',
      scientificName: 'Bolocera tuediae',
      morphology: 'abyssal_pompom',
      morphLabel: 'Chalice Stalk / Cyan-Jade Nematocyst Spheres',
      patternMode: 'luminous_tip',
      substrate: 'trench_flank',
      anchorX: -4.2,
      anchorZ: -4.2,
      preferredW: 64,
      wBandwidth: 78,
      columnHeight: 0.38,
      discRadius: 0.39,
      ruffleAmp: 0.12,
      tentacleCount: 24,
      tentacleLength: 0.82,
      tentacleRadius: 0.029,
      bulbCenter: 0.88,
      bulbStrength: 1.95,
      taperPower: 0.88,
      beadAmp: 0.05,
      beadFreq: 4.5,
      spiralTurns: 0.0,
      archOutward: 0.70,
      swayAmp: 0.17,
      bioluminescence: 0.88,
      iridescence: 0.72,
      baseColorHex: '#042f2e',
      discColorHex: '#0d9488',
      tipColorHex: '#67e8f9',
    },
    {
      commonName: 'Hydrothermal Ember Pom-Pom',
      scientificName: 'Relicanthus daphneae',
      morphology: 'abyssal_pompom',
      morphLabel: 'Vent-Margin Chalice / Glowing Amber-Rose Orbs',
      patternMode: 'luminous_tip',
      substrate: 'trench_flank',
      anchorX: 6.4,
      anchorZ: -3.5,
      preferredW: 52,
      wBandwidth: 76,
      columnHeight: 0.44,
      discRadius: 0.44,
      ruffleAmp: 0.13,
      tentacleCount: 26,
      tentacleLength: 0.90,
      tentacleRadius: 0.031,
      bulbCenter: 0.90,
      bulbStrength: 2.10,
      taperPower: 0.92,
      beadAmp: 0.04,
      beadFreq: 4.0,
      spiralTurns: 0.0,
      archOutward: 0.76,
      swayAmp: 0.19,
      bioluminescence: 0.90,
      iridescence: 0.65,
      baseColorHex: '#450a0a',
      discColorHex: '#ea580c',
      tipColorHex: '#fef08a',
    },
    {
      commonName: 'Deep Indigo Starburst Anemone',
      scientificName: 'Liponema brevicorne',
      morphology: 'abyssal_pompom',
      morphLabel: 'Chalice Disc / Ultraviolet & Magenta Orbs',
      patternMode: 'luminous_tip',
      substrate: 'trench_flank',
      anchorX: -7.4,
      anchorZ: -4.1,
      preferredW: 80,
      wBandwidth: 78,
      columnHeight: 0.36,
      discRadius: 0.41,
      ruffleAmp: 0.15,
      tentacleCount: 28,
      tentacleLength: 0.78,
      tentacleRadius: 0.028,
      bulbCenter: 0.89,
      bulbStrength: 1.90,
      taperPower: 0.86,
      beadAmp: 0.06,
      beadFreq: 5.0,
      spiralTurns: 0.0,
      archOutward: 0.72,
      swayAmp: 0.16,
      bioluminescence: 0.95,
      iridescence: 0.82,
      baseColorHex: '#17153b',
      discColorHex: '#6366f1',
      tipColorHex: '#f472b6',
    },
    {
      commonName: 'Luminous Opal Chalice Anemone',
      scientificName: 'Actinoscyphia plebeia',
      morphology: 'abyssal_pompom',
      morphLabel: 'Flared Chalice / Iridescent Ice-Mint Orbs',
      patternMode: 'luminous_tip',
      substrate: 'sand_basin',
      anchorX: 0.8,
      anchorZ: -3.7,
      preferredW: 58,
      wBandwidth: 80,
      columnHeight: 0.40,
      discRadius: 0.40,
      ruffleAmp: 0.13,
      tentacleCount: 24,
      tentacleLength: 0.84,
      tentacleRadius: 0.030,
      bulbCenter: 0.88,
      bulbStrength: 2.00,
      taperPower: 0.90,
      beadAmp: 0.05,
      beadFreq: 4.5,
      spiralTurns: 0.0,
      archOutward: 0.75,
      swayAmp: 0.18,
      bioluminescence: 0.86,
      iridescence: 0.85,
      baseColorHex: '#0f172a',
      discColorHex: '#38bdf8',
      tipColorHex: '#a7f3d0',
    },
  ];

  for (let i = 0; i < presets.length; i++) {
    const p = presets[i];
    const jitter = 0.84 + seededRand(i * 19.3 + 7) * 0.34;
    catalog.push({
      ...p,
      id: `anemone_${p.morphology}_${i + 1}`,
      // Increase the entire animal coherently: column, oral disc, tentacles and hit envelope.
      sizeScale: jitter * relativeScale,
    });
  }

  return catalog;
}

/**
 * Parametric radial-lathe geometry for the pedal column, subterranean anchor foot,
 * ruffled oral disc skirt, and central mouth cavity.
 * Cerianthid tube extends to y = -1.80; its pedal flange remains buried below the substrate.
 */
export function createAnemoneColumnGeometry(): THREE.BufferGeometry {
  const radialSegs = 40;
  // (r, y) profile points from buried pedal anchor foot -> stalk -> oral skirt -> central mouth
  const profile: Array<[number, number]> = [
    // A long, narrow parchment tube continues down into the sediment.
    // The tube is deliberately slender; the pedal flange begins only at its
    // buried terminus instead of making the organism look like a short stump.
    [0.17, -1.80],
    [0.18, -1.65],
    [0.18, -1.30],
    [0.17, -0.90],
    [0.17, -0.50],
    [0.18, -0.24],
    [0.28, -0.24],
    [0.52, -0.235],
    [0.70, -0.22],
    [0.82, -0.19],
    [0.84, -0.15],
    [0.78, -0.11],
    [0.68, -0.08],
    [0.56, 0.02],
    [0.48, 0.24],
    [0.44, 0.48],
    [0.48, 0.72],
    [0.62, 0.90],
    [0.84, 0.98],
    // Distinct, flattened oral disc: a softly raised marginal lip,
    // shallow upper surface, and a recessed central mouth.
    [1.00, 1.00],
    [1.06, 1.015],
    [1.04, 0.985],
    [0.96, 0.965],
    [0.82, 0.955],
    [0.66, 0.955],
    [0.52, 0.965],
    [0.44, 0.985],
    [0.36, 0.975],
    [0.30, 0.93],
    [0.22, 0.88],
    [0.12, 0.84],
    [0.02, 0.82],
  ];

  const profileCount = profile.length;
  const cols = radialSegs + 1;
  const vertCount = profileCount * cols;
  // A separate radial fan closes the oral centre as a recessed mouth surface.
  const capVertexCount = radialSegs + 2; // centre + duplicated circular rim
  const totalVertexCount = vertCount + capVertexCount;

  const positions = new Float32Array(totalVertexCount * 3);
  const normals = new Float32Array(totalVertexCount * 3);
  const uvs = new Float32Array(totalVertexCount * 2);
  const profileAttrs = new Float32Array(totalVertexCount * 2); // (angleNorm, profileT)

  for (let j = 0; j < profileCount; j++) {
    const t = j / (profileCount - 1);
    const [r, y] = profile[j];
    const [rPrev, yPrev] = profile[Math.max(0, j - 1)];
    const [rNext, yNext] = profile[Math.min(profileCount - 1, j + 1)];
    const dr = rNext - rPrev;
    const dy = yNext - yPrev;
    const len = Math.hypot(dr, dy) || 1;
    // Outward 2D normal in (r, y) plane: rotate tangent (dr, dy) outward -> (dy, -dr)
    const nr = dy / len;
    const ny = -dr / len;

    for (let i = 0; i <= radialSegs; i++) {
      const u = i / radialSegs;
      const theta = u * Math.PI * 2;
      const cosT = Math.cos(theta);
      const sinT = Math.sin(theta);

      const idx = j * cols + i;
      positions[idx * 3 + 0] = r * cosT;
      positions[idx * 3 + 1] = y;
      positions[idx * 3 + 2] = r * sinT;

      normals[idx * 3 + 0] = nr * cosT;
      normals[idx * 3 + 1] = ny;
      normals[idx * 3 + 2] = nr * sinT;

      uvs[idx * 2 + 0] = u;
      uvs[idx * 2 + 1] = t;

      profileAttrs[idx * 2 + 0] = u;
      profileAttrs[idx * 2 + 1] = t;
    }
  }

  // Close the oral disc with a shallow, recessed central mouth. The previous
  // lathe ended at a 0.02-radius ring, leaving an actual hole in the top mesh.
  const capCenterIndex = vertCount;
  const capRingStart = capCenterIndex + 1;
  positions[capCenterIndex * 3] = 0;
  positions[capCenterIndex * 3 + 1] = 0.80;
  positions[capCenterIndex * 3 + 2] = 0;
  normals[capCenterIndex * 3 + 1] = 1;
  uvs[capCenterIndex * 2] = 0.5;
  uvs[capCenterIndex * 2 + 1] = 0.5;
  profileAttrs[capCenterIndex * 2] = 0;
  profileAttrs[capCenterIndex * 2 + 1] = 1;
  for (let i = 0; i <= radialSegs; i++) {
    const u = i / radialSegs;
    const theta = u * Math.PI * 2;
    const idx = capRingStart + i;
    // Match the final lathe ring exactly; a larger radius leaves an annular
    // hole between the lathe surface and the mouth fan.
    const radius = 0.02;
    positions[idx * 3] = Math.cos(theta) * radius;
    positions[idx * 3 + 1] = 0.82;
    positions[idx * 3 + 2] = Math.sin(theta) * radius;
    normals[idx * 3 + 1] = 1;
    uvs[idx * 2] = 0.5 + Math.cos(theta) * 0.5;
    uvs[idx * 2 + 1] = 0.5 + Math.sin(theta) * 0.5;
    profileAttrs[idx * 2] = u;
    profileAttrs[idx * 2 + 1] = 1;
  }

  const indices: number[] = [];
  for (let j = 0; j < profileCount - 1; j++) {
    for (let i = 0; i < radialSegs; i++) {
      const a = j * cols + i;
      const b = a + 1;
      const c = (j + 1) * cols + i;
      const d = c + 1;
      // The profile advances from the buried foot toward the oral disc while
      // theta advances counter-clockwise. Reverse the old order: it produced
      // inward geometric normals and FrontSide rendering culled the exterior.
      indices.push(a, d, b);
      indices.push(a, c, d);
    }
  }
  // Counter-clockwise in XZ yields an upward-facing fan under the chosen
  // right-handed coordinate convention.
  for (let i = 0; i < radialSegs; i++) {
    indices.push(capCenterIndex, capRingStart + i + 1, capRingStart + i);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setAttribute('aProfile', new THREE.BufferAttribute(profileAttrs, 2));
  geo.setIndex(indices);
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Parametric closed-tip tentacle tube with a -0.08 buried root base and rounded tip dome.
 * Morphed in vertex shader into bubble-tips, finger crowns, cerianthid filaments, beaded carpet papillae,
 * helical corkscrew spirals, and terminal glowing pom-pom orbs.
 */
export function createAnemoneTentacleGeometry(): THREE.BufferGeometry {
  const radialSegs = 10;
  // y levels from buried root (-0.08) up to rounded dome tip (1.0)
  const rings: Array<[number, number]> = [
    [-0.08, 1.05],
    [0.0, 1.0],
    [0.08, 0.98],
    [0.18, 0.96],
    [0.28, 0.94],
    [0.38, 0.92],
    [0.48, 0.90],
    [0.58, 0.88],
    [0.68, 0.86],
    [0.76, 0.84],
    [0.84, 0.80],
    [0.91, 0.72],
    [0.96, 0.52],
    [0.99, 0.25],
    [1.0, 0.0],
  ];

  const ringCount = rings.length;
  const cols = radialSegs + 1;
  const vertCount = ringCount * cols;

  const positions = new Float32Array(vertCount * 3);
  const normals = new Float32Array(vertCount * 3);
  const uvs = new Float32Array(vertCount * 2);

  for (let j = 0; j < ringCount; j++) {
    const [y, r] = rings[j];
    const [yPrev, rPrev] = rings[Math.max(0, j - 1)];
    const [yNext, rNext] = rings[Math.min(ringCount - 1, j + 1)];
    const dr = rNext - rPrev;
    const dy = yNext - yPrev;
    const len = Math.hypot(dr, dy) || 1;
    const nr = dy / len;
    const ny = -dr / len;

    for (let i = 0; i <= radialSegs; i++) {
      const u = i / radialSegs;
      const theta = u * Math.PI * 2;
      const cosT = Math.cos(theta);
      const sinT = Math.sin(theta);

      const idx = j * cols + i;
      positions[idx * 3 + 0] = r * cosT;
      positions[idx * 3 + 1] = y;
      positions[idx * 3 + 2] = r * sinT;

      normals[idx * 3 + 0] = nr * cosT;
      normals[idx * 3 + 1] = ny;
      normals[idx * 3 + 2] = nr * sinT;

      uvs[idx * 2 + 0] = u;
      // Monotonic profile coordinate; clamping the buried root to zero collapsed
      // two distinct rings onto the same UV row and defeated topology diagnostics.
      uvs[idx * 2 + 1] = j / (ringCount - 1);
    }
  }

  const indices: number[] = [];
  for (let j = 0; j < ringCount - 1; j++) {
    for (let i = 0; i < radialSegs; i++) {
      const a = j * cols + i;
      const b = a + 1;
      const c = (j + 1) * cols + i;
      const d = c + 1;
      // The profile advances from the buried foot toward the oral disc while
      // theta advances counter-clockwise. Reverse the old order: it produced
      // inward geometric normals and FrontSide rendering culled the exterior.
      indices.push(a, d, b);
      indices.push(a, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

export class AnemoneEcosystem {
  public readonly group: THREE.Group = new THREE.Group();
  public readonly individuals: AnemoneIndividualState[] = [];
  public readonly columnMesh: THREE.InstancedMesh;
  public readonly tentacleMesh: THREE.InstancedMesh;
  public readonly columnMaterial: THREE.ShaderMaterial;
  public readonly tentacleMaterial: THREE.ShaderMaterial;

  private readonly columnGeo: THREE.BufferGeometry;
  private readonly tentacleGeo: THREE.BufferGeometry;
  private readonly tentacleAttachments: TentacleAttachment[] = [];

  // Per-column instanced attributes
  private readonly attrColMorph: THREE.InstancedBufferAttribute;
  private readonly attrColState: THREE.InstancedBufferAttribute;
  private readonly attrColBaseCol: THREE.InstancedBufferAttribute;
  private readonly attrColDiscCol: THREE.InstancedBufferAttribute;
  private readonly attrColTipCol: THREE.InstancedBufferAttribute;

  // Per-tentacle instanced attributes
  private readonly attrTentShape: THREE.InstancedBufferAttribute;
  private readonly attrTentMorph: THREE.InstancedBufferAttribute;
  private readonly attrTentMotion: THREE.InstancedBufferAttribute;
  private readonly attrTentStyle: THREE.InstancedBufferAttribute;
  private readonly attrTentBaseCol: THREE.InstancedBufferAttribute;
  private readonly attrTentTipCol: THREE.InstancedBufferAttribute;

  // Pre-allocated scratch helpers (zero GC inside render loop)
  private readonly tmpAnchor = { x: 0, y: 0, z: 0 };
  private readonly tmpNormal = new THREE.Vector3(0, 1, 0);
  private readonly tmpUp = new THREE.Vector3(0, 1, 0);
  private readonly tmpAlignQuat = new THREE.Quaternion();
  private readonly tmpParentPos = new THREE.Vector3();
  private readonly tmpLocalOffset = new THREE.Vector3();
  private readonly tmpWorldQuat = new THREE.Quaternion();
  private readonly tmpScale = new THREE.Vector3(1, 1, 1);
  private readonly tmpMatrix = new THREE.Matrix4();
  private readonly tmpColorA = new THREE.Color();
  private readonly tmpColorB = new THREE.Color();
  private readonly tmpColorC = new THREE.Color();

  // Performance caches to skip redundant benthic queries and matrix transforms when steady
  private lastAnchorW: number = -999999;
  private anchorsInitialized: boolean = false;
  private matrixFrameCounter: number = 0;

  constructor(parentGroup: THREE.Group) {
    this.group.name = 'anemone_phenotype_ecosystem';
    const catalog = buildAnemonePhenotypeCatalog();
    const colCount = catalog.length;

    // Count total tentacles across all phenotypes
    let totalTentacles = 0;
    for (let i = 0; i < colCount; i++) {
      totalTentacles += catalog[i].tentacleCount;
    }

    this.columnGeo = createAnemoneColumnGeometry();
    this.tentacleGeo = createAnemoneTentacleGeometry();

    // Allocate column instance attributes
    const colMorphArr = new Float32Array(colCount * 4);
    const colStateArr = new Float32Array(colCount * 4);
    const colBaseArr = new Float32Array(colCount * 3);
    const colDiscArr = new Float32Array(colCount * 3);
    const colTipArr = new Float32Array(colCount * 3);

    this.attrColMorph = new THREE.InstancedBufferAttribute(colMorphArr, 4);
    this.attrColState = new THREE.InstancedBufferAttribute(colStateArr, 4);
    this.attrColBaseCol = new THREE.InstancedBufferAttribute(colBaseArr, 3);
    this.attrColDiscCol = new THREE.InstancedBufferAttribute(colDiscArr, 3);
    this.attrColTipCol = new THREE.InstancedBufferAttribute(colTipArr, 3);

    this.columnGeo.setAttribute('aColMorph', this.attrColMorph);
    this.columnGeo.setAttribute('aColState', this.attrColState);
    this.columnGeo.setAttribute('aColBaseCol', this.attrColBaseCol);
    this.columnGeo.setAttribute('aColDiscCol', this.attrColDiscCol);
    this.columnGeo.setAttribute('aColTipCol', this.attrColTipCol);

    // Allocate tentacle instance attributes
    const tentShapeArr = new Float32Array(totalTentacles * 4);
    const tentMorphArr = new Float32Array(totalTentacles * 4);
    const tentMotionArr = new Float32Array(totalTentacles * 4);
    const tentStyleArr = new Float32Array(totalTentacles * 4);
    const tentBaseArr = new Float32Array(totalTentacles * 3);
    const tentTipArr = new Float32Array(totalTentacles * 3);

    this.attrTentShape = new THREE.InstancedBufferAttribute(tentShapeArr, 4);
    this.attrTentMorph = new THREE.InstancedBufferAttribute(tentMorphArr, 4);
    this.attrTentMotion = new THREE.InstancedBufferAttribute(tentMotionArr, 4);
    this.attrTentStyle = new THREE.InstancedBufferAttribute(tentStyleArr, 4);
    this.attrTentBaseCol = new THREE.InstancedBufferAttribute(tentBaseArr, 3);
    this.attrTentTipCol = new THREE.InstancedBufferAttribute(tentTipArr, 3);

    this.tentacleGeo.setAttribute('aTentShape', this.attrTentShape);
    this.tentacleGeo.setAttribute('aTentMorph', this.attrTentMorph);
    this.tentacleGeo.setAttribute('aTentMotion', this.attrTentMotion);
    this.tentacleGeo.setAttribute('aTentStyle', this.attrTentStyle);
    this.tentacleGeo.setAttribute('aTentBaseCol', this.attrTentBaseCol);
    this.tentacleGeo.setAttribute('aTentTipCol', this.attrTentTipCol);

    this.columnMaterial = this.createColumnMaterial();
    this.tentacleMaterial = this.createTentacleMaterial();

    this.columnMesh = new THREE.InstancedMesh(this.columnGeo, this.columnMaterial, colCount);
    this.columnMesh.name = 'anemone_columns';
    this.columnMesh.frustumCulled = false;

    this.tentacleMesh = new THREE.InstancedMesh(this.tentacleGeo, this.tentacleMaterial, totalTentacles);
    this.tentacleMesh.name = 'anemone_tentacles';
    this.tentacleMesh.frustumCulled = false;

    // Populate individual genotypes and tentacle attachments
    let tIdx = 0;
    const goldenAngle = 2.399963229728653;

    for (let i = 0; i < colCount; i++) {
      const spec = catalog[i];
      const phase = seededRand(i * 13.7 + 1.0) * Math.PI * 2;
      const patternSeed = seededRand(i * 29.1 + 3.0);

      const startIdx = tIdx;
      const s = spec.sizeScale;
      const colH = spec.columnHeight * s;
      const discR = spec.discRadius * s;
      const speciesMode = SPECIES_COLUMN_MODE[spec.morphology];

      this.individuals.push({
        spec,
        worldX: spec.anchorX,
        worldY: -6.6,
        worldZ: spec.anchorZ,
        targetWorldX: spec.anchorX,
        targetWorldY: -6.6,
        targetWorldZ: spec.anchorZ,
        normalX: 0,
        normalY: 1,
        normalZ: 0,
        alignQuat: new THREE.Quaternion(),
        targetAlignQuat: new THREE.Quaternion(),
        retract: 0,
        expansion: 1.0,
        phase,
        tentacleStartIdx: startIdx,
        tentacleCount: spec.tentacleCount,
      });

      colMorphArr[i * 4 + 0] = colH;
      colMorphArr[i * 4 + 1] = discR;
      colMorphArr[i * 4 + 2] = spec.ruffleAmp;
      colMorphArr[i * 4 + 3] = speciesMode;

      colStateArr[i * 4 + 0] = 0.0;
      colStateArr[i * 4 + 1] = 1.0;
      colStateArr[i * 4 + 2] = phase;
      colStateArr[i * 4 + 3] = patternSeed;

      this.tmpColorA.set(spec.baseColorHex);
      this.tmpColorB.set(spec.discColorHex);
      this.tmpColorC.set(spec.tipColorHex);

      // Subtle per-individual hue & lightness variation so every individual has distinct pigmentation
      const hueJitter = (seededRand(i * 41.3) - 0.5) * 0.05;
      const lightJitter = (seededRand(i * 53.7) - 0.5) * 0.08;
      this.tmpColorB.offsetHSL(hueJitter, 0.02, lightJitter);
      this.tmpColorC.offsetHSL(hueJitter * 0.6, 0.0, lightJitter * 0.5);

      colBaseArr[i * 3 + 0] = this.tmpColorA.r;
      colBaseArr[i * 3 + 1] = this.tmpColorA.g;
      colBaseArr[i * 3 + 2] = this.tmpColorA.b;

      colDiscArr[i * 3 + 0] = this.tmpColorB.r;
      colDiscArr[i * 3 + 1] = this.tmpColorB.g;
      colDiscArr[i * 3 + 2] = this.tmpColorB.b;

      colTipArr[i * 3 + 0] = this.tmpColorC.r;
      colTipArr[i * 3 + 1] = this.tmpColorC.g;
      colTipArr[i * 3 + 2] = this.tmpColorC.b;

      // Distribute tentacles naturally on the oral disc according to species morphology
      for (let k = 0; k < spec.tentacleCount; k++) {
        const frac = k / Math.max(1, spec.tentacleCount - 1);
        let angle = k * goldenAngle + seededRand(tIdx * 7.1) * 0.35;
        let isInnerWhorl = false;
        let radialNorm = 0.55;
        let tiltOut = 0.25;
        let lenFactor = 0.85 + seededRand(tIdx * 11.3) * 0.32;
        let radFactor = 0.88 + seededRand(tIdx * 17.9) * 0.24;

        if (spec.morphology === 'cerianthid_tube') {
          // Build each whorl as its own evenly sampled radial population. Splitting
          // one golden-angle sequence leaves the smaller inner whorl unevenly phased.
          const outerWhorlCount = Math.ceil(spec.tentacleCount * 0.62);
          const innerWhorlCount = spec.tentacleCount - outerWhorlCount;
          isInnerWhorl = k >= outerWhorlCount;
          const whorlIndex = isInnerWhorl ? k - outerWhorlCount : k;
          const whorlCount = isInnerWhorl ? innerWhorlCount : outerWhorlCount;
          const whorlPhase = isInnerWhorl ? Math.PI / Math.max(1, innerWhorlCount) : 0.0;
          angle = (whorlIndex / Math.max(1, whorlCount)) * Math.PI * 2
            + whorlPhase + (seededRand(tIdx * 7.1) - 0.5) * 0.16;
          if (isInnerWhorl) {
            radialNorm = 0.28 + seededRand(tIdx * 5.3) * 0.16;
            tiltOut = 0.12 + seededRand(tIdx * 9.7) * 0.12;
            lenFactor = 0.46 + seededRand(tIdx * 13.1) * 0.12;
            radFactor = 0.82;
          } else {
            radialNorm = 0.78 + seededRand(tIdx * 5.3) * 0.16;
            tiltOut = 1.00 + seededRand(tIdx * 9.7) * 0.24;
            lenFactor = 0.92 + seededRand(tIdx * 13.1) * 0.24;
          }
        } else if (spec.morphology === 'carpet_skirt') {
          // Dense phyllotactic coverage across the undulating velvet disc surface
          radialNorm = 0.18 + Math.sqrt(frac) * 0.78;
          tiltOut = radialNorm * 0.28;
          lenFactor = 0.78 + seededRand(tIdx * 13.1) * 0.44;
        } else if (spec.morphology === 'abyssal_pompom') {
          radialNorm = 0.48 + frac * 0.44;
          tiltOut = 0.34 + radialNorm * 0.35;
        } else {
          // Bubble-tip, Crown, Corkscrew: ring-arranged from mid-disc to outer margin
          radialNorm = 0.32 + Math.sqrt(frac) * 0.60;
          tiltOut = 0.15 + radialNorm * 0.42;
        }

        const rLocal = radialNorm * discR * 0.92;
        const lx = Math.cos(angle) * rLocal;
        const lz = Math.sin(angle) * rLocal;
        // Match the oral disc profile height (~0.95 * colH) + ruffle contour for carpet
        let ly = colH * 0.93;
        if (spec.morphology === 'carpet_skirt') {
          ly += Math.sin(angle * 7.0 + phase) * spec.ruffleAmp * discR * 0.35 * radialNorm;
        }

        const localQuat = new THREE.Quaternion();
        // Local +X points radially outward from oral center, local +Y tilts outward
        const yawQuat = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -angle);
        const tiltQuat = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), -tiltOut);
        localQuat.multiplyQuaternions(yawQuat, tiltQuat);

        this.tentacleAttachments.push({
          anemoneIndex: i,
          localOffset: new THREE.Vector3(lx, ly, lz),
          localQuat,
          radialAngle: angle,
          isInnerWhorl,
        });

        const tLen = spec.tentacleLength * s * lenFactor;
        const tRad = spec.tentacleRadius * s * radFactor;

        tentShapeArr[tIdx * 4 + 0] = tLen;
        tentShapeArr[tIdx * 4 + 1] = tRad;
        tentShapeArr[tIdx * 4 + 2] = isInnerWhorl ? 0.0 : spec.bulbCenter;
        tentShapeArr[tIdx * 4 + 3] = isInnerWhorl ? 0.0 : spec.bulbStrength;

        tentMorphArr[tIdx * 4 + 0] = spec.taperPower;
        tentMorphArr[tIdx * 4 + 1] = spec.beadAmp;
        tentMorphArr[tIdx * 4 + 2] = spec.beadFreq;
        tentMorphArr[tIdx * 4 + 3] = spec.spiralTurns;

        tentMotionArr[tIdx * 4 + 0] = isInnerWhorl ? 0.22 : spec.archOutward * (0.65 + radialNorm * 0.45);
        tentMotionArr[tIdx * 4 + 1] = spec.swayAmp * (isInnerWhorl ? 0.45 : 0.8 + seededRand(tIdx * 3.7) * 0.4);
        tentMotionArr[tIdx * 4 + 2] = phase + angle * 1.2 + seededRand(tIdx * 23.1) * 2.5;
        tentMotionArr[tIdx * 4 + 3] = 0.0;

        tentStyleArr[tIdx * 4 + 0] = PATTERN_MODE_INDEX[spec.patternMode];
        tentStyleArr[tIdx * 4 + 1] = spec.bioluminescence;
        tentStyleArr[tIdx * 4 + 2] = spec.iridescence;
        tentStyleArr[tIdx * 4 + 3] = 1.0;

        if (isInnerWhorl && spec.innerWhorlColorHex) {
          this.tmpColorA.set(spec.innerWhorlColorHex);
          tentBaseArr[tIdx * 3 + 0] = this.tmpColorB.r * 0.65;
          tentBaseArr[tIdx * 3 + 1] = this.tmpColorB.g * 0.65;
          tentBaseArr[tIdx * 3 + 2] = this.tmpColorB.b * 0.65;

          tentTipArr[tIdx * 3 + 0] = this.tmpColorA.r;
          tentTipArr[tIdx * 3 + 1] = this.tmpColorA.g;
          tentTipArr[tIdx * 3 + 2] = this.tmpColorA.b;
        } else {
          tentBaseArr[tIdx * 3 + 0] = this.tmpColorB.r;
          tentBaseArr[tIdx * 3 + 1] = this.tmpColorB.g;
          tentBaseArr[tIdx * 3 + 2] = this.tmpColorB.b;

          tentTipArr[tIdx * 3 + 0] = this.tmpColorC.r;
          tentTipArr[tIdx * 3 + 1] = this.tmpColorC.g;
          tentTipArr[tIdx * 3 + 2] = this.tmpColorC.b;
        }

        tIdx++;
      }
    }

    this.attrColMorph.needsUpdate = true;
    this.attrColState.needsUpdate = true;
    this.attrColBaseCol.needsUpdate = true;
    this.attrColDiscCol.needsUpdate = true;
    this.attrColTipCol.needsUpdate = true;

    this.attrTentShape.needsUpdate = true;
    this.attrTentMorph.needsUpdate = true;
    this.attrTentMotion.needsUpdate = true;
    this.attrTentStyle.needsUpdate = true;
    this.attrTentBaseCol.needsUpdate = true;
    this.attrTentTipCol.needsUpdate = true;

    this.group.add(this.columnMesh);
    this.group.add(this.tentacleMesh);
    parentGroup.add(this.group);

    // Initialize matrices immediately so bounding boxes/renders are valid even before first frame
    this.syncInstanceTransforms(0);
  }

  private createColumnMaterial(): THREE.ShaderMaterial {
    return new THREE.ShaderMaterial({
      side: THREE.DoubleSide,
      uniforms: {
        uTime: { value: 0 },
        uNightGlow: { value: 0.2 },
        uCausticStrength: { value: 0.85 },
        uLightDir: { value: new THREE.Vector3(0.25, 0.94, 0.22).normalize() },
      },
      vertexShader: `
        attribute vec2 aProfile;
        attribute vec4 aColMorph;    // x: colHeight, y: discRadius, z: ruffleAmp, w: speciesMode
        attribute vec4 aColState;    // x: retract, y: expansion, z: phase, w: patternSeed
        attribute vec3 aColBaseCol;
        attribute vec3 aColDiscCol;
        attribute vec3 aColTipCol;

        uniform float uTime;

        varying vec3 vNormalWorld;
        varying vec3 vWorldPos;
        varying vec2 vProfile;
        varying vec3 vBaseCol;
        varying vec3 vDiscCol;
        varying vec3 vTipCol;
        varying vec4 vColState;
        varying float vSpeciesMode;

        void main() {
          vProfile = aProfile;
          vBaseCol = aColBaseCol;
          vDiscCol = aColDiscCol;
          vTipCol = aColTipCol;
          vColState = aColState;
          vSpeciesMode = aColMorph.w;

          float colH = aColMorph.x;
          float discR = aColMorph.y;
          float ruffle = aColMorph.z;
          float speciesMode = aColMorph.w;

          float retract = aColState.x;
          float expansion = aColState.y;
          float phase = aColState.z;

          float angle = aProfile.x * 6.2831853;
          float t = aProfile.y;

          // Keep subsurface anchor foot (t <= 0.14) permanently buried below y = 0
          float isAbove = smoothstep(0.12, 0.20, t);
          float isOral = smoothstep(0.55, 0.80, t);
          float isTube = step(0.5, speciesMode) * step(speciesMode, 1.5);
          float isCarpet = step(1.5, speciesMode) * step(speciesMode, 2.5);
          float isChalice = step(2.5, speciesMode);

          vec3 pos = position;
          float rCurr = length(pos.xz);

          // Tube mode keeps cylindrical radius uniform from base to collar
          float tubeRadius = mix(0.42, 0.58, isOral);
          float targetR = mix(rCurr, tubeRadius, isTube * isAbove * (1.0 - smoothstep(0.82, 0.98, t)));

          // Chalice mode flares gracefully upward
          targetR = mix(targetR, rCurr * (0.65 + 0.52 * isOral), isChalice * isAbove);

          // Skirt ruffle & breathing pulse
          float breath = 1.0 + sin(uTime * 1.35 + phase) * 0.032 * (1.0 - retract * 0.6);
          float radialScale = discR * mix(0.88, 1.0, expansion) * mix(1.0, 0.66, retract * (1.0 - isTube) * 0.55) * breath;
          radialScale = mix(max(0.32, discR * 0.85), radialScale, isAbove);

          float heightScale = colH * mix(0.62, 1.0, expansion) * mix(1.0, 0.68, retract * (1.0 - isTube) * 0.45);

          vec3 morphed = vec3(
            (rCurr > 0.0001 ? (pos.x / rCurr) * targetR : 0.0) * radialScale,
            pos.y < 0.0 ? pos.y : pos.y * heightScale,
            (rCurr > 0.0001 ? (pos.z / rCurr) * targetR : 0.0) * radialScale
          );

          // Oral disc skirt undulation (7 lobes for carpet, subtle 5-lobe wave for reef anemones)
          float lobeFreq = mix(5.0, 7.0, isCarpet);
          float lobeWave = sin(angle * lobeFreq + phase) * cos(angle * 3.0 - phase * 0.7);
          float skirtY = lobeWave * ruffle * discR * 0.45 * isOral * (1.0 - isTube);
          morphed.y += skirtY;

          // Subtle vertical muscular ribbing along stalk
          float rib = sin(angle * 16.0) * 0.03 * isAbove * (1.0 - isOral) * (1.0 - isTube);
          morphed.xz *= (1.0 + rib);

          vec4 worldPos = modelMatrix * instanceMatrix * vec4(morphed, 1.0);
          vWorldPos = worldPos.xyz;

          vec3 n = normal;
          // The tube shader replaces the lathe profile with a constant-radius
          // cylinder, so its correct wall normal is radial rather than the
          // generic profile normal inherited from the undeformed mesh.
          vec3 tubeWallNormal = vec3(cos(angle), 0.0, sin(angle));
          n = normalize(mix(n, tubeWallNormal, isTube * isAbove * (1.0 - isOral)));
          n.y += lobeWave * ruffle * 0.35 * isOral;
          vNormalWorld = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * normalize(n));

          gl_Position = projectionMatrix * viewMatrix * worldPos;
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform float uNightGlow;
        uniform float uCausticStrength;
        uniform vec3 uLightDir;

        varying vec3 vNormalWorld;
        varying vec3 vWorldPos;
        varying vec2 vProfile;
        varying vec3 vBaseCol;
        varying vec3 vDiscCol;
        varying vec3 vTipCol;
        varying vec4 vColState;
        varying float vSpeciesMode;

        ${GLSL_PERTURB_NORMAL}
        ${GLSL_CEL_SHADING}

        void main() {
          float angle = vProfile.x * 6.2831853;
          float t = vProfile.y;
          float seed = vColState.w;
          float isTube = step(0.5, vSpeciesMode) * step(vSpeciesMode, 1.5);
          float isCarpet = step(1.5, vSpeciesMode) * step(vSpeciesMode, 2.5);

          // Pedal -> Disc -> Mouth color gradient
          vec3 col = mix(vBaseCol, vDiscCol, smoothstep(0.18, 0.68, t));
          float mouthMask = smoothstep(0.84, 0.98, t);
          vec3 mouthCol = mix(vTipCol, vBaseCol * 0.35, 0.45);
          col = mix(col, mouthCol, mouthMask * (1.0 - isTube * 0.7));

          // Parchment ring striations for Cerianthid tube vs fleshy radial stripes on oral disc
          float tubeRings = 0.85 + 0.15 * sin(t * 42.0 + seed * 12.0);
          float discStripes = 0.86 + 0.14 * sin(angle * 18.0 + sin(t * 10.0) * 1.5);
          float mottle = 0.88 + 0.22 * sin(angle * 9.0 + seed * 20.0) * cos(t * 22.0);

          col *= mix(discStripes, tubeRings, isTube);
          col = mix(col, col * mottle, isCarpet * 0.8);

          // Darkened oral throat inside tube anemone
          col = mix(col, vec3(0.05, 0.04, 0.06), mouthMask * isTube * 0.85);

          // Fleshy mesentery pleat, verrucae papillae & tube-ring bump mapping
          float mesenteryPleats = sin(angle * 16.0) * (1.0 - smoothstep(0.55, 0.82, t)) * (1.0 - isTube);
          float colBumpH = mix(discStripes * 0.5 + mesenteryPleats * 0.4, tubeRings, isTube) + mottle * isCarpet * 0.45;
          vec3 N = chronosPerturbNormal(vWorldPos, normalize(vNormalWorld), colBumpH, 0.036);
          // The column is intentionally two-sided: flip the lighting normal
          // when viewing the reverse side rather than allowing a dark void.
          if (!gl_FrontFacing) N = -N;
          vec3 V = normalize(cameraPosition - vWorldPos);
          float NdotL = dot(N, uLightDir);
          float wrapDiff = max(0.0, (NdotL + 0.45) / 1.45);
          float colCel = mix(wrapDiff, celDiffuse3(wrapDiff), 0.62);
          float ndotvCol = max(0.0, dot(N, V));
          float rim = pow(1.0 - ndotvCol, 2.5);

          // Subtle dancing water caustics on top oral surfaces
          float caustic = pow(abs(sin(vWorldPos.x * 2.2 + uTime * 1.1) * cos(vWorldPos.z * 2.4 - uTime * 0.9)), 2.2);
          float topMask = smoothstep(0.2, 0.9, N.y);

          vec3 lit = col * (0.34 + 0.74 * colCel);
          lit += vec3(0.22, 0.65, 0.85) * caustic * uCausticStrength * topMask * 0.16;
          lit += mix(vDiscCol, vTipCol, 0.5) * rim * (0.16 + uNightGlow * 0.32);
          lit = applyCelContour(lit, ndotvCol, 0.28, 0.08, 0.46, vec3(0.015, 0.025, 0.045));

          gl_FragColor = vec4(lit, 1.0);
        }
      `,
    });
  }

  private createTentacleMaterial(): THREE.ShaderMaterial {
    return new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uNightGlow: { value: 0.2 },
        uCausticStrength: { value: 0.85 },
        uWaterFlow: { value: new THREE.Vector3(0.08, 0.0, 0.0) },
        uLightDir: { value: new THREE.Vector3(0.25, 0.94, 0.22).normalize() },
      },
      vertexShader: `
        attribute vec4 aTentShape;   // x: lengthScale, y: radiusScale, z: bulbCenter, w: bulbStrength
        attribute vec4 aTentMorph;   // x: taperPower, y: beadAmp, z: beadFreq, w: spiralTurns
        attribute vec4 aTentMotion;  // x: archOutward, y: swayAmp, z: phase, w: retract
        attribute vec4 aTentStyle;   // x: patternMode, y: bioluminescence, z: iridescence, w: expansion
        attribute vec3 aTentBaseCol;
        attribute vec3 aTentTipCol;

        uniform float uTime;
        uniform vec3 uWaterFlow;

        varying vec3 vNormalWorld;
        varying vec3 vWorldPos;
        varying float vH;
        varying float vBulb;
        varying vec3 vBaseCol;
        varying vec3 vTipCol;
        varying vec4 vStyle;
        varying float vPhase;

        vec3 evalCenterline(
          float h,
          float effLen,
          float archOut,
          float swayAmp,
          float phase,
          float retract,
          float spiralTurns,
          vec3 localFlow
        ) {
          // Outward arc flips subtly inward when startled/retracting
          float outwardSign = mix(archOut, -0.32, retract * 0.85);
          float xBend = outwardSign * pow(h, 1.55) * effLen * 0.52;

          // Helical corkscrew spiral (for Curly-Cue phenotypes)
          float hasSpiral = step(0.1, spiralTurns);
          float spAngle = h * spiralTurns * 6.2831853 + phase * 0.35;
          float spRad = hasSpiral * 0.082 * sin(min(h * 2.4, 3.14159)) * effLen * (1.0 - retract * 0.65);

          // Traveling hydrodynamic wave
          float waveScale = swayAmp * h * h * (1.0 - retract * 0.72);
          float wX = sin(uTime * 1.85 + phase - h * 3.8) * waveScale;
          float wZ = cos(uTime * 1.48 + phase * 1.25 - h * 3.2) * waveScale * 0.85;

          // Fluid current drift
          vec3 flowPush = localFlow * (h * h * effLen * 0.95 * (1.0 - retract * 0.7));

          return vec3(
            xBend + cos(spAngle) * spRad + wX + flowPush.x,
            h * effLen * (1.0 - 0.14 * abs(outwardSign) * h),
            sin(spAngle) * spRad + wZ + flowPush.z
          );
        }

        void main() {
          float h = clamp(position.y, 0.0, 1.0);
          vH = h;
          vBaseCol = aTentBaseCol;
          vTipCol = aTentTipCol;
          vStyle = aTentStyle;
          vPhase = aTentMotion.z;

          float expansion = aTentStyle.w;
          float retract = aTentMotion.w;
          float effLen = aTentShape.x * mix(0.38, 1.0, expansion) * (1.0 - retract * 0.68);
          float effRad = aTentShape.y * mix(0.75, 1.0, expansion) * (1.0 - retract * 0.18);

          // Sub-apical bubble-tip vesicle or terminal pom-pom orb
          float isTerminalOrb = step(0.82, aTentShape.z);
          float bulbWidth = mix(0.11, 0.085, isTerminalOrb);
          float dBulb = (h - aTentShape.z) / bulbWidth;
          float bulbMask = step(0.05, aTentShape.w) * exp(-dBulb * dBulb);
          vBulb = bulbMask * clamp(aTentShape.w * 0.65, 0.0, 1.2);

          // Taper + bubble swelling + beaded verrucae rings
          float taper = mix(1.0, 0.16, pow(h, max(0.15, aTentMorph.x)));
          float bead = 1.0 + aTentMorph.y * sin(h * aTentMorph.z * 6.2831853);
          float rProf = (taper + bulbMask * aTentShape.w) * bead;

          // Approximate water flow vector into instance local XZ
          vec3 localFlow = vec3(
            dot(uWaterFlow, vec3(instanceMatrix[0].xyz)),
            0.0,
            dot(uWaterFlow, vec3(instanceMatrix[2].xyz))
          );

          vec3 morphedLocal;
          vec3 morphedNorm;

          if (position.y < 0.0) {
            // Keep buried root stub solidly seated inside the oral disc
            morphedLocal = vec3(position.x * effRad, position.y * 0.65, position.z * effRad);
            morphedNorm = normal;
          } else {
            float eps = 0.02;
            vec3 c0 = evalCenterline(
              h,
              effLen,
              aTentMotion.x,
              aTentMotion.y,
              aTentMotion.z,
              retract,
              aTentMorph.w,
              localFlow
            );
            vec3 c1 = evalCenterline(
              min(1.02, h + eps),
              effLen,
              aTentMotion.x,
              aTentMotion.y,
              aTentMotion.z,
              retract,
              aTentMorph.w,
              localFlow
            );

            vec3 dTan = c1 - c0;
            vec3 T = dot(dTan, dTan) > 1e-8 ? normalize(dTan) : vec3(0.0, 1.0, 0.0);
            vec3 refUp = abs(T.z) < 0.92 ? vec3(0.0, 0.0, 1.0) : vec3(1.0, 0.0, 0.0);
            vec3 rawBinorm = cross(T, refUp);
            vec3 binorm = dot(rawBinorm, rawBinorm) > 1e-8 ? normalize(rawBinorm) : vec3(1.0, 0.0, 0.0);
            vec3 normAxis = cross(binorm, T);

            morphedLocal = c0 + (normAxis * position.x + binorm * position.z) * (effRad * rProf);
            vec3 rawMNorm = normAxis * normal.x + binorm * normal.z + T * normal.y;
            morphedNorm = dot(rawMNorm, rawMNorm) > 1e-8 ? normalize(rawMNorm) : vec3(0.0, 1.0, 0.0);
          }

          vec4 worldPos = modelMatrix * instanceMatrix * vec4(morphedLocal, 1.0);
          vWorldPos = worldPos.xyz;
          vec3 rawWorldNorm = mat3(modelMatrix) * mat3(instanceMatrix) * morphedNorm;
          vNormalWorld = dot(rawWorldNorm, rawWorldNorm) > 1e-8 ? normalize(rawWorldNorm) : vec3(0.0, 1.0, 0.0);

          gl_Position = projectionMatrix * viewMatrix * worldPos;
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform float uNightGlow;
        uniform float uCausticStrength;
        uniform vec3 uLightDir;

        varying vec3 vNormalWorld;
        varying vec3 vWorldPos;
        varying float vH;
        varying float vBulb;
        varying vec3 vBaseCol;
        varying vec3 vTipCol;
        varying vec4 vStyle;
        varying float vPhase;

        ${GLSL_PERTURB_NORMAL}
        ${GLSL_CEL_SHADING}

        void main() {
          float patternMode = vStyle.x;
          float biolum = vStyle.y;
          float irid = vStyle.z;

          // Multi-stop gradient from oral base -> glowing mid -> pigmented tip/bulb
          vec3 midCol = mix(vBaseCol, vTipCol, 0.45) * 1.12;
          vec3 col = mix(vBaseCol, midCol, smoothstep(0.05, 0.52, vH));
          float tipWeight = smoothstep(0.58, 0.96, vH);
          col = mix(col, vTipCol, max(tipWeight, clamp(vBulb * 0.95, 0.0, 1.0)));

          // Pattern 1: Ringed nematocyst bands (Corkscrew & banded tentacles)
          if (patternMode > 0.5 && patternMode < 1.5) {
            float ring = smoothstep(0.25, 0.78, sin(vH * 36.0 + vPhase * 0.4) * 0.5 + 0.5);
            col = mix(col * 0.78, mix(vTipCol, vec3(1.0), 0.35), ring * 0.75);
          }
          // Pattern 2: Dappled mottled speckles (Carpet papillae & emerald morphs)
          else if (patternMode > 1.5 && patternMode < 2.5) {
            float mottle = sin(vH * 22.0 + vPhase * 3.1) * cos(vPhase * 5.7 + vH * 11.0);
            col = mix(col, vTipCol * 1.15, smoothstep(0.2, 0.8, mottle) * 0.55);
          }
          // Pattern 3: Longitudinal radial veins
          else if (patternMode > 2.5 && patternMode < 3.5) {
            float stripe = sin(vPhase * 4.0 + vH * 8.0) * 0.5 + 0.5;
            col = mix(col, vTipCol, stripe * 0.35 * (1.0 - vH * 0.5));
          }

          // Nematocyst spiral rings & muscular tentacle striations bump relief
          float nemRingBump = sin(vH * 36.0 + vPhase * 0.4) * 0.5 + 0.5;
          float tentStriation = sin(vPhase * 6.0 + vH * 14.0) * 0.25;
          float tentBumpH = nemRingBump * 0.65 + tentStriation;
          vec3 N = chronosPerturbNormal(vWorldPos, normalize(vNormalWorld), tentBumpH, 0.022);
          vec3 V = normalize(cameraPosition - vWorldPos);
          float NdotL = dot(N, uLightDir);
          float wrapDiff = max(0.0, (NdotL + 0.52) / 1.52);
          float tentCel = mix(wrapDiff, celDiffuse3(wrapDiff), 0.60);
          float ndotvTent = max(0.0, dot(N, V));
          float fresnel = pow(1.0 - ndotvTent, 2.2);

          // Translucent backlighting through fleshy tentacle walls & vesicles
          float backScatter = pow(max(0.0, dot(V, -uLightDir)), 2.4) * 0.40 + 0.20;
          vec3 sssTint = mix(vBaseCol, vTipCol, 0.72) * (backScatter * (0.40 + vH * 0.50));

          // Thin-film iridescence along grazed edges (restrained for clean segmentation)
          vec3 iridHue = vec3(
            0.5 + 0.5 * sin(fresnel * 4.5 + vPhase),
            0.5 + 0.5 * sin(fresnel * 4.5 + vPhase + 2.09),
            0.5 + 0.5 * sin(fresnel * 4.5 + vPhase + 4.18)
          );

          vec3 lit = col * (0.34 + 0.74 * tentCel) + sssTint * 0.42;
          lit += mix(vTipCol, iridHue, irid * 0.55) * fresnel * (0.20 + 0.22 * irid);

          // Bioluminescent tips & bulbs pulsing softly in twilight/night biomes
          float tipGlowMask = max(smoothstep(0.68, 0.98, vH), clamp(vBulb, 0.0, 1.0));
          float pulse = 0.82 + 0.18 * sin(uTime * 2.2 + vPhase);
          lit += vTipCol * tipGlowMask * biolum * (0.24 + uNightGlow * 0.95) * pulse;
          lit = applyCelContour(lit, ndotvTent, 0.30, 0.085, 0.48, vec3(0.012, 0.024, 0.045));

          gl_FragColor = vec4(lit, 1.0);
        }
      `,
    });
  }

  /**
   * Synchronizes all anemone columns & tentacles onto live benthic terrain, brain corals, central reef mound,
   * and rocks, plus evaluates 4D Tau bloom curves, fluid current, and macro-fish/vortex startle reflexes.
   */
  public update(
    dt: number,
    elapsedTime: number,
    landscapeProjection?: LandscapeProjection,
    reefMap?: Map<string, THREE.Mesh> | Record<string, THREE.Mesh>,
    rockMap?: Map<string, THREE.Mesh> | Record<string, THREE.Mesh>,
    boidSim?: BoidSimulation4D,
    nightGlow: number = 0.2,
    waterFlow?: { x: number; y: number; z: number }
  ): void {
    const clampedDt = Math.min(0.05, Math.max(0.0, dt));

    this.columnMaterial.uniforms.uTime.value = elapsedTime;
    this.columnMaterial.uniforms.uNightGlow.value = nightGlow;
    this.tentacleMaterial.uniforms.uTime.value = elapsedTime;
    this.tentacleMaterial.uniforms.uNightGlow.value = nightGlow;

    if (waterFlow) {
      this.tentacleMaterial.uniforms.uWaterFlow.value.set(waterFlow.x, waterFlow.y, waterFlow.z);
    }

    const currentW = boidSim ? boidSim.currentTimeW : 0;
    const wSpan = boidSim ? boidSim.bounds.maxW - boidSim.bounds.minW : 100;
    const macros = boidSim?.macroBoidsCache;
    const dist = boidSim?.disturbance;
    const vortices = boidSim?.fluidVortices;

    const colStateArr = this.attrColState.array as Float32Array;
    const tentMotionArr = this.attrTentMotion.array as Float32Array;
    const tentStyleArr = this.attrTentStyle.array as Float32Array;

    const refreshAnchors =
      Boolean(landscapeProjection) &&
      (!this.anchorsInitialized || toroidalDistanceW(currentW, this.lastAnchorW, wSpan) >= 0.03);
    const snapAnchors = !this.anchorsInitialized || clampedDt === 0;
    const anchorDamp = snapAnchors ? 1.0 : 1.0 - Math.exp(-16.0 * clampedDt);

    let statesMoved = false;
    let anchorsMoved = false;

    for (let i = 0; i < this.individuals.length; i++) {
      const ind = this.individuals[i];
      const spec = ind.spec;

      // 1. Resolve live benthic anchor point & surface normal (cached across small W deltas)
      if (refreshAnchors && landscapeProjection) {
        const useReef =
          spec.substrate === 'reef_dome' || spec.substrate === 'reef_mound' ? reefMap : undefined;
        const useRock = spec.substrate === 'rock' ? rockMap : undefined;

        landscapeProjection.resolveBenthicAnchorPoint(
          spec.anchorX,
          spec.anchorZ,
          useReef,
          this.tmpAnchor,
          useRock
        );
        landscapeProjection.estimateBenthicNormal(
          spec.anchorX,
          spec.anchorZ,
          useReef,
          this.tmpNormal,
          useRock
        );

        // Blend gently toward world-up for tall columns while hugging domes for carpet/bubble-tip
        const normalBlend = spec.morphology === 'carpet_skirt' ? 0.82 : spec.morphology === 'cerianthid_tube' ? 0.25 : 0.62;
        this.tmpNormal.lerp(this.tmpUp, 1.0 - normalBlend).normalize();

        // Embed proportional to slope & disc radius so skirt edges never float on dome shoulders
        const slopeTilt = 1.0 - Math.max(0.0, this.tmpNormal.y);
        const embedDepth =
          spec.morphology === 'carpet_skirt'
            ? 0.05 + slopeTilt * spec.discRadius * 0.35
            : 0.06 + slopeTilt * spec.discRadius * 0.45;

        ind.targetWorldX = this.tmpAnchor.x;
        ind.targetWorldY = this.tmpAnchor.y - embedDepth;
        ind.targetWorldZ = this.tmpAnchor.z;
        ind.normalX = this.tmpNormal.x;
        ind.normalY = this.tmpNormal.y;
        ind.normalZ = this.tmpNormal.z;
        ind.targetAlignQuat.setFromUnitVectors(this.tmpUp, this.tmpNormal);

        if (snapAnchors) {
          ind.worldX = ind.targetWorldX;
          ind.worldY = ind.targetWorldY;
          ind.worldZ = ind.targetWorldZ;
          ind.alignQuat.copy(ind.targetAlignQuat);
          anchorsMoved = true;
        }
      }

      if (!snapAnchors) {
        const dx = ind.targetWorldX - ind.worldX;
        const dy = ind.targetWorldY - ind.worldY;
        const dz = ind.targetWorldZ - ind.worldZ;
        if (Math.abs(dx) + Math.abs(dy) + Math.abs(dz) > 1e-5) {
          ind.worldX += dx * anchorDamp;
          ind.worldY += dy * anchorDamp;
          ind.worldZ += dz * anchorDamp;
          ind.alignQuat.slerp(ind.targetAlignQuat, anchorDamp);
          anchorsMoved = true;
        }
      }

      // 2. Cyclical 4D Tau (W) phenotype bloom modulation
      const prevExp = ind.expansion;
      const prevRet = ind.retract;
      const dw = toroidalDistanceW(currentW, spec.preferredW, wSpan);
      const normW = dw / Math.max(1, spec.wBandwidth);
      const targetExpansion = Math.max(0.32, Math.exp(-normW * normW * 0.95));
      ind.expansion += (targetExpansion - ind.expansion) * Math.min(1.0, clampedDt * 2.5 + (clampedDt === 0 ? 1.0 : 0.0));

      // 3. Sensory startle reflex (Cerianthid tube & reef anemones retract when disturbed)
      let startled = false;
      if (dist) {
        const d2 = (ind.worldX - dist.x) ** 2 + (ind.worldY - dist.y) ** 2 + (ind.worldZ - dist.z) ** 2;
        if (d2 < 10.5) startled = true;
      }
      if (!startled && macros) {
        for (let m = 0; m < macros.length; m++) {
          const macro = macros[m];
          if (macro.temporalAlpha <= 0.15) continue;
          const d2 = (ind.worldX - macro.x) ** 2 + (ind.worldY - macro.y) ** 2 + (ind.worldZ - macro.z) ** 2;
          if (d2 < 8.5) {
            startled = true;
            break;
          }
        }
      }
      if (!startled && vortices) {
        for (let vp = 0; vp < vortices.length; vp++) {
          const v = vortices[vp];
          if (v.age >= v.maxAge) continue;
          const d2 = (ind.worldX - v.x) ** 2 + (ind.worldY - v.y) ** 2 + (ind.worldZ - v.z) ** 2;
          if (d2 < v.radius * v.radius * 0.7) {
            startled = true;
            break;
          }
        }
      }

      const targetRetract = startled ? (spec.morphology === 'cerianthid_tube' ? 0.92 : 0.65) : 0.0;
      const retractRate = startled ? 6.5 : 0.85;
      ind.retract += (targetRetract - ind.retract) * Math.min(1.0, clampedDt * retractRate);

      if (Math.abs(ind.expansion - prevExp) > 0.002 || Math.abs(ind.retract - prevRet) > 0.002) {
        statesMoved = true;
      }

      colStateArr[i * 4 + 0] = ind.retract;
      colStateArr[i * 4 + 1] = ind.expansion;
    }

    if (refreshAnchors) {
      this.lastAnchorW = currentW;
      this.anchorsInitialized = true;
    }

    const updateTentacles =
      (this.matrixFrameCounter++ & 1) === 0 || refreshAnchors || anchorsMoved || statesMoved || clampedDt === 0;
    this.syncInstanceTransforms(elapsedTime, refreshAnchors || anchorsMoved || clampedDt === 0, updateTentacles);

    if (statesMoved || refreshAnchors || clampedDt === 0) {
      // Sync per-tentacle live retract & expansion
      for (let t = 0; t < this.tentacleAttachments.length; t++) {
        const att = this.tentacleAttachments[t];
        const ind = this.individuals[att.anemoneIndex];
        tentMotionArr[t * 4 + 3] = ind.retract;
        tentStyleArr[t * 4 + 3] = ind.expansion;
      }
      this.attrTentMotion.needsUpdate = true;
      this.attrTentStyle.needsUpdate = true;
    }

    this.attrColState.needsUpdate = true;
  }

  private syncInstanceTransforms(
    elapsedTime: number,
    updateColumns: boolean = true,
    updateTentacles: boolean = true
  ): void {
    // 1. Update column instance matrices (only needed when anchors refresh)
    if (updateColumns) {
      for (let i = 0; i < this.individuals.length; i++) {
        const ind = this.individuals[i];
        this.tmpParentPos.set(ind.worldX, ind.worldY, ind.worldZ);
        this.tmpScale.set(1, 1, 1);
        this.tmpMatrix.compose(this.tmpParentPos, ind.alignQuat, this.tmpScale);
        this.columnMesh.setMatrixAt(i, this.tmpMatrix);
      }
      this.columnMesh.instanceMatrix.needsUpdate = true;
    }

    if (!updateTentacles) return;

    // 2. Update tentacle instance matrices anchored onto parent oral disc
    for (let t = 0; t < this.tentacleAttachments.length; t++) {
      const att = this.tentacleAttachments[t];
      const ind = this.individuals[att.anemoneIndex];

      // Scale disc offset by parent expansion/retraction so tentacles track oral disc width
      const isTube = ind.spec.morphology === 'cerianthid_tube';
      const discExpand = mixVal(0.88, 1.0, ind.expansion) * mixVal(1.0, isTube ? 0.92 : 0.66, ind.retract * 0.55);
      const heightExpand = mixVal(0.62, 1.0, ind.expansion) * mixVal(1.0, isTube ? 0.96 : 0.68, ind.retract * 0.45);
      const breath = 1.0 + Math.sin(elapsedTime * 1.35 + ind.phase) * 0.032 * (1.0 - ind.retract * 0.6);

      this.tmpLocalOffset.set(
        att.localOffset.x * discExpand * breath,
        att.localOffset.y * heightExpand,
        att.localOffset.z * discExpand * breath
      );
      this.tmpLocalOffset.applyQuaternion(ind.alignQuat);
      this.tmpParentPos.set(ind.worldX, ind.worldY, ind.worldZ).add(this.tmpLocalOffset);

      this.tmpWorldQuat.multiplyQuaternions(ind.alignQuat, att.localQuat);
      this.tmpMatrix.compose(this.tmpParentPos, this.tmpWorldQuat, this.tmpScale);
      this.tentacleMesh.setMatrixAt(t, this.tmpMatrix);
    }
    this.tentacleMesh.instanceMatrix.needsUpdate = true;
  }

  /**
   * Raycast helper so clicking any anemone in the aquarium opens its phenotypic dossier.
   */
  public raycast(ray: THREE.Ray): { individual: AnemoneIndividualState; score: number } | null {
    let best: AnemoneIndividualState | null = null;
    let bestScore = Infinity;

    for (let i = 0; i < this.individuals.length; i++) {
      const ind = this.individuals[i];
      this.tmpParentPos.set(
        ind.worldX,
        ind.worldY +
          (ind.spec.columnHeight + ind.spec.tentacleLength * 0.35 * ind.expansion) * ind.spec.sizeScale,
        ind.worldZ
      );
      const distToRay = ray.distanceToPoint(this.tmpParentPos);
      const hitRadius = Math.max(
        0.85,
        (ind.spec.discRadius + ind.spec.tentacleLength * 0.55) * ind.spec.sizeScale
      );
      if (distToRay < hitRadius) {
        const depthDist = ray.origin.distanceTo(this.tmpParentPos);
        const score = distToRay * 2.5 + depthDist * 0.35;
        if (score < bestScore) {
          bestScore = score;
          best = ind;
        }
      }
    }

    return best ? { individual: best, score: bestScore } : null;
  }

  public toInspectedOrganism(ind: AnemoneIndividualState): InspectedOrganism {
    const spec = ind.spec;
    const state =
      ind.retract > 0.35
        ? 'Contracted (Startled)'
        : ind.expansion > 0.82
        ? 'Full Tentacle Bloom'
        : ind.expansion > 0.55
        ? 'Partial Extension'
        : 'Resting (4D Dormancy)';

    const substrateLabel = spec.substrate.replace(/_/g, ' ');
    const patternLabel = spec.patternMode.replace(/_/g, ' ');

    return {
      id: spec.id,
      type: 'anemone',
      name: spec.commonName,
      scientificName: spec.scientificName,
      category: 'Cnidaria · Sea Anemone',
      description: `${spec.morphLabel} anchored on ${substrateLabel} with ${spec.tentacleCount} ${patternLabel} tentacles (peak bloom near τ = ${spec.preferredW}).`,
      x: ind.worldX,
      y: ind.worldY + spec.columnHeight * spec.sizeScale,
      z: ind.worldZ,
      vx: 0,
      vy: 0,
      vz: 0,
      speed: 0,
      w: parseFloat(spec.preferredW.toFixed(1)),
      scale: parseFloat(spec.sizeScale.toFixed(2)),
      state,
      energy: Math.round(68 + ind.expansion * 32 - ind.retract * 18),
      alertness: parseFloat(ind.retract.toFixed(2)),
      colorHex: spec.tipColorHex,
      anemonePhenotype: {
        morphology: spec.morphology,
        morphologyLabel: spec.morphLabel,
        patternMode: spec.patternMode,
        substrate: spec.substrate,
        tentacleCount: spec.tentacleCount,
        bulbStrength: parseFloat(spec.bulbStrength.toFixed(2)),
        spiralTurns: parseFloat(spec.spiralTurns.toFixed(1)),
        bioluminescence: parseFloat(spec.bioluminescence.toFixed(2)),
        iridescence: parseFloat(spec.iridescence.toFixed(2)),
        expansionPct: Math.round(ind.expansion * 100),
        retractionPct: Math.round(ind.retract * 100),
        baseColorHex: spec.baseColorHex,
        discColorHex: spec.discColorHex,
        tipColorHex: spec.tipColorHex,
      },
    };
  }

  public dispose(): void {
    this.columnGeo.dispose();
    this.tentacleGeo.dispose();
    this.columnMaterial.dispose();
    this.tentacleMaterial.dispose();
    this.group.parent?.remove(this.group);
  }
}

function mixVal(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}
