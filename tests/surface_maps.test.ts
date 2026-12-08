/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import * as THREE from 'three';
import { describe, it, expect } from 'vitest';
import {
  GLSL_PERTURB_NORMAL,
  applyTextureAnisotropy,
  createBrushedMetalTextures,
  createCoralSkeletonMaps,
  createFloraMicroTextures,
  createMicroFaunaMaps,
  createWoodGrainTextures,
  heightFieldToNormalTexture,
  scalarFieldToDataTexture,
} from '../src/rendering/surfaceMaps';
import { createFishShaderMaterial } from '../src/rendering/fishShaders';
import { createPlantShaderMaterial } from '../src/rendering/plantShaders';
import { createPlantSplatMesh } from '../src/rendering/plantSplats';
import { CoralEcosystem } from '../src/rendering/coralEcosystem';
import { SeaweedEcosystem } from '../src/rendering/seaweedEcosystem';
import { AnemoneEcosystem } from '../src/rendering/anemoneEcosystem';
import { GeologicalFormationManager } from '../src/rendering/geologicalFormations';
import { BenthicAndPelagicNoveltiesManager } from '../src/rendering/benthicNovelties';
import { LandscapeEvolutionSystem, LandscapeProjection } from '../src/landscape';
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

function assertValidTangentNormalTexture(tex: THREE.DataTexture, expectedSize: number) {
  expect(tex.colorSpace).toBe(THREE.NoColorSpace);
  expect(tex.wrapS).toBe(THREE.RepeatWrapping);
  expect(tex.wrapT).toBe(THREE.RepeatWrapping);
  expect(tex.generateMipmaps).toBe(true);
  const img = tex.image as { data: Uint8Array; width: number; height: number };
  expect(img.width).toBe(expectedSize);
  expect(img.height).toBe(expectedSize);
  expect(img.data.length).toBe(expectedSize * expectedSize * 4);

  let minX = 1;
  let maxX = -1;
  let sumZ = 0;
  const count = expectedSize * expectedSize;
  for (let i = 0; i < count; i++) {
    const idx = i * 4;
    const nx = (img.data[idx + 0] / 255) * 2 - 1;
    const ny = (img.data[idx + 1] / 255) * 2 - 1;
    const nz = (img.data[idx + 2] / 255) * 2 - 1;
    const len = Math.hypot(nx, ny, nz);
    expect(Number.isFinite(len)).toBe(true);
    expect(len).toBeGreaterThan(0.9);
    expect(len).toBeLessThan(1.1);
    expect(nz).toBeGreaterThan(0);
    if (nx < minX) minX = nx;
    if (nx > maxX) maxX = nx;
    sumZ += nz;
  }
  expect(sumZ / count).toBeGreaterThan(0.3);
  expect(maxX - minX).toBeGreaterThan(0.01);
}

