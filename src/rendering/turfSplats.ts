/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import * as THREE from 'three';
import { BenthicCausticUniforms, getNeutralColumnTexture } from './sandTexture';

export interface TurfSplatDescriptor {
  x: number;
  y: number;
  z: number;
  nx: number;
  ny: number;
  nz: number;
  yaw: number;
  scaleXZ: number;
  scaleY: number;
  seed: number;
  /**
   * Grass roles:
   *   0.0 = basal root-thatch & occlusion collar
   *   0.5 = mid-canopy multi-blade ribbon fan
   *   1.0 = tall sunlit crown arch blades
   * Moss roles:
   *   0.0 = substrate-hugging basal lichen/moss skirt mat
   *   0.5 = plump volumetric cushion lobe splat
   *   1.0 = fuzzy velvet crown lobe with oxygen pearl glints
   */
  layerRole: number;
  preferredW: number;
  bioStrength: number;
  spreadRadius: number;
  colorA: THREE.Color;
  colorB: THREE.Color;
}

export interface TurfSplatCloud {
  mesh: THREE.Mesh;
  material: THREE.ShaderMaterial;
  geometry: THREE.InstancedBufferGeometry;
  count: number;
  updateInstanceAnchor: (
    index: number,
    x: number,
    y: number,
    z: number,
    nx: number,
    ny: number,
    nz: number,
    scaleMod: number
  ) => void;
  commitAnchors: () => void;
  dispose: () => void;
}

const GLSL_TURF_CAUSTICS = `
  float hashTurf(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
  }

  vec2 hash2Turf(vec2 p) {
    return vec2(
      hashTurf(p),
      hashTurf(p + vec2(37.2, 91.7))
    );
  }

  float smoothNoiseTurf(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hashTurf(i);
    float b = hashTurf(i + vec2(1.0, 0.0));
    float c = hashTurf(i + vec2(0.0, 1.0));
    float d = hashTurf(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }

  float fbmTurf(vec2 p) {
    float v = 0.0;
    float amp = 0.55;
    for (int i = 0; i < 3; i++) {
      v += amp * smoothNoiseTurf(p);
      p = p * 2.05 + vec2(17.3, -11.9);
      amp *= 0.48;
    }
    return v;
  }

  // Returns (d1, edgeGap, cellIdHash) for smooth bryophyte rosettes & elongated blade cells
  vec3 voronoiTurf(vec2 p) {
    vec2 n = floor(p);
    vec2 f = fract(p);
    float d1 = 8.0;
    float d2 = 8.0;
    float id = 0.5;
    for (int j = -1; j <= 1; j++) {
      for (int i = -1; i <= 1; i++) {
        vec2 g = vec2(float(i), float(j));
        vec2 rnd = hash2Turf(n + g);
        vec2 r = g + (0.22 + 0.56 * rnd) - f;
        float d = dot(r, r);
        if (d < d1) {
          d2 = d1;
          d1 = d;
          id = rnd.x;
        } else if (d < d2) {
          d2 = d;
        }
      }
    }
    float s1 = sqrt(d1);
    float s2 = sqrt(d2);
    return vec3(s1, max(0.0, s2 - s1), id);
  }

  // Smooth C1 rosette dome height (no discontinuous cellId jumps inside heightfield)
  float mossRosetteHeight(vec2 p) {
    vec3 c = voronoiTurf(p);
    float edgeDome = smoothstep(0.0, 0.30, c.y);
    float coreStar = smoothstep(0.55, 0.05, c.x);
    return edgeDome * 0.65 + coreStar * 0.35;
  }

  float causticRibbonsTurf(vec2 p, float t) {
    vec2 uv1 = p * 0.46 + vec2(t * 0.14, t * 0.09);
    vec2 uv2 = p * 0.54 - vec2(t * 0.11, -t * 0.16);
    float n1 = smoothNoiseTurf(uv1);
    float n2 = smoothNoiseTurf(uv2);
    return pow(abs(sin(n1 * 6.28318 + n2 * 6.28318)), 3.0);
  }
`;

function populateInstanceBuffers(
  splats: TurfSplatDescriptor[]
): {
  count: number;
  instOriginArr: Float32Array;
  instNormalArr: Float32Array;
  instBasisArr: Float32Array;
  instColorAArr: Float32Array;
  instColorBArr: Float32Array;
  instMetaArr: Float32Array;
  baseScaleXZ: Float32Array;
  baseScaleY: Float32Array;
  originAttr: THREE.InstancedBufferAttribute;
  normalAttr: THREE.InstancedBufferAttribute;
  basisAttr: THREE.InstancedBufferAttribute;
} {
  const count = splats.length;
  const instOriginArr = new Float32Array(count * 3);
  const instNormalArr = new Float32Array(count * 3);
  const instBasisArr = new Float32Array(count * 4);
  const instColorAArr = new Float32Array(count * 3);
  const instColorBArr = new Float32Array(count * 3);
  const instMetaArr = new Float32Array(count * 4);
  const baseScaleXZ = new Float32Array(count);
  const baseScaleY = new Float32Array(count);

  for (let i = 0; i < count; i++) {
    const s = splats[i];
    const i3 = i * 3;
    const i4 = i * 4;

    instOriginArr[i3] = s.x;
    instOriginArr[i3 + 1] = s.y;
    instOriginArr[i3 + 2] = s.z;

    instNormalArr[i3] = s.nx;
    instNormalArr[i3 + 1] = s.ny;
    instNormalArr[i3 + 2] = s.nz;

    instBasisArr[i4] = s.yaw;
    instBasisArr[i4 + 1] = s.scaleXZ;
    instBasisArr[i4 + 2] = s.scaleY;
    instBasisArr[i4 + 3] = s.seed;

    baseScaleXZ[i] = s.scaleXZ;
    baseScaleY[i] = s.scaleY;

    instColorAArr[i3] = s.colorA.r;
    instColorAArr[i3 + 1] = s.colorA.g;
    instColorAArr[i3 + 2] = s.colorA.b;

    instColorBArr[i3] = s.colorB.r;
    instColorBArr[i3 + 1] = s.colorB.g;
    instColorBArr[i3 + 2] = s.colorB.b;

    instMetaArr[i4] = s.layerRole;
    instMetaArr[i4 + 1] = s.preferredW;
    instMetaArr[i4 + 2] = s.bioStrength;
    instMetaArr[i4 + 3] = s.spreadRadius;
  }

  const originAttr = new THREE.InstancedBufferAttribute(instOriginArr, 3);
  originAttr.setUsage(THREE.DynamicDrawUsage);
  const normalAttr = new THREE.InstancedBufferAttribute(instNormalArr, 3);
  normalAttr.setUsage(THREE.DynamicDrawUsage);
  const basisAttr = new THREE.InstancedBufferAttribute(instBasisArr, 4);
  basisAttr.setUsage(THREE.DynamicDrawUsage);

  return {
    count,
    instOriginArr,
    instNormalArr,
    instBasisArr,
    instColorAArr,
    instColorBArr,
    instMetaArr,
    baseScaleXZ,
    baseScaleY,
    originAttr,
    normalAttr,
    basisAttr,
  };
}

