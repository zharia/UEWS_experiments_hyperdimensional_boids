/**
 * Task 001 (v0.0.3) — Feature Registry v2: Rich Procedural Environment Architecture
 * Environmental Descriptors: Morphology, Material, Spatial Hierarchy, and Environmental Suitability.
 */

import { FeatureDomain, FeatureKind, FeatureRelationshipType, MorphologyArchetype } from './taxonomy';
import { Vector3D, Vector4D } from './types';

export interface NumberRange {
  min: number;
  max: number;
  optimum?: number;
}

export interface MorphologyDescriptor {
  archetype: MorphologyArchetype;
  elongation?: number; // stretch along primary axis (1.0 = isotropic)
  flattening?: number; // compression along vertical axis (1.0 = normal)
  roughness?: number; // 0.0 (smooth polished) to 1.0 (highly jagged/fractured)
  asymmetry?: number; // 0.0 (symmetric) to 1.0 (highly skewed)
  orientation?: Vector3D;
  scaleVariance?: number;
  surfaceComplexity?: number; // fractal harmonic depth
}

export interface MaterialDescriptor {
  colorHex?: number;
  roughness?: number;
  metalness?: number;
  textureArchetype?: string;
  bumpScale?: number;
  porosity?: number; // for rocks and biological substrates
  translucency?: number;
}

export interface SpatialInfluence {
  radius: number;
  decay: 'linear' | 'gaussian' | 'step';
  falloffDistance?: number;
  affectsBoids?: boolean;
  shelterCapacity?: number;
}

export interface TemporalInfluence {
  frequency: number;
  amplitude: number;
  phase: number;
  temporalBehavior: 'static' | 'slow' | 'dynamic' | 'event';
}

export interface EnvironmentalPreferences {
  depth?: NumberRange;
  slope?: NumberRange;
  substrateAffinity?: Record<string, number>; // Substrate weight: e.g. { sand: 0.9, exposed_rock: 0.1 }
  light?: NumberRange;
  current?: NumberRange;
  temperature?: NumberRange;
  salinity?: NumberRange;
  nutrients?: NumberRange;
  exposure?: NumberRange;
}

export type EnvironmentalProvenance = 'MEASURED' | 'DERIVED' | 'APPROXIMATED' | 'PLACEHOLDER';

export interface EnvironmentalConditions {
  depth: number; // Vertical surface elevation in seabed coordinate space (e.g. -7.0 to -5.0)
  slope: number; // Local gradient/slope magnitude [0.0, 1.5]
  elevation: number; // Exact live surface elevation
  surfaceY: number; // Alias for elevation
  normal: Vector3D; // Local surface unit normal vector
  curvature: number; // Local mean surface curvature
  substrate: string; // 'exposed_rock' | 'coral_rubble' | 'sand' | 'silt' | 'gravel' | 'mud'
  light: number; // Relative illumination [0.0, 1.0] attenuated by depth and normal
  current: number; // Magnitude of local hydrodynamic current [0.0, 2.5]
  currentVector?: Vector3D; // 3D current velocity vector
  temperature: number; // Water temperature in Celsius [16.0, 24.0]
  salinity: number; // Water salinity in PSU [33.0, 36.0]
  nutrients: number; // Nutrient concentration [0.0, 1.0]
  exposure: number; // Hydrodynamic / wave exposure [0.0, 1.0]
  turbidity?: number; // Particulate turbidity [0.0, 1.0]
  flowDelta?: Vector3D; // 3D spatial flow displacement at this point
  // Provenance metadata tracking: MEASURED / SIMULATED, DERIVED, APPROXIMATED, PLACEHOLDER
  provenance?: Record<string, EnvironmentalProvenance>;
}

export interface FeatureRelationship {
  sourceId: string;
  targetId: string;
  type: FeatureRelationshipType;
  strength?: number;
  metadata?: Record<string, unknown>;
}

