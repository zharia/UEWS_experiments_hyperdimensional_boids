/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { BoidSimulation4D } from '../src/simulation/boids4D';
import {
  DEFAULT_PROJECTION_CONFIG,
  diagnoseBoidPairProximity,
  diagnoseOrganismNeighborhood,
  evaluateSliceProjection,
  evaluateSliceRuleFalloff,
  scanProjectionMismatches,
} from '../src/space/Projection4D';
import { createFishShaderMaterial } from '../src/rendering/fishShaders';
import { createFireflyMesh } from '../src/rendering/fireflyShaders';
import { TemporalTimeline } from '../src/components/TemporalTimeline';
import { OrganismDossierCard } from '../src/components/OrganismDossierCard';
import { Boid4D, InspectedOrganism } from '../src/types';

function makeBoid(overrides: Partial<Boid4D>): Boid4D {
  return {
    id: 'boid_test',
    x: 0,
    y: 0,
    z: 0,
    w: 50,
    vx: 1,
    vy: 0,
    vz: 0,
    vw: 0,
    speciesIndex: 2,
    regime: 'meso_schooling',
    scale: 1,
    speed: 1,
    temporalAlpha: 1,
    swimPhase: 0,
    bioluminescence: 0.2,
    mass: 1,
    ...overrides,
  };
}

