import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import {
  finiteDifferencePositionJacobian,
  hasUnitAngularSpeedSwingIntervalBound,
  hingeCoordinateAngularVelocityWorld,
  readCrabHingeCoordinate,
  readCrabHingeTwistCoordinate,
  revolutePositionJacobian,
  unwrapCrabHingeAngle,
  writeCrabHingeCoordinate,
  writeCrabHingePose,
  writeCrabHingeTwistCoordinate,
} from '../src/articulation/CrabHingeCoordinates';

function makeFrame(front: THREE.Vector3) {
  const boneDirection = new THREE.Vector3(0, 0, 1);
  const swingRight = new THREE.Vector3(0, 1, 0).cross(front);
  if (swingRight.lengthSq() < 1e-10) swingRight.set(1, 0, 0);
  else swingRight.normalize();
  const swingUp = front.clone().cross(swingRight).normalize();
  const bindRotation = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.31, -0.22, 0.17));
  return {
    boneDirection,
    swingFront: front.clone(),
    swingRight,
    swingUp,
    bindRotation,
    inverseBindRotation: bindRotation.clone().invert(),
  };
}

describe('production crab hinge coordinate mapping', () => {
  it.each([
    { name: 'vertical CB/MC/PD plane', front: new THREE.Vector3(-1, 0, 0), angle: 6.12 },
    { name: 'horizontal BM/CP plane', front: new THREE.Vector3(0, 1, 0), angle: 4.91 },
  ])('round-trips $name through bind-relative swing decomposition', ({ front, angle }) => {
    const frame = makeFrame(front);
    const bindPose = frame.bindRotation.clone();
    const posed = writeCrabHingeCoordinate(bindPose, frame, angle);
    expect(readCrabHingeCoordinate(posed, frame, angle)).toBeCloseTo(angle, 9);
  });

  it.each([
    { name: 'vertical hinge neutral', front: new THREE.Vector3(-1, 0, 0), neutral: 0 },
    { name: 'horizontal hinge neutral', front: new THREE.Vector3(0, 1, 0), neutral: 1.5 * Math.PI },
  ])('preserves sub-milliradian motion at the $name', ({ front, neutral }) => {
    const frame = makeFrame(front);
    const bindPose = frame.bindRotation.clone();
    const delta = 1e-4;
    const posed = writeCrabHingeCoordinate(bindPose, frame, neutral + delta);
    expect(posed.angleTo(bindPose)).toBeGreaterThan(0.5 * delta);
    expect(readCrabHingeCoordinate(posed, frame, neutral + delta)).toBeCloseTo(neutral + delta, 8);
  });

  it('preserves the bind-relative twist while changing the hinge swing coordinate', () => {
    const frame = makeFrame(new THREE.Vector3(-1, 0, 0));
    const twist = new THREE.Quaternion().setFromAxisAngle(frame.boneDirection, 0.027);
    const twistedBindPose = twist.clone().multiply(frame.bindRotation.clone());
    const posed = writeCrabHingeCoordinate(twistedBindPose, frame, 6.2);
    expect(readCrabHingeCoordinate(posed, frame, 6.2)).toBeCloseTo(6.2, 8);
    const relative = posed.clone().multiply(frame.inverseBindRotation);
    const projected = new THREE.Vector3(relative.x, relative.y, relative.z).projectOnVector(frame.boneDirection);
    const recoveredTwist = new THREE.Quaternion(projected.x, projected.y, projected.z, relative.w).normalize();
    expect(recoveredTwist.angleTo(twist)).toBeLessThan(1e-7);
  });

  it('certifies unit swing angular speed only on intervals excluding the antipode', () => {
    const frame = makeFrame(new THREE.Vector3(-1, 0, 0));
    expect(hasUnitAngularSpeedSwingIntervalBound(frame, 4, 5)).toBe(true);
    expect(hasUnitAngularSpeedSwingIntervalBound(frame, 3, 3.3)).toBe(false);
    const nonOrthogonal = { ...frame, boneDirection: new THREE.Vector3(0.1, 0, 0.995).normalize() };
    expect(hasUnitAngularSpeedSwingIntervalBound(nonOrthogonal, 4, 5)).toBe(false);
    const nonUnitBasis = { ...frame, swingRight: frame.swingRight.clone().multiplyScalar(2) };
    expect(hasUnitAngularSpeedSwingIntervalBound(nonUnitBasis, 4, 5)).toBe(false);
    const omega = hingeCoordinateAngularVelocityWorld(
      frame.bindRotation,
      frame,
      4.5,
      new THREE.Quaternion(),
      1e-5,
    );
    expect(omega.length()).toBeCloseTo(1, 5);
  });

  it('round-trips the independent wrapped twist coordinate', () => {
    const frame = makeFrame(new THREE.Vector3(-1, 0, 0));
    const swingAngle = 6.2;
    const twistAngle = 2 * Math.PI - 0.031;
    const posed = writeCrabHingePose(frame.bindRotation, frame, swingAngle, twistAngle);
    expect(readCrabHingeCoordinate(posed, frame, swingAngle)).toBeCloseTo(swingAngle, 8);
    expect(readCrabHingeTwistCoordinate(posed, frame, twistAngle)).toBeCloseTo(twistAngle, 8);
    const changedTwist = writeCrabHingeTwistCoordinate(posed, frame, 2 * Math.PI + 0.027);
    expect(readCrabHingeCoordinate(changedTwist, frame, swingAngle)).toBeCloseTo(swingAngle, 8);
    expect(readCrabHingeTwistCoordinate(changedTwist, frame, 2 * Math.PI + 0.027))
      .toBeCloseTo(2 * Math.PI + 0.027, 8);
  });

  it('unwraps across the 0/2π branch cut without changing the represented pose', () => {
    expect(unwrapCrabHingeAngle(0.08, Math.PI * 2 + 0.1)).toBeCloseTo(Math.PI * 2 + 0.08, 10);
    expect(unwrapCrabHingeAngle(Math.PI * 2 - 0.08, -0.1)).toBeCloseTo(-0.08, 10);
  });

  it('builds a geometric revolute Jacobian from world axes and pivots', () => {
    const jacobian = revolutePositionJacobian(
      new THREE.Vector3(1, 0, 0),
      [new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0, 1)],
      [new THREE.Vector3(0, 0, 2), new THREE.Vector3(0, 3, 0)],
    );
    expect(jacobian[0][0]).toBeCloseTo(0, 10);
    expect(jacobian[1][0]).toBeCloseTo(1, 10);
    expect(jacobian[2][0]).toBeCloseTo(0, 10);
    expect(jacobian[0][1]).toBeCloseTo(-1, 10);
    expect(jacobian[1][1]).toBeCloseTo(0, 10);
    expect(jacobian[2][1]).toBeCloseTo(-1, 10);
    expect(() => revolutePositionJacobian(
      new THREE.Vector3(), [], []
    )).toThrow(/non-empty/);
  });

  it('computes a central-difference FK Jacobian with the expected columns', () => {
    const evaluate = ([a, b]: number[]) => new THREE.Vector3(
      Math.cos(a) + 0.5 * Math.cos(a + b),
      Math.sin(a) + 0.5 * Math.sin(a + b),
      b * 0.25
    );
    const coordinates = [0.4, -0.2];
    const jacobian = finiteDifferencePositionJacobian(evaluate, coordinates, 1e-5);
    const a = coordinates[0];
    const b = coordinates[1];
    expect(jacobian[0][0]).toBeCloseTo(-Math.sin(a) - 0.5 * Math.sin(a + b), 7);
    expect(jacobian[1][0]).toBeCloseTo(Math.cos(a) + 0.5 * Math.cos(a + b), 7);
    expect(jacobian[0][1]).toBeCloseTo(-0.5 * Math.sin(a + b), 7);
    expect(jacobian[1][1]).toBeCloseTo(0.5 * Math.cos(a + b), 7);
    expect(jacobian[2][1]).toBeCloseTo(0.25, 8);
  });
});
