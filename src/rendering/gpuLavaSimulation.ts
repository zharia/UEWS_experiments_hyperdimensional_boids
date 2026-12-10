/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import * as THREE from 'three';
import { GPUComputationRenderer } from 'three/examples/jsm/misc/GPUComputationRenderer.js';
import type { BiomeSample } from '../biome/BiomeField4D';

// =============================================================================
// PHYSICAL CONSTANTS & FP16-SAFE KELVIN ENCODING
// =============================================================================

/** Ambient deep-water quench baseline in Kelvin (25 °C). */
export const LAVA_AMBIENT_TEMP_K = 298.15;
/** Solidification threshold in Kelvin (~700 °C basaltic crust solidus). */
export const LAVA_SOLIDIFY_TEMP_K = 973.0;
/** Peak submarine eruption temperature in Kelvin (~1150 °C). */
export const LAVA_ERUPTION_TEMP_K = 1423.0;
/** Normalization span so [298.15 K .. 1498.15 K] maps safely inside [0.0 .. 1.0]. */
export const LAVA_TEMP_SPAN_K = 1200.0;

/** Physical footprint of the lava apron plane (in tank world units, inside volcanoGroup). */
export const LAVA_APRON_WIDTH = 3.4;
export const LAVA_APRON_DEPTH = 4.6;
/** Offset of the lava apron center relative to VOLCANO_CALDERA_01 group origin (camera-facing front-southeast flank). */
export const LAVA_APRON_OFFSET_X = 0.42;
export const LAVA_APRON_OFFSET_Z = 1.25;

export interface LavaSimulationDiagnostics {
  readonly backend: 'webgl2-float' | 'webgl2-halffloat' | 'headless-cpu-fallback';
  readonly gridSize: number;
  readonly substepsPerFrame: number;
  readonly activeHeatDrive: number;
  readonly meanFlowSpeed: number;
  readonly maxSurfaceTempK: number;
  readonly activeMoltenFraction: number;
  readonly crustCoverageFraction: number;
  readonly usesFloatTargets: boolean;
}

export interface LavaApronSample {
  readonly heightOffset: number;
  readonly moltenDepth: number;
  readonly crustThickness: number;
  readonly temperatureK: number;
}

/**
 * Encodes temperature in Kelvin to normalized [0.0, 1.0] texture storage
 * so HalfFloatType (FP16 max 65504) never overflows during T^4 radiation math.
 */
export function normalizeTemperatureK(tempK: number): number {
  const raw = (tempK - LAVA_AMBIENT_TEMP_K) / LAVA_TEMP_SPAN_K;
  return raw < 0 ? 0 : raw > 1 ? 1 : raw;
}

/**
 * Reconstructs physical Kelvin from normalized [0.0, 1.0] storage in 32-bit math.
 */
export function denormalizeTemperatureK(tempNorm: number): number {
  const clamped = tempNorm < 0 ? 0 : tempNorm > 1 ? 1 : tempNorm;
  return LAVA_AMBIENT_TEMP_K + clamped * LAVA_TEMP_SPAN_K;
}

/**
 * Temperature-dependent Bingham plastic yield strength tau_y(T).
 * Stiffens rapidly as molten basalt cools from 1423 K toward 973 K solidus,
 * creating self-channeling solidified levees at flow margins.
 */
export function computeBinghamYieldStrength(tempK: number): number {
  const hotFrac = Math.max(
    0,
    Math.min(1, (tempK - LAVA_SOLIDIFY_TEMP_K) / (LAVA_ERUPTION_TEMP_K - LAVA_SOLIDIFY_TEMP_K))
  );
  const coolFrac = 1.0 - hotFrac;
  return 0.004 + 0.085 * Math.pow(coolFrac, 3.0);
}

/**
 * Critical thickness h_crit below which Bingham lava ceases spreading and freezes into levees:
 * h_crit = tau_y(T) / max(0.05, |dH| / dx).
 */
export function computeCriticalThickness(tempK: number, slopeMagnitude: number): number {
  const tauY = computeBinghamYieldStrength(tempK);
  return tauY / Math.max(0.05, Math.abs(slopeMagnitude));
}

const VOLCANO_OUTER_PROFILE: ReadonlyArray<readonly [number, number]> = [
  [2.35, -0.95],
  [2.12, 0.0],
  [1.78, 0.72],
  [1.42, 1.52],
  [1.12, 2.32],
  [0.88, 3.08],
  [0.64, 3.16],
];

function evalBaseVolcanoProfileY(r: number): number {
  if (r >= 2.35) return -0.95;
  if (r <= 0.64) return 3.02;
  for (let i = 0; i < VOLCANO_OUTER_PROFILE.length - 1; i++) {
    const [r0, y0] = VOLCANO_OUTER_PROFILE[i];
    const [r1, y1] = VOLCANO_OUTER_PROFILE[i + 1];
    if (r <= r0 && r >= r1) {
      const t = (r0 - r) / (r0 - r1);
      return y0 + t * (y1 - y0);
    }
  }
  return 0.0;
}

/**
 * Computes the height of VOLCANO_CALDERA_01's ridged LatheGeometry outer flank at (vx, vz)
 * so the lava spillway hugs ridges and valleys accurately without clipping under rock or floating.
 */
export function sampleVolcanoConeHeight(vx: number, vz: number): number {
  const rWorld = Math.hypot(vx, vz);
  if (rWorld < 0.01) return 2.86;
  const theta = Math.atan2(vz, vx);

  let y = evalBaseVolcanoProfileY(rWorld);
  for (let iter = 0; iter < 3; iter++) {
    const ridge =
      Math.sin(theta * 9.0 + y * 1.1) * 0.12 +
      Math.cos(theta * 5.0 - y * 1.8) * 0.08 +
      Math.sin(theta * 14.0 + y * 3.2) * 0.03;
    const scaleR = 1.0 + ridge * (y > 0.25 ? 1.0 : 0.35);
    y = evalBaseVolcanoProfileY(rWorld / Math.max(0.65, scaleR));
  }

  let rimNotch =
    y > 2.55 ? Math.sin(theta * 7.0 + 0.6) * 0.22 * Math.min(1, (y - 2.55) / 0.55) : 0;
  if (y > 2.7 && vz > 0.25) {
    rimNotch -= 0.18 * Math.min(1.0, (vz - 0.25) / 0.45) * Math.min(1.0, (y - 2.7) / 0.45);
  }
  return y + rimNotch - sampleVolcanoSpillwayCutDepth(vx, vz);
}

function spillwayCenterX(vz: number): number {
  const t = Math.max(0, Math.min(1, (vz - 0.65) / 1.85));
  const smooth = t * t * (3 - 2 * t);
  return 0.06 + 0.62 * smooth + 0.14 * Math.sin(Math.max(0, vz - 0.65) * 2.5);
}

/**
 * Depth of the incised primary lava channel, in volcano-local metres.
 * Shared by the cone mesh and lava terrain sampler so the river occupies
 * a real cut in the volcano rather than sitting on a separate decal.
 */
export function sampleVolcanoSpillwayCutDepth(vx: number, vz: number): number {
  if (vz < 0.48 || vz > 2.62) return 0;
  const width = 0.22 + Math.max(0, vz - 0.75) * 0.10;
  const distance = Math.abs(vx - spillwayCenterX(vz));
  const across = Math.exp(-Math.pow(distance / width, 4));
  const entry = Math.max(0, Math.min(1, (vz - 0.48) / 0.22));
  const exit = Math.max(0, Math.min(1, (2.62 - vz) / 0.34));
  return 0.19 * across * Math.min(entry, exit);
}

/**
 * Analytic spillway apron terrain elevation in volcano-local space given apron-local (lx, lz).
 * Drapes cleanly outside the camera-facing front crater breach notch of VOLCANO_CALDERA_01
 * and cascades down onto a stepped seafloor pillow-basalt shelf above the sand bed.
 */
