import { describe, expect, it } from 'vitest';
import { EcologySimulation } from '../src/simulation/EcologySimulation';

describe('EcologySimulation shared fixed-step entry point', () => {
  it('advances exactly one ecology quantum without using its standalone accumulator', () => {
    const ecology = new EcologySimulation(9142);
    const before = ecology.clock.simulationTime;

    const result = ecology.stepFixed(1 / 60, 20, 0);

    expect(result.simDt).toBeCloseTo(1 / 60, 10);
    expect(ecology.clock.simulationTime - before).toBeCloseTo(1 / 60, 10);
  });

  it('does not apply the ecology time scale a second time to shared quanta', () => {
    const ecology = new EcologySimulation(9145);
    ecology.clock.timeScale = 5;
    const before = ecology.clock.simulationTime;

    ecology.stepFixed(1 / 60);

    expect(ecology.clock.simulationTime - before).toBeCloseTo(1 / 60, 10);
  });

  it('rejects non-canonical step sizes rather than silently drifting clocks', () => {
    const ecology = new EcologySimulation(9143);
    expect(() => ecology.stepFixed(1 / 30)).toThrow(RangeError);
    expect(ecology.clock.simulationTime).toBe(0);
  });

  it('does not advance for invalid or non-positive deltas', () => {
    const ecology = new EcologySimulation(9144);
    expect(ecology.stepFixed(Number.NaN).simDt).toBe(0);
    expect(ecology.stepFixed(0).simDt).toBe(0);
    expect(ecology.clock.simulationTime).toBe(0);
  });
});
