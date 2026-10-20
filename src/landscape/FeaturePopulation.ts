/**
 * Task 001 (v0.0.3) — Feature Registry v2: Rich Procedural Environment Architecture
 * FeaturePopulation: Parameterized deterministic populations producing varied feature instances.
 */

import { SeededRandom } from '../core/random/SeededRandom';
import { FeatureDomain, FeatureKind, MorphologyArchetype } from './taxonomy';
import {
  EnvironmentalConditions,
  EnvironmentalPreferences,
  EnvironmentalSampler,
  evaluateSuitability,
  MorphologyDescriptor,
  NumberRange,
  SpatialCluster,
} from './environmentalTypes';
import { Vector3D, Vector4D } from './types';

export interface FeaturePopulationConfig {
  id: string;
  name: string;
  domain: FeatureDomain;
  kind: FeatureKind;
  archetypes: MorphologyArchetype[];
  count: number;
  spatialBounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  sizeDistribution: { minScale: Vector3D; maxScale: Vector3D };
  morphologyDistribution?: {
    roughness?: NumberRange;
    elongation?: NumberRange;
    flattening?: NumberRange;
    asymmetry?: NumberRange;
  };
  seed: number;
  wRange: [number, number];
  clusterCount?: number;
  clusterRadius?: number;
  environmentalPreferences?: EnvironmentalPreferences;
  parentId?: string;
  baseEmbedding?: number;
  maxCandidates?: number;
}

export interface GeneratedInstanceConfig {
  id: string;
  name: string;
  domain: FeatureDomain;
  kind: FeatureKind;
  position4D: Vector4D;
  scale4D: Vector4D;
  wRange: [number, number];
  morphology: MorphologyDescriptor;
  baseEmbedding: number;
  parentId?: string;
  clusterId?: string;
  environmentalPreferences?: EnvironmentalPreferences;
  seed: number;
}

export interface PopulationGenerationStats {
  candidatesExamined: number;
  candidatesAccepted: number;
  candidatesRejected: number;
  acceptanceRatio: number;
  clustersCreated: number;
}

export class FeaturePopulation {
  public readonly config: FeaturePopulationConfig;
  private random: SeededRandom;
  private generatedClusters: SpatialCluster[] = [];
  private lastStats: PopulationGenerationStats = {
    candidatesExamined: 0,
    candidatesAccepted: 0,
    candidatesRejected: 0,
    acceptanceRatio: 1.0,
    clustersCreated: 0,
  };

  constructor(config: FeaturePopulationConfig) {
    this.config = { ...config };
    this.random = new SeededRandom(config.seed);
  }

  public getGeneratedClusters(): SpatialCluster[] {
    return [...this.generatedClusters];
  }

  public getGenerationStatistics(): PopulationGenerationStats {
    return { ...this.lastStats };
  }

