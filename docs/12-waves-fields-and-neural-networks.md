---
title: "Waves, Fields, and Neural Networks: Implementation Overview"
abstract: "A source-linked overview of how Chronos Aquarium uses wave models, continuous and discrete fields, and oscillator systems across authoritative simulation and rendering—and explicitly clarifies that the simulation does not use neural networks, documenting the deterministic, analytical, and heuristic systems used instead."
domain: simulation-reference
tags: ["waves", "fields", "neural networks", "oscillators", "signed distance fields", "architecture"]
authors: []
authorshipStatus: unknown
implementationStatus: implemented
evidenceClass: source-linked
lastReviewed: "2026-12-23"
relatedEntries: ["01-4d-spacetime-and-terrain", "02-hydrodynamics-and-internal-waves", "03-evo-devo-morphology-and-locomotion", "04-gpu-lava-and-rendering-pipeline", "05-cognitive-ecology-ontology-and-audio", "06-simulation-field-reference", "10-crab-locomotion-literature-specification"]
references:
  - title: "Garwood, J. C., Musgrave, R. C., & Lucas, A. J. (2020) — Life in Internal Waves, Oceanography 33(3):38–49"
  - title: "Bergmann, M., & Iollo, A. (2010) — Modeling and Numerical Simulations of Fish-Like Swimming"
---

# Waves, Fields, and Neural Networks

This document synthesizes how **waves**, **fields**, and **neural networks** relate to the executable implementation of **Chronos Aquarium**. Every claim is traced to current source modules and separates **authoritative simulation state** from **presentation-only rendering and audio**.

> **Direct summary:** Chronos Aquarium makes extensive use of **waves** (internal baroclinic waves, surface waves/ripples, 4D landscape harmonics, biomechanical travelling waves, phase oscillators, and screen-space optical waves) and **fields** (analytical 4D scalar/vector fields, Eulerian grids, a 3D volumetric biogeochemical grid, analytic signed-distance fields, transient ecological signal stores, an acoustic field, and a semantic latent state vector). It **does not use neural networks** anywhere in the runtime simulation, cognition, locomotion, morphology, rendering, or audio pipelines.

---

## Architecture at a Glance

```mermaid
flowchart TB
  subgraph AUTH["Authoritative Simulation (Deterministic / Analytical / Heuristic)"]
    direction LR
    W_IW["Internal Waves<br/>InternalWaveField.ts"]
    W_LAND["4D Harmonic Terrain<br/>Landscape4DField.ts"]
    W_LOC["Locomotion & Phase Waves<br/>boids4D.ts · MorphologicalGrammar.ts"]
    F_ENV["Spatial & Volumetric Fields<br/>EnvironmentalField.ts · VolumetricEcologyField.ts<br/>dynamicFields.ts · GravityField.ts · BiomeField4D.ts"]
    F_SDF["Analytic SDF Primitives<br/>AnalyticSDF.ts"]
    F_COG["Non-Neural Ecology & Signals<br/>DriveSystem.ts · BehaviourSystem.ts<br/>EcologicalSignalField.ts · LatentState.ts"]
  end

  subgraph PRES["Presentation-Only Layer (Shaders, VFX & Audio)"]
    direction LR
    P_SURF["Surface Waves & Ripples<br/>waterSurfaceShader.ts"]
    P_SSD["Screen-Space Waves & Volumetrics<br/>screenSpaceDisplacement.ts"]
    P_SKIN["Chromatophore & Plant Waves<br/>fishShaders.ts · plantShaders.ts"]
    P_LAVA["GPU Bingham Lava Fields<br/>gpuLavaSimulation.ts"]
    P_AC["Acoustic Field & Web Audio<br/>AcousticField.ts · AcousticSoundscapeEngine.ts"]
  end

  W_IW --> F_ENV
  W_IW --> P_SURF
  W_LAND --> F_ENV
  F_ENV --> F_COG
  F_COG --> W_LOC
  F_SDF --> W_LOC
  W_LOC --> P_SKIN
  F_ENV --> P_SSD
  F_ENV --> P_AC
  F_ENV --> P_LAVA
```

---

## 1. How Waves Are Used