describe('M2.1 — Projection and Slice Inspection', () => {
  it('evaluates slice selection rules and all 4 projection modes with S^1 periodicity', () => {
    // Rule curves: hard_band = 1 inside W and 0 outside; gaussian & quadratic decay monotonically
    expect(evaluateSliceRuleFalloff(0, 18, 'quadratic')).toBe(1);
    expect(evaluateSliceRuleFalloff(18, 18, 'quadratic')).toBe(0);
    expect(evaluateSliceRuleFalloff(17.5, 18, 'hard_band')).toBe(1);
    expect(evaluateSliceRuleFalloff(18.0, 18, 'hard_band')).toBe(0);
    expect(evaluateSliceRuleFalloff(6, 18, 'gaussian')).toBeGreaterThan(
      evaluateSliceRuleFalloff(12, 18, 'gaussian')
    );

    // 1. current_slice across wrap seam (refW = 2, entityW = 97 -> dw = 5)
    const curSeam = evaluateSliceProjection(
      97,
      2,
      { ...DEFAULT_PROJECTION_CONFIG, mode: 'current_slice', sliceThicknessW: 10 },
      false
    );
    expect(curSeam.dwPrimary).toBeCloseTo(5, 6);
    expect(curSeam.signedDwPrimary).toBeCloseTo(-5, 6);
    expect(curSeam.band).toBe('primary');
    expect(curSeam.alpha).toBeGreaterThan(0.5);
    expect(curSeam.visualCue).toBe(0);

    // Echo floor when outside primary slice and showTemporalEchoes = true
    const echoSample = evaluateSliceProjection(
      70,
      10,
      { ...DEFAULT_PROJECTION_CONFIG, mode: 'current_slice', sliceThicknessW: 10 },
      true
    );
    expect(echoSample.band).toBe('echo');
    expect(echoSample.alpha).toBeCloseTo(0.06, 6);

    // 2. adjacent_slices highlights past and future bands symmetrically
    const adjConfig = { ...DEFAULT_PROJECTION_CONFIG, mode: 'adjacent_slices' as const, adjacentStepW: 18, sliceThicknessW: 10 };
    const pastBand = evaluateSliceProjection(32, 50, adjConfig, false);
    const futureBand = evaluateSliceProjection(68, 50, adjConfig, false);
    expect(pastBand.band).toBe('past_adjacent');
    expect(pastBand.visualCue).toBeLessThan(-0.35);
    expect(futureBand.band).toBe('future_adjacent');
    expect(futureBand.visualCue).toBeGreaterThan(0.35);

    // 3. multi_slice_comparison overlays offset comparison slice cleanly
    const compConfig = {
      ...DEFAULT_PROJECTION_CONFIG,
      mode: 'multi_slice_comparison' as const,
      sliceThicknessW: 12,
      comparisonOffsetW: 30,
    };
    const compBand = evaluateSliceProjection(80, 50, compConfig, false);
    expect(compBand.band).toBe('comparison');
    expect(compBand.alpha).toBeGreaterThan(0.8);
    expect(compBand.visualCue).toBeGreaterThan(0.35);

    // 4. diagnostic_w preserves visibility across entire S^1 with signed [-1, 1] cue
    const diagConfig = { ...DEFAULT_PROJECTION_CONFIG, mode: 'diagnostic_w' as const };
    const diagPast = evaluateSliceProjection(20, 50, diagConfig, false);
    const diagZero = evaluateSliceProjection(50, 50, diagConfig, false);
    const diagFuture = evaluateSliceProjection(85, 50, diagConfig, false);
    expect(diagPast.band).toBe('diagnostic_all');
    expect(diagPast.alpha).toBeGreaterThanOrEqual(0.5);
    expect(diagPast.visualCue).toBeLessThan(-0.5);
    expect(diagZero.visualCue).toBeCloseTo(0, 6);
    expect(diagFuture.visualCue).toBeGreaterThan(0.6);
  });

  it('distinguishes visual 3D overlap without 4D coupling from faded/wrap-seam 4D interactions and reacts to lambdaW', () => {
    // Case A: Visually co-present in wide slice (alpha = 0.78), close in 3D (d3 = 1.5 <= 4.2),
    // yet separated along w by 8.0w => sqrt(1.5^2 + 0.8*64) = 7.31m >= 4.2m
    const boidA = makeBoid({ id: 'A', x: 0, y: 0, z: 0, w: 50, temporalAlpha: 1.0 });
    const boidB = makeBoid({ id: 'B', x: 1.5, y: 0, z: 0, w: 58, temporalAlpha: 0.78 });
    const overlapDiag = diagnoseBoidPairProximity(boidA, boidB, { lambdaW: 0.8 });
    expect(overlapDiag.visualOverlap3D).toBe(true);
    expect(overlapDiag.visuallyCoPresent).toBe(true);
    expect(overlapDiag.interactsIn4D).toBe(false);
    expect(overlapDiag.kind).toBe('visual_overlap_non_interacting');
    expect(overlapDiag.reasonSummary).toContain('Visual projection overlap');

    // Case B: Increasing vs lowering lambdaW changes 4D coupling threshold predictably
    const flatMetricDiag = diagnoseBoidPairProximity(boidA, boidB, { lambdaW: 0.05 });
    expect(flatMetricDiag.interactsIn4D).toBe(true);
    expect(flatMetricDiag.kind).toBe('interacting_4d');

    // Case C: Toroidal S^1 wrap seam (wA = 98.5, wB = 1.5 => linear diff 97, geodesic dw = 3.0)
    const seamA = makeBoid({ id: 'S1', x: 12, y: 0, z: 0, w: 98.5, temporalAlpha: 0.95 });
    const seamB = makeBoid({ id: 'S2', x: 13.0, y: 0, z: 0, w: 1.5, temporalAlpha: 0.85 });
    const seamDiag = diagnoseBoidPairProximity(seamA, seamB, { lambdaW: 0.8 });
    expect(seamDiag.naiveLinearDeltaW).toBeCloseTo(97.0, 5);
    expect(seamDiag.toroidalDeltaW).toBeCloseTo(3.0, 5);
    expect(seamDiag.interactsIn4D).toBe(true);
    expect(seamDiag.kind).toBe('separated_but_interacting');
    expect(seamDiag.reasonSummary).toContain('Toroidal S^1 wrap seam');

    // Case D: Tight visual slice fade where partner is faint (alpha = 0.08) yet still coupled in 4D
    const tightA = makeBoid({ id: 'T1', x: -12, y: 0, z: 0, w: 50, temporalAlpha: 1.0 });
    const tightB = makeBoid({ id: 'T2', x: -10.8, y: 0, z: 0, w: 52.8, temporalAlpha: 0.08 });
    const fadedDiag = diagnoseBoidPairProximity(tightA, tightB, { lambdaW: 0.8 });
    expect(fadedDiag.interactsIn4D).toBe(true);
    expect(fadedDiag.kind).toBe('separated_but_interacting');

    // Scan detects both mismatch categories cleanly
    const scan = scanProjectionMismatches([boidA, boidB, seamA, seamB], { lambdaW: 0.8 });
    expect(scan.visualOverlapNonInteracting.length).toBe(1);
    expect(scan.separatedButInteracting.length).toBe(1);

    const hood = diagnoseOrganismNeighborhood(boidA, [boidA, boidB, seamA, seamB], { lambdaW: 0.8 });
    expect(hood.length).toBe(1);
    expect(hood[0].idB).toBe('B');
    expect(hood[0].kind).toBe('visual_overlap_non_interacting');
  });

  it('preserves authoritative 4D physics identically when changing visual projection modes, rules, thickness, or Chrono-Lens', () => {
    const baseline = new BoidSimulation4D(2, 45, 40, 2026);
    const projected = new BoidSimulation4D(2, 45, 40, 2026);

    // Step 15 ticks in sync first
    for (let s = 0; s < 15; s++) {
      baseline.update(0.03);
      projected.update(0.03);
    }

    // Mutate only visual projection parameters & Chrono-Lens on `projected`
    projected.setProjectionMode('diagnostic_w');
    projected.setSliceSelectionRule('gaussian');
    projected.setTemporalWindow(42);
    projected.setTemporalEchoes(true);
    projected.setChronoLens(true, 0, 0, 0, 35, 8.0);

    for (let s = 0; s < 25; s++) {
      if (s === 10) projected.setProjectionMode('multi_slice_comparison');
      if (s === 18) projected.setProjectionMode('adjacent_slices');
      if (s === 20) projected.setSliceSelectionRule('hard_band');
      baseline.update(0.03);
      projected.update(0.03);
    }

    // Physical coordinates & velocities must match exactly
    expect(projected.boids.length).toBe(baseline.boids.length);
    for (let i = 0; i < baseline.boids.length; i++) {
      const a = baseline.boids[i];
      const b = projected.boids[i];
      expect(b.x).toBeCloseTo(a.x, 12);
      expect(b.y).toBeCloseTo(a.y, 12);
      expect(b.z).toBeCloseTo(a.z, 12);
      expect(b.w).toBeCloseTo(a.w, 12);
      expect(b.vx).toBeCloseTo(a.vx, 12);
      expect(b.vy).toBeCloseTo(a.vy, 12);
      expect(b.vz).toBeCloseTo(a.vz, 12);
      expect(b.vw).toBeCloseTo(a.vw, 12);
    }

    // Summary reflects configured projection parameters & derived cutoffs
    const summary = projected.getProjectionSummary();
    expect(summary.mode).toBe('adjacent_slices');
    expect(summary.selectionRule).toBe('hard_band');
    expect(summary.sliceThicknessW).toBe(42);
    expect(summary.maxFlockDeltaWMeso).toBeCloseTo(4.2 / Math.sqrt(0.8), 4);
  });

  it('wires shader uniforms/attributes and renders projection UI & dossier diagnostics cleanly', () => {
    const fishMat = createFishShaderMaterial();
    expect(fishMat.uniforms.uProjectionMode.value).toBe(0);
    expect(fishMat.vertexShader).toContain('vProjectionCue');
    expect(fishMat.fragmentShader).toContain('uProjectionMode');
    fishMat.dispose();

    const ffSys = createFireflyMesh(8);
    expect(ffSys.material.uniforms.uProjectionMode.value).toBe(0);
    expect(ffSys.attrProjectionCue.array.length).toBe(8);
    expect(ffSys.material.fragmentShader).toContain('uProjectionMode');
    ffSys.mesh.geometry.dispose();
    ffSys.material.dispose();

    const sim = new BoidSimulation4D(2, 20, 15, 77);
    const expandedTimeline = renderToStaticMarkup(
      React.createElement(TemporalTimeline, {
        boidSim: sim,
        currentTimeW: sim.currentTimeW,
        timeDirection: 1,
        timeSpeed: 0.45,
        showEchoes: false,
        onScrubTime: () => {},
        onTogglePlay: () => {},
        onSetSpeed: () => {},
        onToggleEchoes: () => {},
        isExpanded: true,
      })
    );
    expect(expandedTimeline).toContain('Projection');
    expect(expandedTimeline).toContain('4D Echoes');

    const dummyOrg: InspectedOrganism = {
      id: sim.boids[0].id || 'boid_0',
      type: 'boid',
      name: 'Neon Tetra',
      scientificName: 'Paracheirodon innesi',
      category: 'Meso Schooling Teleost',
      x: sim.boids[0].x,
      y: sim.boids[0].y,
      z: sim.boids[0].z,
      vx: sim.boids[0].vx,
      vy: sim.boids[0].vy,
      vz: sim.boids[0].vz,
      speed: 2.1,
      w: sim.boids[0].w,
      temporalAlpha: 0.92,
      projectionBand: 'primary',
      sliceDeltaW: 3.2,
      scale: 1,
      state: 'Cruising',
      energy: 82,
      alertness: 0.2,
    };
    const dossierHtml = renderToStaticMarkup(
      React.createElement(OrganismDossierCard, {
        organism: dummyOrg,
        onClose: () => {},
        isTrackingCamera: true,
        onToggleTrackingCamera: () => {},
        sceneManager: null,
      })
    );
    expect(dossierHtml).toContain('Neon Tetra');

    // Enforce AST command boundary in newly modified UI files
    const root = process.cwd();
    const timelineSrc = fs.readFileSync(path.join(root, 'src/components/TemporalTimeline.tsx'), 'utf8');
    const dossierSrc = fs.readFileSync(path.join(root, 'src/components/OrganismDossierCard.tsx'), 'utf8');
    expect(timelineSrc).not.toMatch(/boidSim\.(temporalWindow|temporalWeight|currentTimeW|showTemporalEchoes)\s*=[^=]/);
    expect(timelineSrc).not.toMatch(/boidSim\.projectionConfig\.\w+\s*=[^=]/);
    expect(dossierSrc).not.toMatch(/boidSim\.\w+\s*=[^=]/);
  });
});
