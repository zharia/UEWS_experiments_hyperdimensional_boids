/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Canonical joint calibration descriptor for CRAB-2.1.
 * Explicitly separates:
 *   1. bind-pose neutral coordinate (frame convention)
 *   2. measured total ROM + uncertainty (literature Table 3)
 *   3. directional endpoint allocation (explicitly heuristic_provisional)
 *   4. operational solver bounds (engineering envelope)
 *   5. preferred operating posture (null — never inferred from midpoint or CRAB_REST_ANGLES)
 */

import type { CanonicalBrachyuranArticulationId } from './Anatomy';
import {
  CRAB_HINGE_LIMITS,
  CRAB_IK_OPERATIONAL_LIMITS,
  CRAB_REST_ANGLES,
  CRAB_TC_ROM_RAD,
  type CrabArticulationRig,
} from './CrabLegArticulation';

const TWO_PI = Math.PI * 2;
const DEG_TO_RAD = Math.PI / 180;

export type JointCalibrationRecord = {
  readonly joint: CanonicalBrachyuranArticulationId;
  readonly plane: 'horizontal' | 'vertical';
  readonly measuredTotalRomRad: number;
  readonly measuredUncertaintyRad: number;
  readonly endpointAllocationStatus: 'heuristic_provisional';
  readonly authoredSignedLimitsRad: readonly [number, number];
  readonly intervalMidpointRelativeToBindRad: number;
  readonly operationalLimitsRad: readonly [number, number];
  /** Kept null until empirical phase-/load-conditioned preferred posture distributions exist. */
  readonly preferredOperatingPostureRad: null;
  readonly rigConstructionAngleRef: {
    readonly source: 'CRAB_REST_ANGLES';
    readonly valueRad: number | null;
    readonly note: string;
  };
  readonly muscleActuationStatus: 'evidenced_active' | 'unresolved';
  readonly gaitRole: 'mixed_context_dependent' | 'posture_orientation_hypothesis';
  readonly sourceLocator: string;
};

export function wrapAngleZeroToTwoPi(angle: number): number {
  return ((angle % TWO_PI) + TWO_PI) % TWO_PI;
}

export function unwrapAngleNearReference(angle: number, reference: number): number {
  return angle + Math.round((reference - angle) / TWO_PI) * TWO_PI;
}

export function intervalWidthModTwoPi(minWrapped: number, maxWrapped: number): number {
  return maxWrapped >= minWrapped ? maxWrapped - minWrapped : maxWrapped + TWO_PI - minWrapped;
}

/** Frame-dependent bind-pose neutral angle in the vendored canonical hinge convention. */
export function getBindNeutralAngleRad(
  joint: CanonicalBrachyuranArticulationId,
  side: -1 | 1
): number {
  if (joint === 'BM' || joint === 'CP') {
    return side > 0 ? Math.PI * 0.5 : Math.PI * 1.5;
  }
  return 0;
}

const VIDAL_GADEA_TABLE3 = 'https://doi.org/10.1016/j.asd.2007.06.002 (Table 3, p. 102)';

