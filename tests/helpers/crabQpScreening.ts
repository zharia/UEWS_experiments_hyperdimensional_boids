import * as THREE from 'three';
import { angularVelocityPositionJacobian, finiteDifferencePositionJacobian, hingeCoordinateAngularVelocityWorld, readCrabHingeCoordinate, writeCrabHingeCoordinate } from '../../src/articulation/CrabHingeCoordinates';
import { buildDampedJacobianQP, solveBoxConstrainedQuadratic } from '../../src/articulation/BoundedJacobianQP';

type QpConstraint = {
  _limits?: number[] | null;
  _lastConstrainedAngle?: number | null;
  _boneDir?: THREE.Vector3;
  _swingFront?: THREE.Vector3;
  _swingRight?: THREE.Vector3;
  _swingUp?: THREE.Vector3;
};

export interface CrabQpSolver {
  skeleton: THREE.Skeleton;
  constraintsEnabler: boolean;
  _bindQuats: THREE.Quaternion[];
  _invBindQuats: THREE.Quaternion[];
  chains: Array<{
    name?: string;
    chain: number[];
    constraints: Array<QpConstraint | null>;
  }>;
}

export interface CrabQpLeg {
  side: number;
  pairIndex: number;
  chainName: string;
  target: THREE.Object3D;
  footTipGroup: THREE.Object3D;
}

export interface CrabQpScreenOptions {
  maxIterations?: number;
  trustRadius?: number;
  damping?: number;
  continuityWeight?: number;
  residualTolerance?: number;
  /** Maximum cumulative coordinate change from the captured start pose. */
  maxTotalDelta?: number;
  /** Solver-chain constraint indices to optimise; default [1,2,3,4] is PD/CP/MC/BM. */
  jointIndices?: number[];
}

export interface CrabQpScreenResult {
  side: number;
  pair: number;
  baselineResidual: number;
  refinedResidual: number;
  acceptedSteps: number;
  iterations: number;
  maxBoundViolation: number;
  maxTotalDeltaViolation: number;
  maxKktResidual: number;
  maxJacobianError: number;
  maxAcceptedStep: number;
  initialCoordinates: number[];
  finalCoordinates: number[];
}

/**
 * Test-only constrained QP refinement for one leg. The caller must restore
 * the same captured root/bone/target/hinge state before each paired trial.
 */
