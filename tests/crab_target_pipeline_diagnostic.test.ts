import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { MicroFaunaSimulation } from '../src/simulation/microFauna';
import { BoidSimulation4D } from '../src/simulation/boids4D';
import { MicroFaunaRenderer } from '../src/rendering/microFaunaRender';
import type { ProceduralFloraSimulation } from '../src/simulation/flora';
import { captureCrabSolverState } from './helpers/crabSolverState';
import { createIKSolver } from '../src/articulation/IKSolverFactory';
import { getCrabHingeConstraint } from '../src/articulation/CrabLegArticulation';
import { angularVelocityPositionJacobian, finiteDifferencePositionJacobian, hingeCoordinateAngularVelocityWorld, readCrabHingeCoordinate, writeCrabHingeCoordinate } from '../src/articulation/CrabHingeCoordinates';
import { buildDampedJacobianQP, solveBoxConstrainedQuadratic } from '../src/articulation/BoundedJacobianQP';
import { classifyJointLimitedWorkspaceTarget } from '../src/articulation/JointLimitedWorkspace';
import { hasUnitAngularSpeedSwingIntervalBound, readCrabHingeTwistCoordinate, writeCrabHingePose } from '../src/articulation/CrabHingeCoordinates';
import { screenCrabQpLeg, type CrabQpSolver } from './helpers/crabQpScreening';

type DiagnosticLeg = {
  side: number;
  pairIndex: number;
  chainName: string;
  target: THREE.Object3D;
  footTipGroup: THREE.Bone;
  merusBone: THREE.Bone;
  carpusBone: THREE.Bone;
  propodusBone: THREE.Bone;
  ankleGroup: THREE.Bone;
};

type DiagnosticRig = {
  legs: DiagnosticLeg[];
  _world: THREE.Vector3;
  clearFootTarget: (x: number, z: number, y: number, side: number) => void;
  setGroundTarget: (leg: DiagnosticLeg, localX: number, localZ: number, lift: number) => void;
  setSwingWorldTarget: (leg: DiagnosticLeg, x: number, z: number, lift: number, referenceY: number) => void;
  constrainTargetToActiveChain: (leg: DiagnosticLeg, lift: number) => void;
  resolveInterLegFootClearance: () => void;
  solver: { update: () => void; constraintsEnabler: boolean };
};

