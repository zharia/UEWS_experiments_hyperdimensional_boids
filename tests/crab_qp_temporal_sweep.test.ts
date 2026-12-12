import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { MicroFaunaSimulation } from '../src/simulation/microFauna';
import { BoidSimulation4D } from '../src/simulation/boids4D';
import { MicroFaunaRenderer } from '../src/rendering/microFaunaRender';
import type { ProceduralFloraSimulation } from '../src/simulation/flora';
import { captureCrabSolverState } from './helpers/crabSolverState';
import { readCrabHingeCoordinate } from '../src/articulation/CrabHingeCoordinates';
import {
  applyCrabJointPose,
  captureCrabJointPose,
  screenCrabQpLeg,
  type CrabQpLeg,
  type CrabQpSolver,
} from './helpers/crabQpScreening';

type TemporalRig = {
  legs: CrabQpLeg[];
  skeleton: THREE.Skeleton;
  solver: unknown;
};

function runGaitSweep(mode: 'foraging' | 'seeking_food' | 'retreating', expectedSpeed: number, deltaTime: number) {
  const originalRandom = Math.random;
  let randomState = 1;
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

  try {
    const crab = sim.entities.find((entity) => entity.species === 'shore_crab')!;
    crab.rotationY = 0;
    crab.state = mode;
    crab.stateTimer = 30;
    crab.targetX = crab.x + 8;
    crab.targetZ = crab.z;
    crab.vx = expectedSpeed;
    crab.vz = 0;
    crab.crabGaitPhase = 0;
    const nodes = (renderer as unknown as {
      nodes: Map<string, { group: THREE.Group; crabArticulation?: TemporalRig }>;
    }).nodes;
    const node = nodes.get(crab.id)!;
    const rig = node.crabArticulation!;
    const solver = rig.solver as CrabQpSolver & {
      constraintsEnabler: boolean;
      iterations?: number;
      thresholdTargetSq?: number;
      thresholdCosAngle?: number;
      thresholdIterSqDist?: number;
    };
    const selectedLegs = rig.legs.filter((leg) =>
      (leg.side === -1 && (leg.pairIndex === 2 || leg.pairIndex === 3)) ||
      (leg.side === 1 && (leg.pairIndex === 1 || leg.pairIndex === 3))
    );
    expect(selectedLegs).toHaveLength(4);

    const samplePhases = [Math.PI / 2, Math.PI, Math.PI * 1.5, Math.PI * 2];
    const frameCap = Math.min(0.30, 18 * deltaTime);
    const maximumFrames = 5000;
    const results: Array<{
      mode: 'foraging' | 'seeking_food' | 'retreating';
      expectedSpeed: number;
      measuredSpeed: number;
      deltaTime: number;
      phase: number;
      side: number;
      pair: number;
      previousResidual: number;
      currentCcdResidual: number;
      refinedResidual: number;
      maxJointDelta: number;
      maxKktResidual: number;
    }> = [];
    let nextSample = 0;

    for (let frame = 0; frame <= maximumFrames; frame++) {
      const previousPose = captureCrabJointPose(solver);
      sim.update(deltaTime);
      renderer.update(deltaTime);
      const phase = crab.crabGaitPhase ?? 0;
      if (nextSample < samplePhases.length && phase >= samplePhases[nextSample]) {
        const measuredSpeed = Math.hypot(crab.vx, crab.vz);
        expect(measuredSpeed).toBeCloseTo(expectedSpeed, 1);
      }
      if (nextSample >= samplePhases.length || phase + 1e-9 < samplePhases[nextSample]) continue;

      node.group.updateWorldMatrix(true, true);

      // Accept the production DLS update itself: compare the pose it produced
      // this frame with the immediately preceding runtime pose, in canonical
      // bind-relative hinge coordinates (not Euler components).
      for (const leg of selectedLegs) {
        const chain = solver.chains.find((entry) => entry.name === leg.chainName)!;
        for (const jointIndex of [1, 2, 3, 4, 5]) {
          const constraint = chain.constraints[jointIndex];
          if (!constraint?._limits || !constraint._boneDir || !constraint._swingFront ||
              !constraint._swingRight || !constraint._swingUp) {
            throw new Error(`Missing production hinge frame: ${leg.chainName}[${jointIndex}]`);
          }
          const boneIndex = chain.chain[jointIndex];
          const bone = rig.skeleton.bones[boneIndex];
          const previousReference = previousPose.constraintAngles[
            solver.chains.indexOf(chain)
          ]?.[jointIndex] ?? 0;
          const frame = {
            boneDirection: constraint._boneDir,
            swingFront: constraint._swingFront,
            swingRight: constraint._swingRight,
            swingUp: constraint._swingUp,
            bindRotation: solver._bindQuats[boneIndex],
            inverseBindRotation: solver._invBindQuats[boneIndex],
          };
          const previousCoordinate = readCrabHingeCoordinate(
            previousPose.boneQuaternions[boneIndex], frame, previousReference
          );
          const currentCoordinate = readCrabHingeCoordinate(
            bone.quaternion, frame, previousCoordinate
          );
          let lower = constraint._limits[0];
          let upper = constraint._limits[1];
          if (lower > upper) upper += Math.PI * 2;
          expect(currentCoordinate).toBeGreaterThanOrEqual(lower - 1e-5);
          expect(currentCoordinate).toBeLessThanOrEqual(upper + 1e-5);
          expect(Math.abs(currentCoordinate - previousCoordinate)).toBeLessThanOrEqual(frameCap + 1e-5);
        }
      }

      const currentCcdResiduals = new Map(selectedLegs.map((leg) => [
        leg.chainName,
        leg.target.getWorldPosition(new THREE.Vector3())
          .distanceTo(leg.footTipGroup.getWorldPosition(new THREE.Vector3())),
      ]));
      const snapshot = captureCrabSolverState(
        node.group,
        rig.legs.map((leg) => leg.target),
        solver,
      );

      for (const leg of selectedLegs) {
        snapshot.restore();
        applyCrabJointPose(node.group, solver, previousPose);
        const previousResidual = leg.target.getWorldPosition(new THREE.Vector3())
          .distanceTo(leg.footTipGroup.getWorldPosition(new THREE.Vector3()));
        const result = screenCrabQpLeg(node.group, leg, solver, { maxTotalDelta: frameCap });
        const chain = solver.chains.find((entry) => entry.name === leg.chainName)!;
        const maxJointDelta = Math.max(...[1, 2, 3, 4].map((jointIndex) => {
          const boneIndex = chain.chain[jointIndex];
          return rig.skeleton.bones[boneIndex].quaternion.angleTo(previousPose.boneQuaternions[boneIndex]);
        }));
        expect(result.maxBoundViolation).toBeLessThan(1e-6);
        expect(result.maxTotalDeltaViolation).toBeLessThan(1e-6);
        expect(maxJointDelta).toBeLessThan(frameCap + 1e-5);
        expect(result.maxKktResidual).toBeLessThan(1e-6);
        expect(result.maxJacobianError).toBeLessThan(1e-4);
        expect(result.refinedResidual).toBeLessThanOrEqual(previousResidual + 1e-8);
        results.push({
          mode,
          expectedSpeed,
          measuredSpeed: Number(Math.hypot(crab.vx, crab.vz).toFixed(4)),
          deltaTime,
          phase: Number(phase.toFixed(6)),
          side: leg.side,
          pair: leg.pairIndex,
          previousResidual: Number(previousResidual.toFixed(6)),
          currentCcdResidual: Number(currentCcdResiduals.get(leg.chainName)!.toFixed(6)),
          refinedResidual: Number(result.refinedResidual.toFixed(6)),
          maxJointDelta: Number(maxJointDelta.toFixed(6)),
          maxKktResidual: Number(result.maxKktResidual.toExponential(3)),
        });
      }
      snapshot.restore();
      nextSample++;
      if (nextSample >= samplePhases.length) break;
    }

    expect(nextSample).toBe(samplePhases.length);
    expect(results).toHaveLength(samplePhases.length * selectedLegs.length);
    return results;
  } finally {
    renderer.destroy();
    Math.random = originalRandom;
  }
}

