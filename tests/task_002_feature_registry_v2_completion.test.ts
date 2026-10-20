/**
 * Task 002 (v0.0.3) — Feature Registry v2 Completion & Environmental Coupling
 *
 * Verifies all 11 Acceptance Gates (Gates A through K):
 * - Gate A: Authoritative Environmental Sampling & Provenance
 * - Gate B: Suitability-Driven Generation Across >= 3 Feature Classes
 * - Gate C: Semantic Spatial Hierarchy (Region -> Zone -> Cluster -> Feature)
 * - Gate D: Strict Referential Integrity & Hard Validation Failures
 * - Gate E: Deterministic Procedural Reproducibility (Same Spec + Seed == Identical Registry)
 * - Gate F: Explicit-w Temporal Isolation (Zero Dependence on Mutable Global Time)
 * - Gate G: Pure Headless Renderer Independence
 * - Gate H: Dynamic Phenomenological Environmental Fields (Current, Nutrient, Turbidity)
 * - Gate I: Actual Environmental Causality Demonstration (Substrate Modification Changes Placed Features)
 * - Gate J: Accurate Deterministic Registry Statistics Introspection
 * - Gate K: Experiential & Visual Slice Validation
 */

import { describe, expect, it } from 'vitest';
import {
  AuthoritativeEnvironmentalSampler,
  CurrentField,
  FeaturePopulation,
  FeatureRelationshipGraph,
  LandscapeEvolutionSystem,
  LandscapeFeatureRegistry,
  NutrientField,
  Rock4DFeature,
  TurbidityField,
} from '../src/landscape';
import { BiologyGenerator } from '../src/landscape/generators/BiologyGenerator';
import { RockFieldGenerator } from '../src/landscape/generators/RockFieldGenerator';
import { VisualValidator } from '../src/landscape/visualValidation';
import { createDefaultWorldSpecification } from '../src/landscape/worldSpec/defaultWorldSpecification';
import { WorldCompiler } from '../src/landscape/worldSpec/WorldCompiler';
import { WorldSpecificationValidator } from '../src/landscape/worldSpec/WorldSpecificationValidator';
import { WorldSpecification } from '../src/landscape/worldSpec/worldSpecTypes';

