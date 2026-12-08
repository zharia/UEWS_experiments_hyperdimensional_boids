/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { MorphologicalSignature } from './MorphologicalSignature';
import { PostureState } from './PostureState';

export interface Vertex3D {
  x: number;
  y: number;
  z: number;
}

/**
 * Procedural Morphological Grammar (Task 005 + Option 3).
 *
 * Implements a composable continuous mathematical grammar for taxonomically ambiguous,
 * biologically grounded aquatic organism deformation on a single topological manifold:
 *
 * Flow:
 *   Base Neutral Spindle Vertex (x in [-0.8, +0.8])
 *     -> 1. Axial Elongation, Compression & Allometric Caudal Ribbon Extension
 *     -> 2. Gielis Superformula Cross-Sectional Shaping r(theta)
 *     -> 3. D'Arcy Thompson Coordinate Transformation (Lateral Wing Flare & Dorsal-Ventral Keel)
 *     -> 4. Controlled Asymmetric Physiological Bias
 *     -> 5. Postural Curvature & Lateral Bending
 *     -> 6. Torsional Banking & Twist
 *     -> 7. Lighthill Elongated-Body Theory (EBT) Multi-Gait Travelling Wave
 *          (0: Thunniform, 1: Mobuliform Wing-Wave, 2: Sub-Carangiform, 3: Amiiform Disc-Ripple)
 *     -> 8. Eco-Plasticity & Micro Surface Tension Ripple
 *
 * Guarantees 1:1 mathematical equivalence between CPU (evaluateVertex) and GPU (GLSL).
 */
