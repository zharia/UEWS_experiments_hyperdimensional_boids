/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import {
  AnemoneEcosystem,
  buildAnemonePhenotypeCatalog,
  createAnemoneColumnGeometry,
  createAnemoneTentacleGeometry,
} from '../src/rendering/anemoneEcosystem';
import { LandscapeEvolutionSystem } from '../src/landscape/LandscapeEvolutionSystem';
import { LandscapeProjection } from '../src/landscape/LandscapeProjection';
import { BoidSimulation4D } from '../src/simulation/boids4D';


function expectOutwardWinding(geometry: THREE.BufferGeometry): void {
  const positions = geometry.getAttribute('position');
  const normals = geometry.getAttribute('normal');
  const uvs = geometry.getAttribute('uv');
  const indices = geometry.getIndex();
  expect(indices).not.toBeNull();
  expect(normals.count).toBe(positions.count);

  // Every indexed triangle must preserve the same outward parameterisation:
  // (profile direction, then increasing azimuth) yields negative UV area.
  let checkedTriangles = 0;
  for (let i = 0; i < indices!.count; i += 3) {
    const ia = indices!.getX(i);
    const ib = indices!.getX(i + 1);
    const ic = indices!.getX(i + 2);
    const du1 = uvs.getX(ib) - uvs.getX(ia);
    const dv1 = uvs.getY(ib) - uvs.getY(ia);
    const du2 = uvs.getX(ic) - uvs.getX(ia);
    const dv2 = uvs.getY(ic) - uvs.getY(ia);
    expect(du1 * dv2 - dv1 * du2).toBeLessThan(-1e-8);

    const faceNormal = new THREE.Vector3()
      .fromBufferAttribute(positions, ib)
      .sub(new THREE.Vector3().fromBufferAttribute(positions, ia))
      .cross(
        new THREE.Vector3()
          .fromBufferAttribute(positions, ic)
          .sub(new THREE.Vector3().fromBufferAttribute(positions, ia))
      );
    if (faceNormal.lengthSq() > 1e-12) {
      const smoothNormal = new THREE.Vector3()
        .fromBufferAttribute(normals, ia)
        .add(new THREE.Vector3().fromBufferAttribute(normals, ib))
        .add(new THREE.Vector3().fromBufferAttribute(normals, ic))
        .normalize();
      expect(faceNormal.normalize().dot(smoothNormal)).toBeGreaterThan(0.05);
    }
    for (const index of [ia, ib, ic]) {
      const n = new THREE.Vector3().fromBufferAttribute(normals, index);
      expect(Number.isFinite(n.x) && Number.isFinite(n.y) && Number.isFinite(n.z)).toBe(true);
      expect(n.length()).toBeGreaterThan(0.5);
    }
    checkedTriangles++;
  }
  expect(checkedTriangles).toBeGreaterThan(0);

  // Verify the first non-degenerate face points along the analytic outward
  // normal at the buried-root profile segment, not into the mesh.
  const a = new THREE.Vector3().fromBufferAttribute(positions, indices!.getX(0));
  const b = new THREE.Vector3().fromBufferAttribute(positions, indices!.getX(1));
  const c = new THREE.Vector3().fromBufferAttribute(positions, indices!.getX(2));
  const faceNormal = b.sub(a).cross(c.sub(a)).normalize();
  const rootNormal = new THREE.Vector3().fromBufferAttribute(normals, indices!.getX(0)).normalize();
  expect(faceNormal.dot(rootNormal)).toBeGreaterThan(0.05);
}
describe('Multi-Phenotype Sea Anemone Ecosystem', () => {
  it('provides all 6 distinct morphologies and wide pigment/pattern diversity across 30 individuals', () => {
    const catalog = buildAnemonePhenotypeCatalog();
    expect(catalog.length).toBe(30);

    const morphologies = new Set(catalog.map((c) => c.morphology));
    expect(morphologies).toEqual(
      new Set([
        'bubble_tip',
        'magnificent_crown',
        'cerianthid_tube',
        'carpet_skirt',
        'corkscrew_curlicue',
        'abyssal_pompom',
      ])
    );

    const patterns = new Set(catalog.map((c) => c.patternMode));
    expect(patterns.size).toBe(5);

    const substrates = new Set(catalog.map((c) => c.substrate));
    expect(substrates.size).toBe(5);

    // Distinct structural traits per phenotype family
    const bubbleTips = catalog.filter((c) => c.morphology === 'bubble_tip');
    expect(bubbleTips.every((c) => c.bulbCenter > 0.65 && c.bulbCenter < 0.80 && c.bulbStrength > 1.2)).toBe(true);

    const corkscrews = catalog.filter((c) => c.morphology === 'corkscrew_curlicue');
    expect(corkscrews.every((c) => c.spiralTurns >= 3.0 && c.beadAmp > 0.08)).toBe(true);

    const carpets = catalog.filter((c) => c.morphology === 'carpet_skirt');
    expect(carpets.every((c) => c.discRadius > 0.55 && c.ruffleAmp >= 0.30 && c.tentacleLength < 0.2)).toBe(true);

    const pomPoms = catalog.filter((c) => c.morphology === 'abyssal_pompom');
    expect(pomPoms.every((c) => c.bulbCenter > 0.85 && c.bioluminescence >= 0.85)).toBe(true);
  });

  it('builds subsurface-embedded column and tentacle geometries with finite attributes', () => {
    const colGeo = createAnemoneColumnGeometry();
    colGeo.computeBoundingBox();
    expect(colGeo.boundingBox!.min.y).toBeLessThanOrEqual(-1.75);
    expect(colGeo.boundingBox!.max.y).toBeGreaterThanOrEqual(1.0);
    expect(colGeo.attributes.aProfile).toBeDefined();
    // The extra cap fan must close the oral centre rather than leaving the
    // lathe's former 0.02-radius opening exposed.
    expect(colGeo.getIndex()!.count).toBeGreaterThan(40 * 26 * 6);
    const profile = colGeo.attributes.aProfile;
    const positions = colGeo.attributes.position;
    const profileCount = 32; // fixed radial-lathe profile ring count
    const radialSegments = 40;
    const lastProfileVertex = (profileCount - 1) * (radialSegments + 1);
    const mouthFanCenter = profile.count - (radialSegments + 2);
    expect(Math.hypot(
      positions.getX(lastProfileVertex),
      positions.getZ(lastProfileVertex)
    )).toBeCloseTo(0.02, 4);
    expect(positions.getY(lastProfileVertex)).toBeCloseTo(0.82, 4);
    expect(positions.getY(mouthFanCenter)).toBeCloseTo(0.80, 4);

    const tentGeo = createAnemoneTentacleGeometry();
    tentGeo.computeBoundingBox();
    expect(tentGeo.boundingBox!.min.y).toBeLessThanOrEqual(-0.06);
    expect(tentGeo.boundingBox!.max.y).toBeCloseTo(1.0, 5);

    colGeo.dispose();
    tentGeo.dispose();
  });

  it('keeps radial-lathe and tentacle triangle winding aligned with outward vertex normals', () => {
    const column = createAnemoneColumnGeometry();
    const tentacle = createAnemoneTentacleGeometry();
    expectOutwardWinding(column);
    expectOutwardWinding(tentacle);
    column.dispose();
    tentacle.dispose();
  });

  it('gives every cerianthid an expanded oral disc, exposed column, and independently sampled double whorl', () => {
    const tubes = buildAnemonePhenotypeCatalog().filter((spec) => spec.morphology === 'cerianthid_tube');
    expect(tubes).toHaveLength(5);
    for (const spec of tubes) {
      expect(spec.columnHeight).toBeGreaterThanOrEqual(0.75);
      expect(spec.discRadius).toBeGreaterThanOrEqual(0.30);
      expect(spec.tentacleCount).toBeGreaterThanOrEqual(38);
    }
    const iceCyan = tubes.find((spec) => spec.commonName === 'Ice-Cyan Cerianthid Tube');
    expect(iceCyan?.columnHeight).toBe(0.88);
    expect(iceCyan?.tentacleCount).toBe(40);
    expect(iceCyan?.discRadius).toBe(0.32);
  });

  it('anchors every phenotype flush onto coral domes, central mound, rocks, and sand across cyclical Tau (0..100)', () => {
    const group = new THREE.Group();
    const ecosystem = new AnemoneEcosystem(group);
    const sys = new LandscapeEvolutionSystem(1337);
    const proj = new LandscapeProjection(sys);
    const boidSim = new BoidSimulation4D();

    const brain1 = new THREE.Mesh();
    brain1.name = 'REEF_001';
    const brain2 = new THREE.Mesh();
    brain2.name = 'REEF_002';
    const mound = new THREE.Mesh();
    mound.name = 'STRUCTURE_001';
    const reefMap = new Map<string, THREE.Mesh>([
      ['REEF_001', brain1],
      ['REEF_002', brain2],
      ['STRUCTURE_001', mound],
    ]);

    const rock1 = new THREE.Mesh();
    rock1.name = 'ROCK_001';
    const rockMap = new Map<string, THREE.Mesh>([['ROCK_001', rock1]]);

    const wSamples = [0, 25, 50, 75, 99.9];
    for (const w of wSamples) {
      sys.setTime4D(w);
      boidSim.currentTimeW = w;
      proj.projectReefStructures(reefMap);
      proj.projectRocks(rockMap);

      ecosystem.update(0.016, w * 0.5, proj, reefMap, rockMap, boidSim, 0.35, { x: 0.12, y: 0, z: -0.04 });

      for (const ind of ecosystem.individuals) {
        expect(Number.isFinite(ind.worldX)).toBe(true);
        expect(Number.isFinite(ind.worldY)).toBe(true);
        expect(Number.isFinite(ind.worldZ)).toBe(true);
        expect(Number.isFinite(ind.expansion)).toBe(true);
        expect(ind.expansion).toBeGreaterThanOrEqual(0.3);
        expect(ind.expansion).toBeLessThanOrEqual(1.0);
        expect(Math.hypot(ind.normalX, ind.normalY, ind.normalZ)).toBeCloseTo(1.0, 4);
      }

      const colMatrices = ecosystem.columnMesh.instanceMatrix.array as Float32Array;
      for (let k = 0; k < colMatrices.length; k++) {
        expect(Number.isFinite(colMatrices[k])).toBe(true);
      }
      const tentMatrices = ecosystem.tentacleMesh.instanceMatrix.array as Float32Array;
      for (let k = 0; k < tentMatrices.length; k++) {
        expect(Number.isFinite(tentMatrices[k])).toBe(true);
      }
    }

    // Wraparound continuity check: Tau 99.99 vs Tau 0.01 should match smoothly
    boidSim.currentTimeW = 99.99;
    ecosystem.update(0.5, 10, proj, reefMap, rockMap, boidSim, 0.2);
    const expEnd = ecosystem.individuals.map((ind) => ind.expansion);

    boidSim.currentTimeW = 0.01;
    ecosystem.update(0.5, 10.02, proj, reefMap, rockMap, boidSim, 0.2);
    const expStart = ecosystem.individuals.map((ind) => ind.expansion);

    for (let i = 0; i < expEnd.length; i++) {
      expect(Math.abs(expEnd[i] - expStart[i])).toBeLessThan(0.05);
    }

    ecosystem.dispose();
  });

  it('retracts tentacles when startled by nearby disturbances and exposes raycast inspection', () => {
    const group = new THREE.Group();
    const ecosystem = new AnemoneEcosystem(group);
    const sys = new LandscapeEvolutionSystem(1337);
    const proj = new LandscapeProjection(sys);
    const boidSim = new BoidSimulation4D();

    ecosystem.update(0.016, 1.0, proj, undefined, undefined, boidSim, 0.2);
    const tubeInd = ecosystem.individuals.find((ind) => ind.spec.morphology === 'cerianthid_tube')!;
    expect(tubeInd.retract).toBeLessThan(0.05);

    // Trigger disturbance directly next to the cerianthid tube anemone
    boidSim.disturbance = { x: tubeInd.worldX, y: tubeInd.worldY + 0.3, z: tubeInd.worldZ, strength: 1.0 };
    for (let step = 0; step < 20; step++) {
      ecosystem.update(0.04, 1.0 + step * 0.04, proj, undefined, undefined, boidSim, 0.2);
    }
    expect(tubeInd.retract).toBeGreaterThan(0.7);

    // Raycast directly downward over the anemone column
    const ray = new THREE.Ray(
      new THREE.Vector3(tubeInd.worldX, tubeInd.worldY + 4.0, tubeInd.worldZ),
      new THREE.Vector3(0, -1, 0)
    );
    const hit = ecosystem.raycast(ray);
    expect(hit).not.toBeNull();
    expect(hit!.individual.spec.id).toBe(tubeInd.spec.id);

    const inspected = ecosystem.toInspectedOrganism(hit!.individual);
    expect(inspected.type).toBe('anemone');
    expect(inspected.scientificName).toBe(tubeInd.spec.scientificName);
    expect(inspected.description).toContain(tubeInd.spec.morphLabel);
    expect(inspected.anemonePhenotype).toBeDefined();
    expect(inspected.anemonePhenotype!.morphology).toBe(tubeInd.spec.morphology);
    expect(inspected.anemonePhenotype!.tentacleCount).toBe(tubeInd.spec.tentacleCount);
    expect(inspected.anemonePhenotype!.substrate).toBe(tubeInd.spec.substrate);

    ecosystem.dispose();
  });
});
