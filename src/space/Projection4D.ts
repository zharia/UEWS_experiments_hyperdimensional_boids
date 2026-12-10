/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { Boid4D, FireflyBoid4D } from '../types';
import {
  CANONICAL_LAMBDA_W,
  CANONICAL_PERCEPTION_WEIGHTED_W_CUTOFF,
  CANONICAL_W_PERIOD,
  distance4D,
  signedDeltaW,
  temporalSliceAlpha,
  toroidalDistanceW,
  wrapW,
} from './Metric4D';

export type SliceProjectionMode =
  | 'current_slice'
  | 'adjacent_slices'
  | 'multi_slice_comparison'
  | 'diagnostic_w';

export type SliceSelectionRule = 'quadratic' | 'gaussian' | 'hard_band';

export type SliceBandRole =
  | 'primary'
  | 'past_adjacent'
  | 'future_adjacent'
  | 'comparison'
  | 'overlap'
  | 'diagnostic_all'
  | 'echo'
  | 'outside';

export interface ProjectionConfig {
  mode: SliceProjectionMode;
  selectionRule: SliceSelectionRule;
  sliceThicknessW: number;
  adjacentStepW: number;
  comparisonOffsetW: number;
}

export const DEFAULT_PROJECTION_CONFIG: ProjectionConfig = {
  mode: 'current_slice',
  selectionRule: 'quadratic',
  sliceThicknessW: 18.0,
  adjacentStepW: 16.0,
  comparisonOffsetW: 28.0,
};

export interface SliceProjectionSample {
  alpha: number;
  band: SliceBandRole;
  /** Signed shortest displacement from reference slice in (-periodW/2, +periodW/2] */
  signedDwPrimary: number;
  /** Unsigned toroidal distance to reference slice */
  dwPrimary: number;
  /** Signed normalized cue in [-1, 1] used by shaders for non-default slice tinting */
  visualCue: number;
}

export type ProximityDiagnosisKind =
  | 'interacting_4d'
  | 'visual_overlap_non_interacting'
  | 'separated_but_interacting'
  | 'non_interacting';

export interface PairProximityDiagnosis {
  idA: string;
  idB: string;
  nameA: string;
  nameB: string;
  regimeA: Boid4D['regime'];
  regimeB: Boid4D['regime'];
  wA: number;
  wB: number;
  alphaA: number;
  alphaB: number;
  /** True 3D Euclidean distance in tank space */
  spatialDistance3D: number;
  /** Shortest toroidal arc distance in S^1 */
  toroidalDeltaW: number;
  /** Signed displacement from A to B in (-periodW/2, +periodW/2] */
  signedDeltaW: number;
  /** Naive non-periodic |wB - wA| difference (exposes wrap illusion near 0/100 seam) */
  naiveLinearDeltaW: number;
  /** Scale weight lambda_w (temporalWeight) */
  lambdaW: number;
  /** Metric contribution sqrt(lambda_w) * deltaW */
  weightedWContribution: number;
  /** True 4D weighted metric distance sqrt(d3^2 + lambdaW * dw^2) */
  distance4D: number;
  /** Authoritative interaction cutoff radius (4.2 meso, 6.0 macro, 5.4 macro-meso clearance) */
  interactionRadius: number;
  /** Maximum deltaW allowed for d4 <= interactionRadius when d3 = 0 */
  maxDeltaWForInteraction: number;
  /** Whether both organisms are visible enough in active projection to inspect/overlap */
  visuallyCoPresent: boolean;
  /** Whether physical 3D separation is within interactionRadius */
  visualOverlap3D: boolean;
  /** Whether authoritative 4D physics/clearance couples the pair */
  interactsIn4D: boolean;
  /** Whether canonical PerceptionSystem (<= 17.5w at sensitivity 0.8) permits sensory awareness */
  withinPerceptionSlice: boolean;
  kind: ProximityDiagnosisKind;
  reasonSummary: string;
}

export interface SliceProjectionSummary {
  mode: SliceProjectionMode;
  selectionRule: SliceSelectionRule;
  primaryW: number;
  comparisonW: number;
  adjacentPastW: number;
  adjacentFutureW: number;
  sliceThicknessW: number;
  lambdaW: number;
  maxFlockDeltaWMeso: number;
  maxFlockDeltaWMacro: number;
  perceptionMaxDeltaW: number;
  primaryCount: number;
  secondaryCount: number;
  echoCount: number;
  visualOverlapNonInteractingCount: number;
  separatedButInteractingCount: number;
}