export function sampleVolcanoApronHeight(lx: number, lz: number): {
  elevation: number;
  roughness: number;
  ventRate: number;
  edgeMask: number;
} {
  // Position in volcanoGroup-local coordinates (cone center is at vx = 0, vz = 0)
  const vx = lx + LAVA_APRON_OFFSET_X;
  const vz = lz + LAVA_APRON_OFFSET_Z;
  const rVolc = Math.hypot(vx, vz);

  // Normalized elliptical footprint mask inside the plane
  const nx = lx / (LAVA_APRON_WIDTH * 0.5);
  const nz = lz / (LAVA_APRON_DEPTH * 0.5);
  const ellipR = Math.hypot(nx, nz);
  const edgeMask = Math.max(0, Math.min(1, 1.0 - Math.max(0, (ellipR - 0.68) / 0.30)));

  // Hug exact ridged surface of volcano cone on camera-facing front (+vz) flank & crater notch
  const coneSurface = sampleVolcanoConeHeight(vx, vz);
  const frontArc = Math.max(0, Math.min(1, (vz - 0.12) / 0.52));

  // Braided spillway channel running from crater notch (0.06, 0.74) down front slope onto apron (0.75, 2.35)
  const channelX = spillwayCenterX(vz);
  const dChannel = Math.abs(vx - channelX);
  const channelWidth = 0.29 + Math.max(0, vz - 0.75) * 0.16;
  const inSpillway = vz > 0.54 ? Math.exp(-(dChannel * dChannel) / (channelWidth * channelWidth)) : 0.0;

  // Crater breach throat ramp ensures magma pours smoothly over rim notch from dome (y ~ 2.86m)
  const breachRamp =
    vz > 0.55 && vz < 0.98
      ? Math.exp(-Math.pow((vz - 0.74) / 0.16, 2)) * inSpillway * 0.22
      : 0.0;

  // Raised pillow-basalt toe bench (stands above surrounding sand ripples at y_local ~ 0.24..0.36)
  const toeDist = Math.hypot((vx - 0.72) / 0.82, (vz - 2.15) / 0.66);
  const toeBench = Math.max(0, 1.0 - toeDist) * 0.18;

  const microUndulation =
    0.025 * Math.sin(vx * 3.8 + vz * 2.9) +
    0.015 * Math.cos(vx * 6.4 - vz * 5.2);

  // Tuck back-half slightly inside cone so only the front spillway emerges naturally from the rock
  const backTuck = -0.35 * (1.0 - frontArc);
  const spillwayLift = 0.10 - inSpillway * 0.035;

  let elevation =
    Math.max(coneSurface, -0.02) +
    spillwayLift * frontArc +
    breachRamp +
    toeBench +
    microUndulation * edgeMask +
    backTuck;
  // Blend outer apron margin smoothly below sand floor (-0.24m) so edges bury invisibly
  const floorHeight = -0.24;
  elevation = floorHeight + (elevation - floorHeight) * edgeMask;

  // Lower roughness inside molten spillway chute, higher on knobby pillow-basalt apron margins
  const roughness = Math.max(
    0.16,
    Math.min(
      0.92,
      0.52 + 0.22 * Math.sin(vx * 4.2 - vz * 3.7) - inSpillway * 0.28 + (1.0 - edgeMask) * 0.2
    )
  );

  // Primary crater notch breach vent (0.06, 0.74) + mid-flank glowing breakout fissure (0.48, 1.48)
  const d1 = Math.hypot(vx - 0.06, vz - 0.74);
  const d2 = Math.hypot(vx - 0.48, vz - 1.48);
  const ventPrimary = Math.exp(-(d1 * d1) / (0.20 * 0.20));
  const ventSecondary = 0.24 * Math.exp(-(d2 * d2) / (0.16 * 0.16));
  const ventRate = Math.min(1.0, ventPrimary + ventSecondary) * (edgeMask > 0.15 ? 1.0 : 0.0);

  return { elevation, roughness, ventRate, edgeMask };
}

// =============================================================================
// GLSL SHADER PIPELINE (3 PING-PONG COMPUTE PASSES + ZERO-COPY RENDER PASS)
// =============================================================================

const GLSL_TEMP_HELPERS = /* glsl */ `
const float LAVA_T_AMB = 298.15;
const float LAVA_T_SOLID = 973.0;
const float LAVA_T_ERUPT = 1423.0;
const float LAVA_T_SPAN = 1200.0;

float normalizeTemp(float tempK) {
  return clamp((tempK - LAVA_T_AMB) / LAVA_T_SPAN, 0.0, 1.0);
}

float denormalizeTemp(float tempNorm) {
  return LAVA_T_AMB + clamp(tempNorm, 0.0, 1.0) * LAVA_T_SPAN;
}

float binghamYieldStrength(float tempK) {
  float hotFrac = clamp((tempK - LAVA_T_SOLID) / (LAVA_T_ERUPT - LAVA_T_SOLID), 0.0, 1.0);
  float coolFrac = 1.0 - hotFrac;
  return 0.004 + 0.085 * coolFrac * coolFrac * coolFrac;
}
`;

/**
 * Pass 1a: Crust Accretion into uTerrainTex.g (h_crust).
 * Reads pre-flip uTerrainTex and uStateTex so crust gain exactly matches molten freeze deduction.
 */
export const LAVA_TERRAIN_ACCRETION_FRAGMENT = /* glsl */ `
uniform sampler2D uTerrainTex;
uniform sampler2D uStateTex;
uniform float uDt;
uniform float uFreezeRate;
uniform float uWeatheringRate;

${GLSL_TEMP_HELPERS}

void main() {
  vec2 uv = gl_FragCoord.xy / resolution.xy;
  vec4 terrain = texture2D(uTerrainTex, uv);
  vec4 state = texture2D(uStateTex, uv);

  float zBase = terrain.r;
  float hCrust = terrain.g;
  float roughness = terrain.b;
  float ventMask = terrain.a;

  float hLava = state.r;
  float tempK = denormalizeTemp(state.g);

  // Solidify cooled margins (T <= 973 K) into permanent basalt crust
  if (tempK <= LAVA_T_SOLID && hLava > 0.002) {
    float freezeFrac = clamp(uFreezeRate * uDt, 0.0, 0.35);
    float deltaFreeze = hLava * freezeFrac;
    hCrust = min(0.55, hCrust + deltaFreeze);
  } else if (hCrust > 0.36 && hLava < 0.002) {
    // Ultra-slow submarine erosion keeps multi-hour runs bounded cleanly
    hCrust = max(0.0, hCrust - uWeatheringRate * uDt);
  }

  gl_FragColor = vec4(zBase, hCrust, roughness, ventMask);
}
`;

/**
 * Pass 1b: Eruption Source Injection & Crust Solidification Deduction into uStateTex.
 * Reads pre-flip uTerrainTex and uStateTex.
 */
export const LAVA_ERUPTION_STATE_FRAGMENT = /* glsl */ `
uniform sampler2D uTerrainTex;
uniform sampler2D uStateTex;
uniform float uDt;
uniform float uHeatDrive;
uniform float uInjectRate;
uniform float uFreezeRate;
uniform float uTime;

${GLSL_TEMP_HELPERS}

void main() {
  vec2 uv = gl_FragCoord.xy / resolution.xy;
  vec4 terrain = texture2D(uTerrainTex, uv);
  vec4 state = texture2D(uStateTex, uv);

  float ventMask = terrain.a;
  float hLava = state.r;
  float tempK = denormalizeTemp(state.g);
  float speed = state.b;
  float crustAge = state.a;

  // 1. Source Injection: add molten magma at vent throats and mix temperature by volume weight
  if (ventMask > 0.005 && uHeatDrive > 0.02) {
    float surge = 0.76 + 0.24 * sin(uTime * 1.55 + uv.x * 8.0 + uv.y * 7.0);
    float dV = ventMask * uInjectRate * uHeatDrive * surge * uDt;
    float hNext = min(0.68, hLava + dV);
    float addedV = max(0.0, hNext - hLava);
    if (hNext > 1e-5) {
      float injectTemp = mix(1320.0, LAVA_T_ERUPT, clamp(uHeatDrive, 0.0, 1.0));
      tempK = (hLava * tempK + addedV * injectTemp) / hNext;
    }
    hLava = hNext;
    crustAge = max(0.0, crustAge - addedV * 3.5);
  }

  // 2. Matching freeze deduction when T <= 973 K and h_lava > 0.002
  if (tempK <= LAVA_T_SOLID && hLava > 0.002) {
    float freezeFrac = clamp(uFreezeRate * uDt, 0.0, 0.35);
    float deltaFreeze = hLava * freezeFrac;
    hLava = max(0.0, hLava - deltaFreeze);
    crustAge = min(1.0, crustAge + freezeFrac * 1.5);
  } else if (hLava <= 0.002) {
    tempK = mix(tempK, LAVA_T_AMB, min(1.0, uDt * 1.8));
    crustAge = min(1.0, crustAge + uDt * 0.12);
  }

  gl_FragColor = vec4(hLava, normalizeTemp(tempK), speed, crustAge);
}
`;

/**
 * Pass 2: Virtual Pipe Flux & Bingham Plastic Rheology Pass -> uFluxTex.
 * Enforces ClampToEdge boundary zero-flux conditions and strict CFL-safe volume conservation.
 */
