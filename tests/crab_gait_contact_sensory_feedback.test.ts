import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { BoidSimulation4D } from '../src/simulation/boids4D';
import type { ProceduralFloraSimulation } from '../src/simulation/flora';
import { MicroFaunaSimulation } from '../src/simulation/microFauna';
import {
  CRAB_GAIT_CONFIG,
  CRAB_GAIT_TIMING_PROVENANCE,
  computeLocalLateralVelocity,
  getCrabGaitDistanceCoefficient,
  getCrabLegSwingFraction,
  resolveCrabLegLocomotorRole,
} from '../src/simulation/crabGait';
import {
  CrabArticulationRig,
  CrabSensoryProxyModel,
  measureCrabLegContactMetrics,
  snapshotCrabTipPositions,
} from '../src/articulation';
import { CrabInterLegPhaseFeedbackController } from '../src/simulation/crabPhaseFeedback';
import type { CrabLegContactSample } from '../src/articulation/CrabContactMetrics';

describe('CRAB-3.2 & CRAB-3.3 — Leading/trailing roles and distance-coupled timing', () => {
  it('assigns leading/trailing roles from heading-relative velocity with smooth reversal transitions', () => {
    const rightMovingRight = resolveCrabLegLocomotorRole(1, 0.35);
    const leftMovingRight = resolveCrabLegLocomotorRole(-1, 0.35);
    expect(rightMovingRight.role).toBe('leading');
    expect(leftMovingRight.role).toBe('trailing');
    expect(rightMovingRight.strideMultiplier).toBeGreaterThan(leftMovingRight.strideMultiplier);
    expect(rightMovingRight.dactylRoleHint).toBe('pull_support');
    expect(leftMovingRight.dactylRoleHint).toBe('strut_thrust');

    // Reversal flips roles symmetrically and passes continuously through neutral at 0.
    const stationary = resolveCrabLegLocomotorRole(1, 0);
    expect(stationary.role).toBe('neutral');
    expect(stationary.roleBlend).toBe(0);
    expect(stationary.strideMultiplier).toBe(1);

    const rightMovingLeft = resolveCrabLegLocomotorRole(1, -0.35);
    expect(rightMovingLeft.role).toBe('trailing');
    expect(computeLocalLateralVelocity(0, -1, Math.PI * 0.5)).toBeCloseTo(1, 6);
    expect(computeLocalLateralVelocity(1, 0, 0)).toBeCloseTo(1, 6);
  });

  it('preserves distance-coupled non-slip identity across speeds and records provenance', () => {
    const cfg = CRAB_GAIT_CONFIG.shore_crab;
    const coeff = getCrabGaitDistanceCoefficient(cfg);
    for (const strideScale of [0.94, 1.0, 1.06]) {
      const swing = getCrabLegSwingFraction(cfg.swingFraction, strideScale);
      expect(swing).toBeGreaterThanOrEqual(0.40);
      expect(swing).toBeLessThanOrEqual(0.44);
    }
    const distancePerCycle = (Math.PI * 2) / coeff;
    expect(distancePerCycle * (1 - cfg.swingFraction)).toBeCloseTo(cfg.strideLength, 9);
    expect(CRAB_GAIT_TIMING_PROVENANCE.distanceCouplingLaw.evidenceClass).toBe(
      'mechanical_consequence'
    );
    expect(CRAB_GAIT_TIMING_PROVENANCE.shoreCrabDutyFactor.evidenceClass).toBe(
      'project_heuristic'
    );
  });
});

describe('CRAB-4.1 — World-space dactyl contact metrics', () => {
  it('measures actual world-space footTipGroup geometry, penetration, slip, and anchor error', () => {
    const boidSim = new BoidSimulation4D(4, 1);
    const flora = { width: 512, height: 256, cleanRadius: () => undefined } as unknown as ProceduralFloraSimulation;
    const sim = new MicroFaunaSimulation(boidSim, flora);
    const entity = sim.entities.find((e) => e.species === 'shore_crab')!;
    const root = new THREE.Group();
    const geom = new THREE.BoxGeometry(0.05, 0.05, 0.05);
    const mat = new THREE.MeshBasicMaterial();
    const rig = new CrabArticulationRig(
      root,
      sim,
      entity,
      { coxa: geom, merus: geom, carpus: geom, dactylus: geom },
      { coxa: mat, merus: mat, dactylus: mat },
      { isHermit: false }
    );
    try {
      rig.update(entity, 1 / 60);
      const prev = snapshotCrabTipPositions(rig.legs);
      const summary = measureCrabLegContactMetrics(
        rig.legs,
        (_x, _z, refY) => refY + 0.02, // Deliberate 0.02 penetration probe
        { previousTipPositions: prev }
      );
      expect(summary.isForceResolved).toBe(false);
      expect(summary.samples).toHaveLength(8);
      expect(summary.maxPenetrationDepth).toBeCloseTo(0.02, 5);
      expect(summary.maxTangentialSlip).toBeLessThan(1e-9);
    } finally {
      rig.dispose();
      geom.dispose();
      mat.dispose();
    }
  });
});

