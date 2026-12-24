import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { BoidSimulation4D } from '../src/simulation/boids4D';
import type { ProceduralFloraSimulation } from '../src/simulation/flora';
import { MicroFaunaSimulation } from '../src/simulation/microFauna';
import {
  CRAB_JOINT_CALIBRATION,
  CrabArticulationRig,
  auditCrabJointCalibration,
  getBindNeutralAngleRad,
  intervalWidthModTwoPi,
  runCrabSolverBenchmark,
  unwrapAngleNearReference,
  wrapAngleZeroToTwoPi,
} from '../src/articulation';
import { classifyJointLimitedWorkspaceTarget } from '../src/articulation/JointLimitedWorkspace';

function makeRig() {
  const boidSim = new BoidSimulation4D(4, 1);
  const flora = { width: 512, height: 256, cleanRadius: () => undefined } as unknown as ProceduralFloraSimulation;
  const sim = new MicroFaunaSimulation(boidSim, flora);
  const entity = sim.entities.find((e) => e.species === 'shore_crab')!;
  const root = new THREE.Group();
  const geom = new THREE.BoxGeometry(0.05, 0.05, 0.05);
  const mat = new THREE.MeshBasicMaterial();
  const rig = new CrabArticulationRig(
    root,
    sim,
    entity,
    { coxa: geom, merus: geom, carpus: geom, dactylus: geom },
    { coxa: mat, merus: mat, dactylus: mat },
    { isHermit: false }
  );
  return {
    root,
    rig,
    dispose: () => {
      rig.dispose();
      geom.dispose();
      mat.dispose();
    },
  };
}

describe('CRAB-2.1 — ROM and bind-pose calibration', () => {
  it('separates bind neutral, measured Table 3 ROM widths, operational limits, and null preferred postures', () => {
    const { rig, dispose } = makeRig();
    try {
      const summary = auditCrabJointCalibration(rig);
      expect(summary.allHingeWidthsMatchTable3).toBe(true);
      expect(summary.allOperationalWithinAnatomical).toBe(true);
      expect(summary.preferredPosturesKeptNull).toBe(true);
      expect(summary.bmActuationUnresolved).toBe(true);
      expect(summary.solverWrappedIntervalChecks).toBe(40); // 8 legs * 5 hinges
      expect(summary.solverWrappedIntervalFailures).toBe(0);

      expect(getBindNeutralAngleRad('BM', 1)).toBeCloseTo(Math.PI * 0.5, 9);
      expect(getBindNeutralAngleRad('BM', -1)).toBeCloseTo(Math.PI * 1.5, 9);
      expect(getBindNeutralAngleRad('MC', 1)).toBe(0);

      expect(wrapAngleZeroToTwoPi(-0.35)).toBeCloseTo(Math.PI * 2 - 0.35, 9);
      expect(unwrapAngleNearReference(Math.PI * 2 - 0.35, 0)).toBeCloseTo(-0.35, 9);
      expect(intervalWidthModTwoPi(Math.PI * 2 - 0.35, 1.0)).toBeCloseTo(1.35, 9);
      expect(CRAB_JOINT_CALIBRATION.BM.endpointAllocationStatus).toBe('heuristic_provisional');
    } finally {
      dispose();
    }
  });
});

describe('CRAB-2.2 — Paired same-pose solver benchmark', () => {
  it('benchmarks 7-DOF DLS, held-BM 6-DOF DLS, 4-DOF CCD, and 4-DOF FABRIK with rigid segment lengths', () => {
    const report = runCrabSolverBenchmark();
    expect(report.upstreamProvenance.pinnedCommit).toBe('7898f4a82c86adf5968d62b807b55e8884c6a29d');
    expect(report.rows).toHaveLength(32);

    for (const row of report.rows) {
      expect(row.allFinite).toBe(true);
      expect(row.maxSegmentLengthError).toBeLessThan(1e-5);
      expect(row.biologicalActuationClaim).toBe(false);
      if (row.candidate === 'dls_6dof_bm_held') {
        expect(row.bmDeltaRad).toBeLessThan(1e-5);
      }
    }

    expect(report.summary.dls_7dof_full.maxConstraintViolations).toBe(0);
    expect(report.summary.dls_6dof_bm_held.maxConstraintViolations).toBe(0);
    // 7-DOF DLS should match or outperform held-BM ablation on worst residual (numerical property only).
    expect(report.summary.dls_7dof_full.meanResidual).toBeLessThanOrEqual(
      report.summary.dls_6dof_bm_held.meanResidual + 1e-4
    );
  });
});

describe('CRAB-2.3 — Reachability and continuity envelope', () => {
  it('classifies reachable interior points as sample-feasible and unreachable points as certified-infeasible under verified bounds', () => {
    const lower = [-0.5, -0.5];
    const upper = [0.5, 0.5];
    const evaluate = (q: number[]): readonly [number, number, number] => [
      Math.cos(q[0]!) * 0.5 + Math.cos(q[0]! + q[1]!) * 0.5,
      Math.sin(q[0]!) * 0.5 + Math.sin(q[0]! + q[1]!) * 0.5,
      0,
    ];

    const feasible = classifyJointLimitedWorkspaceTarget({
      target: [1.0, 0.0, 0.0],
      lower,
      upper,
      leverArms: [1.0, 0.5],
      coordinateSpeedBounds: [1, 1],
      certificationBoundsVerified: true,
      tolerance: 0.02,
      evaluate,
    });
    expect(feasible.status).toBe('sample-feasible');

    const infeasible = classifyJointLimitedWorkspaceTarget({
      target: [1.4, 0.0, 0.0],
      lower,
      upper,
      leverArms: [1.0, 0.5],
      coordinateSpeedBounds: [1, 1],
      certificationBoundsVerified: true,
      tolerance: 0.02,
      evaluate,
    });
    expect(infeasible.status).toBe('certified-infeasible');
    expect(infeasible.certifiedDistanceLowerBound).toBeGreaterThan(0.02);
  });

  it('refuses to certify infeasibility when coordinate speed bounds are unverified', () => {
    const result = classifyJointLimitedWorkspaceTarget({
      target: [5.0, 0.0, 0.0],
      lower: [-0.2],
      upper: [0.2],
      leverArms: [1.0],
      certificationBoundsVerified: false,
      tolerance: 0.05,
      maxBoxes: 8,
      evaluate: (q) => [Math.cos(q[0]!), Math.sin(q[0]!), 0],
    });
    expect(result.status).toBe('indeterminate');
  });
});
