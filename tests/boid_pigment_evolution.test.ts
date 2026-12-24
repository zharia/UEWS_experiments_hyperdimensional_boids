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
    expect(material.fragmentShader).toContain('vPigment');
    expect(material.fragmentShader).toContain('baseVariant');
    expect(material.fragmentShader).not.toContain('floor(vEidonomy.y');
    expect(material.fragmentShader).toContain('smoothstep(0.45, 0.65, colorVariant)');
    expect(material.fragmentShader).not.toContain('step(0.55, colorVariant)');
    material.dispose();
  });

  it('evolves pigment continuously without 1% quantization jumps and holds phase rate constant', () => {
    const manager = new BoidMorphologyManager(4, 5005);
    const boid = makeBoid('smooth_fish', 3);
    manager.update([boid], 1 / 60, { x: 0, y: 0, z: 0 }, 0.0);

    const fixedBaseVariant = manager.attrPigment[2];
    let prevVariant = manager.attrPigment[0];
    let prevIrid = manager.attrPigment[1];
    let maxVariantStep = 0;
    let nonzeroSteps = 0;

    for (let i = 0; i < 180; i++) {
      // Vary fear stress and biome glow gently across frames.
      boid.fearDrive = 0.5 + 0.4 * Math.sin(i * 0.05);
      const glow = 0.5 + 0.4 * Math.cos(i * 0.04);
      manager.update([boid], 1 / 60, { x: 0, y: 0, z: 0 }, glow);

      const curVariant = manager.attrPigment[0];
      const curIrid = manager.attrPigment[1];
      const stepDelta = Math.abs(curVariant - prevVariant);
      if (stepDelta > 1e-6) nonzeroSteps++;
      if (stepDelta > maxVariantStep) maxVariantStep = stepDelta;

      // Immutable phase clock seed must never drift with stress or biome shifts.
      expect(manager.attrPigment[2]).toBe(fixedBaseVariant);
      // Turi ng frequency stays safely below 100 so fract() never wraps.
      expect(manager.attrEidonomy[0] - Math.floor(manager.attrEidonomy[0])).toBeLessThan(0.995);
      expect(Math.abs(curIrid - prevIrid)).toBeLessThan(0.01);

      prevVariant = curVariant;
      prevIrid = curIrid;
    }

    // Must evolve smoothly almost every single frame with tiny sub-1% deltas.
    expect(nonzeroSteps).toBeGreaterThan(150);
    expect(maxVariantStep).toBeLessThan(0.005);
  });
});
