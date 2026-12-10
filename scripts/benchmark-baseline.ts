/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import os from 'node:os';
import fs from 'node:fs';
import { PerformanceObserver } from 'node:perf_hooks';
import {
  formatBaselineMarkdownReport,
  runAllBaselineFixtures,
  HarnessRuntimeHooks,
} from '../src/benchmarks/baselineHarness';
import { WORKLOAD_TIERS, WorkloadTier } from '../src/benchmarks/workloadFixtures';
import { benchmarkEngine } from '../src/utils/performanceBenchmark';

function parseArgs(argv: string[]) {
  let tiers: WorkloadTier[] = [...WORKLOAD_TIERS];
  let json = false;
  let outPath: string | null = null;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--json') {
      json = true;
    } else if (arg.startsWith('--tier=')) {
      const requested = arg.slice('--tier='.length) as WorkloadTier;
      if (WORKLOAD_TIERS.includes(requested)) {
        tiers = [requested];
      }
    } else if (arg === '--out' && argv[i + 1]) {
      outPath = argv[++i];
    }
  }

  return { tiers, json, outPath };
}

function main() {
  const { tiers, json, outPath } = parseArgs(process.argv.slice(2));

  // Verify production benchmark singleton stays inactive during headless baseline
  benchmarkEngine.setEnabled(false);

  let gcCount = 0;
  let gcPauseMs = 0;
  const gcObserver = new PerformanceObserver((list) => {
    for (const entry of list.getEntries()) {
      gcCount++;
      gcPauseMs += entry.duration;
    }
  });
  gcObserver.observe({ entryTypes: ['gc'] });

  const cpus = os.cpus();
  const maybeGc = (globalThis as unknown as { gc?: () => void }).gc;

  const hooks: HarnessRuntimeHooks = {
    environment: {
      runtime: `Node.js ${process.version} (V8 ${process.versions.v8})`,
      deviceClass: 'Headless Node CPU host',
      cpuModel: cpus[0]?.model ?? 'Unknown CPU',
      cpuCores: cpus.length,
      totalMemoryGb: Math.round((os.totalmem() / (1024 * 1024 * 1024)) * 100) / 100,
      platform: `${os.platform()}/${os.arch()}`,
      buildMode: maybeGc ? 'tsx/TypeScript ESM (--expose-gc)' : 'tsx/TypeScript ESM',
      rendererBackend: 'Headless CPU (no WebGL2 GPU context; Three.js math/mesh projection only)',
    },
    forceGc: () => {
      if (typeof maybeGc === 'function') {
        maybeGc();
        return true;
      }
      return false;
    },
    getGcCounters: () => ({
      count: gcCount,
      pauseMs: gcPauseMs,
    }),
  };

  const report = runAllBaselineFixtures(tiers, hooks);
  gcObserver.disconnect();

  const output = json
    ? JSON.stringify(report, null, 2)
    : formatBaselineMarkdownReport(report);

  if (outPath) {
    fs.writeFileSync(outPath, output + '\n', 'utf8');
    console.log(`Wrote baseline benchmark report to ${outPath}`);
  } else {
    console.log(output);
  }
}

main();
