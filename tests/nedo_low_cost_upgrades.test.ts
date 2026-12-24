import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import {
  BodySleepPool,
  BodySleepState,
  DEFAULT_BODY_SLEEP_CONFIG,
} from '../src/core/physics/BodySleepState';
import {
  evaluateAnalyticSdf,
  projectOutOfAnalyticSdf,
} from '../src/core/physics/AnalyticSDF';
import {
  BINARY_PACK_MAGIC,
  BINARY_PACK_VERSION,
  computeCrc32,
  decodeBinaryAssetPack,
  encodeBinaryAssetPack,
} from '../src/core/serialization/BinaryAssetPack';
import {
  FloraColliderSelector,
  MAX_FLORA_COLLIDERS,
  createEmptyFloraColliderUniforms,
} from '../src/rendering/analyticColliders';
import {
  createPlantShaderMaterial,
  createPlantShadowDepthMaterial,
} from '../src/rendering/plantShaders';
import { BoidMorphologyManager } from '../src/morphology/BoidMorphologyManager';
import type { Boid4D } from '../src/types';
import {
  MIN_ADAPTIVE_RENDER_SCALE,
  MAX_ADAPTIVE_RENDER_SCALE,
  ScreenSpaceDisplacementPass,
  computeHalfResSize,
  stepAdaptiveRenderScale,
} from '../src/rendering/screenSpaceDisplacement';

describe('BodySleepState & BodySleepPool', () => {
  it('sleeps after continuous quiet delay and stays awake while moving', () => {
    const state = new BodySleepState({ sleepDelaySec: 0.5 });

    // Moving body resets quiet timer and stays awake.
    expect(state.step({ dtSec: 0.4, linearSpeed: 0.0, supportY: -5.0 })).toBe(true);
    expect(state.step({ dtSec: 0.1, linearSpeed: 0.25, supportY: -5.0 })).toBe(true);
    expect(state.sleeping).toBe(false);
    expect(state.quietTimeSec).toBe(0);

    // Quiet until delay reached.
    expect(state.step({ dtSec: 0.3, linearSpeed: 0.005, supportY: -5.0 })).toBe(true);
    expect(state.sleeping).toBe(false);
    expect(state.step({ dtSec: 0.25, linearSpeed: 0.002, supportY: -5.0 })).toBe(false);
    expect(state.sleeping).toBe(true);
  });

  it('wakes immediately on external impulse or support loss', () => {
    const state = new BodySleepState({
      sleepDelaySec: 0.2,
      supportLossEpsilon: 0.01,
    });
    state.step({ dtSec: 0.25, linearSpeed: 0, supportY: -4.0 });
    expect(state.sleeping).toBe(true);

    // Impulse wakes immediately.
    expect(
      state.step({
        dtSec: 0.016,
        linearSpeed: 0,
        supportY: -4.0,
        impulseMagnitude: DEFAULT_BODY_SLEEP_CONFIG.wakeImpulseThreshold * 2,
      })
    ).toBe(true);
    expect(state.sleeping).toBe(false);

    // Put back to sleep then drop support > epsilon.
    state.step({ dtSec: 0.25, linearSpeed: 0, supportY: -4.0 });
    expect(state.sleeping).toBe(true);
    expect(state.step({ dtSec: 0.016, linearSpeed: 0, supportY: -4.05 })).toBe(true);
    expect(state.sleeping).toBe(false);

    // Put back to sleep then remove support entirely (null).
    state.step({ dtSec: 0.25, linearSpeed: 0, supportY: -4.05 });
    expect(state.sleeping).toBe(true);
    expect(state.step({ dtSec: 0.016, linearSpeed: 0, supportY: null })).toBe(true);
    expect(state.sleeping).toBe(false);
  });

  it('round-trips snapshots accurately', () => {
    const a = new BodySleepState({ sleepDelaySec: 0.2 });
    a.step({ dtSec: 0.25, linearSpeed: 0, supportY: -2.5 });
    const snap = a.snapshot();

    const b = new BodySleepState({ sleepDelaySec: 0.2 });
    b.restore(snap);
    expect(b.sleeping).toBe(true);
    expect(b.quietTimeSec).toBeCloseTo(0.25, 6);
    expect(b.lastSupportY).toBeCloseTo(-2.5, 6);
  });

  it('supports pooled bodies and sphere wake queries', () => {
    const pool = new BodySleepPool(4, { sleepDelaySec: 0.2 });
    const positions = new Float32Array([
      0, 0, 0,
      1, 0, 0,
      10, 0, 0,
      0, 10, 0,
    ]);
    for (let i = 0; i < 4; i++) {
      pool.stepBody(i, 0.25, 0, -5.0);
      expect(pool.isSleeping(i)).toBe(true);
    }

    const woken = pool.wakeInSphere(positions, 0.2, 0, 0, 1.5);
    expect(woken).toBe(2);
    expect(pool.isSleeping(0)).toBe(false);
    expect(pool.isSleeping(1)).toBe(false);
    expect(pool.isSleeping(2)).toBe(true);
    expect(pool.isSleeping(3)).toBe(true);

    // Support loss wakes sleeping pooled body.
    expect(pool.stepBody(2, 0.016, 0, -5.2)).toBe(true);
    expect(pool.isSleeping(2)).toBe(false);
  });
});

