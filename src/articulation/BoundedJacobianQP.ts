/**
 * Deterministic box-constrained quadratic programming for small articulated
 * chains. Intended for the four active hinge coordinates of a crab walking leg.
 *
 * The solver enumerates all lower/free/upper active sets (3^n). For n=4 this
 * is at most 81 faces, avoiding iteration-order dependence and making KKT
 * verification explicit. This module has no dependency on Three.js or the
 * production CCD implementation.
 */

export type BoxQPProblem = {
  /** Symmetric positive-definite Hessian, row-major. */
  hessian: number[][];
  /** Linear term in 0.5*x' H x - b' x. */
  linear: number[];
  lower: number[];
  upper: number[];
  /** Absolute KKT tolerance, scaled internally by problem magnitude. */
  tolerance?: number;
};

export type BoxQPResult = {
  solution: number[];
  objective: number;
  gradient: number[];
  activeSet: Array<'lower' | 'free' | 'upper' | 'fixed'>;
  kktResidual: number;
  enumeratedActiveSets: number;
};

export type DampedJacobianQPInput = {
  /** m rows by n joint coordinates. */
  jacobian: number[][];
  /** Cartesian target error, target minus current effector. */
  error: number[];
  /** Positive diagonal weights for the Cartesian residual. */
  weights?: number[];
  /** Strictly positive Levenberg-style damping coefficient. */
  damping: number;
  /** Non-negative penalty on deviation from the previous accepted step. */
  continuityWeight?: number;
  previousStep?: number[];
  lower: number[];
  upper: number[];
};

function assertFiniteVector(name: string, values: number[], expected?: number): void {
  if (!Array.isArray(values) || (expected !== undefined && values.length !== expected)) {
    throw new RangeError(`${name} must contain ${expected ?? 'a valid number of'} values`);
  }
  if (values.some((value) => !Number.isFinite(value))) {
    throw new RangeError(`${name} must contain only finite values`);
  }
}

function solveLinearSystem(matrix: number[][], rhs: number[], tolerance: number): number[] {
  const n = rhs.length;
  if (n === 0) return [];
  const augmented = matrix.map((row, index) => [...row, rhs[index]]);
  for (let column = 0; column < n; column++) {
    let pivot = column;
    for (let row = column + 1; row < n; row++) {
      if (Math.abs(augmented[row][column]) > Math.abs(augmented[pivot][column])) pivot = row;
    }
    const pivotValue = augmented[pivot][column];
    if (!Number.isFinite(pivotValue) || Math.abs(pivotValue) <= tolerance) {
      throw new RangeError('Hessian is singular or numerically indefinite');
    }
    [augmented[column], augmented[pivot]] = [augmented[pivot], augmented[column]];
    for (let row = column + 1; row < n; row++) {
      const factor = augmented[row][column] / augmented[column][column];
      for (let entry = column; entry <= n; entry++) {
        augmented[row][entry] -= factor * augmented[column][entry];
      }
    }
  }
  const solution = new Array<number>(n).fill(0);
  for (let row = n - 1; row >= 0; row--) {
    let value = augmented[row][n];
    for (let column = row + 1; column < n; column++) {
      value -= augmented[row][column] * solution[column];
    }
    solution[row] = value / augmented[row][row];
  }
  return solution;
}

function assertPositiveDefinite(matrix: number[][], tolerance: number): void {
  const n = matrix.length;
  const lower = Array.from({ length: n }, () => new Array<number>(n).fill(0));
  for (let row = 0; row < n; row++) {
    for (let column = 0; column <= row; column++) {
      let value = matrix[row][column];
      for (let k = 0; k < column; k++) value -= lower[row][k] * lower[column][k];
      if (row === column) {
        if (!(value > tolerance) || !Number.isFinite(value)) {
          throw new RangeError('Hessian must be positive definite');
        }
        lower[row][column] = Math.sqrt(value);
      } else {
        lower[row][column] = value / lower[column][column];
      }
    }
  }
}

