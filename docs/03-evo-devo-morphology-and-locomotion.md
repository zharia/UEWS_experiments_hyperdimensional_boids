---
title: "Single-Manifold Evo-Devo Morphology & Fish Locomotion"
abstract: "This monograph describes the simulation's morphological grammar, GPU vertex deformation, hydrodynamic fish locomotion, Kuramoto oscillator networks, and Verlet soft-body physics."
domain: morphology-locomotion
tags: ["morphogenesis", "fish locomotion", "GPU deformation", "oscillators"]
authors: []
authorshipStatus: unknown
implementationStatus: not-assessed
evidenceClass: not-assessed
lastReviewed: null
relatedEntries: []
references: []
---

# Single-Manifold Evo-Devo Morphology & Fish Locomotion

This document describes the morphological grammar, single-draw-call GPU vertex deformation, Bergmann-Iollo hydrodynamic locomotion, Kuramoto oscillator networks, and Verlet soft-body physics used across Chronos Aquarium's living organisms.

---

## 1. Closed Fusiform Manifold & 1:1 CPU/GPU Grammar (`src/morphology/`, `src/rendering/fishShaders.ts`)

Chronos Aquarium enforces **"Fishiness without fish"**: zero separate fin meshes, zero pasted-on eye spheres, and zero bitmap scale textures.

### Base Mesh Topology (`createFishGeometry`)

Every fish begins from the same closed parametric spindle ($x \in [-0.8, +0.8]$, $48 \times 28$ grid):
- Axial ring spacing concentrates near the cranial profile and caudal peduncle/blade for crisp fin silhouettes.
- Seam vertices are welded cleanly and polar vertices preserve finite tangent normals.
- Base geometry uses strictly 3 attributes (`position`, `normal`, `uv`) so instanced buffers remain $\le 15$ WebGL vertex attribute slots total.

### Continuous Deformation Pipeline (`MorphologicalGrammar.ts`)

Both CPU (`MorphologicalGrammar.evaluateVertex` for bounding queries/tests) and GPU (`fishShaders.ts` vertex shader) execute identical transformations:

1. **Allometric Axial & Caudal Sculpting**: Scales length by species `aspect` and axial `compression`, pinches a narrow **caudal peduncle waist** at $t \approx 0.22$, and sweeps upper/lower caudal lobes, dorsal crests, and pectoral stabilizers backward.
2. **Gielis Superformula Cross-Section**: Modulates radial thickness around polar angle $\theta = \operatorname{atan2}(y, z)$:
   $$r(\theta) = \left( \left|\cos\!\left(\frac{m\theta}{4}\right)\right|^{n_2} + \left|\sin\!\left(\frac{m\theta}{4}\right)\right|^{n_3} \right)^{-1/n_1}$$
   This single equation morphs continuously from cylindrical torpedoes (*Neon Tetra*) to deep laterally compressed discs (*Azure Discus*) and wide flattened rays (*Celestial Ray*).
3. **D'Arcy Thompson Coordinate Warps**: Applies `lateralWingFlare` and `dorsalVentralKeel` warps plus subtle individual biological asymmetry (`asymmetryBias`).
4. **Lighthill Elongated-Body Theory (EBT) Travelling Wave**: Superimposes body-caudal-fin (BCF) or mobuliform wing waves with Bergmann & Iollo (2010) Slide 27 envelope coefficients $(c_1, c_2, \lambda)$ across four regimes:
   - `0` **Thunniform / Carangiform** (*Titan Leviathan*, *Bioluminescent Tang*): $c_1 = 0.12, \lambda = 1.25$
   - `1` **Mobuliform Wing-Wave** (*Celestial Ray*): Spanwise travelling waves across pectoral wings ($c_1 = 0.14, \lambda = 1.25$)
   - `2` **Sub-Carangiform** (*Neon Tetra*, *Golden Guppy*): Flexible agile body waves ($c_1 = 0.70, \lambda = 0.75$)
   - `3` **Amiiform Disc-Ripple** (*Azure Discus*): Undulating dorsal/ventral fin margins ($c_1 = 0.40, \lambda = 1.00$)

### Subsurface Fin Membranes, Mucus Specular & Turing Pigmentation

In the fragment shader (`fishShaders.ts`):
- Analytical masks isolate dorsal, anal, pectoral, and caudal fin membranes to compute **forward subsurface scattering** (`finSSS`) with radial fin-ray striations.
- An anatomical **operculum arch shadow** delineates head from trunk.
- Wet-mucus **Blinn-Phong specular lobes** from overhead sun caustics and the off-axis desk lamp are bounded via a smooth highlight ceiling ($< 0.94$) to stay luminous without clipping white under HDR bloom.
- Skin colors synthesize **Turing reaction-diffusion labyrinth stripes**, hexagonal ocellated ray spots, iridescent lateral stripes, counter-shading, and physiological **chromatophore flushing** (pale rest, shimmering forage, bright startle).

---

## 2. Bergmann-Iollo Hydrodynamic Locomotion (`src/simulation/boids4D.ts`, `src/morphology/PostureState.ts`)

