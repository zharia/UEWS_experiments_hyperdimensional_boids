/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import * as THREE from 'three';

/**
 * Configure the single real-time shadow pass used by the aquarium's overhead key light.
 * The frustum is bounded to the tank so the 2048² map retains useful texel density.
 */
export function configureAquariumShadowPipeline(
  renderer: Pick<THREE.WebGLRenderer, 'shadowMap'>,
  keyLight: THREE.DirectionalLight
): void {
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = true;

  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(2048, 2048);
  keyLight.shadow.camera.left = -16;
  keyLight.shadow.camera.right = 16;
  keyLight.shadow.camera.top = 9;
  keyLight.shadow.camera.bottom = -9;
  keyLight.shadow.camera.near = 0.5;
  keyLight.shadow.camera.far = 42;
  keyLight.shadow.camera.updateProjectionMatrix();
  keyLight.shadow.bias = -0.00008;
  keyLight.shadow.normalBias = 0.025;
  keyLight.shadow.radius = 2.5;
  keyLight.shadow.needsUpdate = true;
}
