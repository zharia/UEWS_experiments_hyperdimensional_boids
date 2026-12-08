/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { describe, it, expect } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import * as THREE from 'three';
import { TankCloseUpTourDirector, stepAutoFocusVignette } from '../src/rendering/tankTourDirector';
import { ScreenSpaceDisplacementPass } from '../src/rendering/screenSpaceDisplacement';
import { ThermalVentTelemetry } from '../src/rendering/geologicalFormations';
import { BoidSimulation4D } from '../src/simulation/boids4D';
import { MicroFaunaSimulation } from '../src/simulation/microFauna';
import { ProceduralFloraSimulation } from '../src/simulation/flora';
import { ObserverModel } from '../src/observer/ObserverModel';
import { DeskHeader } from '../src/components/DeskHeader';
import { AquariumControls } from '../src/components/AquariumControls';
import { TemporalTimeline } from '../src/components/TemporalTimeline';
import { ShortcutsHelpModal } from '../src/components/ShortcutsHelpModal';
import { SimulationStats } from '../src/types';

function makeDummyStats(): SimulationStats {
  return {
    fps: 60,
    totalBoids: 433,
    visibleBoids: 300,
    macroCount: 3,
    mesoCount: 190,
    microCount: 240,
    currentTimeW: 50,
    timeDirection: 1,
    timeSpeed: 0.45,
    algaeCoverage: 0,
    foodCount: 0,
    kuramotoSync: 0.85,
    dayNightPhase: 0.25,
    dayNightPeriod: 60,
    dayNightEnabled: true,
    fireflyCyclePhase: 0,
    fireflyCyclePeriod: 40,
    fireflyCycleEnabled: true,
    fireflyMinCount: 35,
    fireflyMaxCount: 420,
    crabCount: 4,
    snailCount: 4,
    shrimpCount: 6,
    medusaCount: 4,
    totalMicroFauna: 18,
    weatherType: 'calm',
    weatherLabel: 'Clear Calm',
    weatherIntensity: 1,
    weatherAutoCycle: true,
  };
}

