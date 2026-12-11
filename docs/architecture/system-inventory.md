# Chronos Aquarium — Repository & System Inventory (M0.1)

Audit baseline establishing what the executable codebase actually implements, owns, updates, persists, tests, and renders. Documentation claims in `README.md` and `docs/01`–`docs/05` are treated as hypotheses until verified against `/src` and `/tests`.

---

## 1. Audit Scope & Verification Context

- **Inspection Date**: 2026-12-08 (Sprint M0.1)
- **Git / VCS State**: Workspace is not an initialized Git repository (`git status` exits with `fatal: not a git repository`). No local commit history or branch metadata exists on disk; `.github/workflows/deploy-pages.yml` targets GitHub Pages deployment.
- **Runtime Topology**: Dual static build orchestrated by `scripts/build-site.mjs`:
  1. **Vite + React + Three.js Simulation SPA** (`src/App.tsx`, `index.html`) built into `dist/simulation/`.
  2. **Astro Static Site** (`src/pages/{index,about,architecture,404}.astro`, `src/pages/research/{index,[...slug]}.astro`) ingesting `docs/**/*.md` via `src/content.config.ts` and merged into `dist/`.
- **Dependency Hygiene Finding**: `package.json` declares `@google/genai`, `express`, and `@types/express` in `dependencies`/`devDependencies`, none of which are imported in `src/`, `scripts/`, or `tests/`.

---

## 2. End-to-End Runtime Lifecycle

### 2.1 Initialization (`src/App.tsx`, `src/rendering/aquariumScene.ts`)

1. `App.tsx` allocates three independent simulation singletons on first React render (seed defaults do not share one unified PRNG stream):
   - `boidSim = new BoidSimulation4D(3, 190, 240)` (`src/App.tsx:27`, overrides constructor defaults `2, 120, 150` in `src/simulation/boids4D.ts:193`) → `433` initial entities (`3` macro, `190` meso, `240` fireflies) using `SeededRandom(5005)` for boid-owned stochastic draws; seeded update coverage is now in `tests/boid_seed_determinism.test.ts`.
   - `floraSim = new ProceduralFloraSimulation(1024, 512)` (`src/App.tsx:28`) → 2D offscreen `<canvas>` biofilm generator initialized empty (`coverage = 0`).
   - `ecologySim = new EcologySimulation()` (`src/App.tsx:29`) → uses `SeededRandom(42)` (`EcologySimulation.ts:75`) and seeds exactly **20 cognitive agents** (`3` macro `macro_agent_1..3`, `15` meso `meso_agent_1..15`, `2` benthic `fauna_hermit_1`, `fauna_snail_1`).
2. `useEffect` constructs `AquariumSceneManager(container, boidSim, floraSim, ecologySim)` (`aquariumScene.ts`), which in turn instantiates and owns inside the **presentation layer**:
   - `LandscapeEvolutionSystem(1337)` and `LandscapeProjection` (registering `LandscapeProjection.setActive(...)` globally)
   - `VolumetricEcologyField` (`28 × 14 × 12` grid)
   - `UnderwaterWeatherSystem` (`autoCycle = true`, `period = 55s`)
   - `DayNightCycle` (`period = 60s`)
   - `MicroFaunaSimulation(boidSim, floraSim)` (`crabs: 4, snails: 4, shrimp: 4, medusae: 4` = `16` entities) and `MicroFaunaRenderer`
   - `GeologicalFormationManager` (16 landmarks + `GpuLavaSimulation`), `BenthicAndPelagicNoveltiesManager`, `TaxonomicOrdersManager`, `CoralEcosystemManager`, `SeaweedEcosystemManager`, `AnemoneEcosystemManager`, `BoidMorphologyManager`, `SparkWakeSystem`, `PhaseShiftEffects`, `ContactShadowManager`, `SandMemoryTracker`, `ScreenSpaceDisplacementPass`, and `UnrealBloomPass`.
   - Note: `App.tsx` does not auto-load from `WorldPersistenceService` on startup.

### 2.2 Render Loop, Shared Frame Clock & Subsystem Accumulators

The aquarium now has one scene-level frame clock, but subsystem integration remains intentionally heterogeneous. `SimulationFrameClock` supplies a single clamped `frameDt`, shared `simDt` pause gate, and monotonic scene elapsed time; `EcologySimulation` then subdivides that same accepted `simDt` into deterministic 1/60-second steps. Other systems still integrate their accepted delta directly or maintain their own cadence accumulators:

| Loop | Driver & Location | Fixed/Dynamic Step | Subsystems Stepped | Clock Coupling Issues |
| :--- | :--- | :--- | :--- | :--- |
| **Loop A (Render Frame)** | `requestAnimationFrame` in `AquariumSceneManager.render()` (`aquariumScene.ts`) via `SimulationFrameClock` | `frameDt = min(clock.getDelta(), 0.05)`; accepted `simDt` enters the shared 1/60 s accumulator (16-step budget) | Tour camera & vignette use `frameDt`; cognitive ecology, weather, fish, micro-fauna and procedural glass flora consume identical committed fixed quanta. The volumetric field consumes exact 1/30-second simulation quanta from a retained accumulator; landscape, plant lifecycle, geological/lava, coral/anemone/seaweed, taxonomic orders and novelties still use frame-level simulation deltas or subsystem cadence; shaders/audio retain presentation timing | Five authoritative kernels now share one accumulator; the volumetric field has a retained 30 Hz sub-cadence driven by accepted simulation time. Remaining scene-owned kernels are not yet migrated. Fractional scheduler remainder is retained and fish interpolation remains render-only. |
| **Loop B (Telemetry Interval)** | React `setInterval(..., 300)` in `App.tsx` | 300 ms wall-clock cadence | React `stats` telemetry and inspected-organism UI synchronization only | Does not advance simulation state; browser throttling affects telemetry refresh, not the ecology timestep. |

### 2.3 Exact Frame Execution & Event Flow (`AquariumSceneManager.render()`)

1. **Camera & Tour**: `TankCloseUpTourDirector.update(dt)` computes `passiveBlend` and `autoFocusVignette`; tracks `trackedOrganism` if active. Presentation receives the clamped frame delta even when simulation is paused.
2. **Diurnal Lighting**: `dayNightCycle` advances on scene simulation time and updates circadian lighting. Underwater weather state advances only inside the shared fixed-step callback; its snapshot drives surge/turbidity/thunder presentation and field inputs.
3. **Shared authoritative 60 Hz step**: the scene accumulator advances underwater weather, cognitive ecology, `BoidSimulation4D`, `MicroFaunaSimulation` and `ProceduralFloraSimulation` with the same `fixedDt`. Weather regime smoothing, automatic cycling, thunder RNG and surge phase are fixed-step state. Fish previous-position snapshots remain renderer-owned interpolation history. Micro-fauna advances crab/snail/shrimp/medusa state; flora advances biofilm growth and redraws its canvas only when dirty.
4. **Ecology-to-Boid Identity Bridge (`aquariumScene.ts:222`)**: Renderer reads `ecologySim.agents` and mutates matching `Boid4D` fields (`ecologicalAgentId`, `behaviourType`, `energyLevel`, `hungerDrive`, `fearDrive`, `isBursting`, `curiosityTimer`) by exact string `id`.
5. **Terrain & Volumetric Field**: `landscapeSim.setRenderTime4D(w)` updates active projection; `volumetricField.step(...)` runs in exact `1/30s` quanta from a retained accumulator, consuming every due step and preserving fractional remainder, then uploads `Data3DTexture` + `DataTexture` column shadows.
6. **Benthic, Lava & Plant Lifecycle**: `plantLifecycleSim.update(fixedDt,...)` advances L-system/genome plant state inside the shared 60 Hz scheduler; plant material uniforms remain render-stage work. `geologicalFormations.update(...)` still steps 16 landmarks and `GpuLavaSimulation` on the render path; coral/seaweed/anemone ecosystems update anchors & shaders.
7. **Non-Boid Fauna & Visual Managers**: micro-fauna state is advanced in the shared 60 Hz step; `noveltiesManager` updates tube worms, garden eels, comb jellies, chrono-lens sphere and bubble rings; `ordersManager` updates 8 taxonomic orders; `BoidMorphologyManager.update()` writes packed GPU instanced buffers.
8. **Acoustic & Visual Projection**: `ecologySim.acousticProjection` derives continuous mix + spatial events for `aquariumAudio`; `ScreenSpaceDisplacementPass` executes Beer-Lambert volumetric raymarching, optional `UnrealBloomPass` magma bloom, vignette, and tone mapping.

