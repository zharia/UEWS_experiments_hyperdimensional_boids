/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { SeededRandom } from '../../core/random/SeededRandom';

export type HeritableTraitKey =
  | 'perceptionRangeScale'
  | 'locomotionEfficiency'
  | 'metabolicDemandScale';

export interface HeritableTraitVector {
  /** Multiplier on baseline visual & auditory/lateral-line sensory reach. */
  perceptionRangeScale: number;
  /** Efficiency divisor on speed-coupled locomotion metabolic cost (>1 = cheaper swimming). */
  locomotionEfficiency: number;
  /** Multiplier on baseline basal metabolic expenditure (<1 = lower maintenance burn). */
  metabolicDemandScale: number;
}

export interface HeritableTraitBounds {
  min: number;
  max: number;
  defaultValue: number;
  label: string;
}

export const HERITABLE_TRAIT_BOUNDS: Record<HeritableTraitKey, HeritableTraitBounds> = {
  perceptionRangeScale: {
    min: 0.65,
    max: 1.45,
    defaultValue: 1.0,
    label: 'Perception Range Scale',
  },
  locomotionEfficiency: {
    min: 0.70,
    max: 1.40,
    defaultValue: 1.0,
    label: 'Locomotion Efficiency',
  },
  metabolicDemandScale: {
    min: 0.70,
    max: 1.40,
    defaultValue: 1.0,
    label: 'Metabolic Demand Scale',
  },
};

export const DEFAULT_HERITABLE_TRAITS: HeritableTraitVector = {
  perceptionRangeScale: HERITABLE_TRAIT_BOUNDS.perceptionRangeScale.defaultValue,
  locomotionEfficiency: HERITABLE_TRAIT_BOUNDS.locomotionEfficiency.defaultValue,
  metabolicDemandScale: HERITABLE_TRAIT_BOUNDS.metabolicDemandScale.defaultValue,
};

export interface InheritanceConfig {
  /** Probability [0, 1] that a given trait locus undergoes bounded mutation per birth. */
  mutationProbability: number;
  /** Maximum single-generation signed mutation magnitude around mid-parent value. */
  maxMutationStep: number;
}

export const DEFAULT_INHERITANCE_CONFIG: InheritanceConfig = {
  mutationProbability: 0.75,
  maxMutationStep: 0.08,
};

export interface AgentLineageRecord {
  generation: number;
  parentIds: [string, string] | null;
  lineageRootId: string;
  birthTimeSeconds: number;
  birthHabitatId?: string;
}

export interface TraitInheritanceResult {
  traits: HeritableTraitVector;
  mutatedKeys: HeritableTraitKey[];
  deltasFromMidParent: HeritableTraitVector;
}

export interface TraitStatSummary {
  mean: number;
  stdDev: number;
  min: number;
  max: number;
}

export interface HeritableTraitPopulationSummary {
  liveCount: number;
  founderCount: number;
  descendantCount: number;
  distinctLineageRoots: number;
  maxGeneration: number;
  meanGeneration: number;
  traits: Record<HeritableTraitKey, TraitStatSummary>;
}

const ALL_TRAIT_KEYS: HeritableTraitKey[] = [
  'perceptionRangeScale',
  'locomotionEfficiency',
  'metabolicDemandScale',
];

export function clampHeritableTrait(key: HeritableTraitKey, value: number): number {
  const bounds = HERITABLE_TRAIT_BOUNDS[key];
  if (!Number.isFinite(value)) return bounds.defaultValue;
  return Math.max(bounds.min, Math.min(bounds.max, value));
}

export function normalizeHeritableTraits(
  partial?: Partial<HeritableTraitVector> | null
): HeritableTraitVector {
  return {
    perceptionRangeScale: clampHeritableTrait(
      'perceptionRangeScale',
      partial?.perceptionRangeScale ?? DEFAULT_HERITABLE_TRAITS.perceptionRangeScale
    ),
    locomotionEfficiency: clampHeritableTrait(
      'locomotionEfficiency',
      partial?.locomotionEfficiency ?? DEFAULT_HERITABLE_TRAITS.locomotionEfficiency
    ),
    metabolicDemandScale: clampHeritableTrait(
      'metabolicDemandScale',
      partial?.metabolicDemandScale ?? DEFAULT_HERITABLE_TRAITS.metabolicDemandScale
    ),
  };
}

