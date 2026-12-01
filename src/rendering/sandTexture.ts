/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import * as THREE from 'three';
import {
  heightFieldToNormalTexture,
  scalarFieldToDataTexture,
} from './surfaceMaps';

/**
 * Procedural Multi-Frequency Sand Texture Generator.
 * Synthesizes a realistic aquarium substrate using 4 octaves of noise:
 * - Low frequency: broad sediment dunes and current drifts.
 * - Mid frequency: current-formed sand ripples and ripple crests.
 * - High frequency: silica quartz granules, mineral specks, and crushed seashell flakes.
 * - Ultra-high frequency: micro-crystalline sparkle and tactile roughness.
 */
export function createProceduralSandTextures(): {
  sandTexture: THREE.CanvasTexture;
  sandBumpTexture: THREE.CanvasTexture;
  sandNormalTexture: THREE.DataTexture;
  sandRoughnessTexture: THREE.DataTexture;
} {
  const size = 512;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const cCtx = colorCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d')!;

  const imgData = cCtx.createImageData(size, size);
  const bumpData = bCtx.createImageData(size, size);
  const cBuf = imgData.data;
  const bBuf = bumpData.data;
  const heightField = new Float32Array(size * size);
  const roughField = new Float32Array(size * size);

  // Simple pseudo-random permutation table for fast noise
  const p = new Uint8Array(512);
  for (let i = 0; i < 256; i++) p[i] = i;
  for (let i = 255; i > 0; i--) {
    const j = Math.floor(Math.sin(i * 12.9898 + 78.233) * 43758.5453) & 255;
    const tmp = p[i];
    p[i] = p[j];
    p[j] = tmp;
  }
  for (let i = 0; i < 256; i++) p[256 + i] = p[i];

  function grad(hash: number, x: number, y: number) {
    const h = hash & 3;
    const u = h < 2 ? x : y;
    const v = h < 2 ? y : x;
    return ((h & 1) === 0 ? u : -u) + ((h & 2) === 0 ? v : -v);
  }

  function perlin(x: number, y: number) {
    const X = Math.floor(x) & 255;
    const Y = Math.floor(y) & 255;
    const xf = x - Math.floor(x);
    const yf = y - Math.floor(y);

    // Fade curves
    const u = xf * xf * xf * (xf * (xf * 6 - 15) + 10);
    const v = yf * yf * yf * (yf * (yf * 6 - 15) + 10);

    const a = p[X] + Y;
    const b = p[X + 1] + Y;

    const g00 = grad(p[a], xf, yf);
    const g10 = grad(p[b], xf - 1, yf);
    const g01 = grad(p[a + 1], xf, yf - 1);
    const g11 = grad(p[b + 1], xf - 1, yf - 1);

    const x1 = g00 + u * (g10 - g00);
    const x2 = g01 + u * (g11 - g01);

    return x1 + v * (x2 - x1);
  }

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4;
      const nx = x / size;
      const ny = y / size;

      // 1. Low Frequency Octave: Broad dunes & undulating sand drifts
      const f1 = perlin(nx * 4.0, ny * 4.0);

      // 2. Mid Frequency Octave: Directional ripple crests (formed by water currents)
      const rippleU = nx * 18.0 + f1 * 1.5;
      const rippleV = ny * 12.0;
      const f2 = Math.sin(rippleU * 2.5 + rippleV * 1.2) * 0.5 + 0.5;

      // 3. High Frequency Octave: Quartz granules and crushed shell sediment
      const f3 = perlin(nx * 64.0, ny * 64.0);

      // 4. Ultra-high Frequency Octave: Grain speckles and mineral micro-glints
      const f4 = Math.sin(nx * 180.0) * Math.cos(ny * 180.0);

      // Combined multi-frequency height / elevation
      const height = (f1 * 0.4 + f2 * 0.35 + f3 * 0.18 + f4 * 0.07) * 0.5 + 0.5;

      // Color Palette: Natural warm silica reef sand
      // Base warm ivory/champagne sand: (224, 206, 178)
      // Shadow / wet furrow valleys: (175, 154, 130)
      // Bright quartz ridge highlights: (245, 235, 215)
      let r = 185 + height * 55;
      let g = 165 + height * 52;
      let b = 138 + height * 48;

      // Occasional mineral specks (dark volcanic basalt grains and pearl shell flecks)
      const speck = Math.sin(x * 123.4 + y * 567.8);
      if (speck > 0.94) {
        // Dark basalt pebble speck
        r *= 0.65;
        g *= 0.62;
        b *= 0.60;
      } else if (speck < -0.96) {
        // Glistening crushed mother-of-pearl / calcium carbonate flake
        r = Math.min(255, r + 45);
        g = Math.min(255, g + 48);
        b = Math.min(255, b + 52);
      }

      cBuf[idx] = Math.max(0, Math.min(255, r));
      cBuf[idx + 1] = Math.max(0, Math.min(255, g));
      cBuf[idx + 2] = Math.max(0, Math.min(255, b));
      cBuf[idx + 3] = 255;

      // Bump/Height map value (0-255) & normalized linear height/roughness buffers
      const normH = Math.max(0, Math.min(1, height));
      const bumpVal = Math.round(normH * 255);
      bBuf[idx] = bumpVal;
      bBuf[idx + 1] = bumpVal;
      bBuf[idx + 2] = bumpVal;
      bBuf[idx + 3] = 255;

      const pixIdx = y * size + x;
      heightField[pixIdx] = normH;
      // Wet furrow troughs & crushed shell flecks are slightly glossier than matte silica crests
      roughField[pixIdx] = speck < -0.96
        ? 0.34
        : Math.max(0.55, Math.min(0.96, 0.78 + (normH - 0.5) * 0.24));
    }
  }

  cCtx.putImageData(imgData, 0, 0);
  bCtx.putImageData(bumpData, 0, 0);

  const sandTexture = new THREE.CanvasTexture(colorCanvas);
  sandTexture.colorSpace = THREE.SRGBColorSpace;
  sandTexture.wrapS = THREE.RepeatWrapping;
  sandTexture.wrapT = THREE.RepeatWrapping;
  sandTexture.repeat.set(4, 2);

  const sandBumpTexture = new THREE.CanvasTexture(bumpCanvas);
  sandBumpTexture.colorSpace = THREE.NoColorSpace;
  sandBumpTexture.wrapS = THREE.RepeatWrapping;
  sandBumpTexture.wrapT = THREE.RepeatWrapping;
  sandBumpTexture.repeat.set(4, 2);

  const sandNormalTexture = heightFieldToNormalTexture(heightField, size, 4.6, 4, 2);
  const sandRoughnessTexture = scalarFieldToDataTexture(roughField, size, 4, 2);

  return { sandTexture, sandBumpTexture, sandNormalTexture, sandRoughnessTexture };
}