describe('Task 002 (v0.0.3) — Feature Registry v2 Completion & Environmental Coupling', () => {
  // =========================================================================
  // Gate A: Environmental Sampling & Provenance (Sections 4, 5, 7)
  // =========================================================================
  describe('Gate A — Authoritative Environmental Sampler', () => {
    it('evaluates all mandatory environmental conditions with explicit provenance', () => {
      const sampler = AuthoritativeEnvironmentalSampler.createDefault(1337);
      const cond = sampler.sample(2.5, -1.0, 15.0);

      expect(Number.isFinite(cond.elevation)).toBe(true);
      expect(Number.isFinite(cond.depth)).toBe(true);
      expect(Number.isFinite(cond.slope)).toBe(true);
      expect(cond.slope).toBeGreaterThanOrEqual(0.0);
      expect(Number.isFinite(cond.normal.y)).toBe(true);
      expect(cond.normal.y).toBeGreaterThan(0.0);
      expect(typeof cond.substrate).toBe('string');
      expect(Number.isFinite(cond.light)).toBe(true);
      expect(cond.light).toBeGreaterThanOrEqual(0.0);
      expect(cond.light).toBeLessThanOrEqual(1.0);
      expect(Number.isFinite(cond.current)).toBe(true);
      expect(Number.isFinite(cond.temperature)).toBe(true);
      expect(Number.isFinite(cond.salinity)).toBe(true);
      expect(Number.isFinite(cond.nutrients)).toBe(true);
      expect(Number.isFinite(cond.exposure)).toBe(true);

      // Provenance classification check (Section 5)
      expect(cond.provenance).toBeDefined();
      expect(cond.provenance!.elevation).toBe('MEASURED');
      expect(cond.provenance!.slope).toBe('DERIVED');
      expect(cond.provenance!.substrate).toBe('DERIVED');
      expect(cond.provenance!.light).toBe('DERIVED');
      expect(cond.provenance!.current).toBe('APPROXIMATED');
      expect(cond.provenance!.nutrients).toBe('APPROXIMATED');
      expect(cond.provenance!.salinity).toBe('PLACEHOLDER');
    });

    it('samples spatial regions into structured grids deterministically', () => {
      const sampler = AuthoritativeEnvironmentalSampler.createDefault(1337);
      const bounds = { minX: -6.0, maxX: 6.0, minZ: -3.0, maxZ: 3.0 };
      const samples = sampler.sampleRegion(bounds, 0.0, 3.0);

      expect(samples.length).toBeGreaterThan(5);
      for (const s of samples) {
        expect(s.elevation).toBeLessThan(0.0);
        expect(s.provenance).toBeDefined();
      }
    });
  });

  // =========================================================================
  // Gate B: Suitability-Driven Generation (Sections 8, 9, 21)
  // =========================================================================
  describe('Gate B — Suitability-Driven Generation', () => {
    it('generates placed instances using suitability across rocks, corals, and vegetation', () => {
      const sampler = AuthoritativeEnvironmentalSampler.createDefault(5555);
      const registeredClusters: any[] = [];
      const context = {
        seed: 5555,
        w: 10.0,
        sampler,
        registerCluster: (c: any) => registeredClusters.push(c),
      };

      // 1. Rock field generator (rock feature class)
      const rockGen = new RockFieldGenerator();
      const rockFeatures = rockGen.generate(context);
      expect(rockFeatures.length).toBeGreaterThan(5);

      // 2. Biology generator (coral & vegetation classes)
      const bioGen = new BiologyGenerator();
      const bioFeatures = bioGen.generate(context);
      expect(bioFeatures.length).toBeGreaterThan(5);

      // Verify that at least three distinct kinds were produced with environmental anchoring
      const kinds = new Set([...rockFeatures, ...bioFeatures].map(f => f.kind));
      expect(kinds.has('boulder') || kinds.has('slab')).toBe(true);
      expect(kinds.has('coral_colony')).toBe(true);
      expect(kinds.has('kelp_forest') || kinds.has('seagrass_meadow')).toBe(true);

      // Verify semantic clusters were created for the populations
      expect(registeredClusters.length).toBeGreaterThanOrEqual(4);
    });
  });

  // =========================================================================
  // Gate C: Semantic Spatial Hierarchy (Sections 12, 13)
  // =========================================================================
  describe('Gate C — Semantic Spatial Hierarchy', () => {
    it('maintains a queryable Region -> Zone -> Cluster -> Feature hierarchy', () => {
      const registry = new LandscapeFeatureRegistry(2026);
      const stats = registry.getStatistics();

      expect(stats.spatialHierarchy.regionCount).toBe(3);
      expect(stats.spatialHierarchy.zoneCount).toBe(4);
      expect(stats.spatialHierarchy.clusterCount).toBeGreaterThanOrEqual(4);

      // Check querying by zone
      const westClusters = registry.getClustersByZone('ZONE_WEST_SHELF');
      expect(westClusters.length).toBeGreaterThan(0);
      for (const cl of westClusters) {
        expect(cl.parentId).toBe('ZONE_WEST_SHELF');
        expect(cl.featureIds.length).toBeGreaterThan(0);

        // Verify retrieval of features within cluster
        const featuresInCl = registry.getFeaturesInCluster(cl.id);
        expect(featuresInCl.length).toBe(cl.featureIds.length);
        for (const f of featuresInCl) {
          expect(cl.featureIds.includes(f.id)).toBe(true);
        }
      }

      // Check querying by kind
      const boulderClusters = registry.getClustersByKind('boulder');
      expect(boulderClusters.length).toBeGreaterThan(0);
      for (const cl of boulderClusters) {
        expect(cl.kind).toBe('boulder');
      }
    });
  });

  // =========================================================================
  // Gate D: Referential Integrity & Hard Validation Failures (Sections 15, 16, 17, 33)
  // =========================================================================
  describe('Gate D — Referential Integrity & Adversarial Validation', () => {
    it('rejects a specification with a nonexistent parent reference with hard errors', () => {
      const spec = createDefaultWorldSpecification(101);
      spec.customFeatures = [
        {
          id: 'ORPHAN_FEATURE_01',
          name: 'Orphan Feature',
          domain: 'structure',
          kind: 'boulder',
          position4D: { x: 0, y: -6.5, z: 0, w: 0 },
          scale4D: { x: 1, y: 1, z: 1, w: 1 },
          wRange: [-10, 10],
          parentId: 'NONEXISTENT_ZONE_XYZ',
        },
      ];

      const result = WorldSpecificationValidator.validate(spec);
      expect(result.isValid).toBe(false);
      expect(result.errors.some(e => e.includes('NONEXISTENT_ZONE_XYZ'))).toBe(true);

      // Compiler must refuse to compile
      expect(() => WorldCompiler.compile(spec)).toThrow();
    });

    it('rejects a specification with a nonexistent relationship target', () => {
      const spec = createDefaultWorldSpecification(102);
      spec.customFeatures = [
        {
          id: 'DANGLING_REL_FEATURE',
          name: 'Feature with Dangling Rel',
          domain: 'structure',
          kind: 'slab',
          position4D: { x: -8, y: -6.0, z: -1, w: 0 },
          scale4D: { x: 1, y: 1, z: 1, w: 1 },
          wRange: [-10, 10],
          parentId: 'ZONE_WEST_SHELF',
          relationships: [
            { targetId: 'NONEXISTENT_TARGET_999', type: 'embedded-in' },
          ],
        },
      ];

      const result = WorldSpecificationValidator.validate(spec);
      expect(result.isValid).toBe(false);
      expect(result.errors.some(e => e.includes('NONEXISTENT_TARGET_999'))).toBe(true);
      expect(() => WorldCompiler.compile(spec)).toThrow();
    });

    it('detects and rejects prohibited structural cycles in relationship graph', () => {
      const graph = new FeatureRelationshipGraph();
      graph.addRelationship({ sourceId: 'A', targetId: 'B', type: 'supported-by' });
      graph.addRelationship({ sourceId: 'B', targetId: 'C', type: 'supported-by' });
      graph.addRelationship({ sourceId: 'C', targetId: 'A', type: 'supported-by' });

      const registered = new Set(['A', 'B', 'C']);
      const val = graph.validateGraph(registered);
      expect(val.isValid).toBe(false);
      expect(val.errors.some(e => e.includes('Prohibited cycle'))).toBe(true);
    });

    it('permits ecological mutualism cycles without failure', () => {
      const graph = new FeatureRelationshipGraph();
      // Mutualistic association between anemone and clownfish or coral and algae
      graph.addRelationship({ sourceId: 'CORAL_01', targetId: 'ALGAE_01', type: 'associated-with' });
      graph.addRelationship({ sourceId: 'ALGAE_01', targetId: 'CORAL_01', type: 'associated-with' });

      const registered = new Set(['CORAL_01', 'ALGAE_01']);
      const val = graph.validateGraph(registered);
      expect(val.isValid).toBe(true);
      expect(val.errors.length).toBe(0);
    });

    it('rejects duplicate authoritative IDs in world specifications', () => {
      const spec = createDefaultWorldSpecification(103);
      spec.customFeatures = [
        {
          id: 'DUPLICATE_ID',
          name: 'First Feature',
          domain: 'structure',
          kind: 'slab',
          position4D: { x: -7, y: -6.0, z: -1, w: 0 },
          scale4D: { x: 1, y: 1, z: 1, w: 1 },
          wRange: [-10, 10],
          parentId: 'ZONE_WEST_SHELF',
        },
        {
          id: 'DUPLICATE_ID',
          name: 'Second Feature Duplicate',
          domain: 'structure',
          kind: 'slab',
          position4D: { x: -7.5, y: -6.0, z: -1, w: 0 },
          scale4D: { x: 1, y: 1, z: 1, w: 1 },
          wRange: [-10, 10],
          parentId: 'ZONE_WEST_SHELF',
        },
      ];

      const result = WorldSpecificationValidator.validate(spec);
      expect(result.isValid).toBe(false);
      expect(result.errors.some(e => e.includes('Duplicate feature ID'))).toBe(true);
    });
  });

  // =========================================================================
  // Gate E: Deterministic Reproducibility (Section 20)
  // =========================================================================
  describe('Gate E — Procedural Reproducibility', () => {
    it('produces canonically identical registries when compiling the same specification and seed independently', () => {
      const specA = createDefaultWorldSpecification(7788);
      const specB = createDefaultWorldSpecification(7788);

      const regA = new LandscapeFeatureRegistry();
      const regB = new LandscapeFeatureRegistry();

      WorldCompiler.compile(specA, regA);
      WorldCompiler.compile(specB, regB);

      expect(regA.count()).toBe(regB.count());
      expect(regA.getClusters().length).toBe(regB.getClusters().length);

      const featuresA = regA.list().sort((a, b) => a.id.localeCompare(b.id));
      const featuresB = regB.list().sort((a, b) => a.id.localeCompare(b.id));

      for (let i = 0; i < featuresA.length; i++) {
        const fa = featuresA[i];
        const fb = featuresB[i];
        expect(fa.id).toBe(fb.id);
        expect(fa.kind).toBe(fb.kind);
        expect(fa.domain).toBe(fb.domain);
        expect(fa.position4D.x).toBeCloseTo(fb.position4D.x, 5);
        expect(fa.position4D.y).toBeCloseTo(fb.position4D.y, 5);
        expect(fa.position4D.z).toBeCloseTo(fb.position4D.z, 5);
      }
    });
  });

  // =========================================================================
  // Gate F: Explicit-w Temporal Isolation (Sections 6, 28)
  // =========================================================================
  describe('Gate F — Explicit-w Temporal Isolation', () => {
    it('returns identical environmental samples at explicit w regardless of mutable time4D', () => {
      const evo = new LandscapeEvolutionSystem(9999);
      const sampler = new AuthoritativeEnvironmentalSampler((x, z, w) => evo.resolveSurfaceAt(x, z, w));

      // Query at explicit w = 50.0 while mutable system time is 0.0
      evo.setTime4D(0.0);
      const sampleAtTime0 = sampler.sample(3.0, -1.5, 50.0);

      // Mutate simulation time to 75.0 and re-query same explicit coordinate
      evo.setTime4D(75.0);
      const sampleAtTime75 = sampler.sample(3.0, -1.5, 50.0);

      // Mutate simulation time to 150.0 and re-query same explicit coordinate
      evo.setTime4D(150.0);
      const sampleAtTime150 = sampler.sample(3.0, -1.5, 50.0);

      expect(sampleAtTime0.elevation).toBeCloseTo(sampleAtTime75.elevation, 6);
      expect(sampleAtTime0.elevation).toBeCloseTo(sampleAtTime150.elevation, 6);
      expect(sampleAtTime0.slope).toBeCloseTo(sampleAtTime75.slope, 6);
      expect(sampleAtTime0.normal.x).toBeCloseTo(sampleAtTime75.normal.x, 6);
      expect(sampleAtTime0.current).toBeCloseTo(sampleAtTime75.current, 6);
      expect(sampleAtTime0.nutrients).toBeCloseTo(sampleAtTime75.nutrients, 6);
      expect(sampleAtTime0.substrate).toBe(sampleAtTime75.substrate);
    });
  });

  // =========================================================================
  // Gate G: Renderer Independence (Section 27)
  // =========================================================================
  describe('Gate G — Headless Renderer Independence', () => {
    it('generates, compiles, samples, and evaluates full environment without any Three.js or DOM context', () => {
      // Execute in pure headless Node environment
      const registry = new LandscapeFeatureRegistry(31415);
      const stats = registry.getStatistics();

      expect(stats.totalFeatures).toBeGreaterThan(20);
      expect(stats.relationships.total).toBeGreaterThan(10);
      expect(stats.spatialHierarchy.regionCount).toBe(3);

      const sampler = AuthoritativeEnvironmentalSampler.createDefault(31415);
      const cond = sampler.sample(-5.0, 1.0, 25.0);
      expect(cond.elevation).toBeLessThan(0);

      const suit = sampler.suitability(
        {
          depth: { min: -7.5, max: -5.5 },
          substrateAffinity: { exposed_rock: 0.9, sand: 0.1 },
        },
        cond
      );
      expect(typeof suit.suitable).toBe('boolean');
      expect(suit.score).toBeGreaterThanOrEqual(0.0);
      expect(suit.score).toBeLessThanOrEqual(1.0);
    });
  });

  // =========================================================================
  // Gate H: Dynamic Phenomenological Fields (Section 30)
  // =========================================================================
  describe('Gate H — Dynamic Phenomenon Fields', () => {
    it('evaluates explicit-w hydrodynamic current, nutrient, and turbidity fields deterministically', () => {
      // 1. Current field
      const c1 = CurrentField.sample(1.0, 2.0, 0.0);
      const c2 = CurrentField.sample(1.0, 2.0, 50.0);
      expect(c1.magnitude).toBeGreaterThan(0.0);
      expect(c2.magnitude).toBeGreaterThan(0.0);
      expect(c1.magnitude).not.toBe(c2.magnitude); // Modulated by w

      // 2. Nutrient field
      const n1 = NutrientField.sample(0.0, -2.0, 10.0, -7.0);
      const n2 = NutrientField.sample(0.0, -2.0, 10.0, -5.5);
      expect(n1).toBeGreaterThan(0.0);
      expect(n1).toBeLessThanOrEqual(1.0);
      // Deeper benthic trench is more nutrient-rich
      expect(n1).toBeGreaterThan(n2);

      // 3. Turbidity field
      const t1 = TurbidityField.sample(8.5, 2.0, 20.0, 0.3, 1.2);
      expect(t1).toBeGreaterThan(0.0);
      expect(t1).toBeLessThanOrEqual(1.0);
    });
  });

  // =========================================================================
  // Gate I: Actual Environmental Causality (Sections 21, 31)
  // =========================================================================
  describe('Gate I — Environmental Causality Demonstration', () => {
    it('demonstrates that changing the environmental substrate directly alters generated biological placement', () => {
      // Test coral population requiring exposed_rock substrate
      const coralPop = new FeaturePopulation({
        id: 'CAUSAL_TEST_CORAL',
        name: 'Causal Test Coral',
        domain: 'colony',
        kind: 'coral_colony',
        archetypes: ['branching'],
        count: 5,
        spatialBounds: { minX: -5.0, maxX: 5.0, minZ: -3.0, maxZ: 3.0 },
        sizeDistribution: {
          minScale: { x: 1, y: 1, z: 1 },
          maxScale: { x: 1.5, y: 1.5, z: 1.5 },
        },
        seed: 12345,
        wRange: [0, 50],
        environmentalPreferences: {
          depth: { min: -7.5, max: -5.5 },
          substrateAffinity: { exposed_rock: 1.0, sand: 0.0 }, // ZERO affinity for sand
        },
      });

      // Environment 1: Rocky substrate
      const rockySampler = {
        sample: (x: number, z: number, w: number) => ({
          depth: -6.2,
          elevation: -6.2,
          surfaceY: -6.2,
          slope: 0.15,
          normal: { x: 0, y: 1, z: 0 },
          curvature: 0,
          substrate: 'exposed_rock',
          light: 0.8,
          current: 0.5,
          temperature: 20,
          salinity: 35,
          nutrients: 0.6,
          exposure: 0.5,
          flowDelta: { x: 0, y: 0, z: 0 },
        }),
        sampleRegion: () => [],
        suitability: (req: any, cond: any) => ({
          suitable: cond.substrate === 'exposed_rock',
          score: cond.substrate === 'exposed_rock' ? 1.0 : 0.0,
          reasons: {},
        }),
      };

      // Environment 2: Sandy substrate
      const sandySampler = {
        sample: (x: number, z: number, w: number) => ({
          ...rockySampler.sample(x, z, w),
          substrate: 'sand',
        }),
        sampleRegion: () => [],
        suitability: (req: any, cond: any) => ({
          suitable: cond.substrate === 'exposed_rock',
          score: cond.substrate === 'exposed_rock' ? 1.0 : 0.0,
          reasons: {},
        }),
      };

      const rockyInstances = coralPop.generateInstances(rockySampler as any, 0);
      const rockyStats = coralPop.getGenerationStatistics();
      expect(rockyInstances.length).toBe(5);
      expect(rockyStats.candidatesAccepted).toBe(5);
      expect(rockyStats.candidatesRejected).toBe(0);

      const sandyInstances = coralPop.generateInstances(sandySampler as any, 0);
      const sandyStats = coralPop.getGenerationStatistics();

      // CAUSALITY PROOF: Rocky substrate successfully places instances; Sandy substrate rejects all!
      expect(sandyInstances.length).toBe(0);
      expect(sandyStats.candidatesAccepted).toBe(0);
      expect(sandyStats.candidatesRejected).toBeGreaterThanOrEqual(25);
    });
  });

  // =========================================================================
  // Gate J: Accurate Registry Statistics (Section 25, P-004)
  // =========================================================================
  describe('Gate J — Introspection & Accurate Registry Statistics', () => {
    it('computes exact and verified feature counts, domains, zones, and relationships without fabrication', () => {
      const registry = new LandscapeFeatureRegistry(4242);
      const stats = registry.getStatistics();

      expect(stats.totalFeatures).toBe(registry.count());
      expect(stats.totalFeatures).toBeGreaterThan(25);

      // Sum of features by domain must strictly equal totalFeatures
      const domainSum = Object.values(stats.byDomain).reduce((sum, count) => sum + count, 0);
      expect(domainSum).toBe(stats.totalFeatures);

      // Verify domain coverage
      expect(stats.byDomain.geology).toBeGreaterThan(0);
      expect(stats.byDomain.structure).toBeGreaterThan(0);
      expect(stats.byDomain.colony).toBeGreaterThan(0);
      expect(stats.byDomain.vegetation).toBeGreaterThan(0);
      expect(stats.byDomain.phenomenon).toBeGreaterThan(0);

      // Relationships count
      expect(stats.relationships.total).toBe(registry.relationshipGraph.getAll().length);
      expect(stats.relationships.total).toBeGreaterThan(15);
    });
  });

  // =========================================================================
  // Gate K: Visual Slice Validation (Section 26)
  // =========================================================================
  describe('Gate K — Visual & Experiential Slices Validation', () => {
    it('passes reproducible experiential validation across w = 0, 25, 50, 75, 100 slices', () => {
      const report = VisualValidator.evaluateEnvironment(4242);

      expect(report.overallStatus).toBe('PASS');
      expect(report.slices.length).toBe(5);
      expect(report.geologicalEvolutionDetected).toBe(true);
      expect(report.structuresRemainCoherent).toBe(true);
      expect(report.biologicalAssociationsValid).toBe(true);
      expect(report.negativeSpacePreserved).toBe(true);
      expect(report.regionsDistinguishable).toBe(true);
      expect(report.featureDensityAcceptable).toBe(true);
    });
  });
});
