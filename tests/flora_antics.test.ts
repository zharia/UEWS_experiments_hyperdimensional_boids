/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import {
  FloraAnticsController,
  type FloraAnticPlantInput,
} from '../src/core/flora/FloraAnticsController';
import { FloraRodChain } from '../src/core/physics/FloraRodSolver';
import { FloraBloomEffects } from '../src/rendering/floraBloomEffects';
import {
  createPlantShaderMaterial,
  createPlantShadowDepthMaterial,
  createEmptyFloraRodUniforms,
} from '../src/rendering/plantShaders';
import {
  createPlantSplatMesh,
  createPlantSplatShadowDepthMaterial,
  type SplatDescriptor,
} from '../src/rendering/plantSplats';
import type { BotanicalPlant } from '../src/simulation/plantLifecycle';

function makePlantInput(overrides: Partial<FloraAnticPlantInput> = {}): FloraAnticPlantInput {
  return {
    id: 'plant_a',
    x: 0,
    y: -5,
    z: 0,
    growthScale: 0.95,
    wiltAmount: 0.0,
    bioluminescence: 0.1,
    stage: 'flourishing',
    isBladderTower: false,
    ...overrides,
  };
}

function makeMockBotanicalPlant(overrides: Partial<BotanicalPlant> = {}): BotanicalPlant {
  const mat = createPlantShaderMaterial({
    baseColor: new THREE.Color(0x114422),
    midColor: new THREE.Color(0x228844),
    tipColor: new THREE.Color(0x44bb66),
    minY: -5,
    maxY: -1,
    rootOrigin: new THREE.Vector3(0, -5, 0),
  });
  return {
    id: 'mock_plant_1',
    commonName: 'Mock Flora',
    scientificName: 'Flora mockus',
    morphology: 'cabomba_milfoil',
    origin: new THREE.Vector3(0, -5, 0),
    baseScale: new THREE.Vector3(1, 1, 1),
    stage: 'flourishing',
    stageProgress: 0.5,
    overallProgress: 0.5,
    age: 10,
    lifespan: 60,
    speedMultiplier: 1,
    growthScale: 0.95,
    wiltAmount: 0.0,
    chlorosis: 0.0,
    health: 100,
    sporeEmit: 0.0,
    shedLeavesCount: 0,
    group: new THREE.Group(),
    stemMesh: new THREE.Mesh(),
    stemMaterial: mat,
    ...overrides,
  };
}

