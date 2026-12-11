# Domain Ontology, Cognitive Ecology, Succession Phases & Procedural Web Audio

This document explains how symbolic biological knowledge, bounded cognitive agents, emergent episode detection, ecosystem succession, and real-time acoustic synthesis fit together without breaking simulation-renderer separation.

---

## 1. Domain Ontology & Ecological Knowledge Graph (`src/ontology/AquariumOntology.ts`)

Chronos Aquarium formalizes its entire biosphere and geosphere inside an acyclic, runtime-validated knowledge graph (`AquariumOntology`):

- **Taxonomic Hierarchy**: Spans `root` (`chronos:biosphere`) $\to$ `domain` (`eukarya`, `bacteria`, `geosphere`) $\to$ `kingdom` $\to$ `phylum` $\to$ `class` $\to$ `order` $\to$ `family` $\to$ `genus` $\to$ `species` $\to$ `morphology` / `lineage`.
- **Unified Coverage**: Resolves every schooling and pelagic fish, all 8 non-boid marine orders, all 7 coral growth forms, all 6 seaweed growth forms, all 6 anemone morphologies, benthic micro-fauna, biofilm, plant genome lineages, 4D biomes, and abiotic geological features.
- **Typed Ecological Relations**: Encodes weighted trophic and habitat edges (`grazes-on`, `preys-on`, `filter-feeds-on`, `scavenges-on`, `hosts-symbiont`, `chemosynthesizes-from`, `cleans`, `shelters-in`, `anchors-on`, `inhabits-biome`, `couples-to-landscape`).
- **Graph Validation & Queries**: `AquariumOntology.validate()` checks parent integrity, relation endpoint integrity, and cycle freedom; `getLineageSummary()`, `getTaxaByBiome()`, `getTaxaByTrophicGuild()`, and `getOutgoingRelations()` power both the **Organism Dossier** and the **Ecosystem Inspector (`E`)** browser.

### 1.1 Causal Coupling Audit: Declared Relations vs. Runtime Outcomes (`src/ontology/CausalCouplingAudit.ts`)

Sprint **M3.1** traced all **44 declared `OntologyRelation` edges** in `AquariumOntology` against executable runtime paths and surfaced per-edge audit status in the **Ecosystem Inspector (`E`)** Domain Ontology tab:

- **No Simulation Loop Queries `AquariumOntology` Edges**: Simulation kernels (`EcologySimulation`, `BoidSimulation4D`, `MicroFaunaSimulation`) never read `AquariumOntology` relations at runtime. Active ecological mechanisms execute through parallel state (`SpeciesRegistry`, `ResourceSystem`, `HabitatManager`, `BehaviourSystem`, `AnticScheduler`).
- **Classification Summary (44 Declared Edges)**:
  - **`behaviourally_active` (`0 / 44` exact ontology edges)**: While **complete causal loops** demonstrably run end-to-end on `food_pellet` and `detritus` (`ResourceSystem` $\to$ `PerceptionSystem` $\to$ `BehaviourSystem` `'feed'` $\to$ `ResourceSystem.consume()` $\to$ `0.08x nutrients` field excretion + `EcologicalAgent.consumeFood` energy replenishment $\to$ survival vs. starvation `DEATH` + `detritus` spawn, and mature `COURTSHIP_DISPLAY -> REPRODUCTIVE_SPAWNING -> handleAgentReproduction` population growth), **no declared trophic edge in `AquariumOntology` executes cleanly end-to-end without a gap**.
  - **`partial` (`23 / 44` edges)**:
    - *Biofilm Grazers/Scavengers (`nerite_snail`, `golden_guppy`, `hermit_crab` $\to$ `biofilm_periphyton`, `3` edges)*: `SpeciesRegistry` lists `'biofilm_patch'`, `ResourceSystem` seeds `biofilm_rock_center` (`biofilm_patch`), and `EcologySimulation` consumes `'biofilm_patch'` once already in `'feed'` mode—**however**, `BehaviourSystem.generateCandidates` (`src/agents/behaviour/BehaviourSystem.ts:208`) filters for `r.type === 'biofilm'` instead of `'biofilm_patch'`, preventing `biofilm_patch` alone from initiating foraging until fixed in M3.2.
    - *Unspawned Benthic Taxa (`mystery_snail`, `shore_crab` $\to$ `biofilm_periphyton`, `2` edges)*: Defined in `SpeciesRegistry` and visually active in `MicroFaunaSimulation` (glass cleaning / wafer foraging), but 0 cognitive agents spawn by default and visual feeding does not affect energy or survival.
    - *Habitat Shelter Preferences (`neon_tetra -> tracheophyta`, `bioluminescent_tang -> scleractinia`, `hermit_crab -> gastropoda`, `3` edges)*: `HabitatManager` cover density and `SpeciesRegistry` habitat suitability drive cognitive migration (`neon_tetra`/`bioluminescent_tang`), and startled meso boids seek cavern/shipwreck `shelterZones` (`BoidSimulation4D`), yet physical seagrass/coral meshes (`SeaweedEcosystemManager`, `CoralEcosystemManager`) and gastropod snail shells remain uncoupled from shelter availability or boid refuge.
    - *4D Biome & Lava Presence (`13 inhabits-biome` + `2 volcano/abyssal couples-to-landscape`, `15` edges)*: Fish spawn biased toward `getSpeciesBiomeCenter(w)`, firefly flash intensity scales by `biome.fireflyScale`, sessile flora/fauna scale visual emergence via `computeWPresence`, and `GpuLavaSimulation` scales vent drive by `volcanoPresence`/`abyssalGlow`—**none** enforce authoritative `EcologySimulation` survival, metabolism, or terrain deformation boundaries.
  - **`metadata_only` (`21 / 44` edges)**:
    - *Predation (`5` edges: `titan_discus`, `sea_nettle`, `syngnathiformes` $\to$ `firefly_ostracod`; `azure_discus`, `sepiida` $\to$ `ghost_shrimp`)*: Macro discus only disperse fireflies via hydrodynamic wake (`BoidSimulation4D.updateFireflies`); zero predation mortality, removal, or energy gain exists anywhere in runtime.
    - *Diet & Cleaning Mismatches (`bioluminescent_tang -> chlorophyta`, `ghost_shrimp -> titan_discus / celestial_ray`, `3` edges)*: `bioluminescent_tang` `preferredFoodTypes` exclude `'vegetation_frond'` and default `ResourceSystem` has zero kelp fronds; `MicroFaunaSimulation` cleaner shrimp explicitly skip `fish.regime === 'macro_pelagic'` (so shrimp clean only meso fish, while macro giants are cleaned by meso fish at `archPortal`).
    - *Suspension/Filter Guilds, Symbioses, Anchoring & Riftia Hydrothermal Coupling (`13` edges)*: Purely symbolic taxonomic descriptors or independent procedural/shader animations (`nudibranchia`, `comatulida`, `ophiurida`, `salpida`, `garden_eel`, `valvatida`, `hosts-symbiont`, `chemosynthesizes-from`, `anchors-on`, `submarine_lava_flow -> annelida`).

| Audit Classification | Count | Runtime Provenance | Authoritative Simulation Outcome |
| :--- | :---: | :--- | :--- |
| **Behaviourally Active** (exact ontology pair) | **0** | — | *(Complete causal loops currently execute via `food_pellet` and `detritus` in `EcologySimulation`, not via declared ontology pairs)* |
| **Partial** | **23** | `authoritative_ecology` / `boids_kinematics` / `microfauna_behaviour` / `presentation_only` | Partial mechanism runs (opportunistic `biofilm_patch` consumption when already feeding, `VEGETATION`/`CAVE_SHELTER` suitability, 4D `w` spawn/flash scaling), but blocked filter (`'biofilm'` vs `'biofilm_patch'`) or missing demographic closure prevents full loop execution |
| **Metadata-only** | **21** | `none` (or wake/meso-only mismatch) | Zero survival, mortality, biomass depletion, or energy coupling (`preys-on`, `filter-feeds-on`, `hosts-symbiont`, `chemosynthesizes-from`, `anchors-on`, `ghost_shrimp -> macro_pelagic`, `bioluminescent_tang -> chlorophyta`, `lava -> annelida`) |

---

## 2. Non-Omniscient Cognitive Agents & 1:1 Identity Bridge (`src/agents/`, `src/rendering/aquariumScene.ts`)

Fish and mobile fauna are governed by **bounded-rationality `EcologicalAgent` minds** rather than global omniscient scripts:

- **Bounded Perception**: Each agent queries only organisms, food, currents, shelters, and acoustic events inside its physical sensory radius and bearing cone.
- **Internal Drives & Episodic Memory**: Tracks metabolic energy, hunger, fear, curiosity, social trust, and recent encounters—producing natural hesitation, reef crevice inspection, cleaning-station mutualism, and startle recovery.
- **Strict 1:1 Identity Bridge (`bridgeEcologicalStateToBoids`)**: Authoritative agent states propagate into physical `Boid4D` steering parameters strictly via matching organism string identifiers (`agent.id === boid.id`), explicitly forbidding fragile array-index or modulo alignment. Unmatched entities are tracked cleanly in `IdentityBridgeStats`.

### 2.1 Bounded Trajectory & Authoritative State Inspector (`src/inspection/TrajectoryInspector.ts`)

Both the live **Organism Dossier** (`OrganismDossierCard`) and the **Agent Cognition** tab (`EcosystemInspectorModal`) inspect simulation state read-only through `TrajectoryInspector`, explicitly separating stored simulation quantities from derived calculations:

- **Bounded Typed-Array Ring Buffer (`TrajectoryRingBuffer`)**: Pre-allocates fixed `Float64Array`/`Float32Array` slots up to `MAX_TRAJECTORY_CAPACITY = 512` (configurable capacity `[16, 512]`, default `120`; configurable sampling interval `[0.05s, 5.0s]`, default `0.25s`; bounded entity table of `16` recent organisms). Sampling writes in-place with zero per-frame allocations and feeds a pre-allocated 3D `THREE.Line` trajectory ribbon (`AquariumSceneManager`).
- **Observed (Authoritative) Fields**: `x, y, z, w`, velocity `(vx, vy, vz, vw)`, metabolic `energy`, `health`, `basalMetabolicRate`, internal `drives` (`hunger`, `fear`, `curiosity`, `rest`, `exploration`, `socialisation`, `territoriality`), stored perception radii (`visualRadius`, `auditoryRadius`, `fieldOfViewDeg`, `latentSensitivity`, flocking `neighborRadius`, `foodSenseRadius`), and `behaviour.mode` / `reason`. Unbridged meso boids explicitly report metabolic energy and cognitive drives as unavailable rather than mislabeling synthetic proxies.
- **Derived (Computed) Fields**: Speed $\|v\|_3$, 4D norm $\|v\|_4$, unit heading $(h_x, h_y, h_z)$ and azimuth/pitch angles, turbidity-attenuated `effectiveVisualRadius`, weighted 4D perception cutoff (`effectiveWeightedWCutoff`), toroidal `sliceDeltaW`, synthetic swim-phase satiation proxy (`syntheticEnergyFallback` when unbridged), and buffered trajectory metrics (`pathLength3D`, `netDisplacement3D`, toroidal `toroidalSpanW`, `tortuosityIndex`, `meanSpeed`).

### 2.2 Interaction Graph & Causal Explanation (`src/inspection/InteractionGraph.ts`)

Both the **Organism Dossier** (`OrganismDossierCard`) and the **Ecosystem Inspector** (`EcosystemInspectorModal` `agents` and `history` tabs) provide read-only causal diagnosis grounded strictly in implemented simulation gates:

- **Perception Gate Breakdown (`evaluatePerceptionGates`)**: Mirrors `PerceptionSystem.canPerceive` and reports exact pass/block results for 3D sensory reach (`distance3D` vs. turbidity-attenuated `effectiveVisualRadius` and `auditoryRadius`), 4D toroidal `weightedDeltaW <= 14.0`, and vision-cone bearing (`fovDot >= cos(fov / 2)` vs. omnidirectional `lateral_line` bypass).
- **Decision, Cooldown & Reproductive Gates**: Displays `BehaviourSystem.lastDecisionTrace` (top candidate scores, `hysteresisHeld` lock window `< 2.5s` / `+0.25` threshold), `startleCooldown`, drive thresholds, and `EcologicalAgent.canReproduce` criteria (`lifecycle`, `minEnergyToReproduce`, `recoveryInterval`, `health >= 65%`). Runtime links (`runtime_observed`) are visually and structurally separated from `AquariumOntology` relations (`ontology_declared`).
- **End-to-End Episode Tracing (`buildLedgerEpisodeExplanation`)**: Connects `EcologicalEventLedger` records (`FEEDING`, `REPRODUCTION`, `DEATH`, `LIFECYCLE_TRANSITION`, `ANTIC_MANIFESTED`, `ANTIC_COMPLETED`, `PHASE_CHANGED`) back to involved `participants`, sampled habitat/environmental fields (`nutrients`, `oxygen`, `temperature`, `illumination`, `turbidity`), evaluated `gates`, and the 5-stage trace pipeline (`Perception -> Gates -> Decision -> State Change -> Event Record`), paired with a toggleable, pre-allocated 3D `THREE.LineSegments` perception-link overlay on `AquariumSceneManager`.

