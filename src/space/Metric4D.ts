/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * Canonical 4D Metric & Toroidal Boundary Semantics on R^3 x S^1.
 *
 * Authoritative coordinate contract:
 *  - Spatial coordinates (x, y, z) in tank meters-equivalent on R^3.
 *  - Fourth coordinate w on periodic S^1 with domain [minW, maxW) = [0.0, 100.0)
 *    and period L_w = 100.0 (CANONICAL_W_PERIOD).
 *  - Weighted squared 4D metric:
 *      d_4^2(p, q) = (x_p - x_q)^2 + (y_p - y_q)^2 + (z_p - z_q)^2
 *                  + lambda_w * Delta_w(w_p, w_q)^2
 *    where canonical scale factor lambda_w = 0.8 (CANONICAL_LAMBDA_W >= 0) and
 *    Delta_w(w_p, w_q) in [0, L_w / 2] is shortest toroidal arc length.
 *
 * Degenerate input contract:
 *  - Non-finite w inputs (NaN, +/-Infinity) to wrapW return minW (0 when minW is invalid).
 *  - Non-finite w or period <= 0 in signedDeltaW / toroidalDistanceW return 0.
 *  - Negative lambdaW is clamped to 0 (reducing cleanly to the R^3 pseudometric).
 *  - Non-finite spatial or w inputs to distanceSq4D / distance4D fail closed as Infinity
 *    so threshold checks (< radius) reject corrupt entities without NaN contamination.
 *  - At exact antipodal separation (|diff| = L_w / 2 = 50), signedDeltaW returns +L_w / 2
 *    deterministically: signedDeltaW(fromW, toW) in (-L_w / 2, +L_w / 2].
 */

export const CANONICAL_W_MIN = 0.0;
export const CANONICAL_W_MAX = 100.0;
export const CANONICAL_W_PERIOD = 100.0;
export const CANONICAL_LAMBDA_W = 0.8;
export const CANONICAL_PERCEPTION_WEIGHTED_W_CUTOFF = 14.0;
export const CANONICAL_PERCEPTION_W_RADIUS =
  CANONICAL_PERCEPTION_WEIGHTED_W_CUTOFF / CANONICAL_LAMBDA_W; // 17.5

export type SubsystemMetricRole = 'canonical_4d' | 'intentional_3d_projection';

export interface SubsystemMetricClassification {
  readonly subsystem: string;
  readonly role: SubsystemMetricRole;
  readonly semantics: string;
}

/**
 * Explicit registry documenting every spatial/4D subsystem's metric semantics so no
 * subsystem silently substitutes 3D distance where 4D distance is required.
 */
