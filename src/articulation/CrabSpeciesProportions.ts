/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Species- and leg-specific proportion records for CRAB-1.2.
 * Separates direct thorax-normalised measurements (Vidal-Gadea et al., 2008)
 * from project-authored segment approximations, comparative fifth-pereiopod
 * morphology (Schmidt et al., 2020), and uniform visual presentation scaling.
 */

import type { CanonicalBrachyuranPodomereId } from './Anatomy';
import {
  CRAB_LEG_LENGTH_SCALE,
  CRAB_PODOMERE_LENGTHS,
  CRAB_TOTAL_LEG_LENGTH,
} from './CrabLegArticulation';

export interface MeasuredProportion {
  readonly mean: number;
  readonly sd: number;
  readonly unit: 'thorax_normalised_length';
  readonly sourceLocator: string;
}

export type ProportionEvidenceStatus =
  | 'direct_measurement'
  | 'comparative_trimmed_approximation'
  | 'project_heuristic'
  | 'excluded_by_source';

export interface PodomereProportionRecord {
  readonly podomere: CanonicalBrachyuranPodomereId;
  readonly runtimeLength: number;
  readonly measuredSourceValue: MeasuredProportion | null;
  readonly status: ProportionEvidenceStatus;
  readonly note: string;
}

export interface LegPairMorphologyNote {
  readonly pairIndex: number;
  readonly anatomicalLabel: string;
  readonly locomotorRole: 'walking_pereopod' | 'walking_and_swimming_specialised';
  readonly measuredProportionStatus: 'tabulated_in_source' | 'pooled_from_L5_approximation' | 'unvalidated_placeholder';
  readonly note: string;
}

export interface CrabSpeciesProportionProfile {
  readonly speciesId: 'shore_crab' | 'hermit_crab';
  readonly taxonLabel: string;
  readonly infraorder: 'Brachyura' | 'Anomura';
  readonly walkingLegPairCount: number;
  readonly presentationScale: number;
  readonly unscaledTotalLength: number;
  readonly scaledTotalLength: number;
  readonly presentationReachDeltaFraction: number;
  readonly brachyuranValidationApplicable: boolean;
  readonly podomeres: Readonly<Record<CanonicalBrachyuranPodomereId, PodomereProportionRecord>>;
  readonly legPairs: readonly LegPairMorphologyNote[];
  readonly comparativeReferences: readonly string[];
  readonly scalingAssessment: string;
}

const VIDAL_GADEA_2008_SEC33 =
  'https://doi.org/10.1016/j.asd.2007.06.002 (Section 3.3, p. 103, Carcinus maenas L5)';
const SCHMIDT_2020_P5 =
  'https://doi.org/10.1002/jmor.21268 (Comparative 3D fifth-pereiopod morphology in swimming vs non-swimming crabs)';
const CHAPPLE_2012_BOUNDARY =
  'https://doi.org/10.1016/j.asd.2011.11.004 (Anomuran shell-carrying boundary; brachyuran ratios do not validate Pagurus)';

/**
 * Direct thorax-normalised L5 measurements extracted from Vidal-Gadea et al. (2008), p. 103.
 * Coxa, basiischium, and dactylus remain explicitly null because the source excluded them
 * from its segment-length comparison (internal CB musculature / unmuscled dactylus).
 */
export const CARCINUS_L5_THORAX_NORMALISED_PROPORTIONS: Readonly<
  Record<CanonicalBrachyuranPodomereId, MeasuredProportion | null>
> = {
  coxa: null,
  basiischium: null,
  merus: {
    mean: 0.34,
    sd: 0.03,
    unit: 'thorax_normalised_length',
    sourceLocator: VIDAL_GADEA_2008_SEC33,
  },
  carpus: {
    mean: 0.09,
    sd: 0.01,
    unit: 'thorax_normalised_length',
    sourceLocator: VIDAL_GADEA_2008_SEC33,
  },
  propodus: {
    mean: 0.23,
    sd: 0.02,
    unit: 'thorax_normalised_length',
    sourceLocator: VIDAL_GADEA_2008_SEC33,
  },
  dactylus: null,
} as const;

