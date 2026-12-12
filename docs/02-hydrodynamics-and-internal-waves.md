---
title: "Mode-1 Internal Waves, Volumetric Biogeochemistry & Underwater Weather"
abstract: "This monograph describes ocean stratification, Mode-1 internal-wave transport, particle and plankton guilds, three-dimensional reaction-diffusion biogeochemistry, and underwater weather regimes."
domain: hydrodynamics
tags: ["internal waves", "stratification", "biogeochemistry", "underwater weather"]
authors: []
authorshipStatus: unknown
implementationStatus: not-assessed
evidenceClass: not-assessed
lastReviewed: null
relatedEntries: []
references: []
---

# Mode-1 Internal Waves, Volumetric Biogeochemistry & Underwater Weather

This document covers the physical fluid-ecology engines driving ocean stratification, internal wave transport, particle/plankton guild segregation, 3D reaction-diffusion biogeochemistry, and underwater weather regimes.

---

## 1. Mode-1 Internal Wave Physics (`src/space/fields/InternalWaveField.ts`)

Grounded in Garwood, Musgrave & Lucas (2020), *"Life in Internal Waves"* (*Oceanography* 33(3):38–49), `InternalWaveField` models baroclinic **Mode-1 internal waves** propagating across the water column $[y_{\min}, y_{\max}]$ ($H = y_{\max} - y_{\min}$) along an arbitrary azimuth $\theta_p$ ($\hat{\mathbf{p}} = (\cos\theta_p, \sin\theta_p)$) with phase $\Theta = k x_p - \omega t$, wavenumber $k = 2\pi / \lambda$, and phase speed $c = \omega / k$.

### Vertical Mode-1 Eigenfunction & Continuity

The vertical structure follows the fundamental Mode-1 eigenfunction vanishing at the free surface and seafloor:

$$\phi(y) = \sin\left(\frac{\pi d}{H}\right), \qquad d = y_{\max} - y, \qquad \frac{\partial \phi}{\partial y} = -\frac{\pi}{H}\cos\left(\frac{\pi d}{H}\right)$$

Given isopycnal vertical displacement $\eta(x_p, y, t) = A\,\phi(y)\,h(\Theta)$, exact **2D divergence-free velocity components** ($\nabla \cdot \mathbf{u} = 0$) follow directly from Box 1 Eqs. 1–2:

$$w_{\text{iw}} = -c\,\frac{\partial \eta}{\partial x_p} = -c\,A\,\phi(y)\,h'(\Theta), \qquad u_{\text{iw}} = c\,\frac{\partial \eta}{\partial y} = c\,A\,\frac{\partial \phi}{\partial y}\,h(\Theta)$$

Notice that horizontal flow $u_{\text{iw}}$ reverses sign across mid-depth ($d = H/2$), generating realistic Mode-1 vertical shear.

### Three Wave Shape Regimes (Box 1 Eqs. 3–5)

| Mode | Horizontal Shape $h(\Theta)$ | Physical Behavior |
| :--- | :--- | :--- |
| `linear` | $\frac{1}{2}\cos(\Theta)$ | Sinusoidal internal swell symmetric between crests and troughs |
| `weakly_nonlinear` | Blended to $-\cos^2(\Theta / 2)$ | Broad crests and sharper **waves of depression** centered at $\Theta = 0$ |
| `soliton` | $-\operatorname{sech}^2\!\left(\frac{\sigma_{\text{sol}}}{2}\,\Theta_{\text{wrapped}}\right)$ | Nonlinear solitary depression packets propagating with localized downwelling fronts |

### Stationary Irradiance vs. Along-Isopycnal Scalar Transport (Box 2 Eqs. 6–7)

A key ecological distinction from Garwood et al. (2020):

- **Light does not move with the wave**: Normalized solar irradiance $Q_I(y) = \exp(-2.1\,d/H)$ stays fixed in Eulerian depth $y$.
- **Temperature, Nutrients & Oxygen ride the isopycnal**: Evaluated at the parcel's unperturbed equilibrium depth $y_{\text{eq}} = \operatorname{clamp}(y - \eta, y_{\min}, y_{\max})$:
  - $T(x, y, z, t) = \bar{T}(y_{\text{eq}})$ (downward depression $\eta < 0$ draws warmer surface water down, producing a positive temperature anomaly).
  - $N(x, y, z, t) = \bar{N}(y_{\text{eq}})$ (upward elevation lifts deep nutrient-rich water into the euphotic zone).
  - $\text{O}_2(x, y, z, t) = \overline{\text{O}_2}(y_{\text{eq}})$.

