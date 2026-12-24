import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  CRAB_BASELINE_GATES,
  CRAB_BASELINE_SCENARIOS,
  type CrabBaselineReport,
  formatCrabBaselineJson,
  generateCrabBaselineReport,
  runCrabBaselineScenario,
} from '../src/articulation/CrabBaselineFixtures';

const COMMITTED_BASELINE_PATH = path.resolve(
  process.cwd(),
  'reference/baselines/crab-locomotion-baseline.json',
);

describe('CRAB-0.3 reproducible baseline fixtures', () => {
  it('covers all four leg pairs, both sides, both directions, multiple speeds, flat/irregular terrain, and representative headings', () => {
    const scenarioIds = CRAB_BASELINE_SCENARIOS.map((s) => s.id);
    expect(new Set(scenarioIds).size).toBe(scenarioIds.length);
    expect(CRAB_BASELINE_SCENARIOS.length).toBeGreaterThanOrEqual(11);

    const committedRaw = fs.readFileSync(COMMITTED_BASELINE_PATH, 'utf8');
    const report = JSON.parse(committedRaw) as CrabBaselineReport;

    expect(report.coverage.legPairsCovered).toEqual([0, 1, 2, 3]);
    expect(report.coverage.sidesCovered).toEqual([-1, 1]);
    expect(report.coverage.travelDirectionsCovered).toEqual([-1, 1]);
    expect(report.coverage.speedsCovered).toEqual([0, 0.18, 0.36, 0.56]);
    expect(report.coverage.terrainKindsCovered).toEqual(['flat', 'undulating', 'walkable_step']);

    // Headings cover 0, pi/4, pi/2, pi, -3pi/4 (plus 0.2 on undulating terrain)
    for (const heading of [0, Math.PI / 4, Math.PI / 2, Math.PI, -3 * Math.PI / 4]) {
      const matched = report.coverage.headingsRadCovered.some(
        (h) => Math.abs(h - heading) < 1e-6,
      );
      expect(matched, `Expected heading ${heading} rad in baseline coverage`).toBe(true);
    }

    for (const scenario of report.scenarios) {
      expect(scenario.solverName).toBe('CrabDlsIKSolver');
      expect(scenario.legCount).toBe(8);
      expect(scenario.perLegSummary).toHaveLength(8);
      expect(scenario.allBodiesFinite).toBe(true);
      expect(scenario.trajectorySamples.length).toBeGreaterThanOrEqual(4);

      for (const sample of scenario.trajectorySamples) {
        expect(sample.legs).toHaveLength(8);
        for (const leg of sample.legs) {
          expect(leg.segmentLengths).toHaveLength(6);
          expect(leg.segmentLengths.every((len) => Number.isFinite(len) && len > 0)).toBe(true);
          expect(leg.targetWorld).toHaveLength(3);
          expect(leg.tipWorld).toHaveLength(3);
          expect(leg.stanceAnchorWorld).toHaveLength(3);
          expect(Number.isFinite(leg.substrateY)).toBe(true);
          expect(Number.isFinite(leg.tipToTargetResidual)).toBe(true);
          expect(Number.isFinite(leg.joints.tcU + leg.joints.tcV + leg.joints.cb + leg.joints.bm + leg.joints.mc + leg.joints.cp + leg.joints.pd)).toBe(true);
        }
      }

      if (scenario.definition.speed > 0.035) {
        for (const leg of scenario.perLegSummary) {
          expect(leg.swingFrames, `${scenario.definition.id}:${leg.chainName} swingFrames`).toBeGreaterThan(0);
          expect(leg.stanceFrames, `${scenario.definition.id}:${leg.chainName} stanceFrames`).toBeGreaterThan(0);
          expect(leg.swingTransitions + leg.touchdownTransitions).toBeGreaterThan(0);
        }
      } else {
        for (const leg of scenario.perLegSummary) {
          expect(leg.swingFrames).toBe(0);
          expect(leg.stanceFrames).toBe(scenario.definition.frameCount);
        }
      }
    }
  });

  it('matches the committed machine-readable baseline report bit-for-bit on fresh regeneration', () => {
    const committedRaw = fs.readFileSync(COMMITTED_BASELINE_PATH, 'utf8');
    const parsedCommitted = JSON.parse(committedRaw) as CrabBaselineReport;

    const freshReport = generateCrabBaselineReport({
      repositoryRevision: parsedCommitted.repositoryRevision,
    });
    const freshRaw = formatCrabBaselineJson(freshReport);

    expect(freshRaw).toBe(committedRaw);
  }, 20_000);

  it('reproduces identical numeric trajectories across repeated back-to-back executions with the same seed', () => {
    const subset = [
      CRAB_BASELINE_SCENARIOS[0]!,
      CRAB_BASELINE_SCENARIOS[1]!,
      CRAB_BASELINE_SCENARIOS[10]!,
    ];
    const runA = subset.map((s) => runCrabBaselineScenario(s));
    const runB = subset.map((s) => runCrabBaselineScenario(s));

    expect(JSON.stringify(runA)).toBe(JSON.stringify(runB));
  }, 20_000);

  it('enforces held invariants and records Stop-Rule deficits honestly without relaxing thresholds', () => {
    const committedRaw = fs.readFileSync(COMMITTED_BASELINE_PATH, 'utf8');
    const report = JSON.parse(committedRaw) as CrabBaselineReport;

    // Gates remain locked at baseline thresholds
    expect(report.gates).toEqual(CRAB_BASELINE_GATES);
    expect(report.gates.maxTipToTargetResidual).toBe(0.08);
    expect(report.gates.maxStanceTipToAnchorError).toBe(0.08);
    expect(report.gates.maxStanceAnchorDrift).toBe(1e-6);
    expect(report.gates.maxAdjacentBoneDeltaAtDt60).toBe(0.30);
    expect(report.gates.maxTcPolarRad).toBe(0.34);
    expect(report.gates.maxFrame0ProximalRiseToHorizontalRatio).toBe(0.25);

    // Held invariants across all scenarios
    expect(report.summary.overallMaxBoneDeltaRad).toBeLessThanOrEqual(
      CRAB_BASELINE_GATES.maxAdjacentBoneDeltaAtDt60 + 1e-5,
    );
    expect(report.summary.overallMaxTcPolarRad).toBeLessThanOrEqual(
      CRAB_BASELINE_GATES.maxTcPolarRad + 1e-5,
    );
    expect(report.summary.overallMaxSegmentLengthError).toBeLessThanOrEqual(
      CRAB_BASELINE_GATES.maxSegmentLengthError,
    );

    for (const scenario of report.scenarios) {
      if (scenario.definition.speed > 0.035) {
        expect(scenario.maxStanceAnchorDrift).toBeLessThanOrEqual(
          CRAB_BASELINE_GATES.maxStanceAnchorDrift,
        );
      }
    }

    // Stop-Rule transparency: documented failures are retained in deficits rather than hidden
    const deficitMetrics = new Set(report.deficits.map((d) => d.metric));
    expect(deficitMetrics.has('tip_to_target_residual')).toBe(true);
    expect(deficitMetrics.has('stance_tip_to_anchor_error')).toBe(true);
    expect(deficitMetrics.has('frame0_proximal_knee_slope')).toBe(true);
    expect(report.summary.scenariosFailed).toBeGreaterThan(0);
    expect(report.summary.overallMaxTipToTargetResidual).toBeGreaterThan(0.08);
  });
});
