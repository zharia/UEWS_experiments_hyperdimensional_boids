/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import * as THREE from 'three';

/**
 * Screen-space derivative bump-mapping (Mikkelsen's unparametrized surface perturbation).
 * Works cleanly in WebGL2 custom shaders and MeshStandardMaterial.onBeforeCompile hooks
 * without requiring precomputed tangent attributes or colliding with Three.js internal chunks.
 */
export const GLSL_PERTURB_NORMAL = /* glsl */ `
vec3 chronosPerturbNormal(vec3 surfPos, vec3 surfNorm, float height, float bumpScale) {
  vec3 dPosX = dFdx(surfPos);
  vec3 dPosY = dFdy(surfPos);
  float dHdx = dFdx(height);
  float dHdy = dFdy(height);
  vec3 r1 = cross(dPosY, surfNorm);
  vec3 r2 = cross(surfNorm, dPosX);
  float det = dot(dPosX, r1);
  if (abs(det) < 1e-7) return normalize(surfNorm);
  float signDet = det < 0.0 ? -1.0 : 1.0;
  vec3 surfGrad = signDet * (dHdx * r1 + dHdy * r2);
  return normalize(abs(det) * surfNorm - bumpScale * surfGrad);
}
`;

export interface ProceduralSurfaceMapSet {
  map?: THREE.DataTexture;
  normalMap: THREE.DataTexture;
  roughnessMap?: THREE.DataTexture;
  bumpMap?: THREE.DataTexture;
}

function hash2D(ix: number, iy: number, seed: number): number {
  const n = Math.sin(ix * 127.1 + iy * 311.7 + seed * 74.7) * 43758.5453123;
  return n - Math.floor(n);
}

/**
 * Tileable 2D periodic value noise on a [0, period) wrap grid so seamless textures
 * tile with zero seam artifacts at UV boundaries.
 */
function periodicValueNoise(u: number, v: number, period: number, seed: number): number {
  const x = u * period;
  const y = v * period;
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const fx = x - x0;
  const fy = y - y0;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);

  const wx0 = ((x0 % period) + period) % period;
  const wy0 = ((y0 % period) + period) % period;
  const wx1 = (wx0 + 1) % period;
  const wy1 = (wy0 + 1) % period;

  const a = hash2D(wx0, wy0, seed);
  const b = hash2D(wx1, wy0, seed);
  const c = hash2D(wx0, wy1, seed);
  const d = hash2D(wx1, wy1, seed);

  const ab = a + (b - a) * sx;
  const cd = c + (d - c) * sx;
  return ab + (cd - ab) * sy;
}

function periodicFbm(u: number, v: number, basePeriod: number, octaves: number, seed: number): number {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  let period = basePeriod;
  for (let i = 0; i < octaves; i++) {
    sum += periodicValueNoise(u, v, period, seed + i * 19.3) * amp;
    norm += amp;
    amp *= 0.5;
    period *= 2;
  }
  return sum / Math.max(1e-6, norm);
}

/**
 * Converts a periodic [0..1] scalar heightfield into a crisp tangent-space normal DataTexture
 * using a seamless wrap-around 3x3 Sobel filter.
 */
export function heightFieldToNormalTexture(
  heights: Float32Array,
  size: number,
  strength: number = 3.0,
  repeatX: number = 1,
  repeatY: number = 1
): THREE.DataTexture {
  const data = new Uint8Array(size * size * 4);

  const sample = (x: number, y: number): number => {
    const wx = ((x % size) + size) % size;
    const wy = ((y % size) + size) % size;
    return heights[wy * size + wx];
  };

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const tl = sample(x - 1, y - 1);
      const t = sample(x, y - 1);
      const tr = sample(x + 1, y - 1);
      const l = sample(x - 1, y);
      const r = sample(x + 1, y);
      const bl = sample(x - 1, y + 1);
      const b = sample(x, y + 1);
      const br = sample(x + 1, y + 1);

      // 3x3 Sobel gradient normalized to central finite difference and calibrated to 256px reference resolution
      const scaleFactor = 0.25 * (size / 256);
      const dX = ((tr + 2 * r + br) - (tl + 2 * l + bl)) * scaleFactor;
      const dY = ((bl + 2 * b + br) - (tl + 2 * t + tr)) * scaleFactor;

      let nx = -dX * strength;
      let ny = -dY * strength;
      let nz = 1.0;
      const invLen = 1.0 / Math.hypot(nx, ny, nz);
      nx *= invLen;
      ny *= invLen;
      nz *= invLen;

      const idx = (y * size + x) * 4;
      data[idx + 0] = Math.max(0, Math.min(255, Math.round((nx * 0.5 + 0.5) * 255)));
      data[idx + 1] = Math.max(0, Math.min(255, Math.round((ny * 0.5 + 0.5) * 255)));
      data[idx + 2] = Math.max(0, Math.min(255, Math.round((nz * 0.5 + 0.5) * 255)));
      data[idx + 3] = 255;
    }
  }

  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Converts a periodic [0..1] scalar buffer into a linear DataTexture (roughness or bump).
 */
