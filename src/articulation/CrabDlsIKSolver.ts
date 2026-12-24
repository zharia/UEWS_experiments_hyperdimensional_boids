/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Bounded DLS/QP solver for the complete seven-frame crab leg chain.
 * Five anatomical hinges and the two-DOF thorax-coxa socket are represented
 * in their canonical bind frames; all derivatives are measured from the
 * actual forward-kinematics map rather than assumed revolute axes.
 */
import * as THREE from 'three';
// @ts-ignore Vendored JavaScript supplies canonical bind-frame construction.
import { CCDIKSolver } from '../../vendor/ikthree/js/IKSolver.js';
import {
  readCrabHingeCoordinate,
  writeCrabHingeCoordinate,
  angularVelocityPositionJacobian,
} from './CrabHingeCoordinates';
import { buildDampedJacobianQP, solveBoxConstrainedQuadraticIterative } from './BoundedJacobianQP';
import type { IKChainSolver } from './IKSolverFactory';

type JointConstraint = {
  _limits: [number, number] | null;
  _polar?: [number, number] | null;
  _azimuth?: [number, number] | null;
  _lastConstrainedAngle: number | null;
  _boneDir: THREE.Vector3;
  _swingFront: THREE.Vector3;
  _swingRight: THREE.Vector3;
  _swingUp: THREE.Vector3;
};
type Chain = {
  name: string;
  chain: number[];
  constraints: Array<JointConstraint | null>;
  target: THREE.Object3D;
  enabler: boolean;
};
type FrameBuilder = {
  chains: Chain[];
  _bindQuats: THREE.Quaternion[];
  _invBindQuats: THREE.Quaternion[];
  createChain(chain: number[], constraints: Array<Record<string, unknown> | null> | null, target: THREE.Object3D, name?: string): void;
  removeAllChains(): void;
};
type JointFrame = {
  bone: THREE.Bone;
  constraint: JointConstraint;
  bindRotation: THREE.Quaternion;
  inverseBindRotation: THREE.Quaternion;
  baselineRotation: THREE.Quaternion;
  kind: 'hinge' | 'socket';
  offset: number;
  lower: number[];
  upper: number[];
  polarMax?: number;
};

const TWO_PI = Math.PI * 2;

function extractTwist(rotation: THREE.Quaternion, axis: THREE.Vector3): THREE.Quaternion {
  const projected = new THREE.Vector3(rotation.x, rotation.y, rotation.z).projectOnVector(axis);
  return new THREE.Quaternion(projected.x, projected.y, projected.z, rotation.w).normalize();
}

export function readCrabSocketTangentCoordinates(
  rotation: THREE.Quaternion,
  inverseBindRotation: THREE.Quaternion,
  constraint: Pick<JointConstraint, '_boneDir' | '_swingFront' | '_swingRight' | '_swingUp'>
): [number, number] {
  const relative = rotation.clone().multiply(inverseBindRotation);
  const twist = extractTwist(relative, constraint._boneDir);
  const swing = relative.multiply(twist.invert()).normalize();
  const direction = constraint._boneDir.clone().applyQuaternion(swing).normalize();
  const polar = Math.acos(THREE.MathUtils.clamp(constraint._swingFront.dot(direction), -1, 1));
  const uProjection = constraint._swingRight.dot(direction);
  const vProjection = constraint._swingUp.dot(direction);
  const planarLength = Math.hypot(uProjection, vProjection);
  if (planarLength < 1e-10) return [0, 0];
  const scale = polar / planarLength;
  return [uProjection * scale, vProjection * scale];
}

