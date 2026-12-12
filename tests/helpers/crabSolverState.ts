import * as THREE from 'three';

type HingeState = {
  _limits?: number[] | null;
  _twist?: number[] | null;
  _lastConstrainedAngle?: number | null;
};

type ChainState = {
  constraints: Array<HingeState | null>;
};

type SolverState = {
  constraintsEnabler: boolean;
  iterations?: number;
  thresholdTargetSq?: number;
  thresholdCosAngle?: number;
  thresholdIterSqDist?: number;
  /** Vendored FABRIK runtime state; intentionally optional at the project interface boundary. */
  chains?: Array<{
    constraints: Array<HingeState | null>;
  }>;
};

type TransformState = {
  object: THREE.Object3D;
  position: THREE.Vector3;
  quaternion: THREE.Quaternion;
  scale: THREE.Vector3;
};

/**
 * Captures every transform in the rig subtree and every external target which
 * can affect a paired crab IK trial. Capturing non-bone groups is important:
 * authored intermediary transforms participate in world-space FK even though
 * they are not solver joints.
 */
function captureTransform(object: THREE.Object3D): TransformState {
  return {
    object,
    position: object.position.clone(),
    quaternion: object.quaternion.clone(),
    scale: object.scale.clone(),
  };
}

/**
 * Captures every mutable input which can affect a paired crab IK trial.
 * Call restore() between candidate runs; never compare solvers from the
 * previous candidate's pose or unwrapped hinge-angle history.
 */
export function captureCrabSolverState(
  root: THREE.Object3D,
  targets: THREE.Object3D[],
  solver: SolverState,
): { restore: () => void } {
  const objects = new Set<THREE.Object3D>([root, ...targets]);
  root.traverse((object) => objects.add(object));
  const transforms = [...objects].map(captureTransform);
  const chainSnapshots = (solver.chains ?? []).map((chain) => ({
    chain,
    constraints: chain.constraints.slice(),
    hingeStates: chain.constraints.map((constraint) => constraint ? {
      limits: constraint._limits?.slice() ?? null,
      twist: constraint._twist?.slice() ?? null,
      lastAngle: constraint._lastConstrainedAngle ?? null,
    } : null),
  }));
  const configuration = {
    iterations: solver.iterations,
    thresholdTargetSq: solver.thresholdTargetSq,
    thresholdCosAngle: solver.thresholdCosAngle,
    thresholdIterSqDist: solver.thresholdIterSqDist,
  };
  const constraintsEnabler = solver.constraintsEnabler;

  return {
    restore: () => {
      for (const state of transforms) {
        state.object.position.copy(state.position);
        state.object.quaternion.copy(state.quaternion);
        state.object.scale.copy(state.scale);
      }
      for (const snapshot of chainSnapshots) {
        snapshot.chain.constraints = snapshot.constraints.slice();
        snapshot.chain.constraints.forEach((constraint, index) => {
          const hinge = snapshot.hingeStates[index];
          if (!constraint || !hinge) return;
          constraint._limits = hinge.limits?.slice() ?? null;
          constraint._twist = hinge.twist?.slice() ?? null;
          constraint._lastConstrainedAngle = hinge.lastAngle;
        });
      }
      solver.constraintsEnabler = constraintsEnabler;
      if (configuration.iterations !== undefined) solver.iterations = configuration.iterations;
      if (configuration.thresholdTargetSq !== undefined) solver.thresholdTargetSq = configuration.thresholdTargetSq;
      if (configuration.thresholdCosAngle !== undefined) solver.thresholdCosAngle = configuration.thresholdCosAngle;
      if (configuration.thresholdIterSqDist !== undefined) solver.thresholdIterSqDist = configuration.thresholdIterSqDist;
      root.updateWorldMatrix(true, true);
    },
  };
}