/**
 * Solve a strictly convex box-constrained QP exactly up to floating-point
 * linear-solve tolerance. Enumeration is deliberately bounded to n <= 8.
 */
export function solveBoxConstrainedQuadratic(problem: BoxQPProblem): BoxQPResult {
  const n = problem.linear.length;
  if (n < 1 || n > 8) throw new RangeError('QP dimension must be between 1 and 8');
  assertFiniteVector('linear', problem.linear, n);
  assertFiniteVector('lower', problem.lower, n);
  assertFiniteVector('upper', problem.upper, n);
  if (!Array.isArray(problem.hessian) || problem.hessian.length !== n) {
    throw new RangeError('Hessian must be square and match the linear term');
  }
  const tolerance = problem.tolerance ?? 1e-10;
  if (!(tolerance > 0) || !Number.isFinite(tolerance)) throw new RangeError('tolerance must be finite and positive');
  const scale = Math.max(1, ...problem.linear.map(Math.abs), ...problem.lower.map(Math.abs), ...problem.upper.map(Math.abs));
  const numericTolerance = tolerance * scale;
  for (let row = 0; row < n; row++) {
    assertFiniteVector(`hessian[${row}]`, problem.hessian[row], n);
    if (problem.lower[row] > problem.upper[row]) throw new RangeError('Each lower bound must be <= its upper bound');
    for (let column = 0; column < n; column++) {
      if (Math.abs(problem.hessian[row][column] - problem.hessian[column]?.[row]) > numericTolerance) {
        throw new RangeError('Hessian must be symmetric');
      }
    }
  }
  assertPositiveDefinite(problem.hessian, tolerance * Math.max(1, ...problem.hessian.flat().map(Math.abs)));

  const statuses = new Array<'lower' | 'free' | 'upper'>(n);
  let best: BoxQPResult | null = null;
  let enumeratedActiveSets = 0;

  const evaluate = () => {
    enumeratedActiveSets++;
    const x = new Array<number>(n).fill(0);
    const free: number[] = [];
    for (let index = 0; index < n; index++) {
      if (statuses[index] === 'lower') x[index] = problem.lower[index];
      else if (statuses[index] === 'upper') x[index] = problem.upper[index];
      else free.push(index);
    }

    if (free.length) {
      const reducedHessian = free.map((row) => free.map((column) => problem.hessian[row][column]));
      const reducedLinear = free.map((row) => {
        let value = problem.linear[row];
        for (let column = 0; column < n; column++) {
          if (!free.includes(column)) value -= problem.hessian[row][column] * x[column];
        }
        return value;
      });
      let freeSolution: number[];
      try {
        freeSolution = solveLinearSystem(reducedHessian, reducedLinear, tolerance * 1e-3);
      } catch {
        return;
      }
      for (let index = 0; index < free.length; index++) x[free[index]] = freeSolution[index];
    }

    for (let index = 0; index < n; index++) {
      if (x[index] < problem.lower[index] - numericTolerance || x[index] > problem.upper[index] + numericTolerance) return;
      x[index] = Math.max(problem.lower[index], Math.min(problem.upper[index], x[index]));
    }

    const gradient = problem.hessian.map((row, index) =>
      row.reduce((sum, coefficient, column) => sum + coefficient * x[column], -problem.linear[index])
    );
    const kktScale = Math.max(1, ...gradient.map(Math.abs), ...problem.linear.map(Math.abs));
    const kktTolerance = tolerance * kktScale;
    let kktResidual = 0;
    for (let index = 0; index < n; index++) {
      const fixed = Math.abs(problem.upper[index] - problem.lower[index]) <= numericTolerance;
      if (fixed) continue;
      if (statuses[index] === 'free') kktResidual = Math.max(kktResidual, Math.abs(gradient[index]));
      else if (statuses[index] === 'lower') kktResidual = Math.max(kktResidual, Math.max(0, -gradient[index]));
      else kktResidual = Math.max(kktResidual, Math.max(0, gradient[index]));
    }
    if (kktResidual > kktTolerance) return;

    const objective = 0.5 * x.reduce((sum, value, row) =>
      sum + value * problem.hessian[row].reduce((inner, coefficient, column) => inner + coefficient * x[column], 0),
    0) - x.reduce((sum, value, index) => sum + value * problem.linear[index], 0);
    if (!best || objective < best.objective) {
      best = {
        solution: x,
        objective,
        gradient,
        activeSet: statuses.map((status, index) =>
          Math.abs(problem.upper[index] - problem.lower[index]) <= numericTolerance ? 'fixed' : status
        ),
        kktResidual,
        enumeratedActiveSets,
      };
    }
  };

  const enumerate = (index: number): void => {
    if (index === n) {
      evaluate();
      return;
    }
    if (Math.abs(problem.upper[index] - problem.lower[index]) <= numericTolerance) {
      statuses[index] = 'lower';
      enumerate(index + 1);
      return;
    }
    statuses[index] = 'lower';
    enumerate(index + 1);
    statuses[index] = 'free';
    enumerate(index + 1);
    statuses[index] = 'upper';
    enumerate(index + 1);
  };
  enumerate(0);

  if (!best) throw new RangeError('No KKT-consistent box-constrained solution found');
  best.enumeratedActiveSets = enumeratedActiveSets;
  return best;
}