### 2.3 Population & Spatial Field Diagnostics (`src/inspection/PopulationFieldDiagnostics.ts`, `src/rendering/fieldDiagnosticOverlay.ts`)

The **Ecosystem Inspector (`E`)** `populations` and `fields` tabs read authoritative population and spatial-field state on demand without altering simulation evolution:

- **Taxon, Trophic Guild & Diversity Telemetry**: `buildPopulationDiagnostics` excludes `dead` records from live-cohort counts, resolves ontology trophic guilds via `AquariumOntology`, tracks species-weighted `cohortBiomassTotal` transparently alongside `PhaseTransitionEngine`'s heuristic biomass, computes quantiles (`min`, `p10`, `median`, `p90`, `max`) and 5-bin histograms for biomass and energy, and reports Shannon $H$, Pielou $J$, Simpson $1 - D$, and Hill $N_1$ diversity plus succession dwell/hysteresis gates and per-habitat cover density. Unbridged `BoidSimulation4D` and `MicroFaunaSimulation` cohorts are summarized in separate explicit blocks rather than merged into cognitive agent counts.
- **14-Channel Field Summaries & Zero-Overhead 3D Overlay**: `buildFieldDiagnosticsReport` summarizes all 7 `DiscreteEnvironmentalFieldGrid` channels and all 7 `VolumetricEcologyField` channels (XY vertical slices and XZ benthic planes). `FieldDiagnosticOverlay` pre-allocates reusable GPU textures (`visible = false` by default) and skips all extraction, allocation, and uploads behind a single boolean gate when disabled.

---

## 3. Emergent Antics, Succession Phases & Observer Model

- **Episodic Antics (`src/antics/`)**: A salience evaluator (`AnticSalience`) detects meaningful emergent interactions—bait-ball schooling compression, predator-prey pursuits, cleaning-station symbiosis, curious glass inspection—and promotes cohesive `AnticScene` episodes into the inspectable **Causal Event Ledger** (`E`).
- **Succession Phase Engine (`src/phases/`)**: Macro-ecological telemetry (biomass balance, species diversity, habitat stability, algae/coral equilibrium) drives transitions across five ecosystem epochs:
  `GENESIS` $\to$ `COLONISATION` $\to$ `ESTABLISHMENT` $\to$ `DIVERSIFICATION` $\to$ `EQUILIBRIUM`.
- **Observer Presence Model (`src/observer/ObserverModel.ts`)**: Distinguishes `INTERACTING`, `WATCHING`, `INACTIVE`, `PRESENT`, and `ABSENT`. Crucially, simulation physics, ecology, and persistent idle-time catch-up (`EcologySimulation.catchUpIdleTime`) run independently of UI visibility, while throttling non-essential screen-space wake computations when the window is blurred.

---

## 4. Six-Layer Procedural Web Audio (`src/audio/AcousticSoundscapeEngine.ts`)

To preserve zero external asset dependencies, all sound is synthesized live using Web Audio API noise buffers, resonant biquad filters, dynamics compression, and spatial panning:

| Layer | Acoustic Role | Synthesis Technique |
| :--- | :--- | :--- |
| **Layer 0** | Environmental Bed | Continuous Paul Kellet pink-noise buffer through warm low-pass filtering |
| **Layer 1** | Water Dynamics | Band-limited laminar current murmur modulated by flow velocity + bubble oscillators |
| **Layer 2** | Biological Texture | Subtle stochastic micro-clicks, snail radula grazing, and crustacean scuttles |
| **Layer 3** | Spatial Projection | Stereo `StereoPannerNode` azimuth + distance attenuation + underwater low-pass roll-off |
| **Layer 4** | Discrete Events | Feeding strikes, airstone bursts, glass taps, distant squall thunder, caldera rumbles |
| **Layer 5** | Antic Shimmers | Restrained harmonic/chime swells triggered on high-salience ecological episodes |

Audio initializes lazily on the first user gesture and routes through a soft-knee `DynamicsCompressorNode` for fatigue-free ambient listening.