### 2.4 Event & Multi-Scalar Stepping inside `EcologySimulation.update()` (`src/simulation/EcologySimulation.ts:227-648`)

`SimulationClock.advance(rawDtSeconds)` gates six frequency channels inside the fixed-step ecology loop:
- **Always (`simDt > 0`, 60Hz threshold when driven smoothly; ~3.3Hz actual due to 300ms interval)**: `environment.update()`, `environmental.observer`, `anticScheduler.update()`, agent kinematics integration, agent `metabolism`, acoustic perception.
- **10 Hz (`PERIOD_PERCEPTION`)**: `AcousticDerivationEngine.update()`, agent sensory sampling (`fields`, neighbors, acoustics).
- **2 Hz (`PERIOD_BEHAVIOUR`)**: `habitats.updateOccupancies()`, agent behaviour evaluation, feeding & reproduction checks, `populations.synchronize()`.
- **1 Hz (`PERIOD_ANTICS`)**: `anticScheduler.candidateGenerator`, antic instantiation, and causal `eventLedger.record(...)` entries.
- **0.1 Hz (`PERIOD_ECOLOGY`)**: `resources.update()`, `fields.update()` (advection/settling/regeneration).
- **0.02 Hz (`PERIOD_SUCCESSION`)**: `phaseEngine.calculateMetrics()` & `evaluateTransitions()`.

---

### 2.7 Gravity and buoyancy

`GravityField` (`src/space/fields/GravityField.ts`) supplies uniform downward acceleration in +Y-up aquarium coordinates and computes net vertical acceleration from relative body/fluid density. Fish use per-species relative-density profiles; gravity is applied after inertial-mass normalization so gravitational acceleration remains mass-independent. Passive plankton settle while depth-keeping plankton counteract the field through their existing depth controller. Food pellets receive gravity plus vertical exponential water drag. Spatially varying currents and internal-wave velocities remain independent field contributions. Tests: `tests/gravity_field.test.ts` and `tests/species_buoyancy.test.ts`.

### 2.6 Habitat succession

`HabitatManager.update()` advances cover density only for `VEGETATION` and `BENTHIC_SUBSTRATE` habitats. Local nutrient, illumination, and oxygen samples determine logistic growth suitability; occupancy above 65% of habitat capacity imposes grazing pressure; environmental disturbance causes exponential cover loss. Open-water and cave profiles are unchanged. The update runs on the ecology channel and modifies the already-persisted `Habitat.environment.coverDensity` field; it adds no parallel habitat state. Tests: `tests/habitat_succession.test.ts`.

The historical `EcologicalEventLedger` also now assigns deterministic timestamp/sequence IDs instead of `Math.random()` identifiers; the sequence is serialized and restored, with backward-compatible fallback for older snapshots. Regression coverage: `tests/ecological_event_ledger_determinism.test.ts`.

### 2.5 Transient ecological signal coupling

`EcologicalSignalField` (`src/ecology/events/EcologicalSignalField.ts`) is a bounded transient cue layer, distinct from the historical `EcologicalEventLedger`. It stores spatially local feeding/disturbance/alarm/sediment/shelter traces with deterministic monotonically assigned IDs and exponential half-life decay. Feeding currently emits a trace and a newly triggered acoustic startle emits an alarm trace; nearby cognitive agents sample them on their staggered perception schedule, with feeding traces increasing curiosity and disturbance/alarm traces increasing fear. The field has a fixed capacity (default 256), FIFO overflow, and caller-owned query buffers. It is not persisted and does not own environmental concentrations; authoritative fields remain responsible for those quantities. Tests: `tests/ecological_signal_field.test.ts`.

### Render-only visual LOD — taxonomic marine orders

`TaxonomicOrdersManager.update()` receives the active camera. At camera distance greater than 25 world units from the aquarium origin, CPU-side instance transforms, terrain-normal queries, and local response calculations are throttled to 30 Hz using an accumulated render delta. Shader `uTime` and `uNightGlow` uniforms remain current each display frame. The near-view path is unchanged. This scheduler gates presentation work only; it does not gate boid or cognitive ecology simulation, mutate simulation clocks, or consume random state. Current scope is one manager and one distance threshold; hysteresis and broader per-instance LOD remain unimplemented. No performance result has yet been measured.

## 3. Authoritative State Ownership Matrix

