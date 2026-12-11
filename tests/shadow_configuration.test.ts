import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { configureAquariumShadowPipeline } from '../src/rendering/shadowConfiguration';
import { createPlantShaderMaterial } from '../src/rendering/plantShaders';
import { PlantLifecycleSimulation } from '../src/simulation/plantLifecycle';

describe('aquarium shadow configuration', () => {
  it('enables one bounded soft-shadow pass on the overhead key light', () => {
    const shadowMap = { enabled: false, type: THREE.BasicShadowMap, autoUpdate: false };
    const renderer = { shadowMap } as unknown as Pick<THREE.WebGLRenderer, 'shadowMap'>;
    const keyLight = new THREE.DirectionalLight(0xffffff, 1);

    configureAquariumShadowPipeline(renderer, keyLight);

    expect(shadowMap.enabled).toBe(true);
    expect(shadowMap.type).toBe(THREE.PCFSoftShadowMap);
    expect(shadowMap.autoUpdate).toBe(true);
    expect(keyLight.castShadow).toBe(true);
    expect(keyLight.shadow.mapSize.width).toBe(2048);
    expect(keyLight.shadow.mapSize.height).toBe(2048);
    expect(keyLight.shadow.camera.left).toBe(-16);
    expect(keyLight.shadow.camera.right).toBe(16);
    expect(keyLight.shadow.camera.top).toBe(9);
    expect(keyLight.shadow.camera.bottom).toBe(-9);
    expect(keyLight.shadow.bias).toBeLessThan(0);
    expect(keyLight.shadow.normalBias).toBeGreaterThan(0);
  });
});


describe('deformation-aware botanical shadows', () => {
  it('attaches a depth material sharing live stem deformation uniforms', () => {
    const stemMaterial = createPlantShaderMaterial({
      baseColor: new THREE.Color(0x225533),
      midColor: new THREE.Color(0x338844),
      tipColor: new THREE.Color(0x66bb77),
      minY: -6.6,
      maxY: -1.0,
      swayStrength: 0.22,
      rootOrigin: new THREE.Vector3(-4, -6.6, 1),
    });
    const stemMesh = new THREE.Mesh(new THREE.CylinderGeometry(), stemMaterial);
    const lifecycle = new PlantLifecycleSimulation();

    lifecycle.registerPlant({
      id: 'shadow-test-plant',
      commonName: 'Shadow test plant',
      scientificName: 'Testaceae shadowii',
      morphology: 'acropora_tree',
      origin: new THREE.Vector3(-4, -6.6, 1),
      baseScale: new THREE.Vector3(1, 1, 1),
      stage: 'flourishing',
      stageProgress: 0.5,
      overallProgress: 0.5,
      age: 1,
      lifespan: 100,
      speedMultiplier: 1,
      growthScale: 1,
      wiltAmount: 0,
      chlorosis: 0,
      health: 100,
      sporeEmit: 0,
      shedLeavesCount: 0,
      group: new THREE.Group(),
      stemMesh,
      stemMaterial,
    });

    const depth = stemMesh.customDepthMaterial as THREE.MeshDepthMaterial;
    expect(stemMesh.castShadow).toBe(true);
    expect(depth).toBeInstanceOf(THREE.MeshDepthMaterial);
    expect(depth.depthPacking).toBe(THREE.RGBADepthPacking);

    const compiled = {
      uniforms: {} as Record<string, unknown>,
      vertexShader: '#include <common>\nvoid main() {\n#include <begin_vertex>\n}',
      fragmentShader: '',
    };
    depth.onBeforeCompile(compiled as never, {} as never);

    expect(compiled.vertexShader).toContain('plantSwayX');
    expect(compiled.vertexShader).toContain('plantWiltSag');
    for (const name of [
      'uTime', 'uHeightRange', 'uSwayStrength', 'uGrowthScale',
      'uWiltAmount', 'uWaterFlow', 'uWaterTurbulence', 'uRootOrigin',
    ]) {
      expect(compiled.uniforms[name]).toBe(stemMaterial.uniforms[name]);
    }
  });
});