export interface SpatialCluster {
  id: string;
  name: string;
  parentId: string; // Zone ID
  center: Vector3D;
  position?: Vector3D; // Semantic center alias
  radius: number;
  bounds?: { minX: number; maxX: number; minZ: number; maxZ: number };
  kind?: FeatureKind;
  populationId?: string;
  seed?: number;
  wRange?: [number, number];
  relationships?: FeatureRelationship[];
  featureIds: string[];
}

export interface SpatialZone {
  id: string;
  name: string;
  parentId: string; // Region ID
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  clusterIds: string[];
  dominantSubstrate: string;
}

export interface SpatialRegion {
  id: string;
  name: string;
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  zoneIds: string[];
  depthRange: [number, number];
  theme: string;
}

export interface FeatureEvaluationContext {
  conditions?: EnvironmentalConditions;
  currentW: number;
  deltaTime?: number;
}

export interface SuitabilityReason {
  suitable: boolean;
  score: number;
  value?: number | string;
  requirement?: string;
  message?: string;
}

export interface SuitabilityResult {
  suitable: boolean;
  score: number; // [0.0, 1.0]
  reasons: Record<string, SuitabilityReason>;
}

export interface RegistryStatistics {
  totalFeatures: number;
  byDomain: Record<FeatureDomain, number>;
  byKind: Record<string, number>;
  byRegion: Record<string, number>;
  byZone: Record<string, number>;
  byCluster: Record<string, number>;
  relationships: {
    total: number;
    byType: Record<string, number>;
  };
  populations: {
    total: number;
    instancesGenerated: number;
    candidatesExamined: number;
    candidatesRejected: number;
    overallAcceptanceRatio: number;
  };
  spatialHierarchy: {
    regionCount: number;
    zoneCount: number;
    clusterCount: number;
  };
}

export interface EnvironmentalSampler {
  sample(x: number, z: number, w: number): EnvironmentalConditions;
  sampleRegion(
    bounds: { minX: number; maxX: number; minZ: number; maxZ: number },
    w: number,
    resolution?: number
  ): EnvironmentalConditions[];
  suitability(requirements: EnvironmentalPreferences, conditions: Partial<EnvironmentalConditions> | EnvironmentalConditions): SuitabilityResult;
}

/**
 * Evaluates environmental suitability [0.0, 1.0] given local conditions and preferences.
 * Preserved for backward compatibility.
 */
export function evaluateSuitability(
  conditions: Partial<EnvironmentalConditions>,
  preferences?: EnvironmentalPreferences
): number {
  return evaluateDetailedSuitability(conditions, preferences).score;
}

/**
 * Evaluates detailed, deterministic environmental suitability with diagnostic reasons.
 */
