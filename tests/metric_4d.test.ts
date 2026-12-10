import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import {
  CANONICAL_LAMBDA_W,
  CANONICAL_W_MAX,
  CANONICAL_W_MIN,
  CANONICAL_W_PERIOD,
  SUBSYSTEM_METRIC_CLASSIFICATION,
  distance4D,
  distanceSq4D,
  isWithin4DRadius,
  signedDeltaW,
  temporalSliceAlpha,
  toroidalDistanceW,
  toroidalMidpointW,
  wrapW,
} from '../src/space/Metric4D';
import { BoidSimulation4D } from '../src/simulation/boids4D';
import { PerceptionSystem } from '../src/agents/perception/PerceptionSystem';
import { EcologySimulation } from '../src/simulation/EcologySimulation';
import { AnticCandidateGenerator } from '../src/antics/candidates/AnticCandidateGenerator';
import { EcologicalAgent } from '../src/agents/agent/EcologicalAgent';
import { Vector3D } from '../src/space/physical/Vector3D';
import { LatentState } from '../src/space/hyperdimensional/LatentState';
import { SandMemoryTraceTracker } from '../src/rendering/sandTexture';
import { MicroFaunaSimulation } from '../src/simulation/microFauna';
import type { ProceduralFloraSimulation } from '../src/simulation/flora';
import { Boid4D } from '../src/types';

