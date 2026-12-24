/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { describe, it, expect } from 'vitest';
import { InterSpeciesAnticsEngine } from '../src/core/ecology/InterSpeciesAntics';
import type { Boid4D, MicroFaunaEntity } from '../src/types';

function makeBoid(overrides: Partial<Boid4D> = {}): Boid4D {
  return {
    id: 'boid_1',
    x: 0,
    y: 0,
    z: 0,
    w: 0,
    vx: 0.4,
    vy: 0,
    vz: 0,
    vw: 0,
    speciesIndex: 2,
    regime: 'meso_schooling',
    scale: 0.9,
    swimPhase: 0,
    speed: 0.4,
    temporalAlpha: 1,
    bioluminescence: 0.2,
    mass: 1,
    ...overrides,
  };
}

function makeMicro(overrides: Partial<MicroFaunaEntity> = {}): MicroFaunaEntity {
  return {
    id: 'mf_1',
    category: 'medusa',
    species: 'sea_nettle',
    name: 'Test Nettle',
    x: 0,
    y: 0,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    rotationY: 0,
    pitch: 0,
    roll: 0,
    targetX: 0,
    targetY: 0,
    targetZ: 0,
    state: 'relaxing',
    stateTimer: 1.0,
    energy: 100,
    sizeScale: 1.0,
    attachedSurface: 'free_water',
    animCycle: 0,
    secondaryCycle: 0,
    alertness: 0.1,
    jetWakeStrength: 0,
    pulseIntensity: 1.0,
    escapePulsesRemaining: 0,
    ...overrides,
  };
}

