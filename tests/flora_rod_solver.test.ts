import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import {
  FloraRodChain,
  FloraRodPool,
  MAX_PLANT_ROD_OFFSET,
  PLANT_ROD_NODE_COUNT,
  PLANT_ROD_SEGMENTS,
} from '../src/core/physics/FloraRodSolver';
import { InternalWaveField } from '../src/space/fields/InternalWaveField';
import {
  createPlantShaderMaterial,
  createPlantShadowDepthMaterial,
} from '../src/rendering/plantShaders';
import {
  createPlantSplatMesh,
  createPlantSplatShadowDepthMaterial,
} from '../src/rendering/plantSplats';
import type { FluidVortex } from '../src/types';

function makeVortex(overrides: Partial<FluidVortex> = {}): FluidVortex {
  return {
    x: 0.25,
    y: -3.5,
    z: 0.1,
    vx: 1.8,
    vy: 0.0,
    vz: 0.6,
    radius: 3.5,
    strength: 4.5,
    age: 0.0,
    maxAge: 2.0,
    ...overrides,
  };
}

describe('FloraRodChain', () => {
  it('keeps the holdfast root pinned and respects segment lengths and seabed floor', () => {
    const chain = new FloraRodChain({
      rootX: 1.5,
      rootY: -6.0,
      rootZ: -2.0,
      minY: -6.0,
      maxY: -1.0,
      swayStrength: 0.9,
      growthScale: 1.0,
    });

    const segLen = chain.effectiveHeight / PLANT_ROD_SEGMENTS;
    const vortex = makeVortex({ x: 1.7, y: -3.0, z: -1.9, strength: 8.0 });
    const colliders = [{ x: 1.5, y: -3.2, z: -2.0, w: 1.2 }];

    for (let f = 0; f < 45; f++) {
      chain.step({
        dt: 1 / 60,
        elapsedTime: f / 60,
        flowX: 1.4,
        flowY: -0.8,
        flowZ: -0.9,
        turbulence: 1.2,
        vortices: [vortex],
        colliders,
        colliderCount: 1,
      });

      // Root node strictly pinned at origin with zero displacement.
      expect(chain.pos[0]).toBe(1.5);
      expect(chain.pos[1]).toBe(-6.0);
      expect(chain.pos[2]).toBe(-2.0);
      const rootOff = chain.getNodeOffset(0);
      expect(rootOff).toEqual({ x: 0, y: 0, z: 0 });

      for (let i = 1; i < PLANT_ROD_NODE_COUNT; i++) {
        const i3 = i * 3;
        expect(Number.isFinite(chain.pos[i3 + 0])).toBe(true);
        expect(Number.isFinite(chain.pos[i3 + 1])).toBe(true);
        expect(Number.isFinite(chain.pos[i3 + 2])).toBe(true);
        expect(chain.pos[i3 + 1]).toBeGreaterThanOrEqual(-6.0 - 0.12 - 1e-5);

        const off = chain.getNodeOffset(i);
        expect(Math.hypot(off.x, off.y, off.z)).toBeLessThanOrEqual(MAX_PLANT_ROD_OFFSET + 1e-4);

        const p3 = (i - 1) * 3;
        const d = Math.hypot(
          chain.pos[i3 + 0]! - chain.pos[p3 + 0]!,
          chain.pos[i3 + 1]! - chain.pos[p3 + 1]!,
          chain.pos[i3 + 2]! - chain.pos[p3 + 2]!
        );
        expect(Math.abs(d - segLen)).toBeLessThan(segLen * 0.25);
      }
    }
  });

  it('bends under a vortex/collider and recovers elastically after forcing ends', () => {
    const chain = new FloraRodChain({
      rootX: 0,
      rootY: -5.0,
      rootZ: 0,
      minY: -5.0,
      maxY: 0.0,
      swayStrength: 0.7,
    });

    const vortex = makeVortex({ x: 0.4, y: -2.0, z: 0.0, vx: 3.0, vz: 0.0, strength: 6.0 });
    for (let f = 0; f < 30; f++) {
      chain.step({
        dt: 1 / 60,
        elapsedTime: f / 60,
        flowX: 0,
        flowY: 0,
        flowZ: 0,
        turbulence: 0,
        vortices: [vortex],
        colliders: [{ x: -0.2, y: -2.0, z: 0.0, w: 1.0 }],
        colliderCount: 1,
      });
    }
    const peakTip = chain.getNodeOffset(PLANT_ROD_SEGMENTS);
    const peakMag = Math.hypot(peakTip.x, peakTip.y, peakTip.z);
    expect(peakMag).toBeGreaterThan(0.25);

    // Pause check: dt === 0 freezes positions identically.
    const frozenTip = { ...chain.getNodeOffset(PLANT_ROD_SEGMENTS) };
    chain.step({
      dt: 0,
      elapsedTime: 1.0,
      flowX: 5.0,
      flowY: 0,
      flowZ: 5.0,
      turbulence: 1.0,
    });
    expect(chain.getNodeOffset(PLANT_ROD_SEGMENTS)).toEqual(frozenTip);

    // Let vortex expire and remove collider; tip should rebound closer to upright.
    for (let f = 0; f < 180; f++) {
      chain.step({
        dt: 1 / 60,
        elapsedTime: 0.5 + f / 60,
        flowX: 0,
        flowY: 0,
        flowZ: 0,
        turbulence: 0,
        vortices: [{ ...vortex, age: vortex.maxAge }],
      });
    }
    const settledTip = chain.getNodeOffset(PLANT_ROD_SEGMENTS);
    const settledMag = Math.hypot(settledTip.x, settledTip.y, settledTip.z);
    expect(settledMag).toBeLessThan(peakMag * 0.65);
  });

  it('couples directly to InternalWaveField velocities', () => {
    const iwField = new InternalWaveField();
    const withoutWave = new FloraRodChain({
      rootX: 2.0,
      rootY: -5.5,
      rootZ: 1.0,
      minY: -5.5,
      maxY: -0.5,
      swayStrength: 0.85,
    });
    const withWave = new FloraRodChain({
      rootX: 2.0,
      rootY: -5.5,
      rootZ: 1.0,
      minY: -5.5,
      maxY: -0.5,
      swayStrength: 0.85,
    });

    for (let f = 0; f < 40; f++) {
      const t = 1.2 + f / 60;
      withoutWave.step({
        dt: 1 / 60,
        elapsedTime: t,
        flowX: 0,
        flowY: 0,
        flowZ: 0,
        turbulence: 0,
      });
      withWave.step({
        dt: 1 / 60,
        elapsedTime: t,
        flowX: 0,
        flowY: 0,
        flowZ: 0,
        turbulence: 0,
        internalWaveField: iwField,
        internalWaveTime: t,
      });
    }

    const a = withoutWave.getNodeOffset(PLANT_ROD_SEGMENTS);
    const b = withWave.getNodeOffset(PLANT_ROD_SEGMENTS);
    const delta = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
    expect(delta).toBeGreaterThan(0.01);
  });

  it('shifts nodes smoothly on syncAnchor without NaN or velocity spikes', () => {
    const chain = new FloraRodChain({
      rootX: 0,
      rootY: -4.0,
      rootZ: 0,
      minY: -4.0,
      maxY: 0.0,
      swayStrength: 0.6,
    });
    chain.step({
      dt: 1 / 60,
      elapsedTime: 0.5,
      flowX: 0.4,
      flowY: 0,
      flowZ: 0.2,
      turbulence: 0.3,
    });
    const beforeTip = chain.getNodeOffset(PLANT_ROD_SEGMENTS);

    chain.syncAnchor(3.0, -3.5, -2.0, -3.5, 0.5, 0.8, 0.6);
    expect(chain.pos[0]).toBe(3.0);
    expect(chain.pos[1]).toBe(-3.5);
    expect(chain.pos[2]).toBe(-2.0);

    chain.step({
      dt: 1 / 60,
      elapsedTime: 0.5 + 1 / 60,
      flowX: 0.4,
      flowY: 0,
      flowZ: 0.2,
      turbulence: 0.3,
    });
    const afterTip = chain.getNodeOffset(PLANT_ROD_SEGMENTS);
    expect(Number.isFinite(afterTip.x)).toBe(true);
    expect(Number.isFinite(afterTip.y)).toBe(true);
    expect(Number.isFinite(afterTip.z)).toBe(true);
    expect(Math.hypot(afterTip.x - beforeTip.x, afterTip.y - beforeTip.y, afterTip.z - beforeTip.z)).toBeLessThan(0.5);
  });
});

