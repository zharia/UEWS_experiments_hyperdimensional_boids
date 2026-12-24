import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { BoidSimulation4D } from '../src/simulation/boids4D';
import { MicroFaunaSimulation } from '../src/simulation/microFauna';
import { MicroFaunaRenderer } from '../src/rendering/microFaunaRender';
import type { ProceduralFloraSimulation } from '../src/simulation/flora';
import {
  CRAB_LEG_LENGTH_SCALE,
  getCrabHingeConstraint,
} from '../src/articulation/CrabLegArticulation';
import {
  readCrabSocketTangentCoordinates,
  writeCrabSocketTangentCoordinates,
} from '../src/articulation/CrabDlsIKSolver';
import {
  hasUnitAngularSpeedSwingIntervalBound,
  readCrabHingeCoordinate,
  writeCrabHingeCoordinate,
} from '../src/articulation/CrabHingeCoordinates';
import { classifyJointLimitedWorkspaceTarget } from '../src/articulation/JointLimitedWorkspace';

type SolverChainLike = {
  name?: string;
  chain: number[];
  constraints: Array<{
    _limits?: number[] | null;
    _polar?: number[] | null;
    _lastConstrainedAngle?: number | null;
    _boneDir?: THREE.Vector3;
    _swingFront?: THREE.Vector3;
    _swingRight?: THREE.Vector3;
    _swingUp?: THREE.Vector3;
  } | null>;
};

type SolverLike = {
  skeleton: THREE.Skeleton;
  _bindQuats: THREE.Quaternion[];
  _invBindQuats: THREE.Quaternion[];
  chains: SolverChainLike[];
};

function createShoreCrabFixture(randomSeed = 41027) {
  const originalRandom = Math.random;
  let randomState = randomSeed >>> 0;
  Math.random = () => {
    randomState = (Math.imul(1664525, randomState) + 1013904223) >>> 0;
    return randomState / 0x1_0000_0000;
  };

  const boid = new BoidSimulation4D(randomSeed);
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
  const nodes = (renderer as unknown as {
    nodes: Map<string, {
      group: THREE.Group;
      crabArticulation?: {
        legs: Array<{
          side: -1 | 1;
          pairIndex: number;
          chainName: string;
          coxaGroup: THREE.Bone;
          basiischiumBone: THREE.Bone;
          merusBone: THREE.Bone;
          kneeGroup: THREE.Bone;
          propodusBone: THREE.Bone;
          ankleGroup: THREE.Bone;
          footTipGroup: THREE.Bone;
          target: THREE.Object3D;
        }>;
        skeleton: THREE.Skeleton;
        solver: SolverLike;
      };
    }>;
  }).nodes;

  return {
    sim,
    renderer,
    nodes,
    dispose: () => {
      renderer.destroy();
      Math.random = originalRandom;
    },
  };
}

