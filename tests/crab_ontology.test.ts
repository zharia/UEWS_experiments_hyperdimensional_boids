import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import {
  CANONICAL_BRACHYURAN_ARTICULATION_ORDER,
  CANONICAL_BRACHYURAN_ARTICULATION_PLANES,
  CANONICAL_BRACHYURAN_PODOMERE_ORDER,
  validateBrachyuranWalkingLegOntology,
  validateSkeletalAnatomy,
  type SkeletalAnatomyDefinition,
} from '../src/articulation/Anatomy';
import {
  CRAB_PODOMERE_LENGTHS,
  CRAB_TOTAL_LEG_LENGTH,
  CRAB_WALKING_LEG_ANATOMY,
  getCrabPodomereLength,
} from '../src/articulation/CrabLegArticulation';
import { CRAB_CHELIPED_ANATOMY } from '../src/articulation/CrabChelipedArticulation';
import { SHRIMP_PEREIOPOD_ANATOMY } from '../src/articulation/ShrimpArticulation';
import { BoidSimulation4D } from '../src/simulation/boids4D';
import { MicroFaunaSimulation } from '../src/simulation/microFauna';
import { MicroFaunaRenderer } from '../src/rendering/microFaunaRender';
import type { ProceduralFloraSimulation } from '../src/simulation/flora';

type MutableWalkingLegAnatomy = Omit<SkeletalAnatomyDefinition, 'podomeres' | 'articulations'> & {
  podomeres: Array<NonNullable<SkeletalAnatomyDefinition['podomeres']>[number]>;
  articulations: Array<NonNullable<SkeletalAnatomyDefinition['articulations']>[number]>;
};

function cloneWalkingLegAnatomy(): MutableWalkingLegAnatomy {
  return JSON.parse(JSON.stringify(CRAB_WALKING_LEG_ANATOMY)) as MutableWalkingLegAnatomy;
}

