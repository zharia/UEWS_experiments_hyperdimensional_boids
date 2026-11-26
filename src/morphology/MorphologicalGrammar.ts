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

    // -------------------------------------------------------------------------
    // 1. AXIAL ELONGATION, COMPRESSION & ALLOMETRIC CAUDAL EXTENSION
    // -------------------------------------------------------------------------
    let x = v.x * signature.aspect * (1.0 - posture.compression * 0.35);
    if (filament > 0.01 && t < 0.28) {
      const tailStretch = Math.pow(1.0 - t / 0.28, 1.8) * filament * 0.48;
      x -= tailStretch;
    }

    // -------------------------------------------------------------------------
    // 2. SPINDLE PROFILE & GIELIS SUPERFORMULA CROSS-SECTION
    // -------------------------------------------------------------------------
    const peakCenter = Math.max(0.15, Math.min(0.85, 0.55 + signature.massDistribution));
    let profile = Math.sin(t * Math.PI);
    if (t > peakCenter) {
      const denom = Math.max(0.01, 1.0 - peakCenter);
      profile = Math.sin(((t - peakCenter) / denom * 0.5 + 0.5) * Math.PI);
    } else {
      const denom = Math.max(0.01, peakCenter);
      profile = Math.sin((t / denom * 0.5) * Math.PI);
    }
    profile = Math.max(0.02, Math.pow(Math.max(0, profile), signature.taper));

    const rCrossSq = v.y * v.y + v.z * v.z;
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
    // 3. D'ARCY THOMPSON COORDINATE TRANSFORMATION (WING FLARE & KEEL)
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
      Math.max(0, wingFlare) * 1.15 * wingBell -
      Math.max(0, -wingFlare) * 0.42;

    let y = v.y * signature.bodyDepth * profile * gielisR * depthMod;
    let z = v.z * (signature.bodyDepth * 0.55) * profile * gielisR * widthMod;

    // Smooth continuous posterior flare (lyrate / lunate tail wave without separate triangles)
    if (filament > 0.05 && t < 0.22) {
      const tailFlare = Math.pow(1.0 - t / 0.22, 1.6) * filament * 0.85;
      y *= 1.0 + tailFlare;
    }

    // -------------------------------------------------------------------------
    // 4. CONTROLLED ASYMMETRY BIAS
    // -------------------------------------------------------------------------
    const asym = signature.asymmetryBias;
    z += asym * profile * (1.0 - t * 0.5) * 0.18;
    y *= 1.0 + asym * 0.25 * Math.sin(t * Math.PI);

    // -------------------------------------------------------------------------
    // 5. POSTURAL CURVATURE & LATERAL BENDING
    // -------------------------------------------------------------------------
    const bendProgress = Math.pow(1.0 - t, 1.8);
    const lateralBend = posture.curvature * bendProgress * 0.55;
    z += lateralBend;
    z -= posture.curvature * (t * t) * 0.08;

    // -------------------------------------------------------------------------
    // 6. TORSIONAL TWIST & BANKING
    // -------------------------------------------------------------------------
    const twistAngle = posture.twist * (1.0 - t * 0.7);
    const cosT = Math.cos(twistAngle);
    const sinT = Math.sin(twistAngle);
    const newY = y * cosT - z * sinT;
    const newZ = y * sinT + z * cosT;
    y = newY;
    z = newZ;

    // -------------------------------------------------------------------------
    // 7. LIGHTHILL ELONGATED-BODY THEORY (EBT) MULTI-GAIT WAVE
    // -------------------------------------------------------------------------
    if (regime === 1) {
      // Mobuliform Wing Oscillation: spanwise travelling wave along lateral disc margin
      const wingDist = Math.max(0, Math.min(1, Math.abs(v.z) / 0.24));
      const wingWave = Math.sin(posture.wavePhase - x * 2.1 - wingDist * 2.2);
      y += wingWave * Math.pow(wingDist, 1.35) * wingBell * (0.28 + posture.propulsionTension * 0.35) * signature.flexibility;
      // Subtle whip trail at posterior filament
      z += Math.sin(posture.wavePhase - x * 4.0) * Math.pow(1.0 - t, 2.4) * 0.14 * signature.posteriorExpression;
    } else if (regime === 3) {
      // Amiiform Disc-Ripple: dorsal/ventral rim undulation keeping central disc poised
      const edgeFactor = Math.pow(Math.max(0, Math.min(1, Math.abs(v.y) / 0.24)), 1.4);
      const rimWave = Math.sin(posture.wavePhase * 1.55 - x * 6.2);
      z += rimWave * edgeFactor * Math.sin(t * Math.PI) * (0.10 + posture.propulsionTension * 0.12) * signature.flexibility;
      z += Math.sin(posture.wavePhase - x * 3.0) * Math.pow(1.0 - t, 2.2) * 0.13 * signature.posteriorExpression;
    } else if (regime === 0) {
      // Thunniform / Carangiform: stiff anterior, high-power peduncle oscillation
      const wave = Math.sin(posture.wavePhase - x * 3.1);
      const posteriorFactor = Math.pow(1.0 - t, 2.1) * signature.posteriorExpression;
      const waveAmp = 0.27 * (0.38 + posture.propulsionTension * 0.85) * signature.flexibility;
      z += wave * posteriorFactor * waveAmp;
    } else {
      // Sub-Carangiform Agile Burst-Flutter
      const wave = Math.sin(posture.wavePhase - x * 4.5);
      const posteriorFactor = Math.pow(1.0 - t, 1.45) * signature.posteriorExpression;
      const waveAmp = 0.25 * (0.4 + posture.propulsionTension * 0.8) * signature.flexibility;
      z += wave * posteriorFactor * waveAmp;
    }

    // -------------------------------------------------------------------------
    // 8. SURFACE TENSION MICRO-RIPPLE
    // -------------------------------------------------------------------------
    if (signature.surfaceComplexity > 0.05) {
      const ripple = Math.sin(x * 12.0 + posture.wavePhase * 1.5) * 0.015 * signature.surfaceComplexity;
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

        // 1. Axial Elongation, Compression & Allometric Caudal Extension
        float x = pos.x * morph.x * (1.0 - post.y * 0.35);
        float filament = bauplan.w;
        if (filament > 0.01 && t < 0.28) {
          x -= pow(max(0.0, 1.0 - t / 0.28), 1.8) * filament * 0.48;
        }

        // 2. Spindle profile & Gielis Superformula cross-section
        float peakCenter = clamp(0.55 + morph.w, 0.15, 0.85);
        float profile = sin(t * 3.14159265);
        if (t > peakCenter) {
          float denom = max(0.01, 1.0 - peakCenter);
          profile = sin(((t - peakCenter) / denom * 0.5 + 0.5) * 3.14159265);
        } else {
          float denom = max(0.01, peakCenter);
          profile = sin((t / denom * 0.5) * 3.14159265);
        }
        profile = max(0.02, pow(max(0.0, profile), morph.z));

        float rCrossSq = pos.y * pos.y + pos.z * pos.z;
        float gielisR = 1.0;
        if (rCrossSq > 1e-8) {
          float angle = atan(pos.y, pos.z);
          float n1 = max(0.5, gielis.y);
          float t1 = pow(abs(cos(gielis.x * angle * 0.25)) + 1e-4, gielis.z);
          float t2 = pow(abs(sin(gielis.x * angle * 0.25)) + 1e-4, gielis.w);
          gielisR = clamp(pow(t1 + t2, -1.0 / n1), 0.58, 1.42);
        }

        // 3. D'Arcy Thompson Coordinate Transformation (Lateral Wing Flare & Dorsal-Ventral Keel)
        float wingT = clamp((t - 0.12) / 0.78, 0.0, 1.0);
        float wingBell = sin(wingT * 3.14159265);
        float keelRidge = exp(-pow(pos.z / 0.14, 2.0)) * sin(t * 3.14159265);

        float keel = bauplan.y;
        float wingFlare = bauplan.x;
        float depthMod = 1.0 + max(0.0, keel) * 0.45 * keelRidge - max(0.0, -keel) * 0.42 * wingBell;
        float widthMod = 1.0 + max(0.0, wingFlare) * 1.15 * wingBell - max(0.0, -wingFlare) * 0.42;

        float y = pos.y * morph.y * profile * gielisR * depthMod;
        float z = pos.z * (morph.y * 0.55) * profile * gielisR * widthMod;

        if (filament > 0.05 && t < 0.22) {
          y *= 1.0 + pow(max(0.0, 1.0 - t / 0.22), 1.6) * filament * 0.85;
        }

        // 4. Controlled Asymmetry Bias
        float asym = sig.w;
        z += asym * profile * (1.0 - t * 0.5) * 0.18;
        y *= (1.0 + asym * 0.25 * sin(t * 3.14159265));

        // 5. Postural Curvature & Lateral Bending
        float bendProgress = pow(1.0 - t, 1.8);
        float lateralBend = post.x * bendProgress * 0.55;
        z += lateralBend;
        z -= post.x * (t * t) * 0.08;

        // 6. Torsional Twist & Banking
        float twistAngle = post.z * (1.0 - t * 0.7);
        float cosT = cos(twistAngle);
        float sinT = sin(twistAngle);
        float newY = y * cosT - z * sinT;
        float newZ = y * sinT + z * cosT;
        y = newY;
        z = newZ;

        // 7. Lighthill Elongated-Body Theory (EBT) Multi-Gait Locomotion
        float regime = bauplan.z;
        if (regime > 0.5 && regime < 1.5) {
          // Mobuliform Wing Oscillation
          float wingDist = clamp(abs(pos.z) / 0.24, 0.0, 1.0);
          float wingWave = sin(wavePhase - x * 2.1 - wingDist * 2.2);
          y += wingWave * pow(wingDist, 1.35) * wingBell * (0.28 + post.w * 0.35) * sig.x;
          z += sin(wavePhase - x * 4.0) * pow(1.0 - t, 2.4) * 0.14 * sig.y;
        } else if (regime >= 2.5) {
          // Amiiform Disc-Ripple
          float edgeFactor = pow(clamp(abs(pos.y) / 0.24, 0.0, 1.0), 1.4);
          float rimWave = sin(wavePhase * 1.55 - x * 6.2);
          z += rimWave * edgeFactor * sin(t * 3.14159265) * (0.10 + post.w * 0.12) * sig.x;
          z += sin(wavePhase - x * 3.0) * pow(1.0 - t, 2.2) * 0.13 * sig.y;
        } else if (regime < 0.5) {
          // Thunniform / Carangiform Peduncle Thrust
          float wave = sin(wavePhase - x * 3.1);
          float posteriorFactor = pow(1.0 - t, 2.1) * sig.y;
          float waveAmp = 0.27 * (0.38 + post.w * 0.85) * sig.x;
          z += wave * posteriorFactor * waveAmp;
        } else {
          // Sub-Carangiform Burst-Flutter
          float wave = sin(wavePhase - x * 4.5);
          float posteriorFactor = pow(1.0 - t, 1.45) * sig.y;
          float waveAmp = 0.25 * (0.4 + post.w * 0.8) * sig.x;
          z += wave * posteriorFactor * waveAmp;
        }

        // 8. Surface Tension Ripple
        if (sig.z > 0.05) {
          float ripple = sin(x * 12.0 + wavePhase * 1.5) * 0.015 * sig.z;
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