| Domain | Authoritative Owner | Parallel / Shadow Copies | Sync / Projection Mechanism | Known Ownership Split or Drift |
| :--- | :--- | :--- | :--- | :--- |
| **Boid & Firefly Kinematics** | `BoidSimulation4D` (`src/simulation/boids4D.ts`) | `BoidMorphologyManager` stores cached `PostureState` & `prevVelocities` by ID | `aquariumScene.ts` reads `boids`/`fireflies` directly into instanced buffers & morphology attributes | `agent.position` inside `EcologySimulation.agents` integrates its own 3D position independently and is never rendered. |
| **Cognitive Agents** | `EcologySimulation.agents` (`src/simulation/EcologySimulation.ts`) | `Boid4D` carries shallow scalar copies (`energyLevel`, `hungerDrive`, `fearDrive`, `behaviourType`) | `bridgeEcologicalStateToBoids()` (`aquariumScene.ts:222`) triggered inside `render()` | Only **20 of 193 fish boids** (`macro_agent_1..3`, `meso_agent_1..15`) exist as `EcologicalAgent`s; `meso_agent_16..190` are unmatched. New agents from `handleAgentReproduction()` (`agent_gen_*`) have no spawned `Boid4D` body. Benthic `fauna_hermit_1`/`fauna_snail_1` do not bridge to `microFaunaSim` (`crab_0..`, `snail_0..`). |
| **Domain Ontology** | `AquariumOntology` singleton (`src/ontology/AquariumOntology.ts`) | None (read-only graph) | Queried by UI (`OrganismDossierCard`, `EcosystemInspectorModal`) and tests | Structural/trophic relations are metadata/UI descriptors; boid and agent runtime rules do not execute queries against ontology edges. |
| **Ecology Fields & Internal Waves** | **Split across 3 systems**: `DiscreteEnvironmentalFieldGrid` (14×8×6, in `EcologySimulation`), `EnvironmentalWorldManager` (scalar tank model, in `EcologySimulation`), `VolumetricEcologyField` (28×14×12, in `AquariumSceneManager`) | Two separate `InternalWaveField` instances (`boidSim.internalWaveField` vs `ecologySim.fields.internalWaveField`) | `VolumetricEcologyField` uploads `volumeTexture3D`/`columnTexture2D` to GPU shaders and erosion displacement to `LandscapeProjection`; `EnvironmentalWorldManager.getVisualProjection()` blends partially into water fog/flow | Weather modulates `boidSim.internalWaveField`, while `ecologySim.fields.internalWaveField` stays unmodulated. `VolumetricEcologyField` lives in the renderer rather than simulation state. |
| **`w` Coordinate (4th Dimension)** | `BoidSimulation4D.currentTimeW` (plus per-entity `Boid4D.w`, `FireflyBoid4D.w`, `SalpChainState.w`, `CombJellyState.w`) | `EcologicalAgent.latentState.temporalW` (rarely coupled to `boidSim.currentTimeW`) | `computeWPresence()` and `resolveLocalChronoW()` compute visibility, biome weights, terrain slice, and Chrono-Lens offset | `Boid4D.w` drifts dynamically (`vw`), `Salp`/`CombJelly` drift slowly, while `Coral`/`Seaweed`/`Anemone`/`Geological` landmarks use static `preferredW`. |
| **Clocks (`w` vs Sim Time vs Wall Time)** | `SimulationClock` (Loop B, `EcologySimulation`) vs `THREE.Clock` + `BoidSimulation4D.currentTimeW` & `waveElapsedTime` (Loop A) | Wall-clock leaks: `performance.now()` (`boids4D.ts:756,1872`, `flora.ts:35,147`), `Date.now()` (`boids4D.ts:637`, `ObserverModel.ts:22,53`), `THREE.Clock.elapsedTime` | Separate getters (`telemetry.simulationTime` vs `stats.currentTimeW`) | `SimulationClock` does not govern `BoidSimulation4D`, `MicroFaunaSimulation`, `VolumetricEcologyField`, or `PlantLifecycleSimulation`. Calling `performance.now()` inside `updateFishBoids()` and `updateFireflies()` breaks seeded determinism across runs. |
| **Persistence** | `WorldPersistenceService` (`src/core/persistence/WorldPersistence.ts`) wrapping `localStorage` (`uews_ecology_world_state_v0.1`) | Manual UI trigger in `EcosystemInspectorModal.tsx:78-96` | `ecologySim.captureWorldState()` / `restoreWorldState()` | Persists **only** `EcologySimulation` (`schemaVersion: '0.1'|'0.2'`). Omits `BoidSimulation4D`, `VolumetricEcologyField`, `LandscapeEvolutionSystem`, `MicroFaunaSimulation`, `ProceduralFloraSimulation`, `UnderwaterWeatherSystem`, and PRNG seeds. `EcologySimulation.captureWorldState()` defaults `version = '0.1'` even though modal UI labels snapshots `(v0.2)`. |

---

## 4. Subsystem Capability Matrix

Classifications strictly follow M0.1 rules: `tested` (core invariants covered by executable Vitest assertions), `weakly tested` (partial unit checks, heavy mocks, or source-string regex checks rather than runtime behavior), `partial` (implemented across subsets or incomplete coupling), `visual-only` (presentation/shader/WebGL effect without authoritative ecology loop or headless test), `absent` (claimed/expected or missing).