export function writeCrabSocketTangentCoordinates(
  baselineRotation: THREE.Quaternion,
  bindRotation: THREE.Quaternion,
  inverseBindRotation: THREE.Quaternion,
  constraint: Pick<JointConstraint, '_boneDir' | '_swingFront' | '_swingRight' | '_swingUp'>,
  u: number,
  v: number
): THREE.Quaternion {
  const polar = Math.hypot(u, v);
  const cosPolar = Math.cos(polar);
  const sincPolar = polar > 1e-6 ? Math.sin(polar) / polar : 1 - (polar * polar) / 6;
  const direction = constraint._swingFront.clone().multiplyScalar(cosPolar)
    .addScaledVector(constraint._swingRight, u * sincPolar)
    .addScaledVector(constraint._swingUp, v * sincPolar)
    .normalize();
  const relative = baselineRotation.clone().multiply(inverseBindRotation);
  const twist = extractTwist(relative, constraint._boneDir);
  const swing = new THREE.Quaternion().setFromUnitVectors(constraint._boneDir, direction);
  return swing.multiply(twist).multiply(bindRotation).normalize();
}

function projectSocketCandidateToDisk(
  values: number[],
  initial: number[],
  entries: JointFrame[],
  constrainPolar: boolean,
  temporalLimit: number,
): void {
  for (const entry of entries) {
    if (entry.kind !== 'socket') continue;
    let u = values[entry.offset]!;
    let v = values[entry.offset + 1]!;
    const u0 = initial[entry.offset]!;
    const v0 = initial[entry.offset + 1]!;
    const initialInPolar = entry.polarMax === undefined || Math.hypot(u0, v0) <= entry.polarMax + 1e-9;
    // Bound Euclidean geodesic socket motion when the baseline is inside the
    // anatomical cone; otherwise let the anatomical cone projection dominate.
    if (!constrainPolar || initialInPolar) {
      const du = u - u0;
      const dv = v - v0;
      const stepRadius = Math.hypot(du, dv);
      if (stepRadius > temporalLimit && stepRadius > 1e-12) {
        const stepScale = temporalLimit / stepRadius;
        u = u0 + du * stepScale;
        v = v0 + dv * stepScale;
      }
    }
    if (constrainPolar && entry.polarMax !== undefined) {
      const radius = Math.hypot(u, v);
      if (radius > entry.polarMax && radius > 1e-12) {
        const scale = entry.polarMax / radius;
        u *= scale;
        v *= scale;
      }
    }
    values[entry.offset] = u;
    values[entry.offset + 1] = v;
  }
}

/** Spatial angular velocity of one solver coordinate, in world space. */
function coordinateAngularVelocityWorld(
  entry: JointFrame,
  coordinate: number,
  value: number,
  otherCoordinateValue: number,
  parentWorldRotation: THREE.Quaternion,
  step = 1e-4
): THREE.Vector3 {
  const rotationAt = (sample: number): THREE.Quaternion => {
    if (entry.kind === 'hinge') {
      return writeCrabHingeCoordinate(entry.baselineRotation, {
        boneDirection: entry.constraint._boneDir,
        swingFront: entry.constraint._swingFront,
        swingRight: entry.constraint._swingRight,
        swingUp: entry.constraint._swingUp,
        bindRotation: entry.bindRotation,
        inverseBindRotation: entry.inverseBindRotation,
      }, sample);
    }
    const u = coordinate === entry.offset ? sample : otherCoordinateValue;
    const v = coordinate === entry.offset + 1 ? sample : otherCoordinateValue;
    return writeCrabSocketTangentCoordinates(
      entry.baselineRotation,
      entry.bindRotation,
      entry.inverseBindRotation,
      entry.constraint,
      u,
      v
    );
  };
  const positive = rotationAt(value + step);
  const negative = rotationAt(value - step);
  const delta = positive.multiply(negative.invert()).normalize();
  if (delta.w < 0) delta.set(-delta.x, -delta.y, -delta.z, -delta.w);
  const vector = new THREE.Vector3(delta.x, delta.y, delta.z);
  const magnitude = vector.length();
  if (magnitude < 1e-12) return new THREE.Vector3();
  const angularSpeed = 2 * Math.atan2(magnitude, delta.w) / (2 * step);
  return vector.multiplyScalar(angularSpeed / magnitude).applyQuaternion(parentWorldRotation);
}

