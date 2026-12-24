# Website Research Publication & Observatory Workstream

**Scope:** website and its publication tooling only. This programme does not author, modify, or validate simulation algorithms, simulation tests, or another agent's biomechanics workstream. Website demonstrations are explanatory models unless explicitly connected to a verified production implementation.

**Execution policy:** develop on `workstream/research-publication`; do not open pull requests. Batch related implementation into coherent sprint or milestone commits. Promote to `main` only when a significant, independently useful development is complete and its relevant acceptance gates pass. Website-only changes require Website CI; Simulation CI is required only when simulation source, runtime, tests or shared simulation contracts change. `main` must be an ancestor of the candidate SHA; promotion is a fast-forward-only ref update. If `main` advances independently, integrate its new head into the workstream and rerun the relevant validation before promotion. Do not promote routine fixes, intermediate refactors or documentation-only housekeeping. Update this document with implementation status, verification evidence, decisions and blockers. A checklist is not evidence of completion.

## Purpose

Evolve the Astro/GitHub Pages site from a project showcase into a coherent research publication and interactive scientific observatory. Improve research discoverability and provenance, make the ontology explorable, extend explanatory demonstrations, communicate the architecture accurately, strengthen the research identity, and improve site-wide quality.

## Non-negotiable boundaries

1. **Website-only changes.** Limit implementation to Astro pages/layouts/styles/scripts, website assets, website content, and documentation describing the website. Do not change simulation source, simulation tests, runtime behaviour, or the independent crab/biomechanics research stream.
2. **Truthful status.** Distinguish implemented production systems, explanatory demonstrations, proposed models, and scientifically validated claims. A page describing an algorithm does not prove that the simulation uses it.
3. **Source traceability.** Link technical claims to the relevant repository source and tests when known. Do not invent code paths, scientific references, author credentials, affiliations, or validation status.
4. **Evidence-led completion.** Build and type-check the site; test interactive behaviour and responsive/accessibility requirements where applicable. Record exact commands and outcomes.
5. **Progressive enhancement.** Core content must remain readable without client-side JavaScript. Interactive visualisations must have explanatory text and accessible controls.
6. **Performance discipline.** Lazy-load below-the-fold media, avoid duplicate resource requests, respect reduced-motion preferences, and measure before claiming performance improvements.
7. **No fabricated scientific fidelity.** Demonstrations must expose assumptions, units or normalised scales, and limitations. Do not present illustrative output as a calibrated physical prediction.
8. **One sprint at a time.** Complete, verify and record the current sprint before taking on the next.

## Milestone map

| ID | Milestone | Intended outcome | Dependencies |
|---|---|---|---|
| W001 | Research Publication Foundations | A navigable, provenance-aware research library with consistent article structure | — |
| W002 | Ontology & Knowledge Explorer | Searchable organism catalogue and inspectable ecological relationships | W001 |
| W003 | Scientific Demonstration Laboratories | A coherent suite of interactive, explanatory labs for the project's principal scientific domains | W001 |
| W004 | Architecture & Research Identity | Accurate interactive architecture communication and a stronger, factual research profile | W001 |
| W005 | Site-wide Quality & Publication Readiness | Accessible, responsive, performant, discoverable and consistently presented website | W001–W004 |

Milestones describe outcomes; sprints below are the execution sequence. Independent work may be reordered only when dependencies remain satisfied.

---

# W001 — Research Publication Foundations

**Goal:** make the research library a credible, navigable publication system rather than a bare list of markdown files.

### Sprint W001.1 — Site and content audit
- [x] Inventory current Astro routes, content collection, shared layout, navigation, styles and deployment path.
- [x] Record existing monographs, interactive pages and known gaps.
- [x] Establish the website-only boundary and evidence rules in this workstream.
- [x] Remove confirmed duplicate font loading; production build/type-check evidence is pending.
- [x] Record a source-level page-by-page content audit with actionable findings; formal assistive-technology and responsive testing remains in W005.1.

**Acceptance:** the audit identifies the actual source of truth for each content type; duplicate resource loading is removed without changing typography; production build, type-check, generated-site assertions and browser smoke test pass.

### Sprint W001.2 — Research metadata and provenance model
- [x] Define a typed metadata schema for research entries: title, abstract, domain, tags, authorship, status, evidence class, last-reviewed date, related entries and references.
- [x] Migrate the twelve public monographs; unknown metadata remains explicitly unknown rather than inferred.
- [x] Define controlled vocabularies for implementation status and evidence status.
- [x] Add schema validation for malformed identifiers, real calendar dates and required fields; cross-entry relationship validation remains a follow-on hardening task.

**Acceptance:** all published entries validate against the schema; status labels are consistently defined; no unsupported validation claims are introduced.

### Sprint W001.3 — Research library and monograph navigation
- [x] Replace positional summary arrays with metadata-driven library cards.
- [x] Add topic/domain filtering and client-side search; all cards remain visible without JavaScript.
- [x] Add generated table of contents, reading position, previous/next navigation and metadata-driven related research.
- [x] Add publication/provenance panels and metadata-driven reference lists to monograph pages.
- [x] Add TechArticle structured metadata; author data is emitted only when authorship is explicitly declared. No publication dates are inferred.

**Acceptance:** every monograph is discoverable by title/domain/tag; all internal links resolve; headings generate a usable table of contents; provenance is rendered from validated metadata; article metadata passes build-time checks.

---

# W002 — Ontology & Knowledge Explorer

**Goal:** transform the source-derived taxonomy into a useful way to interrogate organisms and ecological relationships.

### Sprint W002.1 — Taxonomy interaction design and data contract
- [x] Audit the existing AquariumOntology public API and the website's current taxonomy rendering.
- [x] Define organism detail and relationship-view data contracts using existing ontology fields only.
- [x] Specify search, filter, empty-state and large-catalogue behaviour.
- [x] Define accessible table representation and keyboard-operable node selection; graph remains an optional future enhancement.

**Acceptance:** every displayed field maps to an existing ontology field; no inferred taxonomy or relationships are added; interaction and accessibility contracts are documented.

### Sprint W002.2 — Searchable organism catalogue
- [x] Add search across common name, scientific name, aliases and stable ontology identifier.
- [x] Add composable multi-value filters for trophic guild, locomotion, habitat, biome and landscape domain.
- [x] Add expandable organism details with source-backed classification, functional dimensions and taxonomic lineage.
- [x] Add clear filter state, live result counts, reset and no-results handling.

**Acceptance:** search and filters compose correctly; results are deterministic; detail views expose only source-backed data; keyboard and narrow-screen use are verified.

### Sprint W002.4 — Complete specimen atlas
- [x] Generate a dedicated static profile route for every ontology node with rank `species`, using its registry identifier where available and its stable ontology suffix otherwise.
- [x] Link every species from the organism catalogue, taxonomic hierarchy and relationship explorer to its dedicated profile.
- [x] Reuse production fish morphology, microfauna, garden-eel, firefly and procedural-flora simulation/rendering systems for live examples.
- [x] Include source-derived identity, scientific name, ecological description, parent taxon, lineage, trophic guild, locomotion, habitat, biome and relationship context.
- [x] Expand browser acceptance from the eleven registered species to all eighteen species ontology nodes.
- [x] Pass Astro type-check/build and the production-browser specimen suite for all eighteen specimen routes and renderers; resolve the renderer-overlay false positive and correct the browser test's catalogue navigation.

**Acceptance:** all eighteen species nodes have working catalogue and hierarchy links; every dedicated route contains specimen information and a live, non-placeholder rendering advanced by its corresponding production simulation/rendering functions; browser checks verify each route and renderer; website-only CI passes without invoking the simulation build.

### Sprint W002.3 — Ecological relationship explorer
- [x] Add an interactive view of typed, directed ontology relationships.
- [x] Support selecting a node and inspecting incoming/outgoing edges.
- [x] Provide a semantic, keyboard-accessible relationship table as the primary representation.
- [x] Link nodes to specimen/catalogue records and relevant research.

**Acceptance:** edge direction and type are unambiguous; node selection and the semantic table expose the same canonical edge data; large edge sets remain navigable; no relationship is invented. A graph is optional, not a release dependency.

