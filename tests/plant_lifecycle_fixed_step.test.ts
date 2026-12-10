import { describe, expect, it } from 'vitest';
import { FixedStepAccumulator } from '../src/core/clock/FixedStepAccumulator';
import { PlantLifecycleSimulation } from '../src/simulation/plantLifecycle';

function runAtRenderRate(renderHz: number): number {
  const lifecycle = new PlantLifecycleSimulation();
  const accumulator = new FixedStepAccumulator(1 / 60, 16);
  const frameDt = 1 / renderHz;
  const frames = renderHz * 8;

  for (let frame = 0; frame < frames; frame++) {
    const advance = accumulator.advance(frameDt, (fixedDt) => {
      lifecycle.update(fixedDt, 1.0, { x: 0.2, y: 0, z: -0.1 }, 12.0);
    });
    expect(advance.steps).toBeGreaterThanOrEqual(0);
  }

  return lifecycle.simulationTime;
}

describe('plant lifecycle shared fixed-step clock', () => {
  it('advances the same biological time at 30, 60 and 120 Hz render cadence', () => {
    const at30 = runAtRenderRate(30);
    const at60 = runAtRenderRate(60);
    const at120 = runAtRenderRate(120);

    expect(at30).toBeCloseTo(8, 8);
    expect(at60).toBeCloseTo(8, 8);
    expect(at120).toBeCloseTo(8, 8);
    expect(at30).toBe(at60);
    expect(at60).toBe(at120);
  });

  it('does not advance while the shared scheduler is paused', () => {
    const lifecycle = new PlantLifecycleSimulation();
    lifecycle.setPaused(true);
    const accumulator = new FixedStepAccumulator(1 / 60, 16);
    accumulator.advance(1, (fixedDt) => lifecycle.update(fixedDt));
    expect(lifecycle.simulationTime).toBe(0);
  });
});
