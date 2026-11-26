/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { describe, it, expect } from 'vitest';
import {
  LandscapeEvolutionSystem,
  LandscapeFeatureRegistry,
} from '../src/landscape';
import { VisualValidator } from '../src/landscape/visualValidation';
import { VolumetricEcologyField } from '../src/space/fields/VolumetricEcologyField';
import { BoidSimulation4D } from '../src/simulation/boids4D';
import { sampleBiomeAt } from '../src/biome/BiomeField4D';

describe('4D Geological Formations & Hydrothermal Ecosystem', () => {
  it('registers all geological formations and thermal vents within tank bounds and valid taxonomy', () => {
    const reg = new LandscapeFeatureRegistry(1337);
    const expectedIds = [
      'VOLCANO_CALDERA_01',
      'BASALT_COLUMNS_WEST_01',
      'BRINE_POOL_TRENCH_01',
      'CRYSTAL_RIFT_EAST_01',
      'THERMAL_VENT_BLACK_01',
      'THERMAL_VENT_WHITE_01',
      'ARCH_BENTHIC_01',
      'CAVERN_SHELTER_01',
    ];

    for (const id of expectedIds) {
      expect(reg.has(id)).toBe(true);
      const feat = reg.get(id)!;
      expect(feat.position4D.x).toBeGreaterThanOrEqual(-13.5);
      expect(feat.position4D.x).toBeLessThanOrEqual(13.5);
      expect(feat.position4D.z).toBeGreaterThanOrEqual(-5.8);
      expect(feat.position4D.z).toBeLessThanOrEqual(5.8);
    }

    const validation = reg.relationshipGraph.validateGraph(
      new Set(reg.list().map((f) => f.id))
    );
    expect(validation.isValid).toBe(true);
  });

  it('maintains coherent 4D evolution and passes VisualValidator across all w slices', () => {
    const report = VisualValidator.evaluateEnvironment(4242);
    expect(report.overallStatus).toBe('PASS');
    expect(report.negativeSpacePreserved).toBe(true);
    expect(report.featureDensityAcceptable).toBe(true);

    const evo = new LandscapeEvolutionSystem(1337);
    for (const w of [0, 25, 50, 75, 100]) {
      const vol = evo.projectFeature('VOLCANO_CALDERA_01', w);
      const vent = evo.projectFeature('THERMAL_VENT_BLACK_01', w);
      expect(vol).toBeDefined();
      expect(vent).toBeDefined();
      expect(Number.isFinite(vol!.projectedPosition.y)).toBe(true);
      expect(Number.isFinite(vent!.projectedPosition.y)).toBe(true);
    }
  });

  it('couples active hydrothermal vents into VolumetricEcologyField silt, bioluminescence & blooms without NaNs', () => {
    const baseline = new VolumetricEcologyField();
    const vented = new VolumetricEcologyField();
    const biome = sampleBiomeAt(50);

    for (let i = 0; i < 12; i++) {
      baseline.step({ dt: 0.05, timeW: 50, elapsedTime: i * 0.05, biome });
      vented.step({
        dt: 0.05,
        timeW: 50,
        elapsedTime: i * 0.05,
        biome,
        vents: [
          {
            x: 4.75,
            y: -3.55,
            z: -2.75,
            intensity: 0.9,
            heat: 0.9,
            updraftVy: 1.55,
            plumeRadius: 1.85,
            kind: 'black_smoker',
          },
          {
            x: -5.8,
            y: -4.6,
            z: -4.0,
            intensity: 0.85,
            heat: 0.8,
            updraftVy: 1.15,
            plumeRadius: 1.35,
            kind: 'white_smoker',
          },
        ],
      });
    }

    const baseDiag = baseline.getDiagnostics();
    const ventDiag = vented.getDiagnostics();

    expect(Number.isFinite(ventDiag.meanSilt)).toBe(true);
    expect(Number.isFinite(ventDiag.meanBiolum)).toBe(true);
    expect(Number.isFinite(ventDiag.meanBloom)).toBe(true);
    expect(ventDiag.meanSilt).toBeGreaterThan(baseDiag.meanSilt);
    expect(ventDiag.meanBiolum).toBeGreaterThan(baseDiag.meanBiolum);
  });

  it('supports swim-through arch tunnel clearance while deflecting pillar collisions & vent throats in BoidSimulation4D', () => {
    const sim = new BoidSimulation4D(1, 20, 10, 42);
    sim.setGeologicalFeatures(
      [
        // Left & right arch pillars + lintel around (2.2, -5.45, -0.8)
        { x: 0.98, y: -5.7, z: -0.8, rx: 0.58, ry: 1.05, rz: 0.62, repelStrength: 1.15 },
        { x: 3.42, y: -5.7, z: -0.8, rx: 0.58, ry: 1.05, rz: 0.62, repelStrength: 1.15 },
        { x: 2.2, y: -4.4, z: -0.8, rx: 1.35, ry: 0.45, rz: 0.68, repelStrength: 1.1 },
      ],
      [{ x: 2.2, y: -5.45, z: -0.8, width: 1.45, height: 1.35 }],
      [{ x: -3.5, y: -5.7, z: -2.1, radius: 1.45 }],
      [{ x: 4.75, y: -3.55, z: -2.75, plumeRadius: 1.85, intensity: 0.9 }]
    );

    // Place a meso boid directly in the arch portal entrance heading through (+Z)
    const testBoid = sim.boids.find((b) => b.regime === 'meso_schooling')!;
    testBoid.x = 2.2;
    testBoid.y = -5.65;
    testBoid.z = -1.1;
    testBoid.vx = 0;
    testBoid.vy = 0;
    testBoid.vz = 2.2;

    for (let step = 0; step < 10; step++) {
      sim.update(0.03);
    }

    // Should keep progressing forward through the arch portal without getting trapped or NaN
    expect(Number.isFinite(testBoid.x)).toBe(true);
    expect(Number.isFinite(testBoid.z)).toBe(true);
    expect(testBoid.z).toBeGreaterThan(-1.0);
  });
});