export interface BenthicCausticUniforms {
  uTime: { value: number };
  uCausticStrength: { value: number };
  uTurbidity: { value: number };
  uClarity: { value: number };
  uDetritus: { value: number };
  uBiomeSandTint?: { value: THREE.Color };
  uBiomeCausticTint?: { value: THREE.Color };
  uBiomeRockTint?: { value: THREE.Color };
  uColumnFieldTex?: { value: THREE.DataTexture };
  uTankBoundsXZ?: { value: THREE.Vector4 };
}

let _fallbackColumnTex: THREE.DataTexture | null = null;
export function getNeutralColumnTexture(): THREE.DataTexture {
  if (!_fallbackColumnTex) {
    const data = new Uint8Array([0, 0, 0, 128]);
    _fallbackColumnTex = new THREE.DataTexture(data, 1, 1, THREE.RGBAFormat);
    _fallbackColumnTex.needsUpdate = true;
  }
  return _fallbackColumnTex;
}

/**
 * Creates the sea floor mesh with multi-frequency vertex height displacement and dynamic caustics.
 */
export function createSandMesh(uniforms?: BenthicCausticUniforms): THREE.Mesh {
  // Fit strictly within the 28.4 x 12.4 glass tank interior so sand never overhangs onto the desk or rim
  const sandGeo = new THREE.PlaneGeometry(28.36, 12.36, 64, 32);
  const posAttr = sandGeo.attributes.position;

  // Natural undulating dunes, hollows, and ripple crests
  for (let i = 0; i < posAttr.count; i++) {
    const x = posAttr.getX(i);
    const y = posAttr.getY(i);

    // Multi-frequency wave superposition for natural seabed topography
    const macroDunes = Math.sin(x * 0.25) * 0.35 + Math.cos(y * 0.4) * 0.25;
    const currentRipples = Math.sin(x * 1.6 + y * 0.8) * 0.12 + Math.cos(x * 2.4 - y * 1.2) * 0.06;
    const microHollows = Math.sin(x * 4.0 + y * 3.0) * 0.03;

    posAttr.setZ(i, macroDunes + currentRipples + microHollows);
  }
  sandGeo.computeVertexNormals();

  const { sandTexture, sandNormalTexture, sandRoughnessTexture } = createProceduralSandTextures();

  const sandMat = new THREE.MeshStandardMaterial({
    map: sandTexture,
    normalMap: sandNormalTexture,
    normalScale: new THREE.Vector2(0.95, 0.95),
    roughnessMap: sandRoughnessTexture,
    roughness: 0.92,
    metalness: 0.02,
    emissive: 0x221a12, // Soft warm ambient baseline ensuring natural, diffuse shading in substrate folds
    emissiveIntensity: 0.35,
  });

  if (uniforms) {
    if (!uniforms.uBiomeSandTint) uniforms.uBiomeSandTint = { value: new THREE.Color(1, 1, 1) };
    if (!uniforms.uBiomeCausticTint) uniforms.uBiomeCausticTint = { value: new THREE.Color(0.35, 0.78, 0.98) };
    if (!uniforms.uColumnFieldTex) uniforms.uColumnFieldTex = { value: getNeutralColumnTexture() };
    if (!uniforms.uTankBoundsXZ) {
      uniforms.uTankBoundsXZ = { value: new THREE.Vector4(-14.1, -6.1, 1.0 / 28.2, 1.0 / 12.2) };
    }

    sandMat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = uniforms.uTime;
      shader.uniforms.uCausticStrength = uniforms.uCausticStrength;
      shader.uniforms.uTurbidity = uniforms.uTurbidity;
      shader.uniforms.uClarity = uniforms.uClarity;
      shader.uniforms.uDetritus = uniforms.uDetritus;
      shader.uniforms.uBiomeSandTint = uniforms.uBiomeSandTint!;
      shader.uniforms.uBiomeCausticTint = uniforms.uBiomeCausticTint!;
      shader.uniforms.uColumnFieldTex = uniforms.uColumnFieldTex!;
      shader.uniforms.uTankBoundsXZ = uniforms.uTankBoundsXZ!;

      shader.vertexShader = `
        varying vec3 vWorldPos;
        ${shader.vertexShader}
      `.replace(
        '#include <worldpos_vertex>',
        `
        #include <worldpos_vertex>
        vWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
        `
      );

      shader.fragmentShader = `
        varying vec3 vWorldPos;
        uniform float uTime;
        uniform float uCausticStrength;
        uniform float uTurbidity;
        uniform float uClarity;
        uniform float uDetritus;
        uniform vec3 uBiomeSandTint;
        uniform vec3 uBiomeCausticTint;
        uniform sampler2D uColumnFieldTex;
        uniform vec4 uTankBoundsXZ;

        float hashBenthic(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
        }

        float smoothNoiseBenthic(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          float a = hashBenthic(i);
          float b = hashBenthic(i + vec2(1.0, 0.0));
          float c = hashBenthic(i + vec2(0.0, 1.0));
          float d = hashBenthic(i + vec2(1.0, 1.0));
          return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
        }

        float causticRibbons(vec2 p, float t) {
          vec2 uv1 = p * 0.45 + vec2(t * 0.14, t * 0.09);
          vec2 uv2 = p * 0.52 - vec2(t * 0.11, -t * 0.16);
          float n1 = smoothNoiseBenthic(uv1);
          float n2 = smoothNoiseBenthic(uv2);
          return pow(abs(sin(n1 * 6.28 + n2 * 6.28)), 3.2);
        }

        ${shader.fragmentShader}
      `.replace(
        '#include <dithering_fragment>',
        `
        // Sample 2D integrated bloom/silt canopy shadow & benthic shear/erosion column map
        vec2 colUv = clamp((vWorldPos.xz - uTankBoundsXZ.xy) * uTankBoundsXZ.zw, 0.001, 0.999);
        vec4 colSample = texture2D(uColumnFieldTex, colUv);
        float bloomShadow = colSample.r;
        float siltCloud = colSample.g;
        float bedShear = colSample.b;
        float erosionDelta = colSample.a - 0.5; // negative = scoured crest, positive = sheltered deposit

        // Smooth 4D biome substrate coloration
        gl_FragColor.rgb *= uBiomeSandTint;

        // Hydraulic scour reveals cleaner pale silica crests; sheltered troughs accumulate warmer silt
        float scourReveal = smoothstep(0.32, 0.78, bedShear) * clamp(-erosionDelta * 2.5 + 0.5, 0.0, 1.0);
        gl_FragColor.rgb = mix(gl_FragColor.rgb, gl_FragColor.rgb * vec3(1.14, 1.11, 1.04), scourReveal * 0.42);
        float troughDeposit = smoothstep(0.02, 0.35, erosionDelta);
        gl_FragColor.rgb = mix(gl_FragColor.rgb, gl_FragColor.rgb * vec3(0.84, 0.79, 0.68), troughDeposit * 0.38);

        // Overhead algae bloom canopy casts natural emerald-teal Beer-Lambert caustic shadow
        gl_FragColor.rgb *= mix(vec3(1.0), vec3(0.72, 0.88, 0.76), clamp(bloomShadow * 0.75, 0.0, 0.68));

        // Dual-octave animated water caustics dancing on benthic sea floor (dimmed under bloom & silt clouds)
        float cPattern = causticRibbons(vWorldPos.xz, uTime * 0.8);
        float cAttenuation = (1.0 - uTurbidity * 0.65) * uCausticStrength * uClarity;
        cAttenuation *= clamp(1.0 - bloomShadow * 0.72 - siltCloud * 0.45, 0.15, 1.0);
        vec3 causticHighlight = uBiomeCausticTint * (cPattern * cAttenuation * 0.48);
        gl_FragColor.rgb += causticHighlight;

        // Benthic detritus / organic sediment tinting
        vec3 detritusTint = vec3(0.62, 0.52, 0.40);
        gl_FragColor.rgb = mix(gl_FragColor.rgb, gl_FragColor.rgb * detritusTint, clamp(uDetritus * 0.75 + siltCloud * 0.18, 0.0, 0.68));

        #include <dithering_fragment>
        `
      );
    };
  }

  const sandMesh = new THREE.Mesh(sandGeo, sandMat);
  sandMesh.rotation.x = -Math.PI / 2;
  sandMesh.position.y = -6.8;
  sandMesh.position.z = 0;
  sandMesh.receiveShadow = false;

  return sandMesh;
}
