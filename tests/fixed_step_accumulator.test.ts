import { describe, expect, it, vi } from 'vitest';
import { FixedStepAccumulator } from '../src/core/clock/FixedStepAccumulator';

describe('FixedStepAccumulator', () => {
  it('executes authoritative steps at a constant interval across render rates', () => {
    const totals = [30, 60, 120].map((hz) => {
      const accumulator = new FixedStepAccumulator();
      const step = vi.fn();
      for (let i = 0; i < hz * 2; i++) accumulator.advance(1 / hz, step);
      return { calls: step.mock.calls.length, remainder: accumulator.remainderSeconds };
    });

    expect(totals.map((x) => x.calls)).toEqual([120, 120, 120]);
    for (const total of totals) expect(total.remainder).toBeCloseTo(0, 9);
  });

  it('exposes a fractional remainder without passing it to the simulation callback', () => {
    const accumulator = new FixedStepAccumulator();
    const intervals: number[] = [];
    const result = accumulator.advance(0.025, (dt) => intervals.push(dt));

    expect(intervals).toEqual([1 / 60]);
    expect(result.interpolationAlpha).toBeCloseTo(0.5, 8);
    expect(result.remainderSeconds).toBeCloseTo(1 / 120, 8);
  });

  it('retains excess backlog when the per-call step budget is exhausted', () => {
    const accumulator = new FixedStepAccumulator(1 / 60, 2);
    const intervals: number[] = [];
    const first = accumulator.advance(0.1, (dt) => intervals.push(dt));
    const second = accumulator.advance(0, (dt) => intervals.push(dt));

    expect(first.steps).toBe(2);
    expect(first.backlogSeconds).toBeGreaterThan(0);
    expect(second.steps).toBe(2);
    expect(intervals.every((dt) => dt === 1 / 60)).toBe(true);
  });

  it('ignores invalid and negative deltas', () => {
    const accumulator = new FixedStepAccumulator();
    const step = vi.fn();
    accumulator.advance(Number.NaN, step);
    accumulator.advance(-1, step);
    expect(step).not.toHaveBeenCalled();
    expect(accumulator.remainderSeconds).toBe(0);
  });

  it('can reset its fractional remainder', () => {
    const accumulator = new FixedStepAccumulator();
    accumulator.advance(0.01, () => undefined);
    accumulator.reset();
    expect(accumulator.remainderSeconds).toBe(0);
  });
});
