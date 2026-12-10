/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import * as THREE from 'three';
import { describe, it, expect } from 'vitest';
import {
  LAVA_AMBIENT_TEMP_K,
  LAVA_SOLIDIFY_TEMP_K,
  LAVA_ERUPTION_TEMP_K,
  LAVA_TEMP_SPAN_K,
  LAVA_APRON_WIDTH,
  LAVA_APRON_DEPTH,
  LAVA_TERRAIN_ACCRETION_FRAGMENT,
  LAVA_ERUPTION_STATE_FRAGMENT,
  LAVA_FLUX_BINGHAM_FRAGMENT,
  LAVA_TRANSPORT_THERMAL_FRAGMENT,
  LAVA_SURFACE_VERTEX,
  LAVA_SURFACE_FRAGMENT,
  normalizeTemperatureK,
  denormalizeTemperatureK,
  computeBinghamYieldStrength,
  computeCriticalThickness,
  sampleVolcanoConeHeight,
  sampleVolcanoApronHeight,
  sampleVolcanoSpillwayCutDepth,
  GpuLavaSimulation,
} from '../src/rendering/gpuLavaSimulation';
import { GeologicalFormationManager } from '../src/rendering/geologicalFormations';
import { LandscapeEvolutionSystem } from '../src/landscape';
import { sampleBiomeAt } from '../src/biome/BiomeField4D';
import { AquariumOntology } from '../src/ontology';
import type { BenthicCausticUniforms } from '../src/rendering/sandTexture';

