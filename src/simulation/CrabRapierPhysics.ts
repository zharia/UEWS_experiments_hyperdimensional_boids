/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Rapier-backed articulated crab mechanics. Rapier owns the thorax and every
 * walking-leg podomere. IK supplies motor setpoints; it never overwrites the
 * physical result. The fixed-step world resolves mass, inertia, contacts,
 * friction, joint constraints and motor forces.
 */
import * as THREE from 'three';
import * as RAPIER from '@dimforge/rapier3d-compat';
import type { MicroFaunaEntity } from '../types';
import type { CrabArticulationRig, CrabLegRig } from '../articulation/CrabLegArticulation';

type Segment = {
  bone: THREE.Bone;
  body: RAPIER.RigidBody;
  childOffset: THREE.Vector3;
  joint?: RAPIER.ImpulseJoint;
  axis?: THREE.Vector3;
  referenceRelative?: THREE.Quaternion;
};
type LegSegments = { leg: CrabLegRig; segments: Segment[] };

const asVector = (p: THREE.Vector3) => ({ x: p.x, y: p.y, z: p.z });
const asRotation = (p: THREE.Quaternion) => ({ x: p.x, y: p.y, z: p.z, w: p.w });
const ZERO = { x: 0, y: 0, z: 0 };

let rapierReady: Promise<void> | null = null;
export function initializeCrabRapier(): Promise<void> {
  rapierReady ??= RAPIER.init();
  return rapierReady;
}

function worldPose(object: THREE.Object3D): { position: THREE.Vector3; rotation: THREE.Quaternion } {
  object.updateWorldMatrix(true, false);
  const position = new THREE.Vector3();
  const rotation = new THREE.Quaternion();
  object.getWorldPosition(position);
  object.getWorldQuaternion(rotation);
  return { position, rotation };
}

function signedTwistAngle(parent: THREE.Bone, child: THREE.Bone, reference: THREE.Quaternion, axis: THREE.Vector3): number {
  const relative = worldPose(parent).rotation.invert().multiply(worldPose(child).rotation);
  const delta = reference.clone().invert().multiply(relative).normalize();
  const projection = delta.x * axis.x + delta.y * axis.y + delta.z * axis.z;
  return 2 * Math.atan2(projection, delta.w);
}

/** One deterministic, fixed-step Rapier world for the crab laboratory. */
export class CrabRapierPhysics {
  readonly world: RAPIER.World;
  readonly thorax: RAPIER.RigidBody;
  readonly legSegments: LegSegments[] = [];
  readonly activeContactPairs = new Set<string>();
  readonly eventQueue: RAPIER.EventQueue;
  readonly fixedStep = 1 / 120;
  readonly maxSubSteps = 8;
  collisionEventCount = 0;
  private accumulator = 0;
  private readonly root: THREE.Group;
  private readonly entity: MicroFaunaEntity;
  private readonly scratchPosition = new THREE.Vector3();
  private readonly scratchQuaternion = new THREE.Quaternion();
  private disposed = false;

  constructor(root: THREE.Group, entity: MicroFaunaEntity, rig: CrabArticulationRig, substrateY: number) {
    this.root = root;
    this.entity = entity;
    this.world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    this.eventQueue = new RAPIER.EventQueue(true);
    this.world.integrationParameters.dt = this.fixedStep;
    this.world.integrationParameters.numSolverIterations = 12;
    this.world.integrationParameters.numInternalPgsIterations = 2;

    const rootPose = worldPose(root);
    const ground = this.world.createRigidBody(
      RAPIER.RigidBodyDesc.fixed().setTranslation(0, substrateY - 0.08, 0)
    );
    this.world.createCollider(
      RAPIER.ColliderDesc.cuboid(6, 0.08, 6)
        .setFriction(1.25)
        .setRestitution(0.02)
        .setActiveEvents(RAPIER.ActiveEvents.COLLISION_EVENTS),
      ground
    );

    this.thorax = this.world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(rootPose.position.x, rootPose.position.y, rootPose.position.z)
        .setRotation(asRotation(rootPose.rotation))
        .setCanSleep(false)
        .setLinearDamping(0.8)
        .setAngularDamping(1.8)
    );
    this.world.createCollider(
      RAPIER.ColliderDesc.cuboid(0.34, 0.105, 0.43)
        .setDensity(1.8)
        .setFriction(0.85)
        .setRestitution(0.01)
        .setActiveEvents(RAPIER.ActiveEvents.COLLISION_EVENTS),
      this.thorax
    );