export function scalarFieldToDataTexture(
  values: Float32Array,
  size: number,
  repeatX: number = 1,
  repeatY: number = 1
): THREE.DataTexture {
  const data = new Uint8Array(size * size * 4);
  for (let i = 0; i < size * size; i++) {
    const v = Math.max(0, Math.min(255, Math.round(values[i] * 255)));
    const idx = i * 4;
    data[idx + 0] = v;
    data[idx + 1] = v;
    data[idx + 2] = v;
    data[idx + 3] = 255;
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Porous calcareous corallite pits & growth-ring micro-relief for stony corals & sponges.
 */
export function createCoralSkeletonMaps(size: number = 256): ProceduralSurfaceMapSet {
  const heights = new Float32Array(size * size);
  const rough = new Float32Array(size * size);

  // Tileable cellular corallite pore centers
  const cellCount = 14;
  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const cx = u * cellCount;
      const cy = v * cellCount;
      const ix = Math.floor(cx);
      const iy = Math.floor(cy);

      let minD1 = 9.0;
      let minD2 = 9.0;
      for (let oy = -1; oy <= 1; oy++) {
        for (let ox = -1; ox <= 1; ox++) {
          const nx = ((ix + ox) % cellCount + cellCount) % cellCount;
          const ny = ((iy + oy) % cellCount + cellCount) % cellCount;
          const px = ix + ox + 0.18 + hash2D(nx, ny, 3.1) * 0.64;
          const py = iy + oy + 0.18 + hash2D(nx, ny, 7.9) * 0.64;
          const d = Math.hypot(cx - px, cy - py);
          if (d < minD1) {
            minD2 = minD1;
            minD1 = d;
          } else if (d < minD2) {
            minD2 = d;
          }
        }
      }

      // Cup-like corallite calyx rim + granular aragonite FBM
      const calyxCup = Math.max(0, Math.min(1, (minD1 - 0.12) * 2.2));
      const septumRidge = Math.exp(-Math.pow((minD2 - minD1) * 4.5, 2.0)) * 0.35;
      const fineAragonite = periodicFbm(u, v, 16, 3, 12.7);
      const h = Math.max(0, Math.min(1, calyxCup * 0.55 + septumRidge + fineAragonite * 0.32));

      const idx = y * size + x;
      heights[idx] = h;
      rough[idx] = Math.max(0.45, Math.min(0.96, 0.88 - h * 0.25));
    }
  }

  return {
    normalMap: heightFieldToNormalTexture(heights, size, 6.0, 2.5, 2.5),
    roughnessMap: scalarFieldToDataTexture(rough, size, 2.5, 2.5),
    bumpMap: scalarFieldToDataTexture(heights, size, 2.5, 2.5),
  };
}

/**
 * Seamless walnut/weathered-oak wood grain textures for the study desk and sunken galleon hull.
 */
export function createWoodGrainTextures(
  variant: 'walnut_desk' | 'weathered_oak' = 'walnut_desk',
  size: number = 256
): ProceduralSurfaceMapSet {
  const heights = new Float32Array(size * size);
  const rough = new Float32Array(size * size);
  const colorBytes = new Uint8Array(size * size * 4);

  const isDesk = variant === 'walnut_desk';
  const baseR = isDesk ? 84 : 112;
  const baseG = isDesk ? 54 : 88;
  const baseB = isDesk ? 38 : 66;
  const grainDelta = isDesk ? 28 : 34;

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const warp = periodicFbm(u, v, 4, 3, 2.4) * 0.16;
      const ringPhase = (v * 14.0 + warp * 8.0 + Math.sin(u * Math.PI * 2.0) * 0.35) * Math.PI * 2.0;
      const growthRing = Math.sin(ringPhase) * 0.5 + 0.5;
      const fineFibers = periodicValueNoise(u, v * 8.0, 32, 9.1);
      const plankSeam = isDesk ? 1.0 : Math.min(1.0, Math.abs(((v * 6.0) % 1.0) - 0.5) * 18.0);

      const h = Math.max(0, Math.min(1, (growthRing * 0.62 + fineFibers * 0.38) * (0.45 + 0.55 * plankSeam)));
      const idx = y * size + x;
      heights[idx] = h;
      rough[idx] = isDesk
        ? Math.max(0.30, Math.min(0.72, 0.58 - h * 0.22))
        : Math.max(0.55, Math.min(0.95, 0.90 - h * 0.20));

      const shade = 0.72 + h * 0.45;
      const cIdx = idx * 4;
      colorBytes[cIdx + 0] = Math.max(0, Math.min(255, Math.round((baseR + (h - 0.5) * grainDelta) * shade)));
      colorBytes[cIdx + 1] = Math.max(0, Math.min(255, Math.round((baseG + (h - 0.5) * grainDelta * 0.72) * shade)));
      colorBytes[cIdx + 2] = Math.max(0, Math.min(255, Math.round((baseB + (h - 0.5) * grainDelta * 0.52) * shade)));
      colorBytes[cIdx + 3] = 255;
    }
  }

  const repX = isDesk ? 2 : 2.2;
  const repY = isDesk ? 2 : 2.2;

  const map = new THREE.DataTexture(colorBytes, size, size, THREE.RGBAFormat);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(repX, repY);
  map.generateMipmaps = true;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.magFilter = THREE.LinearFilter;
  map.needsUpdate = true;

  return {
    map,
    normalMap: heightFieldToNormalTexture(heights, size, isDesk ? 4.2 : 6.4, repX, repY),
    roughnessMap: scalarFieldToDataTexture(rough, size, repX, repY),
    bumpMap: scalarFieldToDataTexture(heights, size, repX, repY),
  };
}

