import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { createIKSolver } from '../src/articulation/IKSolverFactory';

describe('CCD solver frame composition', () => {
  it.each([1, -1])('applies a bone-local correction beneath a rotated parent (mirror %i)', (mirrorX) => {
    const scene = new THREE.Scene();
    const parent = new THREE.Bone();
    parent.name = 'rotated-parent';
    parent.position.set(0.4 * mirrorX, -0.2, 0.3);

    const parentRotation = new THREE.Quaternion().setFromEuler(
      new THREE.Euler(0.37, 0.71, -0.19),
    );
    const jointRotation = new THREE.Quaternion().setFromEuler(
      new THREE.Euler(-0.43, 0.28, 0.61),
    );

    // Reflection across the sagittal X plane maps an axial rotation vector
    // (x, y, z) to (x, -y, -z). This preserves proper rotations while
    // reflecting the parent/joint transforms and the limb's local offset.
    if (mirrorX < 0) {
      parentRotation.set(parentRotation.x, -parentRotation.y, -parentRotation.z, parentRotation.w);
      jointRotation.set(jointRotation.x, -jointRotation.y, -jointRotation.z, jointRotation.w);
    }
    parent.quaternion.copy(parentRotation);

    const joint = new THREE.Bone();
    joint.name = 'rotated-joint';
    joint.quaternion.copy(jointRotation);
    parent.add(joint);

    const effector = new THREE.Bone();
    effector.name = 'effector';
    effector.position.set(mirrorX, 0, 0);
    joint.add(effector);

    const target = new THREE.Object3D();
    scene.add(parent, target);
    scene.updateMatrixWorld(true);

    // The target is exactly one unit from the joint in a known joint-local
    // direction. The solver must apply the correction in that same local
    // frame, for both the original and reflected hierarchy.
    const expectedLocalDirection = new THREE.Vector3(0, 1, 0);
    target.position.copy(joint.localToWorld(expectedLocalDirection.clone()));

    const skeleton = new THREE.Skeleton([parent, joint, effector]);
    const solver = createIKSolver(skeleton, 'ccd', {
      iterations: 8,
      thresholdTargetSq: 1e-10,
      thresholdIterSqDist: 1e-12,
      constraintsEnabler: false,
    });
    solver.createChain([2, 1], [null, null], target, `rotated-parent-frame-${mirrorX}`);

    solver.update();
    scene.updateMatrixWorld(true);

    const solved = effector.getWorldPosition(new THREE.Vector3());
    const error = solved.distanceTo(target.position);
    expect(error).toBeLessThan(1e-5);
  });
});