export const LAVA_FLUX_BINGHAM_FRAGMENT = /* glsl */ `
uniform sampler2D uTerrainTex;
uniform sampler2D uStateTex;
uniform sampler2D uFluxTex;
uniform float uDt;
uniform float uGravity;
uniform float uCellSize;
uniform float uCellScale;

${GLSL_TEMP_HELPERS}

float totalElevation(vec2 sampleUv) {
  vec4 t = texture2D(uTerrainTex, sampleUv);
  vec4 s = texture2D(uStateTex, sampleUv);
  return t.r + t.g + s.r;
}

float updatePipeFlux(
  float oldFlux,
  float hSelf,
  float hDiff,
  float tempK,
  float friction
) {
  if (hSelf <= 0.001 || hDiff <= 0.0) {
    return oldFlux * 0.25;
  }
  float slope = hDiff / max(0.005, uCellSize);
  float tauY = binghamYieldStrength(tempK);
  float hCrit = tauY / max(0.05, slope);

  // Bingham yield check: thin margins damps rapidly to build levees
  if (hSelf < hCrit) {
    return oldFlux * 0.25;
  }

  float drag = clamp(0.84 - friction * 0.10, 0.68, 0.84);
  // Slope-driven virtual pipe acceleration scaled cleanly for real-time transport across grid resolutions
  float accel = uGravity * uCellScale * slope * clamp(hSelf / 0.08, 0.15, 2.2) / max(0.38, 0.44 + friction);
  return max(0.0, oldFlux * drag + uDt * accel);
}

void main() {
  vec2 texel = 1.0 / resolution.xy;
  vec2 uv = gl_FragCoord.xy * texel;

  // Strict domain boundary conditions (zero flux along outermost ring)
  if (
    uv.x <= texel.x * 1.5 ||
    uv.x >= 1.0 - texel.x * 1.5 ||
    uv.y <= texel.y * 1.5 ||
    uv.y >= 1.0 - texel.y * 1.5
  ) {
    gl_FragColor = vec4(0.0);
    return;
  }

  vec4 tSelf = texture2D(uTerrainTex, uv);
  vec4 sSelf = texture2D(uStateTex, uv);
  vec4 fSelf = texture2D(uFluxTex, uv);

  float hLava = sSelf.r;
  if (hLava <= 0.0005) {
    gl_FragColor = vec4(0.0);
    return;
  }

  float tempK = denormalizeTemp(sSelf.g);
  float friction = tSelf.b;
  float Hself = tSelf.r + tSelf.g + hLava;

  // Sample 4 cardinal neighbors (L, R, T, B)
  float HL = totalElevation(uv - vec2(texel.x, 0.0));
  float HR = totalElevation(uv + vec2(texel.x, 0.0));
  float HT = totalElevation(uv + vec2(0.0, texel.y));
  float HB = totalElevation(uv - vec2(0.0, texel.y));

  float fL = updatePipeFlux(fSelf.r, hLava, Hself - HL, tempK, friction);
  float fR = updatePipeFlux(fSelf.g, hLava, Hself - HR, tempK, friction);
  float fT = updatePipeFlux(fSelf.b, hLava, Hself - HT, tempK, friction);
  float fB = updatePipeFlux(fSelf.a, hLava, Hself - HB, tempK, friction);

  // Prevent outflow directly into zero-flux border ring
  if (uv.x <= texel.x * 2.5) fL = 0.0;
  if (uv.x >= 1.0 - texel.x * 2.5) fR = 0.0;
  if (uv.y >= 1.0 - texel.y * 2.5) fT = 0.0;
  if (uv.y <= texel.y * 2.5) fB = 0.0;

  // Volume conservation + strict 2D CFL clamp: total outflow during uDt cannot exceed 0.22 * hLava
  float totalOutDt = (fL + fR + fT + fB) * uDt;
  float maxTransfer = 0.22 * hLava;
  if (totalOutDt > maxTransfer) {
    float k = maxTransfer / (totalOutDt + 1e-6);
    fL *= k;
    fR *= k;
    fT *= k;
    fB *= k;
  }

  gl_FragColor = vec4(fL, fR, fT, fB);
}
`;

/**
 * Pass 3: Mass Transport, Upwind Thermal Advection & Stefan-Boltzmann T^4 Cooling -> uStateTex.
 * Reads uStateTex (current) and uFluxTex (freshly computed by Pass 2).
 */
export const LAVA_TRANSPORT_THERMAL_FRAGMENT = /* glsl */ `
uniform sampler2D uStateTex;
uniform sampler2D uFluxTex;
uniform float uDt;
uniform float uKRad;
uniform float uCellScale;

${GLSL_TEMP_HELPERS}

void main() {
  vec2 texel = 1.0 / resolution.xy;
  vec2 uv = gl_FragCoord.xy * texel;

  vec2 uvL = uv - vec2(texel.x, 0.0);
  vec2 uvR = uv + vec2(texel.x, 0.0);
  vec2 uvT = uv + vec2(0.0, texel.y);
  vec2 uvB = uv - vec2(0.0, texel.y);

  vec4 sSelf = texture2D(uStateTex, uv);
  vec4 fSelf = texture2D(uFluxTex, uv);

  // Opposing neighbor fluxes entering this cell
  vec4 fL = texture2D(uFluxTex, uvL);
  vec4 fR = texture2D(uFluxTex, uvR);
  vec4 fT = texture2D(uFluxTex, uvT);
  vec4 fB = texture2D(uFluxTex, uvB);

  float outL = fSelf.r * uDt;
  float outR = fSelf.g * uDt;
  float outT = fSelf.b * uDt;
  float outB = fSelf.a * uDt;

  float inL = fL.g * uDt; // Left neighbor's Right outflow
  float inR = fR.r * uDt; // Right neighbor's Left outflow
  float inT = fT.a * uDt; // Top neighbor's Bottom outflow
  float inB = fB.b * uDt; // Bottom neighbor's Top outflow

  float outTotal = outL + outR + outT + outB;
  float inTotal = inL + inR + inT + inB;

  float hPrev = sSelf.r;
  float hRem = max(0.0, hPrev - outTotal);
  float hNew = clamp(hRem + inTotal, 0.0, 0.72);

  // Upwind Thermal Advection across incoming + remaining volumes + gentle wet-neighbor diffusion
  vec4 sL = texture2D(uStateTex, uvL);
  vec4 sR = texture2D(uStateTex, uvR);
  vec4 sT = texture2D(uStateTex, uvT);
  vec4 sB = texture2D(uStateTex, uvB);

  float tSelf = denormalizeTemp(sSelf.g);
  float tL = denormalizeTemp(sL.g);
  float tR = denormalizeTemp(sR.g);
  float tT = denormalizeTemp(sT.g);
  float tB = denormalizeTemp(sB.g);

  float hMix = hRem + inTotal;
  float tempK = LAVA_T_AMB;
  if (hMix > 1e-5) {
    tempK = (hRem * tSelf + inL * tL + inR * tR + inT * tT + inB * tB) / hMix;
    float wL = step(0.002, sL.r);
    float wR = step(0.002, sR.r);
    float wT = step(0.002, sT.r);
    float wB = step(0.002, sB.r);
    float wSum = wL + wR + wT + wB;
    if (wSum > 0.5) {
      float tAvgWet = (wL * tL + wR * tR + wT * tT + wB * tB) / wSum;
      tempK = mix(tempK, tAvgWet, min(0.18, uDt * 4.5));
    }
  }

  // Scaled Stefan-Boltzmann radiative + submarine quench cooling in 32-bit ALU:
  // k_rad * (T^4 - T_amb^4) computed as (T/1000)^4 - (T_amb/1000)^4 to preserve precision
  if (hNew > 0.0005) {
    float tKilo = tempK * 0.001;
    float tAmbKilo = LAVA_T_AMB * 0.001;
    float t4 = tKilo * tKilo * tKilo * tKilo;
    float amb4 = tAmbKilo * tAmbKilo * tAmbKilo * tAmbKilo;
    float dTemp = (uKRad * max(0.0, t4 - amb4) * uDt) / max(0.09, hNew);
    tempK = clamp(tempK - dTemp, LAVA_T_AMB, 1498.15);
  } else {
    tempK = LAVA_T_AMB;
  }

  // Smooth velocity magnitude ||v|| stored in .b for flow-advected surface cracks
  float dtSafe = max(uDt, 1e-4);
  float fluxX = 0.5 * ((inL - outL) + (outR - inR)) / dtSafe;
  float fluxY = 0.5 * ((inB - outB) + (outT - inT)) / dtSafe;
  float rawSpeed = clamp(length(vec2(fluxX, fluxY)) / (max(0.04, hNew + 0.05) * max(0.5, uCellScale)), 0.0, 2.5);
  float speed = mix(sSelf.b, rawSpeed, min(1.0, uDt * 8.0));

  // Cooled age ratio smoothly tracks thermal quench
  float coolNorm = 1.0 - clamp((tempK - LAVA_T_AMB) / (LAVA_T_ERUPT - LAVA_T_AMB), 0.0, 1.0);
  float nextAge = mix(sSelf.a, coolNorm, min(1.0, uDt * 0.85));

  gl_FragColor = vec4(hNew, normalizeTemp(tempK), speed, nextAge);
}
`;