### Ewing Surface Slicks & Plankton Guild Bifurcation

- **Ewing (1950) Surface Slicks**: Surface horizontal convergence $-\partial u_{\text{iw}}/\partial x_p$ concentrates buoyant films and dampens capillary ripples above internal-wave troughs. `waterSurfaceShader.ts` reads `sampleSurfaceSlickFactor(x, z, t)` to render alternating glassy slick bands and rough wind-rippled zones on the tank meniscus.
- **Plankton Guild Bifurcation (`src/simulation/boids4D.ts`)**: Firefly ostracods are partitioned into two behavioral guilds:
  1. `passive` drifters: Advected by both $(u_{\text{iw}}, w_{\text{iw}})$, oscillating vertically across light and temperature gradients.
  2. `depth_keeping` swimmers: Oppose $w_{\text{iw}}$ via active vertical swimming toward `targetDepthY` while drifting horizontally with $u_{\text{iw}}$, accumulating over convergent wave troughs (`troughConcentration`) where foraging fish preferentially intercept them.

---

## 2. 3D Volumetric Ecology Field (`src/space/fields/VolumetricEcologyField.ts`)

`VolumetricEcologyField` solves coupled biogeochemical PDEs on a fixed **$28 \times 14 \times 12$ voxel grid** (`4,704` voxels) tightly bounded to the glass interior (`[-14.1, 14.1] × [-6.78, 6.78] × [-6.1, 6.1]`) using pre-allocated `Float32Array` buffers:

1. **Obstacle-Aware Fluid Advection**: Semi-Lagrangian backtracing skips solid rock/brain-coral voxels and blends global background flow, painted fluid vortices, hydrothermal updrafts, and divergence-free Mode-1 internal wave velocities.
2. **Phytoplankton Bloom Reaction-Diffusion**: Growth follows $\text{light} \times \text{nutrients}$ kinetics with self-shading (Beer-Lambert overhead canopy integration stored in a $28 \times 12$ `columnTexture2D`) and herbivore/fish grazing depletion.
3. **Shields-Parameter Benthic Silt Erosion & Stokes Settling**: Near-bed current speed plus weather shear boost computes bottom shear stress; above the critical Shields threshold, golden silt erodes from dune crests into suspension and settles slowly via Stokes drag.
4. **Bioluminescent Plankton Wakes**: High local fluid shear (from swimming fish, vortices, or `Bioluminescent Current` weather) excites bioluminescent emission in the blue channel of the uploaded `THREE.Data3DTexture` (`volumeTexture3D`).

---

## 3. Six-Regime Underwater Weather Engine (`src/ecology/environment/UnderwaterWeatherSystem.ts`)

Six weather regimes cycle organically (or lock via user control):

| Regime | Surface & Meniscus | Water Column & Flow | Benthic & Ecology Coupling |
| :--- | :--- | :--- | :--- |
| `clear_calm` | Gentle ripples | Baseline laminar circulation | Clear visibility, crisp caustics |
| `tidal_surge` | Long rhythmic swell | Strong horizontal surge; switches internal waves to `weakly_nonlinear` | Heavy kelp & anemone sway |
| `surface_squall` | Raindrop ring impulses, cloud flicker, distant thunder audio | Wind-driven upper turbulence | Reduced downwelling irradiance |
| `marine_snowfall` | Calm overcast | Dense sinking organic floc particles | Elevated benthic detritus flux |
| `benthic_silt_squall` | Moderate chop | High bottom shear boost | Dune-crest sand saltation plumes |
| `biolum_current` | Twilight shimmer | Switches internal waves to `soliton` mode | Peak phytoplankton/bioluminescence wake glow |

Weather particles render in a single GPU draw call via `SuspendedParticleSystem` (`src/rendering/suspendedParticles.ts`).