    for (const leg of rig.legs) this.createLeg(leg);
  }

  private createLeg(leg: CrabLegRig): void {
    const bones = [
      leg.coxaGroup,
      leg.basiischiumBone,
      leg.merusBone,
      leg.carpusBone,
      leg.propodusBone,
      leg.ankleGroup,
    ];
    const lengths = [0.14, 0.11, 0.32, 0.09, 0.23, 0.26]
      .map(length => length * 0.92 * this.root.scale.x);
    const segments: Segment[] = [];

    for (let i = 0; i < bones.length; i++) {
      const bone = bones[i];
      const pose = worldPose(bone);
      const child = i + 1 < bones.length ? bones[i + 1] : leg.footTipGroup;
      const childOffset = child.position.clone();
      const body = this.world.createRigidBody(
        RAPIER.RigidBodyDesc.dynamic()
          .setTranslation(pose.position.x, pose.position.y, pose.position.z)
          .setRotation(asRotation(pose.rotation))
          .setCanSleep(false)
          .setLinearDamping(0.12)
          .setAngularDamping(0.18)
      );

      const direction = childOffset.clone().normalize();
      const capsuleRotation = new THREE.Quaternion().setFromUnitVectors(
        new THREE.Vector3(0, 1, 0),
        direction
      );
      const capsuleHalfHeight = Math.max(0.001, lengths[i] * 0.5 - 0.025);
      this.world.createCollider(
        RAPIER.ColliderDesc.capsule(capsuleHalfHeight, i === 5 ? 0.022 : 0.034)
          .setTranslation(childOffset.x * 0.5, childOffset.y * 0.5, childOffset.z * 0.5)
          .setRotation(asRotation(capsuleRotation))
          .setDensity(0.72)
          .setFriction(1.15)
          .setRestitution(0)
          .setActiveEvents(RAPIER.ActiveEvents.COLLISION_EVENTS),
        body
      );
      segments.push({ bone, body, childOffset });
    }

    // The coxa is a three-axis spherical socket. Its motor reference is the
    // actual authored bind orientation for this individual limb.
    const rootPose = worldPose(this.root);
    const coxaPose = worldPose(leg.coxaGroup);
    const thoraxLocalAnchor = coxaPose.position.clone()
      .sub(rootPose.position)
      .applyQuaternion(rootPose.rotation.clone().invert());
    const socket = this.world.createImpulseJoint(
      RAPIER.JointData.spherical(asVector(thoraxLocalAnchor), ZERO),
      this.thorax,
      segments[0].body,
      true
    ) as RAPIER.SphericalImpulseJoint;
    // Rapier's JavaScript SphericalImpulseJoint currently has no motor methods.
    // Keep the coxa as a physical three-axis socket; the five distal revolute
    // joints remain actively motorised from the IK target pose.
    segments[0].joint = socket;

    // Five distal hinges: CB, BM, MC, CP and PD. Both local axes are derived
    // from the same initial world-space axis so non-zero bind angles are valid.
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
      const parentPose = worldPose(parent.bone);
      const childPose = worldPose(current.bone);
      const childAxis = axis.clone()
        .applyQuaternion(parentPose.rotation)
        .applyQuaternion(childPose.rotation.clone().invert())
        .normalize();
      current.referenceRelative = parentPose.rotation.clone().invert().multiply(childPose.rotation);

      const joint = this.world.createImpulseJoint(
        RAPIER.JointData.revoluteWithAxes(
          asVector(parent.childOffset),
          ZERO,
          asVector(axis),
          asVector(childAxis)
        ),
        parent.body,
        current.body,
        true
      ) as RAPIER.RevoluteImpulseJoint;
      joint.setLimits(limits[i - 1][0], limits[i - 1][1]);
      joint.configureMotorPosition(0, 24, 3.4);
      joint.setMotorMaxForce(2.5);
      current.joint = joint;
      current.axis = axis;
    }

    this.legSegments.push({ leg, segments });
  }

  /** Convert the current IK pose into motor commands, then advance Rapier. */
  step(deltaSeconds: number): void {
    if (this.disposed) return;

    for (const group of this.legSegments) {
      // Rapier's JS spherical joint has no angular motor. Leaving the coxa
      // socket completely passive lets gravity rotate the entire appendage
      // around the thorax, even while every distal hinge is holding its own
      // angle. Servo the two rotational degrees of freedom with a bounded
      // world-space PD torque, tracking the production IK coxa pose.
      const coxa = group.segments[0];
      if (coxa) {
        const targetRotation = worldPose(group.leg.coxaGroup).rotation;
        const currentRotation = coxa.body.rotation();
        const currentQuaternion = new THREE.Quaternion(
          currentRotation.x, currentRotation.y, currentRotation.z, currentRotation.w
        );
        const error = targetRotation.clone().multiply(currentQuaternion.invert()).normalize();
        if (error.w < 0) {
          error.x = -error.x;
          error.y = -error.y;
          error.z = -error.z;
          error.w = -error.w;
        }
        const halfSin = Math.hypot(error.x, error.y, error.z);
        const angle = 2 * Math.atan2(halfSin, Math.max(0, error.w));
        const targetTorque = new THREE.Vector3();
        if (halfSin > 1e-8) {
          targetTorque.set(error.x, error.y, error.z).multiplyScalar(angle / halfSin * 18);
        }
        const coxaAngular = coxa.body.angvel();
        const thoraxAngular = this.thorax.angvel();
        targetTorque.add(new THREE.Vector3(
          coxaAngular.x - thoraxAngular.x,
          coxaAngular.y - thoraxAngular.y,
          coxaAngular.z - thoraxAngular.z
        ).multiplyScalar(-4.5));
        const torqueMagnitude = targetTorque.length();
        if (torqueMagnitude > 12) targetTorque.multiplyScalar(12 / torqueMagnitude);
        coxa.body.applyTorque(asVector(targetTorque), true);
      }

      for (let i = 0; i < group.segments.length; i++) {
        const segment = group.segments[i];
        // The coxa socket is a passive spherical constraint in the current
        // Rapier JS binding; only the five supported revolute joints are motorised.
        if (i === 0 || !segment.joint || !segment.referenceRelative) continue;
        const joint = segment.joint as RAPIER.RevoluteImpulseJoint;
        const parentBone = group.segments[i - 1].bone;
        const target = signedTwistAngle(parentBone, segment.bone, segment.referenceRelative, segment.axis!);
        joint.configureMotorPosition(target, 26, 3.8);
      }
    }

    this.accumulator += Math.min(Math.max(deltaSeconds, 0), 0.1);
    let steps = 0;
    while (this.accumulator >= this.fixedStep && steps < this.maxSubSteps) {
      this.world.step(this.eventQueue);
      this.eventQueue.drainCollisionEvents((handle1, handle2, started) => {
        const key = handle1 < handle2 ? `${handle1}:${handle2}` : `${handle2}:${handle1}`;
        if (started) {
          this.activeContactPairs.add(key);
          this.collisionEventCount++;
        } else {
          this.activeContactPairs.delete(key);
        }
      });
      this.accumulator -= this.fixedStep;
      steps++;
    }
    if (steps === this.maxSubSteps && this.accumulator >= this.fixedStep) this.accumulator = 0;

    const translation = this.thorax.translation();
    const rotation = this.thorax.rotation();
    this.entity.x = translation.x;
    this.entity.y = translation.y;
    this.entity.z = translation.z;
    this.entity.vx = this.thorax.linvel().x;
    this.entity.vy = this.thorax.linvel().y;
    this.entity.vz = this.thorax.linvel().z;
    this.root.position.set(translation.x, translation.y, translation.z);
    this.root.quaternion.set(rotation.x, rotation.y, rotation.z, rotation.w);
    const entityEuler = new THREE.Euler().setFromQuaternion(this.root.quaternion, 'YXZ');
    this.entity.pitch = entityEuler.x;
    this.entity.rotationY = entityEuler.y;
    this.entity.roll = entityEuler.z;

    // Bodies are synchronised back into the existing anatomical bone hierarchy
    // in parent-first order. Meshes, dactyl tips and telemetry therefore show
    // the solved physical pose rather than the pre-physics IK target pose.
    this.root.updateWorldMatrix(true, true);
    for (const group of this.legSegments) {
      for (const segment of group.segments) {
        const p = segment.body.translation();
        const r = segment.body.rotation();
        const parent = segment.bone.parent;
        if (!parent) continue;
        this.scratchPosition.set(p.x, p.y, p.z);
        parent.worldToLocal(this.scratchPosition);
        this.scratchQuaternion.set(r.x, r.y, r.z, r.w);
        const parentRotation = parent.getWorldQuaternion(new THREE.Quaternion()).invert();
        this.scratchQuaternion.premultiply(parentRotation);
        segment.bone.position.copy(this.scratchPosition);
        segment.bone.quaternion.copy(this.scratchQuaternion);
        segment.bone.updateWorldMatrix(false, true);
      }
    }
    this.root.updateWorldMatrix(true, true);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.eventQueue.free();
    this.world.free();
    this.activeContactPairs.clear();
    this.legSegments.length = 0;
  }
}