/**
 * Zero-Copy Surface Vertex Shader:
 * Reads uTerrainTex and uStateTex directly in VRAM, applies manual bilinear lookup
 * (so NearestFilter float textures interpolate smoothly without OES_texture_float_linear),
 * and computes dynamic surface normals via central finite differences.
 */
export const LAVA_SURFACE_VERTEX = /* glsl */ `
uniform sampler2D uTerrainTex;
uniform sampler2D uStateTex;
uniform vec2 uSimResolution;
uniform vec2 uWorldStep;

varying vec2 vUv;
varying vec3 vWorldPos;
varying vec3 vLocalNormal;
varying float vTotalHeight;

vec4 sampleBilinear(sampler2D tex, vec2 uvCoord, vec2 res) {
  vec2 st = uvCoord * res - 0.5;
  vec2 iuv = floor(st);
  vec2 f = fract(st);
  vec2 texel = 1.0 / res;

  vec2 uv00 = clamp((iuv + vec2(0.5, 0.5)) * texel, texel * 0.5, 1.0 - texel * 0.5);
  vec2 uv10 = clamp((iuv + vec2(1.5, 0.5)) * texel, texel * 0.5, 1.0 - texel * 0.5);
  vec2 uv01 = clamp((iuv + vec2(0.5, 1.5)) * texel, texel * 0.5, 1.0 - texel * 0.5);
  vec2 uv11 = clamp((iuv + vec2(1.5, 1.5)) * texel, texel * 0.5, 1.0 - texel * 0.5);

  vec4 c00 = texture2D(tex, uv00);
  vec4 c10 = texture2D(tex, uv10);
  vec4 c01 = texture2D(tex, uv01);
  vec4 c11 = texture2D(tex, uv11);

  return mix(mix(c00, c10, f.x), mix(c01, c11, f.x), f.y);
}

float totalHeightAt(vec2 uvCoord) {
  vec4 t = sampleBilinear(uTerrainTex, uvCoord, uSimResolution);
  vec4 s = sampleBilinear(uStateTex, uvCoord, uSimResolution);
  return t.r + t.g + s.r;
}

void main() {
  vUv = uv;
  vec2 texel = 1.0 / uSimResolution;

  float hC = totalHeightAt(uv);
  float hL = totalHeightAt(uv - vec2(texel.x, 0.0));
  float hR = totalHeightAt(uv + vec2(texel.x, 0.0));
  float hT = totalHeightAt(uv + vec2(0.0, texel.y));
  float hB = totalHeightAt(uv - vec2(0.0, texel.y));

  // PlaneGeometry rotated -PI/2 on X maps +u -> +X and +v -> -Z
  vec3 displaced = position;
  displaced.y += hC;

  vec3 nLocal = normalize(vec3(
    (hL - hR) / max(0.004, 2.0 * uWorldStep.x),
    1.0,
    (hT - hB) / max(0.004, 2.0 * uWorldStep.y)
  ));

  vLocalNormal = nLocal;
  vTotalHeight = hC;

  vec4 worldPosition = modelMatrix * vec4(displaced, 1.0);
  vWorldPos = worldPosition.xyz;
  gl_Position = projectionMatrix * viewMatrix * worldPosition;
}
`;

/**
 * Zero-Copy Surface Fragment Shader:
 * 3-material blending (Base volcanic rock -> Porous cooled basalt crust -> HDR blackbody molten lava)
 * with flow-advected Voronoi/FBM skin cracks, underwater caustic lighting, and clean rockless alpha cutout.
 */
