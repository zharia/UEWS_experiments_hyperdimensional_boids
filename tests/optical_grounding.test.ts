import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { AquariumSceneManager } from '../src/rendering/aquariumScene';
import {
  createWaterSurfaceShaderMaterial,
  MAX_WATER_RIPPLES,
} from '../src/rendering/waterSurfaceShader';
import { ContactShadowManager } from '../src/rendering/contactShadows';
import { createRefractiveBubbleMaterial } from '../src/rendering/coralGeometries';
import { getSandBedHeight } from '../src/simulation/microFauna';
import { Boid4D, MicroFaunaEntity } from '../src/types';

function makeDummyBoid(overrides: Partial<Boid4D> = {}): Boid4D {
  return {
    id: 'test-boid-1',
    x: 0,
    y: -5.5,
    z: 0,
    w: 0,
    vx: 1,
    vy: 0,
    vz: 0.2,
    vw: 0,
    speed: 1.0,
    scale: 0.9,
    speciesIndex: 0,
    temporalAlpha: 1.0,
    bioluminescence: 0.2,
    hueShift: 0,
    seed: 1,
    wingPhase: 0,
    ...overrides,
  } as Boid4D;
}

function makeDummyCritter(overrides: Partial<MicroFaunaEntity> = {}): MicroFaunaEntity {
  return {
    id: 'critter-1',
    category: 'crab',
    species: 'hermit_crab',
    name: 'Test Crab',
    x: 2.0,
    y: getSandBedHeight(2.0, 1.0) + 0.1,
    z: 1.0,
    vx: 0,
    vy: 0,
    vz: 0,
    rotationY: 0.4,
    pitch: 0,
    roll: 0,
    targetX: 2.0,
    targetY: -6.5,
    targetZ: 1.0,
    state: 'foraging',
    stateTimer: 1,
    energy: 90,
    sizeScale: 1.0,
    attachedSurface: 'sand',
    animCycle: 0,
    secondaryCycle: 0,
    alertness: 0,
    ...overrides,
  };
}