export const CARCINUS_L5_SWIMMING_SPECIALISATION_NOTE =
  'Vidal-Gadea et al. (2008) identify Carcinus maenas L5 as shorter, wider, and specialised for swimming relative to L2-L4; Schmidt et al. (2020) document distinct 3D fifth-pereiopod kinematics across swimming and non-swimming brachyurans. Runtime currently reuses one pooled proportion vector across pairs 0-3 as an explicitly labelled approximation.';

const SHORE_CRAB_PODOMERES: Readonly<Record<CanonicalBrachyuranPodomereId, PodomereProportionRecord>> = {
  coxa: {
    podomere: 'coxa',
    runtimeLength: CRAB_PODOMERE_LENGTHS.coxa,
    measuredSourceValue: null,
    status: 'excluded_by_source',
    note: 'Excluded from Vidal-Gadea et al. (2008) segment comparison; authored at 0.14 model units.',
  },
  basiischium: {
    podomere: 'basiischium',
    runtimeLength: CRAB_PODOMERE_LENGTHS.basiischium,
    measuredSourceValue: null,
    status: 'project_heuristic',
    note: 'No tabulated Carcinus thorax-normalised ratio in cited register; authored at 0.11 model units.',
  },
  merus: {
    podomere: 'merus',
    runtimeLength: CRAB_PODOMERE_LENGTHS.merus,
    measuredSourceValue: CARCINUS_L5_THORAX_NORMALISED_PROPORTIONS.merus,
    status: 'comparative_trimmed_approximation',
    note: 'Source L5 mean is 0.34 ± 0.03; runtime uses 0.32 (-0.02 trim, within 1 SD) pooled across L2-L5.',
  },
  carpus: {
    podomere: 'carpus',
    runtimeLength: CRAB_PODOMERE_LENGTHS.carpus,
    measuredSourceValue: CARCINUS_L5_THORAX_NORMALISED_PROPORTIONS.carpus,
    status: 'direct_measurement',
    note: 'Matches reported L5 thorax-normalised mean 0.09 ± 0.01; transferred across L2-L5 as approximation.',
  },
  propodus: {
    podomere: 'propodus',
    runtimeLength: CRAB_PODOMERE_LENGTHS.propodus,
    measuredSourceValue: CARCINUS_L5_THORAX_NORMALISED_PROPORTIONS.propodus,
    status: 'direct_measurement',
    note: 'Matches reported L5 thorax-normalised mean 0.23 ± 0.02; transferred across L2-L5 as approximation.',
  },
  dactylus: {
    podomere: 'dactylus',
    runtimeLength: CRAB_PODOMERE_LENGTHS.dactylus,
    measuredSourceValue: null,
    status: 'excluded_by_source',
    note: 'Excluded from Vidal-Gadea et al. (2008) comparison (unmuscled terminal segment); authored at 0.26 model units.',
  },
};

const HERMIT_CRAB_PODOMERES: Readonly<Record<CanonicalBrachyuranPodomereId, PodomereProportionRecord>> = {
  coxa: {
    podomere: 'coxa',
    runtimeLength: CRAB_PODOMERE_LENGTHS.coxa,
    measuredSourceValue: null,
    status: 'project_heuristic',
    note: 'Anomuran placeholder reusing shore-crab length; not validated against Pagurus morphometry.',
  },
  basiischium: {
    podomere: 'basiischium',
    runtimeLength: CRAB_PODOMERE_LENGTHS.basiischium,
    measuredSourceValue: null,
    status: 'project_heuristic',
    note: 'Anomuran placeholder reusing shore-crab length; not validated against Pagurus morphometry.',
  },
  merus: {
    podomere: 'merus',
    runtimeLength: CRAB_PODOMERE_LENGTHS.merus,
    measuredSourceValue: null,
    status: 'project_heuristic',
    note: 'Anomuran placeholder; brachyuran L5 merus measurement does not validate anomurans.',
  },
  carpus: {
    podomere: 'carpus',
    runtimeLength: CRAB_PODOMERE_LENGTHS.carpus,
    measuredSourceValue: null,
    status: 'project_heuristic',
    note: 'Anomuran placeholder; brachyuran L5 carpus measurement does not validate anomurans.',
  },
  propodus: {
    podomere: 'propodus',
    runtimeLength: CRAB_PODOMERE_LENGTHS.propodus,
    measuredSourceValue: null,
    status: 'project_heuristic',
    note: 'Anomuran placeholder; brachyuran L5 propodus measurement does not validate anomurans.',
  },
  dactylus: {
    podomere: 'dactylus',
    runtimeLength: CRAB_PODOMERE_LENGTHS.dactylus,
    measuredSourceValue: null,
    status: 'project_heuristic',
    note: 'Anomuran placeholder; not validated against Pagurus morphometry.',
  },
};

