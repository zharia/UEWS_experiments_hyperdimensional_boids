import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import {
  clampFirstPersonLook,
  composeFirstPersonCameraQuaternion,
  FIRST_PERSON_CAMERA_LIMITS,
  setFirstPersonCameraPosition,
} from '../src/rendering/firstPersonCamera';

describe('organism-attached first-person camera frame', () => {
  it('maps fish local +X forward to Three.js camera local -Z under arbitrary orientation', () => {
    const fishOrientation = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.63, -0.42, 0.27, 'XYZ'));
    const cameraOrientation = composeFirstPersonCameraQuaternion(fishOrientation, 0, 0, new THREE.Quaternion());
    const cameraForward = new THREE.Vector3(0, 0, -1).applyQuaternion(cameraOrientation);
    const fishForward = new THREE.Vector3(1, 0, 0).applyQuaternion(fishOrientation);
    expect(cameraForward.distanceTo(fishForward)).toBeLessThan(1e-6);
  });

  it('bounds yaw and pitch and replaces non-finite input with neutral gaze', () => {
    expect(clampFirstPersonLook(99, -99)).toEqual({
      yaw: FIRST_PERSON_CAMERA_LIMITS.maxYaw,
      pitch: -FIRST_PERSON_CAMERA_LIMITS.maxPitch,
    });
    expect(clampFirstPersonLook(Number.NaN, Number.POSITIVE_INFINITY)).toEqual({ yaw: 0, pitch: 0 });
  });

  it('clamps composed yaw and pitch independently at their configured limits', () => {
    const fishOrientation = new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.2, 0.9, 0.1, 'XYZ'));
    const fishForward = new THREE.Vector3(1, 0, 0).applyQuaternion(fishOrientation);
    const yawOnly = composeFirstPersonCameraQuaternion(
      fishOrientation,
      FIRST_PERSON_CAMERA_LIMITS.maxYaw * 4,
      0,
      new THREE.Quaternion()
    );
    const yawForward = new THREE.Vector3(0, 0, -1).applyQuaternion(yawOnly);
    expect(yawForward.angleTo(fishForward)).toBeCloseTo(FIRST_PERSON_CAMERA_LIMITS.maxYaw, 6);

    const pitchOnly = composeFirstPersonCameraQuaternion(
      fishOrientation,
      0,
      FIRST_PERSON_CAMERA_LIMITS.maxPitch * 4,
      new THREE.Quaternion()
    );
    const pitchForward = new THREE.Vector3(0, 0, -1).applyQuaternion(pitchOnly);
    expect(pitchForward.angleTo(fishForward)).toBeCloseTo(FIRST_PERSON_CAMERA_LIMITS.maxPitch, 6);

    const fishRight = new THREE.Vector3(0, 0, 1).applyQuaternion(fishOrientation);
    expect(yawForward.clone().sub(fishForward).dot(fishRight)).toBeGreaterThan(0);
    const fishUp = new THREE.Vector3(0, 1, 0).applyQuaternion(fishOrientation);
    expect(pitchForward.clone().sub(fishForward).dot(fishUp)).toBeGreaterThan(0);
    expect(Number.isFinite(pitchOnly.x + pitchOnly.y + pitchOnly.z + pitchOnly.w)).toBe(true);
  });

  it('places the camera beyond the fish snout in the rendered orientation frame', () => {
    const orientation = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.4, 0.7, -0.2));
    const origin = new THREE.Vector3(2, -1, 4);
    const position = setFirstPersonCameraPosition(origin, orientation, 1.5, new THREE.Vector3());
    const localOffset = position.clone().sub(origin).applyQuaternion(orientation.clone().invert());
    expect(localOffset.x).toBeCloseTo(0.82 * 1.5, 6);
    expect(localOffset.y).toBeCloseTo(0.035 * 1.5, 6);
    expect(localOffset.z).toBeCloseTo(0, 6);
  });
});
