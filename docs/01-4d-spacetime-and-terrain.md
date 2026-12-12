---
title: "4D Spacetime Continuum, Biomes & Differential Terrain Projection"
abstract: "Chronos Aquarium treats its fourth coordinate w as a periodic spatial dimension, interpolates ecological biomes across that coordinate, evaluates analytical four-dimensional topography and curvature, and projects dynamic terrain into Three.js."
domain: spacetime
tags: ["4D geometry", "periodic coordinates", "terrain", "biomes"]
authors: []
authorshipStatus: unknown
implementationStatus: not-assessed
evidenceClass: not-assessed
lastReviewed: null
relatedEntries: []
references: []
---

# 4D Spacetime Continuum, Biomes & Differential Terrain Projection

This document details how Chronos Aquarium treats time ($w$) as a periodic fourth spatial dimension, interpolates ecological biomes smoothly across $w$, evaluates analytical 4D topography and curvature tensors, and projects dynamic terrain to Three.js at 60 FPS with zero per-frame allocations.

---

## 1. Toroidal 4D Space ($w \in [0, 100)$)

Every mobile organism, habitat, benthic formation, and terrain harmonic mode lives in $(x, y, z, w)$ space where:

- $x \in [-14.1, +14.1]$ (tank width)
- $y \in [-6.78, +6.78]$ (water depth)
- $z \in [-6.1, +6.1]$ (front-to-back depth)
- $w \in [0, 100)$ (circular temporal continuum with period $W = 100$)

