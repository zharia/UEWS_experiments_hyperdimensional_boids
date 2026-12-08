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
  float normSq = dot(surfNorm, surfNorm);
  vec3 baseN = (normSq > 1e-8 && normSq <= 1e12) ? surfNorm * inversesqrt(normSq) : vec3(0.0, 1.0, 0.0);
  vec3 dPosX = dFdx(surfPos);
  vec3 dPosY = dFdy(surfPos);
  float dHdx = dFdx(height);
  float dHdy = dFdy(height);
  vec3 r1 = cross(dPosY, baseN);
  vec3 r2 = cross(baseN, dPosX);
  float det = dot(dPosX, r1);
  if (abs(det) < 1e-6 || !(det >= -1e12 && det <= 1e12)) return baseN;
  float signDet = det < 0.0 ? -1.0 : 1.0;
  vec3 surfGrad = signDet * (dHdx * r1 + dHdy * r2);
  vec3 perturbed = abs(det) * baseN - bumpScale * surfGrad;
  float pSq = dot(perturbed, perturbed);
  if (pSq < 1e-12 || !(pSq >= 0.0 && pSq <= 1e12)) return baseN;
  return perturbed * inversesqrt(pSq);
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
 * Seamless botanical & algal micro-textures for seaweed blades, grass meadows, moss domes,
 * holdfasts, and woody stipes:
 * - `foliage`: Clean elongated epidermal cell files + longitudinal vascular ribs + transverse cross-septa (zero high-freq grain noise)
 * - `grass`: Silky longitudinal midrib + paired flanking veins for narrow grass blades (zero high-freq Voronoi cell noise)
 * - `stipe`: Smooth braided fibrous holdfast/bark ridges + transverse nodal rings
 */
