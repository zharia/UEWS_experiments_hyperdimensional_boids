/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Validation comparison descriptor and parameter sensitivity runner for
 * CRAB-5.1 and CRAB-5.2. Keeps empirical comparisons explicitly marked
 * unavailable where digitised datasets remain pending (zero fabricated curves).
 */

import { CRAB_GAIT_CONFIG, getCrabGaitDistanceCoefficient, getCrabLegSwingFraction } from '../simulation/crabGait';
import { CRAB_LEG_LENGTH_SCALE, CRAB_PODOMERE_LENGTHS, CRAB_TOTAL_LEG_LENGTH } from './CrabLegArticulation';
import { DEFAULT_CRAB_PHASE_FEEDBACK_CONFIG, CrabInterLegPhaseFeedbackController } from '../simulation/crabPhaseFeedback';
import { DEFAULT_CRAB_SENSORY_THRESHOLDS, CrabSensoryProxyModel } from './CrabSensoryModel';
import type { CrabLegContactSample } from './CrabContactMetrics';

export interface EmpiricalDatasetComparisonSlot {
  readonly datasetId: string;
  readonly sourceLocator: string;
  readonly status: 'excluded_pending_digitisation' | 'compared';
  readonly coordinateFrameAlignmentNote: string;
  readonly reason: string;
}

export interface SensitivitySweepResult {
  readonly parameter: string;
  readonly values: readonly number[];
  readonly outputMetric: string;
  readonly outputs: readonly number[];
  readonly sensitivityRange: number;
  readonly classification: 'robust' | 'heuristic_sensitive';
}

export interface CrabValidationSummary {
  readonly fidelityLabel: 'literature-informed, contact-proxy-capable kinematic crab locomotion approximation';
  readonly isForceResolvedNeuromechanics: false;
  readonly empiricalComparisons: readonly EmpiricalDatasetComparisonSlot[];
  readonly sensitivitySweeps: readonly SensitivitySweepResult[];
  readonly speciesBoundary: {
    readonly validatedTargetTaxon: 'Carcinus maenas';
    readonly excludedFromBrachyuranClaims: readonly ['hermit_crab (Anomura)'];
  };
}

