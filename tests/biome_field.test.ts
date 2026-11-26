import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import {
  BIOME_DEFINITIONS,
  W_PERIOD,
  computeWPresence,
  createEmptyBiomeSample,
  getSpeciesBiomeCenter,
  normalizeW,
  sampleBiomeAt,
  toroidalDistanceW,
} from '../src/biome/BiomeField4D';
import { BoidSimulation4D } from '../src/simulation/boids4D';
import { BotanicalPlant, PlantLifecycleSimulation } from '../src/simulation/plantLifecycle';
import { createPlantShaderMaterial } from '../src/rendering/plantShaders';
import { createPlantSplatMesh } from '../src/rendering/plantSplats';
import { LandscapeEvolutionSystem } from '../src/landscape/LandscapeEvolutionSystem';
import { LandscapeProjection } from '../src/landscape/LandscapeProjection';

describe('4D Toroidal Biome Field & Habitat Transition System', () => {
  it('wraps w toroidally and maintains exact continuity across w=0 and w=100', () => {
    expect(normalizeW(0)).toBe(0);
    expect(normalizeW(100)).toBe(0);
    expect(normalizeW(-12.5)).toBeCloseTo(87.5, 6);
    expect(toroidalDistanceW(98, 2)).toBeCloseTo(4, 6);
    expect(toroidalDistanceW(0, 50)).toBeCloseTo(50, 6);

    const s0 = sampleBiomeAt(0);
    const s100 = sampleBiomeAt(W_PERIOD);
    const sNeg = sampleBiomeAt(-W_PERIOD);

    expect(s0.primary.id).toBe('sunlit_lagoon');
    expect(s0.secondary).toBeNull();
    expect(s100.primary.id).toBe(s0.primary.id);
    expect(s100.topWaterColor).toEqual(s0.topWaterColor);
    expect(sNeg.deepWaterColor).toEqual(s0.deepWaterColor);
    expect(s100.abyssalGlow).toBeCloseTo(s0.abyssalGlow, 6);
  });

  it('smoothly interpolates distinct optical and ecological signatures between biome anchors', () => {
    const out = createEmptyBiomeSample();
    const lagoon = sampleBiomeAt(0);
    const reef = sampleBiomeAt(25);
    const twilight = sampleBiomeAt(50);
    const abyss = sampleBiomeAt(75);

    expect(lagoon.primary.id).toBe('sunlit_lagoon');
    expect(reef.primary.id).toBe('coral_crest');
    expect(twilight.primary.id).toBe('twilight_canyon');
    expect(abyss.primary.id).toBe('abyssal_trench');

    // Verify clear optical & xenobotanical contrast between sunlit lagoon and abyssal trench
    expect(lagoon.causticStrength).toBeGreaterThan(abyss.causticStrength);
    expect(abyss.abyssalGlow).toBeGreaterThan(lagoon.abyssalGlow);
    expect(abyss.aliennessBias).toBeGreaterThan(lagoon.aliennessBias);

    // Midpoint transition blends smoothly with transitionMix = 0.5 and reuses `out`
    const mid = sampleBiomeAt(12.5, out);
    expect(mid).toBe(out);
    expect(mid.transitionMix).toBeCloseTo(0.5, 5);
    expect(mid.secondary).not.toBeNull();
    expect(mid.causticStrength).toBeCloseTo(
      (lagoon.causticStrength + reef.causticStrength) * 0.5,
      5
    );
    expect(mid.aliennessBias).toBeCloseTo(
      (lagoon.aliennessBias + reef.aliennessBias) * 0.5,
      5
    );
  });

  it('computes toroidal habitat presence bounds across the w seam', () => {
    // At preferredW=5, currentW=99 is only 6 units away toroidally (well within bandwidth=30)
    const nearAcrossSeam = computeWPresence(99, 5, 30, 0.2);
    const farOpposite = computeWPresence(55, 5, 30, 0.2);
    const exactCenter = computeWPresence(5, 5, 30, 0.2);

    expect(exactCenter).toBeCloseTo(1.0, 5);
    expect(nearAcrossSeam).toBeGreaterThan(0.8);
    expect(farOpposite).toBeCloseTo(0.2, 5);
  });

  it('clusters fish species near native biomes and scales firefly bioluminescence by biome multiplier', () => {
    const sim = new BoidSimulation4D(48);
    const tetraCenter = getSpeciesBiomeCenter(2); // Sunlit Shallows (5)
    const rayCenter = getSpeciesBiomeCenter(1);   // Abyssal (76)

    const tetras = sim.boids.filter((b) => b.speciesIndex === 2);
    const rays = sim.boids.filter((b) => b.speciesIndex === 1);

    if (tetras.length > 0) {
      for (const t of tetras) {
        expect(toroidalDistanceW(t.w, tetraCenter)).toBeLessThanOrEqual(30.0);
      }
    }
    if (rays.length > 0) {
      for (const r of rays) {
        expect(toroidalDistanceW(r.w, rayCenter)).toBeLessThanOrEqual(30.0);
      }
    }

    // Hold phases constant with dt=0 and compare mean flashIntensity to decouple firefly count tide
    const meanFlash = () =>
      sim.fireflies.reduce((acc, f) => acc + f.flashIntensity, 0) /
      Math.max(1, sim.fireflies.length);

    sim.biomeFireflyMultiplier = 0.5;
    for (const fb of sim.fireflies) fb.flashPhase = Math.PI * 0.5;
    sim.update(0);
    const lowMean = meanFlash();

    sim.biomeFireflyMultiplier = 2.0;
    for (const fb of sim.fireflies) fb.flashPhase = Math.PI * 0.5;
    sim.update(0);
    const highMean = meanFlash();

    expect(highMean).toBeGreaterThan(lowMean);
  });

  it('modulates plant growth presence smoothly when traversing w across preferred biome windows', () => {
    const sim = new PlantLifecycleSimulation();
    const stemMat = createPlantShaderMaterial({
      baseColor: new THREE.Color('#1a5c3a'),
      midColor: new THREE.Color('#22c55e'),
      tipColor: new THREE.Color('#4ade80'),
      minY: -6.8,
      maxY: -1.5,
    });
    const dummyGeo = new THREE.BoxGeometry(0.1, 1, 0.1);
    const dummyMesh = new THREE.Mesh(dummyGeo, stemMat);

    const plant: BotanicalPlant = {
      id: 'lagoon_kelp',
      commonName: 'Lagoon Kelp',
      scientificName: 'Macrocystis pyrifera',
      morphology: 'procedural_genome',
      origin: new THREE.Vector3(0, -6.5, 0),
      baseScale: new THREE.Vector3(1, 1, 1),
      stage: 'flourishing',
      stageProgress: 0.5,
      overallProgress: 0.5,
      age: 50,
      lifespan: 100,
      speedMultiplier: 1.0,
      growthScale: 1.0,
      wiltAmount: 0,
      chlorosis: 0,
      health: 100,
      sporeEmit: 0.2,
      shedLeavesCount: 0,
      group: new THREE.Group(),
      stemMesh: dummyMesh,
      stemMaterial: stemMat,
      preferredW: 0.0,
      wBandwidth: 32.0,
    };

    sim.registerPlant(plant);

    // At w=0 (biome center), growth scale should reflect full presence (1.0)
    sim.update(0.05, 1.0, undefined, 0.0);
    const atCenterScale = stemMat.uniforms.uGrowthScale.value;

    // At w=50 (opposite side of 4D loop), presence settles to minimum floor (~0.2)
    sim.update(0.05, 1.0, undefined, 50.0);
    const farScale = stemMat.uniforms.uGrowthScale.value;

    expect(atCenterScale).toBeGreaterThan(0.9);
    expect(farScale).toBeLessThan(0.3);

    dummyGeo.dispose();
    stemMat.dispose();
  });

  it('exposes all 4 biome definitions at expected evenly spaced w landmarks', () => {
    expect(BIOME_DEFINITIONS.map((b) => b.wCenter)).toEqual([0, 25, 50, 75]);
  });

  it('keeps flora anchors upright without teleporting or sinking into terrain and binds uRootOrigin', () => {
    const sys = new LandscapeEvolutionSystem(1337);
    const proj = new LandscapeProjection(sys);
    sys.setTime4D(35.0);

    // Relocated plant with id that has a mismatched legacy FLORA_ANCHOR should stay at its own origin (no teleport)
    const origin = new THREE.Vector3(-11.8, -6.6, 0.8);
    const group = new THREE.Group();
    proj.projectFloraAnchors([{ id: 'acropora_amethyst', origin, group }]);

    const surf = sys.resolveSurfaceDisplacement(origin.x, origin.z);
    expect(group.rotation.x).toBe(0);
    expect(group.rotation.y).toBe(0);
    expect(group.rotation.z).toBe(0);
    expect(group.position.x).toBeCloseTo(surf.flowDelta.x, 4);
    expect(group.position.y + origin.y).toBeGreaterThanOrEqual(surf.elevation);

    // Shader materials receive explicit rootOrigin so scaling never pulls plants toward world (0,0,0)
    const stemMat = createPlantShaderMaterial({
      baseColor: new THREE.Color('#166534'),
      midColor: new THREE.Color('#22c55e'),
      tipColor: new THREE.Color('#86efac'),
      minY: origin.y,
      maxY: -1.5,
      rootOrigin: origin,
    });
    const splatBundle = createPlantSplatMesh({
      splats: [
        {
          position: origin.clone(),
          direction: new THREE.Vector3(0, 1, 0),
          normal: new THREE.Vector3(0, 0, 1),
          width: 0.4,
          length: 0.8,
          leafType: 2,
          curl: 0.1,
          phyllotaxisIndex: 0,
          ageOffset: 0,
        },
      ],
      baseColor: new THREE.Color('#166534'),
      midColor: new THREE.Color('#22c55e'),
      tipColor: new THREE.Color('#86efac'),
      minY: origin.y,
      maxY: -1.5,
      rootOrigin: origin,
    });

    expect(stemMat.uniforms.uRootOrigin.value.x).toBeCloseTo(origin.x, 5);
    expect(stemMat.uniforms.uRootOrigin.value.z).toBeCloseTo(origin.z, 5);
    expect(splatBundle.material.uniforms.uRootOrigin.value.x).toBeCloseTo(origin.x, 5);
    expect(splatBundle.material.uniforms.uRootOrigin.value.z).toBeCloseTo(origin.z, 5);

    stemMat.dispose();
    splatBundle.mesh.geometry.dispose();
    splatBundle.material.dispose();
  });
});