describe('Gate B multi-regime, multi-dt temporal continuity sweep (CrabDlsIKSolver)', () => {
  it.each([
    { regime: 'foraging' as const, vx: 0.35, vz: -0.16, dt: 1 / 30 },
    { regime: 'foraging' as const, vx: 0.35, vz: -0.16, dt: 1 / 60 },
    { regime: 'foraging' as const, vx: 0.35, vz: -0.16, dt: 1 / 120 },
    { regime: 'eating' as const, vx: 0, vz: 0, dt: 1 / 30 },
    { regime: 'eating' as const, vx: 0, vz: 0, dt: 1 / 60 },
    { regime: 'eating' as const, vx: 0, vz: 0, dt: 1 / 120 },
    { regime: 'retreating' as const, vx: -0.35, vz: 0.16, dt: 1 / 30 },
    { regime: 'retreating' as const, vx: -0.35, vz: 0.16, dt: 1 / 60 },
    { regime: 'retreating' as const, vx: -0.35, vz: 0.16, dt: 1 / 120 },
  ])('enforces Euclidean TC and hinge continuity <= min(0.30, 18*dt) for $regime at dt=$dt', ({ regime, vx, vz, dt }) => {
    const f = createShoreCrabFixture(41027);
    const frameCap = Math.min(0.30, 18 * dt);
    try {
      const crab = f.sim.entities[0]!;
      crab.state = regime;
      crab.stateTimer = 30;
      crab.vx = vx;
      crab.vz = vz;

      let previousQuaternions: THREE.Quaternion[] = [];
      let maxBoneDelta = 0;
      let maxSocketPolar = 0;

      for (let frame = 0; frame <= 30; frame++) {
        f.sim.update(dt);
        crab.state = regime;
        crab.vx = vx;
        crab.vz = vz;
        crab.crabGaitPhase = frame * Math.PI * 2 / 30;
        f.renderer.update(dt);

        const node = f.nodes.get(crab.id)!;
        node.group.updateWorldMatrix(true, true);
        const rig = node.crabArticulation!;
        const bones = rig.skeleton.bones;

        for (const leg of rig.legs) {
          const segments: Array<[THREE.Object3D, THREE.Object3D, number]> = [
            [leg.coxaGroup, leg.basiischiumBone, 0.14],
            [leg.basiischiumBone, leg.merusBone, 0.11],
            [leg.merusBone, leg.kneeGroup, 0.32],
            [leg.kneeGroup, leg.propodusBone, 0.09],
            [leg.propodusBone, leg.ankleGroup, 0.23],
            [leg.ankleGroup, leg.footTipGroup, 0.26],
          ];
          for (const [a, b, expected] of segments) {
            const pA = a.getWorldPosition(new THREE.Vector3());
            const pB = b.getWorldPosition(new THREE.Vector3());
            expect([pA.x, pA.y, pA.z, pB.x, pB.y, pB.z].every(Number.isFinite)).toBe(true);
            expect(pA.distanceTo(pB)).toBeCloseTo(expected * node.group.scale.x * CRAB_LEG_LENGTH_SCALE, 4);
          }
        }

        for (const chain of rig.solver.chains) {
          const socketConstraint = chain.constraints[6];
          const boneIndex = chain.chain[6]!;
          const bone = bones[boneIndex]!;
          expect(socketConstraint?._polar).toBeTruthy();
          expect(socketConstraint?._boneDir).toBeTruthy();
          expect(socketConstraint?._swingFront).toBeTruthy();
          expect(socketConstraint?._swingRight).toBeTruthy();
          expect(socketConstraint?._swingUp).toBeTruthy();
          const [u, v] = readCrabSocketTangentCoordinates(
            bone.quaternion,
            rig.solver._invBindQuats[boneIndex]!,
            {
              _boneDir: socketConstraint!._boneDir!,
              _swingFront: socketConstraint!._swingFront!,
              _swingRight: socketConstraint!._swingRight!,
              _swingUp: socketConstraint!._swingUp!,
            },
          );
          const polarRadius = Math.hypot(u, v);
          maxSocketPolar = Math.max(maxSocketPolar, polarRadius);
          expect(polarRadius).toBeLessThanOrEqual(socketConstraint!._polar![1]! + 1e-5);
        }

        if (frame >= 1) {
          for (let index = 0; index < bones.length; index++) {
            const delta = bones[index]!.quaternion.angleTo(previousQuaternions[index]!);
            maxBoneDelta = Math.max(maxBoneDelta, delta);
            expect(delta, `${regime} dt=${dt} frame=${frame} bone=${bones[index]!.name}`)
              .toBeLessThanOrEqual(frameCap + 1e-5);
          }
        }

        previousQuaternions = bones.map((bone) => bone.quaternion.clone());
      }

      expect(maxBoneDelta).toBeLessThanOrEqual(frameCap + 1e-5);
      expect(maxSocketPolar).toBeLessThanOrEqual(0.34 + 1e-5);
    } finally {
      f.dispose();
    }
  });
});

