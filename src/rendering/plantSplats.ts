/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import * as THREE from 'three';
import { GLSL_SMOOTH_MATH, GLSL_CEL_SHADING } from './smoothMath';
import { createEmptyFloraRodUniforms } from './plantShaders';
import { PLANT_ROD_NODE_COUNT } from '../core/physics/FloraRodSolver';

export type PlantLeafType =
  | 0 // Cabomba / Fanwort fine capillary feather fan
  | 1 // Kelp / Laminaria corrugated blade splat
  | 2 // Amazon Sword / Cryptocoryne broad lanceolate leaf with midrib
  | 3 // Coral polyp / tentacles disc splat
  | 4 // Fleshy gorgonian verruca bud
  | 5 // Fenestrated lace leaf / Gorgonian anastomosing lattice
  | 6 // Iridescent helical membrane sail / xenobotanical wing
  | 7; // Bioluminescent fungal gill / siphon umbrella bell

export interface SplatDescriptor {
  position: THREE.Vector3;
  direction: THREE.Vector3; // Tangent (leaf pointing direction)
  normal: THREE.Vector3;    // Upward / outward leaf normal
  width: number;
  length: number;
  leafType: PlantLeafType;
  curl: number;            // Curvature / arch factor
  phyllotaxisIndex: number;
  ageOffset: number;       // Staggered maturity [0, 1]
}

export interface PlantSplatSystemOptions {
  splats: SplatDescriptor[];
  baseColor: THREE.Color;
  midColor: THREE.Color;
  tipColor: THREE.Color;
  senescentColor?: THREE.Color;
  subsurfaceColor?: THREE.Color;
  minY?: number;
  maxY?: number;
  swayStrength?: number;
  // Procedural genome & shader DNA parameters (all optional for full backward compatibility)
  bioluminescence?: number; // [0..1] nocturnal / abyssal glow intensity
  iridescence?: number;     // [0..1] thin-film Fresnel hue shift
  fenestration?: number;    // [0..1] lacy perforation intensity
  serration?: number;       // [0..1] ruffled/toothed margin modulation
  veinGlow?: number;        // [0..1] glowing vascular rib prominence
  pulseSpeed?: number;      // [0.5..4.0] bioluminescent wave frequency
  rootOrigin?: THREE.Vector3;
}

/**
 * Creates a high-performance Leaf / Polyp Splat System.
 * Splats use oriented quad geometry with analytical 3D normal curvature,
 * procedural micro-venation, smin petiole blending, hydrodynamic flutter,
 * coupled environmental water sway advection, thin-film iridescence,
 * bioluminescent vascular glow, and biological lifecycle states.
 */