describe('AnalyticSDF', () => {
  it('computes signed distances and unit outward normals for all 5 primitives', () => {
    const plane = evaluateAnalyticSdf([0, 3, 0], { kind: 'plane', normal: [0, 2, 0], offset: 1 });
    expect(plane.distance).toBeCloseTo(2, 6);
    expect(plane.normal[0]).toBeCloseTo(0, 6);
    expect(plane.normal[1]).toBeCloseTo(1, 6);
    expect(plane.normal[2]).toBeCloseTo(0, 6);

    const sphere = evaluateAnalyticSdf([3, 0, 0], { kind: 'sphere', center: [0, 0, 0], radius: 1 });
    expect(sphere.distance).toBeCloseTo(2, 6);
    expect(sphere.normal[0]).toBeCloseTo(1, 6);
    expect(Math.hypot(...sphere.normal)).toBeCloseTo(1, 6);

    const capsule = evaluateAnalyticSdf([0, 3, 0], {
      kind: 'capsule',
      a: [0, -1, 0],
      b: [0, 1, 0],
      radius: 0.5,
    });
    expect(capsule.distance).toBeCloseTo(1.5, 6);
    expect(capsule.normal[1]).toBeCloseTo(1, 6);

    const box = evaluateAnalyticSdf([2, 0, 0], {
      kind: 'box',
      center: [0, 0, 0],
      halfExtents: [1, 1, 1],
    });
    expect(box.distance).toBeCloseTo(1, 6);
    expect(box.normal[0]).toBeCloseTo(1, 4);
    expect(Math.hypot(...box.normal)).toBeCloseTo(1, 5);

    const cyl = evaluateAnalyticSdf([0, 0, 3], {
      kind: 'cylinder',
      center: [0, 0, 0],
      radius: 1,
      halfHeight: 2,
    });
    expect(cyl.distance).toBeCloseTo(2, 6);
    expect(cyl.normal[2]).toBeCloseTo(1, 4);
    expect(Math.hypot(...cyl.normal)).toBeCloseTo(1, 5);
  });

  it('projects penetrating points out with optional contact radius', () => {
    const sphere = { kind: 'sphere' as const, center: [0, 0, 0] as const, radius: 1.0 };

    const hit = projectOutOfAnalyticSdf([0.5, 0, 0], sphere, 0.25);
    expect(hit.penetrated).toBe(true);
    expect(hit.penetrationDepth).toBeCloseTo(0.75, 6);
    expect(hit.position[0]).toBeCloseTo(1.25, 6);

    const miss = projectOutOfAnalyticSdf([2.0, 0, 0], sphere, 0.25);
    expect(miss.penetrated).toBe(false);
    expect(miss.penetrationDepth).toBe(0);
    expect(miss.position).toEqual([2.0, 0, 0]);
  });
});

describe('BinaryAssetPack', () => {
  it('matches standard IEEE-802.3 CRC32 test vector', () => {
    const bytes = new TextEncoder().encode('123456789');
    expect(computeCrc32(bytes)).toBe(0xcbf43926);
  });

  it('round-trips f32 exactly and f16 within half-precision tolerance', () => {
    const meta = { id: 'table-a', units: 'm' };
    const src = [0, -1.5, 2.25, 10.125, -0.0625, 42.75];

    const f32Bytes = encodeBinaryAssetPack(meta, src, 'f32');
    const f32Decoded = decodeBinaryAssetPack<typeof meta>(f32Bytes);
    expect(f32Decoded.version).toBe(BINARY_PACK_VERSION);
    expect(f32Decoded.precision).toBe('f32');
    expect(f32Decoded.metadata).toEqual(meta);
    for (let i = 0; i < src.length; i++) {
      expect(f32Decoded.values[i]).toBeCloseTo(src[i]!, 6);
    }

    const f16Bytes = encodeBinaryAssetPack(meta, src, 'f16');
    const f16Decoded = decodeBinaryAssetPack<typeof meta>(f16Bytes);
    expect(f16Decoded.precision).toBe('f16');
    expect(f16Bytes.byteLength).toBeLessThan(f32Bytes.byteLength);
    for (let i = 0; i < src.length; i++) {
      expect(f16Decoded.values[i]).toBeCloseTo(src[i]!, 2);
    }
  });

  it('rejects truncated buffers, invalid magic/version, and corrupted payloads', () => {
    const packed = encodeBinaryAssetPack({ k: 1 }, [1, 2, 3], 'f32');

    expect(() => decodeBinaryAssetPack(packed.subarray(0, 8))).toThrow(/truncated/i);

    const badMagic = packed.slice();
    new DataView(badMagic.buffer).setUint32(0, BINARY_PACK_MAGIC ^ 0xff, true);
    expect(() => decodeBinaryAssetPack(badMagic)).toThrow(/magic/i);

    const badVersion = packed.slice();
    new DataView(badVersion.buffer).setUint16(4, BINARY_PACK_VERSION + 1, true);
    expect(() => decodeBinaryAssetPack(badVersion)).toThrow(/version/i);

    const corrupted = packed.slice();
    corrupted[corrupted.length - 1] = corrupted[corrupted.length - 1]! ^ 0x01;
    expect(() => decodeBinaryAssetPack(corrupted)).toThrow(/CRC32/i);
  });
});