/**
 * Fine anisotropic brushed metal micro-grooves for the brass desk lamp and anodized tank rim.
 */
export function createBrushedMetalTextures(size: number = 256): ProceduralSurfaceMapSet {
  const heights = new Float32Array(size * size);
  const rough = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    const rowStreak = periodicValueNoise(0.1, v, 64, 4.2);
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const fineScratch = periodicValueNoise(u, v * 4.0, 24, 15.8);
      const h = rowStreak * 0.7 + fineScratch * 0.3;
      const idx = y * size + x;
      heights[idx] = h;
      rough[idx] = 0.22 + (1.0 - h) * 0.16;
    }
  }

  return {
    normalMap: heightFieldToNormalTexture(heights, size, 3.2, 2, 2),
    roughnessMap: scalarFieldToDataTexture(rough, size, 2, 2),
  };
}

/**
 * Granular crustacean chitin bump/normal texture for crabs and spiral molluscan ridge texture for snails.
 */
export function createMicroFaunaMaps(size: number = 256): {
  crab: ProceduralSurfaceMapSet;
  snail: ProceduralSurfaceMapSet;
} {
  const crabH = new Float32Array(size * size);
  const crabR = new Float32Array(size * size);
  const snailH = new Float32Array(size * size);
  const snailR = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const idx = y * size + x;

      // Crab: fine dorsal tubercles + porous chitin pitting
      const fbm = periodicFbm(u, v, 12, 3, 21.3);
      const tubercles = Math.pow(periodicValueNoise(u, v, 28, 31.7), 1.6);
      const ch = Math.max(0, Math.min(1, fbm * 0.55 + tubercles * 0.45));
      crabH[idx] = ch;
      crabR[idx] = 0.28 + (1.0 - ch) * 0.24;

      // Snail: fine spiral periostracum growth ridges + axial ribs
      const growthLines = Math.sin(u * Math.PI * 2.0 * 24.0 + fbm * 2.5) * 0.5 + 0.5;
      const spiralThread = Math.sin(v * Math.PI * 2.0 * 10.0) * 0.5 + 0.5;
      const sh = Math.max(0, Math.min(1, growthLines * 0.65 + spiralThread * 0.22 + fbm * 0.13));
      snailH[idx] = sh;
      snailR[idx] = 0.18 + (1.0 - sh) * 0.22;
    }
  }

  return {
    crab: {
      normalMap: heightFieldToNormalTexture(crabH, size, 5.5, 2, 2),
      roughnessMap: scalarFieldToDataTexture(crabR, size, 2, 2),
    },
    snail: {
      normalMap: heightFieldToNormalTexture(snailH, size, 4.8, 2, 2),
      roughnessMap: scalarFieldToDataTexture(snailR, size, 2, 2),
    },
  };
}

/**
 * Applies hardware anisotropic filtering cleanly across a list of textures.
 */
export function applyTextureAnisotropy(
  textures: Array<THREE.Texture | undefined | null>,
  anisotropy: number
): void {
  const level = Math.max(1, Math.min(8, Math.floor(anisotropy)));
  for (let i = 0; i < textures.length; i++) {
    const tex = textures[i];
    if (tex) {
      tex.anisotropy = level;
      tex.needsUpdate = true;
    }
  }
}
