/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import * as THREE from 'three';
import { describe, it, expect } from 'vitest';
import { TaxonomicOrdersManager } from '../src/rendering/taxonomicOrders';
import { LandscapeEvolutionSystem } from '../src/landscape/LandscapeEvolutionSystem';
import { LandscapeProjection } from '../src/landscape/LandscapeProjection';
import { BoidSimulation4D } from '../src/simulation/boids4D';

describe('TaxonomicOrdersManager (8 Non-Boid Marine Orders)', () => {
  it('constructs all 8 InstancedMesh pools with expected counts, finite geometry, and bump-mapped shaders', () => {
    const scene = new THREE.Scene();
    const evo = new LandscapeEvolutionSystem(1337);
    const proj = new LandscapeProjection(evo);
    const anchorHints = [
      { x: -10.0, z: 1.0 },
      { x: -5.0, z: -2.0 },
      { x: 3.5, z: 1.5 },
    ];

    const manager = new TaxonomicOrdersManager(scene, proj, anchorHints);

    expect(scene.children).toContain(manager.group);
    expect(manager.nudibranchs.length).toBe(6);
    expect(manager.seaStars.length).toBe(6);
    expect(manager.brittleStars.length).toBe(4);
    expect(manager.giantClams.length).toBe(4);
    expect(manager.seahorses.length).toBe(6);
    expect(manager.cuttlefish.length).toBe(3);
    expect(manager.featherStars.length).toBe(6);
    expect(manager.salpChains.length).toBe(3);

    expect(manager.nudibranchMesh.count).toBe(6);
    expect(manager.seaStarMesh.count).toBe(6);
    expect(manager.brittleStarMesh.count).toBe(4);
    expect(manager.giantClamMesh.count).toBe(4);
    expect(manager.seahorseMesh.count).toBe(6);
    expect(manager.cuttlefishMesh.count).toBe(3);
    expect(manager.featherStarMesh.count).toBe(6);
    expect(manager.salpMesh.count).toBe(24); // 3 chains * 8 zooids

    const meshes = [
      manager.nudibranchMesh,
      manager.seaStarMesh,
      manager.brittleStarMesh,
      manager.giantClamMesh,
      manager.seahorseMesh,
      manager.cuttlefishMesh,
      manager.featherStarMesh,
      manager.salpMesh,
    ];

    let hasInvalidAttr = false;
    for (const mesh of meshes) {
      const geo = mesh.geometry;
      const pos = geo.attributes.position;
      const nrm = geo.attributes.normal;
      const partData = geo.attributes.aPartData;
      const instState = geo.attributes.aInstState;

      expect(pos).toBeDefined();
      expect(nrm).toBeDefined();
      expect(partData).toBeDefined();
      expect(instState).toBeDefined();
      expect(pos.count).toBeGreaterThan(0);

      for (let i = 0; i < pos.count; i++) {
        if (
          !Number.isFinite(pos.getX(i)) ||
          !Number.isFinite(pos.getY(i)) ||
          !Number.isFinite(pos.getZ(i)) ||
          !Number.isFinite(nrm.getX(i)) ||
          !Number.isFinite(nrm.getY(i)) ||
          !Number.isFinite(nrm.getZ(i))
        ) {
          hasInvalidAttr = true;
          break;
        }
      }
    }
    expect(hasInvalidAttr).toBe(false);

    // Benthic & mid-water solid orders integrate GLSL_PERTURB_NORMAL bump mapping
    const bumpMeshes = [
      manager.nudibranchMesh,
      manager.seaStarMesh,
      manager.brittleStarMesh,
      manager.giantClamMesh,
      manager.seahorseMesh,
      manager.cuttlefishMesh,
      manager.featherStarMesh,
    ];
    for (const mesh of bumpMeshes) {
      const mat = mesh.material as THREE.ShaderMaterial;
      expect(mat.fragmentShader).toContain('chronosPerturbNormal');
    }

    manager.dispose();
    expect(scene.children).not.toContain(manager.group);
  });

  it('animates locomotion, reacts to disturbances/vortices, respects 4D time w, and stays finite', () => {
    const scene = new THREE.Scene();
    const evo = new LandscapeEvolutionSystem(4242);
    const proj = new LandscapeProjection(evo);
    const boidSim = new BoidSimulation4D(2, 12, 8, 42);
    boidSim.macroBoidsCache.length = 0; // Ensure calm baseline away from macro leviathans
    const manager = new TaxonomicOrdersManager(scene, proj);

    const initialNudiX = manager.nudibranchs[0].x;
    const initialCuttleX = manager.cuttlefish[0].x;

    // Advance calm baseline frames
    let t = 0;
    for (let step = 0; step < 30; step++) {
      t += 0.033;
      manager.update(0.033, t, boidSim, proj, { x: 0.35, y: 0.0, z: 0.1 }, 0.2);
    }

    expect(manager.nudibranchs[0].x).not.toBe(initialNudiX);
    expect(manager.cuttlefish[0].x).not.toBe(initialCuttleX);
    expect(manager.giantClams[0].openness).toBeGreaterThan(0.65);

    // Trigger disturbance right beside clam 0, brittle star 0, feather star 0, seahorse 0, cuttlefish 0
    const clam0 = manager.giantClams[0];
    boidSim.disturbance = { x: clam0.x, y: clam0.y, z: clam0.z, strength: 1.0 };
    for (let step = 0; step < 20; step++) {
      t += 0.033;
      manager.update(0.033, t, boidSim, proj, { x: 0.25, y: 0.0, z: 0.05 }, 0.2);
    }
    expect(clam0.openness).toBeLessThan(0.5);

    const brit0 = manager.brittleStars[0];
    boidSim.disturbance = { x: brit0.x, y: brit0.y, z: brit0.z, strength: 1.0 };
    for (let step = 0; step < 20; step++) {
      t += 0.033;
      manager.update(0.033, t, boidSim, proj, { x: 0.25, y: 0.0, z: 0.05 }, 0.2);
    }
    expect(brit0.curl).toBeGreaterThan(0.45);

    const feather0 = manager.featherStars[0];
    boidSim.disturbance = { x: feather0.x, y: feather0.y, z: feather0.z, strength: 1.0 };
    for (let step = 0; step < 20; step++) {
      t += 0.033;
      manager.update(0.033, t, boidSim, proj, { x: 0.25, y: 0.0, z: 0.05 }, 0.2);
    }
    expect(feather0.curl).toBeGreaterThan(0.45);

    const seahorse0 = manager.seahorses[0];
    boidSim.disturbance = { x: seahorse0.x, y: seahorse0.y, z: seahorse0.z, strength: 1.0 };
    for (let step = 0; step < 20; step++) {
      t += 0.033;
      manager.update(0.033, t, boidSim, proj, { x: 0.25, y: 0.0, z: 0.05 }, 0.2);
    }
    expect(seahorse0.tuck).toBeGreaterThan(0.3);

    const cuttle0 = manager.cuttlefish[0];
    boidSim.disturbance = { x: cuttle0.x, y: cuttle0.y, z: cuttle0.z, strength: 1.0 };
    t += 0.033;
    manager.update(0.033, t, boidSim, proj, { x: 0.25, y: 0.0, z: 0.05 }, 0.2);
    expect(cuttle0.dartCooldown).toBeGreaterThan(1.5);

    // Check 4D temporal presence modulation on salp chains
    const salp0 = manager.salpChains[0];
    boidSim.currentTimeW = salp0.w;
    manager.update(0.033, t + 0.033, boidSim, proj);
    const inPhaseAlpha = salp0.temporalAlpha;

    boidSim.currentTimeW = (salp0.w + 50) % 100;
    boidSim.showTemporalEchoes = false;
    manager.update(0.033, t + 0.066, boidSim, proj);
    const outPhaseAlpha = salp0.temporalAlpha;

    expect(inPhaseAlpha).toBeGreaterThan(0.85);
    expect(outPhaseAlpha).toBeLessThan(0.35);

    // Confirm no NaN/Infinity across all organism states
    let hasBadCoord = false;
    for (const arr of [
      manager.nudibranchs,
      manager.seaStars,
      manager.brittleStars,
      manager.giantClams,
      manager.seahorses,
      manager.cuttlefish,
      manager.featherStars,
      manager.salpChains,
    ]) {
      for (const item of arr) {
        if (!Number.isFinite(item.x) || !Number.isFinite(item.y) || !Number.isFinite(item.z)) {
          hasBadCoord = true;
        }
      }
    }
    expect(hasBadCoord).toBe(false);

    manager.dispose();
  });

  it('supports raycast picking and live dossier inspection for all 8 taxonomic orders', () => {
    const scene = new THREE.Scene();
    const evo = new LandscapeEvolutionSystem(99);
    const proj = new LandscapeProjection(evo);
    const boidSim = new BoidSimulation4D(4, 10, 6, 99);
    const manager = new TaxonomicOrdersManager(scene, proj);

    manager.update(0.016, 1.0, boidSim, proj);

    const clam = manager.giantClams[1];
    const ray = new THREE.Ray(
      new THREE.Vector3(clam.x, clam.y, clam.z + 5.0),
      new THREE.Vector3(0, 0, -1)
    );
    const hit = manager.raycast(ray);
    expect(hit).not.toBeNull();
    expect(hit!.organism.id).toBe(clam.id);
    expect(hit!.organism.type).toBe('order');
    expect(hit!.organism.category).toBe('Order Cardiida');

    const sampleIds = [
      manager.nudibranchs[0].id,
      manager.seaStars[0].id,
      manager.brittleStars[0].id,
      manager.giantClams[0].id,
      manager.seahorses[0].id,
      manager.cuttlefish[0].id,
      manager.featherStars[0].id,
      manager.salpChains[0].id,
    ];
    for (const id of sampleIds) {
      const dossier = manager.getInspectedOrganismById(id);
      expect(dossier).not.toBeNull();
      expect(dossier!.type).toBe('order');
      expect(dossier!.scientificName.length).toBeGreaterThan(3);
      expect(dossier!.category.startsWith('Order ')).toBe(true);
    }

    expect(manager.getInspectedOrganismById('NON_EXISTENT_ORDER')).toBeNull();
    manager.dispose();
  });
});
