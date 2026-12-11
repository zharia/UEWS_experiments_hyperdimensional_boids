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

/** Read the signed bind-relative twist coordinate about the production hinge bone direction. */
export function readCrabHingeTwistCoordinate(
  boneRotation: THREE.Quaternion,
  frame: CrabHingeCoordinateFrame,
  referenceAngle: number
): number {
  const relative = boneRotation.clone().multiply(frame.inverseBindRotation);
  const twist = extractTwist(relative, frame.boneDirection);
  const signedSine = new THREE.Vector3(twist.x, twist.y, twist.z).dot(frame.boneDirection);
  const angle = 2 * Math.atan2(signedSine, twist.w);
  return unwrapCrabHingeAngle(angle, referenceAngle);
}

/**
 * Reconstruct both independent bind-relative hinge coordinates.
 * Composition is swing * twist * bindRotation, matching BaseSolver._applyConstraint.
 */
export function writeCrabHingePose(
  baselineRotation: THREE.Quaternion,
  frame: CrabHingeCoordinateFrame,
  swingAngle: number,
  twistAngle: number
): THREE.Quaternion {
  if (!Number.isFinite(twistAngle)) throw new RangeError('Twist angle must be finite');
  const swung = writeCrabHingeCoordinate(baselineRotation, frame, swingAngle);
  const relative = swung.clone().multiply(frame.inverseBindRotation);
  const existingTwist = extractTwist(relative, frame.boneDirection);
  const swing = relative.multiply(existingTwist.invert()).normalize();
  const twist = new THREE.Quaternion().setFromAxisAngle(frame.boneDirection, twistAngle);
  return swing.multiply(twist).multiply(frame.bindRotation).normalize();
}

