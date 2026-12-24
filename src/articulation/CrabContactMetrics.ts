/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * World-space dactyl contact metrics for CRAB-4.1.
 * Measures actual rendered/solved `footTipGroup` positions against substrate
 * height and committed stance anchors. Target-only checks are impossible here.
 */

import * as THREE from 'three';
import type { CrabLegRig } from './CrabLegArticulation';

export interface CrabLegContactSample {
  readonly chainName: string;
  readonly side: number;
  readonly pairIndex: number;
  readonly inSwing: boolean;
  readonly tipWorld: readonly [number, number, number];
  readonly targetWorld: readonly [number, number, number];
  readonly anchorWorld: readonly [number, number, number] | null;
  readonly substrateY: number;
  /** Positive when tip is above substrate; negative indicates penetration. */
  readonly clearanceY: number;
  /** Non-negative penetration depth (max(0, -clearanceY)). */
  readonly penetrationDepth: number;
  /** True when tip lies within contactBand of substrateY. */
  readonly geometricContact: boolean;
  /** Distance between actual solved tip and requested target. */
  readonly tipToTargetError: number;
  /** Distance between actual solved tip and committed world stance anchor (null if invalid/swing). */
  readonly tipToAnchorError: number | null;
  /** Horizontal tangential slip between current and previous world tip during stance. */
  readonly tangentialSlip: number;
  /** Bounded [0, 1] kinematic normal-load proxy (NOT a force measurement). */
  readonly normalLoadProxy: number;
}

export interface CrabContactMetricsOptions {
  /** Contact band around substrate surface (model units, heuristic). */
  readonly contactBand?: number;
  /** Penetration scale saturating normalLoadProxy at 1.0 (model units, heuristic). */
  readonly loadSaturationDepth?: number;
  /** Previous world-space tip positions keyed by chainName. */
  readonly previousTipPositions?: ReadonlyMap<string, THREE.Vector3>;
}

export interface CrabContactMetricsSummary {
  readonly samples: readonly CrabLegContactSample[];
  readonly maxPenetrationDepth: number;
  readonly maxTipToTargetError: number;
  readonly maxTipToAnchorError: number;
  readonly maxTangentialSlip: number;
  readonly contactingLegCount: number;
  readonly isForceResolved: false;
  readonly modelLimitNote: string;
}

export function measureCrabLegContactMetrics(
  legs: ReadonlyArray<CrabLegRig>,
  sampleSubstrateY: (x: number, z: number, referenceY: number) => number,
  options: CrabContactMetricsOptions = {}
): CrabContactMetricsSummary {
  const contactBand = options.contactBand ?? 0.06;
  const loadSaturationDepth = Math.max(1e-4, options.loadSaturationDepth ?? 0.05);
  const previousTips = options.previousTipPositions;

  const tipVec = new THREE.Vector3();
  const targetVec = new THREE.Vector3();
  const samples: CrabLegContactSample[] = [];
  let maxPenetrationDepth = 0;
  let maxTipToTargetError = 0;
  let maxTipToAnchorError = 0;
  let maxTangentialSlip = 0;
  let contactingLegCount = 0;

  for (const leg of legs) {
    leg.footTipGroup.getWorldPosition(tipVec);
    leg.target.getWorldPosition(targetVec);
    const substrateY = sampleSubstrateY(tipVec.x, tipVec.z, tipVec.y);
    const clearanceY = tipVec.y - substrateY;
    const penetrationDepth = Math.max(0, -clearanceY);
    const geometricContact = Math.abs(clearanceY) <= contactBand || clearanceY < 0;
    const tipToTargetError = tipVec.distanceTo(targetVec);
    const hasAnchor = !leg.wasSwing && leg.anchorValid;
    const tipToAnchorError = hasAnchor ? tipVec.distanceTo(leg.stanceAnchorWorld) : null;

    let tangentialSlip = 0;
    const prevTip = previousTips?.get(leg.chainName);
    if (hasAnchor && prevTip) {
      tangentialSlip = Math.hypot(tipVec.x - prevTip.x, tipVec.z - prevTip.z);
    }

    // Heuristic kinematic normal-load proxy: zero in swing or above contact band;
    // ramps from 0.25 at contact threshold up to 1.0 under penetration.
    let normalLoadProxy = 0;
    if (!leg.wasSwing && geometricContact) {
      const contactFactor =
        clearanceY <= 0
          ? 0.5 + 0.5 * Math.min(1, penetrationDepth / loadSaturationDepth)
          : 0.5 * (1 - Math.min(1, clearanceY / Math.max(1e-4, contactBand)));
      normalLoadProxy = Math.max(0, Math.min(1, contactFactor));
    }

    if (geometricContact) contactingLegCount++;
    maxPenetrationDepth = Math.max(maxPenetrationDepth, penetrationDepth);
    maxTipToTargetError = Math.max(maxTipToTargetError, tipToTargetError);
    if (tipToAnchorError !== null) maxTipToAnchorError = Math.max(maxTipToAnchorError, tipToAnchorError);
    maxTangentialSlip = Math.max(maxTangentialSlip, tangentialSlip);

    samples.push({
      chainName: leg.chainName,
      side: leg.side,
      pairIndex: leg.pairIndex,
      inSwing: leg.wasSwing,
      tipWorld: [tipVec.x, tipVec.y, tipVec.z],
      targetWorld: [targetVec.x, targetVec.y, targetVec.z],
      anchorWorld: hasAnchor
        ? [leg.stanceAnchorWorld.x, leg.stanceAnchorWorld.y, leg.stanceAnchorWorld.z]
        : null,
      substrateY,
      clearanceY,
      penetrationDepth,
      geometricContact,
      tipToTargetError,
      tipToAnchorError,
      tangentialSlip,
      normalLoadProxy,
    });
  }

  return {
    samples,
    maxPenetrationDepth,
    maxTipToTargetError,
    maxTipToAnchorError,
    maxTangentialSlip,
    contactingLegCount,
    isForceResolved: false,
    modelLimitNote:
      'Kinematic contact metrics only: normalLoadProxy is a bounded geometric proxy, not a rigid-body force, friction cone, or receptor-level tension measurement.',
  };
}

/**
 * Snapshot current world-space tip positions so subsequent frames can compute
 * tangential slip without mutating any bone or target transform.
 */
export function snapshotCrabTipPositions(
  legs: ReadonlyArray<CrabLegRig>,
  target = new Map<string, THREE.Vector3>()
): Map<string, THREE.Vector3> {
  for (const leg of legs) {
    let vec = target.get(leg.chainName);
    if (!vec) {
      vec = new THREE.Vector3();
      target.set(leg.chainName, vec);
    }
    leg.footTipGroup.getWorldPosition(vec);
  }
  return target;
}
