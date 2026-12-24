import { describe, expect, it } from 'vitest';
import {
  CrabSensoryProxyModel,
  buildCrabValidationSummary,
  runCrabSensitivitySweeps,
} from '../src/articulation';
import { CrabInterLegPhaseFeedbackController } from '../src/simulation/crabPhaseFeedback';
import { resolveCrabLegLocomotorRole } from '../src/simulation/crabGait';
import type { CrabLegContactSample } from '../src/articulation/CrabContactMetrics';

describe('CRAB-5.1 & CRAB-5.2 — Empirical exclusion, sensitivity sweeps, and adversarial falsification', () => {
  it('excludes pending empirical datasets honestly instead of fabricating comparison curves', () => {
    const summary = buildCrabValidationSummary();
    expect(summary.isForceResolvedNeuromechanics).toBe(false);
    expect(summary.speciesBoundary.validatedTargetTaxon).toBe('Carcinus maenas');
    expect(summary.speciesBoundary.excludedFromBrachyuranClaims).toContain('hermit_crab (Anomura)');
    for (const cmp of summary.empiricalComparisons) {
      expect(cmp.status).toBe('excluded_pending_digitisation');
    }
  });

  it('produces reproducible sensitivity sweeps separating robust from heuristic-sensitive outputs', () => {
    const sweepA = runCrabSensitivitySweeps();
    const sweepB = runCrabSensitivitySweeps();
    expect(sweepA).toEqual(sweepB);
    expect(sweepA.length).toBe(6);
    for (const row of sweepA) {
      expect(Number.isFinite(row.sensitivityRange)).toBe(true);
      expect(row.sensitivityRange).toBeGreaterThanOrEqual(0);
      expect(['robust', 'heuristic_sensitive']).toContain(row.classification);
    }
  });

  it('survives adversarial sudden direction reversal, asymmetric impairment, and extreme contact loss without NaN or runaway', () => {
    const sensory = new CrabSensoryProxyModel();
    const feedback = new CrabInterLegPhaseFeedbackController();

    // Sudden reversal across frames stays bounded and finite
    let prevBlend = resolveCrabLegLocomotorRole(1, 0.5).roleBlend;
    for (const vx of [0.5, 0.25, 0.05, 0, -0.05, -0.25, -0.5]) {
      const role = resolveCrabLegLocomotorRole(1, vx);
      expect(Number.isFinite(role.roleBlend)).toBe(true);
      expect(Math.abs(role.roleBlend - prevBlend)).toBeLessThanOrEqual(1.0);
      prevBlend = role.roleBlend;
    }

    // Asymmetric multi-leg impairment + total contact loss
    const impaired: CrabLegContactSample[] = [];
    for (const side of [-1, 1] as const) {
      for (let pair = 0; pair < 4; pair++) {
        const lost = side === -1 && pair >= 1;
        impaired.push({
          chainName: `leg.${side}.${pair}`,
          side,
          pairIndex: pair,
          inSwing: false,
          tipWorld: [0, lost ? 1.5 : 0, 0],
          targetWorld: [0, 0, 0],
          anchorWorld: [0, 0, 0],
          substrateY: 0,
          clearanceY: lost ? 1.5 : 0,
          penetrationDepth: 0,
          geometricContact: !lost,
          tipToTargetError: lost ? 1.5 : 0,
          tipToAnchorError: lost ? 1.5 : 0,
          tangentialSlip: lost ? 0.4 : 0,
          normalLoadProxy: lost ? 0 : 0.7,
        });
      }
    }

    for (let step = 0; step < 60; step++) {
      const snap = sensory.update(impaired, true);
      const res = feedback.update(snap.legs, 1 / 60);
      expect(Number.isFinite(res.maxAbsOffsetCycles)).toBe(true);
      expect(res.maxAbsOffsetCycles).toBeLessThanOrEqual(0.08 + 1e-9);
    }
  });
});