const SCALED_TOTAL = CRAB_TOTAL_LEG_LENGTH * CRAB_LEG_LENGTH_SCALE;

export const CRAB_LEG_PROPORTION_PROFILES: Readonly<Record<'shore_crab' | 'hermit_crab', CrabSpeciesProportionProfile>> = {
  shore_crab: {
    speciesId: 'shore_crab',
    taxonLabel: 'Carcinus maenas (reference model)',
    infraorder: 'Brachyura',
    walkingLegPairCount: 4,
    presentationScale: CRAB_LEG_LENGTH_SCALE,
    unscaledTotalLength: CRAB_TOTAL_LEG_LENGTH,
    scaledTotalLength: SCALED_TOTAL,
    presentationReachDeltaFraction: CRAB_LEG_LENGTH_SCALE - 1,
    brachyuranValidationApplicable: true,
    podomeres: SHORE_CRAB_PODOMERES,
    legPairs: [
      {
        pairIndex: 0,
        anatomicalLabel: 'L2 (first walking pereopod)',
        locomotorRole: 'walking_pereopod',
        measuredProportionStatus: 'pooled_from_L5_approximation',
        note: 'Pair-specific L2 lengths are not tabulated in Vidal-Gadea et al. (2008).',
      },
      {
        pairIndex: 1,
        anatomicalLabel: 'L3 (second walking pereopod)',
        locomotorRole: 'walking_pereopod',
        measuredProportionStatus: 'pooled_from_L5_approximation',
        note: 'Pair-specific L3 lengths are not tabulated in Vidal-Gadea et al. (2008).',
      },
      {
        pairIndex: 2,
        anatomicalLabel: 'L4 (third walking pereopod)',
        locomotorRole: 'walking_pereopod',
        measuredProportionStatus: 'pooled_from_L5_approximation',
        note: 'Pair-specific L4 lengths are not tabulated in Vidal-Gadea et al. (2008); Fig. 1B dynamic trace is L4 leading.',
      },
      {
        pairIndex: 3,
        anatomicalLabel: 'L5 (fourth walking / fifth thoracic pereopod)',
        locomotorRole: 'walking_and_swimming_specialised',
        measuredProportionStatus: 'tabulated_in_source',
        note: CARCINUS_L5_SWIMMING_SPECIALISATION_NOTE,
      },
    ],
    comparativeReferences: [VIDAL_GADEA_2008_SEC33, SCHMIDT_2020_P5],
    scalingAssessment:
      `Uniform coxa root scale ${CRAB_LEG_LENGTH_SCALE} reduces unscaled reach ${CRAB_TOTAL_LEG_LENGTH.toFixed(2)} -> ${SCALED_TOTAL.toFixed(3)} (-8.0%), preserving every internal podomere ratio identically while keeping carapace visually dominant. This reduces inward/outward radial margin uniformly and must be accounted for before comparing against unscaled thorax-normalised workspace plots.`,
  },
  hermit_crab: {
    speciesId: 'hermit_crab',
    taxonLabel: 'Pagurus-like Anomura (placeholder only)',
    infraorder: 'Anomura',
    walkingLegPairCount: 3,
    presentationScale: CRAB_LEG_LENGTH_SCALE,
    unscaledTotalLength: CRAB_TOTAL_LEG_LENGTH,
    scaledTotalLength: SCALED_TOTAL,
    presentationReachDeltaFraction: CRAB_LEG_LENGTH_SCALE - 1,
    brachyuranValidationApplicable: false,
    podomeres: HERMIT_CRAB_PODOMERES,
    legPairs: [
      {
        pairIndex: 0,
        anatomicalLabel: 'P2 (anterior walking pereopod placeholder)',
        locomotorRole: 'walking_pereopod',
        measuredProportionStatus: 'unvalidated_placeholder',
        note: 'Kept outside brachyuran validation ledger.',
      },
      {
        pairIndex: 1,
        anatomicalLabel: 'P3 (posterior walking pereopod placeholder)',
        locomotorRole: 'walking_pereopod',
        measuredProportionStatus: 'unvalidated_placeholder',
        note: 'Kept outside brachyuran validation ledger.',
      },
      {
        pairIndex: 2,
        anatomicalLabel: 'P4 (reduced pereopod placeholder)',
        locomotorRole: 'walking_pereopod',
        measuredProportionStatus: 'unvalidated_placeholder',
        note: 'Runtime builds 3 pairs; biological anomuran shell-carrying specialization requires a dedicated programme.',
      },
    ],
    comparativeReferences: [CHAPPLE_2012_BOUNDARY],
    scalingAssessment:
      'Hermit crab shares the shore-crab presentation scale as a temporary visual placeholder only; no anomuran reach or proportion fidelity is claimed.',
  },
} as const;

