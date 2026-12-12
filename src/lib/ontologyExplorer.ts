/**
 * Website-facing read models for the AquariumOntology.
 *
 * These types adapt the canonical ontology for publication UI. They do not
 * define or extend the simulation's biological or ecological vocabulary.
 */
import {
  AquariumOntology,
  type OntologyNode,
  type OntologyRelation,
} from '../ontology/AquariumOntology';
import type { BiomeId } from '../biome/BiomeField4D';
import type { FeatureDomain } from '../landscape/taxonomy';
import type {
  HabitatZone,
  LocomotionRegime,
  TrophicGuild,
} from '../ontology/AquariumOntology';

/** Search/filter contract for the W002.2 organism catalogue. */
export interface OrganismCatalogueFilters {
  query: string;
  trophicGuild?: TrophicGuild;
  locomotion?: LocomotionRegime;
  habitat?: HabitatZone;
  biome?: BiomeId;
  landscapeDomain?: FeatureDomain;
}

/** A catalogue result contains canonical nodes, never copied taxonomy records. */
export interface OrganismCatalogueResult {
  items: readonly OntologyNode[];
  totalCount: number;
  matchedCount: number;
  filters: Readonly<OrganismCatalogueFilters>;
}

/**
 * Detail view for one canonical node. The lineage is ordered root-to-parent;
 * incoming and outgoing edges retain the direction and type in the source.
 */
export interface OntologyNodeDetail {
  node: OntologyNode;
  lineage: readonly OntologyNode[];
  incoming: readonly OntologyRelation[];
  outgoing: readonly OntologyRelation[];
}

/** Relationship view with resolved endpoints for graph and equivalent list UI. */
export interface OntologyRelationshipDetail {
  id: string;
  source: OntologyNode;
  target: OntologyNode;
  relation: OntologyRelation;
}

export function buildOntologyNodeDetail(key: string): OntologyNodeDetail | undefined {
  const node = AquariumOntology.resolveNode(key);
  if (!node) return undefined;
  return {
    node,
    lineage: AquariumOntology.getAncestors(node.id),
    incoming: AquariumOntology.getIncomingRelations(node.id),
    outgoing: AquariumOntology.getOutgoingRelations(node.id),
  };
}

export function buildOntologyRelationshipDetails(
  key?: string
): OntologyRelationshipDetail[] {
  const selected = key ? AquariumOntology.resolveNode(key) : undefined;
  if (key && !selected) return [];

  const relations = AquariumOntology.getAllRelations().filter((relation) =>
    !selected || relation.sourceId === selected.id || relation.targetId === selected.id
  );

  return relations.map((relation) => {
    const source = AquariumOntology.getNode(relation.sourceId);
    const target = AquariumOntology.getNode(relation.targetId);
    if (!source || !target) {
      throw new Error(
        `Ontology relationship has unresolved endpoint: ${relation.sourceId} -[${relation.type}]-> ${relation.targetId}`
      );
    }
    return {
      id: `${relation.sourceId}|${relation.type}|${relation.targetId}`,
      source,
      target,
      relation,
    };
  });
}
