# GPU Bingham Lava Solver, HDR Post-Processing & Procedural Rendering

This document explains the GPU-accelerated submarine volcanic lava simulation, real-time volumetric raymarching, HDR bloom sanitization, and camera-coupled optical post-processing pipeline.

---

## 1. GPU Bingham Submarine Lava Simulation (`src/rendering/gpuLavaSimulation.ts`)

### Perceptual flow layer

The molten surface deliberately carries visual motion independently of solver resolution. A time-advected longitudinal current band follows the downslope direction, while a crossing ripple field and warped flow plates provide turbulence. Highlight intensity is modulated by the simulated velocity, so fast channels show stronger moving reflections than stagnant margins.

Cooling is represented at the surface as well as in the thermal state: temperature and velocity determine how open the molten skin remains, while slow, cool plate margins darken towards basalt. This is a rendering approximation, not an additional physical state variable or compute pass. It preserves the GPU solver's existing pass count.


Anchored on the camera-facing front-southeast flank, with a narrow lateral footprint and elongated downslope reach of `VOLCANO_CALDERA_01` (`3.4 × 4.6` world-unit apron at $128 \times 128$ resolution), `GpuLavaSimulation` implements a real-time shallow-water non-Newtonian lava flow and crust solidification model using Three.js `GPUComputationRenderer` (with automatic `HalfFloatType` detection when `EXT_color_buffer_float` is absent and a deterministic CPU fallback for headless tests).

### FP16-Safe Temperature Encoding

To avoid IEEE-754 `FP16` overflow ($\max = 65{,}504$) when evaluating $T^4$ thermal radiation inside `HalfFloatType` textures, all temperatures are stored normalized in $[0, 1]$:

$$T_{\text{norm}} = \operatorname{clamp}\!\left(\frac{T_K - 298.15}{1200.0},\; 0,\; 1\right), \qquad T_K = 298.15 + 1200.0\,T_{\text{norm}}$$

Covering ambient seawater ($298.15\text{ K}$) through basaltic solidus ($973\text{ K}$) up to peak submarine eruption ($1423\text{ K}$).

### 4-Pass Ping-Pong Compute Pipeline

Each simulation substep advances four coupled render targets:

1. **Pass 1 (`eruptionState`)**: Tracks rhythmic volcanic magma chamber pulses and fissure drive coupled to the caldera's active hydrothermal intensity and 4D $w$-emergence.
2. **Pass 2 (`lavaFlux`)**: Computes 4-neighbor shallow-water hydrostatic pressure gradients and slope-driven outflow subject to **temperature-dependent Bingham plastic yield strength**:
   $$\tau_y(T) = 0.004 + 0.085 \left(1 - \operatorname{clamp}\!\left(\frac{T_K - 973}{1423 - 973}, 0, 1\right)\right)^3$$
   $$h_{\text{crit}} = \frac{\tau_y(T)}{\max(0.05, |\nabla H|)}$$
   When molten depth $h_{\text{lava}} < h_{\text{crit}}$, yield strength arrests lateral spreading so margins freeze into self-channeling **lava levees**. Fluxes are strictly clamped by the 2D CFL condition ($0.22 \, h_{\text{lava}}$) to prevent heightfield oscillations or checkerboard blowups.
3. **Pass 3 (`lavaTerrain`)**: Conservatively updates molten thickness $h_{\text{lava}}$ from net divergence, adds magma injection at crater breach/fissure vents, transfers solidified lava into permanent **basalt crust thickness** $h_{\text{crust}}$, and enforces gentle seepage at domain boundaries.
4. **Pass 4 (`lavaTempCrust`)**: Advects temperature smoothly across wet neighbors (weighted by outflow/inflow so dry ambient cells never seed black speckles), applies convective submarine seawater quenching, radiative $T^4$ cooling, and latent heat release during solidification.

### Surface Shading & Bounded Dual-Phase Flowmap

- **Zero-Discontinuity Advection**: Instead of multiplying unbounded `uTime * velocity` (which wraps/folds texture coordinates and creates high-frequency speckles), surface magma veins use a **dual-phase bounded flowmap** ($\phi_0 = \operatorname{fract}(t_{\text{flow}})$, $\phi_1 = \operatorname{fract}(t_{\text{flow}} + 0.5)$) blended by a triangle wave $|2\phi_0 - 1|$.
- **Blackbody Radiation & Crust Folds**: Cooling skins transition smoothly from dark warm-crimson basalt ($>0.03$ radiance floor on wet flows) through incandescent cherry-orange to pale-amber core filaments, without unphysical neon white clipping.

---

## 2. Volumetric Raymarching, HDR Bloom & NaN Safety (`src/rendering/screenSpaceDisplacement.ts`, `aquariumScene.ts`)

Scene rendering targets a `HalfFloatType` color buffer paired with an attached `DepthTexture`:

1. **Tank-Bounded 10-Step Volumetric Raymarch (`applyTankVolumetrics`)**:
   - Intersects each camera ray with the exact glass AABB (`uTankMin`, `uTankMax`) and clips against `tDepth` so the surrounding desk, wooden frame, and lamp stay 100% crisp.
   - Uses interleaved gradient noise jitter to integrate Beer-Lambert phytoplankton canopy shadows, Henyey-Greenstein anisotropic forward scattering (`hgPhase`), warm desk-lamp spotlight cones, bioluminescent plankton wakes, and hydrothermal vent backlights.
2. **NaN-Sanitized Magma Bloom (`UnrealBloomPass`)**:
   - A custom `materialHighPassFilter` clamps and sanitizes any non-finite or out-of-range texel (`texel >= 0.0 && texel <= 32.0`) before luminance extraction, guaranteeing single-pixel driver singularities at grazing/pole triangles can never poison the 5-mip Gaussian blur pyramid into dark screen blocks.
   - Complemented by safe inverse-square-root normal guards in `chronosPerturbNormal` (`surfaceMaps.ts`) and non-zero `pow()` bases across all shaders.
3. **Hue-Preserving C1 HDR Highlight Roll-Off**:
   Above channel luminance $0.82$, highlights compress smoothly via $0.82 + 0.18 \frac{e}{0.18 + e}$ uniformly across RGB ratios, preserving chromatic saturation in bioluminescence, fish scales, and molten magma.

---

## 3. Multi-Frequency Sand Pigmentation (`src/rendering/sandTexture.ts`)

The sand albedo is generated independently from its height/bump field. Its pigment signal combines four spatial bands in repeating substrate UV space:

- **Macro (3 × 2 cycles):** broad, softly warped mineral-bed and sediment-deposit colour regions.
- **Meso (7 × 3 and 2 × 9):** overlapping depositional bands that break up the broad regions without forming a regular checkerboard.
- **Fine (38-cycle gradient noise):** mottled mineral composition with non-periodic local variation inside the repeating tile.
- **Micro (79–83-cycle modulation):** low-amplitude grain-scale colour modulation; it is deliberately subordinate to the larger bands.

The macro and meso signals dominate the pigment blend, but the field is now decomposed into overlapping mineral families rather than a single warm/cool slider: iron-oxide gold/ochre, shell-derived rose, trace glauconitic olive, cool feldspathic taupe, and pale quartz. Each family has a distinct RGB direction, producing actual hue separation as well as value variation. The masks overlap continuously, so transitions remain mottled and geological rather than forming painted patches. Relief contributes only restrained luminance adjustment. This decoupling is intentional: height must not dictate all colour, and the albedo must not counterfeit terrain elevation.

The existing biome tint, scour/deposition response, canopy shadow, caustics, detritus and temporal traces remain subsequent material/shader influences. The texture remains a repeating sRGB colour map. The seabed surface now also uses a dedicated linear-space grain bump map: high-frequency gradient noise, tightly spaced irregular ridges and the existing granule field perturb the lit surface at grain scale (`bumpScale: 0.038`). The normal map remains responsible for broader dune/ripple relief, while the bump map supplies fine grain and inter-grain pits; this separation avoids forcing the large terrain forms to carry all tactile detail. Roughness remains a separate linear data texture.

**Visual acceptance:** at the normal aquarium camera distance, broad colour and hue variation must be unmistakable: warm golden/ochre beds, pinkish shell-rich areas, subdued olive mineral traces, cool taupe/feldspar regions and pale quartz should be discernible as distinct but naturally intermingled sediment populations. Medium bands must be visible without looking like stripes, and fine grain must produce a visibly rough, granular response under grazing light without becoming glitter, harsh stippling or aliased moiré. Verify the bump contribution at normal viewing distance and close-up, and confirm it does not flatten or overpower the broad dune/ripple normal detail. Avoid pastel washout, uniformly beige output, hard colour islands and high-contrast speckle. Inspect frontal, benthic and close-up views; compare 4D slices to ensure pigment remains spatially anchored rather than swimming with the camera.

## 4. Auto Zoom-Focus Tour & Away-Mode Optical Vignette (`src/rendering/tankTourDirector.ts`, `src/App.tsx`)

- **Idle Escalation**: After `10s` without pointer/wheel/key input, UI chrome fades out cleanly; after `18s` (or manually via `Z`), `TankCloseUpTourDirector` begins a smooth close-up tour alternating curated reef vistas with live pelagic macro and hydromedusa tracking shots.
- **Auto Zoom-Focus Vignette (`stepAutoFocusVignette`)**:
  Computes an optical vignette envelope combining camera FOV narrowing ($42^\circ \to 35^\circ$), forward zoom distance ($z: 26.5 \to 12.4$), and each shot's mid-focus curve (`0.72 + 0.28 * sin(π t)`), exponentially ramping in ($\lambda = 0.85\text{ s}^{-1}$) as away mode begins and fading smoothly back to zero ($\lambda = 1.9\text{ s}^{-1}$) the moment the user returns.
- **Procedural Surface Detail (`surfaceMaps.ts`)**: Generates coral skeleton, wood grain, brushed brass, and crustacean/mollusk normal + roughness maps in pure Canvas/TypedArrays alongside derivative screen-space bump perturbation (`dFdx`/`dFdy`).
