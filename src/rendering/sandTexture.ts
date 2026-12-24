/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import * as THREE from 'three';
import {
  heightFieldToNormalTexture,
  scalarFieldToDataTexture,
} from './surfaceMaps';
import { CANONICAL_W_PERIOD, toroidalDistanceW } from '../space/Metric4D';
import { GLSL_CEL_SHADING } from './smoothMath';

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

      // Multi-frequency sediment pigmentation is evaluated in substrate UV space,
      // independently of the height/bump signal. This prevents relief from being
      // the sole determinant of colour and gives broad mineral beds finer mottling.
      const colourWarpX = nx + 0.018 * Math.sin(ny * Math.PI * 6.0);
      const colourWarpY = ny + 0.014 * Math.cos(nx * Math.PI * 4.0);
      const colourMacro = Math.sin(colourWarpX * Math.PI * 2.0 * 3.0 + 0.7)
        * Math.cos(colourWarpY * Math.PI * 2.0 * 2.0 - 0.4);
      const colourMeso = Math.sin((colourWarpX * 7.0 + colourWarpY * 3.0) * Math.PI * 2.0)
        * 0.62 + Math.cos((colourWarpY * 9.0 - colourWarpX * 2.0) * Math.PI * 2.0) * 0.38;
      const colourFine = perlin(colourWarpX * 38.0 + 11.7, colourWarpY * 38.0 - 4.2);
      const colourMicro = Math.sin(nx * Math.PI * 2.0 * 83.0 + Math.sin(ny * 31.0))
        * Math.cos(ny * Math.PI * 2.0 * 79.0);
      const pigment = colourMacro * 0.44 + colourMeso * 0.34
        + colourFine * 0.19 + colourMicro * 0.03;
      // Separate mineral families create genuine hue shifts, not merely lighter
      // and darker versions of one beige. Smooth overlapping masks avoid hard
      // boundaries while preserving large coherent sediment beds.
      const goldBand = Math.max(0, pigment * 0.82 + colourMacro * 0.18);
      const roseBand = Math.max(0, -colourMacro * 0.38 + colourMeso * 0.34 - colourFine * 0.28);
      const oliveBand = Math.max(0, -colourMeso * 0.42 + colourFine * 0.48 + colourMacro * 0.10);
      const coolBand = Math.max(0, -colourFine * 0.62 - colourMeso * 0.18 + colourMacro * 0.20);
      const paleQuartz = Math.max(0, colourFine * 0.48 + colourMicro * 0.22);
      const relief = (height - 0.5) * 18.0;

      // Silica ivory is the substrate baseline. Iron-oxide ochre, shell-derived
      // blush, trace glauconitic olive and cool feldspathic taupe each have a
      // distinct RGB direction so the variation reads as mineral composition.
      let r = 199 + relief + goldBand * 30.0 + roseBand * 24.0
        - oliveBand * 11.0 - coolBand * 12.0 + paleQuartz * 10.0;
      let g = 183 + relief * 0.84 + goldBand * 13.0 - roseBand * 8.0
        + oliveBand * 5.0 - coolBand * 5.0 + paleQuartz * 11.0;
      let b = 160 + relief * 0.68 - goldBand * 17.0 - roseBand * 13.0
        - oliveBand * 15.0 + coolBand * 17.0 + paleQuartz * 14.0;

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
      // Dedicated grain-scale bump signal: keep dune/ripple relief in the normal
      // map, while this map describes individual grains and tiny inter-grain pits.
      const grainNoise = perlin(nx * 132.0 + 23.4, ny * 132.0 - 17.1);
      const grainRidges = Math.sin(nx * Math.PI * 2.0 * 196.0 + grainNoise * 1.8)
        * Math.cos(ny * Math.PI * 2.0 * 181.0 - grainNoise * 1.4);
      const grainHeight = Math.max(0, Math.min(1,
        0.5 + grainNoise * 0.31 + grainRidges * 0.12 + f3 * 0.08
      ));
      const bumpVal = Math.round(grainHeight * 255);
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

export const MAX_SAND_MEMORY_TRACES = 6;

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
  uMemoryTraces?: { value: THREE.Vector4[] };
}

/**
 * Tracks ephemeral 4D memory traces in the seabed sand whenever the user scrubs the 4D timeline,
 * sweeps the Chrono-Lens across the floor, or giant pelagic rays/leviathans glide low over dunes.
 */