/** Assemble the damped, continuity-regularised least-squares QP. */
export function buildDampedJacobianQP(input: DampedJacobianQPInput): BoxQPProblem {
  const rows = input.jacobian.length;
  const columns = input.lower.length;
  if (rows < 1 || columns < 1 || columns > 8) throw new RangeError('Jacobian dimensions are invalid');
  if (input.jacobian.some((row) => !Array.isArray(row) || row.length !== columns)) {
    throw new RangeError('Jacobian rows must have a consistent joint dimension');
  }
  input.jacobian.forEach((row, index) => assertFiniteVector(`jacobian[${index}]`, row, columns));
  assertFiniteVector('error', input.error, rows);
  assertFiniteVector('lower', input.lower, columns);
  assertFiniteVector('upper', input.upper, columns);
  const weights = input.weights ?? new Array<number>(rows).fill(1);
  assertFiniteVector('weights', weights, rows);
  if (weights.some((weight) => !(weight > 0))) throw new RangeError('Cartesian weights must be positive');
  if (!(input.damping > 0) || !Number.isFinite(input.damping)) throw new RangeError('damping must be finite and positive');
  const continuityWeight = input.continuityWeight ?? 0;
  if (!(continuityWeight >= 0) || !Number.isFinite(continuityWeight)) {
    throw new RangeError('continuityWeight must be finite and non-negative');
  }
  const previousStep = input.previousStep ?? new Array<number>(columns).fill(0);
  assertFiniteVector('previousStep', previousStep, columns);

  const hessian = Array.from({ length: columns }, () => new Array<number>(columns).fill(0));
  const linear = new Array<number>(columns).fill(0);
  for (let row = 0; row < rows; row++) {
    for (let i = 0; i < columns; i++) {
      linear[i] += input.jacobian[row][i] * weights[row] * input.error[row];
      for (let j = 0; j < columns; j++) {
        hessian[i][j] += input.jacobian[row][i] * weights[row] * input.jacobian[row][j];
      }
    }
  }
  const regularisation = input.damping * input.damping + continuityWeight;
  for (let index = 0; index < columns; index++) {
    hessian[index][index] += regularisation;
    linear[index] += continuityWeight * previousStep[index];
  }
  return { hessian, linear, lower: input.lower.slice(), upper: input.upper.slice() };
}


/**
 * Fast projected Gauss-Seidel box-QP solve for real-time articulated chains.
 * The exact enumerator above remains the reference solver for acceptance
 * checks; this bounded iterative variant avoids enumerating 3^n faces every
 * frame. Strict convexity follows from the damped Jacobian Hessian.
 */
