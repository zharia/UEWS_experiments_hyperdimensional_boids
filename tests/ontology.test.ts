/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { describe, it, expect } from 'vitest';
import { AquariumOntology } from '../src/ontology';
import { SPECIES_CONFIGS } from '../src/simulation/species';
import { SpeciesRegistry } from '../src/species/Species';
import { BIOME_DEFINITIONS } from '../src/biome/BiomeField4D';
import { VALID_DOMAINS, VALID_RELATIONSHIP_TYPES } from '../src/landscape/taxonomy';
import { buildCoralColonyCatalog } from '../src/rendering/coralEcosystem';
import { buildSeaweedCatalog } from '../src/rendering/seaweedEcosystem';
import { buildAnemonePhenotypeCatalog } from '../src/rendering/anemoneEcosystem';
import { ALL_GENOME_LINEAGES } from '../src/rendering/plantGenome';

describe('Chronos Aquarium Domain Ontology', () => {
  it('maintains an acyclic, internally consistent taxonomic and ecological graph', () => {
    const report = AquariumOntology.validate();
    expect(report.valid).toBe(true);
    expect(report.danglingParents).toEqual([]);
    expect(report.danglingRelations).toEqual([]);
    expect(report.cycles).toEqual([]);
    expect(report.nodeCount).toBeGreaterThan(45);
    expect(report.relationCount).toBeGreaterThan(25);
  });

  it('resolves all boid species, SpeciesRegistry entries, microfauna, and benthic novelties', () => {
    for (const cfg of SPECIES_CONFIGS) {
      const node = AquariumOntology.resolveNode(cfg.name);
      expect(node, `Missing ontology node for boid ${cfg.name}`).toBeDefined();
      const summary = AquariumOntology.getLineageSummary(node!.id);
      expect(summary?.domain?.id).toBe('domain:eukarya');
      expect(summary?.kingdom?.id).toBe('kingdom:animalia');
      expect(summary?.phylum?.id).toBe('phylum:chordata');
    }

    const registered = SpeciesRegistry.getAll();
    expect(registered.length).toBeGreaterThanOrEqual(11);
    for (const sp of registered) {
      expect(SpeciesRegistry.get(sp.id)).toBeDefined();
      const node = AquariumOntology.resolveNode(sp.id);
      expect(node, `Missing ontology node for SpeciesRegistry ${sp.id}`).toBeDefined();
      expect(node?.speciesRegistryId).toBe(sp.id);
    }

    expect(SpeciesRegistry.get('azure_discus')).toBeDefined();
    expect(SpeciesRegistry.get('shore_crab')).toBeDefined();
    expect(SpeciesRegistry.get('mystery_snail')).toBeDefined();
    expect(SpeciesRegistry.get('ghost_shrimp')).toBeDefined();

    const microAndNovelties = [
      'hermit_crab',
      'shore_crab',
      'nerite_snail',
      'mystery_snail',
      'ghost_shrimp',
      'hydromedusa',
      'moon_jelly',
      'sea_nettle',
      'crown_jelly',
      'garden_eel',
      'firefly_ostracod',
      'rift_tube_worm',
      'comb_jelly',
      'biofilm_periphyton',
    ];
    for (const key of microAndNovelties) {
      const node = AquariumOntology.resolveNode(key);
      expect(node, `Missing ontology node for ${key}`).toBeDefined();
      expect(AquariumOntology.getAncestors(node!.id).length).toBeGreaterThanOrEqual(2);
    }
  });

  it('resolves all 8 non-boid marine orders, corals, seaweeds, anemones, and plant genome lineages', () => {
    const orders = [
      'Order Nudibranchia',
      'Order Valvatida',
      'Order Ophiurida',
      'Order Cardiida',
      'Order Syngnathiformes',
      'Order Sepiida',
      'Order Comatulida',
      'Order Salpida',
    ];
    for (const orderName of orders) {
      const summary = AquariumOntology.getLineageSummary(orderName);
      expect(summary, `Missing order summary for ${orderName}`).toBeDefined();
      expect(summary?.kingdom?.id).toBe('kingdom:animalia');
    }

    for (const coral of buildCoralColonyCatalog()) {
      expect(
        AquariumOntology.resolveNode(coral.scientificName),
        `Coral species not in ontology: ${coral.scientificName}`
      ).toBeDefined();
      expect(
        AquariumOntology.resolveNode(coral.growthForm),
        `Coral growthForm not in ontology: ${coral.growthForm}`
      ).toBeDefined();
    }

    for (const kelp of buildSeaweedCatalog()) {
      expect(
        AquariumOntology.resolveNode(kelp.scientificName),
        `Seaweed species not in ontology: ${kelp.scientificName}`
      ).toBeDefined();
      expect(
        AquariumOntology.resolveNode(kelp.growthForm),
        `Seaweed growthForm not in ontology: ${kelp.growthForm}`
      ).toBeDefined();
    }

    for (const anemone of buildAnemonePhenotypeCatalog()) {
      expect(
        AquariumOntology.resolveNode(anemone.scientificName),
        `Anemone species not in ontology: ${anemone.scientificName}`
      ).toBeDefined();
      expect(
        AquariumOntology.resolveNode(anemone.morphology),
        `Anemone morphology not in ontology: ${anemone.morphology}`
      ).toBeDefined();
    }

    for (const lineage of ALL_GENOME_LINEAGES) {
      const node = AquariumOntology.resolveNode(lineage);
      expect(node, `Plant genome lineage missing: ${lineage}`).toBeDefined();
      expect(AquariumOntology.getLineageSummary(node!.id)?.kingdom?.id).toBe('kingdom:xenobiota');
    }
  });

  it('aligns 4D biomes, trophic guilds, ecological relations, and landscape domains', () => {
    for (const biome of BIOME_DEFINITIONS) {
      const biomeNode = AquariumOntology.getNode(`biome:${biome.id}`);
      expect(biomeNode).toBeDefined();
      expect(biomeNode?.preferredW).toBe(biome.wCenter);
      const nativeTaxa = AquariumOntology.getTaxaByBiome(biome.id);
      expect(nativeTaxa.length).toBeGreaterThan(5);
    }

    // Ecological relations & trophic webs
    const neriteOut = AquariumOntology.getOutgoingRelations('nerite_snail', 'grazes-on');
    expect(neriteOut.some((r) => r.targetId === 'species:biofilm_periphyton')).toBe(true);

    const cleanerOut = AquariumOntology.getOutgoingRelations('ghost_shrimp', 'cleans');
    expect(cleanerOut.map((r) => r.targetId)).toContain('species:titan_discus');

    const coralSymbiosis = AquariumOntology.getOutgoingRelations('order:scleractinia', 'hosts-symbiont');
    expect(coralSymbiosis.some((r) => r.targetId === 'kingdom:cyanobacteria')).toBe(true);

    const tubeWormChemo = AquariumOntology.getOutgoingRelations('phylum:annelida', 'chemosynthesizes-from');
    expect(tubeWormChemo.length).toBe(1);

    const reefTaxa = AquariumOntology.getTaxaByLandscapeDomain('colony');
    expect(reefTaxa.some((n) => n.id === 'order:scleractinia')).toBe(true);

    const producers = AquariumOntology.getTaxaByTrophicGuild('primary_producer');
    expect(producers.some((n) => n.id === 'phylum:tracheophyta')).toBe(true);

    // Every landscapeDomain declared on any node is a valid FeatureDomain
    for (const node of AquariumOntology.getAllNodes()) {
      for (const dom of node.landscapeDomains) {
        expect(VALID_DOMAINS.has(dom)).toBe(true);
      }
    }

    // Ecological relations extend landscape taxonomy consistently
    expect(VALID_RELATIONSHIP_TYPES.has('hosts-symbiont')).toBe(true);
    expect(VALID_RELATIONSHIP_TYPES.has('grazes-on')).toBe(true);
    expect(VALID_RELATIONSHIP_TYPES.has('inhabits-biome')).toBe(true);
  });

  it('exposes scientific names with safe fallback', () => {
    expect(AquariumOntology.getScientificName('Titan Discus')).toBe(
      'Symphysodon aequifasciatus gigantea'
    );
    expect(AquariumOntology.getScientificName('Order Cardiida')).toBe('Cardiida');
    expect(AquariumOntology.getScientificName('unknown_specimen_xyz')).toBe('Aquatica spec.');
  });
});
