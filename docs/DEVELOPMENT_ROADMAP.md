# Chronos Aquarium — Evolution Roadmap

Purpose: evolve Chronos Aquarium into a reproducible, inspectable laboratory for emergent behaviour in higher-dimensional artificial ecosystems.

Execution model: milestones contain bounded sprints. Gemini executes one sprint at a time, validates it, updates documentation, reports evidence, and stops. This is not permission for a wholesale rewrite.

## Strategic direction

The repository already documents substantial systems for continuous 4D space, toroidal w-distance, biome transitions, cognitive agents, metabolic drives, trophic ontology, succession phases, environmental fields, causal episodes, and advanced rendering. The next stage is not feature-count inflation. It is to establish that these systems are coherent, causally coupled, measurable, reproducible, and scientifically interrogable.

The intended result is a living laboratory for emergent behaviour in higher-dimensional systems, with the real-time aquarium as its instrument panel.

## Non-negotiable principles

1. Audit before implementation. Classify each capability as implemented and tested, implemented but weakly tested, partial, visual-only, or absent.
2. Simulation state is authoritative; rendering is a projection. HUD visibility, camera state, rendering quality, and frame rate must not silently alter ecological outcomes.
3. Keep w (fourth spatial coordinate), simulation time (integration clock), and wall-clock time (external scheduling input) distinct.
4. Every equation must identify variables, units or normalized scales, boundary conditions, numerical method, and testable consequences. Label heuristics as heuristics.
5. Measure before optimizing. Profile before introducing workers, GPU compute, data-oriented rewrites, or dependencies.
6. Treat seeded runs, explicit configuration, state capture, and experiment metadata as core capabilities.
7. Preserve existing controls, visual identity, and GitHub Pages deployment unless a sprint explicitly justifies a change.
8. One sprint at a time. Work on the established workstream branch; batch incremental changes and promote only significant, acceptance-tested milestones to `main`. Run focused checks during development; manually dispatch the full Simulation CI workflow against the exact milestone candidate before promotion. Automatic full CI runs on `main`/`master`, not every workstream push. Avoid routine branch reconciliation and do not open pull requests unless explicitly requested.
9. Do not adopt speculative dependencies. OpenVDB is a native sparse-volume technology, not a drop-in browser TypeScript dependency. Browser field work should first evaluate sparse typed-array bricks or another web-compatible representation. Consider OpenVDB only for a justified native/offline pipeline.



### Fish fixed-step integration and render interpolation (implemented 2026-12-10)

- Added `FixedStepAccumulator` and moved `BoidSimulation4D.update()` onto fixed 1/60-second steps. The scene still accepts a clamped shared `simDt`; the accumulator retains its fractional remainder and never passes a variable delta into fish physics.
- The aquarium captures previous fish positions immediately before each authoritative step and interpolates only the InstancedMesh presentation transform using the accumulator remainder. Interpolated coordinates are never written back to `Boid4D`, neighbour queries, ecology, or event logic.
- New organisms without history render at their spawn state. Large position discontinuities (over 6 world units per fixed step) snap to the current state rather than interpolating across a teleport/respawn. Pause renders exact current state; resume re-anchors history to prevent a backwards visual jump.
- The 50 ms scene frame cap is unchanged. With that cap and a 1/60-second step, the four-step per-frame budget is above the maximum expected work; the accumulator still retains backlog rather than silently dropping it if future callers exceed that bound.
- Tests: `tests/fixed_step_accumulator.test.ts` covers 30/60/120 Hz equivalence, fixed callback deltas, fractional remainder, bounded-step backlog retention, invalid input, and reset. `tests/position_interpolation.test.ts` covers interpolation without input mutation, missing spawn history, teleport/respawn snapping, and alpha bounds.

**Boundary:** this makes fish integration fixed-step and adds render interpolation. Cognitive ecology retains its own fixed-step accumulator; the two accumulators share the scene's accepted time input but are not yet one unified integration scheduler. No FPS claim is made before the deferred performance audit.

## Milestone map

| ID | Milestone | Outcome | Depends on |
|---|---|---|---|
| M0 | Establish the Baseline | Verified inventory and performance/scientific baseline | — |
| M1 | Dimensional & Numerical Integrity | Verified 4D metric, clock separation, integration invariants | M0 |
| M2 | Observatory & 4D Inspection | Inspect slices, trajectories, interactions, and system state | M1 |
| M3 | Ecological Causality & Evolution | Coupled ecology with measurable feedback and heritable variation | M0–M2 |
| M4 | Environmental Memory & Field Coupling | Persistent fields influence organisms and habitat through tested mechanisms | M1, M3 |
| M5 | Scalable Simulation Architecture | Evidence-led scaling of spatial queries, field solvers, and rendering | M0–M4 |
| M6 | Reproducible Experiment Laboratory | Save, restore, replay, compare, and export experiments | M1–M5 |
| M7 | Research Validation & Public Observatory | Documented experiments, regression suites, public research narratives | M2–M6 |

Milestones are sequential where dependencies require it. Independent audit, test, or documentation work may proceed earlier. Do not begin a later milestone merely because its feature is visually attractive.

---

# M0 — Establish the Baseline

Goal: determine what the repository actually does and establish repeatable quality and performance measurements.

### Sprint M0.1 — Repository and system inventory
- **Status**: **Completed (verified 2026-12-08)** — see [`docs/architecture/system-inventory.md`](architecture/system-inventory.md).
- Map the lifecycle from initialization through stepping, state mutation, event generation, and rendering.
- Trace ownership of boid state, cognitive-agent state, ontology, ecology fields, w-coordinate, simulation clock, and persistence.
- Inventory tests and identify untested critical paths.
- Audit README and monograph claims against executable code.
- Produce docs/architecture/system-inventory.md with a capability matrix: tested / weakly tested / partial / visual-only / absent.