export function clampSliceThicknessW(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_PROJECTION_CONFIG.sliceThicknessW;
  return Math.max(1.0, Math.min(50.0, value));
}

export function clampAdjacentStepW(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_PROJECTION_CONFIG.adjacentStepW;
  return Math.max(2.0, Math.min(45.0, value));
}

export function clampComparisonOffsetW(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_PROJECTION_CONFIG.comparisonOffsetW;
  return Math.max(-50.0, Math.min(50.0, value));
}

/**
 * Evaluates raw normalized falloff in [0, 1] for toroidal offset `dw` against `halfWidth`
 * according to the configured slice selection rule.
 */
export function evaluateSliceRuleFalloff(
  dw: number,
  halfWidth: number,
  rule: SliceSelectionRule = 'quadratic'
): number {
  if (!Number.isFinite(dw)) return 0;
  const absDw = dw < 0 ? -dw : dw;
  if (!Number.isFinite(halfWidth) || halfWidth <= 0) {
    return absDw === 0 ? 1.0 : 0.0;
  }
  if (absDw >= halfWidth) {
    return 0.0;
  }
  if (rule === 'hard_band') {
    return 1.0;
  }
  if (rule === 'gaussian') {
    const sigma = Math.max(0.25, halfWidth * 0.45);
    const z = absDw / sigma;
    return Math.exp(-0.5 * z * z);
  }
  // Canonical 'quadratic' rule (1 - (dw/W)^2) matching temporalSliceAlpha
  return temporalSliceAlpha(absDw, halfWidth, 0.0);
}

/**
 * Evaluates projection alpha, band role, and normalized signed visual cue for any entity at `entityW`
 * relative to the local observation coordinate `refW` (which already includes Chrono-Lens shift if active).
 * Pure and zero-allocation when caller provides optional `out` target object.
 */
export function evaluateSliceProjection(
  entityW: number,
  refW: number,
  config: ProjectionConfig,
  showTemporalEchoes: boolean,
  echoFloor: number = 0.06,
  periodW: number = CANONICAL_W_PERIOD,
  out?: SliceProjectionSample
): SliceProjectionSample {
  const target: SliceProjectionSample = out ?? {
    alpha: 0,
    band: 'outside',
    signedDwPrimary: 0,
    dwPrimary: 0,
    visualCue: 0,
  };

  const thickness = clampSliceThicknessW(config.sliceThicknessW);
  const signedPrimary = signedDeltaW(refW, entityW, periodW);
  const dwPrimary = signedPrimary < 0 ? -signedPrimary : signedPrimary;
  const minEcho = showTemporalEchoes ? Math.max(0, Math.min(1, echoFloor)) : 0.0;

  target.signedDwPrimary = signedPrimary;
  target.dwPrimary = dwPrimary;

  const primaryFalloff = evaluateSliceRuleFalloff(dwPrimary, thickness, config.selectionRule);

  if (config.mode === 'current_slice') {
    if (primaryFalloff > 0) {
      target.alpha = Math.max(minEcho, primaryFalloff);
      target.band = 'primary';
      target.visualCue = 0;
    } else if (minEcho > 0) {
      target.alpha = minEcho;
      target.band = 'echo';
      target.visualCue = 0;
    } else {
      target.alpha = 0;
      target.band = 'outside';
      target.visualCue = 0;
    }
    return target;
  }

  if (config.mode === 'adjacent_slices') {
    const step = clampAdjacentStepW(config.adjacentStepW);
    const bandHalf = Math.min(thickness, Math.max(2.0, step * 0.48));
    const adjFalloffPrimary = evaluateSliceRuleFalloff(dwPrimary, bandHalf, config.selectionRule);
    const pastW = wrapW(refW - step, 0, periodW);
    const futureW = wrapW(refW + step, 0, periodW);
    const dwPast = toroidalDistanceW(entityW, pastW, periodW);
    const dwFuture = toroidalDistanceW(entityW, futureW, periodW);
    const falloffPast = evaluateSliceRuleFalloff(dwPast, bandHalf, config.selectionRule);
    const falloffFuture = evaluateSliceRuleFalloff(dwFuture, bandHalf, config.selectionRule);

    if (adjFalloffPrimary >= falloffPast && adjFalloffPrimary >= falloffFuture && adjFalloffPrimary > 0) {
      target.alpha = Math.max(minEcho, adjFalloffPrimary);
      target.band = 'primary';
      target.visualCue = 0;
    } else if (falloffPast >= falloffFuture && falloffPast > 0) {
      target.alpha = Math.max(minEcho, 0.72 * falloffPast);
      target.band = 'past_adjacent';
      target.visualCue = -0.65;
    } else if (falloffFuture > 0) {
      target.alpha = Math.max(minEcho, 0.72 * falloffFuture);
      target.band = 'future_adjacent';
      target.visualCue = 0.65;
    } else if (minEcho > 0) {
      target.alpha = minEcho;
      target.band = 'echo';
      target.visualCue = signedPrimary >= 0 ? 0.35 : -0.35;
    } else {
      target.alpha = 0;
      target.band = 'outside';
      target.visualCue = 0;
    }
    return target;
  }

  if (config.mode === 'multi_slice_comparison') {
    const offset = clampComparisonOffsetW(config.comparisonOffsetW);
    const compW = wrapW(refW + offset, 0, periodW);
    const dwComp = toroidalDistanceW(entityW, compW, periodW);
    const compFalloff = evaluateSliceRuleFalloff(dwComp, thickness, config.selectionRule);

    if (primaryFalloff > 0.15 && compFalloff > 0.15) {
      target.alpha = Math.max(primaryFalloff, compFalloff);
      target.band = 'overlap';
      target.visualCue = 0.25;
    } else if (primaryFalloff >= compFalloff && primaryFalloff > 0) {
      target.alpha = Math.max(minEcho, primaryFalloff);
      target.band = 'primary';
      target.visualCue = -0.25;
    } else if (compFalloff > 0) {
      target.alpha = Math.max(minEcho, 0.85 * compFalloff);
      target.band = 'comparison';
      target.visualCue = 0.85;
    } else if (minEcho > 0) {
      target.alpha = minEcho;
      target.band = 'echo';
      target.visualCue = 0;
    } else {
      target.alpha = 0;
      target.band = 'outside';
      target.visualCue = 0;
    }
    return target;
  }

  // 'diagnostic_w': Keep all w-strata legible with continuous signed deltaW cue in [-1, 1]
  const halfPeriod = periodW * 0.5;
  const normSigned = halfPeriod > 0 ? Math.max(-1, Math.min(1, signedPrimary / halfPeriod)) : 0;
  const proximityBoost = 0.52 + 0.48 * Math.max(primaryFalloff, 1.0 - dwPrimary / Math.max(1, halfPeriod));
  target.alpha = Math.max(0.5, Math.min(1.0, proximityBoost));
  target.band = 'diagnostic_all';
  target.visualCue = normSigned;
  return target;
}

