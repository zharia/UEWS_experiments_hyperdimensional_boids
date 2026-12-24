import { describe, expect, it } from 'vitest';
import {
  buildDampedJacobianQP,
  solveBoxConstrainedQuadratic,
  solveBoxConstrainedQuadraticIterative,
} from '../src/articulation/BoundedJacobianQP';

describe('bounded Jacobian QP core', () => {
  it('recovers the unconstrained analytic minimiser', () => {
    const result = solveBoxConstrainedQuadratic({
      hessian: [[2, 0], [0, 4]],
      linear: [2, 8],
      lower: [-10, -10],
      upper: [10, 10],
    });
    expect(result.solution[0]).toBeCloseTo(1, 10);
    expect(result.solution[1]).toBeCloseTo(2, 10);
    expect(result.kktResidual).toBeLessThan(1e-9);
    expect(result.activeSet).toEqual(['free', 'free']);
  });

  it('satisfies lower and upper bound KKT signs', () => {
    const lower = solveBoxConstrainedQuadratic({
      hessian: [[1]], linear: [-2], lower: [0], upper: [3],
    });
    const upper = solveBoxConstrainedQuadratic({
      hessian: [[1]], linear: [2], lower: [-3], upper: [0.5],
    });
    expect(lower.solution[0]).toBe(0);
    expect(lower.gradient[0]).toBeGreaterThan(0);
    expect(lower.activeSet).toEqual(['lower']);
    expect(upper.solution[0]).toBe(0.5);
    expect(upper.gradient[0]).toBeLessThan(0);
    expect(upper.activeSet).toEqual(['upper']);
  });

  it('solves coupled variables on a mixed active face', () => {
    const result = solveBoxConstrainedQuadratic({
      hessian: [[2, -1], [-1, 2]],
      linear: [0, 3],
      lower: [0, 0],
      upper: [1, 1],
    });
    expect(result.solution[0]).toBeCloseTo(0.5, 10);
    expect(result.solution[1]).toBeCloseTo(1, 10);
    expect(result.activeSet).toEqual(['free', 'upper']);
    expect(result.gradient[1]).toBeLessThan(0);
  });

  it('treats a collapsed interval as a fixed coordinate', () => {
    const result = solveBoxConstrainedQuadratic({
      hessian: [[2, 0], [0, 2]],
      linear: [100, 2],
      lower: [0.25, -1],
      upper: [0.25, 1],
    });
    expect(result.solution).toEqual([0.25, 1]);
    expect(result.activeSet[0]).toBe('fixed');
    // The unconstrained minimiser is exactly at the upper bound with zero gradient;
    // either face classification satisfies the KKT conditions.
    expect(['free', 'upper']).toContain(result.activeSet[1]);
    expect(result.kktResidual).toBeLessThan(1e-9);
  });

  it('assembles intersected velocity, trust-region and joint-position bounds', () => {
    const q = [0.2, -0.4];
    const qMin = [-1, -1];
    const qMax = [1, 1];
    const velocityStep = [0.08, 0.03];
    const trust = [0.05, 0.05];
    const lower = q.map((value, i) => Math.max(qMin[i] - value, -velocityStep[i], -trust[i]));
    const upper = q.map((value, i) => Math.min(qMax[i] - value, velocityStep[i], trust[i]));
    expect(lower).toEqual([-0.05, -0.03]);
    expect(upper).toEqual([0.05, 0.03]);
    const result = solveBoxConstrainedQuadratic({
      hessian: [[1, 0], [0, 1]], linear: [1, -1], lower, upper,
    });
    expect(result.solution).toEqual([0.05, -0.03]);
  });

  it('penalises deviation from the previous accepted step', () => {
    const withoutContinuity = buildDampedJacobianQP({
      jacobian: [[1]], error: [1], damping: 0.1, lower: [-2], upper: [2],
    });
    const withContinuity = buildDampedJacobianQP({
      jacobian: [[1]], error: [1], damping: 0.1,
      continuityWeight: 1, previousStep: [0.4], lower: [-2], upper: [2],
    });
    const first = solveBoxConstrainedQuadratic(withoutContinuity).solution[0];
    const second = solveBoxConstrainedQuadratic(withContinuity).solution[0];
    expect(first).toBeGreaterThan(second);
    expect(second).toBeGreaterThan(0.4);
  });

  it('remains finite for a nearly rank-deficient Jacobian with damping', () => {
    const problem = buildDampedJacobianQP({
      jacobian: [[1, 1], [1, 1 + 1e-12], [0, 1e-10]],
      error: [0.2, 0.2, -0.1],
      damping: 1e-4,
      lower: [-1, -1],
      upper: [1, 1],
    });
    const result = solveBoxConstrainedQuadratic(problem);
    expect(result.solution.every(Number.isFinite)).toBe(true);
    expect(result.kktResidual).toBeLessThan(1e-7);
  });

  it('rejects malformed, non-finite and non-positive-definite problems', () => {
    expect(() => solveBoxConstrainedQuadratic({
      hessian: [[1]], linear: [Number.NaN], lower: [-1], upper: [1],
    })).toThrow(/finite/);
    expect(() => solveBoxConstrainedQuadratic({
      hessian: [[1, 0], [0, -1]], linear: [0, 0], lower: [-1, -1], upper: [1, 1],
    })).toThrow(/positive definite/);
    expect(() => solveBoxConstrainedQuadratic({
      hessian: [[1]], linear: [0], lower: [2], upper: [1],
    })).toThrow(/lower bound/);
  });

  it('matches exact active-set solutions with the iterative solver across small and 7-DOF problems', () => {
    const coupled = {
      hessian: [[2, -1], [-1, 2]],
      linear: [0, 3],
      lower: [0, 0],
      upper: [1, 1],
    };
    const exactCoupled = solveBoxConstrainedQuadratic(coupled);
    const iterCoupled = solveBoxConstrainedQuadraticIterative(coupled);
    expect(iterCoupled.solution[0]).toBeCloseTo(exactCoupled.solution[0], 6);
    expect(iterCoupled.solution[1]).toBeCloseTo(exactCoupled.solution[1], 6);
    expect(iterCoupled.kktResidual).toBeLessThan(1e-6);

    const problem7D = buildDampedJacobianQP({
      jacobian: [
        [0.42, -0.18, 0.31, 0.55, -0.12, 0.28, -0.09],
        [-0.15, 0.64, 0.22, -0.37, 0.41, 0.14, 0.33],
        [0.27, 0.19, -0.48, 0.16, 0.25, -0.39, 0.21],
      ],
      error: [0.18, -0.14, 0.09],
      damping: 0.04,
      continuityWeight: 0.01,
      previousStep: [0.02, -0.01, 0.03, 0, -0.02, 0.01, 0],
      lower: [-0.08, -0.10, -0.10, -0.04, -0.10, -0.05, 0.02],
      upper: [0.08, 0.04, 0.10, 0.10, 0.06, 0.10, 0.02],
    });
    const exact7D = solveBoxConstrainedQuadratic(problem7D);
    const iter7D = solveBoxConstrainedQuadraticIterative(problem7D, 256);
    expect(iter7D.activeSet[6]).toBe('fixed');
    expect(iter7D.kktResidual).toBeLessThan(1e-6);
    for (let i = 0; i < 7; i++) {
      expect(iter7D.solution[i]).toBeCloseTo(exact7D.solution[i]!, 5);
    }
    expect(Math.abs(iter7D.objective - exact7D.objective)).toBeLessThan(1e-8);
  });

  it('rejects invalid bounds and non-positive diagonals in the iterative solver', () => {
    expect(() => solveBoxConstrainedQuadraticIterative({
      hessian: [[1]], linear: [Number.NaN], lower: [-1], upper: [1],
    })).toThrow(/finite/);
    expect(() => solveBoxConstrainedQuadraticIterative({
      hessian: [[0]], linear: [0], lower: [-1], upper: [1],
    })).toThrow(/diagonal/);
    expect(() => solveBoxConstrainedQuadraticIterative({
      hessian: [[1]], linear: [0], lower: [2], upper: [1],
    })).toThrow(/lower bound/);
  });
});