Waves serve five distinct purposes: physical/kinematic fluid transport, periodic 4D environment evolution, biological propulsion, collective phase synchronization, and optical/surface presentation.

| Wave System | Primary Module(s) | Mathematical Form & Parameters | Layer | Role in the Simulation |
| :--- | :--- | :--- | :--- | :--- |
| **Mode-1 Internal Waves** | `src/space/fields/InternalWaveField.ts` | Garwood et al. (2020) vertical eigenfunction $\phi(y) = \sin(\pi d/H)$ with 3 modes: `linear`, `weakly_nonlinear`, and `soliton` ($\operatorname{sech}^2$). | Authoritative | Generates exact 2D divergence-free induced velocities $(u_{\text{iw}}, w_{\text{iw}})$, displaces temperature/nutrients/oxygen along isopycnals beneath stationary depth-attenuated irradiance, drives trough aggregation and Ewing surface slicks. |
| **4D Landscape Harmonic Modes** | `src/landscape/Landscape4DField.ts` | Superposition of analytical harmonic modes (`HarmonicMode4D`: `kx`, `kz`, `omegaW`, `amplitude`, `phase`) with incommensurate frequencies, periodic over $w \in [0, 100)$. | Authoritative | Evolves seabed elevation $L_t(x, z) = L(x, z, w(t))$ smoothly with precomputed temporal phases (`modePhaseW`), combined with localized 4D geological features. |
| **Lighthill / Bergmann–Iollo Travelling Waves** | `src/morphology/MorphologicalGrammar.ts`, `src/morphology/PostureState.ts` | Spine/wing wave $\sin(\text{wavePhase} - 2\pi s / \lambda - \text{lag})$ scaled by BCF envelope $(c_1, c_2)$ across 4 regimes (Thunniform/Carangiform, Mobuliform wing-wave, Sub-Carangiform, Amiiform disc-ripple). | Shared 1:1 CPU/GPU | Drives swimming body undulation, dorsal/anal/pectoral phase motion, and recoil balance identically on CPU (bounds/queries) and GPU (`fishShaders.ts`). Wake-vortex drafting phase-locks trailing fish toward their leader's `swimPhase`. |
| **Mean-Field Kuramoto Phase Oscillators** | `src/simulation/boids4D.ts` (`updateFireflies`) | $O(N)$ global mean-field coupling (`kuramotoCoupling` $K$, order parameter $R = \sqrt{\bar{c}^2 + \bar{s}^2}$) advancing `flashPhase` of firefly ostracods. | Authoritative | Synchronizes bioluminescent plankton flash cycles smoothly without quadratic neighbor loops. Note: coupling is global mean-field, not local spatial-grid neighbor coupling. |
| **Water Surface Swells & Radial Ripples** | `src/rendering/waterSurfaceShader.ts` | Analytical sum of sinusoidal swell terms scaled by `uChop` plus up to `MAX_WATER_RIPPLES = 8` bounded radial ripple rings (`smoothstep` envelope + exponential damping). | Presentation-only | Displaces the tank meniscus and finite-difference surface normals on the GPU; reads internal-wave uniforms (`uInternalWavePhase`, `uInternalWaveKVec`, `uInternalWaveNonlinearity`, `uInternalWaveSlickStrength`) to modulate surface slick bands. |
| **Chromatophore & Pigment Phase Waves** | `src/morphology/BoidMorphologyManager.ts`, `src/rendering/fishShaders.ts` | Low-frequency continuous oscillators (`pigmentCycle`, `patternCycle`, `iridescenceCycle`) plus shader `patternDrift` and `pigmentWave` driven from immutable `baseVariant` (`aPigment`). | Presentation / phenotype | Animates organic hue migration, Turing-inspired pattern drift, and iridescence breathing smoothly without quantization steps or `uTime`-amplified phase jumps. |
| **Flora Sway & Micro-Fauna Pulse Waves** | `src/rendering/plantShaders.ts` (`createPlantShadowDepthMaterial`), `src/simulation/microFauna.ts` | Height-weighted sinusoidal sway (`h * h * uSwayStrength * growthT`) coupled to `uWaterFlow` and `uWaterTurbulence`; snail peristaltic waves, shrimp pleopod ripples, jellyfish bell contractions, and antenna waves. | Mixed (locomotion authoritative; shader sway presentation) | Animates flexible aquatic flora (mirrored in the shadow depth pass) and drives invertebrate/medusa propulsion cues. |
| **Screen-Space Hydrodynamic Waves & Wakes** | `src/rendering/screenSpaceDisplacement.ts` | 4-octave `sin`/`cos` refractive screen distortion plus fish-school kinetic wake ripples (`uSchoolScreenPos`, `uSchoolActivity`) and ascending bubble-plume shimmer. | Presentation-only | Adds subtle underwater optical refraction and wake shimmer in the GLSL3 post-processing pass. |

