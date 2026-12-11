import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { createIKSolver } from '../src/articulation/IKSolverFactory';

describe('CCD solver frame composition', () => {
  it('applies a bone-local correction correctly beneath a rotated parent', () => {
    const scene = new THREE.Scene();
    const parent = new THREE.Bone();
    parent.name = 'rotated-parent';
    parent.position.set(0.4, -0.2, 0.3);
    parent.rotation.set(0.37, 0.71, -0.19);

    const joint = new THREE.Bone();
    joint.name = 'rotated-joint';
    joint.rotation.set(-0.43, 0.28, 0.61);
    parent.add(joint);

    const effector = new THREE.Bone();
    effector.name = 'effector';
    effector.position.set(1, 0, 0);
    joint.add(effector);

    const target = new THREE.Object3D();
    scene.add(parent, target);
    scene.updateMatrixWorld(true);

    // The target is exactly one unit from the joint in a known joint-local
    // direction. The solver must rotate the child toward it without confusing
    // a local correction with a parent-frame correction.
    const expectedLocalDirection = new THREE.Vector3(0, 1, 0);
    target.position.copy(joint.localToWorld(expectedLocalDirection.clone()));

    const skeleton = new THREE.Skeleton([parent, joint, effector]);
    const solver = createIKSolver(skeleton, 'ccd', {
      iterations: 8,
      thresholdTargetSq: 1e-10,
      thresholdIterSqDist: 1e-12,
      constraintsEnabler: false,
    });
    solver.createChain([2, 1], [null, null], target, 'rotated-parent-frame');

    solver.update();
    scene.updateMatrixWorld(true);

    const solved = effector.getWorldPosition(new THREE.Vector3());
    const error = solved.distanceTo(target.position);
    expect(error).toBeLessThan(1e-5);
  });
});