export function solveBoxConstrainedQuadraticIterative(
  problem: BoxQPProblem,
  maxSweeps = 96,
): BoxQPResult {
  const n = problem.linear.length;
  if (n < 1 || n > 8) throw new RangeError('QP dimension must be between 1 and 8');
  assertFiniteVector('linear', problem.linear, n);
  assertFiniteVector('lower', problem.lower, n);
  assertFiniteVector('upper', problem.upper, n);
  if (problem.hessian.length !== n) throw new RangeError('Hessian must be square and match the linear term');
  const tolerance = problem.tolerance ?? 1e-8;
  const scale = Math.max(1, ...problem.linear.map(Math.abs), ...problem.lower.map(Math.abs), ...problem.upper.map(Math.abs));
  for (let i = 0; i < n; i++) {
    assertFiniteVector(`hessian[${i}]`, problem.hessian[i], n);
    if (problem.lower[i] > problem.upper[i]) throw new RangeError('Each lower bound must be <= its upper bound');
    for (let j = 0; j < n; j++) {
      if (Math.abs(problem.hessian[i][j] - problem.hessian[j][i]) > tolerance * scale) {
        throw new RangeError('Hessian must be symmetric');
      }
    }
    if (!(problem.hessian[i][i] > 0)) throw new RangeError('Hessian diagonal must be positive');
  }
  const x = new Array<number>(n).fill(0).map((value, i) =>
    Math.max(problem.lower[i], Math.min(problem.upper[i], value))
  );
  let sweeps = 0;
  let kktResidual = Number.POSITIVE_INFINITY;
  for (; sweeps < maxSweeps; sweeps++) {
    let maximumChange = 0;
    for (let i = 0; i < n; i++) {
      let numerator = problem.linear[i];
      for (let j = 0; j < n; j++) if (j !== i) numerator -= problem.hessian[i][j] * x[j];
      const next = Math.max(problem.lower[i], Math.min(problem.upper[i], numerator / problem.hessian[i][i]));
      maximumChange = Math.max(maximumChange, Math.abs(next - x[i]));
      x[i] = next;
    }
    const gradient = problem.hessian.map((row, i) =>
      row.reduce((sum, coefficient, j) => sum + coefficient * x[j], -problem.linear[i])
    );
    kktResidual = 0;
    for (let i = 0; i < n; i++) {
      const fixed = Math.abs(problem.upper[i] - problem.lower[i]) <= tolerance * scale;
      if (fixed) continue;
      if (x[i] <= problem.lower[i] + tolerance * scale) kktResidual = Math.max(kktResidual, Math.max(0, -gradient[i]));
      else if (x[i] >= problem.upper[i] - tolerance * scale) kktResidual = Math.max(kktResidual, Math.max(0, gradient[i]));
      else kktResidual = Math.max(kktResidual, Math.abs(gradient[i]));
    }
    if (maximumChange <= tolerance * scale && kktResidual <= tolerance * scale) {
      sweeps++;
      break;
    }
  }
  const gradient = problem.hessian.map((row, i) =>
    row.reduce((sum, coefficient, j) => sum + coefficient * x[j], -problem.linear[i])
  );
  const objective = 0.5 * x.reduce((sum, value, i) =>
    sum + value * problem.hessian[i].reduce((inner, coefficient, j) => inner + coefficient * x[j], 0), 0
  ) - x.reduce((sum, value, i) => sum + value * problem.linear[i], 0);
  const activeSet = x.map((value, i) =>
    Math.abs(problem.upper[i] - problem.lower[i]) <= tolerance * scale ? 'fixed' as const
      : value <= problem.lower[i] + tolerance * scale ? 'lower' as const
      : value >= problem.upper[i] - tolerance * scale ? 'upper' as const
      : 'free' as const
  );
  return { solution: x, objective, gradient, activeSet, kktResidual, enumeratedActiveSets: sweeps };
}