For detailed equations on internal waves, see [02. Mode-1 Internal Waves, Volumetric Biogeochemistry & Weather](02-hydrodynamics-and-internal-waves.md). For locomotion waves and morphology, see [03. Single-Manifold Evo-Devo Morphology & Fish Locomotion](03-evo-devo-morphology-and-locomotion.md).

---

## 2. How Fields Are Used

Chronos Aquarium organizes its spatial, physical, ecological, and perceptual quantities into explicit field abstractions. Importantly, none of these represent a full 3D Navier–Stokes fluid solver; each is purpose-built for stability, interpretability, and interactive frame rates.

### 2.1 Continuous Analytical & Periodic Fields

- **4D Spacetime Metric (`src/space/Metric4D.ts`)**: Defines the canonical periodic space $\mathbb{R}^3 \times S^1$ ($w \in [0, 100)$, `CANONICAL_LAMBDA_W = 0.8`) with toroidal distance and shortest-arc helpers separating canonical 4D interactions from intentionally 3D subsystems (tank bounds, fluid grids, terrain collision, acoustics).
- **4D Biome Field (`src/biome/BiomeField4D.ts`)**: Smoothly Hermite-interpolates four biome definitions (`sunlit_lagoon`, `coral_crest`, `twilight_canyon`, `abyssal_trench`) anchored around the $w$-ring to supply water optics, light tints, flow velocity, turbulence, firefly scale, abyssal glow, and botanical lineage affinities.
- **Explicit-$w$ Environmental Fields (`src/landscape/dynamicFields.ts`)**:
  - `CurrentField.sample(x, z, w)`: periodic 3D benthic drift velocity vector and magnitude.
  - `NutrientField.sample(x, z, w, elevation)`: depth- and plume-based upwelling nutrient concentration in $[0.05, 1.0]$.
  - `TurbidityField.sample(x, z, w, slope, currentMagnitude)`: slope-shear and delta-plume suspended particulate factor in $[0, 1]$.
- **Uniform Gravity & Buoyancy Field (`src/space/fields/GravityField.ts`)**: Constant downward acceleration paired with Archimedean relative-density buoyancy (`netVerticalAcceleration`).
- **Analytic Signed-Distance Fields (`src/core/physics/AnalyticSDF.ts`)**: Renderer-agnostic library providing exact signed distance and surface normals (analytic for `plane`, `sphere`, `capsule`; central finite differences for `box`, `cylinder`) for lightweight CPU/headless contact queries. On the GPU side, `src/rendering/analyticColliders.ts` packs up to `MAX_FLORA_COLLIDERS = 8` nearest moving organisms as sphere colliders (`uColliderSpheres`) so plant vertex shaders and shadow passes part around passing fish and fauna.

### 2.2 Discrete Grid & Volumetric PDE Fields

- **Discrete Environmental Grid (`src/space/fields/EnvironmentalField.ts`)**: An Eulerian `14 × 8 × 6` grid (`[-14, 14] × [-7, 7] × [-6, 6]`) storing `Float32Array` scalar buffers (`temperature`, `illumination`, `oxygen`, `nutrients`, `food`, `turbidity`) and a 3-component vector current (`currentX`, `currentY`, `currentZ`). Nutrients and food evolve via bounded explicit six-neighbor diffusion (with food decay). It implements `ISpatialFieldProvider` and couples to `InternalWaveField`.
- **3D Volumetric Ecology Field (`src/space/fields/VolumetricEcologyField.ts`)**: A fixed `28 × 14 × 12` voxel grid (`4,704` voxels) tightly bounded inside the glass interior (`[-14.1, 14.1] × [-6.78, 6.78] × [-6.1, 6.1]`). Every step runs:
  1. Obstacle-aware semi-Lagrangian fluid advection blending background flow, vortices, hydrothermal updrafts, and Mode-1 internal waves.
  2. Phytoplankton bloom reaction–diffusion with Beer–Lambert overhead self-shading stored in a `28 × 12` column field (`columnTexture2D`).
  3. Shields-threshold benthic silt erosion and Stokes settling.
  4. Shear-excited bioluminescent emission uploaded as a `THREE.Data3DTexture` (`volumeTexture3D`) for rendering.
