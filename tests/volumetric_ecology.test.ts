import { describe, expect, it } from 'vitest';
import {
  ErosionCrestSample,
  VolumetricEcologyField,
} from '../src/space/fields/VolumetricEcologyField';
import { DEFAULT_TANK_OBSTACLES } from '../src/simulation/boids4D';
import { Landscape4DField } from '../src/landscape/Landscape4DField';
import { LandscapeEvolutionSystem } from '../src/landscape/LandscapeEvolutionSystem';
import { LandscapeProjection } from '../src/landscape/LandscapeProjection';

describe('VolumetricEcologyField & Bio-Geomorphological Coupling', () => {
  it('precomputes solid obstacle mask from reef rocks and brain corals without NaNs', () => {
    const field = new VolumetricEcologyField(DEFAULT_TANK_OBSTACLES);
    const diag = field.getDiagnostics();

    expect(field.nx).toBe(28);
    expect(field.ny).toBe(14);
    expect(field.nz).toBe(12);
    expect(diag.activeObstacleVoxels).toBeGreaterThan(0);
    expect(Number.isFinite(diag.meanBloom)).toBe(true);
    expect(Number.isFinite(diag.meanSilt)).toBe(true);
    expect(Number.isFinite(diag.meanBiolum)).toBe(true);
  });

  it('prevents blooms and silt from spawning inside solid obstacle voxels', () => {
    const field = new VolumetricEcologyField(DEFAULT_TANK_OBSTACLES);
    const obs = DEFAULT_TANK_OBSTACLES[0];
    field.injectImpulse('bloom', obs.x, obs.y, obs.z, 3.0, 0.8);
    field.injectImpulse('silt', obs.x, obs.y, obs.z, 3.0, 0.8);

    for (let i = 0; i < field.totalVoxels; i++) {
      if (field.obstacleMask[i] === 1) {
        expect(field.bloom[i]).toBe(0);
        expect(field.silt[i]).toBe(0);
        expect(field.biolum[i]).toBe(0);
      }
    }
  });

  it('propagates blooms under light & nutrients and casts vertical optical column shadows', () => {
    const field = new VolumetricEcologyField(DEFAULT_TANK_OBSTACLES);
    const landscapeField = new Landscape4DField(1337);

    // Inject a localized phytoplankton bloom near sunlit upper-center water
    field.injectImpulse('bloom', 0, 3.5, 0, 3.5, 0.65);

    for (let step = 0; step < 30; step++) {
      field.step({
        dt: 0.05,
        timeW: 12.0 + step * 0.05,
        elapsedTime: step * 0.05,
        globalFlow: { x: 0.25, y: 0.0, z: 0.05 },
        lightIntensity: 1.2,
        deskLampEnabled: true,
        schoolCenter: { x: 2, y: 1, z: 0 },
        schoolActivity: 0.4,
        landscapeField,
      });
    }

    const diag = field.getDiagnostics();
    expect(diag.meanBloom).toBeGreaterThan(0.01);
    expect(diag.meanBloom).toBeLessThan(1.0);

    // Column bytes must reflect integrated overhead bloom optical depth (> 0)
    let maxBloomShadowByte = 0;
    for (let c = 0; c < field.totalColumns; c++) {
      const val = field.columnBytes[c * 4];
      if (val > maxBloomShadowByte) maxBloomShadowByte = val;
    }
    expect(maxBloomShadowByte).toBeGreaterThan(15);
  });

  it('resuspends benthic silt under high hydraulic shear and keeps sand erosion bounded within [-0.18, 0.18]', () => {
    const field = new VolumetricEcologyField(DEFAULT_TANK_OBSTACLES);
    const landscapeField = new Landscape4DField(1337);

    for (let step = 0; step < 50; step++) {
      field.step({
        dt: 0.05,
        timeW: 25.0 + step * 0.1,
        elapsedTime: step * 0.05,
        globalFlow: { x: 0.55, y: 0.0, z: 0.25 },
        turbidity: 0.35,
        lightIntensity: 1.0,
        deskLampEnabled: true,
        schoolCenter: { x: -2, y: -4.8, z: 0 },
        schoolActivity: 0.9,
        landscapeField,
      });
    }

    const diag = field.getDiagnostics();
    expect(diag.maxShear).toBeGreaterThan(0.34);
    expect(diag.meanSilt).toBeGreaterThan(0.005);
    expect(diag.erosionRms).toBeGreaterThan(0.0);

    for (let c = 0; c < field.totalColumns; c++) {
      expect(field.erosionHeight[c]).toBeGreaterThanOrEqual(-0.18);
      expect(field.erosionHeight[c]).toBeLessThanOrEqual(0.18);
    }

    // Zero-allocation top erosion crests query returns valid seabed coords
    const crests: ErosionCrestSample[] = Array.from({ length: 6 }, () => ({
      x: 0,
      y: 0,
      z: 0,
      flowX: 0,
      flowZ: 0,
      shear: 0,
    }));
    const count = field.getTopErosionCrests(crests, 0.34);
    expect(count).toBeGreaterThan(0);
    expect(crests[0].shear).toBeGreaterThanOrEqual(0.34);
  });

  it('couples cleanly with LandscapeProjection without breaking baseline state when unattached', () => {
    const evo = new LandscapeEvolutionSystem(1337);
    const proj = new LandscapeProjection(evo);
    const field = new VolumetricEcologyField(DEFAULT_TANK_OBSTACLES);

    proj.attachVolumetricField(field);
    expect(proj.volumetricField).toBe(field);

    const disp = field.getErosionDisplacementAt(0, 0);
    expect(Number.isFinite(disp)).toBe(true);
    expect(disp).toBeGreaterThanOrEqual(-0.18);
    expect(disp).toBeLessThanOrEqual(0.18);
  });

  it('keeps cached column/depth invariants deterministic across identical field instances', () => {
    const a = new VolumetricEcologyField(DEFAULT_TANK_OBSTACLES);
    const b = new VolumetricEcologyField(DEFAULT_TANK_OBSTACLES);
    const landscapeField = new Landscape4DField(881);

    for (let step = 0; step < 12; step++) {
      const input = {
        dt: 0.05,
        timeW: 8.0 + step * 0.05,
        elapsedTime: step * 0.05,
        globalFlow: { x: 0.18, y: 0.01, z: -0.06 },
        lightIntensity: 1.15,
        deskLampEnabled: true,
        schoolCenter: { x: -1.5, y: -3.0, z: 0.8 },
        schoolActivity: 0.55,
        landscapeField,
      };
      a.step(input);
      b.step(input);
    }

    expect(a.revision).toBe(12);
    expect(b.revision).toBe(12);
    expect(a.bloom).toEqual(b.bloom);
    expect(a.silt).toEqual(b.silt);
    expect(a.biolum).toEqual(b.biolum);
    expect(a.clarity).toEqual(b.clarity);
    expect(a.erosionHeight).toEqual(b.erosionHeight);
    expect(a.volumeBytes).toEqual(b.volumeBytes);
    expect(a.columnBytes).toEqual(b.columnBytes);
  });

});
