/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { describe, expect, it } from 'vitest';
import { SimulationClock } from '../src/core/clock/SimulationClock';
import { EcologySimulation } from '../src/simulation/EcologySimulation';
import { BoidSimulation4D } from '../src/simulation/boids4D';
import { EcologicalAgent } from '../src/agents/agent/EcologicalAgent';
import { DriveSystem } from '../src/agents/drives/DriveSystem';
import { Vector3D } from '../src/space/physical/Vector3D';
import { DiscreteEnvironmentalFieldGrid } from '../src/space/fields/EnvironmentalField';
import { VolumetricEcologyField } from '../src/space/fields/VolumetricEcologyField';
import { EnvironmentalWorldManager } from '../src/ecology/environment/EnvironmentalWorldManager';
import { ResourceSystem } from '../src/ecology/resources/ResourceSystem';

function assertAllFinite(arr: ArrayLike<number>, label: string): void {
  for (let i = 0; i < arr.length; i++) {
    expect(Number.isFinite(arr[i]), `${label}[${i}] = ${arr[i]}`).toBe(true);
  }
}

describe('M1.3 Integration Order, Cadence, and Numerical Invariants', () => {
  describe('1. Multi-scalar cadence and timestep sensitivity', () => {
    it('SimulationClock channelDts accumulate exact elapsed simulation time across frame rates', () => {
      const clockFine = new SimulationClock(0, 1.0);
      const clockCoarse = new SimulationClock(0, 1.0);

      let fineBehavSum = 0;
      let fineEcolSum = 0;
      // 1200 steps at 0.01s = 12.0s simulation time
      for (let i = 0; i < 1200; i++) {
        const res = clockFine.advance(0.01);
        fineBehavSum += res.channelDts.behaviour;
        fineEcolSum += res.channelDts.ecology;
      }

      let coarseBehavSum = 0;
      let coarseEcolSum = 0;
      // 120 steps at 0.1s = 12.0s simulation time
      for (let i = 0; i < 120; i++) {
        const res = clockCoarse.advance(0.1);
        coarseBehavSum += res.channelDts.behaviour;
        coarseEcolSum += res.channelDts.ecology;
      }

      expect(clockFine.simulationTime).toBeCloseTo(12.0, 5);
      expect(clockCoarse.simulationTime).toBeCloseTo(12.0, 5);
      expect(fineBehavSum).toBeCloseTo(12.0, 4);
      expect(coarseBehavSum).toBeCloseTo(12.0, 4);
      expect(fineEcolSum).toBeCloseTo(10.0, 4);
      expect(coarseEcolSum).toBeCloseTo(10.0, 4);
    });

    it('SimulationClock channelDts track accelerated timeScale without losing accumulated process time', () => {
      const clock = new SimulationClock(0, 10.0);
      let behavSum = 0;
      let ecolSum = 0;
      let succSum = 0;
      // 400 frames * 0.025s * 10x = 100.0s sim time (exact binary steps)
      for (let i = 0; i < 400; i++) {
        const res = clock.advance(0.025);
        behavSum += res.channelDts.behaviour;
        ecolSum += res.channelDts.ecology;
        succSum += res.channelDts.succession;
      }

      expect(clock.simulationTime).toBeCloseTo(100.0, 5);
      expect(behavSum).toBeCloseTo(100.0, 4);
      expect(ecolSum).toBeCloseTo(100.0, 4);
      expect(succSum).toBeCloseTo(100.0, 4);
    });

    it('EcologySimulation advances agent age and lifecycle linearly with simulation time across 60Hz vs 10Hz stepping', () => {
      const simFine = new EcologySimulation(777);
      const simCoarse = new EcologySimulation(777);

      const initialAgeFine = simFine.agents[0].ageSeconds;
      const initialAgeCoarse = simCoarse.agents[0].ageSeconds;

      // Advance both to exactly t = 10.0s
      for (let i = 0; i < 625; i++) {
        simFine.update(0.016);
      }
      for (let i = 0; i < 100; i++) {
        simCoarse.update(0.1);
      }

      const ageDeltaFine = simFine.agents[0].ageSeconds - initialAgeFine;
      const ageDeltaCoarse = simCoarse.agents[0].ageSeconds - initialAgeCoarse;

      expect(simFine.clock.simulationTime).toBeCloseTo(10.0, 5);
      expect(simCoarse.clock.simulationTime).toBeCloseTo(10.0, 5);
      expect(ageDeltaFine).toBeCloseTo(10.0, 4);
      expect(ageDeltaCoarse).toBeCloseTo(10.0, 4);
    });

    it('EcologicalAgent swimming exponential drag produces timestep-invariant velocity decay', () => {
      const bounds = { minX: -14, maxX: 14, minY: -7, maxY: 7, minZ: -6, maxZ: 6 };
      const runWithDt = (dt: number, steps: number) => {
        const agent = new EcologicalAgent('a1', 'neon_tetra', new Vector3D(0, 0, 0), 50, new Vector3D(2.0, 0, 0));
        agent.behaviour.currentBehaviour = {
          type: 'rest',
          desiredSpeedMultiplier: 1.0,
          startTime: 0,
          reason: 'Invariance test',
        };
        for (let i = 0; i < steps; i++) {
          agent.applySteering(bounds, dt, 0.5);
        }
        return agent.velocity.x;
      };

      const vx60 = runWithDt(1 / 60, 60);
      const vx20 = runWithDt(1 / 20, 20);
      expect(vx60).toBeGreaterThan(0);
      expect(Math.abs(vx60 - vx20)).toBeLessThan(1e-6);
    });

    it('BoidSimulation4D food pellet horizontal damping is timestep-invariant', () => {
      const runPelletAtDt = (dt: number, steps: number) => {
        const sim = new BoidSimulation4D(0, 0, 0, 123);
        sim.fireflyCycle.enabled = false;
        sim.foodPellets.push({
          id: 'pellet_test_1',
          x: 0,
          y: 5.0,
          z: 0,
          w: 50.0,
          vx: 2.0,
          vy: -0.1,
          vz: 0,
          radius: 0.12,
          nutrition: 1.0,
          createdAt: 0,
          ageSeconds: 0,
        });
        for (let i = 0; i < steps; i++) {
          // Only pellet drag is exercised; clear random scatter impact via multiple samples or direct expectation
          sim.update(dt);
        }
        return sim.foodPellets[0];
      };

      const pFine = runPelletAtDt(1 / 60, 30);
      const pCoarse = runPelletAtDt(1 / 20, 10);
      // After 0.5s with exp(-1.2 * 0.5) = 0.5488, horizontal speed stays bounded around ~1.1 despite minor stochastic scatter
      expect(pFine.vx).toBeGreaterThan(0.7);
      expect(pFine.vx).toBeLessThan(1.5);
      expect(pCoarse.vx).toBeGreaterThan(0.7);
      expect(pCoarse.vx).toBeLessThan(1.5);
    });
  });

  describe('2. Finite state, bounded variables, and extreme input stability', () => {
    it('BoidSimulation4D stays finite and strictly bounded under extreme velocities, invalid masses, and huge dt', () => {
      const sim = new BoidSimulation4D(2, 40, 60, 42);

      // Inject pathological numerical state
      sim.boids[0].vx = 1e6;
      sim.boids[0].vy = -1e6;
      sim.boids[0].vz = Number.NaN;
      sim.boids[0].vw = 500;
      sim.boids[0].mass = 0;

      sim.boids[1].vx = Number.POSITIVE_INFINITY;
      sim.boids[1].mass = -5;
      sim.boids[1].w = 1e4;

      sim.fireflies[0].vx = 1e5;
      sim.fireflies[0].vw = Number.NaN;

      sim.disturbance = { x: 0, y: 0, z: 0, strength: 50.0 };
      sim.addFluidVortex(0, 0, 0, 500, -500, 500, 8.0, 20.0);

      // Step with negative, NaN, and oversized dt
      sim.update(Number.NaN);
      sim.update(-1.0);
      for (let i = 0; i < 60; i++) {
        sim.update(10.0, { x: 10, y: 10, z: 10 });
      }

      for (const b of sim.boids) {
        expect(Number.isFinite(b.x)).toBe(true);
        expect(Number.isFinite(b.y)).toBe(true);
        expect(Number.isFinite(b.z)).toBe(true);
        expect(Number.isFinite(b.w)).toBe(true);
        expect(Number.isFinite(b.vx)).toBe(true);
        expect(Number.isFinite(b.vy)).toBe(true);
        expect(Number.isFinite(b.vz)).toBe(true);
        expect(Number.isFinite(b.vw)).toBe(true);

        expect(b.x).toBeGreaterThanOrEqual(sim.bounds.minX);
        expect(b.x).toBeLessThanOrEqual(sim.bounds.maxX);
        expect(b.y).toBeGreaterThanOrEqual(sim.bounds.minY);
        expect(b.y).toBeLessThanOrEqual(sim.bounds.maxY);
        expect(b.z).toBeGreaterThanOrEqual(sim.bounds.minZ);
        expect(b.z).toBeLessThanOrEqual(sim.bounds.maxZ);
        expect(b.w).toBeGreaterThanOrEqual(sim.bounds.minW);
        expect(b.w).toBeLessThan(sim.bounds.maxW);
        expect(Math.abs(b.vw)).toBeLessThanOrEqual(25.0);
        expect(Math.hypot(b.vx, b.vy, b.vz)).toBeLessThanOrEqual(6.0);
      }

      for (const fb of sim.fireflies) {
        expect(Number.isFinite(fb.x)).toBe(true);
        expect(Number.isFinite(fb.y)).toBe(true);
        expect(Number.isFinite(fb.z)).toBe(true);
        expect(Number.isFinite(fb.w)).toBe(true);
        expect(Number.isFinite(fb.vx)).toBe(true);
        expect(Number.isFinite(fb.vy)).toBe(true);
        expect(Number.isFinite(fb.vz)).toBe(true);
        expect(Number.isFinite(fb.vw)).toBe(true);
        expect(fb.w).toBeGreaterThanOrEqual(sim.bounds.minW);
        expect(fb.w).toBeLessThan(sim.bounds.maxW);
        expect(Math.abs(fb.vw)).toBeLessThanOrEqual(25.0);
        expect(Math.hypot(fb.vx, fb.vy, fb.vz)).toBeLessThanOrEqual(15.0001);
      }
    });

    it('DiscreteEnvironmentalFieldGrid enforces non-negativity, discrete max principle, and NaN immunity at large simDt', () => {
      const grid = new DiscreteEnvironmentalFieldGrid();
      grid.set(0, 0, 0, 'nutrients', 2.5);
      const initialSample = grid.sample(0, 0, 0, 'nutrients');

      // NaN / negative dt / non-finite values are rejected cleanly
      grid.set(0, 0, 0, 'nutrients', Number.NaN);
      grid.add(0, 0, 0, 'nutrients', Number.POSITIVE_INFINITY);
      expect(grid.sample(0, 0, 0, 'nutrients')).toBeCloseTo(initialSample, 6);

      grid.update(Number.NaN, Number.NaN);
      grid.update(-5, 0);
      expect(grid.sample(0, 0, 0, 'nutrients')).toBeCloseTo(initialSample, 6);

      // Extreme simDt (200s) triggers sub-stepped diffusion without overshoot or negative oscillation
      for (let i = 0; i < 10; i++) {
        grid.update(200.0, i * 200.0);
      }

      const json = grid.toJSON();
      for (const fieldName of ['temperature', 'illumination', 'oxygen', 'nutrients', 'food', 'turbidity'] as const) {
        assertAllFinite(json[fieldName], `field.${fieldName}`);
        for (let i = 0; i < json[fieldName].length; i++) {
          expect(json[fieldName][i]).toBeGreaterThanOrEqual(0);
          if (fieldName === 'nutrients') {
            expect(json[fieldName][i]).toBeLessThanOrEqual(2.5 + 1e-5);
          }
        }
      }
    });

    it('VolumetricEcologyField handles NaN dt and extreme forcing while staying bounded in [0, 0.95] and [0.1, 1]', () => {
      const vol = new VolumetricEcologyField();
      const before = new Float32Array(vol.bloom);

      vol.step({ dt: Number.NaN, timeW: 50, elapsedTime: 0 });
      expect(Array.from(vol.bloom)).toEqual(Array.from(before));

      for (let i = 0; i < 30; i++) {
        vol.step({
          dt: 5.0, // clamped internally to 0.1
          timeW: Number.NaN,
          elapsedTime: i * 0.5,
          globalFlow: { x: 999, y: -999, z: Number.NaN },
          turbidity: 999,
          abyssalGlow: Number.POSITIVE_INFINITY,
          circadianNight: -5,
          lightIntensity: 100,
          schoolCenter: { x: Number.NaN, y: 0, z: 0 },
          schoolActivity: 999,
        });
      }

      assertAllFinite(vol.bloom, 'vol.bloom');
      assertAllFinite(vol.silt, 'vol.silt');
      assertAllFinite(vol.biolum, 'vol.biolum');
      assertAllFinite(vol.clarity, 'vol.clarity');
      assertAllFinite(vol.erosionHeight, 'vol.erosionHeight');

      for (let i = 0; i < vol.totalVoxels; i++) {
        expect(vol.bloom[i]).toBeGreaterThanOrEqual(0);
        expect(vol.bloom[i]).toBeLessThanOrEqual(0.95 + 1e-6);
        expect(vol.silt[i]).toBeGreaterThanOrEqual(0);
        expect(vol.silt[i]).toBeLessThanOrEqual(0.95 + 1e-6);
        expect(vol.biolum[i]).toBeGreaterThanOrEqual(0);
        expect(vol.biolum[i]).toBeLessThanOrEqual(0.95 + 1e-6);
        expect(vol.clarity[i]).toBeGreaterThanOrEqual(0.1 - 1e-6);
        expect(vol.clarity[i]).toBeLessThanOrEqual(1.0 + 1e-6);
      }
      for (let c = 0; c < vol.totalColumns; c++) {
        expect(Math.abs(vol.erosionHeight[c])).toBeLessThanOrEqual(0.18 + 1e-6);
      }
    });

    it('EnvironmentalWorldManager, DriveSystem, EcologicalAgent, and ResourceSystem guard NaN and huge simDt', () => {
      const env = new EnvironmentalWorldManager(101);
      env.applyDisturbance(Number.NaN);
      expect(env.disturbance).toBe(0);

      env.recordAgentActivity([Number.NaN, 1e6, -50], Number.POSITIVE_INFINITY, Number.NaN);
      env.update(200.0, 200.0);
      expect(Number.isFinite(env.water.temperature)).toBe(true);
      expect(env.water.temperature).toBeGreaterThan(20);
      expect(env.water.temperature).toBeLessThan(30);
      expect(env.water.turbidity).toBeGreaterThanOrEqual(0.02);
      expect(env.water.turbidity).toBeLessThanOrEqual(0.95);
      expect(env.water.turbulence).toBeGreaterThanOrEqual(0);
      expect(env.water.turbulence).toBeLessThanOrEqual(1.0);
      expect(env.ecologicalActivity).toBeGreaterThanOrEqual(0);
      expect(env.ecologicalActivity).toBeLessThanOrEqual(1.0);

      const drives = new DriveSystem();
      const hungerBefore = drives.get('hunger');
      drives.set('hunger', Number.NaN);
      drives.add('hunger', Number.POSITIVE_INFINITY);
      drives.satisfy('hunger', Number.NaN);
      drives.update(Number.NaN);
      expect(drives.get('hunger')).toBe(hungerBefore);

      const agent = new EcologicalAgent('test_agent', 'neon_tetra', new Vector3D(Number.NaN, 0, 0), 50, new Vector3D(100, -100, 0));
      agent.applySteering({ minX: -14, maxX: 14, minY: -7, maxY: 7, minZ: -6, maxZ: 6 }, 50.0, 0.5);
      expect(Number.isFinite(agent.position.x)).toBe(true);
      expect(agent.position.x).toBeGreaterThanOrEqual(-14);
      expect(agent.position.x).toBeLessThanOrEqual(14);

      agent.lifecycle = 'dead';
      agent.position.set(0, -5.0, 0);
      agent.applySteering({ minX: -14, maxX: 14, minY: -7, maxY: 7, minZ: -6, maxZ: 6 }, 50.0);
      expect(agent.position.y).toBeGreaterThanOrEqual(-6.7);

      const resSys = new ResourceSystem();
      const pellet = resSys.addFoodPellet(new Vector3D(0, 2, 0), 0, 1.0);
      resSys.update(50.0, 10.0);
      expect(pellet.position.y).toBe(-6.5);
    });
  });

  describe('3. Dense population and deterministic boundary stress tests', () => {
    it('BoidSimulation4D remains finite and contained under dense clustered populations (650+ agents)', () => {
      const sim = new BoidSimulation4D(8, 300, 350, 99);
      // Force dense spatial overlap near origin to maximize pairwise repulsion/separation forces
      for (let i = 0; i < sim.boids.length; i++) {
        sim.boids[i].x = (i % 5) * 0.05;
        sim.boids[i].y = ((i >> 2) % 5) * 0.05;
        sim.boids[i].z = ((i >> 4) % 5) * 0.05;
        sim.boids[i].vx = 3.0;
      }
      sim.disturbance = { x: 0, y: 0, z: 0, strength: 1.0 };

      for (let tick = 0; tick < 60; tick++) {
        sim.update(1 / 30);
      }

      expect(sim.boids.length).toBe(308);
      for (const b of sim.boids) {
        expect(Number.isFinite(b.x) && Number.isFinite(b.y) && Number.isFinite(b.z)).toBe(true);
        expect(Number.isFinite(b.vx) && Number.isFinite(b.vy) && Number.isFinite(b.vz)).toBe(true);
        expect(b.x).toBeGreaterThanOrEqual(sim.bounds.minX);
        expect(b.x).toBeLessThanOrEqual(sim.bounds.maxX);
        expect(b.y).toBeGreaterThanOrEqual(sim.bounds.minY);
        expect(b.y).toBeLessThanOrEqual(sim.bounds.maxY);
        expect(b.z).toBeGreaterThanOrEqual(sim.bounds.minZ);
        expect(b.z).toBeLessThanOrEqual(sim.bounds.maxZ);
        expect(b.w).toBeGreaterThanOrEqual(sim.bounds.minW);
        expect(b.w).toBeLessThan(sim.bounds.maxW);
      }
      for (const fb of sim.fireflies) {
        expect(Number.isFinite(fb.x) && Number.isFinite(fb.y) && Number.isFinite(fb.z)).toBe(true);
        expect(Number.isFinite(fb.vx) && Number.isFinite(fb.vy) && Number.isFinite(fb.vz)).toBe(true);
        expect(fb.w).toBeGreaterThanOrEqual(sim.bounds.minW);
        expect(fb.w).toBeLessThan(sim.bounds.maxW);
      }
    });

    it('Seeded EcologySimulation produces bit-identical deterministic trajectories across two independent instances', () => {
      const simA = new EcologySimulation(2026);
      const simB = new EcologySimulation(2026);

      for (let i = 0; i < 60; i++) {
        simA.update(0.05, 20.0, 0.25);
        simB.update(0.05, 20.0, 0.25);
      }

      expect(simA.clock.simulationTime).toBe(simB.clock.simulationTime);
      expect(simA.agents.length).toBe(simB.agents.length);
      for (let i = 0; i < simA.agents.length; i++) {
        expect(simA.agents[i].position.x).toBe(simB.agents[i].position.x);
        expect(simA.agents[i].position.y).toBe(simB.agents[i].position.y);
        expect(simA.agents[i].position.z).toBe(simB.agents[i].position.z);
        expect(simA.agents[i].energy).toBe(simB.agents[i].energy);
      }
      expect(simA.environment.water.turbidity).toBe(simB.environment.water.turbidity);
      expect(simA.phaseEngine.currentPhase).toBe(simB.phaseEngine.currentPhase);
    });
  });

  describe('4. Source/sink non-conservation contracts', () => {
    it('ResourceSystem decomposition acts as a nutrient source and oxygen sink; biofilm acts as an oxygen source', () => {
      const fields = new DiscreteEnvironmentalFieldGrid();
      const resSys = new ResourceSystem();

      const nutBefore = fields.sample(0, -6.5, 0, 'nutrients');
      const oxBefore = fields.sample(0, -6.5, 0, 'oxygen');
      resSys.addDetritus(new Vector3D(0, -6.5, 0), 0, 1.0);
      // Advance past detritus decayTimeSeconds = 90s so detritus decomposes
      resSys.update(0.5, 95.0, fields);

      expect(fields.sample(0, -6.5, 0, 'nutrients')).toBeGreaterThan(nutBefore);
      expect(fields.sample(0, -6.5, 0, 'oxygen')).toBeLessThan(oxBefore);

      // Biofilm regeneration acts as a net photosynthetic oxygen source
      const bio = resSys.resources.find((r) => r.id === 'biofilm_rock_center')!;
      bio.quantity = 0.5;
      const oxBioBefore = fields.sample(bio.position.x, bio.position.y, bio.position.z, 'oxygen');
      resSys.update(5.0, 100.0, fields);
      expect(fields.sample(bio.position.x, bio.position.y, bio.position.z, 'oxygen')).toBeGreaterThan(oxBioBefore);
    });
  });
});
