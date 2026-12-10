/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Topology-independent anatomical schema. Geometry and render meshes are
 * attached to these joints by rig adapters; they do not define the anatomy.
 */

export type AnatomicalJointKind = 'fixed' | 'hinge' | 'ball_socket' | 'omni';

export interface AnatomicalJointDefinition {
  readonly id: string;
  readonly parentId: string | null;
  /** Rest segment length from parent joint to this joint, in model units. */
  readonly segmentLength: number;
  readonly kind: AnatomicalJointKind;
  /** Local joint axis; meaningful for hinge and ball-socket joints. */
  readonly axis?: readonly [number, number, number];
  /** Hinge angular range in radians. */
  readonly angularLimits?: readonly [number, number];
  /** Preferred bend direction in the joint's parent frame. */
  readonly preferredBend?: readonly [number, number, number];
}

export interface SkeletalAnatomyDefinition {
  readonly id: string;
  readonly species: string;
  readonly rootJointId: string;
  readonly joints: readonly AnatomicalJointDefinition[];
  readonly podomeres?: readonly { readonly id: string; readonly segmentLength: number }[];
  readonly articulations?: readonly {
    readonly id: string;
    readonly plane: 'horizontal' | 'vertical';
    readonly degreesOfFreedom: number;
    readonly axis: readonly [number, number, number];
    readonly limits: readonly [number, number];
  }[];
}

export function validateSkeletalAnatomy(definition: SkeletalAnatomyDefinition): string[] {
  const errors: string[] = [];
  if (!definition.id.trim()) errors.push('Anatomy id must not be empty.');
  if (!definition.species.trim()) errors.push('Anatomy species must not be empty.');
  if (definition.joints.length === 0) return [...errors, 'Anatomy must contain at least one joint.'];

  const byId = new Map<string, AnatomicalJointDefinition>();
  for (const joint of definition.joints) {
    if (!joint.id.trim()) errors.push('Joint id must not be empty.');
    if (byId.has(joint.id)) errors.push(`Duplicate joint id: ${joint.id}`);
    byId.set(joint.id, joint);
    if (!Number.isFinite(joint.segmentLength) || joint.segmentLength < 0) {
      errors.push(`Joint ${joint.id} has an invalid segment length.`);
    }
    if (joint.parentId === null && joint.segmentLength !== 0) {
      errors.push(`Root joint ${joint.id} must have zero segment length.`);
    }
    if (joint.parentId !== null && !(joint.segmentLength > 0)) {
      errors.push(`Non-root joint ${joint.id} must have a positive segment length.`);
    }
    if (joint.kind === 'hinge' || joint.kind === 'ball_socket') {
      const axis = joint.axis;
      if (!axis || !axis.every(Number.isFinite) || Math.hypot(...axis) < 1e-6) {
        errors.push(`Joint ${joint.id} requires a finite, non-zero axis.`);
      }
    }
    if (joint.angularLimits) {
      const [min, max] = joint.angularLimits;
      if (!Number.isFinite(min) || !Number.isFinite(max) || min > max) {
        errors.push(`Joint ${joint.id} has invalid angular limits.`);
      }
    }
    if (joint.preferredBend && (!joint.preferredBend.every(Number.isFinite) || Math.hypot(...joint.preferredBend) < 1e-6)) {
      errors.push(`Joint ${joint.id} has an invalid preferred bend direction.`);
    }
  }

  const roots = definition.joints.filter((joint) => joint.parentId === null);
  if (roots.length !== 1 || roots[0]?.id !== definition.rootJointId) {
    errors.push('Anatomy must have exactly one root matching rootJointId.');
  }

  for (const joint of definition.joints) {
    if (joint.parentId !== null && !byId.has(joint.parentId)) {
      errors.push(`Joint ${joint.id} references missing parent ${joint.parentId}.`);
    }
  }

  // Parent-chain traversal detects cycles and disconnected joints.
  for (const joint of definition.joints) {
    const visited = new Set<string>();
    let cursor: AnatomicalJointDefinition | undefined = joint;
    while (cursor) {
      if (visited.has(cursor.id)) {
        errors.push(`Anatomical hierarchy contains a cycle at ${cursor.id}.`);
        break;
      }
      visited.add(cursor.id);
      cursor = cursor.parentId === null ? undefined : byId.get(cursor.parentId);
    }
    if (!visited.has(definition.rootJointId)) {
      errors.push(`Joint ${joint.id} is not connected to root ${definition.rootJointId}.`);
    }
  }

  return errors;
}
