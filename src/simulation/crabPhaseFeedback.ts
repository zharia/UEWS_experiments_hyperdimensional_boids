/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Bounded inter-leg phase feedback controller for CRAB-4.3.
 * Modulates per-leg phase offsets around the baseline alternating tetrapod
 * schedule in response to contact/load proxy states. All gains and bounds are
 * explicitly labelled project heuristics. Guarantees:
 *   - zero phase reversal
 *   - bounded maximum offset from baseline oscillator (no permanent phase lock)
 *   - exponential decay back to baseline when perturbations end
 *   - finite, deterministic output
 */

import type { CrabSensoryLegReading } from '../articulation/CrabSensoryModel';

export interface CrabPhaseFeedbackConfig {
  /** Maximum permitted phase offset relative to baseline oscillator (cycles). */
  readonly maxOffsetCycles: number;
  /** Maximum offset change applied in a single step (cycles). */
  readonly maxStepCycles: number;
  /** Exponential relaxation rate back to baseline (1/s). */
  readonly recoveryRatePerSec: number;
  /** Self-phase advance on early swing contact (cycles). */
  readonly earlyContactAdvanceGain: number;
  /** Self-phase delay when stance leg slips or loses contact (cycles). */
  readonly lossOrSlipDelayGain: number;
  /** Bounded ipsilateral neighbour inhibition gain (delays lift-off while neighbour unloads). */
  readonly ipsilateralNeighbourGain: number;
  /** Bounded contralateral neighbour facilitation gain. */
  readonly contralateralNeighbourGain: number;
}

export const DEFAULT_CRAB_PHASE_FEEDBACK_CONFIG: CrabPhaseFeedbackConfig = {
  maxOffsetCycles: 0.08,
  maxStepCycles: 0.015,
  recoveryRatePerSec: 2.5,
  earlyContactAdvanceGain: 0.02,
  lossOrSlipDelayGain: 0.025,
  ipsilateralNeighbourGain: 0.012,
  contralateralNeighbourGain: 0.008,
};

export interface CrabPhaseFeedbackStepResult {
  /** Bounded per-leg phase offsets (cycles) keyed by chainName. */
  readonly offsets: ReadonlyMap<string, number>;
  /** Maximum absolute offset magnitude across all legs. */
  readonly maxAbsOffsetCycles: number;
  /** True when all legs are within recovery tolerance of baseline. */
  readonly atBaseline: boolean;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export class CrabInterLegPhaseFeedbackController {
  private readonly config: CrabPhaseFeedbackConfig;
  private readonly offsets = new Map<string, number>();

  constructor(config: Partial<CrabPhaseFeedbackConfig> = {}) {
    this.config = { ...DEFAULT_CRAB_PHASE_FEEDBACK_CONFIG, ...config };
  }

  public reset(): void {
    this.offsets.clear();
  }

  public getOffset(chainName: string): number {
    return this.offsets.get(chainName) ?? 0;
  }

  public update(
    readings: ReadonlyArray<CrabSensoryLegReading>,
    dtSeconds: number
  ): CrabPhaseFeedbackStepResult {
    const dt = Number.isFinite(dtSeconds) && dtSeconds > 0 ? Math.min(dtSeconds, 0.1) : 1 / 60;
    const decay = Math.exp(-this.config.recoveryRatePerSec * dt);
    const impulses = new Map<string, number>();

    for (const reading of readings) {
      let selfImpulse = 0;
      if (reading.earlyContactDetected) {
        selfImpulse += this.config.earlyContactAdvanceGain;
      } else if (reading.state === 'contact_lost' || reading.state === 'slipping') {
        selfImpulse -= this.config.lossOrSlipDelayGain;
      }
      impulses.set(reading.chainName, (impulses.get(reading.chainName) ?? 0) + selfImpulse);

      if (reading.state === 'contact_lost' || reading.state === 'slipping' || reading.state === 'obstacle_contact') {
        for (const neighbour of readings) {
          if (neighbour.chainName === reading.chainName) continue;
          const pairDiff = Math.abs(neighbour.pairIndex - reading.pairIndex);
          if (neighbour.side === reading.side && pairDiff === 1) {
            impulses.set(
              neighbour.chainName,
              (impulses.get(neighbour.chainName) ?? 0) - this.config.ipsilateralNeighbourGain
            );
          } else if (neighbour.side !== reading.side && pairDiff === 0) {
            impulses.set(
              neighbour.chainName,
              (impulses.get(neighbour.chainName) ?? 0) + this.config.contralateralNeighbourGain
            );
          }
        }
      }
    }

    let maxAbsOffsetCycles = 0;
    for (const reading of readings) {
      const prev = this.offsets.get(reading.chainName) ?? 0;
      const decayed = prev * decay;
      const rawImpulse = impulses.get(reading.chainName) ?? 0;
      const target = clamp(
        decayed + rawImpulse,
        -this.config.maxOffsetCycles,
        this.config.maxOffsetCycles
      );
      const delta = clamp(
        target - prev,
        -this.config.maxStepCycles,
        this.config.maxStepCycles
      );
      const next = clamp(prev + delta, -this.config.maxOffsetCycles, this.config.maxOffsetCycles);
      this.offsets.set(reading.chainName, next);
      maxAbsOffsetCycles = Math.max(maxAbsOffsetCycles, Math.abs(next));
    }

    return {
      offsets: new Map(this.offsets),
      maxAbsOffsetCycles,
      atBaseline: maxAbsOffsetCycles < 1e-4,
    };
  }
}