- **GPU Bingham Lava Fields (`src/rendering/gpuLavaSimulation.ts`)**: Multi-pass `GPUComputationRenderer` ping-pong solver (with headless CPU fallback) evolving shallow-water basaltic lava height, velocity, crust thickness, and FP16-safe normalized Kelvin temperature (`[298.15 K, 1498.15 K]` mapped to `[0, 1]`).
- **Half-Resolution Volumetric Render Field (`src/rendering/screenSpaceDisplacement.ts`)**: Raymarches the tank-bounded 3D field (`uVolumeTex`) and 2D canopy shadow (`uColumnFieldTex`) into a dedicated half-resolution `volumetricTarget`, then blends it into the full-resolution frame via a 4-tap depth-aware bilateral upsample.

### 2.3 Transient Signal, Acoustic, Latent & Diagnostic Fields

- **Ecological Signal Field (`src/ecology/events/EcologicalSignalField.ts`)**: A bounded FIFO transient cue store (default capacity `256`) holding local `feeding`, `disturbance`, `sediment`, `alarm`, and `shelter` traces with exponential half-life decay and caller-owned query buffers. It connects local events to cognitive perception without representing a continuous chemical concentration PDE.
- **Acoustic Field (`src/ecology/acoustic/AcousticField.ts`)**: Tracks continuous normalized acoustic descriptors (`ContinuousAcousticState`) with multi-scalar exponential hysteresis (`tauFast = 0.35 s`, `tauMedium = 2.2 s`, `tauSlow = 12.0 s`), spatial panning, distance attenuation, and habitat occlusion feeding the 6-layer Web Audio synthesizer.
- **Semantic Latent State (`src/space/hyperdimensional/LatentState.ts`)**: An 8-channel normalized `Float64Array` (`temporal_w`, `curiosity`, `hunger`, `fear`, `social_affinity`, `territoriality`, `arousal`, `familiarity`) supporting weighted Euclidean similarity (`distanceTo`) and linear blending (`lerp`). These are explicit, human-authored semantic channels—**not** learned neural embeddings.
- **Read-Only Field Diagnostics (`src/inspection/PopulationFieldDiagnostics.ts`, `src/rendering/fieldDiagnosticOverlay.ts`)**: Extracts summary statistics and 2D XY/XZ slices from all 7 `DiscreteEnvironmentalFieldGrid` channels and 7 `VolumetricEcologyField` channels without mutating simulation state; the 3D overlay is disabled by default behind a single boolean gate.

For the exhaustive variable-by-variable catalogue and provenance tags, see [06. Simulation Field Reference](06-simulation-field-reference.md).

---

## 3. Neural Networks: Current Status & Alternatives Used

**Chronos Aquarium does not use neural networks anywhere in the live simulation or rendering pipeline.**

Specifically, there are no:
- Feedforward neural networks / MLPs, CNNs, RNNs/LSTMs, or Transformers;
- Trained policy networks, reinforcement-learning agents, or imitation-learning models;
- Neuroevolutionary controllers (NEAT, HyperNEAT, CPPNs) or learned pattern generators;
- Neural implicit fields (NeRFs / learned SDFs) or runtime ML frameworks (TensorFlow.js, ONNX Runtime, PyTorch, etc.).

### What Replaces Neural Networks?

Every problem that could alternatively be approached with a neural network is instead implemented with transparent, deterministic, inspectable mathematical or heuristic systems:

| Capability | Neural-Network Equivalent | Actual Implementation in Chronos Aquarium | Primary Module(s) |
| :--- | :--- | :--- | :--- |
| **Agent decision-making** | Policy network / RL agent | Bounded-perception utility scoring over explicit drives (`hunger`, `fear`, `curiosity`, `rest`, `exploration`, `socialisation`, `territoriality`), episodic memory, relationships, and decision hysteresis (`< 2.5 s` / `+0.25` threshold). | `src/agents/drives/DriveSystem.ts`, `src/agents/perception/PerceptionSystem.ts`, `src/agents/behaviour/BehaviourSystem.ts` |
| **Collective schooling & sync** | Graph neural network (GNN) | 4D Boids steering rules with Bergmann–Iollo turning curvature (Eq. 24), burst-and-coast hysteresis, wake-vortex drafting, and mean-field Kuramoto flash oscillators. | `src/simulation/boids4D.ts` |
| **Creature shape & skin patterns** | CPPN / neural texture generator | Closed-form Gielis superformula cross-sections, D'Arcy Thompson coordinate warps, Lighthill/Bergmann waves, and analytical GLSL Turing-inspired trigonometric/noise shaders. | `src/morphology/MorphologicalGrammar.ts`, `src/rendering/fishShaders.ts` |
| **Plant & coral morphology** | Neural L-system / generative net | Seeded parametric genome records (`PlantGenome`) driving explicit branching/spline rules and phyllotaxis angles. | `src/rendering/plantGenome.ts` |
| **Terrain & collision shapes** | Neural SDF / NeRF | Analytical 4D harmonic modes, localized geological features, and exact analytic SDF primitives (`plane`, `sphere`, `capsule`, `box`, `cylinder`). | `src/landscape/Landscape4DField.ts`, `src/core/physics/AnalyticSDF.ts` |
| **Limb & tentacle motion** | Neural motion controller / neural CPG | Kinematic phase oscillators, constrained FABRIK/CCD inverse kinematics, and Verlet distance-constrained tentacle chains. | `src/articulation/CrabLegArticulation.ts`, `src/rendering/microFaunaRender.ts` |
| **Fluid & thermal transport** | Neural operator / surrogate PDE | Explicit analytical internal-wave equations, 6-neighbor grid diffusion, semi-Lagrangian voxel advection, and GPU shallow-water Bingham lava compute passes. | `src/space/fields/InternalWaveField.ts`, `src/space/fields/VolumetricEcologyField.ts`, `src/rendering/gpuLavaSimulation.ts` |
| **Compact agent state** | Learned latent embedding | Hand-authored 8-channel semantic `LatentState` (`Float64Array`) with interpretable named channels. | `src/space/hyperdimensional/LatentState.ts` |

### Clarifying Potentially Confusing Terms in Code & Docs

A few identifiers in the codebase use biological or ML-adjacent terminology that should not be mistaken for neural networks:
- **`brainCoral` / `brainGeo`** (`src/rendering/coralGeometries.ts`): Procedural geometry for *Diploria* brain coral boulders.
- **`PlantGenome` / `plantGenome.ts`** (`src/rendering/plantGenome.ts`): Deterministic parametric rule records for procedural aquatic flora—not a neuroevolutionary genome or evolving neural network.
- **`LatentState`** (`src/space/hyperdimensional/LatentState.ts`): Explicit semantic vector of `temporal_w` plus behavioral channels—not a trained autoencoder or neural hidden state.
- **Cognitive agents / CPG references** (`docs/05-cognitive-ecology-ontology-and-audio.md`, `docs/10-crab-locomotion-literature-specification.md`, `docs/research/crab-resolution-process.md`): The repository explicitly notes that current locomotion and cognition models are **engineering/kinematic approximations**, not simulations of receptor firing or biological neural circuitry.

### Why Non-Neural Methods Are Used Here

1. **Deterministic & Inspectable Causality**: Every agent choice can be traced directly through `BehaviourSystem.lastDecisionTrace`, `TrajectoryInspector`, and `InteractionGraph` without black-box weights.
2. **Zero External Assets & Predictable Frame Budget**: No model weights to download, no GPU inference stalls, and bounded typed-array memory layouts compatible with headless Vitest verification.
3. **Explicit Scientific Provenance**: Equations, units, approximations, and heuristic thresholds remain auditable in `docs/06-simulation-field-reference.md` and `docs/research/model-register.md`.
