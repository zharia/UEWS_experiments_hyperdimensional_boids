import * as THREE from 'three';

export const FIRST_PERSON_CAMERA_LIMITS = Object.freeze({
  maxYaw: Math.PI / 3,
  maxPitch: Math.PI / 6,
});

const FISH_TO_CAMERA_FRAME = new THREE.Quaternion().setFromRotationMatrix(
  new THREE.Matrix4().makeBasis(
    new THREE.Vector3(0, 0, 1),
    new THREE.Vector3(0, 1, 0),
    new THREE.Vector3(-1, 0, 0)
  )
);
const LOOK_EULER = new THREE.Euler(0, 0, 0, 'YXZ');
const LOOK_OFFSET = new THREE.Quaternion();
const EYE_OFFSET = new THREE.Vector3();

export interface FirstPersonLook {
  yaw: number;
  pitch: number;
}

export function clampFirstPersonLook(yaw: number, pitch: number): FirstPersonLook {
  return {
    yaw: THREE.MathUtils.clamp(Number.isFinite(yaw) ? yaw : 0, -FIRST_PERSON_CAMERA_LIMITS.maxYaw, FIRST_PERSON_CAMERA_LIMITS.maxYaw),
    pitch: THREE.MathUtils.clamp(Number.isFinite(pitch) ? pitch : 0, -FIRST_PERSON_CAMERA_LIMITS.maxPitch, FIRST_PERSON_CAMERA_LIMITS.maxPitch),
  };
}

/** Convert fish-local +X forward/+Y dorsal/+Z right into Three.js camera -Z forward. */
export function composeFirstPersonCameraQuaternion(
  fishOrientation: THREE.Quaternion,
  yaw: number,
  pitch: number,
  target: THREE.Quaternion = new THREE.Quaternion()
): THREE.Quaternion {
  const look = clampFirstPersonLook(yaw, pitch);
  // Positive yaw means looking to the fish's lateral-right (+Z) side.
  LOOK_EULER.set(look.pitch, -look.yaw, 0, 'YXZ');
  LOOK_OFFSET.setFromEuler(LOOK_EULER);
  return target.copy(fishOrientation).multiply(FISH_TO_CAMERA_FRAME).multiply(LOOK_OFFSET).normalize();
}

/** Place the eye just beyond the cranial pole of the generic 1.6-unit fish mesh. */
export function setFirstPersonCameraPosition(
  renderedPosition: THREE.Vector3,
  fishOrientation: THREE.Quaternion,
  scale: number,
  target: THREE.Vector3 = new THREE.Vector3()
): THREE.Vector3 {
  const safeScale = Number.isFinite(scale) && scale > 0 ? scale : 1;
  EYE_OFFSET.set(0.82 * safeScale, 0.035 * safeScale, 0);
  return target.copy(renderedPosition).add(EYE_OFFSET.applyQuaternion(fishOrientation));
}