export function createFloraMicroTextures(size: number = 512): {
  foliage: ProceduralSurfaceMapSet;
  grass: ProceduralSurfaceMapSet;
  stipe: ProceduralSurfaceMapSet;
} {
  const folH = new Float32Array(size * size);
  const folR = new Float32Array(size * size);
  const folColor = new Uint8Array(size * size * 4);

  const grassH = new Float32Array(size * size);
  const grassR = new Float32Array(size * size);
  const grassColor = new Uint8Array(size * size * 4);

  const stipeH = new Float32Array(size * size);
  const stipeR = new Float32Array(size * size);
  const stipeColor = new Uint8Array(size * size * 4);

  const cellCols = 10;
  const cellRows = 20;

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const idx = y * size + x;
      const cIdx = idx * 4;

      // 1. Foliage: brick-aligned elongated epidermal cell rows + crisp parallel veins + delicate cross-septa
      const gentleWarp = Math.sin(v * Math.PI * 2.0 * 2.0) * 0.015 + (periodicValueNoise(u, v, 4, 5.1) - 0.5) * 0.025;
      const uWarped = u + gentleWarp;

      const cx = uWarped * cellCols;
      const cy = v * cellRows;
      const ix = Math.floor(cx);
      const iy = Math.floor(cy);
      let d1 = 9.0;
      let d2 = 9.0;
      for (let oy = -1; oy <= 1; oy++) {
        for (let ox = -1; ox <= 1; ox++) {
          const rowIdx = ((iy + oy) % cellRows + cellRows) % cellRows;
          const colIdx = ((ix + ox) % cellCols + cellCols) % cellCols;
          // Staggered botanical brick-wall alignment with gentle organic jitter
          const rowStagger = (rowIdx & 1) * 0.5;
          const px = ix + ox + 0.5 + (hash2D(colIdx, rowIdx, 11.3) - 0.5) * 0.24;
          const py = iy + oy + 0.5 + (hash2D(colIdx, rowIdx, 27.7) - 0.5) * 0.24;
          const dx = cx - px - rowStagger;
          const dy = cy - py;
          const d = Math.hypot(dx * 0.92, dy);
          if (d < d1) {
            d2 = d1;
            d1 = d;
          } else if (d < d2) {
            d2 = d;
          }
        }
      }

      // Smooth rounded cell pillows separated by crisp thin intercellular walls (no noisy per-cell brightness flicker)
      const edgeGap = Math.max(0, d2 - d1);
      const cellWall = Math.min(1.0, edgeGap * 4.2);
      const cellDome = cellWall * cellWall * (3.0 - 2.0 * cellWall);

      // 5 clean longitudinal vascular ribs + subtle transverse trabecular cross-septa
      const ribPhase = Math.cos(uWarped * Math.PI * 2.0 * 5.0);
      const vascRib = Math.pow(Math.max(0.0, ribPhase * 0.5 + 0.5), 3.2);
      const crossSepta = Math.pow(Math.max(0.0, Math.cos(v * Math.PI * 2.0 * 10.0) * 0.5 + 0.5), 5.0);
      const softChlorophyllWash = periodicValueNoise(u, v, 4, 63.2);

      const fh = Math.max(
        0,
        Math.min(1, cellDome * 0.48 + vascRib * 0.38 + crossSepta * 0.14)
      );
      folH[idx] = fh;
      // Waxy glossy cuticle along vascular ribs & cell domes, subtly softer at cell wall seams
      folR[idx] = Math.max(0.22, Math.min(0.62, 0.52 - vascRib * 0.16 - cellDome * 0.14));

      // Clean neutral botanical value map (no salt-and-pepper grain)
      const val = 0.84 + cellDome * 0.10 + vascRib * 0.08 + crossSepta * 0.04 + (softChlorophyllWash - 0.5) * 0.05;
      const lum = Math.max(196, Math.min(255, Math.round(val * 238)));
      folColor[cIdx + 0] = lum;
      folColor[cIdx + 1] = Math.min(255, Math.round(lum * 1.01));
      folColor[cIdx + 2] = Math.max(190, Math.round(lum * 0.98));
      folColor[cIdx + 3] = 255;

      // 2. Grass: clean silky central midrib + single gentle flanking vein pair (zero high-frequency aliasing)
      const uCentered = (u - 0.5) * 2.0; // [-1, 1] across blade width
      const grassMidrib = Math.exp(-Math.pow(uCentered * 3.2, 2.0));
      const grassFlankVeins = Math.pow(Math.max(0.0, Math.cos(u * Math.PI * 2.0) * 0.5 + 0.5), 1.8);
      const grassLongWave = periodicValueNoise(u, v, 2, 71.4);
      const gh = Math.max(0, Math.min(1, grassMidrib * 0.50 + grassFlankVeins * 0.35 + grassLongWave * 0.15));
      grassH[idx] = gh;
      grassR[idx] = Math.max(0.46, Math.min(0.68, 0.62 - grassMidrib * 0.10 - grassFlankVeins * 0.06));

      const gVal = 0.90 + grassMidrib * 0.06 + grassFlankVeins * 0.04 + (grassLongWave - 0.5) * 0.025;
      const gLum = Math.max(214, Math.min(255, Math.round(gVal * 240)));
      grassColor[cIdx + 0] = gLum;
      grassColor[cIdx + 1] = Math.min(255, Math.round(gLum * 1.01));
      grassColor[cIdx + 2] = Math.max(206, Math.round(gLum * 0.98));
      grassColor[cIdx + 3] = 255;

      // 3. Stipe / Holdfast: smooth braided longitudinal fibrous bundles + transverse nodal rings
      const stipeWarp = (periodicValueNoise(u, v, 4, 14.2) - 0.5) * 0.06;
      const longFibers = Math.pow(Math.cos((u + stipeWarp) * Math.PI * 2.0 * 10.0) * 0.5 + 0.5, 1.5);
      const fineFibers = Math.cos((u - stipeWarp * 0.5) * Math.PI * 2.0 * 20.0) * 0.5 + 0.5;
      const nodalRings = Math.pow(Math.cos((v + stipeWarp * 0.3) * Math.PI * 2.0 * 4.0) * 0.5 + 0.5, 4.0);
      const macroBark = periodicValueNoise(u, v, 6, 88.4);

      const sh = Math.max(0, Math.min(1, longFibers * 0.52 + fineFibers * 0.18 + nodalRings * 0.16 + macroBark * 0.14));
      stipeH[idx] = sh;
      stipeR[idx] = Math.max(0.52, Math.min(0.92, 0.84 - sh * 0.24));

      const stipeLum = Math.max(170, Math.min(255, Math.round((0.78 + sh * 0.26) * 236)));
      stipeColor[cIdx + 0] = stipeLum;
      stipeColor[cIdx + 1] = Math.max(164, Math.round(stipeLum * 0.98));
      stipeColor[cIdx + 2] = Math.max(156, Math.round(stipeLum * 0.93));
      stipeColor[cIdx + 3] = 255;
    }
  }

  const folMap = new THREE.DataTexture(folColor, size, size, THREE.RGBAFormat);
  folMap.colorSpace = THREE.SRGBColorSpace;
  folMap.wrapS = THREE.RepeatWrapping;
  folMap.wrapT = THREE.RepeatWrapping;
  folMap.repeat.set(1.0, 2.5);
  folMap.generateMipmaps = true;
  folMap.minFilter = THREE.LinearMipmapLinearFilter;
  folMap.magFilter = THREE.LinearFilter;
  folMap.needsUpdate = true;

  const grassMap = new THREE.DataTexture(grassColor, size, size, THREE.RGBAFormat);
  grassMap.colorSpace = THREE.SRGBColorSpace;
  grassMap.wrapS = THREE.RepeatWrapping;
  grassMap.wrapT = THREE.RepeatWrapping;
  grassMap.repeat.set(1.0, 1.5);
  grassMap.generateMipmaps = true;
  grassMap.minFilter = THREE.LinearMipmapLinearFilter;
  grassMap.magFilter = THREE.LinearFilter;
  grassMap.needsUpdate = true;

  const stipeMap = new THREE.DataTexture(stipeColor, size, size, THREE.RGBAFormat);
  stipeMap.colorSpace = THREE.SRGBColorSpace;
  stipeMap.wrapS = THREE.RepeatWrapping;
  stipeMap.wrapT = THREE.RepeatWrapping;
  stipeMap.repeat.set(1.5, 2.5);
  stipeMap.generateMipmaps = true;
  stipeMap.minFilter = THREE.LinearMipmapLinearFilter;
  stipeMap.magFilter = THREE.LinearFilter;
  stipeMap.needsUpdate = true;

  return {
    foliage: {
      map: folMap,
      normalMap: heightFieldToNormalTexture(folH, size, 2.8, 1.0, 2.5),
      roughnessMap: scalarFieldToDataTexture(folR, size, 1.0, 2.5),
      bumpMap: scalarFieldToDataTexture(folH, size, 1.0, 2.5),
    },
    grass: {
      map: grassMap,
      normalMap: heightFieldToNormalTexture(grassH, size, 0.95, 1.0, 1.5),
      roughnessMap: scalarFieldToDataTexture(grassR, size, 1.0, 1.5),
      bumpMap: scalarFieldToDataTexture(grassH, size, 1.0, 1.5),
    },
    stipe: {
      map: stipeMap,
      normalMap: heightFieldToNormalTexture(stipeH, size, 3.4, 1.5, 2.5),
      roughnessMap: scalarFieldToDataTexture(stipeR, size, 1.5, 2.5),
      bumpMap: scalarFieldToDataTexture(stipeH, size, 1.5, 2.5),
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