| Subsystem | Classification | Authoritative Source of Truth | Update Owner & Cadence | Key Interfaces | Test Status | Verified Notes / Gaps |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **4D Biome Continuum** | `tested` | `src/biome/BiomeField4D.ts` | Read on demand by `aquariumScene.ts` (`render()`) and `boids4D.ts` | `sampleBiomeAt(w)`, `computeWPresence()`, `getSpeciesBiomeCenter()` | **Tested** (`tests/biome_field.test.ts` — 7 tests) | Hermite blending, toroidal wrap `w ∈ [0, 100)`, and biome anchors verified. |
| **4D Terrain & Differential Geometry** | `tested` | `src/landscape/Landscape4DField.ts`, `LandscapeGeometry.ts`, `LandscapeProjection.ts`, `FeatureRegistry` | `LandscapeEvolutionSystem` driven by `aquariumScene.ts` (`render()`) | `setRenderTime4D(w)`, `getHeightAt(x, z)`, `evaluateMetrics()` | **Tested** (`tests/task_007*.test.ts`, `task_001*`, `task_002*` — 105 tests total) | Strongest test coverage in repo: periodicity, Hessian curvature, keyframe continuity, feature suitability. |
| **Mode-1 Internal Waves** | `tested` | `src/space/fields/InternalWaveField.ts` | Owned & stepped separately in `BoidSimulation4D` and `DiscreteEnvironmentalFieldGrid` | `evaluateAt(x,y,z,t)`, `sampleSurfaceSlickFactor()`, `setWaveMode()` | **Tested** (`tests/internal_waves.test.ts` — 6 tests) | Divergence-free kinematics & plankton guild bifurcation tested; duplicate instances between Loop A and Loop B diverge in runtime. |
| **Boid & Firefly Flocking Kernel** | `weakly tested` | `src/simulation/boids4D.ts` | `AquariumSceneManager.render()` (variable `dt <= 0.05`) | `update(dt)`, `addFood()`, `setChronoLens()`, `addFluidVortex()` | **Weakly tested** (`tests/boids_obstacles.test.ts` — 8 tests; `immersive_passive_tour.test.ts`) | Obstacle repulsion & tour hooks tested; spatial-grid neighbour correctness at wrap boundaries, Kuramoto sync dynamics, feeding, and Bergmann-Iollo burst/coast lack unit/property tests. Stochastic boid draws now use the owned seeded PRNG; wall-clock coupling and cross-subsystem RNG persistence remain open. |
| **Evo-Devo Morphology & Posture** | `tested` | `src/morphology/MorphologicalGrammar.ts`, `MorphologicalSignature.ts`, `PostureState.ts`, `BoidMorphologyManager.ts` | `AquariumSceneManager.render()` | `generateMorphologicalSignature()`, `BoidMorphologyManager.update()` | **Tested** (`tests/morphology.test.ts`, `boid_morphology_locomotion.test.ts` — 41 tests) | CPU grammar, bounded attributes, hysteresis, and GPU shader equivalence parity tested; actual WebGL shader compilation untested in Node. |
| **Volumetric Ecology Field (3D Grid)** | `tested` | `src/space/fields/VolumetricEcologyField.ts` | **Renderer-owned**: `AquariumSceneManager.render()` (~30 Hz accumulator) | `step(inputs)`, `injectImpulse()`, `getTopErosionCrests()`, `getErosionDisplacementAt()` | **Tested** (`tests/volumetric_ecology.test.ts` — 5 tests) | Solver bounds, obstacle masking, bloom shading, and Shields erosion tested; transport uses a kinematics/nutrients-only internal-wave sampling path and reuses prepared horizontal wave shape per vertical grid column; unused thermodynamic profiles are skipped; ownership sits in renderer instead of simulation kernel. Prepared-vs-standard wave parity is covered by `tests/internal_waves.test.ts`; runtime performance gain is not yet measured. The voxel kernel also hoists airstone and school-wake horizontal invariants out of the vertical loop without changing the school-distance arithmetic order; performance remains unmeasured. Vertical Mode-1 eigenfunction and derivative are precomputed per voxel depth for each solver step and reused across horizontal columns; the benthic sample depth is cached separately. Exact-coordinate parity tests cover all three wave modes. Performance gain remains unmeasured. Full-vs-lean wave parity is covered by `tests/internal_waves.test.ts`; runtime performance gain is not yet measured. |
| **Underwater Weather Engine** | `tested` | `src/ecology/environment/UnderwaterWeatherSystem.ts` | **Renderer-owned**: `AquariumSceneManager.render()` | `update(dt, elapsed)`, `setWeather()`, `snapshot` | **Tested** (`tests/underwater_weather.test.ts` — 6 tests) | Regime profiles & hysteresis tested; not saved by persistence. |
| **Cognitive Agents & Behaviour** | `weakly tested` | `src/agents/`, `src/simulation/EcologySimulation.ts` | `App.tsx` 300ms `setInterval` (`SimulationClock`) | `EcologicalAgent.update()`, `EcologicalAgent.perceive()` | **Weakly tested** (`tests/agent.test.ts`, `behaviour.test.ts` — 9 tests) | Only 20 agents exist; decoupled from 175/190 meso boids; own position diverges from rendered boid positions. |
| **Identity Bridge (`Ecology` ↔ `Boid4D`)** | `partial` | `bridgeEcologicalStateToBoids()` in `src/rendering/aquariumScene.ts:222` | `AquariumSceneManager.render()` | Matches `agent.id === boid.id` | **Tested for contract subset** (`tests/task_006_consolidation.test.ts`, `task_006a_identity.test.ts` — 14 tests) | Lives in renderer rather than simulation coordinator; leaves 90%+ of meso boids unbridged and fails to spawn/despawn boids on agent reproduction/death. |
| **Environmental World & Discrete Fields** | `tested` | `src/ecology/environment/EnvironmentalWorldManager.ts`, `src/space/fields/EnvironmentalField.ts` | `EcologySimulation.update()` (Loop B) | `getVisualProjection()`, `getAcousticBoundary()`, `sample()`/`add()` | **Tested** (`tests/environment.test.ts`, `task_003_environment.test.ts` — 12 tests) | Runs at fixed `0.3s` Loop B interval independently of boids/weather. |
| **Antics, Phases, Habitats, Populations, Ledger** | `tested` | `src/antics/`, `src/phases/`, `src/ecology/habitats/`, `src/population/`, `src/history/` | `EcologySimulation.update()` (Loop B) | `evaluateTransitions()`, `eventLedger.record()`, `captureWorldState()` | **Tested** (`tests/antics.test.ts`, `phases.test.ts`, `increment_004.test.ts`, `simulation.test.ts` — 15 tests) | Only sees the 20 agents in `EcologySimulation`, not the full 433-boid simulation. |
| **Domain Ontology Knowledge Graph** | `tested` | `src/ontology/AquariumOntology.ts`, `src/ontology/CausalCouplingAudit.ts` | Static singleton queried by UI & `AquariumTaxonomicOrders` | `validate()`, `resolveNode()`, `getOutgoingRelations()`, `auditOntologyRelations()` | **Tested** (`tests/ontology.test.ts` — 5 tests; `tests/causal_coupling_audit.test.ts` — 5 tests) | Validated acyclic graph (44 relations). M3.1 audit (`CausalCouplingAudit.ts`) classifies 0 exact `behaviourally_active` edges, 23 `partial` edges (including `biofilm_periphyton` blocked at `BehaviourSystem.ts:208` `'biofilm'` vs `'biofilm_patch'`), and 21 `metadata_only` edges; complete foraging/survival/reproduction causal loops execute via `food_pellet` and `detritus`. |
| **Acoustic Ecology & Web Audio** | `partial` | Derivation/Projection: `src/ecology/acoustic/` ; Synth: `src/audio/AcousticSoundscapeEngine.ts`, `aquariumAudio.ts` | Derivation in `EcologySimulation` (10Hz); Synth & Projection in `aquariumScene.ts` | `AcousticDerivationEngine.update()`, `AcousticProjection.projectMix()`, `aquariumAudio` | **Acoustic model tested; Web Audio unverified** (`tests/acoustic_ecology.test.ts`, `acoustic_perception.test.ts` — 22 tests) | Headless acoustic math and agent lateral-line perception tested; `AudioContext` synthesis in `aquariumAudio`/`AcousticSoundscapeEngine` is browser-only and untested. |
| **World Persistence & Recovery** | `partial` | `src/core/persistence/WorldPersistence.ts`, `src/core/state/WorldState.ts` | Manual buttons in `EcosystemInspectorModal.tsx` (`localStorage`) | `captureWorldState()`, `restoreWorldState()`, `saveWorld()`, `loadWorld()` | **Weakly tested** (`tests/persistence.test.ts` — 3 tests) | Saves/restores only `EcologySimulation` (`agents`, `resources`, `fields`, `clock`, `phase`, `ledger`). Omits `BoidSimulation4D`, `VolumetricEcologyField`, `LandscapeEvolutionSystem`, `MicroFauna`, weather, and RNG state. Shallow schema check (`isValidWorldStateV01`). |
| **Observer Model** | `partial` | `src/observer/ObserverModel.ts` | `App.tsx` calls `recordInteraction()` & `ecologySim.observer.update()` | `recordInteraction()`, `recordBlur()`, `recordFocus()`, `update()` | **Absent in dedicated unit tests** (touched incidentally in acoustic/tour tests) | `recordBlur()` and `recordFocus()` are defined on `ObserverModel` but **never wired** to `window` `blur`/`focus` events anywhere in `src/`. |
| **Micro-Fauna & Soft-Body Medusae** | `weakly tested` | `src/simulation/microFauna.ts`, `src/rendering/microFaunaRender.ts` | `AquariumSceneManager.render()` | `update(dt, dayNightPhase)`, `startleNearby()`, `dropSubstrateWafer()` | **Weakly tested** (`tests/crab_behavior.test.ts`, `jellyfish_softbody.test.ts` — 19 tests) | Crab gaits and jellyfish spring-damper/Verlet constraints tested; snail glass peristalsis, shrimp escape, and audio callbacks mostly visual/untested. |
| **Botanical Lifecycles & Glass Biofilm** | `weakly tested` | `src/simulation/plantLifecycle.ts`, `src/simulation/flora.ts`, `src/rendering/plantGenome.ts` | `AquariumSceneManager.render()` | `PlantLifecycleSimulation.update()`, `ProceduralFloraSimulation.update()` | **Weakly tested** (`tests/plant_genome.test.ts` — 6 tests) | Genome generation tested; DOM-bound `ProceduralFloraSimulation` canvas & lifecycle colonization coupling lack integration tests. |
| **GPU Lava Simulation** | `weakly tested` | `src/rendering/gpuLavaSimulation.ts` | `GeologicalFormationManager.update()` inside `render()` | `update(dt, heatDrive, ...)`, `getDiagnostics()` | **Weakly tested** (`tests/gpu_lava.test.ts` — 6 tests) | Tests inspect GLSL shader strings, Kelvin math helpers, and **headless CPU fallback**; WebGL2 ping-pong FBO execution is not tested in real WebGL. |
| **Sessile Ecosystems & Non-Boid Orders** | `weakly tested` | `coralEcosystem.ts`, `seaweedEcosystem.ts`, `anemoneEcosystem.ts`, `benthicNovelties.ts`, `taxonomicOrders.ts`, `geologicalFormations.ts` | `AquariumSceneManager.render()` | `update(...)`, `getInspectionAtRay()` | **Weakly tested** (`coral_ecosystem`, `seaweed_ecosystem`, `anemone_phenotypes`, `taxonomic_orders`, `geological_features`, `emergent_novelty_systems`, `novelty_features` — 26 tests total) | Construct geometries/catalogs and step headless updates; actual Three.js shader injection (`onBeforeCompile`) and visuals are unverified headlessly. |
| **HDR Post-Processing, Volumetrics & Rendering Pipeline** | `visual-only` | `src/rendering/aquariumScene.ts`, `screenSpaceDisplacement.ts`, `waterSurfaceShader.ts`, `surfaceMaps.ts`, `tankTourDirector.ts` | `AquariumSceneManager.render()` | `ScreenSpaceDisplacementPass.render()`, `UnrealBloomPass` | **Visual-only / string-check tests** (`tests/optical_grounding.test.ts`, `surface_maps.test.ts` — 9 tests) | `optical_grounding.test.ts` inspects shader strings; no headless WebGL canvas rendering or frame-pixel verification exists. |
| **Public Observatory Wrapper (Astro) & React HUD** | `absent` (test-wise) | `src/pages/*.astro`, `scripts/build-site.mjs`, `src/App.tsx`, `src/components/*.tsx` | User DOM / Browser navigation | Static build (`npm run build`), React state & modals | **Absent** (0 Vitest / Playwright / RTL tests) | Verified only via TypeScript check (`npm run lint`) and static build (`npm run build`). |

