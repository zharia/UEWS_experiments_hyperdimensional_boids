/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Stable project boundary around the external IK implementation. Creature
 * controllers depend on this interface, not a concrete solver class.
 */

import type { Object3D, Skeleton } from 'three';
import { CCDIKSolver, FABRIKSolver } from '@upf-gti/ikthree';

export type IKAlgorithm = 'fabrik' | 'ccd';

export interface IKChainSolver {
  setConfiguration(options: {
    constraintsEnabler?: boolean;
    iterations?: number;
    thresholdTargetSq?: number;
    thresholdCosAngle?: number;
    thresholdAngle?: number;
    thresholdIterSqDist?: number;
  }): void;
  createChain(
    chain: number[],
    constraints: Array<Record<string, unknown> | null> | null,
    target: Object3D,
    name?: string
  ): void;
  removeAllChains(): void;
  update(): void;
}

export function createIKSolver(
  skeleton: Skeleton,
  algorithm: IKAlgorithm = 'fabrik',
  configuration: {
    iterations?: number;
    thresholdTargetSq?: number;
    thresholdIterSqDist?: number;
    constraintsEnabler?: boolean;
  } = {}
): IKChainSolver {
  const solver = algorithm === 'ccd'
    ? new CCDIKSolver(skeleton)
    : new FABRIKSolver(skeleton);
  solver.setConfiguration(configuration);
  return solver;
}
