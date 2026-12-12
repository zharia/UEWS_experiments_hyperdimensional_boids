/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import * as THREE from 'three';
import { describe, it, expect } from 'vitest';
import {
  CoralEcosystem,
  CoralGrowthForm,
  buildCoralColonyCatalog,
} from '../src/rendering/coralEcosystem';
import { buildAnemonePhenotypeCatalog } from '../src/rendering/anemoneEcosystem';
import { LandscapeEvolutionSystem } from '../src/landscape/LandscapeEvolutionSystem';
import { LandscapeProjection } from '../src/landscape/LandscapeProjection';
import { LandscapeFeatureRegistry } from '../src/landscape/LandscapeFeatureRegistry';
import { VisualValidator } from '../src/landscape/visualValidation';
import { BoidSimulation4D } from '../src/simulation/boids4D';
import type { BenthicCausticUniforms } from '../src/rendering/sandTexture';

function makeTestUniforms(tex: THREE.DataTexture): BenthicCausticUniforms {
  return {
    uTime: { value: 0 },
    uCausticStrength: { value: 0.8 },
    uTurbidity: { value: 0.1 },
    uClarity: { value: 0.9 },
    uDetritus: { value: 0.0 },
    uBiomeSandTint: { value: new THREE.Color(1, 1, 1) },
    uBiomeCausticTint: { value: new THREE.Color(0.35, 0.78, 0.98) },
    uBiomeRockTint: { value: new THREE.Color(1, 1, 1) },
    uColumnFieldTex: { value: tex },
    uTankBoundsXZ: { value: new THREE.Vector4(-14.1, -6.1, 1.0 / 28.2, 1.0 / 12.2) },
  };
}

describe('Benthic organism scale hierarchy', () => {
  it('keeps coral and anemone scale envelopes larger than the unchanged grass baseline', () => {
    const corals = buildCoralColonyCatalog();
    const anemones = buildAnemonePhenotypeCatalog();

    expect(corals).toHaveLength(18);
    expect(anemones.length).toBeGreaterThan(0);
    expect(Math.min(...corals.map((c) => c.sizeScale))).toBeGreaterThan(1.0);
    expect(Math.min(...anemones.map((a) => a.sizeScale))).toBeGreaterThan(1.0);

    for (const coral of corals) {
      expect(coral.hullRadiusXZ).toBeGreaterThan(0.6);
      expect(coral.hullHeight).toBeGreaterThan(0.9);
    }
  });
});

