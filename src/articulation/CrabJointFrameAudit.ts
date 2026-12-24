/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Three-dimensional joint-frame audit utilities and optional presentation-only
 * debug overlay builder for CRAB-1.3. Validates handedness, axis orthogonality,
 * sagittal contralateral mirroring, segment-length parity, and proximal thigh
 * rest silhouette without mutating authoritative rig state.
 */

import * as THREE from 'three';
import {
  CRAB_LEG_LENGTH_SCALE,
  CRAB_PODOMERE_LENGTHS,
  CRAB_WALKING_LEG_ANATOMY,
  type CrabArticulationRig,
  type CrabLegRig,
} from './CrabLegArticulation';

/** Sagittal-plane reflection matrix action on polar vectors: diag(-1, 1, 1). */
export function reflectSagittalPosition(vector: THREE.Vector3, target = new THREE.Vector3()): THREE.Vector3 {
  return target.set(-vector.x, vector.y, vector.z);
}

/** Sagittal-plane reflection action on axial rotation quaternions: (x, -y, -z, w). */
export function reflectSagittalQuaternion(quaternion: THREE.Quaternion, target = new THREE.Quaternion()): THREE.Quaternion {
  return target.set(quaternion.x, -quaternion.y, -quaternion.z, quaternion.w).normalize();
}

export interface JointFrameMirrorPairReport {
  readonly pairIndex: number;
  readonly maxPositionError: number;
  readonly maxOrientationErrorRad: number;
  readonly frameErrors: ReadonlyArray<{
    readonly frame: string;
    readonly positionError: number;
    readonly orientationErrorRad: number;
  }>;
}

export interface ProximalSilhouetteReport {
  readonly chainName: string;
  readonly side: number;
  readonly pairIndex: number;
  readonly outwardOffset: number;
  readonly horizontalDistance: number;
  readonly verticalRise: number;
  readonly passesOutwardAndUpward: boolean;
}

export interface CrabJointFrameAuditReport {
  readonly allLocalFramesRightHanded: boolean;
  readonly allAxesUnitAndOrthogonal: boolean;
  readonly maxSegmentLengthError: number;
  readonly mirrorPairs: readonly JointFrameMirrorPairReport[];
  readonly maxMirrorPositionError: number;
  readonly maxMirrorOrientationErrorRad: number;
  readonly proximalSilhouette: readonly ProximalSilhouetteReport[];
  readonly allProximalRestPosesValid: boolean;
}

const FRAME_ACCESSORS: ReadonlyArray<{ name: string; get: (leg: CrabLegRig) => THREE.Bone }> = [
  { name: 'coxa', get: (leg) => leg.coxaGroup },
  { name: 'basiischium', get: (leg) => leg.basiischiumBone },
  { name: 'merus', get: (leg) => leg.merusBone },
  { name: 'carpus', get: (leg) => leg.carpusBone },
  { name: 'propodus', get: (leg) => leg.propodusBone },
  { name: 'dactylus', get: (leg) => leg.ankleGroup },
  { name: 'foot_tip', get: (leg) => leg.footTipGroup },
];

const EXPECTED_SEGMENTS: ReadonlyArray<{
  from: (leg: CrabLegRig) => THREE.Bone;
  to: (leg: CrabLegRig) => THREE.Bone;
  length: number;
}> = [
  { from: (l) => l.coxaGroup, to: (l) => l.basiischiumBone, length: CRAB_PODOMERE_LENGTHS.coxa },
  { from: (l) => l.basiischiumBone, to: (l) => l.merusBone, length: CRAB_PODOMERE_LENGTHS.basiischium },
  { from: (l) => l.merusBone, to: (l) => l.kneeGroup, length: CRAB_PODOMERE_LENGTHS.merus },
  { from: (l) => l.kneeGroup, to: (l) => l.propodusBone, length: CRAB_PODOMERE_LENGTHS.carpus },
  { from: (l) => l.propodusBone, to: (l) => l.ankleGroup, length: CRAB_PODOMERE_LENGTHS.propodus },
  { from: (l) => l.ankleGroup, to: (l) => l.footTipGroup, length: CRAB_PODOMERE_LENGTHS.dactylus },
];

