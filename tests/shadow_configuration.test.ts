import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { configureAquariumShadowPipeline } from '../src/rendering/shadowConfiguration';
import { createPlantShaderMaterial } from '../src/rendering/plantShaders';
import { createPlantSplatMesh } from '../src/rendering/plantSplats';
import { createFishShaderMaterial, createFishShadowDepthMaterial } from '../src/rendering/fishShaders';
import { enableCrabShadowCasters } from '../src/rendering/microFaunaRender';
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


describe('deformation-aware foliage shadows', () => {
  it('uses the live splat vertex deformation and preserves the visible alpha silhouette', () => {
    const bundle = createPlantSplatMesh({
      splats: [{
        position: new THREE.Vector3(-2, -4, 1),
        direction: new THREE.Vector3(0.1, 1, 0.05),
        normal: new THREE.Vector3(0, 0, 1),
        width: 0.8,
        length: 2.4,
        leafType: 5,
        curl: 0.32,
        phyllotaxisIndex: 3,
        ageOffset: 0.2,
      }],
      baseColor: new THREE.Color(0x164b2a),
      midColor: new THREE.Color(0x268b43),
      tipColor: new THREE.Color(0x75c96b),
      fenestration: 0.7,
      serration: 0.25,
      rootOrigin: new THREE.Vector3(-2, -6.5, 1),
    });

    const depth = bundle.mesh.customDepthMaterial as THREE.ShaderMaterial;
    expect(bundle.mesh.castShadow).toBe(true);
    expect(depth).toBeInstanceOf(THREE.ShaderMaterial);
    expect(depth.vertexShader).toBe(bundle.material.vertexShader);
    expect(depth.uniforms).toBe(bundle.material.uniforms);
    expect(depth.vertexShader).toContain('flutterPhase');
    expect(depth.vertexShader).toContain('flowDisplacement');
    expect(depth.vertexShader).toContain('stemWiltSag');
    expect(depth.fragmentShader).toContain('fenestratedSkeleton');
    expect(depth.fragmentShader).toContain('uChlorosis');
    expect(depth.fragmentShader).toContain('packDepthToRGBA(gl_FragCoord.z)');
    expect(depth.fragmentShader).toContain('if (alpha < 0.02) discard;');
  });
});


describe('deformation-aware fish shadows', () => {
  it('uses the instanced morphological grammar and excludes temporal echoes', () => {
    const visible = createFishShaderMaterial();
    const depth = createFishShadowDepthMaterial(visible);

    expect(depth.vertexShader).toBe(visible.vertexShader);
    expect(depth.uniforms).toBe(visible.uniforms);
    expect(depth.vertexShader).toContain('applyMorphologicalGrammarEx');
    expect(depth.vertexShader).toContain('instanceMatrix');
    expect(depth.vertexShader).toContain('aPosture');
    expect(depth.fragmentShader).toContain('vTemporalAlpha < 0.95');
    expect(depth.fragmentShader).toContain('packDepthToRGBA(gl_FragCoord.z)');

    visible.dispose();
    depth.dispose();
  });
});


describe('crab directional shadows', () => {
  it('enables shadow casting on every articulated anatomical mesh', () => {
    const crab = new THREE.Group();
    const carapace = new THREE.Mesh(new THREE.SphereGeometry(), new THREE.MeshStandardMaterial());
    const walkingLeg = new THREE.Bone();
    const legSegment = new THREE.Mesh(new THREE.CapsuleGeometry(), new THREE.MeshStandardMaterial());
    const cheliped = new THREE.Bone();
    const claw = new THREE.Mesh(new THREE.SphereGeometry(), new THREE.MeshStandardMaterial());
    const hermitShell = new THREE.Mesh(new THREE.SphereGeometry(), new THREE.MeshStandardMaterial());
    const antenna = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(0, 1, 0)]),
      new THREE.LineBasicMaterial()
    );

    crab.add(carapace, walkingLeg, cheliped, hermitShell, antenna);
    walkingLeg.add(legSegment);
    cheliped.add(claw);

    enableCrabShadowCasters(crab);

    for (const mesh of [carapace, legSegment, claw, hermitShell]) {
      expect(mesh.castShadow).toBe(true);
    }
    expect(antenna.castShadow).toBe(false);
  });
});
