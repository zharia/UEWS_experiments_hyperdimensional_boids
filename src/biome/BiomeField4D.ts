/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { GenomeLineage } from '../rendering/plantGenome';
import {
  CANONICAL_W_PERIOD,
  toroidalDistanceW as metricToroidalDistanceW,
  wrapW,
} from '../space/Metric4D';

export type BiomeId =
  | 'sunlit_lagoon'
  | 'coral_crest'
  | 'twilight_canyon'
  | 'abyssal_trench';

export interface BiomeDefinition {
  id: BiomeId;
  name: string;
  shortName: string;
  subtitle: string;
  wCenter: number;
  accentHex: string;

  // Water & Atmospheric Optics
  topWaterColor: [number, number, number];
  deepWaterColor: [number, number, number];
  causticTint: [number, number, number];
  turbidity: number;
  depthHaze: number;
  causticStrength: number;
  godRayIntensity: number;

  // Lighting & Substrate Tints
  lightColor: [number, number, number];
  ambientColor: [number, number, number];
  sandTint: [number, number, number];
  rockTint: [number, number, number];
  substrateDarkening: number;

  // Hydrodynamics & Ecology
  flowVelocity: [number, number, number];
  turbulence: number;
  particleDensity: number;
  fireflyScale: number;
  abyssalGlow: number;

  // Botanical Genome Affinity
  aliennessBias: number;
  preferredLineages: GenomeLineage[];
}

export interface BiomeSample {
  w: number;
  primary: BiomeDefinition;
  secondary: BiomeDefinition | null;
  transitionMix: number; // 0 = pure primary, 0.5 = exact midpoint transition

  topWaterColor: [number, number, number];
  deepWaterColor: [number, number, number];
  causticTint: [number, number, number];
  turbidity: number;
  depthHaze: number;
  causticStrength: number;
  godRayIntensity: number;

  lightColor: [number, number, number];
  ambientColor: [number, number, number];
  sandTint: [number, number, number];
  rockTint: [number, number, number];
  substrateDarkening: number;

  flowVelocity: [number, number, number];
  turbulence: number;
  particleDensity: number;
  fireflyScale: number;
  abyssalGlow: number;

  aliennessBias: number;
  preferredLineages: GenomeLineage[];
}

export const W_PERIOD = CANONICAL_W_PERIOD;
export const BIOME_HALF_SPAN = 25.0;

