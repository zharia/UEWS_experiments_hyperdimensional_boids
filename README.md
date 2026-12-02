# Chronos Aquarium

**A living, breathing 4D aquatic ecosystem on your desk—where time is a spatial dimension you can swim through, organisms sculpt themselves from pure math, weather sweeps beneath the surface, and every creature thinks and moves in real time.**

Chronos Aquarium is not a static 3D fishbowl or a scripted screensaver. It is a **multi-scalar, real-time artificial ecology** built with TypeScript, React, Three.js, and custom GLSL shaders—engineered to run smoothly at **60 FPS** while simulating autonomous cognitive fish, soft-body hydrozoans, reef corals, swaying macroalgae, evolving 4D geology, underwater weather, volumetric biogeochemistry, and a zero-asset procedural soundscape.

![Chronos Aquarium twilight tank view with Titan Leviathans, Celestial Ray, translucent Temporal Echoes, bioluminescent jellyfish, volumetric god rays, and thermal vent caldera](public/assets/images/chronos-aquarium-2026-12-01T17-45-12.png)
*Live tank view showing sculpted pelagic **Titan Leviathans**, a wing-flared **Celestial Ray**, translucent **Temporal Echoes** from adjacent $w$-slices, soft-body **Hydromedusae** with trailing Verlet tentacles, volumetric god rays, rising bubble rings, and a glowing hydrothermal caldera behind the central reef.*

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
- **Four Lighthill Gaits & Strouhal Propulsion (`PostureState.ts`)**:
  1. **Thunniform / Carangiform Thrust** (*Titan Leviathan*, *Bioluminescent Tang*): Stiff anterior keel with high-torque, phase-lagged peduncle and lunate tail strokes.
  2. **Mobuliform Wing Oscillation** (*Celestial Ray*): Broad travelling waves sweeping spanwise across pectoral wing margins.
  3. **Sub-Carangiform Burst-Flutter** (*Neon Tetra*, *Golden Guppy*): Agile body waves driven by continuous raised-cosine **burst-and-coast** muscle pulses.
  4. **Amiiform Disc-Ripple** (*Azure Discus*): Poised central disc propelled by undulating dorsal and ventral fin rims.
  - Tail-beat angular frequency adapts physically via the **Strouhal Number** ($St = f \cdot A / U$) and propulsion tension, smoothly slowing during passive coasting glides.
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

### 5. Underwater Weather, Volumetric Biogeochemistry & 4D Geology

- **Underwater Weather Engine (`UnderwaterWeatherSystem.ts` — 6 Regimes)**:
  - Cycles smoothly (or locks manually in the Control Panel) through **Clear Calm**, **Tidal Surge**, **Surface Squall** (raindrops dimpling the meniscus, overcast cloud flicker, and distant thunder), **Marine Snowfall**, **Benthic Silt Squall** (high bottom shear lifting golden sand saltation plumes off dune crests), and **Bioluminescent Current**.
  - Rendered via a single-draw-call `SuspendedParticleSystem` and coupled directly into water current velocities, kelp/coral sway, turbidity, and benthic erosion.
- **Volumetric Ecology Field (`VolumetricEcologyField.ts`)**:
  - A 3D fluid-biogeochemical grid tracks dissolved **nutrients**, **dissolved oxygen**, **phytoplankton blooms** (casting subtle vertical canopy shadows onto the seabed), **suspended silt**, **bioluminescence**, and **benthic bed shear** around rocks and thermal plumes.
- **Dynamic 4D Terrain & 16 Geological Formations (`Landscape4DField.ts`, `LandscapeProjection.ts`, `geologicalFormations.ts`)**:
  - Sand elevation is evaluated from continuous 4D harmonic waves plus localized mounds and basins, with subtle hydraulic silt erosion/deposition.
  - **16 Evolving Landmarks** emerge and submerge smoothly across $w$: **Black & White Smoker Thermal Vents**, **Limestone Cleaning-Station Arch** (where meso fish gather to clean passing leviathans), **Cavern Shelter** (refuge during disturbances), **Basalt Columns**, **Brine Pool Trench**, **Crystal Rift**, **Travertine Terrace**, **Sea Stack**, **Karst Hoodoo**, **Obsidian Fissure**, **Methane Hydrate Spire**, **Sunken Temple Ruins**, **Moai Statue**, **Shipwreck Hull**, and **Pagoda Shrine**.
  - **Zero-Shudder 60 FPS Keyframe Caching**: `LandscapeProjection` caches adjacent $w$-keyframes with exact vertex heights and analytical normals and smoothly interpolates every frame with zero per-frame allocations, eliminating terrain shimmer or snapping.

![Sunlit benthic reef ecosystem featuring table and staghorn corals, swaying seaweeds, sea anemones, foraging crabs, garden eels, Travertine Terrace, Limestone Arch, Basalt Columns, and Pagoda Shrine](public/assets/images/chronos-aquarium-2026-12-01T17-48-20.png)
*Sunlit benthic ecosystem and 4D geology: multi-morphology **reef corals**, swaying **seaweeds** and **anemones**, foraging **shore crabs**, swaying **sand garden eels**, and soft-body **hydromedusae** distributed across the **Travertine Terrace** (left), **Basalt Columns** (far left), **Limestone Cleaning-Station Arch** (center), and **Pagoda Shrine** (right).*

