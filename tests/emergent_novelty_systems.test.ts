import { describe, it, expect, vi } from 'vitest';
import * as THREE from 'three';
import { BoidSimulation4D } from '../src/simulation/boids4D';
import type { ProceduralFloraSimulation } from '../src/simulation/flora';
import { MicroFaunaSimulation } from '../src/simulation/microFauna';
import { Vector3D } from '../src/space/physical/Vector3D';
import { BioluminescentSparkWakeSystem } from '../src/rendering/biolumSparkWakes';
import { createVolumetricSunbeams } from '../src/rendering/volumetricGodRays';
import { PhaseShiftEffectsManager } from '../src/rendering/phaseShiftEffects';
import {
  SandMemoryTraceTracker,
  MAX_SAND_MEMORY_TRACES,
} from '../src/rendering/sandTexture';
import { BenthicAndPelagicNoveltiesManager } from '../src/rendering/benthicNovelties';

describe('Novelty, Beauty & Emergent Surprise Systems', () => {
  it('emits and decays bioluminescent spark wakes from fluid vortices and bursts', () => {
    const scene = new THREE.Scene();
    const boidSim = new BoidSimulation4D(1, 20, 20, 101);
    const wakes = new BioluminescentSparkWakeSystem(scene, 64);

    boidSim.addFluidVortex(0, 0, 0, 1.5, 0.2, 0.5, 4.0, 2.0);
    wakes.update(0.05, 1.0, boidSim, new Vector3D(0.1, 0, 0), 0.85, false, 0.2);

    const alphaAttr = wakes.mesh.geometry.getAttribute('aAlpha') as THREE.BufferAttribute;
    let activeCount = 0;
    for (let i = 0; i < alphaAttr.count; i++) {
      if (alphaAttr.getX(i) > 0.05) activeCount++;
    }
    expect(activeCount).toBeGreaterThan(0);

    wakes.emitBurst(1.0, 0.5, -0.5, 6, 2, 0.8);
    wakes.update(0.03, 1.03, boidSim, new Vector3D(0, 0, 0), 0.9, false, 0);
    expect(scene.children).toContain(wakes.mesh);

    wakes.dispose(scene);
    expect(scene.children).not.toContain(wakes.mesh);
  });

  it('builds ripple-refracted volumetric sunbeam curtains with desk-lamp and wave uniforms', () => {
    const scene = new THREE.Scene();
    const beams = createVolumetricSunbeams(scene);

    expect(scene.children).toContain(beams.mesh);
    expect(beams.material.transparent).toBe(true);
    expect(beams.material.depthWrite).toBe(false);
    expect(beams.material.blending).toBe(THREE.AdditiveBlending);
    expect(beams.material.uniforms.uRipples.value).toHaveLength(8);
    expect(beams.material.uniforms.uDeskLampGlow).toBeDefined();
    expect(beams.material.fragmentShader).toContain('rippleBend');
    expect(beams.material.fragmentShader).toContain('lampCone');

    beams.dispose(scene);
    expect(scene.children).not.toContain(beams.mesh);
  });

  it('triggers bubble-ring curiosity play and cleaner-shrimp station hovers', () => {
    const boidSim = new BoidSimulation4D(1, 24, 15, 202);
    const floraStub = {
      width: 64,
      height: 32,
      cleanRadius: () => {},
    } as unknown as ProceduralFloraSimulation;
    const microSim = new MicroFaunaSimulation(boidSim, floraStub);
    microSim.setPopulationCounts({ crabs: 0, snails: 0, shrimp: 1, medusae: 0 });

    const ringSpy = vi.fn();
    boidSim.onBubbleRingPlay = ringSpy;
    boidSim.bubbleRingTargets = [{ x: 0, y: 0, z: 0, radius: 0.35 }];

    // Place a Neon Tetra (speciesIndex 2) right inside the bubble ring
    const tetra = boidSim.boids.find((b) => b.speciesIndex === 2)!;
    tetra.x = 0.1;
    tetra.y = 0.05;
    tetra.z = 0.0;
    tetra.w = boidSim.currentTimeW;
    tetra.temporalAlpha = 1.0;

    boidSim.update(0.02);
    expect(ringSpy).toHaveBeenCalledTimes(1);

    // Place a perched ghost shrimp next to a calm meso fish to trigger a cleaner station
    const cleanerSpy = vi.fn();
    microSim.onCleanerStationEvent = cleanerSpy;
    const shrimp = microSim.entities.find((e) => e.category === 'shrimp')!;
    const calmFish = boidSim.boids.find((b) => b.regime === 'meso_schooling')!;
    shrimp.state = 'perched';
    shrimp.x = 2.0;
    shrimp.y = -6.0;
    shrimp.z = 1.0;
    calmFish.x = 2.6;
    calmFish.y = -5.9;
    calmFish.z = 1.1;
    calmFish.temporalAlpha = 1.0;
    calmFish.isBursting = false;
    calmFish.cleaningTimer = 0;

    microSim.update(0.02, 0.25);
    expect(shrimp.state).toBe('cleaning');
    expect(calmFish.cleaningTimer).toBeGreaterThan(1.0);
    expect(cleanerSpy).toHaveBeenCalledTimes(1);
  });

  it('applies interactive desk-lamp phototaxis and curious garden eel extension', () => {
    const scene = new THREE.Scene();
    const boidSim = new BoidSimulation4D(1, 16, 20, 303);
    const novelties = new BenthicAndPelagicNoveltiesManager(scene);

    // Chrono-Lens active near sand garden eels causes curious stretching (retract < 0)
    boidSim.setChronoLens(true, -2.5, -5.0, 2.2, 24.0, 4.5);
    boidSim.macroBoidsCache = [];
    for (let k = 0; k < 10; k++) {
      novelties.update(0.04, 1.0 + k * 0.04, boidSim);
    }

    const eelRetract = novelties['gardenEelAttrRetract'] as THREE.InstancedBufferAttribute;
    let minRetract = 1;
    for (let i = 0; i < eelRetract.count; i++) {
      minRetract = Math.min(minRetract, eelRetract.getX(i));
    }
    expect(minRetract).toBeLessThan(0);

    // Desk lamp phototaxis steers a distant firefly smoothly toward the warm left beam
    const fb = boidSim.fireflies[0];
    fb.x = 6.0;
    fb.y = 1.4;
    fb.z = 1.2;
    fb.vx = 0;
    fb.vy = 0;
    fb.vz = 0;
    boidSim.deskLampState.active = true;
    boidSim.lightTarget = { x: -11.0, y: 1.5, z: 1.5, intensity: 1.1 };
    const startX = fb.x;
    for (let s = 0; s < 12; s++) {
      boidSim.update(0.04);
    }
    expect(fb.x).toBeLessThan(startX);

    // Medusa exhibits gentle negative phototaxis away from the bright left lamp beam
    const floraStub = { width: 64, height: 32, cleanRadius: () => {} } as unknown as ProceduralFloraSimulation;
    const microSim = new MicroFaunaSimulation(boidSim, floraStub);
    microSim.setPopulationCounts({ crabs: 0, snails: 0, shrimp: 0, medusae: 1 });
    microSim.deskLampState.active = true;
    const medusa = microSim.entities[0];
    medusa.x = -8.5;
    medusa.y = 1.4;
    medusa.z = 1.2;
    medusa.targetX = -8.5;
    medusa.targetZ = 1.2;
    medusa.vx = 0;
    medusa.swimHeadingX = 0;
    medusa.swimHeadingY = 1;
    medusa.swimHeadingZ = 0;
    for (let s = 0; s < 12; s++) {
      microSim.update(1 / 60, 0.25);
    }
    expect(medusa.swimHeadingX!).toBeGreaterThan(0);

    novelties.dispose();
  });

  it('spawns 4D phase-shift contour rings and decays 4D sand memory traces cleanly', () => {
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 100);
    const boidSim = new BoidSimulation4D(1, 8, 25, 404);
    const phaseMgr = new PhaseShiftEffectsManager(scene);

    // Initialize previous alpha buffer
    phaseMgr.update(0.02, 0.5, boidSim, camera);

    // Cross visibility threshold on boid[0]
    boidSim.boids[0].temporalAlpha = 0.1;
    phaseMgr.update(0.02, 0.52, boidSim, camera);
    boidSim.boids[0].temporalAlpha = 0.85;
    phaseMgr.update(0.02, 0.54, boidSim, camera);

    const stateAttr = phaseMgr.mesh.geometry.getAttribute('aState') as THREE.InstancedBufferAttribute;
    let spawned = false;
    for (let i = 0; i < stateAttr.count; i++) {
      if (stateAttr.getX(i) > 0) spawned = true;
    }
    expect(spawned).toBe(true);
    phaseMgr.dispose(scene);

    // Sand memory trace tracker deposits on timeline jumps & decays
    const tracker = new SandMemoryTraceTracker();
    const traces = Array.from({ length: MAX_SAND_MEMORY_TRACES }, () => new THREE.Vector4(0, 0, 0, 0));
    tracker.update(0.03, 10.0, { active: false, x: 0, y: 0, z: 0, offsetW: 20 }, [], traces);
    tracker.update(0.03, 14.0, { active: false, x: 0, y: 0, z: 0, offsetW: 20 }, [], traces);
    expect(traces[0].z).toBeGreaterThan(0.5);

    const beforeDecay = traces[0].z;
    tracker.update(0.05, 14.0, { active: false, x: 0, y: 0, z: 0, offsetW: 20 }, [], traces);
    expect(traces[0].z).toBeLessThan(beforeDecay);
  });
});
