# Chronos Aquarium — Technical & Research Documentation

This directory provides deep technical documentation of the mathematical models, physical solvers, biological grammars, and rendering architecture powering **Chronos Aquarium**, written for simulation researchers, artificial-life engineers, and WebGL graphics developers.

## Monograph Index

| Document | Scope | Primary Source Modules |
| :--- | :--- | :--- |
| **[01. 4D Spacetime Continuum, Biomes & Differential Terrain](01-4d-spacetime-and-terrain.md)** | Toroidal $w \in [0, 100)$ metric, Hermite biome blending, $C^\infty$ analytical 4D harmonics, Hessian curvature classification, zero-GC keyframe projection, and 16 evolving landmarks | `BiomeField4D.ts`, `Landscape4DField.ts`, `LandscapeGeometry.ts`, `LandscapeProjection.ts`, `geologicalFormations.ts` |
| **[02. Mode-1 Internal Waves, Volumetric Biogeochemistry & Weather](02-hydrodynamics-and-internal-waves.md)** | Garwood et al. (2020) divergence-free Mode-1 linear/WNL/soliton internal waves, Ewing surface slicks, passive vs. depth-keeping plankton guilds, 3D advection–reaction–erosion grid, and 6 weather regimes | `InternalWaveField.ts`, `VolumetricEcologyField.ts`, `UnderwaterWeatherSystem.ts`, `waterSurfaceShader.ts` |
| **[03. Single-Manifold Evo-Devo Morphology & Fish Locomotion](03-evo-devo-morphology-and-locomotion.md)** | 1:1 CPU/GPU Gielis superformula & D'Arcy Thompson deformation on one closed fusiform manifold, Bergmann-Iollo Eq. 24 turning curvature, burst-and-coast pacing, wake-vortex drafting, Lighthill/Strouhal gaits, Kuramoto fireflies, and Verlet jellyfish | `MorphologicalGrammar.ts`, `PostureState.ts`, `fishShaders.ts`, `boids4D.ts`, `microFauna.ts` |
| **[04. GPU Bingham Lava Solver, HDR Post-Processing & Rendering](04-gpu-lava-and-rendering-pipeline.md)** | 4-pass `GPUComputationRenderer` shallow-water Bingham plastic lava & crust solidification, FP16-safe Kelvin encoding, dual-phase bounded flowmaps, tank-bounded Beer-Lambert raymarching, NaN-safe HDR bloom, and away-mode auto zoom-focus vignette, and multi-frequency sand pigmentation | `gpuLavaSimulation.ts`, `screenSpaceDisplacement.ts`, `tankTourDirector.ts`, `surfaceMaps.ts`, `aquariumScene.ts` |
| **[05. Domain Ontology, Cognitive Ecology, Phases & Web Audio](05-cognitive-ecology-ontology-and-audio.md)** | Acyclic taxonomic/trophic knowledge graph, bounded-perception cognitive agents, strict 1:1 identity bridge, emergent antic detection, succession epochs, observer presence model, and 6-layer procedural Web Audio synthesis | `AquariumOntology.ts`, `src/agents/`, `src/antics/`, `src/phases/`, `ObserverModel.ts`, `AcousticSoundscapeEngine.ts` |

| **[06. Simulation Field Reference](06-simulation-field-reference.md)** | Source-derived catalogue of spatial/4D coordinates, environmental and fluid fields, terrain/biome descriptors, organism and phenotype state, cognitive/ecological variables, clocks, acoustics and rendering parameters; includes units, provenance and consumers | `src/types.ts`, `src/space/`, `src/ecology/`, `src/landscape/`, `src/morphology/`, `src/agents/`, `src/rendering/` |
| **[07. Skeletal Articulation, Inverse Kinematics & Terrain Contact](07-skeletal-articulation-and-ik.md)** | Implemented crab Bone/Skeleton rigs with constrained FABRIK, reusable FABRIK/CCD adapter, topology-independent anatomy validation, stance/swing footholds, optional BVH terrain contact and shrimp abdominal bones; records remaining integration gaps | `src/articulation/`, `microFaunaRender.ts`, Three.js, `@upf-gti/ikthree`, `three-mesh-bvh` |

| **[11. First-Person Organism Immersion Camera](11-first-person-immersion-camera.md)** | Organism-attached camera frame conversion, bounded mouse-look, render-transform coupling, low-speed orientation retention and simulation/presentation separation | `firstPersonCamera.ts`, `aquariumScene.ts`, `OrganismDossierCard.tsx` |
| **[12. Waves, Fields, and Neural Networks](12-waves-fields-and-neural-networks.md)** | Cross-cutting summary of all wave models, continuous/discrete/SDF/signal/latent fields, and the explicit absence of neural networks with a mapping to the deterministic and heuristic systems used instead | `InternalWaveField.ts`, `VolumetricEcologyField.ts`, `EnvironmentalField.ts`, `AnalyticSDF.ts`, `LatentState.ts`, `boids4D.ts` |