describe('Multi-Morphology Reef Coral Ecosystem', () => {
  it('constructs 18 coral colonies spanning all 7 growth forms with finite geometry, zero overlaps, and clean disposal', () => {
    const parentGroup = new THREE.Group();
    const dummyTex = new THREE.DataTexture(new Uint8Array([128, 128, 128, 255]), 1, 1);
    dummyTex.needsUpdate = true;
    const uniforms = makeTestUniforms(dummyTex);

    const ecosystem = new CoralEcosystem(parentGroup, dummyTex, dummyTex, uniforms);

    expect(ecosystem.colonies.length).toBe(18);
    expect(ecosystem.getObstacleHulls().length).toBe(18);
    expect(ecosystem.getExclusionZones().length).toBe(18);

    // Verify all 7 distinct growth forms are represented
    const expectedForms: CoralGrowthForm[] = [
      'staghorn_cluster',
      'table_plate',
      'pillar_finger',
      'scroll_chalice',
      'organ_pipe',
      'brain_boulder',
      'lacy_sea_fan',
    ];
    const presentForms = new Set(ecosystem.colonies.map((c) => c.spec.growthForm));
    for (const form of expectedForms) {
      expect(presentForms.has(form)).toBe(true);
    }

    // Verify every colony mesh contains finite vertex positions and sits within aquarium bounds
    for (const colony of ecosystem.colonies) {
      expect(colony.spec.anchorX).toBeGreaterThanOrEqual(-13.2);
      expect(colony.spec.anchorX).toBeLessThanOrEqual(13.2);
      expect(colony.spec.anchorZ).toBeGreaterThanOrEqual(-5.3);
      expect(colony.spec.anchorZ).toBeLessThanOrEqual(5.3);
      expect(colony.group.children.length).toBeGreaterThanOrEqual(2);

      colony.group.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const geo = (obj as THREE.Mesh).geometry;
          const pos = geo.attributes.position;
          expect(pos.count).toBeGreaterThan(0);
          for (let i = 0; i < pos.count; i++) {
            expect(Number.isFinite(pos.getX(i))).toBe(true);
            expect(Number.isFinite(pos.getY(i))).toBe(true);
            expect(Number.isFinite(pos.getZ(i))).toBe(true);
          }
        }
      });
    }

    // Verify pairwise separation between corals and against existing rocks, reefs, flora, anemones, and formations
    const catalog = buildCoralColonyCatalog();
    for (let i = 0; i < catalog.length; i++) {
      for (let j = i + 1; j < catalog.length; j++) {
        const a = catalog[i];
        const b = catalog[j];
        const dist = Math.hypot(a.anchorX - b.anchorX, a.anchorZ - b.anchorZ);
        expect(dist, `${a.id} / ${b.id} coral footprints must remain disjoint (distance ${dist.toFixed(3)}m)`).toBeGreaterThan(a.hullRadiusXZ + b.hullRadiusXZ + 0.15);
      }
    }

    const staticObstacles: Array<{ id: string; x: number; z: number; r: number }> = [
      { id: 'ROCK_001', x: -9.5, z: -2.0, r: 1.3 },
      { id: 'ROCK_002', x: -7.0, z: 1.5, r: 1.0 },
      { id: 'ROCK_003', x: 7.5, z: -1.5, r: 1.4 },
      { id: 'ROCK_004', x: 9.8, z: 1.2, r: 1.1 },
      { id: 'ROCK_005', x: -0.5, z: -2.8, r: 1.4 },
      { id: 'REEF_001', x: -6.5, z: 0.5, r: 0.85 },
      { id: 'REEF_002', x: 6.2, z: -1.0, r: 0.72 },
      { id: 'STRUCTURE_001', x: 0.0, z: -1.0, r: 1.45 },
      { id: 'AIRSTONE', x: -8.0, z: -2.5, r: 0.85 },
      // Key geological & sunken monument footprints
      { id: 'VOLCANO', x: 4.8, z: -2.6, r: 1.45 },
      { id: 'MONUMENT_TEMPLE', x: 0.8, z: 3.4, r: 1.5 },
      { id: 'MONUMENT_MOAI', x: -11.4, z: -4.1, r: 0.9 },
      { id: 'MONUMENT_SHIPWRECK', x: 5.8, z: 3.2, r: 1.55 },
      { id: 'MONUMENT_PAGODA', x: -8.6, z: 4.2, r: 1.1 },
    ];

    for (const c of catalog) {
      for (const obs of staticObstacles) {
        const gap = Math.hypot(c.anchorX - obs.x, c.anchorZ - obs.z) - (c.hullRadiusXZ + obs.r);
        expect(gap, `${c.id} must clear ${obs.id} by 0.05m; measured ${gap.toFixed(3)}m`).toBeGreaterThan(0.05);
      }
      for (const anem of buildAnemonePhenotypeCatalog()) {
        const anemRad = 0.25 * anem.sizeScale;
        const gap = Math.hypot(c.anchorX - anem.anchorX, c.anchorZ - anem.anchorZ) - (c.hullRadiusXZ + anemRad);
        expect(gap, `${c.id} must clear anemone ${anem.id} by 0.05m; measured ${gap.toFixed(3)}m`).toBeGreaterThan(0.05);
      }
    }

    ecosystem.dispose();
    dummyTex.dispose();
    expect(parentGroup.children.length).toBe(0);
  });

  it('evolves smoothly across cyclical Tau (99.99 <-> 0.01), responds to Chrono-Lens, updates hulls, and supports raycast inspection', () => {
    const parentGroup = new THREE.Group();
    const dummyTex = new THREE.DataTexture(new Uint8Array([128, 128, 128, 255]), 1, 1);
    dummyTex.needsUpdate = true;
    const uniforms = makeTestUniforms(dummyTex);

    const ecosystem = new CoralEcosystem(parentGroup, dummyTex, dummyTex, uniforms);
    const evo = new LandscapeEvolutionSystem(1337);
    const proj = new LandscapeProjection(evo);
    const boidSim = new BoidSimulation4D(1, 20, 10, 42);

    // Synchronize at w = 99.99 and w = 0.01 to verify seamless cyclical wraparound
    boidSim.currentTimeW = 99.99;
    evo.setTime4D(99.99);
    ecosystem.update(1.5, 99.99, proj, boidSim, 0.3);
    const at9999 = ecosystem.colonies.map((c) => ({
      presence: c.presence,
      worldY: c.worldY,
      scaleY: c.baseScaleY,
    }));

    boidSim.currentTimeW = 0.01;
    evo.setTime4D(0.01);
    ecosystem.update(1.5, 0.01, proj, boidSim, 0.3);
    const at001 = ecosystem.colonies.map((c) => ({
      presence: c.presence,
      worldY: c.worldY,
      scaleY: c.baseScaleY,
    }));

    for (let i = 0; i < at9999.length; i++) {
      expect(Math.abs(at9999[i].presence - at001[i].presence)).toBeLessThan(0.01);
      expect(Math.abs(at9999[i].worldY - at001[i].worldY)).toBeLessThan(0.05);
      expect(Math.abs(at9999[i].scaleY - at001[i].scaleY)).toBeLessThan(0.01);
    }

    // Verify Chrono-Lens localWResolver shifts nearby coral presence without affecting distant corals
    const targetColony = ecosystem.colonies.find((c) => c.spec.id === 'CORAL_CHALICE_ABYSSAL')!;
    const farColony = ecosystem.colonies.find((c) => c.spec.id === 'CORAL_STAGHORN_CRIMSON')!;
    boidSim.currentTimeW = 10;
    evo.setTime4D(10);
    ecosystem.update(2.0, 10, proj, boidSim, 0.4, (x, y, z) =>
      boidSim.evaluateLocalTimeW(x, y, z, 100)
    );
    const baselinePresence = targetColony.presence;
    const farBaseline = farColony.presence;

    boidSim.setChronoLens(true, targetColony.worldX, targetColony.worldY + 0.4, targetColony.worldZ, 66, 3.0);
    ecosystem.update(2.0, 10, proj, boidSim, 0.4, (x, y, z) =>
      boidSim.evaluateLocalTimeW(x, y, z, 100)
    );
    expect(targetColony.presence).toBeGreaterThan(baselinePresence + 0.2);
    expect(Math.abs(farColony.presence - farBaseline)).toBeLessThan(0.02);

    // Verify boid obstacle hulls have valid finite positive extents
    for (const hull of ecosystem.getObstacleHulls()) {
      expect(hull.rx).toBeGreaterThan(0.2);
      expect(hull.ry).toBeGreaterThan(0.2);
      expect(hull.rz).toBeGreaterThan(0.2);
      expect(Number.isFinite(hull.x)).toBe(true);
      expect(Number.isFinite(hull.y)).toBe(true);
      expect(Number.isFinite(hull.z)).toBe(true);
    }

    // Verify raycast hits a colony cleanly and produces complete InspectedOrganism coral dossier
    const targetCenterY = targetColony.worldY + targetColony.spec.hullHeight * 0.5 * targetColony.baseScaleY;
    const ray = new THREE.Ray(
      new THREE.Vector3(targetColony.worldX, targetCenterY, targetColony.worldZ + 6.0),
      new THREE.Vector3(0, 0, -1)
    );
    const hit = ecosystem.raycast(ray);
    expect(hit).not.toBeNull();
    expect(hit!.colony.spec.id).toBe('CORAL_CHALICE_ABYSSAL');

    const inspected = ecosystem.toInspectedOrganism(hit!.colony);
    expect(inspected.type).toBe('coral');
    expect(inspected.coralMorphology).toBeDefined();
    expect(inspected.coralMorphology!.growthForm).toBe('scroll_chalice');
    expect(inspected.coralMorphology!.polypExtensionPct).toBeGreaterThan(0);
    expect(inspected.coralMorphology!.calcification).toBeCloseTo(0.84, 2);
    expect(inspected.coralMorphology!.skeletonColorHex).toMatch(/^#[0-9a-f]{6}$/i);

    ecosystem.dispose();
    dummyTex.dispose();
  });

  it('registers coral guild entries in LandscapeFeatureRegistry and passes VisualValidator across all w slices', () => {
    const reg = new LandscapeFeatureRegistry(1337);
    const expectedCoralIds = [
      'CORAL_COLONY_SCROLL_01',
      'CORAL_COLONY_ORGAN_PIPE_01',
      'CORAL_COLONY_PILLAR_01',
      'CORAL_COLONY_SEAFAN_01',
      'CORAL_COLONY_BRAIN_02',
      'CORAL_COLONY_ABYSSAL_01',
    ];
    for (const id of expectedCoralIds) {
      expect(reg.has(id)).toBe(true);
    }

    const validation = reg.relationshipGraph.validateGraph(
      new Set(reg.list().map((f) => f.id))
    );
    expect(validation.isValid).toBe(true);

    const report = VisualValidator.evaluateEnvironment(4242);
    expect(report.overallStatus).toBe('PASS');
    expect(report.negativeSpacePreserved).toBe(true);
    expect(report.featureDensityAcceptable).toBe(true);
  });
});
