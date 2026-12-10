/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { MorphologicalSignature } from './MorphologicalSignature';

/**
 * Instantaneous Physical Posture, Strouhal Kinematics & Chromatophore State (Task 005 + Option 3).
 *
 * Core Principle:
 *   Morphology ≠ Posture ≠ Behaviour ≠ Animation
 *
 * Posture represents the moment-to-moment physical deformation of the organism's body
 * under hydrodynamic forces, Strouhal propulsion tension, environmental flow,
 * ecological chromatophore flushing, and 4D biome eco-plasticity.
 */
export interface PostureState {
  /** Lateral body spine curvature [-1.0 (hard left), +1.0 (hard right)] */
  curvature: number;
  /** Axial compression / elongation: [-0.4 (stretched cruising), +0.5 (compressed thrust)] */
  compression: number;
  /** Torsional twist / roll banking: [-0.6, +0.6] */
  twist: number;
  /** Propulsion stroke tension / muscle rigidity: [0.0 (passive coasting), 1.0 (peak thrust)] */
  propulsionTension: number;
  /** Instantaneous turning intensity: [0.0, 1.0] */
  turnIntensity: number;
  /** Bank angle in radians */
  bankAngle: number;
  /** Wave phase accumulator for organic undulation */
  wavePhase: number;
  /** Dimensionless Strouhal propulsion number St = f * A / U */
  strouhalNumber: number;
  /** Physiological chromatophore response [-0.45 cryptic rest, +1.0 startle/forage flash] */
  chromatophoreFlush: number;
  /** 4D Biome Eco-Plasticity expression [0.0 shallow reef -> 1.0 abyssal twilight] */
  ecoPlasticity: number;
}

export interface PostureInputs {
  speed: number;
  maxSpeed: number;
  accelerationMagnitude: number;
  turnCurvature: number; // Signed lateral curvature from (vx * az - vz * ax)
  verticalPitch: number; // Pitch angle derived from vy / speed
  isBursting?: boolean;
  burstIntensity?: number; // Continuous [0..1] burst envelope
  flockCoherence?: number; // [0, 1] local school alignment
  environmentalFlowVelocity?: number; // fluid drift magnitude
  behaviourType?: string;
  fearDrive?: number;
  hungerDrive?: number;
  abyssalGlow?: number; // [0, 1] from BiomeField4D
  wakeDraftFactor?: number; // [0, 1] upstream vortex-street drafting (Bergmann Slides 45-49)
}

export class PostureManager {
  /**
   * Creates an anatomically neutral rest posture. Individual morphology must not
   * introduce a permanent spinal bend; curvature belongs to active locomotion.
   */
  public static createDefaultPosture(_signature: MorphologicalSignature): PostureState {
    return {
      curvature: 0.0,
      compression: 0.0,
      twist: 0.0,
      propulsionTension: 0.0,
      turnIntensity: 0.0,
      bankAngle: 0.0,
      wavePhase: 0.0,
      strouhalNumber: 0.28,
      chromatophoreFlush: 0.0,
      ecoPlasticity: 0.0,
    };
  }