Acceptance: every major subsystem has a source of truth, update owner, interfaces, and test status. Contradictions between documentation and code are recorded.

### Sprint M0.2 — Baseline profiling and workload fixtures
- **Status**: **Completed (CPU/memory/neighbor baseline verified 2026-12-09; browser WebGL2 GPU profiling via opt-in `B` HUD)** — see [`docs/architecture/baseline-profile.md`](architecture/baseline-profile.md).
- Define repeatable small, nominal, and stress population fixtures.
- Measure simulation-step time, render time, frame-time percentiles, memory growth, allocations/GC where observable, and neighbour-query cost.
- Record browser, device class, build mode, seed, population, and duration.
- Add a benchmark harness that does not contaminate production timing.

Acceptance: baseline results are reproducible from documented configuration; optimization claims require before/after measurements.

### Sprint M0.3 — Scientific and numerical audit
- **Status**: **Completed (verified 2026-12-09)** — see [`docs/research/model-register.md`](research/model-register.md) and [`tests/model_register_audit.test.ts`](../tests/model_register_audit.test.ts).
- Identify equations, constants, normalizations, clamps, approximations, and integration methods.
- Record units or dimensionless scales and boundary conditions.
- Identify scripted behaviours presented as emergent.
- Check numerical stability, finite values, and balance properties where applicable.

Acceptance: docs/research/model-register.md links each important model to code, assumptions, numerical method, limitations, and tests.

---

# M1 — Dimensional & Numerical Integrity

Goal: make the 4D model mathematically explicit and verify that geometry and clocks remain coherent.

### Sprint M1.1 — Canonical 4D metric and boundary semantics
- **Status**: **Completed (verified 2026-12-09)** — see [`src/space/Metric4D.ts`](../src/space/Metric4D.ts), [`docs/01-4d-spacetime-and-terrain.md`](01-4d-spacetime-and-terrain.md), and [`tests/metric_4d.test.ts`](../tests/metric_4d.test.ts).
- Audit toroidal w-distance and all spatial-neighbour calculations.
- Define one canonical metric contract for (x,y,z,w), including scale factor lambda, periodicity, wrap behaviour, and degenerate cases.
- Verify that systems claiming 4D awareness use compatible distance semantics.
- Add property/parameterized tests for wrap boundaries, symmetry, identity, and continuity.

Acceptance: no subsystem silently substitutes 3D distance where 4D distance is required; intentional projections are explicitly named and documented.

### Sprint M1.2 — Separate world coordinate, simulation clock, and wall clock
- **Status**: **Completed (verified 2026-12-09)** — see [`src/core/clock/SimulationClock.ts`](../src/core/clock/SimulationClock.ts), [`src/rendering/aquariumScene.ts`](../src/rendering/aquariumScene.ts), [`docs/01-4d-spacetime-and-terrain.md`](01-4d-spacetime-and-terrain.md), and [`tests/clock_separation.test.ts`](../tests/clock_separation.test.ts).
- Trace every use of w, delta time, elapsed simulation time, and wall-clock time.
- Specify whether w is static per entity, advected, or otherwise evolved; do not assume it is elapsed time.
- Define pause, reverse/scrub, background-tab throttling, and idle catch-up semantics.
- Test that hiding the renderer does not cause accidental ecological time drift.

Acceptance: the three notions of time are documented and tested; UI actions affect authoritative state only through explicit simulation commands.

### Sprint M1.3 — Integration and numerical invariants
- **Status**: **Completed (verified 2026-12-10)** — see [`docs/research/model-register.md`](research/model-register.md), [`docs/01-4d-spacetime-and-terrain.md`](01-4d-spacetime-and-terrain.md), and [`tests/integration_invariants.test.ts`](../tests/integration_invariants.test.ts).
- Document integration order and update cadence for agents, boids, fields, succession, and event detection.
- Test finite state, bounded variables, deterministic boundaries, and timestep sensitivity.
- Add stability tests for high velocities, dense populations, and extreme environmental values.
- State source/sink terms where conservation is not expected.

Acceptance: critical state invariants are executable tests and known numerical limitations are recorded.

---

# M2 — Observatory & 4D Inspection

Goal: make higher-dimensional structure inspectable, not merely visible.

### Sprint M2.1 — Projection and slice inspection
- **Status**: **Completed (verified 2026-12-10)** — see [`src/space/Projection4D.ts`](../src/space/Projection4D.ts), [`src/rendering/aquariumScene.ts`](../src/rendering/aquariumScene.ts), [`src/components/TemporalTimeline.tsx`](../src/components/TemporalTimeline.tsx), [`docs/01-4d-spacetime-and-terrain.md`](01-4d-spacetime-and-terrain.md), and [`tests/projection_slice_inspection.test.ts`](../tests/projection_slice_inspection.test.ts).
- Audit existing Chrono-Lens and temporal-echo features before extending them.
- Define projection modes: current 3D slice, adjacent-w slices, multi-slice comparison, and diagnostic w representation.
- Expose slice position, thickness/selection rule, and w-scale.
- Distinguish true 4D proximity from visual projection overlap.

Acceptance: users can diagnose why organisms that appear close do not interact, or separated organisms do interact.

