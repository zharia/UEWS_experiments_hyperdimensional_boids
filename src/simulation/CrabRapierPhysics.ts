/**
 * Rapier-backed articulated crab mechanics.
 *
 * Rapier owns the thorax and every walking-leg podomere. The existing
 * anatomical IK remains a target generator; its pose is converted to joint
 * motor targets, never copied directly over the physics result.
 */
import * as THREE from 'three';
import * as RAPIER from '@dimforge/rapier3d-compat';
import type { MicroFaunaEntity } from '../types';
import type { CrabArticulationRig, CrabLegRig } from '../articulation/CrabLegArticulation';

type Bone = THREE.Bone;
type Segment = { bone: Bone; body: RAPIER.RigidBody; childOffset: THREE.Vector3; joint?: RAPIER.ImpulseJoint; axis?: THREE.Vector3; referenceRelative?: THREE.Quaternion; };
type LegSegments = { leg: CrabLegRig; segments: Segment[] };

const v = (p: THREE.Vector3) => ({ x: p.x, y: p.y, z: p.z });
const q = (p: THREE.Quaternion) => ({ x: p.x, y: p.y, z: p.z, w: p.w });
const ZERO = { x: 0, y: 0, z: 0 };

let rapierReady: Promise<void> | null = null;
export function initializeCrabRapier(): Promise<void> {
  rapierReady ??= RAPIER.init();
  return rapierReady;
}

function boneWorldPose(bone: Bone): { position: THREE.Vector3; rotation: THREE.Quaternion } {
  bone.updateWorldMatrix(true, false);
  const position = new THREE.Vector3();
  const rotation = new THREE.Quaternion();
  bone.getWorldPosition(position);
  bone.getWorldQuaternion(rotation);
  return { position, rotation };
}

function jointAngle(bone: Bone, axis: THREE.Vector3): number {
  const component = Math.abs(axis.x) > 0.5 ? bone.rotation.x : Math.abs(axis.y) > 0.5 ? bone.rotation.y : bone.rotation.z;
  return Math.sign(axis.x + axis.y + axis.z || 1) * component;
}

/** One deterministic, fixed-step Rapier world for the crab laboratory. */
export class CrabRapierPhysics {
  readonly world: RAPIER.World;
  readonly thorax: RAPIER.RigidBody;
  readonly legSegments: LegSegments[] = [];\n  readonly activeContactPairs = new Set<string>();\n  readonly eventQueue: RAPIER.EventQueue;\n  collisionEventCount = 0;
  readonly fixedStep = 1 / 120;
  readonly maxSubSteps = 8;
  private accumulator = 0;
  private readonly root: THREE.Group;
  private readonly entity: MicroFaunaEntity;
  private readonly scratchPosition = new THREE.Vector3();
  private readonly scratchQuaternion = new THREE.Quaternion();\n  private disposed = false;

