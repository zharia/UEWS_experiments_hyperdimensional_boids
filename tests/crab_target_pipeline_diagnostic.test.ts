import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { MicroFaunaSimulation } from '../src/simulation/microFauna';
import { BoidSimulation4D } from '../src/simulation/boids4D';
import { MicroFaunaRenderer } from '../src/rendering/microFaunaRender';
import type { ProceduralFloraSimulation } from '../src/simulation/flora';

type DiagnosticLeg = {
  side: number;
  pairIndex: number;
  target: THREE.Object3D;
  footTipGroup: THREE.Bone;
};

type DiagnosticRig = {
  legs: DiagnosticLeg[];
  _world: THREE.Vector3;
  clearFootTarget: (x: number, z: number, y: number, side: number) => void;
  constrainTargetToActiveChain: (leg: DiagnosticLeg, lift: number) => void;
  resolveInterLegFootClearance: () => void;
  solver: { update: () => void };
};

describe('Crab target pipeline diagnostics', () => {
  it('traces flat-ground target projection and constrained solve without obstacles', () => {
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
    sim.crabFootingHeightResolver = () => -6.6;
    const renderer = new MicroFaunaRenderer(new THREE.Scene(), sim);

    try {
      const crab = sim.entities[0];
      crab.x = 0;
      crab.z = 0;
      crab.y = -6.46;
      crab.rotationY = 0;
      crab.vx = 0.5;
      crab.vz = 0;
      crab.state = 'foraging';
      crab.stateTimer = 30;
      crab.crabGaitPhase = 0;

      const nodes = (renderer as unknown as {
        nodes: Map<string, {
          group: THREE.Group;
          crabArticulation?: { legs: DiagnosticLeg[]; solver: unknown };
        }>;
      }).nodes;
      const node = nodes.get(crab.id)!;
      const rig = node.crabArticulation as unknown as DiagnosticRig;
      const stages: Array<Record<string, number | string>> = [];

      const recordWorld = (stage: string, leg: DiagnosticLeg, point: THREE.Vector3) => {
        stages.push({
          stage,
          side: leg.side,
          pair: leg.pairIndex,
          x: Number(point.x.toFixed(5)),
          y: Number(point.y.toFixed(5)),
          z: Number(point.z.toFixed(5)),
        });
      };

      const clearOriginal = rig.clearFootTarget.bind(rig);
      rig.clearFootTarget = (x, z, y, side) => {
        clearOriginal(x, z, y, side);
        for (const leg of rig.legs) {
          if (leg.side === side) {
            recordWorld('after-obstacle-projection', leg, rig._world);
            break;
          }
        }
      };

      const constrainOriginal = rig.constrainTargetToActiveChain.bind(rig);
      rig.constrainTargetToActiveChain = (leg, lift) => {
        const before = rig._world.clone();
        constrainOriginal(leg, lift);
        recordWorld('before-active-chain-projection', leg, before);
        recordWorld('after-active-chain-projection', leg, rig._world);
      };

      const clearanceOriginal = rig.resolveInterLegFootClearance.bind(rig);
      rig.resolveInterLegFootClearance = () => {
        clearanceOriginal();
        for (const leg of rig.legs) {
          recordWorld('after-inter-leg-clearance', leg, leg.target.getWorldPosition(new THREE.Vector3()));
        }
      };

      const solverOriginal = rig.solver.update.bind(rig.solver);
      rig.solver.update = () => {
        for (const leg of rig.legs) {
          recordWorld('before-ccd', leg, leg.target.getWorldPosition(new THREE.Vector3()));
        }
        solverOriginal();
        node.group.updateWorldMatrix(true, true);
        for (const leg of rig.legs) {
          recordWorld('after-ccd-tip', leg, leg.footTipGroup.getWorldPosition(new THREE.Vector3()));
        }
      };

      renderer.update(1 / 60);

      const residuals = rig.legs.map((leg) => ({
        side: leg.side,
        pair: leg.pairIndex,
        target: leg.target.getWorldPosition(new THREE.Vector3()).toArray().map((v) => Number(v.toFixed(5))),
        tip: leg.footTipGroup.getWorldPosition(new THREE.Vector3()).toArray().map((v) => Number(v.toFixed(5))),
        residual: Number(leg.target.getWorldPosition(new THREE.Vector3()).distanceTo(
          leg.footTipGroup.getWorldPosition(new THREE.Vector3())
        ).toFixed(5)),
      }));

      console.info('[CRAB_TARGET_PIPELINE_DIAGNOSTIC]', JSON.stringify({ stages, residuals }));
      expect(stages.length).toBeGreaterThan(0);
      expect(residuals.every((entry) => Number.isFinite(entry.residual))).toBe(true);
    } finally {
      renderer.destroy();
      Math.random = originalRandom;
    }
  });
});
