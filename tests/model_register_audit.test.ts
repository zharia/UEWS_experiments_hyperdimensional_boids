/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import {
  BIOME_DEFINITIONS,
  W_PERIOD,
  normalizeW,
  sampleBiomeAt,
  toroidalDistanceW,
} from '../src/biome/BiomeField4D';
import { InternalWaveField } from '../src/space/fields/InternalWaveField';
import { BoidSimulation4D, DEFAULT_TANK_OBSTACLES } from '../src/simulation/boids4D';
import { VolumetricEcologyField } from '../src/space/fields/VolumetricEcologyField';
import { Landscape4DField } from '../src/landscape/Landscape4DField';
import {
  GpuLavaSimulation,
  LAVA_AMBIENT_TEMP_K,
  LAVA_ERUPTION_TEMP_K,
  LAVA_SOLIDIFY_TEMP_K,
  computeBinghamYieldStrength,
} from '../src/rendering/gpuLavaSimulation';
import { DriveSystem } from '../src/agents/drives/DriveSystem';
import { PerceptionSystem } from '../src/agents/perception/PerceptionSystem';
import { DiscreteEnvironmentalFieldGrid } from '../src/space/fields/EnvironmentalField';
import { PhaseTransitionEngine } from '../src/phases/transitions/PhaseTransitionEngine';
import { ResourceSystem } from '../src/ecology/resources/ResourceSystem';
import { Vector3D } from '../src/space/physical/Vector3D';
import { LatentState } from '../src/space/hyperdimensional/LatentState';
import { SimulationClock } from '../src/core/clock/SimulationClock';

function makeDummyTexture(): THREE.DataTexture {
  const data = new Uint8Array([128, 128, 128, 255]);
  const tex = new THREE.DataTexture(data, 1, 1, THREE.RGBAFormat);
  tex.needsUpdate = true;
  return tex;
}