  /**
   * Computes the target posture demanded by current locomotion, behaviour, and flow into an existing PostureState object.
   * Zero-allocation fast path for per-frame fish loops.
   */
  public static computeTargetPostureInto(
    inputs: PostureInputs,
    signature: MorphologicalSignature,
    out: PostureState
  ): PostureState {
    const flex = signature.flexibility;
    const normSpeed = Math.min(1.5, inputs.speed / Math.max(0.1, inputs.maxSpeed));
    const burstEnv = inputs.burstIntensity !== undefined
      ? Math.max(0.0, Math.min(1.0, inputs.burstIntensity))
      : (inputs.isBursting ? 1.0 : 0.0);

    // 1. Turning Curvature Target (supple C-bend scaled by lateral flexibility & bauplan compliance)
    const turnScale =
      signature.locomotionRegime === 1 ? 0.62 : signature.locomotionRegime === 3 ? 0.78 : 0.96;
    const rawCurvature = inputs.turnCurvature * turnScale * flex;
    // Individual curvature tendency modulates active turns only; it must never
    // become a static bend in a neutral or straight-swimming organism.
    const turnLoad = Math.min(1.0, Math.abs(rawCurvature));
    const morphologyTurnBias =
      (signature.curvatureTendency + signature.asymmetryBias * 0.4) * turnLoad;
    out.curvature = Math.max(-0.92, Math.min(0.92, rawCurvature + morphologyTurnBias));

    // 2. Axial Compression Target (smooth blend between cruise stretch and gentle burst compression)
    if (inputs.behaviourType === 'flee' || inputs.accelerationMagnitude > 2.2) {
      const accelTerm = Math.max(inputs.accelerationMagnitude * 0.11 * flex, burstEnv * 0.18 * flex);
      out.compression = Math.min(0.40, accelTerm);
    } else if (inputs.isBursting || inputs.accelerationMagnitude > 1.2 || burstEnv > 0.50) {
      const accelTerm = Math.max(inputs.accelerationMagnitude * 0.09 * flex, burstEnv * 0.13 * flex);
      out.compression = Math.min(0.28, accelTerm);
    } else if (normSpeed > 0.6) {
      out.compression = -Math.min(0.22, (normSpeed - 0.5) * 0.22) * (1.0 - burstEnv * 0.6);
    } else if (inputs.behaviourType === 'rest') {
      out.compression = -0.15;
    } else {
      out.compression = 0.0;
    }

    // 3. Torsional Twist / Banking (wings bank deeply into turns; twist aligns into turn instead of fighting roll)
    const bankFactor =
      signature.locomotionRegime === 1 ? 0.68 : signature.locomotionRegime === 3 ? 0.34 : 0.54;
    const targetBankAngle = Math.max(-0.85, Math.min(0.85, -inputs.turnCurvature * normSpeed * bankFactor));
    out.bankAngle = targetBankAngle;
    out.twist = Math.max(-0.55, Math.min(0.55, -targetBankAngle * 0.55 + inputs.verticalPitch * 0.22));

    // 4. Propulsion Tension (Bergmann Slide 35 amplitude regulator + serene burst/coast + Slide 49 wake relief)
    const wakeRelief = 1.0 - 0.16 * Math.max(0.0, Math.min(1.0, inputs.wakeDraftFactor ?? 0.0));
    if (inputs.behaviourType === 'flee') {
      out.propulsionTension = 0.92;
    } else if (inputs.behaviourType === 'rest') {
      out.propulsionTension = 0.06;
    } else {
      const baseCruiseTension = Math.max(0.10, Math.min(0.36, normSpeed * 0.26));
      const burstTargetTension = Math.max(baseCruiseTension + 0.16, 0.64);
      out.propulsionTension =
        (baseCruiseTension + (burstTargetTension - baseCruiseTension) * burstEnv) * wakeRelief;
    }

    // 5. Turn Intensity
    out.turnIntensity = Math.min(1.0, Math.abs(inputs.turnCurvature) * 1.4);
    out.wavePhase = 0;

    // 6. Strouhal Target (optimal biological propulsion regime: St in [0.22, 0.39])
    const baseSt = signature.locomotionRegime === 1 ? 0.25 : signature.locomotionRegime === 0 ? 0.28 : 0.32;
    const burstStDelta = inputs.behaviourType === 'flee' ? 0.08 : 0.08 * burstEnv;
    const flowStDelta = Math.min(0.04, Math.abs(inputs.environmentalFlowVelocity ?? 0) * 0.02);
    out.strouhalNumber = Math.max(0.20, Math.min(0.42, baseSt + burstStDelta + flowStDelta));

    // 7. Chromatophore Physiological Signalling
    let targetFlush = normSpeed * 0.12;
    if (inputs.behaviourType === 'flee' || (inputs.fearDrive ?? 0) > 0.55) {
      targetFlush = 0.92;
    } else if (inputs.isBursting) {
      targetFlush = Math.max(targetFlush, 0.52);
    } else if (inputs.behaviourType === 'feed' || (inputs.hungerDrive ?? 0) > 0.65) {
      targetFlush = 0.62;
    } else if (inputs.behaviourType === 'investigate') {
      targetFlush = 0.38;
    } else if (inputs.behaviourType === 'rest') {
      targetFlush = -0.35;
    }
    out.chromatophoreFlush = Math.max(-0.45, Math.min(1.0, targetFlush));

    // 8. 4D Biome Eco-Plasticity
    out.ecoPlasticity = Math.max(0.0, Math.min(1.0, inputs.abyssalGlow ?? 0.0));

    return out;
  }