export const LAVA_SURFACE_FRAGMENT = /* glsl */ `
uniform sampler2D uTerrainTex;
uniform sampler2D uStateTex;
uniform sampler2D uRockTex;
uniform vec2 uSimResolution;
uniform float uTime;
uniform float uHeatDrive;
uniform float uVolcanoPresence;
uniform float uCausticStrength;
uniform vec3 uBiomeTint;

varying vec2 vUv;
varying vec3 vWorldPos;
varying vec3 vLocalNormal;
varying float vTotalHeight;

${GLSL_TEMP_HELPERS}

vec4 sampleBilinearFrag(sampler2D tex, vec2 uvCoord, vec2 res) {
  vec2 st = uvCoord * res - 0.5;
  vec2 iuv = floor(st);
  vec2 f = fract(st);
  vec2 texel = 1.0 / res;

  vec2 uv00 = clamp((iuv + vec2(0.5, 0.5)) * texel, texel * 0.5, 1.0 - texel * 0.5);
  vec2 uv10 = clamp((iuv + vec2(1.5, 0.5)) * texel, texel * 0.5, 1.0 - texel * 0.5);
  vec2 uv01 = clamp((iuv + vec2(0.5, 1.5)) * texel, texel * 0.5, 1.0 - texel * 0.5);
  vec2 uv11 = clamp((iuv + vec2(1.5, 1.5)) * texel, texel * 0.5, 1.0 - texel * 0.5);

  return mix(
    mix(texture2D(tex, uv00), texture2D(tex, uv10), f.x),
    mix(texture2D(tex, uv01), texture2D(tex, uv11), f.x),
    f.y
  );
}

vec2 hash22(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.xx + p3.yz) * p3.zy);
}

float hash21(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

float valueNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
    mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}

float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 4; i++) {
    v += a * valueNoise(p);
    p = p * 2.06 + vec2(13.7, -7.4);
    a *= 0.5;
  }
  return v;
}

// Voronoi plate crack edge distance (returns 0 near plate cracks, ~1 at plate centers)
float voronoiEdge(vec2 x) {
  vec2 n = floor(x);
  vec2 f = fract(x);
  vec2 mg = vec2(0.0);
  vec2 mr = vec2(0.0);
  float md = 8.0;

  for (int j = -1; j <= 1; j++) {
    for (int i = -1; i <= 1; i++) {
      vec2 g = vec2(float(i), float(j));
      vec2 o = hash22(n + g);
      vec2 r = g + o - f;
      float d = dot(r, r);
      if (d < md) {
        md = d;
        mr = r;
        mg = g;
      }
    }
  }

  md = 8.0;
  for (int j = -1; j <= 1; j++) {
    for (int i = -1; i <= 1; i++) {
      vec2 g = mg + vec2(float(i), float(j));
      vec2 o = hash22(n + g);
      vec2 r = g + o - f;
      if (dot(mr - r, mr - r) > 1e-5) {
        md = min(md, dot(0.5 * (mr + r), normalize(r - mr)));
      }
    }
  }
  return md;
}

vec3 blackbodyRadiation(float tempK) {
  float t = clamp((tempK - LAVA_T_SOLID) / (LAVA_T_ERUPT - LAVA_T_SOLID), 0.0, 1.0);
  vec3 darkCrust = vec3(0.14, 0.018, 0.004);
  vec3 cherryRed = vec3(0.68, 0.075, 0.008);
  vec3 moltenOrange = vec3(1.12, 0.28, 0.02);
  vec3 brightAmber = vec3(1.42, 0.62, 0.07);
  vec3 coreAmberGold = vec3(1.68, 0.94, 0.16);

  vec3 col = mix(darkCrust, cherryRed, smoothstep(0.0, 0.26, t));
  col = mix(col, moltenOrange, smoothstep(0.26, 0.56, t));
  col = mix(col, brightAmber, smoothstep(0.56, 0.82, t));
  col = mix(col, coreAmberGold, smoothstep(0.82, 1.0, t));
  return col;
}

void main() {
  vec4 terrain = sampleBilinearFrag(uTerrainTex, vUv, uSimResolution);
  vec4 state = sampleBilinearFrag(uStateTex, vUv, uSimResolution);

  float hCrust = terrain.g;
  float roughness = terrain.b;
  float hLava = state.r;
  float tempK = denormalizeTemp(state.g);
  float flowSpeed = state.b;
  float crustAge = state.a;

  // Render ONLY where solidified basalt crust or molten lava exists so surrounding volcano cone & sand stay clean
  vec2 centered = (vUv - 0.5) * 2.0;
  float radial = length(centered);
  float footprintAlpha = smoothstep(0.98, 0.78, radial);
  float matterMask = smoothstep(0.001, 0.008, hLava + hCrust * 0.95);
  float alpha = clamp(matterMask * footprintAlpha * smoothstep(0.05, 0.24, uVolcanoPresence), 0.0, 1.0);
  if (alpha < 0.03) discard;

  vec3 N = dot(vLocalNormal, vLocalNormal) > 1e-8 ? normalize(vLocalNormal) : vec3(0.0, 1.0, 0.0);
  vec3 viewVec = cameraPosition - vWorldPos;
  vec3 V = dot(viewVec, viewVec) > 1e-8 ? normalize(viewVec) : vec3(0.0, 0.0, 1.0);
  vec3 L = normalize(vec3(0.28, 0.88, 0.35));
  float ndotl = max(dot(N, L), 0.0);
  float fresnel = pow(max(1.0 - max(dot(N, V), 0.0), 1e-4), 3.0);

  // Subtle underwater caustic shimmer onto cooled stone/crust
  float causticWave = sin(vWorldPos.x * 3.4 + uTime * 1.35 + sin(vWorldPos.z * 2.9 - uTime * 0.9));
  float caustic = pow(max(1e-4, causticWave * 0.5 + 0.5), 4.0) * uCausticStrength * max(dot(N, vec3(0.0, 1.0, 0.0)), 0.0);

  // 1. Base Volcanic Rock / Ash Transition Margin
  vec3 rockTex = texture2D(uRockTex, vUv * 4.5).rgb;
  vec3 baseAmbient = vec3(0.055, 0.06, 0.075);
  vec3 baseLit = rockTex * vec3(0.28, 0.25, 0.24) * (0.35 + 0.65 * ndotl) + baseAmbient;
  baseLit += uBiomeTint * caustic * 0.24;

  // 2. Solidified Porous Pillow Basalt Crust (hCrust > 0)
  float poreNoise = fbm(vUv * 44.0);
  float ropeBands = sin(vUv.x * 95.0 + poreNoise * 6.5) * 0.5 + 0.5;
  vec3 darkBasalt = mix(vec3(0.032, 0.032, 0.038), vec3(0.095, 0.088, 0.092), poreNoise * 0.72 + ropeBands * 0.28);
  vec3 H = dot(L + V, L + V) > 1e-6 ? normalize(L + V) : N;
  float quenchSpec = pow(max(dot(N, H), 1e-4), 22.0) * (0.28 + 0.32 * (1.0 - roughness));
  vec3 crustLit = darkBasalt * (0.28 + 0.72 * ndotl) + vec3(0.14, 0.20, 0.24) * (fresnel * 0.35 + quenchSpec) + uBiomeTint * caustic * 0.14;
  // Residual deep warmth through fresh basalt cracks
  float residualEmber = smoothstep(0.60, 0.06, crustAge) * smoothstep(0.18, 0.02, voronoiEdge(vUv * 24.0)) * 0.34 * max(0.30, uHeatDrive);
  crustLit += vec3(0.75, 0.14, 0.01) * residualEmber;

  // 3. Active Molten Lava with Bounded Dual-Phase Flowmap Crust Plates & Natural Blackbody Emission
  // Bounded [0, 1) dual-phase flow advection prevents uTime*velocity UV folding/speckles forever
  vec2 flowDir = normalize(mix(vec2(0.28, -0.96), vec2(N.x, -abs(N.z) - 0.20), 0.45));
  float flowCycle = uTime * 0.18;
  float ph0 = fract(flowCycle);
  float ph1 = fract(flowCycle + 0.5);
  float phaseBlend = abs(ph0 * 2.0 - 1.0);

  vec2 baseFlowUv = vUv * 9.5;
  vec2 uv0 = baseFlowUv - flowDir * (ph0 * 1.25);
  vec2 uv1 = baseFlowUv - flowDir * (ph1 * 1.25);
  float warp0 = fbm(uv0 * 0.85);
  float warp1 = fbm(uv1 * 0.85);
  float edge0 = voronoiEdge(uv0 + vec2(warp0 * 0.36));
  float edge1 = voronoiEdge(uv1 + vec2(warp1 * 0.36));
  float plateEdge = mix(edge0, edge1, phaseBlend);

  // A cheap, directional surface current makes the river read as moving even at low solver resolution.
  // Longitudinal bands follow the downslope flow; cross-current interference supplies turbulent ripples.
  float alongFlow = dot(vUv, flowDir);
  float acrossFlow = dot(vUv, vec2(-flowDir.y, flowDir.x));
  float currentBand = sin(alongFlow * 118.0 - uTime * (3.2 + min(flowSpeed, 1.5) * 2.8)
    + sin(acrossFlow * 31.0 + uTime * 1.7) * 1.35);
  float crossRipple = sin(acrossFlow * 76.0 - alongFlow * 24.0 - uTime * 2.4);
  float turbulence = currentBand * 0.55 + crossRipple * 0.30 + (warp0 - 0.5) * 0.65;
  float movingHighlight = smoothstep(0.28, 0.92, turbulence) * (0.16 + 0.20 * min(flowSpeed, 1.0));

  // Hot, fast channels retain an open incandescent core; slow, cool margins become dark crust.
  float tempHot = clamp((tempK - LAVA_T_SOLID) / 450.0, 0.0, 1.0);
  float mobile = smoothstep(0.025, 0.42, flowSpeed);
  float openness = clamp(0.20 + 0.40 * tempHot + 0.16 * mobile, 0.18, 0.76);
  float crackFactor = 1.0 - smoothstep(0.03, openness, plateEdge);
  float edgeCooling = smoothstep(0.30, 0.88, plateEdge) * (1.0 - tempHot) * (1.0 - mobile);
  float thinGlow = smoothstep(0.45, 0.0, plateEdge) * 0.26 + pow(max(tempHot, 1e-4), 1.45) * 0.42;

  vec3 hotMaroonSkin = mix(vec3(0.20, 0.032, 0.008), vec3(0.46, 0.072, 0.012), tempHot);
  vec3 cooledSkin = mix(darkBasalt * 0.85 + vec3(0.04, 0.01, 0.005), hotMaroonSkin, smoothstep(0.08, 0.65, tempHot));
  cooledSkin = mix(cooledSkin, darkBasalt * 0.72, edgeCooling * 0.78);
  vec3 blackbody = blackbodyRadiation(tempK) * (0.76 + 0.24 * clamp(uHeatDrive, 0.0, 1.1));
  vec3 moltenLit = mix(cooledSkin * (0.55 + 0.45 * ndotl), blackbody, clamp(crackFactor * 1.05 + thinGlow, 0.0, 1.0));
  moltenLit += vec3(1.0, 0.30, 0.045) * movingHighlight * (0.35 + 0.65 * tempHot);
  // Subtle steam-quench specular on glassy lava lobes
  moltenLit += vec3(0.20, 0.14, 0.10) * fresnel * 0.22;

  // Three-Material Smooth Blending
  float crustBlend = smoothstep(0.001, 0.010, hCrust);
  float lavaBlend = smoothstep(0.002, 0.009, hLava);

  vec3 color = mix(baseLit, crustLit, crustBlend);
  color = mix(color, moltenLit, lavaBlend);

  gl_FragColor = vec4(color, alpha);
}
`;

// =============================================================================
// GPU PING-PONG LAVA SIMULATION CONTROLLER
// =============================================================================

export class GpuLavaSimulation {
  public readonly mesh: THREE.Mesh;
  public readonly material: THREE.ShaderMaterial;
  public readonly geometry: THREE.PlaneGeometry;

  private readonly gridSize: number;
  private readonly substepsPerFrame: number;
  private readonly backend: 'webgl2-float' | 'webgl2-halffloat' | 'headless-cpu-fallback';
  private readonly usesFloatTargets: boolean;

  private gpuCompute: GPUComputationRenderer | null = null;
  private terrainRT: [THREE.WebGLRenderTarget, THREE.WebGLRenderTarget] | null = null;
  private stateRT: [THREE.WebGLRenderTarget, THREE.WebGLRenderTarget] | null = null;
  private fluxRT: [THREE.WebGLRenderTarget, THREE.WebGLRenderTarget] | null = null;
  private terrainIdx = 0;
  private stateIdx = 0;
  private fluxIdx = 0;

  private passTerrainMat: THREE.ShaderMaterial | null = null;
  private passStateMat: THREE.ShaderMaterial | null = null;
  private passFluxMat: THREE.ShaderMaterial | null = null;
  private passTransportMat: THREE.ShaderMaterial | null = null;

  private fallbackTerrainTex: THREE.DataTexture;
  private fallbackStateTex: THREE.DataTexture;

  // Coarse 32x32 analytic / lightweight CPU probe (zero gl.readPixels pipeline stalls)
  private readonly coarseSize = 32;
  private readonly coarseElevation: Float32Array;
  private readonly coarseVentRate: Float32Array;
  private readonly coarseCrust: Float32Array;
  private readonly coarseLava: Float32Array;
  private readonly coarseTempK: Float32Array;

