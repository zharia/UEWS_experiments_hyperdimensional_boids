/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { Boid4D } from '../types';
import { SPECIES_CONFIGS } from '../simulation/species';
import {
  MorphologicalSignature,
  generateMorphologicalSignature,
  hashBoidId,
} from './MorphologicalSignature';
import { PostureState, PostureManager, PostureInputs } from './PostureState';

function deterministicPhenotypePhase(id: string | number, seed: number): number {
  let hash = (hashBoidId(id) ^ seed) >>> 0;
  hash = Math.imul(hash ^ (hash >>> 16), 0x45d9f3b);
  hash = Math.imul(hash ^ (hash >>> 16), 0x45d9f3b);
  hash = (hash ^ (hash >>> 16)) >>> 0;
  return (hash / 4294967296) * Math.PI * 2;
}

export interface BoidMorphologyTelemetry {
  id: string | number;
  signature: MorphologicalSignature;
  posture: PostureState;
  turningCurvature: number;
  accelerationMagnitude: number;
  bauplanName: string;
  gaitName: string;
  eidonomyName: string;
  strouhalNumber: number;
  dragCoefficient: number;
  chromatophoreState: string;
  ecoPlasticity: number;
}

/**
 * Central Morphology & Posture Manager (Task 005 / Task 006 + Option 3).
 *
 * Maintains deterministic per-execution morphological signatures tied to organism
 * identities (rather than shifting array positions) and applies multi-scalar temporal
 * hysteresis to Strouhal kinematics, chromatophore expression, and eco-plasticity.
 */
export class BoidMorphologyManager {
  private signatures: Map<string | number, MorphologicalSignature> = new Map();
  private postures: Map<string | number, PostureState> = new Map();
  private prevVelocities: Map<string | number, { vx: number; vy: number; vz: number; ax: number; ay: number; az: number }> = new Map();
  private indexToId: Map<number, string | number> = new Map();
  private phenotypeBaselines: Map<string | number, {
    colorVariant: number;
    turingFrequency: number;
    iridescenceBase: number;
    photophoreBase: number;
    phase: number;
    smoothedBiome: number;
    smoothedStress: number;
  }> = new Map();
  private phenotypeTime = 0;

  // Pre-allocated typed arrays for WebGL instanced buffer attributes (zero-allocation loop)
  public attrMorphology: Float32Array; // vec4: aspect, bodyDepth, taper, massDistribution
  public attrSignature: Float32Array;  // vec4: flexibility, posteriorExpression, surfaceComplexity, asymmetryBias
  public attrPosture: Float32Array;    // vec4: curvature, compression, twist, propulsionTension
  public attrWavePhase: Float32Array;  // float: wavePhase
  public attrBauplan: Float32Array;    // vec4: lateralWingFlare, dorsalVentralKeel, locomotionRegime, allometryFilament + eco*0.25
  public attrGielis: Float32Array;     // vec4: gielisM, gielisN1, gielisN2, gielisN3
  public attrEidonomy: Float32Array;   // vec4: eidonomyPattern + turingFrequency*0.01, legacy packed colorVariant+iridescence, chromatophoreFlush, photophoreBase
  public attrPigment: Float32Array;    // vec3: continuous expressedColorVariant, continuous expressedIridescence, immutable baseColorVariant

  public maxCount: number;
  public seed: number;
  public staticAttributesDirty = true;
  private lastUpdatedCount = -1;

  public consumeStaticAttributesDirty(): boolean {
    const dirty = this.staticAttributesDirty;
    this.staticAttributesDirty = false;
    return dirty;
  }