---

### Headless kernel boundary (2026-12-10)

`tests/headless_simulation_boundary.test.ts` constructs `BoidSimulation4D` and `EcologySimulation` without importing or constructing `AquariumSceneManager`, Three.js scene objects, React components, canvas, or DOM. It verifies seeded replay determinism for identical inputs and fixed-step cognitive-ecology consistency across 30 Hz and 60 Hz caller partitions. This proves the two simulation kernels are independently executable; it does not yet establish that renderer-owned volumetric, weather, terrain, or flora systems have been fully extracted from the aquarium orchestration layer.

## 5. Test Suite Inventory & Untested Critical Paths

All **40** files under `/tests/*.test.ts` pass under Vitest (332 individual `it(...)` tests observed at audit time). Grouping by coverage depth:

### 5.1 Suite Inventory by Domain

- **4D Terrain, Feature Registry & Biomes (6 test files, 112 tests)**:
  - `biome_field.test.ts` (7), `task_001_feature_registry_v2.test.ts` (22), `task_002_feature_registry_v2_completion.test.ts` (16), `task_007_landscape_evolution.test.ts` (23), `task_007a_landscape_features.test.ts` (31), `task_007b_projection_conformance.test.ts` (13). Strong mathematical & property testing.
- **Fluids, Internal Waves & Environment (7 test files, 37 tests)**:
  - `internal_waves.test.ts` (6), `volumetric_ecology.test.ts` (5), `underwater_weather.test.ts` (6), `environment.test.ts` (4), `task_003_environment.test.ts` (8), `optical_grounding.test.ts` (4), `surface_maps.test.ts` (4). Note `optical_grounding.test.ts` mostly validates shader source substrings.
- **Morphology & Locomotion (3 test files, 49 tests)**:
  - `morphology.test.ts` (27), `boid_morphology_locomotion.test.ts` (14), `boids_obstacles.test.ts` (8).
- **Artificial Ecology, Cognition, Ontology & Acoustic (12 test files, 69 tests)**:
  - `agent.test.ts` (5), `behaviour.test.ts` (4), `antics.test.ts` (4), `phases.test.ts` (4), `increment_004.test.ts` (5), `simulation.test.ts` (3), `persistence.test.ts` (3), `ontology.test.ts` (5), `task_006_consolidation.test.ts` (6), `task_006a_identity.test.ts` (8), `acoustic_ecology.test.ts` (16), `acoustic_perception.test.ts` (6).
- **Benthic Ecosystems, Soft-Bodies, Lava & Tour (12 test files, 65 tests)**:
  - `crab_behavior.test.ts` (12), `jellyfish_softbody.test.ts` (7), `plant_genome.test.ts` (6), `gpu_lava.test.ts` (6), `immersive_passive_tour.test.ts` (6), `geological_features.test.ts` (5), `novelty_features.test.ts` (5), `emergent_novelty_systems.test.ts` (5), `anemone_phenotypes.test.ts` (4), `coral_ecosystem.test.ts` (3), `seaweed_ecosystem.test.ts` (3), `taxonomic_orders.test.ts` (3).

### 5.2 Untested Critical Paths

1. **Loop A ↔ Loop B Desynchronization**: Zero integration tests execute `BoidSimulation4D` + `EcologySimulation` together under pause (`timeFlowDirection === 0` / `clock.isPaused`), speed scaling, or tab blur.
2. **`BoidSimulation4D` Spatial Hash & Wrap Boundaries**: No brute-force vs spatial-grid parity test exists for neighbor queries or across the toroidal `w = 0 ↔ 100` boundary (`fishGrid` indexes only `(x, y, z)`, while `w` is checked post-lookup).
3. **`BoidSimulation4D` Core Physics Loop (`updateFishBoids`, `updateFireflies`, Kuramoto Sync, Chrono-Lens)**: Obstacle tests do not verify flock stability, Kuramoto convergence/order parameter $R$, feeding energy/depletion feedback, or non-`NaN` invariants over long runs.
4. **Seeded Determinism Across Rendering-Coupled Systems**: `boids4D.ts` stochastic draws are now routed through `SeededRandom` and covered by `tests/boid_seed_determinism.test.ts`; remaining `performance.now()` / `Date.now()` coupling and `microFauna.ts` RNG paths still need audit.
5. **UI, Persistence End-to-End, and Web Audio**: `App.tsx`, `EcosystemInspectorModal`, `localStorage` corruption/migration handling, partial world-state restore divergence (restoring `EcologySimulation` while leaving `BoidSimulation4D` un-restored), WebGL shaders (`onBeforeCompile`, `GpuLavaSimulation` FBO passes, `ScreenSpaceDisplacementPass`), and `AudioContext` sound synthesis have zero automated tests.
6. **Headless Simulation Isolation**: No CI check verifies headless ecology/physics progression drives intended state without constructing `AquariumSceneManager` or DOM canvas elements (`ProceduralFloraSimulation` directly calls `document.createElement('canvas')` in its constructor).

---

## 6. Documentation-vs-Code Audit (`README.md`, `docs/README.md`, `docs/01`–`05`)

