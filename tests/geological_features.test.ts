/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import * as THREE from 'three';
import { describe, it, expect } from 'vitest';
import {
  LandscapeEvolutionSystem,
  LandscapeFeatureRegistry,
} from '../src/landscape';
import { VisualValidator } from '../src/landscape/visualValidation';
import { VolumetricEcologyField } from '../src/space/fields/VolumetricEcologyField';
import { BoidSimulation4D } from '../src/simulation/boids4D';
import { sampleBiomeAt } from '../src/biome/BiomeField4D';
import { GeologicalFormationManager } from '../src/rendering/geologicalFormations';
import type { BenthicCausticUniforms } from '../src/rendering/sandTexture';

describe('4D Geological Formations & Hydrothermal Ecosystem', () => {
  it('registers all geological formations, evolving features, monuments, and thermal vents within tank bounds and valid taxonomy', () => {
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
      'TRAVERTINE_TERRACE_01',
      'SEA_STACK_PINNACLE_01',
      'KARST_HOODOO_01',
      'OBSIDIAN_FISSURE_01',
      'METHANE_HYDRATE_SPIRE_01',
      'MONUMENT_TEMPLE_RUINS_01',
      'MONUMENT_MOAI_STATUE_01',
      'MONUMENT_SHIPWRECK_01',
      'MONUMENT_PAGODA_SHRINE_01',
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
      const temple = evo.projectFeature('MONUMENT_TEMPLE_RUINS_01', w);
      const ship = evo.projectFeature('MONUMENT_SHIPWRECK_01', w);
      expect(vol).toBeDefined();
      expect(vent).toBeDefined();
      expect(temple).toBeDefined();
      expect(ship).toBeDefined();
      expect(Number.isFinite(vol!.projectedPosition.y)).toBe(true);
      expect(Number.isFinite(vent!.projectedPosition.y)).toBe(true);
      expect(Number.isFinite(temple!.projectedPosition.y)).toBe(true);
      expect(Number.isFinite(ship!.projectedPosition.y)).toBe(true);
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
        // Zeroed-radius submerged monument hull should safely be ignored without NaN
        { x: 0.8, y: -5.4, z: 3.4, rx: 0, ry: 0, rz: 0, repelStrength: 1.2 },
      ],
      [
        { x: 2.2, y: -5.45, z: -0.8, width: 1.45, height: 1.35 },
        { x: 1.85, y: -5.55, z: 4.55, width: 1.35, height: 1.25 },
      ],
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

  it('slowly arises and subsides evolving geology & sunken monuments seamlessly across cyclical Tau (0..100)', () => {
    const scene = new THREE.Scene();
    const dummyTex = new THREE.DataTexture(new Uint8Array([128, 128, 128, 255]), 1, 1);
    dummyTex.needsUpdate = true;
    const uniforms: BenthicCausticUniforms = {
      uTime: { value: 0 },
      uCausticStrength: { value: 0.8 },
      uTurbidity: { value: 0.1 },
      uClarity: { value: 1.0 },
      uDetritus: { value: 0.0 },
      uBiomeSandTint: { value: new THREE.Color(1, 1, 1) },
      uBiomeCausticTint: { value: new THREE.Color(0.4, 0.8, 1.0) },
      uBiomeRockTint: { value: new THREE.Color(1, 1, 1) },
      uColumnFieldTex: { value: dummyTex },
      uTankBoundsXZ: { value: new THREE.Vector4(-14, -6, 1 / 28, 1 / 12) },
    };
    const manager = new GeologicalFormationManager(scene, dummyTex, dummyTex, uniforms);
    const evo = new LandscapeEvolutionSystem(1337);

    // Helper to sample states at any Tau w
    const sampleAt = (w: number) => {
      const biome = sampleBiomeAt(w);
      manager.update(1.0, w, biome, 0.2, evo);
      return manager.getFormationStates();
    };

    // 1. Different features should emerge & subside across the cycle
    const at4 = sampleAt(4);    // Travertine peaks, sunken shipwreck/pagoda buried
    const travEmergedY = manager.getSurfaceElevationOverride(-6.5, 4.5, -6.8);
    expect(travEmergedY).toBeGreaterThan(-6.8);

    const at18 = sampleAt(18);  // Temple Ruins & Sea Stack peak
    const at40 = sampleAt(40);  // Moai Statue peaks
    const at54 = sampleAt(54);  // Obsidian peaks, Travertine submerged
    const travBuriedY = manager.getSurfaceElevationOverride(-6.5, 4.5, -6.8);
    expect(travBuriedY).toBe(-6.8);
    expect(at54.find((s) => s.id === 'OBSIDIAN_FISSURE_01')!.visible).toBe(true);

    const at62 = sampleAt(62);  // Shipwreck peaks
    const at86 = sampleAt(86);  // Pagoda Shrine & Methane Spire peak

    const findState = (list: ReturnType<typeof manager.getFormationStates>, id: string) =>
      list.find((s) => s.id === id)!;

    expect(findState(at4, 'TRAVERTINE_TERRACE_01').visible).toBe(true);
    expect(findState(at4, 'MONUMENT_SHIPWRECK_01').visible).toBe(false);

    expect(findState(at18, 'MONUMENT_TEMPLE_RUINS_01').visible).toBe(true);
    expect(findState(at18, 'MONUMENT_TEMPLE_RUINS_01').presence).toBeCloseTo(1.0, 2);
    expect(findState(at18, 'MONUMENT_PAGODA_SHRINE_01').visible).toBe(false);

    expect(findState(at40, 'MONUMENT_MOAI_STATUE_01').visible).toBe(true);
    expect(findState(at40, 'MONUMENT_MOAI_STATUE_01').presence).toBeCloseTo(1.0, 2);

    expect(findState(at62, 'MONUMENT_SHIPWRECK_01').visible).toBe(true);
    expect(findState(at62, 'MONUMENT_SHIPWRECK_01').presence).toBeCloseTo(1.0, 2);
    expect(findState(at62, 'MONUMENT_TEMPLE_RUINS_01').visible).toBe(false);

    expect(findState(at86, 'MONUMENT_PAGODA_SHRINE_01').visible).toBe(true);
    expect(findState(at86, 'METHANE_HYDRATE_SPIRE_01').visible).toBe(true);

    // 2. Submerged monuments must zero out their obstacle hulls so fish swim freely
    sampleAt(62); // Temple is buried at w=62
    const hullsAt62 = manager.getObstacleHulls();
    expect(hullsAt62[14].rx).toBe(0);
    expect(hullsAt62[15].rx).toBe(0);
    expect(hullsAt62[16].rx).toBe(0);
    expect(manager.getArchPortals()[1].width).toBe(0);

    // Emerged temple at w=18 exposes both column hulls and swim-through portal
    sampleAt(18);
    const hullsAt18 = manager.getObstacleHulls();
    expect(hullsAt18[14].rx).toBeGreaterThan(0.3);
    expect(hullsAt18[15].rx).toBeGreaterThan(0.3);
    expect(manager.getArchPortals()[1].width).toBeGreaterThan(1.0);

    // 3. Cyclical wraparound continuity: w=99.99 and w=0.01 must match smoothly
    const at9999 = sampleAt(99.99);
    const at001 = sampleAt(0.01);
    for (let i = 0; i < at9999.length; i++) {
      expect(Math.abs(at9999[i].presence - at001[i].presence)).toBeLessThan(0.01);
      expect(Math.abs(at9999[i].worldY - at001[i].worldY)).toBeLessThan(0.05);
      expect(Number.isFinite(at001[i].worldY)).toBe(true);
    }

    // 4. Persistent hulls are strictly smaller subset than dynamic obstacle hulls
    expect(manager.getPersistentObstacleHulls().length).toBeLessThan(manager.getObstacleHulls().length);

    // 5. Clean GPU resource disposal
    manager.dispose();
    dummyTex.dispose();
  });
});

