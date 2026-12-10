import { describe, expect, it } from 'vitest';
import { SimulationFrameClock } from '../src/core/clock/SimulationFrameClock';

describe('shared aquarium simulation frame clock', () => {
  it('advances one shared elapsed time from the clamped simulation delta', () => {
    const clock = new SimulationFrameClock();
    const first = clock.advance(1 / 60, false);
    const second = clock.advance(1 / 60, false);

    expect(first.simDt).toBeCloseTo(1 / 60, 12);
    expect(second.elapsedTime).toBeCloseTo(1 / 30, 12);
    expect(clock.elapsedTime).toBeCloseTo(1 / 30, 12);
  });

  it('freezes all simulation time while paused but preserves frame time for presentation', () => {
    const clock = new SimulationFrameClock(4);
    const step = clock.advance(1 / 30, true);

    expect(step.frameDt).toBeCloseTo(1 / 30, 12);
    expect(step.simDt).toBe(0);
    expect(step.elapsedTime).toBe(4);
    expect(clock.elapsedTime).toBe(4);
  });

  it('bounds long frames and rejects invalid deltas', () => {
    const clock = new SimulationFrameClock();
    const spike = clock.advance(30, false);
    expect(spike.frameDt).toBe(SimulationFrameClock.MAX_FRAME_DT_SECONDS);
    expect(spike.simDt).toBe(SimulationFrameClock.MAX_FRAME_DT_SECONDS);

    const invalid = clock.advance(Number.NaN, false);
    expect(invalid.frameDt).toBe(0);
    expect(invalid.simDt).toBe(0);
    expect(invalid.elapsedTime).toBe(SimulationFrameClock.MAX_FRAME_DT_SECONDS);
  });

  it('produces the same elapsed simulation time across 30, 60 and 120 Hz frame partitions', () => {
    const totals = [30, 60, 120].map((hz) => {
      const clock = new SimulationFrameClock();
      for (let i = 0; i < hz * 4; i++) clock.advance(1 / hz, false);
      return clock.elapsedTime;
    });

    expect(totals[0]).toBeCloseTo(4, 10);
    expect(totals[1]).toBeCloseTo(4, 10);
    expect(totals[2]).toBeCloseTo(4, 10);
  });

  it('applies one bounded shared time scale before fixed-step scheduling', () => {
    const clock = new SimulationFrameClock();
    const step = clock.advance(0.02, false, 5);
    expect(step.frameDt).toBeCloseTo(0.02, 12);
    expect(step.simDt).toBeCloseTo(0.1, 12);
    expect(step.elapsedTime).toBeCloseTo(0.1, 12);

    const frozen = clock.advance(0.02, false, 0);
    expect(frozen.simDt).toBe(0);
    expect(frozen.elapsedTime).toBeCloseTo(0.1, 12);
  });

  it('supports restoring a monotonic simulation-time origin', () => {
    const clock = new SimulationFrameClock(12.5);
    clock.advance(0.02, false);
    clock.reset(3);
    expect(clock.elapsedTime).toBe(3);
    expect(clock.advance(0.01, false).elapsedTime).toBeCloseTo(3.01, 12);
  });
});