export interface ProximityDiagnosisOptions {
  lambdaW?: number;
  periodW?: number;
  mesoNeighborRadius?: number;
  macroNeighborRadius?: number;
  macroClearanceRadius?: number;
  alphaVisibilityThreshold?: number;
}

/**
 * Computes authoritative 3D vs 4D interaction diagnosis between two boids, explicitly distinguishing
 * true 4D coupling from visual 3D projection overlap or w-seam / slice-edge artifacts.
 */
export function diagnoseBoidPairProximity(
  a: Boid4D,
  b: Boid4D,
  options: ProximityDiagnosisOptions = {}
): PairProximityDiagnosis {
  const periodW = options.periodW ?? CANONICAL_W_PERIOD;
  const rawLambda = options.lambdaW ?? CANONICAL_LAMBDA_W;
  const lambdaW = Number.isFinite(rawLambda) && rawLambda > 0 ? rawLambda : 0;
  const mesoRadius = options.mesoNeighborRadius ?? 4.2;
  const macroRadius = options.macroNeighborRadius ?? 6.0;
  const clearanceRadius = options.macroClearanceRadius ?? 5.4;
  const alphaThresh = options.alphaVisibilityThreshold ?? 0.15;

  const isMacroA = a.regime === 'macro_pelagic';
  const isMacroB = b.regime === 'macro_pelagic';
  const mixedRegime = isMacroA !== isMacroB;

  const interactionRadius = isMacroA && isMacroB
    ? macroRadius
    : mixedRegime
    ? clearanceRadius
    : mesoRadius;

  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const dz = b.z - a.z;
  const d3 = Math.hypot(dx, dy, dz);
  const sDw = signedDeltaW(a.w, b.w, periodW);
  const dw = sDw < 0 ? -sDw : sDw;
  const naiveLinearDeltaW = Math.abs(b.w - a.w);
  const weightedWContribution = Math.sqrt(lambdaW) * dw;
  const d4 = distance4D(a.x, a.y, a.z, a.w, b.x, b.y, b.z, b.w, lambdaW, periodW);

  const maxDeltaWForInteraction =
    lambdaW > 0 ? interactionRadius / Math.sqrt(lambdaW) : periodW * 0.5;

  const visualOverlap3D = d3 <= interactionRadius;
  const interactsIn4D = d4 < interactionRadius;
  const visuallyCoPresent = a.temporalAlpha >= alphaThresh && b.temporalAlpha >= alphaThresh;
  const withinPerceptionSlice = dw * CANONICAL_LAMBDA_W <= CANONICAL_PERCEPTION_WEIGHTED_W_CUTOFF;

  const idA = a.id ?? 'boid_a';
  const idB = b.id ?? 'boid_b';
  const nameA = a.id ?? `Species ${a.speciesIndex}`;
  const nameB = b.id ?? `Species ${b.speciesIndex}`;

  let kind: ProximityDiagnosisKind = 'non_interacting';
  let reasonSummary = '';

  const couplingNoun = mixedRegime
    ? 'macro-predator avoidance/swirl'
    : isMacroA
    ? 'macro-pelagic flocking'
    : 'meso schooling';

  if (visualOverlap3D && !interactsIn4D && visuallyCoPresent) {
    kind = 'visual_overlap_non_interacting';
    reasonSummary =
      `Visual projection overlap (d3=${d3.toFixed(2)}m <= R=${interactionRadius.toFixed(1)}m, ` +
      `αA=${a.temporalAlpha.toFixed(2)}, αB=${b.temporalAlpha.toFixed(2)}), ` +
      `but w-separation (Δw=${dw.toFixed(1)}w, √λw·Δw=${weightedWContribution.toFixed(2)}) ` +
      `pushes d4=${d4.toFixed(2)}m >= R=${interactionRadius.toFixed(1)}m — no ${couplingNoun}.`;
  } else if (interactsIn4D && (!visuallyCoPresent || a.temporalAlpha < 0.35 || b.temporalAlpha < 0.35)) {
    kind = 'separated_but_interacting';
    reasonSummary =
      `Visually separated/faded in slice (αA=${a.temporalAlpha.toFixed(2)}, αB=${b.temporalAlpha.toFixed(2)}), ` +
      `yet true 4D proximity d4=${d4.toFixed(2)}m < R=${interactionRadius.toFixed(1)}m (Δw=${dw.toFixed(1)}w) ` +
      `still triggers ${couplingNoun}.`;
  } else if (interactsIn4D && naiveLinearDeltaW > periodW * 0.5 && dw <= maxDeltaWForInteraction) {
    kind = 'separated_but_interacting';
    reasonSummary =
      `Toroidal S^1 wrap seam: linear |wB-wA|=${naiveLinearDeltaW.toFixed(1)}w looks distant, ` +
      `but geodesic Δw=${dw.toFixed(1)}w yields d4=${d4.toFixed(2)}m < R=${interactionRadius.toFixed(1)}m — active ${couplingNoun}.`;
  } else if (interactsIn4D) {
    kind = 'interacting_4d';
    reasonSummary =
      `True 4D proximity: d3=${d3.toFixed(2)}m, Δw=${dw.toFixed(1)}w, d4=${d4.toFixed(2)}m < R=${interactionRadius.toFixed(1)}m ` +
      `— active ${couplingNoun}.`;
  } else if (withinPerceptionSlice && d3 <= 6.5) {
    kind = 'non_interacting';
    reasonSummary =
      `Outside flocking radius (d4=${d4.toFixed(2)}m >= R=${interactionRadius.toFixed(1)}m), ` +
      `within wider perception w-cutoff (Δw=${dw.toFixed(1)}w <= 17.5w).`;
  } else {
    kind = 'non_interacting';
    reasonSummary = visualOverlap3D
      ? `Close in 3D (d3=${d3.toFixed(2)}m) but separated in w (Δw=${dw.toFixed(1)}w) and outside active visibility slice.`
      : `Separated in both 3D and w (d3=${d3.toFixed(2)}m, Δw=${dw.toFixed(1)}w, d4=${d4.toFixed(2)}m).`;
  }

  return {
    idA,
    idB,
    nameA,
    nameB,
    regimeA: a.regime,
    regimeB: b.regime,
    wA: a.w,
    wB: b.w,
    alphaA: a.temporalAlpha,
    alphaB: b.temporalAlpha,
    spatialDistance3D: d3,
    toroidalDeltaW: dw,
    signedDeltaW: sDw,
    naiveLinearDeltaW,
    lambdaW,
    weightedWContribution,
    distance4D: d4,
    interactionRadius,
    maxDeltaWForInteraction,
    visuallyCoPresent,
    visualOverlap3D,
    interactsIn4D,
    withinPerceptionSlice,
    kind,
    reasonSummary,
  };
}

