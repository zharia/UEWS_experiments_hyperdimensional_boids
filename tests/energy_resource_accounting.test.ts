/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { describe, expect, it } from 'vitest';
import { EcologicalAgent } from '../src/agents/agent/EcologicalAgent';
import { AnticCandidateGenerator } from '../src/antics/candidates/AnticCandidateGenerator';
import { MATURATION_GROWTH_COST_EU } from '../src/ecology/accounting/EnergyResourceAccounting';
import { ResourceSystem } from '../src/ecology/resources/ResourceSystem';
import { PopulationManager } from '../src/population/PopulationManager';
import { EcologySimulation } from '../src/simulation/EcologySimulation';
import { DiscreteEnvironmentalFieldGrid } from '../src/space/fields/EnvironmentalField';
import { Vector3D } from '../src/space/physical/Vector3D';

const FIXED_DT = 1 / 60;

function advanceSeconds(sim: EcologySimulation, seconds: number): void {
  const steps = Math.round(seconds / FIXED_DT);
  for (let i = 0; i < steps; i++) {
    sim.stepFixed(FIXED_DT, 20, 0);
  }
}

describe('Sprint M3.2 — Energy and resource accounting', () => {
  it('enforces exact energy (EU) and resource biomass (RU) conservation across multi-step runs with feeding, drops, growth, reproduction, and death', () => {
    const sim = new EcologySimulation(2027);
    sim.agents = [];
    sim.populations = new PopulationManager();
    sim.resources.resources = [];

    // Cohort mixing a hungry juvenile about to mature, two fertile adults, and one near-starvation organism
    const juvenile = new EcologicalAgent('m32_juv', 'neon_tetra', new Vector3D(0, 0, 0), 50);
    juvenile.lifecycle = 'juvenile';
    juvenile.ageSeconds = 34.0;
    juvenile.energy = 60.0;
    juvenile.health = 100;

    const guppyA = new EcologicalAgent('m32_rep_a', 'golden_guppy', new Vector3D(-0.4, 0, 0), 50);
    guppyA.lifecycle = 'mature';
    guppyA.ageSeconds = 60;
    guppyA.energy = 95.0;
    guppyA.health = 100;

    const guppyB = new EcologicalAgent('m32_rep_b', 'golden_guppy', new Vector3D(0.4, 0, 0), 50);
    guppyB.lifecycle = 'mature';
    guppyB.ageSeconds = 60;
    guppyB.energy = 95.0;
    guppyB.health = 100;
    guppyA.relationships.modifyRelationship(guppyB.id, 0.6, 0.7, 0, 0);
    guppyB.relationships.modifyRelationship(guppyA.id, 0.6, 0.7, 0, 0);

    const starving = new EcologicalAgent('m32_starve', 'hermit_crab', new Vector3D(10, -6.5, 0), 50);
    starving.lifecycle = 'mature';
    starving.ageSeconds = 80;
    starving.energy = 0.02;
    starving.health = 2.0;

    sim.agents.push(juvenile, guppyA, guppyB, starving);
    sim.resources.resources.push({
      id: 'm32_biofilm',
      type: 'biofilm_patch',
      position: new Vector3D(-1, -6.2, 0),
      quantity: 0.4,
      maxQuantity: 1.0,
      regenerationRate: 0.01,
      createdAt: 0,
      decayTimeSeconds: Infinity,
    });
    sim.populations.synchronize(sim.agents, 0);
    sim.resetAccountingBaseline();

    // Introduce external nourishment via dropFood and step long enough for feeding, maturation, starvation death, detritus decay/cycling, and reproduction
    sim.dropFood(0, 0, 0, 1.0);
    advanceSeconds(sim, 26);

    const telemetry = sim.getTelemetry();
    const acct = telemetry.energyResourceAccounting;

    expect(acct.birthsTotal).toBeGreaterThanOrEqual(1);
    expect(acct.deathsTotal).toBeGreaterThanOrEqual(1);
    expect(acct.starvationDeathsTotal).toBeGreaterThanOrEqual(1);
    expect(acct.feedingEventsTotal).toBeGreaterThanOrEqual(1);

    // Every energy source and sink reconciles against live agent reserves within floating-point precision
    expect(acct.energyBreakdown.basalMetabolismEU).toBeGreaterThan(0);
    expect(acct.energyBreakdown.locomotionMetabolismEU).toBeGreaterThanOrEqual(0);
    expect(acct.energyBreakdown.growthMaturationEU).toBeCloseTo(MATURATION_GROWTH_COST_EU, 6);
    expect(acct.energyBreakdown.reproductionParentCostEU).toBeCloseTo(
      acct.energyBreakdown.offspringSeedEU + acct.energyBreakdown.reproductionOverheadEU,
      9
    );
    expect(acct.totalEnergyInflowEU).toBeGreaterThan(0);
    expect(acct.totalEnergyOutflowEU).toBeGreaterThan(0);
    expect(acct.energyDiscrepancyEU).toBeCloseTo(0, 8);

    // Every resource inflow and outflow reconciles against resource pool stock
    expect(acct.resourceBreakdown.droppedFoodRU).toBeCloseTo(1.0, 9);
    expect(acct.resourceBreakdown.primaryProductionRU).toBeGreaterThan(0);
    expect(acct.resourceBreakdown.detritusFromMortalityRU).toBeGreaterThan(0);
    expect(acct.totalResourceConsumedRU).toBeGreaterThan(0);
    expect(acct.resourceDiscrepancyRU).toBeCloseTo(0, 8);

    // Persistence round-trip preserves cumulative accounting ledger state cleanly
    const snapshot = sim.captureWorldState('0.2');
    const restoredSim = new EcologySimulation(1);
    restoredSim.restoreWorldState(snapshot);
    const restoredAcct = restoredSim.getTelemetry().energyResourceAccounting;
    expect(restoredAcct.birthsTotal).toBe(acct.birthsTotal);
    expect(restoredAcct.deathsTotal).toBe(acct.deathsTotal);
    expect(restoredAcct.feedingEventsTotal).toBe(acct.feedingEventsTotal);
    expect(restoredAcct.energyDiscrepancyEU).toBeCloseTo(0, 8);
    expect(restoredAcct.resourceDiscrepancyRU).toBeCloseTo(0, 8);
  });

  it('constrains resource consumption strictly by physical availability across competing agents', () => {
    const sim = new EcologySimulation(404);
    sim.agents = [];
    sim.populations = new PopulationManager();
    sim.resources.resources = [];

    const a1 = new EcologicalAgent('comp_1', 'golden_guppy', new Vector3D(0, 0, 0), 50);
    const a2 = new EcologicalAgent('comp_2', 'golden_guppy', new Vector3D(0.1, 0, 0), 50);
    for (const a of [a1, a2]) {
      a.energy = 10.0;
      a.drives.set('hunger', 0.95);
    }
    sim.agents.push(a1, a2);
    sim.resources.addFoodPellet(new Vector3D(0, 0, 0), 0, 0.12);
    sim.populations.synchronize(sim.agents, 0);
    sim.resetAccountingBaseline();

    advanceSeconds(sim, 3);

    const acct = sim.getTelemetry().energyResourceAccounting;
    // Total food consumed plus any dissolved/decayed loss cannot exceed the finite 0.12 RU pellet
    expect(acct.resourceBreakdown.consumedFoodPelletRU).toBeLessThanOrEqual(0.12 + 1e-9);
    expect(acct.totalResourceDepletedRU).toBeLessThanOrEqual(0.12 + 1e-9);
    // Gross foraging energy cannot exceed 0.12 RU * consumptionRate (22 EU/RU)
    expect(acct.energyBreakdown.foragingGrossGainEU).toBeLessThanOrEqual(0.12 * 22.0 + 1e-9);
    expect(acct.energyDiscrepancyEU).toBeCloseTo(0, 9);
    expect(acct.resourceDiscrepancyRU).toBeCloseTo(0, 9);
  });

  it('enforces explicit light- and nutrient-limited logistic regeneration rules for primary producers', () => {
    const setupFieldGrid = (light: number, nutrients: number) => {
      const grid = new DiscreteEnvironmentalFieldGrid();
      for (let x = -14; x <= 14; x += 2) {
        for (let y = -7; y <= 7; y += 2) {
          for (let z = -6; z <= 6; z += 2) {
            grid.set(x, y, z, 'illumination', light);
            grid.set(x, y, z, 'nutrients', nutrients);
          }
        }
      }
      return grid;
    };

    const runRegen = (light: number, nutrients: number, initialQty = 0.25) => {
      const res = new ResourceSystem();
      res.resources = [
        {
          id: 'test_biofilm',
          type: 'biofilm_patch',
          position: new Vector3D(0, -6.2, 0),
          quantity: initialQty,
          maxQuantity: 1.0,
          regenerationRate: 0.02,
          createdAt: 0,
          decayTimeSeconds: Infinity,
        },
      ];
      const fields = setupFieldGrid(light, nutrients);
      const update = res.update(10.0, 10.0, fields);
      return {
        quantity: res.resources[0].quantity,
        primaryProductionRU: update.primaryProductionRU,
        remainingNutrients: fields.sample(0, -6.2, 0, 'nutrients'),
      };
    };

    const dark = runRegen(0.0, 0.8);
    const nutrientDepleted = runRegen(0.8, 0.0);
    const lowResource = runRegen(0.3, 0.3);
    const rich = runRegen(0.95, 0.95);
    const nearCapacity = runRegen(0.95, 0.95, 0.99);

    expect(dark.primaryProductionRU).toBe(0);
    expect(dark.quantity).toBeCloseTo(0.25, 9);
    expect(nutrientDepleted.primaryProductionRU).toBe(0);
    expect(nutrientDepleted.quantity).toBeCloseTo(0.25, 9);

    // Rich light + nutrients outpaces low light/nutrients and draws local dissolved nutrients
    expect(rich.primaryProductionRU).toBeGreaterThan(lowResource.primaryProductionRU);
    expect(rich.remainingNutrients).toBeLessThan(0.95);

    // Never exceeds maxQuantity capacity
    expect(nearCapacity.quantity).toBeLessThanOrEqual(1.0);
  });

  it('produces expected directional changes across controlled scenarios from identical initial states and seeds', () => {
    const buildControlledSim = (seed: number, speedX: number, initialEnergy = 55) => {
      const sim = new EcologySimulation(seed);
      sim.agents = [];
      sim.populations = new PopulationManager();
      sim.resources.resources = [];
      const fish = new EcologicalAgent(
        'ctrl_fish',
        'neon_tetra',
        new Vector3D(0, 0, 0),
        50,
        new Vector3D(speedX, 0, 0),
        0
      );
      fish.energy = initialEnergy;
      fish.health = 80;
      fish.drives.set('hunger', 0.8);
      sim.agents.push(fish);
      sim.populations.synchronize(sim.agents, 0);
      sim.resetAccountingBaseline();
      return sim;
    };

    // Scenario A: Abundant food vs food scarcity
    const abundantSim = buildControlledSim(7001, 0, 40);
    abundantSim.dropFood(0.2, 0, 0, 1.5);
    const scarceSim = buildControlledSim(7001, 0, 40);

    advanceSeconds(abundantSim, 18);
    advanceSeconds(scarceSim, 18);

    const abundantAcct = abundantSim.getTelemetry().energyResourceAccounting;
    const scarceAcct = scarceSim.getTelemetry().energyResourceAccounting;

    expect(abundantAcct.feedingEventsTotal).toBeGreaterThan(0);
    expect(scarceAcct.feedingEventsTotal).toBe(0);
    expect(abundantSim.agents[0].energy).toBeGreaterThan(scarceSim.agents[0].energy);
    expect(abundantAcct.energyDiscrepancyEU).toBeCloseTo(0, 8);
    expect(scarceAcct.energyDiscrepancyEU).toBeCloseTo(0, 8);

    // Scenario B: Higher sustained locomotion speed increases locomotion energy outflow from identical baseline
    const slowSim = buildControlledSim(7002, 0.25, 80);
    slowSim.agents[0].steering.maxSpeed = 0.3;
    slowSim.agents[0].steering.maxForce = 0.4;
    const fastSim = buildControlledSim(7002, 3.0, 80);
    fastSim.agents[0].steering.maxSpeed = 3.5;
    fastSim.agents[0].steering.maxForce = 6.0;

    advanceSeconds(slowSim, 4);
    advanceSeconds(fastSim, 4);

    const slowAcct = slowSim.getTelemetry().energyResourceAccounting;
    const fastAcct = fastSim.getTelemetry().energyResourceAccounting;

    expect(fastAcct.energyBreakdown.locomotionMetabolismEU).toBeGreaterThan(
      slowAcct.energyBreakdown.locomotionMetabolismEU * 3
    );
    expect(fastSim.agents[0].energy).toBeLessThan(slowSim.agents[0].energy);
    expect(slowAcct.energyDiscrepancyEU).toBeCloseTo(0, 8);
    expect(fastAcct.energyDiscrepancyEU).toBeCloseTo(0, 8);
  });

  it('does not generate phantom energy rewards during resting or social/feeding antics', () => {
    const gen = new AnticCandidateGenerator();
    const tiredCrab = new EcologicalAgent('tired_crab', 'hermit_crab', new Vector3D(0, -6.2, 0));
    tiredCrab.drives.set('rest', 0.9);
    const hungryA = new EcologicalAgent('h1', 'neon_tetra', new Vector3D(0, 0, 0));
    const hungryB = new EcologicalAgent('h2', 'neon_tetra', new Vector3D(0.5, 0, 0));
    hungryA.drives.set('hunger', 0.9);
    hungryB.drives.set('hunger', 0.9);

    const candidates = gen.generateCandidates(
      [tiredCrab, hungryA, hungryB],
      [
        {
          id: 'p1',
          type: 'food_pellet',
          position: new Vector3D(0.2, 0, 0),
          quantity: 1.0,
          maxQuantity: 1.0,
          regenerationRate: 0,
          createdAt: 0,
          decayTimeSeconds: 45,
        },
        {
          id: 'd1',
          type: 'detritus',
          position: new Vector3D(0.2, -6.2, 0),
          quantity: 1.0,
          maxQuantity: 1.0,
          regenerationRate: 0,
          createdAt: 0,
          decayTimeSeconds: 90,
        },
      ],
      10
    );

    const phantomEnergyAntics = candidates.filter((c) =>
      c.antic.stateEffects.some((eff) => (eff.energyDelta ?? 0) > 0)
    );
    expect(phantomEnergyAntics).toEqual([]);
  });
});