| Location | Documented Claim | Actual Executable Code | Discrepancy Type |
| :--- | :--- | :--- | :--- |
| `README.md:161-162`, `docs/05-cognitive-ecology-ontology-and-audio.md:12` | Seaweed ecosystem has **"20 Clumps, 6 Growth Forms"** (*Bull Kelp, Sea Lettuce, Bladderwrack, Feather Caulerpa, Ribbon Eelgrass, Crimson Dulse*). | `src/rendering/seaweedEcosystem.ts:24-31, 272-276` implements **32 clumps** across **7 growth forms** (includes `'sea_moss'`). | Stale count |
| `docs/01-4d-spacetime-and-terrain.md:36-39` | Biome IDs listed as `sunlit_kelp_shallows`, `tropical_reef_crest`, `twilight_mineral_basin`, `abyssal_xenobotanical_glow`. | `src/biome/BiomeField4D.ts:8-12` defines `BiomeId` as `'sunlit_lagoon' \| 'coral_crest' \| 'twilight_canyon' \| 'abyssal_trench'`. (The doc used display titles instead of enum IDs.) | Identifier mismatch |
| `docs/01-4d-spacetime-and-terrain.md:26` | Organism `temporalAlpha` opacity *"decays smoothly via a Gaussian window centered on `currentTimeW`"*. | `src/simulation/boids4D.ts:802-803` uses a **quadratic parabolic cutoff** `Math.max(0, 1 - (dw / temporalWindow)^2)` (floored at `0.06`/`0.05` if `showTemporalEchoes`), not a Gaussian $\exp(-d^2/\sigma^2)$. | Formula mismatch |
| `docs/03-evo-devo-morphology-and-locomotion.md:64-65` | Kuramoto fireflies synchronize via **local spatial-grid neighbor coupling** $\frac{K}{N_i} \sum_{j \in \mathcal{N}(i)} \sin(\theta_j - \theta_i)$. | `src/simulation/boids4D.ts:1859-1908` uses an **$O(N)$ global mean-field** vector `(sumCos, sumSin)` modulated by a spatial sine wave (`meanPhase + spatialWaveOffset - flashPhase`), not local spatial neighbor sets $\mathcal{N}(i)$. | Algorithm mismatch |
| `docs/05-cognitive-ecology-ontology-and-audio.md:24` | Fish are governed by bounded `EcologicalAgent` minds coupled strictly 1:1 into `Boid4D` via string IDs. | Only **20 of 193 fish boids** have an `EcologicalAgent`; **175 meso boids**, offspring `agent_gen_*`, `microFauna`, `taxonomicOrders`, and `benthicNovelties` have no agent mind; the bridge runs inside `aquariumScene.ts:222` (the renderer); agent `position` updates separately and is never rendered. | Aspirational / Partial coupling |
| `docs/05-cognitive-ecology-ontology-and-audio.md:31-32` | Ecosystem succession transitions across **five** epochs (`GENESIS` → `EQUILIBRIUM`). | `PhaseTransitionEngine.ts` and `EcologicalPhase.ts` implement **nine** phases (adding `PERTURBATION`, `SUCCESSION`, `COLLAPSE`, `REGENERATION`). | Understated in doc |
| `docs/05-cognitive-ecology-ontology-and-audio.md:33` | Window blur throttles non-essential screen-space wake via `ObserverModel`, and simulation/idle catch-up persist independently of UI. | `ObserverModel.recordBlur()`/`recordFocus()` are **never called** in `App.tsx` or `aquariumScene.ts`; `WorldPersistenceService` must be triggered manually in the Inspector modal (no automatic save/restore on load). | Unwired hook / Aspirational |
| `docs/02-hydrodynamics-and-internal-waves.md:67-72` | Weather regimes named `clear_calm`, `marine_snowfall`, `benthic_silt_squall`, `biolum_current`. | `UnderwaterWeatherSystem.ts:34-41` uses IDs `'calm'`, `'tidal_surge'`, `'surface_storm'`, `'marine_snow'`, `'silt_squall'`, `'biolum_bloom'`. | Identifier mismatch |
| `README.md:284` | `npm run lint` *"Runs TypeScript type-checking (`tsc --noEmit`)"*. | `package.json:14` runs `"astro sync && tsc --noEmit"`. | Stale after Astro migration |
| `src/App.tsx:125-130` vs actual simulation | Initial telemetry state before first 300ms tick sets `shrimpCount: 6, totalMicroFauna: 18, fireflyMaxCount: 420`. | `MicroFaunaSimulation` (`microFauna.ts:189-194`) spawns `4` shrimp and `16` total entities; `BoidSimulation4D.fireflyCycle` initializes `maxCount: 240`. | Initial UI telemetry mismatch |
| `README.md:107` & `docs/README.md:10-12` | `docs/README.md` links `02-hydrodynamics-and-internal-waves.md`, `03-evo-devo-morphology-and-locomotion.md`, `04-gpu-lava-and-rendering-pipeline.md`, while some older links reference `README.md` table targets; `System Architecture` states `AquariumSceneManager` strictly consumes authoritative simulation state. | `AquariumSceneManager` directly owns & steps `VolumetricEcologyField`, `UnderwaterWeatherSystem`, `LandscapeEvolutionSystem`, `MicroFaunaSimulation`, `TaxonomicOrdersManager`, `PlantLifecycleSimulation`, and runs `bridgeEcologicalStateToBoids()`. `docs/02`, `docs/03`, `docs/04` actual filenames match `docs/README.md` links cleanly (`02-hydrodynamics-and-internal-waves.md`, `03-evo-devo-morphology-and-locomotion.md`, `04-gpu-lava-and-rendering-pipeline.md`). | Architecture boundary inversion |


---

## 7. Post-M0.2 Engineering Follow-up

The baseline profile identified the coarse fish grid as a dominant stress-tier cost. The grid has now been refined to 2.25-unit cells, with query stencil radius computed from the actual interaction radius. This preserves candidate completeness while increasing spatial selectivity. The benchmark harness has been changed in lockstep.

**Not yet verified:** post-change speedup, full spatial-query parity against brute force, browser/GPU performance, and the effect of the finer grid on macro-fish queries. The historical baseline remains valid only as the pre-change measurement.

The broader low-cost/high-reward work is tracked under M5.2 in the development roadmap. In particular, adaptive fidelity, shared environmental interaction fields, behavioural memory, cross-species event coupling, succession and rendering LOD remain separate engineering slices rather than being represented as already implemented.


### Local-perception broad phase (2026-12-10)

`EcologySimulation` now builds a conservative `SpatialHash3D` for living agents on perception ticks when the population reaches 24. Each agent queries only intersecting spatial cells using the larger of its visual and auditory radii; the existing `PerceptionSystem.canPerceive()` remains authoritative for exact distance, field-of-view and toroidal temporal filtering. Populations below the threshold retain the direct scan to avoid index-build overhead. Candidate completeness is covered by `tests/spatial_hash_3d.test.ts`. This is an algorithmic reduction in candidate comparisons for larger populations, not yet a measured speedup; resource perception now uses the same broad phase at 32 or more resources. Resource creation IDs and stochastic dissolution are routed through the ecology-owned seeded PRNG; resource RNG state is not yet persisted.


### Spatial-query candidate-buffer reuse (2026-12-10)

`SpatialHash3D.queryInto()` now fills caller-owned arrays, clearing and reusing them between observers. `EcologySimulation` owns one agent-candidate buffer and one resource-candidate buffer per perception pass, avoiding fresh broad-phase result arrays for every observer. The existing exact `PerceptionSystem.canPerceive()` checks and downstream perceived-entity records remain unchanged. The allocating `query()` convenience API remains available for non-hot-path callers.

Regression coverage extends the existing spatial-hash suite with reusable-buffer identity/clearing, dense-cell completeness/no-duplicates, non-finite query handling, and brute-force neighbour inclusion at negative coordinates and cell boundaries. This validates broad-phase conservatism; it does not yet establish optimal cell sizing or a performance gain.