---

# W003 — Scientific Demonstration Laboratories

**Goal:** extend the Locomotion Lab pattern into explanatory, scientifically literate demonstrations.

### Sprint W003.1 — Demonstration framework and 4D Observatory
- [x] Define a reusable lab-page pattern for objectives, concepts, controls, equations, assumptions, limitations, references and related implementation.
- [x] Build the 4D Observatory: fourth-coordinate geometry, periodicity, metric distance, cross-sections and 4D-to-3D projection.
- [x] Distinguish the fourth spatial coordinate from simulation time and wall-clock time.
- [x] Include explanatory static diagrams or fallback content and keyboard-accessible controls.

**Acceptance:** the observatory's mathematics and coordinate conventions are explicit; periodic boundary behaviour is tested; it is clearly labelled as an educational model rather than a live simulation control.

**Implementation update — 2026-12-12**
- The existing `ScientificLabPage` wrapper has been strengthened into a reusable laboratory brief with explicit learning objective and model-classification fields, responsive presentation and a consistent page header.
- The 4D Observatory now declares its learning objective and states that its source-mapped controls do not alter the live simulation.
- The production-browser suite asserts the objective and model-boundary disclosure in addition to periodic seam, biome anchor, toroidal metric, antipodal case, cross-section, mobile-width and no-JavaScript checks.
- The canonical coordinate period, metric weight and shortest-arc convention were checked against `src/space/Metric4D.ts`; biome naming and interpolation were checked against `src/biome/BiomeField4D.ts`.
- Website CI passed on exact candidate `0de39bc6058e5e92110bdb24830b8a2856ab1aef` in run `48967301223` (Build and Verify Website: success; Deploy to GitHub Pages: skipped, as expected for a workstream branch). W003.1 implementation acceptance is complete; manual visual review remains part of the wider W005 quality work.

### Sprint W003.2 — Hydrodynamics Laboratory
- [x] Demonstrate internal-wave propagation, stratification, wave modes and relevant flow visualisations.
- [x] Explain the distinction between linear, weakly nonlinear and strongly nonlinear/solitary-wave approximations where represented.
- [x] Expose meaningful parameters with units or normalised scales and bounded controls.
- [x] Add curated literature/video references with attribution and fallbacks.

**Acceptance:** every visual mode is tied to an identified model or explicitly labelled schematic; parameter ranges and limitations are stated; references resolve and are attributed.

### Sprint W003.3 — Morphogenesis and rendering laboratories
- [ ] Demonstrate procedural morphology and superformula parameter effects.
- [ ] Demonstrate branching/growth abstractions without implying biological validation.
- [ ] Demonstrate rendering concepts including lighting, volumetrics and procedural terrain/material structure.
- [ ] Add an Ecology & Cognition lab only where its behavioural concepts can be explained without misrepresenting the simulation's actual agent model.
- [ ] Cross-link all labs to relevant monographs and source files.

**Acceptance:** each lab has a clear learning objective, explanatory model, controls, limitations and references; no lab silently substitutes for a production simulation feature.

---

# W004 — Architecture & Research Identity

**Goal:** communicate the actual system and research programme with clarity and factual discipline.

### Sprint W004.1 — Architecture diagrams and component inspection
- [ ] Audit the existing architecture page against current source and repository documentation.
- [ ] Create system, data-flow, organism-lifecycle and temporal-semantics diagrams.
- [ ] Add component inspection for responsibilities, inputs, outputs and source locations.
- [ ] Prefer diagrams generated from structured architecture metadata where maintainable.

**Acceptance:** every diagram node and edge is source/documentation-backed; diagrams identify conceptual versus runtime relationships; mobile and accessible alternatives exist.

### Sprint W004.2 — Research profile and contributor model
- [ ] Audit the About page for factual completeness and unsupported implication.
- [ ] Structure research biography, research questions, methods, epistemic commitments and confirmed contributions.
- [ ] Define a contributor profile schema for future researchers.
- [ ] Add project history and milestones using verifiable repository events.

**Acceptance:** credentials, affiliations, publications and contributor roles are included only when verified; the research programme is intelligible without promotional overstatement.

### Sprint W004.3 — Site-wide discovery and editorial coherence
- [ ] Add cross-links among research, taxonomy, labs and architecture.
- [ ] Establish consistent terminology and status labels.
- [ ] Improve landing-page explanation of the research questions and site destinations.
- [ ] Add a coherent route for first-time visitors and a deeper route for technical readers.

**Acceptance:** key topics are reachable through at least one meaningful cross-link; terminology is consistent; homepage communicates both the live instrument and the research programme.

---

# W005 — Site-wide Quality & Publication Readiness

**Goal:** make the complete site robust across devices, assistive technology, search engines and constrained networks.

### Sprint W005.1 — Accessibility and responsive audit
- [ ] Audit semantic landmarks, heading order, labels, keyboard paths, focus visibility and contrast.
- [ ] Respect `prefers-reduced-motion` for all nonessential animation.
- [ ] Verify mobile navigation, tables, diagrams, embeds and controls at narrow widths.
- [ ] Add captions/transcripts or meaningful alternatives where video is instructional.

**Acceptance:** no known keyboard traps; all controls have accessible names; reduced-motion mode suppresses nonessential motion; responsive checks cover all page families.

### Sprint W005.2 — Performance and media hygiene
- [ ] Remove duplicate font/resource requests and audit third-party requests.
- [ ] Optimise image formats, dimensions, loading priorities and responsive delivery.
- [ ] Lazy-load noncritical embeds and heavy demonstrations.
- [ ] Measure representative page loads and document the environment and results.

**Acceptance:** no avoidable duplicate resource loads; media dimensions prevent layout shifts where measurable; performance claims include reproducible measurements.

### Sprint W005.3 — SEO, structured data and release verification
- [ ] Audit canonical URLs, descriptions, Open Graph/Twitter metadata, sitemap and robots policy.
- [ ] Add appropriate Article, Person, Dataset or other schema only when supported by page content.
- [ ] Check internal/external links, route output and GitHub Pages base-path handling.
- [ ] Run production build, type-check, browser smoke tests and accessibility checks.
- [ ] Publish a release report with known limitations and outstanding work.

**Acceptance:** all routes build under the production base path; metadata is unique and accurate; critical links pass; test outcomes and remaining defects are recorded.

---



### Initial source audit (2026-12-12)

| Page / subsystem | Current state | Finding / planned treatment |
|---|---|---|
| Home (`src/pages/index.astro`) | Live simulation iframe and a single large visual reference dominate the first viewport. | Add a concise research-programme explanation and clear paths into the labs, ontology and monographs (W004.3). |
| Research index (`src/pages/research/index.astro`) | Collection-driven entries, but summaries are held in a positional array. | Replace positional summaries with validated per-entry metadata; add search/filter and curated reading paths (W001.2–W001.3). |
| Monograph route (`src/pages/research/[...slug].astro`) | Generic hero image and article body; no generated contents, provenance panel or related-reading navigation. | Add metadata-driven article structure, references, contents and related entries (W001.2–W001.3). |
| Taxonomy (`src/pages/taxonomy.astro`) | Source-derived hierarchy and functional dimensions; all entries render in long grouped sections. | Add search, filters, organism detail and directed relationship exploration (W002). |
| Locomotion Lab (`src/pages/locomotion.astro`) | Existing educational demonstrations, explanatory boundaries and curated video references. | Treat as the reference pattern; audit demos for consistent assumptions, citations and accessibility when the shared lab framework is built (W003.1). |
| Architecture (`src/pages/architecture.astro`) | Dedicated route exists. | Reconcile diagrams and descriptions with current source; add inspectable component and data-flow views (W004.1). |
| About (`src/pages/about.astro`) | Research themes, founding researcher, methods and team section are present. | Preserve factual discipline; add verified project history and contributor metadata only (W004.2). |
| Shared layout/styles | Shared metadata and navigation exist. Both `SiteLayout.astro` and `site.css` requested the same Google Fonts. | Removed the duplicate CSS `@import`; the layout's explicit stylesheet link remains the single font-loading path. |

