/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { BoidSimulation4D } from '../src/simulation/boids4D';
import { VolumetricEcologyField } from '../src/space/fields/VolumetricEcologyField';
import { BenthicAndPelagicNoveltiesManager } from '../src/rendering/benthicNovelties';
import { LandscapeEvolutionSystem, LandscapeProjection } from '../src/landscape';
import { DEFAULT_SSD_CONFIG } from '../src/rendering/screenSpaceDisplacement';

describe('Low-Cost High-Reward Biodiversity & 4D Interaction Features', () => {
  it('Defaults 4D temporal echoes to off and sets SSD displacement to 0.2 and spectral dispersion to 0', () => {
    const sim = new BoidSimulation4D(1, 20, 24, 303);
    expect(sim.showTemporalEchoes).toBe(false);

    sim.currentTimeW = 20;
    sim.timeFlowDirection = 0;
    const farBoid = sim.boids[0];
    farBoid.w = 60;
    const farFirefly = sim.fireflies[0];
    farFirefly.w = 60;

    sim.update(0.016);
    expect(farBoid.temporalAlpha).toBe(0);
    expect(farFirefly.temporalAlpha).toBe(0);

    // Switching 4D echoes on reveals faint ghost silhouettes
    sim.showTemporalEchoes = true;
    farBoid.w = 60;
    farFirefly.w = 60;
    sim.update(0.016);
    expect(farBoid.temporalAlpha).toBeGreaterThan(0);
    expect(farFirefly.temporalAlpha).toBeGreaterThan(0);

    expect(DEFAULT_SSD_CONFIG.displacementStrength).toBe(0.2);
    expect(DEFAULT_SSD_CONFIG.chromaticAberration).toBe(0);
  });

  it('Chrono-Lens warps local w coordinate to solidify future/past organisms inside radius only', () => {
    const sim = new BoidSimulation4D(1, 20, 24, 909);
    sim.currentTimeW = 20;
    sim.timeFlowDirection = 0;

    // Place boid 0 inside lens with future w = 50 (outside normal temporal window of 18)
    const insideBoid = sim.boids[1];
    insideBoid.x = 0;
    insideBoid.y = 0;
    insideBoid.z = 0;
    insideBoid.w = 50;

    // Place boid 2 far outside lens with same future w = 50
    const outsideBoid = sim.boids[2];
    outsideBoid.x = 11.5;
    outsideBoid.y = 4.0;
    outsideBoid.z = 3.0;
    outsideBoid.w = 50;

    // Also test firefly inside lens
    const ffInside = sim.fireflies[0];
    ffInside.x = 0.2;
    ffInside.y = 0.2;
    ffInside.z = 0.1;
    ffInside.w = 50;

    // Without Chrono-Lens active, both distant-w entities remain ghost echoes
    sim.setChronoLens(false);
    sim.update(0.016);
    expect(insideBoid.temporalAlpha).toBeLessThanOrEqual(0.1);
    expect(outsideBoid.temporalAlpha).toBeLessThanOrEqual(0.1);
    expect(ffInside.temporalAlpha).toBeLessThanOrEqual(0.1);

    // Also test deep foreground entity at z = 4.0 inside the XY lens cylinder
    const frontZInsideBoid = sim.boids[3];
    frontZInsideBoid.x = 0.4;
    frontZInsideBoid.y = 0.3;
    frontZInsideBoid.z = 4.0;
    frontZInsideBoid.w = 50;

    // Place a present-time boid inside the lens to verify it phases out
    const presentInsideBoid = sim.boids[4];
    presentInsideBoid.x = -0.3;
    presentInsideBoid.y = -0.2;
    presentInsideBoid.z = 0.0;
    presentInsideBoid.w = 20;

    // Enable Chrono-Lens centered at (0,0,0) with offsetW = +30 (revealing w=50)
    sim.setChronoLens(true, 0, 0, 0, 30, 5.2);
    insideBoid.x = 0;
    insideBoid.y = 0;
    insideBoid.z = 0;
    insideBoid.w = 50;
    outsideBoid.x = 11.5;
    outsideBoid.y = 4.0;
    outsideBoid.z = 3.0;
    outsideBoid.w = 50;
    ffInside.x = 0.1;
    ffInside.y = 0.1;
    ffInside.z = 0.1;
    ffInside.w = 50;
    frontZInsideBoid.x = 0.4;
    frontZInsideBoid.y = 0.3;
    frontZInsideBoid.z = 4.0;
    frontZInsideBoid.w = 50;
    presentInsideBoid.x = -0.3;
    presentInsideBoid.y = -0.2;
    presentInsideBoid.z = 0.0;
    presentInsideBoid.w = 20;

    sim.update(0.016);
    expect(insideBoid.temporalAlpha).toBeGreaterThan(0.85);
    expect(frontZInsideBoid.temporalAlpha).toBeGreaterThan(0.85);
    expect(ffInside.temporalAlpha).toBeGreaterThan(0.85);
    expect(presentInsideBoid.temporalAlpha).toBeLessThan(0.6);
    expect(outsideBoid.temporalAlpha).toBeLessThanOrEqual(0.1);
    expect(sim.chronoLensStats.revealedFish).toBeGreaterThanOrEqual(2);
    expect(sim.chronoLensStats.revealedFireflies).toBeGreaterThanOrEqual(1);
    expect(sim.chronoLensStats.phasedOutFish).toBeGreaterThanOrEqual(1);
  });

  it('VolumetricEcologyField fluid vortices, Milky Sea waves, and Chrono-Lens beam stay finite and boost bioluminescence', () => {
    const field = new VolumetricEcologyField();
    const before = field.getDiagnostics();

    field.injectVortex(0, 0, 0, 2.4, 1.2, 0.3, 4.5, 2.0, 2.5);
    for (let i = 0; i < 6; i++) {
      field.step({
        dt: 0.05,
        timeW: 20,
        elapsedTime: i * 0.25,
        circadianNight: 0.95,
        abyssalGlow: 0.85,
        chronoLens: { active: true, x: 0, y: 0, z: 0, offsetW: 55, radius: 5.2 },
      });
    }

    const after = field.getDiagnostics();
    expect(Number.isFinite(after.meanBloom)).toBe(true);
    expect(Number.isFinite(after.meanSilt)).toBe(true);
    expect(Number.isFinite(after.meanBiolum)).toBe(true);
    expect(after.meanBiolum).toBeGreaterThan(before.meanBiolum);
    expect(after.meanBiolum).toBeLessThanOrEqual(1.0);
  });

  it('Limestone Arch cleaning symbiosis, defensive bait-balling, and Milky Sea fireflies stay stable', () => {
    const sim = new BoidSimulation4D(2, 40, 60, 777);
    sim.setGeologicalFeatures(
      [],
      [{ x: 2.2, y: -5.45, z: -0.8, width: 1.45, height: 1.35 }],
      [{ x: -3.5, y: -5.7, z: -2.1, radius: 1.45 }],
      []
    );

    // Position one macro at arch cleaning station and one in open water near meso school
    sim.macroBoidsCache[0].x = 2.2;
    sim.macroBoidsCache[0].y = -5.2;
    sim.macroBoidsCache[0].z = -0.8;
    sim.boids[2].x = 3.2;
    sim.boids[2].y = -5.0;
    sim.boids[2].z = -0.8;

    sim.addFluidVortex(0, 0, 0, 1.8, 0.5, -0.4, 1.8, 4.0, 2.0);

    for (let step = 0; step < 30; step++) {
      sim.update(0.033);
    }

    expect(Number.isFinite(sim.kuramotoSync)).toBe(true);
    expect(sim.kuramotoSync).toBeGreaterThanOrEqual(0);
    expect(sim.kuramotoSync).toBeLessThanOrEqual(1.01);

    for (const b of sim.boids) {
      expect(Number.isFinite(b.x)).toBe(true);
      expect(Number.isFinite(b.y)).toBe(true);
      expect(Number.isFinite(b.z)).toBe(true);
      expect(Math.abs(b.x)).toBeLessThanOrEqual(14.5);
      expect(Math.abs(b.y)).toBeLessThanOrEqual(7.2);
      expect(Math.abs(b.z)).toBeLessThanOrEqual(6.5);
    }
  });

  it('BenthicAndPelagicNoveltiesManager spawns tube worms, garden eels, comb jellies, bubble rings, and Chrono-Lens cleanly', () => {
    const scene = new THREE.Scene();
    const evo = new LandscapeEvolutionSystem(1337);
    const proj = new LandscapeProjection(evo);
    const manager = new BenthicAndPelagicNoveltiesManager(scene, proj);
    const sim = new BoidSimulation4D(1, 12, 16, 404);

    let rippleCount = 0;
    sim.setChronoLens(true, 1.5, 0.5, 0.0, -25, 4.0);
    sim.disturbance = { x: -1.8, y: -6.2, z: 2.6, strength: 1.0 };

    manager.spawnBubbleRing(0, 6.45, 0);
    for (let i = 0; i < 10; i++) {
      manager.update(
        0.04,
        i * 0.2,
        sim,
        proj,
        () => {
          rippleCount++;
        },
        0.5
      );
    }

    expect(scene.children.length).toBe(1);
    expect(rippleCount).toBeGreaterThanOrEqual(1);

    manager.dispose();
    expect(scene.children.length).toBe(0);
  });
});
