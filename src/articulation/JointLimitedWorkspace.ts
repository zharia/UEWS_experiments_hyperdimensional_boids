export type WorkspacePoint = readonly [number, number, number];
export type WorkspaceStatus = 'sample-feasible' | 'certified-infeasible' | 'indeterminate';
export type WorkspaceScope =
  | 'distal-active-chain-at-fixed-proximal-pose'
  | 'full-seven-frame-chain';

export interface JointLimitedWorkspaceInput {
  target: WorkspacePoint;
  lower: number[];
  upper: number[];
  /** Maximum pivot-to-effector path length for each coordinate. */
  leverArms: number[];
  /** Bound on angular speed per coordinate unit. */
  coordinateSpeedBounds?: number[];
  /** Set true only when every supplied coordinate-speed bound is analytically or interval-verified. */
  certificationBoundsVerified?: boolean;
  /** Conservative endpoint displacement allowance for coordinates not explicitly sampled. */
  omittedMotionBound?: number;
  scope?: WorkspaceScope;
  /** Optional projection into a non-box domain (e.g. a circular ball-socket cone). */
  projectCoordinates?: (coordinates: number[]) => number[];
  /** Optional sound predicate returning true only when a box has zero intersection with the legal domain. */
  isBoxEmpty?: (lower: number[], upper: number[]) => boolean;
  tolerance: number;
  maxBoxes?: number;
  minCoordinateContribution?: number;
  /** Actual known poses (e.g. CCD and QP) tested before workspace subdivision. */
  seedCoordinates?: number[][];
  evaluate: (coordinates: number[]) => WorkspacePoint;
}

export interface JointLimitedWorkspaceResult {
  status: WorkspaceStatus;
  scope: WorkspaceScope;
  /** Lowest residual observed at an evaluated configuration; not a global minimum proof. */
  bestSampleResidual: number;
  bestSampleCoordinates: number[];
  bestSamplePoint: WorkspacePoint;
  /** Positive global lower bound only when the complete domain was certified outside tolerance. */
  certifiedDistanceLowerBound: number;
  boxesVisited: number;
  forwardEvaluations: number;
  unresolvedBoxes: number;
  omittedMotionBound: number;
}

type SearchBox = {
  lower: number[];
  upper: number[];
  residual: number;
  lowerBound: number;
  sequence: number;
};

function distance(a: WorkspacePoint, b: WorkspacePoint): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

function assertPoint(name: string, point: WorkspacePoint): void {
  if (!Array.isArray(point) || point.length !== 3 ||
      point.some((value) => !Number.isFinite(value))) {
    throw new RangeError(name + ' must be a finite three-dimensional point');
  }
}

function compareBoxes(a: SearchBox, b: SearchBox): number {
  return a.lowerBound - b.lowerBound || a.sequence - b.sequence;
}

/** Deterministic min-heap ordered by the most promising conservative/heuristic bound. */
function heapPush(heap: SearchBox[], value: SearchBox): void {
  let index = heap.length;
  heap.push(value);
  while (index > 0) {
    const parent = Math.floor((index - 1) / 2);
    if (compareBoxes(heap[parent], value) <= 0) break;
    heap[index] = heap[parent];
    index = parent;
  }
  heap[index] = value;
}

function heapPop(heap: SearchBox[]): SearchBox | undefined {
  if (heap.length === 0) return undefined;
  const first = heap[0];
  const last = heap.pop()!;
  if (heap.length === 0) return first;
  let index = 0;
  while (true) {
    const left = index * 2 + 1;
    const right = left + 1;
    if (left >= heap.length) break;
    let child = left;
    if (right < heap.length && compareBoxes(heap[right], heap[left]) < 0) child = right;
    if (compareBoxes(last, heap[child]) <= 0) break;
    heap[index] = heap[child];
    index = child;
  }
  heap[index] = last;
  return first;
}

/**
 * Best-first branch-and-bound over a small joint-coordinate box.
 *
 * A box centred at q_c has endpoint displacement bounded by
 * sum_i L_i*s_i*halfWidth_i plus omittedMotionBound, provided each s_i is a
 * valid bound on the angular speed of that joint's actual FK rotation.
 * The production swing-coordinate map has not yet had such a global bound
 * proved across its singular configurations. Consequently, production hinge
 * callers with unverified swing intervals must leave
 * certificationBoundsVerified false: the bound then guides search ordering
 * but cannot prune a box or certify infeasibility.
 *
 * "certified-infeasible" is scoped to the supplied chain/domain and fixed
 * excluded transforms. It says nothing about collision-free configurations
 * or a different target/contact policy.
 */