describe('FloraColliderSelector & live plant parting uniforms', () => {
  it('selects nearest <= 8 organisms sorted ascending and reuses uniform instances', () => {
    const selector = new FloraColliderSelector();
    const uniforms = createEmptyFloraColliderUniforms();
    const originalRefs = uniforms.slice();

    const boids = [
      ...Array.from({ length: 10 }, (_, i) => ({
        x: i + 0.5,
        y: 0,
        z: 0,
        scale: 0.4 + i * 0.05,
        temporalAlpha: 1.0,
      })),
      { x: 0.1, y: 0, z: 0, scale: 1.0, temporalAlpha: 0.0 }, // off-slice ghost boid
    ];
    const microEntities = [
      { x: 0.25, y: 0, z: 0, sizeScale: 1.0 },
      { x: 20, y: 0, z: 0, sizeScale: 1.0 }, // out of range
    ];

    const count = selector.selectNearest(0, 0, 0, 6.0, boids, microEntities, uniforms);
    expect(count).toBe(7); // micro(0.25) + boids 0.5..5.5
    expect(uniforms[0]!.x).toBeCloseTo(0.25, 6);
    expect(uniforms[1]!.x).toBeCloseTo(0.5, 6);
    expect(uniforms[6]!.x).toBeCloseTo(5.5, 6);
    expect(uniforms[7]!.y).toBe(-999);
    expect(uniforms[7]!.w).toBe(0);

    // Zero-allocation reuse of Vector4 instances.
    for (let i = 0; i < MAX_FLORA_COLLIDERS; i++) {
      expect(uniforms[i]).toBe(originalRefs[i]);
    }

    // Overflow (> MAX_FLORA_COLLIDERS) clamps to MAX_FLORA_COLLIDERS.
    const countAll = selector.selectNearest(0, 0, 0, 50.0, boids, microEntities, uniforms);
    expect(countAll).toBe(MAX_FLORA_COLLIDERS);
    for (let i = 1; i < MAX_FLORA_COLLIDERS; i++) {
      expect(uniforms[i]!.x).toBeGreaterThanOrEqual(uniforms[i - 1]!.x);
    }
  });

  it('wires uColliderSpheres and uColliderCount into both main and shadow depth shaders', () => {
    const mat = createPlantShaderMaterial({
      baseColor: new THREE.Color(0x224433),
      midColor: new THREE.Color(0x337744),
      tipColor: new THREE.Color(0x66cc88),
      minY: -6.0,
      maxY: 0.0,
      rootOrigin: new THREE.Vector3(0, -6.0, 0),
    });
    expect(mat.uniforms.uColliderSpheres.value).toHaveLength(MAX_FLORA_COLLIDERS);
    expect(mat.uniforms.uColliderCount.value).toBe(0);
    expect(mat.vertexShader).toContain(`uniform vec4 uColliderSpheres[${MAX_FLORA_COLLIDERS}];`);
    expect(mat.vertexShader).toContain('uniform int uColliderCount;');

    const depth = createPlantShadowDepthMaterial(mat);
    const shader = {
      uniforms: {} as Record<string, THREE.IUniform>,
      vertexShader: '#include <common>\n#include <begin_vertex>',
      fragmentShader: '',
    };
    depth.onBeforeCompile(shader as never, null as never);
    expect(shader.uniforms.uColliderSpheres).toBe(mat.uniforms.uColliderSpheres);
    expect(shader.uniforms.uColliderCount).toBe(mat.uniforms.uColliderCount);
    expect(shader.vertexShader).toContain(`uniform vec4 uColliderSpheres[${MAX_FLORA_COLLIDERS}];`);
    expect(shader.vertexShader).toContain('plantPartOffset');
    expect(mat.fragmentShader).toContain('if (cellFade > 0.001)');
  });

  it('matches selectNearest results when sharing a single prepareFrame pass across roots', () => {
    const selector = new FloraColliderSelector();
    const boids = [
      { x: 0.5, y: 0, z: 0, scale: 0.6, temporalAlpha: 1.0 },
      { x: 8.5, y: 0, z: 0, scale: 0.8, temporalAlpha: 1.0 },
      { x: 0.2, y: 0, z: 0, scale: 1.0, temporalAlpha: 0.0 },
    ];
    const micro = [{ x: 9.0, y: 0, z: 0, sizeScale: 0.7 }];
    const preparedCount = selector.prepareFrame(boids, micro);
    expect(preparedCount).toBe(3);

    const outA = createEmptyFloraColliderUniforms();
    const outB = createEmptyFloraColliderUniforms();
    const countA = selector.selectNearestFromPrepared(0, 0, 0, 4.0, outA);
    const countB = selector.selectNearestFromPrepared(9, 0, 0, 4.0, outB);

    expect(countA).toBe(1);
    expect(outA[0]!.x).toBeCloseTo(0.5, 6);
    expect(countB).toBe(2);
    expect(outB[0]!.x).toBeCloseTo(9.0, 6);
    expect(outB[1]!.x).toBeCloseTo(8.5, 6);
  });

  it('tracks static morphology attribute dirtiness only when boid set or genome changes', () => {
    const manager = new BoidMorphologyManager(16, 101);
    const makeBoid = (id: string, speciesIndex: number): Boid4D => ({
      id,
      x: 0,
      y: 0,
      z: 0,
      w: 0,
      vx: 1,
      vy: 0,
      vz: 0,
      vw: 0,
      speciesIndex,
      regime: 'meso_schooling',
      scale: 0.5,
      swimPhase: 0,
      speed: 1,
      temporalAlpha: 1,
      bioluminescence: 0.2,
      mass: 1,
    });

    const boids = [makeBoid('b1', 0), makeBoid('b2', 1)];
    manager.update(boids, 0.016);
    expect(manager.consumeStaticAttributesDirty()).toBe(true);

    // Steady-state frame with identical boids stays clean.
    manager.update(boids, 0.016);
    expect(manager.consumeStaticAttributesDirty()).toBe(false);

    // Adding a boid marks static buffers dirty again.
    boids.push(makeBoid('b3', 2));
    manager.update(boids, 0.016);
    expect(manager.consumeStaticAttributesDirty()).toBe(true);

    // Reset marks dirty again.
    manager.reset();
    expect(manager.consumeStaticAttributesDirty()).toBe(true);
  });
});