export function screenCrabQpLeg(
  root: THREE.Object3D,
  leg: CrabQpLeg,
  solver: CrabQpSolver,
  options: CrabQpScreenOptions = {},
): CrabQpScreenResult {
  const maxIterations = options.maxIterations ?? 24;
  const trustRadius = options.trustRadius ?? 0.10;
  const damping = options.damping ?? 0.04;
  const continuityWeight = options.continuityWeight ?? 0.01;
  const residualTolerance = options.residualTolerance ?? 0.01;
  const maxTotalDelta = options.maxTotalDelta ?? Number.POSITIVE_INFINITY;
  if (!Number.isInteger(maxIterations) || maxIterations < 1 ||
      !(trustRadius > 0) || !(damping > 0) || continuityWeight < 0 ||
      residualTolerance < 0 || !(maxTotalDelta > 0)) {
    throw new RangeError('Invalid crab QP screening options');
  }

  const chain = solver.chains.find((entry) => entry.name === leg.chainName);
  if (!chain) throw new Error(`Missing QP chain ${leg.chainName}`);
  const jointIndices = options.jointIndices ?? [1, 2, 3, 4];
  if (!jointIndices.length || new Set(jointIndices).size !== jointIndices.length ||
      jointIndices.some((index) => !Number.isInteger(index) || index < 1 || index > 4)) {
    throw new RangeError('QP joint indices must be unique chain constraint indices in [1,4]');
  }
  const entries = jointIndices.map((jointIndex) => {
    const constraint = chain.constraints[jointIndex];
    if (!constraint?._limits || !constraint._boneDir || !constraint._swingFront ||
        !constraint._swingRight || !constraint._swingUp) {
      throw new Error(`Missing QP hinge frame ${leg.chainName} index ${jointIndex}`);
    }
    const boneIndex = chain.chain[jointIndex];
    const bone = solver.skeleton.bones[boneIndex];
    const minimum = constraint._limits[0];
    let maximum = constraint._limits[1];
    if (minimum > maximum) maximum += Math.PI * 2;
    const reference = constraint._lastConstrainedAngle ?? (minimum + maximum) * 0.5;
    const frame = {
      boneDirection: constraint._boneDir,
      swingFront: constraint._swingFront,
      swingRight: constraint._swingRight,
      swingUp: constraint._swingUp,
      bindRotation: solver._bindQuats[boneIndex],
      inverseBindRotation: solver._invBindQuats[boneIndex],
    };
    const baselineRotation = bone.quaternion.clone();
    return {
      bone,
      frame,
      baselineRotation,
      coordinate: readCrabHingeCoordinate(baselineRotation, frame, reference),
      minimum,
      maximum,
    };
  });

  let coordinates = entries.map((entry) => entry.coordinate);
  const initialCoordinates = coordinates.slice();
  const target = leg.target.getWorldPosition(new THREE.Vector3());
  const evaluate = (values: number[]) => {
    entries.forEach((entry, index) => {
      entry.bone.quaternion.copy(writeCrabHingeCoordinate(
        entry.baselineRotation, entry.frame, values[index]
      ));
    });
    root.updateWorldMatrix(true, true);
    return leg.footTipGroup.getWorldPosition(new THREE.Vector3());
  };

  let residual = evaluate(coordinates).distanceTo(target);
  const baselineResidual = residual;
  let acceptedSteps = 0;
  let iterations = 0;
  let maxKktResidual = 0;
  let maxJacobianError = 0;
  let maxAcceptedStep = 0;
  let previousStep = new Array<number>(entries.length).fill(0);

  for (; iterations < maxIterations && residual > residualTolerance; iterations++) {
    const tip = evaluate(coordinates);
    const error = target.clone().sub(tip);
    const pivotsWorld = entries.map((entry) => entry.bone.getWorldPosition(new THREE.Vector3()));
    const angularVelocitiesWorld = entries.map((entry, index) => {
      const parentQuaternion = new THREE.Quaternion();
      if (!entry.bone.parent) throw new Error(`QP hinge bone has no parent: ${leg.chainName}`);
      entry.bone.parent.getWorldQuaternion(parentQuaternion);
      return hingeCoordinateAngularVelocityWorld(
        entry.baselineRotation,
        entry.frame,
        coordinates[index],
        parentQuaternion,
      );
    });
    const jacobian = angularVelocityPositionJacobian(tip, pivotsWorld, angularVelocitiesWorld);
    if (iterations === 0) {
      const finiteDifferenceJacobian = finiteDifferencePositionJacobian(evaluate, coordinates, 5e-5);
      for (let row = 0; row < 3; row++) {
        for (let column = 0; column < entries.length; column++) {
          maxJacobianError = Math.max(
            maxJacobianError,
            Math.abs(jacobian[row][column] - finiteDifferenceJacobian[row][column]),
          );
        }
      }
      evaluate(coordinates);
    }
    const lower = entries.map((entry, index) =>
      Math.max(entry.minimum - coordinates[index], -trustRadius, initialCoordinates[index] - maxTotalDelta - coordinates[index])
    );
    const upper = entries.map((entry, index) =>
      Math.min(entry.maximum - coordinates[index], trustRadius, initialCoordinates[index] + maxTotalDelta - coordinates[index])
    );
    // The captured pose can already sit outside the solver's wrapped hinge
    // interval. Preserve the anatomical interval and use a fixed corrective
    // step when its intersection with the trust/temporal window is empty.
    for ( (const index of entries.keys()) ) {
      if (lower[index] > upper[index]) {
        const nearestLegalStep = THREE.MathUtils.clamp(
          0,
          entries[index].minimum - coordinates[index],
          entries[index].maximum - coordinates[index],
        );
        lower[index] = nearestLegalStep;
        upper[index] = nearestLegalStep;
      }
    }
    const qp = buildDampedJacobianQP({
      jacobian,
      error: error.toArray(),
      damping,
      continuityWeight,
      previousStep,
      lower,
      upper,
    });
    const solved = solveBoxConstrainedQuadratic(qp);
    maxKktResidual = Math.max(maxKktResidual, solved.kktResidual);
    let accepted = false;
    for (const alpha of [1, 0.5, 0.25, 0.125]) {
      const candidate = coordinates.map((value, index) => value + alpha * solved.solution[index]);
      const candidateResidual = evaluate(candidate).distanceTo(target);
      if (candidateResidual < residual - 1e-8) {
        const step = solved.solution.map((value) => value * alpha);
        maxAcceptedStep = Math.max(maxAcceptedStep, ...step.map(Math.abs));
        coordinates = candidate;
        previousStep = step;
        residual = candidateResidual;
        acceptedSteps++;
        accepted = true;
        break;
      }
    }
    if (!accepted) {
      evaluate(coordinates);
      iterations++;
      break;
    }
  }

  evaluate(coordinates);
  const maxBoundViolation = Math.max(...entries.map((entry, index) =>
    Math.max(entry.minimum - coordinates[index], coordinates[index] - entry.maximum, 0)
  ));
  const maxTotalDeltaViolation = Number.isFinite(maxTotalDelta)
    ? Math.max(...coordinates.map((value, index) => Math.max(Math.abs(value - initialCoordinates[index]) - maxTotalDelta, 0)))
    : 0;
  return {
    side: leg.side,
    pair: leg.pairIndex,
    baselineResidual,
    refinedResidual: residual,
    acceptedSteps,
    iterations,
    maxBoundViolation,
    maxTotalDeltaViolation,
    maxKktResidual,
    maxJacobianError,
    maxAcceptedStep,
    initialCoordinates,
    finalCoordinates: coordinates.slice(),
  };
}


export interface CrabJointPose {
  boneQuaternions: THREE.Quaternion[];
  constraintAngles: Array<Array<number | null>>;
}

/** Capture only joint pose/history; root and targets are owned by the frame snapshot. */
export function captureCrabJointPose(solver: CrabQpSolver): CrabJointPose {
  return {
    boneQuaternions: solver.skeleton.bones.map((bone) => bone.quaternion.clone()),
    constraintAngles: solver.chains.map((chain) =>
      chain.constraints.map((constraint) => constraint?._lastConstrainedAngle ?? null)
    ),
  };
}

/** Apply a previous-frame joint pose while retaining the current frame root and targets. */
export function applyCrabJointPose(
  root: THREE.Object3D,
  solver: CrabQpSolver,
  pose: CrabJointPose,
): void {
  if (pose.boneQuaternions.length !== solver.skeleton.bones.length ||
      pose.constraintAngles.length !== solver.chains.length) {
    throw new RangeError('Captured crab joint pose does not match the production rig');
  }
  pose.boneQuaternions.forEach((quaternion, index) => {
    solver.skeleton.bones[index].quaternion.copy(quaternion);
  });
  solver.chains.forEach((chain, chainIndex) => {
    chain.constraints.forEach((constraint, constraintIndex) => {
      if (constraint) {
        constraint._lastConstrainedAngle = pose.constraintAngles[chainIndex]?.[constraintIndex] ?? null;
      }
    });
  });
  root.updateWorldMatrix(true, true);
}
