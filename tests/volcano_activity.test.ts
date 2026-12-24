import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { VolcanoActivityController } from '../src/core/geology/VolcanoActivityController';
import { VolcanoEjectaSystem } from '../src/rendering/volcanoEffects';
import { GeologicalFormationManager } from '../src/rendering/geologicalFormations';
import { LandscapeEvolutionSystem } from '../src/landscape';
import { sampleBiomeAt } from '../src/biome/BiomeField4D';
import type { BenthicCausticUniforms } from '../src/rendering/sandTexture';

function makeDummyTexture(): THREE.DataTexture {
  const tex = new THREE.DataTexture(new Uint8Array([128, 128, 128, 255]), 1, 1, THREE.RGBAFormat);
  tex.needsUpdate = true;
  return tex;
}

function makeDummyBenthicUniforms(): BenthicCausticUniforms {
  return {
    uTime: { value: 0 },
    uCausticStrength: { value: 0.45 },
    uTurbidity: { value: 0.12 },
    uClarity: { value: 0.85 },
    uDetritus: { value: 0.08 },
  };
}

describe('VolcanoActivityController', () => {
  it('cycles deterministically through quiescent, tremor, bursts, eruptions, and cooling', () => {
    const a = new VolcanoActivityController(4079);
    const b = new VolcanoActivityController(4079);
    const seenPhases = new Set<string>();
    const seenEvents = new Set<string>();
    let maxActivity = 0;

    // Step ~45 seconds at 30 Hz
    for (let i = 0; i < 1350; i++) {
      const sa = a.step(1 / 30, 1.0);
      const sb = b.step(1 / 30, 1.0);
      expect(sa.phase).toBe(sb.phase);
      expect(sa.heatSurge).toBeCloseTo(sb.heatSurge, 7);
      expect(Number.isFinite(sa.activityLevel)).toBe(true);
      expect(Number.isFinite(sa.tremorOffsetX)).toBe(true);
      seenPhases.add(sa.phase);
      if (sa.eventKind !== 'none') seenEvents.add(sa.eventKind);
      if (sa.activityLevel > maxActivity) maxActivity = sa.activityLevel;
    }

    expect(seenPhases.has('quiescent')).toBe(true);
    expect(seenPhases.has('tremor')).toBe(true);
    expect(seenPhases.has('cooling')).toBe(true);
    expect(seenPhases.has('eruption') || seenPhases.has('vent_burp')).toBe(true);
    expect(seenEvents.has('micro_burp')).toBe(true);
    expect(maxActivity).toBeGreaterThan(0.75);
  });

  it('freezes cleanly when paused (dt === 0) and preserves manual triggers for one frame', () => {
    const ctrl = new VolcanoActivityController(101);
    const before = { ...ctrl.step(0.03, 1.0) };
    const paused = ctrl.step(0, 1.0);
    expect(paused.phase).toBe(before.phase);
    expect(paused.eventKind).toBe('none');
    expect(paused.activityLevel).toBe(before.activityLevel);

    ctrl.triggerBurp('chimney');
    const burpFrame = ctrl.step(0.03, 1.0);
    expect(burpFrame.eventKind).toBe('chimney_flare');
    expect(burpFrame.eventOrigin).toBe('chimney');
    expect(burpFrame.ejectaBurstCount).toBeGreaterThan(0);
    expect(burpFrame.vortexImpulse).toBeGreaterThan(0);

    ctrl.triggerEruption();
    const eruptFrame = ctrl.step(0.03, 1.0);
    expect(eruptFrame.eventKind).toBe('eruption_start');
    expect(eruptFrame.audioCue).toBe('eruption');
    expect(eruptFrame.shockwavePulse).toBeGreaterThan(0);
    expect(eruptFrame.rippleStrength).toBeGreaterThan(0.4);
  });
});

describe('VolcanoEjectaSystem & GeologicalFormationManager integration', () => {
  it('spawns, updates, and disposes molten bombs, steam bubbles, and ember sparks cleanly', () => {
    const ejecta = new VolcanoEjectaSystem(64);
    expect(ejecta.getActiveCount()).toBe(0);

    ejecta.spawnBurst('caldera', 10, 8, 6, 1.2);
    expect(ejecta.getActiveCount()).toBe(24);

    for (let i = 0; i < 120; i++) {
      ejecta.step(0.03, i * 0.03, 0.9, 1.0);
    }

    const pos = ejecta.geometry.attributes.position.array as Float32Array;
    for (let i = 0; i < pos.length; i++) {
      expect(Number.isFinite(pos[i])).toBe(true);
    }
    ejecta.dispose();
  });

  it('wires ejecta, shock ring, chimney flare, and dynamic vent surges into VOLCANO_CALDERA_01', () => {
    const scene = new THREE.Scene();
    const rockTex = makeDummyTexture();
    const bumpTex = makeDummyTexture();
    const landscape = new LandscapeEvolutionSystem(1337);
    const biome = sampleBiomeAt(50);

    const manager = new GeologicalFormationManager(scene, rockTex, bumpTex, makeDummyBenthicUniforms());
    const volcano = manager.group.getObjectByName('VOLCANO_CALDERA_01')!;
    expect(volcano.getObjectByName('VOLCANO_EJECTA_SYSTEM_01')).toBeDefined();
    const shockRing = volcano.getObjectByName('VOLCANO_SHOCK_RING_01')!;
    expect(shockRing).toBeDefined();

    // Baseline quiescent reading
    manager.update(0.0, 50, biome, 0.3, landscape);
    const baseVents = [
      { id: '', kind: 'black_smoker' as const, x: 0, y: 0, z: 0, intensity: 0, heat: 0, updraftVy: 0, plumeRadius: 0, glowColor: [0, 0, 0] as [number, number, number] },
    ];
    manager.getActiveVents(baseVents);
    const baseUpdraft = baseVents[0].updraftVy;

    // Trigger eruption and step a few frames
    manager.triggerVolcanoEruption();
    for (let i = 1; i <= 15; i++) {
      manager.update(i * 0.03, 50, biome, 0.3, landscape);
    }

    const act = manager.getVolcanoActivity();
    expect(act.phase).toBe('eruption');
    expect(act.heatSurge).toBeGreaterThan(0.2);
    expect(shockRing.visible).toBe(true);

    const eruptVents = [
      { id: '', kind: 'black_smoker' as const, x: 0, y: 0, z: 0, intensity: 0, heat: 0, updraftVy: 0, plumeRadius: 0, glowColor: [0, 0, 0] as [number, number, number] },
    ];
    manager.getActiveVents(eruptVents);
    expect(eruptVents[0].updraftVy).toBeGreaterThan(baseUpdraft);
    expect(eruptVents[0].intensity).toBeGreaterThan(baseVents[0].intensity);

    manager.dispose();
    rockTex.dispose();
    bumpTex.dispose();
  });
});
