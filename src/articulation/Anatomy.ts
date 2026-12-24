/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Topology-independent anatomical schema and canonical ontology validator.
 * Geometry and render meshes are attached to these joints by rig adapters;
 * they do not define the anatomy.
 *
 * Evidence boundary (CRAB-1.1): anatomical presence, measured ROM/uncertainty,
 * muscle actuation evidence, gait-specific motor/strut role, and numerical IK
 * solver participation are strictly independent fields and are never inferred
 * from one another.
 */

export type AnatomicalJointKind = 'fixed' | 'hinge' | 'ball_socket' | 'omni';

export type AppendageClass = 'walking_pereopod' | 'cheliped' | 'pleopod' | 'uropod' | 'other';

export type AnatomicalPlane = 'horizontal' | 'vertical';

export type CanonicalBrachyuranPodomereId =
  | 'coxa'
  | 'basiischium'
  | 'merus'
  | 'carpus'
  | 'propodus'
  | 'dactylus';

export type CanonicalBrachyuranArticulationId =
  | 'TC'
  | 'CB'
  | 'BM'
  | 'MC'
  | 'CP'
  | 'PD';

export const CANONICAL_BRACHYURAN_PODOMERE_ORDER: readonly CanonicalBrachyuranPodomereId[] = [
  'coxa',
  'basiischium',
  'merus',
  'carpus',
  'propodus',
  'dactylus',
] as const;

export const CANONICAL_BRACHYURAN_ARTICULATION_ORDER: readonly CanonicalBrachyuranArticulationId[] = [
  'TC',
  'CB',
  'BM',
  'MC',
  'CP',
  'PD',
] as const;

export const CANONICAL_BRACHYURAN_ARTICULATION_PLANES: Readonly<
  Record<CanonicalBrachyuranArticulationId, AnatomicalPlane>
> = {
  TC: 'horizontal',
  CB: 'vertical',
  BM: 'horizontal',
  MC: 'vertical',
  CP: 'horizontal',
  PD: 'vertical',
} as const;

export type JointEvidenceClassification =
  | 'direct_measurement'
  | 'derived_measurement'
  | 'comparative_evidence'
  | 'mechanical_consequence'
  | 'project_heuristic'
  | 'unverified';

export type MuscleActuationEvidenceStatus =
  | 'evidenced_active'
  | 'evidenced_passive'
  | 'unresolved'
  | 'not_assessed';

export type GaitMotorStrutRole =
  | 'motor'
  | 'strut'
  | 'mixed_context_dependent'
  | 'posture_orientation_hypothesis'
  | 'unresolved'
  | 'not_assessed';

export interface AnatomicalLocalFrame {
  /** Human-readable coordinate frame identifier (never conflated with world space). */
  readonly frameId: string;
  readonly handedness: 'right_handed';
  /** Unit axis pointing along the child segment in canonical bind coordinates. */
  readonly longitudinalAxis: readonly [number, number, number];
  /** Reference up axis used when constructing plane-orthogonal joint coordinates. */
  readonly normalAxis: readonly [number, number, number];
}

export interface MeasuredRomRecord {
  /** Total reported ROM width in radians (where empirical source reports width only). */
  readonly totalRomRad: number;
  /** Standard deviation or measurement uncertainty in radians (null if unreported). */
  readonly uncertaintyRad: number | null;
  /** Optional directional allocation relative to bind pose; null if unmeasured. */
  readonly endpointAllocationStatus: 'measured' | 'heuristic_provisional' | 'unknown';
  readonly evidenceClass: JointEvidenceClassification;
  readonly sourceLocator: string;
}

export interface JointMuscleActuationRecord {
  readonly status: MuscleActuationEvidenceStatus;
  readonly sourceLocator: string | null;
  readonly note: string;
}

export interface JointGaitRoleRecord {
  readonly role: GaitMotorStrutRole;
  readonly sourceLocator: string | null;
  readonly note: string;
}

export interface JointSolverParticipationRecord {
  readonly participatingInProductionIK: boolean;
  readonly solverKind: 'dls' | 'ccd' | 'fabrik' | 'kinematic_clamp' | 'none';
  readonly coordinateParameterization:
    | 'tangent_plane_disk_2d'
    | 'hinge_angle_1d'
    | 'fixed';
  readonly operationalLimitsRad: readonly [number, number] | null;
  readonly note: string;
}

export interface PodomereDefinition {
  readonly id: string;
  readonly segmentLength: number;
  readonly proximalJointId?: string;
  readonly distalJointId?: string;
  readonly localFrame?: AnatomicalLocalFrame;
  /** Authored rig-construction rest angle (rad) — not an empirical preferred posture. */
  readonly bindPoseAngleRad?: number | null;
}

