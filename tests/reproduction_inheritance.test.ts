/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { describe, expect, it } from 'vitest';
import { EcologicalAgent } from '../src/agents/agent/EcologicalAgent';
import { AnticCandidateGenerator } from '../src/antics/candidates/AnticCandidateGenerator';
import { SeededRandom } from '../src/core/random/SeededRandom';
import {
  HERITABLE_TRAIT_BOUNDS,
  inheritHeritableTraits,
} from '../src/ecology/genetics/HeritableTraits';
import { PopulationManager } from '../src/population/PopulationManager';
import { EcologySimulation } from '../src/simulation/EcologySimulation';
import { Vector3D } from '../src/space/physical/Vector3D';

function advanceSeconds(sim: EcologySimulation, seconds: number): void {
  const dt = 1 / 60;
  const steps = Math.round(seconds / dt);
  for (let i = 0; i < steps; i++) {
    sim.stepFixed(dt, 20, 0);
  }
}

describe('Sprint M3.3 — Reproduction, inheritance, and population dynamics', () => {
  it('inherits mid-parent traits with deterministic bounded mutations and strict bounds', () => {
    const parentA = {
      perceptionRangeScale: 1.42,
      locomotionEfficiency: 0.72,
      metabolicDemandScale: 1.38,
    };
    const parentB = {
      perceptionRangeScale: 1.38,
      locomotionEfficiency: 0.74,
      metabolicDemandScale: 1.34,
    };

    const runInheritance = (seed: number) => {
      const rng = new SeededRandom(seed);
      return Array.from({ length: 40 }, () =>
        inheritHeritableTraits(parentA, parentB, rng, {
          mutationProbability: 0.85,
          maxMutationStep: 0.08,
        })
      );
    };

    const run1 = runInheritance(9001);
    const run2 = runInheritance(9001);
    const runDiffSeed = runInheritance(9002);

    expect(run1).toEqual(run2);
    expect(run1).not.toEqual(runDiffSeed);

    for (const sample of run1) {
      expect(sample.traits.perceptionRangeScale).toBeGreaterThanOrEqual(
        HERITABLE_TRAIT_BOUNDS.perceptionRangeScale.min
      );
      expect(sample.traits.perceptionRangeScale).toBeLessThanOrEqual(
        HERITABLE_TRAIT_BOUNDS.perceptionRangeScale.max
      );
      expect(sample.traits.locomotionEfficiency).toBeGreaterThanOrEqual(
        HERITABLE_TRAIT_BOUNDS.locomotionEfficiency.min
      );
      expect(sample.traits.locomotionEfficiency).toBeLessThanOrEqual(
        HERITABLE_TRAIT_BOUNDS.locomotionEfficiency.max
      );
      expect(sample.traits.metabolicDemandScale).toBeGreaterThanOrEqual(
        HERITABLE_TRAIT_BOUNDS.metabolicDemandScale.min
      );
      expect(sample.traits.metabolicDemandScale).toBeLessThanOrEqual(
        HERITABLE_TRAIT_BOUNDS.metabolicDemandScale.max
      );
      expect(Math.abs(sample.deltasFromMidParent.perceptionRangeScale)).toBeLessThanOrEqual(0.08 + 1e-12);
      expect(Math.abs(sample.deltasFromMidParent.locomotionEfficiency)).toBeLessThanOrEqual(0.08 + 1e-12);
      expect(Math.abs(sample.deltasFromMidParent.metabolicDemandScale)).toBeLessThanOrEqual(0.08 + 1e-12);
    }

    // Zero mutation probability reproduces exact mid-parent traits
    const exactNoMut = inheritHeritableTraits(parentA, parentB, new SeededRandom(1), {
      mutationProbability: 0,
      maxMutationStep: 0.1,
    });
    expect(exactNoMut.mutatedKeys).toEqual([]);
    expect(exactNoMut.traits.perceptionRangeScale).toBeCloseTo(1.4, 10);
    expect(exactNoMut.traits.locomotionEfficiency).toBeCloseTo(0.73, 10);
    expect(exactNoMut.traits.metabolicDemandScale).toBeCloseTo(1.36, 10);
  });

  it('applies heritable perception, locomotion efficiency, and metabolic demand traits to agent behaviour and expenditure', () => {
    const keenThrifty = new EcologicalAgent(
      'keen_thrifty',
      'neon_tetra',
      new Vector3D(0, 0, 0),
      50,
      new Vector3D(2.0, 0, 0),
      0,
      {
        heritableTraits: {
          perceptionRangeScale: 1.4,
          locomotionEfficiency: 1.35,
          metabolicDemandScale: 0.75,
        },
      }
    );
    const shortWasteful = new EcologicalAgent(
      'short_wasteful',
      'neon_tetra',
      new Vector3D(0, 0, 0),
      50,
      new Vector3D(2.0, 0, 0),
      0,
      {
        heritableTraits: {
          perceptionRangeScale: 0.7,
          locomotionEfficiency: 0.75,
          metabolicDemandScale: 1.35,
        },
      }
    );

    const distantTarget = new Vector3D(8.2, 0, 0);
    expect(
      keenThrifty.perception.canPerceive(
        keenThrifty.position,
        keenThrifty.velocity,
        keenThrifty.latentState,
        distantTarget
      ).perceivable
    ).toBe(true);
    expect(
      shortWasteful.perception.canPerceive(
        shortWasteful.position,
        shortWasteful.velocity,
        shortWasteful.latentState,
        distantTarget
      ).perceivable
    ).toBe(false);

    keenThrifty.energy = 80;
    shortWasteful.energy = 80;
    const burnKeen = keenThrifty.updateDrives(1.0);
    const burnWasteful = shortWasteful.updateDrives(1.0);

    expect(burnKeen.basalExpendedEU).toBeLessThan(burnWasteful.basalExpendedEU);
    expect(burnKeen.locomotionExpendedEU).toBeLessThan(burnWasteful.locomotionExpendedEU);
    expect(keenThrifty.energy).toBeGreaterThan(shortWasteful.energy);
  });

  it('enforces eligibility gates, clutch size, parental energy conservation, and carrying capacity bounds', () => {
    const sim = new EcologySimulation(3103);
    sim.agents = [];
    sim.populations = new PopulationManager(10);
    sim.populations.setCarryingCapacity('golden_guppy', 4); // 3 live golden_guppies exist -> 1 slot left
    sim.resources.resources = [];

    const parentA = new EcologicalAgent('pA', 'golden_guppy', new Vector3D(-0.2, 0, 0), 50);
    const parentB = new EcologicalAgent('pB', 'golden_guppy', new Vector3D(0.2, 0, 0), 50);
    const juv = new EcologicalAgent('juv', 'golden_guppy', new Vector3D(0, 0, 0), 50);
    juv.lifecycle = 'juvenile';
    const otherSpecies = new EcologicalAgent('other', 'neon_tetra', new Vector3D(0, 0, 0), 50);

    parentA.energy = 100;
    parentB.energy = 100;
    parentA.health = 100;
    parentB.health = 100;
    parentA.relationships.modifyRelationship(parentB.id, 0.7, 0.7, 0, 0);
    parentB.relationships.modifyRelationship(parentA.id, 0.7, 0.7, 0, 0);

    sim.agents.push(parentA, parentB, juv, otherSpecies);
    sim.populations.synchronize(sim.agents, 0);
    sim.resetAccountingBaseline();

    // Ineligible pairings fail without energy loss
    expect(sim.handleAgentReproduction('pA', 'pA', parentA.position)).toBeNull();
    expect(sim.handleAgentReproduction('pA', 'other', parentA.position)).toBeNull();
    expect(sim.handleAgentReproduction('pA', 'juv', parentA.position)).toBeNull();
    expect(parentA.energy).toBe(100);

    // golden_guppy clutchSize = 2, clamped to 1 remaining species slot (4 - 3 = 1)
    const born1 = sim.handleAgentReproduction('pA', 'pB', { x: 0, y: 0, z: 0 });
    expect(born1).not.toBeNull();
    expect(born1!.lineage.parentIds).toEqual(['pA', 'pB']);
    expect(born1!.lineage.generation).toBe(1);
    expect(born1!.lifecycle).toBe('birth');

    const guppyCountNow = sim.agents.filter((a) => a.species === 'golden_guppy' && a.lifecycle !== 'dead').length;
    expect(guppyCountNow).toBe(4);

    // Next attempt hits carrying capacity ceiling -> returns null and blocks courtship candidate generation
    parentA.lastReproductionTime = -200;
    parentB.lastReproductionTime = -200;
    const blocked = sim.handleAgentReproduction('pA', 'pB', { x: 0, y: 0, z: 0 });
    expect(blocked).toBeNull();
    expect(parentA.energy).toBe(78);

    const candGen = new AnticCandidateGenerator();
    const blockedCourtships = candGen
      .generateCandidates(
        sim.agents,
        sim.resources.resources,
        10,
        false,
        (speciesId) => sim.populations.canAcceptBirth(speciesId, sim.agents)
      )
      .filter((c) => c.antic.type === 'COURTSHIP_DISPLAY');
    expect(blockedCourtships).toEqual([]);

    // Expanding carrying capacity to 10 allows full clutchSize = 2, while global cap still bounds total tank
    sim.populations.setCarryingCapacity('golden_guppy', 10);
    const liveBeforeFullClutch = sim.agents.filter((a) => a.lifecycle !== 'dead').length; // 5 live total (4 guppies + 1 tetra)
    const clutchHead = sim.handleAgentReproduction('pA', 'pB', { x: 0, y: 0, z: 0 });
    expect(clutchHead).not.toBeNull();
    const liveAfterFullClutch = sim.agents.filter((a) => a.lifecycle !== 'dead').length;
    expect(liveAfterFullClutch - liveBeforeFullClutch).toBe(2); // golden_guppy clutchSize = 2

    // Global cap blocks births even with open species carrying capacity
    sim.populations.maxTotalPopulation = liveAfterFullClutch;
    parentA.lastReproductionTime = -300;
    parentB.lastReproductionTime = -300;
    expect(sim.handleAgentReproduction('pA', 'pB', { x: 0, y: 0, z: 0 })).toBeNull();

    // Conservation holds under partial & full clutch spawning
    const acct = sim.getTelemetry().energyResourceAccounting;
    expect(acct.energyDiscrepancyEU).toBeCloseTo(0, 8);
  });

  it('produces reproducible multi-generation lineage records and trait distributions from identical seeds', () => {
    const runExperiment = (seed: number) => {
      const sim = new EcologySimulation(seed);
      sim.agents = [];
      sim.populations = new PopulationManager(40);
      sim.populations.setCarryingCapacity('golden_guppy', 14);
      sim.resources.resources = [];
      sim.inheritanceConfig = { mutationProbability: 1.0, maxMutationStep: 0.08 };

      const founders = [
        new EcologicalAgent('f_high_1', 'golden_guppy', new Vector3D(-0.4, 0, 0), 50, undefined, 0, {
          heritableTraits: {
            perceptionRangeScale: 1.25,
            locomotionEfficiency: 1.2,
            metabolicDemandScale: 0.85,
          },
        }),
        new EcologicalAgent('f_high_2', 'golden_guppy', new Vector3D(0.4, 0, 0), 50, undefined, 0, {
          heritableTraits: {
            perceptionRangeScale: 1.25,
            locomotionEfficiency: 1.2,
            metabolicDemandScale: 0.85,
          },
        }),
      ];

      for (const f of founders) {
        f.lifecycle = 'mature';
        f.ageSeconds = 50;
        f.energy = 95;
        f.health = 100;
      }
      founders[0].relationships.modifyRelationship(founders[1].id, 0.8, 0.8, 0, 0);
      founders[1].relationships.modifyRelationship(founders[0].id, 0.8, 0.8, 0, 0);

      sim.agents.push(...founders);
      sim.populations.synchronize(sim.agents, 0);
      sim.resetAccountingBaseline();

      // Phase 1 (0 -> 20s): Founders spawn F1 clutch around t=14s
      sim.dropFood(0, 0, 0, 3.0);
      advanceSeconds(sim, 20);

      // Phase 2 (20 -> 62s): Give the first-generation guppies their full 30s juvenile interval,
      // while nourishing them through the resource system before the next breeding window.
      sim.dropFood(0, 0, 0, 5.0);
      for (const a of sim.agents) {
        a.position.multiplyScalar(0.1);
      }
      advanceSeconds(sim, 42);

      // Phase 3 (62 -> 85s): Prepare a well-fed, co-located F1 cohort and let the lifecycle
      // scheduler register maturity before testing the second-generation courtship chain.
      sim.dropFood(0, 0, 0, 5.0);
      for (const a of sim.agents) {
        a.position.multiplyScalar(0.05);
        a.energy = Math.max(a.energy, 90);
      }
      advanceSeconds(sim, 1);
      const matureF1s = sim.agents.filter((a) => a.generation >= 1 && a.lifecycle === 'mature');
      expect(matureF1s.length).toBeGreaterThanOrEqual(2);
      for (let i = 0; i < matureF1s.length; i++) {
        for (let j = i + 1; j < matureF1s.length; j++) {
          matureF1s[i].relationships.modifyRelationship(matureF1s[j].id, 0.85, 0.8, 0, sim.clock.simulationTime);
          matureF1s[j].relationships.modifyRelationship(matureF1s[i].id, 0.85, 0.8, 0, sim.clock.simulationTime);
        }
      }
      advanceSeconds(sim, 22);

      const telemetry = sim.getTelemetry();
      const lineages = sim.agents.map((a) => ({
        id: a.id,
        lineage: a.lineage,
        traits: a.heritableTraits,
      }));
      return { sim, telemetry, lineages };
    };

    const expA = runExperiment(5150);
    const expB = runExperiment(5150);

    // Seeded determinism: identical lineage pedigrees and trait distributions
    expect(expA.lineages).toEqual(expB.lineages);
    expect(expA.telemetry.traitSummary).toEqual(expB.telemetry.traitSummary);

    // Carrying capacity was never exceeded
    const liveGuppies = expA.sim.agents.filter(
      (a) => a.species === 'golden_guppy' && a.lifecycle !== 'dead'
    );
    expect(liveGuppies.length).toBeLessThanOrEqual(14);
    expect(expA.telemetry.traitSummary.descendantCount).toBeGreaterThanOrEqual(2);
    expect(expA.telemetry.traitSummary.maxGeneration).toBeGreaterThanOrEqual(2);
    expect(expA.telemetry.traitSummary.traits.perceptionRangeScale.stdDev).toBeGreaterThan(0);

    // Persistence round-trip preserves exact lineage and heritable traits
    const snapshot = expA.sim.captureWorldState('0.2');
    const restored = new EcologySimulation(1);
    restored.restoreWorldState(snapshot);
    expect(restored.agents.map((a) => ({ id: a.id, lineage: a.lineage, traits: a.heritableTraits }))).toEqual(
      expA.lineages
    );
    expect(restored.getTelemetry().traitSummary).toEqual(expA.telemetry.traitSummary);
  });
});
