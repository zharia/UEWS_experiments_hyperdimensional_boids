/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Deterministic CRAB-0.3 baseline report generator and verifier.
 *
 * Usage:
 *   npx tsx scripts/generate-crab-baseline.ts
 *   npx tsx scripts/generate-crab-baseline.ts --check
 */

import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';
import {
  formatCrabBaselineJson,
  generateCrabBaselineReport,
} from '../src/articulation/CrabBaselineFixtures';

const DEFAULT_OUT_PATH = path.resolve(
  process.cwd(),
  'reference/baselines/crab-locomotion-baseline.json',
);

function resolveRepositoryRevision(): string {
  const envSha = process.env.GITHUB_SHA?.trim();
  if (envSha) return envSha;
  try {
    return execSync('git rev-parse HEAD', {
      stdio: ['ignore', 'pipe', 'ignore'],
      encoding: 'utf8',
    }).trim() || 'working-tree-no-git';
  } catch {
    return 'working-tree-no-git';
  }
}

function parseArgs(argv: string[]) {
  let outPath = DEFAULT_OUT_PATH;
  let check = false;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--check') {
      check = true;
    } else if (arg === '--out' && argv[i + 1]) {
      outPath = path.resolve(process.cwd(), argv[++i]!);
    }
  }

  return { outPath, check };
}

function main(): void {
  const { outPath, check } = parseArgs(process.argv.slice(2));
  const report = generateCrabBaselineReport({
    repositoryRevision: resolveRepositoryRevision(),
  });
  const json = formatCrabBaselineJson(report);

  if (check) {
    if (!fs.existsSync(outPath)) {
      console.error(`Missing baseline file for --check: ${outPath}`);
      process.exit(1);
    }
    const existing = fs.readFileSync(outPath, 'utf8');
    if (existing !== json) {
      console.error(`Baseline report drift detected vs ${outPath}`);
      process.exit(1);
    }
    console.log(
      `Verified deterministic CRAB-0.3 baseline parity (${report.scenarios.length} scenarios, ${report.summary.totalFramesSimulated} frames, ${Buffer.byteLength(json, 'utf8')} bytes).`,
    );
    return;
  }

  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, json, 'utf8');
  console.log(
    `Wrote CRAB-0.3 baseline report to ${outPath} (${report.scenarios.length} scenarios, ${report.summary.totalFramesSimulated} frames, ${report.summary.scenariosPassed} PASS / ${report.summary.scenariosFailed} FAIL, ${Buffer.byteLength(json, 'utf8')} bytes).`,
  );
}

main();