/** Per-frame solver trace consumed by the interactive crab-locomotion laboratory. */
export type CrabSolverChainTelemetry = {
  name: string;
  target: [number, number, number];
  initialTip: [number, number, number];
  finalTip: [number, number, number];
  initialResidual: number;
  finalResidual: number;
  iterationResiduals: number[];
  coordinates: number[];
  lowerBounds: number[];
  upperBounds: number[];
  lastStep: number[];
};

export class CrabDlsIKSolver implements IKChainSolver {
  private readonly frames: FrameBuilder;
  public readonly skeleton: THREE.Skeleton;
  public constraintsEnabler = true;
  /** Immutable diagnostic snapshot from the most recent update, one record per solved chain. */
  public lastFrameTelemetry: CrabSolverChainTelemetry[] = [];
  public get chains(): Chain[] { return this.frames.chains; }
  public get _bindQuats(): THREE.Quaternion[] { return this.frames._bindQuats; }
  public get _invBindQuats(): THREE.Quaternion[] { return this.frames._invBindQuats; }
  private iterations = 16;
  private damping = 0.04;
  private continuityWeight = 0.01;
  private trustRadius = 0.10;
  private residualTolerance = 0.03;

  constructor(skeleton: THREE.Skeleton) {
    this.skeleton = skeleton;
    this.frames = new CCDIKSolver(skeleton) as unknown as FrameBuilder;
  }

  setConfiguration(options: {
    constraintsEnabler?: boolean;
    iterations?: number;
    thresholdTargetSq?: number;
    thresholdCosAngle?: number;
    thresholdAngle?: number;
    thresholdIterSqDist?: number;
  }): void {
    this.constraintsEnabler = options.constraintsEnabler ?? this.constraintsEnabler;
    this.iterations = Math.max(1, Math.floor(options.iterations ?? this.iterations));
    if (options.thresholdTargetSq !== undefined && options.thresholdTargetSq >= 0) {
      this.residualTolerance = Math.sqrt(options.thresholdTargetSq);
    }
  }

  createChain(chain: number[], constraints: Array<Record<string, unknown> | null> | null, target: THREE.Object3D, name = ''): void {
    this.frames.createChain(chain, constraints, target, name);
  }
  removeAllChains(): void { this.frames.removeAllChains(); }
  getChain(name: string): Chain | null { return this.frames.chains.find((chain) => chain.name === name) ?? null; }
  setChainEnabler(name: string, enabled: boolean): boolean {
    const chain = this.getChain(name);
    if (!chain) return false;
    chain.enabler = !!enabled;
    return true;
  }
  setChainEnablerAll(enabled: boolean): void {
    for (const chain of this.frames.chains) chain.enabler = !!enabled;
  }

