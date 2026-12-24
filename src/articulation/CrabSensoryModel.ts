/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Bounded, deterministic contact/load proprioceptive proxy for CRAB-4.2.
 * Inspired qualitatively by:
 *   - Zill, Libersat & Clarac (1985) and Libersat, Clarac & Zill (1987):
 *     force-sensitive dactyl mechanoreceptors firing during loaded stance.
 *   - Bévengut, Libersat & Clarac (1986): last-pair (L5 / pairIndex === 3)
 *     loss of contact inhibiting walking / gating walking-to-swimming mode.
 *
 * This is a kinematic software proxy — NOT a receptor-level neural simulation.
 * Every numeric threshold and decay rate is explicitly marked project_heuristic.
 */

import type { CrabLegContactSample } from './CrabContactMetrics';

export type CrabSensoryContactState =
  | 'unloaded_swing'
  | 'touchdown'
  | 'loaded_stance'
  | 'slipping'
  | 'obstacle_contact'
  | 'contact_lost';

export interface CrabSensoryThresholds {
  readonly minLoadedProxy: number;
  readonly maxAcceptableSlip: number;
  readonly obstaclePenetrationThreshold: number;
  readonly minAnchorErrorForSlip: number;
  readonly lastPairLostContactFramesForSwimGate: number;
}

export const DEFAULT_CRAB_SENSORY_THRESHOLDS: CrabSensoryThresholds = {
  minLoadedProxy: 0.12,
  maxAcceptableSlip: 0.045,
  obstaclePenetrationThreshold: 0.05,
  minAnchorErrorForSlip: 0.08,
  lastPairLostContactFramesForSwimGate: 6,
};

export interface CrabSensoryLegReading {
  readonly chainName: string;
  readonly side: number;
  readonly pairIndex: number;
  readonly state: CrabSensoryContactState;
  readonly previousState: CrabSensoryContactState;
  readonly loadAfferentProxy: number;
  readonly contactActive: boolean;
  readonly earlyContactDetected: boolean;
  readonly consecutiveUnloadedStanceFrames: number;
  readonly evidenceScope: 'project_heuristic_proxy';
}

export interface CrabSensorySnapshot {
  readonly legs: readonly CrabSensoryLegReading[];
  /** True only when both posterior-most walking legs (pairIndex === 3) sustain contact loss (Bévengut 1986 scope). */
  readonly lastPairSwimModeGateTriggered: boolean;
  readonly evidenceNotes: readonly string[];
}

export class CrabSensoryProxyModel {
  private readonly thresholds: CrabSensoryThresholds;
  private readonly previousStates = new Map<string, CrabSensoryContactState>();
  private readonly unloadedStanceCounts = new Map<string, number>();

  constructor(thresholds: Partial<CrabSensoryThresholds> = {}) {
    this.thresholds = { ...DEFAULT_CRAB_SENSORY_THRESHOLDS, ...thresholds };
  }

  public reset(): void {
    this.previousStates.clear();
    this.unloadedStanceCounts.clear();
  }

  public update(samples: ReadonlyArray<CrabLegContactSample>, isBrachyuran = true): CrabSensorySnapshot {
    const readings: CrabSensoryLegReading[] = [];
    let lastPairCount = 0;
    let lastPairLostCount = 0;

    for (const sample of samples) {
      const previousState = this.previousStates.get(sample.chainName) ?? 'unloaded_swing';
      let unloadedCount = this.unloadedStanceCounts.get(sample.chainName) ?? 0;
      let state: CrabSensoryContactState;
      let earlyContactDetected = false;

      if (sample.inSwing) {
        unloadedCount = 0;
        if (sample.penetrationDepth >= this.thresholds.obstaclePenetrationThreshold) {
          state = 'obstacle_contact';
          earlyContactDetected = true;
        } else if (sample.geometricContact && sample.clearanceY <= 0.015) {
          state = 'touchdown';
          earlyContactDetected = true;
        } else {
          state = 'unloaded_swing';
        }
      } else {
        if (!sample.geometricContact || sample.normalLoadProxy < this.thresholds.minLoadedProxy) {
          unloadedCount++;
          state = 'contact_lost';
        } else {
          unloadedCount = 0;
          if (sample.penetrationDepth >= this.thresholds.obstaclePenetrationThreshold) {
            state = 'obstacle_contact';
          } else if (
            sample.tangentialSlip > this.thresholds.maxAcceptableSlip ||
            (sample.tipToAnchorError !== null &&
              sample.tipToAnchorError > this.thresholds.minAnchorErrorForSlip &&
              sample.tangentialSlip > this.thresholds.maxAcceptableSlip * 0.5)
          ) {
            state = 'slipping';
          } else if (previousState === 'unloaded_swing' || previousState === 'contact_lost') {
            state = 'touchdown';
          } else {
            state = 'loaded_stance';
          }
        }
      }

      if (isBrachyuran && sample.pairIndex === 3) {
        lastPairCount++;
        if (unloadedCount >= this.thresholds.lastPairLostContactFramesForSwimGate) {
          lastPairLostCount++;
        }
      }

      this.previousStates.set(sample.chainName, state);
      this.unloadedStanceCounts.set(sample.chainName, unloadedCount);

      const loadAfferentProxy =
        state === 'loaded_stance' || state === 'touchdown' || state === 'obstacle_contact'
          ? Math.max(0, Math.min(1, sample.normalLoadProxy))
          : state === 'slipping'
            ? Math.max(0, Math.min(1, sample.normalLoadProxy * 0.6))
            : 0;

      readings.push({
        chainName: sample.chainName,
        side: sample.side,
        pairIndex: sample.pairIndex,
        state,
        previousState,
        loadAfferentProxy,
        contactActive: state === 'touchdown' || state === 'loaded_stance' || state === 'obstacle_contact' || state === 'slipping',
        earlyContactDetected,
        consecutiveUnloadedStanceFrames: unloadedCount,
        evidenceScope: 'project_heuristic_proxy',
      });
    }

    return {
      legs: readings,
      // Strictly scoped to brachyuran posterior-most pair (L5 / pairIndex === 3) per Bévengut et al. (1986).
      lastPairSwimModeGateTriggered: isBrachyuran && lastPairCount >= 2 && lastPairLostCount === lastPairCount,
      evidenceNotes: [
        'Stance load afferent activity qualitative direction from Libersat, Clarac & Zill (1987); thresholds are project_heuristic.',
        'Last-pair swim-mode gate scoped strictly to brachyuran pairIndex === 3 per Bévengut, Libersat & Clarac (1986); not generalised to all legs.',
      ],
    };
  }
}