/**
 * Builds a true 3D 4-blade curved grass tuft template (real tapered ribbon geometry,
 * zero fragment-shader alpha-cutout `discard`) so grass splats have crisp anti-aliased
 * 3D silhouettes with zero temporal flickering or pixel noise up close.
 */
function buildCrossedGrassFinTemplate(): THREE.BufferGeometry {
  const segX = 2;
  const segY = 5;
  const bladeSpecs: ReadonlyArray<{
    yawOffset: number;
    radiusOffset: number;
    lenScale: number;
    leanScale: number;
    tone: number;
  }> = [
    { yawOffset: 0.0, radiusOffset: 0.035, lenScale: 0.80, leanScale: 0.72, tone: 0.18 },
    { yawOffset: 1.58, radiusOffset: 0.065, lenScale: 1.02, leanScale: 0.95, tone: 0.44 },
    { yawOffset: 3.16, radiusOffset: 0.082, lenScale: 0.90, leanScale: 1.15, tone: 0.70 },
    { yawOffset: 4.74, radiusOffset: 0.098, lenScale: 1.10, leanScale: 1.28, tone: 0.92 },
  ];

  const vertsPerBlade = (segX + 1) * (segY + 1);
  const trisPerBlade = segX * segY * 2;
  const totalVerts = vertsPerBlade * bladeSpecs.length;
  const totalIndices = trisPerBlade * 3 * bladeSpecs.length;

  const positions = new Float32Array(totalVerts * 3);
  const uvs = new Float32Array(totalVerts * 2);
  const aFinMeta = new Float32Array(totalVerts * 2); // [bladeYawOffset, bladeTone]
  const aBladeParams = new Float32Array(totalVerts * 3); // [radiusOffset, lenScale, leanScale]
  const indices = new Uint16Array(totalIndices);

  let vCursor = 0;
  let iCursor = 0;

  for (let b = 0; b < bladeSpecs.length; b++) {
    const spec = bladeSpecs[b];
    const baseVertexOffset = vCursor;

    for (let iy = 0; iy <= segY; iy++) {
      const v = iy / segY; // [0..1]
      for (let ix = 0; ix <= segX; ix++) {
        const u = (ix / segX) * 2.0 - 1.0; // [-1..1]
        const idx3 = vCursor * 3;
        const idx2 = vCursor * 2;

        positions[idx3] = u;
        positions[idx3 + 1] = v;
        positions[idx3 + 2] = 0.0;

        uvs[idx2] = u;
        uvs[idx2 + 1] = v;

        aFinMeta[idx2] = spec.yawOffset;
        aFinMeta[idx2 + 1] = spec.tone;

        aBladeParams[idx3] = spec.radiusOffset;
        aBladeParams[idx3 + 1] = spec.lenScale;
        aBladeParams[idx3 + 2] = spec.leanScale;
        vCursor++;
      }
    }

    const rowStride = segX + 1;
    for (let iy = 0; iy < segY; iy++) {
      for (let ix = 0; ix < segX; ix++) {
        const a = baseVertexOffset + iy * rowStride + ix;
        const bVert = a + 1;
        const c = a + rowStride;
        const d = c + 1;

        indices[iCursor++] = a;
        indices[iCursor++] = bVert;
        indices[iCursor++] = d;

        indices[iCursor++] = a;
        indices[iCursor++] = d;
        indices[iCursor++] = c;
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setAttribute('aFinMeta', new THREE.BufferAttribute(aFinMeta, 2));
  geo.setAttribute('aBladeParams', new THREE.BufferAttribute(aBladeParams, 3));
  geo.setIndex(new THREE.BufferAttribute(indices, 1));
  return geo;
}

/**
 * Creates a single-draw-call instanced Grass Blade-Cluster Splat Cloud.
 * Each splat renders 4 real 3D curved slender grass blades with smooth V-channel relief,
 * root-collar ambient occlusion, midrib sheen, backlit subsurface translucency,
 * benthic caustics, and hydrodynamic flow ripples — with zero alpha-cutout discard flicker.
 */
export function createGrassSplatCloud(
  splats: TurfSplatDescriptor[],
  benthicUniforms: BenthicCausticUniforms,
  sharedFlowUniform: { value: THREE.Vector3 },
  sharedNightGlowUniform: { value: number },
  sharedChronoLensUniform: { value: THREE.Vector4 } = { value: new THREE.Vector4(0, 0, 0, 5.2) },
  sharedChronoDataUniform: { value: THREE.Vector3 } = { value: new THREE.Vector3(0, 50.0, 28.0) }
): TurfSplatCloud {
  const buffers = populateInstanceBuffers(splats);
  const template = buildCrossedGrassFinTemplate();

  const geometry = new THREE.InstancedBufferGeometry();
  geometry.index = template.index;
  geometry.attributes.position = template.attributes.position;
  geometry.attributes.uv = template.attributes.uv;
  geometry.attributes.aFinMeta = template.attributes.aFinMeta;
  geometry.attributes.aBladeParams = template.attributes.aBladeParams;
  geometry.instanceCount = Math.max(1, buffers.count);

  geometry.setAttribute('aInstOrigin', buffers.originAttr);
  geometry.setAttribute('aInstNormal', buffers.normalAttr);
  geometry.setAttribute('aInstBasis', buffers.basisAttr);
  geometry.setAttribute('aInstColorA', new THREE.InstancedBufferAttribute(buffers.instColorAArr, 3));
  geometry.setAttribute('aInstColorB', new THREE.InstancedBufferAttribute(buffers.instColorBArr, 3));
  geometry.setAttribute('aInstMeta', new THREE.InstancedBufferAttribute(buffers.instMetaArr, 4));

  const material = new THREE.ShaderMaterial({
    uniforms: {
      uTime: benthicUniforms.uTime,
      uCausticStrength: benthicUniforms.uCausticStrength,
      uTurbidity: benthicUniforms.uTurbidity,
      uClarity: benthicUniforms.uClarity,
      uBiomeRockTint: benthicUniforms.uBiomeRockTint ?? { value: new THREE.Color(1, 1, 1) },
      uBiomeCausticTint: benthicUniforms.uBiomeCausticTint ?? { value: new THREE.Color(0.35, 0.78, 0.98) },
      uColumnFieldTex: benthicUniforms.uColumnFieldTex ?? { value: getNeutralColumnTexture() },
      uTankBoundsXZ: benthicUniforms.uTankBoundsXZ ?? { value: new THREE.Vector4(-14.1, -6.1, 1 / 28.2, 1 / 12.2) },
      uFlowVec: sharedFlowUniform,
      uNightGlow: sharedNightGlowUniform,
      uChronoLens: sharedChronoLensUniform,
      uChronoLensData: sharedChronoDataUniform,
      uLightDir: { value: new THREE.Vector3(0.22, 0.96, 0.18).normalize() },
    },
    side: THREE.DoubleSide,
    transparent: false,
    depthWrite: true,
    vertexShader: `
      attribute vec2 aFinMeta;     // [bladeYawOffset, bladeTone]
      attribute vec3 aBladeParams; // [radiusOffset, lenScale, leanScale]
      attribute vec3 aInstOrigin;
      attribute vec3 aInstNormal;
      attribute vec4 aInstBasis;   // [yaw, scaleXZ, scaleY, seed]
      attribute vec3 aInstColorA;
      attribute vec3 aInstColorB;
      attribute vec4 aInstMeta;    // [layerRole, preferredW, bioStrength, spreadRadius]

      uniform float uTime;
      uniform vec3 uFlowVec;
      uniform vec4 uChronoLens;      // [x, y, z, radius]
      uniform vec3 uChronoLensData;  // [active, currentW, offsetW]

      varying vec2 vUv;
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      varying vec3 vBladeRight;
      varying vec3 vColorA;
      varying vec3 vColorB;
      varying vec4 vMeta;
      varying float vSeed;
      varying float vBladeTone;
      varying float vChronoInfl;

      void main() {
        vUv = uv;
        vColorA = aInstColorA;
        vColorB = aInstColorB;
        vMeta = aInstMeta;
        vSeed = aInstBasis.w;
        vBladeTone = aFinMeta.y;

        float yaw = aInstBasis.x + aFinMeta.x;
        float sXZ = aInstBasis.y;
        float sY = aInstBasis.z;
        float layerRole = aInstMeta.x;
        float seed = aInstBasis.w;

        // 4D Chrono-Lens localized temporal swell & biome resonance
        float chronoInfl = 0.0;
        float chronoScale = 1.0;
        if (uChronoLensData.x > 0.5) {
          float lensDist = length(aInstOrigin - uChronoLens.xyz);
          chronoInfl = smoothstep(uChronoLens.w, uChronoLens.w * 0.22, lensDist);
          float localW = mod(uChronoLensData.y + uChronoLensData.z * chronoInfl + 100.0, 100.0);
          float dw = abs(localW - aInstMeta.y);
          dw = min(dw, 100.0 - dw);
          float localPresence = mix(0.68, 1.0, exp(-(dw * dw) / (2.0 * 32.0 * 32.0)));
          chronoScale = mix(1.0, (0.76 + 0.34 * localPresence), chronoInfl);
        }
        vChronoInfl = chronoInfl;

        // Layer role shapes dimensions & spatial ring offset so splats expand tufts instead of Z-fighting at center
        float roleWidthMul = layerRole < 0.25 ? 1.18 : (layerRole > 0.75 ? 0.96 : 1.04);
        float roleHeightMul = layerRole < 0.25 ? 0.42 : (layerRole > 0.75 ? 0.94 : 0.72);
        float roleLeanMul = layerRole < 0.25 ? 1.38 : (layerRole > 0.75 ? 1.12 : 0.92);
        float clusterRing = layerRole < 0.25 ? 0.11 : (layerRole > 0.75 ? 0.17 : 0.14);

        float bladeLength = sY * roleHeightMul * aBladeParams.y * chronoScale;
        float u = position.x; // [-1, 1]
        float v = position.y; // [0, 1]

        // Smooth botanical ribbon taper (keeps tip readable without sub-pixel triangle noise)
        float halfW = mix(0.052, 0.010, pow(v, 1.48)) * sXZ * roleWidthMul * (0.88 + 0.12 * chronoScale);

        // Orthonormal frame anchored to seabed normal
        vec3 safeNormal = length(aInstNormal) > 0.001 ? normalize(aInstNormal) : vec3(0.0, 1.0, 0.0);
        vec3 upDir = normalize(mix(safeNormal, vec3(0.0, 1.0, 0.0), 0.86));
        vec3 refAxis = abs(upDir.y) > 0.95 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 1.0, 0.0);
        vec3 basisRight = normalize(cross(refAxis, upDir));
        vec3 basisFwd = normalize(cross(upDir, basisRight));

        // Offset splat cluster center along instance yaw so layered splats never stack on exact same root point
        float cInst = cos(aInstBasis.x);
        float sInst = sin(aInstBasis.x);
        vec3 clusterOffset = (basisRight * cInst + basisFwd * sInst) * (clusterRing * (0.65 + 0.35 * aInstMeta.w));

        float cy = cos(yaw);
        float sy = sin(yaw);
        vec3 rightVec = basisRight * cy + basisFwd * sy;
        vec3 fwdVec = -basisRight * sy + basisFwd * cy;

        float bendPower = pow(v, 1.52);
        float leanDist = bendPower * (0.14 + 0.12 * aInstMeta.w) * aBladeParams.z * roleLeanMul;
        float vCup = -abs(u) * abs(u) * halfW * 0.28;

        // Traveling underwater current wave coherent with meadowGrassMesh
        float phase = aInstOrigin.x * 0.85 + aInstOrigin.z * 0.62 + seed * 0.35 + aFinMeta.y * 0.45;
        float wave1 = sin(uTime * 1.55 + phase + v * 1.85);
        float wave2 = cos(uTime * 1.18 - phase * 0.65 + v * 1.45);
        float swayScale = bendPower * (layerRole < 0.25 ? 0.045 : 0.145);

        vec3 localPos = clusterOffset
                      + fwdVec * (aBladeParams.x * sXZ + leanDist + vCup)
                      + rightVec * (u * halfW)
                      + upDir * (v * bladeLength - 0.025);

        vec3 worldPos = aInstOrigin + localPos;
        worldPos.x += wave1 * swayScale + uFlowVec.x * bendPower * 0.42;
        worldPos.z += wave2 * swayScale * 0.74 + uFlowVec.z * bendPower * 0.42;
        worldPos.y -= min(bladeLength * 0.15, abs(wave1) * swayScale * 0.18);

        vWorldPos = (modelMatrix * vec4(worldPos, 1.0)).xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * (fwdVec + upDir * (0.28 + 0.34 * bendPower) + rightVec * (u * 0.26)));
        vBladeRight = normalize(mat3(modelMatrix) * rightVec);

        gl_Position = projectionMatrix * viewMatrix * vec4(vWorldPos, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uCausticStrength;
      uniform float uTurbidity;
      uniform float uClarity;
      uniform vec3 uBiomeRockTint;
      uniform vec3 uBiomeCausticTint;
      uniform sampler2D uColumnFieldTex;
      uniform vec4 uTankBoundsXZ;
      uniform float uNightGlow;
      uniform vec3 uLightDir;

      varying vec2 vUv;
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      varying vec3 vBladeRight;
      varying vec3 vColorA;
      varying vec3 vColorB;
      varying vec4 vMeta;
      varying float vSeed;
      varying float vBladeTone;
      varying float vChronoInfl;

      ${GLSL_TURF_CAUSTICS}

      void main() {
        float qU = vUv.x; // [-1, 1] across blade width
        float qV = vUv.y; // [0, 1] root to tip
        float layerRole = vMeta.x;
        float bioStrength = vMeta.z;

        // Ambient occlusion & natural chlorophyll gradient
        float rootAO = smoothstep(0.0, 0.34, qV);
        vec3 baseCol = mix(vColorA * 0.56, vColorA, rootAO);
        vec3 tipCol = mix(vColorB, vColorB * vec3(1.10, 1.06, 0.88), vBladeTone * 0.42);
        vec3 grassCol = mix(baseCol, tipCol, smoothstep(0.10, 0.92, qV));

        // Basal collar gets smooth warm olive-brown richness
        if (layerRole < 0.25) {
          float thatchTone = smoothNoiseTurf(vec2(vBladeTone * 3.0 + qU * 0.8, qV * 2.5) + vSeed);
          grassCol = mix(grassCol * vec3(0.78, 0.74, 0.58), grassCol * 0.90, thatchTone);
        }

        // Band-limited grass blade anatomy: central midrib + smooth single flanking vein pair
        float midribHighlight = exp(-pow(qU * 2.8, 2.0)) * (1.0 - qV * 0.35);
        float veinPhase = qU * 3.14159265 * 2.0;
        float veinFade = 1.0 - smoothstep(0.55, 1.50, fwidth(veinPhase));
        float flankVeins = mix(0.5, pow(max(0.0, cos(veinPhase) * 0.5 + 0.5), 2.0), veinFade);
        float marginShade = smoothstep(0.68, 1.0, abs(qU)) * 0.14;

        grassCol *= (0.94 + flankVeins * 0.06 - marginShade);
        grassCol += tipCol * (midribHighlight * 0.14);

        // Smooth V-channel analytical blade normal (anti-aliased at distance via veinFade)
        vec3 N = normalize(vWorldNormal);
        if (!gl_FrontFacing) N = -N;
        float dMidrib = -2.0 * (qU * 2.1) * exp(-pow(qU * 2.1, 2.0));
        float tiltU = (-qU * 0.24 + dMidrib * 0.12 * veinFade) * (1.0 - rootAO * 0.20);
        N = normalize(N - normalize(vBladeRight) * tiltU);
        vec3 V = normalize(cameraPosition - vWorldPos);
        vec3 L = normalize(uLightDir);

        float ndotl = max(0.0, dot(N, L));
        float wrapDiffuse = max(0.0, (dot(N, L) + 0.40) / 1.40);
        float backLight = pow(max(0.0, dot(V, -L + N * 0.38)), 2.2);
        float fresnel = pow(1.0 - max(0.0, dot(N, V)), 2.4);
        vec3 H = normalize(L + V);
        // Broad satin sheen avoids harsh single-pixel specular flickering on thin swaying blades
        float cuticleSpec = pow(max(0.0, dot(N, H)), 12.0) * (0.04 + 0.05 * midribHighlight);

        vec3 litCol = grassCol * (0.44 + 0.60 * mix(ndotl, wrapDiffuse, 0.35));
        vec3 sssTint = mix(vColorB, vec3(0.68, 0.96, 0.32), 0.45);
        litCol += sssTint * (backLight * 0.38 * (0.35 + 0.65 * qV));
        litCol += tipCol * (fresnel * 0.18) + vec3(0.85, 0.98, 0.90) * cuticleSpec;

        // Benthic column shading & overhead caustics
        vec2 colUv = clamp((vWorldPos.xz - uTankBoundsXZ.xy) * uTankBoundsXZ.zw, 0.001, 0.999);
        vec4 colSample = texture2D(uColumnFieldTex, colUv);
        float bloomShade = colSample.r;
        float siltShade = colSample.g;

        litCol *= mix(vec3(1.0), uBiomeRockTint, 0.26);
        litCol *= mix(vec3(1.0), vec3(0.84, 0.94, 0.86), clamp(bloomShade * 0.42, 0.0, 0.40));

        float cPat = causticRibbonsTurf(vWorldPos.xz + vWorldPos.yy * 0.22, uTime * 0.8);
        float cAtt = (1.0 - uTurbidity * 0.62) * uCausticStrength * uClarity;
        cAtt *= clamp(1.0 - bloomShade * 0.65 - siltShade * 0.40, 0.20, 1.0);
        litCol += uBiomeCausticTint * (cPat * cAtt * 0.20 * (0.28 + 0.72 * qV));

        // Subtle nocturnal bioluminescence near upper crown blades
        float bioPulse = 0.85 + 0.15 * sin(uTime * 1.4 + vSeed * 0.9);
        float tipGlow = smoothstep(0.35, 1.0, qV);
        litCol += litCol * (bioStrength * (0.14 + 0.86 * uNightGlow) * tipGlow * bioPulse * 0.60);

        // Subtle cyan-violet temporal shimmer when illuminated by 4D Chrono-Lens portal
        litCol += vec3(0.38, 0.78, 0.98) * (vChronoInfl * tipGlow * 0.20);

        gl_FragColor = vec4(litCol, 1.0);
      }
    `,
  });

  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'seabed_grass_splats';
  mesh.frustumCulled = false;
  mesh.castShadow = false;
  mesh.receiveShadow = true;

  return {
    mesh,
    material,
    geometry,
    count: buffers.count,
    updateInstanceAnchor: (index, x, y, z, nx, ny, nz, scaleMod) => {
      if (index < 0 || index >= buffers.count) return;
      const i3 = index * 3;
      const i4 = index * 4;
      buffers.instOriginArr[i3] = x;
      buffers.instOriginArr[i3 + 1] = y;
      buffers.instOriginArr[i3 + 2] = z;

      buffers.instNormalArr[i3] = nx;
      buffers.instNormalArr[i3 + 1] = ny;
      buffers.instNormalArr[i3 + 2] = nz;

      buffers.instBasisArr[i4 + 1] = buffers.baseScaleXZ[index] * scaleMod;
      buffers.instBasisArr[i4 + 2] = buffers.baseScaleY[index] * scaleMod;
    },
    commitAnchors: () => {
      buffers.originAttr.needsUpdate = true;
      buffers.normalAttr.needsUpdate = true;
      buffers.basisAttr.needsUpdate = true;
    },
    dispose: () => {
      geometry.dispose();
      template.dispose();
      material.dispose();
    },
  };
}

/**
 * Builds a subdivided quad [-1..1] x [-1..1] so moss cushion skirts can gently dome
 * over uneven terrain while volumetric lobes orient cleanly toward the camera.
 */
function buildMossSplatQuadTemplate(): THREE.BufferGeometry {
  const seg = 2;
  const side = seg + 1;
  const positions = new Float32Array(side * side * 3);
  const uvs = new Float32Array(side * side * 2);
  const indices: number[] = [];

  let cursor = 0;
  for (let iy = 0; iy <= seg; iy++) {
    const v = (iy / seg) * 2.0 - 1.0;
    for (let ix = 0; ix <= seg; ix++) {
      const u = (ix / seg) * 2.0 - 1.0;
      positions[cursor * 3] = u;
      positions[cursor * 3 + 1] = v;
      positions[cursor * 3 + 2] = 0.0;
      uvs[cursor * 2] = u;
      uvs[cursor * 2 + 1] = v;
      cursor++;
    }
  }

  for (let iy = 0; iy < seg; iy++) {
    for (let ix = 0; ix < seg; ix++) {
      const a = iy * side + ix;
      const b = a + 1;
      const c = a + side;
      const d = c + 1;
      indices.push(a, b, d, a, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return geo;
}

/**
 * Creates a single-draw-call instanced Volumetric Velvet Sea-Moss Splat Cloud.
 * Combines substrate-hugging basal moss skirts with softly billboarded multi-lobe
 * velvet cushions, procedural bryophyte filament bump normals, grazing Fresnel rim fuzz,
 * and glistening oxygen micro-pearls.
 */
export function createMossSplatCloud(
  splats: TurfSplatDescriptor[],
  benthicUniforms: BenthicCausticUniforms,
  sharedFlowUniform: { value: THREE.Vector3 },
  sharedNightGlowUniform: { value: number },
  sharedChronoLensUniform: { value: THREE.Vector4 } = { value: new THREE.Vector4(0, 0, 0, 5.2) },
  sharedChronoDataUniform: { value: THREE.Vector3 } = { value: new THREE.Vector3(0, 50.0, 28.0) }
): TurfSplatCloud {
  const buffers = populateInstanceBuffers(splats);
  const template = buildMossSplatQuadTemplate();

  const geometry = new THREE.InstancedBufferGeometry();
  geometry.index = template.index;
  geometry.attributes.position = template.attributes.position;
  geometry.attributes.uv = template.attributes.uv;
  geometry.instanceCount = Math.max(1, buffers.count);

  geometry.setAttribute('aInstOrigin', buffers.originAttr);
  geometry.setAttribute('aInstNormal', buffers.normalAttr);
  geometry.setAttribute('aInstBasis', buffers.basisAttr);
  geometry.setAttribute('aInstColorA', new THREE.InstancedBufferAttribute(buffers.instColorAArr, 3));
  geometry.setAttribute('aInstColorB', new THREE.InstancedBufferAttribute(buffers.instColorBArr, 3));
  geometry.setAttribute('aInstMeta', new THREE.InstancedBufferAttribute(buffers.instMetaArr, 4));

  const material = new THREE.ShaderMaterial({
    uniforms: {
      uTime: benthicUniforms.uTime,
      uCausticStrength: benthicUniforms.uCausticStrength,
      uTurbidity: benthicUniforms.uTurbidity,
      uClarity: benthicUniforms.uClarity,
      uBiomeRockTint: benthicUniforms.uBiomeRockTint ?? { value: new THREE.Color(1, 1, 1) },
      uBiomeCausticTint: benthicUniforms.uBiomeCausticTint ?? { value: new THREE.Color(0.35, 0.78, 0.98) },
      uColumnFieldTex: benthicUniforms.uColumnFieldTex ?? { value: getNeutralColumnTexture() },
      uTankBoundsXZ: benthicUniforms.uTankBoundsXZ ?? { value: new THREE.Vector4(-14.1, -6.1, 1 / 28.2, 1 / 12.2) },
      uFlowVec: sharedFlowUniform,
      uNightGlow: sharedNightGlowUniform,
      uChronoLens: sharedChronoLensUniform,
      uChronoLensData: sharedChronoDataUniform,
      uLightDir: { value: new THREE.Vector3(0.22, 0.96, 0.18).normalize() },
    },
    side: THREE.DoubleSide,
    transparent: false,
    depthWrite: true,
    vertexShader: `
      attribute vec3 aInstOrigin;
      attribute vec3 aInstNormal;
      attribute vec4 aInstBasis;   // [yaw, scaleXZ, scaleY, seed]
      attribute vec3 aInstColorA;
      attribute vec3 aInstColorB;
      attribute vec4 aInstMeta;    // [layerRole, preferredW, bioStrength, spreadRadius]

      uniform float uTime;
      uniform vec3 uFlowVec;
      uniform vec4 uChronoLens;      // [x, y, z, radius]
      uniform vec3 uChronoLensData;  // [active, currentW, offsetW]

      varying vec2 vUv;
      varying vec3 vWorldPos;
      varying vec3 vTerrainNormal;
      varying vec3 vAxisRight;
      varying vec3 vAxisUp;
      varying vec3 vAxisFwd;
      varying vec3 vColorA;
      varying vec3 vColorB;
      varying vec4 vMeta;
      varying float vSeed;
      varying float vChronoInfl;

      void main() {
        vUv = uv;
        vColorA = aInstColorA;
        vColorB = aInstColorB;
        vMeta = aInstMeta;
        vSeed = aInstBasis.w;

        float yaw = aInstBasis.x;
        float sXZ = aInstBasis.y;
        float sY = aInstBasis.z;
        float layerRole = aInstMeta.x;
        float seed = aInstBasis.w;
        float spread = aInstMeta.w;

        float chronoInfl = 0.0;
        float chronoScale = 1.0;
        if (uChronoLensData.x > 0.5) {
          float lensDist = length(aInstOrigin - uChronoLens.xyz);
          chronoInfl = smoothstep(uChronoLens.w, uChronoLens.w * 0.22, lensDist);
          float localW = mod(uChronoLensData.y + uChronoLensData.z * chronoInfl + 100.0, 100.0);
          float dw = abs(localW - aInstMeta.y);
          dw = min(dw, 100.0 - dw);
          float localPresence = mix(0.68, 1.0, exp(-(dw * dw) / (2.0 * 32.0 * 32.0)));
          chronoScale = mix(1.0, (0.78 + 0.32 * localPresence), chronoInfl);
        }
        vChronoInfl = chronoInfl;
        sXZ *= (0.9 + 0.1 * chronoScale);
        sY *= chronoScale;

        vec3 terrainN = length(aInstNormal) > 0.001 ? normalize(aInstNormal) : vec3(0.0, 1.0, 0.0);
        vTerrainNormal = terrainN;

        vec3 refAxis = abs(terrainN.y) > 0.95 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 0.0, 1.0);
        vec3 tRight = normalize(cross(refAxis, terrainN));
        vec3 tFwd = normalize(cross(terrainN, tRight));

        float cy = cos(yaw);
        float sy = sin(yaw);
        vec3 rotRight = tRight * cy + tFwd * sy;
        vec3 rotFwd = -tRight * sy + tFwd * cy;

        float u = position.x; // [-1, 1]
        float v = position.y; // [-1, 1]
        float r2 = clamp(u * u + v * v, 0.0, 2.0);

        vec3 worldPos;

        if (layerRole < 0.25) {
          // Basal substrate-hugging moss/lichen skirt mat with gentle center dome
          float rad = sXZ * 0.44;
          float domeLift = (1.0 - clamp(r2 * 0.65, 0.0, 1.0)) * 0.055 * sY - 0.015;
          worldPos = aInstOrigin
                   + rotRight * (u * rad)
                   + rotFwd * (v * rad)
                   + terrainN * domeLift;
          vAxisRight = rotRight;
          vAxisUp = rotFwd;
          vAxisFwd = terrainN;
        } else {
          // Volumetric terrain-locked velvet moss cushion lobe (fixed world orientation so camera pans never spin textures!)
          float lobeLift = (layerRole > 0.75 ? 0.15 : 0.09) * sY;
          vec3 lobeCenter = aInstOrigin
                          + rotRight * (spread * sXZ)
                          + terrainN * lobeLift;

          // Gentle hydrodynamic micro-sway
          float shimmer = sin(uTime * 1.4 + seed * 1.3 + aInstOrigin.x) * 0.010 * smoothstep(0.35, 1.0, layerRole);
          lobeCenter.x += shimmer + uFlowVec.x * 0.035 * layerRole;
          lobeCenter.z += shimmer * 0.7 + uFlowVec.z * 0.035 * layerRole;

          // Seeded pitched dome orientations (crossed mound facets around cushion center)
          float tiltAngle = layerRole > 0.75 ? 0.62 : 0.46;
          float cTilt = cos(tiltAngle);
          float sTilt = sin(tiltAngle);
          vec3 lobeNormal = normalize(terrainN * cTilt + rotFwd * sTilt);
          vec3 lobeUp = normalize(cross(lobeNormal, rotRight));

          float puffRadius = sXZ * (layerRole > 0.75 ? 0.25 : 0.30);
          float puffHeight = sY * (layerRole > 0.75 ? 0.23 : 0.26);
          float centerDomeLift = (1.0 - clamp(r2 * 0.55, 0.0, 1.0)) * 0.05 * sY;

          worldPos = lobeCenter
                   + rotRight * (u * puffRadius)
                   + lobeUp * (v * puffHeight)
                   + lobeNormal * centerDomeLift;

          vAxisRight = rotRight;
          vAxisUp = lobeUp;
          vAxisFwd = lobeNormal;
        }

        vWorldPos = (modelMatrix * vec4(worldPos, 1.0)).xyz;
        gl_Position = projectionMatrix * viewMatrix * vec4(vWorldPos, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uCausticStrength;
      uniform float uTurbidity;
      uniform float uClarity;
      uniform vec3 uBiomeRockTint;
      uniform vec3 uBiomeCausticTint;
      uniform sampler2D uColumnFieldTex;
      uniform vec4 uTankBoundsXZ;
      uniform float uNightGlow;
      uniform vec3 uLightDir;

      varying vec2 vUv;
      varying vec3 vWorldPos;
      varying vec3 vTerrainNormal;
      varying vec3 vAxisRight;
      varying vec3 vAxisUp;
      varying vec3 vAxisFwd;
      varying vec3 vColorA;
      varying vec3 vColorB;
      varying vec4 vMeta;
      varying float vSeed;
      varying float vChronoInfl;

      ${GLSL_TURF_CAUSTICS}

      void main() {
        vec2 p = vUv; // [-1, 1]^2
        float r = length(p);
        float ang = atan(p.y, p.x);
        float layerRole = vMeta.x;
        float bioStrength = vMeta.z;

        // Clean scalloped bryophyte tuft silhouette (zero stochastic 44x44 stipple cutouts!)
        float macroLobe = sin(ang * 5.0 + vSeed * 1.7) * 0.09 + cos(ang * 9.0 - vSeed * 2.3) * 0.05;
        float softContour = smoothNoiseTurf(p * 3.5 + vec2(vSeed * 0.37, -vSeed * 0.29)) - 0.5;
        float bristleRim = sin(ang * 18.0 + softContour * 4.0) * 0.025;

        float effRadius = layerRole < 0.25
          ? (0.90 + macroLobe + softContour * 0.16 + bristleRim)
          : (0.86 + macroLobe * 0.75 + softContour * 0.14 + bristleRim);

        float rimDist = effRadius - r;
        float fuzzMask = smoothstep(-0.02, 0.08, rimDist);

        if (fuzzMask < 0.36) discard;

        // Smooth C1 volumetric cushion hemisphere normal + analytical rosette relief (no noisy dFdx jumps!)
        float rClamped = clamp(r / max(0.25, effRadius), 0.0, 1.0);
        float domeZ = sqrt(max(0.08, 1.0 - rClamped * rClamped * 0.85));

        vec2 rosetteUv = p * 5.5 + vec2(vSeed * 0.41, -vSeed * 0.31);
        float rosetteFade = 1.0 - smoothstep(0.32, 0.85, max(fwidth(rosetteUv.x), fwidth(rosetteUv.y)));
        vec3 tuftCell = voronoiTurf(rosetteUv);
        float hC = mossRosetteHeight(rosetteUv);
        float hX = mossRosetteHeight(rosetteUv + vec2(0.06, 0.0));
        float hY = mossRosetteHeight(rosetteUv + vec2(0.0, 0.06));
        float dRx = (hX - hC) * 4.0 * rosetteFade;
        float dRy = (hY - hC) * 4.0 * rosetteFade;

        vec3 N;
        if (layerRole < 0.25) {
          N = normalize(vTerrainNormal * 1.15 + vAxisRight * (p.x * 0.34 - dRx * 0.35) + vAxisUp * (p.y * 0.34 - dRy * 0.35));
        } else {
          N = normalize(
            vAxisRight * (p.x * 0.85 - dRx * 0.42)
            + vAxisUp * (p.y * 0.85 - dRy * 0.42)
            + vAxisFwd * domeZ
          );
          if (!gl_FrontFacing) N = -N;
          N = normalize(mix(N, vTerrainNormal, 0.22));
        }

        vec3 V = normalize(cameraPosition - vWorldPos);
        vec3 L = normalize(uLightDir);

        float rosetteDome = mix(0.65, hC, rosetteFade);
        float rosetteCenterHighlight = mix(0.5, smoothstep(0.42, 0.04, tuftCell.x), rosetteFade);
        float macroWash = smoothNoiseTurf(p * 4.0 + vec2(vSeed * 0.71, vSeed * 0.19));

        float cushionAO = layerRole < 0.25
          ? smoothstep(0.0, 0.72, rClamped) * 0.35 + 0.54
          : smoothstep(0.98, 0.15, rClamped) * 0.42 + 0.58;

        float topLightBias = clamp(dot(N, vec3(0.0, 1.0, 0.0)) * 0.5 + 0.5, 0.0, 1.0);
        vec3 mossCol = mix(
          vColorA * (0.76 + tuftCell.z * 0.14),
          vColorB,
          clamp(macroWash * 0.32 + rosetteCenterHighlight * 0.34 + topLightBias * 0.34, 0.0, 1.0)
        );
        mossCol *= cushionAO * (0.86 + rosetteDome * 0.20);

        // Diffuse + soft subsurface green cushion bounce + fuzzy grazing Fresnel velvet halo + wet leaflet specular
        float ndotl = max(0.0, dot(N, L));
        float wrapDiffuse = max(0.0, (dot(N, L) + 0.42) / 1.42);
        float velvetFresnel = pow(1.0 - max(0.0, dot(N, V)), 1.75);
        vec3 H = normalize(L + V);
        float leafletSpec = pow(max(0.0, dot(N, H)), 28.0) * (0.08 + 0.14 * rosetteCenterHighlight);

        vec3 litCol = mossCol * (0.40 + 0.68 * mix(ndotl, wrapDiffuse, 0.45));
        litCol += mix(vColorB, vec3(0.75, 0.96, 0.42), 0.32) * (velvetFresnel * (0.34 + 0.20 * layerRole));
        litCol += mix(vColorB, vec3(0.90, 1.0, 0.92), 0.45) * leafletSpec;

        // Tiny sunlit photosynthetic oxygen micro-pearls glistening on upper velvet crown splats
        if (layerRole > 0.70) {
          vec2 cellUv = p * 8.0 + vec2(vSeed * 0.43, -vSeed * 0.27);
          vec2 cellF = fract(cellUv) - 0.5;
          float cellRand = hashTurf(floor(cellUv));
          float bubbleDist = length(cellF);
          float hasBubble = step(0.86, cellRand) * smoothstep(0.75, 0.20, rClamped) * step(0.35, topLightBias);
          float pearlGlint = smoothstep(0.22, 0.04, bubbleDist) * hasBubble;
          litCol += vec3(0.72, 0.98, 0.88) * pearlGlint * 0.42;
        }

        // Benthic column field & overhead caustics
        vec2 colUv = clamp((vWorldPos.xz - uTankBoundsXZ.xy) * uTankBoundsXZ.zw, 0.001, 0.999);
        vec4 colSample = texture2D(uColumnFieldTex, colUv);
        float bloomShade = colSample.r;
        float siltShade = colSample.g;

        litCol *= mix(vec3(1.0), uBiomeRockTint, 0.28);
        litCol *= mix(vec3(1.0), vec3(0.84, 0.94, 0.86), clamp(bloomShade * 0.42, 0.0, 0.40));

        float cPat = causticRibbonsTurf(vWorldPos.xz + vWorldPos.yy * 0.20, uTime * 0.8);
        float cAtt = (1.0 - uTurbidity * 0.62) * uCausticStrength * uClarity;
        cAtt *= clamp(1.0 - bloomShade * 0.65 - siltShade * 0.40, 0.20, 1.0);
        litCol += uBiomeCausticTint * (cPat * cAtt * 0.22 * (0.35 + 0.65 * topLightBias));

        // Subtle nocturnal bioluminescence across velvet tips
        float bioPulse = 0.86 + 0.14 * sin(uTime * 1.45 + vSeed * 0.95);
        litCol += mix(vColorB, uBiomeCausticTint, 0.25) * (bioStrength * (0.14 + 0.86 * uNightGlow) * velvetFresnel * bioPulse * 0.85);

        // Temporal Chrono-Lens velvet tip shimmer
        litCol += vec3(0.45, 0.72, 1.0) * (vChronoInfl * velvetFresnel * 0.28);

        gl_FragColor = vec4(litCol, 1.0);
      }
    `,
  });

  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'seabed_moss_splats';
  mesh.frustumCulled = false;
  mesh.castShadow = false;
  mesh.receiveShadow = true;

  return {
    mesh,
    material,
    geometry,
    count: buffers.count,
    updateInstanceAnchor: (index, x, y, z, nx, ny, nz, scaleMod) => {
      if (index < 0 || index >= buffers.count) return;
      const i3 = index * 3;
      const i4 = index * 4;
      buffers.instOriginArr[i3] = x;
      buffers.instOriginArr[i3 + 1] = y;
      buffers.instOriginArr[i3 + 2] = z;

      buffers.instNormalArr[i3] = nx;
      buffers.instNormalArr[i3 + 1] = ny;
      buffers.instNormalArr[i3 + 2] = nz;

      buffers.instBasisArr[i4 + 1] = buffers.baseScaleXZ[index] * scaleMod;
      buffers.instBasisArr[i4 + 2] = buffers.baseScaleY[index] * scaleMod;
    },
    commitAnchors: () => {
      buffers.originAttr.needsUpdate = true;
      buffers.normalAttr.needsUpdate = true;
      buffers.basisAttr.needsUpdate = true;
    },
    dispose: () => {
      geometry.dispose();
      template.dispose();
      material.dispose();
    },
  };
}
