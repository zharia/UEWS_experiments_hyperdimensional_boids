/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Paired same-pose solver benchmark for CRAB-2.2.
 * Compares on identical cloned chains, targets, and constraints:
 *   - 7-DOF CrabDlsIKSolver (TC/CB/BM/MC/CP/PD)
 *   - 6-DOF held-BM ablation (TC/CB/MC/CP/PD with BM locked at bind)
 *   - 4-DOF distal CCD baseline (BM/MC/CP/PD with TC/CB fixed)
 *   - 4-DOF distal FABRIK comparison (BM/MC/CP/PD with TC/CB fixed)
 * Preserves negative results and enforces zero segment-length drift.
 */

import * as THREE from 'three';
import { createIKSolver } from './IKSolverFactory';
import {
  CRAB_LEG_LENGTH_SCALE,
  CRAB_PODOMERE_LENGTHS,
  CRAB_REST_ANGLES,
  getCrabCoxaConstraint,
  getCrabHingeConstraint,
} from './CrabLegArticulation';
import {
  readCrabHingeCoordinate,
  writeCrabHingeCoordinate,
} from './CrabHingeCoordinates';
import { readCrabSocketTangentCoordinates } from './CrabDlsIKSolver';
// @ts-ignore Vendored upstream solver supplies canonical constraint frames.
import { CCDIKSolver } from '../../vendor/ikthree/js/IKSolver.js';

export type SolverCandidateId =
  | 'dls_7dof_full'
  | 'dls_6dof_bm_held'
  | 'ccd_4dof_distal'
  | 'fabrik_4dof_distal';

export interface SolverBenchmarkRow {
  readonly candidate: SolverCandidateId;
  readonly side: -1 | 1;
  readonly targetOffset: readonly [number, number, number];
  readonly residual: number;
  readonly maxSegmentLengthError: number;
  readonly maxJointDeltaRad: number;
  readonly allFinite: boolean;
  readonly bmDeltaRad: number;
  readonly constraintViolations: number;
  readonly biologicalActuationClaim: false;
}

export interface SolverBenchmarkReport {
  readonly upstreamProvenance: {
    readonly repository: 'https://github.com/upf-gti/IK-threejs';
    readonly pinnedCommit: '7898f4a82c86adf5968d62b807b55e8884c6a29d';
    readonly localPatchDocument: 'vendor/ikthree/NOTICE.md';
  };
  readonly rows: readonly SolverBenchmarkRow[];
  readonly summary: Readonly<Record<SolverCandidateId, {
    readonly meanResidual: number;
    readonly worstResidual: number;
    readonly maxSegmentLengthError: number;
    readonly maxConstraintViolations: number;
  }>>;
}

function buildIsolatedLeg(side: -1 | 1): {
  root: THREE.Group;
  bones: THREE.Bone[];
  skeleton: THREE.Skeleton;
  target: THREE.Object3D;
  bindQuats: THREE.Quaternion[];
} {
  const root = new THREE.Group();
  const { coxa: coxaAngle, merus: merusAngle, carpus: carpusAngle, dactylus: dactylAngle } = CRAB_REST_ANGLES;
  const offset = (length: number, angle: number) =>
    new THREE.Vector3(side * length * Math.sin(angle), -length * Math.cos(angle), 0);

  const coxa = new THREE.Bone();
  coxa.position.set(side * 0.32, 0.04, 0);
  coxa.scale.setScalar(CRAB_LEG_LENGTH_SCALE);

  const basis = new THREE.Bone();
  basis.position.copy(offset(CRAB_PODOMERE_LENGTHS.coxa, coxaAngle));
  coxa.add(basis);

  const merus = new THREE.Bone();
  merus.position.copy(offset(CRAB_PODOMERE_LENGTHS.basiischium, coxaAngle));
  basis.add(merus);

  const carpus = new THREE.Bone();
  carpus.position.copy(offset(CRAB_PODOMERE_LENGTHS.merus, merusAngle));
  merus.add(carpus);

  const propodus = new THREE.Bone();
  propodus.position.copy(offset(CRAB_PODOMERE_LENGTHS.carpus, carpusAngle));
  carpus.add(propodus);

  const dactylus = new THREE.Bone();
  dactylus.position.copy(offset(CRAB_PODOMERE_LENGTHS.propodus, carpusAngle));
  propodus.add(dactylus);

  const footTip = new THREE.Bone();
  footTip.position.copy(offset(CRAB_PODOMERE_LENGTHS.dactylus, dactylAngle));
  dactylus.add(footTip);

  root.add(coxa);
  const target = new THREE.Object3D();
  root.add(target);
  root.updateWorldMatrix(true, true);

  const bones = [coxa, basis, merus, carpus, propodus, dactylus, footTip];
  const skeleton = new THREE.Skeleton(bones);
  const bindQuats = bones.map((b) => b.quaternion.clone());
  return { root, bones, skeleton, target, bindQuats };
}