export class SandMemoryTraceTracker {
  private nextSlot = 0;
  private emitCooldown = 0;
  private lastTimeW = -999;

  public update(
    dt: number,
    currentTimeW: number,
    chronoLens: { active: boolean; x: number; y: number; z: number; offsetW: number },
    macroBoids: ReadonlyArray<{ x: number; y: number; z: number; temporalAlpha: number; speciesIndex: number }>,
    traces?: THREE.Vector4[]
  ): void {
    if (!traces || traces.length === 0) return;
    const clampedDt = Math.min(0.05, Math.max(0, dt));

    // Decay existing traces gracefully (~3.6s fade)
    for (let i = 0; i < traces.length; i++) {
      const tr = traces[i];
      if (tr.z > 0.001) {
        tr.z = Math.max(0, tr.z - clampedDt * 0.28);
      }
    }

    this.emitCooldown = Math.max(0, this.emitCooldown - clampedDt);
    const deltaW =
      this.lastTimeW < -500 ? 0 : toroidalDistanceW(currentTimeW, this.lastTimeW, CANONICAL_W_PERIOD);
    this.lastTimeW = currentTimeW;

    if (this.emitCooldown > 0) return;

    // 1. 4D Timeline scrub / high-speed temporal sweep leaves ghost reef echoes
    if (deltaW > 0.14) {
      this.emitCooldown = 0.32;
      const sx = Math.sin(currentTimeW * 1.37) * 9.5;
      const sz = Math.cos(currentTimeW * 0.91) * 3.8;
      this.pushTrace(traces, sx, sz, 0.95, 1.0);
      return;
    }

    // 2. Chrono-Lens hovering low illuminates past/future sand footprints
    if (chronoLens.active && chronoLens.y < 1.8) {
      this.emitCooldown = 0.42;
      this.pushTrace(traces, chronoLens.x, chronoLens.z, 0.9, chronoLens.offsetW >= 0 ? 1.0 : 2.0);
      return;
    }

    // 3. Macro pelagic Leviathan or Celestial Ray gliding low over the seabed leaves a quiet bioluminescent wake trace
    for (let m = 0; m < macroBoids.length; m++) {
      const mb = macroBoids[m];
      if (mb.temporalAlpha > 0.35 && mb.y < -2.4) {
        this.emitCooldown = 0.65;
        this.pushTrace(traces, mb.x, mb.z, 0.78, mb.speciesIndex === 1 ? 0.0 : 1.0);
        break;
      }
    }
  }

  private pushTrace(traces: THREE.Vector4[], x: number, z: number, intensity: number, kind: number): void {
    traces[this.nextSlot].set(x, z, intensity, kind);
    this.nextSlot = (this.nextSlot + 1) % traces.length;
  }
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

  const { sandTexture, sandBumpTexture, sandNormalTexture, sandRoughnessTexture } = createProceduralSandTextures();

  const sandMat = new THREE.MeshStandardMaterial({
    map: sandTexture,
    bumpMap: sandBumpTexture,
    bumpScale: 0.038,
    normalMap: sandNormalTexture,
    normalScale: new THREE.Vector2(0.95, 0.95),
    roughnessMap: sandRoughnessTexture,
    roughness: 0.92,
    metalness: 0.02,
    emissive: 0x221a12, // Soft warm ambient baseline ensuring natural, diffuse shading in substrate folds
    emissiveIntensity: 0.35,
  });
  sandMat.customProgramCacheKey = () => 'benthic-sand-surface-v2';

