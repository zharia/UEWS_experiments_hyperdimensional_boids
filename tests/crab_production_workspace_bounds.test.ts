import { afterEach, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { BoidSimulation4D } from '../src/simulation/boids4D';
import { MicroFaunaSimulation } from '../src/simulation/microFauna';
import { MicroFaunaRenderer } from '../src/rendering/microFaunaRender';
import type { ProceduralFloraSimulation } from '../src/simulation/flora';
import {
  hasUnitAngularSpeedSwingIntervalBound,
  hingeCoordinateAngularVelocityWorld,
  type CrabHingeCoordinateFrame,
} from '../src/articulation/CrabHingeCoordinates';

type ProductionHinge = {
  _boneDir: THREE.Vector3;
  _swingFront: THREE.Vector3;
  _swingRight: THREE.Vector3;
  _swingUp: THREE.Vector3;
  _limits: [number, number] | null;
};

type ProductionChain = {
  chain: number[];
  constraints: Array<ProductionHinge | null>;
  name: string;
};

type ProductionSolver = {
  chains: ProductionChain[];
  _bindQuats: THREE.Quaternion[];
  _invBindQuats: THREE.Quaternion[];
};

let disposeFixture: (() => void) | undefined;

afterEach(() => {
  disposeFixture?.();
  disposeFixture = undefined;
});

function makeProductionRig(): { root: THREE.Group; solver: ProductionSolver } {
  const originalRandom = Math.random;
  let randomState = 41027;
  Math.random = () => {
    randomState = (Math.imul(1664525, randomState) + 1013904223) >>> 0;
    return randomState / 0x1_0000_0000;
  };
  const boid = new BoidSimulation4D(41027);
  boid.obstacles = [];
  boid.extraObstacles = [];
  boid.boids.length = 0;
  boid.foodPellets.length = 0;
  const flora = {
    width: 512,
    height: 256,
    cleanRadius: () => undefined,
  } as unknown as ProceduralFloraSimulation;
  const sim = new MicroFaunaSimulation(boid, flora);
  sim.setPopulationCounts({ crabs: 1, snails: 0, shrimp: 0, medusae: 0 });
  const renderer = new MicroFaunaRenderer(new THREE.Scene(), sim);
  const crab = sim.entities.find((entity) => entity.species === 'shore_crab')!;
  const nodes = (renderer as unknown as {
    nodes: Map<string, { group: THREE.Group; crabArticulation?: { solver: unknown } }>;
  }).nodes;
  const node = nodes.get(crab.id)!;
  if (!node?.crabArticulation) {
    renderer.destroy();
    Math.random = originalRandom;
    throw new Error('Production shore-crab articulation rig was not constructed');
  }
  const solver = node.crabArticulation.solver as ProductionSolver;
  disposeFixture = () => {
    renderer.destroy();
    Math.random = originalRandom;
  };
  return { root: node.group, solver };
}

function intervalFor(limits: [number, number]): [number, number] {
  const lower = limits[0];
  const upper = limits[0] > limits[1] ? limits[1] + Math.PI * 2 : limits[1];
  return [lower, upper];
}

function distanceToPeriodicAngle(angle: number, reference: number): number {
  return Math.abs(angle - reference - Math.round((angle - reference) / (Math.PI * 2)) * Math.PI * 2);
}

describe('production crab hinge workspace certificates', () => {
  it('validates every active distal hinge frame and its operational angular-speed interval', () => {
    const { root, solver } = makeProductionRig();
    const reports: Array<{
      chain: string;
      coordinateIndex: number;
      lower: number;
      upper: number;
      certified: boolean;
      singularCoordinate: number | null;
    }> = [];

    for (const chain of solver.chains) {
      // The production active chain is dactyl tip -> PD -> CP -> MC -> BM.
      expect(chain.constraints).toHaveLength(chain.chain.length);
      for (let coordinateIndex = 1; coordinateIndex < chain.chain.length; coordinateIndex++) {
        const constraint = chain.constraints[coordinateIndex];
        expect(constraint, `${chain.name} coordinate ${coordinateIndex} must be a hinge`).not.toBeNull();
        if (!constraint?._limits) throw new Error(`${chain.name} coordinate ${coordinateIndex} has no hinge limits`);

        const boneIndex = chain.chain[coordinateIndex];
        const frame: CrabHingeCoordinateFrame = {
          boneDirection: constraint._boneDir.clone(),
          swingFront: constraint._swingFront.clone(),
          swingRight: constraint._swingRight.clone(),
          swingUp: constraint._swingUp.clone(),
          bindRotation: solver._bindQuats[boneIndex].clone(),
          inverseBindRotation: solver._invBindQuats[boneIndex].clone(),
        };
        const vectors = [
          frame.boneDirection,
          frame.swingFront,
          frame.swingRight,
          frame.swingUp,
        ];
        for (const vector of vectors) {
          expect(vector.length()).toBeCloseTo(1, 5);
        }
        expect(Math.abs(frame.boneDirection.dot(frame.swingFront))).toBeLessThan(1e-5);
        expect(Math.abs(frame.swingRight.dot(frame.swingFront))).toBeLessThan(1e-5);
        expect(Math.abs(frame.swingUp.dot(frame.swingFront))).toBeLessThan(1e-5);
        expect(Math.abs(frame.swingRight.dot(frame.swingUp))).toBeLessThan(1e-5);

        const [lower, upper] = intervalFor(constraint._limits);
        const certified = hasUnitAngularSpeedSwingIntervalBound(frame, lower, upper);
        const antipodal = Math.atan2(
          -frame.boneDirection.dot(frame.swingUp),
          -frame.boneDirection.dot(frame.swingRight),
        );
        const firstEquivalent = Math.ceil((lower - antipodal - 1e-8) / (Math.PI * 2));
        const lastEquivalent = Math.floor((upper - antipodal + 1e-8) / (Math.PI * 2));
        const containsAntipode = firstEquivalent <= lastEquivalent;
        expect(certified).toBe(!containsAntipode);

        const parent = root.getObjectByProperty('uuid', root.uuid);
        expect(parent).toBeDefined();
        const bone = (solver as unknown as { skeleton?: THREE.Skeleton }).skeleton?.bones[boneIndex];
        // The solver does not expose its skeleton through the stable interface;
        // the parent-space bound itself is rotation invariant, so identity is sufficient.
        const parentWorldRotation = bone?.parent
          ? bone.parent.getWorldQuaternion(new THREE.Quaternion())
          : new THREE.Quaternion();

        for (let sample = 0; sample <= 8; sample++) {
          const coordinate = THREE.MathUtils.lerp(lower, upper, sample / 8);
          if (distanceToPeriodicAngle(coordinate, antipodal) < 0.02) continue;
          const angularVelocity = hingeCoordinateAngularVelocityWorld(
            frame.bindRotation,
            frame,
            coordinate,
            parentWorldRotation,
            1e-5,
          );
          expect(angularVelocity.length()).toBeCloseTo(1, 3);
        }

        reports.push({
          chain: chain.name,
          coordinateIndex,
          lower: Number(lower.toFixed(6)),
          upper: Number(upper.toFixed(6)),
          certified,
          singularCoordinate: containsAntipode ? Number(antipodal.toFixed(6)) : null,
        });
      }
    }

    expect(reports).toHaveLength(8 * 4);
    expect(reports.some((entry) => entry.certified)).toBe(true);
    process.stdout.write('[CRAB_PRODUCTION_SWING_BOUNDS] ' + JSON.stringify(reports) + '\\n');
  });
});