  private lastHeatDrive = 0.75;
  private lastMeanSpeed = 0.35;
  private lastMaxTempK = LAVA_ERUPTION_TEMP_K;
  private lastMoltenFrac = 0.08;
  private lastCrustFrac = 0.06;
  private disposed = false;

  constructor(options: {
    renderer?: THREE.WebGLRenderer;
    rockTexture: THREE.Texture;
    isSoftwareGl?: boolean;
  }) {
    const { renderer, rockTexture, isSoftwareGl = false } = options;

    const coarseCount = this.coarseSize * this.coarseSize;
    this.coarseElevation = new Float32Array(coarseCount);
    this.coarseVentRate = new Float32Array(coarseCount);
    this.coarseCrust = new Float32Array(coarseCount);
    this.coarseLava = new Float32Array(coarseCount);
    this.coarseTempK = new Float32Array(coarseCount);
    this.coarseTempK.fill(LAVA_AMBIENT_TEMP_K);

    // Detect WebGL2 + EXT_color_buffer_float capability safely
    let canUseGpu = false;
    let useFloatType = false;
    if (renderer && renderer.capabilities?.isWebGL2 && renderer.capabilities.maxVertexTextures > 0) {
      const gl = renderer.getContext();
      if (gl && typeof gl.getExtension === 'function') {
        const hasFloatColorBuffer = Boolean(gl.getExtension('EXT_color_buffer_float'));
        useFloatType = hasFloatColorBuffer;
        canUseGpu = true;
      }
    }

    this.usesFloatTargets = canUseGpu && useFloatType;
    this.backend = !canUseGpu
      ? 'headless-cpu-fallback'
      : useFloatType
        ? 'webgl2-float'
        : 'webgl2-halffloat';

    this.gridSize = isSoftwareGl ? 128 : 256;
    this.substepsPerFrame = isSoftwareGl ? 4 : 6;

    const renderSegs = isSoftwareGl ? 128 : 224;
    this.geometry = new THREE.PlaneGeometry(LAVA_APRON_WIDTH, LAVA_APRON_DEPTH, renderSegs, renderSegs);
    this.geometry.rotateX(-Math.PI / 2);

    // Seed CPU initial terrain + starting molten fissure channel textures
    const initTerrainData = this.buildInitialTerrainData(this.gridSize);
    const initStateData = this.buildInitialStateData(this.gridSize, initTerrainData);

    this.fallbackTerrainTex = new THREE.DataTexture(
      initTerrainData,
      this.gridSize,
      this.gridSize,
      THREE.RGBAFormat,
      THREE.FloatType
    );
    this.fallbackTerrainTex.wrapS = THREE.ClampToEdgeWrapping;
    this.fallbackTerrainTex.wrapT = THREE.ClampToEdgeWrapping;
    this.fallbackTerrainTex.minFilter = THREE.NearestFilter;
    this.fallbackTerrainTex.magFilter = THREE.NearestFilter;
    this.fallbackTerrainTex.needsUpdate = true;

    this.fallbackStateTex = new THREE.DataTexture(
      initStateData,
      this.gridSize,
      this.gridSize,
      THREE.RGBAFormat,
      THREE.FloatType
    );
    this.fallbackStateTex.wrapS = THREE.ClampToEdgeWrapping;
    this.fallbackStateTex.wrapT = THREE.ClampToEdgeWrapping;
    this.fallbackStateTex.minFilter = THREE.NearestFilter;
    this.fallbackStateTex.magFilter = THREE.NearestFilter;
    this.fallbackStateTex.needsUpdate = true;

    this.seedCoarseGrid();

    if (canUseGpu && renderer) {
      try {
        this.initGpuPipeline(renderer, useFloatType);
      } catch {
        // Safe fallback if mock/headless GL fails during render target creation
        this.disposeGpuOnly();
      }
    }

    const activeTerrainTex = this.terrainRT ? this.terrainRT[this.terrainIdx].texture : this.fallbackTerrainTex;
    const activeStateTex = this.stateRT ? this.stateRT[this.stateIdx].texture : this.fallbackStateTex;

    this.material = new THREE.ShaderMaterial({
      uniforms: {
        uTerrainTex: { value: activeTerrainTex },
        uStateTex: { value: activeStateTex },
        uRockTex: { value: rockTexture },
        uSimResolution: { value: new THREE.Vector2(this.gridSize, this.gridSize) },
        uWorldStep: {
          value: new THREE.Vector2(LAVA_APRON_WIDTH / this.gridSize, LAVA_APRON_DEPTH / this.gridSize),
        },
        uTime: { value: 0 },
        uHeatDrive: { value: 0.85 },
        uVolcanoPresence: { value: 0.90 },
        uCausticStrength: { value: 0.45 },
        uBiomeTint: { value: new THREE.Color(0.24, 0.56, 0.78) },
      },
      vertexShader: LAVA_SURFACE_VERTEX,
      fragmentShader: LAVA_SURFACE_FRAGMENT,
      transparent: true,
      depthWrite: true,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
      side: THREE.FrontSide,
    });

    this.mesh = new THREE.Mesh(this.geometry, this.material);
    this.mesh.name = 'GPU_LAVA_FLOW_FIELD_01';
    this.mesh.position.set(LAVA_APRON_OFFSET_X, 0.0, LAVA_APRON_OFFSET_Z);
    this.mesh.frustumCulled = false;

    // Pre-warm GPU lava stream across crater spillway so active rivers glow from frame 1
    if (this.gpuCompute) {
      this.warmup(72);
    } else {
      this.stepCoarseProbe(0.5, 0.85);
    }
  }

  private buildInitialTerrainData(res: number): Float32Array {
    const data = new Float32Array(res * res * 4);
    for (let j = 0; j < res; j++) {
      const v = (j + 0.5) / res;
      const lz = (0.5 - v) * LAVA_APRON_DEPTH;
      for (let i = 0; i < res; i++) {
        const u = (i + 0.5) / res;
        const lx = (u - 0.5) * LAVA_APRON_WIDTH;
        const sample = sampleVolcanoApronHeight(lx, lz);
        const idx = (j * res + i) * 4;
        data[idx + 0] = sample.elevation;
        // Pre-seed ancient pillow-basalt apron & channel levees along the front spillway
        const vx = lx + LAVA_APRON_OFFSET_X;
        const vz = lz + LAVA_APRON_OFFSET_Z;
        const cx = spillwayCenterX(vz);
        const dPath = Math.abs(vx - cx);
        const leveeProfile = Math.exp(-Math.pow((dPath - 0.24) / 0.16, 2));
        const apronLobe =
          vz > 1.45 && vz < 2.65
            ? Math.exp(-Math.pow((vx - 0.72) / 0.58, 2) - Math.pow((vz - 2.08) / 0.42, 2))
            : 0.0;
        const preCrust =
          vz > 0.70 && vz < 2.65
            ? (0.045 * leveeProfile + 0.055 * apronLobe) * sample.edgeMask
            : 0.0;
        data[idx + 1] = preCrust;
        data[idx + 2] = sample.roughness;
        data[idx + 3] = sample.ventRate;
      }
    }
    return data;
  }

  private buildInitialStateData(res: number, terrainData: Float32Array): Float32Array {
    const data = new Float32Array(res * res * 4);
    const tAmbNorm = normalizeTemperatureK(LAVA_AMBIENT_TEMP_K);
    for (let j = 0; j < res; j++) {
      const v = (j + 0.5) / res;
      const lz = (0.5 - v) * LAVA_APRON_DEPTH;
      for (let i = 0; i < res; i++) {
        const u = (i + 0.5) / res;
        const lx = (u - 0.5) * LAVA_APRON_WIDTH;
        const idx = (j * res + i) * 4;
        const vent = terrainData[idx + 3];

        // Seed continuous glowing magma river from crater breach notch down to the front seafloor apron
        const vx = lx + LAVA_APRON_OFFSET_X;
        const vz = lz + LAVA_APRON_OFFSET_Z;
        const dGully = Math.abs(vx - spillwayCenterX(vz));
        const streamReach = vz >= 0.62 && vz <= 2.58 ? 1.0 - Math.max(0, (vz - 2.02) / 0.56) : 0.0;
        const preChannel =
          streamReach > 0
            ? 0.16 * Math.exp(-(dGully * dGully) / 0.075) * Math.max(0, streamReach)
            : 0.0;
        const depth = Math.min(0.28, vent * 0.20 + preChannel);
        const localTempK = depth > 0.002 ? 1380.0 - Math.max(0, vz - 0.75) * 145.0 : LAVA_AMBIENT_TEMP_K;

        data[idx + 0] = depth;
        data[idx + 1] =
          depth > 0.002 ? normalizeTemperatureK(Math.max(1060.0, localTempK)) : tAmbNorm;
        data[idx + 2] = depth > 0.002 ? 0.55 : 0.0;
        data[idx + 3] = depth > 0.002 ? 0.12 : 1.0;
      }
    }
    return data;
  }

