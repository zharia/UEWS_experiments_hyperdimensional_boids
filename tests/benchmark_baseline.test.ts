/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  PerformanceBenchmarkEngine,
  benchmarkEngine,
} from '../src/utils/performanceBenchmark';
import {
  WORKLOAD_FIXTURES,
  WORKLOAD_TIERS,
  getWorkloadFixture,
} from '../src/benchmarks/workloadFixtures';
import {
  computeTimingStats,
  formatBaselineMarkdownReport,
  runWorkloadBenchmark,
} from '../src/benchmarks/baselineHarness';

describe('Sprint M0.2 — Non-Contaminating Telemetry & Baseline Benchmark Harness', () => {
  beforeEach(() => {
    benchmarkEngine.setEnabled(false);
    benchmarkEngine.reset();
  });

  afterEach(() => {
    benchmarkEngine.setEnabled(false);
    benchmarkEngine.reset();
  });

  it('keeps production benchmarkEngine inactive and non-contaminating by default', () => {
    expect(benchmarkEngine.enabled).toBe(false);
    expect(benchmarkEngine.isActive()).toBe(false);

    // Calling hot-path timing hooks while inactive must remain a strict no-op
    for (let i = 0; i < 10; i++) {
      benchmarkEngine.beginFrame();
      benchmarkEngine.markStage('boidsPhysics');
      benchmarkEngine.markStage('webglRender');
      benchmarkEngine.endFrame(42, 12000);
    }

    const snap = benchmarkEngine.getSnapshot();
    expect(snap.recentFrameTimes.length).toBe(0);
    expect(snap.totalHitches).toBe(0);
    expect(snap.drawCalls).toBe(0);
    expect(snap.stageAverages.boidsPhysics).toBe(0);
  });

  it('activates cleanly for subscribers and produces monotonic frame percentiles', () => {
    const snapshots: number[] = [];
    const unsubscribe = benchmarkEngine.subscribe((s) => {
      snapshots.push(s.p50FrameMs);
    });

    expect(benchmarkEngine.isActive()).toBe(true);
    expect(PerformanceBenchmarkEngine.getInstance()).toBe(benchmarkEngine);

    for (let i = 0; i < 5; i++) {
      benchmarkEngine.beginFrame();
      benchmarkEngine.markStage('boidsPhysics');
      benchmarkEngine.endFrame(18, 4500);
    }

    const snap = benchmarkEngine.getSnapshot();
    expect(snap.drawCalls).toBe(18);
    expect(snap.triangles).toBe(4500);
    expect(snap.minFrameMs).toBeLessThanOrEqual(snap.p50FrameMs);
    expect(snap.p50FrameMs).toBeLessThanOrEqual(snap.p95FrameMs);
    expect(snap.p95FrameMs).toBeLessThanOrEqual(snap.p99FrameMs);
    expect(snap.p99FrameMs).toBeLessThanOrEqual(snap.maxFrameMs);

    unsubscribe();
    expect(benchmarkEngine.isActive()).toBe(false);
  });

  it('defines strictly ordered small, nominal, and stress workload fixtures', () => {
    expect(WORKLOAD_TIERS).toEqual(['small', 'nominal', 'stress']);

    const small = getWorkloadFixture('small');
    const nominal = getWorkloadFixture('nominal');
    const stress = getWorkloadFixture('stress');

    expect(small.seed).toBe(5005);
    expect(nominal.seed).toBe(5005);
    expect(stress.seed).toBe(5005);

    expect(small.macroCount + small.mesoCount).toBeLessThan(
      nominal.macroCount + nominal.mesoCount
    );
    expect(nominal.macroCount + nominal.mesoCount).toBeLessThan(
      stress.macroCount + stress.mesoCount
    );
    expect(small.fireflyCount).toBeLessThan(nominal.fireflyCount);
    expect(nominal.fireflyCount).toBeLessThan(stress.fireflyCount);
    expect(small.ecologyAgentCount).toBeLessThan(nominal.ecologyAgentCount);
    expect(nominal.ecologyAgentCount).toBeLessThan(stress.ecologyAgentCount);

    // Nominal must match launch aquarium balance
    expect(nominal.macroCount).toBe(3);
    expect(nominal.mesoCount).toBe(190);
    expect(nominal.fireflyCount).toBe(240);
  });

  it('computes accurate percentiles and dispersion metrics in computeTimingStats', () => {
    const samples = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
    const stats = computeTimingStats(samples, samples.length);

    expect(stats.samples).toBe(10);
    expect(stats.minMs).toBe(1);
    expect(stats.maxMs).toBe(10);
    expect(stats.meanMs).toBe(5.5);
    expect(stats.p50Ms).toBe(5);
    expect(stats.p95Ms).toBe(10);
    expect(stats.p99Ms).toBe(10);
    expect(stats.stdDevMs).toBeGreaterThan(2.8);
  });

  it('executes a bounded small baseline fixture without mutating fixture config or activating production profiler', () => {
    const quickSmokeFixture = {
      ...WORKLOAD_FIXTURES.small,
      warmupTicks: 10,
      measureTicks: 30,
    };

    const result = runWorkloadBenchmark(quickSmokeFixture);

    expect(benchmarkEngine.isActive()).toBe(false);
    expect(result.stages.totalCpuStep.samples).toBe(30);
    expect(result.stages.volumetricFieldOnStepTicks.samples).toBe(15);

    const t = result.stages.totalCpuStep;
    expect(Number.isFinite(t.meanMs)).toBe(true);
    expect(t.meanMs).toBeGreaterThan(0);
    expect(t.minMs).toBeLessThanOrEqual(t.p50Ms);
    expect(t.p50Ms).toBeLessThanOrEqual(t.p95Ms);
    expect(t.p95Ms).toBeLessThanOrEqual(t.p99Ms);
    expect(t.p99Ms).toBeLessThanOrEqual(t.maxMs);

    expect(result.neighborQuery.boidCount).toBe(
      quickSmokeFixture.macroCount + quickSmokeFixture.mesoCount
    );
    expect(result.neighborQuery.gridDimensions).toEqual([13, 7, 6]);
    expect(result.neighborQuery.gridCells).toBe(546);
    expect(Number.isFinite(result.neighborQuery.spatialTotalMeanMs)).toBe(true);
    expect(Number.isFinite(result.neighborQuery.bruteForceMeanMs)).toBe(true);
    expect(result.memory.source).toBe('node_process');
    expect(result.memory.endHeapUsedMb).toBeGreaterThan(0);

    const markdown = formatBaselineMarkdownReport({
      environment: {
        runtime: 'Vitest Node test',
        deviceClass: 'Test host',
        cpuModel: 'Test CPU',
        cpuCores: 4,
        totalMemoryGb: 8,
        platform: 'linux/x64',
        buildMode: 'test',
        rendererBackend: 'Headless CPU',
        timestampIso: '2026-12-09T00:00:00.000Z',
      },
      results: [result],
    });
    expect(markdown).toContain('## Fixture Summary');
    expect(markdown).toContain('## Neighbor-Query Cost Breakdown');
    expect(markdown).toContain('## Memory & GC Telemetry');
  });
});
