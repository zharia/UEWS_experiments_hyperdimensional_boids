/**
 * Distance-coupled crab gait configuration.
 *
 * The phase oscillator advances with body distance, not wall-clock time. Its
 * coefficient is derived from stride length and swing duty so a planted foot
 * travels exactly one planned stride before the next lift-off.
 */
export const CRAB_GAIT_CONFIG = {
  shore_crab: { strideLength: 0.35, swingFraction: 0.42 },
  hermit_crab: { strideLength: 0.29, swingFraction: 0.42 },
} as const;

export function getCrabGaitDistanceCoefficient(config: { strideLength: number; swingFraction: number }): number {
  return (Math.PI * 2 * (1 - config.swingFraction)) / config.strideLength;
}

/** Couple each limb's duty factor to its stride variation to prevent stance overreach. */
export function getCrabLegSwingFraction(baseSwingFraction: number, strideScale: number): number {
  return Math.max(0.40, Math.min(0.44, 1 - strideScale * (1 - baseSwingFraction)));
}

/**
 * Direction-relative locomotor role (CRAB-3.2).
 * Grounded qualitatively in Clarac et al. (1987) and Schreiner (2004):
 * during sideways walking, legs on the side of motion are leading (pulling),
 * and contralateral legs are trailing (pushing). Numerical excursion modifiers
 * below are explicitly marked project heuristics pending full-text table extraction.
 */
export type CrabLegLocomotorRole = 'leading' | 'trailing' | 'neutral';

export interface CrabRoleStrokeProfile {
  readonly role: CrabLegLocomotorRole;
  /** Continuous blend in [-1, 1]: -1 = full trailing, 0 = neutral, +1 = full leading. */
  readonly roleBlend: number;
  /** Heuristic stride multiplier (trailing slightly shorter than leading per Clarac et al. 1987). */
  readonly strideMultiplier: number;
  /** Heuristic swing-height multiplier (leading lifts slightly higher to clear forward substrate). */
  readonly swingHeightMultiplier: number;
  /** Heuristic phase-duration variability scale (trailing less variable per Clarac et al. 1987). */
  readonly timingVariabilityScale: number;
  /** Functional role label for distal PD joint (Schreiner 2004 abstract). */
  readonly dactylRoleHint: 'pull_support' | 'strut_thrust' | 'neutral_support';
  readonly evidenceStatus: 'qualitative_direction_from_literature_heuristic_magnitude';
}

/**
 * Resolve leading/trailing role strictly from body-relative lateral travel velocity
 * and leg attachment side (-1 = left, +1 = right). Smoothly blends near zero speed
 * so direction reversals and turns remain continuous.
 */
export function resolveCrabLegLocomotorRole(
  side: -1 | 1,
  lateralVelocityLocal: number,
  blendSpeedThreshold = 0.08
): CrabRoleStrokeProfile {
  const safeThreshold = Math.max(1e-4, Math.abs(blendSpeedThreshold));
  const normalizedTravel = Math.max(-1, Math.min(1, lateralVelocityLocal / safeThreshold));
  const roleBlend = normalizedTravel * side;
  const role: CrabLegLocomotorRole =
    Math.abs(roleBlend) < 0.05 ? 'neutral' : roleBlend > 0 ? 'leading' : 'trailing';
  // Smooth symmetric heuristic shaping around 1.0:
  // leading (roleBlend = +1): stride 1.04, lift 1.06, variability 1.10
  // trailing (roleBlend = -1): stride 0.96, lift 0.94, variability 0.90
  const strideMultiplier = 1 + 0.04 * roleBlend;
  const swingHeightMultiplier = 1 + 0.06 * roleBlend;
  const timingVariabilityScale = 1 + 0.10 * roleBlend;
  const dactylRoleHint =
    role === 'leading' ? 'pull_support' : role === 'trailing' ? 'strut_thrust' : 'neutral_support';

  return {
    role,
    roleBlend,
    strideMultiplier,
    swingHeightMultiplier,
    timingVariabilityScale,
    dactylRoleHint,
    evidenceStatus: 'qualitative_direction_from_literature_heuristic_magnitude',
  };
}

/**
 * Resolve heading-relative lateral speed from world velocity and body yaw (rotation.y).
 * Matches Three.js Y-up right-handed coordinates where local +X is right.
 */
export function computeLocalLateralVelocity(
  vx: number,
  vz: number,
  bodyYawRad: number
): number {
  const cosYaw = Math.cos(bodyYawRad);
  const sinYaw = Math.sin(bodyYawRad);
  // Inverse Y rotation applied to (vx, 0, vz) yields local X = vx * cos - vz * sin.
  return vx * cosYaw - vz * sinYaw;
}

/** Explicit empirical/heuristic provenance for CRAB-3.3 speed and duty parameters. */
export const CRAB_GAIT_TIMING_PROVENANCE = {
  distanceCouplingLaw: {
    formula: 'omega_dist = 2 * PI * (1 - swingFraction) / strideLength',
    evidenceClass: 'mechanical_consequence' as const,
    note: 'Guarantees planted stance travel matches strideLength across all speeds (zero kinematic slip).',
  },
  shoreCrabDutyFactor: {
    baseSwingFraction: CRAB_GAIT_CONFIG.shore_crab.swingFraction,
    clampedRange: [0.40, 0.44] as const,
    evidenceClass: 'project_heuristic' as const,
    uncertainty: 'Empirical speed-dependent Carcinus duty-factor curves remain unextracted from Vidal-Gadea (2008) / Schreiner (2004).',
  },
  hermitCrabBoundary: {
    baseSwingFraction: CRAB_GAIT_CONFIG.hermit_crab.swingFraction,
    evidenceClass: 'project_heuristic' as const,
    uncertainty: 'Anomuran placeholder; never validated against brachyuran evidence.',
  },
} as const;

