import { describe, expect, it } from 'vitest';
import { elapsedPhasePeriods, stablePhaseOffset } from '../src/core/clock/StaggeredSchedule';

describe('deterministic staggered scheduling', () => {
  it('assigns stable phases independent of population iteration order', () => {
    const ids = Array.from({ length: 120 }, (_, i) => `agent_${i}`);
    const forward = new Map(ids.map((id) => [id, stablePhaseOffset(id, 0.5)]));
    const reverse = [...ids].reverse();
    for (const id of reverse) {
      expect(stablePhaseOffset(id, 0.5)).toBe(forward.get(id));
    }
  });

  it('distributes a population across the behaviour interval', () => {
    const phases = Array.from({ length: 300 }, (_, i) =>
      stablePhaseOffset(`agent_${i}`, 0.5)
    );
    const buckets = new Array(30).fill(0);
    for (const phase of phases) {
      buckets[Math.min(29, Math.floor((phase / 0.5) * 30))]++;
    }
    expect(Math.min(...buckets)).toBeGreaterThan(0);
    expect(Math.max(...buckets)).toBeLessThan(20);
  });

  it('fires exactly once per phase crossing and accounts for multiple elapsed periods', () => {
    const phase = 0.2;
    expect(elapsedPhasePeriods(0, 0.1, phase, 0.5)).toBe(0);
    expect(elapsedPhasePeriods(0.1, 0.31, phase, 0.5)).toBe(1);
    expect(elapsedPhasePeriods(0.31, 0.81, phase, 0.5)).toBe(1);
    expect(elapsedPhasePeriods(0.31, 1.81, phase, 0.5)).toBe(3);
  });

  it('handles invalid periods and backwards time without scheduling work', () => {
    expect(stablePhaseOffset('a', 0)).toBe(0);
    expect(elapsedPhasePeriods(1, 0, 0.2, 0.5)).toBe(0);
    expect(elapsedPhasePeriods(0, 1, 0.2, Number.NaN)).toBe(0);
  });
});