### Behavioural memory integration (2026-12-10)

The existing episodic memory system already recorded food discoveries and startling hazards, but only food memories influenced subsequent behaviour. Memory identifiers now use per-agent monotonic IDs rather than `Math.random()`, and the next ID is reconstructed from persisted records. Salient-memory selection scans in place rather than allocating a filtered list. `BehaviourSystem` now uses a remembered hazard location as the flee target when no live hazard is perceived, and a positively valued `shelter_found` memory can produce a migration candidate under elevated fear. `EcologySimulation` records shelter discovery on entry to a cave-shelter habitat, with re-entry reinforcing the existing memory.

The steering contract was also corrected: a `flee` target denotes the threat position, because `SteeringSubstrate.flee()` computes a force away from that point. Acoustic and visible hazard candidates now pass the threat location rather than an already-computed escape point. Tests cover deterministic IDs, restore continuation, and remembered threat/refuge targeting. Crab obstacle-bypass memory remains a separate unfinished part of this workstream.


### Fish fixed-step integration and presentation interpolation (2026-12-10)

`AquariumSceneManager` now feeds the accepted scene `simDt` into a `FixedStepAccumulator` configured for 1/60-second fish integration. Before each fish step, the renderer captures previous x/y/z values in a renderer-owned `WeakMap`; the fish instanced-mesh transform interpolates between that sample and the current authoritative `Boid4D` position using the accumulator's fractional remainder. The interpolant is never written to simulation state. New organisms snap to their spawn position, large per-step discontinuities snap to current state, and pause/resume avoids stale interpolation. The 50 ms scene delta cap remains unchanged. Regression coverage is in `tests/fixed_step_accumulator.test.ts` and `tests/position_interpolation.test.ts`; the latter verifies interpolation isolation, spawn handling, discontinuity snapping, and alpha bounds. Fish and cognitive ecology now both integrate at 60 Hz, but retain separate accumulators and therefore are not yet a single shared fixed-step scheduler. No performance gain is claimed before the deferred audit.

### Fixed-step cognitive ecology integration (2026-12-10)

`EcologySimulation.update()` now accumulates render deltas and executes its authoritative coordinator in fixed 1/60-second steps. It accepts at most 200 ms (12 steps) per call, preventing unbounded catch-up after stalls; excess whole-step backlog is discarded while the fractional remainder is retained. The return value aggregates `simDt`, new/completed antics, and acoustic events from all executed substeps. Calls with no explicit delta retain the legacy wall-clock fallback path. Tests compare identical seeded runs at 30 Hz and 60 Hz render partitions and assert the 12-step stall bound. This fixes the cognitive ecology coordinator's variable-step integration; it does not yet unify clocks across the entire aquarium or stagger per-agent perception/behaviour.


### Revision-gated terrain erosion projection (2026-12-10)

`VolumetricEcologyField` exposes a monotonic `revision` incremented after each completed field step. `LandscapeProjection` now bilinearly samples the field's erosion map only when that revision changes, caching the resulting per-vertex displacement and applying it to the current interpolated terrain each render frame. This preserves continuous 4D keyframe interpolation while avoiding repeated field lookups between field updates. The smoothing coefficient is adjusted to 0.36 per nominal 30 Hz field update, equivalent to two successive 0.2 blends at 60 Hz; the cache is invalidated on field attachment, geometry replacement, and buffer resize. A regression test verifies the field is sampled once per revision, not once per display frame. No performance claim is made before the deferred audit.


### Staggered agent behaviour scheduling (2026-12-10)

Added `StaggeredSchedule` with an FNV-1a identity hash and a pure phase-boundary counter. Each ecological agent receives a stable offset within the 0.5-second behaviour period; drive, memory, lifecycle and feeding work executes only when that agent's phase boundary is crossed. The elapsed simulation interval is passed to the agent, including multiple crossed periods during accelerated simulation. Scheduling is independent of array order and does not consume the simulation PRNG. Tests cover stable phases, population distribution, period crossings, and invalid inputs. Perception remains on its existing global 10 Hz trigger and is not yet staggered.

### Volumetric field invariant hoisting and column pass fusion (2026-12-10)

The 4,704-voxel pass now reuses double-precision arrays for depth attenuation and vertical wave terms (14 values) and horizontal wave terms (336 columns), eliminating repeated `exp`, `sin`, and `cos` evaluations inside the voxel loop without quantising cached values to Float32. The subsequent column traversal now computes clarity, optical depth and benthic erosion together, avoiding a second traversal of the 336 columns. Erosion smoothing uses direct row offsets rather than repeated coordinate-to-index helper calls. No numerical approximation was introduced in the cached expressions; full simulation regression and performance verification remain pending CI and the deferred benchmark audit.


### Per-agent staggered perception and reusable indexes (2026-12-10)

Perception and behaviour-candidate generation now run per agent when its stable identity-derived phase crosses the 0.1-second perception interval. This distributes sensory evaluation across fixed simulation ticks while preserving each agent's nominal perception cadence. Lifecycle, drive and memory updates use the same mechanism at the 0.5-second behaviour interval. Phase offsets are cached in a `WeakMap` keyed by agent object; restored agents deterministically reconstruct identical phases from their IDs. The spatial hash is now rebuilt in place, retaining bucket arrays; living-agent, nearby-agent and nearby-resource working buffers persist across ticks. The exact perception predicate is unchanged. The work is phase-distributed, not skipped or distance-approximated; performance and determinism remain subject to CI and the planned audit.

The recurring perception path reuses the spatial-hash bucket arrays as well as its candidate buffers. `SpatialHash3D.rebuild()` empties buckets in place and repopulates them; the map retains keys for previously occupied cells so returning agents reuse their bucket allocations. A regression test verifies that rebuilds do not leak stale candidates.


### Successful crab bypass memory (2026-12-10)

When a crab clears a committed obstacle corridor, it records the obstacle's horizontal location, the successful tangent side, and an eight-second decay timer. On a later encounter with an obstacle near that remembered location, side evaluation receives a substantial preference for the previously successful side and a smaller penalty for the alternative. Memory is spatially matched rather than keyed solely by obstacle array index, so obstacle ordering changes do not invalidate it. A regression test verifies that clearing an obstacle behind the crab records the location and side. The memory biases route selection; current corridor-clearance checks still override it when the remembered side is blocked.

Feeding events generated by these staggered agent updates are accumulated across fixed ticks and consumed/reset by the 10-second ecology channel, preserving the previous environmental activity accounting instead of losing counts between channel boundaries.


### Aquarium-wide fixed-step scheduling (2026-12-10)

`AquariumSceneManager` now owns one `FixedStepAccumulator(1/60, 16)` shared by fish and cognitive ecology. The selected ecology time scale is applied once by `SimulationFrameClock` before accumulation; `EcologySimulation.stepFixed()` bypasses its standalone clock's second time-scale multiplication. For every committed quantum it calls `EcologySimulation.stepFixed(fixedDt, ...)` followed by `BoidSimulation4D.update(fixedDt, ...)`. This removes the scene's former call to `EcologySimulation.update(simDt)`, so the ecology's private accumulator is not nested inside the aquarium scheduler. The public `update(rawDt)` path remains available to standalone callers and tests. The shared accumulator's remainder also drives fish render interpolation. The scene clock tracks accepted simulation time; authoritative kernel clocks track committed fixed steps and can trail by the retained fractional remainder. Other subsystems have not yet been migrated, so this is a shared fish/ecology scheduler rather than total aquarium clock unification. Tests: `tests/ecology_shared_fixed_step.test.ts`.


