/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { EcologicalAgent } from '../src/agents/agent/EcologicalAgent';
import {
  buildFieldDiagnosticsReport,
  buildPopulationDiagnostics,
  computeDistributionSummary,
  computeDiversityFromCounts,
  sampleNormalizedFieldSlice,
} from '../src/inspection/PopulationFieldDiagnostics';
import { FieldDiagnosticOverlay } from '../src/rendering/fieldDiagnosticOverlay';
import { BoidSimulation4D } from '../src/simulation/boids4D';
import { EcologySimulation } from '../src/simulation/EcologySimulation';
import { DiscreteEnvironmentalFieldGrid } from '../src/space/fields/EnvironmentalField';
import { VolumetricEcologyField } from '../src/space/fields/VolumetricEcologyField';
import { Vector3D } from '../src/space/physical/Vector3D';

function createFixtureAgent(
  id: string,
  species: string,
  energy: number,
  lifecycle: EcologicalAgent['lifecycle']
): EcologicalAgent {
  const ag = new EcologicalAgent(id, species, new Vector3D(0, 0, 0), 0);
  ag.energy = energy;
  ag.health = 95;
  ag.lifecycle = lifecycle;
  return ag;
}

describe('Sprint M2.4 — Population and Field Diagnostics', () => {
  it('matches an independent multi-guild population, diversity, biomass, and energy fixture', () => {
    const sim = new EcologySimulation(101);
    sim.phaseEngine.currentPhase = 'ESTABLISHMENT';
    sim.phaseEngine.phaseEnteredTime = 10;
    sim.clock.setSimulationTime(30);

    // Replace default agents with an explicit deterministic cohort (6 live + 1 dead)
    sim.agents = [
      createFixtureAgent('a1', 'titan_discus', 80, 'mature'),       // pelagic_forager, bio=4.5, repro-ready (>=75)
      createFixtureAgent('a2', 'celestial_ray', 90, 'mature'),      // pelagic_forager, bio=5.0, repro-ready (>=80)
      createFixtureAgent('a3', 'neon_tetra', 20, 'juvenile'),       // meso_omnivore,   bio=1.2, lowEnergy (<30)
      createFixtureAgent('a4', 'neon_tetra', 50, 'mature'),         // meso_omnivore,   bio=1.2
      createFixtureAgent('a5', 'neon_tetra', 72, 'senescent'),      // meso_omnivore,   bio=1.2
      createFixtureAgent('a6', 'bioluminescent_tang', 76, 'mature'),// herbivore_grazer,bio=1.8, repro-ready (>=72)
      createFixtureAgent('a7', 'neon_tetra', 0, 'dead'),            // excluded from live diversity/distributions
    ];
    sim.populations.synchronize(sim.agents, 30);

    const diag = buildPopulationDiagnostics(sim);

    // Live vs dead accounting
    expect(diag.totalAgentRecords).toBe(7);
    expect(diag.liveAgentCount).toBe(6);
    expect(diag.deadAgentCount).toBe(1);
    expect(diag.lowEnergyCount).toBe(1);
    expect(diag.reproductiveReadyCount).toBe(3);

    // Biomass: 4.5 + 5.0 + 3*1.2 + 1.8 = 14.9
    expect(diag.cohortBiomassTotal).toBeCloseTo(14.9, 6);

    // Taxon breakdown
    const tetra = diag.byTaxon.find((t) => t.species === 'neon_tetra');
    expect(tetra).toBeDefined();
    expect(tetra?.liveCount).toBe(3);
    expect(tetra?.deadCount).toBe(1);
    expect(tetra?.liveShare).toBeCloseTo(3 / 6, 6);
    expect(tetra?.totalBiomass).toBeCloseTo(3.6, 6);
    expect(tetra?.meanEnergy).toBeCloseTo((20 + 50 + 72) / 3, 6);
    expect(tetra?.trophicGuild).toBe('meso_omnivore');

    // Trophic guild grouping (3 distinct guilds across 4 species)
    expect(diag.byGuild).toHaveLength(3);
    const pelagic = diag.byGuild.find((g) => g.guild === 'pelagic_forager');
    expect(pelagic?.liveCount).toBe(2);
    expect(pelagic?.speciesCount).toBe(2);
    expect(pelagic?.totalBiomass).toBeCloseTo(9.5, 6);
    expect(pelagic?.biomassShare).toBeCloseTo(9.5 / 14.9, 6);

    // Independent diversity calculations over taxon abundances [3, 1, 1, 1] (total 6)
    const expectedH =
      -(3 / 6) * Math.log(3 / 6) - 3 * ((1 / 6) * Math.log(1 / 6));
    const expectedJ = expectedH / Math.log(4);
    const expectedSimpson = 1 - ((3 / 6) ** 2 + 3 * (1 / 6) ** 2);

    expect(diag.diversity.totalLiveAgents).toBe(6);
    expect(diag.diversity.speciesRichness).toBe(4);
    expect(diag.diversity.guildRichness).toBe(3);
    expect(diag.diversity.shannonEntropyH).toBeCloseTo(expectedH, 6);
    expect(diag.diversity.pielouEvennessJ).toBeCloseTo(expectedJ, 6);
    expect(diag.diversity.simpsonDiversityD).toBeCloseTo(expectedSimpson, 6);
    expect(diag.diversity.effectiveSpeciesHillN1).toBeCloseTo(Math.exp(expectedH), 6);

    // Energy distribution sorted = [20, 50, 72, 76, 80, 90]
    const eDist = diag.energyDistribution;
    expect(eDist.count).toBe(6);
    expect(eDist.min).toBe(20);
    expect(eDist.max).toBe(90);
    expect(eDist.mean).toBeCloseTo((20 + 50 + 72 + 76 + 80 + 90) / 6, 6);
    expect(eDist.median).toBeCloseTo((72 + 76) / 2, 6);
    expect(eDist.p10).toBeCloseTo(20 + (50 - 20) * 0.5, 6);
    expect(eDist.p90).toBeCloseTo(80 + (90 - 80) * 0.5, 6);
    // Bins [0-20, 20-40, 40-60, 60-80, 80-100]: 0 in [0,20), 1 in [20,40), 1 in [40,60), 2 in [60,80), 2 in [80,100]
    expect(eDist.bins.map((b) => b.count)).toEqual([0, 1, 1, 2, 2]);

    // Succession & habitat diagnostics
    expect(diag.succession.currentPhase).toBe('ESTABLISHMENT');
    expect(diag.succession.phaseDurationSeconds).toBeCloseTo(20, 6);
    expect(diag.succession.hysteresisSatisfied).toBe(true);
    expect(diag.succession.habitats.length).toBeGreaterThan(0);
    expect(diag.succession.habitats[0].coverDensity).toBeGreaterThanOrEqual(0);
  });

  it('handles degenerate single-species and empty populations deterministically', () => {
    const emptyDiv = computeDiversityFromCounts([]);
    expect(emptyDiv.shannonEntropyH).toBe(0);
    expect(emptyDiv.simpsonDiversityD).toBe(0);
    expect(emptyDiv.pielouEvennessJ).toBe(0);

    const monoDiv = computeDiversityFromCounts([5], 1);
    expect(monoDiv.speciesRichness).toBe(1);
    expect(monoDiv.shannonEntropyH).toBe(0);
    expect(monoDiv.pielouEvennessJ).toBe(0);
    expect(monoDiv.simpsonDiversityD).toBe(0);
    expect(monoDiv.effectiveSpeciesHillN1).toBe(1);

    const emptyDist = computeDistributionSummary([]);
    expect(emptyDist.count).toBe(0);
    expect(emptyDist.bins).toEqual([]);
  });

  it('matches an independent 3D spatial environmental & volumetric field fixture', () => {
    const grid = new DiscreteEnvironmentalFieldGrid({
      minX: -10,
      maxX: 10,
      minY: -5,
      maxY: 5,
      minZ: -4,
      maxZ: 4,
      resolutionX: 2,
      resolutionY: 2,
      resolutionZ: 2,
    });

    // Assign explicit values across all 8 cells for nutrients and oxygen
    const coords: [number, number, number][] = [
      [-5, -2.5, -2], [5, -2.5, -2],
      [-5, 2.5, -2],  [5, 2.5, -2],
      [-5, -2.5, 2],  [5, -2.5, 2],
      [-5, 2.5, 2],   [5, 2.5, 2],
    ];
    // Benthic y=-2.5 gets [0.8, 0.9, 0.6, 0.7], Surface y=+2.5 gets [0.2, 0.3, 0.4, 0.1]
    const nutrientFixture = [0.8, 0.9, 0.2, 0.3, 0.6, 0.7, 0.4, 0.1];
    coords.forEach(([x, y, z], i) => {
      grid.set(x, y, z, 'nutrients', nutrientFixture[i]);
      grid.set(x, y, z, 'oxygen', 6.0 + i * 0.25);
    });

    const nStats = grid.getChannelStats('nutrients');
    const expectedMean =
      nutrientFixture.reduce((s, v) => s + v, 0) / nutrientFixture.length;
    const expectedStd = Math.sqrt(
      nutrientFixture.reduce((s, v) => s + (v - expectedMean) ** 2, 0) /
        nutrientFixture.length
    );

    expect(nStats.cellCount).toBe(8);
    expect(nStats.min).toBeCloseTo(0.1, 6);
    expect(nStats.max).toBeCloseTo(0.9, 6);
    expect(nStats.mean).toBeCloseTo(expectedMean, 6);
    expect(nStats.stdDev).toBeCloseTo(expectedStd, 6);
    expect(nStats.benthicMean).toBeCloseTo((0.8 + 0.9 + 0.6 + 0.7) / 4, 6);
    expect(nStats.surfaceMean).toBeCloseTo((0.2 + 0.3 + 0.4 + 0.1) / 4, 6);

    // Couple a VolumetricEcologyField and verify all 14 channels in report
    const volField = new VolumetricEcologyField([]);
    volField.injectImpulse('silt', 0, -4, 0, 4.0, 0.6);
    volField.injectImpulse('bloom', 2, 3, 0, 3.5, 0.5);
    volField.step({
      dt: 1 / 30,
      timeW: 10,
      elapsedTime: 1,
      globalFlow: { x: 0.3, y: 0, z: 0.1 },
    });

    const report = buildFieldDiagnosticsReport(grid, volField);
    expect(report.hasVolumetricField).toBe(true);
    expect(report.channels.map((c) => c.id)).toEqual([
      'nutrients',
      'oxygen',
      'illumination',
      'temperature',
      'food',
      'turbidity',
      'currentSpeed',
      'silt',
      'bloom',
      'biolum',
      'clarity',
      'shearStress',
      'erosionHeight',
      'columnNutrient',
    ]);

    const siltSummary = report.channels.find((c) => c.id === 'silt')!;
    let siltSum = 0;
    let siltMax = -Infinity;
    for (let i = 0; i < volField.totalVoxels; i++) {
      siltSum += volField.silt[i];
      if (volField.silt[i] > siltMax) siltMax = volField.silt[i];
    }
    expect(siltSummary.mean).toBeCloseTo(siltSum / volField.totalVoxels, 6);
    expect(siltSummary.max).toBeCloseTo(siltMax, 6);

    // Slice extraction dimensions and bounds
    const envSlice = sampleNormalizedFieldSlice('nutrients', grid, volField, {
      zNorm: 0,
    });
    expect(envSlice?.width).toBe(2);
    expect(envSlice?.height).toBe(2);
    expect(envSlice?.plane).toBe('xy');
    // zIndex 0 has values: benthic [0.8, 0.9] and surface [0.2, 0.3]
    expect(Array.from(envSlice!.rawValues).map((v) => Number(v.toFixed(2)))).toEqual([
      0.8, 0.9, 0.2, 0.3,
    ]);

    const shearSlice = sampleNormalizedFieldSlice('shearStress', grid, volField);
    expect(shearSlice?.plane).toBe('xz');
    expect(shearSlice?.width).toBe(volField.nx);
    expect(shearSlice?.height).toBe(volField.nz);
  });

  it('guarantees zero simulation divergence when diagnostics and 3D field overlays are toggled on vs off', () => {
    const simOff = new EcologySimulation(4242);
    const simOn = new EcologySimulation(4242);
    const volOff = new VolumetricEcologyField([]);
    const volOn = new VolumetricEcologyField([]);
    const boidsOff = new BoidSimulation4D(8, 20, 30, 4242);
    const boidsOn = new BoidSimulation4D(8, 20, 30, 4242);

    const scene = new THREE.Scene();
    const overlayOff = new FieldDiagnosticOverlay(scene);
    const overlayOn = new FieldDiagnosticOverlay(scene);
    overlayOn.setConfig({ enabled: true, channel: 'nutrients', sliceZNorm: 0.5 });

    const channels = [
      'nutrients',
      'oxygen',
      'silt',
      'bloom',
      'shearStress',
      'temperature',
    ] as const;

    for (let step = 0; step < 36; step++) {
      const fixedDt = 1 / 60;
      simOff.stepFixed(fixedDt, 20, 0);
      simOn.stepFixed(fixedDt, 20, 0);

      boidsOff.update(fixedDt, { x: 0.1, y: 0, z: 0 });
      boidsOn.update(fixedDt, { x: 0.1, y: 0, z: 0 });

      if (step % 2 === 0) {
        const volInput = {
          dt: 1 / 30,
          timeW: boidsOff.currentTimeW,
          elapsedTime: step * fixedDt,
          globalFlow: { x: 0.15, y: 0, z: 0.05 },
          boids: boidsOff.boids,
        };
        volOff.step(volInput);
        volOn.step({ ...volInput, boids: boidsOn.boids });
      }

      // Disabled path
      expect(overlayOff.update(simOff.fields, volOff, step)).toBe(false);
      expect(overlayOff.mesh.visible).toBe(false);

      // Active path with full diagnostics extraction and channel cycling
      const activeChannel = channels[step % channels.length];
      overlayOn.setConfig({ enabled: true, channel: activeChannel });
      overlayOn.update(simOn.fields, volOn, step);
      expect(overlayOn.mesh.visible).toBe(true);

      buildPopulationDiagnostics(simOn, { boidSim: boidsOn });
      buildFieldDiagnosticsReport(simOn.fields, volOn);
    }

    // Authoritative simulation states must be bit-for-bit identical
    expect(simOn.clock.simulationTime).toBe(simOff.clock.simulationTime);
    expect(simOn.phaseEngine.currentPhase).toBe(simOff.phaseEngine.currentPhase);
    expect(simOn.eventLedger.getAllEvents().length).toBe(
      simOff.eventLedger.getAllEvents().length
    );
    expect(simOn.agents.length).toBe(simOff.agents.length);
    for (let i = 0; i < simOff.agents.length; i++) {
      const aOff = simOff.agents[i];
      const aOn = simOn.agents[i];
      expect(aOn.position.x).toBe(aOff.position.x);
      expect(aOn.position.y).toBe(aOff.position.y);
      expect(aOn.position.z).toBe(aOff.position.z);
      expect(aOn.energy).toBe(aOff.energy);
      expect(aOn.behaviour.currentBehaviour.type).toBe(
        aOff.behaviour.currentBehaviour.type
      );
    }

    expect(simOn.fields.toJSON().nutrients).toEqual(simOff.fields.toJSON().nutrients);
    expect(simOn.fields.toJSON().oxygen).toEqual(simOff.fields.toJSON().oxygen);
    expect(Array.from(volOn.bloom)).toEqual(Array.from(volOff.bloom));
    expect(Array.from(volOn.silt)).toEqual(Array.from(volOff.silt));
    expect(Array.from(volOn.shearStress)).toEqual(Array.from(volOff.shearStress));

    for (let i = 0; i < boidsOff.boids.length; i++) {
      expect(boidsOn.boids[i].x).toBe(boidsOff.boids[i].x);
      expect(boidsOn.boids[i].y).toBe(boidsOff.boids[i].y);
      expect(boidsOn.boids[i].z).toBe(boidsOff.boids[i].z);
    }

    overlayOff.dispose();
    overlayOn.dispose();
  });

  it('incurs negligible overhead when overlay is disabled and cleans up cleanly on toggle/dispose', () => {
    const grid = new DiscreteEnvironmentalFieldGrid();
    const vol = new VolumetricEcologyField([]);
    const scene = new THREE.Scene();
    const overlay = new FieldDiagnosticOverlay(scene);

    expect(overlay.isEnabled()).toBe(false);
    expect(overlay.mesh.visible).toBe(false);

    // 10,000 disabled update calls must execute virtually instantaneously
    const t0 = performance.now();
    let anyUpdated = false;
    for (let i = 0; i < 10_000; i++) {
      if (overlay.update(grid, vol, i)) {
        anyUpdated = true;
      }
    }
    const elapsedMs = performance.now() - t0;

    expect(anyUpdated).toBe(false);
    expect(overlay.mesh.visible).toBe(false);
    expect(elapsedMs).toBeLessThan(50);

    // Enabling updates texture & sets visibility; disabling restores zero-cost invisibility
    overlay.setConfig({ enabled: true, channel: 'silt', sliceZNorm: 0.5 });
    expect(overlay.update(grid, vol, 1)).toBe(true);
    expect(overlay.mesh.visible).toBe(true);
    expect(overlay.update(grid, vol, 1)).toBe(false); // same revision token skips upload

    overlay.setConfig({ enabled: false });
    expect(overlay.mesh.visible).toBe(false);
    expect(overlay.update(grid, vol, 2)).toBe(false);

    overlay.dispose();
  });
});