function quaternionAngularDifferenceRad(a: THREE.Quaternion, b: THREE.Quaternion): number {
  const dot = Math.min(1, Math.abs(a.dot(b)));
  return 2 * Math.acos(dot);
}

/**
 * Audit 3D joint frames, parent-child segment lengths, contralateral sagittal
 * mirroring, and proximal rest-silhouette elevation without mutating any bone.
 */
export function auditCrabJointFrames(
  root: THREE.Object3D,
  rig: CrabArticulationRig
): CrabJointFrameAuditReport {
  root.updateWorldMatrix(true, true);

  let allLocalFramesRightHanded = true;
  let allAxesUnitAndOrthogonal = true;
  const articulations = CRAB_WALKING_LEG_ANATOMY.articulations ?? [];

  for (const articulation of articulations) {
    if (articulation.localFrame.handedness !== 'right_handed') {
      allLocalFramesRightHanded = false;
    }
    const longVec = new THREE.Vector3(...articulation.localFrame.longitudinalAxis);
    const normVec = new THREE.Vector3(...articulation.localFrame.normalAxis);
    if (
      Math.abs(longVec.length() - 1) > 1e-4 ||
      Math.abs(normVec.length() - 1) > 1e-4 ||
      Math.abs(longVec.dot(normVec)) > 0.02
    ) {
      allAxesUnitAndOrthogonal = false;
    }
  }

  for (let i = 1; i < articulations.length; i++) {
    const prev = articulations[i - 1]!;
    const curr = articulations[i]!;
    if (prev.plane !== curr.plane) {
      const a = new THREE.Vector3(...prev.axis);
      const b = new THREE.Vector3(...curr.axis);
      if (Math.abs(a.dot(b)) > 0.02) {
        allAxesUnitAndOrthogonal = false;
      }
    }
  }

  let maxSegmentLengthError = 0;
  const rootScale = root.scale.x;
  const worldA = new THREE.Vector3();
  const worldB = new THREE.Vector3();
  for (const leg of rig.legs) {
    const scaleFactor = rootScale * CRAB_LEG_LENGTH_SCALE;
    for (const seg of EXPECTED_SEGMENTS) {
      seg.from(leg).getWorldPosition(worldA);
      seg.to(leg).getWorldPosition(worldB);
      const actual = worldA.distanceTo(worldB);
      const err = Math.abs(actual - seg.length * scaleFactor);
      if (err > maxSegmentLengthError) maxSegmentLengthError = err;
    }
  }

  const rootWorldQuat = new THREE.Quaternion();
  const invRootWorldQuat = new THREE.Quaternion();
  root.getWorldQuaternion(rootWorldQuat);
  invRootWorldQuat.copy(rootWorldQuat).invert();

  const pairIndices = Array.from(new Set(rig.legs.map((leg) => leg.pairIndex))).sort((a, b) => a - b);
  const mirrorPairs: JointFrameMirrorPairReport[] = [];
  let maxMirrorPositionError = 0;
  let maxMirrorOrientationErrorRad = 0;

  const qLeft = new THREE.Quaternion();
  const qRight = new THREE.Quaternion();
  const qReflected = new THREE.Quaternion();
  const pLeft = new THREE.Vector3();
  const pRight = new THREE.Vector3();
  const pReflected = new THREE.Vector3();

  for (const pairIndex of pairIndices) {
    const left = rig.legs.find((leg) => leg.pairIndex === pairIndex && leg.side === -1);
    const right = rig.legs.find((leg) => leg.pairIndex === pairIndex && leg.side === 1);
    if (!left || !right) continue;

    const frameErrors: Array<{ frame: string; positionError: number; orientationErrorRad: number }> = [];
    let pairMaxPos = 0;
    let pairMaxOri = 0;

    for (const accessor of FRAME_ACCESSORS) {
      const leftBone = accessor.get(left);
      const rightBone = accessor.get(right);
      leftBone.getWorldPosition(pLeft);
      rightBone.getWorldPosition(pRight);
      root.worldToLocal(pLeft);
      root.worldToLocal(pRight);
      reflectSagittalPosition(pLeft, pReflected);
      const positionError = pReflected.distanceTo(pRight);

      leftBone.getWorldQuaternion(qLeft);
      rightBone.getWorldQuaternion(qRight);
      qLeft.premultiply(invRootWorldQuat);
      qRight.premultiply(invRootWorldQuat);
      reflectSagittalQuaternion(qLeft, qReflected);
      const orientationErrorRad = quaternionAngularDifferenceRad(qReflected, qRight);

      frameErrors.push({ frame: accessor.name, positionError, orientationErrorRad });
      pairMaxPos = Math.max(pairMaxPos, positionError);
      pairMaxOri = Math.max(pairMaxOri, orientationErrorRad);
    }

    mirrorPairs.push({
      pairIndex,
      maxPositionError: pairMaxPos,
      maxOrientationErrorRad: pairMaxOri,
      frameErrors,
    });
    maxMirrorPositionError = Math.max(maxMirrorPositionError, pairMaxPos);
    maxMirrorOrientationErrorRad = Math.max(maxMirrorOrientationErrorRad, pairMaxOri);
  }

  const proximalSilhouette: ProximalSilhouetteReport[] = [];
  let allProximalRestPosesValid = true;
  const socketLocal = new THREE.Vector3();
  const kneeLocal = new THREE.Vector3();
  for (const leg of rig.legs) {
    leg.coxaGroup.getWorldPosition(worldA);
    leg.kneeGroup.getWorldPosition(worldB);
    socketLocal.copy(worldA);
    kneeLocal.copy(worldB);
    root.worldToLocal(socketLocal);
    root.worldToLocal(kneeLocal);

    const outwardOffset = leg.side * (kneeLocal.x - socketLocal.x);
    const horizontalDistance = Math.hypot(kneeLocal.x - socketLocal.x, kneeLocal.z - socketLocal.z);
    const verticalRise = kneeLocal.y - socketLocal.y;
    const passesOutwardAndUpward =
      outwardOffset > 0.30 && horizontalDistance > 0.30 && verticalRise > 0.035;
    if (!passesOutwardAndUpward) allProximalRestPosesValid = false;

    proximalSilhouette.push({
      chainName: leg.chainName,
      side: leg.side,
      pairIndex: leg.pairIndex,
      outwardOffset,
      horizontalDistance,
      verticalRise,
      passesOutwardAndUpward,
    });
  }

  return {
    allLocalFramesRightHanded,
    allAxesUnitAndOrthogonal,
    maxSegmentLengthError,
    mirrorPairs,
    maxMirrorPositionError,
    maxMirrorOrientationErrorRad,
    proximalSilhouette,
    allProximalRestPosesValid,
  };
}

