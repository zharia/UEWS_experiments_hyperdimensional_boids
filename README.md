# Chronos Aquarium

[![TypeScript](https://img.shields.io/badge/TypeScript-5.8-3178C6?style=for-the-badge&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![React](https://img.shields.io/badge/React-19-149ECA?style=for-the-badge&logo=react&logoColor=white)](https://react.dev/)
[![Three.js](https://img.shields.io/badge/Three.js-WebGL2%20%2F%20GLSL3-000000?style=for-the-badge&logo=threedotjs&logoColor=white)](https://threejs.org/)
[![Vitest](https://img.shields.io/badge/Vitest-40%20Test%20Suites-6E9F18?style=for-the-badge&logo=vitest&logoColor=white)](https://vitest.dev/)
[![Zero Assets](https://img.shields.io/badge/Procedural-100%25%20Zero%20External%20Assets-0891B2?style=for-the-badge)](#what-makes-this-simulation-novel--innovative)
[![License](https://img.shields.io/badge/License-Apache_2.0-475569?style=for-the-badge)](package.json)

**A living, breathing 4D aquatic ecosystem on your desk—where time is a spatial dimension you can swim through, organisms sculpt themselves from pure math, internal waves and lava reshape the sea, and every creature thinks and moves in real time.**

Chronos Aquarium is not a static 3D fishbowl or a scripted screensaver. It is a **multi-scalar, real-time artificial ecology** built with TypeScript, React, Three.js, and custom GLSL shaders—engineered to run smoothly at **60 FPS** while simulating autonomous cognitive fish, soft-body hydrozoans, reef corals, swaying macroalgae, evolving 4D geology, GPU submarine lava, Mode-1 internal waves, underwater weather, volumetric biogeochemistry, and a zero-asset procedural soundscape.

![Chronos Aquarium — latest reef and benthic ecosystem view, 11 December 2026](public/assets/images/chronos-aquarium-2026-12-11T23-35-07.png)
*Latest simulation capture (11 December 2026), showing the evolving reef, benthic terrain, flora and marine life under the updated lighting and shadow pipeline.*

## Development & Git Workflow

The repository uses long-lived, purpose-specific workstream branches for substantial parallel or independently scoped development. Routine incremental commits stay on their owning workstream branch; they are not individually merged or promoted to `main`.

**Promote to `main` only at significant integration points**: a completed milestone, a coherent feature with its acceptance criteria met, a material bug-fix batch, or a release-ready improvement. Do not promote every small commit, documentation adjustment, refactor slice, or intermediate test fix. Batch related work so that integration and full-suite verification happen at meaningful milestones rather than repeatedly.

Each workstream owns its implementation and keeps its branch current through normal commits. Run focused tests during development; run the full required CI suite against the exact candidate commit before promotion. Promote a passing candidate directly to `main` without opening a pull request. Never promote a failing or unverified candidate.

Do **not** routinely merge or rebase `main` into every workstream branch, nor reconcile branches after each small update. Reconcile only when a significant promotion is being prepared and the intervening `main` changes are relevant, conflicting, or required by the candidate. If branches have diverged, perform one deliberate reconciliation at that integration point, rerun the required CI against the reconciled commit, then promote only if the result is a safe fast-forward. Never force-update `main` or overwrite another workstream's changes.

Avoid unnecessary branch churn and repeated merge testing. Preserve the owning workstream branch after promotion when further work remains; close or delete it only when the workstream is genuinely complete and no longer needed. Pull requests are not part of this workflow unless the user explicitly asks for them.

**Simulation CI cadence:** `.github/workflows/simulation-ci.yml` runs automatically when `main` or `master` changes. Workstream pushes do not trigger the expensive full browser/test pipeline. During development, run focused checks locally; when a significant milestone is ready, manually dispatch **Simulation CI** from the Actions tab and select the workstream branch. Verify the run's exact commit SHA before promotion. From the CLI:

```bash
gh workflow run simulation-ci.yml --ref <workstream-branch> -f purpose="<milestone>"
```

If the branch advances after the run, dispatch a new run before promoting the newer revision.

### Recent Simulation Updates

Recent work has concentrated on improving the visual depth and ecological readability of the benthic scene:

- **More varied seabed:** multi-frequency colour and hue variation now gives the sand a less uniform, more natural appearance, complemented by procedural bump mapping for a finer, grain-like surface.
- **Dynamic shadows:** real-time shadows have been integrated into the scene to strengthen contact, depth and spatial relationships between organisms and terrain. Crab shadow coverage is being brought into line with the rest of the ecosystem.
- **Rebalanced reef proportions:** coral colonies and sea anemones have been enlarged relative to the seagrass so that the reef's major structures read more clearly.
- **Refined organism presentation:** recent crab locomotion work has revisited leg placement and stance constraints, with attention to anatomically plausible lateral reach rather than a permanently splayed posture.

These changes build on the existing procedural terrain, flora, organism and lighting systems; the screenshot above records the current visual state.


> [!NOTE]
> **Built for Researchers & Simulation Engineers:** Beyond the runnable app, this repository includes seven in-depth technical monographs in [`docs/`](docs/README.md) documenting the exact equations, solver architectures, and zero-allocation 60 FPS invariants used across physics, morphology, GPU compute, ontology, and procedural audio.

---

## Documentation Index

- **[Development Roadmap](docs/DEVELOPMENT_ROADMAP.md)** — Eight general milestones and their implementation sprints.\n- **[PI-CA-001: Deterministic Cross-Simulation Organism Migration](docs/PROGRAM_INCREMENT_CA001.md)** — Bounded federation programme for complete organism identity transfer, deterministic continuation, HyrxWASM/AMQP 0-9-1 integration, milestones, sprints and acceptance gates.\n- **[Website Research Publication Workstream](docs/WEBSITE_RESEARCH_PUBLICATION_WORKSTREAM.md)** — Website-only W001–W005 milestones and sprints for the research library, taxonomy explorer, scientific laboratories, architecture and site-wide quality.\n- **[Crab Locomotion Research Workstream](docs/CRAB_LOCOMOTION_RESEARCH_WORKSTREAM.md)** — Dedicated CRAB-0–CRAB-6 programme for literature-grounded anatomy, gait, contact mechanics, validation and algorithm provenance.
- **[Carcinus Kinematic Evidence Register](reference/literature/carcinus-kinematics-evidence-register.md)** — Measured anatomy/ROM, gait-trace provenance, load-dependent joint roles and contact-sensory evidence boundaries.
- **[Crab Locomotion Verification Contract](docs/09-crab-locomotion-verification-contract.md)** — Separates implementation invariants from independent biological validation.
- **[Gemini Development Instructions](GEMINI.md)** — Execution contract for Gemini in Google AI Studio; begin with the repository audit (M0.1).

<details open>
<summary><strong>Quick Navigation — README Sections & Deep Technical Monographs</strong></summary>

### Project Overview (This Page)
- [What Makes This Simulation Novel & Innovative](#what-makes-this-simulation-novel--innovative)
- [Quick Orientation: What Are You Looking At?](#quick-orientation-what-are-you-looking-at)
- [Core Simulation Systems & Visual Architecture](#core-simulation-systems--visual-architecture)
  - [1. The 4D $w$-Axis, Biomes & Chrono-Lens](#1-the-4d-w-axis-biomes--chrono-lens-biomefield4dts-boids4dts)
  - [2. Upgraded Boid Morphology & Hydrodynamic Locomotion](#2-upgraded-boid-morphology--hydrodynamic-locomotion-srcmorphology-fishshadersts-boids4dts)
  - [3. Reef Corals, Seaweed & Multi-Phenotype Sea Anemones](#3-reef-corals-seaweed--multi-phenotype-sea-anemones)
  - [4. Soft-Body Jellyfish & Multi-Scalar Micro-Fauna](#4-soft-body-jellyfish--multi-scalar-micro-fauna-microfaunats-microfaunarenderts-benthicnoveltiests)
  - [5. Mode-1 Internal Waves, Underwater Weather, GPU Lava & 4D Geology](#5-mode-1-internal-waves-underwater-weather-gpu-lava--4d-geology)
  - [6. Domain Ontology, Cognitive Ecology, Camera Immersion & Performance](#6-domain-ontology-cognitive-ecology-camera-immersion--performance)
- [Interactive Controls & Keyboard Shortcuts](#interactive-controls--keyboard-shortcuts)
- [Getting Started & GitHub Pages Deployment](#getting-started)
- [Architecture Highlights](#architecture-highlights)

### Researcher Monographs (`docs/`)
| Monograph | Topics Covered |
| :--- | :--- |
| **[01. 4D Spacetime Continuum, Biomes & Differential Terrain](docs/01-4d-spacetime-and-terrain.md)** | Toroidal $w \in [0, 100)$ distance metric, Hermite biome blending, $C^\infty$ 4D terrain harmonics, analytical Hessian curvature classification, zero-GC keyframe caching, 16 landmarks |
| **[02. Mode-1 Internal Waves, Volumetric Biogeochemistry & Weather](docs/02-hydrodynamics-and-internal-waves.md)** | Garwood et al. (2020) divergence-free Mode-1 linear/WNL/soliton equations, stationary irradiance vs. isopycnal advection, Ewing slicks, plankton guild bifurcation, 3D advection–reaction–erosion voxel grid |
| **[03. Single-Manifold Evo-Devo Morphology & Fish Locomotion](docs/03-evo-devo-morphology-and-locomotion.md)** | 1:1 CPU/GPU Gielis superformula & D'Arcy Thompson deformation on one closed fusiform spindle, Bergmann-Iollo Eq. 24 curvature, burst-and-coast pacing, wake-vortex drafting, Strouhal/Lighthill gaits, Kuramoto oscillators, Verlet tentacles |
| **[04. GPU Bingham Lava Solver, HDR Post-Processing & Rendering](docs/04-gpu-lava-and-rendering-pipeline.md)** | 4-pass `GPUComputationRenderer` shallow-water Bingham lava & basalt crust accretion, FP16-safe Kelvin encoding, dual-phase bounded flowmaps, tank-bounded Beer-Lambert raymarching, NaN-safe HDR bloom, away-mode auto zoom-focus vignette |
| **[05. Domain Ontology, Cognitive Ecology, Phases & Web Audio](docs/05-cognitive-ecology-ontology-and-audio.md)** | Acyclic taxonomic/trophic knowledge graph, bounded-perception cognitive agents, strict 1:1 identity bridge, emergent antic salience, succession epochs, observer presence abstraction, 6-layer procedural Web Audio |\n| **[06. Simulation Field Reference](docs/06-simulation-field-reference.md)** | Source-derived catalogue of coordinates, environmental and fluid fields, organism state, ecological variables, clocks, acoustics and rendering parameters |\n| **[07. Skeletal Articulation, Inverse Kinematics & Terrain Contact](docs/07-skeletal-articulation-and-ik.md)** | Proposed reusable anatomy and joint schema, Three.js skeletal representation, FABRIK/CCD integration, stance-aware crab gait, terrain contact, optional Rapier and implementation acceptance criteria |
| **[12. Waves, Fields, and Neural Networks](docs/12-waves-fields-and-neural-networks.md)** | Cross-cutting guide to wave models, continuous/discrete/SDF/signal/latent fields, and why neural networks are not used (mapping to the deterministic, analytical, and heuristic systems implemented instead) |

</details>

---

## What Makes This Simulation Novel & Innovative

Most real-time ecosystem demos rely on pre-rigged `.glb` meshes, decoupled particle emitters, and scripted waypoint loops. **Chronos Aquarium** explores a unified, first-principles alternative across six fronts:

```mermaid
flowchart LR
  W["4D Spacetime w ∈ [0,100)<br/>Biomes + Analytical Terrain"] --> ENV["Coupled Environment<br/>Mode-1 Internal Waves + Weather<br/>+ 3D Volumetric Grid"]
  ONT["Domain Ontology<br/>Taxonomic & Trophic Graph"] --> COG["Cognitive Agents & Antics<br/>Bounded Perception + 1:1 ID Bridge"]
  ENV --> COG
  COG --> LOC["Hydrodynamic Locomotion<br/>Bergmann-Iollo + Kuramoto + Verlet"]
  LOC --> GPU["Procedural GPU Synthesis<br/>1:1 Evo-Devo Manifold + Bingham Lava<br/>+ Volumetric HDR & Away Vignette"]
  COG --> AUD["6-Layer Web Audio<br/>Zero-Asset Synthesis"]
```

1. **Time as a Continuous, Scrubbable Fourth Spatial Dimension ($w \in [0, 100)$)**:
   - Rather than advancing one-way wall-clock state alone, ecosystems, landforms, plant lineages, and flocking schools occupy a $C^\infty$-periodic 4D torus. Users can scrub backward/forward across $w$, reveal out-of-slice **Temporal Echoes**, or project a spatial **4D Chrono-Lens (`D`)** portal to inspect adjacent epochs side by side.
2. **One Closed Parametric Manifold, All Pelagic & Reef Bauplans (1:1 CPU/GPU Parity)**:
   - Every swimming fish—from *Neon Tetra* to *Celestial Ray* and *Titan Leviathan*—deforms in a single instanced draw call from the exact same closed $48 \times 28$ spindle using Gielis superformula cross-sections, D'Arcy Thompson warps, and Lighthill/Bergmann travelling waves, with identical CPU (`MorphologicalGrammar`) and GLSL evaluations.
3. **Literature-Grounded Fluid-Biological Coupling (Bergmann-Iollo & Garwood et al.)**:
   - Schooling kinematics implement Bergmann & Iollo (2010) vision-angle turning curvature (Eq. 24), serene velocity-threshold burst-and-coast pacing, and inverted von Kármán wake-vortex drafting (up to 16% thrust relief).
   - Pelagic stratification implements Garwood, Musgrave & Lucas (2020) divergence-free Mode-1 internal waves—separating fixed depth irradiance from isopycnal nutrient/temperature transport, forming Ewing surface slicks, and bifurcating plankton into passive drifters vs. depth-keeping trough aggregators.
4. **FP16-Safe GPU Non-Newtonian Bingham Lava & Crust Solidification**:
   - A 4-pass `GPUComputationRenderer` shallow-water solver erupts molten basalt down the caldera spillway, encodes Kelvin safely in `[0, 1]` to prevent FP16 $T^4$ overflow, stalls cooling flow margins into self-channeling Bingham levees, accretes basaltic crust, and feeds thermal plumes directly into 3D water volumetrics.
5. **Strict Authoritative Simulation vs. Renderer Projection (`1:1` Identity & Zero-GC 60 FPS)**:
   - Cognitive `EcologicalAgent` minds perceive locally and bridge strictly by unique string ID (`bridgeEcologicalStateToBoids`) rather than array indices.
   - Analytical 4D terrain evaluates exact Hessian curvatures and caches adjacent $w$-keyframes in pre-allocated typed arrays (`LandscapeProjection`), eliminating frame hitches and GC churn.
6. **100% Procedural Sight & Sound (Zero External Files)**:
   - Every mesh, normal map, Turing skin pattern, volumetric light shaft, lava blackbody glow, and 6-layer Web Audio soundscape is synthesized live in TypeScript, GLSL3, and Web Audio API—zero `.glb`, `.png`, or `.mp3` dependencies.

> [!TIP]
> **Interested in reproducing an algorithm?** Every monograph in [`docs/`](docs/README.md) maps directly to deterministic Vitest test suites in [`tests/`](tests/)—run `npm test` to inspect and verify the physical invariants locally.

---

## Quick Orientation: What Are You Looking At?

When you look into the tank, every element—water clarity, sand dunes, reefs, fish silhouettes, skin coloration, drifting plankton, and ambient sound—is driven live by underlying physical and biological simulations:

1. **The Glass Tank as a 3D Slice of a 4D Ocean ($w$-Axis)**
   - Everything in the simulation carries four spatial coordinates: **left–right ($x$)**, **up–down ($y$)**, **front–back ($z$)**, and **depth-in-time ($w \in [0, 100)$)**, wrapped seamlessly into a continuous 100-unit loop.
   - Think of the aquarium glass as a moving **3D window** gliding along a circular ocean track (`currentTimeW`). As $w$ progresses (or as you scrub backward/forward in the **Time Toolbar `T`**), habitats, underwater monuments, dunes, plant lineages, and whole schools of fish drift smoothly into and out of your view.
   - Faint translucent fish or plankton (**Temporal Echoes**) are organisms occupying adjacent $w$-slices just ahead of or behind the present window.
2. **A Separate 24-Hour Sunlight & Desk Lamp Cycle**
   - Independent from the 4D $w$-axis, overhead lighting cycles smoothly through **Dawn, Midday, Golden Sunset, Bioluminescent Twilight, and Midnight**, casting dynamic water caustics onto sand and coral while toggling the brass **Reading Lamp (`L`)** projects warm off-axis light across the left reef.
3. **Interactive World Tools**
   - You can **Inspect (`I`)** any fish, coral, seaweed, anemone, monument, crab, snail, or jellyfish by clicking it in 3D, **Feed Flakes (`F`)** or sink **Bottom Wafers (`W`)**, **Scrub Glass Algae (`C`)**, **Stir Fluid Vortices (`S`)** that physically deflect fish and tentacles, or project a **4D Chrono-Lens (`D`)** portal to peer directly into another slice of $w$-time.

---

## Core Simulation Systems & Visual Architecture

### 1. The 4D $w$-Axis, Biomes & Chrono-Lens (`BiomeField4D.ts`, `boids4D.ts`)

Four distinct aquatic biomes are anchored every 25 units around the $w \in [0, 100)$ ring and blended with smooth Hermite interpolation:

| $w$-Anchor | Biome | Water & Geology Character | Signature Life |
| :--- | :--- | :--- | :--- |
| **$w = 0$** | **Sunlit Kelp Shallows** | Clear turquoise optics, crisp caustics, warm golden sand | Bull kelp & ribbon eelgrass, *Neon Tetras*, *Golden Guppies* |
| **$w = 25$** | **Tropical Reef Crest** | Bright azure reef currents, limestone arches, dense coral terraces | Table/staghorn corals, *Azure Discus*, *Scarlet Hermit Crabs* |
| **$w = 50$** | **Twilight Mineral Basin** | Misty thermal turbidity, basalt columns, smoker vents | Rift tube worms, bladderwrack towers, *Titan Leviathans* |
| **$w = 75$** | **Abyssal Xenobotanical Glow** | Deep indigo twilight, luminous spires, peak firefly blooms ($1.45\times$) | Abyssal anemones, soft-body medusae, *Bioluminescent Tangs* & *Celestial Rays* |

- **4D Chrono-Lens (`D`)**: Clicking or dragging inside the tank with the Chrono-Lens projects a full-depth cylindrical time portal ($\Delta w$) rendered visibly as a subtle refractive probe sphere. Creatures and geological features hidden in nearby past or future $w$-slices materialize cleanly inside the lens while present-slice fish phase into ghostly echoes.
- **Temporal Distance & Schooling**: Fish navigate and flock using true 4D distance combining $(x, y, z)$ proximity with toroidal $\Delta w$ distance.

---

### 2. Upgraded Boid Morphology & Hydrodynamic Locomotion (`src/morphology/`, `fishShaders.ts`, `boids4D.ts`)

Chronos Aquarium adheres to a strict biological design principle: **"Fishiness without fish"**—zero cartoonish pasted-on eyes, zero bitmap scale textures, and zero separate fin primitives. Every pelagic and schooling fish is deformed in real time from **one closed, seamless fusiform manifold** in a single instanced GPU draw call (capped cleanly at $\le 15$ WebGL vertex attributes):

- **Closed Parametric Fusiform Manifold (`createFishGeometry`)**:
  - Built from a 48×28 closed capsule-lofted surface (with ring density concentrated toward the cranial curve and caudal blade, welded UV seams, and clean pole normals) so there are zero flat cylinder cap artifacts.
- **Continuous Anatomical Sculpting (`MorphologicalGrammar.ts` — 1:1 CPU/GPU Parity)**:
  - **Gielis Superformula & D'Arcy Thompson Warps**: Shapes cross-sections from rounded high-speed fusiform torpedoes (*Neon Tetra*, *Golden Guppy*) into wide manta wing-discs (*Celestial Ray*), tall laterally compressed reef discs (*Azure Discus*), and deep-keeled pelagic hulls (*Titan Leviathan*, *Bioluminescent Tang*).
  - **Sculpted Single-Manifold Fins**: Smoothly carves a muscular **caudal peduncle waist**, **forked/lunate tail lobes**, **dorsal & anal fin crests**, and **swept pectoral stabilizer hydrofoils** that feather during tight turns and braking.
  - **Subsurface Fin Membranes & Wet-Mucus Shading**: Analytical fragment shader masks render semi-translucent, sunlit forward-scattered fin membranes with subtle ray striations, a contoured **cranial operculum arch** separating head from trunk, and wet-mucus Blinn-Phong specular highlights from overhead sun caustics and the desk lamp.
- **Four Lighthill Gaits, Strouhal Propulsion & Bergmann-Iollo Hydrodynamics (`PostureState.ts`, `boids4D.ts`)**:
  1. **Thunniform / Carangiform Thrust** (*Titan Leviathan*, *Bioluminescent Tang*): Stiff anterior keel with high-torque, phase-lagged peduncle and lunate tail strokes.
  2. **Mobuliform Wing Oscillation** (*Celestial Ray*): Broad travelling waves sweeping spanwise across pectoral wing margins.
  3. **Sub-Carangiform Burst-Flutter** (*Neon Tetra*, *Golden Guppy*): Agile body waves driven by serene, raised-cosine **burst-and-coast** muscle pulses.
  4. **Amiiform Disc-Ripple** (*Azure Discus*): Poised central disc propelled by undulating dorsal and ventral fin rims.
  - Tail-beat angular frequency adapts physically via the **Strouhal Number** ($St = f \cdot A / U$) and propulsion tension, smoothly slowing during passive coasting glides.
  - **Bergmann-Iollo Schooling & Wake Drafting**: Vision-angle turning curvature, velocity-threshold burst-and-coast pacing, horizontal schooling strata damping, and wake-vortex drafting keep schools flowing smoothly and energy-efficiently.
- **Smooth 3D Orientation, Banking & Boundary Behavior**:
  - **Up-Stabilized Gram-Schmidt Orientation**: Exponentially damped heading vectors build a singularity-free orthonormal basis (`+X` forward, `+Y` dorsal upright), eliminating gimbal flips when fish swim vertically or reverse across the `-X` axis.
  - **Centripetal Banking & Horizontal Strata**: Curvature-driven roll banking leans fish naturally into turns (smoothed with low-speed curvature clamping so hovering fish never twitch), while gentle vertical pitch damping organizes schools into cohesive swimming ribbons.
  - **Reef Inspection & Tangential Wall Sliding**: Fish periodically break off to circle and inspect coral crevices, swim through limestone arch portals, or loiter along the front glass, and deflect tangentially along tank walls rather than snapping back 180°.
- **Turing Skin Patterns, Chromatophores & Eco-Plasticity**:
  - Real-time shader synthesis generates pelagic counter-shading, hexagonal ocellated ray constellations, iridescent interference bands, and domain-warped labyrinth stripes.
  - **Mood-Responsive Chromatophores** pale during benthic rest, shimmer during foraging, and flush brightly when fleeing; **4D Eco-Plasticity** elongates caudal ribbons and amplifies photophores in deep abyssal $w$-zones.

![Mixed-species reef school of Bioluminescent Tangs, Neon Tetras, and Golden Guppies alongside a Mobuliform Celestial Ray, Titan Leviathan, comb jellies, and hydromedusae](public/assets/images/chronos-aquarium-2026-12-01T17-45-46.png)
*Continuous single-manifold bauplans in motion: an agile school of **Bioluminescent Tangs**, **Neon Tetras**, and **Golden Guppies** swimming past a broad-winged **Celestial Ray** (Mobuliform oscillation), an overhead **Titan Leviathan** (Thunniform thrust), shimmering comb jellies, and four pulsing hydromedusae.*

---

### 3. Reef Corals, Seaweed & Multi-Phenotype Sea Anemones

The seabed hosts rich sessile ecosystems that react to $w$-biomes, circadian daylight, and underwater currents:

- **Reef Coral Ecosystem (`coralEcosystem.ts` — 18 Colonies, 7 Growth Forms)**:
  - Features **Table Plates**, **Forked Staghorn Clusters**, **Cathedral Pillars**, **Whorled Scroll/Chalice Corals**, **Organ-Pipe Tubes**, **Grooved Brain Boulders**, and **Lacy Gorgonian Sea Fans**.
  - Colonies anchor flush onto rocks and reef domes, share compiled GPU shaders for benthic caustics and nocturnal polyp bioluminescence, feed solid collision hulls into boid avoidance, and expose calcification, polyp extension, and fluorescence stats on click.
- **Seaweed, Kelp & Seagrass (`seaweedEcosystem.ts` — 20 Clumps, 6 Growth Forms)**:
  - Includes **Bull Kelp**, **Sea Lettuce**, **Bladderwrack** (with buoyant pneumatocyst bladders), **Feather Caulerpa**, **Ribbon Eelgrass**, and **Crimson Dulse**.
  - Anchored by holdfasts that track evolving dunes, blades bend seamlessly in GPU vertex shaders driven by tidal surges, weather currents, and nocturnal bio-tip shimmer.
- **Sea Anemones (`anemoneEcosystem.ts` — 30 Individuals, 6 Morphologies)**:
  - Spans **Bubble-Tip**, **Magnificent Crown**, **Cerianthid Tube**, **Carpet Skirt**, **Corkscrew Curlicue**, and **Abyssal Pompom** phenotypes with five nematocyst/pigment patterns. Columns and tentacles align to local terrain slope normals, sway with water flow, and retract defensively when touched or startled.
- **Lifecycle Botany & Glass Micro-Flora (`plantLifecycle.ts`, `flora.ts`)**:
  - Parametric L-system/spline plants cycle through *Sprout → Growth → Maturity & Spore Release → Senescence → Detritus Rebirth*, while procedural biofilm algae colonize the glass panes for snails to graze and you to scrub clean.

---

### 4. Soft-Body Jellyfish & Multi-Scalar Micro-Fauna (`microFauna.ts`, `microFaunaRender.ts`, `benthicNovelties.ts`)

- **Soft-Body Bioluminescent Hydromedusae**:
  - Driven by coupled **spring-damper bell constriction and circumferential mesoglea strain physics**: each bell contracts smoothly to fire a toroidal vortex jet wake, expands elastically during glide recovery, and curves gracefully along 3D headings.
  - **12 Verlet-Integrated Tentacles** per jellyfish trail behind the synchronized velum margin under inertia, quadratic fluid drag, vortex-wake curl, and segment bending stiffness. Nearby predators trigger multi-pulse escape bursts.
- **Rainbow Comb Jellies (Ctenophores)**:
  - 8 translucent pelagic drifters with elastic squash-and-stretch kinematics and shimmering ciliary comb-row diffraction bands.
- **Kuramoto Bioluminescent Firefly Plankton**:
  - Hundreds of micro-ostracods synchronize flash phases through a live **Kuramoto oscillator network** (`Sync %` shown in header), blooming and ebbing on a biological tide while scattering out of fish wakes.
- **Articulated Crabs, Grazing Snails, Ghost Shrimp, Rift Tube Worms & Garden Eels**:
  - **Pacific Shore & Hermit Crabs** patrol dunes on alternating tripod gaits using 3-segment legs and serrated chelae to forage sunken wafers.
  - **Zebra Nerite & Mystery Snails** glide smoothly over both sand and the front glass via muscular peristaltic waves.
  - **Ghost Shrimp** hover via metachronal pleopod ripples and dart backward with tail-flip escapes.
  - **44 Hydrothermal Rift Tube Worms** cluster near thermal vents, **22 Sand Garden Eels** sway from burrows (ducking underground when startled), and **toroidal bubble rings** rise lazily from volcanic seeps.
- **Eight Non-Boid Taxonomic Marine Orders (`taxonomicOrders.ts` — 59 Organisms Across 8 GPU Draw Calls)**:
  - **Nudibranchia** (*6 Sea Slugs*): Creep along seabed slopes with undulating aposematic mantle skirts, rhinophores, and gill rosettes.
  - **Valvatida** (*6 Reef Sea Stars*) & **Ophiurida** (*4 Crevice Brittle Stars*): Pentaradial sea stars traverse terrain normals while banded brittle stars sweep five whip-like arms and curl defensively when startled.
  - **Cardiida** (*4 Giant Fluted Tridacna Clams*): Hinged limestone valves open iridescent zooxanthellae mantles toward daylight and snap shut on shockwaves or passing leviathans.
  - **Syngnathiformes** (*6 Pygmy Seahorses*): S-curved armored bodies hover near kelp holdfasts with ~24 Hz dorsal fin flutter.
  - **Sepiida** (*3 Dwarf Reef Cuttlefish*): Patrol above the reef via rippling lateral fin skirts, animated chromatophore bands, and startle jet-recoil bursts.
  - **Comatulida** (*6 Feather Stars*): Extend ten pinnate crinoid arms into prevailing currents and curl tightly when disturbed.
  - **Salpida** (*3 Pelagic Salp Chains*): Translucent tunicate barrels with glowing visceral nuclei glide along 4D $w$-phase waves via peristaltic contractions.

---

### 5. Mode-1 Internal Waves, Underwater Weather, GPU Lava & 4D Geology

- **Mode-1 Internal Wave Physics (`InternalWaveField.ts`)**:
  - Based on Garwood, Musgrave & Lucas (2020), divergence-free Mode-1 **linear**, **weakly nonlinear depression**, and **solitary (soliton)** internal waves propagate across the thermocline, modulated dynamically by underwater weather.
  - Displaces along-isopycnal temperature, dissolved oxygen, and nutrients beneath stationary depth-attenuated solar irradiance, generates **Ewing surface convergence slicks** above wave troughs, bifurcates firefly plankton into **passive drifters** vs. **depth-keeping swimmers** that aggregate in convergence zones, and draws foraging fish into thermocline troughs.
- **Underwater Weather Engine (`UnderwaterWeatherSystem.ts` — 6 Regimes)**:
  - Cycles smoothly (or locks manually in the Control Panel) through **Clear Calm**, **Tidal Surge**, **Surface Squall** (raindrops dimpling the meniscus, overcast cloud flicker, and distant thunder), **Marine Snowfall**, **Benthic Silt Squall** (high bottom shear lifting golden sand saltation plumes off dune crests), and **Bioluminescent Current**.
  - Rendered via a single-draw-call `SuspendedParticleSystem` and coupled directly into water current velocities, kelp/coral sway, turbidity, and benthic erosion.
- **GPU Submarine Caldera Lava Simulation (`gpuLavaSimulation.ts`)**:
  - Multi-pass `GPUComputationRenderer` ping-pong solver (with FP16-safe Kelvin encoding and headless CPU fallback) erupts molten basalt down the breached front spillway of `VOLCANO_CALDERA_01`.
  - Temperature-dependent **Bingham plastic yield strength** stalls cooler margins into self-channeling levees and growing dark basaltic crust, while bounded dual-phase flowmap advection, natural blackbody glow, and gentle magma bloom couple thermal heat into nearby vents and water volumetrics.
- **Volumetric Ecology Field (`VolumetricEcologyField.ts`)**:
  - A 3D fluid-biogeochemical grid tracks dissolved **nutrients**, **dissolved oxygen**, **phytoplankton blooms** (casting subtle vertical canopy shadows onto the seabed), **suspended silt**, **bioluminescence**, and **benthic bed shear** around rocks and thermal plumes.
- **Dynamic 4D Terrain & 16 Geological Formations (`Landscape4DField.ts`, `LandscapeProjection.ts`, `geologicalFormations.ts`)**:
  - Sand elevation is evaluated from continuous 4D harmonic waves plus localized mounds and basins, with subtle hydraulic silt erosion/deposition.
  - **16 Evolving Landmarks** emerge and submerge smoothly across $w$: **Volcanic Caldera**, **Black & White Smoker Thermal Vents**, **Limestone Cleaning-Station Arch** (where meso fish gather to clean passing leviathans), **Cavern Shelter** (refuge during disturbances), **Basalt Columns**, **Brine Pool Trench**, **Crystal Rift**, **Travertine Terrace**, **Sea Stack**, **Karst Hoodoo**, **Obsidian Fissure**, **Methane Hydrate Spire**, **Sunken Temple Ruins**, **Moai Statue**, **Shipwreck Hull**, and **Pagoda Shrine**.
  - **Zero-Shudder 60 FPS Keyframe Caching**: `LandscapeProjection` caches adjacent $w$-keyframes with exact vertex heights and analytical normals and smoothly interpolates every frame with zero per-frame allocations, eliminating terrain shimmer or snapping.

![Sunlit benthic reef ecosystem featuring table and staghorn corals, swaying seaweeds, sea anemones, foraging crabs, garden eels, Travertine Terrace, Limestone Arch, Basalt Columns, and Pagoda Shrine](public/assets/images/chronos-aquarium-2026-12-01T17-48-20.png)
*Sunlit benthic ecosystem and 4D geology: multi-morphology **reef corals**, swaying **seaweeds** and **anemones**, foraging **shore crabs**, swaying **sand garden eels**, and soft-body **hydromedusae** distributed across the **Travertine Terrace** (left), **Basalt Columns** (far left), **Limestone Cleaning-Station Arch** (center), and **Pagoda Shrine** (right).*

---

### 6. Domain Ontology, Cognitive Ecology, Camera Immersion & Performance

- **Domain Ontology & Taxonomic Knowledge Graph (`src/ontology/AquariumOntology.ts`)**:
  - An acyclic, runtime-validated taxonomic and ecological graph linking every fish species, marine order, coral, seaweed, anemone, micro-fauna, biofilm, and abiotic geosphere domain across trophic guilds, locomotion regimes, habitat zones, and ecological relations (`grazes-on`, `preys-on`, `cleans`, `hosts-symbiont`, `chemosynthesizes-from`, `couples-to-landscape`).
  - Inspectable live inside any clicked **Organism Dossier** and the **Ecosystem Inspector (`E`) → Domain Ontology** tab.
- **Non-Omniscient Cognitive Agents (`src/agents/`, `src/antics/`, `src/phases/`)**:
  - Fish identities bridge 1:1 to `EcologicalAgent` minds possessing bounded sensory radii, metabolic energy, hunger/fear/curiosity drives, social trust, and episodic memory. Emergent **antics** (predator-prey chases, cleaning mutualism, bait-ball swarms, curious exploration) and ecosystem epochs (*Genesis → Colonisation → Establishment → Diversification → Equilibrium*) are logged in an inspectable **Causal Event Ledger (`E`)**.
- **Immersive Away-Mode Tour & Auto Zoom-Focus Vignette (`tankTourDirector.ts`, `screenSpaceDisplacement.ts`)**:
  - After 10 seconds of inactivity, the HUD softly tucks away; after 18 seconds (or manually via **`Z`**), the **Close-Up Tank Tour** glides through curated reef vistas and live macro/medusa tracking shots while a subtle optical edge-vignette gently fades in and breathes with zoom depth and focus—smoothly fading back out as soon as you interact again.
- **6-Layer Procedural Web Audio (`AcousticSoundscapeEngine.ts`)**:
  - Synthesizes flowing currents, bubble effervescence, distant storm thunder, volcanic vent rumbles, soft chime blooms, and listener-focused marine acoustics in pure Web Audio API—zero audio files required.
- **Screen-Space Fluid Displacement & HDR Pipeline (`screenSpaceDisplacement.ts`, `aquariumScene.ts`)**:
  - Custom GLSL3 post-processing combines subtle refractive water waves, school wake ripples, tank-bounded volumetric raymarching, hue-preserving HDR highlight roll-off, and NaN-sanitized magma bloom.
- **Engineered for 60 FPS**:
  - Spatial-grid neighbor partitioning for $O(N)$ flocking, cached 4D terrain keyframes, precomputed biome/bathymetry fields, shared compiled shader programs across coral/seaweed colonies, packed WebGL instanced attributes ($\le 15$ slots), and zero-allocation render loops—monitored live in the **Benchmarking HUD (`B`)**.

---

## Interactive Controls & Keyboard Shortcuts

Click directly inside the tank to use your active mouse tool, click any organism or landmark to open its live **Organism Dossier** with camera tracking, or use keyboard hotkeys:

| Key | Action |
| :--- | :--- |
| **Space** | Play / Pause simulation |
| **T** | Expand / Collapse **4D Time Toolbar** (scrub $w$, reverse time, toggle Temporal Echoes) |
| **I** / **F** / **W** | Tool: **Inspect Organism** / **Feed Flakes** / **Drop Bottom Wafer** |
| **C** / **S** / **D** | Tool: **Clean Glass Algae** / **Stir Water Vortex & Tap Glass** / **4D Chrono-Lens Portal** |
| **V** | Cycle camera perspective (*Frontal*, *Benthic*, *Corner*, *Canopy*) |
| **Z** | Toggle **Ambient Zen Cinematic Tour** (auto zoom-focus with subtle optical vignette) |
| **H** | Hide / Show HUD overlay (**Cinema Mode**) |
| **P** | Capture high-resolution PNG snapshot |
| **L** | Toggle the wooden desk reading lamp |
| **1** – **4** | Lighting presets (*Daylight*, *Sunset*, *Bioluminescent Twilight*, *Midnight Abyssal*) |
| **E** | Open **Ecosystem Intelligence, Domain Ontology & Causal Ledger** |
| **G** | Open **4D Landscape Evolution, Geometry & Topology HUD** |
| **B** | Open **Performance Benchmarking HUD** |
| **?** or **/** | Open **In-App Visual Guide & Keyboard Controls** |
| **Esc** | Deselect tracked organism / close active modal |

---

## Getting Started

### Prerequisites
- **Node.js** (v20+ recommended)
- **npm** (or `bun`)

### Installation & Local Development

```bash
# 1. Install dependencies
npm install

# 2. Start the development server (http://localhost:3000)
npm run dev
```

### Scripts

| Command | Description |
| :--- | :--- |
| `npm run dev` | Launches the Vite dev server on port `3000` |
| `npm run build` | Builds the production bundle into `dist/` |
| `npm run preview` | Previews the production build locally |
| `npm run lint` | Runs TypeScript type-checking (`tsc --noEmit`) |
| `npm test` | Executes the full Vitest test suite (`vitest run`) |

### Website & GitHub Pages

The repository includes an Astro-powered static website alongside the original Vite simulation. The homepage keeps the live simulation running in an embedded application; the standalone simulation is published at `/simulation/`. Astro generates the project overview, architecture page, and research pages from the technical Markdown monographs in `docs/`.

The GitHub Actions workflow (`.github/workflows/deploy-pages.yml`) installs dependencies, type-checks the simulation, runs Vitest, builds both the simulation and Astro site with the correct repository base paths, verifies the generated output, and deploys `dist/` to **GitHub Pages** on pushes to `main` or `master` and via manual workflow dispatch.

1. Open **Settings → Pages** in the repository.
2. Set **Build and deployment → Source** to **GitHub Actions**.
3. Push to `main` or run **Build and Deploy to GitHub Pages** from the **Actions** tab.

### Build & Preview

```bash
npm install
npm run dev          # Vite simulation, localhost:3000
npm run build        # Vite simulation + Astro static website
npm run build:site   # Astro site only
npm run test
npm run lint
```

The combined build writes the website to `dist/` and the original simulation to `dist/simulation/`. GitHub Actions supplies `ASTRO_BASE_PATH` and `VITE_BASE_PATH` so project Pages URLs resolve correctly.

---

## Architecture Highlights

- **`docs/`** — Research monographs, simulation field reference and skeletal-articulation implementation specification ([Documentation Index](docs/README.md)).
- **`src/ontology/`** — Acyclic taxonomic & ecological knowledge graph (`AquariumOntology.ts`) linking all species, orders, flora, habitats, and abiotic domains.
- **`src/simulation/`** — 4D Boids with Bergmann-Iollo burst-and-coast & Kuramoto fireflies (`boids4D.ts`), multi-species soft-body & benthic micro-fauna (`microFauna.ts`), procedural glass biofilm (`flora.ts`), botanical lifecycles (`plantLifecycle.ts`), and `EcologySimulation` coordinator.
- **`src/morphology/`** — Species bauplans (`MorphologicalSignature.ts`), 1:1 CPU/GPU Gielis & D'Arcy Thompson deformation grammar (`MorphologicalGrammar.ts`), Strouhal & chromatophore hysteresis (`PostureState.ts`), and zero-allocation instanced buffer management (`BoidMorphologyManager.ts`).
- **`src/landscape/`** — Analytical 4D height/gradient/Hessian fields (`Landscape4DField.ts`), differential geometry (`LandscapeGeometry.ts`), feature registry & topology, and cached 60 FPS keyframe projection (`LandscapeProjection.ts`).
- **`src/ecology/` & `src/space/`** — Underwater weather regimes (`UnderwaterWeatherSystem.ts`), Garwood Mode-1 internal wave physics (`InternalWaveField.ts`), 3D `VolumetricEcologyField`, habitats, and spatial resource grids.
- **`src/agents/`, `src/antics/`, `src/phases/`** — Cognitive agent drives, bounded perception, episodic antic scheduling, and ecological succession epochs.
- **`src/biome/`** — Continuous 4D biome transitions along the $w$-axis (`BiomeField4D.ts`) driving optical palettes, currents, firefly blooms, and abyssal eco-plasticity.
- **`src/rendering/`** — Three.js scene orchestration (`aquariumScene.ts`), closed-manifold evo-devo fish shaders (`fishShaders.ts`), GPU Bingham submarine lava simulation (`gpuLavaSimulation.ts`), reef corals (`coralEcosystem.ts`), swaying seaweeds (`seaweedEcosystem.ts`), 30 anemones (`anemoneEcosystem.ts`), 16 geological formations (`geologicalFormations.ts`), soft-body micro-fauna & Verlet jellyfish renderer (`microFaunaRender.ts`), benthic/pelagic novelties (`benthicNovelties.ts`), 8 low-cost marine taxonomic orders (`taxonomicOrders.ts`), procedural bump/normal mapping (`surfaceMaps.ts`), weather particle system (`suspendedParticles.ts`), auto zoom-focus camera director (`tankTourDirector.ts`), and GLSL3 screen-space displacement, volumetrics, HDR highlight roll-off & away-mode vignette (`screenSpaceDisplacement.ts`).
- **`src/audio/`** — Real-time procedural Web Audio soundscape (`AcousticSoundscapeEngine.ts`, `aquariumAudio.ts`).
- **`src/components/`** — Interactive React HUDs, controls, dossiers, field guides, and diagnostic inspectors.
- **`tests/`** — 40 Vitest verification suites covering kinematics, differential terrain, internal waves, GPU lava physics, ontology consistency, and zero-allocation invariants.

---

*Dive in, bend time, and watch an entire miniature universe come alive.*