describe('InterSpeciesAnticsEngine', () => {
  it('freezes cleanly when dt <= 0', () => {
    const engine = new InterSpeciesAnticsEngine(101);
    const fish = makeBoid({ x: 0.2, y: -1.0, z: 0.1 });
    const jelly = makeMicro({ id: 'j1', x: 0, y: 0, z: 0 });
    const res = engine.step(0, [fish], [jelly]);
    expect(res.eventCount).toBe(0);
    expect(jelly.alertness).toBe(0.1);
    expect(fish.fearDrive).toBeUndefined();
  });

  it('triggers stinger dodge zap and jellyfish alert flash beneath tentacles', () => {
    const engine = new InterSpeciesAnticsEngine(202);
    const fish = makeBoid({ id: 'f_zap', x: 0.4, y: -1.1, z: 0.1, vx: 0.2, vy: 0, vz: 0 });
    const jelly = makeMicro({ id: 'j_nettle', species: 'sea_nettle', x: 0, y: 0, z: 0 });

    const res = engine.step(1 / 60, [fish], [jelly]);
    expect(res.stingZaps).toBe(1);
    expect(res.events.some((e) => e.kind === 'jelly_sting_zap')).toBe(true);
    expect(jelly.alertness).toBeGreaterThan(0.8);
    expect(fish.fearDrive).toBeGreaterThan(0.4);
    expect(fish.isBursting).toBe(true);
    expect(fish.vx).toBeGreaterThan(0.2); // pushed radially outward
  });

  it('allows tiny juvenile fish to slipstream peacefully beneath a calm jelly', () => {
    const engine = new InterSpeciesAnticsEngine(303);
    const tiny = makeBoid({
      id: 'f_tiny',
      scale: 0.55,
      x: 0.65,
      y: -1.0,
      z: 0.0,
      vx: 0,
      vy: 0,
      vz: 0,
    });
    const jelly = makeMicro({
      id: 'j_moon',
      species: 'moon_jelly',
      x: 0,
      y: 0,
      z: 0,
      vx: 0.8,
      vy: 0.2,
      vz: -0.3,
    });

    const res = engine.step(1 / 60, [tiny], [jelly]);
    expect(res.stingZaps).toBe(0);
    expect(res.commensalDrifts).toBe(1);
    expect(tiny.vx).toBeGreaterThan(0);
    expect(tiny.wakeDraftFactor).toBeGreaterThan(0.5);
  });

  it('boops jellyfish dome and triggers escape pulses plus contagious jelly pulse chain', () => {
    const engine = new InterSpeciesAnticsEngine(404);
    const ray = makeBoid({
      id: 'ray_1',
      regime: 'macro_pelagic',
      x: 0.35,
      y: 0.4,
      z: 0.1,
      vx: 1.8,
      vy: 0,
      vz: 0,
      speed: 1.8,
    });
    const jellyA = makeMicro({ id: 'jA', species: 'hydromedusa', x: 0, y: 0, z: 0, alertness: 0.1 });
    const jellyB = makeMicro({ id: 'jB', species: 'hydromedusa', x: -1.3, y: 0.1, z: 0, alertness: 0.1 });

    const res = engine.step(1 / 60, [ray], [jellyA, jellyB]);
    expect(res.jellyBoops).toBe(1);
    expect(jellyA.escapePulsesRemaining).toBeGreaterThanOrEqual(2);
    expect(jellyA.vx).toBeLessThan(0); // bumped away from ray on +X side

    // Next step: startled jellyA triggers contagious pulse wave in neighboring jellyB
    const res2 = engine.step(1 / 60, [ray], [jellyA, jellyB]);
    expect(res2.jellyChains).toBe(1);
    expect(jellyB.alertness).toBeGreaterThan(0.8);
    expect(jellyB.state).toBe('contracting');
  });

  it('scatters low-cruising fish from defensive crabs and tucks snails on gentle shell taps', () => {
    const engine = new InterSpeciesAnticsEngine(505);
    const fish = makeBoid({ id: 'f_low', x: 0.5, y: -5.5, z: 0.2, vx: 0, vy: 0, vz: 0, speed: 0.6 });
    const crab = makeMicro({
      id: 'crab_1',
      category: 'crab',
      species: 'shore_crab',
      state: 'defensive',
      x: 0,
      y: -6.0,
      z: 0,
    });
    const snail = makeMicro({
      id: 'snail_1',
      category: 'snail',
      species: 'nerite_snail',
      state: 'grazing',
      x: 5.0,
      y: -6.0,
      z: 0,
    });
    const curiousFish = makeBoid({
      id: 'f_curious',
      x: 5.2,
      y: -5.8,
      z: 0.1,
      speed: 0.5,
    });

    const res = engine.step(1 / 60, [fish, curiousFish], [crab, snail]);
    expect(res.crabBluffs).toBe(1);
    expect(fish.vy).toBeGreaterThan(0);
    expect(res.snailTaps).toBe(1);
    expect(snail.state).toBe('retracted');
    expect(snail.stateTimer).toBeGreaterThan(1.5);
  });

  it('parts meso fish and startles shrimp when a fast macro fish sweeps past', () => {
    const engine = new InterSpeciesAnticsEngine(606);
    const macro = makeBoid({
      id: 'titan',
      regime: 'macro_pelagic',
      x: 0,
      y: -2,
      z: 0,
      vx: 2.8,
      vy: 0,
      vz: 0,
      speed: 2.8,
    });
    const tetra = makeBoid({
      id: 'tetra',
      regime: 'meso_schooling',
      x: 0.5,
      y: -2,
      z: 0.6,
      vx: 0,
      vy: 0,
      vz: 0,
      speed: 0,
    });
    const shrimp = makeMicro({
      id: 'shrimp_1',
      category: 'shrimp',
      species: 'ghost_shrimp',
      state: 'foraging',
      x: 0.3,
      y: -3.2,
      z: 0.2,
    });

    const res = engine.step(1 / 60, [macro, tetra], [shrimp]);
    expect(tetra.vz).toBeGreaterThan(0);
    expect(tetra.wakeDraftFactor).toBeGreaterThan(0.2);
    expect(shrimp.state).toBe('escape_dart');
    expect(res.events.some((e) => e.kind === 'macro_wake_scatter')).toBe(true);
  });
});