describe('Crab QP full-cycle temporal sweep', () => {
  it('maintains bounded adjacent-frame joint changes across locomotion regimes and time-step partitions', () => {
    const modes = [
      { mode: 'foraging' as const, expectedSpeed: 0.68 },
      { mode: 'seeking_food' as const, expectedSpeed: 1.45 },
      { mode: 'retreating' as const, expectedSpeed: 1.65 },
    ];
    const timeSteps = [1 / 30, 1 / 60, 1 / 120];
    const results = modes.flatMap(({ mode, expectedSpeed }) =>
      timeSteps.flatMap((deltaTime) => runGaitSweep(mode, expectedSpeed, deltaTime))
    );
    const summaries = modes.flatMap(({ mode, expectedSpeed }) => timeSteps.map((deltaTime) => {
      const samples = results.filter((entry) => entry.mode === mode && entry.deltaTime === deltaTime);
      return {
        mode,
        expectedSpeed,
        deltaTime,
        trials: samples.length,
        meanMeasuredSpeed: samples.reduce((sum, entry) => sum + entry.measuredSpeed, 0) / samples.length,
        frameCap: Number(Math.min(0.30, 18 * deltaTime).toFixed(6)),
        meanPreviousResidual: samples.reduce((sum, entry) => sum + entry.previousResidual, 0) / samples.length,
        meanCcdResidual: samples.reduce((sum, entry) => sum + entry.currentCcdResidual, 0) / samples.length,
        meanQpResidual: samples.reduce((sum, entry) => sum + entry.refinedResidual, 0) / samples.length,
        maxJointDelta: Math.max(...samples.map((entry) => entry.maxJointDelta)),
        maxKktResidual: Math.max(...samples.map((entry) => Number(entry.maxKktResidual))),
      };
    }));
    process.stdout.write('[CRAB_QP_GAIT_SWEEP] ' + JSON.stringify({ summaries, results }) + '\\n');
    expect(results).toHaveLength(3 * 3 * 4 * 4);
    expect(new Set(results.map((entry) => entry.measuredSpeed.toFixed(2))).size).toBeGreaterThan(1);
  });
});