  update(deltaSeconds = 1 / 60): void {
    this.lastFrameTelemetry = [];
    const dt = Number.isFinite(deltaSeconds) && deltaSeconds > 0 ? deltaSeconds : 1 / 60;
    const temporalLimit = Math.min(0.30, 18 * dt);

    for (const chain of this.frames.chains) {
      if (!chain.enabler || chain.chain.length !== 7) continue;
      const entries: JointFrame[] = [];
      let offset = 0;
      let valid = true;

      for (let index = 1; index < chain.chain.length; index++) {
        const constraint = chain.constraints[index];
        const boneIndex = chain.chain[index]!;
        const bone = this.skeleton.bones[boneIndex]!;
        if (!constraint) { valid = false; break; }
        const frame: JointFrame = {
          bone, constraint,
          bindRotation: this.frames._bindQuats[boneIndex]!,
          inverseBindRotation: this.frames._invBindQuats[boneIndex]!,
          baselineRotation: bone.quaternion.clone(),
          kind: constraint._limits ? 'hinge' : 'socket',
          offset,
          lower: [],
          upper: [],
        };
        if (frame.kind === 'hinge') {
          let lower = constraint._limits![0];
          let upper = constraint._limits![1];
          if (lower > upper) upper += TWO_PI;
          const reference = constraint._lastConstrainedAngle ?? (lower + upper) * 0.5;
          const coordinate = readCrabHingeCoordinate(frame.baselineRotation, {
            boneDirection: constraint._boneDir,
            swingFront: constraint._swingFront,
            swingRight: constraint._swingRight,
            swingUp: constraint._swingUp,
            bindRotation: frame.bindRotation,
            inverseBindRotation: frame.inverseBindRotation,
          }, reference);
          frame.lower = [lower];
          frame.upper = [upper];
          (frame as JointFrame & { initial?: number[] }).initial = [coordinate];
          offset++;
        } else if (constraint._polar) {
          const [u, v] = readCrabSocketTangentCoordinates(
            frame.baselineRotation,
            frame.inverseBindRotation,
            constraint
          );
          const polarMax = constraint._polar[1];
          frame.polarMax = polarMax;
          frame.lower = [-polarMax, -polarMax];
          frame.upper = [polarMax, polarMax];
          (frame as JointFrame & { initial?: number[] }).initial = [u, v];
          offset += 2;
        } else {
          valid = false;
          break;
        }
        entries.push(frame);
      }
      if (!valid || entries.length !== 6 || offset !== 7) continue;

      const isInitialSolve = entries.every(
        (entry) => entry.kind !== 'hinge' || entry.constraint._lastConstrainedAngle === null
      );
      const effectiveTemporalLimit = isInitialSolve ? Math.PI * 2 : temporalLimit;

      const initial = entries.flatMap((entry) => (entry as JointFrame & { initial: number[] }).initial);
      const coordinates = initial.slice();
      const effector = this.skeleton.bones[chain.chain[0]!]!;
      const apply = (values: number[]) => {
        for (const entry of entries) {
          if (entry.kind === 'hinge') {
            entry.bone.quaternion.copy(writeCrabHingeCoordinate(
              entry.baselineRotation,
              {
                boneDirection: entry.constraint._boneDir,
                swingFront: entry.constraint._swingFront,
                swingRight: entry.constraint._swingRight,
                swingUp: entry.constraint._swingUp,
                bindRotation: entry.bindRotation,
                inverseBindRotation: entry.inverseBindRotation,
              },
              values[entry.offset]!,
            ));
          } else {
            entry.bone.quaternion.copy(writeCrabSocketTangentCoordinates(
              entry.baselineRotation,
              entry.bindRotation,
              entry.inverseBindRotation,
              entry.constraint,
              values[entry.offset]!,
              values[entry.offset + 1]!,
            ));
          }
        }
        effector.updateWorldMatrix(true, false);
        return effector.getWorldPosition(new THREE.Vector3());
      };
      const target = chain.target.getWorldPosition(new THREE.Vector3());
      const evaluate = (values: number[]) => apply(values);
      const initialTip = evaluate(coordinates);
      const initialResidual = initialTip.distanceTo(target);
      let residual = initialResidual;
      let previousStep = new Array<number>(offset).fill(0);
      const iterationResiduals: number[] = [];
      let lastLowerBounds = new Array<number>(offset).fill(0);
      let lastUpperBounds = new Array<number>(offset).fill(0);

      for (let iteration = 0; iteration < this.iterations && residual > this.residualTolerance; iteration++) {
        const tip = evaluate(coordinates);
        const error = target.clone().sub(tip);
        const pivots: THREE.Vector3[] = [];
        const angularVelocities: THREE.Vector3[] = [];
        for (const entry of entries) {
          const pivot = entry.bone.getWorldPosition(new THREE.Vector3());
          const parentRotation = entry.bone.parent!.getWorldQuaternion(new THREE.Quaternion());
          const count = entry.kind === 'hinge' ? 1 : 2;
          for (let local = 0; local < count; local++) {
            const coordinate = entry.offset + local;
            pivots.push(pivot.clone());
            angularVelocities.push(coordinateAngularVelocityWorld(
              entry, coordinate, coordinates[coordinate]!,
              entry.kind === 'socket' ? coordinates[entry.offset + (local === 0 ? 1 : 0)]! : coordinates[coordinate]!,
              parentRotation,
            ));
          }
        }
        const jacobian = angularVelocityPositionJacobian(tip, pivots, angularVelocities);
        const lower = new Array<number>(offset);
        const upper = new Array<number>(offset);
        for (const entry of entries) {
          for (let local = 0; local < entry.lower.length; local++) {
            const i = entry.offset + local;
            const jointLower = this.constraintsEnabler
              ? entry.lower[local]! - coordinates[i]!
              : -Math.PI;
            const jointUpper = this.constraintsEnabler
              ? entry.upper[local]! - coordinates[i]!
              : Math.PI;
            lower[i] = Math.max(
              jointLower,
              -this.trustRadius,
              initial[i]! - effectiveTemporalLimit - coordinates[i]!,
            );
            upper[i] = Math.min(
              jointUpper,
              this.trustRadius,
              initial[i]! + effectiveTemporalLimit - coordinates[i]!,
            );
            // A bind pose can begin outside the active gait envelope (notably
            // when switching from the unconstrained anatomical pose). In that
            // case the temporal/trust window may not intersect the legal joint
            // interval. Do not hand an inverted box to the QP: take the
            // smallest direct corrective step to the nearest legal boundary.
            // Anatomical limits outrank the soft temporal and trust bounds.
            if (lower[i]! > upper[i]!) {
              const correction = THREE.MathUtils.clamp(0, jointLower, jointUpper);
              lower[i] = correction;
              upper[i] = correction;
            }
          }
        }
        lastLowerBounds = lower.slice();
        lastUpperBounds = upper.slice();
        const qp = buildDampedJacobianQP({
          jacobian,
          error: error.toArray(),
          damping: this.damping,
          continuityWeight: this.continuityWeight,
          previousStep,
          lower,
          upper,
        });
        const solved = solveBoxConstrainedQuadraticIterative(qp);
        let accepted = false;
        for (const alpha of [1, 0.5, 0.25, 0.125]) {
          const candidate = coordinates.map((value, index) => value + alpha * solved.solution[index]!);
          projectSocketCandidateToDisk(
            candidate,
            initial,
            entries,
            this.constraintsEnabler,
            effectiveTemporalLimit,
          );
          const candidateResidual = evaluate(candidate).distanceTo(target);
          if (candidateResidual < residual - 1e-8) {
            previousStep = candidate.map((value, index) => value - coordinates[index]!);
            for (let i = 0; i < offset; i++) coordinates[i] = candidate[i]!;
            residual = candidateResidual;
            accepted = true;
            break;
          }
        }
        iterationResiduals.push(residual);
        if (!accepted) break;
      }
      const finalTip = evaluate(coordinates);
      this.lastFrameTelemetry.push({
        name: chain.name,
        target: [target.x, target.y, target.z],
        initialTip: [initialTip.x, initialTip.y, initialTip.z],
        finalTip: [finalTip.x, finalTip.y, finalTip.z],
        initialResidual,
        finalResidual: finalTip.distanceTo(target),
        iterationResiduals,
        coordinates: coordinates.slice(),
        lowerBounds: lastLowerBounds,
        upperBounds: lastUpperBounds,
        lastStep: previousStep.slice(),
      });
      if (this.constraintsEnabler) {
        for (const entry of entries) {
          if (entry.kind === 'hinge') {
            entry.constraint._lastConstrainedAngle = coordinates[entry.offset]!;
          }
        }
      }
    }
  }
}
