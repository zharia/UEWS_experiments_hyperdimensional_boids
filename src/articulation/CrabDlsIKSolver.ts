/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Production constrained DLS solver for the crab's four-coordinate distal
 * chains. IK-threejs supplies canonical bind-frame hinge construction only;
 * target refinement is performed in bounded hinge coordinates.
 */
import * as THREE from 'three';
// @ts-ignore Vendored JavaScript supplies canonical hinge-frame construction.
import { CCDIKSolver } from '../../vendor/ikthree/js/IKSolver.js';
import {
  angularVelocityPositionJacobian,
  hingeCoordinateAngularVelocityWorld,
  readCrabHingeCoordinate,
  writeCrabHingeCoordinate,
} from './CrabHingeCoordinates';
import { buildDampedJacobianQP, solveBoxConstrainedQuadratic } from './BoundedJacobianQP';
import type { IKChainSolver } from './IKSolverFactory';

type HingeConstraint = {
  _limits: [number, number] | null;
  _lastConstrainedAngle: number | null;
  _boneDir: THREE.Vector3;
  _swingFront: THREE.Vector3;
  _swingRight: THREE.Vector3;
  _swingUp: THREE.Vector3;
};
type Chain = {
  name: string;
  chain: number[];
  constraints: Array<HingeConstraint | null>;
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

export class CrabDlsIKSolver implements IKChainSolver {
  private readonly frames: FrameBuilder;
  public readonly skeleton: THREE.Skeleton;
  public constraintsEnabler = true;

  public get chains(): Chain[] { return this.frames.chains; }
  public get _bindQuats(): THREE.Quaternion[] { return (this.frames as FrameBuilder & { _bindQuats: THREE.Quaternion[] })._bindQuats; }
  public get _invBindQuats(): THREE.Quaternion[] { return (this.frames as FrameBuilder & { _invBindQuats: THREE.Quaternion[] })._invBindQuats; }
  private iterations = 12;
  private damping = 0.04;
  private continuityWeight = 0.01;
  private trustRadius = 0.10;
  private residualTolerance = 0.035;

  constructor(skeleton: THREE.Skeleton) {
    this.skeleton = skeleton;
    // BaseSolver owns the canonical bind frames and hinge constraints. Its
    // CCD update is never invoked; this object is a frame/chain factory only.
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

  removeAllChains(): void {
    this.frames.removeAllChains();
  }

  getChain(name: string): Chain | null {
    return this.frames.chains.find((chain) => chain.name === name) ?? null;
  }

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
    const dt = Number.isFinite(deltaSeconds) && deltaSeconds > 0 ? deltaSeconds : 1 / 60;
    const temporalLimit = Math.min(0.30, 18 * dt);

    for (const chain of this.frames.chains) {
      if (!chain.enabler || chain.chain.length < 5 || chain.chain.length > 9) continue;
      const entries: Array<{
        bone: THREE.Bone;
        constraint: HingeConstraint;
        frame: {
          boneDirection: THREE.Vector3;
          swingFront: THREE.Vector3;
          swingRight: THREE.Vector3;
          swingUp: THREE.Vector3;
          bindRotation: THREE.Quaternion;
          inverseBindRotation: THREE.Quaternion;
        };
        baselineRotation: THREE.Quaternion;
        coordinate: number;
        lower: number;
        upper: number;
      }> = [];

      for (let index = 1; index < chain.chain.length; index++) {
        const constraint = chain.constraints[index];
        if (!constraint?._limits) break;
        const boneIndex = chain.chain[index]!;
        const bone = this.skeleton.bones[boneIndex]!;
        let lower = constraint._limits[0];
        let upper = constraint._limits[1];
        if (lower > upper) upper += Math.PI * 2;
        const reference = constraint._lastConstrainedAngle ?? (lower + upper) * 0.5;
        const frame = {
          boneDirection: constraint._boneDir,
          swingFront: constraint._swingFront,
          swingRight: constraint._swingRight,
          swingUp: constraint._swingUp,
          bindRotation: this.frames._bindQuats[boneIndex]!,
          inverseBindRotation: this.frames._invBindQuats[boneIndex]!,
        };
        const baselineRotation = bone.quaternion.clone();
        entries.push({
          bone, constraint, frame, baselineRotation,
          coordinate: readCrabHingeCoordinate(baselineRotation, frame, reference),
          lower, upper,
        });
      }
      if (entries.length !== chain.chain.length - 1) continue;

      const initial = entries.map((entry) =>
        THREE.MathUtils.clamp(entry.coordinate, entry.lower, entry.upper)
      );
      let coordinates = initial.slice();
      const target = chain.target.getWorldPosition(new THREE.Vector3());
      const effector = this.skeleton.bones[chain.chain[0]!]!;
      const evaluate = (values: number[]): THREE.Vector3 => {
        entries.forEach((entry, index) => {
          entry.bone.quaternion.copy(
            writeCrabHingeCoordinate(entry.baselineRotation, entry.frame, values[index]!)
          );
        });
        effector.updateWorldMatrix(true, false);
        return effector.getWorldPosition(new THREE.Vector3());
      };

      let tip = evaluate(coordinates);
      let residual = tip.distanceTo(target);
      let previousStep = new Array<number>(entries.length).fill(0);

      for (let iteration = 0; iteration < this.iterations && residual > this.residualTolerance; iteration++) {
        tip = evaluate(coordinates);
        const error = target.clone().sub(tip);
        const pivots = entries.map((entry) => entry.bone.getWorldPosition(new THREE.Vector3()));
        const angularVelocities = entries.map((entry, index) => {
          const parentRotation = new THREE.Quaternion();
          entry.bone.parent!.getWorldQuaternion(parentRotation);
          return hingeCoordinateAngularVelocityWorld(
            entry.baselineRotation, entry.frame, coordinates[index]!, parentRotation
          );
        });
        const jacobian = angularVelocityPositionJacobian(tip, pivots, angularVelocities);
        const lower = entries.map((entry, index) => this.constraintsEnabler ? Math.max(
          entry.lower - coordinates[index]!,
          -this.trustRadius,
          initial[index]! - temporalLimit - coordinates[index]!,
        ) : Math.max(-this.trustRadius, initial[index]! - temporalLimit - coordinates[index]!));
        const upper = entries.map((entry, index) => this.constraintsEnabler ? Math.min(
          entry.upper - coordinates[index]!,
          this.trustRadius,
          initial[index]! + temporalLimit - coordinates[index]!,
        ) : Math.min(this.trustRadius, initial[index]! + temporalLimit - coordinates[index]!));
        const qp = buildDampedJacobianQP({
          jacobian,
          error: error.toArray(),
          damping: this.damping,
          continuityWeight: this.continuityWeight,
          previousStep,
          lower,
          upper,
        });
        const solved = solveBoxConstrainedQuadratic(qp);
        let accepted = false;
        for (const alpha of [1, 0.5, 0.25, 0.125]) {
          const candidate = coordinates.map((value, index) =>
            value + alpha * solved.solution[index]!
          );
          const candidateResidual = evaluate(candidate).distanceTo(target);
          if (candidateResidual < residual - 1e-8) {
            previousStep = solved.solution.map((value) => value * alpha);
            coordinates = candidate;
            residual = candidateResidual;
            accepted = true;
            break;
          }
        }
        if (!accepted) break;
      }

      evaluate(coordinates);
      if (this.constraintsEnabler) {
        entries.forEach((entry, index) => {
          entry.constraint._lastConstrainedAngle = coordinates[index]!;
        });
      }
    }
  }
}
