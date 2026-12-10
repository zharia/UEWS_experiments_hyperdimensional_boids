import { describe, expect, it } from 'vitest';
import {
  InternalWaveField,
  createEmptyInternalWaveSample,
} from '../src/space/fields/InternalWaveField';
import { BoidSimulation4D, DEFAULT_TANK_OBSTACLES } from '../src/simulation/boids4D';
import { VolumetricEcologyField } from '../src/space/fields/VolumetricEcologyField';
import { DiscreteEnvironmentalFieldGrid } from '../src/space/fields/EnvironmentalField';
import { createWaterSurfaceShaderMaterial } from '../src/rendering/waterSurfaceShader';

describe('Garwood, Musgrave & Lucas (2020) — Life in Internal Waves', () => {
  describe('1. Mode-1 Internal Wave Kinematics (Box 1 Eqs. 1–5)', () => {
    it('satisfies divergence-free 2D continuity du/dx + dw/dy ≈ 0 across linear, weakly nonlinear, and soliton modes', () => {
      const modes = ['linear', 'weakly_nonlinear', 'soliton'] as const;
      const eps = 1e-3;
      const sampleA = createEmptyInternalWaveSample();
      const sampleB = createEmptyInternalWaveSample();

      for (const mode of modes) {
        const iw = new InternalWaveField({
          mode,
          nonlinearity: mode === 'linear' ? 0.0 : 0.85,
          propagationAngleRad: 0.0,
          amplitude: 1.4,
          wavelength: 14.0,
          waveSpeed: 0.6,
        });

        const testPoints = [
          [1.8, 3.2],
          [-2.5, 0.4],
          [4.1, -2.9],
        ];
        for (const [x, y] of testPoints) {
          iw.evaluateAt(x + eps, y, 0, 2.5, sampleA);
          iw.evaluateAt(x - eps, y, 0, 2.5, sampleB);
          const duDx = (sampleA.uProp - sampleB.uProp) / (2 * eps);

          iw.evaluateAt(x, y + eps, 0, 2.5, sampleA);
          iw.evaluateAt(x, y - eps, 0, 2.5, sampleB);
          const dwDy = (sampleA.vy - sampleB.vy) / (2 * eps);

          expect(Math.abs(duDx + dwDy)).toBeLessThan(1e-3);
        }
      }
    });

    it('reuses a prepared horizontal wave sample without changing vertical samples', () => {
      for (const mode of ['linear', 'weakly_nonlinear', 'soliton'] as const) {
        const iw = new InternalWaveField({
          mode,
          nonlinearity: 0.83,
          amplitude: 1.42,
          wavelength: 13.7,
          waveSpeed: 0.61,
          propagationAngleRad: -0.27,
        });
        const prepared = {
          phase: 0,
          etaNorm: 0,
          dEtaDxNorm: 0,
          d2EtaDx2Norm: 0,
          troughConcentration: 0.5,
        };
        const full = createEmptyInternalWaveSample();
        const reused = createEmptyInternalWaveSample();
        const x = -7.35;
        const z = 2.15;
        const time = 8.4;
        iw.prepareHorizontal(x, z, time, prepared);

        for (const y of [-6.1, -3.2, 0.0, 2.8, 6.1]) {
          iw.evaluateAt(x, y, z, time, full, false);
          iw.evaluateAt(x, y, z, time, reused, false, prepared);
          expect(reused.etaUp).toBeCloseTo(full.etaUp, 12);
          expect(reused.uProp).toBeCloseTo(full.uProp, 12);
          expect(reused.vx).toBeCloseTo(full.vx, 12);
          expect(reused.vy).toBeCloseTo(full.vy, 12);
          expect(reused.vz).toBeCloseTo(full.vz, 12);
          expect(reused.isopycnalEquilibriumY).toBeCloseTo(full.isopycnalEquilibriumY, 12);
          expect(reused.nutrients).toBeCloseTo(full.nutrients, 12);
          expect(reused.troughConcentration).toBeCloseTo(full.troughConcentration, 12);
        }
      }
    });

    it('reuses prepared vertical eigenfunctions without changing wave samples', () => {
      for (const mode of ['linear', 'weakly_nonlinear', 'soliton'] as const) {
        const iw = new InternalWaveField({
          mode,
          nonlinearity: 0.67,
          amplitude: 1.31,
          wavelength: 15.2,
          waveSpeed: 0.58,
        });
        const horizontal = {
          phase: 0,
          etaNorm: 0,
          dEtaDxNorm: 0,
          d2EtaDx2Norm: 0,
          troughConcentration: 0.5,
        };
        const vertical = { phi: 0, dPhiDy: 0 };
        const ordinary = createEmptyInternalWaveSample();
        const prepared = createEmptyInternalWaveSample();
        const x = 3.4;
        const z = -4.7;
        const time = 12.25;
        iw.prepareHorizontal(x, z, time, horizontal);

        for (const y of [-6.35, -6.2, -4.1, -1.0, 0.0, 2.6, 5.9, 6.2]) {
          iw.prepareVertical(y, vertical);
          iw.evaluateAt(x, y, z, time, ordinary, false, horizontal);
          iw.evaluateAt(x, y, z, time, prepared, false, horizontal, vertical);
          expect(prepared.etaUp).toBeCloseTo(ordinary.etaUp, 13);
          expect(prepared.uProp).toBeCloseTo(ordinary.uProp, 13);
          expect(prepared.vx).toBeCloseTo(ordinary.vx, 13);
          expect(prepared.vy).toBeCloseTo(ordinary.vy, 13);
          expect(prepared.vz).toBeCloseTo(ordinary.vz, 13);
          expect(prepared.isopycnalEquilibriumY).toBeCloseTo(ordinary.isopycnalEquilibriumY, 13);
          expect(prepared.nutrients).toBeCloseTo(ordinary.nutrients, 13);
        }
      }
    });

    it('keeps transport kinematics identical when thermodynamic diagnostics are skipped', () => {
      for (const mode of ['linear', 'weakly_nonlinear', 'soliton'] as const) {
        const iw = new InternalWaveField({
          mode,
          nonlinearity: 0.72,
          amplitude: 1.35,
          wavelength: 14.0,
          waveSpeed: 0.55,
          propagationAngleRad: 0.31,
        });
        const full = createEmptyInternalWaveSample();
        const lean = createEmptyInternalWaveSample();
        for (const [x, y, z, time] of [[-8.2, -5.1, 2.4, 3.7], [0, 0, 0, 0], [11.4, 4.8, -3.2, 19.1]]) {
          iw.evaluateAt(x, y, z, time, full);
          iw.evaluateAt(x, y, z, time, lean, false);
          expect(lean.etaUp).toBeCloseTo(full.etaUp, 12);
          expect(lean.uProp).toBeCloseTo(full.uProp, 12);
          expect(lean.vx).toBeCloseTo(full.vx, 12);
          expect(lean.vy).toBeCloseTo(full.vy, 12);
          expect(lean.vz).toBeCloseTo(full.vz, 12);
          expect(lean.isopycnalEquilibriumY).toBeCloseTo(full.isopycnalEquilibriumY, 12);
          expect(lean.nutrients).toBeCloseTo(full.nutrients, 12);
          expect(lean.irradiance).toBe(0);
          expect(lean.temperature).toBe(0);
          expect(lean.temperatureAnomaly).toBe(0);
          expect(lean.oxygen).toBe(0);
        }
      }
    });

    it('reproduces depression wave troughs, Box 2 stationary irradiance vs along-isopycnal temperature, and Ewing (1950) surface slicks', () => {
      const iw = new InternalWaveField({
        mode: 'weakly_nonlinear',
        nonlinearity: 1.0,
        propagationAngleRad: 0.0,
        amplitude: 1.5,
        wavelength: 14.0,
        waveSpeed: 0.55,
      });

      // At phase = 0 (x = 0, t = 0): weakly nonlinear depression trough (etaUp < 0, max downward excursion)
      const troughUpper = iw.evaluateAt(0, 2.0, 0, 0);
      const crestUpper = iw.evaluateAt(7.0, 2.0, 0, 0); // phase = pi (cos(pi/2)=0)

      expect(troughUpper.etaUp).toBeLessThan(-0.5);
      expect(Math.abs(crestUpper.etaUp)).toBeLessThan(1e-6);

      // Box 1 Eq. 2: above mid-depth in depression trough, horizontal velocity is forward (+X)
      expect(troughUpper.uProp).toBeGreaterThan(0.05);

      // Above mid-depth vs below mid-depth horizontal flow reverses (Mode-1 vertical shear)
      const troughLower = iw.evaluateAt(0, -2.0, 0, 0);
      expect(troughLower.uProp).toBeLessThan(-0.05);

      // Box 2 Eq. 6 & 7: Stationary solar irradiance at fixed depth is identical at trough and crest,
      // while downward depression brings warmer surface water down (positive temperature anomaly)
      expect(troughUpper.irradiance).toBeCloseTo(crestUpper.irradiance, 6);
      expect(troughUpper.temperatureAnomaly).toBeGreaterThan(0.1);
      expect(crestUpper.temperatureAnomaly).toBeCloseTo(0, 5);

      // Ewing (1950a,b): Surface slick concentration peaks above trough (x=0) vs crest (x=7)
      expect(iw.sampleSurfaceSlickFactor(0, 0, 0)).toBeGreaterThan(0.95);
      expect(iw.sampleSurfaceSlickFactor(7.0, 0, 0)).toBeLessThan(0.05);
    });
  });

  describe('2. Plankton Guild Bifurcation (Passive vs Depth-Keeping) & Higher-Trophic Coupling', () => {
    it('keeps depth-keeping plankton locked near targetDepthY while passive plankton oscillate across irradiance gradients', () => {
      const sim = new BoidSimulation4D(4, 24, 60);
      sim.internalWaveField.mode = 'weakly_nonlinear';
      sim.internalWaveField.nonlinearity = 0.85;
      sim.internalWaveField.amplitude = 1.8;
      sim.internalWaveField.waveSpeed = 0.75;

      // Place one passive and one depth-keeping firefly in mid-upper water ahead of trough
      const dk = sim.fireflies.find((f) => f.planktonGuild === 'depth_keeping')!;
      const pas = sim.fireflies.find((f) => f.planktonGuild === 'passive')!;
      expect(dk).toBeDefined();
      expect(pas).toBeDefined();

      dk.x = -2.0;
      dk.y = 2.0;
      dk.z = 0;
      dk.vx = 0;
      dk.vy = 0;
      dk.vz = 0;
      dk.targetDepthY = 2.0;

      pas.x = -2.0;
      pas.y = 2.0;
      pas.z = 0;
      pas.vx = 0;
      pas.vy = 0;
      pas.vz = 0;
      pas.targetDepthY = 2.0;

      let dkMaxDrift = 0;
      let pasMaxDrift = 0;
      let dkIrrMin = 1, dkIrrMax = 0;
      let pasIrrMin = 1, pasIrrMax = 0;

      for (let step = 0; step < 120; step++) {
        sim.update(0.05);
        dkMaxDrift = Math.max(dkMaxDrift, Math.abs(dk.y - 2.0));
        pasMaxDrift = Math.max(pasMaxDrift, Math.abs(pas.y - 2.0));

        if (dk.exposedIrradiance !== undefined) {
          dkIrrMin = Math.min(dkIrrMin, dk.exposedIrradiance);
          dkIrrMax = Math.max(dkIrrMax, dk.exposedIrradiance);
        }
        if (pas.exposedIrradiance !== undefined) {
          pasIrrMin = Math.min(pasIrrMin, pas.exposedIrradiance);
          pasIrrMax = Math.max(pasIrrMax, pas.exposedIrradiance);
        }
      }

      // Depth-keepers stay much closer to targetDepthY (smaller irradiance variance) than passive drifters
      expect(dkMaxDrift).toBeLessThan(pasMaxDrift);
      expect(dkIrrMax - dkIrrMin).toBeLessThan(pasIrrMax - pasIrrMin);
      expect(Number.isFinite(dk.exposedTempDelta)).toBe(true);
      expect(Number.isFinite(dk.stokesDriftAccumX)).toBe(true);
      // In a depression wave above mid-depth, cumulative forward transport along wave propagation > 0
      expect(dk.stokesDriftAccumX!).toBeGreaterThan(0);
    });

    it('populates trough foraging bias and stable finite state across fish boids', () => {
      const sim = new BoidSimulation4D(2, 20, 30);
      for (let i = 0; i < 40; i++) {
        sim.update(0.05);
      }

      for (const b of sim.boids) {
        expect(Number.isFinite(b.x) && Number.isFinite(b.y) && Number.isFinite(b.z)).toBe(true);
        expect(b.internalWaveTroughBias).toBeGreaterThanOrEqual(0);
        expect(b.internalWaveTroughBias).toBeLessThanOrEqual(1);
      }
    });
  });

  describe('3. Volumetric, Environmental Grid & Water Surface Slick Integration', () => {
    it('steps VolumetricEcologyField & DiscreteEnvironmentalFieldGrid smoothly under solitary and nonlinear internal waves', () => {
      const vol = new VolumetricEcologyField(DEFAULT_TANK_OBSTACLES);
      const iw = new InternalWaveField({ mode: 'soliton', amplitude: 1.5, waveSpeed: 0.7 });
      const envGrid = new DiscreteEnvironmentalFieldGrid();

      for (let step = 0; step < 25; step++) {
        const elapsed = step * 0.05;
        vol.step({
          dt: 0.05,
          timeW: 10.0 + elapsed,
          elapsedTime: elapsed,
          internalWaveField: iw,
        });
        envGrid.update(0.05, elapsed);
      }

      const diag = vol.getDiagnostics();
      expect(Number.isFinite(diag.meanBloom)).toBe(true);
      expect(Number.isFinite(diag.meanSilt)).toBe(true);
      expect(Number.isFinite(diag.meanBiolum)).toBe(true);
      expect(diag.maxShear).toBeGreaterThan(0);

      const sampleCurrent = envGrid.sampleCurrent(0, 2.5, 0);
      expect(Number.isFinite(sampleCurrent.x)).toBe(true);
      expect(Number.isFinite(envGrid.sample(0, 2.5, 0, 'temperature'))).toBe(true);
    });

    it('exposes Ewing surface slick uniforms on waterSurfaceShaderMaterial', () => {
      const mat = createWaterSurfaceShaderMaterial();
      expect(mat.uniforms.uInternalWavePhase).toBeDefined();
      expect(mat.uniforms.uInternalWaveKVec).toBeDefined();
      expect(mat.uniforms.uInternalWaveNonlinearity).toBeDefined();
      expect(mat.uniforms.uInternalWaveSlickStrength).toBeDefined();
      mat.dispose();
    });
  });
});
