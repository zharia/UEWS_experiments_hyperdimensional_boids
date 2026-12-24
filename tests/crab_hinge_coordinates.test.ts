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
import {
  readCrabSocketTangentCoordinates,
  writeCrabSocketTangentCoordinates,
} from '../src/articulation/CrabDlsIKSolver';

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

describe('nonsingular crab socket tangent-plane coordinates', () => {
  function makeSocketConstraint(front: THREE.Vector3, right: THREE.Vector3) {
    const up = front.clone().cross(right).normalize();
    return {
      _boneDir: new THREE.Vector3(0, 1, 0),
      _swingFront: front.clone().normalize(),
      _swingRight: right.clone().normalize(),
      _swingUp: up,
    };
  }

  it('round-trips at the polar origin and across the bounded disk while preserving twist', () => {
    const constraint = makeSocketConstraint(new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, -1));
    const bindRotation = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.18, -0.25, 0.31));
    const inverseBindRotation = bindRotation.clone().invert();
    const twist = new THREE.Quaternion().setFromAxisAngle(constraint._boneDir, 0.042);
    const twistedBaseline = twist.clone().multiply(bindRotation);

    for (const [u, v] of [[0, 0], [0.21, -0.17], [-0.34, 0], [0, 0.34]] as const) {
      const posed = writeCrabSocketTangentCoordinates(
        twistedBaseline,
        bindRotation,
        inverseBindRotation,
        constraint,
        u,
        v,
      );
      const [recoveredU, recoveredV] = readCrabSocketTangentCoordinates(
        posed,
        inverseBindRotation,
        constraint,
      );
      expect(recoveredU).toBeCloseTo(u, 9);
      expect(recoveredV).toBeCloseTo(v, 9);

      const relative = posed.clone().multiply(inverseBindRotation);
      const projected = new THREE.Vector3(relative.x, relative.y, relative.z).projectOnVector(constraint._boneDir);
      const recoveredTwist = new THREE.Quaternion(projected.x, projected.y, projected.z, relative.w).normalize();
      expect(recoveredTwist.angleTo(twist)).toBeLessThan(1e-7);
    }
  });

  it('remains nonsingular and orthogonal near polar = 0', () => {
    const constraint = makeSocketConstraint(new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, -1));
    const bindRotation = new THREE.Quaternion();
    const inverseBindRotation = new THREE.Quaternion();
    const step = 1e-4;
    const poseU = writeCrabSocketTangentCoordinates(bindRotation, bindRotation, inverseBindRotation, constraint, step, 0);
    const poseV = writeCrabSocketTangentCoordinates(bindRotation, bindRotation, inverseBindRotation, constraint, 0, step);
    const dirU = constraint._boneDir.clone().applyQuaternion(poseU);
    const dirV = constraint._boneDir.clone().applyQuaternion(poseV);
    expect(dirU.dot(constraint._swingRight)).toBeCloseTo(step, 8);
    expect(dirV.dot(constraint._swingUp)).toBeCloseTo(step, 8);
    expect(poseU.angleTo(bindRotation)).toBeCloseTo(step, 7);
    expect(poseV.angleTo(bindRotation)).toBeCloseTo(step, 7);
  });

  it('maps sagittally mirrored directions cleanly between (-u, v) and (u, v)', () => {
    const rightSocket = makeSocketConstraint(new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, -1));
    const leftSocket = makeSocketConstraint(new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1));
    const bindRotation = new THREE.Quaternion();
    const inverseBindRotation = new THREE.Quaternion();
    const posedRight = writeCrabSocketTangentCoordinates(
      bindRotation, bindRotation, inverseBindRotation, rightSocket, 0.19, -0.22,
    );
    const posedLeft = writeCrabSocketTangentCoordinates(
      bindRotation, bindRotation, inverseBindRotation, leftSocket, -0.19, -0.22,
    );
    const dirRight = rightSocket._boneDir.clone().applyQuaternion(posedRight);
    const dirLeft = leftSocket._boneDir.clone().applyQuaternion(posedLeft);
    expect(dirRight.x).toBeCloseTo(-dirLeft.x, 10);
    expect(dirRight.y).toBeCloseTo(dirLeft.y, 10);
    expect(dirRight.z).toBeCloseTo(dirLeft.z, 10);
  });

  it('maintains unit angular-speed bound ||J_omega||_2 <= 1 across the polar <= 0.34 disk', () => {
    const constraint = makeSocketConstraint(new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, -1));
    const bindRotation = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.18, -0.25, 0.31));
    const inverseBindRotation = bindRotation.clone().invert();
    const twist = new THREE.Quaternion().setFromAxisAngle(constraint._boneDir, 0.035);
    const baseline = twist.clone().multiply(bindRotation);
    const step = 1e-4;
    const polarMax = 0.34;

    const angularVelocity = (u0: number, v0: number, du: number, dv: number): THREE.Vector3 => {
      const plus = writeCrabSocketTangentCoordinates(
        baseline, bindRotation, inverseBindRotation, constraint, u0 + du, v0 + dv,
      );
      const minus = writeCrabSocketTangentCoordinates(
        baseline, bindRotation, inverseBindRotation, constraint, u0 - du, v0 - dv,
      );
      const delta = plus.multiply(minus.invert()).normalize();
      if (delta.w < 0) delta.set(-delta.x, -delta.y, -delta.z, -delta.w);
      const vec = new THREE.Vector3(delta.x, delta.y, delta.z);
      const mag = vec.length();
      if (mag < 1e-12) return new THREE.Vector3();
      const speed = 2 * Math.atan2(mag, delta.w) / (2 * Math.hypot(du, dv));
      return vec.multiplyScalar(speed / mag);
    };

    let maxOperatorNorm = 0;
    let gridSamples = 0;
    for (let iu = -10; iu <= 10; iu++) {
      for (let iv = -10; iv <= 10; iv++) {
        const u = (iu / 10) * polarMax;
        const v = (iv / 10) * polarMax;
        if (Math.hypot(u, v) > polarMax + 1e-12) continue;
        gridSamples++;
        const omegaU = angularVelocity(u, v, step, 0);
        const omegaV = angularVelocity(u, v, 0, step);
        const a = omegaU.lengthSq();
        const b = omegaV.lengthSq();
        const c = omegaU.dot(omegaV);
        const lambdaMax = 0.5 * (a + b + Math.sqrt((a - b) * (a - b) + 4 * c * c));
        const operatorNorm = Math.sqrt(Math.max(0, lambdaMax));
        maxOperatorNorm = Math.max(maxOperatorNorm, operatorNorm);
      }
    }
    expect(gridSamples).toBeGreaterThan(250);
    expect(maxOperatorNorm).toBeLessThanOrEqual(1 + 1e-4);
    expect(maxOperatorNorm).toBeGreaterThan(0.99);
  });
});


