/**
 * Distance-coupled crab gait configuration.
 *
 * The phase oscillator advances with body distance, not wall-clock time. Its
 * coefficient is derived from stride length and swing duty so a planted foot
 * travels exactly one planned stride before the next lift-off.
 */
export const CRAB_GAIT_CONFIG = {
  shore_crab: { strideLength: 0.35, swingFraction: 0.40 },
  hermit_crab: { strideLength: 0.29, swingFraction: 0.40 },
} as const;

export function getCrabGaitDistanceCoefficient(config: { strideLength: number; swingFraction: number }): number {
  return (Math.PI * 2 * (1 - config.swingFraction)) / config.strideLength;
}

/** Couple each limb's duty factor to its stride variation to prevent stance overreach. */
export function getCrabLegSwingFraction(baseSwingFraction: number, strideScale: number): number {
  return Math.max(0.40, Math.min(0.44, 1 - strideScale * (1 - baseSwingFraction)));
}