export const CRAB_JOINT_CALIBRATION: Readonly<Record<CanonicalBrachyuranArticulationId, JointCalibrationRecord>> = {
  TC: {
    joint: 'TC',
    plane: 'horizontal',
    measuredTotalRomRad: CRAB_TC_ROM_RAD,
    measuredUncertaintyRad: 24 * DEG_TO_RAD,
    endpointAllocationStatus: 'heuristic_provisional',
    authoredSignedLimitsRad: [-0.34, 0.34],
    intervalMidpointRelativeToBindRad: 0,
    operationalLimitsRad: [-0.34, 0.34],
    preferredOperatingPostureRad: null,
    rigConstructionAngleRef: {
      source: 'CRAB_REST_ANGLES',
      valueRad: CRAB_REST_ANGLES.coxa,
      note: 'Rig-construction silhouette angle, not an empirical resting TC angle or preferred posture.',
    },
    muscleActuationStatus: 'evidenced_active',
    gaitRole: 'mixed_context_dependent',
    sourceLocator: VIDAL_GADEA_TABLE3,
  },
  CB: {
    joint: 'CB',
    plane: 'vertical',
    measuredTotalRomRad: 138 * DEG_TO_RAD,
    measuredUncertaintyRad: 15 * DEG_TO_RAD,
    endpointAllocationStatus: 'heuristic_provisional',
    authoredSignedLimitsRad: [...CRAB_HINGE_LIMITS.basiischium],
    intervalMidpointRelativeToBindRad: (CRAB_HINGE_LIMITS.basiischium[0] + CRAB_HINGE_LIMITS.basiischium[1]) * 0.5,
    operationalLimitsRad: [...CRAB_IK_OPERATIONAL_LIMITS.basiischium],
    preferredOperatingPostureRad: null,
    rigConstructionAngleRef: {
      source: 'CRAB_REST_ANGLES',
      valueRad: CRAB_REST_ANGLES.coxa,
      note: 'Shared proximal elevation angle used for coxa/basiischium mesh construction.',
    },
    muscleActuationStatus: 'evidenced_active',
    gaitRole: 'mixed_context_dependent',
    sourceLocator: VIDAL_GADEA_TABLE3,
  },
  BM: {
    joint: 'BM',
    plane: 'horizontal',
    measuredTotalRomRad: 26 * DEG_TO_RAD,
    measuredUncertaintyRad: 6 * DEG_TO_RAD,
    endpointAllocationStatus: 'heuristic_provisional',
    authoredSignedLimitsRad: [...CRAB_HINGE_LIMITS.merus],
    intervalMidpointRelativeToBindRad: (CRAB_HINGE_LIMITS.merus[0] + CRAB_HINGE_LIMITS.merus[1]) * 0.5,
    operationalLimitsRad: [...CRAB_IK_OPERATIONAL_LIMITS.merus],
    preferredOperatingPostureRad: null,
    rigConstructionAngleRef: {
      source: 'CRAB_REST_ANGLES',
      valueRad: CRAB_REST_ANGLES.merus,
      note: 'Rig-construction merus angle; cyclic BM actuation remains unresolved in literature.',
    },
    muscleActuationStatus: 'unresolved',
    gaitRole: 'posture_orientation_hypothesis',
    sourceLocator: VIDAL_GADEA_TABLE3,
  },
  MC: {
    joint: 'MC',
    plane: 'vertical',
    measuredTotalRomRad: 123 * DEG_TO_RAD,
    measuredUncertaintyRad: 22 * DEG_TO_RAD,
    endpointAllocationStatus: 'heuristic_provisional',
    authoredSignedLimitsRad: [...CRAB_HINGE_LIMITS.carpus],
    intervalMidpointRelativeToBindRad: (CRAB_HINGE_LIMITS.carpus[0] + CRAB_HINGE_LIMITS.carpus[1]) * 0.5,
    operationalLimitsRad: [...CRAB_IK_OPERATIONAL_LIMITS.carpus],
    preferredOperatingPostureRad: null,
    rigConstructionAngleRef: {
      source: 'CRAB_REST_ANGLES',
      valueRad: CRAB_REST_ANGLES.carpus,
      note: 'Rig-construction carpus slope angle.',
    },
    muscleActuationStatus: 'evidenced_active',
    gaitRole: 'mixed_context_dependent',
    sourceLocator: VIDAL_GADEA_TABLE3,
  },
  CP: {
    joint: 'CP',
    plane: 'horizontal',
    measuredTotalRomRad: 79 * DEG_TO_RAD,
    measuredUncertaintyRad: 11 * DEG_TO_RAD,
    endpointAllocationStatus: 'heuristic_provisional',
    authoredSignedLimitsRad: [...CRAB_HINGE_LIMITS.propodus],
    intervalMidpointRelativeToBindRad: (CRAB_HINGE_LIMITS.propodus[0] + CRAB_HINGE_LIMITS.propodus[1]) * 0.5,
    operationalLimitsRad: [...CRAB_IK_OPERATIONAL_LIMITS.propodus],
    preferredOperatingPostureRad: null,
    rigConstructionAngleRef: {
      source: 'CRAB_REST_ANGLES',
      valueRad: CRAB_REST_ANGLES.carpus,
      note: 'Shared distal slope used to position propodus at rig construction.',
    },
    muscleActuationStatus: 'evidenced_active',
    gaitRole: 'mixed_context_dependent',
    sourceLocator: VIDAL_GADEA_TABLE3,
  },
  PD: {
    joint: 'PD',
    plane: 'vertical',
    measuredTotalRomRad: 151 * DEG_TO_RAD,
    measuredUncertaintyRad: 11 * DEG_TO_RAD,
    endpointAllocationStatus: 'heuristic_provisional',
    authoredSignedLimitsRad: [...CRAB_HINGE_LIMITS.dactylus],
    intervalMidpointRelativeToBindRad: (CRAB_HINGE_LIMITS.dactylus[0] + CRAB_HINGE_LIMITS.dactylus[1]) * 0.5,
    operationalLimitsRad: [...CRAB_IK_OPERATIONAL_LIMITS.dactylus],
    preferredOperatingPostureRad: null,
    rigConstructionAngleRef: {
      source: 'CRAB_REST_ANGLES',
      valueRad: CRAB_REST_ANGLES.dactylus,
      note: 'Rig-construction dactylus angle.',
    },
    muscleActuationStatus: 'evidenced_active',
    gaitRole: 'mixed_context_dependent',
    sourceLocator: VIDAL_GADEA_TABLE3,
  },
} as const;

