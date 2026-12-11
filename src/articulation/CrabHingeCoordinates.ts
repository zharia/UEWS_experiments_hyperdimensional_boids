import * as THREE from 'three';

/**
 * The vendored IK-threejs hinge coordinate is not a bone Euler component.
 * It is the signed angle of the bind-relative swing direction in the
 * constraint's (front,right,up) basis, after separating twist about boneDir.
 */
export interface CrabHingeCoordinateFrame {
  boneDirection: THREE.Vector3;
  swingFront: THREE.Vector3;
  swingRight: THREE.Vector3;
  swingUp: THREE.Vector3;
  bindRotation: THREE.Quaternion;
  inverseBindRotation: THREE.Quaternion;
}

const TWO_PI = Math.PI * 2;

function extractTwist(relativeRotation: THREE.Quaternion, boneDirection: THREE.Vector3): THREE.Quaternion {
  const projected = new THREE.Vector3(relativeRotation.x, relativeRotation.y, relativeRotation.z)
    .projectOnVector(boneDirection);
  return new THREE.Quaternion(projected.x, projected.y, projected.z, relativeRotation.w).normalize();
}

/** Unwrap a circular angle onto the nearest equivalent around a reference. */
export function unwrapCrabHingeAngle(angle: number, reference: number): number {
  if (!Number.isFinite(angle) || !Number.isFinite(reference)) {
    throw new RangeError('Hinge angle and reference must be finite');
  }
  return angle + Math.round((reference - angle) / TWO_PI) * TWO_PI;
}

/** Read the same swing angle that JCHinge._applyConstraintSwing clamps. */
export function readCrabHingeCoordinate(
  boneRotation: THREE.Quaternion,
  frame: CrabHingeCoordinateFrame,
  referenceAngle: number
): number {
  const relative = boneRotation.clone().multiply(frame.inverseBindRotation);
  const twist = extractTwist(relative, frame.boneDirection);
  const swing = relative.multiply(twist.invert()).normalize();
  const swingPosition = frame.boneDirection.clone().applyQuaternion(swing);
  const frontDot = frame.swingFront.dot(swingPosition);
  if (Math.abs(frontDot) > 0.9999) {
    swingPosition.copy(frame.swingRight);
  } else {
    swingPosition.addScaledVector(frame.swingFront, -frontDot);
  }
  let angle = frame.swingRight.angleTo(swingPosition);
  if (frame.swingUp.dot(swingPosition) < 0) angle = TWO_PI - angle;
  return unwrapCrabHingeAngle(angle, referenceAngle);
}

/**
 * Set a hinge coordinate while preserving the bone's current bind-relative
 * twist. The reconstruction mirrors BaseSolver._applyConstraint's
 * swing * twist * bindRotation commit order.
 */
export function writeCrabHingeCoordinate(
  boneRotation: THREE.Quaternion,
  frame: CrabHingeCoordinateFrame,
  angle: number
): THREE.Quaternion {
  if (!Number.isFinite(angle)) throw new RangeError('Hinge angle must be finite');
  const relative = boneRotation.clone().multiply(frame.inverseBindRotation);
  const twist = extractTwist(relative, frame.boneDirection);
  const swingPosition = frame.swingRight.clone().applyAxisAngle(frame.swingFront, angle);
  const swingAxis = new THREE.Vector3().crossVectors(frame.boneDirection, swingPosition);
  const swing = new THREE.Quaternion();
  if (swingAxis.lengthSq() < 1e-12) {
    if (frame.boneDirection.dot(swingPosition) < -0.9999) {
      swingAxis.set(-frame.boneDirection.y, frame.boneDirection.x, frame.boneDirection.z)
        .cross(frame.boneDirection)
        .normalize();
      swing.setFromAxisAngle(swingAxis, Math.PI);
    } else {
      swing.identity();
    }
  } else {
    swingAxis.normalize();
    swing.setFromAxisAngle(swingAxis, frame.boneDirection.angleTo(swingPosition));
  }
  return swing.multiply(twist).multiply(frame.bindRotation).normalize();
}

/** Central finite-difference translational Jacobian for an arbitrary FK evaluator. */
export function finiteDifferencePositionJacobian(
  evaluate: (coordinates: number[]) => THREE.Vector3,
  coordinates: number[],
  step = 1e-4
): number[][] {
  if (!coordinates.length || coordinates.some((value) => !Number.isFinite(value))) {
    throw new RangeError('Coordinates must be a non-empty finite vector');
  }
  if (!(step > 0) || !Number.isFinite(step)) throw new RangeError('Finite-difference step must be positive');
  const jacobian = Array.from({ length: 3 }, () => new Array<number>(coordinates.length).fill(0));
  for (let column = 0; column < coordinates.length; column++) {
    const plus = coordinates.slice();
    const minus = coordinates.slice();
    plus[column] += step;
    minus[column] -= step;
    const positive = evaluate(plus);
    const negative = evaluate(minus);
    const derivative = positive.sub(negative).multiplyScalar(0.5 / step);
    jacobian[0][column] = derivative.x;
    jacobian[1][column] = derivative.y;
    jacobian[2][column] = derivative.z;
  }
  return jacobian;
}


/**
 * Geometric position Jacobian for revolute coordinates:
 * dp/dq_i = axisWorld_i x (effectorWorld - pivotWorld_i).
 *
 * The caller must supply axes in world space. For the production crab hinge
 * coordinates, the fixed-front-axis form is separately checked against
 * finite-difference FK on the actual rig before this function is used.
 */
export function revolutePositionJacobian(
  effectorWorld: THREE.Vector3,
  pivotsWorld: THREE.Vector3[],
  axesWorld: THREE.Vector3[]
): number[][] {
  if (pivotsWorld.length === 0 || pivotsWorld.length !== axesWorld.length) {
    throw new RangeError('Revolute Jacobian requires matching non-empty pivot and axis arrays');
  }
  const jacobian = Array.from({ length: 3 }, () => new Array<number>(pivotsWorld.length).fill(0));
  for (let column = 0; column < pivotsWorld.length; column++) {
    const pivot = pivotsWorld[column];
    const axis = axesWorld[column];
    if (![pivot.x, pivot.y, pivot.z, axis.x, axis.y, axis.z].every(Number.isFinite) || axis.lengthSq() < 1e-12) {
      throw new RangeError('Revolute Jacobian pivots and axes must be finite with non-zero axes');
    }
    const derivative = axis.clone().normalize().cross(effectorWorld.clone().sub(pivot));
    jacobian[0][column] = derivative.x;
    jacobian[1][column] = derivative.y;
    jacobian[2][column] = derivative.z;
  }
  return jacobian;
}