function makeLcg(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (1664525 * state + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

function makeTestBoid(overrides: Partial<Boid4D>): Boid4D {
  return {
    id: overrides.id ?? 'boid_test',
    x: overrides.x ?? 0,
    y: overrides.y ?? 0,
    z: overrides.z ?? 0,
    w: overrides.w ?? 0,
    vx: overrides.vx ?? 0,
    vy: overrides.vy ?? 0,
    vz: overrides.vz ?? 0,
    vw: overrides.vw ?? 0,
    speed: overrides.speed ?? 1.0,
    scale: overrides.scale ?? 1.0,
    speciesIndex: overrides.speciesIndex ?? 2,
    regime: overrides.regime ?? 'meso_schooling',
    swimPhase: overrides.swimPhase ?? 0,
    temporalAlpha: overrides.temporalAlpha ?? 1.0,
    bioluminescence: overrides.bioluminescence ?? 0.5,
    mass: overrides.mass ?? 1.0,
    ...overrides,
  };
}

describe('Sprint M1.1 — Canonical 4D Metric & Boundary Semantics', () => {
  describe('1. Toroidal Wrap & Shortest-Arc Geodesic Properties', () => {
    it.each([
      [0, 0],
      [100, 0],
      [-100, 0],
      [250.25, 50.25],
      [-0.25, 99.75],
      [-1e-17, 0],
      [99.999999999999, 99.999999999999],
    ])('wrapW(%s) strictly satisfies [0, 100)', (input, expected) => {
      const wrapped = wrapW(input, CANONICAL_W_MIN, CANONICAL_W_MAX);
      expect(wrapped).toBeGreaterThanOrEqual(CANONICAL_W_MIN);
      expect(wrapped).toBeLessThan(CANONICAL_W_MAX);
      expect(Object.is(wrapped, -0)).toBe(false);
      expect(wrapped).toBeCloseTo(expected, 10);
    });

    it.each([
      [99, 1, 2],
      [1, 99, -2],
      [99.5, 0.5, 1],
      [0.5, 99.5, -1],
      [0, 50, 50],
      [50, 0, 50],
      [25, 75, 50],
      [10, 10, 0],
      [110, 210, 0],
    ])('signedDeltaW(%s, %s) = %s', (fromW, toW, expected) => {
      const d = signedDeltaW(fromW, toW, CANONICAL_W_PERIOD);
      expect(d).toBeGreaterThan(-CANONICAL_W_PERIOD * 0.5);
      expect(d).toBeLessThanOrEqual(CANONICAL_W_PERIOD * 0.5);
      expect(d).toBeCloseTo(expected, 10);
      expect(toroidalDistanceW(fromW, toW, CANONICAL_W_PERIOD)).toBeCloseTo(Math.abs(d), 10);
    });

    it('computes continuous geodesic midpoints across the 0/100 seam without antipodal snapping', () => {
      expect(toroidalMidpointW(99, 1)).toBeCloseTo(0, 10);
      expect(toroidalMidpointW(1, 99)).toBeCloseTo(0, 10);
      expect(toroidalMidpointW(98, 4)).toBeCloseTo(1, 10);
      expect(toroidalMidpointW(96, 0)).toBeCloseTo(98, 10);
      // Continuity across infinitesimal seam crossings
      const mLeft = toroidalMidpointW(99.99, 1.0);
      const mRight = toroidalMidpointW(0.01, 1.0);
      expect(toroidalDistanceW(mLeft, mRight)).toBeLessThan(0.02);
    });
  });

  describe('2. Metric Axioms on R^3 x S^1 (Identity, Symmetry, Periodicity, Triangle Inequality, Continuity)', () => {
    const rng = makeLcg(20261209);
    const points = Array.from({ length: 80 }, () => ({
      x: (rng() - 0.5) * 28,
      y: (rng() - 0.5) * 14,
      z: (rng() - 0.5) * 12,
      w: (rng() - 0.3) * 240, // deliberately spans outside [0, 100) to test periodicity
    }));

    it('satisfies identity, non-negativity, periodicity invariance, symmetry, and triangle inequality', () => {
      for (let i = 0; i < points.length; i++) {
        const a = points[i];
        // Identity & periodicity invariance
        expect(distance4D(a.x, a.y, a.z, a.w, a.x, a.y, a.z, a.w)).toBe(0);
        expect(distance4D(a.x, a.y, a.z, a.w, a.x, a.y, a.z, a.w + 3 * CANONICAL_W_PERIOD)).toBeCloseTo(0, 10);
        expect(distance4D(a.x, a.y, a.z, a.w, a.x, a.y, a.z, a.w - 2 * CANONICAL_W_PERIOD)).toBeCloseTo(0, 10);

        const b = points[(i + 1) % points.length];
        const c = points[(i + 17) % points.length];

        const dab = distance4D(a.x, a.y, a.z, a.w, b.x, b.y, b.z, b.w);
        const dba = distance4D(b.x, b.y, b.z, b.w, a.x, a.y, a.z, a.w);
        const dbc = distance4D(b.x, b.y, b.z, b.w, c.x, c.y, c.z, c.w);
        const dac = distance4D(a.x, a.y, a.z, a.w, c.x, c.y, c.z, c.w);

        expect(dab).toBeGreaterThanOrEqual(0);
        expect(dab).toBeCloseTo(dba, 10);
        // Triangle inequality (up to floating-point epsilon)
        expect(dac).toBeLessThanOrEqual(dab + dbc + 1e-11);
      }
    });

    it('maintains Lipschitz continuity across the w = 0/100 boundary', () => {
      const eps = 1e-4;
      const d1 = distance4D(0, 0, 0, 100 - eps, 1, 2, -1, 0 + eps);
      const d2 = distance4D(0, 0, 0, eps, 1, 2, -1, 2 * eps);
      // Same physical offset & almost same w-arc length (2*eps vs 1*eps)
      expect(Math.abs(d1 - d2)).toBeLessThan(2 * eps * Math.sqrt(CANONICAL_LAMBDA_W) + 1e-6);
    });
  });

  describe('3. Degenerate & Boundary Case Contract', () => {
    it('handles NaN, Infinity, non-positive spans/periods, negative lambda, and antipodal inputs cleanly', () => {
      expect(wrapW(NaN)).toBe(0);
      expect(wrapW(Infinity, 10, 50)).toBe(10);
      expect(wrapW(25, 10, 10)).toBe(10); // zero span
      expect(wrapW(25, 50, 10)).toBe(50); // inverted span

      expect(signedDeltaW(NaN, 10)).toBe(0);
      expect(signedDeltaW(10, Infinity)).toBe(0);
      expect(signedDeltaW(10, 20, 0)).toBe(0);
      expect(signedDeltaW(10, 20, -100)).toBe(0);
      expect(toroidalDistanceW(NaN, NaN)).toBe(0);

      // Negative lambda clamps to 0 (reducing to physical R^3 metric)
      expect(distanceSq4D(0, 0, 0, 0, 3, 4, 0, 50, -2.0)).toBe(25);
      expect(distance4D(0, 0, 0, 0, 3, 4, 0, 50, 0)).toBe(5);

      // Non-finite coordinates fail closed to Infinity so threshold queries reject
      expect(distanceSq4D(NaN, 0, 0, 0, 0, 0, 0, 0)).toBe(Infinity);
      expect(isWithin4DRadius(0, 0, 0, Infinity, 0, 0, 0, 0, 10)).toBe(false);
      expect(isWithin4DRadius(0, 0, 0, 0, 0, 0, 0, 0, -1)).toBe(false);

      // Slice alpha edge cases
      expect(temporalSliceAlpha(0, 0, 0.1)).toBe(1.0);
      expect(temporalSliceAlpha(5, 0, 0.1)).toBe(0.1);
      expect(temporalSliceAlpha(NaN, 10, 0.2)).toBe(0.2);
    });

    it('explicitly classifies every spatial subsystem as canonical_4d or intentional_3d_projection', () => {
      expect(SUBSYSTEM_METRIC_CLASSIFICATION.length).toBeGreaterThanOrEqual(8);
      const roles = new Set(SUBSYSTEM_METRIC_CLASSIFICATION.map((c) => c.role));
      expect(roles.has('canonical_4d')).toBe(true);
      expect(roles.has('intentional_3d_projection')).toBe(true);
    });
  });

  describe('4. Subsystem Semantic Consistency & Seam Integration Tests', () => {
    it('cohesion in BoidSimulation4D unfolds neighbors across the 0/100 seam without antipodal drift', () => {
      const setup = (cohesionWeight: number) => {
        const sim = new BoidSimulation4D(0, 0, 0, 101);
        sim.timeSpeed = 0;
        sim.separationWeight = 0;
        sim.alignmentWeight = 0;
        sim.cohesionWeight = cohesionWeight;

        // Focal at w=2.0 with neighbors straddling the seam at w=99 and w=1:
        // Unfolded tangent mean sits at w=0.0 (signedDeltaW = -2.0 -> negative vw pull toward 0),
        // whereas naive arithmetic mean (99+1)/2 = 50 would pull focal strongly toward the w=50 antipode!
        const focal = makeTestBoid({ id: 'focal', x: 0, y: 0, z: 0, w: 2.0, vx: 1.5, vy: 0, vz: 0, vw: 0 });
        const nA = makeTestBoid({ id: 'nA', x: 1.2, y: 0, z: 0, w: 99.0, vx: 1.5, vy: 0, vz: 0, vw: 0 });
        const nB = makeTestBoid({ id: 'nB', x: -1.2, y: 0, z: 0, w: 1.0, vx: 1.5, vy: 0, vz: 0, vw: 0 });
        sim.boids = [focal, nA, nB];
        return { sim, focal };
      };

      const control = setup(0);
      const cohesive = setup(25.0);
      control.sim.update(0.02);
      cohesive.sim.update(0.02);

      expect(cohesive.focal.vw).toBeLessThan(0);
      expect(cohesive.focal.vw).toBeLessThan(control.focal.vw);
    });

    it('gates macro-meso fleeing and firefly wake dispersal by canonical 4D distance', () => {
      const runScenario = (macroW: number | null) => {
        const sim = new BoidSimulation4D(0, 0, 0, 202);
        sim.timeSpeed = 0;
        sim.biomeFireflyMultiplier = 0;

        const mesoHere = makeTestBoid({
          id: 'meso_here',
          x: 1.8,
          y: 0,
          z: 0,
          w: 0,
          vx: 2.8,
          vy: 0,
          vz: 0,
          speed: 2.8,
          isBursting: false,
          burstPhase: 0.65,
          regime: 'meso_schooling',
          speciesIndex: 2,
        });

        if (macroW !== null) {
          const macro = makeTestBoid({
            id: 'macro_predator',
            x: 0,
            y: 0,
            z: 0,
            w: macroW,
            vx: 1.5,
            vy: 0,
            vz: 0,
            regime: 'macro_pelagic',
            speciesIndex: 0,
          });
          sim.boids = [macro, mesoHere];
          (sim as unknown as { macroBoidsCache: Boid4D[] }).macroBoidsCache = [macro];
        } else {
          // Far outside 3D clearance & wake radii while keeping mesoHere at index i=1
          const distantControl = makeTestBoid({
            id: 'macro_control',
            x: 13.0,
            y: 4.5,
            z: 4.5,
            w: 0,
            vx: 1.5,
            vy: 0,
            vz: 0,
            regime: 'macro_pelagic',
            speciesIndex: 0,
          });
          sim.boids = [distantControl, mesoHere];
          (sim as unknown as { macroBoidsCache: Boid4D[] }).macroBoidsCache = [distantControl];
        }

        sim.fireflies = [
          {
            id: 9999,
            x: -1.2,
            y: 0,
            z: 0,
            w: 0,
            vx: 0,
            vy: 0,
            vz: 0,
            vw: 0,
            flashPhase: 0,
            naturalFrequency: 0,
            flashIntensity: 0,
            scale: 0.16,
            colorType: 0,
            temporalAlpha: 1,
            planktonGuild: 'passive',
            targetDepthY: 0,
          },
        ];

        sim.update(0.02);
        return { mesoHere, firefly: sim.fireflies[0] };
      };

      const noMacro = runScenario(null);
      const farMacro = runScenario(50.0);
      const sameSliceMacro = runScenario(0.0);

      // Macro at w=50 shares (x,y,z) projection but is 50 units away in w -> zero fleeing/wake response
      expect(farMacro.mesoHere.vx).toBeCloseTo(noMacro.mesoHere.vx, 2);
      expect(farMacro.mesoHere.vz).toBeCloseTo(noMacro.mesoHere.vz, 2);
      expect(farMacro.mesoHere.bioluminescence).toBeCloseTo(noMacro.mesoHere.bioluminescence, 4);
      expect(farMacro.firefly.flashIntensity).toBeCloseTo(0.06, 4);

      // Macro at w=0 shares both 3D position and 4D slice -> strong scatter + wake bioluminescence
      expect(sameSliceMacro.mesoHere.bioluminescence).toBeGreaterThan(
        noMacro.mesoHere.bioluminescence
      );
      expect(
        Math.hypot(
          sameSliceMacro.mesoHere.vx - noMacro.mesoHere.vx,
          sameSliceMacro.mesoHere.vz - noMacro.mesoHere.vz
        )
      ).toBeGreaterThan(0.15);
      expect(sameSliceMacro.firefly.flashIntensity).toBeGreaterThan(0.4);
    });

    it('PerceptionSystem perceives toroidally across the 0/100 seam and rejects distant epochs', () => {
      const perception = new PerceptionSystem({ visualRadius: 10.0, latentSensitivity: 0.8 });
      const pos = new Vector3D(0, 0, 0);
      const fwd = new Vector3D(1, 0, 0);
      const targetPos = new Vector3D(2, 0, 0);

      const acrossSeam = perception.canPerceive(
        pos,
        fwd,
        new LatentState(8, [1.0]),
        targetPos,
        new LatentState(8, [99.0]),
        0
      );
      expect(acrossSeam.perceivable).toBe(true);
      expect(acrossSeam.salience).toBeGreaterThan(0);

      const antipode = perception.canPerceive(
        pos,
        fwd,
        new LatentState(8, [1.0]),
        targetPos,
        new LatentState(8, [51.0]),
        0
      );
      expect(antipode.perceivable).toBe(false);
    });

    it('EcologySimulation reproduction assigns offspring geodesic toroidalMidpointW across seam', () => {
      const sim = new EcologySimulation(777);
      const parentA = new EcologicalAgent('pA', 'neon_tetra', new Vector3D(0, 0, 0), 99.0);
      const parentB = new EcologicalAgent('pB', 'neon_tetra', new Vector3D(1, 0, 0), 1.0);
      sim.agents.push(parentA, parentB);

      const offspring = sim.handleAgentReproduction('pA', 'pB', { x: 0.5, y: 0, z: 0 });
      expect(offspring).not.toBeNull();
      expect(offspring!.latentState.temporalW).toBeCloseTo(0.0, 10);
    });

    it('AnticCandidateGenerator prevents multi-agent pairings across incompatible w slices while allowing seam wrap', () => {
      const gen = new AnticCandidateGenerator();
      const a = new EcologicalAgent('a', 'titan_discus', new Vector3D(0, 0, 0), 99.0);
      a.drives.set('curiosity', 0.9);
      const bDistantW = new EcologicalAgent('b_far', 'azure_discus', new Vector3D(1.5, 0, 0), 49.0);

      const distantCandidates = gen.generateCandidates([a, bDistantW], [], 10.0);
      expect(distantCandidates.some((c) => c.antic.type === 'THE_INVESTIGATION')).toBe(false);

      const bSeamW = new EcologicalAgent('b_near', 'azure_discus', new Vector3D(1.5, 0, 0), 1.0);
      const seamCandidates = gen.generateCandidates([a, bSeamW], [], 10.0);
      expect(seamCandidates.some((c) => c.antic.type === 'THE_INVESTIGATION')).toBe(true);
    });

    it('SandMemoryTraceTracker does not false-trigger timeline scrub traces on smooth 99.95 -> 0.02 wrap', () => {
      const tracker = new SandMemoryTraceTracker();
      const traces = [new THREE.Vector4(0, 0, 0, 0), new THREE.Vector4(0, 0, 0, 0)];
      const lens = { active: false, x: 0, y: 0, z: 0, offsetW: 0 };

      tracker.update(0.016, 99.95, lens, [], traces);
      tracker.update(0.016, 0.02, lens, [], traces);
      // deltaW is 0.07 (< 0.14 threshold), so no scrub trace should be emitted across wrap
      expect(traces[0].z).toBe(0);
    });

    it('MicroFaunaSimulation ignores phased-out 4D boids during medusa startle checks', () => {
      const boidSim = new BoidSimulation4D(0, 0, 0, 303);
      const fastHiddenFish = makeTestBoid({
        id: 'hidden_fast',
        x: 0.2,
        y: 0,
        z: 0,
        w: 50,
        vx: 3.5,
        speed: 3.5,
        temporalAlpha: 0.06,
      });
      boidSim.boids = [fastHiddenFish];

      const floraStub = { width: 64, height: 64, cleanRadius: () => {} } as unknown as ProceduralFloraSimulation;
      const micro = new MicroFaunaSimulation(boidSim, floraStub);
      micro.setPopulationCounts({ crabs: 0, snails: 0, shrimp: 0, medusae: 1 });
      const medusa = micro.entities[0];
      medusa.x = 0;
      medusa.y = 0;
      medusa.z = 0;
      medusa.alertness = 0;
      medusa.escapePulsesRemaining = 0;

      micro.update(0.016, 0.25);
      expect(medusa.escapePulsesRemaining).toBe(0);
    });
  });
});