export interface CrabJointFrameDebugOverlayOptions {
  readonly axisLength?: number;
  readonly jointRadius?: number;
  readonly includeRomArcs?: boolean;
  readonly arcSegments?: number;
}

/**
 * Construct an optional presentation-only debug overlay for joint centers,
 * axes, segment endpoints, and schematic ROM arcs. Does not modify the rig.
 */
export function createCrabJointFrameDebugOverlay(
  rig: CrabArticulationRig,
  options: CrabJointFrameDebugOverlayOptions = {}
): { group: THREE.Group; update: () => void; dispose: () => void } {
  const axisLength = options.axisLength ?? 0.08;
  const jointRadius = options.jointRadius ?? 0.015;
  const includeRomArcs = options.includeRomArcs ?? true;
  const arcSegments = options.arcSegments ?? 16;

  const group = new THREE.Group();
  group.name = 'crab.debug.joint-frame-overlay';
  const disposables: Array<{ dispose: () => void }> = [];

  const jointGeom = new THREE.SphereGeometry(jointRadius, 8, 6);
  const jointMat = new THREE.MeshBasicMaterial({ color: 0xffd166, wireframe: true });
  const segmentMat = new THREE.LineBasicMaterial({ color: 0x06d6a0 });
  const romMat = new THREE.LineBasicMaterial({ color: 0xef476f, transparent: true, opacity: 0.65 });
  disposables.push(jointGeom, jointMat, segmentMat, romMat);

  const legRecords: Array<{
    leg: CrabLegRig;
    markers: THREE.Mesh[];
    axes: THREE.AxesHelper[];
    segmentLine: THREE.Line;
    romArcs: Array<{ bone: THREE.Bone; line: THREE.Line }>;
  }> = [];

  const articulations = CRAB_WALKING_LEG_ANATOMY.articulations ?? [];

  for (const leg of rig.legs) {
    const markers: THREE.Mesh[] = [];
    const axes: THREE.AxesHelper[] = [];
    for (const accessor of FRAME_ACCESSORS) {
      const marker = new THREE.Mesh(jointGeom, jointMat);
      marker.name = `${leg.chainName}.debug.center.${accessor.name}`;
      group.add(marker);
      markers.push(marker);

      const helper = new THREE.AxesHelper(axisLength);
      helper.name = `${leg.chainName}.debug.axis.${accessor.name}`;
      group.add(helper);
      axes.push(helper);
    }

    const linePositions = new Float32Array(FRAME_ACCESSORS.length * 3);
    const lineGeom = new THREE.BufferGeometry();
    lineGeom.setAttribute('position', new THREE.BufferAttribute(linePositions, 3));
    const segmentLine = new THREE.Line(lineGeom, segmentMat);
    segmentLine.name = `${leg.chainName}.debug.segments`;
    group.add(segmentLine);
    disposables.push(lineGeom);

    const romArcs: Array<{ bone: THREE.Bone; line: THREE.Line }> = [];
    if (includeRomArcs) {
      for (let i = 0; i < Math.min(articulations.length, FRAME_ACCESSORS.length - 1); i++) {
        const art = articulations[i]!;
        const bone = FRAME_ACCESSORS[i]!.get(leg);
        const [minA, maxA] = art.limits;
        const pts: THREE.Vector3[] = [];
        const axis = new THREE.Vector3(...art.axis).normalize();
        const ref = Math.abs(axis.x) < 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
        const basis = ref.cross(axis).normalize().multiplyScalar(axisLength * 1.15);
        for (let s = 0; s <= arcSegments; s++) {
          const angle = minA + ((maxA - minA) * s) / arcSegments;
          pts.push(basis.clone().applyAxisAngle(axis, angle));
        }
        const arcGeom = new THREE.BufferGeometry().setFromPoints(pts);
        const arcLine = new THREE.Line(arcGeom, romMat);
        arcLine.name = `${leg.chainName}.debug.rom.${art.id}`;
        group.add(arcLine);
        romArcs.push({ bone, line: arcLine });
        disposables.push(arcGeom);
      }
    }

    legRecords.push({ leg, markers, axes, segmentLine, romArcs });
  }

  const pos = new THREE.Vector3();
  const quat = new THREE.Quaternion();

  const update = () => {
    for (const rec of legRecords) {
      const attr = rec.segmentLine.geometry.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < FRAME_ACCESSORS.length; i++) {
        const bone = FRAME_ACCESSORS[i]!.get(rec.leg);
        bone.getWorldPosition(pos);
        bone.getWorldQuaternion(quat);
        rec.markers[i]!.position.copy(pos);
        rec.axes[i]!.position.copy(pos);
        rec.axes[i]!.quaternion.copy(quat);
        attr.setXYZ(i, pos.x, pos.y, pos.z);
      }
      attr.needsUpdate = true;
      for (const arc of rec.romArcs) {
        arc.bone.getWorldPosition(pos);
        arc.bone.getWorldQuaternion(quat);
        arc.line.position.copy(pos);
        arc.line.quaternion.copy(quat);
      }
    }
  };

  const dispose = () => {
    for (const item of disposables) item.dispose();
    group.clear();
  };

  update();
  return { group, update, dispose };
}
