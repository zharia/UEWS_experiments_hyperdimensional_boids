# Website ontology explorer contract

**Status:** W002.1 design and read-model implementation. The canonical source remains `src/ontology/AquariumOntology.ts`; this document and `src/lib/ontologyExplorer.ts` define presentation contracts only. No simulation ontology fields, nodes, relations or classifications are added here.

## Source audit

The existing `AquariumOntologyService` exposes:
- `getAllNodes()`, `getNode(id)` and `resolveNode(key)` for canonical node retrieval and alias resolution.
- `getChildren(id)`, `getAncestors(id)` and `getLineageSummary(key)` for hierarchical navigation.
- `getAllRelations()`, `getIncomingRelations(id, type?)` and `getOutgoingRelations(id, type?)` for directed ecological edges.
- `getTaxaByBiome`, `getTaxaByTrophicGuild` and `getTaxaByLandscapeDomain` for source-defined dimensions.
- `validate()` for dangling parent/edge references and cycles in the taxonomic backbone.

Each node already supplies a stable `id`, `rank`, `parentId`, common/scientific names, trophic guild, locomotion regime, native biomes, habitat zones, landscape domains, optional preferred `w`, aliases, colour, description and optional species-registry identifier. Each relation supplies `sourceId`, `targetId`, a controlled relation `type`, and optional `weight` and `note`.

The current `src/pages/taxonomy.astro` renders all nodes grouped by rank and lists functional dimensions and relation-type counts. It does not yet provide search, composable filters, per-organism detail inspection, or edge-level inspection. The running application also has organism dossiers and an ontology inspector; the website must consume the canonical service rather than duplicate their data.

## W002.2 catalogue contract

- **Catalogue scope:** entries with rank `species` and `lineage`. Taxonomic ancestors, morphology descriptors, biome nodes and the abiotic root/domain are context, not organism cards. The catalogue may identify synthetic/procedural entries as such using their existing rank and description; it must not relabel them as accepted real-world taxa.
- **Search fields:** stable `id`, `commonName`, `scientificName`, and `aliases`; matching is case-insensitive and whitespace-normalised. Search must not invent synonyms.
- **Composable filters:** `trophicGuild`, `locomotion`, `habitats`, `nativeBiomes`, and `landscapeDomains`, all sourced directly from node fields. Multiple selected filters combine with AND; multiple values within one dimension combine with OR.
- **Detail fields:** canonical node identity/rank/names/description/aliases, parent and ancestor chain, trophic guild, locomotion, habitats, native biomes, landscape domains, optional preferred `w`, optional `speciesRegistryId`, and incoming/outgoing relations. Omit optional values when absent; do not invent defaults.
- **State and empty cases:** preserve query and filters in visible controls; show total and matched counts; provide an explicit reset; distinguish an empty source catalogue from zero matches; show a useful no-results message and a clear route back to the full catalogue.
- **Scale:** derive the index once from the canonical node collection at page build time. Filter locally without a network request or per-keystroke ontology reconstruction. Keep DOM output bounded by rendering only current results if the catalogue grows substantially; retain deterministic ordering by common name then stable id. No arbitrary hard-coded maximum may silently hide entries.

## W002.3 relationship-view contract

- A relationship is a directed edge: `sourceId → targetId`. Direction and the exact `type` label must always be visible; never imply that an edge is symmetric.
- Edge detail exposes the canonical source and target nodes, type, and optional weight/note. Missing optional metadata remains absent.
- Selecting a node scopes the view to its incoming and outgoing edges; the two directions are separately identified.
- The semantic relationship table is the primary interactive representation and must expose source, relation type, target, direction, optional weight and note. The directed relationship graph is a first-class navigation mode, not a decorative replacement for the semantic edge list. It must preserve the same accessible data and exact edge direction.
- Node selection and edge inspection must be keyboard operable, have visible focus, and expose accessible names. Do not rely on colour alone to encode node rank or edge type.
- Empty selection, isolated nodes and no-match states must be explicit. A malformed/dangling endpoint must fail validation rather than silently disappear from the view.

## Implemented website read models

`src/lib/ontologyExplorer.ts` provides:
- `OntologyNodeDetail`: canonical node, root-to-parent lineage, incoming edges and outgoing edges.
- `OntologyRelationshipDetail`: stable presentation key plus resolved source, target and original directed relation.
- `OrganismCatalogueFilters` and `OrganismCatalogueResult`: the typed query/result contract for W002.2.

The read models contain no copied organism facts. They resolve identifiers through `AquariumOntology` and throw if a relationship endpoint cannot be resolved. Focused Vitest coverage lives in `tests/website-ontology-explorer.test.ts`.

## W002.2 catalogue implementation

`src/pages/taxonomy.astro` now renders the source-derived organism catalogue before the full hierarchical reference. It includes only `species` and `lineage` rank entries, sorted by common name and stable ID. The search index is generated at build time from common name, scientific name, aliases and stable ID. Filter controls are generated from values actually present in those entries.

The filter semantics are compositional: selected values within a dimension use OR; active dimensions combine with AND. The result count is announced through a polite live region. Reset clears search and every checkbox. Native `details` disclosures expose description, parent, ancestor chain, trophic guild, locomotion, habitat, biome, landscape domain and optional `preferredW` / `speciesRegistryId` values. The hierarchy cards are addressable so the lineage links resolve.