  private initGpuPipeline(renderer: THREE.WebGLRenderer, useFloatType: boolean): void {
    const gpu = new GPUComputationRenderer(this.gridSize, this.gridSize, renderer);
    gpu.setDataType(useFloatType ? THREE.FloatType : THREE.HalfFloatType);

    this.terrainRT = [
      gpu.createRenderTarget(
        this.gridSize,
        this.gridSize,
        THREE.ClampToEdgeWrapping,
        THREE.ClampToEdgeWrapping,
        THREE.NearestFilter,
        THREE.NearestFilter
      ),
      gpu.createRenderTarget(
        this.gridSize,
        this.gridSize,
        THREE.ClampToEdgeWrapping,
        THREE.ClampToEdgeWrapping,
        THREE.NearestFilter,
        THREE.NearestFilter
      ),
    ];

    this.stateRT = [
      gpu.createRenderTarget(
        this.gridSize,
        this.gridSize,
        THREE.ClampToEdgeWrapping,
        THREE.ClampToEdgeWrapping,
        THREE.NearestFilter,
        THREE.NearestFilter
      ),
      gpu.createRenderTarget(
        this.gridSize,
        this.gridSize,
        THREE.ClampToEdgeWrapping,
        THREE.ClampToEdgeWrapping,
        THREE.NearestFilter,
        THREE.NearestFilter
      ),
    ];

    this.fluxRT = [
      gpu.createRenderTarget(
        this.gridSize,
        this.gridSize,
        THREE.ClampToEdgeWrapping,
        THREE.ClampToEdgeWrapping,
        THREE.NearestFilter,
        THREE.NearestFilter
      ),
      gpu.createRenderTarget(
        this.gridSize,
        this.gridSize,
        THREE.ClampToEdgeWrapping,
        THREE.ClampToEdgeWrapping,
        THREE.NearestFilter,
        THREE.NearestFilter
      ),
    ];

    // Upload initial static/state textures into double-buffered FBOs
    gpu.renderTexture(this.fallbackTerrainTex, this.terrainRT[0]);
    gpu.renderTexture(this.fallbackTerrainTex, this.terrainRT[1]);
    gpu.renderTexture(this.fallbackStateTex, this.stateRT[0]);
    gpu.renderTexture(this.fallbackStateTex, this.stateRT[1]);

    const zeroFluxData = new Float32Array(this.gridSize * this.gridSize * 4);
    const zeroFluxTex = new THREE.DataTexture(
      zeroFluxData,
      this.gridSize,
      this.gridSize,
      THREE.RGBAFormat,
      THREE.FloatType
    );
    zeroFluxTex.needsUpdate = true;
    gpu.renderTexture(zeroFluxTex, this.fluxRT[0]);
    gpu.renderTexture(zeroFluxTex, this.fluxRT[1]);
    zeroFluxTex.dispose();

    const cellSize = (LAVA_APRON_WIDTH + LAVA_APRON_DEPTH) * 0.5 / this.gridSize;
    const cellScale = this.gridSize / 256.0;

    this.passTerrainMat = gpu.createShaderMaterial(LAVA_TERRAIN_ACCRETION_FRAGMENT, {
      uTerrainTex: { value: null },
      uStateTex: { value: null },
      uDt: { value: 0.016 },
      uFreezeRate: { value: 0.55 },
      uWeatheringRate: { value: 0.016 },
    });

    this.passStateMat = gpu.createShaderMaterial(LAVA_ERUPTION_STATE_FRAGMENT, {
      uTerrainTex: { value: null },
      uStateTex: { value: null },
      uDt: { value: 0.016 },
      uHeatDrive: { value: 0.85 },
      uInjectRate: { value: 1.85 },
      uFreezeRate: { value: 0.55 },
      uTime: { value: 0.0 },
    });

    this.passFluxMat = gpu.createShaderMaterial(LAVA_FLUX_BINGHAM_FRAGMENT, {
      uTerrainTex: { value: null },
      uStateTex: { value: null },
      uFluxTex: { value: null },
      uDt: { value: 0.016 },
      uGravity: { value: 22.0 },
      uCellSize: { value: cellSize },
      uCellScale: { value: cellScale },
    });

    this.passTransportMat = gpu.createShaderMaterial(LAVA_TRANSPORT_THERMAL_FRAGMENT, {
      uStateTex: { value: null },
      uFluxTex: { value: null },
      uDt: { value: 0.016 },
      uKRad: { value: 1.85 },
      uCellScale: { value: cellScale },
    });

    this.gpuCompute = gpu;
  }

  private runSubstep(subDt: number, heatDrive: number, elapsedTime: number): void {
    if (
      !this.gpuCompute ||
      !this.terrainRT ||
      !this.stateRT ||
      !this.fluxRT ||
      !this.passTerrainMat ||
      !this.passStateMat ||
      !this.passFluxMat ||
      !this.passTransportMat
    ) {
      return;
    }

    const tRead = this.terrainRT[this.terrainIdx];
    const tWrite = this.terrainRT[1 - this.terrainIdx];
    const sRead = this.stateRT[this.stateIdx];
    const sWrite = this.stateRT[1 - this.stateIdx];

    // Pass 1a & Pass 1b read the exact same pre-flip terrain + state so freeze mass conservation holds
    this.passTerrainMat.uniforms.uTerrainTex.value = tRead.texture;
    this.passTerrainMat.uniforms.uStateTex.value = sRead.texture;
    this.passTerrainMat.uniforms.uDt.value = subDt;
    this.gpuCompute.doRenderTarget(this.passTerrainMat, tWrite);

    this.passStateMat.uniforms.uTerrainTex.value = tRead.texture;
    this.passStateMat.uniforms.uStateTex.value = sRead.texture;
    this.passStateMat.uniforms.uDt.value = subDt;
    this.passStateMat.uniforms.uHeatDrive.value = heatDrive;
    this.passStateMat.uniforms.uTime.value = elapsedTime;
    this.gpuCompute.doRenderTarget(this.passStateMat, sWrite);

    this.terrainIdx = 1 - this.terrainIdx;
    this.stateIdx = 1 - this.stateIdx;

    // Pass 2: Virtual Pipe Flux & Bingham Rheology -> fluxRT[1 - fluxIdx]
    const fRead = this.fluxRT[this.fluxIdx];
    const fWrite = this.fluxRT[1 - this.fluxIdx];
    this.passFluxMat.uniforms.uTerrainTex.value = this.terrainRT[this.terrainIdx].texture;
    this.passFluxMat.uniforms.uStateTex.value = this.stateRT[this.stateIdx].texture;
    this.passFluxMat.uniforms.uFluxTex.value = fRead.texture;
    this.passFluxMat.uniforms.uDt.value = subDt;
    this.gpuCompute.doRenderTarget(this.passFluxMat, fWrite);
    this.fluxIdx = 1 - this.fluxIdx;

    // Pass 3: Mass Transport, Upwind Thermal Advection & T^4 Cooling -> stateRT[1 - stateIdx]
    const sTransportRead = this.stateRT[this.stateIdx];
    const sTransportWrite = this.stateRT[1 - this.stateIdx];
    this.passTransportMat.uniforms.uStateTex.value = sTransportRead.texture;
    this.passTransportMat.uniforms.uFluxTex.value = this.fluxRT[this.fluxIdx].texture;
    this.passTransportMat.uniforms.uDt.value = subDt;
    this.gpuCompute.doRenderTarget(this.passTransportMat, sTransportWrite);
    this.stateIdx = 1 - this.stateIdx;
  }

  private warmup(substeps: number): void {
    const subDt = 0.02;
    for (let i = 0; i < substeps; i++) {
      this.runSubstep(subDt, 0.85, i * subDt);
    }
    this.syncRenderTextures();
  }

  private syncRenderTextures(): void {
    if (this.terrainRT && this.stateRT) {
      this.material.uniforms.uTerrainTex.value = this.terrainRT[this.terrainIdx].texture;
      this.material.uniforms.uStateTex.value = this.stateRT[this.stateIdx].texture;
    }
  }