### Sprint M2.2 — Trajectory and state inspector
- **Status**: **Completed (verified 2026-12-10)** — see [`src/inspection/TrajectoryInspector.ts`](../src/inspection/TrajectoryInspector.ts), [`src/rendering/aquariumScene.ts`](../src/rendering/aquariumScene.ts), [`src/components/OrganismDossierCard.tsx`](../src/components/OrganismDossierCard.tsx), [`src/components/EcosystemInspectorModal.tsx`](../src/components/EcosystemInspectorModal.tsx), [`docs/05-cognitive-ecology-ontology-and-audio.md`](05-cognitive-ecology-ontology-and-audio.md), and [`tests/trajectory_state_inspector.test.ts`](../tests/trajectory_state_inspector.test.ts).
- Add bounded trajectory history with configurable sampling.
- Display x,y,z,w, velocity, heading, energy/metabolic state, drives, perception radius, and behavioural mode where available.
- Distinguish observed from derived values.

Acceptance: inspector reads authoritative state; sampling does not mutate the simulation or create unbounded allocations.

### Sprint M2.3 — Interaction graph and causal explanation
- **Status**: **Completed (verified 2026-12-10)** — see [`src/inspection/InteractionGraph.ts`](../src/inspection/InteractionGraph.ts), [`src/history/EcologicalEventLedger.ts`](../src/history/EcologicalEventLedger.ts), [`src/agents/behaviour/BehaviourSystem.ts`](../src/agents/behaviour/BehaviourSystem.ts), [`src/simulation/EcologySimulation.ts`](../src/simulation/EcologySimulation.ts), [`src/antics/scheduler/AnticScheduler.ts`](../src/antics/scheduler/AnticScheduler.ts), [`src/components/InteractionGraphPanel.tsx`](../src/components/InteractionGraphPanel.tsx), [`src/components/EcosystemInspectorModal.tsx`](../src/components/EcosystemInspectorModal.tsx), [`src/components/OrganismDossierCard.tsx`](../src/components/OrganismDossierCard.tsx), [`src/rendering/aquariumScene.ts`](../src/rendering/aquariumScene.ts), [`docs/05-cognitive-ecology-ontology-and-audio.md`](05-cognitive-ecology-ontology-and-audio.md), and [`tests/interaction_graph_causal_trace.test.ts`](../tests/interaction_graph_causal_trace.test.ts).
- Visualize local perception links and relevant ecological relations.
- Connect event-ledger episodes to involved organisms and environmental conditions.
- Explain actual gates: distance, field threshold, state, cooldown, or other implemented conditions.
- Do not invent causal explanations absent from the code.

Acceptance: one complete interaction can be traced from perception through decision and state change to a recorded event.

### Sprint M2.4 — Population and field diagnostics
- **Status**: **Completed (verified 2026-12-11)** — see [`src/inspection/PopulationFieldDiagnostics.ts`](../src/inspection/PopulationFieldDiagnostics.ts), [`src/rendering/fieldDiagnosticOverlay.ts`](../src/rendering/fieldDiagnosticOverlay.ts), [`src/space/fields/EnvironmentalField.ts`](../src/space/fields/EnvironmentalField.ts), [`src/space/fields/VolumetricEcologyField.ts`](../src/space/fields/VolumetricEcologyField.ts), [`src/components/EcosystemInspectorModal.tsx`](../src/components/EcosystemInspectorModal.tsx), [`src/rendering/aquariumScene.ts`](../src/rendering/aquariumScene.ts), [`docs/06-simulation-field-reference.md`](06-simulation-field-reference.md), [`docs/05-cognitive-ecology-ontology-and-audio.md`](05-cognitive-ecology-ontology-and-audio.md), and [`tests/population_field_diagnostics.test.ts`](../tests/population_field_diagnostics.test.ts).
- Add population counts by taxon/guild, biomass/energy distributions, diversity, succession state, and field summaries where supported.
- Visualize existing nutrient, oxygen, silt, and other field channels.
- Ensure overlays can be disabled without changing simulation results.

Acceptance: diagnostics match independent test fixtures and have negligible disabled overhead.

---

# M3 — Ecological Causality & Evolution

Goal: strengthen the existing ecology so population patterns arise from explicit, testable mechanisms.

### Sprint M3.1 — Causal coupling audit
- **Status**: **Completed (verified 2026-12-11)** — see [`src/ontology/CausalCouplingAudit.ts`](../src/ontology/CausalCouplingAudit.ts), [`src/ontology/index.ts`](../src/ontology/index.ts), [`src/components/EcosystemInspectorModal.tsx`](../src/components/EcosystemInspectorModal.tsx), [`docs/05-cognitive-ecology-ontology-and-audio.md`](05-cognitive-ecology-ontology-and-audio.md), [`docs/architecture/system-inventory.md`](architecture/system-inventory.md), and [`tests/causal_coupling_audit.test.ts`](../tests/causal_coupling_audit.test.ts).
- Trace ontology relations to runtime behaviours.
- Classify each relation as metadata-only, behaviourally active, or partial.
- Prioritize complete causal loops such as resource → foraging → energy → survival/reproduction → population change.
- Add integration tests.

Acceptance: documentation distinguishes declared relationships from relationships that demonstrably affect outcomes.

