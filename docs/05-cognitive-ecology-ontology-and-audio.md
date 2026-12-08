# Domain Ontology, Cognitive Ecology, Succession Phases & Procedural Web Audio

This document explains how symbolic biological knowledge, bounded cognitive agents, emergent episode detection, ecosystem succession, and real-time acoustic synthesis fit together without breaking simulation-renderer separation.

---

## 1. Domain Ontology & Ecological Knowledge Graph (`src/ontology/AquariumOntology.ts`)

Chronos Aquarium formalizes its entire biosphere and geosphere inside an acyclic, runtime-validated knowledge graph (`AquariumOntology`):

- **Taxonomic Hierarchy**: Spans `root` (`chronos:biosphere`) $\to$ `domain` (`eukarya`, `bacteria`, `geosphere`) $\to$ `kingdom` $\to$ `phylum` $\to$ `class` $\to$ `order` $\to$ `family` $\to$ `genus` $\to$ `species` $\to$ `morphology` / `lineage`.
- **Unified Coverage**: Resolves every schooling and pelagic fish, all 8 non-boid marine orders, all 7 coral growth forms, all 6 seaweed growth forms, all 6 anemone morphologies, benthic micro-fauna, biofilm, plant genome lineages, 4D biomes, and abiotic geological features.
- **Typed Ecological Relations**: Encodes weighted trophic and habitat edges (`grazes-on`, `preys-on`, `filter-feeds-on`, `scavenges-on`, `hosts-symbiont`, `chemosynthesizes-from`, `cleans`, `shelters-in`, `anchors-on`, `inhabits-biome`, `couples-to-landscape`).
- **Graph Validation & Queries**: `AquariumOntology.validate()` checks parent integrity, relation endpoint integrity, and cycle freedom; `getLineageSummary()`, `getTaxaByBiome()`, `getTaxaByTrophicGuild()`, and `getOutgoingRelations()` power both the **Organism Dossier** and the **Ecosystem Inspector (`E`)** browser.

---

## 2. Non-Omniscient Cognitive Agents & 1:1 Identity Bridge (`src/agents/`, `src/rendering/aquariumScene.ts`)

Fish and mobile fauna are governed by **bounded-rationality `EcologicalAgent` minds** rather than global omniscient scripts:

- **Bounded Perception**: Each agent queries only organisms, food, currents, shelters, and acoustic events inside its physical sensory radius and bearing cone.
- **Internal Drives & Episodic Memory**: Tracks metabolic energy, hunger, fear, curiosity, social trust, and recent encounters—producing natural hesitation, reef crevice inspection, cleaning-station mutualism, and startle recovery.
- **Strict 1:1 Identity Bridge (`bridgeEcologicalStateToBoids`)**: Authoritative agent states propagate into physical `Boid4D` steering parameters strictly via matching organism string identifiers (`agent.id === boid.id`), explicitly forbidding fragile array-index or modulo alignment. Unmatched entities are tracked cleanly in `IdentityBridgeStats`.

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