describe('Procedural Bump & Tangent-Space Normal Mapping Suite', () => {
  it('converts periodic heightfields into seamless linear tangent-space normal maps via 3x3 Sobel', () => {
    const size = 32;
    const heights = new Float32Array(size * size);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        heights[y * size + x] = 0.5 + 0.5 * Math.sin((x / size) * Math.PI * 4) * Math.cos((y / size) * Math.PI * 2);
      }
    }
    const normalTex = heightFieldToNormalTexture(heights, size, 3.0, 2, 3);
    expect(normalTex.repeat.x).toBe(2);
    expect(normalTex.repeat.y).toBe(3);
    assertValidTangentNormalTexture(normalTex, size);

    const scalarTex = scalarFieldToDataTexture(heights, size, 2, 3);
    expect(scalarTex.colorSpace).toBe(THREE.NoColorSpace);
    expect(scalarTex.repeat.x).toBe(2);
    expect(scalarTex.repeat.y).toBe(3);

    normalTex.dispose();
    scalarTex.dispose();
  });

  it('generates coral skeleton, walnut/oak wood grain, brushed metal, and crab/snail normal & roughness maps', () => {
    const size = 64;

    const coral = createCoralSkeletonMaps(size);
    assertValidTangentNormalTexture(coral.normalMap, size);
    expect(coral.roughnessMap?.colorSpace).toBe(THREE.NoColorSpace);
    expect(coral.bumpMap?.colorSpace).toBe(THREE.NoColorSpace);
    coral.normalMap.dispose();
    coral.roughnessMap?.dispose();
    coral.bumpMap?.dispose();

    for (const variant of ['walnut_desk', 'weathered_oak'] as const) {
      const wood = createWoodGrainTextures(variant, size);
      expect(wood.map?.colorSpace).toBe(THREE.SRGBColorSpace);
      assertValidTangentNormalTexture(wood.normalMap, size);
      expect(wood.roughnessMap?.colorSpace).toBe(THREE.NoColorSpace);
      wood.map?.dispose();
      wood.normalMap.dispose();
      wood.roughnessMap?.dispose();
      wood.bumpMap?.dispose();
    }

    const metal = createBrushedMetalTextures(size);
    assertValidTangentNormalTexture(metal.normalMap, size);
    expect(metal.roughnessMap?.colorSpace).toBe(THREE.NoColorSpace);
    metal.normalMap.dispose();
    metal.roughnessMap?.dispose();

    const fauna = createMicroFaunaMaps(size);
    assertValidTangentNormalTexture(fauna.crab.normalMap, size);
    assertValidTangentNormalTexture(fauna.snail.normalMap, size);
    expect(fauna.crab.roughnessMap?.colorSpace).toBe(THREE.NoColorSpace);
    expect(fauna.snail.roughnessMap?.colorSpace).toBe(THREE.NoColorSpace);
    fauna.crab.normalMap.dispose();
    fauna.crab.roughnessMap?.dispose();
    fauna.snail.normalMap.dispose();
    fauna.snail.roughnessMap?.dispose();
    const flora = createFloraMicroTextures(size);
    expect(flora.foliage.map?.colorSpace).toBe(THREE.SRGBColorSpace);
    expect(flora.grass.map?.colorSpace).toBe(THREE.SRGBColorSpace);
    expect(flora.stipe.map?.colorSpace).toBe(THREE.SRGBColorSpace);
    expect(flora.foliage.map?.wrapS).toBe(THREE.RepeatWrapping);
    expect(flora.foliage.map?.wrapT).toBe(THREE.RepeatWrapping);
    expect(flora.grass.map?.wrapS).toBe(THREE.RepeatWrapping);
    expect(flora.grass.map?.wrapT).toBe(THREE.RepeatWrapping);
    expect(flora.stipe.map?.wrapS).toBe(THREE.RepeatWrapping);
    expect(flora.stipe.map?.wrapT).toBe(THREE.RepeatWrapping);
    assertValidTangentNormalTexture(flora.foliage.normalMap, size);
    assertValidTangentNormalTexture(flora.grass.normalMap, size);
    assertValidTangentNormalTexture(flora.stipe.normalMap, size);
    expect(flora.foliage.roughnessMap?.colorSpace).toBe(THREE.NoColorSpace);
    expect(flora.grass.roughnessMap?.colorSpace).toBe(THREE.NoColorSpace);
    expect(flora.stipe.roughnessMap?.colorSpace).toBe(THREE.NoColorSpace);
    expect(flora.foliage.bumpMap?.colorSpace).toBe(THREE.NoColorSpace);
    expect(flora.grass.bumpMap?.colorSpace).toBe(THREE.NoColorSpace);
    expect(flora.stipe.bumpMap?.colorSpace).toBe(THREE.NoColorSpace);
    for (const tex of [
      flora.foliage.map,
      flora.foliage.normalMap,
      flora.foliage.roughnessMap,
      flora.foliage.bumpMap,
      flora.grass.map,
      flora.grass.normalMap,
      flora.grass.roughnessMap,
      flora.grass.bumpMap,
      flora.stipe.map,
      flora.stipe.normalMap,
      flora.stipe.roughnessMap,
      flora.stipe.bumpMap,
    ]) {
      tex?.dispose();
    }
  });

  it('clamps and applies anisotropic filtering safely across texture lists', () => {
    const tex = new THREE.DataTexture(new Uint8Array([128, 128, 255, 255]), 1, 1);
    applyTextureAnisotropy([tex, null, undefined], 16);
    expect(tex.anisotropy).toBe(8);
    applyTextureAnisotropy([tex], 0);
    expect(tex.anisotropy).toBe(1);
    tex.dispose();
  });

  it('injects GLSL screen-space derivative bump perturbation into fish, plant, coral, seaweed, anemone, and novelty shaders', () => {
    expect(GLSL_PERTURB_NORMAL).toContain('chronosPerturbNormal');

    const fishMat = createFishShaderMaterial();
    expect(fishMat.fragmentShader).toContain('chronosPerturbNormal');
    fishMat.dispose();

    const dummyTex = new THREE.DataTexture(new Uint8Array([128, 128, 128, 255]), 1, 1);
    dummyTex.needsUpdate = true;
    const uniforms = makeTestUniforms(dummyTex);

    const plantMat = createPlantShaderMaterial({
      baseColor: new THREE.Color(0x1f5c43),
      midColor: new THREE.Color(0x2a7a5c),
      tipColor: new THREE.Color(0x45a37e),
      minY: 0,
      maxY: 1,
    });
    expect(plantMat.fragmentShader).toContain('voronoiPlantDome');
    expect(plantMat.fragmentShader).toContain('fwidth(');
    expect(plantMat.fragmentShader).not.toContain('chronosPerturbNormal(vWorldPos');
    plantMat.dispose();

    const splatObj = createPlantSplatMesh({
      splats: [
        {
          position: new THREE.Vector3(0, -5, 0),
          direction: new THREE.Vector3(0, 1, 0),
          normal: new THREE.Vector3(0, 0, 1),
          width: 0.25,
          length: 0.6,
          leafType: 2,
          curl: 0.2,
          phyllotaxisIndex: 0,
          ageOffset: 0.1,
        },
      ],
      baseColor: new THREE.Color(0x1f5c43),
      midColor: new THREE.Color(0x2a7a5c),
      tipColor: new THREE.Color(0x45a37e),
    });
    expect(splatObj.material.fragmentShader).toContain('voronoiLeafDome');
    expect(splatObj.material.fragmentShader).toContain('fwidth(');
    expect(splatObj.material.fragmentShader).not.toContain('chronosPerturbNormal(vWorldPos');
    splatObj.mesh.geometry.dispose();
    splatObj.material.dispose();

    const coralMaps = createCoralSkeletonMaps(32);
    const parentGroup = new THREE.Group();
    const coralEco = new CoralEcosystem(parentGroup, dummyTex, dummyTex, uniforms, coralMaps);
    let coralNormalCount = 0;
    parentGroup.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const m = (obj as THREE.Mesh).material as THREE.MeshStandardMaterial;
        if (m.normalMap) coralNormalCount++;
      }
    });
    expect(coralNormalCount).toBeGreaterThan(0);
    coralEco.dispose();
    coralMaps.normalMap.dispose();
    coralMaps.roughnessMap?.dispose();
    coralMaps.bumpMap?.dispose();

    const seaweedGroup = new THREE.Group();
    const seaweedEco = new SeaweedEcosystem(seaweedGroup, uniforms);
    expect(seaweedEco.clumps.length).toBeGreaterThan(0);
    expect(seaweedEco.getMicroTextures().length).toBe(12);
    const meadowGrassMat = seaweedEco.meadowGrassMesh.material as THREE.MeshStandardMaterial;
    const meadowMossMat = seaweedEco.meadowMossMesh.material as THREE.MeshStandardMaterial;
    expect(meadowGrassMat.map).toBeTruthy();
    expect(meadowGrassMat.normalMap).toBeTruthy();
    expect(meadowGrassMat.roughnessMap).toBeTruthy();
    expect(meadowGrassMat).not.toBe(meadowMossMat);
    expect(meadowMossMat.map).toBeTruthy();
    expect(meadowMossMat.normalMap).toBeTruthy();
    expect(meadowMossMat.roughnessMap).toBeTruthy();
    const grassSplatShader = (seaweedEco.grassSplatMesh.material as THREE.ShaderMaterial).fragmentShader;
    const grassMainBody = grassSplatShader.split('void main()')[1] ?? '';
    const mossSplatShader = (seaweedEco.mossSplatMesh.material as THREE.ShaderMaterial).fragmentShader;
    const mossSplatVert = (seaweedEco.mossSplatMesh.material as THREE.ShaderMaterial).vertexShader;
    expect(grassMainBody).toContain('flankVeins');
    expect(grassMainBody).toContain('fwidth(');
    expect(grassMainBody).not.toContain('discard');
    expect(grassMainBody).not.toContain('voronoiTurf');
    expect(grassMainBody).not.toContain('chronosPerturbNormal');
    expect(mossSplatShader).toContain('mossRosetteHeight');
    expect(mossSplatShader).toContain('fwidth(');
    expect(mossSplatVert).not.toContain('camRight');
    seaweedEco.dispose();

    const anemoneGroup = new THREE.Group();
    const anemoneEco = new AnemoneEcosystem(anemoneGroup);
    expect(anemoneEco.individuals.length).toBeGreaterThan(0);
    expect(anemoneEco.columnMaterial.fragmentShader).toContain('chronosPerturbNormal');
    expect(anemoneEco.tentacleMaterial.fragmentShader).toContain('chronosPerturbNormal');
    anemoneEco.dispose();

    const landscapeSim = new LandscapeEvolutionSystem(42);
    const landscapeProj = new LandscapeProjection(landscapeSim);
    const geoScene = new THREE.Scene();
    const rockNorm = heightFieldToNormalTexture(new Float32Array(16 * 16).fill(0.5), 16, 2.0);
    const geoManager = new GeologicalFormationManager(geoScene, dummyTex, dummyTex, uniforms, rockNorm, dummyTex);
    let stoneNormalCount = 0;
    geoScene.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const m = (obj as THREE.Mesh).material as THREE.MeshStandardMaterial;
        if (m.normalMap) stoneNormalCount++;
      }
    });
    expect(stoneNormalCount).toBeGreaterThan(0);
    geoManager.dispose();
    rockNorm.dispose();

    const noveltyScene = new THREE.Scene();
    const novelties = new BenthicAndPelagicNoveltiesManager(noveltyScene, landscapeProj);
    let noveltyShaderCount = 0;
    noveltyScene.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const m = (obj as THREE.Mesh).material as THREE.ShaderMaterial;
        if (m && typeof m.fragmentShader === 'string' && m.fragmentShader.includes('chronosPerturbNormal')) {
          noveltyShaderCount++;
        }
      }
    });
    expect(noveltyShaderCount).toBeGreaterThanOrEqual(2);
    novelties.dispose();
    dummyTex.dispose();
  });
});