The observation glass acts as a moving 3D hyperplane $\Sigma_t^3$ intersecting the 4D ocean at $w = \text{currentTimeW}$. Toroidal wrapping strictly enforces $w \in [0, 100)$ via `wrapW` in [`src/space/Metric4D.ts`](https://github.com/zharia/UEWS_experiments_hyperdimensional_boids/blob/main/src/space/Metric4D.ts), guaranteeing $C^\infty$ periodicity across the $w = 100 \leftrightarrow 0$ boundary:

$$\Delta w_{\text{signed}}(w_{\text{from}}, w_{\text{to}}) \in (-50, +50], \qquad \Delta w_{\text{torus}}(w_1, w_2) = |\Delta w_{\text{signed}}(w_1, w_2)| \in [0, 50]$$

### Canonical 4D Metric Contract (`src/space/Metric4D.ts`)

All 4D-coupled subsystems share one canonical weighted $\mathbb{R}^3 \times S^1$ metric with period $L_w = 100.0$ (`CANONICAL_W_PERIOD`) and scale weight $\lambda_w = 0.8$ (`CANONICAL_LAMBDA_W` / `temporalWeight`):

$$d_{4}^2(p, q) = (x_p - x_q)^2 + (y_p - y_q)^2 + (z_p - z_q)^2 + \lambda_w \, \Delta w_{\text{torus}}(w_p, w_q)^2$$

Contract invariants and degenerate handling:
- **Domain & Wrap**: `wrapW` maps finite coordinates onto half-open $[0, 100)$ without `-0` or `100.0` seam spikes; invalid spans or non-finite inputs clamp safely to `minW`.
- **Signed Displacement & Geodesic Midpoint**: `signedDeltaW` chooses `+50` deterministically at exact antipodes ($\Delta w = 50$). Boid cohesion unfolds neighbor coordinates in the focal boid's tangent chart ($w_i + \Delta w_{\text{signed}}(w_i, w_j)$) and biological reproduction uses `toroidalMidpointW` so seam-straddling clusters never pull toward the $w = 50$ antipode.
- **Degenerate Guards**: Non-positive periods yield $\Delta w = 0$; $\lambda_w < 0$ clamps to $0$ (pure $\mathbb{R}^3$ pseudometric); non-finite coordinates fail closed as `Infinity` in `distanceSq4D` / `distance4D` so proximity radii return `false` without `NaN` propagation.
- **Temporal Echoes & Chrono-Lens**: Organism opacity (`temporalSliceAlpha`) decays quadratically over `temporalWindow`. Inside the **4D Chrono-Lens** (`D`), `evaluateLocalTimeW` shifts and wraps local $w$ cleanly onto $[0, 100)$ to reveal past/future animals and flora.

### 4D-Coupled Subsystems vs. Intentional 3D Projections

| Subsystem | Metric Role | Semantics |
| :--- | :--- | :--- |
| `BoidSimulation4D` (flocking, macro–meso flight/symbiosis, food attraction, firefly wake dispersal, temporal slice alpha) | **Canonical 4D** | Weighted $d_4^2$ with $\lambda_w = 0.8$, tangent-unfolded cohesion, and `toroidalDistanceW` slice gating |
| `PerceptionSystem`, `EcologySimulation` reproduction, `AnticCandidateGenerator` | **Canonical 4D** | Physical sensory radius gated by $\Delta w_{\text{torus}} \cdot \text{latentSensitivity} \le 14.0$ (`<= 17.5` w-units); geodesic `toroidalMidpointW` offspring inheritance |
| `BiomeField4D`, `Landscape4DField`, `LandscapeFeature`, `AnemoneEcosystem`, `SandMemoryTraceTracker`, `MicroFauna` medusa wake check | **Canonical 4D** | Period-100 harmonic/toroidal presence, `toroidalDistanceW` scrub detection, and slice-visibility gating (`temporalAlpha > 0.15`) |
| Tank glass enclosure, seabed heightfield collisions, rock/coral obstacles, arch/shelter zones, fluid vortices | **Intentional 3D Projection** | Physical $\mathbb{R}^3$ tank bounds evaluated at the current projection slice |
| `VolumetricEcologyField`, `DiscreteEnvironmentalFieldGrid`, `InternalWaveField`, `AcousticField`, `ResourceSystem` | **Intentional 3D Projection** | Shared $\mathbb{R}^3$ water-column Eulerian grids, internal-wave fields, acoustic propagation, and physical food/detritus items without a per-entity $w$ coordinate |
| `EcologicalAgent` 3D steering, `GpuLavaSimulation`, Verlet tentacles | **Intentional 3D Projection** | Physical $\mathbb{R}^3$ / $\mathbb{R}^2$ tank-slice solvers whose visual emergence scales smoothly by landmark 4D presence |

---

## 2. Continuous 4D Biome Continuum (`src/biome/BiomeField4D.ts`)

Four biome anchors sit at $w \in \{0, 25, 50, 75\}$:

| $w$ Anchor | Biome ID | Optical Palette & Turbidity | Geological & Ecological Bias |
| :--- | :--- | :--- | :--- |
| `0` | `sunlit_kelp_shallows` | Turquoise water, high clarity, crisp caustics | Kelp forests, warm sand, shallow schooling fish |
| `25` | `tropical_reef_crest` | Bright azure currents, moderate haze | Corals, limestone arches, reef grazers |
| `50` | `twilight_mineral_basin` | Slate-indigo water, thermal turbidity | Hydrothermal smokers, volcanic caldera, basalt columns |
| `75` | `abyssal_xenobotanical_glow` | Deep midnight indigo, peak abyssal glow | Bioluminescent blooms ($1.45\times$ fireflies), soft-body medusae |

Between adjacent anchors, weights are blended via cubic Hermite smoothing $3u^2 - 2u^3$ ($u \in [0, 1]$) so water colors, benthic sand tint, fluid currents, nutrient regeneration, and fish **eco-plasticity** transition seamlessly without discrete state jumps.

---

## 3. Analytical 4D Terrain Field (`src/landscape/Landscape4DField.ts`)

Rather than storing an expensive 4D voxel/heightmap grid, seabed elevation $L(x, z, w)$ is evaluated analytically as a sum of integer-harmonic traveling modes and localized 4D Gaussian formations:

$$L(x, z, w) = y_{\text{base}} + \sum_{m} A_m \sin\left(k_{x,m} x + k_{z,m} z + \omega_{w,m} w + \phi_m\right) + \sum_{g \in \text{active}(w)} H_g \exp\left(-\left[\frac{(x - c_{x,g})^2}{r_{x,g}^2} + \frac{(z - c_{z,g})^2}{r_{z,g}^2} + \frac{\Delta w_g^2}{r_{w,g}^2}\right]\right)$$

Key implementation details:
- **Exact $C^\infty$ Periodicity**: Every mode's temporal frequency $\omega_{w,m}$ is an integer multiple of $\frac{2\pi}{100}$, guaranteeing identical terrain elevation, slope, and curvature at $w = 0$ and $w = 100$.
- **Precomputed Slice State (`prepareEvaluation(w)`)**: Temporal phases $\omega_{w,m} w + \phi_m$ and active localized formations ($\Delta w_g^2 < 1$) are cached once per $w$-slice before querying grid vertices, eliminating redundant trigonometric calls.

---

## 4. Differential Geometry & Topological Classification (`src/landscape/LandscapeGeometry.ts`)

Because $L(x, z, w)$ is twice-differentiable analytically, `Landscape4DField` computes exact first derivatives $(\partial_x L, \partial_z L)$ and second derivatives $(\partial_{xx} L, \partial_{zz} L, \partial_{xz} L)$ without finite-difference noise.

From these, `LandscapeGeometryEvaluator.evaluateMetrics(x, z, w)` constructs:

1. **Unit Surface Normal**:
   $$\mathbf{n} = \frac{(-\partial_x L,\; 1,\; -\partial_z L)}{\sqrt{1 + (\partial_x L)^2 + (\partial_z L)^2}}$$
2. **Mean Curvature ($H$)** and **Gaussian Curvature ($K$)**:
   $$H = \frac{(1 + h_z^2) h_{xx} - 2 h_x h_z h_{xz} + (1 + h_x^2) h_{zz}}{2 (1 + h_x^2 + h_z^2)^{3/2}}, \qquad K = \frac{h_{xx} h_{zz} - h_{xz}^2}{(1 + h_x^2 + h_z^2)^2}$$
3. **Hessian Eigenvalues $(\lambda_1, \lambda_2)$** via $\det(\mathbf{H} - \lambda \mathbf{I}) = 0$, classifying every seabed point into `basin`, `peak`, `saddle`, `ridge`, `valley`, or `flat`.

These geometric descriptors drive habitat suitability, hydraulic silt trapping in basins, and landmark anchoring.

---

## 5. Zero-Allocation 60 FPS Keyframe Projection (`src/landscape/LandscapeProjection.ts`)

Updating a $65 \times 33$ terrain mesh + vertex normals every frame directly from analytical 4D harmonics can induce CPU spikes or micro-jitter during slow $w$ playback. `LandscapeProjection` resolves this via **two-keyframe caching**:

1. **Discrete Keyframe Bracket**: The $w$-axis is quantized to `keyframeStepW = 0.12`. Only when $w$ crosses into a new bracket $[w_A, w_B]$ does the projector evaluate analytical heights, clamp boundary vertices flush to the glass interior (`±14.18`, `±6.18`), and compute `BufferGeometry` vertex normals into pre-allocated `Float32Array` buffers (`kfPosA/B`, `kfHeightsA/B`, `kfNormalsA/B`).
2. **Per-Frame Linear Blend**: On every intermediate frame, vertex positions and normals are linearly blended ($\alpha = (w - w_A) / (w_B - w_A)$) in place using pre-allocated typed arrays, plus smoothed hydraulic erosion offsets from `VolumetricEcologyField`—yielding zero GC pressure and shudder-free 60 FPS sand motion.

---

## 6. 16 Evolving Geological Formations (`src/rendering/geologicalFormations.ts`)

Sixteen procedural landmarks (*Volcanic Caldera*, *Black/White Smoker Thermal Vents*, *Limestone Cleaning-Station Arch*, *Cavern Shelter*, *Basalt Columns*, *Brine Pool Trench*, *Crystal Rift*, *Travertine Terrace*, *Sea Stack*, *Karst Hoodoo*, *Obsidian Fissure*, *Methane Hydrate Spire*, *Sunken Temple Ruins*, *Moai Statue*, *Shipwreck Hull*, and *Pagoda Shrine*) emerge and submerge smoothly across $w$ using `smoothstep` emergence curves.

Landmarks export live 3D obstacle bounds into `BoidSimulation4D` (so fish steer around rock pillars and swim through the Limestone Arch), feed hydrothermal updrafts and heat telemetry (`ThermalVentTelemetry`) into `VolumetricEcologyField` and `GpuLavaSimulation`, and anchor benthic anemones and corals flush onto rock slopes.

---

## 7. Three-Clock Architecture & Update Semantics (Sprint M1.2)

Chronos Aquarium strictly separates three distinct quantities that previously leaked into each other:

| Quantity | Symbol / State Fields | Domain & Topology | Authoritative Owner(s) | Evolves During Pause? |
| :--- | :--- | :--- | :--- | :--- |
| **Fourth Spatial Coordinate** | `currentTimeW`, `b.w`, `fb.w`, `latentState.temporalW`, `time4D` | Periodic $S^1$, $w \in [0, 100)$ | `BoidSimulation4D` (slice & boids/fireflies), `EcologySimulation.agents`, `LandscapeEvolutionSystem` | **Only via explicit scrub** (`scrubTimeW`), never automatically |
| **Simulation Clock** | `SimulationFrameClock.elapsedTime` / `AquariumSceneManager.elapsedSimulationTime` (scene frame authority), plus subsystem-local `boidSim.simulationTime`, `SimulationClock.simulationTime`, `floraSim.simulationTime`, `microFaunaSim.simulationTime`, `plantLifecycleSim.simulationTime` | Monotonic $\\mathbb{R}_{\\ge 0}$ ($\\text{s}_{\\text{sim}}$); ecology quantised to 1/60 s | `SimulationFrameClock` supplies the accepted shared frame delta and pause gate; each subsystem retains its integration counter/accumulator | **No** for shared simulation time (`simDt = 0` while paused); presentation may continue on `frameDt` |
| **Wall Clock** | `performance.now()`, `Date.now()`, `clock.lastWallTimeMs`, `ObserverModel` timestamps | Real-world $\text{ms}$ / $\text{s}$ | Browser `requestAnimationFrame`, `SimulationClock` wall-anchor fallback, `ObserverModel` presence adapter, WebGL GPU texture upload throttle, Web Audio synth debounce | **Yes** (real-time presence, FPS metering, audio/render pacing only) |

### 7.1 How $w$ Evolves (Not Elapsed Time)

- **Observation Hyperplane (`BoidSimulation4D.currentTimeW`)**: Advances according to `currentTimeW = wrapW(currentTimeW + timeFlowDirection * timeSpeed * simDt, 0, 100)`. Setting `timeFlowDirection = 0` anchors the $w$-slice while `simDt > 0` continues biological locomotion, feeding, and ecology; setting `timeFlowDirection = -1` traverses $w$ backward while `simulationTime` still increases forward.
- **Mobile Organism $w$ (`Boid4D.w`, `FireflyBoid4D.w`)**: Individual organisms carry an independent periodic coordinate advected by their 4D drift velocity (`w = wrapW(w + vw * simDt, 0, 100)`) and constrained by slice attraction/flocking forces.
- **Cognitive Agent $w$ (`EcologicalAgent.latentState.temporalW`)**: Assigned at spawn and inherited across reproduction via geodesic `toroidalMidpointW`; cognitive agents do not conflate `temporalW` with `clock.simulationTime`.
- **Geological Landmarks & Benthic Reefs (`preferredW`)**: Placed at fixed anchors along $w \in [0, 100)$ with smooth emergence envelopes (`computeWPresence`).

### 7.2 Operational Semantics

1. **Pause (`ecologySim.pause()` / `setPaused(true)` / `togglePaused()`, synced to `boidSim`, `floraSim`, `microFaunaSim`, `plantLifecycleSim`)**:
   - `AquariumSceneManager.render()` computes `simDt = isSimPaused ? 0 : dt`.
   - `elapsedSimulationTime`, `simulationTime`, `currentTimeW` (automatic traversal), organism kinematics, biological timers (pellet TTL `35 s`, biofilm growth `3.5 s`, snail grazing cooldown `1.2 s`, medusa pulse, diurnal/weather oscillation), and `VolumetricEcologyField` freeze with zero drift regardless of wall-clock passage.
   - Interactive camera orbit, close-up tour framing projection, and explicit `scrubTimeW(w)` inspection remain responsive so researchers can inspect the frozen 4D slice.
2. **Reverse & Scrub (`setTimeFlowDirection(-1 | 0 | 1)`, `scrubTimeW(w)`)**:
   - Reversing $w$-flow moves the hyperplane backward through $[0, 100)$ without reversing monotonic metabolic, aging, or food-decay `simulationTime`.
   - Scrubbing wraps onto $[0, 100)$ via `wrapW`, immediately refreshes slice alphas (`refreshSliceVisibility()`), and updates terrain projection (`setRenderTime4D`) without advancing `simulationTime` or stepping physics.
3. **Background-Tab Throttling (`visibilitychange` & Delta Clamping)**:
   - `AquariumSceneManager` listens to `document` `visibilitychange`. While `document.visibilityState === 'hidden'`, rendering and simulation stepping skip frames (`isTabHidden`), `THREE.Clock` backlog is discarded via `clock.getDelta()`, `SimulationClock.resetWallAnchor()` prevents stale wall deltas, and `observer.recordBlur()` transitions presence to `'ABSENT'`.
   - Active frame deltas are bounded by `dt <= 0.05 s` in `AquariumSceneManager` and `MAX_RAW_DT_SECONDS = 0.2 s` (`MAX_WALL_FALLBACK_DT_SECONDS = 0.1 s`) in `SimulationClock`.
   - `EcologySimulation.update()` executes exclusively on the synchronized scene `simDt` rather than a wall-clock `setInterval` (`App.tsx` interval is read-only telemetry).
4. **Idle Catch-Up (`EcologySimulation.catchUpIdleTime(elapsedWallSeconds)`)**:
   - Explicitly bounded to at most `1800` simulation seconds (`30` minutes) stepped in fixed `0.1 s` chunks, and returns immediately with zero steps if `clock.isPaused` is `true` or input is non-finite/non-positive.
5. **Detached Renderer Guarantee**:
   - Constructing simulation modules (`BoidSimulation4D`, `EcologySimulation`, `ProceduralFloraSimulation`, `MicroFaunaSimulation`, `PlantLifecycleSimulation`) without running `AquariumSceneManager.render()` produces zero ecological time drift when `performance.now()` or `Date.now()` advances.
6. **UI Command Boundary**:
   - React HUD and modal components mutate authoritative state exclusively through typed command methods (`scrubTimeW`, `setTimeFlowDirection`, `setTimeSpeed`, `setTemporalEchoes`, `setKuramotoEnabled`, `setKuramotoCoupling`, `setChronoLens`, `setAutoCleaning`, `pause`/`resume`/`togglePaused`/`setTimeScale`/`reset`, `setConformalStrength`/`setQuasiConformalStrength`/`setCurvatureStrength`/`toggleModeActive`, `setEcologyDisturbance`).

### 7.2.1 Fixed-step fish integration and render interpolation

The scene accepts one clamped `simDt` from `SimulationFrameClock`. Fish physics consumes that interval through `FixedStepAccumulator` at exactly $h = 1/60\,\mathrm{s}$ per authoritative update. Its remainder $r$ is retained, with interpolation parameter $\alpha = \min(1, r/h)$. For each fish, the renderer stores the previous fixed-step position $\mathbf{x}_{n-1}$ and reads the current authoritative position $\mathbf{x}_n$; the presentation transform is $\mathbf{x}_{render} = (1-\alpha)\mathbf{x}_{n-1} + \alpha\mathbf{x}_n$. This is a one-step-delayed presentation sample, not a new physical state. It is never fed into steering, collision, perception, ecology, event history, or persistence. Newborns have no previous sample and render at their spawn position; displacements greater than 6 aquarium units in one fixed step are treated as discontinuities and snap to current state. Pausing displays the exact authoritative position, and resuming re-anchors interpolation history. Cognitive ecology also uses 1/60-second steps, but its accumulator remains independent; shared input time does not yet imply a shared substep scheduler.

### 7.3 Multi-Scalar Integration Order & Numerical Bounds (Sprint M1.3)

- **Channel Intervals (`channelDts`)**: `SimulationClock.advance()` reports exact consumed channel deltas (`locomotion` $60\,\text{Hz}$, `perception` $10\,\text{Hz}$, `behaviour` $2\,\text{Hz}$, `antics` $1\,\text{Hz}$, `ecology` $0.1\,\text{Hz}$, `succession` $0.02\,\text{Hz}$) so `EcologySimulation` advances organism aging, drives, and coarse nutrient/oxygen grids linearly with elapsed simulation time regardless of display frame rate or `timeScale`.
- **Timestep-Invariant Damping & Sub-Stepped Diffusion**: Kinematic `vw`, food pellets, fireflies, agent steering/sinking drag, and thermal relaxation use continuous exponential factors (`exp(-c * dt)`), while `DiscreteEnvironmentalFieldGrid` sub-steps explicit 6-neighbor diffusion (`diffusionRate <= 0.85`) to preserve strict positivity and the discrete maximum principle at arbitrary `simDt`.
- **Order, Bounds & Accounting**: The complete frame update sequence (`BoidSimulation4D` $\to$ `VolumetricEcologyField` $\to$ Flora/MicroFauna/Lava $\to$ `EcologySimulation` $\to$ `PhaseTransitionEngine` $\to$ `AcousticDerivation`) and open source/sink non-conservation terms are documented in [`docs/research/model-register.md`](https://github.com/zharia/UEWS_experiments_hyperdimensional_boids/blob/main/docs/research/model-register.md) and verified by [`tests/integration_invariants.test.ts`](https://github.com/zharia/UEWS_experiments_hyperdimensional_boids/blob/main/tests/integration_invariants.test.ts).

---

## 8. Projection & Slice Inspection Observatory (Sprint M2.1)

Because the aquarium glass projects 4D coordinates $(x, y, z, w)$ onto a 3D viewport, apparent spatial proximity ($d_3$) does not imply 4D ecological or flocking coupling ($d_4 < R$). [`src/space/Projection4D.ts`](https://github.com/zharia/UEWS_experiments_hyperdimensional_boids/blob/main/src/space/Projection4D.ts) formalizes slice inspection strictly on the **projection layer** without altering organism kinematics.

### 8.1 Chrono-Lens & Temporal-Echo Audit

1. **Chrono-Lens (`D`)**: `BoidSimulation4D.evaluateLocalTimeW(x, y, z)` shifts only the local observation hyperplane inside the lens radius (`refW = wrapW(currentTimeW + offsetW)`), altering visual `temporalAlpha` and bioluminescent highlight without modifying physical `b.w` or neighbor distance $d_4$. Co-visible `revealedFish` and `phasedOutFish` (`alpha >= 0.15`) intentionally create visual overlap across distinct $w$ strata.
2. **Temporal Echoes (`showTemporalEchoes`)**: Defaults to `false` with echo opacity floor `0.06` (`0.05` for fireflies). In `AquariumSceneManager.raycastOrganism`, echo picking activates down to `temporalAlpha >= 0.04` whenever echoes or non-default projection modes are active so faint/ghosted organisms can still be clicked and inspected.
3. **Physics Isolation**: Authoritative simulation rules (school center coherence, arch cleaning-station grazing, desk-lamp phototaxis, bubble-ring play, and micro-fauna predator reaction) read `b.physicalSliceAlpha` (computed strictly against `currentTimeW` at canonical `W = 18.0`) rather than visual `temporalAlpha`. Switching projection modes, selection rules, or slice thickness produces zero trajectory divergence.

### 8.2 Projection Modes, Rules & $w$-Scale

| Control | Parameter / Type | Semantics & Bounds |
| :--- | :--- | :--- |
| **Projection Modes** | `SliceProjectionMode` (`current_slice`, `adjacent_slices`, `multi_slice_comparison`, `diagnostic_w`) | `current_slice`: primary slice at `currentTimeW`. `adjacent_slices`: primary flanked by past (`w - adjacentStepW`) and future (`w + adjacentStepW`) bands. `multi_slice_comparison`: primary overlaid with offset slice `w + comparisonOffsetW` (revealing cross-slice overlap). `diagnostic_w`: keeps all $w \in [0, 100)$ legible (`alpha >= 0.5`) with a continuous diverging rose $\leftarrow$ cyan $\rightarrow$ amber colormap along signed $\Delta w / 50$. |
| **Slice Position & Thickness** | `currentTimeW` $\in [0, 100)$, `sliceThicknessW` (`temporalWindow`) $\in [1, 50]$ | Center and half-width $W$ passed through typed commands `scrubTimeW` and `setTemporalWindow`. |
| **Selection Rules** | `SliceSelectionRule` (`quadratic`, `gaussian`, `hard_band`) | `quadratic`: $\max(0, 1 - (\Delta w / W)^2)$. `gaussian`: $\exp(-\frac{1}{2}(\Delta w / (0.45W))^2)$ inside $W$. `hard_band`: step indicator $\mathbf{1}_{\Delta w < W}$. |
| **$w$-Scale** | `temporalWeight` ($\lambda_w \in [0, 4]$, canonical $0.8$) | Sets maximum interacting $w$-separation $|\Delta w|_{\max} = R / \sqrt{\lambda_w}$ (`4.7w` meso, `6.7w` macro at $\lambda_w = 0.8$), compared live in the UI against visual thickness $W$ and cognitive perception cutoff (`17.5w`). |

### 8.3 True 4D Proximity vs. Visual Projection Overlap (`diagnoseBoidPairProximity`)

For any pair $(A, B)$ with interaction cutoff $R$ (`4.2` meso–meso, `6.0` macro–macro, `5.4` macro–meso clearance), `diagnoseBoidPairProximity` and `scanProjectionMismatches` separate visual appearance from true coupling:

- **`visual_overlap_non_interacting`**: $d_3 \le R$ and both visually co-present ($\alpha_A, \alpha_B \ge 0.15$), yet $\sqrt{\lambda_w}\,\Delta w_{\text{torus}}$ pushes $d_4 \ge R$. Explains why animals overlapping in wide slices, Chrono-Lens beams, or `multi_slice_comparison` pass through one another without flocking.
- **`separated_but_interacting`**: $d_4 < R$, yet visually mismatched either by tight slice-edge fading ($\alpha < 0.35$) or a naive $S^1$ wrap seam ($|w_B - w_A| > 50$ while geodesic $\Delta w_{\text{torus}} \le |\Delta w|_{\max}$).
- **`interacting_4d` / `non_interacting`**: Direct coupled neighbors ($d_4 < R$ and co-visible) vs. separated non-interacting pairs.

Linked verification: [`tests/projection_slice_inspection.test.ts`](https://github.com/zharia/UEWS_experiments_hyperdimensional_boids/blob/main/tests/projection_slice_inspection.test.ts).