export function evaluateDetailedSuitability(
  conditions: Partial<EnvironmentalConditions>,
  preferences?: EnvironmentalPreferences,
  threshold: number = 0.25
): SuitabilityResult {
  const reasons: Record<string, SuitabilityReason> = {};
  if (!preferences) {
    return { suitable: true, score: 1.0, reasons };
  }

  let totalScore = 0.0;
  let weights = 0.0;
  let hardUnsuitable = false;

  // 1. Depth suitability
  if (preferences.depth) {
    weights += 1.0;
    const { min, max, optimum } = preferences.depth;
    const depthVal = conditions.depth;
    if (depthVal === undefined || depthVal < min || depthVal > max) {
      hardUnsuitable = true;
      reasons.depth = {
        suitable: false,
        score: 0.0,
        value: depthVal ?? 0,
        requirement: `[${min}, ${max}]`,
        message: depthVal === undefined ? 'Depth condition missing' : `Depth ${depthVal.toFixed(2)} outside tolerable bounds [${min}, ${max}]`,
      };
    } else {
      let score = 1.0;
      if (optimum !== undefined) {
        const span = depthVal < optimum ? optimum - min : max - optimum;
        const dist = Math.abs(depthVal - optimum);
        score = Math.max(0.0, 1.0 - dist / Math.max(0.001, span));
      }
      totalScore += score;
      reasons.depth = {
        suitable: true,
        score,
        value: depthVal,
        requirement: `[${min}, ${max}] (opt: ${optimum ?? 'any'})`,
      };
    }
  }

  // 2. Slope suitability
  if (preferences.slope) {
    weights += 1.0;
    const { min, max, optimum } = preferences.slope;
    const slopeVal = conditions.slope;
    if (slopeVal === undefined || slopeVal < min || slopeVal > max) {
      hardUnsuitable = true;
      reasons.slope = {
        suitable: false,
        score: 0.0,
        value: slopeVal ?? 0,
        requirement: `[${min}, ${max}]`,
        message: slopeVal === undefined ? 'Slope condition missing' : `Slope ${slopeVal.toFixed(2)} outside bounds [${min}, ${max}]`,
      };
    } else {
      let score = 1.0;
      if (optimum !== undefined) {
        const span = slopeVal < optimum ? optimum - min : max - optimum;
        const dist = Math.abs(slopeVal - optimum);
        score = Math.max(0.0, 1.0 - dist / Math.max(0.001, span));
      }
      totalScore += score;
      reasons.slope = {
        suitable: true,
        score,
        value: slopeVal,
        requirement: `[${min}, ${max}]`,
      };
    }
  }

  // 3. Substrate affinity
  if (preferences.substrateAffinity) {
    weights += 1.2;
    const substrate = conditions.substrate;
    const affinity = (substrate && preferences.substrateAffinity[substrate]) ?? 0.0;
    const subSuitable = affinity > 0.05;
    if (!subSuitable) {
      hardUnsuitable = true;
    }
    totalScore += affinity * 1.2;
    reasons.substrate = {
      suitable: subSuitable,
      score: affinity,
      value: substrate ?? 'unknown',
      requirement: Object.keys(preferences.substrateAffinity).join(', '),
      message: subSuitable
        ? `Substrate '${substrate}' has affinity ${affinity.toFixed(2)}`
        : `Substrate '${substrate ?? 'unknown'}' has zero or inadequate affinity`,
    };
  }

  // 4. Current tolerance
  if (preferences.current && conditions.current !== undefined) {
    weights += 0.8;
    const { min, max } = preferences.current;
    const currVal = conditions.current;
    const currOk = currVal >= min && currVal <= max;
    if (!currOk) {
      hardUnsuitable = true;
    }
    const score = currOk ? 1.0 : 0.0;
    totalScore += score * 0.8;
    reasons.current = {
      suitable: currOk,
      score,
      value: currVal,
      requirement: `[${min}, ${max}]`,
    };
  }

  // 5. Light tolerance
  if (preferences.light && conditions.light !== undefined) {
    weights += 0.8;
    const { min, max } = preferences.light;
    const lightVal = conditions.light;
    const lightOk = lightVal >= min && lightVal <= max;
    if (!lightOk) {
      hardUnsuitable = true;
    }
    const score = lightOk ? 1.0 : 0.0;
    totalScore += score * 0.8;
    reasons.light = {
      suitable: lightOk,
      score,
      value: lightVal,
      requirement: `[${min}, ${max}]`,
    };
  }

  // 6. Nutrients tolerance
  if (preferences.nutrients && conditions.nutrients !== undefined) {
    weights += 0.6;
    const { min, max } = preferences.nutrients;
    const nutVal = conditions.nutrients;
    const nutOk = nutVal >= min && nutVal <= max;
    const score = nutOk ? 1.0 : 0.0;
    totalScore += score * 0.6;
    reasons.nutrients = {
      suitable: nutOk,
      score,
      value: nutVal,
      requirement: `[${min}, ${max}]`,
    };
  }

  const finalScore = hardUnsuitable ? 0.0 : (weights > 0 ? Math.min(1.0, Math.max(0.0, totalScore / weights)) : 1.0);
  const isSuitable = !hardUnsuitable && finalScore >= threshold;

  return {
    suitable: isSuitable,
    score: finalScore,
    reasons,
  };
}