export function createPlantSplatMesh(options: PlantSplatSystemOptions): {
  mesh: THREE.Mesh;
  material: THREE.ShaderMaterial;
} {
  const { splats, baseColor, midColor, tipColor } = options;
  const count = splats.length;
  const minY = options.minY ?? -6.8;
  const maxY = options.maxY ?? -1.0;
  const swayStrength = options.swayStrength ?? 0.35;

  const senescentColor = options.senescentColor ?? new THREE.Color(0xb5782a); // golden-brown xanthophyll
  const subsurfaceColor = options.subsurfaceColor ?? new THREE.Color(0xa3e635); // luminous chartreuse

  const bioluminescence = options.bioluminescence ?? 0.12;
  const iridescence = options.iridescence ?? 0.0;
  const fenestration = options.fenestration ?? 0.0;
  const serration = options.serration ?? 0.0;
  const veinGlow = options.veinGlow ?? 0.15;
  const pulseSpeed = options.pulseSpeed ?? 1.8;

  if (count === 0) {
    const emptyGeo = new THREE.BufferGeometry();
    const emptyMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uGrowthScale: { value: 1.0 },
        uWiltAmount: { value: 0.0 },
        uChlorosis: { value: 0.0 },
        uCircadianNight: { value: 0.0 },
        uWaterFlow: { value: new THREE.Vector3(0, 0, 0) },
        uWaterTurbulence: { value: 0.15 },
      },
    });
    return { mesh: new THREE.Mesh(emptyGeo, emptyMat), material: emptyMat };
  }

  // 4 vertices per splat quad, 6 indices (2 triangles)
  const vertexCount = count * 4;
  const indexCount = count * 6;

  const positions = new Float32Array(vertexCount * 3);
  const uvs = new Float32Array(vertexCount * 2);
  const aOrigins = new Float32Array(vertexCount * 3);
  const aTangents = new Float32Array(vertexCount * 3);
  const aNormals = new Float32Array(vertexCount * 3);
  const aSizes = new Float32Array(vertexCount * 2);
  const aParams = new Float32Array(vertexCount * 4); // [leafType, curl, phyllotaxisIndex, ageOffset]
  const indices = new Uint32Array(indexCount);

  // Standard quad UV coords: [-1, 1] for x, [0, 1] for y (0 = petiole base, 1 = apical tip)
  const quadUVs = [
    [-1.0, 0.0],
    [1.0, 0.0],
    [1.0, 1.0],
    [-1.0, 1.0],
  ];

  for (let i = 0; i < count; i++) {
    const s = splats[i];
    const vOffset = i * 4;
    const iOffset = i * 6;

    // Build orthonormal frame: tangent = leaf direction, normal = leaf surface normal, bitangent = width axis
    const tangent = s.direction.clone();
    if (tangent.lengthSq() < 1e-6) tangent.set(0, 1, 0);
    tangent.normalize();

    const normal = s.normal.clone();
    if (normal.lengthSq() < 1e-6) normal.set(0, 1, 0);
    normal.normalize();

    const bitangent = new THREE.Vector3().crossVectors(normal, tangent);
    if (bitangent.lengthSq() < 1e-6) {
      const fallback = Math.abs(tangent.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
      bitangent.crossVectors(fallback, tangent);
    }
    bitangent.normalize();
    // Re-orthogonalize normal
    normal.crossVectors(tangent, bitangent).normalize();

    for (let v = 0; v < 4; v++) {
      const idx = vOffset + v;
      const idx3 = idx * 3;
      const idx2 = idx * 2;
      const idx4 = idx * 4;

      const qU = quadUVs[v][0];
      const qV = quadUVs[v][1];

      // Initial local vertex offset around origin
      const halfW = s.width * 0.5;
      const len = s.length;

      const lx = bitangent.x * (qU * halfW) + tangent.x * (qV * len);
      const ly = bitangent.y * (qU * halfW) + tangent.y * (qV * len);
      const lz = bitangent.z * (qU * halfW) + tangent.z * (qV * len);

      positions[idx3] = s.position.x + lx;
      positions[idx3 + 1] = s.position.y + ly;
      positions[idx3 + 2] = s.position.z + lz;

      uvs[idx2] = qU;
      uvs[idx2 + 1] = qV;

      aOrigins[idx3] = s.position.x;
      aOrigins[idx3 + 1] = s.position.y;
      aOrigins[idx3 + 2] = s.position.z;

      aTangents[idx3] = tangent.x;
      aTangents[idx3 + 1] = tangent.y;
      aTangents[idx3 + 2] = tangent.z;

      aNormals[idx3] = normal.x;
      aNormals[idx3 + 1] = normal.y;
      aNormals[idx3 + 2] = normal.z;

      aSizes[idx2] = s.width;
      aSizes[idx2 + 1] = s.length;

      aParams[idx4] = s.leafType;
      aParams[idx4 + 1] = s.curl;
      aParams[idx4 + 2] = s.phyllotaxisIndex;
      aParams[idx4 + 3] = s.ageOffset;
    }

    // Two triangles per quad
    indices[iOffset] = vOffset;
    indices[iOffset + 1] = vOffset + 1;
    indices[iOffset + 2] = vOffset + 2;
    indices[iOffset + 3] = vOffset;
    indices[iOffset + 4] = vOffset + 2;
    indices[iOffset + 5] = vOffset + 3;
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geometry.setAttribute('aOrigin', new THREE.BufferAttribute(aOrigins, 3));
  geometry.setAttribute('aTangent', new THREE.BufferAttribute(aTangents, 3));
  geometry.setAttribute('aNormal', new THREE.BufferAttribute(aNormals, 3));
  geometry.setAttribute('aSize', new THREE.BufferAttribute(aSizes, 2));
  geometry.setAttribute('aParams', new THREE.BufferAttribute(aParams, 4));
  geometry.setIndex(new THREE.BufferAttribute(indices, 1));
  geometry.computeBoundingSphere();

  const material = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uGrowthScale: { value: 1.0 },   // 0.0 to 1.0 biological growth factor
      uWiltAmount: { value: 0.0 },     // 0.0 (turgid upright) to 1.0 (drooping under senescence)
      uChlorosis: { value: 0.0 },       // 0.0 (vibrant green) to 1.0 (yellowed senescent)
      uCircadianNight: { value: 0.0 },  // 0.0 (day) to 1.0 (abyssal midnight)
      uHeightRange: { value: new THREE.Vector2(minY, maxY) },
      uSwayStrength: { value: swayStrength },
      uWaterFlow: { value: new THREE.Vector3(0, 0, 0) },
      uWaterTurbulence: { value: 0.15 },
      uBaseColor: { value: baseColor },
      uMidColor: { value: midColor },
      uTipColor: { value: tipColor },
      uSenescentColor: { value: senescentColor },
      uSubsurfaceColor: { value: subsurfaceColor },
      uLightDir: { value: new THREE.Vector3(0.2, 1.0, 0.2).normalize() },
      uLightColor: { value: new THREE.Color(0xd6f4ff) },
      uAmbientColor: { value: new THREE.Color(0x13303d) },
      uBioluminescence: { value: bioluminescence },
      uIridescence: { value: iridescence },
      uFenestration: { value: fenestration },
      uSerration: { value: serration },
      uVeinGlow: { value: veinGlow },
      uPulseSpeed: { value: pulseSpeed },
      uRootOrigin: {
        value: options.rootOrigin
          ? options.rootOrigin.clone()
          : new THREE.Vector3(0, minY, 0),
      },
      uRodOffsets: { value: createEmptyFloraRodUniforms() },
      uRodEnabled: { value: 0.0 },
      uStartleCurl: { value: 0.0 },
      uBioWavePos: { value: 1.4 },
      uBioWaveStrength: { value: 0.0 },
    },
    side: THREE.DoubleSide,
    transparent: true,
    depthWrite: false, // Clean depth sorting for translucent aquatic splats
    vertexShader: `
      attribute vec3 aOrigin;
      attribute vec3 aTangent;
      attribute vec3 aNormal;
      attribute vec2 aSize;
      attribute vec4 aParams; // x: leafType, y: curl, z: phyllotaxisIndex, w: ageOffset

      uniform float uTime;
      uniform float uGrowthScale;
      uniform float uWiltAmount;
      uniform float uChlorosis;
      uniform vec2 uHeightRange;
      uniform float uSwayStrength;
      uniform vec3 uWaterFlow;
      uniform float uWaterTurbulence;
      uniform vec3 uRootOrigin;
      uniform vec3 uRodOffsets[${PLANT_ROD_NODE_COUNT}];
      uniform float uRodEnabled;
      uniform float uStartleCurl;

      varying vec2 vUv;
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      varying vec3 vWorldTangent;
      varying vec3 vWorldBitangent;
      varying vec4 vParams;
      varying float vLeafMaturity;
      varying float vHeightNorm;

      vec3 samplePlantRodOffset(float h) {
        float f = clamp(h, 0.0, 1.0) * 4.0;
        if (f <= 1.0) return mix(uRodOffsets[0], uRodOffsets[1], f);
        if (f <= 2.0) return mix(uRodOffsets[1], uRodOffsets[2], f - 1.0);
        if (f <= 3.0) return mix(uRodOffsets[2], uRodOffsets[3], f - 2.0);
        return mix(uRodOffsets[3], uRodOffsets[4], f - 3.0);
      }

      ${GLSL_SMOOTH_MATH}

      void main() {
        vUv = uv;
        vParams = aParams;

        float leafType = aParams.x;
        float curl = aParams.y;
        float phyllo = aParams.z;
        float ageOffset = aParams.w;

        float growthT = clamp(uGrowthScale, 0.03, 1.05);
        float scaleY = growthT;
        float scaleXZ = growthT * (1.12 - 0.12 * clamp(growthT, 0.0, 1.0));

        // Biological leaf growth curve: scale with host stem while apical buds emerge slightly later
        float localGrowth = clamp(growthT * (1.06 - 0.30 * ageOffset * (1.0 - clamp(growthT, 0.0, 1.0))), 0.03, 1.05);
        vLeafMaturity = localGrowth;

        // Build orthonormal basis vectors aligned with allometric growth scaling
        vec3 tangent = normalize(vec3(aTangent.x * scaleXZ, aTangent.y * scaleY, aTangent.z * scaleXZ));
        vec3 normal = normalize(vec3(aNormal.x / scaleXZ, aNormal.y / scaleY, aNormal.z / scaleXZ));
        vec3 bitangent = normalize(cross(normal, tangent));
        normal = normalize(cross(tangent, bitangent));

        float qU = uv.x;
        float qV = uv.y; // 0 at base, 1 at tip

        // Smooth-minimum petiole flare at base (qV close to 0) to avoid abrupt edge
        float petioleWidth = smin(abs(qU), qV * 1.6, 0.25);
        float widthFactor = mix(petioleWidth, 1.0, smoothstep(0.0, 0.3, qV));

        // Tip tapering varies slightly for umbrella/fan splats vs tapered blades
        float tipTaper = (leafType > 4.5 && leafType < 5.5) || leafType > 6.5 ? 0.25 : 0.6;
        float leafWidth = aSize.x * localGrowth * (1.0 - smoothstep(0.85, 1.0, qV) * tipTaper);
        float leafLength = aSize.y * localGrowth;

        // Longitudinal arch curl (cupping for bell/umbrella splats when leafType > 6.5)
        float arch = leafType > 6.5
          ? -sin(qV * 3.14159) * abs(curl) * 0.6 * localGrowth
          : pow(qV, 1.8) * curl * localGrowth;

        // Senescence drooping: gravitational sag downward along world Y
        float sag = pow(qV, 2.0) * uWiltAmount * 0.45 * localGrowth;

        // Hydrodynamic water flutter (high-frequency lamina ripple)
        float flutterPhase = uTime * 2.2 + phyllo * 1.618 + aOrigin.x * 0.4 + aOrigin.y * 0.3;
        float flutterAmp = leafType > 6.5 ? 0.05 : 0.08;
        float flutter = sin(flutterPhase) * (qV * flutterAmp * localGrowth * (1.0 + uWiltAmount * 0.5));
        float twist = cos(flutterPhase * 0.8) * (qU * qV * 0.06 * localGrowth);

        // --- 1. Host Stem Biological Growth & Wilt Displacement Synchronization ---
        float totalH = max(0.001, uHeightRange.y - uHeightRange.x);
        float h = clamp((aOrigin.y - uHeightRange.x) / totalH, 0.0, 1.0);
        vHeightNorm = h;

        vec3 hostOrigin = aOrigin;
        hostOrigin.y = uHeightRange.x + (aOrigin.y - uHeightRange.x) * scaleY;
        hostOrigin.x = uRootOrigin.x + (aOrigin.x - uRootOrigin.x) * scaleXZ;
        hostOrigin.z = uRootOrigin.z + (aOrigin.z - uRootOrigin.z) * scaleXZ;

        float stemWiltSag = pow(h, 2.2) * uWiltAmount * 1.4 * scaleY;
        hostOrigin.y -= stemWiltSag;
        hostOrigin.x += sin(hostOrigin.z * 1.5 + 0.8) * pow(h, 2.0) * uWiltAmount * 0.6 * scaleXZ;

        // Defensive startle-curl: tuck leaf origins toward stem & tighten blade curl
        float curlFactor = clamp(uStartleCurl, 0.0, 1.0);
        if (curlFactor > 0.001) {
          float stemCurl = h * h * curlFactor;
          hostOrigin.x = mix(hostOrigin.x, uRootOrigin.x, stemCurl * 0.30);
          hostOrigin.z = mix(hostOrigin.z, uRootOrigin.z, stemCurl * 0.30);
          hostOrigin.y -= stemCurl * 0.24 * scaleY;
        }
        float leafCurlScale = 1.0 - curlFactor * 0.42;

        // --- 2. Local Leaf Quad Displacement Around Host Origin ---
        vec3 displaced = hostOrigin
          + bitangent * (qU * leafWidth * 0.5 * widthFactor * leafCurlScale + twist)
          + tangent * (qV * leafLength * (1.0 - curlFactor * 0.28))
          + normal * (arch + flutter + qV * qV * curlFactor * 0.14 * localGrowth)
          + vec3(0.0, -sag, 0.0);
        displaced.y = max(uRootOrigin.y - 0.06 * scaleY, displaced.y);

        vec4 worldPos = modelMatrix * vec4(displaced, 1.0);

        // --- 3. Hydrodynamic Water Current Sway & Laminar Flow Advection ---
        float swayAmt = h * h * uSwayStrength * growthT;
        float swayX = sin(uTime * 1.4 + worldPos.y * 0.35 + worldPos.z * 0.2) * (1.0 + uWaterTurbulence * 2.0) * swayAmt;
        float swayZ = cos(uTime * 1.1 + worldPos.y * 0.3 + worldPos.x * 0.2) * (1.0 + uWaterTurbulence * 2.0) * (swayAmt * 0.7);

        vec3 flowDisplacement = uWaterFlow * (h * h * 2.5 * growthT);

        if (uRodEnabled > 0.5) {
          vec3 rodDisp = samplePlantRodOffset(h);
          worldPos.x += rodDisp.x + swayX * 0.16;
          worldPos.y += rodDisp.y;
          worldPos.z += rodDisp.z + swayZ * 0.16;
        } else {
          worldPos.x += swayX + flowDisplacement.x;
          worldPos.y += flowDisplacement.y * 0.3;
          worldPos.z += swayZ + flowDisplacement.z;
        }

        vWorldPos = worldPos.xyz;

        mat3 normalMatrix3 = mat3(modelMatrix);
        vWorldNormal = normalize(normalMatrix3 * normal);
        vWorldTangent = normalize(normalMatrix3 * tangent);
        vWorldBitangent = normalize(normalMatrix3 * bitangent);

        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uGrowthScale;
      uniform float uWiltAmount;
      uniform float uChlorosis;
      uniform float uCircadianNight;
      uniform vec3 uBaseColor;
      uniform vec3 uMidColor;
      uniform vec3 uTipColor;
      uniform vec3 uSenescentColor;
      uniform vec3 uSubsurfaceColor;
      uniform vec3 uLightDir;
      uniform vec3 uLightColor;
      uniform vec3 uAmbientColor;
      uniform float uBioluminescence;
      uniform float uIridescence;
      uniform float uFenestration;
      uniform float uSerration;
      uniform float uVeinGlow;
      uniform float uPulseSpeed;
      uniform float uBioWavePos;
      uniform float uBioWaveStrength;
      varying float vHeightNorm;

      varying vec2 vUv;
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      varying vec3 vWorldTangent;
      varying vec3 vWorldBitangent;
      varying vec4 vParams;
      varying float vLeafMaturity;

      ${GLSL_SMOOTH_MATH}
      ${GLSL_CEL_SHADING}

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
      }

      float smoothNoiseLeaf(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        float a = hash(i);
        float b = hash(i + vec2(1.0, 0.0));
        float c = hash(i + vec2(0.0, 1.0));
        float d = hash(i + vec2(1.0, 1.0));
        return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
      }

      // Smooth 2D Voronoi parenchyma cell dome for crisp close-up mesophyll texture
      float voronoiLeafDome(vec2 p) {
        vec2 n = floor(p);
        vec2 f = fract(p);
        float d1 = 8.0;
        float d2 = 8.0;
        for (int j = -1; j <= 1; j++) {
          for (int i = -1; i <= 1; i++) {
            vec2 g = vec2(float(i), float(j));
            vec2 o = vec2(hash(n + g), hash(n + g + vec2(43.1, 19.7)));
            vec2 r = g + (0.24 + 0.52 * o) - f;
            float d = dot(r, r);
            if (d < d1) {
              d2 = d1;
              d1 = d;
            } else if (d < d2) {
              d2 = d;
            }
          }
        }
        float edgeGap = max(0.0, sqrt(d2) - sqrt(d1));
        return smoothstep(0.0, 0.28, edgeGap);
      }

      // Spectral thin-film interference palette for xenobotanical iridescence
      vec3 thinFilmSpectrum(float phase) {
        return 0.5 + 0.5 * cos(6.28318 * (phase + vec3(0.0, 0.33, 0.67)));
      }

      void main() {
        float qU = vUv.x; // [-1.0, 1.0]
        float qV = vUv.y; // [0.0, 1.0]
        float leafType = vParams.x;
        float phyllo = vParams.z;

        float alpha = 1.0;
        float venation = 0.0;
        float microRelief = 0.0;
        float bioPattern = 0.0;

        // Margin serration perturbation shared optionally across blade morphologies
        float serrate = uSerration * 0.14 * sin(qV * 36.0 + phyllo * 0.7);

        // 1. Morphological Boundary & Micro-details by leaf type
        if (leafType < 0.5) {
          // --- Type 0: Cabomba / Fanwort Capillary Feather Fan ---
          float angle = atan(qU, max(0.05, qV));
          float dist = length(vec2(qU * 0.8, qV));
          float fanRays = abs(sin(angle * 7.5 + phyllo * 0.5));
          float needleMask = smoothstep(0.45, 0.15, fanRays);
          alpha = needleMask * smoothstep(1.0, 0.75, dist) * smoothstep(0.0, 0.08, qV);
          venation = smoothstep(0.05, 0.0, abs(qU * 2.0));
          bioPattern = venation * 0.6 + smoothstep(0.7, 0.98, dist) * 0.5;

        } else if (leafType < 1.5) {
          // --- Type 1: Kelp / Laminaria Corrugated Blade ---
          float marginWave = sin(qV * 18.0 + phyllo) * (0.12 + uSerration * 0.1);
          float bladeBorder = 1.0 - pow(abs(qU) + marginWave, 2.0);
          alpha = smoothstep(0.0, 0.25, bladeBorder) * smoothstep(1.0, 0.85, qV) * smoothstep(0.0, 0.06, qV);
          float ridges = sin(qU * 16.0) * 0.5 + 0.5;
          microRelief = ridges * 0.35;
          venation = ridges * 0.25;
          bioPattern = ridges * 0.35 * smoothstep(0.3, 1.0, qV);

        } else if (leafType < 2.5) {
          // --- Type 2: Amazon Sword / Cryptocoryne Broad Lanceolate Leaf ---
          float leafShape = (1.0 - abs(qU) - serrate) * sin(qV * 3.14159);
          alpha = smoothstep(0.0, 0.22, leafShape);

          float midrib = 1.0 - smoothstep(0.0, 0.08, abs(qU));
          float lateralVeins = abs(sin((qV * 12.0 - abs(qU) * 4.0) * 3.14159));
          lateralVeins = smoothstep(0.65, 0.1, lateralVeins) * (1.0 - abs(qU) * 0.7);
          venation = midrib * 0.6 + lateralVeins * 0.3;
          microRelief = midrib * 0.4 + lateralVeins * 0.2;
          bioPattern = venation;

        } else if (leafType < 4.5) {
          // --- Type 3 & 4: Coral Polyp / Tentacle Disc Splat ---
          float dist = length(vec2(qU, qV * 2.0 - 1.0));
          float tentacleAngle = atan(qU, qV * 2.0 - 1.0);
          float tentacles = sin(tentacleAngle * 8.0 + phyllo) * 0.15;
          alpha = smoothstep(1.0, 0.7, dist + tentacles);
          microRelief = (1.0 - dist) * 0.5;
          bioPattern = smoothstep(0.2, 0.9, dist) * 0.7;

        } else if (leafType < 5.5) {
          // --- Type 5: Fenestrated Lace Leaf / Gorgonian Lattice ---
          float silhouette = (1.0 - pow(abs(qU), 1.35) - serrate * 0.6) * sin(pow(qV, 0.85) * 3.14159);
          float outerMask = smoothstep(0.0, 0.18, silhouette);

          // Primary midrib and arching structural cross-ribs
          float midrib = 1.0 - smoothstep(0.0, 0.07, abs(qU));
          float archCoord = qV * 14.0 - abs(qU) * 4.2;
          float primaryRibs = smoothstep(0.22, 0.0, abs(sin(archCoord * 3.14159)) - 0.12);
          float crossMesh = smoothstep(0.25, 0.0, abs(sin((abs(qU) * 8.5 + qV * 2.0) * 3.14159)) - 0.1);
          float borderRim = smoothstep(0.18, 0.02, silhouette);

          float fenestratedSkeleton = max(max(midrib, borderRim), max(primaryRibs, crossMesh * 0.85));
          float laceStrength = max(0.65, uFenestration);
          alpha = outerMask * mix(1.0, fenestratedSkeleton, laceStrength);
          venation = max(midrib, primaryRibs * 0.75);
          microRelief = venation * 0.45;
          bioPattern = max(primaryRibs * 0.8, borderRim * 0.6);

        } else if (leafType < 6.5) {
          // --- Type 6: Iridescent Helical Membrane Sail / Xenobotanical Wing ---
          // Swept asymmetric parabolic wing contour with crisp capillary veins
          float sweepOffset = sin(qV * 3.14159) * 0.24 * (mod(phyllo, 2.0) > 0.5 ? 1.0 : -1.0);
          float uShifted = qU - sweepOffset * qV;
          float wingProfile = (1.0 - pow(abs(uShifted) * 1.05, 1.55) - serrate) * sin(pow(qV, 0.7) * 3.14159);
          alpha = smoothstep(0.0, 0.16, wingProfile) * 0.92;

          // Swirling bio-luminescent capillary filaments
          float radialAngle = atan(uShifted, max(0.08, qV));
          float capillaries = pow(abs(sin(radialAngle * 11.0 + qV * 6.0 + phyllo)), 6.0);
          float growthRings = pow(abs(sin(qV * 20.0 - abs(uShifted) * 4.0)), 8.0);
          venation = capillaries * 0.65 + growthRings * 0.35;
          microRelief = capillaries * 0.35 + growthRings * 0.25;
          bioPattern = capillaries * 0.8 + smoothstep(0.35, 0.05, wingProfile) * 0.65;

        } else {
          // --- Type 7: Bioluminescent Fungal Gill / Siphon Bell Canopy ---
          vec2 p = vec2(qU, qV * 1.95 - 0.95);
          float r = length(p);
          float theta = atan(p.x, p.y);
          float scallop = sin(theta * 12.0 + phyllo) * (0.08 + uSerration * 0.07);
          alpha = smoothstep(1.0, 0.76, r + scallop);

          // Radial gills & glowing concentric spore margin
          float gills = pow(abs(cos(theta * 14.0 + r * 2.5)), 5.0);
          float sporeRing = smoothstep(0.42, 0.78, r) * smoothstep(1.0, 0.78, r);
          venation = gills * 0.65;
          microRelief = gills * 0.4 + (1.0 - r) * 0.3;
          bioPattern = max(gills * 0.7 * r, sporeRing * 0.95);
        }

        // Optional genome-wide fenestration overlay on broad leaves
        if (uFenestration > 0.15 && leafType >= 1.5 && leafType < 2.5) {
          float poreGrid = sin(qU * 24.0) * sin(qV * 32.0 + abs(qU) * 6.0);
          float poreMask = smoothstep(-0.35, 0.25, poreGrid + (1.0 - uFenestration) * 0.85);
          alpha *= poreMask;
        }

        // Clip near-transparent pixels
        if (alpha < 0.02) discard;

        // Smooth band-limited Voronoi parenchyma cells & pinnate reticulate veinlets (zero flickering grain)
        vec2 leafMicroUv = vec2(qU * 0.5 + 0.5, qV);
        vec2 cellUv = leafMicroUv * vec2(10.0, 15.0) + phyllo * 0.37;
        float cellFade = 1.0 - smoothstep(0.32, 0.90, max(fwidth(cellUv.x), fwidth(cellUv.y)));
        float cellCenter = voronoiLeafDome(cellUv);
        float cellHx = voronoiLeafDome(cellUv + vec2(0.05, 0.0));
        float cellHy = voronoiLeafDome(cellUv + vec2(0.0, 0.05));
        float cellWalls = mix(0.68, cellCenter, cellFade);

        float veinPhase = (abs(qU) * 10.0 - qV * 8.0) * 3.14159;
        float veinFade = 1.0 - smoothstep(1.2, 2.8, fwidth(veinPhase));
        float reticulateVeins = pow(max(0.0, cos(veinPhase)), 6.0) * veinFade;
        float softTint = smoothNoiseLeaf(leafMicroUv * 4.0 + phyllo * 0.19);
        float cellularDetail = (cellWalls - 0.5) * 0.14 + reticulateVeins * 0.10 + (softTint - 0.5) * 0.06;

        // 2. Analytical 3D Curved Normal Reconstruction + Tissue-Locked Tangent Micro-Relief
        float curveX = -qU * 1.1; // convex roll across width
        float curveY = -(qV - 0.5) * 0.5;
        vec3 baseBitangent = normalize(vWorldBitangent);
        vec3 baseTangent = normalize(vWorldTangent);
        vec3 analyticalNormal = normalize(
          vWorldNormal + baseBitangent * curveX + baseTangent * curveY
        );
        // Smooth midrib ridge derivative + lateral vein slope + epidermal cell pillow slopes
        float dMidribDu = -2.0 * (qU * 8.0) * exp(-pow(qU * 8.0, 2.0)) * 0.28;
        float signU = qU >= 0.0 ? 1.0 : -1.0;
        float dVeinPhase = -sin(veinPhase) * veinFade * 0.22;
        float dLeafDu = dMidribDu + dVeinPhase * signU + (cellHx - cellCenter) * 4.2 * cellFade * 0.24;
        float dLeafDv = -dVeinPhase * 0.8 + (cellHy - cellCenter) * 4.2 * cellFade * 0.24;
        analyticalNormal = normalize(
          analyticalNormal
          + vWorldNormal * (microRelief * 0.24)
          - baseBitangent * (dLeafDu * 0.28)
          - baseTangent * (dLeafDv * 0.24)
        );

        // 3. Color & Biological Lifecycle Blending
        vec3 leafColor = mix(uBaseColor, uMidColor, smoothstep(0.0, 0.5, qV));
        leafColor = mix(leafColor, uTipColor, smoothstep(0.5, 1.0, qV));

        // Enhance venation & organic cellular texture
        leafColor += vec3((venation * 0.20 + reticulateVeins * 0.08));
        leafColor *= (0.94 + cellularDetail);

        // Senescence / Chlorosis (yellowing & browning)
        float senescentSpread = clamp(uChlorosis * 1.3 + (1.0 - vLeafMaturity) * 0.2 + abs(qU) * 0.4 * uChlorosis, 0.0, 1.0);
        vec3 necroticCol = mix(uSenescentColor, vec3(0.24, 0.16, 0.08), smoothstep(0.6, 1.0, senescentSpread));
        leafColor = mix(leafColor, necroticCol, smoothstep(0.15, 0.85, senescentSpread));

        if (uChlorosis > 0.4) {
          float decayNoise = smoothNoiseLeaf(vUv * 14.0);
          if (decayNoise < (uChlorosis - 0.3) * 0.4 && abs(qU) > 0.5) {
            alpha *= 0.3;
          }
        }

        // 4. Lighting, Subsurface Translucency & Thin-Film Iridescence
        vec3 lightDir = normalize(uLightDir);
        vec3 viewDir = normalize(cameraPosition - vWorldPos);
        float ndotv = max(0.0, dot(viewDir, analyticalNormal));

        float NdotL = max(0.0, dot(analyticalNormal, lightDir));
        float leafCel = mix(NdotL, celDiffuse3(NdotL), 0.58);
        vec3 diffuse = uLightColor * leafCel * 0.76;

        float backLight = max(0.0, dot(-analyticalNormal, lightDir));
        float thickness = clamp(1.0 - abs(qU) * 0.5, 0.2, 1.0);
        vec3 sss = uSubsurfaceColor * pow(backLight, 2.0) * (1.2 - thickness * 0.5) * 0.62;

        float fresnel = pow(1.0 - ndotv, 2.5);
        vec3 rim = uTipColor * fresnel * 0.24;

        // Xenobotanical thin-film structural iridescence
        if (uIridescence > 0.01) {
          vec3 irid = thinFilmSpectrum(ndotv * 1.35 + qV * 0.45 + phyllo * 0.11 + uTime * 0.05);
          rim += irid * (0.20 + fresnel * 0.48) * uIridescence * (1.0 - uChlorosis * 0.7);
        }

        vec3 halfVec = normalize(lightDir + viewDir);
        float spec = pow(max(0.0, dot(analyticalNormal, halfVec)), 32.0) * (0.14 + 0.16 * venation + 0.06 * cellWalls);

        vec3 finalColor = uAmbientColor * leafColor + leafColor * diffuse + sss + rim + vec3(spec);

        // Subtle dark-teal edge & grazing contour separates overlapping fronds cleanly
        float leafMarginInk = smoothstep(0.76, 0.99, abs(qU)) * 0.28 + smoothstep(0.84, 1.0, qV) * 0.22;
        finalColor = applyCelContour(finalColor, ndotv, 0.26, 0.08, 0.34, vec3(0.01, 0.032, 0.042));
        finalColor = mix(finalColor, finalColor * 0.45 + vec3(0.01, 0.025, 0.032), clamp(leafMarginInk, 0.0, 0.34));

        // 5. Bioluminescent Vascular Pulse & Nocturnal Accentuation
        float nightBoost = 1.0 + uCircadianNight * 1.3;
        float bioWave = 0.55 + 0.45 * sin(uTime * uPulseSpeed - qV * 4.5 + phyllo * 0.8);
        float bioIntensity = (uBioluminescence * 0.78 + uVeinGlow * bioPattern * 0.65) * nightBoost * (1.0 - uChlorosis * 0.8);
        vec3 bioColor = mix(uSubsurfaceColor, uTipColor, 0.55);
        finalColor += bioColor * bioPattern * bioWave * bioIntensity;
        float cascadeBand = exp(-pow((vHeightNorm - uBioWavePos) * 4.2, 2.0)) * uBioWaveStrength;
        finalColor += mix(bioColor, vec3(0.75, 0.96, 1.0), 0.35) * cascadeBand * (0.65 + 0.45 * bioPattern);

        // Young sprout glow / Chlorophyll fluorescence
        if (vLeafMaturity < 0.6) {
          finalColor += uSubsurfaceColor * (1.0 - vLeafMaturity) * 0.16;
        }

        gl_FragColor = vec4(finalColor, alpha * smoothstep(0.02, 0.12, vLeafMaturity));
      }
    `,
  });

  const mesh = new THREE.Mesh(geometry, material);
  mesh.customDepthMaterial = createPlantSplatShadowDepthMaterial(material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;

  return { mesh, material };
}