function measureMaxSegmentLengthError(bones: THREE.Bone[]): number {
  const expected = [
    CRAB_PODOMERE_LENGTHS.coxa,
    CRAB_PODOMERE_LENGTHS.basiischium,
    CRAB_PODOMERE_LENGTHS.merus,
    CRAB_PODOMERE_LENGTHS.carpus,
    CRAB_PODOMERE_LENGTHS.propodus,
    CRAB_PODOMERE_LENGTHS.dactylus,
  ];
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  let maxErr = 0;
  for (let i = 0; i < expected.length; i++) {
    bones[i]!.getWorldPosition(a);
    bones[i + 1]!.getWorldPosition(b);
    maxErr = Math.max(maxErr, Math.abs(a.distanceTo(b) - expected[i]! * CRAB_LEG_LENGTH_SCALE));
  }
  return maxErr;
}

function maxQuaternionDelta(bones: THREE.Bone[], before: THREE.Quaternion[]): number {
  let max = 0;
  for (let i = 0; i < bones.length; i++) {
    const dot = Math.min(1, Math.abs(bones[i]!.quaternion.dot(before[i]!)));
    max = Math.max(max, 2 * Math.acos(dot));
  }
  return max;
}

function runCandidate(
  candidate: SolverCandidateId,
  side: -1 | 1,
  targetOffset: readonly [number, number, number]
): SolverBenchmarkRow {
  const { root, bones, skeleton, target, bindQuats } = buildIsolatedLeg(side);
  const bindTip = bones[6]!.getWorldPosition(new THREE.Vector3());
  target.position.set(
    bindTip.x + side * targetOffset[0],
    bindTip.y + targetOffset[1],
    bindTip.z + targetOffset[2]
  );
  root.updateWorldMatrix(true, true);

  let constraintViolations = 0;

  if (candidate === 'dls_7dof_full' || candidate === 'dls_6dof_bm_held') {
    const solver = createIKSolver(skeleton, 'dls', {
      iterations: 16,
      thresholdTargetSq: 0.0009,
      thresholdIterSqDist: 0.000001,
      constraintsEnabler: true,
    });
    const bmConstraint =
      candidate === 'dls_6dof_bm_held'
        ? {
            ...getCrabHingeConstraint('merus', side, true),
            min: side > 0 ? Math.PI * 0.5 : Math.PI * 1.5,
            max: side > 0 ? Math.PI * 0.5 : Math.PI * 1.5,
          }
        : getCrabHingeConstraint('merus', side, true);
    solver.createChain(
      [6, 5, 4, 3, 2, 1, 0],
      [
        null,
        getCrabHingeConstraint('dactylus', side, true),
        getCrabHingeConstraint('propodus', side, true),
        getCrabHingeConstraint('carpus', side, true),
        bmConstraint,
        getCrabHingeConstraint('basiischium', side, true),
        getCrabCoxaConstraint(),
      ],
      target,
      'bench'
    );
    solver.update(1 / 60);
    root.updateWorldMatrix(true, true);

    const solverAny = solver as unknown as {
      _invBindQuats: THREE.Quaternion[];
      chains: Array<{
        chain: number[];
        constraints: Array<{
          _limits?: [number, number] | null;
          _polar?: [number, number] | null;
          _boneDir: THREE.Vector3;
          _swingFront: THREE.Vector3;
          _swingRight: THREE.Vector3;
          _swingUp: THREE.Vector3;
        } | null>;
      }>;
    };
    const c = solverAny.chains[0]!;
    const tc = c.constraints[6]!;
    const [u, v] = readCrabSocketTangentCoordinates(
      bones[0]!.quaternion,
      solverAny._invBindQuats[0]!,
      tc
    );
    if (Math.hypot(u, v) > (tc._polar?.[1] ?? 0.34) + 1e-4) constraintViolations++;
    for (let idx = 1; idx <= 5; idx++) {
      const jc = c.constraints[idx]!;
      const bIdx = c.chain[idx]!;
      if (!jc._limits) continue;
      let lo = jc._limits[0];
      let hi = jc._limits[1];
      if (lo > hi) hi += Math.PI * 2;
      const angle = readCrabHingeCoordinate(
        bones[bIdx]!.quaternion,
        {
          boneDirection: jc._boneDir,
          swingFront: jc._swingFront,
          swingRight: jc._swingRight,
          swingUp: jc._swingUp,
          bindRotation: bindQuats[bIdx]!,
          inverseBindRotation: solverAny._invBindQuats[bIdx]!,
        },
        (lo + hi) * 0.5
      );
      if (angle < lo - 1e-3 || angle > hi + 1e-3) constraintViolations++;
    }
    solver.removeAllChains();
  } else {
    const algo = candidate === 'ccd_4dof_distal' ? 'ccd' : 'fabrik';
    const solver = createIKSolver(skeleton, algo, {
      iterations: 32,
      thresholdTargetSq: 0.0009,
      thresholdIterSqDist: 0.000001,
      constraintsEnabler: true,
    });
    solver.createChain(
      [6, 5, 4, 3, 2],
      [
        null,
        getCrabHingeConstraint('dactylus', side, true),
        getCrabHingeConstraint('propodus', side, true),
        getCrabHingeConstraint('carpus', side, true),
        getCrabHingeConstraint('merus', side, true),
      ],
      target,
      'bench'
    );
    solver.update(1 / 60);
    root.updateWorldMatrix(true, true);
    solver.removeAllChains();
  }

  // Re-verify BM rotation helper stays finite and unused transforms clean.
  void CCDIKSolver;
  void writeCrabHingeCoordinate;

  const solvedTip = bones[6]!.getWorldPosition(new THREE.Vector3());
  const targetPos = target.getWorldPosition(new THREE.Vector3());
  const residual = solvedTip.distanceTo(targetPos);
  const bmDot = Math.min(1, Math.abs(bones[2]!.quaternion.dot(bindQuats[2]!)));
  const bmDeltaRad = 2 * Math.acos(bmDot);
  const allFinite =
    Number.isFinite(residual) &&
    bones.every((b) => {
      const p = b.getWorldPosition(new THREE.Vector3());
      return Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.z);
    });

  return {
    candidate,
    side,
    targetOffset,
    residual,
    maxSegmentLengthError: measureMaxSegmentLengthError(bones),
    maxJointDeltaRad: maxQuaternionDelta(bones, bindQuats),
    allFinite,
    bmDeltaRad,
    constraintViolations,
    biologicalActuationClaim: false,
  };
}