export interface ArticulationDefinition {
  readonly id: string;
  readonly proximalPodomereId?: string | null;
  readonly distalPodomereId?: string;
  readonly jointId?: string;
  readonly jointType?: AnatomicalJointKind;
  readonly plane: AnatomicalPlane;
  readonly degreesOfFreedom: number;
  readonly axis: readonly [number, number, number];
  readonly localFrame?: AnatomicalLocalFrame;
  /** Authored bind-pose neutral angle in canonical joint coordinates (rad). */
  readonly bindPoseNeutralRad?: number;
  /** Model/solver interval limits relative to bind neutral (rad). */
  readonly limits: readonly [number, number];
  readonly measuredRom?: MeasuredRomRecord;
  readonly muscleActuation?: JointMuscleActuationRecord;
  readonly gaitRole?: JointGaitRoleRecord;
  readonly solverParticipation?: JointSolverParticipationRecord;
}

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
  readonly appendageClass?: AppendageClass;
  readonly rootJointId: string;
  readonly joints: readonly AnatomicalJointDefinition[];
  readonly podomeres?: readonly PodomereDefinition[];
  readonly articulations?: readonly ArticulationDefinition[];
}

export interface AnatomyValidationOptions {
  /**
   * When true, enforces the canonical six-podomere, six-articulation
   * brachyuran walking-leg ontology (`coxa..dactylus`, `TC..PD`) and requires
   * separate ROM uncertainty, muscle actuation, gait role, and solver records.
   */
  readonly requireBrachyuranWalkingLegOntology?: boolean;
}

function isUnitVector(v: readonly [number, number, number], tolerance = 1e-4): boolean {
  if (v.length !== 3 || !v.every(Number.isFinite)) return false;
  return Math.abs(Math.hypot(v[0], v[1], v[2]) - 1) <= tolerance;
}

function validateLocalFrame(label: string, frame: AnatomicalLocalFrame, errors: string[]): void {
  if (!frame.frameId.trim()) {
    errors.push(`${label} localFrame.frameId must not be empty.`);
  }
  if (frame.handedness !== 'right_handed') {
    errors.push(`${label} localFrame.handedness must be 'right_handed'.`);
  }
  if (!isUnitVector(frame.longitudinalAxis)) {
    errors.push(`${label} localFrame.longitudinalAxis must be a finite unit vector.`);
  }
  if (!isUnitVector(frame.normalAxis)) {
    errors.push(`${label} localFrame.normalAxis must be a finite unit vector.`);
  }
  if (isUnitVector(frame.longitudinalAxis) && isUnitVector(frame.normalAxis)) {
    const dot =
      frame.longitudinalAxis[0] * frame.normalAxis[0] +
      frame.longitudinalAxis[1] * frame.normalAxis[1] +
      frame.longitudinalAxis[2] * frame.normalAxis[2];
    if (Math.abs(dot) > 1e-4) {
      errors.push(`${label} localFrame longitudinalAxis and normalAxis must be orthogonal.`);
    }
  }
}

export function validateBrachyuranWalkingLegOntology(definition: SkeletalAnatomyDefinition): string[] {
  return validateSkeletalAnatomy(definition, { requireBrachyuranWalkingLegOntology: true });
}