describe('FloraRodPool & shader wiring', () => {
  it('steps a shared plant rod once per frame across stem and splat consumers and prunes stale entries', () => {
    const pool = new FloraRodPool();
    const spec = {
      rootX: 1.0,
      rootY: -5.0,
      rootZ: -1.0,
      minY: -5.0,
      maxY: -1.0,
      swayStrength: 0.8,
      growthScale: 1.0,
    };
    const stemOut = Array.from({ length: PLANT_ROD_NODE_COUNT }, () => new THREE.Vector3());
    const splatOut = Array.from({ length: PLANT_ROD_NODE_COUNT }, () => new THREE.Vector3());

    pool.beginFrame();
    const rodA = pool.stepOnceAndWrite(
      spec,
      { dt: 1 / 60, elapsedTime: 0.2, flowX: 1.2, flowY: 0, flowZ: 0.4, turbulence: 0.5 },
      stemOut
    );
    // Second consumer on the same frame with conflicting flow must get the exact same stepped rod state.
    const rodB = pool.stepOnceAndWrite(
      spec,
      { dt: 1 / 60, elapsedTime: 0.2, flowX: -9.0, flowY: 0, flowZ: -9.0, turbulence: 2.0 },
      splatOut
    );
    expect(rodB).toBe(rodA);
    expect(pool.size).toBe(1);
    for (let i = 0; i < PLANT_ROD_NODE_COUNT; i++) {
      expect(splatOut[i]!.x).toBeCloseTo(stemOut[i]!.x, 7);
      expect(splatOut[i]!.y).toBeCloseTo(stemOut[i]!.y, 7);
      expect(splatOut[i]!.z).toBeCloseTo(stemOut[i]!.z, 7);
    }

    // Advance idle frames without touching the entry and prune.
    for (let f = 0; f < 5; f++) {
      pool.beginFrame();
    }
    expect(pool.pruneStale(3)).toBe(1);
    expect(pool.size).toBe(0);
  });

  it('exposes rod uniforms defaulting to disabled across stem, splat, and shadow shaders', () => {
    const stemMat = createPlantShaderMaterial({
      baseColor: new THREE.Color(0x1f4f3a),
      midColor: new THREE.Color(0x2f7d52),
      tipColor: new THREE.Color(0x6bd48a),
      minY: -5.0,
      maxY: 0.0,
      rootOrigin: new THREE.Vector3(0, -5.0, 0),
    });
    expect(stemMat.uniforms.uRodOffsets.value).toHaveLength(PLANT_ROD_NODE_COUNT);
    expect(stemMat.uniforms.uRodEnabled.value).toBe(0.0);
    expect(stemMat.vertexShader).toContain(`uniform vec3 uRodOffsets[${PLANT_ROD_NODE_COUNT}];`);
    expect(stemMat.vertexShader).toContain('samplePlantRodOffset');

    const stemDepth = createPlantShadowDepthMaterial(stemMat);
    const shader = {
      uniforms: {} as Record<string, THREE.IUniform>,
      vertexShader: '#include <common>\n#include <begin_vertex>',
      fragmentShader: '',
    };
    stemDepth.onBeforeCompile(shader as never, null as never);
    expect(shader.uniforms.uRodOffsets).toBe(stemMat.uniforms.uRodOffsets);
    expect(shader.uniforms.uRodEnabled).toBe(stemMat.uniforms.uRodEnabled);
    expect(shader.vertexShader).toContain('samplePlantShadowRodOffset');

    const { material: splatMat } = createPlantSplatMesh({
      splats: [
        {
          position: new THREE.Vector3(0, -2.5, 0),
          direction: new THREE.Vector3(0, 1, 0),
          normal: new THREE.Vector3(0, 0, 1),
          width: 0.2,
          length: 0.4,
          curl: 0.1,
          leafType: 0,
          phyllotaxisIndex: 1,
          ageOffset: 0,
        },
      ],
      baseColor: new THREE.Color(0x1f4f3a),
      midColor: new THREE.Color(0x2f7d52),
      tipColor: new THREE.Color(0x6bd48a),
      minY: -5.0,
      maxY: 0.0,
      rootOrigin: new THREE.Vector3(0, -5.0, 0),
    });
    expect(splatMat.uniforms.uRodOffsets.value).toHaveLength(PLANT_ROD_NODE_COUNT);
    expect(splatMat.uniforms.uRodEnabled.value).toBe(0.0);
    expect(splatMat.vertexShader).toContain('samplePlantRodOffset');

    const splatDepth = createPlantSplatShadowDepthMaterial(splatMat);
    expect(splatDepth.uniforms.uRodOffsets).toBe(splatMat.uniforms.uRodOffsets);
    expect(splatDepth.uniforms.uRodEnabled).toBe(splatMat.uniforms.uRodEnabled);
  });
});