describe('Half-resolution volumetric SSD pass & adaptive render scale', () => {
  it('computes safe half-resolution dimensions', () => {
    expect(computeHalfResSize(1280, 720)).toEqual({ width: 640, height: 360 });
    expect(computeHalfResSize(1, 1)).toEqual({ width: 1, height: 1 });
  });

  it('steps adaptive render scale within bounds without thrashing inside the deadband', () => {
    expect(stepAdaptiveRenderScale(1.0, 28.0)).toBeCloseTo(0.95, 6);
    expect(stepAdaptiveRenderScale(0.95, 18.0)).toBeCloseTo(0.95, 6);
    expect(stepAdaptiveRenderScale(0.95, 10.0)).toBeCloseTo(0.975, 6);
    expect(stepAdaptiveRenderScale(MIN_ADAPTIVE_RENDER_SCALE, 50.0)).toBe(MIN_ADAPTIVE_RENDER_SCALE);
    expect(stepAdaptiveRenderScale(MAX_ADAPTIVE_RENDER_SCALE, 8.0)).toBe(MAX_ADAPTIVE_RENDER_SCALE);
  });

  it('sizes volumetricTarget to half of renderTarget and scales both via setRenderScale', () => {
    const pass = new ScreenSpaceDisplacementPass(800, 600, 1);
    expect(pass.renderTarget.width).toBe(800);
    expect(pass.renderTarget.height).toBe(600);
    expect(pass.volumetricTarget.width).toBe(400);
    expect(pass.volumetricTarget.height).toBe(300);

    pass.setRenderScale(0.75);
    expect(pass.getRenderScale()).toBeCloseTo(0.75, 6);
    expect(pass.renderTarget.width).toBe(600);
    expect(pass.renderTarget.height).toBe(450);
    expect(pass.volumetricTarget.width).toBe(300);
    expect(pass.volumetricTarget.height).toBe(225);

    pass.dispose();
  });
});