export interface MismatchScanResult {
  visualOverlapNonInteracting: PairProximityDiagnosis[];
  separatedButInteracting: PairProximityDiagnosis[];
  interacting4DCount: number;
}

/**
 * Scans the current population for pairs illustrating 3D projection overlap without interaction
 * and visually separated / seam-wrapped pairs that actively interact in 4D.
 */
export function scanProjectionMismatches(
  boids: ReadonlyArray<Boid4D>,
  options: ProximityDiagnosisOptions & { maxPairsPerCategory?: number } = {}
): MismatchScanResult {
  const maxPairs = options.maxPairsPerCategory ?? 6;
  const visualOverlapNonInteracting: PairProximityDiagnosis[] = [];
  const separatedButInteracting: PairProximityDiagnosis[] = [];
  let interacting4DCount = 0;

  const n = boids.length;
  const maxSearchRadius = options.macroNeighborRadius ?? 6.0;

  for (let i = 0; i < n; i++) {
    const a = boids[i];
    for (let j = i + 1; j < n; j++) {
      const b = boids[j];
      const dx = b.x - a.x;
      if (dx > maxSearchRadius || dx < -maxSearchRadius) continue;
      const dy = b.y - a.y;
      if (dy > maxSearchRadius || dy < -maxSearchRadius) continue;
      const dz = b.z - a.z;
      if (dz > maxSearchRadius || dz < -maxSearchRadius) continue;

      const diag = diagnoseBoidPairProximity(a, b, options);
      if (diag.kind === 'visual_overlap_non_interacting') {
        if (visualOverlapNonInteracting.length < maxPairs) {
          visualOverlapNonInteracting.push(diag);
        }
      } else if (diag.kind === 'separated_but_interacting') {
        if (separatedButInteracting.length < maxPairs) {
          separatedButInteracting.push(diag);
        }
      } else if (diag.kind === 'interacting_4d') {
        interacting4DCount++;
      }
    }
  }

  // Sort mismatches by most diagnostic (smallest d3 overlap with largest dw, or strongest 4D coupling while ghosted/wrapped)
  visualOverlapNonInteracting.sort((p, q) => p.spatialDistance3D - q.spatialDistance3D);
  separatedButInteracting.sort((p, q) => p.distance4D - q.distance4D);

  return {
    visualOverlapNonInteracting,
    separatedButInteracting,
    interacting4DCount,
  };
}