### Shared authoritative fixed-step extension (2026-12-10)

The aquarium's single 1/60-second accumulator now advances four authoritative kernels in a stable order: cognitive ecology, fish physics, micro-fauna, then procedural glass flora. Crabs, snails, shrimp and medusae no longer integrate from render-frame deltas; biofilm growth cadence and snail-driven cleaning are likewise evaluated only on committed fixed steps. Snail cleaning occurs before the flora canvas is regenerated for that step. The canvas is marked for GPU upload only when a fixed-step update reports a redraw, while the actual texture upload remains in the render stage. Fish interpolation remains presentation-only. Weather, landscape/volumetric fields, plant lifecycle, geological/lava and sessile ecosystem managers remain outside this scheduler. No performance gain is claimed; CI and browser runtime validation remain outstanding.


### Weather and volumetric cadence alignment (2026-12-10)

Underwater weather is now advanced inside the shared 60 Hz scheduler. Regime interpolation, automatic weather cycling, thunder probability/cooldown and surge phase therefore advance only when simulation time is committed; fish receive the updated flow and internal-wave regime before their same-quantum physics update. The weather snapshot remains stable while paused or while the accumulator has not yet committed a full quantum. The volumetric ecology field retains its lower 30 Hz cadence, but now consumes exact 1/30-second steps and subtracts each completed quantum rather than resetting its accumulator to zero. This removes dropped fractional simulation time and correctly services multiple due field steps during accelerated simulation. The field still samples the latest scene inputs for all catch-up steps in a render; this is a bounded approximation, not historical input reconstruction.


### Longitudinal boid pigment and skin-pattern evolution (2026-12-10)

The morphology manager retains each organism's baseline pigment signature while continuously deriving a bounded expressed phenotype from simulation time, deterministic individual phase, biome exposure and stress. Colour variant, Turing frequency, iridescence and photophore density evolve independently. The fish fragment shader advances Turing-pattern coordinates and applies a per-individual chromatophore hue cycle. The existing packed `aEidonomy` attribute is reused; no additional vertex attribute or draw call is introduced. Behavioural chromatophore flush remains a faster, separate physiological response. Test: `tests/boid_pigment_evolution.test.ts`.


## Anemone geometry and morphology integrity (2026-12-10)

The shared radial-lathe column and tentacle meshes use outward-facing triangle winding consistent with their profile parameterisation. This is a rendering invariant, not a material workaround: front-face culling remains enabled, tests inspect the UV winding of every indexed triangle and verify that every non-degenerate face agrees with its interpolated vertex normals. The pedal transition is filleted rather than left as a sharp radial kink, preventing the analytic normals from flipping across the anchor flange. The meshes use higher circumferential tessellation to reduce faceting without increasing draw-call count. Materials retain single-sided rendering; `DoubleSide` is deliberately not used to conceal malformed topology. The tube shader supplies radial wall normals after its constant-radius deformation, and tentacle UV profile coordinates remain strictly monotonic through the buried root.

Cerianthid populations use separately sampled outer marginal and inner labial whorls rather than splitting one golden-angle sequence. Their exposed columns and oral discs have proportions appropriate to the double-whorl form. The tube column shader uses radial wall normals after its constant-radius deformation. Regression coverage checks winding, morphology proportions, finite geometry, anchoring, disturbance retraction, raycast inspection, and lifecycle disposal.


## Simulation regression corrections (2026-12-10)

Acoustic startle candidates now target an escape point displaced away from the sound source. Food pellets use a dense-particle settling model and swept vertical collision against ellipsoidal rock/coral crests, preventing tunnelling and prolonged mid-water suspension. Crab body grounding remains sand-based, while individual foot contacts may use bounded natural ridge support; this avoids both floating over narrow ridges and wholesale elevation onto decorative formations. The signal field prunes traces below a perceptible-intensity floor. Staggered identity phases apply an avalanche finalizer after FNV-1a so sequential IDs distribute across scheduling buckets.

Inherited boid morphology signatures remain immutable during acclimation. Simulation-time, biome and stress effects are calculated as expressed phenotype values and packed directly into the existing GPU eidonomy attributes. Render interpolation retains teleport protection, with the interpolation regression explicitly opting into a larger displacement bound for its ordinary movement sample. Clock source-contract coverage now verifies the shared fixed-step frame clock rather than an obsolete variable-delta expression. Habitat occupancy is computed once per authoritative fixed-step perception snapshot; a 0.1-second update correctly contains six such snapshots.

Regression coverage is maintained in the acoustic, crab, food-obstacle, pigment, signal, interpolation, scheduling, clock, ecology and identity test suites. CI execution is required to confirm the final commit; no browser-rendering or FPS claim is implied.


## Population & spatial field diagnostics (2026-12-11, M2.4)

Added read-only population, diversity, succession, and 14-channel spatial field diagnostics (`src/inspection/PopulationFieldDiagnostics.ts`) backed by non-mutating statistics and 2D XY/XZ slice extractors on `DiscreteEnvironmentalFieldGrid` and `VolumetricEcologyField`. The Ecosystem Inspector `populations` and `fields` tabs evaluate these summaries lazily only while open, and `FieldDiagnosticOverlay` (`src/rendering/fieldDiagnosticOverlay.ts`) renders false-color slices on a pre-allocated `PlaneGeometry` with cached `DataTexture` slots inside `AquariumSceneManager` (`visible = false` by default, zero extraction or upload work when disabled). Verified by `tests/population_field_diagnostics.test.ts` (independent population/field fixtures, 36-step zero-divergence toggle parity, and 10,000-iteration disabled-overhead check).


## Energy & resource accounting (2026-12-11, M3.2)

Added conserved normalized energy (`EU` on `[0, 100]`) and biomass (`RU`) accounting across `EcologySimulation` via `EnergyResourceAccounting` (`src/ecology/accounting/EnergyResourceAccounting.ts`). Partitioned agent expenditure into basal maintenance, speed-coupled locomotion (`0.04 EU / (world·unit)`), and juvenile maturation (`5.0 EU`), replaced free offspring `80 EU` generation with parental energy transfer (`0.75` efficiency + `0.25` overhead), removed phantom positive `energyDelta` grants from `FEEDING_FRENZY`/`RESTING_PERCH`/`SCAVENGER_FEAST` antics, fixed `BehaviourSystem` foraging recognition of `'biofilm_patch'` and `'vegetation_frond'` (promoting `nerite_snail`, `golden_guppy`, and `hermit_crab` $\to$ `biofilm_periphyton` to `3` active ontology edges in `CausalCouplingAudit`), constrained ingestion by `ResourceSystem.consumeDetailed()`, and enforced Monod light/nutrient-limited biofilm/vegetation regrowth plus conserved dissolution/expiry accounting. Exposed cumulative vital counts and zero-discrepancy EU/RU breakdowns through `EcologyTelemetry.energyResourceAccounting`, `IWorldStateV02`, and the Ecosystem Inspector Populations tab; verified by `tests/energy_resource_accounting.test.ts` and `tests/causal_coupling_audit.test.ts`.