export const BIOME_DEFINITIONS: BiomeDefinition[] = [
  {
    id: 'sunlit_lagoon',
    name: 'Sunlit Kelp Shallows',
    shortName: 'Shallows',
    subtitle: 'Clear turquoise water, crisp caustics & ribbon kelp meadows',
    wCenter: 0.0,
    accentHex: '#22d3ee',
    topWaterColor: [0.14, 0.58, 0.74],
    deepWaterColor: [0.03, 0.14, 0.24],
    causticTint: [0.38, 0.86, 1.0],
    turbidity: 0.05,
    depthHaze: 0.09,
    causticStrength: 1.05,
    godRayIntensity: 1.05,
    lightColor: [0.88, 0.98, 1.0],
    ambientColor: [0.16, 0.34, 0.42],
    sandTint: [1.05, 1.01, 0.93],
    rockTint: [1.02, 0.98, 0.90],
    substrateDarkening: 0.04,
    flowVelocity: [0.09, -0.01, 0.02],
    turbulence: 0.13,
    particleDensity: 85,
    fireflyScale: 0.65,
    abyssalGlow: 0.05,
    aliennessBias: 0.15,
    preferredLineages: ['kelp_ribbon', 'lace_rosette'],
  },
  {
    id: 'coral_crest',
    name: 'Tropical Reef Crest',
    shortName: 'Reef Crest',
    subtitle: 'Azure reef currents, limestone strata & Gorgonian fans',
    wCenter: 25.0,
    accentHex: '#fb7185',
    topWaterColor: [0.10, 0.45, 0.69],
    deepWaterColor: [0.02, 0.09, 0.22],
    causticTint: [0.42, 0.82, 0.98],
    turbidity: 0.09,
    depthHaze: 0.14,
    causticStrength: 0.90,
    godRayIntensity: 0.88,
    lightColor: [1.0, 0.94, 0.86],
    ambientColor: [0.14, 0.26, 0.36],
    sandTint: [1.02, 0.92, 0.80],
    rockTint: [1.06, 0.86, 0.80],
    substrateDarkening: 0.10,
    flowVelocity: [0.17, -0.01, -0.05],
    turbulence: 0.24,
    particleDensity: 120,
    fireflyScale: 0.85,
    abyssalGlow: 0.16,
    aliennessBias: 0.28,
    preferredLineages: ['gorgonian_fan', 'reef_branch', 'lace_rosette'],
  },
  {
    id: 'twilight_canyon',
    name: 'Twilight Mineral Basin',
    shortName: 'Twilight',
    subtitle: 'Misty thermal plumes, basalt silt & colonial bladder towers',
    wCenter: 50.0,
    accentHex: '#f59e0b',
    topWaterColor: [0.16, 0.31, 0.39],
    deepWaterColor: [0.03, 0.07, 0.12],
    causticTint: [0.48, 0.72, 0.65],
    turbidity: 0.22,
    depthHaze: 0.27,
    causticStrength: 0.48,
    godRayIntensity: 0.56,
    lightColor: [0.76, 0.84, 0.88],
    ambientColor: [0.11, 0.20, 0.25],
    sandTint: [0.72, 0.66, 0.58],
    rockTint: [0.68, 0.70, 0.74],
    substrateDarkening: 0.32,
    flowVelocity: [-0.07, 0.01, 0.09],
    turbulence: 0.34,
    particleDensity: 195,
    fireflyScale: 1.2,
    abyssalGlow: 0.52,
    aliennessBias: 0.68,
    preferredLineages: ['bladder_tower', 'mycelial_coral', 'gorgonian_fan'],
  },
  {
    id: 'abyssal_trench',
    name: 'Abyssal Xenobotanical Glow',
    shortName: 'Abyss',
    subtitle: 'Midnight indigo depths, luminescent spires & mycelial blooms',
    wCenter: 75.0,
    accentHex: '#a855f7',
    topWaterColor: [0.05, 0.12, 0.30],
    deepWaterColor: [0.01, 0.02, 0.09],
    causticTint: [0.34, 0.58, 1.0],
    turbidity: 0.14,
    depthHaze: 0.31,
    causticStrength: 0.28,
    godRayIntensity: 0.38,
    lightColor: [0.58, 0.74, 1.0],
    ambientColor: [0.07, 0.12, 0.24],
    sandTint: [0.52, 0.56, 0.78],
    rockTint: [0.58, 0.62, 0.90],
    substrateDarkening: 0.42,
    flowVelocity: [0.04, -0.01, -0.04],
    turbulence: 0.18,
    particleDensity: 160,
    fireflyScale: 1.45,
    abyssalGlow: 0.96,
    aliennessBias: 0.92,
    preferredLineages: ['helical_spire', 'mycelial_coral', 'bladder_tower'],
  },
];

export function normalizeW(w: number): number {
  return wrapW(w, 0, W_PERIOD);
}

export function toroidalDistanceW(a: number, b: number): number {
  return metricToroidalDistanceW(a, b, W_PERIOD);
}

function smoothstep01(t: number): number {
  const x = Math.max(0, Math.min(1, t));
  return x * x * (3 - 2 * x);
}

function lerp3(
  a: [number, number, number],
  b: [number, number, number],
  t: number,
  out: [number, number, number]
): [number, number, number] {
  out[0] = a[0] + (b[0] - a[0]) * t;
  out[1] = a[1] + (b[1] - a[1]) * t;
  out[2] = a[2] + (b[2] - a[2]) * t;
  return out;
}

export function createEmptyBiomeSample(): BiomeSample {
  const base = BIOME_DEFINITIONS[0];
  return {
    w: 0,
    primary: base,
    secondary: null,
    transitionMix: 0,
    topWaterColor: [...base.topWaterColor],
    deepWaterColor: [...base.deepWaterColor],
    causticTint: [...base.causticTint],
    turbidity: base.turbidity,
    depthHaze: base.depthHaze,
    causticStrength: base.causticStrength,
    godRayIntensity: base.godRayIntensity,
    lightColor: [...base.lightColor],
    ambientColor: [...base.ambientColor],
    sandTint: [...base.sandTint],
    rockTint: [...base.rockTint],
    substrateDarkening: base.substrateDarkening,
    flowVelocity: [...base.flowVelocity],
    turbulence: base.turbulence,
    particleDensity: base.particleDensity,
    fireflyScale: base.fireflyScale,
    abyssalGlow: base.abyssalGlow,
    aliennessBias: base.aliennessBias,
    preferredLineages: [...base.preferredLineages],
  };
}