Inspired by Bergmann & Iollo (2010), *"Modeling and numerical simulations of fish-like swimming"*:

1. **Vision-Angle Turning Curvature (Eq. 24)**:
   From the bearing angle $\theta_f$ between heading velocity and desired steering vector, curvature obeys a clamped quadratic arc law:
   $$\kappa(\theta_f) = \frac{\operatorname{sgn}(\theta_f)}{\bar{r}} \min\!\left(1, \frac{|\theta_f|}{\bar{\theta}}\right)^2, \qquad \bar{\theta} = \frac{\pi}{4}$$
   This eliminates low-angle steering twitch while anticipating smooth C-bend body curvature and centripetal roll banking.
2. **Peaceful Velocity-Threshold Burst-and-Coast Pacing (Slides 34–40)**:
   Schooling fish alternate smoothly between a gentle raised-cosine propulsion stroke (`0.5 - 0.5 * cos(2π * phase)`) and an energy-saving coasting glide using Schmitt hysteresis (`burstLowRatio` $\alpha_i$, `burstHighRatio` $\alpha_f$) and asymmetric exponential damping ($\tau_{\text{up}} = 0.24\text{ s}$, $\tau_{\text{down}} = 0.34\text{ s}$). Strong bursts trigger only during startle/predator flee or active pellet strikes.
3. **Wake-Vortex Drafting (Slides 45–49, 59)**:
   Followers inside a neighbor's trailing inverted von Kármán cone ($\text{rearAlign} > 0.80$, optimal separation $\approx 1.85$ units) gain gentle thrust entrainment and up to **16% propulsion tension relief** (`wakeDraftFactor`).
4. **Horizontal Schooling Strata & Strouhal Cadence (Slides 57–58)**:
   Vertical velocity damping organizes schools into quasi-2D gliding ribbons while tail-beat frequency adapts to maintain biological **Strouhal efficiency** ($St = f A / U \in [0.22, 0.39]$).
5. **Singularity-Free 3D Orientation (`BoidMorphologyManager.ts`)**:
   Exponentially damped forward vectors build an up-stabilized Gram-Schmidt orthonormal frame (`+X` forward, `+Y` dorsal), preventing gimbal flips during steep climbs or 180° turns, while tank wall avoidance steers tangentially rather than snapping backward.

---

## 3. Kuramoto Plankton & Verlet Soft-Body Micro-Fauna (`boids4D.ts`, `microFauna.ts`, `microFaunaRender.ts`)

- **Kuramoto Firefly Oscillators**: Bioluminescent plankton synchronize flash phases $\theta_i$ via $O(N)$ global mean-field coupling against the population's mean phase $\bar{\theta}$ (with order parameter $R$):
  $$\dot{\theta}_i = \omega_i + K R \sin(\bar{\theta} - \theta_i)$$
  Global phase coherence $R = \left|\frac{1}{N}\sum e^{i\theta_j}\right|$ is reported live as `Kuramoto Sync %`. (See also [12. Waves, Fields, and Neural Networks](12-waves-fields-and-neural-networks.md).)
- **Verlet Hydromedusae**: Bell contraction uses coupled spring-damper mesoglea strain physics paired with **12 Verlet-integrated tentacles** per jellyfish subject to quadratic hydrodynamic drag, vortex wake curl, and distance constraints.
- **Benthic & Taxonomic Fauna (`taxonomicOrders.ts`)**: 59 clickable organisms across 8 marine orders (*Nudibranchia*, *Valvatida*, *Ophiurida*, *Cardiida*, *Syngnathiformes*, *Sepiida*, *Comatulida*, *Salpida*) render in 8 instanced GPU draw calls alongside tripod-gait crabs, peristaltic snails, pleopod-darting shrimp, rift tube worms, and burrow-ducking sand garden eels.


## 4. Longitudinal Pigment & Skin-Pattern Acclimation

The inherited species bauplan and individual genetic signature remain stable, but the expressed phenotype is no longer frozen at spawn. `BoidMorphologyManager` preserves baseline pigment, Turing frequency, iridescence and photophore values, then derives bounded acclimation from simulation time, an individual deterministic phase, biome abyssal-glow exposure and stress.

- **Pigment migration**: each organism has a phase-offset low-frequency pigment cycle; biome and fear exposure bias the expressed colour variant without erasing the inherited genotype.
- **Pattern motility**: Turing frequency changes continuously and the shader advances spatial pattern coordinates, so ocelli, reticulations, bars and labyrinthine markings migrate rather than remaining painted in place.
- **Iridescence and photophore acclimation**: thin-film strength and photophore density evolve on separate, slower oscillators, with abyssal exposure bias.
- **Chromatophore physiology**: behavioural flush remains a distinct faster signal for rest, feeding, investigation and startle; it is not conflated with long-term phenotype acclimation.

The GPU path reuses the existing packed `aEidonomy` instance attribute; no additional vertex attribute or draw call is required. The update is bounded and allocation-free in the per-boid loop. The baseline signature is retained so acclimation does not accumulate unbounded numerical drift. Tests: `tests/boid_pigment_evolution.test.ts`.