export function classifyJointLimitedWorkspaceTarget(
  input: JointLimitedWorkspaceInput
): JointLimitedWorkspaceResult {
  const scope: WorkspaceScope = input.scope ?? 'distal-active-chain-at-fixed-proximal-pose';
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

  let bestSampleResidual = Number.POSITIVE_INFINITY;
  let bestSampleCoordinates = input.lower.map((value, index) =>
    (value + input.upper[index]) * 0.5
  );
  let bestSamplePoint: WorkspacePoint = [0, 0, 0];
  let forwardEvaluations = 0;
  let boxesVisited = 0;
  let unresolvedBoxes = 0;
  let minimumPrunedLowerBound = Number.POSITIVE_INFINITY;
  let sequence = 0;

  const evaluate = (coordinates: number[]): number => {
    const point = input.evaluate(coordinates);
    forwardEvaluations++;
    assertPoint('forward-kinematic result', point);
    const residual = distance(point, input.target);
    if (residual < bestSampleResidual) {
      bestSampleResidual = residual;
      bestSampleCoordinates = coordinates.slice();
      bestSamplePoint = [point[0], point[1], point[2]];
    }
    return residual;
  };

  const feasibleResult = (): JointLimitedWorkspaceResult => ({
    status: 'sample-feasible',
    scope,
    bestSampleResidual,
    bestSampleCoordinates,
    bestSamplePoint,
    certifiedDistanceLowerBound: 0,
    boxesVisited,
    forwardEvaluations,
    unresolvedBoxes: 0,
    omittedMotionBound,
  });

  let sampledFeasible = false;
  for (const rawSeed of input.seedCoordinates ?? []) {
    validateVector('seedCoordinates', rawSeed);
    const seed = input.projectCoordinates ? input.projectCoordinates(rawSeed) : rawSeed;
    validateVector('seedCoordinates', seed);
    if (seed.some((value, index) =>
      value < input.lower[index] - 1e-9 || value > input.upper[index] + 1e-9
    )) {
      throw new RangeError('Seed coordinates must lie inside the workspace bounds');
    }
    if (evaluate(seed) <= input.tolerance) sampledFeasible = true;
  }
  // Evaluate every supplied seed before returning so bestSampleResidual really
  // is the best of the known poses, not merely the first admissible one.
  if (sampledFeasible) return feasibleResult();

  const heap: SearchBox[] = [];
  const makeBox = (lower: number[], upper: number[]): SearchBox | null => {
    if (input.certificationBoundsVerified && input.isBoxEmpty?.(lower, upper)) {
      return null;
    }
    const center = lower.map((value, index) => (value + upper[index]) * 0.5);
    const sampleCoordinates = input.projectCoordinates ? input.projectCoordinates(center) : center;
    validateVector('projectCoordinates', sampleCoordinates);
    const residual = evaluate(sampleCoordinates);
    boxesVisited++;
    let displacementBound = omittedMotionBound;
    for (let index = 0; index < dimension; index++) {
      const projectionGap = Math.abs(sampleCoordinates[index]! - center[index]!);
      displacementBound += input.leverArms[index] *
        coordinateSpeedBounds[index] * ((upper[index] - lower[index]) * 0.5 + projectionGap);
    }
    return {
      lower,
      upper,
      residual,
      lowerBound: Math.max(0, residual - displacementBound),
      sequence: sequence++,
    };
  };

  const root = makeBox(input.lower.slice(), input.upper.slice());
  if (root) {
    if (root.residual <= input.tolerance) return feasibleResult();
    if (input.certificationBoundsVerified && root.lowerBound > input.tolerance) {
      minimumPrunedLowerBound = root.lowerBound;
    } else {
      heapPush(heap, root);
    }
  }

  while (heap.length > 0 && boxesVisited < maxBoxes) {
    const current = heapPop(heap)!;
    let splitIndex = -1;
    let largestContribution = 0;
    for (let index = 0; index < dimension; index++) {
      const contribution = input.leverArms[index] * coordinateSpeedBounds[index] *
        (current.upper[index] - current.lower[index]) * 0.5;
      if (contribution > largestContribution) {
        largestContribution = contribution;
        splitIndex = index;
      }
    }
    if (splitIndex < 0 || largestContribution <= minCoordinateContribution ||
        boxesVisited + 2 > maxBoxes) {
      unresolvedBoxes++;
      continue;
    }

    const midpoint = (current.lower[splitIndex] + current.upper[splitIndex]) * 0.5;
    if (midpoint === current.lower[splitIndex] || midpoint === current.upper[splitIndex]) {
      unresolvedBoxes++;
      continue;
    }
    const lowerChild = { lower: current.lower.slice(), upper: current.upper.slice() };
    const upperChild = { lower: current.lower.slice(), upper: current.upper.slice() };
    lowerChild.upper[splitIndex] = midpoint;
    upperChild.lower[splitIndex] = midpoint;

    for (const child of [lowerChild, upperChild]) {
      const candidate = makeBox(child.lower, child.upper);
      if (!candidate) continue;
      if (candidate.residual <= input.tolerance) return feasibleResult();
      if (input.certificationBoundsVerified && candidate.lowerBound > input.tolerance) {
        minimumPrunedLowerBound = Math.min(minimumPrunedLowerBound, candidate.lowerBound);
      } else {
        heapPush(heap, candidate);
      }
    }
  }

  for (const _pending of heap) unresolvedBoxes++;
  const certifiedInfeasible = input.certificationBoundsVerified &&
    unresolvedBoxes === 0 && heap.length === 0 && Number.isFinite(minimumPrunedLowerBound);
  return {
    status: certifiedInfeasible ? 'certified-infeasible' : 'indeterminate',
    scope,
    bestSampleResidual,
    bestSampleCoordinates,
    bestSamplePoint,
    certifiedDistanceLowerBound: certifiedInfeasible ? minimumPrunedLowerBound : 0,
    boxesVisited,
    forwardEvaluations,
    unresolvedBoxes,
    omittedMotionBound,
  };
}