export function getScaledPodomereLength(
  podomere: CanonicalBrachyuranPodomereId,
  species: 'shore_crab' | 'hermit_crab' = 'shore_crab',
  rootScale = 1
): number {
  const profile = CRAB_LEG_PROPORTION_PROFILES[species];
  return profile.podomeres[podomere].runtimeLength * profile.presentationScale * rootScale;
}

export function validateProportionProfile(profile: CrabSpeciesProportionProfile): string[] {
  const errors: string[] = [];
  const expectedPodomeres: CanonicalBrachyuranPodomereId[] = [
    'coxa',
    'basiischium',
    'merus',
    'carpus',
    'propodus',
    'dactylus',
  ];
  let sum = 0;
  for (const id of expectedPodomeres) {
    const rec = profile.podomeres[id];
    if (!rec || !Number.isFinite(rec.runtimeLength) || rec.runtimeLength <= 0) {
      errors.push(`Invalid runtimeLength for podomere '${id}' in species '${profile.speciesId}'`);
      continue;
    }
    sum += rec.runtimeLength;
    if (rec.measuredSourceValue) {
      const { mean, sd, sourceLocator } = rec.measuredSourceValue;
      if (!Number.isFinite(mean) || mean <= 0 || !Number.isFinite(sd) || sd < 0 || !sourceLocator.trim()) {
        errors.push(`Invalid measuredSourceValue for '${id}' in species '${profile.speciesId}'`);
      }
      if (!profile.brachyuranValidationApplicable) {
        errors.push(`Non-brachyuran profile '${profile.speciesId}' must not attach brachyuran measuredSourceValue to '${id}'`);
      }
    } else if (rec.status === 'direct_measurement' || rec.status === 'comparative_trimmed_approximation') {
      errors.push(`Podomere '${id}' claims measured status '${rec.status}' without measuredSourceValue`);
    }
  }
  if (Math.abs(sum - profile.unscaledTotalLength) > 1e-9) {
    errors.push(`Sum of podomere lengths (${sum}) does not match unscaledTotalLength (${profile.unscaledTotalLength})`);
  }
  if (Math.abs(profile.unscaledTotalLength * profile.presentationScale - profile.scaledTotalLength) > 1e-9) {
    errors.push(`scaledTotalLength mismatch for '${profile.speciesId}'`);
  }
  if (profile.legPairs.length !== profile.walkingLegPairCount) {
    errors.push(`legPairs length (${profile.legPairs.length}) !== walkingLegPairCount (${profile.walkingLegPairCount})`);
  }
  return errors;
}