describe('Crab target pipeline diagnostics', () => {
  it.skip('traces flat-ground target projection and constrained solve without obstacles', () => {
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

      // Materialize the renderer's crab rig before installing diagnostic wrappers.
      renderer.update(1 / 60);
      const nodes = (renderer as unknown as {
        nodes: Map<string, {
          group: THREE.Group;
          crabArticulation?: { legs: DiagnosticLeg[]; solver: unknown };
        }>;
      }).nodes;
      const node = nodes.get(crab.id)!;
      const rig = node.crabArticulation as unknown as DiagnosticRig;
      const solverInternals = rig.solver as unknown as {
        setConfiguration: (options: { iterations: number; thresholdTargetSq: number; thresholdIterSqDist: number }) => void;
        constraintsEnabler: boolean;
        chains?: Array<{ name?: string; chain: number[]; target: THREE.Object3D; constraints: Array<{
          _limits?: number[] | null;
          _twist?: number[] | null;
          _lastConstrainedAngle?: number | null;
          _boneDir?: THREE.Vector3;
          _swingFront?: THREE.Vector3;
          _swingRight?: THREE.Vector3;
          _swingUp?: THREE.Vector3;
          _applyConstraintSwing?: (swing: THREE.Vector3) => void;
        } | null> }>;
      };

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

      let currentLeg: DiagnosticLeg | null = null;
      const groundOriginal = rig.setGroundTarget.bind(rig);
      rig.setGroundTarget = (leg, localX, localZ, lift) => {
        const previous = currentLeg;
        currentLeg = leg;
        try { groundOriginal(leg, localX, localZ, lift); } finally { currentLeg = previous; }
      };
      const swingOriginal = rig.setSwingWorldTarget.bind(rig);
      rig.setSwingWorldTarget = (leg, x, z, lift, referenceY) => {
        const previous = currentLeg;
        currentLeg = leg;
        try { swingOriginal(leg, x, z, lift, referenceY); } finally { currentLeg = previous; }
      };
      const clearOriginal = rig.clearFootTarget.bind(rig);
      rig.clearFootTarget = (x, z, y, side) => {
        clearOriginal(x, z, y, side);
        if (currentLeg && currentLeg.side === side) {
          recordWorld('after-obstacle-projection', currentLeg, rig._world);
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

      const pdAngleRequests: Array<{
        side: number; pair: number; wrapped: number; unwrapped: number;
        lastBefore: number | null; min: number; max: number; applied: number | null;
      }> = [];
      let capturePdRequests = true;
      const circle = Math.PI * 2;
      for (const leg of rig.legs) {
        const chain = solverInternals.chains?.find((entry) => entry.name === leg.chainName);
        const pd = chain?.constraints[1];
        if (!pd?._applyConstraintSwing || !pd._swingFront || !pd._swingRight || !pd._swingUp || !pd._limits) continue;
        const applyOriginal = pd._applyConstraintSwing.bind(pd);
        pd._applyConstraintSwing = (swing) => {
          if (capturePdRequests) {
            const projected = swing.clone();
            const dot = pd._swingFront!.dot(projected);
            if (Math.abs(dot) > 0.9999) projected.copy(pd._swingRight!);
            else projected.addScaledVector(pd._swingFront!, -dot);
            let wrapped = pd._swingRight!.angleTo(projected);
            if (pd._swingUp!.dot(projected) < 0) wrapped = circle - wrapped;
            const min = pd._limits![0];
            let max = pd._limits![1];
            if (min > max) max += circle;
            const lastBefore = pd._lastConstrainedAngle ?? null;
            const reference = lastBefore ?? (min + max) * 0.5;
            const unwrapped = wrapped + Math.round((reference - wrapped) / circle) * circle;
            applyOriginal(swing);
            pdAngleRequests.push({
              side: leg.side,
              pair: leg.pairIndex,
              wrapped: Number(wrapped.toFixed(6)),
              unwrapped: Number(unwrapped.toFixed(6)),
              lastBefore: lastBefore === null ? null : Number(lastBefore.toFixed(6)),
              min: Number(min.toFixed(6)),
              max: Number(max.toFixed(6)),
              applied: pd._lastConstrainedAngle === null || pd._lastConstrainedAngle === undefined
                ? null : Number(pd._lastConstrainedAngle.toFixed(6)),
            });
          } else {
            applyOriginal(swing);
          }
        };
      }

      renderer.update(1 / 60);
      capturePdRequests = false;

      // Controlled signed-angle sweep through each real production PD hinge.
      // The test synthesizes swing directions from the solver's own bind-frame
      // basis, then verifies the actual JCHinge clamp and unwrapped endpoint.
      const pdSignedAngleSweep: Array<{
        side: number; pair: number; requested: number; expected: number; applied: number;
        basisHandedness: number;
      }> = [];
      for (const leg of rig.legs) {
        const chain = solverInternals.chains?.find((entry) => entry.name === leg.chainName);
        const pd = chain?.constraints[1];
        if (!pd?._applyConstraintSwing || !pd._swingFront || !pd._swingRight || !pd._swingUp || !pd._limits) continue;
        const savedLastAngle = pd._lastConstrainedAngle ?? null;
        const front = pd._swingFront.clone();
        const right = pd._swingRight.clone();
        const up = pd._swingUp.clone();
        const min = pd._limits[0];
        let max = pd._limits[1];
        if (min > max) max += circle;
        const midpoint = (min + max) * 0.5;
        const basisHandedness = right.clone().cross(up).dot(front);
        expect(basisHandedness).toBeCloseTo(1, 5);
        const samples = [min - 0.1, min, min + 0.1, max - 0.1, max, max + 0.1];
        for (const requested of samples) {
          pd._lastConstrainedAngle = null;
          const swing = right.clone().applyAxisAngle(front, requested);
          pd._applyConstraintSwing(swing);
          const unwrapped = requested + Math.round((midpoint - requested) / circle) * circle;
          const expected = Math.max(min, Math.min(max, unwrapped));
          const applied = pd._lastConstrainedAngle ?? Number.NaN;
          expect(applied).toBeCloseTo(expected, 5);
          pdSignedAngleSweep.push({
            side: leg.side,
            pair: leg.pairIndex,
            requested: Number(requested.toFixed(6)),
            expected: Number(expected.toFixed(6)),
            applied: Number(applied.toFixed(6)),
            basisHandedness: Number(basisHandedness.toFixed(6)),
          });
        }
        pd._lastConstrainedAngle = savedLastAngle;
      }
      expect(pdSignedAngleSweep).toHaveLength(rig.legs.length * 6);

      // Validate the generalized coordinates against every real production
      // hinge. This uses the same bind-relative swing/twist decomposition as
      // the vendored solver, then computes a central-difference FK Jacobian
      // from controlled coordinate perturbations on the actual rig.
      const coordinateSolver = rig.solver as unknown as {
        skeleton: THREE.Skeleton;
        _bindQuats: THREE.Quaternion[];
        _invBindQuats: THREE.Quaternion[];
        constraintsEnabler: boolean;
        chains: Array<{
          name?: string;
          chain: number[];
          constraints: Array<{
            _limits?: number[] | null;
            _twist?: number[] | null;
            _lastConstrainedAngle?: number | null;
            _boneDir?: THREE.Vector3;
            _swingFront?: THREE.Vector3;
            _swingRight?: THREE.Vector3;
            _swingUp?: THREE.Vector3;
          } | null>;
        }>;
      };
      const productionHingeJacobianAudit: Array<{
        side: number;
        pair: number;
        coordinateRoundTripMaxRad: number;
        jacobianStepConvergenceMax: number;
        fixedFrontAxisErrorMax: number;
        quaternionTangentJacobianErrorMax: number;
        boneDirectionFrontDotMax: number;
        columnNorms: number[];
      }> = [];
      for (const leg of rig.legs) {
        const chain = coordinateSolver.chains.find((entry) => entry.name === leg.chainName);
        if (!chain) throw new Error(`Missing production IK chain ${leg.chainName}`);
        const entries = [1, 2, 3, 4].map((jointIndex) => {
          const constraint = chain.constraints[jointIndex];
          if (!constraint?._limits || !constraint._boneDir || !constraint._swingFront ||
              !constraint._swingRight || !constraint._swingUp) {
            throw new Error(`Missing hinge coordinate frame at ${leg.chainName} index ${jointIndex}`);
          }
          const boneIndex = chain.chain[jointIndex];
          const bone = coordinateSolver.skeleton.bones[boneIndex];
          const minimum = constraint._limits[0];
          let maximum = constraint._limits[1];
          if (minimum > maximum) maximum += Math.PI * 2;
          const reference = constraint._lastConstrainedAngle ?? (minimum + maximum) * 0.5;
          const frame = {
            boneDirection: constraint._boneDir,
            swingFront: constraint._swingFront,
            swingRight: constraint._swingRight,
            swingUp: constraint._swingUp,
            bindRotation: coordinateSolver._bindQuats[boneIndex],
            inverseBindRotation: coordinateSolver._invBindQuats[boneIndex],
          };
          const baselineRotation = bone.quaternion.clone();
          const coordinate = readCrabHingeCoordinate(baselineRotation, frame, reference);
          const reconstructed = writeCrabHingeCoordinate(baselineRotation, frame, coordinate);
          return {
            bone,
            frame,
            baselineRotation,
            coordinate,
            roundTripError: reconstructed.angleTo(baselineRotation),
          };
        });
        const coordinates = entries.map((entry) => entry.coordinate);
        const evaluate = (values: number[]) => {
          entries.forEach((entry, index) => {
            entry.bone.quaternion.copy(writeCrabHingeCoordinate(
              entry.baselineRotation, entry.frame, values[index]
            ));
          });
          node.group.updateWorldMatrix(true, true);
          return leg.footTipGroup.getWorldPosition(new THREE.Vector3());
        };
        const coarseJacobian = finiteDifferencePositionJacobian(evaluate, coordinates, 1e-4);
        const fineJacobian = finiteDifferencePositionJacobian(evaluate, coordinates, 5e-5);
        let jacobianStepConvergenceMax = 0;
        const columnNorms = coordinates.map((_, column) => {
          const delta = new THREE.Vector3(
            fineJacobian[0][column] - coarseJacobian[0][column],
            fineJacobian[1][column] - coarseJacobian[1][column],
            fineJacobian[2][column] - coarseJacobian[2][column],
          );
          jacobianStepConvergenceMax = Math.max(jacobianStepConvergenceMax, delta.length());
          return Math.hypot(
            fineJacobian[0][column],
            fineJacobian[1][column],
            fineJacobian[2][column],
          );
        });
        entries.forEach((entry) => entry.bone.quaternion.copy(entry.baselineRotation));
        node.group.updateWorldMatrix(true, true);
        const baselineTip = leg.footTipGroup.getWorldPosition(new THREE.Vector3());
        let fixedFrontAxisErrorMax = 0;
        let quaternionTangentJacobianErrorMax = 0;
        let boneDirectionFrontDotMax = 0;
        entries.forEach((entry, column) => {
          const parentQuaternion = new THREE.Quaternion();
          entry.bone.parent!.getWorldQuaternion(parentQuaternion);
          const pivot = entry.bone.getWorldPosition(new THREE.Vector3());
          const lever = baselineTip.clone().sub(pivot);
          const finiteDifferenceColumn = new THREE.Vector3(
            fineJacobian[0][column],
            fineJacobian[1][column],
            fineJacobian[2][column],
          );
          const fixedFrontAxis = entry.frame.swingFront.clone().applyQuaternion(parentQuaternion).normalize();
          const fixedFrontColumn = fixedFrontAxis.cross(lever.clone());
          fixedFrontAxisErrorMax = Math.max(
            fixedFrontAxisErrorMax,
            fixedFrontColumn.distanceTo(finiteDifferenceColumn),
          );
          boneDirectionFrontDotMax = Math.max(
            boneDirectionFrontDotMax,
            Math.abs(entry.frame.boneDirection.dot(entry.frame.swingFront)),
          );

          // The constraint's angle is not assumed to be a revolute angle about
          // swingFront. Recover the actual spatial angular tangent of the
          // bind-relative quaternion map, then use omega x lever arm.
          const step = 1e-4;
          const plusRotation = writeCrabHingeCoordinate(
            entry.baselineRotation, entry.frame, entry.coordinate + step
          );
          const minusRotation = writeCrabHingeCoordinate(
            entry.baselineRotation, entry.frame, entry.coordinate - step
          );
          const relativeDelta = plusRotation.multiply(minusRotation.invert()).normalize();
          if (relativeDelta.w < 0) relativeDelta.set(
            -relativeDelta.x, -relativeDelta.y, -relativeDelta.z, -relativeDelta.w
          );
          const vectorPart = new THREE.Vector3(relativeDelta.x, relativeDelta.y, relativeDelta.z);
          const angularSpeed = 2 * Math.atan2(vectorPart.length(), relativeDelta.w) / (2 * step);
          const angularVelocityWorld = vectorPart.normalize()
            .multiplyScalar(angularSpeed)
            .applyQuaternion(parentQuaternion);
          const tangentColumn = angularVelocityWorld.cross(lever);
          quaternionTangentJacobianErrorMax = Math.max(
            quaternionTangentJacobianErrorMax,
            tangentColumn.distanceTo(finiteDifferenceColumn),
          );
        });
        const coordinateRoundTripMaxRad = Math.max(...entries.map((entry) => entry.roundTripError));
        expect(coordinateRoundTripMaxRad, `hinge coordinate reconstruction error ${leg.chainName}`).toBeLessThan(1e-5);
        expect(jacobianStepConvergenceMax, `finite-difference Jacobian convergence ${leg.chainName}`).toBeLessThan(1e-3);
        expect(Number.isFinite(quaternionTangentJacobianErrorMax)).toBe(true);
        expect(fixedFrontAxisErrorMax, `fixed hinge-axis Jacobian mismatch ${leg.chainName}`).toBeLessThan(1e-4);
        expect(quaternionTangentJacobianErrorMax, `quaternion tangent Jacobian mismatch ${leg.chainName}`).toBeLessThan(1e-4);
        expect(columnNorms.every(Number.isFinite)).toBe(true);
        productionHingeJacobianAudit.push({
          side: leg.side,
          pair: leg.pairIndex,
          coordinateRoundTripMaxRad: Number(coordinateRoundTripMaxRad.toFixed(9)),
          jacobianStepConvergenceMax: Number(jacobianStepConvergenceMax.toFixed(9)),
          fixedFrontAxisErrorMax: Number(fixedFrontAxisErrorMax.toFixed(9)),
          quaternionTangentJacobianErrorMax: Number(quaternionTangentJacobianErrorMax.toFixed(9)),
          boneDirectionFrontDotMax: Number(boneDirectionFrontDotMax.toFixed(6)),
          columnNorms: columnNorms.map((value) => Number(value.toFixed(6))),
        });
      }
      expect(productionHingeJacobianAudit).toHaveLength(rig.legs.length);

      // Test-only QP refinement from the identical production CCD pose and
      // target snapshot. This is not yet a fair solver replacement benchmark:
      // it measures whether the verified hinge coordinates and FK Jacobian
      // can reduce residuals locally without violating configured limits.
      const qpBaselineSnapshot = captureCrabSolverState(
        node.group,
        rig.legs.map((leg) => leg.target),
        coordinateSolver,
      );
      const qpCandidateResults: Array<{
        side: number;
        pair: number;
        baselineResidual: number;
        refinedResidual: number;
        acceptedSteps: number;
        maxBoundViolation: number;
        finalCoordinates: number[];
      }> = [];
      for (const leg of rig.legs) {
        qpBaselineSnapshot.restore();
        const chain = coordinateSolver.chains.find((entry) => entry.name === leg.chainName)!;
        const entries = [1, 2, 3, 4].map((jointIndex) => {
          const constraint = chain.constraints[jointIndex]!;
          const boneIndex = chain.chain[jointIndex];
          const bone = coordinateSolver.skeleton.bones[boneIndex];
          const minimum = constraint._limits![0];
          let maximum = constraint._limits![1];
          if (minimum > maximum) maximum += Math.PI * 2;
          const reference = constraint._lastConstrainedAngle ?? (minimum + maximum) * 0.5;
          const frame = {
            boneDirection: constraint._boneDir!,
            swingFront: constraint._swingFront!,
            swingRight: constraint._swingRight!,
            swingUp: constraint._swingUp!,
            bindRotation: coordinateSolver._bindQuats[boneIndex],
            inverseBindRotation: coordinateSolver._invBindQuats[boneIndex],
          };
          const baselineRotation = bone.quaternion.clone();
          return {
            bone, frame, baselineRotation,
            coordinate: readCrabHingeCoordinate(baselineRotation, frame, reference),
            minimum, maximum,
          };
        });
        let coordinates = entries.map((entry) => entry.coordinate);
        const target = leg.target.getWorldPosition(new THREE.Vector3());
        const evaluate = (values: number[]) => {
          entries.forEach((entry, index) => {
            entry.bone.quaternion.copy(writeCrabHingeCoordinate(
              entry.baselineRotation, entry.frame, values[index]
            ));
          });
          node.group.updateWorldMatrix(true, true);
          return leg.footTipGroup.getWorldPosition(new THREE.Vector3());
        };
        let residual = evaluate(coordinates).distanceTo(target);
        const baselineResidual = residual;
        let acceptedSteps = 0;
        let previousStep = [0, 0, 0, 0];
        const trustRadius = 0.10;
        for (let iteration = 0; iteration < 24 && residual > 0.01; iteration++) {
          const tip = evaluate(coordinates);
          const error = target.clone().sub(tip);
          const pivotsWorld = entries.map((entry) => entry.bone.getWorldPosition(new THREE.Vector3()));
          const angularVelocitiesWorld = entries.map((entry, index) => {
            const parentQuaternion = new THREE.Quaternion();
            entry.bone.parent!.getWorldQuaternion(parentQuaternion);
            return hingeCoordinateAngularVelocityWorld(
              entry.baselineRotation,
              entry.frame,
              coordinates[index],
              parentQuaternion,
            );
          });
          const jacobian = angularVelocityPositionJacobian(tip, pivotsWorld, angularVelocitiesWorld);
          const lower = entries.map((entry, index) =>
            Math.max(entry.minimum - coordinates[index], -trustRadius)
          );
          const upper = entries.map((entry, index) =>
            Math.min(entry.maximum - coordinates[index], trustRadius)
          );
          const qp = buildDampedJacobianQP({
            jacobian,
            error: error.toArray(),
            damping: 0.04,
            continuityWeight: 0.01,
            previousStep,
            lower,
            upper,
          });
          const delta = solveBoxConstrainedQuadratic(qp).solution;
          let accepted = false;
          for (const alpha of [1, 0.5, 0.25, 0.125]) {
            const candidate = coordinates.map((value, index) => value + alpha * delta[index]);
            const candidateResidual = evaluate(candidate).distanceTo(target);
            if (candidateResidual < residual - 1e-8) {
              coordinates = candidate;
              previousStep = delta.map((value) => value * alpha);
              residual = candidateResidual;
              acceptedSteps++;
              accepted = true;
              break;
            }
          }
          if (!accepted) {
            evaluate(coordinates);
            break;
          }
        }
        evaluate(coordinates);
        const maxBoundViolation = Math.max(...entries.map((entry, index) =>
          Math.max(entry.minimum - coordinates[index], coordinates[index] - entry.maximum, 0)
        ));
        expect(maxBoundViolation, `QP joint-limit violation ${leg.chainName}`).toBeLessThan(1e-6);
        expect(Number.isFinite(residual), `QP residual must remain finite ${leg.chainName}`).toBe(true);
        qpCandidateResults.push({
          side: leg.side,
          pair: leg.pairIndex,
          baselineResidual: Number(baselineResidual.toFixed(6)),
          refinedResidual: Number(residual.toFixed(6)),
          acceptedSteps,
          maxBoundViolation: Number(maxBoundViolation.toFixed(9)),
          finalCoordinates: coordinates.slice(),
        });
      }
      qpBaselineSnapshot.restore();
      expect(qpCandidateResults).toHaveLength(rig.legs.length);

      // Gate C: eight-coordinate distal workspace search: four production
      // swing coordinates plus four independently bounded bind-relative twists.
      // Each swing interval is checked against the orthonormal bind-frame
      // conditions and its antipodal singularity. Twist is a pure unit-speed
      // rotation about boneDirection. Only after every swing interval passes
      // may the classifier use the resulting conservative displacement bound.
      // This remains a fixed-proximal-pose classification, not whole-leg reachability.
      const workspaceSnapshot = captureCrabSolverState(
        node.group,
        rig.legs.map((leg) => leg.target),
        coordinateSolver,
      );
      const jointLimitedWorkspace: Array<{
        side: number;
        pair: number;
        status: string;
        bestSampleResidual: number;
        certifiedDistanceLowerBound: number;
        boxesVisited: number;
        unresolvedBoxes: number;
        seedCount: number;
        seedResiduals: number[];
      }> = [];
      const workspaceCircle = Math.PI * 2;
      for (const leg of rig.legs) {
        workspaceSnapshot.restore();
        node.group.updateWorldMatrix(true, true);
        const chain = coordinateSolver.chains.find((entry) => entry.name === leg.chainName);
        if (!chain) throw new Error(`Missing workspace chain ${leg.chainName}`);
        const entries = [1, 2, 3, 4].map((jointIndex) => {
          const constraint = chain.constraints[jointIndex];
          if (!constraint?._limits || !constraint._twist || !constraint._boneDir ||
              !constraint._swingFront || !constraint._swingRight || !constraint._swingUp) {
            throw new Error(`Missing workspace hinge frame or twist limits ${leg.chainName} index ${jointIndex}`);
          }
          const boneIndex = chain.chain[jointIndex];
          const bone = coordinateSolver.skeleton.bones[boneIndex];
          const minimum = constraint._limits[0];
          let maximum = constraint._limits[1];
          if (minimum > maximum) maximum += workspaceCircle;
          const twistMinimum = constraint._twist[0];
          let twistMaximum = constraint._twist[1];
          if (twistMinimum > twistMaximum) twistMaximum += workspaceCircle;
          const swingReference = constraint._lastConstrainedAngle ?? (minimum + maximum) * 0.5;
          const twistReference = (twistMinimum + twistMaximum) * 0.5;
          const frame = {
            boneDirection: constraint._boneDir,
            swingFront: constraint._swingFront,
            swingRight: constraint._swingRight,
            swingUp: constraint._swingUp,
            bindRotation: coordinateSolver._bindQuats[boneIndex],
            inverseBindRotation: coordinateSolver._invBindQuats[boneIndex],
          };
          const baselineRotation = bone.quaternion.clone();
          return {
            bone,
            frame,
            baselineRotation,
            swingCoordinate: readCrabHingeCoordinate(baselineRotation, frame, swingReference),
            twistCoordinate: readCrabHingeTwistCoordinate(baselineRotation, frame, twistReference),
            swingMinimum: minimum,
            swingMaximum: maximum,
            twistMinimum,
            twistMaximum,
          };
        });
        const chainPositions = chain.chain.map((boneIndex) =>
          coordinateSolver.skeleton.bones[boneIndex].getWorldPosition(new THREE.Vector3())
        );
        const effectorOffset = chainPositions[0].distanceTo(
          leg.footTipGroup.getWorldPosition(new THREE.Vector3())
        );
        const leverArms = entries.map((_, index) => {
          let length = effectorOffset;
          for (let segment = 0; segment <= index; segment++) {
            length += chainPositions[segment].distanceTo(chainPositions[segment + 1]);
          }
          return length;
        });
        const swingLower = entries.map((entry) => entry.swingMinimum);
        const swingUpper = entries.map((entry) => entry.swingMaximum);
        const twistLower = entries.map((entry) => entry.twistMinimum);
        const twistUpper = entries.map((entry) => entry.twistMaximum);
        const lower = [...swingLower, ...twistLower];
        const upper = [...swingUpper, ...twistUpper];
        const swingSpeedBoundsVerified = entries.every((entry) =>
          hasUnitAngularSpeedSwingIntervalBound(
            entry.frame,
            entry.swingMinimum,
            entry.swingMaximum,
          )
        );
        expect(swingSpeedBoundsVerified, `Swing interval crosses antipodal singularity for ${leg.chainName}`)
          .toBe(true);
        // Both swing and twist are unit angular-speed coordinates away from
        // the checked swing antipode; the same pivot-to-effector path bound
        // therefore applies to both coordinate blocks.
        const coordinateLeverArms = [...leverArms, ...leverArms];
        const baselineSwing = entries.map((entry) => entry.swingCoordinate);
        const baselineTwist = entries.map((entry) => entry.twistCoordinate);
        const baselineCoordinates = [...baselineSwing, ...baselineTwist];
        const qpSwing = qpCandidateResults.find((entry) =>
          entry.side === leg.side && entry.pair === leg.pairIndex
        )?.finalCoordinates;
        const seedCoordinates: number[][] = [
          baselineCoordinates,
          ...(qpSwing ? [[...qpSwing, ...baselineTwist]] : []),
        ];
        // Probe both ends of each narrow twist interval independently, plus
        // the two jointwise extreme corners. These are valid bounded poses.
        for (let index = 0; index < 4; index++) {
          const atMinimum = baselineCoordinates.slice();
          atMinimum[index + 4] = twistLower[index];
          seedCoordinates.push(atMinimum);
          const atMaximum = baselineCoordinates.slice();
          atMaximum[index + 4] = twistUpper[index];
          seedCoordinates.push(atMaximum);
        }
        seedCoordinates.push([...baselineSwing, ...twistLower]);
        seedCoordinates.push([...baselineSwing, ...twistUpper]);

        const evaluate = (values: number[]) => {
          entries.forEach((entry, index) => {
            entry.bone.quaternion.copy(writeCrabHingePose(
              entry.baselineRotation,
              entry.frame,
              values[index],
              values[index + 4],
            ));
          });
          node.group.updateWorldMatrix(true, true);
          return leg.footTipGroup.getWorldPosition(new THREE.Vector3()).toArray() as [number, number, number];
        };
        const target = leg.target.getWorldPosition(new THREE.Vector3()).toArray() as [number, number, number];
        const workspace = classifyJointLimitedWorkspaceTarget({
          target,
          lower,
          upper,
          leverArms: coordinateLeverArms,
          coordinateSpeedBounds: new Array<number>(8).fill(1),
          certificationBoundsVerified: swingSpeedBoundsVerified,
          seedCoordinates,
          tolerance: 0.08,
          maxBoxes: 1024,
          minCoordinateContribution: 0.005,
          evaluate,
        });
        expect(Number.isFinite(workspace.bestSampleResidual)).toBe(true);
        if (workspace.status === 'certified-infeasible') {
          expect(workspace.certifiedDistanceLowerBound).toBeGreaterThan(0.08);
        }
        jointLimitedWorkspace.push({
          side: leg.side,
          pair: leg.pairIndex,
          status: workspace.status,
          bestSampleResidual: Number(workspace.bestSampleResidual.toFixed(6)),
          certifiedDistanceLowerBound: Number(workspace.certifiedDistanceLowerBound.toFixed(6)),
          boxesVisited: workspace.boxesVisited,
          unresolvedBoxes: workspace.unresolvedBoxes,
          seedCount: seedCoordinates.length,
          seedResiduals: seedCoordinates.map((values) => {
            const point = evaluate(values);
            return Number(Math.hypot(
              point[0] - target[0], point[1] - target[1], point[2] - target[2]
            ).toFixed(6));
          }),
        });
      }
      workspaceSnapshot.restore();
      expect(jointLimitedWorkspace).toHaveLength(rig.legs.length);

      const jointState = rig.legs.map((leg) => {
        const chain = solverInternals.chains?.find((entry) => entry.name === leg.chainName);
        const bones = [leg.merusBone, leg.carpusBone, leg.propodusBone, leg.ankleGroup];
        return {
          side: leg.side,
          pair: leg.pairIndex,
          localRotations: bones.map((bone) => ({
            name: bone.name,
            quaternion: [bone.quaternion.x, bone.quaternion.y, bone.quaternion.z, bone.quaternion.w].map((v) => Number(v.toFixed(5))),
          })),
          constraints: chain?.constraints.map((constraint) => constraint ? {
            limits: constraint._limits?.map((v) => Number(v.toFixed(5))) ?? null,
            lastAngle: constraint._lastConstrainedAngle === null || constraint._lastConstrainedAngle === undefined ? null : Number(constraint._lastConstrainedAngle.toFixed(5)),
            boneDir: constraint._boneDir?.toArray().map((v) => Number(v.toFixed(5))) ?? null,
            swingFront: constraint._swingFront?.toArray().map((v) => Number(v.toFixed(5))) ?? null,
            swingRight: constraint._swingRight?.toArray().map((v) => Number(v.toFixed(5))) ?? null,
            swingUp: constraint._swingUp?.toArray().map((v) => Number(v.toFixed(5))) ?? null,
          } : null) ?? [],
        };
      });
      const residuals = rig.legs.map((leg) => ({
        side: leg.side,
        pair: leg.pairIndex,
        target: leg.target.getWorldPosition(new THREE.Vector3()).toArray().map((v) => Number(v.toFixed(5))),
        tip: leg.footTipGroup.getWorldPosition(new THREE.Vector3()).toArray().map((v) => Number(v.toFixed(5))),
        // Keep full diagnostic precision: the paired restore replay is compared
        // against this baseline and must not inherit display-rounding error.
        residual: Number(leg.target.getWorldPosition(new THREE.Vector3()).distanceTo(
          leg.footTipGroup.getWorldPosition(new THREE.Vector3())
        ).toFixed(8)),
      }));

      // One canonical snapshot/restore path is shared by every paired solver
      // trial. It includes the complete rig pose, target transforms, hinge
      // arrays and unwrapped-angle history, plus the solver enable state.
      const solverStateSnapshot = captureCrabSolverState(
        node.group,
        rig.legs.map((leg) => leg.target),
        solverInternals,
      );
      const restoreConstrainedState = () => solverStateSnapshot.restore();

      // Diagnostic counterfactual only: retain the same targets, restore the
      // original constrained pose after this pass, and never carry its state
      // into the one-hinge trials.
      solverInternals.constraintsEnabler = false;
      solverOriginal();
      node.group.updateWorldMatrix(true, true);
      const unconstrainedResiduals = rig.legs.map((leg) => ({
        side: leg.side,
        pair: leg.pairIndex,
        residual: Number(leg.target.getWorldPosition(new THREE.Vector3()).distanceTo(
          leg.footTipGroup.getWorldPosition(new THREE.Vector3())
        ).toFixed(5)),
      }));
      restoreConstrainedState();

      // One-at-a-time hinge ablation from the identical constrained pose and
      // unwrapped-angle state. Exactly one hinge is disabled per trial.
      const singleHingeAblations: Array<{ side: number; pair: number; jointIndex: number; baseline: number; ablated: number; improvement: number }> = [];
      for (const leg of rig.legs) {
        const chain = solverInternals.chains?.find((entry) => entry.name === leg.chainName);
        if (!chain) continue;
        for (let jointIndex = 1; jointIndex < chain.constraints.length; jointIndex++) {
          const constraint = chain.constraints[jointIndex];
          if (!constraint) continue;
          restoreConstrainedState();
          const baseline = leg.target.getWorldPosition(new THREE.Vector3()).distanceTo(
            leg.footTipGroup.getWorldPosition(new THREE.Vector3())
          );
          chain.constraints[jointIndex] = null;
          solverOriginal();
          node.group.updateWorldMatrix(true, true);
          const ablated = leg.target.getWorldPosition(new THREE.Vector3()).distanceTo(
            leg.footTipGroup.getWorldPosition(new THREE.Vector3())
          );
          singleHingeAblations.push({
            side: leg.side,
            pair: leg.pairIndex,
            jointIndex,
            baseline: Number(baseline.toFixed(5)),
            ablated: Number(ablated.toFixed(5)),
            improvement: Number((baseline - ablated).toFixed(5)),
          });
        }
      }
      restoreConstrainedState();

      // Isolate the two independent PD constraint components. The vendor
      // JCHinge always projects onto its hinge plane; _limits controls the
      // angular arc and _twist controls axial rotation independently.
      const pdComponentAblations: Array<{ side: number; pair: number; baseline: number; noTwist: number; noSwingLimits: number }> = [];
      for (const leg of rig.legs) {
        const chain = solverInternals.chains?.find((entry) => entry.name === leg.chainName);
        const pd = chain?.constraints[1];
        if (!chain || !pd) continue;
        restoreConstrainedState();
        const baseline = leg.target.getWorldPosition(new THREE.Vector3()).distanceTo(
          leg.footTipGroup.getWorldPosition(new THREE.Vector3())
        );
        const savedTwist = pd._twist?.slice() ?? null;
        pd._twist = null;
        solverOriginal();
        node.group.updateWorldMatrix(true, true);
        const noTwist = leg.target.getWorldPosition(new THREE.Vector3()).distanceTo(
          leg.footTipGroup.getWorldPosition(new THREE.Vector3())
        );
        restoreConstrainedState();
        const restoredPd = chain.constraints[1]!;
        const savedLimits = restoredPd._limits?.slice() ?? null;
        restoredPd._limits = null;
        solverOriginal();
        node.group.updateWorldMatrix(true, true);
        const noSwingLimits = leg.target.getWorldPosition(new THREE.Vector3()).distanceTo(
          leg.footTipGroup.getWorldPosition(new THREE.Vector3())
        );
        pdComponentAblations.push({
          side: leg.side,
          pair: leg.pairIndex,
          baseline: Number(baseline.toFixed(5)),
          noTwist: Number(noTwist.toFixed(5)),
          noSwingLimits: Number(noSwingLimits.toFixed(5)),
        });
        restoreConstrainedState();
      }
      restoreConstrainedState();

      // Gate B screening comparison: production CCD and vendored FABRIK
      // receive the same skeleton, target objects, pose and hinge history.
      // This is one deterministic start (a screening result, not acceptance);
      // the full gate still requires additional independent starts.
      const productionChains = solverInternals.chains ?? [];
      const fabrik = createIKSolver(
        (solverInternals as unknown as { skeleton: THREE.Skeleton }).skeleton,
        'fabrik',
        {
          iterations: 192,
          thresholdTargetSq: 0.0009,
          thresholdIterSqDist: 0.000001,
          constraintsEnabler: true,
        },
      ) as unknown as {
        update: () => number;
        setConfiguration: (options: { iterations: number; thresholdTargetSq: number; thresholdIterSqDist: number }) => void;
        constraintsEnabler: boolean;
        chains: Array<{
          name: string;
          chain: number[];
          target: THREE.Object3D;
          constraints: Array<{
            _limits?: number[] | null;
            _twist?: number[] | null;
            _lastConstrainedAngle?: number | null;
          } | null>;
        }>;
        createChain: (chain: number[], constraints: Array<Record<string, unknown> | null>, target: THREE.Object3D, name: string) => void;
      };
      for (const sourceChain of productionChains) {
        const leg = rig.legs.find((entry) => entry.chainName === sourceChain.name);
        if (!leg) throw new Error(`Missing leg for IK chain ${sourceChain.name}`);
        fabrik.createChain(
          sourceChain.chain,
          [
            null,
            getCrabHingeConstraint('dactylus', leg.side as -1 | 1, true),
            getCrabHingeConstraint('propodus', leg.side as -1 | 1, true),
            getCrabHingeConstraint('carpus', leg.side as -1 | 1, true),
            getCrabHingeConstraint('merus', leg.side as -1 | 1, true),
          ],
          sourceChain.target,
          sourceChain.name,
        );
        const candidateChain = fabrik.chains.find((entry) => entry.name === sourceChain.name)!;
        candidateChain.constraints.forEach((constraint, index) => {
          const source = sourceChain.constraints[index];
          if (constraint && source) {
            constraint._limits = source._limits?.slice() ?? null;
            constraint._twist = source._twist?.slice() ?? null;
            constraint._lastConstrainedAngle = source._lastConstrainedAngle ?? null;
          }
        });
      }

      const ccdSnapshot = captureCrabSolverState(node.group, rig.legs.map((leg) => leg.target), solverInternals);
      const fabrikSnapshot = captureCrabSolverState(node.group, rig.legs.map((leg) => leg.target), fabrik);
      const referenceSegmentLengths = productionChains.map((chain) => {
        const points = chain.chain.map((boneIndex) => {
          const point = new THREE.Vector3();
          (solverInternals as unknown as { skeleton: THREE.Skeleton }).skeleton.bones[boneIndex].getWorldPosition(point);
          return point;
        });
        return { name: chain.name, lengths: points.slice(0, -1).map((point, index) => point.distanceTo(points[index + 1])) };
      });
      const measureSolver = (
        algorithm: 'ccd' | 'fabrik',
        update: () => number,
        restore: () => void,
        configure: () => void,
      ) => {
        restore();
        // Restoring the snapshot reinstates the solver's original production
        // settings; apply the controlled budget only after that restoration.
        configure();
        const started = performance.now();
        const iterations = update();
        const elapsedMs = performance.now() - started;
        node.group.updateWorldMatrix(true, true);
        const perLeg = rig.legs.map((leg) => ({
          side: leg.side,
          pair: leg.pairIndex,
          residual: leg.target.getWorldPosition(new THREE.Vector3()).distanceTo(
            leg.footTipGroup.getWorldPosition(new THREE.Vector3())
          ),
        }));
        const segmentErrors = productionChains.map((chain) => {
          const reference = referenceSegmentLengths.find((entry) => entry.name === chain.name)!;
          const points = chain.chain.map((boneIndex) => {
            const point = new THREE.Vector3();
            (solverInternals as unknown as { skeleton: THREE.Skeleton }).skeleton.bones[boneIndex].getWorldPosition(point);
            return point;
          });
          return points.slice(0, -1).map((point, index) => Math.abs(point.distanceTo(points[index + 1]) - reference.lengths[index]));
        }).flat();
        const candidateChains = algorithm === 'ccd' ? productionChains : fabrik.chains;
        const hingeViolations = candidateChains.flatMap((chain) => chain.constraints.map((constraint) => {
          if (!constraint?._limits || constraint._lastConstrainedAngle === null || constraint._lastConstrainedAngle === undefined) return 0;
          const [minimum, rawMaximum] = constraint._limits;
          const maximum = minimum > rawMaximum ? rawMaximum + Math.PI * 2 : rawMaximum;
          let angle = constraint._lastConstrainedAngle;
          if (minimum > rawMaximum && angle < minimum) angle += Math.PI * 2;
          return Math.max(0, minimum - angle, angle - maximum);
        }));
        const errors = perLeg.map((entry) => entry.residual);
        return {
          algorithm,
          iterations,
          elapsedMs: Number(elapsedMs.toFixed(3)),
          meanResidual: Number((errors.reduce((sum, value) => sum + value, 0) / errors.length).toFixed(6)),
          maxResidual: Number(Math.max(...errors).toFixed(6)),
          perLeg: perLeg.map((entry) => ({ ...entry, residual: Number(entry.residual.toFixed(6)) })),
          maxSegmentLengthError: Number(Math.max(0, ...segmentErrors).toFixed(8)),
          maxHingeLimitViolation: Number(Math.max(0, ...hingeViolations).toFixed(8)),
        };
      };
      // Force identical iteration budgets. The vendor solvers normally stop
      // early on their own movement heuristic, which makes their returned
      // iteration counts incomparable. A negative movement threshold keeps
      // each outer iteration active; a zero target threshold avoids an
      // algorithm-specific early target exit. Timings remain wall-clock
      // observations, not equal-operation counts.
      const pairedSolverScreening = [1, 8, 32, 192].flatMap((budget) => {
        const configuration = {
          iterations: budget,
          thresholdTargetSq: 0,
          thresholdIterSqDist: -1,
        };
        solverInternals.setConfiguration(configuration);
        fabrik.setConfiguration(configuration);
        return [
          measureSolver(
            'ccd',
            () => (solverOriginal as unknown as () => number)(),
            () => ccdSnapshot.restore(),
            () => solverInternals.setConfiguration(configuration),
          ),
          measureSolver(
            'fabrik',
            () => fabrik.update(),
            () => fabrikSnapshot.restore(),
            () => fabrik.setConfiguration(configuration),
          ),
        ].map((entry) => ({ ...entry, iterationBudget: budget }));
      });
      // Every paired trial uses the same eight effectors and restored pose,
      // targets and hinge history. Both implementations must preserve bone
      // segment lengths and remain inside the configured hinge intervals.
      expect(pairedSolverScreening).toHaveLength(8);
      expect(pairedSolverScreening.every((entry) =>
        entry.iterations === entry.iterationBudget &&
        entry.perLeg.length === 8 &&
        Number.isFinite(entry.meanResidual) &&
        Number.isFinite(entry.maxResidual) &&
        Number.isFinite(entry.maxSegmentLengthError) &&
        Number.isFinite(entry.maxHingeLimitViolation)
      )).toBe(true);
      expect(pairedSolverScreening.every((entry) =>
        entry.maxSegmentLengthError < 1e-6 &&
        entry.maxHingeLimitViolation < 1e-6
      )).toBe(true);
      ccdSnapshot.restore();
      fabrikSnapshot.restore();

      // Replay the exact production solve from the captured state. A paired
      // benchmark is invalid unless restoring the complete pose, targets and
      // hinge history reproduces the original per-leg residuals.
      solverOriginal();
      node.group.updateWorldMatrix(true, true);
      const baselineReplayResiduals = rig.legs.map((leg) => ({
        side: leg.side,
        pair: leg.pairIndex,
        residual: Number(leg.target.getWorldPosition(new THREE.Vector3()).distanceTo(
          leg.footTipGroup.getWorldPosition(new THREE.Vector3())
        ).toFixed(8)),
      }));
      expect(baselineReplayResiduals).toHaveLength(residuals.length);
      baselineReplayResiduals.forEach((entry, index) => {
        expect(entry.side).toBe(residuals[index].side);
        expect(entry.pair).toBe(residuals[index].pair);
        expect(entry.residual).toBeCloseTo(residuals[index].residual, 5);
      });

      process.stdout.write('[CRAB_TARGET_PIPELINE_DIAGNOSTIC] ' + JSON.stringify({
        stages, residuals, baselineReplayResiduals, jointState, unconstrainedResiduals, singleHingeAblations, pdComponentAblations, pdAngleRequests, pdSignedAngleSweep, productionHingeJacobianAudit, qpCandidateResults, jointLimitedWorkspace, pairedSolverScreening,
      }) + '\\n');
      expect(stages.length).toBeGreaterThan(0);
      expect(residuals.every((entry) => Number.isFinite(entry.residual))).toBe(true);
      expect(unconstrainedResiduals.every((entry) => Number.isFinite(entry.residual))).toBe(true);
    } finally {
      renderer.destroy();
      Math.random = originalRandom;
    }
  });
});

describe('Crab QP multi-pose screening', () => {
  it('screens the constrained analytic QP across gait poses including frame 52', () => {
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
    sim.setPopulationCounts({ crabs: 2, snails: 0, shrimp: 0, medusae: 0 });
    const renderer = new MicroFaunaRenderer(new THREE.Scene(), sim);

    try {
      const crab = sim.entities.find((entity) => entity.species === 'shore_crab')!;
      crab.rotationY = 0;
      crab.state = 'foraging';
      crab.stateTimer = 30;
      crab.vx = 0.3;
      crab.vz = 0.1;
      renderer.update(1 / 60); // Materialise the renderer-owned crab articulation rig.
      const nodes = (renderer as unknown as {
        nodes: Map<string, {
          group: THREE.Group;
          crabArticulation?: { legs: DiagnosticLeg[]; skeleton: THREE.Skeleton; solver: unknown };
        }>;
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
      const sampleFrames = [0, 26, 52, 78];
      let frame51BoneQuaternions: THREE.Quaternion[] | null = null;
      let frame51ConstraintAngles: Array<Array<number | null>> | null = null;
      const snapshots: Array<{
        frame: number;
        restore: () => void;
        baselineResiduals: number[];
      }> = [];
      for (let frame = 0; frame <= 78; frame++) {
        crab.crabGaitPhase = frame * 0.11;
        renderer.update(1 / 60);
        if (frame === 51) {
          frame51BoneQuaternions = rig.skeleton.bones.map((bone) => bone.quaternion.clone());
          frame51ConstraintAngles = solver.chains.map((chain) =>
            chain.constraints.map((constraint) => constraint?._lastConstrainedAngle ?? null)
          );
        }
        if (!sampleFrames.includes(frame)) continue;
        node.group.updateWorldMatrix(true, true);
        const baselineResiduals = rig.legs.map((leg) =>
          leg.target.getWorldPosition(new THREE.Vector3())
            .distanceTo(leg.footTipGroup.getWorldPosition(new THREE.Vector3()))
        );
        const snapshot = captureCrabSolverState(
          node.group,
          rig.legs.map((leg) => leg.target),
          solver,
        );
        snapshot.restore();
        const replayResiduals = rig.legs.map((leg) =>
          leg.target.getWorldPosition(new THREE.Vector3())
            .distanceTo(leg.footTipGroup.getWorldPosition(new THREE.Vector3()))
        );
        replayResiduals.forEach((residual, index) => {
          expect(residual, `frame ${frame} baseline replay leg ${index}`).toBeCloseTo(baselineResiduals[index], 6);
        });
        snapshots.push({ frame, restore: snapshot.restore, baselineResiduals });
      }

      const results: Array<{
        frame: number;
        side: number;
        pair: number;
        baselineResidual: number;
        refinedResidual: number;
        acceptedSteps: number;
        iterations: number;
        maxBoundViolation: number;
        maxKktResidual: number;
      }> = [];
      for (const pose of snapshots) {
        for (const leg of rig.legs) {
          pose.restore();
          const result = screenCrabQpLeg(node.group, leg, solver);
          expect(result.maxBoundViolation, `frame ${pose.frame} bound violation ${leg.chainName}`).toBeLessThan(1e-6);
          expect(result.maxKktResidual, `frame ${pose.frame} KKT residual ${leg.chainName}`).toBeLessThan(1e-6);
          expect(result.maxJacobianError, `frame ${pose.frame} Jacobian error ${leg.chainName}`).toBeLessThan(1e-4);
          expect(Number.isFinite(result.refinedResidual)).toBe(true);
          results.push({ frame: pose.frame, ...result });
        }
        pose.restore();
      }
      const byFrame = sampleFrames.map((frame) => {
        const samples = results.filter((entry) => entry.frame === frame);
        return {
          frame,
          legs: samples.length,
          baselineMean: samples.reduce((sum, entry) => sum + entry.baselineResidual, 0) / samples.length,
          refinedMean: samples.reduce((sum, entry) => sum + entry.refinedResidual, 0) / samples.length,
          baselineWorst: Math.max(...samples.map((entry) => entry.baselineResidual)),
          refinedWorst: Math.max(...samples.map((entry) => entry.refinedResidual)),
          maxKktResidual: Math.max(...samples.map((entry) => entry.maxKktResidual)),
        };
      });
      process.stdout.write('[CRAB_QP_MULTI_POSE] ' + JSON.stringify({ byFrame, results }) + '\\n');
      expect(snapshots.map((pose) => pose.frame)).toEqual(sampleFrames);
      expect(results).toHaveLength(sampleFrames.length * rig.legs.length);

      // Temporal continuity trial: retain frame-52 root and targets, but start
      // from the frame-51 joint pose. The 0.30 rad cumulative cap is borrowed
      // from the existing adjacent-frame acceptance bound, not claimed as a
      // measured biological velocity.
      expect(frame51BoneQuaternions).not.toBeNull();
      expect(frame51ConstraintAngles).not.toBeNull();
      const frame52Snapshot = snapshots.find((pose) => pose.frame === 52)!;
      const restoreFrame51JointsAtFrame52 = () => {
        frame52Snapshot.restore();
        frame51BoneQuaternions!.forEach((quaternion, index) => {
          rig.skeleton.bones[index].quaternion.copy(quaternion);
        });
        solver.chains.forEach((chain, chainIndex) => {
          chain.constraints.forEach((constraint, constraintIndex) => {
            if (constraint) {
              constraint._lastConstrainedAngle =
                frame51ConstraintAngles![chainIndex]?.[constraintIndex] ?? null;
            }
          });
        });
        node.group.updateWorldMatrix(true, true);
      };
      const frame52ContinuityResults: Array<{
        side: number;
        pair: number;
        previousPoseResidual: number;
        currentCcdResidual: number;
        refinedResidual: number;
        maxCoordinateDelta: number;
        maxQuaternionDelta: number;
        maxKktResidual: number;
      }> = [];
      for (const leg of rig.legs) {
        restoreFrame51JointsAtFrame52();
        const previousPoseResidual = leg.target.getWorldPosition(new THREE.Vector3())
          .distanceTo(leg.footTipGroup.getWorldPosition(new THREE.Vector3()));
        const currentCcdResidual = frame52Snapshot.baselineResiduals[rig.legs.indexOf(leg)];
        const result = screenCrabQpLeg(node.group, leg, solver, { maxTotalDelta: 0.30 });
        const chain = solver.chains.find((entry) => entry.name === leg.chainName)!;
        const maxQuaternionDelta = Math.max(...[1, 2, 3, 4].map((jointIndex) => {
          const boneIndex = chain.chain[jointIndex];
          return rig.skeleton.bones[boneIndex].quaternion.angleTo(frame51BoneQuaternions![boneIndex]);
        }));
        const maxCoordinateDelta = Math.max(...result.finalCoordinates.map((value, index) =>
          Math.abs(value - result.initialCoordinates[index])
        ));
        expect(result.maxBoundViolation, `frame-52 joint limit ${leg.chainName}`).toBeLessThan(1e-6);
        expect(result.maxTotalDeltaViolation, `frame-52 cumulative increment ${leg.chainName}`).toBeLessThan(1e-6);
        expect(maxQuaternionDelta, `frame-52 quaternion increment ${leg.chainName}`).toBeLessThan(0.30 + 1e-5);
        expect(result.maxKktResidual, `frame-52 KKT residual ${leg.chainName}`).toBeLessThan(1e-6);
        expect(result.maxJacobianError, `frame-52 Jacobian error ${leg.chainName}`).toBeLessThan(1e-4);
        frame52ContinuityResults.push({
          side: leg.side,
          pair: leg.pairIndex,
          previousPoseResidual: Number(previousPoseResidual.toFixed(6)),
          currentCcdResidual: Number(currentCcdResidual.toFixed(6)),
          refinedResidual: Number(result.refinedResidual.toFixed(6)),
          maxCoordinateDelta: Number(maxCoordinateDelta.toFixed(6)),
          maxQuaternionDelta: Number(maxQuaternionDelta.toFixed(6)),
          maxKktResidual: Number(result.maxKktResidual.toExponential(3)),
        });
      }
      frame52Snapshot.restore();
      process.stdout.write('[CRAB_QP_FRAME52_CONTINUITY] ' + JSON.stringify(frame52ContinuityResults) + '\\n');
      expect(frame52ContinuityResults).toHaveLength(rig.legs.length);
    } finally {
      renderer.destroy();
      Math.random = originalRandom;
    }
  });
});

describe('Carcinus BM gait-coordinate ablation', () => {
  it('compares the current BM-active chain with BM held at its captured pose', () => {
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

    try {
      const crab = sim.entities.find((entity) => entity.species === 'shore_crab')!;
      crab.rotationY = 0;
      crab.state = 'foraging';
      crab.stateTimer = 30;
      crab.vx = 0.3;
      crab.vz = 0.1;
      renderer.update(1 / 60); // Materialise the renderer-owned crab articulation rig.
      const nodes = (renderer as unknown as {
        nodes: Map<string, {
          group: THREE.Group;
          crabArticulation?: { legs: DiagnosticLeg[]; solver: unknown };
        }>;
      }).nodes;
      const node = nodes.get(crab.id)!;
      const rig = node.crabArticulation!;
      const solver = rig.solver as CrabQpSolver;
      const sampleFrames = [0, 26, 52, 78];
      const snapshots: Array<{ frame: number; restore: () => void }> = [];

      for (let frame = 0; frame <= 78; frame++) {
        crab.crabGaitPhase = frame * 0.11;
        renderer.update(1 / 60);
        if (!sampleFrames.includes(frame)) continue;
        const snapshot = captureCrabSolverState(
          node.group,
          rig.legs.map((leg) => leg.target),
          solver,
        );
        snapshot.restore();
        snapshots.push({ frame, restore: snapshot.restore });
      }

      const results: Array<{
        frame: number;
        side: number;
        pair: number;
        baselineResidual: number;
        activeBmRefinedResidual: number;
        heldBmRefinedResidual: number;
        activeAcceptedSteps: number;
        heldAcceptedSteps: number;
        activeIterations: number;
        heldIterations: number;
        activeMaxBoundViolation: number;
        heldMaxBoundViolation: number;
        activeBmCoordinateDelta: number;
        heldBmLocalQuaternionDelta: number;
        activeKktResidual: number;
        heldKktResidual: number;
        activeJacobianError: number;
        heldJacobianError: number;
      }> = [];
      for (const pose of snapshots) {
        for (const leg of rig.legs) {
          pose.restore();
          const active = screenCrabQpLeg(node.group, leg, solver);
          pose.restore();
          const chain = solver.chains.find((entry) => entry.name === leg.chainName)!;
          const bmBone = solver.skeleton.bones[chain.chain[4]];
          const bmBefore = bmBone.quaternion.clone();
          const held = screenCrabQpLeg(node.group, leg, solver, {
            jointIndices: [1, 2, 3], // PD, CP, MC; BM remains at the captured pose.
          });
          const heldBmLocalQuaternionDelta = bmBone.quaternion.angleTo(bmBefore);
          expect(active.initialCoordinates).toHaveLength(4);
          expect(held.initialCoordinates).toHaveLength(3);
          expect(active.maxBoundViolation).toBeLessThan(1e-6);
          expect(held.maxBoundViolation).toBeLessThan(1e-6);
          expect(active.maxKktResidual).toBeLessThan(1e-6);
          expect(held.maxKktResidual).toBeLessThan(1e-6);
          expect(active.maxJacobianError).toBeLessThan(1e-4);
          expect(held.maxJacobianError).toBeLessThan(1e-4);
          expect(Number.isFinite(active.refinedResidual)).toBe(true);
          expect(Number.isFinite(held.refinedResidual)).toBe(true);
          // Quaternion.angleTo has a ~3e-8 rad floating-point floor even for an unchanged pose.
          expect(heldBmLocalQuaternionDelta).toBeLessThan(1e-7);
          expect(held.baselineResidual).toBeCloseTo(active.baselineResidual, 8);
          results.push({
            frame: pose.frame,
            side: leg.side,
            pair: leg.pairIndex,
            baselineResidual: Number(active.baselineResidual.toFixed(6)),
            activeBmRefinedResidual: Number(active.refinedResidual.toFixed(6)),
            heldBmRefinedResidual: Number(held.refinedResidual.toFixed(6)),
            activeAcceptedSteps: active.acceptedSteps,
            heldAcceptedSteps: held.acceptedSteps,
            activeIterations: active.iterations,
            heldIterations: held.iterations,
            activeMaxBoundViolation: Number(active.maxBoundViolation.toExponential(3)),
            heldMaxBoundViolation: Number(held.maxBoundViolation.toExponential(3)),
            activeBmCoordinateDelta: Number(Math.abs(
              active.finalCoordinates[3] - active.initialCoordinates[3]
            ).toFixed(6)),
            heldBmLocalQuaternionDelta: Number(heldBmLocalQuaternionDelta.toExponential(3)),
            activeKktResidual: Number(active.maxKktResidual.toExponential(3)),
            heldKktResidual: Number(held.maxKktResidual.toExponential(3)),
            activeJacobianError: Number(active.maxJacobianError.toExponential(3)),
            heldJacobianError: Number(held.maxJacobianError.toExponential(3)),
          });
        }
        pose.restore();
      }

      const summary = sampleFrames.map((frame) => {
        const samples = results.filter((entry) => entry.frame === frame);
        const activeValues = samples.map((entry) => entry.activeBmRefinedResidual);
        const heldValues = samples.map((entry) => entry.heldBmRefinedResidual);
        const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;
        const quantile = (values: number[], q: number) => {
          const sorted = values.slice().sort((a, b) => a - b);
          return sorted[Math.min(sorted.length - 1, Math.ceil(q * sorted.length) - 1)];
        };
        return {
          frame,
          legs: samples.length,
          baselineMeanResidual: Number(mean(samples.map((entry) => entry.baselineResidual)).toFixed(6)),
          activeBmMeanResidual: Number(mean(activeValues).toFixed(6)),
          activeBmMedianResidual: Number(quantile(activeValues, 0.50).toFixed(6)),
          activeBmP95Residual: Number(quantile(activeValues, 0.95).toFixed(6)),
          activeBmWorstResidual: Number(Math.max(...activeValues).toFixed(6)),
          heldBmMeanResidual: Number(mean(heldValues).toFixed(6)),
          heldBmMedianResidual: Number(quantile(heldValues, 0.50).toFixed(6)),
          heldBmP95Residual: Number(quantile(heldValues, 0.95).toFixed(6)),
          heldBmWorstResidual: Number(Math.max(...heldValues).toFixed(6)),
          meanAbsoluteBmCoordinateDelta: Number((
            samples.reduce((sum, entry) => sum + entry.activeBmCoordinateDelta, 0) / samples.length
          ).toFixed(6)),
        };
      });
      process.stdout.write('[CRAB_BM_GAIT_COORDINATE_ABLATION] ' + JSON.stringify({ summary, results }) + '\\n');
      expect(results).toHaveLength(sampleFrames.length * rig.legs.length);
      expect(summary.every((entry) => entry.legs === rig.legs.length)).toBe(true);
    } finally {
      renderer.destroy();
      Math.random = originalRandom;
    }
  });
});