function makeDummyTexture(): THREE.DataTexture {
  const data = new Uint8Array([128, 118, 112, 255]);
  const tex = new THREE.DataTexture(data, 1, 1, THREE.RGBAFormat);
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

describe('GPU Lava Simulation Specification & Aquarium Integration', () => {
  it('encodes and decodes Kelvin safely within [0, 1] to prevent FP16 T^4 overflow', () => {
    expect(normalizeTemperatureK(LAVA_AMBIENT_TEMP_K)).toBeCloseTo(0.0, 6);
    expect(normalizeTemperatureK(LAVA_ERUPTION_TEMP_K)).toBeCloseTo(
      (LAVA_ERUPTION_TEMP_K - LAVA_AMBIENT_TEMP_K) / LAVA_TEMP_SPAN_K,
      6
    );
    expect(normalizeTemperatureK(LAVA_ERUPTION_TEMP_K)).toBeLessThanOrEqual(1.0);
    expect(normalizeTemperatureK(100.0)).toBe(0.0);
    expect(normalizeTemperatureK(3000.0)).toBe(1.0);

    for (const k of [LAVA_AMBIENT_TEMP_K, LAVA_SOLIDIFY_TEMP_K, 1200.0, LAVA_ERUPTION_TEMP_K]) {
      const roundtrip = denormalizeTemperatureK(normalizeTemperatureK(k));
      expect(roundtrip).toBeCloseTo(k, 4);
    }
  });

  it('models temperature-dependent Bingham yield strength and levee critical thickness', () => {
    const tauHot = computeBinghamYieldStrength(LAVA_ERUPTION_TEMP_K);
    const tauMid = computeBinghamYieldStrength(1180.0);
    const tauSolid = computeBinghamYieldStrength(LAVA_SOLIDIFY_TEMP_K);

    expect(tauHot).toBeGreaterThan(0);
    expect(tauMid).toBeGreaterThan(tauHot);
    expect(tauSolid).toBeGreaterThan(tauMid);

    // Steep terrain needs thinner flow to move; flat terrain stalls at thicker h_crit
    const hCritSteep = computeCriticalThickness(1100.0, 1.5);
    const hCritFlat = computeCriticalThickness(1100.0, 0.01);
    expect(hCritFlat).toBeGreaterThan(hCritSteep);
    // Uses max(0.05, slope) denominator clamp
    expect(hCritFlat).toBeCloseTo(computeBinghamYieldStrength(1100.0) / 0.05, 6);
  });

  it('shapes the volcanic spillway apron downward onto the front seafloor with localized fissure vents', () => {
    // Primary crater breach vent near local (lx = -0.36, lz = -0.51) -> vx ~ 0.06, vz ~ 0.74
    const ventSample = sampleVolcanoApronHeight(-0.36, -0.51);
    const midFlankSample = sampleVolcanoApronHeight(0.06, 0.23);
    const toeSample = sampleVolcanoApronHeight(0.35, 0.90);
    const outerRim = sampleVolcanoApronHeight(LAVA_APRON_WIDTH * 0.49, LAVA_APRON_DEPTH * 0.49);

    expect(LAVA_APRON_WIDTH).toBeLessThan(LAVA_APRON_DEPTH);
    expect(ventSample.ventRate).toBeGreaterThan(0.75);
    expect(ventSample.elevation).toBeGreaterThan(sampleVolcanoConeHeight(0.06, 0.74));
    expect(midFlankSample.elevation).toBeGreaterThan(sampleVolcanoConeHeight(0.48, 1.48));
    expect(ventSample.elevation).toBeGreaterThan(midFlankSample.elevation);
    expect(midFlankSample.elevation).toBeGreaterThan(toeSample.elevation);
    expect(outerRim.edgeMask).toBe(0);
    expect(outerRim.ventRate).toBe(0);
  });

  it('incises one continuous primary spillway into the cone surface', () => {
    const upper = sampleVolcanoSpillwayCutDepth(0.06, 0.82);
    const middleX = 0.06 + 0.62 * 0.5 + 0.14 * Math.sin((1.55 - 0.65) * 2.5);
    const middle = sampleVolcanoSpillwayCutDepth(middleX, 1.55);
    const outside = sampleVolcanoSpillwayCutDepth(middleX + 0.55, 1.55);
    expect(upper).toBeGreaterThan(0.12);
    expect(middle).toBeGreaterThan(0.12);
    expect(outside).toBeLessThan(0.01);
    expect(sampleVolcanoConeHeight(middleX, 1.55)).toBeLessThan(
      sampleVolcanoConeHeight(middleX - 0.55, 1.55)
    );
  });

  it('contains required multi-pass ping-pong shader invariants (FP16 Kelvin, Bingham clamp, T^4 cooling, finite-diff normals, 3-material blend)', () => {
    // Normalized Kelvin reconstruction & Stefan-Boltzmann T^4 scaling
    expect(LAVA_ERUPTION_STATE_FRAGMENT).toContain('denormalizeTemp');
    expect(LAVA_ERUPTION_STATE_FRAGMENT).toContain('normalizeTemp');
    expect(LAVA_TERRAIN_ACCRETION_FRAGMENT).toContain('hCrust = min(0.55, hCrust + deltaFreeze)');

    // Virtual pipe Bingham flux, border zero-flux & volume conservation clamp
    expect(LAVA_FLUX_BINGHAM_FRAGMENT).toContain('hCrit = tauY / max(0.05, slope)');
    expect(LAVA_FLUX_BINGHAM_FRAGMENT).toContain('oldFlux * 0.25');
    expect(LAVA_FLUX_BINGHAM_FRAGMENT).toContain('totalOutDt > maxTransfer');
    expect(LAVA_FLUX_BINGHAM_FRAGMENT).toContain('uv.x <= texel.x * 1.5');

    // Pass 3 upwind advection + 1e-3 scaled T^4 cooling + velocity output
    expect(LAVA_TRANSPORT_THERMAL_FRAGMENT).toContain('uKRad * max(0.0, t4 - amb4)');
    expect(LAVA_TRANSPORT_THERMAL_FRAGMENT).toContain('normalizeTemp(tempK)');

    // Surface zero-copy bilinear vertex displacement & central difference normals + HDR blackbody fragment
    expect(LAVA_SURFACE_VERTEX).toContain('sampleBilinear');
    expect(LAVA_SURFACE_VERTEX).toContain('displaced.y += hC');
    expect(LAVA_SURFACE_VERTEX).toContain('(hL - hR)');
    expect(LAVA_SURFACE_FRAGMENT).toContain('blackbodyRadiation');
    expect(LAVA_SURFACE_FRAGMENT).toContain('voronoiEdge');
    // Directional, time-varying surface current and temperature/velocity-driven cooling margins.
    expect(LAVA_SURFACE_FRAGMENT).toContain('currentBand');
    expect(LAVA_SURFACE_FRAGMENT).toContain('movingHighlight');
    expect(LAVA_SURFACE_FRAGMENT).toContain('edgeCooling');
    expect(LAVA_SURFACE_FRAGMENT).toContain('alongFlow * 118.0');
  });

  it('detects EXT_color_buffer_float and selects HalfFloatType fallback when unsupported', () => {
    const rockTex = makeDummyTexture();

    const makeMockRenderer = (hasColorBufferFloat: boolean) =>
      ({
        capabilities: { isWebGL2: true, maxVertexTextures: 16 },
        getContext: () => ({
          getExtension: (name: string) =>
            name === 'EXT_color_buffer_float' && hasColorBufferFloat ? {} : null,
        }),
        getRenderTarget: () => null,
        xr: { enabled: false },
        shadowMap: { autoUpdate: true },
        setRenderTarget: () => {},
      }) as unknown as THREE.WebGLRenderer;

    // Without live WebGL FBOs, GPUComputationRenderer renderTexture throws cleanly and constructor falls back safely
    const floatSim = new GpuLavaSimulation({
      renderer: makeMockRenderer(true),
      rockTexture: rockTex,
      isSoftwareGl: false,
    });
    expect(floatSim.getDiagnostics().usesFloatTargets).toBe(true);
    expect(floatSim.getDiagnostics().backend).toBe('webgl2-float');
    expect(floatSim.getDiagnostics().gridSize).toBe(256);
    floatSim.dispose();

    const halfFloatSim = new GpuLavaSimulation({
      renderer: makeMockRenderer(false),
      rockTexture: rockTex,
      isSoftwareGl: true,
    });
    expect(halfFloatSim.getDiagnostics().usesFloatTargets).toBe(false);
    expect(halfFloatSim.getDiagnostics().backend).toBe('webgl2-halffloat');
    expect(halfFloatSim.getDiagnostics().gridSize).toBe(128);
    expect(halfFloatSim.getDiagnostics().substepsPerFrame).toBe(4);
    halfFloatSim.dispose();
    rockTex.dispose();
  });

  it('steps headless fallback cleanly, grows cooled crust, and integrates with GeologicalFormationManager & AquariumOntology', () => {
    const rockTex = makeDummyTexture();
    const bumpTex = makeDummyTexture();
    const scene = new THREE.Scene();
    const uniforms = makeDummyBenthicUniforms();
    const landscape = new LandscapeEvolutionSystem(1337);
    const biome = sampleBiomeAt(50);

    const manager = new GeologicalFormationManager(scene, rockTex, bumpTex, uniforms);
    const volcanoGroup = manager.group.getObjectByName('VOLCANO_CALDERA_01');
    expect(volcanoGroup).toBeDefined();
    expect(volcanoGroup?.getObjectByName('GPU_LAVA_FLOW_FIELD_01')).toBeDefined();

    for (let i = 0; i < 180; i++) {
      manager.update(i * 0.04, 50, biome, 0.25, landscape);
    }

    const diag = manager.getLavaDiagnostics();
    expect(diag).not.toBeNull();
    expect(diag!.backend).toBe('headless-cpu-fallback');
    expect(diag!.maxSurfaceTempK).toBeGreaterThanOrEqual(LAVA_SOLIDIFY_TEMP_K);
    expect(diag!.activeMoltenFraction).toBeGreaterThan(0);
    expect(diag!.crustCoverageFraction).toBeGreaterThan(0);

    // Ensure ontology indexes the GPU lava flow field cleanly and remains acyclic
    const lavaNode = AquariumOntology.resolveNode('GPU_LAVA_FLOW_FIELD_01');
    expect(lavaNode?.id).toBe('phenomenon:submarine_lava_flow');
    expect(AquariumOntology.validate().valid).toBe(true);

    manager.dispose();
    rockTex.dispose();
    bumpTex.dispose();
  });
});