### Sprint M3.2 — Energy and resource accounting
- **Status**: **Completed (verified 2026-12-11)** — see [`src/ecology/accounting/EnergyResourceAccounting.ts`](../src/ecology/accounting/EnergyResourceAccounting.ts), [`src/agents/agent/EcologicalAgent.ts`](../src/agents/agent/EcologicalAgent.ts), [`src/agents/behaviour/BehaviourSystem.ts`](../src/agents/behaviour/BehaviourSystem.ts), [`src/ecology/resources/ResourceSystem.ts`](../src/ecology/resources/ResourceSystem.ts), [`src/antics/candidates/AnticCandidateGenerator.ts`](../src/antics/candidates/AnticCandidateGenerator.ts), [`src/antics/scheduler/AnticScheduler.ts`](../src/antics/scheduler/AnticScheduler.ts), [`src/simulation/EcologySimulation.ts`](../src/simulation/EcologySimulation.ts), [`src/core/state/WorldState.ts`](../src/core/state/WorldState.ts), [`src/ontology/CausalCouplingAudit.ts`](../src/ontology/CausalCouplingAudit.ts), [`src/components/EcosystemInspectorModal.tsx`](../src/components/EcosystemInspectorModal.tsx), [`docs/05-cognitive-ecology-ontology-and-audio.md`](05-cognitive-ecology-ontology-and-audio.md), [`docs/06-simulation-field-reference.md`](06-simulation-field-reference.md), [`docs/architecture/system-inventory.md`](architecture/system-inventory.md), and [`tests/energy_resource_accounting.test.ts`](../tests/energy_resource_accounting.test.ts).
- Audit energy gain, expenditure, starvation, growth, and feeding.
- Define budgets and rates in consistent or normalized units.
- Ensure availability constrains consumption and regeneration has explicit rules.
- Add telemetry for births, deaths, feeding, energy inflow/outflow, and resource depletion.

Acceptance: controlled scenarios produce expected directional changes; energy sources and sinks are accounted for.

### Sprint M3.3 — Reproduction, inheritance, and population dynamics
- Audit existing lifecycle/reproduction before adding anything.
- Define eligibility, cost, offspring initialization, inheritance, mutation bounds, and population limits.
- Begin with a few meaningful heritable traits (e.g. perception range, locomotion efficiency, metabolic demand).
- Add deterministic inheritance and mutation tests.

Acceptance: seeded experiments produce reproducible lineage records and measurable trait distributions over generations.

### Sprint M3.4 — Selection and evolutionary experiments
- Design controlled experiments isolating selection pressure: resource scarcity, predation, habitat gradients, or w-dependent conditions.
- Compare treatment and control populations from the same initial state and seed.
- Measure trait distributions and survival/reproductive outcomes; cosmetic phenotype changes alone are not evidence of evolution.

Acceptance: two controlled experiments demonstrate measurable heritable change, or document why the model does not yet support that claim.

### Sprint M3.5 — Temporal phase coupling (research track)
- Establish whether existing Kuramoto oscillators and temporal effects already cover the intended behaviour.
- If justified, model organism phase as explicit state with a documented coupling function.
- Treat phase coupling as a hypothesis/heuristic, not biological fact.
- Test synchronisation, phase separation, and sensitivity to coupling/noise.

Acceptance: phase effects can be disabled, measured independently, and traced to behaviour.

---

### Cross-species event coupling — bounded local traces (implemented 2026-12-10)
- Removed the event ledger's `Math.random()` identifier path: automatically assigned event IDs now use simulation timestamps plus a serialized monotonic sequence, so equivalent event histories produce equivalent identifiers across seeded runs and persistence round-trips. Regression coverage: `tests/ecological_event_ledger_determinism.test.ts`.

- Added `EcologicalSignalField`: a bounded, deterministic, spatially queried trace buffer with exponential half-life decay and caller-owned query storage.
- Successful feeding emits a local feeding trace; a newly triggered acoustic startle emits a local alarm trace. Nearby agents sample traces only on their staggered perception slices; feeding raises curiosity, while disturbance/alarm traces can raise fear.
- Traces are transient causal cues, not persistent world state and not a replacement for the historical `EcologicalEventLedger`. Capacity eviction is FIFO; intensity and lifetime are bounded.
- Tests cover half-life decay, spatial locality, bounded capacity, invalid intensity, and timestep-partition-independent expiry.

Acceptance: a local event can influence another organism after its source action, without global omniscience or renderer dependence. Further producers (alarm, sediment, shelter) should be added only where authoritative source events exist.

### Habitat succession — abiotic growth and disturbance response (implemented 2026-12-10)
- `HabitatManager.update()` now evolves cover density in vegetative and benthic habitats from local nutrient, illumination, and oxygen fields.
- Cover follows a bounded logistic growth step; occupancy above 65% of nominal capacity adds grazing pressure, while environmental disturbance applies exponential cover loss.
- Open-water and cave habitats are deliberately excluded: this is habitat-specific succession, not indiscriminate greening.
- The update is driven by the ecology simulation's accumulated ecology interval and the authoritative environmental disturbance scalar. Cover remains part of the existing habitat profile and therefore uses existing habitat serialization.
- Tests cover favourable growth, disturbance loss, untouched habitat classes, and finite bounded state under extreme intervals.

### Gravity and buoyancy — explicit physical field (implemented 2026-12-10)
- Added a uniform downward `GravityField` in aquarium coordinates, with net acceleration computed from body density relative to ambient water density (Archimedean buoyancy).
- Pelagic species now have distinct relative-density profiles: the ray and guppy are positively buoyant; the leviathan is mildly buoyant; tetra, discus and tang profiles settle at differing rates. The field acceleration is applied after inertial-mass normalization, so gravitational acceleration does not incorrectly diminish with mass.
- Passive plankton experience settling while the depth-keeping guild actively compensates through its existing target-depth controller.
- Food pellets now receive gravity and vertical hydrodynamic drag, producing finite settling rather than relying solely on a hard-coded initial downward velocity.
- Regression tests cover field direction, neutral buoyancy, dense-body settling, buoyant rise and species-profile differentiation.
- Gravity is spatially uniform by design at aquarium scale; local fluid currents and internal waves remain separate vector-field contributions.

# M4 — Environmental Memory & Field Coupling

Goal: give the environment persistent spatial memory that feeds back into organisms and habitats.

### Sprint M4.1 — Existing field solver audit
- Inventory VolumetricEcologyField, resource grids, internal-wave fields, weather, and terrain coupling.
- Record resolution, coordinate frame, update frequency, interpolation, boundaries, transport/reaction terms, and memory footprint.
- Identify persistent state versus visual effects.

