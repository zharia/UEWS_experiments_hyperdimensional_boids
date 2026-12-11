export type WorkspacePoint = readonly [number, number, number];
export type WorkspaceStatus = 'sample-feasible' | 'certified-infeasible' | 'indeterminate';

export interface JointLimitedWorkspaceInput {
  target: WorkspacePoint;
  lower: number[];
  upper: number[];
  /** Maximum pivot-to-effector path length for each coordinate. */
  leverArms: number[];
  /** Bound on angular speed per coordinate unit; crab swing coordinates are 1 rad/rad. */
  coordinateSpeedBounds?: number[];
  /** Conservative endpoint displacement allowance for omitted coordinates. */
  omittedMotionBound?: number;
  tolerance: number;
  maxBoxes?: number;
  minCoordinateContribution?: number;
  evaluate: (coordinates: number[]) => WorkspacePoint;
}

export interface JointLimitedWorkspaceResult {
  status: WorkspaceStatus;
  scope: 'distal-active-chain-at-fixed-proximal-pose';
  /** Lowest residual observed at an evaluated configuration; not a global minimum proof. */
  bestSampleResidual: number;
  bestSampleCoordinates: number[];
  bestSamplePoint: WorkspacePoint;
  /** Positive global lower bound only when every box was certified outside tolerance. */
  certifiedDistanceLowerBound: number;
  boxesVisited: number;
  forwardEvaluations: number;
  unresolvedBoxes: number;
  omittedMotionBound: number;
}

function distance(a: WorkspacePoint, b: WorkspacePoint): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

function assertPoint(name: string, point: WorkspacePoint): void {
  if (!Array.isArray(point) || point.length !== 3 ||
      point.some((value) => !Number.isFinite(value))) {
    throw new RangeError(name + ' must be a finite three-dimensional point');
  }
}

/**
 * Deterministic branch-and-bound classification for a small box of joint
 * coordinates. For a box centred at q_c, the effector displacement is bounded
 * by sum_i L_i * s_i * halfWidth_i plus omittedMotionBound. L_i is the maximum
 * pivot-to-effector path length for coordinate i; s_i bounds angular speed
 * per coordinate unit. A box is discarded only if its centre distance minus
 * this bound exceeds tolerance.
 *
 * "certified-infeasible" is scoped to the supplied active chain and fixed
 * proximal pose. It says nothing about other proximal configurations,
 * collision-free configurations, or a different target/contact policy.
 */
