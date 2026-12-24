/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Rigid cheliped chain: proximal merus, propodus palm and hinged dactylus.
 * Existing species/state animation selects poses; this rig enforces anatomy
 * and deliberately does not perform task-driven grasping IK.
 */
import * as THREE from 'three';
import { validateSkeletalAnatomy } from './Anatomy';
import type { SkeletalAnatomyDefinition } from './Anatomy';

export const CRAB_CHELIPED_ANATOMY: SkeletalAnatomyDefinition = {
  id: 'decapod-cheliped-pincer-v2',
  species: 'shore_crab|hermit_crab',
  appendageClass: 'cheliped',
  rootJointId: 'merus',
  joints: [
    { id: 'merus', parentId: null, segmentLength: 0, kind: 'fixed' },
    { id: 'propodus', parentId: 'merus', segmentLength: 0.32, kind: 'fixed' },
    {
      id: 'dactylus',
      parentId: 'propodus',
      segmentLength: 0.16,
      kind: 'hinge',
      axis: [0, 0, 1],
      angularLimits: [-1.0, 1.0],
      preferredBend: [0, 1, 0],
    },
  ],
};

export class CrabChelipedArticulationRig {
  public readonly skeleton: THREE.Skeleton;
  private readonly root: THREE.Bone;
  private readonly propodus: THREE.Bone;
  private readonly dactyl: THREE.Bone;

  constructor(root: THREE.Bone, propodus: THREE.Bone, dactyl: THREE.Bone) {
    const errors = validateSkeletalAnatomy(CRAB_CHELIPED_ANATOMY);
    if (errors.length) throw new Error(`Invalid crab cheliped anatomy: ${errors.join('; ')}`);
    if (propodus.parent !== root || dactyl.parent !== propodus) {
      throw new Error('Crab cheliped bones must form a direct merus → propodus → dactylus chain.');
    }
    this.root = root;
    this.propodus = propodus;
    this.dactyl = dactyl;
    this.skeleton = new THREE.Skeleton([root, propodus, dactyl]);
    this.root.updateWorldMatrix(true, true);
    this.skeleton.calculateInverses();
  }

  /** Enforce the anatomical hinge range after behaviour selects a pose. */
  update(): void {
    const [min, max] = CRAB_CHELIPED_ANATOMY.joints[2].angularLimits!;
    this.dactyl.rotation.z = THREE.MathUtils.clamp(this.dactyl.rotation.z, min, max);
    this.root.updateWorldMatrix(true, true);
  }
}
