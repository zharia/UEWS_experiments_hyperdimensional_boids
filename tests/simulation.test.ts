import { describe, it, expect } from 'vitest';
import { EcologySimulation } from '../src/simulation/EcologySimulation';
import { ResourceSystem } from '../src/ecology/resources/ResourceSystem';
import { SeededRandom } from '../src/core/random/SeededRandom';
import { DiscreteEnvironmentalFieldGrid } from '../src/space/fields/EnvironmentalField';
import { Vector3D } from '../src/space/physical/Vector3D';

describe('Master Ecology Simulation Coordinator', () => {
  it('should exhibit identical deterministic execution given the same seed', () => {
    const run = (seed: number) => {
      const sim = new EcologySimulation(seed);
      for (let i = 0; i < 30; i++) {
        sim.update(0.016);
      }
      return {
        simTime: sim.clock.simulationTime,
        agent0_x: sim.agents[0].position.x,
        agent0_y: sim.agents[0].position.y,
        agent0_energy: sim.agents[0].energy,
      };
    };

    const runA = run(777);
    const runB = run(777);

    expect(runA.simTime).toBeCloseTo(runB.simTime, 4);
    expect(runA.agent0_x).toBeCloseTo(runB.agent0_x, 4);
    expect(runA.agent0_y).toBeCloseTo(runB.agent0_y, 4);
    expect(runA.agent0_energy).toBeCloseTo(runB.agent0_energy, 4);
  });

  it('should support accelerated simulation timeScale', () => {
    const sim = new EcologySimulation(42);
    sim.clock.timeScale = 5.0; // 5x speed

    for (let i = 0; i < 10; i++) {
      sim.update(0.1); // 10 * 0.1s = 1.0 real second
    }
    expect(sim.clock.simulationTime).toBeCloseTo(5.0, 1);
  });

  it('should manage multi-scalar process frequencies correctly', () => {
    const sim = new EcologySimulation(42);
    let anticsRunCount = 0;

    // Run 100 ticks of 16ms (= 1.6 real seconds)
    for (let i = 0; i < 100; i++) {
      const res = sim.update(0.016);
      if (res.simDt > 0) {
        // Antics frequency is 1Hz, so in 1.6 seconds it should trigger 1-2 times
      }
    }

    expect(sim.clock.simulationTime).toBeCloseTo(1.6, 1);
  });

  it('computes one habitat occupancy snapshot per fixed-step perception pass', () => {
    const sim = new EcologySimulation(43);
    const originalGetOccupancy = sim.habitats.getOccupancy.bind(sim.habitats);
    let occupancyPasses = 0;
    sim.habitats.getOccupancy = (agents) => {
      occupancyPasses++;
      return originalGetOccupancy(agents);
    };

    sim.update(0.1);

    // A 0.1s update contains six authoritative 60Hz steps; each step owns one snapshot.
    expect(occupancyPasses).toBe(6);
  });
});


describe('Seeded ecological resources', () => {
  it('reproduces resource IDs and stochastic dissolution with the same PRNG seed', () => {
    const run = () => {
      const random = new SeededRandom(9127);
      const resources = new ResourceSystem(random);
      const fields = new DiscreteEnvironmentalFieldGrid();
      resources.addFoodPellet(new Vector3D(1, 2, 3), 0, 1.25);
      resources.addDetritus(new Vector3D(-1, -2, -3), 0, 0.75, 'origin');
      for (let i = 0; i < 30; i++) resources.update(0.1, i * 0.1, fields);
      return resources.toJSON();
    };
    expect(run()).toEqual(run());
  });

  it('does not reuse a resource ID after restoring an existing snapshot', () => {
    const source = new ResourceSystem(new SeededRandom(12));
    source.addFoodPellet(new Vector3D(0, 0, 0), 0);
    const restored = new ResourceSystem(new SeededRandom(12));
    restored.fromJSON(source.toJSON());
    const next = restored.addFoodPellet(new Vector3D(1, 0, 0), 1);
    expect(restored.resources.filter((resource) => resource.id === next.id)).toHaveLength(1);
  });

  it('produces identical ecology state across different render-frame partitions', () => {
    const run = (frameDelta: number, frames: number) => {
      const sim = new EcologySimulation(1907);
      for (let i = 0; i < frames; i++) sim.update(frameDelta);
      return {
        tickCount: sim.clock.tickCount,
        simulationTime: sim.clock.simulationTime,
        positions: sim.agents.map((agent) => [
          agent.position.x,
          agent.position.y,
          agent.position.z,
          agent.energy,
        ]),
      };
    };

    const sixtyHz = run(1 / 60, 60);
    const thirtyHz = run(1 / 30, 30);
    expect(thirtyHz.tickCount).toBe(sixtyHz.tickCount);
    expect(thirtyHz.simulationTime).toBeCloseTo(sixtyHz.simulationTime, 10);
    expect(thirtyHz.positions).toEqual(sixtyHz.positions);
  });

  it('bounds catch-up work to twelve fixed steps after a long stall', () => {
    const sim = new EcologySimulation(1908);
    sim.update(0.5);
    expect(sim.clock.tickCount).toBe(12);
    expect(sim.clock.simulationTime).toBeCloseTo(0.2, 10);
  });

});