/** Set only the bind-relative twist while preserving the represented swing coordinate. */
export function writeCrabHingeTwistCoordinate(
  boneRotation: THREE.Quaternion,
  frame: CrabHingeCoordinateFrame,
  angle: number
): THREE.Quaternion {
  const swingAngle = readCrabHingeCoordinate(boneRotation, frame, 0);
  return writeCrabHingePose(boneRotation, frame, swingAngle, angle);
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

/**
 * Prove that the production swing-coordinate interval has unit angular-speed
 * bound. In the crab rig, boneDirection is perpendicular to swingFront and
 * swingRight/swingUp span that plane. The constrained swing direction therefore
 * moves on the same great circle as boneDirection; the minimal swing quaternion
 * is a rotation about swingFront with angular speed exactly one radian per
 * coordinate radian. The only discontinuity is the antipodal configuration,
 * where the minimal 180-degree rotation has no unique axis.
 *
 * Returns false for a non-orthogonal frame or an interval containing that
 * antipodal coordinate. Such an interval must not be used for a global
 * Lipschitz certificate.
 */
export function hasUnitAngularSpeedSwingIntervalBound(
  frame: CrabHingeCoordinateFrame,
  lower: number,
  upper: number,
  tolerance = 1e-8
): boolean {
  if (![lower, upper, tolerance].every(Number.isFinite) || lower > upper || tolerance <= 0) {
    throw new RangeError('Swing interval and tolerance must be finite and ordered');
  }
  const direction = frame.boneDirection.clone();
  const front = frame.swingFront.clone();
  const right = frame.swingRight.clone();
  const up = frame.swingUp.clone();
  if ([direction, front, right, up].some((value) =>
    ![value.x, value.y, value.z].every(Number.isFinite) || value.lengthSq() < 1e-12
  )) return false;
  // The writer and minimal-swing construction use unit basis vectors. Check
  // their original magnitudes before normalising for the orthogonality tests;
  // checking after normalisation would make these tests tautological.
  if ([direction, front, right, up].some((value) =>
    Math.abs(value.length() - 1) > tolerance
  )) return false;
  direction.normalize();
  front.normalize();
  right.normalize();
  up.normalize();
  if (Math.abs(direction.dot(front)) > tolerance ||
      Math.abs(right.dot(front)) > tolerance ||
      Math.abs(up.dot(front)) > tolerance ||
      Math.abs(right.dot(up)) > tolerance ||
      Math.abs(right.length() - 1) > tolerance ||
      Math.abs(up.length() - 1) > tolerance) return false;

  // swing(q) = right*cos(q) + up*sin(q). Find q for swing(q) = -direction.
  const antipodal = Math.atan2(-direction.dot(up), -direction.dot(right));
  const firstEquivalent = Math.ceil((lower - antipodal - tolerance) / TWO_PI);
  const lastEquivalent = Math.floor((upper - antipodal + tolerance) / TWO_PI);
  return firstEquivalent > lastEquivalent;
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
 * Conventional geometric revolute Jacobian for callers that already possess
 * unit world-space hinge axes. The production crab swing coordinates must use
 * hingeCoordinateAngularVelocityWorld instead; swingFront is not assumed to be
 * the physical axis.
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

/**
 * Recover the instantaneous spatial angular velocity of the production hinge
 * coordinate from the actual bind-relative quaternion reconstruction.
 *
 * This deliberately does not assume swingFront is a physical revolute axis.
 * The returned vector is angular velocity per unit coordinate (rad/rad), in
 * world coordinates. It may be zero at a coordinate-map singularity.
 */
export function hingeCoordinateAngularVelocityWorld(
  baselineRotation: THREE.Quaternion,
  frame: CrabHingeCoordinateFrame,
  coordinate: number,
  parentWorldRotation: THREE.Quaternion,
  step = 1e-4
): THREE.Vector3 {
  if (!Number.isFinite(coordinate) || !(step > 0) || !Number.isFinite(step)) {
    throw new RangeError('Hinge coordinate and tangent step must be finite; step must be positive');
  }
  const plus = writeCrabHingeCoordinate(baselineRotation, frame, coordinate + step);
  const minus = writeCrabHingeCoordinate(baselineRotation, frame, coordinate - step);
  const delta = plus.multiply(minus.invert()).normalize();
  if (delta.w < 0) delta.set(-delta.x, -delta.y, -delta.z, -delta.w);
  const vector = new THREE.Vector3(delta.x, delta.y, delta.z);
  const magnitude = vector.length();
  if (magnitude < 1e-12) return new THREE.Vector3();
  const angularSpeed = 2 * Math.atan2(magnitude, delta.w) / (2 * step);
  return vector.multiplyScalar(angularSpeed / magnitude).applyQuaternion(parentWorldRotation);
}

/**
 * Cartesian position Jacobian from instantaneous world angular velocities:
 * dp/dq_i = omegaWorld_i x (effectorWorld - pivotWorld_i).
 *
 * Unlike a conventional revolute-axis Jacobian, omega need not be unit length
 * because the production hinge coordinate is reconstructed from swing/twist.
 */
export function angularVelocityPositionJacobian(
  effectorWorld: THREE.Vector3,
  pivotsWorld: THREE.Vector3[],
  angularVelocitiesWorld: THREE.Vector3[]
): number[][] {
  if (pivotsWorld.length === 0 || pivotsWorld.length !== angularVelocitiesWorld.length) {
    throw new RangeError('Angular-velocity Jacobian requires matching non-empty pivot and velocity arrays');
  }
  const jacobian = Array.from({ length: 3 }, () => new Array<number>(pivotsWorld.length).fill(0));
  for (let column = 0; column < pivotsWorld.length; column++) {
    const pivot = pivotsWorld[column];
    const omega = angularVelocitiesWorld[column];
    if (![pivot.x, pivot.y, pivot.z, omega.x, omega.y, omega.z].every(Number.isFinite)) {
      throw new RangeError('Angular-velocity Jacobian inputs must be finite');
    }
    const derivative = omega.clone().cross(effectorWorld.clone().sub(pivot));
    jacobian[0][column] = derivative.x;
    jacobian[1][column] = derivative.y;
    jacobian[2][column] = derivative.z;
  }
  return jacobian;
}