  constructor(root: THREE.Group, entity: MicroFaunaEntity, rig: CrabArticulationRig, substrateY: number) {
    this.root = root;
    this.entity = entity;
    this.world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });\n    this.eventQueue = new RAPIER.EventQueue(true);
    this.world.integrationParameters.dt = this.fixedStep;
    this.world.integrationParameters.numSolverIterations = 12;
    this.world.integrationParameters.numInternalPgsIterations = 2;

    const ground = this.world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(0, substrateY - 0.08, 0));
    this.world.createCollider(
      RAPIER.ColliderDesc.cuboid(6, 0.08, 6).setFriction(1.25).setRestitution(0.02).setActiveEvents(RAPIER.ActiveEvents.COLLISION_EVENTS),
      ground
    );

    const thoraxDesc = RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(entity.x, entity.y, entity.z)
      .setRotation(q(root.quaternion))
      .setCanSleep(false)
      .setLinearDamping(0.8)
      .setAngularDamping(1.8);
    this.thorax = this.world.createRigidBody(thoraxDesc);
    this.world.createCollider(
      RAPIER.ColliderDesc.cuboid(0.34, 0.105, 0.43)
        .setDensity(1.8)
        .setFriction(0.85)
        .setRestitution(0.01),
      this.thorax
    );

    for (const leg of rig.legs) this.createLeg(leg);\n    const rootRotation = boneWorldPose(root as unknown as Bone).rotation;\n    this.socketReference.copy(rootRotation).invert().multiply(boneWorldPose(rig.legs[0].coxaGroup).rotation);
    this.world.propagateModifiedBodyPositionsToColliders();
  }

  private createLeg(leg: CrabLegRig): void {
    const bones = [leg.coxaGroup, leg.basiischiumBone, leg.merusBone, leg.carpusBone, leg.propodusBone, leg.ankleGroup];
    const lengths = [0.14, 0.11, 0.32, 0.09, 0.23, 0.26].map(x => x * 0.92 * this.root.scale.x);
    const segments: Segment[] = [];

    for (let i = 0; i < bones.length; i++) {
      const bone = bones[i];
      const pose = boneWorldPose(bone);
      const child = i + 1 < bones.length ? bones[i + 1] : leg.footTipGroup;
      const childOffset = child.position.clone();
      const body = this.world.createRigidBody(
        RAPIER.RigidBodyDesc.dynamic()
          .setTranslation(v(pose.position).x, v(pose.position).y, v(pose.position).z)
          .setRotation(q(pose.rotation))
          .setCanSleep(false)
          .setLinearDamping(0.12)
          .setAngularDamping(0.18)
      );

      const direction = childOffset.clone().normalize();
      const capsuleRotation = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction);
      const capsule = RAPIER.ColliderDesc.capsule(Math.max(0.001, lengths[i] * 0.5 - 0.025), i === 5 ? 0.022 : 0.034)
        .setTranslation(childOffset.x * 0.5, childOffset.y * 0.5, childOffset.z * 0.5)
        .setRotation(q(capsuleRotation))
        .setDensity(0.72)
        .setFriction(1.15)
        .setRestitution(0.0)\n        .setActiveEvents(RAPIER.ActiveEvents.COLLISION_EVENTS);
      this.world.createCollider(capsule, body);
      segments.push({ bone, body, childOffset });
    }

    // The coxa is a two-axis thorax socket; distal podomeres are anatomical hinges.
    const coxaPose = boneWorldPose(leg.coxaGroup);
    const thoraxLocalAnchor = this.thorax.rotation().w === 0
      ? new THREE.Vector3()
      : new THREE.Vector3(coxaPose.position.x - this.thorax.translation().x, coxaPose.position.y - this.thorax.translation().y, coxaPose.position.z - this.thorax.translation().z)
          .applyQuaternion(new THREE.Quaternion(this.thorax.rotation().x, this.thorax.rotation().y, this.thorax.rotation().z, this.thorax.rotation().w).invert());
    const rootRotation = new THREE.Quaternion(this.root.quaternion.x,this.root.quaternion.y,this.root.quaternion.z,this.root.quaternion.w);\n    segments[0].referenceRelative = rootRotation.invert().multiply(coxaPose.rotation);\n    const socket = this.world.createImpulseJoint(
      RAPIER.JointData.spherical(v(thoraxLocalAnchor), ZERO),
      this.thorax,
      segments[0].body,
      true
    ) as RAPIER.SphericalImpulseJoint;
    socket.configureMotorPosition(RAPIER.JointAxis.AngX, 0, 18, 2.8);
    socket.configureMotorPosition(RAPIER.JointAxis.AngY, 0, 18, 2.8);
    socket.configureMotorPosition(RAPIER.JointAxis.AngZ, 0, 18, 2.8);
    segments[0].joint = socket;

    const axes = [
      new THREE.Vector3(-1, 0, 0),
      new THREE.Vector3(0, -leg.side, 0),
      new THREE.Vector3(-1, 0, 0),
      new THREE.Vector3(0, -leg.side, 0),
      new THREE.Vector3(-1, 0, 0),
    ];
    const limits: Array<readonly [number, number]> = [
      [-0.12, 2.4086],
      [-0.20, 0.2531],
      [-0.35, 1.794],
      [-0.24, 1.138],
      [-0.18, 2.456],
    ];
    for (let i = 1; i < segments.length; i++) {
      const parent = segments[i - 1];
      const current = segments[i];
      const axis = axes[i - 1];
      const joint = this.world.createImpulseJoint(
        RAPIER.JointData.revolute(v(parent.childOffset), ZERO, v(axis)),
        parent.body,
        current.body,
        true
      ) as RAPIER.RevoluteImpulseJoint;
      joint.setLimits(limits[i - 1][0], limits[i - 1][1]);
      joint.configureMotorPosition(0, 24, 3.4);
      current.joint = joint;
      current.axis = axis;
      current.referenceRelative = referenceRelative;
    }
    this.legSegments.push({ leg, segments });
  }

  /** Apply IK's desired pose as motor setpoints, then let Rapier resolve forces and contacts. */
  step(deltaSeconds: number, rig: CrabArticulationRig): void {
    if (this.disposed) return;
    for (const group of this.legSegments) {
      for (let i = 0; i < group.segments.length; i++) {
        const segment = group.segments[i];
        if (!segment.joint) continue;
        if (i === 0) {
          const joint = segment.joint as RAPIER.SphericalImpulseJoint;
          joint.configureMotorPosition(RAPIER.JointAxis.AngX, segment.bone.rotation.x, 22, 3.2);
          joint.configureMotorPosition(RAPIER.JointAxis.AngY, segment.bone.rotation.y, 22, 3.2);
          joint.configureMotorPosition(RAPIER.JointAxis.AngZ, segment.bone.rotation.z, 22, 3.2);
        } else {
          const joint = segment.joint as RAPIER.RevoluteImpulseJoint;
          const axis = segment.axis!;
          const parentBone = group.segments[i - 1].bone;\n          const target = jointAngle(parentBone, segment.bone, segment.referenceRelative!, axis);
          joint.configureMotorPosition(target, 26, 3.8);
        }
      }
    }

    this.accumulator += Math.min(Math.max(deltaSeconds, 0), 0.1);
    let steps = 0;
    while (this.accumulator >= this.fixedStep && steps < this.maxSubSteps) {
      this.world.step();
      this.accumulator -= this.fixedStep;
      steps++;
    }
    if (steps === this.maxSubSteps && this.accumulator >= this.fixedStep) this.accumulator = 0;

    const t = this.thorax.translation();
    const r = this.thorax.rotation();
    this.entity.x = t.x;
    this.entity.y = t.y;
    this.entity.z = t.z;
    this.entity.vx = this.thorax.linvel().x;
    this.entity.vy = this.thorax.linvel().y;
    this.entity.vz = this.thorax.linvel().z;
    this.root.position.set(t.x, t.y, t.z);
    this.root.quaternion.set(r.x, r.y, r.z, r.w);

    this.root.updateWorldMatrix(true, true);
    for (const group of this.legSegments) {
      for (const segment of group.segments) {
        const p = segment.body.translation();
        const rot = segment.body.rotation();
        const parent = segment.bone.parent;
        if (!parent) continue;
        this.scratchPosition.set(p.x, p.y, p.z);
        parent.worldToLocal(this.scratchPosition);
        this.scratchQuaternion.set(rot.x, rot.y, rot.z, rot.w);
        parent.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(this.scratchQuaternion);
        segment.bone.position.copy(this.scratchPosition);
        segment.bone.quaternion.copy(this.scratchQuaternion);
        segment.bone.updateWorldMatrix(false, true);
      }
    }
    this.root.updateWorldMatrix(true, true);
    // The physics pose is authoritative. The IK solver is used on the next
    // controller tick to update motor setpoints, not to overwrite this result.
    void rig;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.world.free();
    this.legSegments.length = 0;
  }
}
