import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { configureAquariumShadowPipeline } from '../src/rendering/shadowConfiguration';

describe('aquarium shadow configuration', () => {
  it('enables one bounded soft-shadow pass on the overhead key light', () => {
    const shadowMap = { enabled: false, type: THREE.BasicShadowMap, autoUpdate: false };
    const renderer = { shadowMap } as unknown as Pick<THREE.WebGLRenderer, 'shadowMap'>;
    const keyLight = new THREE.DirectionalLight(0xffffff, 1);

    configureAquariumShadowPipeline(renderer, keyLight);

    expect(shadowMap.enabled).toBe(true);
    expect(shadowMap.type).toBe(THREE.PCFSoftShadowMap);
    expect(shadowMap.autoUpdate).toBe(true);
    expect(keyLight.castShadow).toBe(true);
    expect(keyLight.shadow.mapSize.width).toBe(2048);
    expect(keyLight.shadow.mapSize.height).toBe(2048);
    expect(keyLight.shadow.camera.left).toBe(-16);
    expect(keyLight.shadow.camera.right).toBe(16);
    expect(keyLight.shadow.camera.top).toBe(9);
    expect(keyLight.shadow.camera.bottom).toBe(-9);
    expect(keyLight.shadow.bias).toBeLessThan(0);
    expect(keyLight.shadow.normalBias).toBeGreaterThan(0);
  });
});