describe('Sprint M0.3 Scientific & Numerical Model Register Audit', () => {
  describe('1. BiomeField4D Toroidal Boundary & Smooth Sector Blending', () => {
    it('maintains exact periodicity, metric symmetry, and bounded optical parameters across negative and wrapped w', () => {
      const samplePoints = [-250, -37.5, -0.01, 0, 12.5, 25, 50, 75, 99.99, 100, 237.5];
      for (const w of samplePoints) {
        const b0 = sampleBiomeAt(w);
        const bPlus = sampleBiomeAt(w + W_PERIOD);
        const bMinus = sampleBiomeAt(w - W_PERIOD);

        expect(b0.w).toBeGreaterThanOrEqual(0);
        expect(b0.w).toBeLessThan(W_PERIOD);
        expect(b0.turbidity).toBeCloseTo(bPlus.turbidity, 8);
        expect(b0.turbidity).toBeCloseTo(bMinus.turbidity, 8);
        expect(b0.abyssalGlow).toBeCloseTo(bPlus.abyssalGlow, 8);
        expect(b0.primary.id).toBe(bPlus.primary.id);
      }

      // Anchor points match canonical definitions identically
      for (let i = 0; i < BIOME_DEFINITIONS.length; i++) {
        const anchorSample = sampleBiomeAt(BIOME_DEFINITIONS[i].wCenter);
        expect(anchorSample.primary.id).toBe(BIOME_DEFINITIONS[i].id);
        expect(anchorSample.transitionMix).toBeCloseTo(0, 8);
      }

      expect(toroidalDistanceW(1, 99)).toBeCloseTo(2, 10);
      expect(toroidalDistanceW(99, 1)).toBeCloseTo(2, 10);
      expect(normalizeW(-1e-6)).toBeLessThan(W_PERIOD);
      expect(normalizeW(-1e-6)).toBeGreaterThanOrEqual(0);
    });
  });

  describe('2. InternalWaveField Boundary Conditions & Physical Consistency', () => {
    it('enforces rigid-lid / flat-bed zero vertical velocity at minY and maxY across all three wave modes', () => {
      const modes = ['linear', 'weakly_nonlinear', 'soliton'] as const;
      for (const mode of modes) {
        const iw = new InternalWaveField({
          mode,
          nonlinearity: mode === 'linear' ? 0 : 0.9,
          amplitude: 1.5,
          wavelength: 14.0,
          waveSpeed: 0.65,
        });

        for (const t of [0, 3.1, 11.7]) {
          for (const x of [-8, 0, 4.5, 9.2]) {
            const top = iw.evaluateAt(x, iw.maxY, 1.5, t);
            const bed = iw.evaluateAt(x, iw.minY, 1.5, t);
            expect(Math.abs(top.vy)).toBeLessThan(1e-12);
            expect(Math.abs(bed.vy)).toBeLessThan(1e-12);
            expect(Math.abs(top.etaUp)).toBeLessThan(1e-12);
            expect(Math.abs(bed.etaUp)).toBeLessThan(1e-12);
          }
        }
      }
    });
  });

  describe('3. Landscape4DField Analytical Derivatives & Toroidal Periodic Seam', () => {
    it('matches numerical central differences for gradient, Hessian, and Laplacian and wraps seamlessly at w=100', () => {
      const field = new Landscape4DField(1337);
      const eps = 1e-4;
      const pts: Array<[number, number, number]> = [
        [0, 0, 0],
        [-4.2, 2.7, 37.5],
        [6.1, -3.3, 88.2],
      ];

      for (const [x, z, w] of pts) {
        const grad = field.evaluateGradient(x, z, w);
        const hess = field.evaluateHessian(x, z, w);
        const lap = field.evaluateLaplacian(x, z, w);

        const numDx = (field.evaluateHeight(x + eps, z, w) - field.evaluateHeight(x - eps, z, w)) / (2 * eps);
        const numDz = (field.evaluateHeight(x, z + eps, w) - field.evaluateHeight(x, z - eps, w)) / (2 * eps);
        expect(grad.dx).toBeCloseTo(numDx, 5);
        expect(grad.dz).toBeCloseTo(numDz, 5);

        const numDxx =
          (field.evaluateGradient(x + eps, z, w).dx - field.evaluateGradient(x - eps, z, w).dx) / (2 * eps);
        const numDzz =
          (field.evaluateGradient(x, z + eps, w).dz - field.evaluateGradient(x, z - eps, w).dz) / (2 * eps);
        const numDxz =
          (field.evaluateGradient(x, z + eps, w).dx - field.evaluateGradient(x, z - eps, w).dx) / (2 * eps);

        expect(hess.dxx).toBeCloseTo(numDxx, 4);
        expect(hess.dzz).toBeCloseTo(numDzz, 4);
        expect(hess.dxz).toBeCloseTo(numDxz, 4);
        expect(lap).toBeCloseTo(hess.dxx + hess.dzz, 10);

        // Toroidal wrap equivalence across W_PERIOD = 100
        expect(field.evaluateHeight(x, z, w)).toBeCloseTo(field.evaluateHeight(x, z, w + 100), 6);
        expect(field.evaluateHeight(x, z, w)).toBeCloseTo(field.evaluateHeight(x, z, w - 100), 6);
      }
    });
  });

  describe('4. BoidSimulation4D Finite-State Stability & Toroidal w Bounds', () => {
    it('remains finite, spatially bounded, and toroidally wrapped under extreme dt clamping and disturbance forcing', () => {
      const sim = new BoidSimulation4D(6, 42, 60);
      sim.applyRegimePreset('schooling_frenzy');
      sim.disturbance = { x: 0, y: -1, z: 0, strength: 2.5 };
      sim.addFluidVortex(2, 0, 1, 1.5, 0.5, -0.8, 3.0, 4.0);
      sim.addFood(0, 3, 0);

      // Step with large raw dt (triggers internal clampedDt = 0.05 cap)
      for (let step = 0; step < 80; step++) {
        sim.update(0.5, { x: 1.2, y: 0.1, z: -0.6 });
      }

      expect(Number.isFinite(sim.currentTimeW)).toBe(true);
      expect(sim.currentTimeW).toBeGreaterThanOrEqual(sim.bounds.minW);
      expect(sim.currentTimeW).toBeLessThanOrEqual(sim.bounds.maxW);
      expect(sim.kuramotoSync).toBeGreaterThanOrEqual(0);
      expect(sim.kuramotoSync).toBeLessThanOrEqual(1);

      for (const b of sim.boids) {
        expect(Number.isFinite(b.x) && Number.isFinite(b.y) && Number.isFinite(b.z)).toBe(true);
        expect(Number.isFinite(b.vx) && Number.isFinite(b.vy) && Number.isFinite(b.vz)).toBe(true);
        expect(Number.isFinite(b.w) && Number.isFinite(b.vw)).toBe(true);
        expect(b.w).toBeGreaterThanOrEqual(sim.bounds.minW);
        expect(b.w).toBeLessThanOrEqual(sim.bounds.maxW);
        expect(b.x).toBeGreaterThanOrEqual(sim.bounds.minX);
        expect(b.x).toBeLessThanOrEqual(sim.bounds.maxX);
        expect(b.z).toBeGreaterThanOrEqual(sim.bounds.minZ);
        expect(b.z).toBeLessThanOrEqual(sim.bounds.maxZ);
      }

      for (const fb of sim.fireflies) {
        expect(Number.isFinite(fb.flashPhase) && Number.isFinite(fb.flashIntensity)).toBe(true);
        expect(fb.flashPhase).toBeGreaterThanOrEqual(0);
        expect(fb.flashPhase).toBeLessThanOrEqual(Math.PI * 2 + 1e-6);
        expect(fb.w).toBeGreaterThanOrEqual(sim.bounds.minW);
        expect(fb.w).toBeLessThanOrEqual(sim.bounds.maxW);
      }
    });
  });

  describe('5. VolumetricEcologyField Positivity & Clamp Invariants', () => {
    it('keeps concentrations within [0, 0.95], solid cells at zero, and clarity voxels in [0.1, 1.0] under extreme forcing', () => {
      const field = new VolumetricEcologyField(DEFAULT_TANK_OBSTACLES);
      const landscape = new Landscape4DField(1337);
      field.injectImpulse('bloom', 0, 2, 0, 8.0, 2.0);
      field.injectImpulse('silt', -3, -5, 0, 8.0, 2.0);
      field.injectImpulse('biolum', 3, 0, 0, 8.0, 2.0);

      for (let i = 0; i < 60; i++) {
        field.step({
          dt: 0.05,
          timeW: 75.0 + i * 0.1,
          elapsedTime: i * 0.05,
          globalFlow: { x: 1.5, y: 0.4, z: -1.1 },
          turbidity: 1.0,
          lightIntensity: 1.5,
          deskLampEnabled: true,
          weatherShearBoost: 2.0,
          schoolCenter: { x: 0, y: -5, z: 0 },
          schoolActivity: 1.0,
          landscapeField: landscape,
        });
      }

      for (let i = 0; i < field.totalVoxels; i++) {
        if (field.obstacleMask[i] === 1) {
          expect(field.bloom[i]).toBe(0);
          expect(field.silt[i]).toBe(0);
          expect(field.biolum[i]).toBe(0);
        } else {
          expect(field.bloom[i]).toBeGreaterThanOrEqual(0.01);
          expect(field.bloom[i]).toBeLessThanOrEqual(0.95);
          expect(field.silt[i]).toBeGreaterThanOrEqual(0);
          expect(field.silt[i]).toBeLessThanOrEqual(0.95);
          expect(field.biolum[i]).toBeGreaterThanOrEqual(0);
          expect(field.biolum[i]).toBeLessThanOrEqual(0.95);
          expect(field.clarity[i]).toBeGreaterThanOrEqual(0.1);
          expect(field.clarity[i]).toBeLessThanOrEqual(1.0);
        }
      }
    });
  });

  describe('6. GpuLavaSimulation Headless Monotonicity & Thermal Quench', () => {
    it('exhibits monotonic Bingham stiffening on cooling and cools smoothly toward ambient once heatDrive drops', () => {
      const temps = [1423, 1280, 1140, 1020, 973];
      for (let i = 1; i < temps.length; i++) {
        expect(computeBinghamYieldStrength(temps[i])).toBeGreaterThan(
          computeBinghamYieldStrength(temps[i - 1])
        );
      }

      const rockTex = makeDummyTexture();
      const sim = new GpuLavaSimulation({
        renderer: null,
        rockTexture: rockTex,
      });

      // Erupt at peak heatDrive
      for (let i = 0; i < 60; i++) {
        sim.step(0.04, 1.25, 1.0, i * 0.04);
      }
      const hotDiag = sim.getDiagnostics();
      expect(hotDiag.maxSurfaceTempK).toBeGreaterThan(LAVA_SOLIDIFY_TEMP_K);
      expect(hotDiag.maxSurfaceTempK).toBeLessThanOrEqual(LAVA_ERUPTION_TEMP_K + 1e-3);

      // Turn heatDrive to zero and cool for several seconds
      for (let i = 60; i < 360; i++) {
        sim.step(0.05, 0.0, 1.0, i * 0.05);
      }
      const cooledDiag = sim.getDiagnostics();
      expect(cooledDiag.maxSurfaceTempK).toBeLessThan(hotDiag.maxSurfaceTempK);
      expect(cooledDiag.maxSurfaceTempK).toBeGreaterThanOrEqual(LAVA_AMBIENT_TEMP_K);

      sim.dispose();
      rockTex.dispose();
    });
  });

  describe('7. Audited Findings Anchors (Inputs to M1 & M3)', () => {
    it('records DriveSystem.update ignoring decayRate on fear (fixed in future M3 sprint)', () => {
      const drives = new DriveSystem();
      drives.set('fear', 0.8);
      drives.update(5.0);
      // Audited behavior: fear config has accumulationRate = 0, decayRate = 0.25,
      // yet update() applies only accumulationRate, leaving fear unchanged unless satisfy() is called.
      expect(drives.get('fear')).toBeCloseTo(0.8, 6);
      drives.satisfy('fear', 0.3);
      expect(drives.get('fear')).toBeCloseTo(0.5, 6);
    });

    it('enforces toroidal w perception across the 0/100 boundary and rejects distant epochs (upgraded in M1.1)', () => {
      const perception = new PerceptionSystem({ visualRadius: 10.0, latentSensitivity: 0.8 });
      const pos = new Vector3D(0, 0, 0);
      const fwd = new Vector3D(1, 0, 0);
      const targetPos = new Vector3D(2, 0, 0);

      // Toroidally adjacent across period 100 (|1 - 99|_toroidal = 2 -> 2 * 0.8 = 1.6 <= 14.0)
      const acrossSeam = perception.canPerceive(
        pos,
        fwd,
        new LatentState(8, [1.0]),
        targetPos,
        new LatentState(8, [99.0]),
        0
      );
      expect(acrossSeam.perceivable).toBe(true);

      // Opposite epoch (deltaW = 50 -> 50 * 0.8 = 40 > 14.0) remains imperceptible
      const distantEpoch = perception.canPerceive(
        pos,
        fwd,
        new LatentState(8, [1.0]),
        targetPos,
        new LatentState(8, [51.0]),
        0
      );
      expect(distantEpoch.perceivable).toBe(false);
    });

    it('records non-negative oxygen floor and exogenous algaeCoverage metric baseline (addressed in M3.2)', () => {
      const grid = new DiscreteEnvironmentalFieldGrid();
      grid.add(0, 0, 0, 'oxygen', -100.0);
      expect(grid.sample(0, 0, 0, 'oxygen')).toBe(0);

      const engine = new PhaseTransitionEngine();
      const resources = new ResourceSystem();
      const metrics = engine.calculateMetrics([], resources, grid);
      // Empty agent list still yields baseline totalBiomass = 20.0 * 0.2 = 4.0 from default algaeCoverage
      expect(metrics.algaeCoverage).toBe(20.0);
      expect(metrics.totalBiomass).toBeCloseTo(4.0, 6);
    });

    it('enforces bounded [0, 100] timeScale clamping across both SimulationClock constructor and setter (fixed in M1.2)', () => {
      const clock = new SimulationClock(0, 500);
      expect(clock.timeScale).toBe(100);
      const negativeClock = new SimulationClock(-10, -5);
      expect(negativeClock.simulationTime).toBe(0);
      expect(negativeClock.timeScale).toBe(0);
      clock.timeScale = 500;
      expect(clock.timeScale).toBe(100);
      const step = clock.advance(10.0);
      expect(step.simDt).toBeCloseTo(20.0, 6);
    });
  });
});