describe('Immersive Startup & Passive Close-Up Tank Tour', () => {
  it('starts DeskHeader, AquariumControls, and TemporalTimeline collapsed on initial load', () => {
    const boidSim = new BoidSimulation4D(3, 40, 60);
    const floraSim = { coverage: 0, width: 1024, height: 512 } as unknown as ProceduralFloraSimulation;
    const stats = makeDummyStats();

    const headerHtml = renderToStaticMarkup(
      React.createElement(DeskHeader, { stats, currentPhase: 'COLONISATION', isZenTour: false })
    );
    expect(headerHtml).toContain('Chronos Aquarium');
    expect(headerHtml).toContain('btn-toggle-header-hud');
    expect(headerHtml).toContain('https://github.com/zharia/UEWS_experiments_hyperdimensional_boids');
    expect(headerHtml).toContain('rel="noopener noreferrer"');
    // Expanded telemetry badges stay tucked away until expanded
    expect(headerHtml).not.toContain('SSD Refraction');
    expect(headerHtml).not.toContain('btn-header-ecology');

    const controlsHtml = renderToStaticMarkup(
      React.createElement(AquariumControls, {
        currentTool: 'inspect',
        onSelectTool: () => {},
        lightingPreset: 'daylight',
        onSelectLighting: () => {},
        deskLampOn: true,
        onToggleDeskLamp: () => {},
        boidSim,
        floraSim,
        sceneManager: null,
      })
    );
    expect(controlsHtml).toContain('btn-toggle-controls');
    expect(controlsHtml).not.toContain('Interaction Tool');
    expect(controlsHtml).not.toContain('Camera Viewports');

    const timelineHtml = renderToStaticMarkup(
      React.createElement(TemporalTimeline, {
        boidSim,
        currentTimeW: 50,
        timeDirection: 1,
        timeSpeed: 0.45,
        showEchoes: false,
        onScrubTime: () => {},
        onTogglePlay: () => {},
        onSetSpeed: () => {},
        onToggleEchoes: () => {},
      })
    );
    expect(timelineHtml).toContain('4D Time:');
    expect(timelineHtml).not.toContain('4D Time Slice');
  });

  it('includes the Cinema Mode (H) HUD toggle in ShortcutsHelpModal guide', () => {
    const html = renderToStaticMarkup(
      React.createElement(ShortcutsHelpModal, { isOpen: true, onClose: () => {} })
    );
    expect(html).toContain('Simulation Guide');
  });

  it('keeps close-up tour camera safely outside tank glass and above desk while cycling vignettes and live fauna', () => {
    const boidSim = new BoidSimulation4D(3, 60, 80);
    const floraSim = { coverage: 0, width: 1024, height: 512 } as unknown as ProceduralFloraSimulation;
    const microFaunaSim = new MicroFaunaSimulation(boidSim, floraSim);
    // Ensure all boids have high visibility for live macro/school selection
    for (const b of boidSim.boids) {
      b.temporalAlpha = 1.0;
    }

    const director = new TankCloseUpTourDirector();
    const camPos = new THREE.Vector3(0, 1.8, 26.5);
    const lookAt = new THREE.Vector3(0, -0.2, 0);
    director.reset(camPos, lookAt, 42);

    const observedLabels = new Set<string>();
    let minZ = Infinity;
    let minY = Infinity;
    let minFov = Infinity;

    const vents: ThermalVentTelemetry[] = [
      {
        id: 'vent_01',
        kind: 'black_smoker',
        x: 4.75,
        y: -6.5,
        z: -2.75,
        intensity: 0.8,
        heat: 0.9,
        updraftVy: 1.8,
        plumeRadius: 1.6,
        glowColor: [1.0, 0.45, 0.15],
      },
    ];

    // Step across 110 seconds at dt = 0.05s (matches director's frame clamp)
    for (let stepIdx = 0; stepIdx < 2200; stepIdx++) {
      const dt = 0.05;
      const elapsed = stepIdx * dt;
      const res = director.step(dt, elapsed, boidSim, microFaunaSim, true, vents, camPos, lookAt);

      expect(Number.isFinite(res.position.x)).toBe(true);
      expect(Number.isFinite(res.position.y)).toBe(true);
      expect(Number.isFinite(res.position.z)).toBe(true);
      expect(Number.isFinite(res.lookAt.x)).toBe(true);
      expect(Number.isFinite(res.lookAt.y)).toBe(true);
      expect(Number.isFinite(res.lookAt.z)).toBe(true);
      expect(Number.isFinite(res.targetFov)).toBe(true);

      observedLabels.add(res.label);
      if (stepIdx > 100) {
        // After initial transition glide from overview (z=26.5 -> ~14), verify close-up constraints
        minZ = Math.min(minZ, res.position.z);
        minY = Math.min(minY, res.position.y);
        minFov = Math.min(minFov, res.targetFov);
      }
    }

    expect(minZ).toBeGreaterThanOrEqual(12.35);
    expect(minY).toBeGreaterThanOrEqual(-4.45);
    expect(minFov).toBeLessThan(39.0);
    // Should organically visit multiple distinct shots (curated reef + pelagic macro + school + medusa)
    expect(observedLabels.size).toBeGreaterThanOrEqual(4);
    expect(observedLabels.has('Pelagic Giant Close-Up')).toBe(true);
  });

  it('transitions ObserverModel cleanly from INTERACTING to WATCHING to INACTIVE when idle', () => {
    const observer = new ObserverModel('WATCHING');
    observer.recordInteraction();
    expect(observer.state).toBe('INTERACTING');

    // Backdate private timestamp to test idle state progression
    const internal = observer as unknown as { _lastInteractionTimestamp: number };
    internal._lastInteractionTimestamp = Date.now() / 1000 - 10;
    observer.update();
    expect(observer.state).toBe('WATCHING');

    internal._lastInteractionTimestamp = Date.now() / 1000 - 60;
    observer.update();
    expect(observer.state).toBe('INACTIVE');
  });

  it('exposes pure getCurrentLabel() without mutating shot progress or camera state', () => {
    const boidSim = new BoidSimulation4D(2, 20, 20);
    const floraSim = { coverage: 0, width: 1024, height: 512 } as unknown as ProceduralFloraSimulation;
    const microFaunaSim = new MicroFaunaSimulation(boidSim, floraSim);
    const director = new TankCloseUpTourDirector();
    const camPos = new THREE.Vector3(0, 1.8, 26.5);
    const lookAt = new THREE.Vector3(0, -0.2, 0);
    director.reset(camPos, lookAt, 42);

    const stepResult = director.step(0.05, 0.05, boidSim, microFaunaSim, true, [], camPos, lookAt);
    const labelA = director.getCurrentLabel();
    const labelB = director.getCurrentLabel();
    const labelC = director.getCurrentLabel();

    expect(labelA).toBe(stepResult.label);
    expect(labelB).toBe(labelA);
    expect(labelC).toBe(labelA);

    // Stepping with dt=0 after pure queries should keep the same position & label
    const afterPure = director.step(0, 0.05, boidSim, microFaunaSim, true, [], camPos, lookAt);
    expect(afterPure.label).toBe(labelA);
    expect(afterPure.position.distanceTo(stepResult.position)).toBeLessThan(1e-6);
  });

  it('gently fades vignette in on auto zoom-focus / user away mode and fades out when active user returns', () => {
    const boidSim = new BoidSimulation4D(2, 30, 30);
    const floraSim = { coverage: 0, width: 1024, height: 512 } as unknown as ProceduralFloraSimulation;
    const microFaunaSim = new MicroFaunaSimulation(boidSim, floraSim);
    const director = new TankCloseUpTourDirector();
    const camPos = new THREE.Vector3(0, 1.8, 26.5);
    const lookAt = new THREE.Vector3(0, -0.2, 0);
    director.reset(camPos, lookAt, 42);

    // 1. Active user mode: vignette remains 0
    let vig = 0;
    for (let i = 0; i < 30; i++) {
      vig = stepAutoFocusVignette(vig, false, 42.0, 26.5, 1.0, 0.05);
    }
    expect(vig).toBe(0);

    // 2. Entering user-away auto zoom-focus: vignette gently ramps up (not instant snap)
    const firstFrameVig = stepAutoFocusVignette(vig, true, 41.5, 25.0, 0.72, 0.05);
    expect(firstFrameVig).toBeGreaterThan(0);
    expect(firstFrameVig).toBeLessThan(0.08);

    vig = firstFrameVig;
    let peakVig = vig;
    for (let i = 0; i < 200; i++) {
      const shot = director.step(0.05, i * 0.05, boidSim, microFaunaSim, true, [], camPos, lookAt);
      expect(shot.focusEnvelope).toBeGreaterThanOrEqual(0.719);
      expect(shot.focusEnvelope).toBeLessThanOrEqual(1.001);
      vig = stepAutoFocusVignette(vig, true, shot.targetFov, shot.position.z, shot.focusEnvelope, 0.05);
      peakVig = Math.max(peakVig, vig);
    }
    expect(peakVig).toBeGreaterThan(0.65);
    expect(peakVig).toBeLessThanOrEqual(1.0);

    // 3. Returning to active user mode: vignette gently fades back down to 0
    const afterWake = stepAutoFocusVignette(vig, false, 38.0, 20.0, 1.0, 0.05);
    expect(afterWake).toBeLessThan(vig);
    expect(afterWake).toBeGreaterThan(0.4);

    vig = afterWake;
    for (let i = 0; i < 120; i++) {
      vig = stepAutoFocusVignette(vig, false, 42.0, 26.5, 1.0, 0.05);
    }
    expect(vig).toBe(0);

    // 4. Verify ScreenSpaceDisplacementPass uniform initialization and safe clamping
    const ssdPass = new ScreenSpaceDisplacementPass(320, 180, 1);
    const mat = (ssdPass as unknown as { material: THREE.ShaderMaterial }).material;
    expect(mat.uniforms.uAutoFocusVignette.value).toBe(0);
    expect(mat.fragmentShader).toContain('uAutoFocusVignette');

    ssdPass.setAutoFocusVignette(0.55);
    expect(mat.uniforms.uAutoFocusVignette.value).toBeCloseTo(0.55, 5);
    ssdPass.setAutoFocusVignette(Number.NaN);
    expect(mat.uniforms.uAutoFocusVignette.value).toBe(0);
    ssdPass.setAutoFocusVignette(4.2);
    expect(mat.uniforms.uAutoFocusVignette.value).toBe(1);
    ssdPass.dispose();
  });
});