export function classifyJointLimitedWorkspaceTarget(
  input: JointLimitedWorkspaceInput
): JointLimitedWorkspaceResult {
  const dimension = input.lower.length;
  if (dimension < 1 || dimension > 8 ||
      input.upper.length !== dimension || input.leverArms.length !== dimension) {
    throw new RangeError('Workspace arrays must have matching dimensions from one to eight');
  }
  assertPoint('target', input.target);
  const validateVector = (name: string, values: number[]) => {
    if (values.length !== dimension || values.some((value) => !Number.isFinite(value))) {
      throw new RangeError(name + ' must contain one finite value per coordinate');
    }
  };
  validateVector('lower', input.lower);
  validateVector('upper', input.upper);
  validateVector('leverArms', input.leverArms);
  if (input.lower.some((value, index) => value > input.upper[index])) {
    throw new RangeError('Workspace lower bounds must not exceed upper bounds');
  }
  if (input.leverArms.some((value) => value < 0)) {
    throw new RangeError('Workspace lever arms must be non-negative');
  }
  const coordinateSpeedBounds = input.coordinateSpeedBounds ??
    new Array<number>(dimension).fill(1);
  validateVector('coordinateSpeedBounds', coordinateSpeedBounds);
  if (coordinateSpeedBounds.some((value) => value < 0)) {
    throw new RangeError('Coordinate speed bounds must be non-negative');
  }
  const omittedMotionBound = input.omittedMotionBound ?? 0;
  if (!(omittedMotionBound >= 0) || !Number.isFinite(omittedMotionBound)) {
    throw new RangeError('Omitted motion bound must be finite and non-negative');
  }
  if (!(input.tolerance >= 0) || !Number.isFinite(input.tolerance)) {
    throw new RangeError('Workspace tolerance must be finite and non-negative');
  }
  const maxBoxes = input.maxBoxes ?? 1024;
  const minCoordinateContribution = input.minCoordinateContribution ?? 1e-3;
  if (!Number.isInteger(maxBoxes) || maxBoxes < 1 ||
      !(minCoordinateContribution > 0) || !Number.isFinite(minCoordinateContribution)) {
    throw new RangeError('Workspace search budget and minimum contribution are invalid');
  }

  type Box = { lower: number[]; upper: number[] };
  const pending: Box[] = [{ lower: input.lower.slice(), upper: input.upper.slice() }];
  let bestSampleResidual = Number.POSITIVE_INFINITY;
  let bestSampleCoordinates = input.lower.map((value, index) =>
    (value + input.upper[index]) * 0.5
  );
  let bestSamplePoint: WorkspacePoint = [0, 0, 0];
  let boxesVisited = 0;
  let forwardEvaluations = 0;
  let unresolvedBoxes = 0;
  let minimumPrunedLowerBound = Number.POSITIVE_INFINITY;

  while (pending.length > 0 && boxesVisited < maxBoxes) {
    const box = pending.pop()!;
    boxesVisited++;
    const center = box.lower.map((value, index) =>
      (value + box.upper[index]) * 0.5
    );
    const point = input.evaluate(center);
    forwardEvaluations++;
    assertPoint('forward-kinematic result', point);
    const residual = distance(point, input.target);
    if (residual < bestSampleResidual) {
      bestSampleResidual = residual;
      bestSampleCoordinates = center.slice();
      bestSamplePoint = [point[0], point[1], point[2]];
    }
    if (residual <= input.tolerance) {
      return {
        status: 'sample-feasible',
        scope: 'distal-active-chain-at-fixed-proximal-pose',
        bestSampleResidual,
        bestSampleCoordinates,
        bestSamplePoint,
        certifiedDistanceLowerBound: 0,
        boxesVisited,
        forwardEvaluations,
        unresolvedBoxes: pending.length,
        omittedMotionBound,
      };
    }

    let displacementBound = omittedMotionBound;
    let splitIndex = -1;
    let largestContribution = 0;
    for (let index = 0; index < dimension; index++) {
      const halfWidth = (box.upper[index] - box.lower[index]) * 0.5;
      const contribution = input.leverArms[index] *
        coordinateSpeedBounds[index] * halfWidth;
      displacementBound += contribution;
      if (contribution > largestContribution) {
        largestContribution = contribution;
        splitIndex = index;
      }
    }
    const lowerBound = Math.max(0, residual - displacementBound);
    if (lowerBound > input.tolerance) {
      minimumPrunedLowerBound = Math.min(minimumPrunedLowerBound, lowerBound);
      continue;
    }
    if (splitIndex < 0 || largestContribution <= minCoordinateContribution) {
      unresolvedBoxes++;
      continue;
    }

    const midpoint = (box.lower[splitIndex] + box.upper[splitIndex]) * 0.5;
    if (midpoint === box.lower[splitIndex] || midpoint === box.upper[splitIndex]) {
      unresolvedBoxes++;
      continue;
    }
    const lowerChild = { lower: box.lower.slice(), upper: box.upper.slice() };
    const upperChild = { lower: box.lower.slice(), upper: box.upper.slice() };
    lowerChild.upper[splitIndex] = midpoint;
    upperChild.lower[splitIndex] = midpoint;
    // Push upper first so the lower-coordinate child is visited first.
    pending.push(upperChild, lowerChild);
  }

  unresolvedBoxes += pending.length;
  const status: WorkspaceStatus = unresolvedBoxes === 0
    ? 'certified-infeasible'
    : 'indeterminate';
  return {
    status,
    scope: 'distal-active-chain-at-fixed-proximal-pose',
    bestSampleResidual,
    bestSampleCoordinates,
    bestSamplePoint,
    certifiedDistanceLowerBound: status === 'certified-infeasible'
      ? minimumPrunedLowerBound
      : 0,
    boxesVisited,
    forwardEvaluations,
    unresolvedBoxes,
    omittedMotionBound,
  };
}
