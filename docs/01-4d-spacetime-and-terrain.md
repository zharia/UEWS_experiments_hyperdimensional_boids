# 4D Spacetime Continuum, Biomes & Differential Terrain Projection

This document details how Chronos Aquarium treats time ($w$) as a periodic fourth spatial dimension, interpolates ecological biomes smoothly across $w$, evaluates analytical 4D topography and curvature tensors, and projects dynamic terrain to Three.js at 60 FPS with zero per-frame allocations.

---

## 1. Toroidal 4D Space ($w \in [0, 100)$)

Every mobile organism, habitat, benthic formation, and terrain harmonic mode lives in $(x, y, z, w)$ space where:

- $x \in [-14.1, +14.1]$ (tank width)
- $y \in [-6.78, +6.78]$ (water depth)
- $z \in [-6.1, +6.1]$ (front-to-back depth)
- $w \in [0, 100)$ (circular temporal continuum with period $W = 100$)

The observation glass acts as a moving 3D hyperplane $\Sigma_t^3$ intersecting the 4D ocean at $w = \text{currentTimeW}$. Toroidal wrapping guarantees $C^\infty$ periodicity across the $w = 100 \leftrightarrow 0$ boundary:

$$\Delta w_{\text{torus}}(w_1, w_2) = \left((w_1 - w_2 + 50) \bmod 100\right) - 50$$

### 4D Distance Metric & Temporal Echoes (`src/simulation/boids4D.ts`)

Flocking, predation, and feeding use a weighted 4D Euclidean metric:

$$d_{4D}^2 = \Delta x^2 + \Delta y^2 + \Delta z^2 + \gamma_w \, \Delta w_{\text{torus}}^2$$

Organism opacity (`temporalAlpha`) decays smoothly via a Gaussian window centered on `currentTimeW`. When **Temporal Echoes** are toggled on (`showTemporalEchoes = true`), organisms outside the present $w$-slice remain visible as low-alpha iridescent ghosts. When the **4D Chrono-Lens** (`D`) is active, a spatial cylinder around $(x_{\text{lens}}, y_{\text{lens}})$ applies a local temporal shift $w_{\text{local}} = (w + \Delta w_{\text{offset}}) \bmod 100$, materializing organisms and geological landmarks from past or future slices inside the lens aperture.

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