export class MorphologicalGrammar {
  public static evaluateVertex(
    v: Vertex3D,
    signature: MorphologicalSignature,
    posture: PostureState
  ): Vertex3D {
    const baseLength = 1.6;
    const t = Math.max(0, Math.min(1, (v.x + baseLength * 0.5) / baseLength));

    const eco = posture.ecoPlasticity ?? 0.0;
    const wingFlare = signature.lateralWingFlare ?? 0.0;
    const keel = signature.dorsalVentralKeel ?? 0.0;
    const regime = signature.locomotionRegime ?? 0;
    const filament = (signature.allometryFilament ?? 0.0) + eco * 0.25;

    // Normalized cross-section unit directions (safe at poles)
    const rCrossSq = v.y * v.y + v.z * v.z;
    const rCross = Math.sqrt(rCrossSq);
    const dirY = rCross > 1e-5 ? v.y / rCross : 0.0;
    const dirZ = rCross > 1e-5 ? v.z / rCross : 0.0;

    // Smooth masks for sculpted continuous anatomical regions (single manifold)
    const finTailMask = Math.max(0, Math.min(1, (0.21 - t) / 0.21));
    const peduncleFactor = Math.exp(-Math.pow((t - 0.22) / 0.075, 2.0));
    const dorsalWin = Math.max(0, Math.sin(Math.max(0, Math.min(1, (t - 0.28) / 0.36)) * Math.PI));
    const dorsalMask = Math.max(0, Math.min(1, (dirY - 0.42) / 0.58)) * dorsalWin;
    const analWin = Math.max(0, Math.sin(Math.max(0, Math.min(1, (t - 0.20) / 0.24)) * Math.PI));
    const analMask = Math.max(0, Math.min(1, (-dirY - 0.48) / 0.52)) * analWin;
    const pecWin = Math.max(0, Math.sin(Math.max(0, Math.min(1, (t - 0.46) / 0.24)) * Math.PI));
    const pecMask = wingFlare < 0.5 ? Math.max(0, Math.min(1, (Math.abs(dirZ) - 0.45) / 0.55)) * pecWin * Math.max(0, Math.min(1, (-dirY + 0.35) / 0.65)) : 0.0;

    // Normalized snout-to-tail backbone coordinate s in [0 (snout), 1 (caudal tip)]
    const sSpine = 1.0 - t;
    // Bergmann & Iollo (2010) Slide 27 BCF coefficients (c1, c2, wavelength)
    const bcfC1 =
      regime === 1 ? 0.14 : regime === 0 ? 0.12 : regime === 3 ? 0.40 : 0.70;
    const bcfC2 = 1.0 - bcfC1;
    const bcfLambda =
      regime === 1 ? 1.25 : regime === 0 ? 1.25 : regime === 3 ? 1.00 : 0.75;

    // -------------------------------------------------------------------------
    // 1. AXIAL ELONGATION, CRANIAL STREAMLINE & LUNATE/FORKED CAUDAL SWEEP
    // -------------------------------------------------------------------------
    let x = v.x * signature.aspect * (1.0 - posture.compression * 0.32);

    // Sculpted forked/lunate caudal sweep: upper & lower tail tips sweep rearward while center notch recedes
    if (finTailMask > 0.001) {
      const forkShape = Math.pow(Math.abs(dirY), 1.35);
      const isRay = regime === 1;
      const tailSweep = isRay
        ? Math.pow(finTailMask, 1.8) * filament * 0.48
        : Math.pow(finTailMask, 1.35) * (0.14 + filament * 0.32) * (forkShape - 0.32 * (1.0 - forkShape));
      x -= tailSweep;
    }
    // Slight backward sweep on dorsal crest & swept pectoral tips
    x -= dorsalMask * (0.08 + Math.max(0, keel) * 0.08);
    x -= pecMask * 0.14;

    // -------------------------------------------------------------------------
    // 2. HYDRODYNAMIC SPINDLE PROFILE, PEDUNCLE WAIST & GIELIS CROSS-SECTION
    // -------------------------------------------------------------------------
    const peakCenter = Math.max(0.18, Math.min(0.84, 0.58 + signature.massDistribution));
    let profile = Math.sin(t * Math.PI);
    if (t > peakCenter) {
      const denom = Math.max(0.01, 1.0 - peakCenter);
      profile = Math.sin(((t - peakCenter) / denom * 0.5 + 0.5) * Math.PI);
    } else {
      const denom = Math.max(0.01, peakCenter);
      profile = Math.sin((t / denom * 0.5) * Math.PI);
    }
    profile = Math.max(0.015, Math.pow(Math.max(0, profile), signature.taper));

    // Narrow muscular caudal peduncle waist before tail blade expansion
    if (regime !== 1) {
      profile *= 1.0 - peduncleFactor * 0.34;
    }

    let gielisR = 1.0;
    if (rCrossSq > 1e-8) {
      const angle = Math.atan2(v.y, v.z);
      const m = signature.gielisM ?? 4;
      const n1 = Math.max(0.5, signature.gielisN1 ?? 2.0);
      const n2 = signature.gielisN2 ?? 2.0;
      const n3 = signature.gielisN3 ?? 2.0;
      const t1 = Math.pow(Math.abs(Math.cos(m * angle * 0.25)) + 1e-4, n2);
      const t2 = Math.pow(Math.abs(Math.sin(m * angle * 0.25)) + 1e-4, n3);
      gielisR = Math.max(0.58, Math.min(1.42, Math.pow(t1 + t2, -1.0 / n1)));
    }

    // -------------------------------------------------------------------------
    // 3. D'ARCY THOMPSON WING FLARE, DORSAL/ANAL FIN CRESTS & CAUDAL MEMBRANE
    // -------------------------------------------------------------------------
    const wingT = Math.max(0, Math.min(1, (t - 0.12) / 0.78));
    const wingBell = Math.sin(wingT * Math.PI);
    const keelRidge = Math.exp(-Math.pow(v.z / 0.14, 2.0)) * Math.sin(t * Math.PI);

    const depthMod =
      1.0 +
      Math.max(0, keel) * 0.45 * keelRidge -
      Math.max(0, -keel) * 0.42 * wingBell;
    const widthMod =
      1.0 +
      Math.max(0, wingFlare) * 1.18 * wingBell -
      Math.max(0, -wingFlare) * 0.42;

    let y = v.y * signature.bodyDepth * profile * gielisR * depthMod;
    let z = v.z * (signature.bodyDepth * 0.54) * profile * gielisR * widthMod;

    // Continuous vertical tail blade flare + lateral thinning into translucent caudal membrane
    if (finTailMask > 0.001) {
      const tailHeightBoost = (0.55 + filament * 0.95) * Math.pow(finTailMask, 1.15);
      const lobeStretch = 0.55 + 0.65 * Math.pow(Math.abs(dirY), 0.8);
      y *= 1.0 + tailHeightBoost * lobeStretch;
      if (regime !== 1) {
        y += dirY * Math.pow(finTailMask, 1.25) * (0.12 + filament * 0.14) * signature.bodyDepth;
      }
      z *= 1.0 - finTailMask * 0.78;
    }

    // Continuous dorsal & anal fin crests (tall thin vertical ridges with trailing fin-ribbon lag)
    const finCrestScale = regime === 1 ? 0.25 : 1.0;
    const TWO_PI = Math.PI * 2.0;
    if (dorsalMask > 0.001) {
      const crestH = (0.11 + Math.max(0, keel) * 0.12) * signature.bodyDepth * finCrestScale;
      y += dorsalMask * crestH;
      z *= 1.0 - dorsalMask * 0.65;
      z +=
        dorsalMask *
        Math.sin(posture.wavePhase - (TWO_PI * sSpine) / bcfLambda - 0.9) *
        (0.025 + posture.propulsionTension * 0.032) *
        signature.flexibility;
    }
    if (analMask > 0.001) {
      const analH = (0.065 + Math.max(0, keel) * 0.06) * signature.bodyDepth * finCrestScale;
      y -= analMask * analH;
      z *= 1.0 - analMask * 0.62;
      z +=
        analMask *
        Math.sin(posture.wavePhase - (TWO_PI * sSpine) / bcfLambda - 0.9) *
        (0.020 + posture.propulsionTension * 0.026) *
        signature.flexibility;
    }

    // Swept pectoral stabilizer hydrofoils (flare on turns + elliptical sculling during cruise/hover)
    if (pecMask > 0.001) {
      const turnFlare = Math.min(0.42, Math.abs(posture.curvature) * 0.48);
      const feather = 1.0 + turnFlare + Math.max(0, posture.compression) * 0.35;
      const signZ = dirZ >= 0 ? 1 : -1;
      const pecRow = Math.sin(posture.wavePhase + signZ * 0.65);
      const pecLift = Math.cos(posture.wavePhase + signZ * 0.65);
      const pecStrokeAmp =
        (0.035 + Math.min(0.04, Math.abs(posture.curvature) * 0.04)) *
        (1.0 - Math.min(0.85, posture.propulsionTension) * 0.45);
      x += pecMask * pecRow * pecStrokeAmp;
      z += signZ * pecMask * (0.12 * signature.bodyDepth * feather + pecRow * pecStrokeAmp * 0.65);
      y -= pecMask * ((0.045 - Math.max(0, posture.compression) * 0.025) * signature.bodyDepth - pecLift * pecStrokeAmp * 0.45);
    }

    // -------------------------------------------------------------------------
    // 4. CONTROLLED ASYMMETRY BIAS
    // -------------------------------------------------------------------------
    const asym = signature.asymmetryBias;
    z += asym * profile * (1.0 - t * 0.5) * 0.16;
    y *= 1.0 + asym * 0.22 * Math.sin(t * Math.PI);

    // -------------------------------------------------------------------------
    // 5. TORSIONAL TWIST & HYDRODYNAMIC BANKING (Applied to cross-section prior to spine bend)
    // -------------------------------------------------------------------------
    const twistAngle = posture.twist * (1.0 - t * 0.65);
    const cosT = Math.cos(twistAngle);
    const sinT = Math.sin(twistAngle);
    const twistedY = y * cosT - z * sinT;
    const twistedZ = y * sinT + z * cosT;
    y = twistedY;
    z = twistedZ;

    // -------------------------------------------------------------------------
    // 6. BERGMANN & IOLLO (2010) BCF SWIMMING LAW, MOMENTUM-CONSERVING RECOIL,
    //    EQ. 24 MANEUVER CURVATURE, ARC-LENGTH CONSERVATION & ORTHOGONAL SECTIONS
    // -------------------------------------------------------------------------
    // 4-point anterior-weighted body mass quadrature for Slide 23 CoM & Yaw recoil cancellation
    // Quadrature nodes s_k = [0.15, 0.40, 0.65, 0.88], weights w_k = [0.32, 0.38, 0.22, 0.08], centroid sG = 0.409
    const rawWaveAt = (sPos: number): number => {
      const env = bcfC1 * sPos + bcfC2 * sPos * sPos;
      const tailLag = Math.max(0, (sPos - 0.79) / 0.21) * 0.85;
      return env * Math.sin(posture.wavePhase - (TWO_PI * sPos) / bcfLambda - tailLag);
    };
    const w0 = 0.32, w1 = 0.38, w2 = 0.22, w3 = 0.08;
    const s0 = 0.15, s1 = 0.40, s2 = 0.65, s3 = 0.88;
    const sG = 0.409;
    const q0 = rawWaveAt(s0);
    const q1 = rawWaveAt(s1);
    const q2 = rawWaveAt(s2);
    const q3 = rawWaveAt(s3);
    const zBar = w0 * q0 + w1 * q1 + w2 * q2 + w3 * q3;
    const d0 = s0 - sG, d1 = s1 - sG, d2 = s2 - sG, d3 = s3 - sG;
    const inertiaS = w0 * d0 * d0 + w1 * d1 * d1 + w2 * d2 * d2 + w3 * d3 * d3;
    const yawRecoilSlope =
      (w0 * d0 * (q0 - zBar) + w1 * d1 * (q1 - zBar) + w2 * d2 * (q2 - zBar) + w3 * d3 * (q3 - zBar)) /
      Math.max(1e-4, inertiaS);

    const waveAmp =
      regime === 1
        ? 0.24 * (0.14 + posture.propulsionTension * 0.92) * signature.posteriorExpression
        : regime === 3
        ? 0.36 * (0.08 + posture.propulsionTension * 1.02) * signature.posteriorExpression * signature.flexibility
        : regime === 0
        ? 0.45 * (0.08 + posture.propulsionTension * 1.02) * signature.flexibility * (0.52 + 0.48 * signature.posteriorExpression)
        : 0.49 * (0.08 + posture.propulsionTension * 1.04) * signature.flexibility * (0.50 + 0.50 * signature.posteriorExpression);

    // Subtle cranial phase lead recoil term blended cleanly with exact CoM/yaw conservation
    const snoutRecoilMask = Math.pow(Math.max(0, Math.min(1, (t - 0.55) / 0.45)), 1.35);
    const headRecoil =
      Math.sin(posture.wavePhase + 0.42) *
      snoutRecoilMask *
      (0.008 + posture.propulsionTension * 0.044) *
      signature.flexibility;

    const evalSpineCenterZ = (sPos: number): number => {
      const tPos = 1.0 - sPos;
      const bendProg = Math.pow(sPos, 1.45);
      const headCurve = Math.pow(tPos, 1.75);
      const midCounter = Math.sin(tPos * Math.PI);
      const bendZ = posture.curvature * (bendProg * 0.66 + headCurve * 0.16 - midCounter * 0.18);

      const balancedWave = rawWaveAt(sPos) - (zBar + yawRecoilSlope * (sPos - sG)) * 0.88;
      const hRecoil = regime === 1 ? 0.0 : headRecoil * (regime === 0 ? 0.65 : regime === 3 ? 0.45 : 1.0);
      return bendZ + balancedWave * waveAmp + hRecoil;
    };

    const spineCenterZ = evalSpineCenterZ(sSpine);

    // Mobuliform Wing Oscillation (Regime 1) & Amiiform Rim Wave (Regime 3)
    if (regime === 1) {
      const wingDist = Math.max(0, Math.min(1, Math.abs(v.z) / 0.24));
      const wingWave = Math.sin(posture.wavePhase - (TWO_PI * sSpine) / bcfLambda - wingDist * 2.85);
      y +=
        wingWave *
        Math.pow(wingDist, 1.25) *
        wingBell *
        (0.42 + posture.propulsionTension * 0.46) *
        signature.flexibility;
      y -=
        Math.sin(posture.wavePhase - (TWO_PI * sSpine) / 1.4) *
        (1.0 - wingDist) *
        Math.sin(t * Math.PI) *
        (0.045 + posture.propulsionTension * 0.04);
    } else if (regime === 3) {
      const edgeFactor = Math.pow(Math.max(0, Math.min(1, Math.abs(v.y) / 0.24)), 1.35);
      const rimWave = Math.sin(posture.wavePhase * 1.85 - (TWO_PI * sSpine) / 0.62);
      z +=
        rimWave *
        edgeFactor *
        Math.sin(t * Math.PI) *
        (0.15 + posture.propulsionTension * 0.18) *
        signature.flexibility;
    }

    // Slide 54 Orthogonal Cross-Sections + Slide 25 Backbone Arc-Length Foreshortening
    const dsStep = 0.03;
    const sMinus = Math.max(0.0, sSpine - dsStep);
    const sPlus = Math.min(1.0, sSpine + dsStep);
    const dZds = (evalSpineCenterZ(sPlus) - evalSpineCenterZ(sMinus)) / Math.max(1e-4, sPlus - sMinus);
    const dxWorldScale = Math.max(0.4, baseLength * signature.aspect * (1.0 - posture.compression * 0.32));
    // Recall x = (0.5 - s)*L, so dx/ds = -dxWorldScale => dz/dx = -dZds / dxWorldScale
    const spineSlope = Math.max(-0.85, Math.min(0.85, -dZds / dxWorldScale));
    const spineAngle = Math.atan(spineSlope);
    const cosSpine = Math.cos(spineAngle);
    const sinSpine = Math.sin(spineAngle);

    // Rotate cross-section offset `z` perpendicular to bent centerline tangent (x, spineCenterZ)
    const secZ = z;
    x -= secZ * sinSpine;
    z = spineCenterZ + secZ * cosSpine;

    // Arc-length foreshortening: integral_0^s 0.5 * (dz/dx)^2 dx' shifts posterior segments toward snout
    const midS = sSpine * 0.5;
    const midDzDs =
      (evalSpineCenterZ(Math.min(1.0, midS + dsStep)) - evalSpineCenterZ(Math.max(0.0, midS - dsStep))) /
      Math.max(1e-4, Math.min(1.0, midS + dsStep) - Math.max(0.0, midS - dsStep));
    const midSlope = midDzDs / dxWorldScale;
    const arcShortening = 0.5 * (0.35 * spineSlope * spineSlope + 0.65 * midSlope * midSlope) * (sSpine * dxWorldScale);
    x += arcShortening;

    // -------------------------------------------------------------------------
    // 7. SURFACE TENSION MICRO-RIPPLE
    // -------------------------------------------------------------------------
    if (signature.surfaceComplexity > 0.05) {
      const ripple = Math.sin(x * 12.0 + posture.wavePhase * 1.5) * 0.012 * signature.surfaceComplexity;
      y += ripple;
      z += ripple * 0.5;
    }

    return { x, y, z };
  }