describe('Gate C full-seven-frame-chain workspace audit (CRAB_IK_OPERATIONAL_LIMITS)', () => {
  it('certifies unit speed across all 5 operational hinges and evaluates both bind-reachable and inward stride targets', () => {
    const f = createShoreCrabFixture(41027);
    try {
      const crab = f.sim.entities[0]!;
      crab.state = 'foraging';
      crab.stateTimer = 30;
      crab.vx = 0.35;
      crab.vz = -0.16;

      for (let frame = 0; frame <= 30; frame++) {
        f.sim.update(1 / 60);
        crab.vx = 0.35;
        crab.vz = -0.16;
        crab.crabGaitPhase = frame * Math.PI * 2 / 120;
        f.renderer.update(1 / 60);
      }

      const node = f.nodes.get(crab.id)!;
      node.group.updateWorldMatrix(true, true);
      const rig = node.crabArticulation!;
      const solver = rig.solver;

      // Pick the leading-side pair-2 leg documented at crab_locomotion_spec.test.ts:957.
      const leg = rig.legs.find((candidate) => candidate.side === -1 && candidate.pairIndex === 2)!;
      const chain = solver.chains.find((entry) => entry.name === leg.chainName)!;
      const bones = chain.chain.map((boneIndex) => solver.skeleton.bones[boneIndex]!);
      const baselineQuaternions = bones.map((bone) => bone.quaternion.clone());

      const hingeJoints = ['dactylus', 'propodus', 'carpus', 'merus', 'basiischium'] as const;
      const hingeEntries = hingeJoints.map((jointName, arrayIndex) => {
        const jointIndex = arrayIndex + 1;
        const constraint = chain.constraints[jointIndex]!;
        const boneIndex = chain.chain[jointIndex]!;
        const authored = getCrabHingeConstraint(jointName, leg.side, true) as {
          min: number;
          max: number;
        };
        let min = constraint._limits?.[0] ?? authored.min;
        let max = constraint._limits?.[1] ?? authored.max;
        if (min > max) max += Math.PI * 2;
        const frame = {
          boneDirection: constraint._boneDir!,
          swingFront: constraint._swingFront!,
          swingRight: constraint._swingRight!,
          swingUp: constraint._swingUp!,
          bindRotation: solver._bindQuats[boneIndex]!,
          inverseBindRotation: solver._invBindQuats[boneIndex]!,
        };
        expect(
          hasUnitAngularSpeedSwingIntervalBound(frame, min, max),
          `${leg.chainName} ${jointName} interval crosses antipode`,
        ).toBe(true);
        const coordinate = readCrabHingeCoordinate(
          baselineQuaternions[jointIndex]!,
          frame,
          constraint._lastConstrainedAngle ?? (min + max) * 0.5,
        );
        return {
          bone: bones[jointIndex]!,
          baseline: baselineQuaternions[jointIndex]!,
          frame,
          min,
          max,
          coordinate,
          neutral: jointName === 'merus' || jointName === 'propodus' ? 1.5 * Math.PI : Math.PI * 2,
        };
      });

      const socketConstraint = chain.constraints[6]!;
      const socketBoneIndex = chain.chain[6]!;
      const polarMax = socketConstraint._polar![1]!;
      const socketFrame = {
        _boneDir: socketConstraint._boneDir!,
        _swingFront: socketConstraint._swingFront!,
        _swingRight: socketConstraint._swingRight!,
        _swingUp: socketConstraint._swingUp!,
      };
      const [u0, v0] = readCrabSocketTangentCoordinates(
        baselineQuaternions[6]!,
        solver._invBindQuats[socketBoneIndex]!,
        socketFrame,
      );

      const chainPositions = bones.map((bone) => bone.getWorldPosition(new THREE.Vector3()));
      const effectorOffset = chainPositions[0]!.distanceTo(leg.footTipGroup.getWorldPosition(new THREE.Vector3()));
      const leverArms = [1, 2, 3, 4, 5].map((jointIndex) => {
        let length = effectorOffset;
        for (let s = 0; s < jointIndex; s++) {
          length += chainPositions[s]!.distanceTo(chainPositions[s + 1]!);
        }
        return length;
      });
      let coxaLever = effectorOffset;
      for (let s = 0; s < 6; s++) {
        coxaLever += chainPositions[s]!.distanceTo(chainPositions[s + 1]!);
      }
      leverArms.push(coxaLever, coxaLever);

      const lower = [...hingeEntries.map((entry) => entry.min), -polarMax, -polarMax];
      const upper = [...hingeEntries.map((entry) => entry.max), polarMax, polarMax];
      const evaluate = (coordinates: number[]) => {
        hingeEntries.forEach((entry, index) => {
          entry.bone.quaternion.copy(
            writeCrabHingeCoordinate(entry.baseline, entry.frame, coordinates[index]!),
          );
        });
        bones[6]!.quaternion.copy(
          writeCrabSocketTangentCoordinates(
            baselineQuaternions[6]!,
            solver._bindQuats[socketBoneIndex]!,
            solver._invBindQuats[socketBoneIndex]!,
            socketFrame,
            coordinates[5]!,
            coordinates[6]!,
          ),
        );
        bones[6]!.parent!.updateWorldMatrix(true, true);
        const tip = leg.footTipGroup.getWorldPosition(new THREE.Vector3());
        return [tip.x, tip.y, tip.z] as const;
      };
      const projectDisk = (coordinates: number[]) => {
        const projected = coordinates.slice();
        const r = Math.hypot(projected[5]!, projected[6]!);
        if (r > polarMax && r > 1e-12) {
          projected[5] = projected[5]! * (polarMax / r);
          projected[6] = projected[6]! * (polarMax / r);
        }
        return projected;
      };
      const isBoxEmpty = (boxLower: number[], boxUpper: number[]) => {
        const ux = boxLower[5]! > 0 ? boxLower[5]! : boxUpper[5]! < 0 ? boxUpper[5]! : 0;
        const vy = boxLower[6]! > 0 ? boxLower[6]! : boxUpper[6]! < 0 ? boxUpper[6]! : 0;
        return Math.hypot(ux, vy) > polarMax + 1e-9;
      };

      const reachableSeed = [...hingeEntries.map((entry) => entry.neutral), 0, 0];
      const reachableTarget = evaluate(reachableSeed);
      const reachableResult = classifyJointLimitedWorkspaceTarget({
        target: reachableTarget,
        lower,
        upper,
        leverArms,
        coordinateSpeedBounds: [1, 1, 1, 1, 1, 1, 1],
        certificationBoundsVerified: true,
        scope: 'full-seven-frame-chain',
        projectCoordinates: projectDisk,
        isBoxEmpty,
        tolerance: 0.08,
        maxBoxes: 64,
        seedCoordinates: [reachableSeed],
        evaluate,
      });
      expect(reachableResult.scope).toBe('full-seven-frame-chain');
      expect(reachableResult.status).toBe('sample-feasible');
      expect(reachableResult.bestSampleResidual).toBeLessThan(1e-6);

      const frame30Target = leg.target.getWorldPosition(new THREE.Vector3());
      const runtimeSeed = [...hingeEntries.map((entry) => entry.coordinate), u0, v0];
      const inwardResult = classifyJointLimitedWorkspaceTarget({
        target: [frame30Target.x, frame30Target.y, frame30Target.z],
        lower,
        upper,
        leverArms,
        coordinateSpeedBounds: [1, 1, 1, 1, 1, 1, 1],
        certificationBoundsVerified: true,
        scope: 'full-seven-frame-chain',
        projectCoordinates: projectDisk,
        isBoxEmpty,
        tolerance: 0.08,
        maxBoxes: 512,
        seedCoordinates: [runtimeSeed],
        evaluate,
      });
      expect(inwardResult.scope).toBe('full-seven-frame-chain');
      expect(inwardResult.status).not.toBe('sample-feasible');
      expect(inwardResult.bestSampleResidual).toBeGreaterThan(0.08);
    } finally {
      f.dispose();
    }
  });
});
