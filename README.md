# Chronos Aquarium

**A living, breathing 4D aquatic world on your desk—where time is a dimension you can swim through, ecosystems think for themselves, and every ripple tells a story.**

Chronos Aquarium is not a screensaver or a static 3D fishbowl. It is a **multi-scalar, real-time artificial ecology** built with TypeScript, React, Three.js, and custom GLSL shaders—engineered to run smoothly at **60 FPS** while simulating hundreds of autonomous organisms, evolving 4D terrain, dynamic plant lifecycles, and a zero-asset procedural soundscape.

---

## What Makes Chronos Aquarium Original & Unique

Most virtual aquariums animate fish on looping splines over a frozen seabed. Chronos Aquarium reimagines the medium from first principles around **four-dimensional continuity, cognitive ecology, and procedural synthesis**:

### 1. What Does "4D" Mean Here? Understanding the $w$-Axis
Most 3D simulations give every creature and rock three spatial coordinates: **left–right ($x$)**, **up–down ($y$)**, and **front–back ($z$)**. Chronos Aquarium adds a **fourth continuous coordinate: $w \in [0, 100)$**, wrapped seamlessly into a continuous 4D ring (so moving past $w = 100$ loops smoothly back to $w = 0$).

> **In Plain English — Picture an MRI Scanner or a Train Window**
> Imagine the glass aquarium on your desk is a **3D window** gliding slowly along a hidden 100-unit circular ocean track ($w$). You are always looking at a 3D cross-section (`currentTimeW`) of a larger **4D space-time ecosystem**:
> - Fish aren't trapped in 3D—they literally have a fourth coordinate ($w$) and a fourth velocity ($v_w$), letting them **swim into and out of your current view** just as naturally as they swim left or right.
> - Unlike the 24-hour sunlight clock (which brightens and dims the sky on a separate cycle), the **$w$-axis is a physical & ecological dimension** you can pause, reverse, speed up, or scrub manually in the **Time Toolbar (`T`)** to travel backward or forward through habitats, geology, and hidden schools of fish.

Here is everything synchronized along the $w$-axis at once:

1. **4D Fish Flocking & "Temporal Echoes" (`boids4D.ts`)**:
   - Every fish and firefly lives at $(x, y, z, w)$ and steers away from or flocks with neighbors using **4D distance** (combining $x, y, z$ separation with toroidal distance along $w$).
   - Your glass tank renders a **visibility slice** around `currentTimeW` ($\pm 18$ $w$-units). Creatures near your current $w$ are crisp and opaque; as they drift farther away in $w$, they fade out smoothly—and when **Temporal Echoes** are active, slightly out-of-phase creatures linger as translucent, iridescent "ghosts" of adjacent slices in $w$.
   - Dropping food pellets spawns nutrition directly into your current $w$-slice so passing cohorts converge on it.
2. **A Slow Journey Through Four Continuous Biomes (`BiomeField4D.ts`)**:
   - Four distinct aquatic habitats are anchored every 25 units around the $w \in [0, 100)$ ring and cross-faded with smooth Hermite interpolation (`~55` seconds per biome at `1x` speed) so water optics, currents, sand/rock tints, firefly density, and native wildlife shift organically:
     - **$w = 0$ — Sunlit Kelp Shallows**: Clear turquoise water, crisp caustics, ribbon kelp, *Neon Tetras* & *Golden Guppies*.
     - **$w = 25$ — Tropical Reef Crest**: Warm azure reef currents, limestone hues, Gorgonian fans, *Azure Discus*.
     - **$w = 50$ — Twilight Mineral Basin**: Misty thermal turbidity, basalt silt, bladder towers, *Titan Leviathans*.
     - **$w = 75$ — Abyssal Xenobotanical Glow**: Deep indigo depths, luminous helical spires, peak firefly blooms ($1.45\times$), *Bioluminescent Tangs* & *Celestial Rays*.
3. **Shifting 4D Seabed Geology (`Landscape4DField.ts`)**:
   - Beneath the water, sand elevation is a continuous 4D mathematical heightfield $L(x, z, w)$ combining irrational-frequency 4D harmonic waves with localized 4D mounds and ridges centered at specific $(c_x, c_z, c_w)$ coordinates. As $w$ advances (or reverses!), dunes migrate, basins open and close, and rocks, coral structures, and plant anchors continuously project onto the evolving floor without clipping.
4. **Botanical Succession & Evo-Devo Eco-Plasticity**:
   - Moving along $w$ shifts plant lineage dominance (`aliennessBias`) from sunlit kelp ribbons toward abyssal helical spires, while **abyssal glow** feeds directly into fish morphology—causing deep-$w$ organisms to gradually unfurl longer trailing caudal filaments and brighten ventral bioluminescent photophores.

