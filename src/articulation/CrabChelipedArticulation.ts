/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Minimal rigid cheliped articulation. The propodus remains a rigid palm;
 * the dactylus is a constrained hinge. This rig deliberately does not run an
 * IK solve for a pincer whose current behaviour is posture-driven.
 */
import * as THREE from 'three';
import { validateSkeletalAnatomy } from './Anatomy';
import type { SkeletalAnatomyDefinition } from './Anatomy';

export const CRAB_CHELIPED_ANATOMY: SkeletalAnatomyDefinition = {
  id: 'decapod-cheliped-pincer-v1',
  species: 'shore_crab|hermit_crab',
  rootJointId: 'propodus',
  joints: [
    { id: 'propodus', parentId: null, segmentLength: 0, kind: 'fixed' },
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
  private readonly dactyl: THREE.Bone;

  constructor(root: THREE.Bone, dactyl: THREE.Bone) {
    const errors = validateSkeletalAnatomy(CRAB_CHELIPED_ANATOMY);
    if (errors.length) throw new Error(`Invalid crab cheliped anatomy: ${errors.join('; ')}`);
    let ancestor: THREE.Object3D | null = dactyl;
    while (ancestor && ancestor !== root) ancestor = ancestor.parent;
    if (ancestor !== root) {
      throw new Error('Crab cheliped dactylus must descend from its propodus root.');
    }
    this.root = root;
    this.dactyl = dactyl;
    this.skeleton = new THREE.Skeleton([root, dactyl]);
    this.root.updateWorldMatrix(true, true);
    this.skeleton.calculateInverses();
  }

  /** Enforce the anatomical hinge range after behaviour selects a pose. */
  update(): void {
    const [min, max] = CRAB_CHELIPED_ANATOMY.joints[1].angularLimits!;
    this.dactyl.rotation.z = THREE.MathUtils.clamp(this.dactyl.rotation.z, min, max);
    this.root.updateWorldMatrix(true, true);
  }
}
