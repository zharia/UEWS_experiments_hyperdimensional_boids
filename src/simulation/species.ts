/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { BoidSpeciesConfig } from '../types';

export const SPECIES_CONFIGS: BoidSpeciesConfig[] = [
  {
    name: 'Titan Leviathan',
    relativeDensity: 0.985,
    regime: 'macro_pelagic',
    // Imperial pelagic slate-indigo dorsum with burnished gold crest & amber photophores
    bodyColor: [0.13, 0.16, 0.34],
    stripeColor: [1.0, 0.78, 0.22],
    finColor: [0.32, 0.38, 0.66],
    bioluminescentColor: [1.0, 0.88, 0.32],
    baseScale: 2.7,
    maxSpeed: 2.2,
    tailWagFrequency: 2.4,
    description: 'Pelagic apex grazer with high momentum and serene cruising arcs.',
  },
  {
    name: 'Celestial Ray',
    relativeDensity: 0.975,
    regime: 'macro_pelagic',
    // Velvety abyssal teal-navy dorsal disc, pearl-ivory ventral belly, aqua constellations
    bodyColor: [0.06, 0.24, 0.38],
    stripeColor: [0.38, 0.96, 0.94],
    finColor: [0.84, 0.92, 0.96],
    bioluminescentColor: [0.25, 1.0, 0.92],
    baseScale: 3.1,
    maxSpeed: 1.9,
    tailWagFrequency: 1.8,
    description: 'Stately glider with wide temporal wavelength and calm rhythmic sweeps.',
  },
  {
    name: 'Neon Tetra',
    relativeDensity: 1.012,
    regime: 'meso_schooling',
    // Authentic Paracheirodon: hyper-vivid electric neon-cyan upper stripe, scarlet-crimson rear belly, hyaline fins
    bodyColor: [0.06, 0.72, 1.0],
    stripeColor: [0.98, 0.12, 0.24],
    finColor: [0.78, 0.93, 1.0],
    bioluminescentColor: [0.15, 0.92, 1.0],
    baseScale: 0.85,
    maxSpeed: 4.8,
    tailWagFrequency: 7.0,
    description: 'Fast, agile schooler with hyper-polarized cohesive flocking.',
  },
  {
    name: 'Golden Guppy',
    relativeDensity: 0.995,
    regime: 'meso_schooling',
    // Sunlit marigold-gold body transitioning into fiery tangerine-vermilion cobra caudal fan
    bodyColor: [0.98, 0.76, 0.2],
    stripeColor: [1.0, 0.34, 0.08],
    finColor: [1.0, 0.64, 0.18],
    bioluminescentColor: [1.0, 0.78, 0.24],
    baseScale: 1.0,
    maxSpeed: 4.2,
    tailWagFrequency: 6.0,
    description: 'Surface and mid-column grazer with active temporal exploration.',
  },
  {
    name: 'Azure Discus',
    relativeDensity: 1.008,
    regime: 'meso_schooling',
    // Warm cinnamon-terracotta disc overlaid with electric turquoise striations and ruby fin rims
    bodyColor: [0.72, 0.38, 0.2],
    stripeColor: [0.08, 0.88, 0.86],
    finColor: [0.92, 0.26, 0.36],
    bioluminescentColor: [0.24, 0.96, 0.92],
    baseScale: 1.25,
    maxSpeed: 3.5,
    tailWagFrequency: 4.5,
    description: 'Mid-column schooling discus navigating between golden coral trees.',
  },
  {
    name: 'Bioluminescent Tang',
    relativeDensity: 1.018,
    regime: 'meso_schooling',
    // Royal ultraviolet-plum body with neon orchid-magenta bars and canary-gold caudal tail blade
    bodyColor: [0.3, 0.1, 0.56],
    stripeColor: [0.98, 0.26, 0.86],
    finColor: [1.0, 0.86, 0.14],
    bioluminescentColor: [0.98, 0.35, 0.96],
    baseScale: 1.1,
    maxSpeed: 4.0,
    tailWagFrequency: 5.5,
    description: 'Deep nocturnal schooler glowing brightly in twilight and midnight.',
  },
];