export interface CalibrationAuditSummary {
  readonly allHingeWidthsMatchTable3: boolean;
  readonly allOperationalWithinAnatomical: boolean;
  readonly preferredPosturesKeptNull: boolean;
  readonly bmActuationUnresolved: boolean;
  readonly solverWrappedIntervalChecks: number;
  readonly solverWrappedIntervalFailures: number;
}

export function auditCrabJointCalibration(rig?: CrabArticulationRig): CalibrationAuditSummary {
  const hinges: CanonicalBrachyuranArticulationId[] = ['CB', 'BM', 'MC', 'CP', 'PD'];
  let allHingeWidthsMatchTable3 = true;
  let allOperationalWithinAnatomical = true;
  let preferredPosturesKeptNull = true;

  for (const joint of Object.keys(CRAB_JOINT_CALIBRATION) as CanonicalBrachyuranArticulationId[]) {
    const rec = CRAB_JOINT_CALIBRATION[joint];
    if (rec.preferredOperatingPostureRad !== null) preferredPosturesKeptNull = false;
    if (
      rec.operationalLimitsRad[0] < rec.authoredSignedLimitsRad[0] - 1e-9 ||
      rec.operationalLimitsRad[1] > rec.authoredSignedLimitsRad[1] + 1e-9
    ) {
      allOperationalWithinAnatomical = false;
    }
    if (hinges.includes(joint)) {
      const width = rec.authoredSignedLimitsRad[1] - rec.authoredSignedLimitsRad[0];
      if (Math.abs(width - rec.measuredTotalRomRad) > 1e-9) {
        allHingeWidthsMatchTable3 = false;
      }
    }
  }

  let solverWrappedIntervalChecks = 0;
  let solverWrappedIntervalFailures = 0;
  if (rig) {
    const solverAny = rig.solver as unknown as {
      chains?: Array<{
        constraints: Array<{ _limits?: [number, number] | null } | null>;
      }>;
    };
    const expectedHingeOrder: CanonicalBrachyuranArticulationId[] = ['PD', 'CP', 'MC', 'BM', 'CB'];
    for (const chain of solverAny.chains ?? []) {
      for (let i = 0; i < expectedHingeOrder.length; i++) {
        const constraint = chain.constraints[i + 1];
        if (!constraint?._limits) continue;
        solverWrappedIntervalChecks++;
        const [minW, maxW] = constraint._limits;
        const expected = CRAB_JOINT_CALIBRATION[expectedHingeOrder[i]!];
        const expectedWidth = expected.operationalLimitsRad[1] - expected.operationalLimitsRad[0];
        const actualWidth = intervalWidthModTwoPi(minW, maxW);
        if (
          minW < -1e-9 ||
          minW >= TWO_PI + 1e-9 ||
          maxW < -1e-9 ||
          maxW >= TWO_PI + 1e-9 ||
          Math.abs(actualWidth - expectedWidth) > 1e-6
        ) {
          solverWrappedIntervalFailures++;
        }
      }
    }
  }

  return {
    allHingeWidthsMatchTable3,
    allOperationalWithinAnatomical,
    preferredPosturesKeptNull,
    bmActuationUnresolved:
      CRAB_JOINT_CALIBRATION.BM.muscleActuationStatus === 'unresolved' &&
      CRAB_JOINT_CALIBRATION.BM.gaitRole === 'posture_orientation_hypothesis',
    solverWrappedIntervalChecks,
    solverWrappedIntervalFailures,
  };
}