### 2. Non-Omniscient Cognitive Agents & Episodic "Antics"
Instead of mindless particles, organisms are backed by persistent identities (`EcologicalAgent`) with **bounded, non-omniscient perception**, internal drives (hunger, fear, curiosity), energy budgets, and memory.
- Creatures dynamically form social bonds, investigate reef crevices or the front glass, flee from approaching leviathans, and initiate emergent **episodic antics**—all logged in an inspectable **Causal Event Ledger**.
- Click any organism directly in 3D to open its **Organism Dossier** and follow it with a live tracking camera.

### 3. Evo-Devo Morphology, Living Physics & "Fishiness Without Fish"
Chronos Aquarium rejects rigid 3D fish meshes with pasted-on eyes, fins, and scale bitmaps. Instead, every pelagic and schooling creature is sculpted in real time from **a single, continuous mathematical surface** in one GPU draw call—strictly separated into **Body Identity (Morphology) → Instantaneous Flex (Posture) → Decision (Behaviour) → Swimming Wave (Animation)**:

> **In Plain English — How does that work?**
> Imagine sculpting every fish out of one seamless lump of living clay using pure math instead of gluing on separate fins or painting flat textures. A wide Celestial Ray, a tall Azure Discus, and a darting Neon Tetra all come from the *exact same underlying shape*, stretched and rippled on the fly by biological rules—and their body shape physically changes how easily they glide or turn in the water!

- **Species Blueprints (*Bauplans*), Gielis Superformula & D'Arcy Thompson Warps**:
  - Every organism receives a deterministic genetic signature tied to its identity (`BoidMorphologyManager`), conditioned on six species blueprints (*Bauplans*).
  - **Gielis Superformula & D'Arcy Thompson Geometry**: One continuous equation reshapes cross-sections from rounded fusiform torpedoes (*Neon Tetra*, *Golden Guppy*) into broad wing-flared mantas (*Celestial Ray*), tall compressed reef discs (*Azure Discus*), or deep-keeled cruisers (*Titan Leviathan*, *Bioluminescent Tang*)—with zero separate fin meshes.
- **Four Swimming Styles (*Lighthill Gaits*) & *Strouhal* Efficiency**:
  - Real aquatic life moves according to **Lighthill's Elongated-Body Theory** and the **Strouhal Number** ($St = f \cdot A / U$), which nature tunes for efficient propulsion rather than fixed tail-wiggling:
    1. **Thunniform / Carangiform Thrust** (*Titan Leviathan*, *Bioluminescent Tang*): Stiff front hull with concentrated, high-torque posterior tail strokes.
    2. **Mobuliform Wing Oscillation** (*Celestial Ray*): Broad, graceful waves rippling spanwise across wide pectoral wing margins.
    3. **Sub-Carangiform Burst-Flutter** (*Neon Tetra*, *Golden Guppy*): Agile full-body schooling beats with natural burst-and-glide intervals.
    4. **Amiiform Disc-Ripple** (*Azure Discus*): Poised central disc propelled by delicate dorsal/ventral margin ripples.
  - **Temporal Hysteresis**: Spine curvature, axial thrust compression, and roll banking follow exponential lag curves so movements look cushioned by water mass rather than snapping robotically.
- **Shape Drives Physics (*Bidirectional Hydrodynamic Coupling*)**:
  - Body geometry isn't cosmetic—it feeds directly back into 4D steering physics (`boids4D.ts`): broad-winged gliders gain high **glide efficiency** during coasting, streamlined fusiforms gain crisp **turning authority**, and deep profiles experience realistic **form drag ($C_d$)**.
- **Living Skin Patterns (*Turing Eidonomy*, *Chromatophores* & *4D Eco-Plasticity*)**:
  - **Turing Reaction-Diffusion & Thin-Film Iridescence**: Analytical shader fields synthesize pelagic counter-shading, hexagonal ocellated ray constellations, iridescent lateral bands, and labyrinth stripes—all without scale textures.
  - **Chromatophore Mood Flushing**: Like real reef fish and cephalopods, organisms pale into cryptic tones when resting, intensify iridescent hues while foraging, and trigger rapid sympathetic flashes when startled.
  - **Abyssal Eco-Plasticity**: As you travel along the 4th dimension ($w$) into deeper twilight biomes, organisms gradually extend trailing caudal ribbons and amplify ventral bioluminescent photophores.
  - *Try it yourself*: Click any swimming creature to open its **Organism Dossier**, or press **E** to inspect live Bauplan, Gait, Strouhal number, Drag ($C_d$), and Chromatophore telemetry.