/**
 * Builds a shadow pass from the exact foliage vertex deformation and the
 * visible shader's morphological alpha mask. The depth fragment retains the
 * leaf/polyp silhouette (including fenestration and senescence gaps) but
 * omits the expensive lighting, iridescence and pigment calculations.
 */
export function createPlantSplatShadowDepthMaterial(
  source: THREE.ShaderMaterial
): THREE.ShaderMaterial {
  const vertexMain = source.vertexShader;
  const fragment = source.fragmentShader;
  const mainStart = fragment.indexOf('      void main() {');
  const morphologyEnd = fragment.indexOf(
    '        // 2. Analytical 3D Curved Normal Reconstruction',
    mainStart
  );
  const chlorosisStart = fragment.indexOf('        if (uChlorosis > 0.4) {', morphologyEnd);
  const lightingStart = fragment.indexOf('        // 4. Lighting, Subsurface Translucency', chlorosisStart);

  if (mainStart < 0 || morphologyEnd < 0 || chlorosisStart < 0 || lightingStart < 0) {
    throw new Error('Plant splat shader no longer exposes the expected alpha-mask sections');
  }

  const declarations = fragment.slice(0, mainStart);
  const morphology = fragment.slice(mainStart, morphologyEnd);
  const chlorosisAlpha = fragment.slice(chlorosisStart, lightingStart);

  const depthMaterial = new THREE.ShaderMaterial({
    uniforms: source.uniforms,
    vertexShader: vertexMain,
    fragmentShader: `#include <packing>
${declarations}
${morphology}
${chlorosisAlpha}
        if (alpha * smoothstep(0.02, 0.12, vLeafMaturity) < 0.02) discard;
        gl_FragColor = packDepthToRGBA(gl_FragCoord.z);
      }
    `,
    side: THREE.DoubleSide,
    depthTest: true,
    depthWrite: true,
    transparent: false,
    toneMapped: false,
  });
  depthMaterial.name = 'PlantSplatShadowDepthMaterial';
  depthMaterial.customProgramCacheKey = () => 'plant-splat-shadow-depth-v1';
  return depthMaterial;
}