export const SUBSYSTEM_METRIC_CLASSIFICATION: readonly SubsystemMetricClassification[] = [
  {
    subsystem: 'BoidSimulation4D (neighbor flocking, macro-meso coupling, food attraction, firefly wake dispersal, temporal slice alpha)',
    role: 'canonical_4d',
    semantics:
      'Toroidal wrap onto [0, 100), shortest-arc signedDeltaW tangent unfolding for cohesion, and R^3 x S^1 distanceSq4D with lambda_w = 0.8 (temporalWeight).',
  },
  {
    subsystem: 'PerceptionSystem (agent-to-agent visual & lateral-line perception)',
    role: 'canonical_4d',
    semantics:
      'Physical tank radius (visualRadius, auditoryRadius) gated by toroidalDistanceW(self, target) * latentSensitivity <= 14.0 when target carries LatentState.',
  },
  {
    subsystem: 'EcologySimulation & AnticCandidateGenerator (reproduction midpoint & multi-agent antics)',
    role: 'canonical_4d',
    semantics:
      'Offspring inherit geodesic toroidalMidpointW; pairwise/group spatial antics require agents within the canonical toroidal perceptual w-slice (<= 17.5).',
  },
  {
    subsystem: 'BiomeField4D & computeWPresence (biomes, species centers, flora/anemone/comb-jelly slice visibility)',
    role: 'canonical_4d',
    semantics:
      'C^1 cubic Hermite blend over wrapW(..., 0, 100) and toroidalDistanceW geodesic distance.',
  },
  {
    subsystem: 'Landscape4DField & LandscapeFeature (topographic harmonics & localized 4D formations)',
    role: 'canonical_4d',
    semantics:
      'Integer cyclic harmonics over period 100 plus signedDeltaW shortest-arc Gaussian/ellipsoidal support.',
  },
  {
    subsystem: 'SandTraceManager (temporal scrub trace detection)',
    role: 'canonical_4d',
    semantics:
      'Detects playback scrub rate via toroidalDistanceW(currentTimeW, lastTimeW) so 100 -> 0 boundary wraps never trigger false scrub impulses.',
  },
  {
    subsystem: 'MicroFaunaSimulation Medusa wake startle',
    role: 'canonical_4d',
    semantics:
      'Medusae inhabit the active camera hyperplane and ignore phased-out 4D fish (temporalAlpha <= 0.15) during escape startle evaluation.',
  },
  {
    subsystem: 'Tank glass walls, seabed terrain collisions, rock/coral obstacles, arch/shelter zones & fluid vortices',
    role: 'intentional_3d_projection',
    semantics:
      'Physical R^3 aquarium enclosure boundaries and evaluated seabed heightmaps at the current observation slice; invariant across w except via projected landmark emergence.',
  },
  {
    subsystem: 'VolumetricEcologyField, DiscreteEnvironmentalFieldGrid, InternalWaveField, AcousticField & ResourceSystem',
    role: 'intentional_3d_projection',
    semantics:
      'Shared R^3 water-column Eulerian grids, internal-wave kinematics, acoustic pressure, and physical resource items evaluated in tank meters without a per-entity w axis.',
  },
  {
    subsystem: 'EcologicalAgent 3D locomotion steering, GPU Lava shallow-water apron & Verlet tentacles',
    role: 'intentional_3d_projection',
    semantics:
      'Physical 3D Newtonian/hydraulic kinematics on the tank slice; lava apron lives in local R^2 over the caldera bed scaled by volcano 4D emergence.',
  },
] as const;

/**
 * Wraps scalar coordinate w strictly onto [minW, maxW).
 * Degenerate spans (<= 0) or non-finite inputs clamp deterministically to minW (or 0).
 */
export function wrapW(
  w: number,
  minW: number = CANONICAL_W_MIN,
  maxW: number = CANONICAL_W_MAX
): number {
  const safeMin = Number.isFinite(minW) ? minW : CANONICAL_W_MIN;
  if (!Number.isFinite(maxW) || !Number.isFinite(w)) {
    return safeMin === 0 ? 0 : safeMin;
  }
  const span = maxW - safeMin;
  if (!Number.isFinite(span) || span <= 0) {
    return safeMin === 0 ? 0 : safeMin;
  }

  const offset = (w - safeMin) % span;
  let wrapped = safeMin + (offset < 0 ? offset + span : offset);
  if (wrapped >= maxW || wrapped < safeMin) {
    wrapped = safeMin;
  }
  return wrapped === 0 ? 0 : wrapped;
}

/**
 * Computes shortest signed geodesic displacement from `fromW` to `toW` on S^1 of given period.
 * Result lies strictly in (-period / 2, +period / 2].
 * Returns 0 on non-finite inputs or period <= 0.
 */
export function signedDeltaW(
  fromW: number,
  toW: number,
  period: number = CANONICAL_W_PERIOD
): number {
  if (
    !Number.isFinite(fromW) ||
    !Number.isFinite(toW) ||
    !Number.isFinite(period) ||
    period <= 0
  ) {
    return 0;
  }
  const half = period * 0.5;
  let diff = (((toW - fromW) % period) + period) % period;
  if (diff >= period) diff -= period;
  if (diff > half) diff -= period;
  return diff === 0 ? 0 : diff;
}

/**
 * Computes shortest unsigned toroidal distance between two w coordinates on S^1.
 * Result lies strictly in [0, period / 2]. Returns 0 on non-finite inputs or period <= 0.
 */
export function toroidalDistanceW(
  a: number,
  b: number,
  period: number = CANONICAL_W_PERIOD
): number {
  const delta = signedDeltaW(a, b, period);
  return delta < 0 ? -delta : delta;
}

/**
 * Computes shortest-arc geodesic midpoint between `a` and `b` wrapped into [minW, maxW).
 */