  /**
   * Generates deterministic instance configurations and semantic spatial clusters.
   * Can accept either an EnvironmentalSampler, a simple sampling function, or undefined.
   */
  public generateInstances(
    samplerOrConditions?: EnvironmentalSampler | ((x: number, z: number) => EnvironmentalConditions),
    w: number = 0
  ): GeneratedInstanceConfig[] {
    const instances: GeneratedInstanceConfig[] = [];
    this.generatedClusters = [];
    const count = Math.max(0, Math.floor(this.config.count));

    if (count === 0) {
      this.lastStats = {
        candidatesExamined: 0,
        candidatesAccepted: 0,
        candidatesRejected: 0,
        acceptanceRatio: 1.0,
        clustersCreated: 0,
      };
      return instances;
    }

    // Reset PRNG with population seed for complete reproducibility
    this.random.reset(this.config.seed);

    // 1. Establish Semantic Spatial Clusters
    const clusterCount = Math.max(1, this.config.clusterCount ?? 1);
    const clusterCenters: Array<{ x: number; z: number; id: string }> = [];
    const { minX, maxX, minZ, maxZ } = this.config.spatialBounds;
    const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

    const clusterRadius = this.config.clusterRadius ?? Math.min(maxX - minX, maxZ - minZ) * 0.35;

    for (let c = 0; c < clusterCount; c++) {
      const cx = lerp(minX, maxX, this.random.nextFloat(0.2, 0.8));
      const cz = lerp(minZ, maxZ, this.random.nextFloat(0.2, 0.8));
      const clusterId = `${this.config.id}_CLUSTER_${c + 1}`;

      clusterCenters.push({ x: cx, z: cz, id: clusterId });

      this.generatedClusters.push({
        id: clusterId,
        name: `${this.config.name} Cluster ${c + 1}`,
        parentId: this.config.parentId ?? 'ZONE_DEFAULT',
        center: { x: cx, y: -6.5, z: cz },
        position: { x: cx, y: -6.5, z: cz },
        radius: clusterRadius,
        bounds: {
          minX: Math.max(minX, cx - clusterRadius),
          maxX: Math.min(maxX, cx + clusterRadius),
          minZ: Math.max(minZ, cz - clusterRadius),
          maxZ: Math.min(maxZ, cz + clusterRadius),
        },
        kind: this.config.kind,
        populationId: this.config.id,
        seed: this.config.seed + c * 73,
        wRange: [...this.config.wRange],
        featureIds: [],
      });
    }

    // 2. Budget and Rejection Tracking
    const maxCandidates = this.config.maxCandidates ?? Math.min(1000, count * 25);
    let candidatesExamined = 0;
    let candidatesAccepted = 0;
    let candidatesRejected = 0;

    const isSampler = samplerOrConditions && typeof (samplerOrConditions as EnvironmentalSampler).sample === 'function';

    while (instances.length < count && candidatesExamined < maxCandidates) {
      candidatesExamined++;

      // Pick cluster center deterministically
      const clusterIdx = this.random.nextInt(0, clusterCenters.length - 1);
      const center = clusterCenters[clusterIdx];
      const targetCluster = this.generatedClusters[clusterIdx];

      // Offset within cluster
      const u1 = (this.random.next() + this.random.next() - 1.0) * clusterRadius;
      const u2 = (this.random.next() + this.random.next() - 1.0) * clusterRadius;

      const posX = Math.max(minX, Math.min(maxX, center.x + u1));
      const posZ = Math.max(minZ, Math.min(maxZ, center.z + u2));

      // 3. Environmental Sampling & Suitability Evaluation
      let anchoredY = -6.5;
      if (samplerOrConditions && this.config.environmentalPreferences) {
        let cond: EnvironmentalConditions;
        let suitability = 1.0;

        if (isSampler) {
          const sampler = samplerOrConditions as EnvironmentalSampler;
          cond = sampler.sample(posX, posZ, w);
          anchoredY = cond.elevation;
          const suitResult = sampler.suitability(this.config.environmentalPreferences, cond);
          suitability = suitResult.suitable ? suitResult.score : 0.0;
        } else {
          const sampleFn = samplerOrConditions as (x: number, z: number) => EnvironmentalConditions;
          cond = sampleFn(posX, posZ);
          anchoredY = cond.elevation ?? cond.depth ?? -6.5;
          suitability = evaluateSuitability(cond, this.config.environmentalPreferences);
        }

        if (suitability <= 0.0 || this.random.next() > suitability) {
          candidatesRejected++;
          continue; // Discard candidate not meeting environmental criteria
        }
      } else if (samplerOrConditions && isSampler) {
        const cond = (samplerOrConditions as EnvironmentalSampler).sample(posX, posZ, w);
        anchoredY = cond.elevation;
      }

      candidatesAccepted++;

      // Archetype
      const archetypes = this.config.archetypes;
      const archetype = archetypes.length > 0
        ? archetypes[this.random.nextInt(0, archetypes.length - 1)]
        : 'rounded';

      // Scales
      const minS = this.config.sizeDistribution.minScale;
      const maxS = this.config.sizeDistribution.maxScale;
      const scaleX = this.random.nextFloat(minS.x, maxS.x);
      const scaleY = this.random.nextFloat(minS.y, maxS.y);
      const scaleZ = this.random.nextFloat(minS.z, maxS.z);

      // Morphology
      const morphDist = this.config.morphologyDistribution;
      const morphology: MorphologyDescriptor = {
        archetype,
        elongation: morphDist?.elongation
          ? this.random.nextFloat(morphDist.elongation.min, morphDist.elongation.max)
          : 1.0,
        flattening: morphDist?.flattening
          ? this.random.nextFloat(morphDist.flattening.min, morphDist.flattening.max)
          : 1.0,
        roughness: morphDist?.roughness
          ? this.random.nextFloat(morphDist.roughness.min, morphDist.roughness.max)
          : 0.5,
        asymmetry: morphDist?.asymmetry
          ? this.random.nextFloat(morphDist.asymmetry.min, morphDist.asymmetry.max)
          : 0.2,
      };

      const index = instances.length + 1;
      const instanceId = `${this.config.id}_${String(index).padStart(3, '0')}`;
      const instanceSeed = this.config.seed + index * 31;

      targetCluster.featureIds.push(instanceId);

      instances.push({
        id: instanceId,
        name: `${this.config.name} #${index}`,
        domain: this.config.domain,
        kind: this.config.kind,
        position4D: {
          x: posX,
          y: anchoredY,
          z: posZ,
          w: (this.config.wRange[0] + this.config.wRange[1]) * 0.5,
        },
        scale4D: {
          x: scaleX,
          y: scaleY,
          z: scaleZ,
          w: 1.0,
        },
        wRange: [...this.config.wRange],
        morphology,
        baseEmbedding: this.config.baseEmbedding ?? 0.2,
        parentId: this.config.parentId,
        clusterId: targetCluster.id,
        environmentalPreferences: this.config.environmentalPreferences,
        seed: instanceSeed,
      });
    }

    this.lastStats = {
      candidatesExamined,
      candidatesAccepted,
      candidatesRejected,
      acceptanceRatio: candidatesExamined > 0 ? candidatesAccepted / candidatesExamined : 1.0,
      clustersCreated: this.generatedClusters.length,
    };

    return instances;
  }
}