export function validateSkeletalAnatomy(
  definition: SkeletalAnatomyDefinition,
  options?: AnatomyValidationOptions,
): string[] {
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
    if (
      joint.preferredBend &&
      (!joint.preferredBend.every(Number.isFinite) || Math.hypot(...joint.preferredBend) < 1e-6)
    ) {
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

  const enforceBrachyuran = options?.requireBrachyuranWalkingLegOntology === true;
  if (enforceBrachyuran && definition.appendageClass !== 'walking_pereopod') {
    errors.push(
      `Brachyuran walking leg ontology requires appendageClass 'walking_pereopod' (got '${definition.appendageClass ?? 'undefined'}').`,
    );
  }

  // Validate podomeres array whenever present (or required by strict brachyuran check).
  const podomeres = definition.podomeres;
  if (enforceBrachyuran && (!podomeres || podomeres.length === 0)) {
    errors.push('Brachyuran walking leg ontology requires six canonical podomeres.');
  } else if (podomeres) {
    const seenPodomeres = new Set<string>();
    for (let i = 0; i < podomeres.length; i++) {
      const pod = podomeres[i]!;
      if (!pod.id.trim()) {
        errors.push(`Podomere at index ${i} must have a non-empty id.`);
      }
      if (seenPodomeres.has(pod.id)) {
        errors.push(`Duplicate podomere id: ${pod.id}`);
      }
      seenPodomeres.add(pod.id);
      if (!Number.isFinite(pod.segmentLength) || pod.segmentLength <= 0) {
        errors.push(`Podomere ${pod.id} must have a finite positive segmentLength.`);
      }
      if (pod.bindPoseAngleRad !== undefined && pod.bindPoseAngleRad !== null && !Number.isFinite(pod.bindPoseAngleRad)) {
        errors.push(`Podomere ${pod.id} has non-finite bindPoseAngleRad.`);
      }
      if (pod.localFrame) {
        validateLocalFrame(`Podomere ${pod.id}`, pod.localFrame, errors);
      }
      if (pod.proximalJointId && !byId.has(pod.proximalJointId)) {
        errors.push(`Podomere ${pod.id} references missing proximalJointId ${pod.proximalJointId}.`);
      }
      if (pod.distalJointId && !byId.has(pod.distalJointId)) {
        errors.push(`Podomere ${pod.id} references missing distalJointId ${pod.distalJointId}.`);
      }
      // Check consistency with offset-by-one joints[] hierarchy: child joint stores preceding podomere length.
      const childJoint = definition.joints[i + 1];
      if (childJoint) {
        if (Math.abs(childJoint.segmentLength - pod.segmentLength) > 1e-9) {
          errors.push(
            `Podomere ${pod.id} segmentLength (${pod.segmentLength}) does not match child joint ${childJoint.id} segmentLength (${childJoint.segmentLength}).`,
          );
        }
      }
    }

    if (enforceBrachyuran || (definition.appendageClass === 'walking_pereopod' && podomeres.length > 0)) {
      if (podomeres.length !== CANONICAL_BRACHYURAN_PODOMERE_ORDER.length) {
        errors.push(
          `Expected ${CANONICAL_BRACHYURAN_PODOMERE_ORDER.length} canonical podomeres, got ${podomeres.length}.`,
        );
      } else {
        for (let i = 0; i < CANONICAL_BRACHYURAN_PODOMERE_ORDER.length; i++) {
          const expected = CANONICAL_BRACHYURAN_PODOMERE_ORDER[i]!;
          const actual = podomeres[i]!.id;
          if (actual !== expected) {
            errors.push(`Misordered or unexpected podomere at index ${i}: expected '${expected}', got '${actual}'.`);
          }
        }
      }
    }
  }

  // Validate articulations array whenever present (or required by strict brachyuran check).
  const articulations = definition.articulations;
  if (enforceBrachyuran && (!articulations || articulations.length === 0)) {
    errors.push('Brachyuran walking leg ontology requires six canonical articulations.');
  } else if (articulations) {
    const seenArticulations = new Set<string>();
    const horizontalAxes: Array<readonly [number, number, number]> = [];
    const verticalAxes: Array<readonly [number, number, number]> = [];
    const podomereIds = new Set((podomeres ?? []).map((p) => p.id));

    for (let i = 0; i < articulations.length; i++) {
      const art = articulations[i]!;
      if (!art.id.trim()) {
        errors.push(`Articulation at index ${i} must have a non-empty id.`);
      }
      if (seenArticulations.has(art.id)) {
        errors.push(`Duplicate articulation id: ${art.id}`);
      }
      seenArticulations.add(art.id);

      if (art.plane !== 'horizontal' && art.plane !== 'vertical') {
        errors.push(`Articulation ${art.id} has invalid plane '${String(art.plane)}'.`);
      }
      if (!Number.isInteger(art.degreesOfFreedom) || art.degreesOfFreedom < 1 || art.degreesOfFreedom > 3) {
        errors.push(`Articulation ${art.id} must have integer degreesOfFreedom in [1, 3].`);
      }
      if (!isUnitVector(art.axis)) {
        errors.push(`Articulation ${art.id} axis must be a finite unit vector.`);
      } else {
        if (art.plane === 'horizontal') horizontalAxes.push(art.axis);
        if (art.plane === 'vertical') verticalAxes.push(art.axis);
      }

      const [min, max] = art.limits;
      if (!Number.isFinite(min) || !Number.isFinite(max) || min >= max || max - min > Math.PI * 2 + 1e-9) {
        errors.push(`Articulation ${art.id} has invalid limits [${min}, ${max}].`);
      }

      if (art.bindPoseNeutralRad !== undefined && !Number.isFinite(art.bindPoseNeutralRad)) {
        errors.push(`Articulation ${art.id} has non-finite bindPoseNeutralRad.`);
      }
      if (art.localFrame) {
        validateLocalFrame(`Articulation ${art.id}`, art.localFrame, errors);
      }
      if (art.proximalPodomereId && podomeres && !podomereIds.has(art.proximalPodomereId)) {
        errors.push(`Articulation ${art.id} references unknown proximalPodomereId ${art.proximalPodomereId}.`);
      }
      if (art.distalPodomereId && podomeres && !podomereIds.has(art.distalPodomereId)) {
        errors.push(`Articulation ${art.id} references unknown distalPodomereId ${art.distalPodomereId}.`);
      }

      // Consistency with parallel joints[i] record when aligned.
      const matchedJoint = art.jointId ? byId.get(art.jointId) : definition.joints[i];
      if (art.jointId && !matchedJoint) {
        errors.push(`Articulation ${art.id} references missing jointId ${art.jointId}.`);
      } else if (matchedJoint) {
        if (art.jointType && matchedJoint.kind !== art.jointType) {
          errors.push(
            `Articulation ${art.id} jointType '${art.jointType}' does not match joint ${matchedJoint.id} kind '${matchedJoint.kind}'.`,
          );
        }
        if (matchedJoint.axis && isUnitVector(art.axis)) {
          const axisDiff = Math.hypot(
            art.axis[0] - matchedJoint.axis[0],
            art.axis[1] - matchedJoint.axis[1],
            art.axis[2] - matchedJoint.axis[2],
          );
          if (axisDiff > 1e-6) {
            errors.push(`Articulation ${art.id} axis does not match joint ${matchedJoint.id} axis.`);
          }
        }
        if (matchedJoint.angularLimits) {
          if (
            Math.abs(art.limits[0] - matchedJoint.angularLimits[0]) > 1e-9 ||
            Math.abs(art.limits[1] - matchedJoint.angularLimits[1]) > 1e-9
          ) {
            errors.push(`Articulation ${art.id} limits do not match joint ${matchedJoint.id} angularLimits.`);
          }
        }
      }

      if (art.measuredRom) {
        const rom = art.measuredRom;
        if (!Number.isFinite(rom.totalRomRad) || rom.totalRomRad <= 0 || rom.totalRomRad > Math.PI * 2 + 1e-9) {
          errors.push(`Articulation ${art.id} measuredRom.totalRomRad is invalid.`);
        }
        if (rom.uncertaintyRad !== null && (!Number.isFinite(rom.uncertaintyRad) || rom.uncertaintyRad < 0)) {
          errors.push(`Articulation ${art.id} measuredRom.uncertaintyRad must be non-negative or null.`);
        }
        if (!rom.sourceLocator.trim()) {
          errors.push(`Articulation ${art.id} measuredRom.sourceLocator must not be empty.`);
        }
      }

      if (art.solverParticipation?.operationalLimitsRad) {
        const [opMin, opMax] = art.solverParticipation.operationalLimitsRad;
        if (!Number.isFinite(opMin) || !Number.isFinite(opMax) || opMin >= opMax) {
          errors.push(`Articulation ${art.id} solverParticipation.operationalLimitsRad is invalid.`);
        }
      }

      if (enforceBrachyuran) {
        if (!art.localFrame) errors.push(`Articulation ${art.id} requires localFrame under canonical ontology.`);
        if (!art.measuredRom) errors.push(`Articulation ${art.id} requires measuredRom under canonical ontology.`);
        if (!art.muscleActuation) errors.push(`Articulation ${art.id} requires muscleActuation evidence record.`);
        if (!art.gaitRole) errors.push(`Articulation ${art.id} requires gaitRole evidence record.`);
        if (!art.solverParticipation) errors.push(`Articulation ${art.id} requires solverParticipation record.`);
      }
    }

    // Cross-plane orthogonality check.
    for (const h of horizontalAxes) {
      for (const v of verticalAxes) {
        const dot = Math.abs(h[0] * v[0] + h[1] * v[1] + h[2] * v[2]);
        if (dot > 0.02) {
          errors.push(`Horizontal axis [${h.join(', ')}] and vertical axis [${v.join(', ')}] are not orthogonal (|dot|=${dot.toFixed(4)}).`);
        }
      }
    }

    if (enforceBrachyuran || (definition.appendageClass === 'walking_pereopod' && articulations.length > 0)) {
      if (articulations.length !== CANONICAL_BRACHYURAN_ARTICULATION_ORDER.length) {
        errors.push(
          `Expected ${CANONICAL_BRACHYURAN_ARTICULATION_ORDER.length} canonical articulations, got ${articulations.length}.`,
        );
      } else {
        for (let i = 0; i < CANONICAL_BRACHYURAN_ARTICULATION_ORDER.length; i++) {
          const expectedId = CANONICAL_BRACHYURAN_ARTICULATION_ORDER[i]!;
          const art = articulations[i]!;
          if (art.id !== expectedId) {
            errors.push(`Misordered or unexpected articulation at index ${i}: expected '${expectedId}', got '${art.id}'.`);
          } else {
            const expectedPlane = CANONICAL_BRACHYURAN_ARTICULATION_PLANES[expectedId];
            if (art.plane !== expectedPlane) {
              errors.push(`Articulation ${expectedId} must lie in '${expectedPlane}' plane (got '${art.plane}').`);
            }
          }
        }
      }
    }
  }

  return errors;
}