## Development Programme & Architecture Audits

The staged evolution plan is maintained in **[Development Roadmap](DEVELOPMENT_ROADMAP.md)**. The separate **[PI-CA-001 Deterministic Cross-Simulation Organism Migration](PROGRAM_INCREMENT_CA001.md)** defines the bounded simulation-federation golden path and its HyrxWASM AMQP 0-9-1 companion work. It defines eight milestones (M0–M7), each divided into bounded sprints with explicit deliverables and acceptance criteria. **[Gemini Development Instructions](../GEMINI.md)** defines the one-sprint-at-a-time execution protocol for Google AI Studio.

- **[M0.1 System Inventory & Capability Matrix](architecture/system-inventory.md)** — Verified runtime lifecycle, state ownership, test coverage inventory, and documentation-vs-code audit.
- **[M0.2 Baseline Performance Profile & Workload Fixtures](architecture/baseline-profile.md)** — Reproducible small/nominal/stress fixtures, non-contaminating harness, per-subsystem CPU timings, neighbor-query breakdown, and memory telemetry.
- **[M0.3 Scientific & Numerical Model Register](research/model-register.md)** — Equations, units/scales, boundary conditions, integration schemes, emergent-vs-scripted ledger, and numerical stability & conservation audit across core models.

## Website publication programme\n\nThe public Astro/GitHub Pages site has a dedicated website-only delivery plan: **[Website Research Publication Workstream](WEBSITE_RESEARCH_PUBLICATION_WORKSTREAM.md)**. It covers the research publication system, ontology explorer, scientific demonstration laboratories, architecture communication, research identity and publication-quality requirements. It does not author or validate simulation implementation.\n\n## Scientific & Literature References

- **Garwood, J. C., Musgrave, R. C., & Lucas, A. J. (2020)** — *Life in Internal Waves*, Oceanography 33(3):38–49 ([`reference/33-3_garwood-Life in Internal Waves.pdf`](../reference/33-3_garwood-Life%20in%20Internal%20Waves.pdf))
- **Bergmann, M., & Iollo, A. (2010)** — *Modeling and Numerical Simulations of Fish-Like Swimming* ([`reference/Bergmann-Modeling and numerical simulations of fish likeswimming.pdf`](../reference/Bergmann-Modeling%20and%20numerical%20simulations%20of%20fish%20likeswimming.pdf))
- **Submarine Basaltic Lava & Bingham Levee Model** — [`reference/lava_model.md`](../reference/lava_model.md)


## Crab locomotion research programme

- **[Crab Locomotion Research & Validation Workstream](CRAB_LOCOMOTION_RESEARCH_WORKSTREAM.md)** — Dedicated CRAB-0–CRAB-6 milestones and sprints covering evidence reconciliation, anatomy, joint mechanics/IK, empirical gait kinematics, sensory contact, biological validation and research release.
- **[Crab anatomy and locomotion audit](08-crab-anatomy-locomotion-audit.md)** — Current implementation audit and known anatomical/kinematic defects.
- **[Crab locomotion verification contract](09-crab-locomotion-verification-contract.md)** — Executable acceptance requirements and evidence needed for release.
- **[Crab literature-derived specification](10-crab-locomotion-literature-specification.md)** — Species-scoped requirements, evidence hierarchy and implementation compliance ledger.
- **[Carcinus kinematic evidence register](../reference/literature/carcinus-kinematics-evidence-register.md)** — Source methods, measured ROM/posture, representative gait-trace limits, load-dependent joint roles and contact-sensory evidence boundaries.
- **[CRAB-W systematic resolution process](research/crab-resolution-process.md)** — Gated QP/CCD development, workspace feasibility and BM coordinate ablation protocol.
- **[Crab research corpus](../reference/literature/README.md)** — Primary papers, reviews, algorithm references and source links.


- **[CRAB-0.1 Runtime Baseline](research/crab-runtime-baseline.md)** — Source-traced anatomy and solver topology, validator coverage, exact CI results, diagnostic isolation of constrained versus unconstrained CCD, and unresolved acceptance failures.

- **[Crab joint-angle calibration](research/crab-joint-angle-calibration.md)** — Separates anatomical neutral, measured ROM, operational solver bounds and context-dependent preferred posture; records current asymmetric offsets and their evidence limitations.
