import { describe, expect, it } from 'vitest';
import { FixedStepAccumulator } from '../src/core/clock/FixedStepAccumulator';
import { UnderwaterWeatherSystem } from '../src/ecology/environment/UnderwaterWeatherSystem';

describe('fixed-step underwater weather', () => {
  it('produces the same weather state at 30, 60 and 120 Hz render cadence', () => {
    const snapshots = [30, 60, 120].map((renderHz) => {
      const accumulator = new FixedStepAccumulator(1 / 60, 16);
      const weather = new UnderwaterWeatherSystem('surface_storm', false);
      let committedTime = 0;

      for (let frame = 0; frame < renderHz * 8; frame++) {
        accumulator.advance(1 / renderHz, (fixedDt) => {
          committedTime += fixedDt;
          weather.update(fixedDt, committedTime);
        });
      }

      expect(committedTime).toBeCloseTo(8, 8);
      expect(accumulator.remainderSeconds).toBeCloseTo(0, 8);
      return { ...weather.snapshot };
    });

    expect(snapshots[1]).toEqual(snapshots[0]);
    expect(snapshots[2]).toEqual(snapshots[0]);
  });

  it('does not advance weather state while the shared simulation clock is paused', () => {
    const accumulator = new FixedStepAccumulator(1 / 60, 16);
    const weather = new UnderwaterWeatherSystem('surface_storm', false);
    const before = { ...weather.snapshot };

    accumulator.advance(0, (fixedDt) => weather.update(fixedDt, fixedDt));

    expect(weather.snapshot).toEqual(before);
    expect(accumulator.remainderSeconds).toBe(0);
  });
});
