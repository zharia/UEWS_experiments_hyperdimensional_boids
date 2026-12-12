import { describe, expect, it } from 'vitest';
import { AquariumOntology } from '../src/ontology/AquariumOntology';
import {
  buildOntologyNodeDetail,
  buildOntologyRelationshipDetails,
} from '../src/lib/ontologyExplorer';

describe('website ontology explorer read models', () => {
  it('builds a node detail from canonical taxonomy and functional fields', () => {
    const detail = buildOntologyNodeDetail('neon_tetra');
    expect(detail).toBeDefined();
    expect(detail?.node.id).toBe('species:neon_tetra');
    expect(detail?.node.commonName).toBe('Neon Tetra');
    expect(detail?.lineage.at(-1)?.id).toBe('order:characiformes');
    expect(detail?.node.trophicGuild).toBe('meso_omnivore');
    expect(detail?.node.locomotion).toBe('subcarangiform');
    expect(detail?.node.habitats).toContain('OPEN_WATER');
  });

  it('preserves directed relationship endpoints and types', () => {
    const details = buildOntologyNodeDetail('nerite_snail');
    const grazing = details?.outgoing.find((relation) => relation.type === 'grazes-on');
    expect(grazing?.sourceId).toBe('species:nerite_snail');
    expect(grazing?.targetId).toBe('species:biofilm_periphyton');

    const views = buildOntologyRelationshipDetails('nerite_snail');
    expect(views).toContainEqual(expect.objectContaining({
      id: 'species:nerite_snail|grazes-on|species:biofilm_periphyton',
      source: expect.objectContaining({ id: 'species:nerite_snail' }),
      target: expect.objectContaining({ id: 'species:biofilm_periphyton' }),
      relation: expect.objectContaining({ type: 'grazes-on' }),
    }));
  });

  it('returns only edges incident to the selected node', () => {
    const views = buildOntologyRelationshipDetails('ghost_shrimp');
    expect(views.length).toBeGreaterThan(0);
    expect(views.every(({ source, target }) =>
      source.id === 'species:ghost_shrimp' || target.id === 'species:ghost_shrimp'
    )).toBe(true);
  });

  it('does not fabricate a detail or relationship for an unknown identifier', () => {
    expect(buildOntologyNodeDetail('unknown-organism')).toBeUndefined();
    expect(buildOntologyRelationshipDetails('unknown-organism')).toEqual([]);
  });

  it('exposes one rooted hierarchy with unique canonical entity identifiers', () => {
    const nodes = AquariumOntology.getAllNodes();
    expect(nodes).toHaveLength(72);
    expect(new Set(nodes.map((node) => node.id)).size).toBe(nodes.length);
    expect(nodes.filter((node) => node.parentId === null)).toHaveLength(1);
  });

  it('preserves all directed relationship endpoints and unique specimen routes', () => {
    const nodes = AquariumOntology.getAllNodes();
    const ids = new Set(nodes.map((node) => node.id));
    const relations = AquariumOntology.getAllRelations();
    const species = nodes.filter((node) => node.rank === 'species');
    const specimenIds = species.map((node) => node.speciesRegistryId ?? node.id.slice('species:'.length));
    expect(relations).toHaveLength(44);
    expect(relations.every((edge) => ids.has(edge.sourceId) && ids.has(edge.targetId))).toBe(true);
    expect(species).toHaveLength(18);
    expect(specimenIds.every((id) => /^[a-z0-9_-]+$/.test(id))).toBe(true);
    expect(new Set(specimenIds).size).toBe(species.length);
  });

});