### 4. Kuramoto-Synchronized Bioluminescence & Multi-Scalar Micro-Fauna
- **Synchronized Plankton Blooms**: Hundreds of micro-firefly photophores couple their flash phases via a live **Kuramoto oscillator model**, organically pulsing in and out of collective synchrony while scattering in the hydrodynamic wake of passing fish.
- **Articulated Benthic & Pelagic Micro-Fauna**: Watch Pacific shore crabs walk with an alternating tripod gait along the sculpted dunes, snails graze biofilm off the front glass with radula kinematics, ghost shrimp dart via metachronal pleopod waves, and soft-body hydromedusae pulse with Verlet-simulated trailing tentacles.

### 5. Zero-Asset Procedural Audio, Flora & Hydrodynamics
Everything you see and hear is synthesized in real time—zero external audio clips or heavy texture packs:
- **6-Layer Acoustic Ecology**: A pure Web Audio API engine projects spatialized underwater acoustics driven directly by simulation events, school kinetic activity, medusa contractions, and listener focus.
- **Botanical Lifecycles**: Aquatic plants progress organically from *sprout* to *flourishing* (releasing glowing spores) through *senescence* (chlorosis, wilting, shedding detritus) and *rebirth*.
- **Screen-Space Fluid Displacement**: A custom GLSL post-processing pass adds refractive water waves, school wake shockwaves, rising airstone shimmer, and subtle chromatic dispersion.

### 6. Observer-Aware & Engineered for 60 FPS
The simulation tracks observer presence (`WATCHING` vs. `ABSENT`) and includes built-in developer-grade telemetry HUDs—powered by spatial grid partitioning, precomputed 4D field caching, bilinear substrate lookups, packed WebGL instanced attributes ($\le 15$ slots), and zero-allocation batch vertex projection.

---

## Interactive Controls & Keyboard Shortcuts

Interact directly with the tank using your mouse (drop floating flakes, sink substrate wafers for crabs, scrub algae off the glass, stir water currents, or click creatures to inspect them), or use quick tactile hotkeys:

| Key | Action |
| :--- | :--- |
| **Space** | Play / Pause simulation |
| **T** | Expand / Collapse 4D Time Toolbar |
| **I** / **F** / **W** | Switch tool: **Inspect** / **Feed Flakes** / **Substrate Wafer** |
| **C** / **S** | Switch tool: **Clean Glass** / **Stir Water & Tap Glass** |
| **V** | Cycle camera presets (*Frontal*, *Benthic*, *Corner*, *Canopy*) |
| **Z** | Toggle ambient **Zen Cinematic Tour** |
| **P** | Capture high-resolution photo snapshot |
| **L** | Toggle the wooden desk reading lamp |
| **1** – **4** | Lighting presets (*Daylight*, *Sunset*, *Bioluminescent Twilight*, *Midnight Abyssal*) |
| **B** | Open **Performance Benchmarking HUD** (frame-time sparkline & stage breakdown) |
| **E** | Open **Ecosystem Intelligence & Causal Ledger** |
| **G** | Open **4D Landscape Evolution, Geometry & Topology HUD** |
| **Esc** | Deselect organism / close active modals |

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

---

## Architecture Highlights

- **`src/simulation/`** — 4D Boids & Kuramoto fireflies (`boids4D.ts`), multi-species micro-fauna (`microFauna.ts`), procedural glass algae (`flora.ts`), botanical lifecycles (`plantLifecycle.ts`), and the top-level `EcologySimulation` coordinator.
- **`src/landscape/`** — Analytical 4D height/gradient/Hessian fields (`Landscape4DField.ts`), differential geometry & curvature classification (`LandscapeGeometry.ts`), feature registry & world compiler, and zero-allocation terrain projection (`LandscapeProjection.ts`).
- **`src/agents/`, `src/antics/`, `src/phases/`** — Cognitive agent drives, bounded perception, episodic antic scheduling, and ecological succession phases.
- **`src/morphology/`** — Species bauplans, Gielis & D'Arcy Thompson morphological grammar with 1:1 CPU/GPU parity (`MorphologicalSignature.ts`, `MorphologicalGrammar.ts`), Strouhal & chromatophore hysteresis (`PostureState.ts`), and zero-allocation instanced buffer management (`BoidMorphologyManager.ts`).
- **`src/biome/`** — Continuous 4D biome transitions along the $w$-axis (`BiomeField4D.ts`) driving water palettes, firefly blooms, and abyssal eco-plasticity.
- **`src/rendering/`** — Three.js scene orchestration (`aquariumScene.ts`), custom evo-devo fish Turing/photophore shaders (`fishShaders.ts`), flora/caustics shaders, soft-body micro-fauna renderer (`microFaunaRender.ts`), and GLSL screen-space displacement (`screenSpaceDisplacement.ts`).
- **`src/audio/`** — Real-time procedural Web Audio soundscape (`AcousticSoundscapeEngine.ts`, `aquariumAudio.ts`).

---

*Dive in, bend time, and watch an entire miniature universe come alive.*