  /**
   * GLSL code generation for the procedural morphological grammar in the vertex shader.
   * Guarantees 1:1 mathematical equivalence between CPU and GPU evaluation.
   */
  public static getGLSLGrammarFunction(): string {
    return `
      float bergmannRawWave(float sPos, float wavePhase, float bcfC1, float bcfC2, float bcfLambda) {
        float env = bcfC1 * sPos + bcfC2 * sPos * sPos;
        float tailLag = max(0.0, (sPos - 0.79) / 0.21) * 0.85;
        return env * sin(wavePhase - (6.2831853 * sPos) / bcfLambda - tailLag);
      }

      vec3 applyMorphologicalGrammarEx(
        vec3 pos,
        vec4 morph,    // x: aspect, y: bodyDepth, z: taper, w: massDistribution
        vec4 sig,      // x: flexibility, y: posteriorExpression, z: surfaceComplexity, w: asymmetryBias
        vec4 post,     // x: curvature, y: compression, z: twist, w: propulsionTension
        float wavePhase,
        vec4 bauplan,  // x: lateralWingFlare, y: dorsalVentralKeel, z: locomotionRegime, w: allometryFilament
        vec4 gielis    // x: m, y: n1, z: n2, w: n3
      ) {
        float baseLength = 1.6;
        float t = clamp((pos.x + baseLength * 0.5) / baseLength, 0.0, 1.0);
        float sSpine = 1.0 - t;
        float wingFlare = bauplan.x;
        float keel = bauplan.y;
        float regime = bauplan.z;
        float filament = bauplan.w;

        bool isRay = (regime > 0.5 && regime < 1.5);
        bool isDisc = (regime >= 2.5);
        bool isThunniform = (regime < 0.5);

        float bcfC1 = isRay ? 0.14 : isThunniform ? 0.12 : isDisc ? 0.40 : 0.70;
        float bcfC2 = 1.0 - bcfC1;
        float bcfLambda = isRay ? 1.25 : isThunniform ? 1.25 : isDisc ? 1.00 : 0.75;

        float rCrossSq = pos.y * pos.y + pos.z * pos.z;
        float rCross = sqrt(rCrossSq);
        float dirY = rCross > 1e-5 ? pos.y / rCross : 0.0;
        float dirZ = rCross > 1e-5 ? pos.z / rCross : 0.0;

        float finTailMask = clamp((0.21 - t) / 0.21, 0.0, 1.0);
        float peduncleFactor = exp(-pow((t - 0.22) / 0.075, 2.0));
        float dorsalWin = max(0.0, sin(clamp((t - 0.28) / 0.36, 0.0, 1.0) * 3.14159265));
        float dorsalMask = clamp((dirY - 0.42) / 0.58, 0.0, 1.0) * dorsalWin;
        float analWin = max(0.0, sin(clamp((t - 0.20) / 0.24, 0.0, 1.0) * 3.14159265));
        float analMask = clamp((-dirY - 0.48) / 0.52, 0.0, 1.0) * analWin;
        float pecWin = max(0.0, sin(clamp((t - 0.46) / 0.24, 0.0, 1.0) * 3.14159265));
        float pecMask = wingFlare < 0.5
          ? clamp((abs(dirZ) - 0.45) / 0.55, 0.0, 1.0) * pecWin * clamp((-dirY + 0.35) / 0.65, 0.0, 1.0)
          : 0.0;

        // 1. Axial Elongation, Compression & Forked/Lunate Caudal Sweep
        float x = pos.x * morph.x * (1.0 - post.y * 0.32);
        if (finTailMask > 0.001) {
          float forkShape = pow(abs(dirY), 1.35);
          float tailSweep = isRay
            ? pow(finTailMask, 1.8) * filament * 0.48
            : pow(finTailMask, 1.35) * (0.14 + filament * 0.32) * (forkShape - 0.32 * (1.0 - forkShape));
          x -= tailSweep;
        }
        x -= dorsalMask * (0.08 + max(0.0, keel) * 0.08);
        x -= pecMask * 0.14;

        // 2. Spindle profile, Peduncle Waist & Gielis Superformula cross-section
        float peakCenter = clamp(0.58 + morph.w, 0.18, 0.84);
        float profile = sin(t * 3.14159265);
        if (t > peakCenter) {
          float denom = max(0.01, 1.0 - peakCenter);
          profile = sin(((t - peakCenter) / denom * 0.5 + 0.5) * 3.14159265);
        } else {
          float denom = max(0.01, peakCenter);
          profile = sin((t / denom * 0.5) * 3.14159265);
        }
        profile = max(0.015, pow(max(0.0, profile), morph.z));
        if (!isRay) {
          profile *= (1.0 - peduncleFactor * 0.34);
        }

        float gielisR = 1.0;
        if (rCrossSq > 1e-8) {
          float angle = atan(pos.y, pos.z);
          float n1 = max(0.5, gielis.y);
          float t1 = pow(abs(cos(gielis.x * angle * 0.25)) + 1e-4, gielis.z);
          float t2 = pow(abs(sin(gielis.x * angle * 0.25)) + 1e-4, gielis.w);
          gielisR = clamp(pow(t1 + t2, -1.0 / n1), 0.58, 1.42);
        }

        // 3. D'Arcy Thompson Wing Flare, Dorsal/Anal Fin Crests & Caudal Blade
        float wingT = clamp((t - 0.12) / 0.78, 0.0, 1.0);
        float wingBell = sin(wingT * 3.14159265);
        float keelRidge = exp(-pow(pos.z / 0.14, 2.0)) * sin(t * 3.14159265);

        float depthMod = 1.0 + max(0.0, keel) * 0.45 * keelRidge - max(0.0, -keel) * 0.42 * wingBell;
        float widthMod = 1.0 + max(0.0, wingFlare) * 1.18 * wingBell - max(0.0, -wingFlare) * 0.42;

        float y = pos.y * morph.y * profile * gielisR * depthMod;
        float z = pos.z * (morph.y * 0.54) * profile * gielisR * widthMod;

        if (finTailMask > 0.001) {
          float tailHeightBoost = (0.55 + filament * 0.95) * pow(finTailMask, 1.15);
          float lobeStretch = 0.55 + 0.65 * pow(abs(dirY), 0.8);
          y *= (1.0 + tailHeightBoost * lobeStretch);
          if (!isRay) {
            y += dirY * pow(finTailMask, 1.25) * (0.12 + filament * 0.14) * morph.y;
          }
          z *= (1.0 - finTailMask * 0.78);
        }

        float finCrestScale = isRay ? 0.25 : 1.0;
        if (dorsalMask > 0.001) {
          float crestH = (0.11 + max(0.0, keel) * 0.12) * morph.y * finCrestScale;
          y += dorsalMask * crestH;
          z *= (1.0 - dorsalMask * 0.65);
          z += dorsalMask * sin(wavePhase - (6.2831853 * sSpine) / bcfLambda - 0.9) * (0.025 + post.w * 0.032) * sig.x;
        }
        if (analMask > 0.001) {
          float analH = (0.065 + max(0.0, keel) * 0.06) * morph.y * finCrestScale;
          y -= analMask * analH;
          z *= (1.0 - analMask * 0.62);
          z += analMask * sin(wavePhase - (6.2831853 * sSpine) / bcfLambda - 0.9) * (0.020 + post.w * 0.026) * sig.x;
        }

        if (pecMask > 0.001) {
          float turnFlare = clamp(abs(post.x) * 0.48, 0.0, 0.42);
          float feather = 1.0 + turnFlare + max(0.0, post.y) * 0.35;
          float signZ = dirZ >= 0.0 ? 1.0 : -1.0;
          float pecRow = sin(wavePhase + signZ * 0.65);
          float pecLift = cos(wavePhase + signZ * 0.65);
          float pecStrokeAmp = (0.035 + min(0.04, abs(post.x) * 0.04)) * (1.0 - min(0.85, post.w) * 0.45);
          x += pecMask * pecRow * pecStrokeAmp;
          z += signZ * pecMask * (0.12 * morph.y * feather + pecRow * pecStrokeAmp * 0.65);
          y -= pecMask * ((0.045 - max(0.0, post.y) * 0.025) * morph.y - pecLift * pecStrokeAmp * 0.45);
        }

        // 4. Controlled Asymmetry Bias
        float asym = sig.w;
        z += asym * profile * (1.0 - t * 0.5) * 0.16;
        y *= (1.0 + asym * 0.22 * sin(t * 3.14159265));

        // 5. Torsional Twist & Banking
        float twistAngle = post.z * (1.0 - t * 0.65);
        float cosT = cos(twistAngle);
        float sinT = sin(twistAngle);
        float twistedY = y * cosT - z * sinT;
        float twistedZ = y * sinT + z * cosT;
        y = twistedY;
        z = twistedZ;

        // 6. Bergmann & Iollo (2010) BCF Swimming Law, Momentum-Conserving CoM/Yaw Recoil,
        //    Arc-Length Conservation & Orthogonal Cross-Sections
        float sG = 0.409;
        float q0 = bergmannRawWave(0.15, wavePhase, bcfC1, bcfC2, bcfLambda);
        float q1 = bergmannRawWave(0.40, wavePhase, bcfC1, bcfC2, bcfLambda);
        float q2 = bergmannRawWave(0.65, wavePhase, bcfC1, bcfC2, bcfLambda);
        float q3 = bergmannRawWave(0.88, wavePhase, bcfC1, bcfC2, bcfLambda);
        float zBar = 0.32 * q0 + 0.38 * q1 + 0.22 * q2 + 0.08 * q3;
        float d0 = 0.15 - sG, d1 = 0.40 - sG, d2 = 0.65 - sG, d3 = 0.88 - sG;
        float inertiaS = max(1e-4, 0.32 * d0 * d0 + 0.38 * d1 * d1 + 0.22 * d2 * d2 + 0.08 * d3 * d3);
        float yawRecoilSlope = (0.32 * d0 * (q0 - zBar) + 0.38 * d1 * (q1 - zBar) + 0.22 * d2 * (q2 - zBar) + 0.08 * d3 * (q3 - zBar)) / inertiaS;

        float waveAmp = isRay
          ? 0.24 * (0.14 + post.w * 0.92) * sig.y
          : isDisc
          ? 0.36 * (0.08 + post.w * 1.02) * sig.y * sig.x
          : isThunniform
          ? 0.45 * (0.08 + post.w * 1.02) * sig.x * (0.52 + 0.48 * sig.y)
          : 0.49 * (0.08 + post.w * 1.04) * sig.x * (0.50 + 0.50 * sig.y);

        float snoutRecoilMask = pow(clamp((t - 0.55) / 0.45, 0.0, 1.0), 1.35);
        float headRecoil = sin(wavePhase + 0.42) * snoutRecoilMask * (0.008 + post.w * 0.044) * sig.x;
        float hRecoil = isRay ? 0.0 : headRecoil * (isThunniform ? 0.65 : isDisc ? 0.45 : 1.0);

        float dsStep = 0.03;
        float sMinus = max(0.0, sSpine - dsStep);
        float sPlus = min(1.0, sSpine + dsStep);

        float bendC = post.x * (pow(sSpine, 1.45) * 0.66 + pow(t, 1.75) * 0.16 - sin(t * 3.14159265) * 0.18);
        float bendM = post.x * (pow(sMinus, 1.45) * 0.66 + pow(1.0 - sMinus, 1.75) * 0.16 - sin((1.0 - sMinus) * 3.14159265) * 0.18);
        float bendP = post.x * (pow(sPlus, 1.45) * 0.66 + pow(1.0 - sPlus, 1.75) * 0.16 - sin((1.0 - sPlus) * 3.14159265) * 0.18);

        float waveC = (bergmannRawWave(sSpine, wavePhase, bcfC1, bcfC2, bcfLambda) - (zBar + yawRecoilSlope * (sSpine - sG)) * 0.88) * waveAmp;
        float waveM = (bergmannRawWave(sMinus, wavePhase, bcfC1, bcfC2, bcfLambda) - (zBar + yawRecoilSlope * (sMinus - sG)) * 0.88) * waveAmp;
        float waveP = (bergmannRawWave(sPlus, wavePhase, bcfC1, bcfC2, bcfLambda) - (zBar + yawRecoilSlope * (sPlus - sG)) * 0.88) * waveAmp;

        float spineCenterZ = bendC + waveC + hRecoil;
        float spineM = bendM + waveM + hRecoil;
        float spineP = bendP + waveP + hRecoil;

        if (isRay) {
          float wingDist = clamp(abs(pos.z) / 0.24, 0.0, 1.0);
          float wingWave = sin(wavePhase - (6.2831853 * sSpine) / bcfLambda - wingDist * 2.85);
          y += wingWave * pow(wingDist, 1.25) * wingBell * (0.42 + post.w * 0.46) * sig.x;
          y -= sin(wavePhase - (6.2831853 * sSpine) / 1.4) * (1.0 - wingDist) * sin(t * 3.14159265) * (0.045 + post.w * 0.04);
        } else if (isDisc) {
          float edgeFactor = pow(clamp(abs(pos.y) / 0.24, 0.0, 1.0), 1.35);
          float rimWave = sin(wavePhase * 1.85 - (6.2831853 * sSpine) / 0.62);
          z += rimWave * edgeFactor * sin(t * 3.14159265) * (0.15 + post.w * 0.18) * sig.x;
        }

        float dZds = (spineP - spineM) / max(1e-4, sPlus - sMinus);
        float dxWorldScale = max(0.4, baseLength * morph.x * (1.0 - post.y * 0.32));
        float spineSlope = clamp(-dZds / dxWorldScale, -0.85, 0.85);
        float spineAngle = atan(spineSlope);
        float cosSpine = cos(spineAngle);
        float sinSpine = sin(spineAngle);

        float secZ = z;
        x -= secZ * sinSpine;
        z = spineCenterZ + secZ * cosSpine;

        float midS = sSpine * 0.5;
        float midMinus = max(0.0, midS - dsStep);
        float midPlus = min(1.0, midS + dsStep);
        float midBendM = post.x * (pow(midMinus, 1.45) * 0.66 + pow(1.0 - midMinus, 1.75) * 0.16 - sin((1.0 - midMinus) * 3.14159265) * 0.18);
        float midBendP = post.x * (pow(midPlus, 1.45) * 0.66 + pow(1.0 - midPlus, 1.75) * 0.16 - sin((1.0 - midPlus) * 3.14159265) * 0.18);
        float midWaveM = (bergmannRawWave(midMinus, wavePhase, bcfC1, bcfC2, bcfLambda) - (zBar + yawRecoilSlope * (midMinus - sG)) * 0.88) * waveAmp;
        float midWaveP = (bergmannRawWave(midPlus, wavePhase, bcfC1, bcfC2, bcfLambda) - (zBar + yawRecoilSlope * (midPlus - sG)) * 0.88) * waveAmp;
        float midDzDs = ((midBendP + midWaveP) - (midBendM + midWaveM)) / max(1e-4, midPlus - midMinus);
        float midSlope = midDzDs / dxWorldScale;
        x += 0.5 * (0.35 * spineSlope * spineSlope + 0.65 * midSlope * midSlope) * (sSpine * dxWorldScale);

        // 7. Surface Tension Ripple
        if (sig.z > 0.05) {
          float ripple = sin(x * 12.0 + wavePhase * 1.5) * 0.012 * sig.z;
          y += ripple;
          z += ripple * 0.5;
        }

        return vec3(x, y, z);
      }

      vec3 applyMorphologicalGrammar(
        vec3 pos,
        vec4 morph,    // x: aspect, y: bodyDepth, z: taper, w: massDistribution
        vec4 sig,      // x: flexibility, y: posteriorExpression, z: surfaceComplexity, w: asymmetryBias
        vec4 post,     // x: curvature, y: compression, z: twist, w: propulsionTension
        float wavePhase
      ) {
        return applyMorphologicalGrammarEx(
          pos,
          morph,
          sig,
          post,
          wavePhase,
          vec4(0.0, 0.0, 2.0, 0.0),
          vec4(4.0, 2.0, 2.0, 2.0)
        );
      }
    `;
  }
}