describe('FloraAnticsController', () => {
  it('opens diurnal blooms in daylight and nocturnal blooms at night', () => {
    const ctrl = new FloraAnticsController(1234);
    const diurnal = makePlantInput({ id: 'diurnal_1', bioluminescence: 0.1 });
    const nocturnal = makePlantInput({ id: 'nocturnal_1', bioluminescence: 0.8 });

    // Simulate midday for several seconds
    for (let i = 0; i < 90; i++) {
      ctrl.step([diurnal, nocturnal], {
        dt: 0.05,
        elapsedTime: i * 0.05,
        daylight: 1.0,
        circadianNight: 0.0,
      });
    }
    const dayDiurnal = ctrl.getState('diurnal_1')!.bloomOpen;
    const dayNocturnal = ctrl.getState('nocturnal_1')!.bloomOpen;
    expect(dayDiurnal).toBeGreaterThan(0.8);
    expect(dayNocturnal).toBeLessThan(0.35);

    // Simulate midnight for several seconds
    for (let i = 0; i < 90; i++) {
      ctrl.step([diurnal, nocturnal], {
        dt: 0.05,
        elapsedTime: 4.5 + i * 0.05,
        daylight: 0.0,
        circadianNight: 1.0,
      });
    }
    const nightDiurnal = ctrl.getState('diurnal_1')!.bloomOpen;
    const nightNocturnal = ctrl.getState('nocturnal_1')!.bloomOpen;
    expect(nightNocturnal).toBeGreaterThan(0.8);
    expect(nightDiurnal).toBeLessThan(0.35);
  });

  it('freezes state cleanly when dt <= 0', () => {
    const ctrl = new FloraAnticsController(42);
    const plant = makePlantInput({ id: 'p_freeze' });
    ctrl.step([plant], { dt: 0.05, elapsedTime: 0.05, daylight: 1.0, circadianNight: 0.0 });
    const before = { ...ctrl.getState('p_freeze')! };

    ctrl.triggerCoralSpawn();
    const events = ctrl.step([plant], { dt: 0, elapsedTime: 0.05, daylight: 1.0, circadianNight: 0.0 });
    const after = ctrl.getState('p_freeze')!;

    expect(after.bloomOpen).toBe(before.bloomOpen);
    expect(after.nextPollenTimer).toBe(before.nextPollenTimer);
    expect(after.nextPearlTimer).toBe(before.nextPearlTimer);
    expect(events.coralSpawnTriggered).toBe(true); // manual trigger stays queued while paused
    expect(events.pollenBursts).toBe(0);
    expect(events.pearlBubbles).toBe(0);

    // Resuming consumes the queued coral spawn once
    const resumed = ctrl.step([plant], { dt: 0.05, elapsedTime: 0.1, daylight: 1.0, circadianNight: 0.0 });
    expect(resumed.coralSpawnTriggered).toBe(true);
    const next = ctrl.step([plant], { dt: 0.05, elapsedTime: 0.15, daylight: 1.0, circadianNight: 0.0 });
    expect(next.coralSpawnTriggered).toBe(false);
  });

  it('curls inward on fast fish and volcano shockwaves, then recovers', () => {
    const ctrl = new FloraAnticsController(77);
    const plant = makePlantInput({ id: 'shy_1', x: 0, z: 0 });
    // Warm up bloom open
    for (let i = 0; i < 60; i++) {
      ctrl.step([plant], { dt: 0.05, elapsedTime: i * 0.05, daylight: 1.0, circadianNight: 0.0 });
    }
    const openBefore = ctrl.getState('shy_1')!.effectiveOpen;

    // Fast fish darts nearby
    for (let i = 0; i < 12; i++) {
      ctrl.step([plant], {
        dt: 0.05,
        elapsedTime: 3 + i * 0.05,
        daylight: 1.0,
        circadianNight: 0.0,
        fish: [{ x: 0.5, y: -3.5, z: 0.5, vx: 2.5, vy: 0, vz: 0, speed: 2.5 }],
      });
    }
    const startled = ctrl.getState('shy_1')!;
    expect(startled.startleCurl).toBeGreaterThan(0.5);
    expect(startled.effectiveOpen).toBeLessThan(openBefore * 0.65);

    // Recover after fish leaves
    for (let i = 0; i < 120; i++) {
      ctrl.step([plant], { dt: 0.05, elapsedTime: 4 + i * 0.05, daylight: 1.0, circadianNight: 0.0 });
    }
    expect(ctrl.getState('shy_1')!.startleCurl).toBeLessThan(0.1);

    // Volcano shockwave pushes plant laterally and curls it
    ctrl.step([plant], {
      dt: 0.05,
      elapsedTime: 10,
      daylight: 1.0,
      circadianNight: 0.0,
      shockOriginX: 3.0,
      shockOriginY: -4.0,
      shockOriginZ: 0.0,
      shockStrength: 1.0,
    });
    const shocked = ctrl.getState('shy_1')!;
    expect(shocked.startleCurl).toBeGreaterThan(0.1);
    expect(shocked.impulseX).toBeLessThan(0); // pushed away from +X volcano
  });

  it('staggers traveling bioluminescent cascades by distance', () => {
    const ctrl = new FloraAnticsController(99);
    const nearP = makePlantInput({ id: 'near', x: 0, z: 0 });
    const farP = makePlantInput({ id: 'far', x: 8, z: 0 });
    ctrl.step([nearP, farP], { dt: 0.05, elapsedTime: 0.05, daylight: 0.2, circadianNight: 0.8 });

    const count = ctrl.triggerBioCascade(0, 0, 15);
    expect(count).toBe(2);
    expect(ctrl.getState('near')!.bioWaveStrength).toBeGreaterThan(0.8);
    expect(ctrl.getState('far')!.bioWaveStrength).toBe(0);
    expect(ctrl.getState('far')!.pendingCascadeDelay).toBeGreaterThan(0.5);

    // Advance ~1.3s so the delayed wave reaches the far plant
    for (let i = 0; i < 26; i++) {
      ctrl.step([nearP, farP], { dt: 0.05, elapsedTime: 0.1 + i * 0.05, daylight: 0.2, circadianNight: 0.8 });
    }
    expect(ctrl.getState('far')!.bioWaveStrength).toBeGreaterThan(0.5);
  });

  it('triggers pollen sneeze shiver + burst and higher midday oxygen pearling for bladder towers', () => {
    const ctrl = new FloraAnticsController(2026);
    const standard = makePlantInput({ id: 'std', isBladderTower: false });
    const bladder = makePlantInput({ id: 'blad', isBladderTower: true });
    let sawShiver = false;
    let totalPollenBursts = 0;
    let stdPearls = 0;
    let bladPearls = 0;

    for (let i = 0; i < 420; i++) {
      ctrl.step([standard, bladder], {
        dt: 0.05,
        elapsedTime: i * 0.05,
        daylight: 1.0,
        circadianNight: 0.0,
      });
      const ss = ctrl.getState('std')!;
      const sb = ctrl.getState('blad')!;
      if (ss.shiver > 0.1 || sb.shiver > 0.1) sawShiver = true;
      totalPollenBursts += ss.pollenBurstCount + sb.pollenBurstCount;
      stdPearls += ss.pearlBubbleCount;
      bladPearls += sb.pearlBubbleCount;
    }

    expect(sawShiver).toBe(true);
    expect(totalPollenBursts).toBeGreaterThan(0);
    expect(stdPearls).toBeGreaterThan(0);
    expect(bladPearls).toBeGreaterThan(stdPearls);
  });
});

