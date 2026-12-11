import { describe, it, expect } from 'vitest';
import {
  AquariumOntology,
  COMPLETE_CAUSAL_LOOPS,
  auditOntologyRelations,
  getRelationAuditEntry,
  relationKey,
} from '../src/ontology';
import { EcologySimulation } from '../src/simulation/EcologySimulation';
import { EcologicalAgent } from '../src/agents/agent/EcologicalAgent';
import { PopulationManager } from '../src/population/PopulationManager';
import { BoidSimulation4D } from '../src/simulation/boids4D';
import { MicroFaunaSimulation } from '../src/simulation/microFauna';
import type { ProceduralFloraSimulation } from '../src/simulation/flora';
import { SpeciesRegistry } from '../src/species/Species';
import { sampleBiomeAt } from '../src/biome/BiomeField4D';
import { Vector3D } from '../src/space/physical/Vector3D';

const FIXED_DT = 1 / 60;

function advanceEcologySeconds(sim: EcologySimulation, seconds: number, algae = 20): void {
  const steps = Math.round(seconds / FIXED_DT);
  for (let i = 0; i < steps; i++) {
    sim.stepFixed(FIXED_DT, algae, 0);
  }
}

describe('Sprint M3.1 — Causal coupling audit', () => {
  it('maps 100% of AquariumOntology relations with no unmapped or orphan entries', () => {
    const relations = AquariumOntology.getAllRelations();
    const report = auditOntologyRelations(AquariumOntology);

    expect(relations.length).toBe(44);
    expect(report.unmappedRelations).toEqual([]);
    expect(report.orphanAuditEntries).toEqual([]);
    expect(report.entries.length).toBe(relations.length);
    expect(report.summary.totalRelations).toBe(44);
    expect(report.summary.ontologyEdgeQueriedAtRuntime).toBe(false);

    // Sum of classifications must partition the entire ontology relation set
    expect(
      report.summary.behaviourallyActive +
        report.summary.partial +
        report.summary.metadataOnly
    ).toBe(44);
    expect(report.summary.behaviourallyActive).toBe(3);
    expect(report.summary.partial).toBe(20);
    expect(report.summary.metadataOnly).toBe(21);

    // Every entry must provide provenance, evidence, gap disclosure, and valid endpoints
    for (const entry of report.entries) {
      expect(AquariumOntology.getNode(entry.sourceId)).toBeDefined();
      expect(AquariumOntology.getNode(entry.targetId)).toBeDefined();
      expect(entry.runtimeEvidence.trim().length).toBeGreaterThan(10);
      expect(entry.authoritativeGap.trim().length).toBeGreaterThan(10);
    }

    // Complete causal loops must reference valid audited ontology edges
    const keys = new Set(report.entries.map((e) => relationKey(e)));
    expect(COMPLETE_CAUSAL_LOOPS.length).toBeGreaterThanOrEqual(2);
    for (const loop of COMPLETE_CAUSAL_LOOPS) {
      expect(loop.chain.length).toBeGreaterThanOrEqual(5);
      for (const relKey of loop.coveredRelationKeys) {
        expect(keys.has(relKey)).toBe(true);
      }
    }
  });

  it('proves biofilm_periphyton edges are behaviourally_active and detritus/food_pellet drive the full foraging-survival loop', () => {
    const setupCohort = (
      seed: number,
      resourceMode: 'none' | 'biofilm_only' | 'detritus'
    ): EcologySimulation => {
      const sim = new EcologySimulation(seed);
      sim.agents = [];
      sim.populations = new PopulationManager();
      sim.resources.resources = [];
      sim.eventLedger.clear();

      const snail = new EcologicalAgent(
        'audit_snail_1',
        'nerite_snail',
        new Vector3D(0, -6.5, 0),
        50,
        new Vector3D(0, 0, 0),
        0
      );
      snail.lifecycle = 'mature';
      snail.ageSeconds = 50;
      snail.energy = 0.12;
      snail.health = 8.0;
      snail.drives.set('hunger', 0.85);
      sim.agents.push(snail);

      if (resourceMode === 'biofilm_only') {
        sim.resources.resources.push({
          id: 'audit_biofilm_patch',
          type: 'biofilm_patch',
          position: new Vector3D(0.1, -6.5, 0),
          quantity: 1.0,
          maxQuantity: 1.0,
          regenerationRate: 0.005,
          createdAt: 0,
          decayTimeSeconds: Infinity,
        });
      } else if (resourceMode === 'detritus') {
        sim.resources.resources.push({
          id: 'audit_detritus_1',
          type: 'detritus',
          position: new Vector3D(0.1, -6.5, 0),
          quantity: 1.0,
          maxQuantity: 1.0,
          regenerationRate: 0,
          createdAt: 0,
          decayTimeSeconds: Infinity,
        });
      }

      sim.populations.synchronize(sim.agents, 0);
      sim.resetAccountingBaseline();
      return sim;
    };

    // 1. Biofilm-only closed loop: nerite_snail now triggers feed directly on biofilm_patch
    const biofilmOnlySim = setupCohort(9091, 'biofilm_only');
    expect(
      getRelationAuditEntry({
        sourceId: 'species:nerite_snail',
        targetId: 'species:biofilm_periphyton',
        type: 'grazes-on',
      }).status
    ).toBe('behaviourally_active');

    advanceEcologySeconds(biofilmOnlySim, 5);
    expect(
      biofilmOnlySim.resources.resources.find((r) => r.id === 'audit_biofilm_patch')?.quantity
    ).toBeLessThan(1.0);
    expect(
      biofilmOnlySim.eventLedger.getAllEvents().filter((e) => e.eventType === 'FEEDING').length
    ).toBeGreaterThanOrEqual(1);
    expect(biofilmOnlySim.agents[0].energy).toBeGreaterThan(5.0);

    // 2. Complete trophic survival loop with detritus vs starvation control (run 10.5s so 0.1 Hz ecology sync also runs)
    const fedSim = setupCohort(9091, 'detritus');
    const starvedSim = setupCohort(9091, 'none');
    const nutrientsBefore = fedSim.fields.sample(0.1, -6.5, 0, 'nutrients');

    advanceEcologySeconds(fedSim, 10.5);
    advanceEcologySeconds(starvedSim, 10.5);

    const fedSnail = fedSim.agents.find((a) => a.id === 'audit_snail_1')!;
    const starvedSnail = starvedSim.agents.find((a) => a.id === 'audit_snail_1')!;

    // Fed branch: detritus depleted, nutrients excreted, FEEDING ledger event recorded, snail survives
    const remainingDetritus = fedSim.resources.resources.find((r) => r.id === 'audit_detritus_1');
    expect(!remainingDetritus || remainingDetritus.quantity < 1.0).toBe(true);
    expect(fedSim.fields.sample(0.1, -6.5, 0, 'nutrients')).toBeGreaterThan(nutrientsBefore);

    const feedingEvents = fedSim.eventLedger
      .getAllEvents()
      .filter((e) => e.eventType === 'FEEDING');
    expect(feedingEvents.length).toBeGreaterThanOrEqual(1);
    expect(feedingEvents[0].causalTrace?.gates?.every((g) => g.passed)).toBe(true);
    expect(fedSnail.energy).toBeGreaterThan(15.0);
    expect(fedSnail.lifecycle).not.toBe('dead');
    expect(fedSim.populations.getPopulation('nerite_snail')?.count).toBe(1);
    expect(fedSim.populations.getPopulation('nerite_snail')?.deathsTotal ?? 0).toBe(0);

    // Starved branch: zero FEEDING, health collapses, DEATH recorded, detritus spawned, count drops to 0
    expect(
      starvedSim.eventLedger.getAllEvents().filter((e) => e.eventType === 'FEEDING').length
    ).toBe(0);
    expect(starvedSnail.energy).toBeLessThanOrEqual(0.05);
    expect(starvedSnail.health).toBe(0);
    expect(starvedSnail.lifecycle).toBe('dead');

    const deathEvents = starvedSim.eventLedger
      .getAllEvents()
      .filter((e) => e.eventType === 'DEATH');
    expect(deathEvents.length).toBe(1);
    expect(
      deathEvents[0].causalTrace?.gates?.find((g) => g.gate === 'starvation_health')?.passed
    ).toBe(true);
    expect(
      starvedSim.resources.resources.some(
        (r) => r.type === 'detritus' && r.originAgentId === 'audit_snail_1'
      )
    ).toBe(true);
    expect(starvedSim.populations.getPopulation('nerite_snail')?.deathsTotal).toBeGreaterThanOrEqual(1);
    expect(starvedSim.populations.getPopulation('nerite_snail')?.count).toBe(0);
  });

  it('verifies reproductive causal loop: sufficient energy -> courtship/spawning -> offspring -> population growth', () => {
    const setupPair = (seed: number, initialEnergy: number): EcologySimulation => {
      const sim = new EcologySimulation(seed);
      sim.agents = [];
      sim.populations = new PopulationManager();
      sim.resources.resources = [];
      sim.eventLedger.clear();

      const guppyA = new EcologicalAgent(
        'audit_guppy_a',
        'golden_guppy',
        new Vector3D(-0.4, 0, 0),
        50,
        new Vector3D(0, 0, 0),
        0
      );
      const guppyB = new EcologicalAgent(
        'audit_guppy_b',
        'golden_guppy',
        new Vector3D(0.4, 0, 0),
        50,
        new Vector3D(0, 0, 0),
        0
      );

      for (const g of [guppyA, guppyB]) {
        g.lifecycle = 'mature';
        g.ageSeconds = 60;
        g.energy = initialEnergy;
        g.health = 100;
        g.drives.set('hunger', 0.05);
        g.drives.set('fear', 0.0);
      }

      guppyA.relationships.modifyRelationship(guppyB.id, 0.5, 0.6, 0, 0);
      guppyB.relationships.modifyRelationship(guppyA.id, 0.5, 0.6, 0, 0);
      sim.agents.push(guppyA, guppyB);

      if (initialEnergy >= 80) {
        // Food pellet sustains energy above minEnergyToReproduce (68) during courtship -> spawning
        sim.resources.addFoodPellet(new Vector3D(0, 0, 0), 0, 1.0);
      }

      sim.populations.synchronize(sim.agents, 0);
      return sim;
    };

    const fertileSim = setupPair(4242, 95);
    const lowEnergySim = setupPair(4242, 40);

    // Advance enough simulated seconds for 1Hz antic scheduler to run COURTSHIP_DISPLAY (7.5s) -> chained REPRODUCTIVE_SPAWNING (~6s)
    advanceEcologySeconds(fertileSim, 22);
    advanceEcologySeconds(lowEnergySim, 22);

    const reproEvents = fertileSim.eventLedger
      .getAllEvents()
      .filter((e) => e.eventType === 'REPRODUCTION');
    expect(reproEvents.length).toBeGreaterThanOrEqual(1);
    expect(fertileSim.agents.length).toBeGreaterThanOrEqual(3);

    const guppyPop = fertileSim.populations.getPopulation('golden_guppy')!;
    expect(guppyPop.birthsTotal).toBeGreaterThanOrEqual(1);
    expect(guppyPop.count).toBeGreaterThanOrEqual(3);

    // Control with insufficient energy cannot satisfy canReproduce gate
    expect(
      lowEnergySim.eventLedger.getAllEvents().filter((e) => e.eventType === 'REPRODUCTION').length
    ).toBe(0);
    expect(lowEnergySim.populations.getPopulation('golden_guppy')?.birthsTotal ?? 0).toBe(0);
  });

  it('proves metadata_only trophic and cleaning edges do not execute in runtime simulations', () => {
    // 1. Declared preys-on edge (titan_discus -> firefly_ostracod) transfers zero predation mortality
    const preysOnAudit = getRelationAuditEntry({
      sourceId: 'species:titan_discus',
      targetId: 'species:firefly_ostracod',
      type: 'preys-on',
    });
    expect(preysOnAudit.status).toBe('metadata_only');

    const boidSim = new BoidSimulation4D(3, 12, 60);
    boidSim.setFireflyCycleEnabled(false); // isolate population count from diurnal bloom tide
    const macro = boidSim.boids.find((b) => b.regime === 'macro_pelagic')!;
    const initialFireflyCount = boidSim.fireflies.length;
    for (const fb of boidSim.fireflies) {
      fb.x = macro.x + 0.1;
      fb.y = macro.y;
      fb.z = macro.z + 0.1;
      fb.w = macro.w;
    }
    for (let i = 0; i < 60; i++) {
      boidSim.update(FIXED_DT);
    }
    expect(boidSim.fireflies.length).toBe(initialFireflyCount);

    // 2. Declared grazes-on edge (bioluminescent_tang -> phylum:chlorophyta) mismatch:
    // bioluminescent_tang preferredFoodTypes exclude 'vegetation_frond' and default ResourceSystem has none
    const tangChloroAudit = getRelationAuditEntry({
      sourceId: 'species:bioluminescent_tang',
      targetId: 'phylum:chlorophyta',
      type: 'grazes-on',
    });
    expect(tangChloroAudit.status).toBe('metadata_only');

    const tangSpec = SpeciesRegistry.get('bioluminescent_tang')!;
    expect(tangSpec.traits.resourceRequirements.preferredFoodTypes).not.toContain(
      'vegetation_frond'
    );

    const defaultEco = new EcologySimulation(77);
    expect(
      defaultEco.resources.resources.filter((r) => r.type === 'vegetation_frond').length
    ).toBe(0);

    defaultEco.agents = [];
    defaultEco.resources.resources = [];
    defaultEco.eventLedger.clear();
    const tang = new EcologicalAgent(
      'audit_tang_1',
      'bioluminescent_tang',
      new Vector3D(0, -2, 0),
      50,
      new Vector3D(0, 0, 0),
      0
    );
    tang.energy = 20;
    tang.drives.set('hunger', 0.9);
    defaultEco.agents.push(tang);
    defaultEco.resources.resources.push({
      id: 'audit_kelp_frond',
      type: 'vegetation_frond',
      position: new Vector3D(0, -2, 0),
      quantity: 1.0,
      maxQuantity: 1.0,
      regenerationRate: 0,
      createdAt: 0,
      decayTimeSeconds: Infinity,
    });
    advanceEcologySeconds(defaultEco, 3);
    expect(defaultEco.resources.resources[0].quantity).toBe(1.0);
    expect(
      defaultEco.eventLedger.getAllEvents().filter((e) => e.eventType === 'FEEDING').length
    ).toBe(0);

    // 3. Declared cleans edge mismatch (ghost_shrimp -> titan_discus & celestial_ray):
    // MicroFaunaSimulation shrimp cleaner station explicitly ignores macro_pelagic fish and cleans meso fish instead
    expect(
      getRelationAuditEntry({
        sourceId: 'species:ghost_shrimp',
        targetId: 'species:titan_discus',
        type: 'cleans',
      }).status
    ).toBe('metadata_only');
    expect(
      getRelationAuditEntry({
        sourceId: 'species:ghost_shrimp',
        targetId: 'species:celestial_ray',
        type: 'cleans',
      }).status
    ).toBe('metadata_only');

    const floraStub = { cleanRadius: () => 0 } as unknown as ProceduralFloraSimulation;

    const boidMacro = new BoidSimulation4D(2, 0, 0);
    const faunaSimMacro = new MicroFaunaSimulation(boidMacro, floraStub);
    const shrimpM = faunaSimMacro.entities.find((e) => e.category === 'shrimp')!;
    faunaSimMacro.entities = [shrimpM];
    shrimpM.state = 'perched';
    shrimpM.stateTimer = 5;
    shrimpM.x = 0;
    shrimpM.y = -6.0;
    shrimpM.z = 0;
    const macroFish = boidMacro.boids[0];
    macroFish.regime = 'macro_pelagic';
    macroFish.x = 0.2;
    macroFish.y = -6.0;
    macroFish.z = 0.2;
    macroFish.physicalSliceAlpha = 1.0;
    macroFish.temporalAlpha = 1.0;
    macroFish.isBursting = false;
    macroFish.cleaningTimer = 0;
    faunaSimMacro.update(FIXED_DT, 0.5);
    expect(shrimpM.state).not.toBe('cleaning');
    expect(macroFish.cleaningTimer).toBe(0);

    const boidMeso = new BoidSimulation4D(0, 1, 0);
    const faunaSimMeso = new MicroFaunaSimulation(boidMeso, floraStub);
    const shrimpS = faunaSimMeso.entities.find((e) => e.category === 'shrimp')!;
    faunaSimMeso.entities = [shrimpS];
    shrimpS.state = 'perched';
    shrimpS.stateTimer = 5;
    shrimpS.x = 0;
    shrimpS.y = -6.0;
    shrimpS.z = 0;
    const mesoFish = boidMeso.boids[0];
    mesoFish.regime = 'meso_schooling';
    mesoFish.x = 0.2;
    mesoFish.y = -6.0;
    mesoFish.z = 0.2;
    mesoFish.physicalSliceAlpha = 1.0;
    mesoFish.temporalAlpha = 1.0;
    mesoFish.isBursting = false;
    mesoFish.cleaningTimer = 0;
    faunaSimMeso.update(FIXED_DT, 0.5);
    expect(shrimpS.state).toBe('cleaning');
    expect(mesoFish.cleaningTimer).toBe(1.5);
  });

  it('verifies partial biome and shelter couplings alter kinematics/habitat suitability without closing authoritative loops', () => {
    // 1. inhabits-biome: firefly_ostracod flash amplitude scales with abyssal_trench biome w,
    // while EcologySimulation spawns cognitive agents without enforcing biome w fitness.
    expect(
      getRelationAuditEntry({
        sourceId: 'species:firefly_ostracod',
        targetId: 'biome:abyssal_trench',
        type: 'inhabits-biome',
      }).status
    ).toBe('partial');

    const lagoonBiome = sampleBiomeAt(0);
    const abyssBiome = sampleBiomeAt(75);
    expect(abyssBiome.fireflyScale).toBeGreaterThan(lagoonBiome.fireflyScale);

    const boidLagoon = new BoidSimulation4D(0, 0, 12);
    boidLagoon.biomeFireflyMultiplier = lagoonBiome.fireflyScale;
    for (const fb of boidLagoon.fireflies) {
      fb.flashPhase = Math.PI * 0.5;
    }
    boidLagoon.update(0);
    const lagoonPeakFlash = boidLagoon.fireflies[0].flashIntensity;

    const boidAbyss = new BoidSimulation4D(0, 0, 12);
    boidAbyss.biomeFireflyMultiplier = abyssBiome.fireflyScale;
    for (const fb of boidAbyss.fireflies) {
      fb.flashPhase = Math.PI * 0.5;
    }
    boidAbyss.update(0);
    const abyssPeakFlash = boidAbyss.fireflies[0].flashIntensity;
    expect(abyssPeakFlash).toBeGreaterThan(lagoonPeakFlash);

    // 2. shelters-in (neon_tetra -> phylum:tracheophyta): VEGETATION preference drives HabitatManager suitability,
    // yet BoidSimulation4D shelterZones remain disconnected from Tracheophyta canopies.
    expect(
      getRelationAuditEntry({
        sourceId: 'species:neon_tetra',
        targetId: 'phylum:tracheophyta',
        type: 'shelters-in',
      }).status
    ).toBe('partial');

    const sim = new EcologySimulation(314);
    const tetraTraits = SpeciesRegistry.get('neon_tetra')!;
    expect(tetraTraits.traits.habitatPreferences.VEGETATION).toBe(0.9);
    const ranked = sim.habitats.evaluateHabitatSuitabilities(
      tetraTraits,
      70,
      sim.resources.resources,
      sim.habitats.getOccupancy(sim.agents)
    );
    expect(ranked.some((r) => r.habitat.type === 'VEGETATION')).toBe(true);
  });
});
