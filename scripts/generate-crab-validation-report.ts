/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Generates the reproducible CRAB-W validation, solver benchmark, and
 * sensitivity summary JSON at reference/baselines/crab-validation-report.json.
 */

import fs from 'node:fs';
import path from 'node:path';
import {
  CRAB_LEG_PROPORTION_PROFILES,
  auditCrabJointCalibration,
  buildCrabValidationSummary,
  runCrabSolverBenchmark,
} from '../src/articulation';

const report = {
  schemaVersion: '1.0.0',
  reportId: 'crab-w-validation-and-benchmark-v1',
  validation: buildCrabValidationSummary(),
  calibrationAudit: auditCrabJointCalibration(),
  solverBenchmark: runCrabSolverBenchmark(),
  speciesProportionProfiles: {
    shore_crab: {
      taxonLabel: CRAB_LEG_PROPORTION_PROFILES.shore_crab.taxonLabel,
      infraorder: CRAB_LEG_PROPORTION_PROFILES.shore_crab.infraorder,
      presentationScale: CRAB_LEG_PROPORTION_PROFILES.shore_crab.presentationScale,
      unscaledTotalLength: CRAB_LEG_PROPORTION_PROFILES.shore_crab.unscaledTotalLength,
      scaledTotalLength: CRAB_LEG_PROPORTION_PROFILES.shore_crab.scaledTotalLength,
    },
    hermit_crab: {
      taxonLabel: CRAB_LEG_PROPORTION_PROFILES.hermit_crab.taxonLabel,
      infraorder: CRAB_LEG_PROPORTION_PROFILES.hermit_crab.infraorder,
      brachyuranValidationApplicable: CRAB_LEG_PROPORTION_PROFILES.hermit_crab.brachyuranValidationApplicable,
    },
  },
  standingStopRuleBlockers: [
    {
      test: 'tests/crab_locomotion_spec.test.ts:397',
      metric: 'frame0_proximal_knee_slope',
      observed: 0.3832133160339666,
      threshold: '< 0.25 * horizontal (0.19062000646013258)',
      status: 'blocked_stop_rule_preserved',
    },
    {
      test: 'tests/crab_locomotion_spec.test.ts:957',
      metric: 'full_cycle_tip_to_target_residual',
      observed: 0.3769155170197872,
      threshold: '< 0.08',
      context: 'frame 30, side -1, pairIndex 2 (inward workspace boundary under TC polar <= 0.34)',
      status: 'blocked_stop_rule_preserved',
    },
  ],
};

const outPath = path.resolve(process.cwd(), 'reference/baselines/crab-validation-report.json');
fs.mkdirSync(path.dirname(outPath), { recursive: true });
const json = JSON.stringify(report, null, 2) + '\n';

if (process.argv.includes('--check')) {
  const existing = fs.readFileSync(outPath, 'utf8');
  if (existing !== json) {
    console.error('crab-validation-report.json is out of date.');
    process.exit(1);
  }
  console.log('crab-validation-report.json matches bit-for-bit.');
} else {
  fs.writeFileSync(outPath, json, 'utf8');
  console.log(`Wrote ${outPath} (${json.length} bytes)`);
  console.log('Solver benchmark summary:', JSON.stringify(report.solverBenchmark.summary, null, 2));
}