export function toroidalMidpointW(
  a: number,
  b: number,
  minW: number = CANONICAL_W_MIN,
  maxW: number = CANONICAL_W_MAX
): number {
  const safeMin = Number.isFinite(minW) ? minW : CANONICAL_W_MIN;
  const span = Number.isFinite(maxW) ? maxW - safeMin : CANONICAL_W_PERIOD;
  if (!Number.isFinite(span) || span <= 0) {
    return safeMin === 0 ? 0 : safeMin;
  }
  const baseA = wrapW(a, safeMin, safeMin + span);
  if (!Number.isFinite(b)) return baseA;
  const step = 0.5 * signedDeltaW(baseA, b, span);
  return wrapW(baseA + step, safeMin, safeMin + span);
}

/**
 * Canonical weighted squared 4D distance on R^3 x S^1:
 *   d_4^2 = dx^2 + dy^2 + dz^2 + max(0, lambdaW) * toroidalDistanceW(aw, bw, periodW)^2
 *
 * Non-finite coordinates fail closed as Infinity so radius checks safely return false.
 */
export function distanceSq4D(
  ax: number,
  ay: number,
  az: number,
  aw: number,
  bx: number,
  by: number,
  bz: number,
  bw: number,
  lambdaW: number = CANONICAL_LAMBDA_W,
  periodW: number = CANONICAL_W_PERIOD
): number {
  if (
    !Number.isFinite(ax) ||
    !Number.isFinite(ay) ||
    !Number.isFinite(az) ||
    !Number.isFinite(aw) ||
    !Number.isFinite(bx) ||
    !Number.isFinite(by) ||
    !Number.isFinite(bz) ||
    !Number.isFinite(bw)
  ) {
    return Infinity;
  }

  const dx = bx - ax;
  const dy = by - ay;
  const dz = bz - az;
  const spatialSq = dx * dx + dy * dy + dz * dz;
  const safeLambda = Number.isFinite(lambdaW) && lambdaW > 0 ? lambdaW : 0;
  if (safeLambda === 0 || !Number.isFinite(periodW) || periodW <= 0) {
    return spatialSq;
  }
  const dw = toroidalDistanceW(aw, bw, periodW);
  return spatialSq + safeLambda * dw * dw;
}

/**
 * Canonical weighted 4D Euclidean distance on R^3 x S^1.
 */
export function distance4D(
  ax: number,
  ay: number,
  az: number,
  aw: number,
  bx: number,
  by: number,
  bz: number,
  bw: number,
  lambdaW: number = CANONICAL_LAMBDA_W,
  periodW: number = CANONICAL_W_PERIOD
): number {
  return Math.sqrt(distanceSq4D(ax, ay, az, aw, bx, by, bz, bw, lambdaW, periodW));
}

/**
 * Zero-allocation radius test under the canonical R^3 x S^1 metric.
 */
export function isWithin4DRadius(
  ax: number,
  ay: number,
  az: number,
  aw: number,
  bx: number,
  by: number,
  bz: number,
  bw: number,
  radius: number,
  lambdaW: number = CANONICAL_LAMBDA_W,
  periodW: number = CANONICAL_W_PERIOD
): boolean {
  if (!Number.isFinite(radius) || radius < 0) return false;
  return distanceSq4D(ax, ay, az, aw, bx, by, bz, bw, lambdaW, periodW) <= radius * radius;
}

/**
 * Shared slice visibility quadratic falloff from toroidal arc distance `dw`.
 */
export function temporalSliceAlpha(
  dw: number,
  windowRadius: number,
  echoFloor: number = 0.0
): number {
  const safeEcho = Number.isFinite(echoFloor) ? Math.max(0, Math.min(1, echoFloor)) : 0;
  if (!Number.isFinite(dw)) return safeEcho;
  const absDw = dw < 0 ? -dw : dw;
  if (!Number.isFinite(windowRadius) || windowRadius <= 0) {
    return absDw === 0 ? 1.0 : safeEcho;
  }
  if (absDw >= windowRadius) return safeEcho;
  const ratio = absDw / windowRadius;
  return Math.max(0, 1.0 - ratio * ratio);
}
