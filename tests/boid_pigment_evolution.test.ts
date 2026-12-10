import { describe, expect, it } from 'vitest';
import { BoidMorphologyManager } from '../src/morphology/BoidMorphologyManager';
import { createFishShaderMaterial } from '../src/rendering/fishShaders';
import type { Boid4D } from '../src/types';

function makeBoid(id: string, speciesIndex: number): Boid4D {
  return {
    id, x: 0, y: 0, z: 0, w: 40,
    vx: 1.2, vy: 0.1, vz: 0.2, vw: 0,
    speed: 1.22, scale: 1, speciesIndex,
    regime: 'meso_schooling', swimPhase: 0, temporalAlpha: 1,
    bioluminescence: 0.5, mass: 1,
  };
}

describe('living boid pigment and skin-pattern evolution', () => {
  it('changes individual pigment, pattern frequency and iridescence over simulation time', () => {
    const manager = new BoidMorphologyManager(4, 5005);
    const boids = [makeBoid('pigment_a', 2), makeBoid('pigment_b', 2)];
    manager.update(boids, 1 / 60, { x: 0.1, y: 0, z: 0 }, 0.1);

    const initialA = { ...manager.getSignature('pigment_a', 2) };
    const initialExpressed = Array.from(manager.attrEidonomy.slice(0, 4));

    for (let i = 0; i < 900; i++) {
      manager.update(boids, 1 / 60, { x: 0.1, y: 0, z: 0 }, 0.8);
    }

    const evolvedA = manager.getSignature('pigment_a', 2);
    const evolvedB = manager.getSignature('pigment_b', 2);
    const expressedA = Array.from(manager.attrEidonomy.slice(0, 4));
    // Genotype remains immutable; acclimation is expressed only in GPU phenotype data.
    expect(evolvedA.colorVariant).toBe(initialA.colorVariant);
    expect(evolvedA.turingFrequency).toBe(initialA.turingFrequency);
    expect(evolvedA.iridescenceBase).toBe(initialA.iridescenceBase);
    expect(Math.abs(expressedA[0] - initialExpressed[0])).toBeGreaterThan(0.001);
    expect(Math.abs(expressedA[1] - initialExpressed[1])).toBeGreaterThan(0.02);
    expect(evolvedA.colorVariant).toBeGreaterThanOrEqual(0);
    expect(evolvedA.colorVariant).toBeLessThanOrEqual(1);
    expect(evolvedA.iridescenceBase).toBeGreaterThanOrEqual(0.15);
    expect(evolvedA.iridescenceBase).toBeLessThanOrEqual(1);
    expect(evolvedA.turingFrequency).toBeGreaterThanOrEqual(4);
    expect(evolvedB.colorVariant).not.toBeCloseTo(evolvedA.colorVariant, 3);
  });

  it('keeps shader pigment and Turing-pattern motion active per individual', () => {
    const material = createFishShaderMaterial();
    expect(material.fragmentShader).toContain('patternDrift');
    expect(material.fragmentShader).toContain('pigmentWave');
    expect(material.fragmentShader).toContain('cycledPigment');
    material.dispose();
  });
});
