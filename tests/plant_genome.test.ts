import { describe, it, expect, vi } from 'vitest';
import * as THREE from 'three';
import {
  ALL_GENOME_LINEAGES,
  generatePlantGenome,
  mutateGenome,
  buildGeometryFromGenome,
} from '../src/rendering/plantGenome';
import { createPlantSplatMesh } from '../src/rendering/plantSplats';
import { createPlantShaderMaterial } from '../src/rendering/plantShaders';
import {
  createHoldfastGeometry,
  createGiantKelpGeometry,
  createAmazonSwordGeometry,
} from '../src/rendering/plantMorphology';
import { PlantLifecycleSimulation } from '../src/simulation/plantLifecycle';

describe('Procedural Botanical Genome & Spore Colonization System', () => {
  it('generates deterministic, bounded genomes for identical seeds', () => {
    const g1 = generatePlantGenome(424242, { lineage: 'helical_spire', aliennessBias: 0.85 });
    const g2 = generatePlantGenome(424242, { lineage: 'helical_spire', aliennessBias: 0.85 });

    expect(g1).toEqual(g2);
    expect(g1.lineage).toBe('helical_spire');
    expect(g1.generation).toBe(1);
    expect(g1.bioluminescence).toBeGreaterThanOrEqual(0);
    expect(g1.bioluminescence).toBeLessThanOrEqual(1);
    expect(g1.iridescence).toBeGreaterThanOrEqual(0);
    expect(g1.iridescence).toBeLessThanOrEqual(1);
    expect(g1.commonName.length).toBeGreaterThan(3);
    expect(g1.scientificName).toContain(' ');
  });

  it('mutates parent genomes into higher-generation descendants within safe morphogenetic bounds', () => {
    const parent = generatePlantGenome(101010, { lineage: 'lace_rosette', aliennessBias: 0.2 });
    const child = mutateGenome(parent, 202020);
    const grandchild = mutateGenome(child, 303030);

    expect(child.generation).toBe(2);
    expect(grandchild.generation).toBe(3);
    expect(child.seed).toBe(202020);
    expect(child.height).toBeGreaterThanOrEqual(1.9);
    expect(child.height).toBeLessThanOrEqual(7.2);
    expect(child.bioluminescence).toBeGreaterThanOrEqual(0.05);
    expect(child.bioluminescence).toBeLessThanOrEqual(1.0);
  });

  it('synthesizes valid, finite, 60-FPS-bounded stem geometry and splats across all 7 lineages', () => {
    const origin = new THREE.Vector3(0, -6.5, 0);

    for (let i = 0; i < ALL_GENOME_LINEAGES.length; i++) {
      const lineage = ALL_GENOME_LINEAGES[i];
      const genome = generatePlantGenome(9001 + i * 1337, { lineage, aliennessBias: 0.65 });
      const result = buildGeometryFromGenome(origin, genome);

      const pos = result.stemGeometry.getAttribute('position');
      const norm = result.stemGeometry.getAttribute('normal');
      const uv = result.stemGeometry.getAttribute('uv');

      expect(pos).toBeDefined();
      expect(norm).toBeDefined();
      expect(uv).toBeDefined();
      expect(pos.count).toBeGreaterThan(40);
      // Keep per-plant vertex footprint lean for steady 60 FPS with 14+ plants
      expect(pos.count).toBeLessThan(9000);

      for (let v = 0; v < pos.count; v++) {
        expect(Number.isFinite(pos.getX(v))).toBe(true);
        expect(Number.isFinite(pos.getY(v))).toBe(true);
        expect(Number.isFinite(pos.getZ(v))).toBe(true);
        const nx = norm.getX(v);
        const ny = norm.getY(v);
        const nz = norm.getZ(v);
        expect(Number.isFinite(nx) && Number.isFinite(ny) && Number.isFinite(nz)).toBe(true);
        expect(Math.hypot(nx, ny, nz)).toBeCloseTo(1.0, 2);
      }

      expect(result.splats.length).toBeGreaterThan(3);
      for (const s of result.splats) {
        expect(s.leafType).toBeGreaterThanOrEqual(0);
        expect(s.leafType).toBeLessThanOrEqual(7);
        expect(s.width).toBeGreaterThan(0);
        expect(s.length).toBeGreaterThan(0);
      }

      // Verify splat & stem shader creation succeeds cleanly with genome DNA uniforms
      const splatMesh = createPlantSplatMesh({
        splats: result.splats,
        baseColor: new THREE.Color(genome.baseColor),
        midColor: new THREE.Color(genome.midColor),
        tipColor: new THREE.Color(genome.tipColor),
        bioluminescence: genome.bioluminescence,
        iridescence: genome.iridescence,
        fenestration: genome.fenestration,
        serration: genome.serration,
        veinGlow: genome.veinGlow,
        pulseSpeed: genome.pulseSpeed,
      });
      expect(splatMesh.material.uniforms.uBioluminescence.value).toBeCloseTo(genome.bioluminescence, 5);
      expect(splatMesh.material.uniforms.uIridescence.value).toBeCloseTo(genome.iridescence, 5);

      result.stemGeometry.dispose();
      splatMesh.mesh.geometry.dispose();
      splatMesh.material.dispose();
    }
  });

  it('triggers benthic spore propagule colonization and routes cultivate/mutate actions', () => {
    const sim = new PlantLifecycleSimulation();
    const genome = generatePlantGenome(777, { lineage: 'gorgonian_fan', aliennessBias: 0.4 });
    const stemMat = createPlantShaderMaterial({
      baseColor: new THREE.Color(genome.baseColor),
      midColor: new THREE.Color(genome.midColor),
      tipColor: new THREE.Color(genome.tipColor),
      minY: -6.8,
      maxY: -1.5,
    });
    const splatBundle = createPlantSplatMesh({
      splats: [],
      baseColor: new THREE.Color(genome.baseColor),
      midColor: new THREE.Color(genome.midColor),
      tipColor: new THREE.Color(genome.tipColor),
    });

    const parentPlant = {
      id: 'parent_fan',
      commonName: genome.commonName,
      scientificName: genome.scientificName,
      morphology: 'procedural_genome' as const,
      origin: new THREE.Vector3(0, -6.5, 0),
      baseScale: new THREE.Vector3(1, 1, 1),
      genome,
      generation: 1,
      stage: 'flourishing' as const,
      stageProgress: 0.5,
      overallProgress: 0.55,
      age: 55,
      lifespan: 100,
      speedMultiplier: 1.0,
      growthScale: 1.0,
      wiltAmount: 0,
      chlorosis: 0,
      health: 100,
      sporeEmit: 0.8,
      shedLeavesCount: 0,
      group: new THREE.Group(),
      stemMesh: new THREE.Mesh(),
      stemMaterial: stemMat,
      splatMesh: splatBundle.mesh,
      splatMaterial: splatBundle.material,
    };

    sim.registerPlant(parentPlant);

    const colonizeSpy = vi.fn();
    sim.onSporeColonize = colonizeSpy;

    // Advance past initial 6s colonization cooldown first
    for (let step = 0; step < 35; step++) {
      sim.update(0.2, 1.0, { x: 0.05, y: 0, z: 0 });
    }

    // Now inject a settling propagule at an open valid spot and step simulation
    sim.sporeParticles.push({
      x: 3.5,
      y: -6.34,
      z: 1.2,
      vx: 0,
      vy: -0.4,
      vz: 0,
      size: 0.2,
      color: new THREE.Color(0x38f8ff),
      life: 1.0,
      maxLife: 8.0,
      isPropagule: true,
      parentId: 'parent_fan',
    });

    sim.update(0.2, 1.0, { x: 0.05, y: 0, z: 0 });

    expect(colonizeSpy).toHaveBeenCalled();
    expect(sim.totalColonizations).toBeGreaterThanOrEqual(1);

    const cultivateSpy = vi.fn(() => parentPlant);
    const mutateSpy = vi.fn(() => parentPlant);
    sim.onCultivateNovel = cultivateSpy;
    sim.onMutatePlant = mutateSpy;

    sim.cultivateNovelSpecimen({ aliennessBias: 0.9 });
    sim.mutatePlant('parent_fan');

    expect(cultivateSpy).toHaveBeenCalledWith({ aliennessBias: 0.9 });
    expect(mutateSpy).toHaveBeenCalledWith('parent_fan');

    stemMat.dispose();
    splatBundle.material.dispose();
  });

  it('preserves proportional 3D aspect ratio in stem and splat shaders during small/sprout growth stages', () => {
    const stemMat = createPlantShaderMaterial({
      baseColor: new THREE.Color(0x104020),
      midColor: new THREE.Color(0x208040),
      tipColor: new THREE.Color(0x80ffaa),
      minY: -6.5,
      maxY: -1.5,
    });
    const splatBundle = createPlantSplatMesh({
      splats: [
        {
          position: new THREE.Vector3(0, -5.0, 0),
          direction: new THREE.Vector3(0.3, 0.9, 0.2).normalize(),
          normal: new THREE.Vector3(0, 0.4, 0.9).normalize(),
          width: 0.8,
          length: 1.2,
          leafType: 2,
          curl: 0.25,
          phyllotaxisIndex: 1,
          ageOffset: 0.2,
        },
      ],
      baseColor: new THREE.Color(0x104020),
      midColor: new THREE.Color(0x208040),
      tipColor: new THREE.Color(0x80ffaa),
      minY: -6.5,
      maxY: -1.5,
    });

    // Ensure neither vertex shader uses the old 0.55 minimum XZ spread floor that flattened small sprouts
    expect(stemMat.vertexShader).not.toContain('mix(0.55, 1.0, uGrowthScale)');
    expect(splatBundle.material.vertexShader).not.toContain('mix(0.55, 1.0, uGrowthScale)');

    // Ensure both shaders scale X/Z proportionally with scaleY and transform normals by inverse scale
    expect(stemMat.vertexShader).toContain('normal.y / effectiveScaleY');
    expect(splatBundle.material.vertexShader).toContain('aNormal.y / scaleY');
    expect(stemMat.vertexShader).toContain('isSubsurface');

    stemMat.dispose();
    splatBundle.mesh.geometry.dispose();
    splatBundle.material.dispose();
  });

  it('embeds holdfasts, kelp stipes, sword crowns, and genome roots below origin.y to prevent slope hovering', () => {
    const origin = new THREE.Vector3(1.5, -6.5, 2.0);
    const getMinY = (geo: THREE.BufferGeometry): number => {
      const pos = geo.getAttribute('position');
      let minY = Infinity;
      for (let i = 0; i < pos.count; i++) {
        const y = pos.getY(i);
        if (y < minY) minY = y;
      }
      return minY;
    };

    const holdfast = createHoldfastGeometry(origin, 0.24);
    expect(getMinY(holdfast)).toBeLessThan(origin.y - 0.15);
    holdfast.dispose();

    const kelp = createGiantKelpGeometry(origin, 4, 5.0);
    expect(getMinY(kelp.stemGeometry)).toBeLessThan(origin.y - 0.15);
    kelp.stemGeometry.dispose();

    const sword = createAmazonSwordGeometry(origin, 8, 4.0);
    expect(getMinY(sword.stemGeometry)).toBeLessThan(origin.y - 0.15);
    sword.stemGeometry.dispose();

    for (let i = 0; i < ALL_GENOME_LINEAGES.length; i++) {
      const genome = generatePlantGenome(1200 + i * 77, { lineage: ALL_GENOME_LINEAGES[i] });
      const res = buildGeometryFromGenome(origin, genome);
      expect(getMinY(res.stemGeometry)).toBeLessThan(origin.y - 0.12);
      res.stemGeometry.dispose();
    }
  });
});