describe('CRAB-4.2 & CRAB-4.3 — Sensory load proxy and bounded inter-leg phase feedback', () => {
  function syntheticSamples(overrides: Partial<Record<string, Partial<CrabLegContactSample>>> = {}): CrabLegContactSample[] {
    const list: CrabLegContactSample[] = [];
    for (const side of [-1, 1] as const) {
      for (let pair = 0; pair < 4; pair++) {
        const chainName = `leg.${side}.${pair}`;
        const ov = overrides[chainName] ?? {};
        list.push({
          chainName,
          side,
          pairIndex: pair,
          inSwing: false,
          tipWorld: [0, 0, 0],
          targetWorld: [0, 0, 0],
          anchorWorld: [0, 0, 0],
          substrateY: 0,
          clearanceY: 0,
          penetrationDepth: 0,
          geometricContact: true,
          tipToTargetError: 0,
          tipToAnchorError: 0,
          tangentialSlip: 0,
          normalLoadProxy: 0.6,
          ...ov,
        });
      }
    }
    return list;
  }

  it('triggers swim-mode gate strictly on sustained brachyuran L5 (pairIndex === 3) contact loss', () => {
    const sensory = new CrabSensoryProxyModel();

    // Only front pair lost -> gate must stay false
    const frontLost = syntheticSamples({
      'leg.-1.0': { geometricContact: false, normalLoadProxy: 0 },
      'leg.1.0': { geometricContact: false, normalLoadProxy: 0 },
    });
    for (let i = 0; i < 8; i++) {
      expect(sensory.update(frontLost, true).lastPairSwimModeGateTriggered).toBe(false);
    }

    // Both L5 legs lost for >= 6 frames -> gate triggers for brachyuran, never for anomuran
    sensory.reset();
    const rearLost = syntheticSamples({
      'leg.-1.3': { geometricContact: false, normalLoadProxy: 0 },
      'leg.1.3': { geometricContact: false, normalLoadProxy: 0 },
    });
    for (let i = 0; i < 5; i++) {
      expect(sensory.update(rearLost, true).lastPairSwimModeGateTriggered).toBe(false);
    }
    expect(sensory.update(rearLost, true).lastPairSwimModeGateTriggered).toBe(true);
    expect(sensory.update(rearLost, false).lastPairSwimModeGateTriggered).toBe(false);
  });

  it('detects slip, obstacle contact, early touchdown, and recovers smoothly under single-leg perturbation', () => {
    const sensory = new CrabSensoryProxyModel();
    const feedback = new CrabInterLegPhaseFeedbackController();

    const perturbed = syntheticSamples({
      'leg.-1.1': { geometricContact: false, normalLoadProxy: 0 },
      'leg.1.0': { inSwing: true, penetrationDepth: 0.08, geometricContact: true },
      'leg.1.2': { tangentialSlip: 0.08, normalLoadProxy: 0.5 },
    });
    const snap = sensory.update(perturbed, true);
    expect(snap.legs.find((l) => l.chainName === 'leg.-1.1')!.state).toBe('contact_lost');
    expect(snap.legs.find((l) => l.chainName === 'leg.1.0')!.state).toBe('obstacle_contact');
    expect(snap.legs.find((l) => l.chainName === 'leg.1.2')!.state).toBe('slipping');

    // Apply perturbation, check bounded response and neighbour propagation
    for (let i = 0; i < 20; i++) {
      const s = sensory.update(
        syntheticSamples({ 'leg.-1.1': { geometricContact: false, normalLoadProxy: 0 } }),
        true
      );
      const res = feedback.update(s.legs, 1 / 60);
      expect(res.maxAbsOffsetCycles).toBeLessThanOrEqual(0.08 + 1e-9);
    }
    expect(feedback.getOffset('leg.-1.1')).toBeLessThan(0);
    expect(feedback.getOffset('leg.-1.0')).toBeLessThan(0); // ipsilateral inhibition
    expect(feedback.getOffset('leg.1.1')).toBeGreaterThan(0); // contralateral facilitation

    // Remove perturbation -> exponential recovery back to baseline (no permanent lock)
    const nominal = syntheticSamples();
    for (let i = 0; i < 300; i++) {
      const s = sensory.update(nominal, true);
      feedback.update(s.legs, 1 / 60);
    }
    expect(Math.abs(feedback.getOffset('leg.-1.1'))).toBeLessThan(1e-3);
  });
});