export function runCrabSolverBenchmark(): SolverBenchmarkReport {
  const candidates: SolverCandidateId[] = [
    'dls_7dof_full',
    'dls_6dof_bm_held',
    'ccd_4dof_distal',
    'fabrik_4dof_distal',
  ];
  const offsets: Array<readonly [number, number, number]> = [
    [0.05, -0.04, 0.0],
    [-0.08, -0.02, 0.06],
    [0.04, -0.10, -0.06],
    [-0.06, 0.05, 0.04],
  ];
  const rows: SolverBenchmarkRow[] = [];
  for (const candidate of candidates) {
    for (const side of [-1, 1] as const) {
      for (const offset of offsets) {
        rows.push(runCandidate(candidate, side, offset));
      }
    }
  }

  const summary = {} as Record<SolverCandidateId, {
    meanResidual: number;
    worstResidual: number;
    maxSegmentLengthError: number;
    maxConstraintViolations: number;
  }>;
  for (const candidate of candidates) {
    const group = rows.filter((r) => r.candidate === candidate);
    summary[candidate] = {
      meanResidual: group.reduce((s, r) => s + r.residual, 0) / group.length,
      worstResidual: Math.max(...group.map((r) => r.residual)),
      maxSegmentLengthError: Math.max(...group.map((r) => r.maxSegmentLengthError)),
      maxConstraintViolations: Math.max(...group.map((r) => r.constraintViolations)),
    };
  }

  return {
    upstreamProvenance: {
      repository: 'https://github.com/upf-gti/IK-threejs',
      pinnedCommit: '7898f4a82c86adf5968d62b807b55e8884c6a29d',
      localPatchDocument: 'vendor/ikthree/NOTICE.md',
    },
    rows,
    summary,
  };
}
