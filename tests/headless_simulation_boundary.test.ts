import { describe, expect, it } from 'vitest';
import { BoidSimulation4D } from '../src/simulation/boids4D';
import { EcologySimulation } from '../src/simulation/EcologySimulation';

function runHeadlessScenario(renderDelta: number) {
  const boids = new BoidSimulation4D(2, 24, 18, 7319);
  const ecology = new EcologySimulation(7319);
  const duration = 2;
  const frames = Math.round(duration / renderDelta);

  for (let frame = 0; frame < frames; frame++) {
    boids.update(renderDelta, { x: 0.08, y: 0, z: -0.03 });
    ecology.update(renderDelta);
  }

  return {
    boidTime: boids.simulationTime,
    worldW: boids.currentTimeW,
    fish: boids.boids.map((b) => [b.x, b.y, b.z, b.w, b.vx, b.vy, b.vz]),
    fireflies: boids.fireflies.map((f) => [f.x, f.y, f.z, f.w, f.vx, f.vy, f.vz]),
    ecology: ecology.getTelemetry(),
  };
}

describe('headless simulation/rendering boundary', () => {
  it('advances both authoritative kernels without constructing a scene or DOM', () => {
    const boids = new BoidSimulation4D(2, 24, 18, 7319);
    const ecology = new EcologySimulation(7319);

    boids.update(1 / 60, { x: 0.08, y: 0, z: -0.03 });
    ecology.update(1 / 60);

    expect(boids.simulationTime).toBeGreaterThan(0);
    expect(ecology.getTelemetry().simulationTime).toBeGreaterThan(0);
    expect(boids.boids.length).toBeGreaterThan(0);
    expect(ecology.agents.length).toBeGreaterThan(0);
    for (const b of boids.boids) {
      expect([b.x, b.y, b.z, b.w, b.vx, b.vy, b.vz].every(Number.isFinite)).toBe(true);
    }
  });

  it('reproduces seeded state for identical headless inputs and render partitions', () => {
    const first = runHeadlessScenario(1 / 60);
    const second = runHeadlessScenario(1 / 60);

    expect(first.boidTime).toBe(second.boidTime);
    expect(first.worldW).toBe(second.worldW);
    expect(first.fish).toEqual(second.fish);
    expect(first.fireflies).toEqual(second.fireflies);
    expect(first.ecology.simulationTime).toBe(second.ecology.simulationTime);
    expect(first.ecology.agentCount).toBe(second.ecology.agentCount);
    expect(first.ecology.averageEnergy).toBe(second.ecology.averageEnergy);
  });

  it('keeps cognitive ecology time invariant across 30 Hz and 60 Hz caller partitions', () => {
    const at30Hz = runHeadlessScenario(1 / 30);
    const at60Hz = runHeadlessScenario(1 / 60);
    expect(at30Hz.ecology.simulationTime).toBeCloseTo(at60Hz.ecology.simulationTime, 10);
    expect(at30Hz.ecology.agentCount).toBe(at60Hz.ecology.agentCount);
    expect(at30Hz.ecology.averageEnergy).toBeCloseTo(at60Hz.ecology.averageEnergy, 10);
  });
});