All catalogue entries and native detail disclosures are present in the generated HTML. JavaScript only adds live search/filter behaviour; it does not fetch or construct ontology data at runtime.

Production browser coverage is implemented in `scripts/test-ontology-browser.mjs` and wired into Website CI. It verifies search, OR/AND filter composition, empty/reset states, keyboard operation, a 390px mobile viewport and a no-JavaScript baseline.

## W002.3 relationship explorer implementation

The taxonomy page implements the relationship explorer as a progressively enhanced semantic table; a graph is deliberately not required for the first release. Every canonical relation is rendered in the no-JavaScript document as source → typed relation → target, with optional weight and note shown only when present. The node selector scopes rows to incident edges and labels each row as outgoing, incoming, or both when a self-edge exists. Reset restores the complete edge set. Both endpoints link to their catalogue detail anchor or hierarchical classification card, and the page links to the relevant ontology and field-reference monographs.

The production browser suite verifies the complete edge set, source-side outgoing selection, target-side incoming selection, exclusion of unrelated edges, explicit direction labels, reset, narrow-screen containment, and the no-JavaScript relationship baseline. Focused read-model tests verify canonical endpoint resolution, directed type preservation, incident-edge scoping, and unknown-identifier handling.

A graph remains a possible future enhancement only if it adds meaningful navigation beyond the table and preserves equivalent keyboard-operable detail. It is not a release dependency.

## Accessibility and progressive enhancement

The hierarchy is presented as a native, recursively nested disclosure tree. The ecological graph is a complementary first-class mode; its SVG nodes are keyboard-operable and every edge remains available in a semantic, no-JavaScript relationship list. Search, inspector selection and edge scoping progressively enhance the server-rendered document. Search and filter controls require explicit labels, a live result count, reset, and a no-results message. Core classification and detail content must remain readable without JavaScript.

## Acceptance evidence

- [x] Existing public API and taxonomy page audited.
- [x] Detail and directed-edge read-model contracts use existing ontology fields only.
- [x] Search/filter, empty-state and catalogue-scale behaviour specified.
- [x] Semantic table and keyboard-operable node selection specified; graph explicitly optional.
- [x] W002.2 catalogue acceptance: current-head Astro check, focused read-model tests, production build and production browser acceptance pass (Website CI run 48954352004).
- [x] W002.3 relationship acceptance: canonical directed edges, source/target selection, incoming/outgoing labels, reset, mobile containment and no-JavaScript baseline pass in the ontology browser step (Website CI run 48956875707); focused read-model tests pass.


## W002.5 living atlas interaction contract

The taxonomy page is an atlas, not a catalogue. Its primary information architecture is the canonical hierarchical backbone with a contextual entity inspector. A separate graph mode visualises the canonical directed ecological edges.

- **Tree source:** derive every node and parent/child relationship from `AquariumOntology.getAllNodes()`, `getNode()` and `getChildren()`. Recursively render the complete hierarchy; do not group nodes into disconnected rank grids or maintain a second taxonomy.
- **Tree interaction:** native nested disclosure controls expose branches. Each node has a keyboard-operable selection control. Selecting any node updates the inspector and exposes stable ID, rank, common/scientific names, description, lineage, trophic guild, locomotion, habitats, native biomes and landscape domains. Optional values remain absent when the source does not define them.
- **Specimen navigation:** every species node derives its dedicated specimen URL from its existing `speciesRegistryId`, falling back to the stable suffix of its ontology ID exactly as the specimen route does. Non-species nodes do not receive specimen links.
- **Search:** one search field matches canonical ID, common name, scientific name and aliases. Matching descendants retain their ancestor branches and open the path to the match. Search must not create taxonomy facts or synonyms.
- **Graph source:** directed edges derive from the canonical relation collection; graph nodes are the unique canonical entities participating in those edges (isolated entities remain discoverable in the complete tree). Arrowheads encode source → target; graph nodes select the same entity inspector as tree nodes. Graph node selection must work with pointer, Enter and Space.
- **Accessible edge representation:** every graph edge has an equivalent semantic relationship row containing source, relation type and target. Selecting an entity scopes the list to its incoming and outgoing edges; direction is never inferred from colour or spatial placement alone.
- **Modes and state:** tree and graph are explicit, keyboard-operable modes. The selected entity and inspector remain coherent when changing modes. Search has a visible result count and clearing it restores the complete hierarchy.
- **Progressive enhancement:** the complete nested hierarchy and semantic edge list are server-rendered. Native disclosure branches remain usable without JavaScript. SVG is an additional visual representation, never the only source of relationship information.
- **Responsive behaviour:** tree and inspector stack at tablet/mobile widths; the graph may scroll within its own bounded viewport but must not cause page-level horizontal overflow.
- **Visual direction:** dark abyssal scientific atlas, high-contrast editorial typography, restrained luminous accents, clear branch structure and restrained motion. Avoid card grids as the principal navigation metaphor.
- **Acceptance:** production browser tests verify node completeness and uniqueness, scientific-name search, empty/reset behaviour, specimen links, tree selection and inspector content, graph node/edge completeness, keyboard selection, incident-edge filtering, no-JavaScript hierarchy and relationship availability, and mobile containment.