  /**
   * Computes the target posture demanded by current locomotion, behaviour, and flow.
   */
  public static computeTargetPosture(
    inputs: PostureInputs,
    signature: MorphologicalSignature
  ): PostureState {
    const out: PostureState = {
      curvature: 0,
      compression: 0,
      twist: 0,
      propulsionTension: 0,
      turnIntensity: 0,
      bankAngle: 0,
      wavePhase: 0,
      strouhalNumber: 0.28,
      chromatophoreFlush: 0,
      ecoPlasticity: 0,
    };
    return PostureManager.computeTargetPostureInto(inputs, signature, out);
  }

  /**
   * Advances posture with multi-scalar temporal hysteresis.
   *
   * Form:
   *   P(t + dt) = P(t) + (1 - exp(-dt / tau)) * (P_target - P(t))
   *
   * Eliminates instantaneous snapping or visual jitter while computing
   * Strouhal-coupled locomotion frequency f = St * U / A.
   */
  public static updatePostureHysteresis(
    current: PostureState,
    target: PostureState,
    dt: number,
    signature: MorphologicalSignature,
    speed: number = 1.0
  ): void {
    if (dt <= 0) return;

    // Multi-scalar relaxation time constants
    const tauTurn = 0.16 / Math.max(0.5, signature.flexibility);
    const tauCompression = 0.32;
    const tauTwist = 0.20;
    const tauTension = 0.30;
    const tauChromatophore = 0.48;
    const tauEco = 1.8;

    const alphaTurn = 1.0 - Math.exp(-dt / tauTurn);
    const alphaComp = 1.0 - Math.exp(-dt / tauCompression);
    const alphaTwist = 1.0 - Math.exp(-dt / tauTwist);
    const alphaTension = 1.0 - Math.exp(-dt / tauTension);
    const alphaChroma = 1.0 - Math.exp(-dt / tauChromatophore);
    const alphaEco = 1.0 - Math.exp(-dt / tauEco);

    current.curvature += (target.curvature - current.curvature) * alphaTurn;
    current.compression += (target.compression - current.compression) * alphaComp;
    current.twist += (target.twist - current.twist) * alphaTwist;
    current.propulsionTension += (target.propulsionTension - current.propulsionTension) * alphaTension;
    current.turnIntensity += (target.turnIntensity - current.turnIntensity) * alphaTurn;
    current.bankAngle += (target.bankAngle - current.bankAngle) * alphaTurn;
    current.strouhalNumber += (target.strouhalNumber - current.strouhalNumber) * alphaTension;
    current.chromatophoreFlush += (target.chromatophoreFlush - current.chromatophoreFlush) * alphaChroma;
    current.ecoPlasticity += (target.ecoPlasticity - current.ecoPlasticity) * alphaEco;

    // Strouhal kinematics: f = St * U / A coupled with Bergmann BCF wavelength ratio (L / lambda)
    const effectiveAmplitude = Math.max(
      0.16,
      0.24 * signature.flexibility * (0.48 + current.propulsionTension * 0.68) * (1.0 + Math.max(0, signature.lateralWingFlare) * 0.45)
    );
    const strouhalFreqHz = (current.strouhalNumber * Math.max(0.55, speed)) / effectiveAmplitude;
    const waveFreqBias = Math.max(0.76, Math.min(1.26, 0.90 / Math.max(0.55, signature.bcfWavelength ?? 1.0)));
    const regimeTempo =
      signature.locomotionRegime === 1
        ? 0.62
        : signature.locomotionRegime === 0
        ? 0.80 * waveFreqBias
        : signature.locomotionRegime === 3
        ? 0.90
        : 1.08 * waveFreqBias;
    const strokeCadence = 0.46 + 0.56 * Math.min(1.0, Math.max(0.0, current.propulsionTension));
    const angularVelocity = Math.max(1.2, Math.min(15.5, strouhalFreqHz * Math.PI * 2.0 * regimeTempo * strokeCadence));

    current.wavePhase = (current.wavePhase + dt * angularVelocity) % (Math.PI * 2);
  }

  public static describeChromatophoreState(flush: number): string {
    if (flush >= 0.72) return 'Startle / Sympathetic Flash';
    if (flush >= 0.42) return 'Foraging Chromatophore Surge';
    if (flush >= 0.22) return 'Alert Iridescent Tone';
    if (flush <= -0.18) return 'Cryptic Benthic Rest';
    return 'Homeostatic Equilibrium';
  }
}