Acceptance: each field channel has a producer, consumer, lifetime, solver, and test strategy.

### Sprint M4.2 — Persistent traces and decay
- Select one bounded use case first: nutrient deposition, alarm/chemical trace, or disturbance memory.
- Define source, transport, decay/clearance, boundaries, and concentration bounds.
- Implement one trace channel with source, transport, decay, and stability tests.

Acceptance: trace persists after its source leaves, decays according to the model, and measurably influences an agent or ecological process.

### Sprint M4.3 — Field-mediated behaviour
- Add bounded perception of the selected field to appropriate agents.
- Define response gradients and decision thresholds.
- Test attraction, avoidance, aggregation, or habitat selection without renderer-only cues.

Acceptance: behaviour is observable in seeded headless tests and consistent across render quality settings.

### Sprint M4.4 — Sparse field representation decision
- Benchmark dense grids against sparse-brick/active-region representations.
- Evaluate typed-array bricks, hierarchical grids, and WebGPU-compatible layouts.
- Consider OpenVDB only for native/offline tooling or interchange; do not add a native dependency to the browser build without a proven integration path.
- Write an architecture decision record before migration.

Acceptance: change representation only when measured savings justify complexity; otherwise retain current design and document the result.

---

# M5 — Scalable Simulation Architecture

Goal: scale population and field complexity without sacrificing determinism or maintainability.

### Sprint M5.1 — Neighbour-query correctness and profiling
- **Partial implementation (2026-12-10)** — boid-owned stochastic updates now use the seeded PRNG (`tests/boid_seed_determinism.test.ts`); large-population ecological agent and resource perception use a conservative 3D spatial broad phase (`SpatialHash3D`, `tests/spatial_hash_3d.test.ts`); reusable candidate buffers now avoid one candidate-array allocation per observer; resource stochastic updates share the ecology PRNG (`tests/simulation.test.ts`); fish neighbour grid cell size/stencil refined. Indexed-vs-brute-force fish parity and measured before/after performance remain outstanding.

- **Behavioural memory progress (2026-12-10)** — episodic memory IDs are now deterministic and restore-safe; salient-memory lookup no longer allocates a filtered array; remembered hazard locations can sustain spatial avoidance after the threat leaves view; entering a cave-shelter habitat records a refuge memory, which can later bias stressed agents toward that refuge. Food discovery memory already existed and remains integrated. Successful crab obstacle-bypass memory remains outstanding.
- Audit spatial-grid handling of periodic w.
- Compare indexed results with brute-force 4D queries on randomized fixtures.
- Profile cell sizing, density skew, query radius, and update cost.
- Extend the perception broad phase to resource queries only if profiling shows resource scans are material.
- Add correctness tests before optimization.

Acceptance: indexed and brute-force results agree within defined tolerance, including wrap boundaries and adversarial distributions.

### Sprint M5.2 — Simulation/rendering boundary
- **Partial implementation (2026-12-10)** — added `tests/headless_simulation_boundary.test.ts`. It constructs and advances `BoidSimulation4D` and `EcologySimulation` directly, with no Three.js scene, React tree, canvas, or DOM. It verifies finite authoritative fish state, deterministic replay for identical seeded inputs, and fixed-step cognitive-ecology time consistency across 30 Hz and 60 Hz caller partitions.
- The test establishes that these two core kernels can run headlessly; it does **not** yet prove the entire aquarium can run without renderer-owned field/terrain managers. Boid variable-step partition equivalence is also not claimed.

- Verify that the kernel advances without a Three.js scene or React component tree.
- Extract only seams needed for headless tests and benchmarks.
- Keep rendering interpolation and effects outside authoritative state mutation.
- Avoid broad rewrites if current separation already suffices.

Acceptance: a headless test runs a seeded scenario and produces state/telemetry without constructing the renderer.

- Verify that the kernel advances without a Three.js scene or React component tree.
- Extract only seams needed for headless tests and benchmarks.
- Keep rendering interpolation and effects outside authoritative state mutation.
- Avoid broad rewrites if current separation already suffices.

Acceptance: a headless test runs a seeded scenario and produces state/telemetry without constructing the renderer.

### Sprint M5.3 — Workload scaling experiments
- Establish target population and frame-time budgets from baseline.
- Evaluate batching, typed arrays, workers, and WebGPU against representative workloads.
- Define ownership/synchronization before moving state across workers or GPU boundaries.
- Preserve a CPU reference path.

Acceptance: adopted optimizations demonstrate repeatable gains and parity with reference invariants.

### Sprint M5.4 — Performance regression gates
- Add stable benchmark fixtures and conservative thresholds.
- Separate correctness CI from noisy browser performance measurements where necessary.
- Record runtime/browser/device context.

Acceptance: regressions are detectable without flaky CI or pretending one machine's timings are universal.

---

# M6 — Reproducible Experiment Laboratory

Goal: make experiments saveable, repeatable, comparable, and exportable.

### Sprint M6.1 — Seed and configuration contract
- Inventory random sources, including rendering-only randomness.
- Consolidate seeded random streams for authoritative simulation.
- Define versioned configuration: seed, initial population, parameters, feature flags.
- Separate visual randomness where it need not affect outcomes.

Acceptance: same configuration reproduces authoritative outcomes within documented determinism limits.

### Sprint M6.2 — Snapshot and restore
- Define versioned snapshot schema for agents, boids, fields, world w, simulation clock, event state, and RNG state.
- Add validation, migration/version rejection, and corruption handling.
- Exclude renderer objects and DOM state.

Acceptance: restored runs continue with matching subsequent state under the supported determinism contract.

