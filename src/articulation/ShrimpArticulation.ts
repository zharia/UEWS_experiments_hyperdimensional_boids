/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Species-level constraints for the ghost shrimp's five paired walking legs.
 * The existing gait controller supplies pose targets; this adapter enforces
 * anatomical bounds without introducing task-driven end-effector behaviour.
 */

import * as THREE from 'three';
import type { SkeletalAnatomyDefinition } from './Anatomy';

export const SHRIMP_PEREIOPOD_ANATOMY: SkeletalAnatomyDefinition = {
  id: 'ghost-shrimp-pereiopod-v1',
  species: 'ghost_shrimp',
  appendageClass: 'walking_pereopod',
  rootJointId: 'coxa',
  joints: [
    { id: 'coxa', parentId: null, segmentLength: 0, kind: 'hinge', axis: [1, 0, 0], angularLimits: [-0.45, 0.62] },
    { id: 'merus', parentId: 'coxa', segmentLength: 0.0884, kind: 'hinge', axis: [1, 0, 0], angularLimits: [-0.05, 0.52] },
    { id: 'dactylus', parentId: 'merus', segmentLength: 0.0884, kind: 'hinge', axis: [1, 0, 0], angularLimits: [-0.68, 0.05] },
  ],
};

export interface ShrimpPereiopodPose {
  coxa: number;
  merus: number;
  dactylus: number;
}

function clampFinite(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return 0;
  return THREE.MathUtils.clamp(value, min, max);
}

/**
 * Apply the existing procedural gait pose to a three-bone coxa/merus/dactylus
 * chain, enforcing the species limits in each joint's local X axis.
 */
export function applyShrimpPereiopodPose(
  joints: readonly THREE.Bone[],
  pose: ShrimpPereiopodPose
): void {
  if (joints.length !== 3) {
    throw new RangeError('A shrimp pereiopod pose requires exactly three joints.');
  }
  const [coxa, merus, dactylus] = SHRIMP_PEREIOPOD_ANATOMY.joints;
  joints[0].rotation.x = clampFinite(pose.coxa, ...coxa.angularLimits!);
  joints[1].rotation.x = clampFinite(pose.merus, ...merus.angularLimits!);
  joints[2].rotation.x = clampFinite(pose.dactylus, ...dactylus.angularLimits!);
}