describe('CRAB-1.1 — Podomere and joint ontology', () => {
  it('validates the canonical six-podomere, six-articulation brachyuran walking leg ontology', () => {
    expect(validateSkeletalAnatomy(CRAB_WALKING_LEG_ANATOMY)).toEqual([]);
    expect(validateBrachyuranWalkingLegOntology(CRAB_WALKING_LEG_ANATOMY)).toEqual([]);
    expect(CRAB_WALKING_LEG_ANATOMY.appendageClass).toBe('walking_pereopod');

    const podomeres = CRAB_WALKING_LEG_ANATOMY.podomeres!;
    const articulations = CRAB_WALKING_LEG_ANATOMY.articulations!;
    expect(podomeres.map((p) => p.id)).toEqual(CANONICAL_BRACHYURAN_PODOMERE_ORDER);
    expect(articulations.map((a) => a.id)).toEqual(CANONICAL_BRACHYURAN_ARTICULATION_ORDER);
    expect(new Set(podomeres.map((p) => p.id)).size).toBe(6);
    expect(new Set(articulations.map((a) => a.id)).size).toBe(6);

    for (const art of articulations) {
      expect(art.plane).toBe(
        CANONICAL_BRACHYURAN_ARTICULATION_PLANES[
          art.id as keyof typeof CANONICAL_BRACHYURAN_ARTICULATION_PLANES
        ],
      );
      expect(art.localFrame).toBeDefined();
      expect(art.measuredRom).toBeDefined();
      expect(art.muscleActuation).toBeDefined();
      expect(art.gaitRole).toBeDefined();
      expect(art.solverParticipation).toBeDefined();
    }

    // Canonical helper agrees with podomeres[] and joints[] offset-by-one layout.
    let sum = 0;
    for (let i = 0; i < podomeres.length; i++) {
      const pod = podomeres[i]!;
      const len = getCrabPodomereLength(pod.id as keyof typeof CRAB_PODOMERE_LENGTHS);
      expect(pod.segmentLength).toBe(len);
      expect(CRAB_WALKING_LEG_ANATOMY.joints[i + 1]!.segmentLength).toBe(len);
      sum += len;
    }
    expect(sum).toBeCloseTo(CRAB_TOTAL_LEG_LENGTH, 12);
  });

  it('keeps anatomical presence, muscle actuation, gait role, and solver participation strictly separated', () => {
    const byId = new Map(
      CRAB_WALKING_LEG_ANATOMY.articulations!.map((art) => [art.id, art]),
    );

    // BM is anatomically present and participates in engineering IK, yet its
    // cyclic muscle actuation remains explicitly unresolved.
    const bm = byId.get('BM')!;
    expect(bm.measuredRom?.totalRomRad).toBeCloseTo(26 * Math.PI / 180, 10);
    expect(bm.measuredRom?.uncertaintyRad).toBeCloseTo(6 * Math.PI / 180, 10);
    expect(bm.measuredRom?.endpointAllocationStatus).toBe('heuristic_provisional');
    expect(bm.muscleActuation?.status).toBe('unresolved');
    expect(bm.gaitRole?.role).toBe('posture_orientation_hypothesis');
    expect(bm.solverParticipation?.participatingInProductionIK).toBe(true);
    expect(bm.solverParticipation?.operationalLimitsRad).toEqual([-0.20, 0.20]);

    // The remaining five articulations carry separate Dewell & Belanger (2008)
    // actuation records and Vidal-Gadea et al. (2008) Table 3 SDs.
    const expectedSdDeg: Record<string, number> = {
      TC: 24,
      CB: 15,
      BM: 6,
      MC: 22,
      CP: 11,
      PD: 11,
    };
    for (const [id, sdDeg] of Object.entries(expectedSdDeg)) {
      const art = byId.get(id)!;
      expect(art.measuredRom?.uncertaintyRad).toBeCloseTo(sdDeg * Math.PI / 180, 10);
      if (id !== 'BM') {
        expect(art.muscleActuation?.status).toBe('evidenced_active');
        expect(art.gaitRole?.role).toBe('mixed_context_dependent');
      }
    }
  });

  it('rejects missing, duplicated, and misordered podomere and articulation frames', () => {
    // Missing podomere
    const missingPod = cloneWalkingLegAnatomy();
    missingPod.podomeres = missingPod.podomeres.slice(0, 5);
    expect(
      validateBrachyuranWalkingLegOntology(missingPod).some((e) => e.includes('Expected 6 canonical podomeres')),
    ).toBe(true);

    // Duplicated podomere
    const dupPod = cloneWalkingLegAnatomy();
    const dupPods = dupPod.podomeres.slice();
    dupPods[2] = { ...dupPods[1]! };
    dupPod.podomeres = dupPods;
    expect(
      validateBrachyuranWalkingLegOntology(dupPod).some((e) => e.includes('Duplicate podomere id')),
    ).toBe(true);

    // Misordered podomeres
    const swapPod = cloneWalkingLegAnatomy();
    const swappedPods = swapPod.podomeres.slice();
    [swappedPods[1], swappedPods[2]] = [swappedPods[2]!, swappedPods[1]!];
    swapPod.podomeres = swappedPods;
    expect(
      validateBrachyuranWalkingLegOntology(swapPod).some((e) => e.includes('Misordered or unexpected podomere')),
    ).toBe(true);

    // Missing articulation
    const missingArt = cloneWalkingLegAnatomy();
    missingArt.articulations = missingArt.articulations.slice(0, 5);
    expect(
      validateBrachyuranWalkingLegOntology(missingArt).some((e) => e.includes('Expected 6 canonical articulations')),
    ).toBe(true);

    // Duplicated articulation
    const dupArt = cloneWalkingLegAnatomy();
    const dupArts = dupArt.articulations.slice();
    dupArts[3] = { ...dupArts[2]! };
    dupArt.articulations = dupArts;
    expect(
      validateBrachyuranWalkingLegOntology(dupArt).some((e) => e.includes('Duplicate articulation id')),
    ).toBe(true);

    // Misordered articulations
    const swapArt = cloneWalkingLegAnatomy();
    const swappedArts = swapArt.articulations.slice();
    [swappedArts[2], swappedArts[3]] = [swappedArts[3]!, swappedArts[2]!];
    swapArt.articulations = swappedArts;
    expect(
      validateBrachyuranWalkingLegOntology(swapArt).some((e) => e.includes('Misordered or unexpected articulation')),
    ).toBe(true);

    // Wrong plane label on canonical articulation
    const wrongPlane = cloneWalkingLegAnatomy();
    const wrongPlaneArts = wrongPlane.articulations.slice();
    wrongPlaneArts[2] = { ...wrongPlaneArts[2]!, plane: 'vertical' };
    wrongPlane.articulations = wrongPlaneArts;
    expect(
      validateBrachyuranWalkingLegOntology(wrongPlane).some((e) => e.includes("must lie in 'horizontal' plane")),
    ).toBe(true);
  });

  it('rejects non-unit axes, cross-plane non-orthogonality, length mismatches, invalid ROM/uncertainty, and missing evidence records', () => {
    // Non-unit axis
    const nonUnit = cloneWalkingLegAnatomy();
    const nonUnitArts = nonUnit.articulations.slice();
    nonUnitArts[1] = { ...nonUnitArts[1]!, axis: [-2, 0, 0] };
    nonUnit.articulations = nonUnitArts;
    expect(
      validateSkeletalAnatomy(nonUnit).some((e) => e.includes('must be a finite unit vector')),
    ).toBe(true);

    // Non-orthogonal horizontal vs vertical axes
    const tilted = cloneWalkingLegAnatomy();
    const tiltedArts = tilted.articulations.slice();
    const inv = 1 / Math.SQRT2;
    tiltedArts[2] = { ...tiltedArts[2]!, axis: [inv, inv, 0] };
    tilted.articulations = tiltedArts;
    expect(
      validateSkeletalAnatomy(tilted).some((e) => e.includes('not orthogonal')),
    ).toBe(true);

    // Podomere length mismatch against offset-by-one joints[] hierarchy
    const lengthMismatch = cloneWalkingLegAnatomy();
    const mismatchPods = lengthMismatch.podomeres.slice();
    mismatchPods[2] = { ...mismatchPods[2]!, segmentLength: 0.45 };
    lengthMismatch.podomeres = mismatchPods;
    expect(
      validateSkeletalAnatomy(lengthMismatch).some((e) => e.includes('does not match child joint')),
    ).toBe(true);

    // Negative ROM uncertainty
    const badUncertainty = cloneWalkingLegAnatomy();
    const badArts = badUncertainty.articulations.slice();
    badArts[0] = {
      ...badArts[0]!,
      measuredRom: { ...badArts[0]!.measuredRom!, uncertaintyRad: -0.1 },
    };
    badUncertainty.articulations = badArts;
    expect(
      validateSkeletalAnatomy(badUncertainty).some((e) => e.includes('uncertaintyRad')),
    ).toBe(true);

    // Missing required evidence records under strict brachyuran ontology
    const stripped = cloneWalkingLegAnatomy();
    const strippedArts = stripped.articulations.slice();
    const { muscleActuation: _m, gaitRole: _g, solverParticipation: _s, ...rest } = strippedArts[2]!;
    strippedArts[2] = rest;
    stripped.articulations = strippedArts;
    const strippedErrors = validateBrachyuranWalkingLegOntology(stripped);
    expect(strippedErrors.some((e) => e.includes('muscleActuation'))).toBe(true);
    expect(strippedErrors.some((e) => e.includes('gaitRole'))).toBe(true);
    expect(strippedErrors.some((e) => e.includes('solverParticipation'))).toBe(true);

    // Non-orthogonal localFrame
    const badFrame = cloneWalkingLegAnatomy();
    const badFramePods = badFrame.podomeres.slice();
    badFramePods[0] = {
      ...badFramePods[0]!,
      localFrame: {
        frameId: 'bad',
        handedness: 'right_handed',
        longitudinalAxis: [0, 0, 1],
        normalAxis: [0, 0, 1],
      },
    };
    badFrame.podomeres = badFramePods;
    expect(
      validateSkeletalAnatomy(badFrame).some((e) => e.includes('longitudinalAxis and normalAxis must be orthogonal')),
    ).toBe(true);
  });

  it('keeps chelipeds strictly distinct from walking pereopods in schema and runtime skeletons', () => {
    expect(CRAB_CHELIPED_ANATOMY.appendageClass).toBe('cheliped');
    expect(validateSkeletalAnatomy(CRAB_CHELIPED_ANATOMY)).toEqual([]);
    expect(validateBrachyuranWalkingLegOntology(CRAB_CHELIPED_ANATOMY).length).toBeGreaterThan(0);

    expect(SHRIMP_PEREIOPOD_ANATOMY.appendageClass).toBe('walking_pereopod');
    expect(validateSkeletalAnatomy(SHRIMP_PEREIOPOD_ANATOMY)).toEqual([]);

    const boid = new BoidSimulation4D(41027);
    const flora = { width: 512, height: 256, cleanRadius: () => undefined } as unknown as ProceduralFloraSimulation;
    const sim = new MicroFaunaSimulation(boid, flora);
    sim.setPopulationCounts({ crabs: 2, snails: 0, shrimp: 0, medusae: 0 });
    const renderer = new MicroFaunaRenderer(new THREE.Scene(), sim);
    try {
      renderer.update(1 / 60);
      const nodes = (renderer as unknown as {
        nodes: Map<string, {
          crabArticulation?: {
            skeleton: THREE.Skeleton;
            legs: Array<{
              coxaGroup: THREE.Bone;
              basiischiumBone: THREE.Bone;
              merusBone: THREE.Bone;
              carpusBone: THREE.Bone;
              propodusBone: THREE.Bone;
              ankleGroup: THREE.Bone;
              footTipGroup: THREE.Bone;
            }>;
          };
          crabChelipedRigs?: Array<{ skeleton: THREE.Skeleton }>;
        }>;
      }).nodes;

      const shore = sim.entities.find((e) => e.species === 'shore_crab')!;
      const shoreNode = nodes.get(shore.id)!;
      const walkRig = shoreNode.crabArticulation!;
      const chelipeds = shoreNode.crabChelipedRigs!;

      // Walking pereopod rig: 8 legs × 7 bones (6 podomeres + foot-tip) = 56 bones.
      expect(walkRig.legs).toHaveLength(8);
      expect(walkRig.skeleton.bones).toHaveLength(56);
      const walkBoneSet = new Set(walkRig.skeleton.bones);

      // Cheliped rigs: 2 distinct 3-bone skeletons disjoint from walking legs.
      expect(chelipeds).toHaveLength(2);
      for (const claw of chelipeds) {
        expect(claw.skeleton.bones).toHaveLength(3);
        for (const bone of claw.skeleton.bones) {
          expect(walkBoneSet.has(bone)).toBe(false);
          expect(bone.name).toContain('cheliped');
        }
      }

      // Every walking leg exposes all 6 canonical podomeres in parent-child order
      // with rest local offsets matching CRAB_PODOMERE_LENGTHS.
      for (const leg of walkRig.legs) {
        expect(leg.basiischiumBone.parent).toBe(leg.coxaGroup);
        expect(leg.merusBone.parent).toBe(leg.basiischiumBone);
        expect(leg.carpusBone.parent).toBe(leg.merusBone);
        expect(leg.propodusBone.parent).toBe(leg.carpusBone);
        expect(leg.ankleGroup.parent).toBe(leg.propodusBone);
        expect(leg.footTipGroup.parent).toBe(leg.ankleGroup);

        expect(leg.basiischiumBone.position.length()).toBeCloseTo(CRAB_PODOMERE_LENGTHS.coxa, 10);
        expect(leg.merusBone.position.length()).toBeCloseTo(CRAB_PODOMERE_LENGTHS.basiischium, 10);
        expect(leg.carpusBone.position.length()).toBeCloseTo(CRAB_PODOMERE_LENGTHS.merus, 10);
        expect(leg.propodusBone.position.length()).toBeCloseTo(CRAB_PODOMERE_LENGTHS.carpus, 10);
        expect(leg.ankleGroup.position.length()).toBeCloseTo(CRAB_PODOMERE_LENGTHS.propodus, 10);
        expect(leg.footTipGroup.position.length()).toBeCloseTo(CRAB_PODOMERE_LENGTHS.dactylus, 10);
      }
    } finally {
      renderer.destroy();
    }
  });
});