  if (uniforms) {
    if (!uniforms.uBiomeSandTint) uniforms.uBiomeSandTint = { value: new THREE.Color(1, 1, 1) };
    if (!uniforms.uBiomeCausticTint) uniforms.uBiomeCausticTint = { value: new THREE.Color(0.35, 0.78, 0.98) };
    if (!uniforms.uColumnFieldTex) uniforms.uColumnFieldTex = { value: getNeutralColumnTexture() };
    if (!uniforms.uTankBoundsXZ) {
      uniforms.uTankBoundsXZ = { value: new THREE.Vector4(-14.1, -6.1, 1.0 / 28.2, 1.0 / 12.2) };
    }
    if (!uniforms.uMemoryTraces) {
      uniforms.uMemoryTraces = {
        value: Array.from({ length: MAX_SAND_MEMORY_TRACES }, () => new THREE.Vector4(0, 0, 0, 0)),
      };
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
      shader.uniforms.uMemoryTraces = uniforms.uMemoryTraces!;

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
        uniform vec4 uMemoryTraces[${MAX_SAND_MEMORY_TRACES}];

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

        ${GLSL_CEL_SHADING}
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

        // Dual-octave animated water caustics dancing on benthic sea floor (calmer so foreground stands out)
        float cPattern = causticRibbons(vWorldPos.xz, uTime * 0.8);
        float cAttenuation = (1.0 - uTurbidity * 0.65) * uCausticStrength * uClarity;
        cAttenuation *= clamp(1.0 - bloomShadow * 0.72 - siltCloud * 0.45, 0.15, 1.0);
        vec3 causticHighlight = uBiomeCausticTint * (cPattern * cAttenuation * 0.28);
        gl_FragColor.rgb += causticHighlight;

        // Benthic detritus / organic sediment tinting
        vec3 detritusTint = vec3(0.62, 0.52, 0.40);
        gl_FragColor.rgb = mix(gl_FragColor.rgb, gl_FragColor.rgb * detritusTint, clamp(uDetritus * 0.75 + siltCloud * 0.18, 0.0, 0.68));

        // Subtle dune-band separation keeps the seabed quiet behind bright fish & flora
        gl_FragColor.rgb = applyCelLuminance(gl_FragColor.rgb, 3.0, 0.24, 0.22);

        // 4D Memory Traces: subtle bioluminescent afterimages etched into sand dunes from temporal sweeps & giant ray glides
        vec3 memoryAccum = vec3(0.0);
        for (int m = 0; m < ${MAX_SAND_MEMORY_TRACES}; m++) {
          vec4 tr = uMemoryTraces[m];
          if (tr.z > 0.01) {
            float mDist = length(vWorldPos.xz - tr.xy);
            if (mDist < 3.4) {
              float expandR = (1.0 - tr.z) * 2.4 + 0.35;
              float ring = exp(-pow((mDist - expandR) * 2.4, 2.0));
              float core = exp(-mDist * mDist * 0.75) * 0.45;
              float rippleMod = 0.65 + 0.35 * sin(mDist * 6.5 - uTime * 3.2);
              vec3 traceCol = tr.w > 1.5
                ? vec3(0.88, 0.42, 1.0)
                : tr.w > 0.5
                  ? vec3(0.18, 0.94, 0.96)
                  : vec3(0.28, 0.82, 1.0);
              memoryAccum += traceCol * (ring + core) * rippleMod * tr.z * 0.34;
            }
          }
        }
        gl_FragColor.rgb += memoryAccum;

        #include <dithering_fragment>
        `
      );
    };
  }

  const sandMesh = new THREE.Mesh(sandGeo, sandMat);
  sandMesh.rotation.x = -Math.PI / 2;
  sandMesh.position.y = -6.8;
  sandMesh.position.z = 0;
  sandMesh.receiveShadow = true;

  // Closed vertical cross-section perimeter walls + bottom seal so viewer never sees under the terrain
  const sandSkirtMesh = createSandSkirtMesh(
    sandGeo,
    sandTexture,
    sandNormalTexture,
    sandRoughnessTexture,
    uniforms
  );
  sandMesh.add(sandSkirtMesh);
  sandMesh.userData.skirtMesh = sandSkirtMesh;
  sandMesh.userData.syncSkirt = () => syncSandSkirtGeometry(sandGeo, sandSkirtMesh.geometry);
  sandMesh.userData.syncSkirt();

  return sandMesh;
}

const SKIRT_BOTTOM_LOCAL_Z = -1.38; // World Y = -6.8 - 1.38 = -8.18 (seated inside underTankBase)

interface SandSkirtBinding {
  edgeTopIndices: Uint16Array;
  edgeCount: number;
  halfWidth: number;
  halfDepth: number;
}

export function createSandSkirtMesh(
  sandGeo: THREE.PlaneGeometry,
  sandTexture?: THREE.Texture,
  sandNormalTexture?: THREE.Texture,
  sandRoughnessTexture?: THREE.Texture,
  uniforms?: BenthicCausticUniforms
): THREE.Mesh {
  const cols = sandGeo.parameters.widthSegments;
  const rows = sandGeo.parameters.heightSegments;
  const halfWidth = sandGeo.parameters.width * 0.5;
  const halfDepth = sandGeo.parameters.height * 0.5;
  const stride = cols + 1;

  // Perimeter edges ordered with outward-facing CCW winding:
  // 1) Front wall (world Z = +6.18, iy = rows, ix = 0..cols) -> local normal (0, -1, 0)
  // 2) Right wall (world X = +14.18, ix = cols, iy = rows..0) -> local normal (+1, 0, 0)
  // 3) Back wall (world Z = -6.18, iy = 0, ix = cols..0) -> local normal (0, +1, 0)
  // 4) Left wall (world X = -14.18, ix = 0, iy = 0..rows) -> local normal (-1, 0, 0)
  const edgeCount = (cols + 1) + (rows + 1) + (cols + 1) + (rows + 1);
  const edgeTopIndices = new Uint16Array(edgeCount);
  const wallVertCount = edgeCount * 2;
  const totalVerts = wallVertCount + 4; // +4 vertices for solid bottom cap

  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const uvs = new Float32Array(totalVerts * 2);
  const depthAttr = new Float32Array(totalVerts);
  const indices: number[] = [];

  let cursor = 0;

  const pushWallEdge = (
    topVertIdx: number,
    nx: number,
    ny: number,
    nz: number,
    uCoord: number
  ) => {
    edgeTopIndices[cursor] = topVertIdx;
    const vTop = cursor * 2;
    const vBot = vTop + 1;

    normals[vTop * 3] = nx;
    normals[vTop * 3 + 1] = ny;
    normals[vTop * 3 + 2] = nz;
    normals[vBot * 3] = nx;
    normals[vBot * 3 + 1] = ny;
    normals[vBot * 3 + 2] = nz;

    uvs[vTop * 2] = uCoord;
    uvs[vTop * 2 + 1] = 1.0;
    uvs[vBot * 2] = uCoord;
    uvs[vBot * 2 + 1] = 0.88;

    depthAttr[vTop] = 0.0;
    depthAttr[vBot] = 1.0;

    cursor++;
  };

  // 1. Front Wall (iy = rows, ix = 0..cols)
  const frontStart = cursor;
  for (let ix = 0; ix <= cols; ix++) {
    pushWallEdge(rows * stride + ix, 0, -1, 0, ix / cols);
  }
  for (let s = 0; s < cols; s++) {
    const t0 = (frontStart + s) * 2;
    const b0 = t0 + 1;
    const t1 = (frontStart + s + 1) * 2;
    const b1 = t1 + 1;
    indices.push(t0, b0, b1, t0, b1, t1);
  }

  // 2. Right Wall (ix = cols, iy = rows..0)
  const rightStart = cursor;
  const sideUScale = sandGeo.parameters.height / sandGeo.parameters.width;
  for (let iy = rows; iy >= 0; iy--) {
    const progress = (rows - iy) / rows;
    pushWallEdge(iy * stride + cols, 1, 0, 0, progress * sideUScale);
  }
  for (let s = 0; s < rows; s++) {
    const t0 = (rightStart + s) * 2;
    const b0 = t0 + 1;
    const t1 = (rightStart + s + 1) * 2;
    const b1 = t1 + 1;
    indices.push(t0, b0, b1, t0, b1, t1);
  }

  // 3. Back Wall (iy = 0, ix = cols..0)
  const backStart = cursor;
  for (let ix = cols; ix >= 0; ix--) {
    pushWallEdge(ix, 0, 1, 0, (cols - ix) / cols);
  }
  for (let s = 0; s < cols; s++) {
    const t0 = (backStart + s) * 2;
    const b0 = t0 + 1;
    const t1 = (backStart + s + 1) * 2;
    const b1 = t1 + 1;
    indices.push(t0, b0, b1, t0, b1, t1);
  }

  // 4. Left Wall (ix = 0, iy = 0..rows)
  const leftStart = cursor;
  for (let iy = 0; iy <= rows; iy++) {
    pushWallEdge(iy * stride, -1, 0, 0, (iy / rows) * sideUScale);
  }
  for (let s = 0; s < rows; s++) {
    const t0 = (leftStart + s) * 2;
    const b0 = t0 + 1;
    const t1 = (leftStart + s + 1) * 2;
    const b1 = t1 + 1;
    indices.push(t0, b0, b1, t0, b1, t1);
  }

  // 5. Bottom Cap (downward-facing normal (0, 0, -1) in local space -> world -Y)
  const capBase = wallVertCount;
  const capCorners: [number, number, number, number][] = [
    [-halfWidth, -halfDepth, 0, 0],
    [halfWidth, -halfDepth, 1, 0],
    [halfWidth, halfDepth, 1, 1],
    [-halfWidth, halfDepth, 0, 1],
  ];
  for (let c = 0; c < 4; c++) {
    const vi = capBase + c;
    positions[vi * 3] = capCorners[c][0];
    positions[vi * 3 + 1] = capCorners[c][1];
    positions[vi * 3 + 2] = SKIRT_BOTTOM_LOCAL_Z;
    normals[vi * 3] = 0;
    normals[vi * 3 + 1] = 0;
    normals[vi * 3 + 2] = -1;
    uvs[vi * 2] = capCorners[c][2];
    uvs[vi * 2 + 1] = capCorners[c][3];
    depthAttr[vi] = 1.0;
  }
  indices.push(capBase, capBase + 3, capBase + 2, capBase, capBase + 2, capBase + 1);

  const skirtGeo = new THREE.BufferGeometry();
  skirtGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  skirtGeo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  skirtGeo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  skirtGeo.setAttribute('aSkirtDepth', new THREE.BufferAttribute(depthAttr, 1));
  skirtGeo.setIndex(indices);
  skirtGeo.userData.skirtBinding = {
    edgeTopIndices,
    edgeCount,
    halfWidth,
    halfDepth,
  } satisfies SandSkirtBinding;

  const skirtMat = new THREE.MeshStandardMaterial({
    color: sandTexture ? 0xffffff : 0xdccbb0,
    map: sandTexture ?? null,
    normalMap: sandNormalTexture ?? null,
    normalScale: new THREE.Vector2(0.85, 0.85),
    roughnessMap: sandRoughnessTexture ?? null,
    roughness: 0.94,
    metalness: 0.02,
    emissive: 0x1d160f,
    emissiveIntensity: 0.34,
  });
  skirtMat.customProgramCacheKey = () => 'benthic-sand-skirt-v1';

  skirtMat.onBeforeCompile = (shader) => {
    shader.uniforms.uBiomeSandTint = uniforms?.uBiomeSandTint ?? { value: new THREE.Color(1, 1, 1) };
    shader.uniforms.uDetritus = uniforms?.uDetritus ?? { value: 0.0 };
    shader.uniforms.uColumnFieldTex = uniforms?.uColumnFieldTex ?? { value: getNeutralColumnTexture() };
    shader.uniforms.uTankBoundsXZ =
      uniforms?.uTankBoundsXZ ?? { value: new THREE.Vector4(-14.1, -6.1, 1.0 / 28.2, 1.0 / 12.2) };

    shader.vertexShader = `
      attribute float aSkirtDepth;
      varying float vSkirtDepth;
      varying vec3 vSkirtWorldPos;
      ${shader.vertexShader}
    `.replace(
      '#include <worldpos_vertex>',
      `
      #include <worldpos_vertex>
      vSkirtDepth = aSkirtDepth;
      vSkirtWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
      `
    );

    shader.fragmentShader = `
      varying float vSkirtDepth;
      varying vec3 vSkirtWorldPos;
      uniform vec3 uBiomeSandTint;
      uniform float uDetritus;
      uniform sampler2D uColumnFieldTex;
      uniform vec4 uTankBoundsXZ;
      ${shader.fragmentShader}
    `.replace(
      '#include <dithering_fragment>',
      `
      vec2 rimUv = clamp((vSkirtWorldPos.xz - uTankBoundsXZ.xy) * uTankBoundsXZ.zw, 0.001, 0.999);
      vec4 rimCol = texture2D(uColumnFieldTex, rimUv);
      float rimBloom = rimCol.r;
      float rimSilt = rimCol.g;

      // Match biome sand hue smoothly down from the seafloor surface
      gl_FragColor.rgb *= uBiomeSandTint;

      // Blend top surface bloom/detritus tinting seamlessly over upper rim
      float rimInfluence = 1.0 - smoothstep(0.0, 0.35, vSkirtDepth);
      gl_FragColor.rgb *= mix(vec3(1.0), vec3(0.72, 0.88, 0.76), clamp(rimBloom * 0.75, 0.0, 0.68) * rimInfluence);
      vec3 rimDetritusTint = vec3(0.62, 0.52, 0.40);
      gl_FragColor.rgb = mix(gl_FragColor.rgb, gl_FragColor.rgb * rimDetritusTint, clamp(uDetritus * 0.75 + rimSilt * 0.18, 0.0, 0.68) * rimInfluence);

      // Subtle geological sub-sand sedimentary stratification and compacted moisture gradient
      float strataWave = sin(vSkirtWorldPos.y * 14.0 + sin(vSkirtWorldPos.x * 0.85 + vSkirtWorldPos.z * 0.65) * 1.4);
      float strataTint = 1.0 + strataWave * 0.045 * smoothstep(0.06, 0.45, vSkirtDepth);
      float depthCompaction = mix(1.0, 0.62, smoothstep(0.04, 0.88, vSkirtDepth));
      gl_FragColor.rgb *= strataTint * depthCompaction;

      #include <dithering_fragment>
      `
    );
  };

  const skirtMesh = new THREE.Mesh(skirtGeo, skirtMat);
  skirtMesh.name = 'sandTerrainSkirt';
  skirtMesh.frustumCulled = false;
  skirtMesh.receiveShadow = false;
  return skirtMesh;
}

/**
 * Synchronizes the closed perimeter cross-section skirt with the current sand terrain mesh vertices.
 * Executes with zero allocations for 60 FPS evolution.
 */
export function syncSandSkirtGeometry(
  topGeo: THREE.BufferGeometry,
  skirtGeo: THREE.BufferGeometry
): void {
  const binding = skirtGeo.userData?.skirtBinding as SandSkirtBinding | undefined;
  const topPosAttr = topGeo.attributes?.position as THREE.BufferAttribute | undefined;
  const skirtPosAttr = skirtGeo.attributes?.position as THREE.BufferAttribute | undefined;
  const skirtUvAttr = skirtGeo.attributes?.uv as THREE.BufferAttribute | undefined;
  if (!binding || !topPosAttr || !skirtPosAttr) return;

  const topArr = topPosAttr.array as Float32Array;
  const skirtArr = skirtPosAttr.array as Float32Array;
  const uvArr = skirtUvAttr ? (skirtUvAttr.array as Float32Array) : null;
  const { edgeTopIndices, edgeCount } = binding;

  let minZBot = SKIRT_BOTTOM_LOCAL_Z;

  for (let k = 0; k < edgeCount; k++) {
    const src3 = edgeTopIndices[k] * 3;
    const x = topArr[src3];
    const y = topArr[src3 + 1];
    const zTop = topArr[src3 + 2];
    const zBot = zTop - 0.12 < SKIRT_BOTTOM_LOCAL_Z ? zTop - 0.12 : SKIRT_BOTTOM_LOCAL_Z;
    if (zBot < minZBot) minZBot = zBot;

    const dstTop = k * 6;
    const dstBot = dstTop + 3;
    skirtArr[dstTop] = x;
    skirtArr[dstTop + 1] = y;
    skirtArr[dstTop + 2] = zTop;

    skirtArr[dstBot] = x;
    skirtArr[dstBot + 1] = y;
    skirtArr[dstBot + 2] = zBot;

    if (uvArr) {
      const vSpan = Math.max(0.02, (zTop - zBot) / 12.36);
      uvArr[k * 4 + 3] = 1.0 - vSpan;
    }
  }

  // Update the 4 bottom cap corners to match minimum floor depth
  const capBase3 = edgeCount * 6;
  skirtArr[capBase3 + 2] = minZBot;
  skirtArr[capBase3 + 5] = minZBot;
  skirtArr[capBase3 + 8] = minZBot;
  skirtArr[capBase3 + 11] = minZBot;

  skirtPosAttr.needsUpdate = true;
  if (skirtUvAttr) skirtUvAttr.needsUpdate = true;
}

