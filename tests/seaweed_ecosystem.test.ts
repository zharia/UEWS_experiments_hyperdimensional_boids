/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import * as THREE from 'three';
import { describe, it, expect } from 'vitest';
import {
  SeaweedEcosystem,
  SeaweedGrowthForm,
  buildSeaweedCatalog,
} from '../src/rendering/seaweedEcosystem';
import { buildAnemonePhenotypeCatalog } from '../src/rendering/anemoneEcosystem';
import { buildCoralColonyCatalog } from '../src/rendering/coralEcosystem';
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

describe('Multi-Species Seaweed, Kelp, Sea-Grass & Sea-Moss Ecosystem', () => {
  it('constructs 32 seaweed clumps spanning all 7 growth forms plus instanced sea-grass & sea-moss carpets with grounded holdfasts, finite geometry, zero overlaps, and clean disposal', () => {
    const parentGroup = new THREE.Group();
    const dummyTex = new THREE.DataTexture(new Uint8Array([128, 128, 128, 255]), 1, 1);
    dummyTex.needsUpdate = true;
    const uniforms = makeTestUniforms(dummyTex);

    const ecosystem = new SeaweedEcosystem(parentGroup, uniforms);

    expect(ecosystem.clumps.length).toBe(32);
    expect(ecosystem.getExclusionZones().length).toBe(32);

    // Verify expanded sea-grass and sea-moss guild counts + instanced seabed carpets & splats
    const grassCount = ecosystem.clumps.filter((c) => c.spec.growthForm === 'ribbon_eelgrass').length;
    const mossCount = ecosystem.clumps.filter((c) => c.spec.growthForm === 'sea_moss').length;
    expect(grassCount).toBe(10);
    expect(mossCount).toBe(6);
    expect(ecosystem.meadowGrassMesh.count).toBeGreaterThanOrEqual(400);
    expect(ecosystem.meadowMossMesh.count).toBeGreaterThanOrEqual(350);

    const grassSplatGeo = ecosystem.grassSplatMesh.geometry as THREE.InstancedBufferGeometry;
    const mossSplatGeo = ecosystem.mossSplatMesh.geometry as THREE.InstancedBufferGeometry;
    expect(grassSplatGeo.instanceCount).toBeGreaterThanOrEqual(1200);
    expect(mossSplatGeo.instanceCount).toBeGreaterThanOrEqual(1400);

    for (const splatGeo of [grassSplatGeo, mossSplatGeo]) {
      for (const attrName of ['aInstOrigin', 'aInstNormal', 'aInstBasis', 'aInstMeta', 'aInstColorA', 'aInstColorB']) {
        const attr = splatGeo.attributes[attrName];
        expect(attr).toBeDefined();
        const arr = attr.array as Float32Array;
        for (let k = 0; k < arr.length; k++) {
          expect(Number.isFinite(arr[k])).toBe(true);
        }
      }
    }

    // Verify all 7 distinct growth forms are represented
    const expectedForms: SeaweedGrowthForm[] = [
      'bull_kelp',
      'sea_lettuce',
      'bladderwrack',
      'feather_caulerpa',
      'ribbon_eelgrass',
      'crimson_dulse',
      'sea_moss',
    ];
    const presentForms = new Set(ecosystem.clumps.map((c) => c.spec.growthForm));
    for (const form of expectedForms) {
      expect(presentForms.has(form)).toBe(true);
    }

    // Verify every clump has finite geometry, sits in bounds, and embeds holdfasts into terrain
    for (const clump of ecosystem.clumps) {
      expect(clump.spec.anchorX).toBeGreaterThanOrEqual(-13.2);
      expect(clump.spec.anchorX).toBeLessThanOrEqual(13.2);
      expect(clump.spec.anchorZ).toBeGreaterThanOrEqual(-5.3);
      expect(clump.spec.anchorZ).toBeLessThanOrEqual(5.3);
      expect(clump.group.children.length).toBeGreaterThanOrEqual(2);

      let minVertexY = Infinity;
      let maxVertexY = -Infinity;
      clump.group.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const geo = (obj as THREE.Mesh).geometry;
          const pos = geo.attributes.position;
          expect(pos.count).toBeGreaterThan(0);
          for (let i = 0; i < pos.count; i++) {
            const vx = pos.getX(i);
            const vy = pos.getY(i);
            const vz = pos.getZ(i);
            expect(Number.isFinite(vx)).toBe(true);
            expect(Number.isFinite(vy)).toBe(true);
            expect(Number.isFinite(vz)).toBe(true);
            if (vy < minVertexY) minVertexY = vy;
            if (vy > maxVertexY) maxVertexY = vy;
          }
        }
      });
      // Holdfast claws extend subsurface (y < 0) while fronds rise cleanly upward
      expect(minVertexY).toBeLessThan(0);
      expect(maxVertexY).toBeGreaterThan(0.5);
    }

    // Verify pairwise separation among seaweed clumps and against existing rocks, reefs, monuments, anemones, and corals
    const catalog = buildSeaweedCatalog();
    for (let i = 0; i < catalog.length; i++) {
      for (let j = i + 1; j < catalog.length; j++) {
        const a = catalog[i];
        const b = catalog[j];
        const dist = Math.hypot(a.anchorX - b.anchorX, a.anchorZ - b.anchorZ);
        expect(dist, `${a.id} / ${b.id} seaweed footprints must remain disjoint (distance ${dist.toFixed(3)}m)`).toBeGreaterThan(a.footprintRadius + b.footprintRadius + 0.1);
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
      { id: 'VOLCANO', x: 4.8, z: -2.6, r: 1.45 },
      { id: 'MONUMENT_TEMPLE', x: 0.8, z: 3.4, r: 1.5 },
      { id: 'MONUMENT_MOAI', x: -11.4, z: -4.1, r: 0.9 },
      { id: 'MONUMENT_SHIPWRECK', x: 5.8, z: 3.2, r: 1.55 },
      { id: 'MONUMENT_PAGODA', x: -8.6, z: 4.2, r: 1.1 },
    ];

    for (const s of catalog) {
      for (const obs of staticObstacles) {
        const gap = Math.hypot(s.anchorX - obs.x, s.anchorZ - obs.z) - (s.footprintRadius + obs.r);
        expect(gap, `${s.id} must clear ${obs.id} by 0.05m; measured ${gap.toFixed(3)}m`).toBeGreaterThan(0.05);
      }
      for (const anem of buildAnemonePhenotypeCatalog()) {
        const anemRad = 0.25 * anem.sizeScale;
        const gap = Math.hypot(s.anchorX - anem.anchorX, s.anchorZ - anem.anchorZ) - (s.footprintRadius + anemRad);
        expect(gap, `${s.id} must clear anemone ${anem.id} by 0.05m; measured ${gap.toFixed(3)}m`).toBeGreaterThan(0.05);
      }
      for (const coral of buildCoralColonyCatalog()) {
        const gap =
          Math.hypot(s.anchorX - coral.anchorX, s.anchorZ - coral.anchorZ) -
          (s.footprintRadius + coral.hullRadiusXZ);
        expect(gap, `${s.id} must clear coral ${coral.id} by 0.05m; measured ${gap.toFixed(3)}m`).toBeGreaterThan(0.05);
      }
    }

    ecosystem.dispose();
    dummyTex.dispose();
    expect(parentGroup.children.length).toBe(0);
  }, 15000);

  it('evolves smoothly across cyclical Tau (99.99 <-> 0.01), responds to Chrono-Lens & waterFlow, and supports raycast dossier inspection', () => {
    const parentGroup = new THREE.Group();
    const dummyTex = new THREE.DataTexture(new Uint8Array([128, 128, 128, 255]), 1, 1);
    dummyTex.needsUpdate = true;
    const uniforms = makeTestUniforms(dummyTex);

    const ecosystem = new SeaweedEcosystem(parentGroup, uniforms);
    const evo = new LandscapeEvolutionSystem(1337);
    const proj = new LandscapeProjection(evo);
    const boidSim = new BoidSimulation4D(1, 20, 10, 42);

    // Verify seamless cyclical wraparound between w = 99.99 and w = 0.01
    boidSim.currentTimeW = 99.99;
    evo.setTime4D(99.99);
    ecosystem.update(1.5, 99.99, proj, boidSim, 0.3);
    const at9999 = ecosystem.clumps.map((c) => ({
      presence: c.presence,
      worldY: c.worldY,
      scaleY: c.scaleY,
    }));

    boidSim.currentTimeW = 0.01;
    evo.setTime4D(0.01);
    ecosystem.update(1.5, 0.01, proj, boidSim, 0.3);
    const at001 = ecosystem.clumps.map((c) => ({
      presence: c.presence,
      worldY: c.worldY,
      scaleY: c.scaleY,
    }));

    for (let i = 0; i < at9999.length; i++) {
      expect(Math.abs(at9999[i].presence - at001[i].presence)).toBeLessThan(0.01);
      expect(Math.abs(at9999[i].worldY - at001[i].worldY)).toBeLessThan(0.05);
      expect(Math.abs(at9999[i].scaleY - at001[i].scaleY)).toBeLessThan(0.01);
    }

    // Verify Chrono-Lens localWResolver shifts nearby kelp presence without disturbing distant clumps
    const targetClump = ecosystem.clumps.find((c) => c.spec.id === 'SEAWEED_CAULERPA_TRENCH')!;
    const farClump = ecosystem.clumps.find((c) => c.spec.id === 'SEAWEED_EELGRASS_SW')!;

    boidSim.currentTimeW = 8;
    evo.setTime4D(8);
    ecosystem.update(
      2.0,
      8,
      proj,
      boidSim,
      0.4,
      (x, y, z) => boidSim.evaluateLocalTimeW(x, y, z, 100),
      { x: 0.42, y: 0.0, z: -0.18 }
    );
    expect(targetClump.flowUniform.value.x).toBeCloseTo(0.42, 4);
    expect(targetClump.flowUniform.value.z).toBeCloseTo(-0.18, 4);

    const baselinePresence = targetClump.presence;
    const farBaseline = farClump.presence;

    boidSim.setChronoLens(
      true,
      targetClump.worldX,
      targetClump.worldY + targetClump.spec.canopyHeight * 0.4,
      targetClump.worldZ,
      78,
      3.0
    );
    ecosystem.update(2.0, 8, proj, boidSim, 0.4, (x, y, z) =>
      boidSim.evaluateLocalTimeW(x, y, z, 100)
    );
    expect(targetClump.presence).toBeGreaterThan(baselinePresence + 0.25);
    expect(Math.abs(farClump.presence - farBaseline)).toBeLessThan(0.02);

    // Verify grass & moss splat GPU Chrono-Lens uniforms reflect active lens state and turn off cleanly
    const grassMat = ecosystem.grassSplatMesh.material as THREE.ShaderMaterial;
    const mossMat = ecosystem.mossSplatMesh.material as THREE.ShaderMaterial;
    expect(grassMat.uniforms.uChronoLensData.value.x).toBe(1);
    expect(mossMat.uniforms.uChronoLensData.value.x).toBe(1);
    expect(grassMat.uniforms.uChronoLens.value.w).toBeCloseTo(3.0, 5);
    expect(grassMat.uniforms.uChronoLensData.value.z).toBeCloseTo(78, 5);

    boidSim.setChronoLens(false, 0, 0, 0, 78, 3.0);
    ecosystem.update(2.0, 8, proj, boidSim, 0.4, (x, y, z) =>
      boidSim.evaluateLocalTimeW(x, y, z, 100)
    );
    expect(grassMat.uniforms.uChronoLensData.value.x).toBe(0);
    expect(mossMat.uniforms.uChronoLensData.value.x).toBe(0);

    // Verify raycast hits clump cleanly and returns complete seaweedBiology dossier
    const hitCenterY = targetClump.worldY + targetClump.spec.canopyHeight * targetClump.scaleY * 0.45;
    const ray = new THREE.Ray(
      new THREE.Vector3(targetClump.worldX, hitCenterY, targetClump.worldZ + 5.0),
      new THREE.Vector3(0, 0, -1)
    );
    const hit = ecosystem.raycast(ray);
    expect(hit).not.toBeNull();
    expect(hit!.clump.spec.id).toBe('SEAWEED_CAULERPA_TRENCH');

    const inspected = ecosystem.toInspectedOrganism(hit!.clump);
    expect(inspected.type).toBe('seaweed');
    expect(inspected.seaweedBiology).toBeDefined();
    expect(inspected.seaweedBiology!.growthForm).toBe('feather_caulerpa');
    expect(inspected.seaweedBiology!.bladeCount).toBe(8);
    expect(inspected.seaweedBiology!.canopyHeightM).toBeGreaterThan(0.5);
    expect(inspected.seaweedBiology!.chlorophyllPct).toBeGreaterThan(0);
    expect(inspected.seaweedBiology!.baseColorHex).toMatch(/^#[0-9a-f]{6}$/i);
    expect(inspected.seaweedBiology!.bladeColorHex).toMatch(/^#[0-9a-f]{6}$/i);
    expect(inspected.seaweedBiology!.tipColorHex).toMatch(/^#[0-9a-f]{6}$/i);

    // Verify sea-moss clump dossier and instanced seabed carpets stay grounded on terrain
    const mossClump = ecosystem.clumps.find((c) => c.spec.id === 'SEAWEED_MOSS_MID_BASIN')!;
    const mossInspected = ecosystem.toInspectedOrganism(mossClump);
    expect(mossInspected.category).toContain('Sea-Moss');
    expect(mossInspected.seaweedBiology!.growthForm).toBe('sea_moss');

    const grassOrigins = (ecosystem.grassSplatMesh.geometry as THREE.InstancedBufferGeometry)
      .attributes.aInstOrigin as THREE.InstancedBufferAttribute;
    const mossOrigins = (ecosystem.mossSplatMesh.geometry as THREE.InstancedBufferGeometry)
      .attributes.aInstOrigin as THREE.InstancedBufferAttribute;

    const tmpMat = new THREE.Matrix4();
    const tmpPos = new THREE.Vector3();
    for (let i = 0; i < 10; i++) {
      ecosystem.meadowGrassMesh.getMatrixAt(i, tmpMat);
      tmpPos.setFromMatrixPosition(tmpMat);
      expect(Number.isFinite(tmpPos.x) && Number.isFinite(tmpPos.y) && Number.isFinite(tmpPos.z)).toBe(true);
      expect(tmpPos.y).toBeLessThan(-4.5);

      ecosystem.meadowMossMesh.getMatrixAt(i, tmpMat);
      tmpPos.setFromMatrixPosition(tmpMat);
      expect(Number.isFinite(tmpPos.x) && Number.isFinite(tmpPos.y) && Number.isFinite(tmpPos.z)).toBe(true);
      expect(tmpPos.y).toBeLessThan(-4.5);

      const gSplatY = grassOrigins.getY(i * 3);
      const mSplatY = mossOrigins.getY(i * 4);
      expect(Number.isFinite(gSplatY)).toBe(true);
      expect(Number.isFinite(mSplatY)).toBe(true);
      expect(gSplatY).toBeLessThan(-4.2);
      expect(mSplatY).toBeLessThan(-4.2);
    }

    ecosystem.dispose();
    dummyTex.dispose();
    expect(parentGroup.children.length).toBe(0);
  });

  it('registers seaweed guild entries in LandscapeFeatureRegistry and passes VisualValidator across all w slices', () => {
    const reg = new LandscapeFeatureRegistry(1337);
    const expectedSeaweedIds = [
      'SEAWEED_FOREST_BULL_KELP_WEST',
      'SEAWEED_FOREST_EAST_KELP',
      'SEAWEED_PATCH_ULVA_WEST',
      'SEAWEED_MEADOW_EELGRASS_FORE',
      'SEAWEED_TRENCH_CAULERPA_01',
    ];
    for (const id of expectedSeaweedIds) {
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