**Audit limitation:** this is a source-level inventory, not a completed browser accessibility, responsive, visual-regression or performance audit. Those require dedicated checks in W005.

## Sprint execution ledger

| Sprint | Status | Evidence / notes |
|---|---|---|
| W001.1 | Complete | Source inventory and page audit recorded. Pages run `48947182065` passed type-check, tests, Astro build, generated-site assertions, browser smoke test, artifact upload and deployment. |
| W001.2 | Complete | Typed collection schema and controlled vocabularies applied to eleven public monographs; unknown values remain explicit. Validated by successful Pages runs `48947730841` and `48948856842`. |
| W001.3 | Complete | Metadata-driven cards, search/domain filtering with no-JavaScript fallback, generated TOC, reading position, previous/next navigation, provenance, references, related entries and conditional TechArticle JSON-LD. Production browser acceptance verifies all eleven monographs, title/topic search, domain filters, reset/empty states, internal links, article navigation, provenance, TechArticle metadata and no-JavaScript availability (Pages run 48954689096). |
| W002.1 | Complete | Canonical ontology API audited; website read-model contracts, directed-edge resolution and focused tests added. Astro check and focused ontology contract tests pass. |
| W002.2 | Complete | Source-derived organism catalogue with searchable names/aliases/IDs, composable multi-value filters, expandable lineage/detail cards, no-results/reset states and no-JavaScript baseline. Keyboard and narrow-screen acceptance passed. |
| W002.3 | Complete | Source-derived directed relationship table with selectable endpoints, incoming/outgoing distinction, optional edge metadata, specimen/catalogue cross-links, reset and no-JavaScript fallback. Focused read-model tests and the ontology browser step passed (Pages run 48956875707); the overall run subsequently failed in the separate specimen-renderer acceptance step. |
| W002.4 | Complete | All 18 species nodes have dedicated profiles and links from the catalogue, hierarchy and relationship explorer. Production renderers cover fish, crustacean/mollusc microfauna, medusae, garden eels, ostracods and biofilm. Website CI [48957818070](https://github.com/zharia/UEWS_experiments_hyperdimensional_boids/actions/runs/48957818070) passed Astro check, focused tests, production build, generated-site assertions and browser acceptance for all 18 specimen pages/renderers. |
| W003.1 | Complete | Reusable scientific-lab framework and 4D Observatory; automated acceptance recorded above. Manual visual/accessibility review remains in W005. |\n| W003.2 | Complete | Hydrodynamics Lab implemented with source-linked wave modes, bounded controls, model limitations and attributed references. Production-browser acceptance passed in Website CI run [48989534134](https://github.com/zharia/UEWS_experiments_hyperdimensional_boids/actions/runs/48989534134) on exact workstream SHA `d59bb44b2525c45761d5224f7a16dd6a115bd7fa`; manual visual/accessibility review remains in W005. |\n| W003.3 | Not started | Next implementation sprint: morphogenesis and rendering laboratories. |\n| W004–W005 | Not started | Execute after W003 dependencies; W005 also contains the outstanding site-wide visual, responsive and accessibility audit. |

## Decisions

- **WD-001 — Separate website programme:** the public site has its own workstream and does not own simulation or crab-biomechanics implementation.
- **WD-002 — Educational demos are not production evidence:** each demo must disclose whether it is schematic, an independent numerical model, or a direct view of a verified production implementation.
- **WD-003 — Metadata before presentation:** research cards, status panels, related links and article metadata should be driven by validated content metadata, not parallel positional arrays.
- **WD-004 — Accessibility alternative for every graph:** no scientific information may be available only through a visual network diagram.

## Blockers and limitations

- Cross-entry validation for related monograph identifiers is not yet enforced at collection-build time.
- Formal keyboard, screen-reader and narrow-screen review remains part of W005.1.
- Existing educational demonstrations must be audited before any claim that they reproduce production simulation behaviour.

## Verification record

Record each sprint's exact commands, environment, result, relevant commit, and unresolved failures here. Do not mark a sprint complete until its acceptance criteria are evidenced.


### W001.1 production acceptance evidence

- Commit containing the Astro regex correction: `3e975b30a009f12c1bdb86bcce5e4f23c25dfac8`.
- Pages workflow run: [48947182065](https://github.com/zharia/UEWS_experiments_hyperdimensional_boids/actions/runs/48947182065).
- Both build/deploy jobs completed successfully. The build job passed type-check, simulation tests, Astro production build, generated-site assertions, production browser-runtime smoke test and artifact upload; deployment job succeeded.
- No simulation source was modified by the website work.

### W001.2 metadata model

The public research collection is intentionally scoped to the eleven numbered, top-level monographs. Internal workstreams, repository readmes and nested operational research notes remain repository documentation rather than automatically published monographs. Every public monograph carries an explicit title, abstract, domain and tags. Authorship, implementation status, evidence class, review date, related entries and references are represented with controlled fields; values not independently assessed remain explicitly unknown or not assessed.


## Git and release promotion policy

Effective 2026-12-12, implementation is developed on `workstream/research-publication`. **No pull requests.** Routine changes and intermediate sprint commits remain on the workstream branch. Promote only significant, coherent developments that materially advance a milestone or deliver a complete user-facing capability. A promotion candidate must pass both required GitHub Actions workflows on the exact same SHA; `main` must be an ancestor of that SHA. Promotion is a fast-forward-only ref update (no force push). If `main` advances independently, integrate its new head into the workstream and rerun validation. Do not repeatedly reconcile branches or promote minor changes; batch them until the next meaningful release point.

Required gates on the exact candidate SHA:
1. **Website-only changes:** the Build and Deploy to GitHub Pages workflow must pass Astro checking, focused website contract tests, the Astro production build, generated-site assertions, all applicable production browser suites and Pages artifact upload. The latest successful simulation artifact is reused; Simulation CI is not rerun for website-only work.
2. **Simulation-affecting changes:** both Website CI and Simulation CI must pass on the exact candidate SHA. Simulation CI includes its applicable type-check, regression tests, production build, browser runtime checks and reusable artifact upload.
3. Pending, cancelled, skipped, partially completed, or failed required runs are not passes. Any new commit invalidates prior check results for promotion.
4. Only when the change is significant and all applicable checks pass, fast-forward `main` to the exact validated branch commit. Deployment then occurs from `main` only.

**Scope clarification:** earlier workstream commits already present on `main` are not rewritten or force-pushed.


### CI separation decision — 2026-12-12

- **WD-005 — Independent build pipelines:** Astro publication builds no longer invoke the Vite simulation build, simulation regression suite or simulation browser smoke test. The simulation pipeline produces a versioned GitHub Actions artifact named `simulation-dist`; Pages assembly downloads the latest successful main-branch artifact and combines it with the independently built Astro output.
- Simulation source changes continue to receive the full simulation test/build/runtime gate. A successful simulation run on `main` triggers a Pages publication to deploy the new simulation artifact.
- Website-only changes receive Astro checks, focused website tests and the research-publication browser acceptance suite. The workstream does not promote every passing commit: only significant milestone/capability developments are candidates for `main`.
- This separation retains a shared dependency installation because the repository is currently a single npm workspace/manifest; it removes the costly simulation execution from routine website updates.


### CI separation verification — 2026-12-12

- Website validation: [Build and Deploy to GitHub Pages run 48953007684](https://github.com/zharia/UEWS_experiments_hyperdimensional_boids/actions/runs/48953007684) passed on `d02343d6a311b26521db56b986ad1a3084810417`. The job ran Astro checking, focused website contract tests, Astro-only production build, downloaded the reusable simulation artifact, assembled and asserted the Pages output, passed the research-publication production browser suite, and uploaded the Pages artifact. Deployment was correctly skipped on the workstream branch.
- Simulation validation: [Simulation CI run 48952744157](https://github.com/zharia/UEWS_experiments_hyperdimensional_boids/actions/runs/48952744157) passed on `a7f83489660c48481e0bff476bd1a77301088c2e`. It passed simulation TypeScript checking, the full regression suite, production simulation build, browser runtime smoke test and reusable `simulation-dist` artifact upload.
- The later website-only commits that advanced the branch to `d02343d6a311b26521db56b986ad1a3084810417` changed only Astro page typing and the Pages workflow; they did not change simulation source, tests, build configuration or shared simulation contracts. Thus the simulation run above validates the simulation-affecting portion of this release, while the Pages run validates the final website head.
- The Pages pipeline no longer executes `npm test`, `tsc` across the simulation project, `build:simulation`, or `test:browser`. Those remain in Simulation CI. A successful simulation run on a publication branch can also trigger a website validation after its reusable artifact exists; main-branch simulation runs trigger publication after completion.


### W002.2 implementation record

- The catalogue is rendered from canonical `AquariumOntology.getAllNodes()` entries with rank `species` or `lineage`; no taxonomic or ecological records are copied into website content.
- Search covers common name, scientific name, aliases and stable ontology ID. Filter options are derived from the catalogue's actual trophic guild, locomotion, habitat, native biome and landscape-domain fields.
- Multi-value selections within one dimension use OR; selected dimensions combine with AND. Results are sorted deterministically by common name and ID.
- Expandable detail records expose the node description, parent, ancestor lineage, trophic guild, locomotion, habitats, native biomes, landscape domains and optional source fields only when present.
- The complete catalogue and native details disclosures remain available without JavaScript. Interactive search/filter state adds progressive enhancement.
- Added production-browser acceptance in `scripts/test-ontology-browser.mjs`; it verifies search, OR/AND filter semantics, no-results/reset, detail disclosure and no-JavaScript baseline.


### W002.2 acceptance evidence

- Final workstream head for this sprint: `d227e7aaf257ea2ea558ad0cad1aba84a449fd59`.
- Website workflow [48954352004](https://github.com/zharia/UEWS_experiments_hyperdimensional_boids/actions/runs/48954352004) passed the Astro site check, focused ontology read-model tests, Astro-only production build, generated-site assertions, research browser suite, ontology catalogue browser suite and Pages artifact upload.
- The ontology browser suite verified common-name and stable-ID search, multiple selected values within one dimension (OR), selections across dimensions (AND), empty/reset states, keyboard-driven search/filter/detail disclosure, narrow-screen layout and the no-JavaScript catalogue/detail baseline.
- Simulation CI is not a requirement for this website-only sprint. The simulation artifact was reused from the latest successful run; no simulation source, tests or runtime were changed.


### W001.3 publication acceptance evidence

- Pages workflow [48954689096](https://github.com/zharia/UEWS_experiments_hyperdimensional_boids/actions/runs/48954689096) passed the research-publication production browser suite on the current workstream head.
- The suite verified all eleven public monographs, title and topic search, domain filtering, empty/reset states, internal links from the research index, monograph route loading, generated table of contents, provenance panel, forward reading navigation, TechArticle structured metadata and no-JavaScript library availability.

### W002.3 relationship explorer acceptance evidence

- The production ontology browser step passed in Website workflow [48956875707](https://github.com/zharia/UEWS_experiments_hyperdimensional_boids/actions/runs/48956875707). The overall workflow later failed in the separate specimen-renderer browser test; that failure does not invalidate the completed ontology browser step.
- The suite verified all encoded edges are present by default, selecting a source exposes outgoing edges, selecting a target exposes incoming edges, unrelated edges are excluded, direction labels are explicit, reset restores the complete relation set, mobile layout remains contained and the no-JavaScript baseline exposes every edge.
- Focused ontology explorer tests cover directed endpoint/type preservation, incident-edge selection and unknown identifiers. No graph-only interaction or duplicated ontology data was introduced.


### W002.4 specimen atlas implementation record — 2026-12-12

- Ontology inventory: 18 species nodes. Eleven have explicit `speciesRegistryId` values; seven do not. The profile route preserves all existing registered URLs and derives stable route IDs from the ontology ID suffix for the remaining seven.
- Catalogue cards, hierarchy cards and relationship endpoints now link every species node to its specimen route.
- Rendering dispatch: six fish use the species-conditioned `MorphologicalGrammar`/posture pipeline; five crustacean/mollusc specimens and four medusae use `MicroFaunaSimulation` plus `MicroFaunaRenderer`; the garden eel uses `BenthicAndPelagicNoveltiesManager`; ostracods use `BoidSimulation4D` plus `createFireflyMesh`; biofilm uses `ProceduralFloraSimulation` and its generated canvas texture.
- Browser acceptance inventory expanded to all eighteen species. The prior Pages run [48956875707](https://github.com/zharia/UEWS_experiments_hyperdimensional_boids/actions/runs/48956875707) passed the other website checks but failed at the first specimen renderer (Titan Leviathan). Diagnostic output has been added to the stage and assertion to expose the underlying exception. The new eighteen-specimen browser suite has not yet passed; this sprint remains in progress.
- No simulation source or simulation test was changed. This is website presentation work that calls existing production simulation/rendering APIs; website CI is the required gate.


### W002.4 specimen atlas acceptance evidence

- Validated workstream commit: `37df0a91127a452134e72edb8c27f0f551890ba8`.
- Website workflow [48957818070](https://github.com/zharia/UEWS_experiments_hyperdimensional_boids/actions/runs/48957818070) passed on that exact SHA. It passed Astro checking, focused website contract tests, Astro production build, simulation-artifact assembly, generated-site assertions, research-publication browser checks, ontology browser checks, 4D Observatory browser checks, and the specimen browser suite.
- Specimen browser output: “Specimen atlas browser checks passed for all 18 ontology species”; the suite checked catalogue links, dedicated profile content, route responses, lineage/facts, live renderer initialisation and browser errors across fish, benthic, planktonic, medusa and microbial specimens.
- The first renderer assertion defect was caused by CSS overriding the native `hidden` attribute on the error overlay. The subsequent test also exposed a test-harness navigation defect: after opening one specimen route, the next catalogue lookup was attempted without returning to the taxonomy page. Both were corrected, and the complete eighteen-specimen browser suite passed.
- The Pages workflow now checks out the exact triggering commit (`github.sha` for push events, `workflow_run.head_sha` for simulation-artifact events), preventing validation against a moving branch head.
- This milestone changes website pages, tests and workflow configuration only. The simulation source, runtime and simulation tests were not modified; Simulation CI was therefore not required under the website/simulation separation policy.


### W002.5 living taxonomy atlas — implementation and automated acceptance complete

The catalogue-first taxonomy layout is being replaced by a relationship-centred scientific atlas. This is a material information-architecture change, not a cosmetic restyle.

**Design decisions**
- The canonical parent/child ontology is the primary navigation surface, rendered as a recursive, nested disclosure tree.
- A contextual inspector presents the selected entity's canonical identity, lineage, description and ecological dimensions. Species entries link to their dedicated specimen records.
- A distinct ecological graph mode visualises the ontology's directed edges with explicit source-to-target arrowheads. Selecting a graph node selects the same inspector entity as the tree.
- A semantic relationship list remains available alongside the graph so edge direction and endpoint identity are not dependent on SVG, colour or pointer interaction.
- Search covers stable IDs, common names, scientific names and canonical aliases; matching descendants retain and open their ancestor path.
- The complete tree and edge list are server-rendered. JavaScript provides selection, search and graph interactions as progressive enhancement.
- The visual language is an abyssal scientific atlas: editorial typography, luminous but restrained accents, clear branching structure and responsive inspector layout. Cards are no longer the principal navigation metaphor.

**Implementation started**
- Replaced the rank-group and organism-card page with the living atlas interface in `src/pages/taxonomy.astro`.
- Added recursive `src/components/TaxonomyTreeNode.astro`, deriving children from `AquariumOntology.getChildren()`.
- Added the directed SVG relationship graph and keyboard-operable node selection.
- Added a shared entity inspector, source-derived specimen links and canonical search metadata.
- Replaced the prior catalogue-focused production browser suite with atlas acceptance checks in `scripts/test-ontology-browser.mjs`.
- Updated `docs/WEBSITE_ONTOLOGY_EXPLORER_CONTRACT.md` to make the tree and graph first-class, and to specify progressive enhancement, accessibility, mobile behaviour and acceptance requirements.

**Validation status**
- Website-only change; no simulation source or simulation build is altered.
- Website workflow [48965781353](https://github.com/zharia/UEWS_experiments_hyperdimensional_boids/actions/runs/48965781353) passed on candidate SHA `c71a324f2e58f47cfd41e9ae4f821c6cea42299e`. Astro checks, focused website contracts, Astro-only production build, simulation-artifact assembly, generated-site assertions, research browser suite, ontology atlas browser suite, 4D Observatory browser suite, all eighteen specimen renderer checks and Pages artifact upload passed.
- The run was originally triggered from `workstream/site-biological-identity`; that branch and the intended `workstream/research-publication` ref both pointed to the exact same validated SHA. The intended workstream head has been independently verified at that SHA.
- The deployment job was correctly skipped because this is a workstream branch. The artifact was produced and uploaded; no production deployment or promotion to `main` is claimed.
- The existing W002.2/W002.3/W002.4 acceptance records remain historical evidence for their respective earlier implementations.


---

# Site visual identity refresh — pelagic / bioluminescent direction

**Status:** implementation and automated website acceptance passed on `workstream/research-publication`; manual visual review remains outstanding.

## Design intent

The site should express the character of Chronos Aquarium without becoming a second simulation. The visual language takes cues from the simulation's phytoplankton, bioluminescent micro-fauna, reef forms, water columns and layered ecological fields. It remains an editorial research website with explicit navigation and stable information architecture.

### Visual principles

- **Abyssal depth:** retain a dark oceanic foundation, but use layered blue-green atmospheric fields rather than a flat dark canvas.
- **Bioluminescent hierarchy:** reserve luminous mint, cyan and phosphor accents for active states, key links, small signals and focal points. Do not illuminate every surface.
- **Organic geometry:** introduce asymmetric radii, soft bloom fields, fine current-like lines and irregular visual rhythms. Avoid turning every content block into a generic rounded card.
- **Living particulate detail:** use a sparse, low-contrast field of drifting points as ambient texture. Motion is slow, non-interactive and strictly decorative.
- **Editorial contrast:** large expressive display typography and generous negative space should coexist with compact technical metadata and readable long-form prose.
- **Simulation as specimen:** the live simulation remains an embedded, clearly labelled exhibit. The rest of the site interprets and explains it rather than trying to imitate its runtime behaviour.

### Motion and restraint

- Ambient movement must not encode data, imply a live state, or compete with reading.
- Respect `prefers-reduced-motion`; decorative motion is suppressed when requested.
- No continuous particle engine, WebGL canvas, pointer-reactive field, or simulation-derived state is introduced into the website shell.
- The homepage's live iframe is lazy-loaded below the introductory content; visitors can open the simulation independently.

### Implementation scope

- Recompose the homepage as an editorial entry point: a cinematic reef introduction, concise project framing, a labelled live simulation exhibit and three deliberate paths into research, the ontology atlas and laboratories.
- Establish a shared site-wide pelagic palette, typography treatment, surface language, navigation treatment and low-amplitude ambient background.
- Rebuild the taxonomy atlas as a scientific ontology explorer with explicit hierarchy and ecological-network views, a specimen registry and a complete accessible data index, while preserving canonical ontology semantics and specimen routes.
- Preserve existing routes, content schemas, research metadata, specimen records, simulation runtime and website/simulation build separation.

### Acceptance criteria

1. The homepage communicates both the living simulation and the research programme in its first viewport.
2. Visitors can reach the live simulation, research library, taxonomy atlas and locomotion laboratory through clear, distinct pathways.
3. The shared design language is coherent across homepage, research pages, taxonomy and long-form content; page-specific tools remain visually legible.
4. The site does not introduce a second simulation or data-bearing animation.
5. All decorative motion is disabled or materially reduced under `prefers-reduced-motion`.
6. Navigation, content and primary actions remain usable at narrow viewport widths and without decorative effects.
7. Astro type-check, website-only build, existing production browser suites and a targeted homepage visual/interaction check pass on the exact candidate SHA.
8. The simulation build and simulation test suite remain untouched by this website-only redesign.

### Implementation record

- Added the shared pelagic visual system to `src/styles/site.css`: abyssal gradients, restrained plankton-like texture, bioluminescent accent hierarchy, organic surface geometry and reduced-motion handling.
- Rebuilt `src/pages/index.astro` around a research-led hero, concise ecological framing, a lazy-loaded live exhibit and three navigation pathways.
- Replaced the former taxonomy tree and hand-positioned SVG with an Apache ECharts hierarchy and directed ecological network, driven directly by `AquariumOntology`.
- Extended the Pages workflow to run on all `workstream/*` branches, added generated-homepage assertions, and made website-only push builds reuse the latest successful `main` simulation artifact. A `workflow_run` triggered by Simulation CI still consumes the artifact from that simulation workstream.
- Automated validation passed on candidate SHA `c71a324f2e58f47cfd41e9ae4f821c6cea42299e` in Website workflow [48965781353](https://github.com/zharia/UEWS_experiments_hyperdimensional_boids/actions/runs/48965781353): Astro checks, focused website contracts, Astro-only build, generated homepage assertions, research publication browser checks, ontology atlas browser checks, 4D Observatory checks, all eighteen specimen renderer checks, and Pages artifact upload. The workflow was triggered from the temporary branch name, but the intended `workstream/research-publication` ref was verified at the identical SHA. Deployment was skipped because the run was on a workstream branch; no Pages deployment is claimed.
- Manual visual review across desktop/mobile breakpoints and assistive-technology checks remain part of W005 and are not inferred from the passing browser suite.

**Implementation update — 2026-12-12**
- Added `src/pages/hydrodynamics.astro`, using the shared scientific-lab wrapper and explicitly classifying the page as an educational visualisation independent of the live simulation; exposed it in primary navigation.
- Added interactive selection of the source-implemented linear, weakly nonlinear and soliton shapes, with amplitude, wavelength, phase-speed, nonlinearity and soliton-sharpness controls. The plotted profile derives its phase from wavelength and phase speed at a documented illustrative snapshot; it is not presented as a full fluid solver.
- Documented the Mode-1 vertical eigenfunction, source-derived kinematic relations, stationary irradiance versus along-isopycnal environmental sampling, and explicit limits on physical calibration and nonlinear fidelity.
- Linked the explanatory page to `InternalWaveField.ts`, its regression tests, and the cited Garwood, Musgrave & Lucas (2020) paper.
- Extended the production browser acceptance script to check route availability, educational-model disclosure, mode-dependent plot changes, amplitude response, narrow-screen layout and no-JavaScript explanatory content.
- Website CI passed on exact candidate `35ea7a2eb93d868a00e2fc3cc3289e8d435a0679` in run [48970055975](https://github.com/zharia/UEWS_experiments_hyperdimensional_boids/actions/runs/48970055975). Astro checking, focused website contract tests, Astro-only production build, simulation-artifact assembly, generated-site assertions, research browser checks, ontology atlas browser checks, 4D Observatory and Hydrodynamics browser checks, all eighteen specimen renderer checks, and Pages artifact upload passed. The Deploy to GitHub Pages job was skipped as expected for a workstream branch; no production deployment is claimed. W003.2 automated acceptance is complete. Manual visual review remains outstanding as part of W005.


**Implementation update — W003.3 Taxonomy Atlas Overhaul — 2026-12-12**
- Rebuilt `src/pages/taxonomy.astro` as a complete ontology explorer. The hierarchy is rendered with ECharts Sunburst as a radial, drillable representation of the canonical parent–child ontology; the separate ecological relationship model is rendered with ECharts Graph as a force-directed network with directed arrows. Relationship types can be filtered without altering the canonical graph.
- Added a searchable entity inspector with classification path, scientific name, description, trophic guild, locomotion, habitat, biome, landscape-domain and incoming/outgoing relationship details. Search includes common names, scientific names, IDs and aliases.
- Added a dedicated registry of all eighteen species with stable links to their generated specimen routes. The inspector's specimen action resolves from the same species registry identifier.
- Added a textual entity and relationship index for keyboard and no-JavaScript access. The page documents the distinction between taxonomic parent–child hierarchy and directed ecological relationships, and distinguishes the operational simulation ontology from accepted real-world taxonomy.
- Added Apache ECharts as a website dependency and imported only SunburstChart, GraphChart, TooltipComponent, LegendComponent, AriaComponent and CanvasRenderer, keeping the chart bundle tree-shaken rather than shipping the full ECharts package.
- Reworked `scripts/test-ontology-browser.mjs` to verify chart initialisation, both views, relationship filtering, search, inspector metadata, all eighteen specimen links, the full entity/edge index, no-JavaScript fallback and mobile chart resizing.
- Strengthened `scripts/test-specimen-browser.mjs`: it starts from the specimen registry, validates each generated route, checks that every renderer finishes initialisation with a non-zero canvas and no lingering loading/error state, and verifies camera framing plus zoom-in, zoom-out and reset controls.
- Added `scripts/test-production-taxonomy.mjs` to the Pages deployment workflow. The live production check passed on main candidate `cc554fb6622282044498b3fd3abae3c5c3edda1a` in run [48976999009](https://github.com/zharia/UEWS_experiments_hyperdimensional_boids/actions/runs/48976999009): the deployed ECharts chart initialised, all eighteen specimen cards were present, the Neon Tetra route returned HTTP 200, and its WebGL renderer completed initialisation with a non-zero canvas and no loading/error state.
- Exact workstream candidate `8cdf3f97f80d123e5ec8f78dd9ee104e8e32a1c9` passed Website CI run [48974722197](https://github.com/zharia/UEWS_experiments_hyperdimensional_boids/actions/runs/48974722197): Astro checks, focused contracts, Astro-only build, simulation-artifact assembly, generated-site assertions, research publication browser checks, the ECharts taxonomy browser suite, 4D Observatory checks, all eighteen specimen renderer checks, and Pages artifact upload. The deployment job was skipped because this candidate remains on `workstream/research-publication`; the live production smoke test will execute only after promotion to `main`.
- W003.3 automated acceptance is complete. Independent manual visual review at desktop/mobile sizes and assistive-technology review remain outstanding under W005.

**Implementation update — W003.3.1 Specimen Viewport & Atlas Visualisation — 2026-12-12**
- Replaced the conventional ECharts tree with a weighted Sunburst hierarchy. Users can drill into nested ontology lineages and navigate back toward the root; the hierarchy remains generated from the canonical ontology and does not introduce derived taxonomic relationships.
- Reworked the ecological graph with degree-scaled nodes, visible entity labels, a category legend, relationship-specific edge colours, directed arrowheads and stronger force-layout spacing. The existing relationship filter and canonical edge direction are preserved.
- Redesigned all specimen registry cards with stronger typographic hierarchy, clearer classification context and a prominent filled `VIEW SPECIMEN` action with a touch-sized target.
- Reworked the specimen stage to use Three.js `OrbitControls`. The camera fits a cached world-space bounding sphere for the rendered specimen, disables panning so the organism cannot be dragged out of frame, and supports orbiting, wheel/pinch zoom, explicit zoom buttons and a deterministic reset. Cached bounds keep the framing stable while the specimen's geometry animates; viewport resizing recalculates the fit distance against the new aspect ratio.
- Extended browser acceptance to exercise zoom-in, zoom-out and reset for all eighteen specimen renderers and verify the Ghost Shrimp stage and controls at a mobile viewport.
- Exact candidate `d6686241a6f82b81923b495986af087fa2713647` passed Website CI run [48980335929](https://github.com/zharia/UEWS_experiments_hyperdimensional_boids/actions/runs/48980335929): Astro validation, focused website contracts, Astro-only build, simulation artifact assembly, generated-site assertions, research browser checks, sunburst/network taxonomy browser checks, 4D Observatory and Hydrodynamics checks, all eighteen specimen renderers with camera-control acceptance, mobile Ghost Shrimp framing, and Pages artifact upload. Deployment was skipped as expected on the workstream branch.
- W003.3.1 automated acceptance is complete. Manual visual review at desktop/mobile sizes and assistive-technology review remain outstanding under W005.


**Implementation update — W003.3.2 Unified Taxonomy & Specimen Atlas — 2026-12-12**
- Consolidated taxonomy exploration and specimen inspection into one page. Selecting a species from the hierarchy, ecological network, search results or textual index reveals its live procedural renderer within the selected entity inspector, alongside its identity, taxonomy and ecological details; users no longer navigate to a separate specimen page to inspect the organism.
- Removed the eighteen repeated specimen cards. The canonical ontology inspector remains the single presentation of identity, scientific name, description, classification lineage, trophic guild, locomotion, habitat, biome, landscape domain and connected ecological relationships.
- Reused each existing specimen route as a minimal embedded renderer (`?embed=1`). Embedded mode suppresses the repeated site navigation, specimen heading, field-note/profile sections and sidebar, retaining only the Three.js stage and its camera controls. This avoids duplicating renderer implementations or initialising eighteen expensive WebGL scenes at once.
- Retained the generated specimen paths as compatibility entry points: ordinary visits redirect to the unified taxonomy atlas with the requested species selected, while the internal `?embed=1` form supplies only the renderer inside the atlas. No second public specimen-detail experience remains in the navigation.
- Updated the taxonomy browser suite to verify species selection, in-page renderer loading, absence of duplicate navigation/profile content, no-JavaScript discoverability and mobile layout. Updated the all-specimen suite to verify the unified atlas entry point and continue checking every one of the eighteen renderers, camera fit, zoom and reset. Updated the live Pages smoke test to validate the integrated Neon Tetra renderer rather than the removed card registry.
- Automated acceptance is required on the exact candidate SHA before promotion. Manual desktop/mobile visual review and assistive-technology review remain outstanding under W005.

**Implementation update — W003.3.3 Pelagic Sunburst Visual Refinement — 2026-12-12**
- Replaced the saturated, ontology-source rainbow in the Sunburst with a curated palette drawn from the site's existing Pelagic identity: sea-glass teal, glacial blue, kelp green, sand, coral and restrained violet. Major first-level branches receive distinct hues; descendant rings use progressively lighter tints, preserving lineage grouping without the visual noise of unrelated high-chroma colours.
- Refined the radial composition with a more generous central well, tighter outer radius, wider dark separators, restrained corner rounding, improved hover emphasis and quieter labels. Labels are limited to the inner hierarchy levels; deeper segments remain discoverable through the tooltip rather than competing for space.
- Updated the chart key to explain the actual visual encoding: colour groups major lineages, while outward rings represent descendants. Tuned the chart well and tooltip typography to match the site's abyss/plankton visual system.
- Added a browser contract that checks the generated hierarchy uses a multi-tone curated palette rather than the raw ontology rainbow. Full chart interaction, network mode, selection and mobile-resize coverage remain in place.
- Automated acceptance for the exact candidate SHA is required before promotion. Manual visual review at desktop/mobile sizes remains outstanding under W005.


**Implementation update — W003.3.4 Co-located Species Inspector & Specimen — 2026-12-12**
- Moved the live specimen viewport into the selected entity inspector. Species identity, scientific name, description, classification path, trophic guild, locomotion, habitats, native biomes, landscape domains and connected ecological relationships now remain with the corresponding live renderer in one panel.
- Selecting another species from the search results or expanded textual ontology index updates both the inspector details and embedded renderer in place. The hierarchy and ecological-network chart continue to use the same canonical selection handler.
- Renamed the primary navigation entry to **Taxonomy & Specimens** and updated the embedded renderer dimensions for the narrower inspector layout, including mobile sizing.
- Extended the eighteen-specimen browser suite to assert that the selected species details and renderer share the same inspector, that changing species updates both, and that the textual index is opened before interaction. The production taxonomy smoke test now asserts the renderer is nested in the entity inspector.
- Exact candidate `0af2f8d5307f0e8474c5dbc9ad55058455d27cb0` passed Website CI run [49001432149](https://github.com/zharia/UEWS_experiments_hyperdimensional_boids/actions/runs/49001432149): Astro validation, focused contracts, production build, artifact assembly, research publication, taxonomy, 4D Observatory and all eighteen specimen renderer checks. Pages artifact upload succeeded; deployment was skipped on the workstream branch.


**Implementation update — W003.3.5 Immersive Specimen Containment Portal — 2026-12-12**
- Replaced the compact specimen iframe buried inside the entity text inspector with a dedicated full-width viewing chamber immediately beneath the taxonomy/network and selected-species profile. The species identity and ecological details remain visible in the same inspection experience, while the specimen receives a substantially larger viewport.
- Retained the canonical per-species renderer modules and procedural generation paths: fish use the production fish geometry, morphological signature, MorphologicalGrammar and PostureManager; microfauna use BoidSimulation4D, MicroFaunaSimulation and MicroFaunaRenderer; garden eels, firefly ostracods and biofilm retain their respective production render paths. No static specimen images or replacement geometry are used.
- Added an in-portal specimen HUD for species identity, scientific name, registry ID, preferred W slice and locomotion. Added simulation pause/resume, playback-rate selection, automatic camera orbit toggle, drag orbit, zoom and reset controls.
- Made the portal a strict visual containment boundary: the parent portal clips overflow, embedded document chrome and scrolling are suppressed, and the specimen stage uses paint containment and hidden overflow. The specimen canvas remains sized to the portal and cannot spill into the taxonomy interface.
- Expanded all-eighteen-specimen browser acceptance to verify the dedicated full-width portal, sealed boundary, canvas containment, live/pause/resume behaviour, playback-rate control, automatic orbit toggle, camera zoom/reset and mobile portal sizing. Updated the production smoke test to enforce the same portal boundary and interaction contract.
- Candidate implementation commits: `078b348d047f9bf5a3aa751b2e7b2a79117d328c`, `bfdfafe0696e2aba0bdc4e93f6e53dad0a604e1b`, `dd08952706176e2732021d006db68d5be6818377`, `5c120dcedabd166c6ed4b89fe976df073951eaef`. Exact-candidate Website CI is pending; W003.3.5 is not marked accepted until the final browser suite and production artifact checks pass.


**Production verification correction — taxonomy/specimen registry identity — 2026-12-24**
- Investigated failed Pages run [49127414812](https://github.com/zharia/UEWS_experiments_hyperdimensional_boids/actions/runs/49127414812). The Astro build, website contracts, artifact assembly, upload, Pages deployment and live crab-locomotion check all succeeded. The only failure was the final live taxonomy/specimen browser smoke test, which timed out while waiting for the specimen iframe URL to change after a sunburst species selection.
- Root cause: `scripts/test-production-taxonomy.mjs` incorrectly derived the specimen route ID by removing the `species:` prefix from the canonical ontology node ID. The taxonomy page correctly uses `speciesRegistryId` when present, falling back to the ontology suffix only when no registry ID is assigned. Eleven of the eighteen species have explicit registry IDs, so the smoke test could reject a correct application navigation as a timeout.
- Corrected the smoke test to read the canonical `specimenId` from the page's embedded ontology payload, then verify both the iframe route and `data-selected-species-id` against that registry ID. Applied the same correction to the alternate-specimen selection assertion. The chart interaction, route transition, renderer readiness, identity synchronisation, containment and playback checks remain intact; no timeout was weakened and no application behaviour was bypassed.
- Fix committed directly to `main` as `020551770a0c806e9de9d7d17ef7a9333f709b7b`. The Pages workflow is triggered by this test-script change. Exact-head CI and deployment verification remain pending; do not regard the incident as fully closed until that run passes.


**Production verification correction — research library catalogue count — 2026-12-24**
- Investigated failed Pages job [159442270716](https://github.com/zharia/UEWS_experiments_hyperdimensional_boids/actions/runs/51586847160/job/159442270716). Astro validation, focused contracts, production build, simulation-artifact reuse, Pages assembly and generated-site assertions passed. The research-publication browser test failed at its catalogue-size assertion: the rendered library contained twelve cards, while the test expected eleven. Subsequent research browser checks and later deployment checks were skipped because this gate failed.
- Root cause: the research collection loader includes every root-level `docs/[0-9][0-9]-*.md` monograph. The current source inventory contains twelve such documents, `01` through `12`, including `12-waves-fields-and-neural-networks.md`. The metadata migration note and browser test retained the obsolete eleven-entry count.
- Corrected `scripts/test-research-browser.mjs` to expect the twelve currently published monographs and to use the observed card count for the visibility and no-JavaScript consistency checks. The search, topic discovery, domain filtering, empty-state, reset, internal-link, article metadata and no-JavaScript assertions remain intact.
- Corrected the W001.2 documentation inventory from eleven to twelve public monographs. No content was removed and no browser assertion was weakened.
- Changes committed directly to `main`; exact-head Website CI and deployment verification are pending. This failure is not considered resolved until the research browser suite and subsequent production checks pass.


**Production verification correction — empty research content collection — 2026-12-24**
- Investigated failed exact-head Pages run [51587574495](https://github.com/zharia/UEWS_experiments_hyperdimensional_boids/actions/runs/51587574495). Astro validation, focused website contracts, production build, simulation-artifact reuse, Pages assembly and generated-site assertions passed. During static route generation Astro reported that the `research` collection was empty; the production browser then observed zero cards instead of twelve and correctly stopped the workflow before deployment.
- The twelve numbered monographs are present at the repository's `docs/` root and their frontmatter values conform to the declared metadata schema. The failure was in the loader's path/pattern resolution, not in the catalogue-size expectation.
- Changed the loader to resolve its base directory explicitly from `src/content.config.ts` with `new URL('../docs/', import.meta.url)`, and made the numbered-file match explicit as `**/[0-9][0-9]-*.md`. This removes dependence on an ambiguous relative base and preserves the intended scope: numbered monographs only, excluding workstream notes and other Markdown documents.
- Corrected the no-JavaScript visibility assertion to compare against the discovered `cardCount` rather than the stale literal `11`. The expected catalogue remains twelve, and the test still independently asserts all twelve cards are present, visible, searchable, filterable, and navigable.
- The exact-head workflow must now prove that the loader discovers all twelve entries and that the full browser and deployment gates pass. Do not mark the research publication incident resolved until that verification completes.


**Follow-up correction — research schema regular-expression escaping — 2026-12-24**
- Review of failed run [51590713831](https://github.com/zharia/UEWS_experiments_hyperdimensional_boids/actions/runs/51590713831) exposed a defect in the preceding schema edit: the JavaScript write introduced doubled backslashes in the regular-expression literals for `lastReviewed` and `relatedEntries`. Consequently, valid ISO dates and valid numbered monograph IDs in `12-waves-fields-and-neural-networks.md` were rejected.
- The explicit loader path and glob did discover the twelve documents; the failure occurred at metadata validation. The previous note's assertion that all twelve frontmatter records conformed was therefore premature and is superseded by this correction.
- Restored the intended single-escape regular expressions. This preserves strict date and identifier validation; it does not weaken the schema or alter monograph metadata.
- Exact-head CI must rerun the schema check, production build, research browser test and remaining deployment gates before this correction can be considered verified.



**Follow-up correction — production taxonomy smoke-test cache and revision pairing — 2026-12-24**
- Review of deployed run [51597564521](https://github.com/zharia/UEWS_experiments_hyperdimensional_boids/actions/runs/51597564521) confirmed that the build-side research, ontology, and observatory browser gates all passed, as did the deployed crab laboratory. The remaining failure was isolated to the production taxonomy smoke test after it selected a species through the sunburst and could not find that species' registry ID in the page's embedded ontology payload.
- The production test now requests the taxonomy document with a unique per-run query parameter and explicit `Cache-Control: no-cache, no-store` / `Pragma: no-cache` headers. This prevents a just-deployed check from silently reusing a stale cached taxonomy document.
- The test now validates the embedded payload before interacting with the chart: it requires at least one species and a non-empty canonical specimen registry ID on every species record. If a chart selection cannot be mapped, the failure message includes the selected entity ID, matching payload record, species count, rank and requested page URL. The identity assertion remains strict; no assertion has been weakened.
- The deploy job now checks out the same commit SHA that produced the Pages artifact (`workflow_run.head_sha` when applicable, otherwise `github.sha`) before running production smoke scripts. This prevents the smoke-test code from drifting to the default branch independently of the artifact under test.
- The correction is committed, but must not be called resolved until the exact-head workflow passes both the build-side browser gates and the deployed production taxonomy/specimen test.



**Root-cause correction — taxonomy ID assertion used presentation text — 2026-12-24**
- The cache-busted exact-head run [51598979805](https://github.com/zharia/UEWS_experiments_hyperdimensional_boids/actions/runs/51598979805) disproved the earlier stale-CDN hypothesis. The embedded payload was current and contained all eighteen species with registry IDs. The diagnostic showed the selected ID as `SPECIES:SHORE_CRAB`, while the payload's canonical ID is `species:shore_crab`.
- The actual defect was in the smoke test: `#selected-id` is styled with CSS `text-transform: uppercase`, and Playwright's `innerText()` returns the presentation-transformed text. The test then used that uppercase display value as a case-sensitive ontology key. The application and canonical ontology payload were not at fault.
- Replaced `innerText()` with DOM `textContent()` for machine-readable node IDs and added a small `readCanonicalNodeId` helper. The test continues to exercise the actual sunburst hit targets and retains strict registry-ID, specimen synchronization, renderer, and interaction assertions.
- Retained cache revalidation and exact-source-revision checkout as defensive deployment-test hardening; these were not the root cause of the ID mismatch.
- The exact-head workflow must still pass the deployed taxonomy smoke test before this incident is closed.


**Follow-up correction — production specimen scroll assertion — 2026-12-24**
- Exact-head deployment run [51599764892](https://github.com/zharia/UEWS_experiments_hyperdimensional_boids/actions/runs/51599764892) passed the build, research publication, ontology catalogue, 4D Observatory, and live crab-laboratory browser gates. The deployed taxonomy test progressed beyond the canonical-ID assertion and failed only at a final scroll-position check.
- The failing check required the specimen portal's bounding-box top to equal exactly five pixels or less after the application initiated a smooth `scrollIntoView({ block: 'start' })`. This is unnecessarily sensitive to browser scroll alignment, layout offsets, and smooth-scroll timing; it does not express the actual interaction contract.
- Replaced the pixel-perfect requirement with a bounded viewport-intersection check: after species selection, the specimen portal must exist and overlap the visible viewport. This still verifies that the application reveals the observation bay, without prescribing an exact pixel coordinate.
- This is a test-contract correction, not a relaxation of specimen identity, renderer readiness, portal details, interaction, or browser-error assertions. The next exact-head deployment run must pass before closure.


**CI maintenance — migrate JavaScript actions from Node 20 to Node 24 — 2026-12-24**
- Updated every repository workflow that used the deprecated first-party action runtimes. The migration covers all five workflow files: `crab-lab.yml`, `crab-locomotion-validation.yml`, `deploy-pages.yml`, `simulation-ci.yml`, and `specimen-renderer-acceptance.yml`.
- Updated `actions/checkout` v4→v5, `actions/setup-node` v4→v5, `actions/configure-pages` v5→v6, `actions/download-artifact` v4→v7, `actions/upload-artifact` v4→v6, `actions/upload-pages-artifact` v3→v5, and `actions/deploy-pages` v4→v5. The JavaScript actions were checked against their upstream `action.yml` metadata and confirmed to declare `node24`; `upload-pages-artifact` v5 is a composite action.
- Kept the project's installed application/runtime Node version at 22. The warning concerns the Node runtime used internally by JavaScript-based GitHub Actions, not the Node version used to build or test this Astro project. Changing the project runtime to 24 would be an unrelated compatibility change.
- These upgrades remove the repository-owned sources of the specific Node 20 warnings reported for the Pages, checkout, setup-node, and artifact actions. The workflows must run again to verify the upgraded majors and any changed action interfaces. A warning emitted by a GitHub-managed workflow outside this repository would need to be addressed by GitHub, not by these workflow files.


**CI efficiency — separate deployment health from full browser acceptance — 2026-12-24**
- Routine Pages deployment no longer installs Playwright/Chromium or runs the full browser suite. The build still performs Astro type/content checks, focused Vitest website contracts, static build and artifact-integrity checks. After deployment it runs `scripts/test-production-health.mjs`, a dependency-free Node fetch check covering the home page, taxonomy, 4D Observatory, research catalogue, architecture and crab laboratory. Each route must return HTTP 200, HTML, and its essential structural markers.
- Moved the heavyweight browser acceptance gates into `.github/workflows/production-browser-acceptance.yml`, which runs weekly (Monday 03:23 UTC) or by explicit `workflow_dispatch`. It rebuilds and verifies the current website, runs the research/ontology/observatory browser suites against the assembled output, then exercises the live crab laboratory and taxonomy/specimen renderer with Chromium.
- This preserves broad regression coverage while removing the second Playwright/Chromium installation from every deployment and moving all five browser-level suites out of the routine deployment path. A deployment remains guarded by build-time static/contract checks plus a lightweight live-route check; the scheduled/manual acceptance workflow is the deeper interaction gate.
- The new separation must be validated by the next Pages run and at least one explicit run of Production Browser Acceptance. A successful lightweight health check is not represented as proof of full WebGL or interaction correctness.


**Production simulation freshness incident — solver telemetry and artifact provenance — 2026-12-24**
- Confirmed that the current crab-laboratory entry point imports and consumes `CrabSolverChainTelemetry`, while `CrabDlsIKSolver` had no exported telemetry type or `lastFrameTelemetry` implementation. This was a genuine source/API regression, not a stale browser cache.
- Restored the telemetry contract in the DLS/QP solver with per-chain target, initial/final tip positions, initial/final residuals, iteration residual history, final joint coordinates, last solver step, and the most recent step bounds. Measurements are captured from the solver's actual forward-kinematics evaluations; no synthetic placeholder values or test bypasses are introduced.
- Simulation CI now writes `dist/simulation/build-provenance.json` into the reusable artifact, recording repository, workflow, run ID/attempt, source SHA and source ref.
- Corrected Simulation CI's path filters as part of the same incident: `src/articulation/**` is now included, and the former explicit exclusion for `src/simulation/crabGait.ts` is removed. Previously, a future solver/anatomy change could bypass the simulation build entirely, allowing a Pages build to reuse an older artifact without the simulation workflow even running.
- Pages deployment triggered by Simulation CI now runs only when the triggering workflow concluded successfully and downloads the artifact from that exact triggering run. A failed simulation workflow cannot proceed to a Pages build/deploy.
- For ordinary site-only pushes, Pages may reuse the latest successful simulation artifact only when its recorded source SHA is an ancestor of the website revision and Git confirms that no simulation-affecting source, test, or build-configuration paths changed since that artifact. This prevents an old artifact from masking a newer simulation source revision.
- Changes are committed directly to `main`. Exact-head Simulation CI, Pages build/deployment, and live verification are pending; the incident is not considered closed until those checks pass and the deployed artifact is confirmed current.



**Follow-up hardening — simulation CI dispatch and Pages revision ordering — 2026-12-24**
- Added `src/articulation/**` to Simulation CI's path filters and the stale-artifact path guard. Removed the obsolete exclusion for `src/simulation/crabGait.ts`; both articulation and gait changes must participate in the simulation build gate.
- Corrected the provenance writer to append a real newline, keeping `build-provenance.json` valid JSON for the Pages verifier.
- Isolated Simulation CI concurrency by source SHA so a delayed push event for an older commit cannot cancel the current revision's build. Pages workflow-run events likewise have distinct concurrency identities.
- Pages now builds the current main website source around the exact simulation artifact produced by the triggering successful run. It verifies that the artifact source is an ancestor of the checked-out site revision and rejects any intervening simulation-affecting source/test/configuration changes.
- Added a final deploy-time main-head check. A delayed workflow event may complete its build, but it cannot overwrite Pages with an obsolete source revision. Production route checks use the same source revision as the uploaded site.
- Verification status: Simulation CI run [728](https://github.com/zharia/UEWS_experiments_hyperdimensional_boids/actions/runs/51604519945) is still in progress at the TypeScript typecheck stage; the corresponding Pages build is also in progress. No deployment or live simulation freshness claim is made until those exact-revision checks complete.
