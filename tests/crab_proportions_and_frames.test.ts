import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { BoidSimulation4D } from '../src/simulation/boids4D';
import type { ProceduralFloraSimulation } from '../src/simulation/flora';
import { MicroFaunaSimulation } from '../src/simulation/microFauna';
import {
  CARCINUS_L5_THORAX_NORMALISED_PROPORTIONS,
  CRAB_LEG_LENGTH_SCALE,
  CRAB_LEG_PROPORTION_PROFILES,
  CRAB_PODOMERE_LENGTHS,
  CRAB_TOTAL_LEG_LENGTH,
  CrabArticulationRig,
  auditCrabJointFrames,
  createCrabJointFrameDebugOverlay,
  getScaledPodomereLength,
  reflectSagittalPosition,
  reflectSagittalQuaternion,
  validateProportionProfile,
} from '../src/articulation';

function makeTestRig(isHermit = false) {
  const boidSim = new BoidSimulation4D(4, 1);
  const flora = { width: 512, height: 256, cleanRadius: () => undefined } as unknown as ProceduralFloraSimulation;
  const sim = new MicroFaunaSimulation(boidSim, flora);
  const entity = sim.entities.find((e) =>
    isHermit ? e.species === 'hermit_crab' : e.species === 'shore_crab'
  )!;
  const root = new THREE.Group();
  const geom = new THREE.BoxGeometry(0.05, 0.05, 0.05);
  const mat = new THREE.MeshBasicMaterial();
  const rig = new CrabArticulationRig(
    root,
    sim,
    entity,
    { coxa: geom, merus: geom, carpus: geom, dactylus: geom },
    { coxa: mat, merus: mat, dactylus: mat },
    { isHermit }
  );
  return {
    root,
    rig,
    dispose: () => {
      rig.dispose();
      geom.dispose();
      mat.dispose();
    },
  };
}

describe('CRAB-1.2 — Species- and leg-specific proportions', () => {
  it('validates shore-crab and hermit-crab proportion profiles with strict species boundaries', () => {
    expect(validateProportionProfile(CRAB_LEG_PROPORTION_PROFILES.shore_crab)).toEqual([]);
    expect(validateProportionProfile(CRAB_LEG_PROPORTION_PROFILES.hermit_crab)).toEqual([]);

    expect(CRAB_LEG_PROPORTION_PROFILES.shore_crab.brachyuranValidationApplicable).toBe(true);
    expect(CRAB_LEG_PROPORTION_PROFILES.shore_crab.walkingLegPairCount).toBe(4);
    expect(CRAB_LEG_PROPORTION_PROFILES.shore_crab.legPairs[3]!.locomotorRole).toBe(
      'walking_and_swimming_specialised'
    );

    expect(CRAB_LEG_PROPORTION_PROFILES.hermit_crab.brachyuranValidationApplicable).toBe(false);
    expect(CRAB_LEG_PROPORTION_PROFILES.hermit_crab.walkingLegPairCount).toBe(3);
    for (const rec of Object.values(CRAB_LEG_PROPORTION_PROFILES.hermit_crab.podomeres)) {
      expect(rec.measuredSourceValue).toBeNull();
    }
  });

  it('retains exact Vidal-Gadea et al. (2008) L5 thorax-normalised measurements and presentation scaling', () => {
    expect(CARCINUS_L5_THORAX_NORMALISED_PROPORTIONS.coxa).toBeNull();
    expect(CARCINUS_L5_THORAX_NORMALISED_PROPORTIONS.basiischium).toBeNull();
    expect(CARCINUS_L5_THORAX_NORMALISED_PROPORTIONS.dactylus).toBeNull();
    expect(CARCINUS_L5_THORAX_NORMALISED_PROPORTIONS.merus?.mean).toBe(0.34);
    expect(CARCINUS_L5_THORAX_NORMALISED_PROPORTIONS.merus?.sd).toBe(0.03);
    expect(CARCINUS_L5_THORAX_NORMALISED_PROPORTIONS.carpus?.mean).toBe(0.09);
    expect(CARCINUS_L5_THORAX_NORMALISED_PROPORTIONS.propodus?.mean).toBe(0.23);

    expect(CRAB_PODOMERE_LENGTHS.merus).toBe(0.32);
    expect(CRAB_LEG_PROPORTION_PROFILES.shore_crab.podomeres.merus.status).toBe(
      'comparative_trimmed_approximation'
    );
    expect(CRAB_LEG_PROPORTION_PROFILES.shore_crab.presentationScale).toBe(CRAB_LEG_LENGTH_SCALE);
    expect(CRAB_LEG_PROPORTION_PROFILES.shore_crab.scaledTotalLength).toBeCloseTo(
      CRAB_TOTAL_LEG_LENGTH * CRAB_LEG_LENGTH_SCALE,
      9
    );
    expect(getScaledPodomereLength('merus', 'shore_crab')).toBeCloseTo(
      CRAB_PODOMERE_LENGTHS.merus * CRAB_LEG_LENGTH_SCALE,
      9
    );
  });

  it('rejects non-brachyuran profiles that attach brachyuran measured source values', () => {
    const invalid = {
      ...CRAB_LEG_PROPORTION_PROFILES.hermit_crab,
      podomeres: {
        ...CRAB_LEG_PROPORTION_PROFILES.hermit_crab.podomeres,
        carpus: {
          ...CRAB_LEG_PROPORTION_PROFILES.hermit_crab.podomeres.carpus,
          measuredSourceValue: CARCINUS_L5_THORAX_NORMALISED_PROPORTIONS.carpus,
          status: 'direct_measurement' as const,
        },
      },
    };
    expect(validateProportionProfile(invalid).length).toBeGreaterThan(0);
  });
});