export function runCrabSensitivitySweeps(): readonly SensitivitySweepResult[] {
  // 1. Presentation scaling vs scaled reach
  const scaleValues = [0.85, 0.90, CRAB_LEG_LENGTH_SCALE, 0.96, 1.0];
  const scaleOutputs = scaleValues.map((s) => CRAB_TOTAL_LEG_LENGTH * s);

  // 2. ROM endpoint split shift (does not change total width, measures midpoint drift)
  const splitOffsets = [-0.25, -0.20, -0.15, -0.10, -0.05];
  const bmWidth = 26 * Math.PI / 180;
  const splitMidpoints = splitOffsets.map((lo) => lo + bmWidth * 0.5);

  // 3. Stride scale vs clamped duty factor
  const strideScales = [0.90, 0.94, 1.0, 1.06, 1.12];
  const swingOutputs = strideScales.map((s) =>
    getCrabLegSwingFraction(CRAB_GAIT_CONFIG.shore_crab.swingFraction, s)
  );

  // 4. Distance-coupled phase coefficient vs stride length
  const strideLengths = [0.28, 0.32, CRAB_GAIT_CONFIG.shore_crab.strideLength, 0.38, 0.42];
  const coeffOutputs = strideLengths.map((len) =>
    getCrabGaitDistanceCoefficient({
      strideLength: len,
      swingFraction: CRAB_GAIT_CONFIG.shore_crab.swingFraction,
    })
  );

  // 5. Phase feedback recovery peak under single-leg lost contact
  const gains = [0.005, 0.015, DEFAULT_CRAB_PHASE_FEEDBACK_CONFIG.lossOrSlipDelayGain, 0.04, 0.06];
  const peakOffsets = gains.map((gain) => {
    const sensory = new CrabSensoryProxyModel(DEFAULT_CRAB_SENSORY_THRESHOLDS);
    const feedback = new CrabInterLegPhaseFeedbackController({
      ...DEFAULT_CRAB_PHASE_FEEDBACK_CONFIG,
      lossOrSlipDelayGain: gain,
    });
    const baseSample = (side: -1 | 1, pairIndex: number, lost: boolean): CrabLegContactSample => ({
      chainName: `leg.${side}.${pairIndex}`,
      side,
      pairIndex,
      inSwing: false,
      tipWorld: [0, lost ? 0.2 : 0, 0],
      targetWorld: [0, 0, 0],
      anchorWorld: [0, 0, 0],
      substrateY: 0,
      clearanceY: lost ? 0.2 : 0,
      penetrationDepth: 0,
      geometricContact: !lost,
      tipToTargetError: lost ? 0.2 : 0,
      tipToAnchorError: lost ? 0.2 : 0,
      tangentialSlip: 0,
      normalLoadProxy: lost ? 0 : 0.6,
    });
    const samples: CrabLegContactSample[] = [];
    for (const side of [-1, 1] as const) {
      for (let pair = 0; pair < 4; pair++) {
        samples.push(baseSample(side, pair, side === -1 && pair === 1));
      }
    }
    let peak = 0;
    for (let i = 0; i < 12; i++) {
      const snap = sensory.update(samples, true);
      const res = feedback.update(snap.legs, 1 / 60);
      peak = Math.max(peak, res.maxAbsOffsetCycles);
    }
    return peak;
  });

  // 6. Contact penetration threshold sweep vs load proxy state
  const penThresholds = [0.02, 0.035, 0.05, 0.07, 0.09];
  const penTriggered = penThresholds.map((thr) => {
    const sensory = new CrabSensoryProxyModel({ obstaclePenetrationThreshold: thr });
    const snap = sensory.update([
      {
        chainName: 'leg.-1.0',
        side: -1,
        pairIndex: 0,
        inSwing: true,
        tipWorld: [0, -0.045, 0],
        targetWorld: [0, 0, 0],
        anchorWorld: null,
        substrateY: 0,
        clearanceY: -0.045,
        penetrationDepth: 0.045,
        geometricContact: true,
        tipToTargetError: 0.045,
        tipToAnchorError: null,
        tangentialSlip: 0,
        normalLoadProxy: 0,
      },
    ]);
    return snap.legs[0]!.state === 'obstacle_contact' ? 1 : 0;
  });

  const makeRow = (
    parameter: string,
    values: number[],
    outputMetric: string,
    outputs: number[],
    threshold: number
  ): SensitivitySweepResult => {
    const range = Math.max(...outputs) - Math.min(...outputs);
    return {
      parameter,
      values,
      outputMetric,
      outputs,
      sensitivityRange: range,
      classification: range > threshold ? 'heuristic_sensitive' : 'robust',
    };
  };

  // Sanity tie-in to canonical podomere lengths (prevents unused-import drift).
  void CRAB_PODOMERE_LENGTHS;

  return [
    makeRow('CRAB_LEG_LENGTH_SCALE', scaleValues, 'scaledTotalLegLength', scaleOutputs, 0.08),
    makeRow('BM_lower_endpoint_split_rad', splitOffsets, 'interval_midpoint_rad', splitMidpoints, 0.05),
    makeRow('strideScale', strideScales, 'clamped_swing_fraction', swingOutputs, 0.02),
    makeRow('strideLength', strideLengths, 'phase_distance_coefficient', coeffOutputs, 1.5),
    makeRow('lossOrSlipDelayGain', gains, 'peak_phase_offset_cycles', peakOffsets, 0.02),
    makeRow('obstaclePenetrationThreshold', penThresholds, 'obstacle_contact_detected_flag', penTriggered, 0.5),
  ];
}

export function buildCrabValidationSummary(): CrabValidationSummary {
  return {
    fidelityLabel: 'literature-informed, contact-proxy-capable kinematic crab locomotion approximation',
    isForceResolvedNeuromechanics: false,
    empiricalComparisons: [
      {
        datasetId: 'vidal-gadea-2008-fig1b-carcinus-l4-leading',
        sourceLocator: 'https://doi.org/10.1016/j.asd.2007.06.002 (Fig. 1B, p. 96)',
        status: 'excluded_pending_digitisation',
        coordinateFrameAlignmentNote:
          'When digitised, map plotted thorax-relative TC/CB/MC/CP/PD angles onto canonical right-handed joint axes after normalizing stance [0, 1 - duty] and swing [1 - duty, 1].',
        reason: 'Source dataset JSON retains status="pending" with samples=[] until scale-bar pixel calibration and two-pass digitisation are completed; no curves fabricated.',
      },
      {
        datasetId: 'schreiner-2004-load-and-role-metrics',
        sourceLocator: 'https://doi.org/10.31390/gradschool_theses.1349',
        status: 'excluded_pending_digitisation',
        coordinateFrameAlignmentNote: 'Requires full-text thesis tables before numerical comparison.',
        reason: 'Only abstract-level qualitative directionality is currently available in the corpus.',
      },
    ],
    sensitivitySweeps: runCrabSensitivitySweeps(),
    speciesBoundary: {
      validatedTargetTaxon: 'Carcinus maenas',
      excludedFromBrachyuranClaims: ['hermit_crab (Anomura)'],
    },
  };
}