  private seedCoarseGrid(): void {
    const n = this.coarseSize;
    for (let j = 0; j < n; j++) {
      const v = (j + 0.5) / n;
      const lz = (0.5 - v) * LAVA_APRON_DEPTH;
      for (let i = 0; i < n; i++) {
        const u = (i + 0.5) / n;
        const lx = (u - 0.5) * LAVA_APRON_WIDTH;
        const s = sampleVolcanoApronHeight(lx, lz);
        const k = j * n + i;
        this.coarseElevation[k] = s.elevation;
        this.coarseVentRate[k] = s.ventRate;
        this.coarseLava[k] = s.ventRate * 0.12;
        this.coarseTempK[k] = s.ventRate > 0.1 ? 1360.0 : LAVA_AMBIENT_TEMP_K;
      }
    }
  }

  private stepCoarseProbe(dt: number, heatDrive: number): void {
    const n = this.coarseSize;
    let activeCount = 0;
    let crustCount = 0;
    let maxT = LAVA_AMBIENT_TEMP_K;
    let speedAcc = 0;

    for (let j = 1; j < n - 1; j++) {
      for (let i = 1; i < n - 1; i++) {
        const k = j * n + i;
        const vent = this.coarseVentRate[k];
        let h = this.coarseLava[k];
        let t = this.coarseTempK[k];

        if (vent > 0.02 && heatDrive > 0.02) {
          const dV = vent * 0.48 * heatDrive * dt;
          const hNext = Math.min(0.62, h + dV);
          if (hNext > 1e-5) {
            t = (h * t + (hNext - h) * LAVA_ERUPTION_TEMP_K) / hNext;
          }
          h = hNext;
        }

        // Diffusion downhill toward front (+Z => j-1) and east (+X => i+1) spillway
        const hSelfTotal = this.coarseElevation[k] + this.coarseCrust[k] + h;
        const kFront = (j - 1) * n + i;
        const hFrontTotal = this.coarseElevation[kFront] + this.coarseCrust[kFront] + this.coarseLava[kFront];
        const kEast = k + 1;
        const hEastTotal = this.coarseElevation[kEast] + this.coarseCrust[kEast] + this.coarseLava[kEast];
        const dHFront = hSelfTotal - hFrontTotal;
        const dHEast = hSelfTotal - hEastTotal;
        const targetK = dHFront >= dHEast ? kFront : kEast;
        const dH = Math.max(dHFront, dHEast);
        const hCrit = computeCriticalThickness(t, dH / (LAVA_APRON_WIDTH / n));
        if (dH > 0.002 && h > hCrit * 0.45) {
          const transfer = Math.min(h * 0.35, dH * 0.25 * dt * 4.5);
          h -= transfer;
          const nextH = this.coarseLava[targetK] + transfer;
          this.coarseTempK[targetK] =
            nextH > 1e-5 ? (this.coarseLava[targetK] * this.coarseTempK[targetK] + transfer * t) / nextH : t;
          this.coarseLava[targetK] = nextH;
          speedAcc += transfer / Math.max(dt, 1e-4);
        }

        if (h > 0.0005) {
          const tKilo = t * 0.001;
          const ambKilo = LAVA_AMBIENT_TEMP_K * 0.001;
          const cool = (1.85 * Math.max(0, Math.pow(tKilo, 4) - Math.pow(ambKilo, 4)) * dt) / Math.max(0.05, h);
          t = Math.max(LAVA_AMBIENT_TEMP_K, t - cool);
          if (t <= LAVA_SOLIDIFY_TEMP_K && h > 0.002) {
            const df = h * Math.min(0.35, 0.55 * dt);
            h -= df;
            this.coarseCrust[k] = Math.min(0.55, this.coarseCrust[k] + df);
          }
        } else {
          t = LAVA_AMBIENT_TEMP_K;
        }

        this.coarseLava[k] = h;
        this.coarseTempK[k] = t;

        if (h > 0.005) activeCount++;
        if (this.coarseCrust[k] > 0.003) crustCount++;
        if (t > maxT) maxT = t;
      }
    }

    const total = n * n;
    this.lastMaxTempK = maxT;
    this.lastMoltenFrac = activeCount / total;
    this.lastCrustFrac = crustCount / total;
    this.lastMeanSpeed = activeCount > 0 ? Math.min(2.5, speedAcc / activeCount) : 0;
  }

  /**
   * Advances the GPU Ping-Pong FBO simulation across 4–6 substeps and updates visual uniforms
   * with zero per-frame heap allocations.
   */
  public step(
    dt: number,
    heatDrive: number,
    volcanoPresence: number,
    elapsedTime: number,
    biome?: BiomeSample,
    causticStrength: number = 0.5
  ): void {
    if (this.disposed) return;

    const clampedDt = Math.max(0.001, Math.min(0.05, dt));
    const clampedHeat = Math.max(0, Math.min(1.25, heatDrive));
    const clampedPresence = Math.max(0, Math.min(1, volcanoPresence));
    this.lastHeatDrive = clampedHeat;

    const visible = clampedPresence > 0.04;
    this.mesh.visible = visible;
    if (!visible) return;

    const effectiveHeat = Math.max(0.42, clampedHeat * (0.55 + 0.45 * clampedPresence));

    if (this.gpuCompute) {
      const subDt = clampedDt / this.substepsPerFrame;
      for (let s = 0; s < this.substepsPerFrame; s++) {
        this.runSubstep(subDt, effectiveHeat, elapsedTime + s * subDt);
      }
      this.syncRenderTextures();
    }

    // Step lightweight coarse probe slowly for synchronous CPU diagnostics (no gl.readPixels)
    this.stepCoarseProbe(clampedDt, effectiveHeat);

    this.material.uniforms.uTime.value = elapsedTime;
    this.material.uniforms.uHeatDrive.value = clampedHeat;
    this.material.uniforms.uVolcanoPresence.value = clampedPresence;
    this.material.uniforms.uCausticStrength.value = causticStrength;
    if (biome) {
      (this.material.uniforms.uBiomeTint.value as THREE.Color).setRGB(
        biome.causticTint[0],
        biome.causticTint[1],
        biome.causticTint[2]
      );
    }
  }

  /**
   * Non-stalling coarse CPU sample of lava/crust height at a volcano-local (vx, vz) point.
   */
  public sampleCoarseLavaAt(volcanoLocalX: number, volcanoLocalZ: number): LavaApronSample {
    const lx = volcanoLocalX - LAVA_APRON_OFFSET_X;
    const lz = volcanoLocalZ - LAVA_APRON_OFFSET_Z;
    const u = lx / LAVA_APRON_WIDTH + 0.5;
    const v = 0.5 - lz / LAVA_APRON_DEPTH;
    if (u < 0 || u > 1 || v < 0 || v > 1) {
      return {
        heightOffset: 0,
        moltenDepth: 0,
        crustThickness: 0,
        temperatureK: LAVA_AMBIENT_TEMP_K,
      };
    }

    const i = Math.max(0, Math.min(this.coarseSize - 1, Math.floor(u * this.coarseSize)));
    const j = Math.max(0, Math.min(this.coarseSize - 1, Math.floor(v * this.coarseSize)));
    const k = j * this.coarseSize + i;
    return {
      heightOffset: this.coarseElevation[k] + this.coarseCrust[k] + this.coarseLava[k],
      moltenDepth: this.coarseLava[k],
      crustThickness: this.coarseCrust[k],
      temperatureK: this.coarseTempK[k],
    };
  }

  public getDiagnostics(): LavaSimulationDiagnostics {
    return {
      backend: this.backend,
      gridSize: this.gridSize,
      substepsPerFrame: this.substepsPerFrame,
      activeHeatDrive: this.lastHeatDrive,
      meanFlowSpeed: this.lastMeanSpeed,
      maxSurfaceTempK: this.lastMaxTempK,
      activeMoltenFraction: this.lastMoltenFrac,
      crustCoverageFraction: this.lastCrustFrac,
      usesFloatTargets: this.usesFloatTargets,
    };
  }

  private disposeGpuOnly(): void {
    if (this.terrainRT) {
      this.terrainRT[0].dispose();
      this.terrainRT[1].dispose();
      this.terrainRT = null;
    }
    if (this.stateRT) {
      this.stateRT[0].dispose();
      this.stateRT[1].dispose();
      this.stateRT = null;
    }
    if (this.fluxRT) {
      this.fluxRT[0].dispose();
      this.fluxRT[1].dispose();
      this.fluxRT = null;
    }
    this.passTerrainMat?.dispose();
    this.passStateMat?.dispose();
    this.passFluxMat?.dispose();
    this.passTransportMat?.dispose();
    this.passTerrainMat = null;
    this.passStateMat = null;
    this.passFluxMat = null;
    this.passTransportMat = null;
    this.gpuCompute?.dispose();
    this.gpuCompute = null;
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.disposeGpuOnly();
    this.fallbackTerrainTex.dispose();
    this.fallbackStateTex.dispose();
    this.geometry.dispose();
    this.material.dispose();
  }
}