describe('Optical & Grounding Improvements', () => {
  it('configures GPU water surface shader with Snell Window, TIR, and 8-ripple uniforms', () => {
    const mat = createWaterSurfaceShaderMaterial();

    expect(mat.side).toBe(THREE.DoubleSide);
    expect(mat.transparent).toBe(true);
    expect(mat.depthWrite).toBe(false);
    expect(mat.uniforms.uRipples.value).toHaveLength(MAX_WATER_RIPPLES);
    expect(mat.uniforms.uRipples.value[0]).toBeInstanceOf(THREE.Vector4);
    expect(mat.uniforms.uChop.value).toBe(0);
    expect(mat.vertexShader).toContain('calcWaterDisp');
    expect(mat.vertexShader).toContain('uRipples[MAX_RIPPLES]');
    expect(mat.vertexShader).toContain('(disp * 0.24) / (0.24 + abs(disp))');
    expect(mat.fragmentShader).toContain('isUnderwater');
    expect(mat.fragmentShader).toContain('snellCone');
    expect(mat.fragmentShader).toContain('tirColor');
    expect(mat.fragmentShader).not.toContain('pow(max(0.0');
    expect(mat.fragmentShader).not.toContain('pow(1.0 - NdotV');

    mat.dispose();
  });

  it('builds an open hollow tank_top_rim well above peak water crests so the water surface never clips the roof', () => {
    const scene = new THREE.Scene();
    const fakeSceneCtx: Record<string, unknown> = {
      scene,
      floraSim: { canvas: {} },
      deskLampEnabled: true,
      ownedSurfaceTextures: [],
      ownedGlassGeos: [],
      ownedGlassMats: [],
    };

    (AquariumSceneManager.prototype as unknown as { initAquariumGlass: () => void }).initAquariumGlass.call(
      fakeSceneCtx
    );

    const topRim = scene.getObjectByName('tank_top_rim') as THREE.Group | undefined;
    const waterMesh = scene.getObjectByName('water_surface') as THREE.Mesh | undefined;

    expect(topRim).toBeDefined();
    expect(waterMesh).toBeDefined();
    expect(topRim!.children.length).toBe(4);

    topRim!.updateMatrixWorld(true);
    waterMesh!.updateMatrixWorld(true);

    const waterBox = new THREE.Box3().setFromObject(waterMesh!);
    const maxWaveHeight = waterMesh!.position.y + 0.24;

    // Every rim rail must remain clear of peak displaced water height and leave the interior center open
    for (const child of topRim!.children) {
      const railBox = new THREE.Box3().setFromObject(child);
      expect(railBox.min.y).toBeGreaterThan(maxWaveHeight + 0.05);
      const overlapsCenter =
        railBox.min.x <= 0 &&
        railBox.max.x >= 0 &&
        railBox.min.z <= 0 &&
        railBox.max.z >= 0;
      expect(overlapsCenter).toBe(false);
    }

    // Water plane stays inset inside the tank walls to avoid perimeter Z-fighting
    expect(waterBox.max.x - waterBox.min.x).toBeLessThan(28.4);
    expect(waterBox.max.z - waterBox.min.z).toBeLessThan(12.4);

    for (const tex of fakeSceneCtx.ownedSurfaceTextures as THREE.Texture[]) tex.dispose();
    for (const geo of fakeSceneCtx.ownedGlassGeos as THREE.BufferGeometry[]) geo.dispose();
    for (const mat of fakeSceneCtx.ownedGlassMats as THREE.Material[]) mat.dispose();
    (fakeSceneCtx.floraTexture as THREE.Texture | undefined)?.dispose();
  });

  it('configures physical refractive bubble material with NormalBlending and Fresnel meniscus shader', () => {
    const mat = createRefractiveBubbleMaterial();

    expect(mat.transparent).toBe(true);
    expect(mat.depthWrite).toBe(false);
    expect(mat.blending).toBe(THREE.NormalBlending);
    expect(mat.uniforms.uTime).toBeDefined();
    expect(mat.uniforms.uPixelRatio).toBeDefined();
    expect(mat.uniforms.uTopLightColor.value).toBeInstanceOf(THREE.Color);
    expect(mat.vertexShader).toContain('attribute float aSeed');
    expect(mat.fragmentShader).toContain('fresnel');
    expect(mat.fragmentShader).toContain('catchlight');

    mat.dispose();
  });

  it('projects soft instanced benthic contact shadows hugging sand height and fading with altitude', () => {
    const scene = new THREE.Scene();
    const shadows = new ContactShadowManager(scene);

    const rockMesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1));
    rockMesh.position.set(-3.0, getSandBedHeight(-3.0, 0.5), 0.5);
    rockMesh.scale.set(1.2, 1.0, 1.0);
    rockMesh.visible = true;

    const hiddenRock = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1));
    hiddenRock.position.set(3.0, -6.5, 0);
    hiddenRock.visible = false;

    const rockMap = new Map<string, THREE.Mesh>([
      ['visible_rock', rockMesh],
      ['hidden_rock', hiddenRock],
    ]);

    const sandCrab = makeDummyCritter({ id: 'crab-1', x: 1.5, z: -1.0 });
    const glassSnail = makeDummyCritter({
      id: 'snail-glass',
      category: 'snail',
      species: 'nerite_snail',
      attachedSurface: 'front_glass',
      x: 0,
      y: 0,
      z: 6.1,
    });

    const lowFishY = getSandBedHeight(-1.0, 1.5) + 0.5;
    const lowFish = makeDummyBoid({ id: 'low-fish', x: -1.0, y: lowFishY, z: 1.5 });
    const highFish = makeDummyBoid({ id: 'high-fish', x: 0, y: 4.5, z: 0 });

    shadows.update({
      rockMap,
      microFaunaEntities: [sandCrab, glassSnail],
      boids: [lowFish, highFish],
      daylightStrength: 1.0,
      sandTint: [0.9, 0.85, 0.75],
    });

    // Only 3 objects should cast shadows: visible_rock, sandCrab, lowFish
    expect(shadows.mesh.count).toBe(3);

    const alphaAttr = shadows.mesh.geometry.getAttribute('aShadowAlpha') as THREE.InstancedBufferAttribute;
    const m = new THREE.Matrix4();
    const pos = new THREE.Vector3();
    for (let i = 0; i < shadows.mesh.count; i++) {
      shadows.mesh.getMatrixAt(i, m);
      pos.setFromMatrixPosition(m);
      expect(Number.isFinite(pos.x)).toBe(true);
      expect(Number.isFinite(pos.y)).toBe(true);
      expect(Number.isFinite(pos.z)).toBe(true);
      const expectedSandY = getSandBedHeight(pos.x, pos.z);
      expect(Math.abs(pos.y - (expectedSandY + 0.032))).toBeLessThan(0.002);
      expect(alphaAttr.getX(i)).toBeGreaterThan(0.05);
    }

    expect(scene.children).toContain(shadows.mesh);
    shadows.dispose();
    expect(scene.children).not.toContain(shadows.mesh);

    rockMesh.geometry.dispose();
    (rockMesh.material as THREE.Material).dispose();
    hiddenRock.geometry.dispose();
    (hiddenRock.material as THREE.Material).dispose();
  });
});