### Sprint M6.3 — Replay and experiment comparison
- Implement event/command replay or another architecture-appropriate replay mechanism.
- Support paired runs from the same initial snapshot with controlled parameter differences.
- Compare population, energy, traits, fields, and event metrics over simulation time.

Acceptance: users can reproduce runs and compare treatments without relying on visual memory.

### Sprint M6.4 — Export and experiment manifests
- Export machine-readable telemetry and a human-readable manifest.
- Include code/schema version, seed, configuration, duration, and nondeterministic factors.
- Bound export sizes and provide clear feedback.

Acceptance: exported experiments contain enough metadata for meaningful reproduction and interpretation.

---

# M7 — Research Validation & Public Observatory

Goal: make the implementation a credible research and education platform.

### Sprint M7.1 — Model validation suite
- Create analytical fixtures with known expected behaviour.
- Add sensitivity tests for timestep, density, field resolution, and key parameters.
- Document numerical error and model limitations.
- Distinguish verification (correct implementation) from validation (adequacy for intended phenomenon).

Acceptance: core claims link to tests, reproducible experiments, or explicit limitations.

### Sprint M7.2 — Research recipes and experiment catalogue
- Publish controlled experiment recipes with hypotheses, parameters, methods, observations, and caveats.
- Include negative or inconclusive results where useful.
- Provide downloadable manifests and data.

Acceptance: readers can reproduce each published experiment.

### Sprint M7.3 — Public Observatory integration
- Integrate Observatory and experiment catalogue into Astro without compromising the live simulation landing experience.
- Explain w-coordinate versus simulation clock, and projection versus true 4D relationships.
- Add accessible controls, responsive layouts, and reduced-motion handling.

Acceptance: existing GitHub Actions deployment remains functional and the simulation remains runnable at its documented route.

### Sprint M7.4 — Release hardening
- Run tests, type-check, production build, and deployment verification.
- Audit performance, browser compatibility, accessibility, and documentation links.
- Publish release notes with shipped capabilities and limitations.

Acceptance: main branch is green, Pages deployment is verified, and roadmap claims match shipped behaviour.

---

## Sprint execution protocol

1. Read the current branch/status and inspect relevant source, tests, and documentation.
2. Reconcile the sprint against existing implementation; mark already-complete work as verified rather than rebuilding it.
3. Plan files, design decisions, risks, and measurable acceptance criteria.
4. Implement the smallest coherent change.
5. Add unit, property, integration, or benchmark tests appropriate to the change.
6. Run relevant tests, type-check, and production build. Report exact commands and outcomes.
7. Update relevant monographs, inventory/model register, and this roadmap's status.
8. Report changed files, decisions, test results, limitations, and the next sprint.
9. Stop and await instruction.

## Definition of done

- Acceptance criteria met or explicitly blocked with evidence.
- Tests cover new behaviour and important regressions.
- Type-check and production build pass, or pre-existing failures are separated.
- Documentation matches implementation.
- No unrelated refactor or dependency creep.
- No unbounded memory growth, hidden state mutation, or renderer-to-simulation coupling.
- Completion report is suitable for human review.

## Research discipline

- Distinguish observation, model-derived expectation, and interpretation.
- Complexity of appearance is not proof of emergence; identify local rules and demonstrate global behaviour.
- Do not call w physical time unless explicitly defined and justified.
- Biological analogies are modelling inspiration, not evidence of biological fidelity.
- Prefer falsifiable experiments and negative controls over impressive screenshots.
- Record rejected approaches and why they were rejected.

## Status tracking

- **M0.1 — Repository and system inventory**: **Completed** (`docs/architecture/system-inventory.md`). Verified dual update loops, authoritative state split between `BoidSimulation4D` and `EcologySimulation`, renderer-hosted `VolumetricEcologyField` / `UnderwaterWeatherSystem` / `LandscapeEvolutionSystem`, 40 Vitest test suites, untested critical paths, and documentation-vs-code discrepancies.
- **M0.2 — Baseline profiling and workload fixtures**: **Not started** (next incomplete sprint).
- **M0.3 & M1–M7**: **Not started**.

All remaining milestones stay **Not started** until explicitly executed and verified. Older documentation is not proof that a capability is complete or correct.


---

## M5.2 — Low-Cost Ecological Richness & Fidelity Scaling

**Status**: in progress. Initial spatial-grid refinement implemented; remaining work is deliberately gated by correctness and benchmark evidence.

### Implemented
- Refined the 3D fish broad-phase grid from 4.5 to 2.25 world units.
- Derived the neighbour-cell stencil from each query radius, preserving candidate completeness for meso and macro fish.
- Updated the isolated neighbour benchmark to measure the production grid geometry and radius-derived stencil.

### Next implementation slices
1. **Spatial-index validation and tuning**: brute-force parity fixtures, boundary cases, density-skew tests, and small/nominal/stress benchmark comparison. Tune cell size from measured total build + query cost, not candidate count alone.
2. **Adaptive simulation fidelity**: fixed-step authoritative ecology is implemented at 60 Hz; perception/decision work and lifecycle/drive/memory updates now use deterministic identity-derived phase offsets across their 0.1 s and 0.5 s intervals respectively. Reusable spatial indexes and candidate buffers support the staggered perception slices. A shared aquarium accumulator now drives fish, cognitive ecology, weather, micro-fauna and procedural glass flora at 60 Hz; fish render interpolation is presentation-only. The volumetric field retains a separate exact 30 Hz sub-cadence with fractional time preservation. Landscape, plant lifecycle, geological/lava and sessile ecosystem managers remain outside the scheduler. Render interpolation and full subsystem clock ownership unification remain outstanding. Visibility must not alter authoritative ecology.
3. **Field solver cost reduction**: exact double-precision depth/column invariants (wave trigonometry and Beer-Lambert depth attenuation) are now precomputed outside the voxel loop; clarity, optical-depth and benthic erosion calculations share one column traversal; erosion stencil indexing is linearised. Fused 3D diffusion stencils and sparse active regions remain candidates, subject to positivity and conservation tests.
4. **Landscape projection**: erosion-map sampling is now revision-gated by the 30 Hz volumetric field while cached per-vertex displacement remains applied each render frame; still isolate keyframe evaluation, normal generation and buffer upload costs, and only update derived data when source geometry changes.

