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
      // Forked indentation keeps mid-axis narrower while dorsal/ventral lobes fan outward
      const lobeStretch = 0.55 + 0.65 * Math.pow(Math.abs(dirY), 0.8);
      y *= 1.0 + tailHeightBoost * lobeStretch;
      if (regime !== 1) {
        y += dirY * Math.pow(finTailMask, 1.25) * (0.12 + filament * 0.14) * signature.bodyDepth;
      }
      z *= 1.0 - finTailMask * 0.78;
    }

    // Continuous dorsal & anal fin crests (tall thin vertical ridges)
    const finCrestScale = regime === 1 ? 0.25 : 1.0;
    if (dorsalMask > 0.001) {
      const crestH = (0.11 + Math.max(0, keel) * 0.12) * signature.bodyDepth * finCrestScale;
      y += dorsalMask * crestH;
      z *= 1.0 - dorsalMask * 0.65;
    }
    if (analMask > 0.001) {
      const analH = (0.065 + Math.max(0, keel) * 0.06) * signature.bodyDepth * finCrestScale;
      y -= analMask * analH;
      z *= 1.0 - analMask * 0.62;
    }

    // Swept pectoral stabilizer hydrofoils (flare subtly when turning/braking)
    if (pecMask > 0.001) {
      const turnFlare = Math.min(0.35, Math.abs(posture.curvature) * 0.45);
      const feather = 1.0 + turnFlare + Math.max(0, posture.compression) * 0.35;
      const signZ = dirZ >= 0 ? 1 : -1;
      z += signZ * pecMask * 0.12 * signature.bodyDepth * feather;
      y -= pecMask * (0.045 - Math.max(0, posture.compression) * 0.025) * signature.bodyDepth;
    }

    // -------------------------------------------------------------------------
    // 4. CONTROLLED ASYMMETRY BIAS
    // -------------------------------------------------------------------------
    const asym = signature.asymmetryBias;
    z += asym * profile * (1.0 - t * 0.5) * 0.16;
    y *= 1.0 + asym * 0.22 * Math.sin(t * Math.PI);

    // -------------------------------------------------------------------------
    // 5. POSTURAL CURVATURE & CENTER-OF-MASS SPINE BEND
    // -------------------------------------------------------------------------
    const bendProgress = Math.pow(1.0 - t, 1.75);
    const lateralBend = posture.curvature * bendProgress * 0.52;
    z += lateralBend - posture.curvature * (t * t) * 0.07;

    // -------------------------------------------------------------------------
    // 6. TORSIONAL TWIST & HYDRODYNAMIC BANKING
    // -------------------------------------------------------------------------
    const twistAngle = posture.twist * (1.0 - t * 0.7);
    const cosT = Math.cos(twistAngle);
    const sinT = Math.sin(twistAngle);
    const newY = y * cosT - z * sinT;
    const newZ = y * sinT + z * cosT;
    y = newY;
    z = newZ;

    // -------------------------------------------------------------------------
    // 7. LIGHTHILL ELONGATED-BODY THEORY (EBT) MULTI-GAIT TRAVELLING WAVE
    // -------------------------------------------------------------------------
    let waveDispZ = 0.0;
    if (regime === 1) {
      // Mobuliform Wing Oscillation: spanwise travelling wave along lateral disc margin
      const wingDist = Math.max(0, Math.min(1, Math.abs(v.z) / 0.24));
      const wingWave = Math.sin(posture.wavePhase - x * 2.0 - wingDist * 2.3);
      y += wingWave * Math.pow(wingDist, 1.35) * wingBell * (0.30 + posture.propulsionTension * 0.36) * signature.flexibility;
      waveDispZ = Math.sin(posture.wavePhase - x * 3.8) * Math.pow(1.0 - t, 2.3) * 0.15 * signature.posteriorExpression;
    } else if (regime === 3) {
      // Amiiform Disc-Ripple: dorsal/ventral rim undulation keeping central disc poised
      const edgeFactor = Math.pow(Math.max(0, Math.min(1, Math.abs(v.y) / 0.24)), 1.4);
      const rimWave = Math.sin(posture.wavePhase * 1.55 - x * 6.0);
      z += rimWave * edgeFactor * Math.sin(t * Math.PI) * (0.11 + posture.propulsionTension * 0.13) * signature.flexibility;
      waveDispZ = Math.sin(posture.wavePhase - x * 3.0 - finTailMask * 0.7) * Math.pow(1.0 - t, 2.1) * 0.15 * signature.posteriorExpression;
    } else if (regime === 0) {
      // Thunniform / Carangiform: stiff anterior keel, phase-lagged high-power peduncle + lunate blade
      const wave = Math.sin(posture.wavePhase - x * 3.0 - finTailMask * 0.65);
      const posteriorFactor = Math.pow(1.0 - t, 2.0) * signature.posteriorExpression;
      const waveAmp = 0.27 * (0.36 + posture.propulsionTension * 0.88) * signature.flexibility;
      waveDispZ = wave * posteriorFactor * waveAmp;
    } else {
      // Sub-Carangiform Agile Burst-Flutter with caudal blade feathering whip
      const wave = Math.sin(posture.wavePhase - x * 4.2 - finTailMask * 0.75);
      const posteriorFactor = Math.pow(1.0 - t, 1.45) * signature.posteriorExpression;
      const waveAmp = 0.25 * (0.38 + posture.propulsionTension * 0.84) * signature.flexibility;
      waveDispZ = wave * posteriorFactor * waveAmp;
    }
    z += waveDispZ;
    // Arc-length foreshortening keeps body spine length natural during deep strokes
    x += waveDispZ * waveDispZ * 0.22 * (1.0 - t);

    // -------------------------------------------------------------------------
    // 8. SURFACE TENSION MICRO-RIPPLE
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
        float wingFlare = bauplan.x;
        float keel = bauplan.y;
        float regime = bauplan.z;
        float filament = bauplan.w;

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
        bool isRay = (regime > 0.5 && regime < 1.5);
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
        }
        if (analMask > 0.001) {
          float analH = (0.065 + max(0.0, keel) * 0.06) * morph.y * finCrestScale;
          y -= analMask * analH;
          z *= (1.0 - analMask * 0.62);
        }

        if (pecMask > 0.001) {
          float turnFlare = clamp(abs(post.x) * 0.45, 0.0, 0.35);
          float feather = 1.0 + turnFlare + max(0.0, post.y) * 0.35;
          float signZ = dirZ >= 0.0 ? 1.0 : -1.0;
          z += signZ * pecMask * 0.12 * morph.y * feather;
          y -= pecMask * (0.045 - max(0.0, post.y) * 0.025) * morph.y;
        }

        // 4. Controlled Asymmetry Bias
        float asym = sig.w;
        z += asym * profile * (1.0 - t * 0.5) * 0.16;
        y *= (1.0 + asym * 0.22 * sin(t * 3.14159265));

        // 5. Postural Curvature & Lateral Bending
        float bendProgress = pow(1.0 - t, 1.75);
        float lateralBend = post.x * bendProgress * 0.52;
        z += lateralBend - post.x * (t * t) * 0.07;

        // 6. Torsional Twist & Banking
        float twistAngle = post.z * (1.0 - t * 0.7);
        float cosT = cos(twistAngle);
        float sinT = sin(twistAngle);
        float newY = y * cosT - z * sinT;
        float newZ = y * sinT + z * cosT;
        y = newY;
        z = newZ;

        // 7. Lighthill Elongated-Body Theory (EBT) Multi-Gait Locomotion
        float waveDispZ = 0.0;
        if (isRay) {
          float wingDist = clamp(abs(pos.z) / 0.24, 0.0, 1.0);
          float wingWave = sin(wavePhase - x * 2.0 - wingDist * 2.3);
          y += wingWave * pow(wingDist, 1.35) * wingBell * (0.30 + post.w * 0.36) * sig.x;
          waveDispZ = sin(wavePhase - x * 3.8) * pow(1.0 - t, 2.3) * 0.15 * sig.y;
        } else if (regime >= 2.5) {
          float edgeFactor = pow(clamp(abs(pos.y) / 0.24, 0.0, 1.0), 1.4);
          float rimWave = sin(wavePhase * 1.55 - x * 6.0);
          z += rimWave * edgeFactor * sin(t * 3.14159265) * (0.11 + post.w * 0.13) * sig.x;
          waveDispZ = sin(wavePhase - x * 3.0 - finTailMask * 0.7) * pow(1.0 - t, 2.1) * 0.15 * sig.y;
        } else if (regime < 0.5) {
          float wave = sin(wavePhase - x * 3.0 - finTailMask * 0.65);
          float posteriorFactor = pow(1.0 - t, 2.0) * sig.y;
          float waveAmp = 0.27 * (0.36 + post.w * 0.88) * sig.x;
          waveDispZ = wave * posteriorFactor * waveAmp;
        } else {
          float wave = sin(wavePhase - x * 4.2 - finTailMask * 0.75);
          float posteriorFactor = pow(1.0 - t, 1.45) * sig.y;
          float waveAmp = 0.25 * (0.38 + post.w * 0.84) * sig.x;
          waveDispZ = wave * posteriorFactor * waveAmp;
        }
        z += waveDispZ;
        x += waveDispZ * waveDispZ * 0.22 * (1.0 - t);

        // 8. Surface Tension Ripple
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