/**
 * Evaluates all pairs involving one focal organism, sorted to surface interacting partners
 * and nearby visual-overlap non-interacting passersby.
 */
export function diagnoseOrganismNeighborhood(
  focal: Boid4D,
  boids: ReadonlyArray<Boid4D>,
  options: ProximityDiagnosisOptions & { maxSpatialRadius?: number } = {}
): PairProximityDiagnosis[] {
  const maxR = options.maxSpatialRadius ?? 6.5;
  const results: PairProximityDiagnosis[] = [];

  for (let i = 0; i < boids.length; i++) {
    const other = boids[i];
    if (other === focal || (focal.id && other.id === focal.id)) continue;
    const dx = other.x - focal.x;
    if (dx > maxR || dx < -maxR) continue;
    const dy = other.y - focal.y;
    if (dy > maxR || dy < -maxR) continue;
    const dz = other.z - focal.z;
    if (dz > maxR || dz < -maxR) continue;
    if (Math.hypot(dx, dy, dz) > maxR) continue;

    results.push(diagnoseBoidPairProximity(focal, other, options));
  }

  results.sort((a, b) => {
    const rank = (k: ProximityDiagnosisKind): number =>
      k === 'visual_overlap_non_interacting'
        ? 0
        : k === 'separated_but_interacting'
        ? 1
        : k === 'interacting_4d'
        ? 2
        : 3;
    const rDiff = rank(a.kind) - rank(b.kind);
    if (rDiff !== 0) return rDiff;
    return a.spatialDistance3D - b.spatialDistance3D;
  });

  return results;
}
