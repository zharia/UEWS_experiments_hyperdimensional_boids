/**
 * Task 001 (v0.0.3) — Feature Registry v2: Rich Procedural Environment Architecture
 * GeologyGenerator: Generates large-scale geological macro-formations, shelves,
 * ridges, trenches, escarpments, channels, and sediment fans.
 */

import { SeededRandom } from '../../core/random/SeededRandom';
import { GeologicalFormation4DFeature, ILandscapeFeature, SemanticEnvironmentFeature } from '../LandscapeFeature';
import { FeatureGenerator, GenerationContext } from './FeatureGenerator';

export class GeologyGenerator implements FeatureGenerator<ILandscapeFeature> {
  public readonly id = 'GENERATOR_GEOLOGY';
  public readonly name = 'Geological & Geomorphological Macro Generator';

  public generate(context: GenerationContext): ILandscapeFeature[] {
    const random = new SeededRandom(context.seed + 100);
    const features: ILandscapeFeature[] = [];

    // =========================================================================
    // 1. CANONICAL MACRO-FORMATIONS (Preserved for Task 007 / 007A / 007B compatibility)
    // =========================================================================

    // Formation 1: West shelf migratory dune
    features.push(
      new GeologicalFormation4DFeature({
        id: 'FORMATION_WEST_SHELF',
        name: 'West Shelf Migratory Dune',
        position4D: { x: -6.5, y: -6.4, z: -1.5, w: 10.0 },
        scale4D: { x: 5.5, y: 0.38, z: 3.8, w: 14.0 },
        radiusX: 5.5,
        peakHeight: 0.38,
        radiusZ: 3.8,
        radiusW: 14.0,
        wRange: [-4.0, 24.0],
        topologyRelations: [
          { targetId: 'TERRAIN', relation: 'adjacent_to' },
          { targetId: 'ROCK_001', relation: 'supports' },
        ],
        relationships: [
          { sourceId: 'FORMATION_WEST_SHELF', targetId: 'TERRAIN', type: 'supported-by' },
        ],
        parentId: 'ZONE_WEST_SHELF',
      })
    );

    // Formation 2: East sand bank swell
    features.push(
      new GeologicalFormation4DFeature({
        id: 'FORMATION_EAST_BANK',
        name: 'East Sand Bank Swell',
        position4D: { x: 6.8, y: -6.35, z: 0.8, w: 35.0 },
        scale4D: { x: 6.0, y: 0.42, z: 4.2, w: 16.0 },
        radiusX: 6.0,
        peakHeight: 0.42,
        radiusZ: 4.2,
        radiusW: 16.0,
        wRange: [19.0, 51.0],
        topologyRelations: [
          { targetId: 'TERRAIN', relation: 'adjacent_to' },
          { targetId: 'PLATEAU_001', relation: 'adjacent_to' },
        ],
        relationships: [
          { sourceId: 'FORMATION_EAST_BANK', targetId: 'TERRAIN', type: 'supported-by' },
        ],
        parentId: 'ZONE_EAST_PLATEAU',
      })
    );

    // Formation 3: Central Trench depression
    features.push(
      new GeologicalFormation4DFeature({
        id: 'FORMATION_CENTRAL_TRENCH',
        name: 'Central Trench Depression',
        position4D: { x: 0.5, y: -6.85, z: -2.2, w: 60.0 },
        scale4D: { x: 4.8, y: -0.35, z: 3.2, w: 18.0 },
        radiusX: 4.8,
        peakHeight: -0.35,
        radiusZ: 3.2,
        radiusW: 18.0,
        wRange: [42.0, 78.0],
        topologyRelations: [
          { targetId: 'TERRAIN', relation: 'adjacent_to' },
          { targetId: 'FORMATION_SEABED_PLATEAU', relation: 'adjacent_to' },
        ],
        relationships: [
          { sourceId: 'FORMATION_CENTRAL_TRENCH', targetId: 'TERRAIN', type: 'supported-by' },
        ],
        parentId: 'ZONE_TRENCH_DEPTHS',
      })
    );

    // Formation 4: Seabed elevated plateau
    features.push(
      new GeologicalFormation4DFeature({
        id: 'FORMATION_SEABED_PLATEAU',
        name: 'Seabed Elevated Plateau',
        position4D: { x: -2.0, y: -6.35, z: 2.4, w: 85.0 },
        scale4D: { x: 5.2, y: 0.36, z: 3.6, w: 15.0 },
        radiusX: 5.2,
        peakHeight: 0.36,
        radiusZ: 3.6,
        radiusW: 15.0,
        wRange: [70.0, 100.0],
        topologyRelations: [
          { targetId: 'TERRAIN', relation: 'adjacent_to' },
          { targetId: 'FORMATION_CENTRAL_TRENCH', relation: 'adjacent_to' },
        ],
        relationships: [
          { sourceId: 'FORMATION_SEABED_PLATEAU', targetId: 'TERRAIN', type: 'supported-by' },
        ],
        parentId: 'ZONE_EAST_PLATEAU',
      })
    );

    // =========================================================================
    // 2. GEOMORPHOLOGICAL MESOSTRUCTURES (Section 30 Requirements)
    // =========================================================================

    // Western Escarpment shelf edge
    features.push(
      new SemanticEnvironmentFeature({
        id: 'ESCARPMENT_WEST_01',
        name: 'Western Bathymetric Escarpment',
        domain: 'geomorphology',
        kind: 'escarpment',
        position4D: { x: -4.8, y: -6.5, z: -0.5, w: 20.0 },
        scale4D: { x: 3.2, y: 0.8, z: 1.2, w: 25.0 },
        wRange: [-50, 100],
        baseEmbedding: 0.15,
        morphology: {
          archetype: 'angular',
          elongation: 2.4,
          roughness: 0.82,
          flattening: 0.6,
        },
        relationships: [
          { sourceId: 'ESCARPMENT_WEST_01', targetId: 'FORMATION_WEST_SHELF', type: 'adjacent_to' },
        ],
        parentId: 'ZONE_WEST_SHELF',
      })
    );

    // Channel: Substrate scour channel
    features.push(
      new SemanticEnvironmentFeature({
        id: 'CHANNEL_SOUTH_01',
        name: 'Southern Benthic Scour Channel',
        domain: 'geomorphology',
        kind: 'channel',
        position4D: { x: -1.2, y: -6.8, z: -3.5, w: 40.0 },
        scale4D: { x: 4.5, y: 0.3, z: 1.6, w: 30.0 },
        wRange: [-100, 100],
        baseEmbedding: 0.05,
        morphology: {
          archetype: 'rubble',
          elongation: 3.0,
          roughness: 0.35,
          flattening: 0.3,
        },
        relationships: [
          { sourceId: 'CHANNEL_SOUTH_01', targetId: 'FORMATION_CENTRAL_TRENCH', type: 'connects-to' },
        ],
        parentId: 'ZONE_TRENCH_DEPTHS',
      })
    );

    // Sediment Fan Deposit
    features.push(
      new SemanticEnvironmentFeature({
        id: 'DEPOSIT_SAND_FAN_01',
        name: 'Eastern Deltaic Sand Fan',
        domain: 'substrate',
        kind: 'sand',
        position4D: { x: 3.8, y: -6.7, z: 2.2, w: 50.0 },
        scale4D: { x: 4.0, y: 0.2, z: 3.5, w: 25.0 },
        wRange: [-100, 100],
        baseEmbedding: 0.02,
        morphology: {
          archetype: 'plate',
          elongation: 1.2,
          roughness: 0.15,
          flattening: 0.1,
        },
        relationships: [
          { sourceId: 'DEPOSIT_SAND_FAN_01', targetId: 'FORMATION_EAST_BANK', type: 'derived-from' },
        ],
        parentId: 'ZONE_EAST_PLATEAU',
      })
    );

    // Silt Hollow Deposit
    features.push(
      new SemanticEnvironmentFeature({
        id: 'DEPOSIT_SILT_HOLLOW_01',
        name: 'Trench Silt Sediment Deposit',
        domain: 'substrate',
        kind: 'silt',
        position4D: { x: 0.8, y: -7.1, z: -2.8, w: 60.0 },
        scale4D: { x: 3.0, y: 0.15, z: 2.2, w: 30.0 },
        wRange: [-100, 100],
        baseEmbedding: 0.01,
        morphology: {
          archetype: 'rounded',
          elongation: 1.4,
          roughness: 0.05,
          flattening: 0.05,
        },
        relationships: [
          { sourceId: 'DEPOSIT_SILT_HOLLOW_01', targetId: 'FORMATION_CENTRAL_TRENCH', type: 'inside' },
        ],
        parentId: 'ZONE_TRENCH_DEPTHS',
      })
    );

    // =========================================================================
    // 3. DISTINCTIVE 4D GEOLOGICAL STRUCTURES (Volcano, Basalt, Brine, Crystal)
    // =========================================================================

    // Submarine Volcanic Caldera & Sulfide Cone
    features.push(
      new SemanticEnvironmentFeature({
        id: 'VOLCANO_CALDERA_01',
        name: 'Twilight Volcanic Caldera Cone',
        domain: 'structure',
        kind: 'pinnacle',
        position4D: { x: 4.75, y: -6.1, z: -2.75, w: 46.0 },
        scale4D: { x: 2.25, y: 3.15, z: 2.15, w: 38.0 },
        wRange: [-40, 110],
        baseEmbedding: 0.35,
        morphology: {
          archetype: 'pinnacle',
          elongation: 1.05,
          roughness: 0.85,
          surfaceComplexity: 0.9,
        },
        spatialInfluence: {
          radius: 2.8,
          decay: 'gaussian',
          affectsBoids: true,
        },
        relationships: [
          { sourceId: 'VOLCANO_CALDERA_01', targetId: 'FORMATION_CENTRAL_TRENCH', type: 'adjacent_to' },
        ],
        parentId: 'ZONE_TRENCH_DEPTHS',
      })
    );

    // Stepped Basalt Organ-Pipe Columns (West shelf terraced steps)
    features.push(
      new SemanticEnvironmentFeature({
        id: 'BASALT_COLUMNS_WEST_01',
        name: 'Western Stepped Basalt Columns',
        domain: 'structure',
        kind: 'pillar',
        position4D: { x: -11.3, y: -5.9, z: -3.3, w: 25.0 },
        scale4D: { x: 1.7, y: 2.2, z: 1.5, w: 45.0 },
        wRange: [-50, 110],
        baseEmbedding: 0.3,
        morphology: {
          archetype: 'pillar',
          elongation: 1.15,
          roughness: 0.4,
          surfaceComplexity: 0.75,
        },
        spatialInfluence: {
          radius: 2.2,
          decay: 'gaussian',
          affectsBoids: true,
        },
        relationships: [
          { sourceId: 'BASALT_COLUMNS_WEST_01', targetId: 'FORMATION_WEST_SHELF', type: 'supported-by' },
        ],
        parentId: 'ZONE_WEST_SHELF',
      })
    );

    // Hypersaline Trench Brine Pool
    features.push(
      new SemanticEnvironmentFeature({
        id: 'BRINE_POOL_TRENCH_01',
        name: 'Central Trench Hypersaline Brine Pool',
        domain: 'geomorphology',
        kind: 'basin',
        position4D: { x: 0.6, y: -6.85, z: -4.1, w: 58.0 },
        scale4D: { x: 1.6, y: 0.25, z: 1.1, w: 30.0 },
        wRange: [-30, 110],
        baseEmbedding: 0.05,
        morphology: {
          archetype: 'plate',
          elongation: 1.45,
          roughness: 0.1,
          flattening: 0.1,
        },
        relationships: [
          { sourceId: 'BRINE_POOL_TRENCH_01', targetId: 'FORMATION_CENTRAL_TRENCH', type: 'inside' },
        ],
        parentId: 'ZONE_TRENCH_DEPTHS',
      })
    );

    // Abyssal Quartz & Amethyst Geode Rift
    features.push(
      new SemanticEnvironmentFeature({
        id: 'CRYSTAL_RIFT_EAST_01',
        name: 'Eastern Abyssal Quartz Geode Rift',
        domain: 'structure',
        kind: 'outcrop',
        position4D: { x: 10.6, y: -5.9, z: -3.6, w: 76.0 },
        scale4D: { x: 1.5, y: 2.1, z: 1.4, w: 35.0 },
        wRange: [-20, 120],
        baseEmbedding: 0.3,
        morphology: {
          archetype: 'outcrop',
          elongation: 1.1,
          roughness: 0.35,
          surfaceComplexity: 0.92,
        },
        spatialInfluence: {
          radius: 2.0,
          decay: 'gaussian',
          affectsBoids: true,
        },
        relationships: [
          { sourceId: 'CRYSTAL_RIFT_EAST_01', targetId: 'FORMATION_EAST_BANK', type: 'supported-by' },
        ],
        parentId: 'ZONE_EAST_PLATEAU',
      })
    );

    // =========================================================================
    // 4. EVOLVING REGIONAL GEOLOGICAL FEATURES (Emerge & Recede across Tau)
    // =========================================================================

    // Sunlit Travertine Rimstone Terraces (Shallows peak w = 4)
    features.push(
      new SemanticEnvironmentFeature({
        id: 'TRAVERTINE_TERRACE_01',
        name: 'Sunlit Travertine Rimstone Pools',
        domain: 'geomorphology',
        kind: 'shelf',
        position4D: { x: -6.5, y: -6.4, z: 4.5, w: 4.0 },
        scale4D: { x: 1.8, y: 0.95, z: 1.5, w: 26.0 },
        wRange: [-22, 30],
        baseEmbedding: 0.2,
        morphology: {
          archetype: 'plate',
          elongation: 1.25,
          roughness: 0.45,
          flattening: 0.7,
        },
        relationships: [
          { sourceId: 'TRAVERTINE_TERRACE_01', targetId: 'FORMATION_WEST_SHELF', type: 'supported-by' },
        ],
        parentId: 'ZONE_WEST_SHELF',
      })
    );

    // Wave-Carved Sedimentary Sea Stack (Shallows/Reef Crest peak w = 16)
    features.push(
      new SemanticEnvironmentFeature({
        id: 'SEA_STACK_PINNACLE_01',
        name: 'Western Wave-Cut Sea Stack',
        domain: 'structure',
        kind: 'pinnacle',
        position4D: { x: -9.6, y: -6.2, z: 1.2, w: 16.0 },
        scale4D: { x: 1.35, y: 2.45, z: 1.25, w: 26.0 },
        wRange: [-10, 42],
        baseEmbedding: 0.3,
        morphology: {
          archetype: 'pinnacle',
          elongation: 1.1,
          roughness: 0.78,
          surfaceComplexity: 0.82,
        },
        spatialInfluence: {
          radius: 1.8,
          decay: 'gaussian',
          affectsBoids: true,
        },
        relationships: [
          { sourceId: 'SEA_STACK_PINNACLE_01', targetId: 'FORMATION_WEST_SHELF', type: 'supported-by' },
        ],
        parentId: 'ZONE_WEST_SHELF',
      })
    );

    // Eroded Karst Limestone Hoodoo (Reef Crest peak w = 32)
    features.push(
      new SemanticEnvironmentFeature({
        id: 'KARST_HOODOO_01',
        name: 'Western Eroded Karst Hoodoo',
        domain: 'structure',
        kind: 'pillar',
        position4D: { x: -9.9, y: -6.3, z: 4.5, w: 32.0 },
        scale4D: { x: 1.4, y: 2.15, z: 1.3, w: 26.0 },
        wRange: [6, 58],
        baseEmbedding: 0.28,
        morphology: {
          archetype: 'pillar',
          elongation: 1.1,
          roughness: 0.68,
          surfaceComplexity: 0.78,
        },
        spatialInfluence: {
          radius: 1.7,
          decay: 'gaussian',
          affectsBoids: true,
        },
        relationships: [
          { sourceId: 'KARST_HOODOO_01', targetId: 'FORMATION_WEST_SHELF', type: 'supported-by' },
        ],
        parentId: 'ZONE_WEST_SHELF',
      })
    );

    // Banded Obsidian & Sulfide Blade Cluster (Twilight peak w = 54)
    features.push(
      new SemanticEnvironmentFeature({
        id: 'OBSIDIAN_FISSURE_01',
        name: 'Twilight Obsidian Blade Fissure',
        domain: 'structure',
        kind: 'outcrop',
        position4D: { x: 7.2, y: -6.3, z: 1.5, w: 54.0 },
        scale4D: { x: 1.45, y: 2.2, z: 1.3, w: 26.0 },
        wRange: [28, 80],
        baseEmbedding: 0.25,
        morphology: {
          archetype: 'shard',
          elongation: 1.15,
          roughness: 0.22,
          surfaceComplexity: 0.88,
        },
        spatialInfluence: {
          radius: 1.9,
          decay: 'gaussian',
          affectsBoids: true,
        },
        relationships: [
          { sourceId: 'OBSIDIAN_FISSURE_01', targetId: 'FORMATION_EAST_BANK', type: 'supported-by' },
        ],
        parentId: 'ZONE_EAST_PLATEAU',
      })
    );

    // Abyssal Methane Hydrate & Salt Spire (Abyss peak w = 82)
    features.push(
      new SemanticEnvironmentFeature({
        id: 'METHANE_HYDRATE_SPIRE_01',
        name: 'Abyssal Methane Clathrate Spires',
        domain: 'structure',
        kind: 'pinnacle',
        position4D: { x: 4.4, y: -6.4, z: 0.6, w: 82.0 },
        scale4D: { x: 1.4, y: 2.05, z: 1.3, w: 26.0 },
        wRange: [56, 100],
        baseEmbedding: 0.24,
        morphology: {
          archetype: 'pinnacle',
          elongation: 1.1,
          roughness: 0.45,
          surfaceComplexity: 0.84,
        },
        spatialInfluence: {
          radius: 1.75,
          decay: 'gaussian',
          affectsBoids: true,
        },
        relationships: [
          { sourceId: 'METHANE_HYDRATE_SPIRE_01', targetId: 'FORMATION_EAST_BANK', type: 'supported-by' },
        ],
        parentId: 'ZONE_EAST_PLATEAU',
      })
    );

    // =========================================================================
    // 5. SUNKEN AQUARIUM DECORATIVE MONUMENTS (Slowly Arise & Fall Away)
    // =========================================================================

    // Sunken Classical Greek Temple Colonnade Ruins (Peak w = 18)
    features.push(
      new SemanticEnvironmentFeature({
        id: 'MONUMENT_TEMPLE_RUINS_01',
        name: 'Sunken Classical Colonnade Ruins',
        domain: 'structure',
        kind: 'monument',
        position4D: { x: 1.85, y: -6.5, z: 4.55, w: 18.0 },
        scale4D: { x: 2.1, y: 2.05, z: 1.25, w: 24.0 },
        wRange: [-6, 42],
        baseEmbedding: 0.25,
        morphology: {
          archetype: 'arch',
          elongation: 1.65,
          roughness: 0.58,
          surfaceComplexity: 0.86,
        },
        spatialInfluence: {
          radius: 2.1,
          decay: 'gaussian',
          shelterCapacity: 5,
          affectsBoids: true,
        },
        relationships: [
          { sourceId: 'MONUMENT_TEMPLE_RUINS_01', targetId: 'STRUCTURE_001', type: 'near' },
        ],
        parentId: 'ZONE_CENTRAL_REEF',
      })
    );

    // Sunken Stone Moai Guardian Statue (Peak w = 40)
    features.push(
      new SemanticEnvironmentFeature({
        id: 'MONUMENT_MOAI_STATUE_01',
        name: 'Sunken Basalt Moai Monolith',
        domain: 'structure',
        kind: 'monument',
        position4D: { x: -0.65, y: -6.5, z: 4.1, w: 40.0 },
        scale4D: { x: 1.35, y: 2.35, z: 1.3, w: 24.0 },
        wRange: [16, 64],
        baseEmbedding: 0.26,
        morphology: {
          archetype: 'pillar',
          elongation: 1.05,
          roughness: 0.72,
          surfaceComplexity: 0.88,
        },
        spatialInfluence: {
          radius: 1.65,
          decay: 'gaussian',
          affectsBoids: true,
        },
        relationships: [
          { sourceId: 'MONUMENT_MOAI_STATUE_01', targetId: 'STRUCTURE_001', type: 'near' },
        ],
        parentId: 'ZONE_CENTRAL_REEF',
      })
    );

    // Sunken Galleon Shipwreck Prow & Anchor (Peak w = 62)
    features.push(
      new SemanticEnvironmentFeature({
        id: 'MONUMENT_SHIPWRECK_01',
        name: 'Sunken Galleon Bow & Anchor',
        domain: 'structure',
        kind: 'monument',
        position4D: { x: 6.4, y: -6.5, z: 4.4, w: 62.0 },
        scale4D: { x: 2.2, y: 1.95, z: 1.35, w: 24.0 },
        wRange: [38, 86],
        baseEmbedding: 0.28,
        morphology: {
          archetype: 'overhang',
          elongation: 1.75,
          roughness: 0.76,
          surfaceComplexity: 0.9,
        },
        spatialInfluence: {
          radius: 2.1,
          decay: 'gaussian',
          shelterCapacity: 6,
          affectsBoids: true,
        },
        relationships: [
          { sourceId: 'MONUMENT_SHIPWRECK_01', targetId: 'FORMATION_EAST_BANK', type: 'supported-by' },
        ],
        parentId: 'ZONE_EAST_PLATEAU',
      })
    );

    // Sunken Stone Pagoda Lantern Shrine (Peak w = 86)
    features.push(
      new SemanticEnvironmentFeature({
        id: 'MONUMENT_PAGODA_SHRINE_01',
        name: 'Sunken Stone Pagoda Lantern',
        domain: 'structure',
        kind: 'monument',
        position4D: { x: 11.6, y: -6.4, z: 4.2, w: 86.0 },
        scale4D: { x: 1.3, y: 2.4, z: 1.3, w: 24.0 },
        wRange: [62, 100],
        baseEmbedding: 0.26,
        morphology: {
          archetype: 'pinnacle',
          elongation: 1.0,
          roughness: 0.68,
          surfaceComplexity: 0.9,
        },
        spatialInfluence: {
          radius: 1.65,
          decay: 'gaussian',
          affectsBoids: true,
        },
        relationships: [
          { sourceId: 'MONUMENT_PAGODA_SHRINE_01', targetId: 'FORMATION_EAST_BANK', type: 'supported-by' },
        ],
        parentId: 'ZONE_EAST_PLATEAU',
      })
    );

    return features;
  }
}