describe('FloraRodChain impulse kick', () => {
  it('applies lateral impulse cleanly, keeps root pinned, and avoids NaN', () => {
    const chain = new FloraRodChain({
      rootX: 0,
      rootY: -5,
      rootZ: 0,
      minY: -5,
      maxY: -1,
      swayStrength: 0.6,
      growthScale: 1.0,
    });
    const offsets = createEmptyFloraRodUniforms();

    // Calm baseline
    chain.step({
      dt: 0.016,
      elapsedTime: 0.016,
      flowX: 0,
      flowY: 0,
      flowZ: 0,
      turbulence: 0,
      impulseX: 4.5,
      impulseZ: -2.0,
    });
    chain.writeOffsetsToVectorArray(offsets);
    expect(offsets[0].length()).toBeCloseTo(0, 6);
    expect(offsets[4].x).toBeGreaterThan(0);
    expect(offsets[4].z).toBeLessThan(0);
    for (const o of offsets) {
      expect(Number.isFinite(o.x) && Number.isFinite(o.y) && Number.isFinite(o.z)).toBe(true);
    }

    // Recovers without blowing up
    for (let i = 0; i < 60; i++) {
      chain.step({
        dt: 0.016,
        elapsedTime: 0.032 + i * 0.016,
        flowX: 0,
        flowY: 0,
        flowZ: 0,
        turbulence: 0,
      });
    }
    chain.writeOffsetsToVectorArray(offsets);
    expect(offsets[0].length()).toBeCloseTo(0, 6);
    expect(Number.isFinite(offsets[4].x)).toBe(true);
  });
});