- **Staggered perception (2026-12-10)** — per-agent sensory evaluation and behaviour candidate selection now run when each agent's deterministic 0.1-second phase boundary is crossed, rather than processing the entire population on one global perception tick. The spatial hash is rebuilt with retained bucket arrays each fixed tick; living-agent and candidate buffers are reused. Feeding events are accumulated across slices and reported by the ecology channel. Exact `canPerceive()` checks remain authoritative. The index is conservative broad phase only.

- The phase-staggered perception path uses persistent living-agent and candidate arrays plus reusable `SpatialHash3D` instances. `rebuild()` clears bucket lengths and repopulates existing buckets, avoiding a fresh map/bucket set for every fixed tick; exact perception filtering remains unchanged.

5. **Behavioural memory**: food, threat, shelter and successful crab obstacle-bypass memories are now implemented as compact, decaying state; the crab remembers the successful tangent side and obstacle location for eight seconds, biasing later encounters. General bounded event memories and further species-specific uses remain.
6. **Cross-species event coupling**: typed, bounded, spatially local events (disturbance, feeding, sediment, alarm, shelter) with deterministic decay and explicit source/sink accounting.
7. **Succession and habitat evolution**: local colonisation/competition/disturbance rules using existing plant lifecycle and habitat systems; avoid a second competing world-state authority.
8. **Visual LOD**: distance/importance tiers with hysteresis, instanced geometry and shader-side detail reduction. Rendering LOD must never alter authoritative ecology.