/**
 * Evaluates the smooth toroidal 4D biome blend at coordinate w in [0, 100).
 * Accepts an optional pre-allocated `out` BiomeSample for zero-allocation 60 FPS updates.
 */
export function sampleBiomeAt(rawW: number, out?: BiomeSample): BiomeSample {
  const w = normalizeW(rawW);
  const target = out ?? createEmptyBiomeSample();

  // Four anchors spaced at 0, 25, 50, 75 across period 100
  const sector = Math.floor(w / BIOME_HALF_SPAN) % BIOME_DEFINITIONS.length;
  const nextSector = (sector + 1) % BIOME_DEFINITIONS.length;
  const localT = (w - sector * BIOME_HALF_SPAN) / BIOME_HALF_SPAN; // [0..1)
  const blend = smoothstep01(localT);

  const bA = BIOME_DEFINITIONS[sector];
  const bB = BIOME_DEFINITIONS[nextSector];

  target.w = w;
  if (blend <= 0.5) {
    target.primary = bA;
    target.secondary = blend > 0.08 ? bB : null;
    target.transitionMix = blend;
  } else {
    target.primary = bB;
    target.secondary = blend < 0.92 ? bA : null;
    target.transitionMix = 1.0 - blend;
  }

  lerp3(bA.topWaterColor, bB.topWaterColor, blend, target.topWaterColor);
  lerp3(bA.deepWaterColor, bB.deepWaterColor, blend, target.deepWaterColor);
  lerp3(bA.causticTint, bB.causticTint, blend, target.causticTint);
  target.turbidity = bA.turbidity + (bB.turbidity - bA.turbidity) * blend;
  target.depthHaze = bA.depthHaze + (bB.depthHaze - bA.depthHaze) * blend;
  target.causticStrength = bA.causticStrength + (bB.causticStrength - bA.causticStrength) * blend;
  target.godRayIntensity = bA.godRayIntensity + (bB.godRayIntensity - bA.godRayIntensity) * blend;

  lerp3(bA.lightColor, bB.lightColor, blend, target.lightColor);
  lerp3(bA.ambientColor, bB.ambientColor, blend, target.ambientColor);
  lerp3(bA.sandTint, bB.sandTint, blend, target.sandTint);
  lerp3(bA.rockTint, bB.rockTint, blend, target.rockTint);
  target.substrateDarkening =
    bA.substrateDarkening + (bB.substrateDarkening - bA.substrateDarkening) * blend;

  lerp3(bA.flowVelocity, bB.flowVelocity, blend, target.flowVelocity);
  target.turbulence = bA.turbulence + (bB.turbulence - bA.turbulence) * blend;
  target.particleDensity = bA.particleDensity + (bB.particleDensity - bA.particleDensity) * blend;
  target.fireflyScale = bA.fireflyScale + (bB.fireflyScale - bA.fireflyScale) * blend;
  target.abyssalGlow = bA.abyssalGlow + (bB.abyssalGlow - bA.abyssalGlow) * blend;

  target.aliennessBias = bA.aliennessBias + (bB.aliennessBias - bA.aliennessBias) * blend;
  target.preferredLineages = blend < 0.5 ? bA.preferredLineages : bB.preferredLineages;

  return target;
}

/**
 * Computes smooth presence [minPresence..1.0] for an organism anchored at `preferredW`
 * with habitat half-width `bandwidth` along the toroidal w-axis.
 */
export function computeWPresence(
  currentW: number,
  preferredW: number,
  bandwidth: number = 32.0,
  minPresence: number = 0.22
): number {
  const dw = toroidalDistanceW(currentW, preferredW);
  if (dw >= bandwidth) return minPresence;
  const t = 1.0 - dw / bandwidth;
  const smooth = t * t * (3.0 - 2.0 * t);
  return minPresence + (1.0 - minPresence) * smooth;
}

/**
 * Maps each species index in SPECIES_CONFIGS to its native biome w-center
 * so traversing w shifts wildlife composition organically.
 */
export function getSpeciesBiomeCenter(speciesIndex: number): number {
  switch (speciesIndex) {
    case 0: return 52.0; // Titan Leviathan (Twilight / Abyss cruiser)
    case 1: return 76.0; // Celestial Ray (Abyssal glider)
    case 2: return 5.0;  // Neon Tetra (Sunlit Shallows)
    case 3: return 16.0; // Golden Guppy (Shallows -> Reef border)
    case 4: return 30.0; // Azure Discus (Tropical Reef Crest)
    case 5: return 72.0; // Bioluminescent Tang (Twilight -> Abyss)
    default: return 50.0;
  }
}
