import { describe, expect, it } from 'vitest';
import { classifyJointLimitedWorkspaceTarget } from '../src/articulation/JointLimitedWorkspace';

describe('conservative joint-limited workspace classification', () => {
  const arc = (coordinates: number[]) => [
    Math.cos(coordinates[0]),
    Math.sin(coordinates[0]),
    0,
  ] as [number, number, number];

  it('finds an admissible sampled configuration', () => {
    const target = arc([0.25]);
    const result = classifyJointLimitedWorkspaceTarget({
      target,
      lower: [-0.5],
      upper: [0.5],
      leverArms: [1],
      tolerance: 1e-8,
      evaluate: arc,
    });
    expect(result.status).toBe('sample-feasible');
    expect(result.bestSampleResidual).toBeLessThan(1e-8);
    expect(result.scope).toBe('distal-active-chain-at-fixed-proximal-pose');
  });

  it('uses known CCD or QP poses before subdividing the workspace', () => {
    const target = arc([0.25]);
    const result = classifyJointLimitedWorkspaceTarget({
      target,
      lower: [-0.5],
      upper: [0.5],
      leverArms: [1],
      tolerance: 1e-8,
      seedCoordinates: [[0.25]],
      maxBoxes: 1,
      evaluate: arc,
    });
    expect(result.status).toBe('sample-feasible');
    expect(result.boxesVisited).toBe(0);
    expect(result.forwardEvaluations).toBe(1);
  });

  it('never certifies infeasibility when coordinate-speed bounds are unverified', () => {
    const result = classifyJointLimitedWorkspaceTarget({
      target: [0, 2, 0],
      lower: [-0.5],
      upper: [0.5],
      leverArms: [1],
      tolerance: 0.05,
      evaluate: arc,
    });
    expect(result.status).toBe('indeterminate');
    expect(result.certifiedDistanceLowerBound).toBe(0);
  });

  it('records the best residual across all known poses, not just the first feasible seed', () => {
    const target = arc([0.25]);
    const result = classifyJointLimitedWorkspaceTarget({
      target,
      lower: [-0.5],
      upper: [0.5],
      leverArms: [1],
      tolerance: 0.1,
      seedCoordinates: [[0.2], [0.25]],
      maxBoxes: 1,
      evaluate: arc,
    });
    expect(result.status).toBe('sample-feasible');
    expect(result.forwardEvaluations).toBe(2);
    expect(result.bestSampleResidual).toBeLessThan(1e-10);
    expect(result.bestSampleCoordinates[0]).toBeCloseTo(0.25, 10);
  });

  it('certifies a target outside the bounded workspace', () => {
    const result = classifyJointLimitedWorkspaceTarget({
      target: [0, 2, 0],
      lower: [-0.5],
      upper: [0.5],
      leverArms: [1],
      tolerance: 0.05,
      certificationBoundsVerified: true,
      evaluate: arc,
    });
    expect(result.status).toBe('certified-infeasible');
    expect(result.certifiedDistanceLowerBound).toBeGreaterThan(0.05);
    expect(result.boxesVisited).toBe(1);
  });

  it('does not confuse an exhausted search budget with infeasibility', () => {
    const result = classifyJointLimitedWorkspaceTarget({
      target: arc([0.25]),
      lower: [-0.5],
      upper: [0.5],
      leverArms: [1],
      tolerance: 1e-4,
      maxBoxes: 1,
      evaluate: arc,
    });
    expect(result.status).toBe('indeterminate');
    expect(result.certifiedDistanceLowerBound).toBe(0);
    expect(result.unresolvedBoxes).toBeGreaterThan(0);
  });

  it('finds an interior configuration after deterministic subdivision', () => {
    const target = arc([0.25]);
    const result = classifyJointLimitedWorkspaceTarget({
      target,
      lower: [-0.5],
      upper: [0.5],
      leverArms: [1],
      tolerance: 1e-8,
      maxBoxes: 8,
      evaluate: arc,
    });
    expect(result.status).toBe('sample-feasible');
    expect(result.bestSampleResidual).toBeLessThan(1e-8);
    expect(result.bestSampleCoordinates[0]).toBeCloseTo(0.25, 8);
  });

  it('retains uncertainty when omitted degrees of freedom have non-zero motion slack', () => {
    const result = classifyJointLimitedWorkspaceTarget({
      target: [0, 2, 0],
      lower: [-0.5],
      upper: [0.5],
      leverArms: [1],
      omittedMotionBound: 2,
      tolerance: 0.05,
      certificationBoundsVerified: true,
      maxBoxes: 1,
      evaluate: arc,
    });
    expect(result.status).toBe('indeterminate');
  });

  it('rejects malformed bounds and non-finite forward kinematics', () => {
    expect(() => classifyJointLimitedWorkspaceTarget({
      target: [0, 0, 0],
      lower: [1],
      upper: [0],
      leverArms: [1],
      tolerance: 0.1,
      evaluate: arc,
    })).toThrow(/lower bounds/);
    expect(() => classifyJointLimitedWorkspaceTarget({
      target: [0, 0, 0],
      lower: [-1],
      upper: [1],
      leverArms: [-1],
      tolerance: 0.1,
      evaluate: arc,
    })).toThrow(/lever arms/);
    expect(() => classifyJointLimitedWorkspaceTarget({
      target: [0, 0, 0],
      lower: [-1],
      upper: [1],
      leverArms: [1],
      tolerance: 0.1,
      evaluate: () => [Number.NaN, 0, 0],
    })).toThrow(/forward-kinematic result/);
  });
});