  // Zero-allocation reusable posture calculation structures
  private _tempInputs: PostureInputs = {
    speed: 0,
    maxSpeed: 4.5,
    accelerationMagnitude: 0,
    turnCurvature: 0,
    verticalPitch: 0,
    isBursting: false,
    environmentalFlowVelocity: 0,
    behaviourType: undefined,
    fearDrive: 0,
    hungerDrive: 0,
    abyssalGlow: 0,
  };
  private _tempTarget: PostureState = {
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

  constructor(maxCount: number = 1000, seed: number = 5005) {
    this.maxCount = maxCount;
    this.seed = seed;

    this.attrMorphology = new Float32Array(maxCount * 4);
    this.attrSignature = new Float32Array(maxCount * 4);
    this.attrPosture = new Float32Array(maxCount * 4);
    this.attrWavePhase = new Float32Array(maxCount);
    this.attrBauplan = new Float32Array(maxCount * 4);
    this.attrGielis = new Float32Array(maxCount * 4);
    this.attrEidonomy = new Float32Array(maxCount * 4);
    this.attrPigment = new Float32Array(maxCount * 3);
  }

  /**
   * Retrieves or lazily creates the stable morphological signature for an organism by its identity.
   */
  public getSignature(id: string | number, speciesIndex: number = 0): MorphologicalSignature {
    let sig = this.signatures.get(id);
    if (!sig) {
      sig = generateMorphologicalSignature(id, speciesIndex, this.seed);
      this.signatures.set(id, sig);
    }
    return sig;
  }

  /**
   * Retrieves or lazily initializes the posture state for an organism by its identity.
   */
  public getPosture(id: string | number, signature: MorphologicalSignature): PostureState {
    let posture = this.postures.get(id);
    if (!posture) {
      posture = PostureManager.createDefaultPosture(signature);
      this.postures.set(id, posture);
    }
    return posture;
  }

  /**
   * Main per-frame update loop.
   * Derives locomotion kinematics, target posture, applies temporal hysteresis,
   * couples hydrodynamic parameters back to the boid, and populates GPU instanced arrays.
   */
  public update(
    boids: Boid4D[],
    dt: number,
    flowVector?: { x: number; y: number; z: number },
    biomeAbyssalGlow: number = 0
  ): void {
    const count = Math.min(boids.length, this.maxCount);
    if (count !== this.lastUpdatedCount) {
      this.staticAttributesDirty = true;
      this.lastUpdatedCount = count;
    }
    const phenotypeDt = Number.isFinite(dt) ? Math.max(0, Math.min(0.1, dt)) : 0;
    const clampedDt = Math.max(0.001, phenotypeDt);
    this.phenotypeTime += phenotypeDt;

    for (let i = 0; i < count; i++) {
      const b = boids[i];
      const organismId = b.id !== undefined ? b.id : i;
      this.indexToId.set(i, organismId);
      const sig = this.getSignature(organismId, b.speciesIndex);
      const currentPosture = this.getPosture(organismId, sig);

      // Preserve the inherited genotype; render a continuously acclimating phenotype
      // on top of it. Per-organism phase offsets prevent synchronized colour cycling.
      const targetBiome = Math.max(0, Math.min(1, biomeAbyssalGlow));
      const targetStress = Math.max(0, Math.min(1, b.fearDrive ?? 0));
      let baseline = this.phenotypeBaselines.get(organismId);
      if (!baseline) {
        baseline = {
          colorVariant: sig.colorVariant,
          turingFrequency: sig.turingFrequency,
          iridescenceBase: sig.iridescenceBase,
          photophoreBase: sig.photophoreBase,
          phase: deterministicPhenotypePhase(organismId, this.seed),
          smoothedBiome: targetBiome,
          smoothedStress: targetStress,
        };
        this.phenotypeBaselines.set(organismId, baseline);
      } else {
        // Biological chromatophore relaxation (~0.6s time constant) so sudden startle
        // impulses or biome shifts blend organically instead of flashing.
        const adaptAlpha = phenotypeDt > 0 ? 1.0 - Math.exp(-phenotypeDt / 0.6) : 0;
        baseline.smoothedBiome += (targetBiome - baseline.smoothedBiome) * adaptAlpha;
        baseline.smoothedStress += (targetStress - baseline.smoothedStress) * adaptAlpha;
      }
      const phase = baseline.phase;
      const pigmentCycle = Math.sin(this.phenotypeTime * 0.115 + phase);
      const patternCycle = Math.sin(this.phenotypeTime * 0.073 + phase * 1.71);
      const iridescenceCycle = Math.sin(this.phenotypeTime * 0.27 + phase * 2.37);
      const biomeAdaptation = baseline.smoothedBiome;
      const stressAdaptation = baseline.smoothedStress;
      const expressedColorVariant = Math.max(0, Math.min(1,
        baseline.colorVariant + pigmentCycle * 0.19 + biomeAdaptation * 0.11 + stressAdaptation * 0.06
      ));
      const expressedTuringFrequency = Math.max(4, baseline.turingFrequency *
        (1 + patternCycle * 0.18 + biomeAdaptation * 0.07));
      const expressedIridescence = Math.max(0.15, Math.min(1,
        baseline.iridescenceBase + iridescenceCycle * 0.28 + biomeAdaptation * 0.12
      ));
      const expressedPhotophore = Math.max(0.1, Math.min(1,
        baseline.photophoreBase + Math.sin(this.phenotypeTime * 0.21 + phase * 2.9) * 0.12 + biomeAdaptation * 0.16
      ));

      // Bidirectional morphological hydrodynamics propagation to physics agent
      if (b.hydroDragCoeff === undefined) {
        b.hydroDragCoeff = sig.dragCoefficient;
        b.turnAuthority = sig.turnAuthority;
        b.glideEfficiency = sig.glideEfficiency;
      }

      // Kinematic analysis from frame-to-frame velocity with exponential smoothing against collision chatter
      let prevVel = this.prevVelocities.get(organismId);
      if (!prevVel) {
        prevVel = { vx: b.vx, vy: b.vy, vz: b.vz, ax: 0, ay: 0, az: 0 };
        this.prevVelocities.set(organismId, prevVel);
      }
      const rawAx = (b.vx - prevVel.vx) / clampedDt;
      const rawAy = (b.vy - prevVel.vy) / clampedDt;
      const rawAz = (b.vz - prevVel.vz) / clampedDt;
      prevVel.vx = b.vx;
      prevVel.vy = b.vy;
      prevVel.vz = b.vz;

      const accelSmoothAlpha = 1.0 - Math.exp(-clampedDt / 0.055);
      prevVel.ax += (rawAx - prevVel.ax) * accelSmoothAlpha;
      prevVel.ay += (rawAy - prevVel.ay) * accelSmoothAlpha;
      prevVel.az += (rawAz - prevVel.az) * accelSmoothAlpha;
      const ax = prevVel.ax;
      const ay = prevVel.ay;
      const az = prevVel.az;

      const speedSq = Math.max(0.001, b.vx * b.vx + b.vy * b.vy + b.vz * b.vz);
      const speed = Math.sqrt(speedSq);
      const accelMag = Math.min(18.0, Math.sqrt(ax * ax + ay * ay + az * az));

      // Lateral turn curvature normalized by speed^1.55 with hydrodynamic hover floor + Bergmann Eq. 24 curvature blend
      const curvatureDenom = Math.max(0.55, Math.pow(speed, 1.55));
      const rawTurnCurvature = (b.vx * az - b.vz * ax) / curvatureDenom;
      const eq24Curv = b.turnCurvature !== undefined ? b.turnCurvature * Math.min(1.0, speed / 0.85) : rawTurnCurvature;
      const blendedCurvature = rawTurnCurvature * 0.55 + eq24Curv * 0.45;
      const turnCurvature = Math.max(-1.6, Math.min(1.6, blendedCurvature));

      // Pitch angle (swimming upwards/downwards)
      const verticalPitch = Math.asin(Math.max(-1.0, Math.min(1.0, b.vy / speed)));

      // Environmental flow influence
      let flowInfluence = 0.0;
      if (flowVector) {
        flowInfluence = (flowVector.x * b.vx + flowVector.y * b.vy + flowVector.z * b.vz) / speed;
      }

      // Compute demanded target posture from locomotion forces with zero allocations
      const pIn = this._tempInputs;
      pIn.speed = speed;
      pIn.maxSpeed = SPECIES_CONFIGS[b.speciesIndex]?.maxSpeed ?? 4.5;
      pIn.accelerationMagnitude = accelMag;
      pIn.turnCurvature = turnCurvature;
      pIn.verticalPitch = verticalPitch;
      pIn.isBursting = b.isBursting;
      pIn.burstIntensity = b.burstIntensity;
      pIn.environmentalFlowVelocity = flowInfluence;
      pIn.behaviourType = b.behaviourType;
      pIn.fearDrive = b.fearDrive ?? 0;
      pIn.hungerDrive = b.hungerDrive ?? 0;
      pIn.abyssalGlow = biomeAbyssalGlow;
      pIn.wakeDraftFactor = b.wakeDraftFactor ?? 0;

      const targetPosture = PostureManager.computeTargetPostureInto(pIn, sig, this._tempTarget);

      // Advance posture with multi-scalar temporal hysteresis & Strouhal wave coupling
      PostureManager.updatePostureHysteresis(currentPosture, targetPosture, clampedDt, sig, speed);

      // Sync visual wavePhase softly with hydrodynamic wake phase-locking when drafting in a school
      if (b.wakeDraftFactor && b.wakeDraftFactor > 0.05) {
        currentPosture.wavePhase =
          (currentPosture.wavePhase +
            Math.sin(b.swimPhase - currentPosture.wavePhase) * b.wakeDraftFactor * 3.2 * clampedDt +
            Math.PI * 2.0) %
          (Math.PI * 2.0);
      }

      // Expose smoothed hydrodynamic roll banking directly on boid for zero-allocation mesh orienting
      b.smoothBank = currentPosture.bankAngle;

      // Pack into GPU instanced buffer arrays
      const i4 = i * 4;

      // vec4 aMorphology: aspect, bodyDepth, taper, massDistribution
      const m0 = Math.fround(sig.aspect);
      const m1 = Math.fround(sig.bodyDepth);
      const m2 = Math.fround(sig.taper);
      const m3 = Math.fround(sig.massDistribution);
      if (
        this.attrMorphology[i4 + 0] !== m0 ||
        this.attrMorphology[i4 + 1] !== m1 ||
        this.attrMorphology[i4 + 2] !== m2 ||
        this.attrMorphology[i4 + 3] !== m3
      ) {
        this.attrMorphology[i4 + 0] = m0;
        this.attrMorphology[i4 + 1] = m1;
        this.attrMorphology[i4 + 2] = m2;
        this.attrMorphology[i4 + 3] = m3;
        this.staticAttributesDirty = true;
      }

      // vec4 aSignature: flexibility, posteriorExpression, surfaceComplexity, asymmetryBias
      const s0 = Math.fround(sig.flexibility);
      const s1 = Math.fround(sig.posteriorExpression);
      const s2 = Math.fround(sig.surfaceComplexity);
      const s3 = Math.fround(sig.asymmetryBias);
      if (
        this.attrSignature[i4 + 0] !== s0 ||
        this.attrSignature[i4 + 1] !== s1 ||
        this.attrSignature[i4 + 2] !== s2 ||
        this.attrSignature[i4 + 3] !== s3
      ) {
        this.attrSignature[i4 + 0] = s0;
        this.attrSignature[i4 + 1] = s1;
        this.attrSignature[i4 + 2] = s2;
        this.attrSignature[i4 + 3] = s3;
        this.staticAttributesDirty = true;
      }

      // vec4 aPosture: curvature, compression, twist, propulsionTension
      this.attrPosture[i4 + 0] = currentPosture.curvature;
      this.attrPosture[i4 + 1] = currentPosture.compression;
      this.attrPosture[i4 + 2] = currentPosture.twist;
      this.attrPosture[i4 + 3] = currentPosture.propulsionTension;

      // float aWavePhase
      this.attrWavePhase[i] = currentPosture.wavePhase;

      // vec4 aBauplan: lateralWingFlare, dorsalVentralKeel, locomotionRegime, allometryFilament + eco*0.25
      this.attrBauplan[i4 + 0] = sig.lateralWingFlare;
      this.attrBauplan[i4 + 1] = sig.dorsalVentralKeel;
      this.attrBauplan[i4 + 2] = sig.locomotionRegime;
      this.attrBauplan[i4 + 3] = sig.allometryFilament + currentPosture.ecoPlasticity * 0.25;

      // vec4 aGielis: gielisM, gielisN1, gielisN2, gielisN3
      const g0 = Math.fround(sig.gielisM);
      const g1 = Math.fround(sig.gielisN1);
      const g2 = Math.fround(sig.gielisN2);
      const g3 = Math.fround(sig.gielisN3);
      if (
        this.attrGielis[i4 + 0] !== g0 ||
        this.attrGielis[i4 + 1] !== g1 ||
        this.attrGielis[i4 + 2] !== g2 ||
        this.attrGielis[i4 + 3] !== g3
      ) {
        this.attrGielis[i4 + 0] = g0;
        this.attrGielis[i4 + 1] = g1;
        this.attrGielis[i4 + 2] = g2;
        this.attrGielis[i4 + 3] = g3;
        this.staticAttributesDirty = true;
      }

      const safeTuringFreq = Math.max(4, Math.min(99, expressedTuringFrequency));
      // vec4 aEidonomy: legacy packed format preserved for compatibility + clamped turingFreq to prevent fract() wrap
      this.attrEidonomy[i4 + 0] = sig.eidonomyPattern + safeTuringFreq * 0.01;
      this.attrEidonomy[i4 + 1] = Math.floor(expressedColorVariant * 100) + expressedIridescence * 0.98;
      this.attrEidonomy[i4 + 2] = currentPosture.chromatophoreFlush;
      this.attrEidonomy[i4 + 3] = expressedPhotophore + currentPosture.ecoPlasticity * 0.25;

      // vec3 aPigment: continuous unquantized channels (zero floor/fract stepping or uTime phase whipping)
      const i3 = i * 3;
      this.attrPigment[i3 + 0] = expressedColorVariant;
      this.attrPigment[i3 + 1] = expressedIridescence;
      this.attrPigment[i3 + 2] = baseline.colorVariant;
    }
  }

  /**
   * Retrieves telemetry for an inspected boid by organism ID or array index.
   */
  public getBoidTelemetry(idOrIndex: string | number): BoidMorphologyTelemetry | null {
    const key = typeof idOrIndex === 'number' && !this.signatures.has(idOrIndex) && this.indexToId.has(idOrIndex)
      ? this.indexToId.get(idOrIndex)!
      : idOrIndex;

    const sig = this.signatures.get(key);
    const posture = this.postures.get(key);
    if (!sig || !posture) return null;

    return {
      id: sig.id !== undefined ? sig.id : key,
      signature: { ...sig },
      posture: { ...posture },
      turningCurvature: posture.curvature,
      accelerationMagnitude: posture.propulsionTension,
      bauplanName: sig.bauplanName,
      gaitName: sig.gaitName,
      eidonomyName: sig.eidonomyName,
      strouhalNumber: parseFloat(posture.strouhalNumber.toFixed(3)),
      dragCoefficient: sig.dragCoefficient,
      chromatophoreState: PostureManager.describeChromatophoreState(posture.chromatophoreFlush),
      ecoPlasticity: parseFloat(posture.ecoPlasticity.toFixed(2)),
    };
  }

  /**
   * Resets all cached postures (e.g. on simulation reset).
   */
  public reset(): void {
    this.signatures.clear();
    this.postures.clear();
    this.prevVelocities.clear();
    this.indexToId.clear();
    this.phenotypeBaselines.clear();
    this.staticAttributesDirty = true;
    this.lastUpdatedCount = -1;
    this.phenotypeTime = 0;
  }
}