---

### 6. Cognitive Ecology, Soundscape & Performance Engineering

- **Non-Omniscient Cognitive Agents (`src/agents/`, `src/antics/`, `src/phases/`)**:
  - Fish identities bridge 1:1 to `EcologicalAgent` minds possessing bounded sensory radii, metabolic energy, hunger/fear/curiosity drives, social trust, and episodic memory. Emergent **antics** (predator-prey chases, cleaning mutualism, bait-ball swarms, curious exploration) and ecosystem epochs (*Genesis → Colonisation → Establishment → Diversification → Equilibrium*) are logged in an inspectable **Causal Event Ledger (`E`)**.
- **6-Layer Procedural Web Audio (`AcousticSoundscapeEngine.ts`)**:
  - Synthesizes flowing currents, bubble effervescence, distant storm thunder, volcanic vent rumbles, soft chime blooms, and listener-focused marine acoustics in pure Web Audio API—zero audio files required.
- **Screen-Space Fluid Displacement (`screenSpaceDisplacement.ts`)**:
  - Custom GLSL post-processing adds subtle refractive water waves, school wake ripples, airstone shimmer, and chromatic dispersion.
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
| **Z** | Toggle **Ambient Zen Cinematic Tour** |
| **P** | Capture high-resolution PNG snapshot |
| **L** | Toggle the wooden desk reading lamp |
| **1** – **4** | Lighting presets (*Daylight*, *Sunset*, *Bioluminescent Twilight*, *Midnight Abyssal*) |
| **E** | Open **Ecosystem Intelligence & Causal Ledger** |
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

### GitHub Pages Deployment

The repository includes an automated GitHub Actions workflow (`.github/workflows/deploy-pages.yml`) that type-checks, runs the test suite, builds the static Vite bundle with the repository's Pages base path, and publishes `dist/` to **GitHub Pages** on every push to `main` (or `master`), as well as via manual **Run workflow** dispatch.

1. In your GitHub repository, open **Settings → Pages**.
2. Under **Build and deployment**, set **Source** to **GitHub Actions**.
3. Push to `main` (or trigger **Build and Deploy to GitHub Pages** from the **Actions** tab) to publish your live Chronos Aquarium page.

To test a subpath build locally before pushing:

```bash
VITE_BASE_PATH=/chronos-aquarium/ npm run build
npm run preview
```

---

## Architecture Highlights

- **`src/simulation/`** — 4D Boids & Kuramoto fireflies (`boids4D.ts`), multi-species soft-body & benthic micro-fauna (`microFauna.ts`), procedural glass biofilm (`flora.ts`), botanical lifecycles (`plantLifecycle.ts`), and `EcologySimulation` coordinator.
- **`src/morphology/`** — Species bauplans (`MorphologicalSignature.ts`), 1:1 CPU/GPU Gielis & D'Arcy Thompson deformation grammar (`MorphologicalGrammar.ts`), Strouhal & chromatophore hysteresis (`PostureState.ts`), and zero-allocation instanced buffer management (`BoidMorphologyManager.ts`).
- **`src/landscape/`** — Analytical 4D height/gradient/Hessian fields (`Landscape4DField.ts`), differential geometry (`LandscapeGeometry.ts`), feature registry & topology, and cached 60 FPS keyframe projection (`LandscapeProjection.ts`).
- **`src/ecology/` & `src/space/`** — Underwater weather regimes (`UnderwaterWeatherSystem.ts`), 3D `VolumetricEcologyField`, habitats, and spatial resource grids.
- **`src/agents/`, `src/antics/`, `src/phases/`** — Cognitive agent drives, bounded perception, episodic antic scheduling, and ecological succession epochs.
- **`src/biome/`** — Continuous 4D biome transitions along the $w$-axis (`BiomeField4D.ts`) driving optical palettes, currents, firefly blooms, and abyssal eco-plasticity.
- **`src/rendering/`** — Three.js scene orchestration (`aquariumScene.ts`), closed-manifold evo-devo fish shaders (`fishShaders.ts`), reef corals (`coralEcosystem.ts`), swaying seaweeds (`seaweedEcosystem.ts`), 30 anemones (`anemoneEcosystem.ts`), 16 geological formations (`geologicalFormations.ts`), soft-body micro-fauna & Verlet jellyfish renderer (`microFaunaRender.ts`), benthic/pelagic novelties (`benthicNovelties.ts`), 8 low-cost marine taxonomic orders (`taxonomicOrders.ts`), procedural bump/normal mapping (`surfaceMaps.ts`), weather particle system (`suspendedParticles.ts`), and GLSL screen-space displacement (`screenSpaceDisplacement.ts`).
- **`src/audio/`** — Real-time procedural Web Audio soundscape (`AcousticSoundscapeEngine.ts`, `aquariumAudio.ts`).
- **`src/components/`** — Interactive React HUDs, controls, dossiers, field guides, and diagnostic inspectors.

---

*Dive in, bend time, and watch an entire miniature universe come alive.*
