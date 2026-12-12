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
});