describe('FloraBloomEffects & shader uniforms', () => {
  it('renders blooms, pollen, pearling, and coral spawn beads with 3 draw objects and disposes cleanly', () => {
    const scene = new THREE.Scene();
    const fx = new FloraBloomEffects(scene);
    const plant = makeMockBotanicalPlant();

    expect(fx.group.children.length).toBe(3);

    const petalPos = fx.petalMesh.geometry.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < petalPos.count; i++) {
      expect(Number.isFinite(petalPos.getX(i))).toBe(true);
      expect(Number.isFinite(petalPos.getY(i))).toBe(true);
      expect(Number.isFinite(petalPos.getZ(i))).toBe(true);
    }
    fx.petalMesh.geometry.computeBoundingSphere();
    expect(Number.isFinite(fx.petalMesh.geometry.boundingSphere?.radius)).toBe(true);
    expect(fx.petalMesh.geometry.boundingSphere!.radius).toBeGreaterThan(0);

    fx.update(0.016, 1.0, 0.2, 0.1, 0.0, [{ plant }]);
    expect(fx.coreMesh.count).toBe(3);
    expect(fx.petalMesh.count).toBe(18);

    fx.spawnPollenBurst(0, -2, 0, 10, 0xffaa66);
    fx.spawnOxygenPearl(0, -2, 0, 4);
    fx.spawnCoralMassWave(
      [
        { worldX: 1, worldY: -4, worldZ: 0, presence: 0.9 },
        { worldX: -1, worldY: -4, worldZ: 0, presence: 0.1 }, // skipped due to low presence
      ],
      1.0
    );
    expect(fx.getActiveParticleCount()).toBeGreaterThanOrEqual(20);

    fx.update(0.05, 1.05, 0.2, 0.1, 0.0, [{ plant }]);
    expect(fx.getActiveParticleCount()).toBeGreaterThanOrEqual(20);

    fx.dispose();
    expect(scene.children.length).toBe(0);
    plant.stemMaterial.dispose();
  });

  it('exposes uStartleCurl, uBioWavePos, and uBioWaveStrength defaults and shares uStartleCurl with shadow passes', () => {
    const mat = createPlantShaderMaterial({
      baseColor: new THREE.Color(0x114422),
      midColor: new THREE.Color(0x228844),
      tipColor: new THREE.Color(0x44bb66),
      minY: -5,
      maxY: -1,
    });
    expect(mat.uniforms.uStartleCurl.value).toBe(0.0);
    expect(mat.uniforms.uBioWavePos.value).toBeCloseTo(1.4, 5);
    expect(mat.uniforms.uBioWaveStrength.value).toBe(0.0);

    const depth = createPlantShadowDepthMaterial(mat);
    const shader = {
      uniforms: {} as Record<string, THREE.IUniform>,
      vertexShader: '#include <common>\nvoid main() {\n#include <begin_vertex>\n}',
    };
    depth.onBeforeCompile(shader as never, null as never);
    expect(shader.uniforms.uStartleCurl).toBe(mat.uniforms.uStartleCurl);
    expect(shader.vertexShader).toContain('uStartleCurl');

    const descriptors: SplatDescriptor[] = [
      {
        position: new THREE.Vector3(0, -3, 0),
        direction: new THREE.Vector3(0, 1, 0),
        normal: new THREE.Vector3(0, 0, 1),
        width: 0.4,
        length: 0.7,
        leafType: 0,
        curl: 0.2,
        phyllotaxisIndex: 0,
        ageOffset: 0.2,
      },
    ];
    const { mesh, material: splatMat } = createPlantSplatMesh({
      splats: descriptors,
      baseColor: new THREE.Color(0x114422),
      midColor: new THREE.Color(0x228844),
      tipColor: new THREE.Color(0x44bb66),
      minY: -5,
      maxY: -1,
    });
    expect(splatMat.uniforms.uStartleCurl.value).toBe(0.0);
    expect(splatMat.uniforms.uBioWavePos.value).toBeCloseTo(1.4, 5);
    expect(splatMat.uniforms.uBioWaveStrength.value).toBe(0.0);
    expect(splatMat.vertexShader).toContain('uniform float uStartleCurl;');
    expect(splatMat.vertexShader).toContain('varying float vHeightNorm;');
    expect(splatMat.fragmentShader).toContain('varying float vHeightNorm;');

    const splatDepth = createPlantSplatShadowDepthMaterial(splatMat);
    expect(splatDepth.uniforms.uStartleCurl).toBe(splatMat.uniforms.uStartleCurl);
    expect(splatDepth.vertexShader).toContain('uniform float uStartleCurl;');

    mesh.geometry.dispose();
    splatMat.dispose();
    splatDepth.dispose();
    depth.dispose();
    mat.dispose();
  });
});
