/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import {
  UNDERWATER_WEATHER_ORDER,
  UNDERWATER_WEATHER_PROFILES,
  UnderwaterWeatherSystem,
} from '../src/ecology/environment/UnderwaterWeatherSystem';
import { SuspendedParticleSystem } from '../src/rendering/suspendedParticles';
import { Vector3D } from '../src/space/physical/Vector3D';
import {
  BoidSimulation4D,
  DEFAULT_TANK_OBSTACLES,
} from '../src/simulation/boids4D';
import { VolumetricEcologyField } from '../src/space/fields/VolumetricEcologyField';
import { Landscape4DField } from '../src/landscape/Landscape4DField';

describe('Underwater Weather System & Hydro-Meteorological Coupling', () => {
  it('smoothly converges to every weather regime with finite, bounded parameters', () => {
    const sys = new UnderwaterWeatherSystem('calm', false);

    for (const weather of UNDERWATER_WEATHER_ORDER) {
      sys.setWeather(weather, true);
      let snap = sys.snapshot;
      for (let step = 0; step < 120; step++) {
        snap = sys.update(0.05, step * 0.05);
      }

      const profile = UNDERWATER_WEATHER_PROFILES[weather];
      expect(snap.activeWeather).toBe(weather);
      expect(snap.label).toBe(profile.label);
      expect(Number.isFinite(snap.surgeFlowX)).toBe(true);
      expect(Number.isFinite(snap.surgeFlowY)).toBe(true);
      expect(Number.isFinite(snap.surgeFlowZ)).toBe(true);
      expect(Number.isFinite(snap.cloudFlicker)).toBe(true);
      expect(snap.cloudFlicker).toBeGreaterThanOrEqual(0.3);
      expect(snap.cloudFlicker).toBeLessThanOrEqual(1.0);
      expect(snap.causticModulation).toBeGreaterThanOrEqual(0.25);
      expect(snap.causticModulation).toBeLessThanOrEqual(1.0);
      expect(snap.snowDensityBoost).toBeGreaterThanOrEqual(0);
    }
  });

  it('produces distinct physical drivers for storm, snow, silt squall, surge, and bioluminescent currents', () => {
    const sys = new UnderwaterWeatherSystem('calm', false);

    const runToSteady = (weather: (typeof UNDERWATER_WEATHER_ORDER)[number]) => {
      sys.setWeather(weather, true);
      let snap = sys.snapshot;
      for (let i = 0; i < 160; i++) {
        snap = sys.update(0.05, i * 0.05);
      }
      return { ...snap };
    };

    const storm = runToSteady('surface_storm');
    expect(storm.particleMode).toBe('storm');
    expect(storm.rainRippleRate).toBeGreaterThan(5.0);
    expect(storm.surfaceChop).toBeGreaterThan(0.7);
    expect(storm.bubbleEffervescence).toBeGreaterThan(0.7);

    const snow = runToSteady('marine_snow');
    expect(snow.particleMode).toBe('snow');
    expect(snow.snowDensityBoost).toBeGreaterThan(200);
    expect(snow.snowFallSpeed).toBeGreaterThan(0.25);

    const silt = runToSteady('silt_squall');
    expect(silt.particleMode).toBe('silt');
    expect(silt.benthicShearBoost).toBeGreaterThan(0.5);
    expect(silt.siltEmitRate).toBeGreaterThan(4.0);

    const biolum = runToSteady('biolum_bloom');
    expect(biolum.particleMode).toBe('biolum');
    expect(biolum.biolumBoost).toBeGreaterThan(0.7);
    expect(biolum.bloomBoost).toBeGreaterThan(0.2);
  });

  it('auto-cycles weather regimes and triggers/decays deterministic surface storm lightning flashes', () => {
    const sys = new UnderwaterWeatherSystem('calm', true);
    sys.setCyclePeriod(15); // clamped minimum

    // Advance past 15s to auto-cycle to 'tidal_surge'
    let snap = sys.snapshot;
    for (let i = 0; i < 320; i++) {
      snap = sys.update(0.05, i * 0.05);
    }
    expect(snap.activeWeather).toBe('tidal_surge');

    // Switch to surface_storm and simulate until at least one thunder flash triggers and decays
    sys.setWeather('surface_storm', true);
    sys.setIntensityScale(1.4);
    expect(sys.intensityScale).toBe(1.4);

    let triggeredCount = 0;
    let peakFlash = 0;
    for (let i = 0; i < 400; i++) {
      snap = sys.update(0.05, i * 0.05);
      if (snap.thunderJustTriggered) triggeredCount++;
      if (snap.thunderFlash > peakFlash) peakFlash = snap.thunderFlash;
    }

    expect(triggeredCount).toBeGreaterThan(0);
    expect(peakFlash).toBeGreaterThan(0.4);
    expect(peakFlash).toBeLessThanOrEqual(1.0);

    // Clear weather and confirm flash decays cleanly toward zero
    sys.setWeather('calm', true);
    for (let i = 0; i < 120; i++) {
      snap = sys.update(0.05, 30 + i * 0.05);
    }
    expect(snap.thunderFlash).toBe(0);
  });

  it('clamps intensity scale and cycle period cleanly', () => {
    const sys = new UnderwaterWeatherSystem('calm', true);
    sys.setIntensityScale(10);
    expect(sys.intensityScale).toBe(1.5);
    sys.setIntensityScale(0.01);
    expect(sys.intensityScale).toBe(0.2);

    sys.setCyclePeriod(5);
    expect(sys.cyclePeriodSeconds).toBe(15);
    sys.setCyclePeriod(500);
    expect(sys.cyclePeriodSeconds).toBe(240);
  });

  it('updates single-draw-call SuspendedParticleSystem cleanly without DOM canvas across all weather modes', () => {
    const scene = new THREE.Scene();
    const particles = new SuspendedParticleSystem(scene, 520);
    const sys = new UnderwaterWeatherSystem('calm', false);
    const flow = new Vector3D(0.25, -0.02, 0.1);

    for (const weather of ['marine_snow', 'surface_storm', 'silt_squall', 'biolum_bloom'] as const) {
      sys.setWeather(weather, true);
      let snap = sys.snapshot;
      for (let step = 0; step < 30; step++) {
        snap = sys.update(0.03, step * 0.03);
        particles.update(0.03, step * 0.03, flow, 0.35, 190, 0.45, 1.0, snap);
      }

      const posAttr = particles.mesh.geometry.attributes.position as THREE.BufferAttribute;
      const arr = posAttr.array as Float32Array;
      for (let i = 0; i < arr.length; i++) {
        expect(Number.isFinite(arr[i])).toBe(true);
      }
    }

    particles.destroy(scene);
    expect(scene.children.length).toBe(0);
  });

  it('couples weather drivers into VolumetricEcologyField and BoidSimulation4D with zero NaNs', () => {
    const field = new VolumetricEcologyField(DEFAULT_TANK_OBSTACLES);
    const landscapeField = new Landscape4DField(1337);
    const boids = new BoidSimulation4D(2, 60, 40);
    const sys = new UnderwaterWeatherSystem('silt_squall', false);
    const flowVec = new Vector3D(0, 0, 0);

    for (let step = 0; step < 40; step++) {
      const snap = sys.update(0.05, step * 0.05);
      flowVec.set(snap.surgeFlowX, snap.surgeFlowY, snap.surgeFlowZ);
      boids.update(0.05, flowVec);

      field.step({
        dt: 0.05,
        timeW: 20 + step * 0.05,
        elapsedTime: step * 0.05,
        globalFlow: {
          x: snap.surgeFlowX,
          y: snap.surgeFlowY,
          z: snap.surgeFlowZ,
        },
        turbidity: 0.15 + snap.turbidityBoost,
        weatherShearBoost: snap.benthicShearBoost,
        weatherBiolumBoost: snap.biolumBoost,
        weatherBloomBoost: snap.bloomBoost,
        landscapeField,
      });
    }

    const diag = field.getDiagnostics();
    expect(diag.maxShear).toBeGreaterThan(0.2);
    expect(diag.meanSilt).toBeGreaterThan(0);
    expect(Number.isFinite(diag.meanBloom)).toBe(true);
    expect(Number.isFinite(diag.meanBiolum)).toBe(true);

    for (const b of boids.boids) {
      expect(Number.isFinite(b.x)).toBe(true);
      expect(Number.isFinite(b.y)).toBe(true);
      expect(Number.isFinite(b.z)).toBe(true);
      expect(Number.isFinite(b.vx)).toBe(true);
    }
  });
});