### Distant taxonomic-order update throttling (2026-12-10)
- `TaxonomicOrdersManager` now keeps all shader time/night-glow uniforms current every render frame, but defers CPU-side instance transforms, terrain-normal sampling and local response updates to a 30 Hz cadence when the camera is more than 25 world units from the aquarium origin.
- The deferred render delta is accumulated and supplied to the next visual update (bounded by the manager's existing 50 ms integration cap); near views retain the original per-frame update path.
- This is presentation-only: no boid/ecology kernel, random stream, event history, or authoritative clock is gated by the LOD decision.
- Scope is intentionally narrow: the taxonomic-order manager only. Hysteresis, per-instance importance tiers, and measured frame-time benefit remain outstanding; no FPS gain or absence of visible popping is claimed.


### Shared aquarium frame clock (2026-12-10)
- Added `SimulationFrameClock` as the single scene-level authority for clamped frame delta, the global simulation pause gate, and monotonic aquarium elapsed simulation time.
- `AquariumSceneManager.render()` obtains `frameDt`, `simDt`, and `elapsedTime` from that one frame-clock step. The accepted `simDt` is accumulated by the shared 1/60-second scheduler for authoritative kernels; frame-level presentation and unscheduled systems retain their own delta paths.
- Presentation motion may still use `frameDt` while simulation is paused. Long frames remain capped at 50 ms, preserving the prior scene-loop policy.
- Regression tests cover pause, invalid/large deltas, restore/reset, and equal elapsed time under 30/60/120 Hz partitions.
- The frame clock centralises accepted time and pause; the aquarium accumulator centralises fixed integration for fish, cognitive ecology, micro-fauna and glass flora. Other systems retain their own cadence and remain to be audited.

### Implemented low-cost perception-pass reuse (2026-12-10)
- Habitat occupancy is now computed once per perception pass and reused for every observer's suitability evaluation.
- Regression test: `tests/simulation.test.ts` asserts exactly one occupancy scan for a perception pass.
- This removes repeated O(agents × agents) occupancy reconstruction within a pass; no wall-clock gain is claimed without a comparable benchmark.

### Implemented volumetric sampling fast path (2026-12-10)
- `VolumetricEcologyField` now requests kinematics/nutrients-only samples from `InternalWaveField`, avoiding unused irradiance, temperature, temperature-anomaly and oxygen profile calculations at every voxel and benthic column.
- The complete `evaluateAt()` result remains the default for all other callers.
- Regression test compares full and lean kinematic/nutrient outputs across linear, weakly nonlinear and soliton modes.
- Performance benefit remains unquantified pending a comparable benchmark run.
- Grid inverse spans, interpolation bounds, Z stride and weather source strengths are hoisted out of the per-voxel/per-column loops; the numerical stencil and update order are unchanged.
- Airstone plume distance/updraft and school-wake horizontal offsets/squared terms are hoisted out of the per-column vertical loop. School-distance arithmetic retains its original addition order; runtime impact remains unmeasured.
- Internal-wave phase and mode-specific horizontal shape are prepared once per `(x,z)` column and reused at every voxel depth. The prepared sample is allocation-free; parity tests cover all three wave modes. Timing remains unmeasured.
- Mode-1 vertical eigenfunction and derivative are prepared once per solver step for each of the 14 voxel-centre depths, plus the separate benthic sampling depth; all horizontal columns reuse these exact-depth values. Parity tests cover all three wave modes; timing remains unmeasured.

### Acceptance criteria
- All spatial queries match brute-force results for randomized and adversarial fixtures, including tank edges and toroidal-`w` wrap.
- Each workload tier reports total simulation cost, spatial build/query cost, candidate counts, P50/P95/P99 and allocation growth.
- Adaptive scheduling preserves bounded simulation error and remains stable across 30/60/120 Hz render cadence.
- Field and succession changes preserve numerical invariants and deterministic replay.
- Cross-species events are bounded, reproducible, and tested for source/sink accounting.
- Visual LOD produces no visible popping and does not change simulation state.


### Aquarium-wide authoritative fixed-step scheduler (implemented 2026-12-10)

- Replaced the fish-only accumulator with one aquarium-level 1/60-second accumulator (16-step safety budget). Every committed substep invokes underwater weather, cognitive ecology, fish physics, micro-fauna, procedural glass flora and botanical plant lifecycle with the identical fixed quantum, in a stable order (weather → ecology → fish → micro-fauna → glass flora → plant lifecycle). The ecology clock's selected time scale is applied once at the scene boundary, so 2x/5x controls accelerate these kernels together; the ecology clock does not multiply it a second time.
- Added `EcologySimulation.stepFixed()` as an exact-quantum entry point. Its existing `update(rawDt)` accumulator remains for standalone callers and compatibility; the aquarium scene no longer invokes that independent accumulator.
- The shared scheduler retains fractional time and backlog. Under the scene's existing 50 ms accepted-frame cap and 16-substep budget, the maximum exposed 5x setting requires at most 15 substeps per accepted frame. The simulation frame clock still represents accepted simulation time, while kernel clocks represent committed fixed substeps; they may differ by the retained fractional remainder.
- Fish interpolation continues to use the shared accumulator remainder. It remains presentation-only and does not affect authoritative state. Micro-fauna locomotion, snail grazing/cleaning, biofilm growth, botanical growth/senescence, spore dispersal and detritus now advance only on committed fixed steps; flora canvas and plant material uploads remain render-stage work.
- Added `tests/ecology_shared_fixed_step.test.ts` for exact one-quantum advancement, rejection of noncanonical steps, and invalid-delta handling.

**Remaining boundary:** landscape/volumetric fields, sessile organisms, geological effects and rendering-side managers remain outside this scheduler. Their clocks must be audited individually before claiming whole-aquarium clock unification. Botanical lifecycle cadence now follows the shared fixed clock. CI has not yet been verified for this change.


### Weather and volumetric cadence (2026-12-10)

- Underwater weather now advances inside each committed 60 Hz aquarium substep. Its smoothing, auto-cycle timer, thunder RNG/cooldown and surge phase no longer depend on render cadence. The updated weather flow and internal-wave regime are applied before fish physics in that same substep. A render frame with no committed substep leaves the weather snapshot unchanged.
- Volumetric field stepping remains 30 Hz by design, but now consumes exact 1/30-second quanta and retains its fractional remainder instead of discarding the entire accumulator after one step. Multiple due steps are processed when simulation time is accelerated. Each catch-up step currently uses the latest scene input snapshot; replaying historical per-step inputs is not implemented.
- Added `tests/weather_fixed_step.test.ts` to compare seeded weather state after equivalent 30/60/120 Hz render partitions and to verify paused time does not advance weather.
- No FPS improvement is claimed; CI and browser runtime validation remain outstanding.


---

# CRAB-W — Crab Locomotion Research & Validation Workstream

The crab programme is maintained as a dedicated, species-scoped workstream rather than folded into the general aquarium milestones. Its canonical plan is **[docs/CRAB_LOCOMOTION_RESEARCH_WORKSTREAM.md](CRAB_LOCOMOTION_RESEARCH_WORKSTREAM.md)**. It contains seven dependency-ordered milestones (CRAB-0–CRAB-6), each subdivided into bounded sprints with explicit deliverables and acceptance criteria.

The programme covers: evidence/runtime reconciliation; source and algorithm provenance; reproducible baseline fixtures; six-podomere anatomy and 3D joint frames; measured ROM versus solver/gait envelopes; constrained-IK benchmarking; empirical gait datasets and leading/trailing asymmetry; dactyl contact/load and inter-leg feedback; quantitative validation, uncertainty and falsification; integration and research release.

**Execution rule:** complete one sprint at a time, update the relevant monographs and evidence register in the same increment, run the relevant tests, and report exact-commit results. Documentation-only completion does not satisfy an implementation sprint. Do not claim biological validation until the CRAB-5 comparison and CRAB-6 release gates pass.


**Current CRAB-0.1 execution record:** [runtime baseline and CI evidence](research/crab-runtime-baseline.md). Source audit is recorded; the sprint remains open because constrained dactyl-target convergence, temporal continuity, planted stance and body-relative stride acceptance currently fail CI. Do not advance to dependent implementation sprints until these are reconciled and the exact-commit suite passes.


---

# PI-CA-001 — Deterministic Cross-Simulation Organism Migration

This is a dedicated, scope-bounded programme alongside the general aquarium evolution roadmap. Its purpose is to evolve the simulation through persistent organism migration while exercising HyrxWASM as a real browser messaging substrate. It does not expand the scientific-validation scope of the aquarium.

Canonical plan: **[PI-CA-001 programme, milestones, sprints and acceptance gates](PROGRAM_INCREMENT_CA001.md)**. The companion Hyrx implementation contract is maintained in [HyrxMQ](https://github.com/zharia/HyrxMQ/blob/main/docs/engineering/HYRXWASM_CHRONOS_AQUARIUM_COMPATIBILITY_PLAN.md).

**Golden path:** source audit → complete deterministic organism snapshot → HyrxWASM AMQP 0-9-1 capability qualification → ownership-safe handoff → local federation → remote broker federation → visible boundary migration → deterministic replay and failure qualification.

Do not begin remote networking or visual transition work before complete identity restoration and deterministic continuation are proven. Hyrx Core remains simulation-agnostic; simulation-specific identity and ownership semantics belong in this repository.