describe('CRAB-1.3 — Three-dimensional joint-frame audit & debug overlay', () => {
  it('verifies right-handed frames, orthogonality, segment lengths, sagittal mirroring, and outward/upward proximal silhouette', () => {
    const { root, rig, dispose } = makeTestRig(false);
    try {
      const report = auditCrabJointFrames(root, rig);
      expect(report.allLocalFramesRightHanded).toBe(true);
      expect(report.allAxesUnitAndOrthogonal).toBe(true);
      expect(report.maxSegmentLengthError).toBeLessThan(1e-6);
      expect(report.mirrorPairs).toHaveLength(4);
      expect(report.maxMirrorPositionError).toBeLessThan(1e-6);
      expect(report.maxMirrorOrientationErrorRad).toBeLessThan(1e-6);
      expect(report.allProximalRestPosesValid).toBe(true);

      // Verify reflection helpers are involutions.
      const v = new THREE.Vector3(0.4, 0.2, -0.3);
      expect(reflectSagittalPosition(reflectSagittalPosition(v)).distanceTo(v)).toBeLessThan(1e-9);
      const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.3, -0.5, 0.2));
      const qq = reflectSagittalQuaternion(reflectSagittalQuaternion(q));
      expect(Math.abs(qq.dot(q))).toBeCloseTo(1, 9);
    } finally {
      dispose();
    }
  });

  it('builds an optional presentation-only debug overlay without mutating rig bones', () => {
    const { root, rig, dispose } = makeTestRig(false);
    try {
      const before = rig.legs.map((l) => l.footTipGroup.getWorldPosition(new THREE.Vector3()));
      const overlay = createCrabJointFrameDebugOverlay(rig, { includeRomArcs: true });
      overlay.update();
      expect(overlay.group.children.length).toBeGreaterThan(0);
      const after = rig.legs.map((l) => l.footTipGroup.getWorldPosition(new THREE.Vector3()));
      for (let i = 0; i < before.length; i++) {
        expect(after[i]!.distanceTo(before[i]!)).toBeLessThan(1e-9);
      }
      overlay.dispose();
    } finally {
      dispose();
    }
  });
});