/**
 * Computes offspring heritable traits from biparental mid-parent value plus
 * deterministic zero-mean triangular mutation bounded strictly to [-maxMutationStep, +maxMutationStep]
 * and clamped to canonical trait bounds.
 */
export function inheritHeritableTraits(
  parentATraits: HeritableTraitVector,
  parentBTraits: HeritableTraitVector,
  random: Pick<SeededRandom, 'next'>,
  config: Partial<InheritanceConfig> = {}
): TraitInheritanceResult {
  const mutProb = Math.max(
    0,
    Math.min(1, config.mutationProbability ?? DEFAULT_INHERITANCE_CONFIG.mutationProbability)
  );
  const maxStep = Math.max(
    0,
    config.maxMutationStep ?? DEFAULT_INHERITANCE_CONFIG.maxMutationStep
  );

  const traits: HeritableTraitVector = { ...DEFAULT_HERITABLE_TRAITS };
  const deltas: HeritableTraitVector = {
    perceptionRangeScale: 0,
    locomotionEfficiency: 0,
    metabolicDemandScale: 0,
  };
  const mutatedKeys: HeritableTraitKey[] = [];

  for (const key of ALL_TRAIT_KEYS) {
    const midParent = 0.5 * (clampHeritableTrait(key, parentATraits[key]) + clampHeritableTrait(key, parentBTraits[key]));
    let delta = 0;
    if (maxStep > 0 && mutProb > 0 && random.next() < mutProb) {
      // Zero-mean symmetric triangular distribution in [-maxStep, +maxStep]
      delta = (random.next() - random.next()) * maxStep;
    }
    const clamped = clampHeritableTrait(key, midParent + delta);
    traits[key] = clamped;
    deltas[key] = clamped - midParent;
    if (Math.abs(delta) > 1e-12) {
      mutatedKeys.push(key);
    }
  }

  return { traits, mutatedKeys, deltasFromMidParent: deltas };
}

export function summarizeHeritableTraitPopulation(
  agents: readonly {
    lifecycle: string;
    heritableTraits: HeritableTraitVector;
    lineage: AgentLineageRecord;
  }[]
): HeritableTraitPopulationSummary {
  const living = agents.filter((a) => a.lifecycle !== 'dead');
  const n = living.length;
  const emptyStat = (): TraitStatSummary => ({ mean: 1, stdDev: 0, min: 1, max: 1 });

  if (n === 0) {
    return {
      liveCount: 0,
      founderCount: 0,
      descendantCount: 0,
      distinctLineageRoots: 0,
      maxGeneration: 0,
      meanGeneration: 0,
      traits: {
        perceptionRangeScale: emptyStat(),
        locomotionEfficiency: emptyStat(),
        metabolicDemandScale: emptyStat(),
      },
    };
  }

  let founderCount = 0;
  let descendantCount = 0;
  let maxGeneration = 0;
  let generationSum = 0;
  const roots = new Set<string>();

  for (const agent of living) {
    const gen = Number.isFinite(agent.lineage.generation) ? agent.lineage.generation : 0;
    generationSum += gen;
    if (gen > maxGeneration) maxGeneration = gen;
    if (gen === 0) founderCount++;
    else descendantCount++;
    if (agent.lineage.lineageRootId) {
      roots.add(agent.lineage.lineageRootId);
    }
  }

  const traitStats = {} as Record<HeritableTraitKey, TraitStatSummary>;
  for (const key of ALL_TRAIT_KEYS) {
    let sum = 0;
    let min = Infinity;
    let max = -Infinity;
    for (const agent of living) {
      const val = clampHeritableTrait(key, agent.heritableTraits[key]);
      sum += val;
      if (val < min) min = val;
      if (val > max) max = val;
    }
    const mean = sum / n;
    let sqDiff = 0;
    for (const agent of living) {
      const val = clampHeritableTrait(key, agent.heritableTraits[key]);
      const d = val - mean;
      sqDiff += d * d;
    }
    traitStats[key] = {
      mean,
      stdDev: Math.sqrt(sqDiff / n),
      min,
      max,
    };
  }

  return {
    liveCount: n,
    founderCount,
    descendantCount,
    distinctLineageRoots: roots.size,
    maxGeneration,
    meanGeneration: generationSum / n,
    traits: traitStats,
  };
}
