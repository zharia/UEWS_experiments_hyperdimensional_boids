# Scientific & Numerical Model Register (Sprint M0.3)

This register audits the equations, constants, normalizations, clamps, boundary conditions, integration methods, conservation properties, and emergent-versus-scripted classifications implemented in **Chronos Aquarium**. All entries reflect direct source inspection rather than aspirational monograph claims. Where implementation diverges from stated scientific or physical intuition, discrepancies are explicitly recorded as inputs for Milestones **M1–M5**.

---

## 1. Coordinate Frames, Scales & Clocks

| Quantity | Symbol / Field | Units / Scale | Bounds & Wrapping | Authoritative Owner(s) |
| :--- | :--- | :--- | :--- | :--- |
| Tank 3D space | $(x, y, z)$ | Tank world meters ($\text{m}$ equiv.) | `BoidSimulation4D`: $x \in [-12, 12], y \in [-6.8, 5.2], z \in [-4.6, 4.6]$<br>`EcologySimulation`: $x \in [-14, 14], y \in [-7, 7], z \in [-6, 6]$<br>`VolumetricEcologyField`: $x \in [-12, 12], y \in [-7, 5.2], z \in [-4.6, 4.6]$ | `BoidSimulation4D`, `EcologySimulation`, `VolumetricEcologyField`, `Landscape4DField` |
| Fourth spatial coordinate | $w$ (`currentTimeW`, `b.w`, `fb.w`, `temporalW`, `time4D`) | Dimensionless cyclic epoch coordinate | Periodic $w \in [0, 100)$, $L_w = 100.0$ (`W_PERIOD`) | `BoidSimulation4D` (`currentTimeW`, `b.w`, `fb.w`), `EcologicalAgent.latentState` (`temporalW`), `LandscapeEvolutionSystem` (projection `time4D`) |
| Simulation clock | `simulationTime`, `simDt`, `elapsedSimulationTime` | Simulation seconds ($\text{s}_{\text{sim}}$) | `simDt = min(0.2, wallDt) * timeScale`, `timeScale` $\in [0, 100]$; `0` when paused | `SimulationClock`, synchronized scene `simDt` (`AquariumSceneManager`), subsystem `simulationTime` |
| Wall clock | `performance.now()`, `Date.now()` | Real-world seconds / ms | External scheduling, GPU upload throttle, audio debounce, and `ObserverModel` presence adapter only | `AquariumSceneManager` RAF + `visibilitychange`, `SimulationClock` wall-anchor fallback, `ObserverModel` |

### Key Architectural Timing Audit & Master Integration Order (`SimulationClock.ts`, `EcologySimulation.ts`, `BoidSimulation4D.ts`)

`SimulationClock.advance(rawDtSeconds)` integrates `simTime += min(0.2, wallDt) * timeScale` (`MAX_WALL_FALLBACK_DT_SECONDS = 0.1` when `rawDtSeconds` is omitted) and maintains six discrete process accumulators using modulo remainder (`%= PERIOD`).

**M1.2 & M1.3 Updates**:
- `SimulationClock`'s constructor clamps `initialScale` to `[0, 100]` consistently with `set timeScale()`, `App.tsx`'s wall-clock `0.3 s` `setInterval` simulation step was removed, and wall-clock leaks in `BoidSimulation4D`, `ProceduralFloraSimulation`, and `MicroFaunaSimulation` were replaced with simulation time and monotonic counters (**M1.2**).
- **Cadence Distortion Resolved (M1.3)**: `SimulationClock.advance()` now exports `channelDts` equal to the exact elapsed interval consumed per channel (`accum - (accum % PERIOD)`) before computing remainder. `EcologySimulation.update()` passes `channelDts.behaviour` ($2\,\text{Hz}$, $0.5\,\text{s}$) and `channelDts.ecology` ($0.1\,\text{Hz}$, $10.0\,\text{s}$) rather than `simDt * 5.0` / `simDt * 10.0`, eliminating the prior ~60× under-integration at $60\,\text{fps}$ and explicit Euler blow-up at high `timeScale`.

#### Authoritative Frame & Sub-Tick Integration Order

Within each animated frame (after `simDt = isSimPaused ? 0 : Math.min(0.05, rawDt)` in `AquariumSceneManager.render()`), subsystems advance in fixed causal order:

1. **Pre-Step Scene & Commands**: Explicit user/scrub/pause/parameter state is already committed via command methods before stepping physics.
2. **Continuous Hydrodynamic Kinematics (`BoidSimulation4D.update(simDt)`)** — runs every tick ($\sim 60\,\text{Hz}$):
   1. Advance `simulationTime`, `waveElapsedTime`, wrapped hyperplane coordinate `currentTimeW`, and firefly bloom/ebb cycle (`fireflyCycle.currentPhase`).
   2. Advance sinking `foodPellets` with exponential horizontal drag ($\exp(-1.2\,\Delta t)$) and obstacle/substrate floor resting.
   3. Fade `disturbance` ($\times 0.92^{60\Delta t}$), active `fluidVortices`, and rebuild 3D spatial hash `fishGrid`.
   4. Integrate macro & meso **boids** (Semi-Implicit Euler: flocking/vortex/internal-wave/curvature-clamped steering + pre-clamp incoming speed + exponential `vw` damping $\exp(-1.212\,\Delta t)$ + speed clamping + 3-pass tank/obstacle/sand-floor projection + `wrapW`).
   5. Integrate **fireflies** (Kuramoto mean-field phase ODE + internal-wave advection + exponential viscous/4D damping $0.92^{60\Delta t}$, $\exp(-2.45\,\Delta t)$ + hard bounds + `wrapW`) and refresh slice visibility alphas.
3. **Bio-Geomorphological Continuum (`VolumetricEcologyField.step(input)`)** — runs every tick ($60\,\text{Hz}$, $\Delta t \le 0.1\,\text{s}$):
   1. Advance vortex impulses and Chrono-Lens preview sources, then update 2D benthic Shields shear stress (`shearStress` EMA) & bed flow.
   2. Inject plant spores, pellet blooms, boid grazing/wake agitation, and hydrothermal vent plumes.
   3. Solve 3D semi-Lagrangian obstacle-deflected advection (Stokes settling on `silt`) + isotropic Laplacian diffusion + Beer-Lambert self-shaded reaction-diffusion (`bloom`, `silt`, `biolum`) and update `clarity`, column optical shadows, and smoothed `erosionHeight` $\in [-0.18, +0.18]$.
4. **Ecological Fauna, Flora, Lava & Geological Projection** — runs on `simDt`: `ProceduralFloraSimulation`, `MicroFaunaSimulation` (substepped Symplectic Euler medusae), `BotanicalPlantLifecycleSimulation`, and `GpuLavaSimulation` (3-pass virtual pipes, $5$ substeps when active).
5. **Multi-Scalar Ecological Engine (`EcologySimulation.update(simDt, algaeCoverage, disturbanceStrength)`)**:
   - **Tick (`60 Hz`)**: `ObserverModel.update()`, `EnvironmentalWorldManager.update(simDt, simTime)`, and per-agent `EcologicalAgent.applySteering()` (Euler velocity + exponential drag $c_{\text{drag}}^{60\,\Delta t}$ + hard tank clamp).
   - **Perception (`10 Hz`, `PERIOD_PERCEPTION = 0.1 s`)**: Habitat suitability ranking, non-omniscient visual/auditory/toroidal-$w$ neighbor & resource perception, acoustic/lateral-line stimulation, and `BehaviourSystem` candidate selection.
   - **Behaviour, Drives & Lifecycle (`2 Hz`, `PERIOD_BEHAVIOUR = 0.5 s`, using `channelDts.behaviour`)**: `updateDrives`, `updateMemory`, `advanceLifecycle` (spawning `DEATH`/`LIFECYCLE_TRANSITION` ledger events and returning detritus), carcass cleanup ($> \text{maxLifespan} + 30\,\text{s}$), and feeding consumption (`FEEDING` events).
   - **Antics (`1 Hz`, `PERIOD_ANTICS = 1.0 s`)**: `AnticScheduler.step()` evaluates rule-scored episodic interactions, triggers reproduction callbacks, and feeds social affinity / localized nutrients back into `fields` and `environment`.
   - **Fields, Resources, Habitats & Demographics (`0.1 Hz`, `PERIOD_ECOLOGY = 10.0 s`, using `channelDts.ecology`)**: Sub-stepped `DiscreteEnvironmentalFieldGrid.update(ecologyDt, simTime)`, `ResourceSystem.update(ecologyDt, simTime, fields)`, `HabitatManager.update(...)`, `PopulationManager.synchronize(...)`, and `EnvironmentalWorldManager.recordAgentActivity(...)`.
   - **Succession (`0.02 Hz`, `PERIOD_SUCCESSION = 50.0 s`)**: `PhaseTransitionEngine` evaluates macro metrics ($15\,\text{s}$ hysteresis dwell) and emits `PHASE_CHANGED` ledger & environment phase transitions.
   - **Event & Acoustic Derivation (every tick with `simDt > 0`)**: `AcousticDerivation.update(...)` synthesizes continuous acoustic pressure/spectral state and discrete `AcousticEvent` impulses from current environment, populations, habitats, active antics, and `EcologicalEventLedger`.

---

## 2. Core Mathematical & Numerical Models

### 2.1 Toroidal 4D Space & Biome Blending

- **Code**: `src/space/Metric4D.ts` (`CANONICAL_W_PERIOD = 100.0`, `CANONICAL_LAMBDA_W = 0.8`, `wrapW`, `signedDeltaW`, `toroidalDistanceW`, `toroidalMidpointW`, `distanceSq4D`, `distance4D`), delegated via `src/biome/BiomeField4D.ts` (`W_PERIOD`, `normalizeW`, `toroidalDistanceW`, `sampleBiomeAt`, `computeWPresence`).
- **Equations**:
  - Half-open toroidal wrap onto $[0, 100)$:
    $$w_{\text{norm}} = ((w \bmod 100) + 100) \bmod 100 \in [0, 100)$$
  - Shortest signed geodesic arc and toroidal distance:
    $$\Delta w_{\text{signed}}(w_{\text{from}}, w_{\text{to}}) \in (-50, 50], \qquad \Delta w(w_1, w_2) = |\Delta w_{\text{signed}}(w_1, w_2)| \in [0, 50]$$
  - Pairwise sector-based cubic Hermite blend across 4 anchors (`sunlit_lagoon` at $0$, `coral_crest` at $25$, `twilight_canyon` at $50$, `abyssal_trench` at $75$):
    $$s = \lfloor w_{\text{norm}} / 25 \rfloor \bmod 4, \quad t = \frac{w_{\text{norm}} - 25 s}{25} \in [0, 1), \quad b = t^2(3 - 2t)$$
    linearly interpolating scalars and RGB vectors between biome $s$ and $(s + 1) \bmod 4$ (`lerp3`).
  - Organism habitat presence (`computeWPresence`):
    $$P(w) = P_{\min} + (1 - P_{\min})\,u^2(3 - 2u), \quad u = \operatorname{clamp}\!\left(1 - \frac{\Delta w(w, w_{\text{pref}})}{\text{bandwidth}}, 0, 1\right)$$
- **Numerical Method**: Exact closed-form evaluation per query (zero-allocation; degenerate non-finite/non-positive period guards documented in `Metric4D.ts`).
- **Units & Boundaries**: $w$ is dimensionless; periodic $S^1$ topology with period $100.0$.
- **Assumptions & Limitations**: Spatial $(x, y, z)$ coordinates do not vary biome weights directly except inside secondary shaders; biomechanical reef, kelp, abyss, and caldera regimes coexist smoothly only via $w$-blending.
- **Tests**: `tests/metric_4d.test.ts`, `tests/biome_field.test.ts`, `tests/novelty_features.test.ts`, `tests/model_register_audit.test.ts`.

---

### 2.2 Mode-1 Internal Waves & Along-Isopycnal Transport

- **Code**: `src/space/fields/InternalWaveField.ts` (`evaluateAt`, `setMode`, `computeWavelength`).
- **Reference Basis**: Garwood, Musgrave & Lucas (2020), *Life in Internal Waves*, *Oceanography* 33(3):38–49.
- **Coordinate Normalization**:
  - Default column bounds $y \in [\text{minY}, \text{maxY}] = [-6.78, 6.78]$, water depth $H = 13.56$ (`waterDepth`). Normalized depth:
    $$\text{depthNorm}(y) = \operatorname{clamp}\!\left(\frac{\text{maxY} - y}{H},\, 0,\, 1\right) \in [0, 1]$$
  - Wave-aligned horizontal coordinate $x_p = x \cos\theta + z \sin\theta$, phase $\varphi = k x_p - \omega t$, where $k = 2\pi / \max(2, \lambda)$ and $\omega = k c$ (`waveSpeed` $c$, default `0.55`, wavelength $\lambda$ default `14.0`).
- **Equations**:
  - Mode-1 vertical eigenfunction (rigid-lid/flat-bed approximation):
    $$\phi(y) = \sin(\pi \cdot \text{depthNorm}), \quad \phi'(y) = \frac{d\phi}{dy} = -\frac{\pi}{H}\cos(\pi \cdot \text{depthNorm})$$
  - Horizontal profile $\eta_{\text{norm}}(\varphi)$ across three analytical waveforms (continuous blend `nonlinearity` $\in [0, 1]$ between `linear` and `weakly_nonlinear`):
    1. `linear` (Eq. 3): $\eta_{\text{lin}} = \frac{1}{2}\cos\varphi$
    2. `weakly_nonlinear` (Eq. 4): $\eta_{\text{wnl}} = -\cos^2(\varphi/2)$
    3. `soliton` (Eq. 5): Let $\varphi_w = \operatorname{wrap}_{(-\pi,\pi]}(\varphi)$ and $s = 0.5\,\sigma\,\varphi_w$ (`solitonSharpness` $\sigma$ default `1.65`); $\eta_{\text{sol}} = -\operatorname{sech}^2(s)$
  - Vertical isopycnal displacement and orbital velocities (Eqs. 1–2):
    $$\eta_{\text{up}} = A\phi(y)\eta_{\text{norm}}, \quad w_{\text{iw}} = -c A \phi(y)\frac{\partial \eta_{\text{norm}}}{\partial x_p}, \quad u_{\text{prop}} = c A \phi'(y)\eta_{\text{norm}}$$
    projected onto $(v_x, v_z) = u_{\text{prop}} (\cos\theta, \sin\theta)$. By substitution $\frac{\partial u_{\text{prop}}}{\partial x_p} + \frac{\partial w_{\text{iw}}}{\partial y} = c A \phi'\frac{\partial \eta_{\text{norm}}}{\partial x_p} - c A \phi'\frac{\partial \eta_{\text{norm}}}{\partial x_p} \equiv 0$.
  - Along-isopycnal temperature, nutrients, and oxygen (Box 2 Eqs. 6–7):
    $$y_{\text{eq}} = \operatorname{clamp}(y - \eta_{\text{up}},\, \text{minY},\, \text{maxY}), \quad d_{\text{eq}} = \operatorname{clamp}\!\left(\frac{\text{maxY} - y_{\text{eq}}}{H},\, 0,\, 1\right)$$
    $$I(y) = e^{-2.1\,\text{depthNorm}}, \quad T = 25.8 - 3.4\, d_{\text{eq}}, \quad N = 0.16 + 0.78\, d_{\text{eq}}^{1.25}, \quad O_2 = 8.2 - 2.8\, d_{\text{eq}}$$
- **Boundary Conditions**: Dirichlet zero normal flow $\phi(y_{\min}) = \phi(y_{\max}) = 0 \implies w_{\text{iw}} = 0$ at surface and bed; horizontal domain open/periodic; soliton branch wraps $\varphi$ smoothly onto $(-\pi, \pi]$, giving an exponentially small ($\sim 4 \operatorname{sech}^2(\pi / 0.52) \approx 5\times 10^{-5}$) seam discontinuity at $\varphi = \pm \pi$.
- **Numerical Method**: Exact closed-form evaluation; $O(1)$ per sample.
- **Limitations**: Non-topographic rigid-bed eigenfunction ignores real variable seabed bathymetry (`Landscape4DField`), so $\mathbf{u}$ does not satisfy $\mathbf{u} \cdot \mathbf{n}_{\text{bed}} = 0$ over steep dunes; `soliton` mode exhibits $C^0$-small tail truncation at $\varphi = \pm \pi$.
- **Tests**: `tests/internal_waves.test.ts`, `tests/model_register_audit.test.ts` (divergence-free continuity & zero-vertical-flux boundary audit).

---

### 2.3 4D Multi-Scalar Boids, Bergmann–Iollo Turning & Burst–Coast Gait

- **Code**: `src/simulation/boids4D.ts` (`BoidSimulation4D`, lines 50–1854).
- **4D Flocking Distance Metric**:
  $$d_4^2(\mathbf{p}_i, \mathbf{p}_j) = (x_i - x_j)^2 + (y_i - y_j)^2 + (z_i - z_j)^2 + \gamma_w\,\Delta w_{\text{toroidal}}(w_i, w_j)^2, \quad \gamma_w = 0.8\text{ (`temporalWeight`)}$$
- **Spatial Partitioning**: Uniform 3D grid (`7 × 4 × 3`, cell size `3.5`) partitions 3D tank bounds (`X ∈ [-12, 12], Y ∈ [-6.8, 5.2], Z ∈ [-4.6, 4.6]`), checking $3\times 3\times 3$ stencils before applying the 4D metric $d_4^2$. **Note**: `w` is NOT indexed in the spatial grid; macro pelagic giants are also checked linearly against fireflies (`macroBoidsCache`).
- **Steering & Hydrodynamic Equations**:
  - **Turning Rate Constraint (Bergmann & Iollo 2010 Eq. 24)**: Lateral acceleration $a_{\perp}$ is computed orthogonal to instantaneous velocity $\hat{\mathbf{v}}$ and clamped so instantaneous turning curvature never exceeds $\theta_{\text{turn}} / \bar{r}$:
    $$\mathbf{a}_{\perp} = \mathbf{a} - (\mathbf{a}\cdot\hat{\mathbf{v}})\hat{\mathbf{v}}, \quad \kappa_{\max} = \frac{\pi / 4}{0.5} \approx 1.571\,\text{m}^{-1}, \quad \|\mathbf{a}_{\perp}\| \le \kappa_{\max} \|\mathbf{v}\|^2$$
    (`thetaBar = Math.PI / 4`, `rBar = 0.5`).
  - **Schmitt-Trigger Burst-and-Coast Gait**: Meso-schooling species oscillate stochastically/hydrodynamically between active tail-beat bursts (`isBursting = true`) and viscous glide decay (`drag`), modulated by upstream vortex drafting (`wakeDraftFactor`, Bergmann Slides 45–49) when trailing behind conspecific wakes.
  - **Time Integration**: Semi-implicit / symplectic Euler position update `x += vx * clampedDt` with frame delta clamped at `clampedDt <= 0.05 s`, timestep-invariant exponential 4D drift damping (`b.vw *= Math.exp(-1.212 * clampedDt)` clamped to `[-25, 25]`; firefly `fb.vw` weighted with `Math.exp(-2.45 * clampedDt)` and 3D drag `Math.pow(0.92, clampedDt * 60)`), food pellet horizontal drag `Math.exp(-1.2 * clampedDt)`, and `wrapW`.
- **Boundary Conditions**: Hard clamping + wall-normal reflection inside tank glass, analytical `getSandBedHeight(x, z)` terrain floor cushion (`+ 0.45 m`), and analytical ellipsoid/portal collision deflection (`obstacles`, `archPortals`).
- **Audited Irregularities & Limitations (Updated after M1.1–M1.3)**:
  1. **Wall-clock coupling (Resolved in M1.2)**: `updateFishBoids()`, `updateFireflies()`, and `addFood()` read `this.simulationTime` and `food.ageSeconds` (`35 s` TTL) instead of `performance.now()`, and fish $w$-integration wraps explicitly onto `[minW, maxW)`.
  2. **Unseeded PRNG leaks (M6 target)**: Food pellet drag, random food scatter, and firefly thermal flutter still call `Math.random()`.
  3. **Canonical 4D Metric Unification (Resolved in M1.1)**: Flocking cohesion unfolds neighbor $w$ in the focal boid's tangent chart (`b.w + signedDeltaW`), macro–meso interactions and firefly wake dispersal check 4D $d_4^2$ (`toroidalDistanceW` + $\lambda_w = 0.8$), `PerceptionSystem` uses `toroidalDistanceW`, and `SandMemoryTraceTracker` uses toroidal scrub deltas across `[0, 100)`.
  4. **Frame-rate dependent damping & extreme-input guards (Resolved in M1.3)**: `b.vw`, `fb.vw`, and `foodPellets` now use continuous exponential decay (`exp(-c * clampedDt)`), non-finite velocities/masses (`<= 0.1`) are sanitized, incoming speeds are pre-clamped (`<= maxSpeed * 4`), accelerations are bounded (`±120`), and firefly speed is clamped to `15.0`.
- **Tests**: `tests/metric_4d.test.ts`, `tests/boid_morphology_locomotion.test.ts`, `tests/boids_obstacles.test.ts`, `tests/novelty_features.test.ts`, `tests/model_register_audit.test.ts`, `tests/integration_invariants.test.ts`.

---

### 2.4 Kuramoto Mean-Field Bioluminescent Synchronization (`boids4D.ts`)

- **Code**: `src/simulation/boids4D.ts` (`updateFireflies`, lines 1855–2102).
- **Equations**:
  - Complex order parameter over $N$ fireflies (`default 72`):
    $$r e^{i\bar{\theta}} = \frac{1}{N}\sum_{j=1}^N e^{i\theta_j}, \quad r = \min\!\big(1, \sqrt{\bar{c}^2 + \bar{s}^2}\big) \in [0, 1]$$
  - Phase ODE with travelling "Milky Sea" wave modulation:
    $$\frac{d\theta_i}{dt} = \omega_i + K r \sin\!\Big(\bar{\theta} + 0.85\sin\big(0.28 x_i + 0.22 z_i - 1.25\, t_{\text{wall}}\big) - \theta_i\Big)$$
  - Photophore flash pulse:
    $$I_{\text{flash}} = \min\!\big(1.45,\; \max(0.06 + I_{\text{lens}},\; (\max(0, \sin\theta_i))^{12} M_{\text{biome}} + I_{\text{lens}})\big)$$
- **Plankton Guild Bifurcation** (Garwood et al. 2020):
  - `'depth_keeping'`: horizontal advection from `iw.vx, iw.vz` ($3.2\times$) plus vertical swimming restoration `ay += (targetDepthY - y) * 2.8 - vy * 0.75`.
  - `'passive'`: advected by both horizontal and vertical internal wave orbital velocity `iw.vy * 3.2`.
- **Integration & Assumptions**: Forward Euler phase update `flashPhase += dPhase * clampedDt` wrapped to $[0, 2\pi)$; $O(N)$ mean-field coupling assumes all-to-all visibility in phase space even across `w` slices! Uses monotonic `this.simulationTime` for spatial wave phase (resolved in M1.2).
- **Tests**: `tests/novelty_features.test.ts`, `tests/internal_waves.test.ts`, `tests/model_register_audit.test.ts`.

---

### 2.5 Soft-Body Medusa Propulsion & Verlet Tentacle Rendering

- **Code**:
  - Authoritative state & hydrodynamics: `src/simulation/microFauna.ts` (`MEDUSA_LOCOMOTION_PROFILES` lines 62–167; `updateMedusa` lines 1880–2218).
  - Rendering-only mesh & tentacle projection: `src/rendering/microFaunaRender.ts` (`animateMedusa`, lines 2304–2530).
- **Equations (`updateMedusa`)**:
  - Species-specific 2nd-order Duffing-like viscoelastic bell constriction $c \in [-0.52, 1.85]$ and mesoglea rim strain $\epsilon \in [-0.5, 0.5]$ driven by target pulse curve $c_{\text{target}}(t)$:
    $$\ddot{c} = k_{\text{spring}}(c_{\text{target}} - c) - 18 c^3 - c_{\text{damp}}\dot{c}$$
    $$\ddot{\epsilon} = -115 \epsilon - 4.8 \dot{\epsilon} - 0.022\,\dddot{c}$$
  - Substepped ($2$ substeps per tick) Symplectic Euler; axial impulse accumulates only during active squeeze ($\dot{c} > 0.02$) and late-diastole stopping-vortex refill ($\dot{c} < -0.05$).
  - Added-mass + quadratic drag using frame-rate-independent exponential decay:
    $$\mathbf{v} \leftarrow \mathbf{v}\,\exp\!\big(-\Delta t\,(c_{\text{base}} + 0.85\|\mathbf{v}\| + 0.35\max(0,-c))\big)$$
  - Boundary Conditions: Soft boundary turn steering inside $x \in [-9.4, 9.4], z \in [-3.2, 3.2], y \in [\text{sandFloor}+1, 4.2]$; hard clamp at tank walls (`[-12, 12]`, `[-4.5, 4.5]`, `<= 5.2`).
- **Rendering Separation**: Distance-constrained Verlet tentacle chains run inside `microFaunaRender.ts` strictly on the presentation layer and do not feed back into medusa velocity or ecology.
- **Limitations**: Random target drifting (`updateMedusa:2040, 2046–2047`) uses unseeded `Math.random()` and triggers `aquariumAudio.playMedusaPulse()` directly from simulation update.
- **Tests**: `tests/jellyfish_softbody.test.ts`, `tests/crab_behavior.test.ts`.

---

### 2.6 Single-Manifold Evo-Devo Morphology & Posture Hysteresis

- **Code**: `src/morphology/MorphologicalGrammar.ts` (`evaluateVertex` & identical GLSL generator `getGLSLGrammarFunction`), `src/morphology/PostureState.ts`, `src/morphology/BoidMorphologyManager.ts`.
- **Equations**:
  - **Gielis Superformula Cross-Section**:
    $$r(\phi) = \operatorname{clamp}\!\left(\Big(\big|\cos\tfrac{m\phi}{4}\big|^{n_2} + \big|\sin\tfrac{m\phi}{4}\big|^{n_3}\Big)^{-1/n_1},\; 0.58,\; 1.42\right)$$
    deforming a single closed fusiform spindle ($x \in [-0.8, 0.8]$) across 4 regimes (`0` Thunniform, `1` Mobuliform, `2` Sub-Carangiform, `3` Amiiform) without topological cuts.
  - **Bergmann–Iollo Body-Caudal-Fin (BCF) Travelling Wave + Momentum-Conserving CoM/Yaw Recoil Cancellation**:
    $$w_{\text{raw}}(s) = (c_1 s + c_2 s^2)\sin\!\left(\psi - \frac{2\pi s}{\lambda_{\text{bcf}}} - \tau_{\text{lag}}(s)\right)$$
    with 4-point anterior-weighted mass quadrature ($s_k = [0.15, 0.40, 0.65, 0.88]$, weights $w_k = [0.32, 0.38, 0.22, 0.08]$, centroid $s_G = 0.409$) subtracting $0.88(\bar{z} + \alpha_{\text{yaw}}(s - s_G))$ so undulation cancels parasitic head yaw, plus orthogonal section rotation and second-order arc-length foreshortening $\frac{1}{2}\int_0^s (\partial z / \partial x)^2 dx'$.
  - **Strouhal-Coupled Multi-Scalar Posture Hysteresis (`PostureManager.updatePostureHysteresis`)**:
    $$P(t + \Delta t) = P(t) + \left(1 - e^{-\Delta t / \tau_P}\right)(P_{\text{target}} - P(t))$$
    with relaxation constants $\tau_{\text{turn}} = 0.16 / \max(0.5,\text{flex}),\, \tau_{\text{comp}} = 0.32,\, \tau_{\text{twist}} = 0.20,\, \tau_{\text{tension}} = 0.30,\, \tau_{\text{chroma}} = 0.48,\, \tau_{\text{eco}} = 1.8\,\text{s}$, and angular phase velocity from $\text{St} = f A / U \in [0.20, 0.42]$ clamped to $[1.2, 15.5]\,\text{rad s}^{-1}$.
- **Equivalence & Limitations**: CPU and GPU vertex deformation formulas are verified equivalent; however, `MorphologicalGrammar` acts as a visual/kinematic projection over `BoidSimulation4D` physics (changing `aspect` or `gielisM` does not recompute drag/mass inside `boids4D.ts` aside from discrete regime constants).
- **Tests**: `tests/morphology.test.ts`, `tests/boid_morphology_locomotion.test.ts`, `tests/taxonomic_orders.test.ts`.

---

### 2.7 Coupled 3D Volumetric Biogeochemistry, Silt & Erosion (`VolumetricEcologyField.ts`)

- **Code**: `src/space/fields/VolumetricEcologyField.ts` (`28 × 14 × 12 = 4,704` voxels over $X \in [-12, 12], Y \in [-7, 5.2], Z \in [-4.6, 4.6]$; cell sizes $\Delta x \approx 0.857, \Delta y \approx 0.871, \Delta z \approx 0.767$).
- **State Channels**: `bloom` $\in [0.01, 0.95]$ (`0` in obstacle cells), `silt` $\in [0, 0.95]$, `biolum` $\in [0, 0.95]$, per-voxel `clarity` $\in [0.1, 1.0]$, and 2D seabed column state `erosionHeight` $\in [-0.18, +0.18]$, `shearStress` $\in [0, 1.5]$, packed into a `28×14×12` `RGBA` `Data3DTexture` and `28×12` `DataTexture` for volumetric Beer-Lambert raymarching (`screenSpaceDisplacement.ts`).
- **Equations**:
  - **Semi-Lagrangian Obstacle-Aware Advection**: Traces backwards $\mathbf{x}_b = \mathbf{x} - \mathbf{v}\Delta t$ (with `silt` receiving Stokes settling velocity $v_{y,\text{silt}} = v_y - 0.34$) and trilinearly interpolates (`bloom`, `biolum`, `silt`). Solid terrain/rock cells (`obstacleMask === 1`) force zero flux/deflect velocity tangentially (`v -= n * (v · n) * 1.1` when `v · n < 0`).
  - **6-Neighbor Laplacian Diffusion**: Explicit 1-step blending with average of all 6 neighbors (`VolumetricEcologyField.ts:789–804`):
    `lap * 0.14 * dt` (`bloom`), `lap * 0.12 * dt` (`silt`, `biolum`) — stable and positivity-preserving for `dt <= 0.05`.
  - **Beer-Lambert Self-Shading Photosynthetic Growth**: Sweeping top-to-bottom ($i_y = n_y - 1 \dots 0$):
    $$I_{\text{local}} = \min\!\big(1.4,\; (I_0 e^{-1.15(1 - y_{\text{norm}})} + I_{\text{lamp}})\exp(-(0.24\, B_{\text{above}} + 0.20\, S_{\text{above}}))\big)$$
    $$\text{nextB} = \operatorname{clamp}\!\Big(B + \big[(0.115 I_{\text{local}} N_{\text{local}} + 0.06\,\text{weather})(1 - B)(0.28 + B) - 0.042 B\big]\Delta t,\; 0.01,\; 0.95\Big)$$
  - **Shields Shear Stress & Silt Resuspension / Erosion**:
    $$\tau_{\text{inst}} = \min\!\Big(1.5,\; 0.68 \|\mathbf{u}_{\text{bed}}\|^2 \big(1 + \min(1.8, 2.2|\nabla H|)\big)\cdot\text{crestExpose} + 0.22\,\text{turb} + \tau_{\text{school}} + 0.55\,\tau_{\text{weather}}\Big)$$
    smoothed via `shearStress = 0.85 * shearStress + 0.15 * tau_inst`. When $\tau > \tau_{\text{crit}} = 0.34$, bottom bed cells (`iy === 0`) resuspend silt (`min(0.35, (tau - 0.34) * 0.22)`) and erode bathymetry (`-(shear - 0.34) * 0.045`), whereas slack water deposits silt (`(0.34 - shear) * 0.025 + bedSilt * 0.032`) alongside restoring force `-0.04 * curH`, clamped to $[-0.18, +0.18]$.
  - **Per-Voxel Water Clarity Metric**:
    $$\text{clarity}[i] = \max\!\big(0.1,\; 1.0 - 0.65\,\text{bloom}[i] - 0.72\,\text{silt}[i]\big)$$
- **Conservation, Guards & Limitations**: Scalar channels are non-conservative (clamped `[0, 0.95]`, external sources from spores, vents, food decay, and open logistic sink). `erosionHeight` includes an ad-hoc `-0.04 * H` spring-back to zero, so total sediment volume (`silt + erosion`) is not strictly conserved. Static terrain current/nutrient/elevation caches refresh only when `|w - lastW| >= 0.04` (`hasCachedStaticField`), decoupling sediment deposition from dynamic `erosionHeight` feedback. **M1.3 Update**: `step(input)` now rejects non-finite or non-positive `dt` (`if (!Number.isFinite(input.dt) || input.dt <= 0) return;`) and sanitizes all scalar/vector inputs (`timeW`, `elapsedTime`, `globalFlow`, `turbidity`, `abyssalGlow`, `circadianNight`, `lightIntensity`, `schoolCenter`, `schoolActivity`) against `NaN`/`Infinity`.
- **Tests**: `tests/volumetric_ecology.test.ts`, `tests/model_register_audit.test.ts`, `tests/integration_invariants.test.ts`.

---

### 2.8 Coarse Cognitive Spatial Fields & Resources (`EnvironmentalField.ts`, `ResourceSystem.ts`)

- **Code**: `src/space/fields/EnvironmentalField.ts` (`14 × 8 × 6 = 672` cells), `src/ecology/resources/ResourceSystem.ts`, `src/ecology/environment/EnvironmentalWorldManager.ts`.
- **Equations**:
  - **Sub-stepped 6-neighbor explicit isotropic diffusion** on interior cells ($x \in [1, r_x-2]$ etc.):
    $$\text{subSteps} = \min\!\big(25,\, \max(1,\, \lceil \Delta t / 2.0 \rceil)\big), \quad \Delta t_{\text{sub}} = \frac{\min(200, \Delta t)}{\text{subSteps}}, \quad \alpha_{\text{diff}} = \min(0.85,\, 0.05\,\Delta t_{\text{sub}})$$
    $$C_{i}^{n+1} = C_i^n + \alpha_{\text{diff}}(\bar{C}_{\text{6-nbr}} - C_i^n)$$
    Because convex weights guarantee $\alpha_{\text{diff}} \in (0, 0.85]$, explicit diffusion satisfies strict positivity and the discrete maximum principle even at $\Delta t = 200\,\text{s}$.
  - `nutrients` apply a stochastic settling sink `*= 0.998` when `Math.random() < 0.05` (`EnvironmentalField.ts:244`).
  - `temperature` and `oxygen` relax exponentially toward `InternalWaveField` values (`alpha = 1 - exp(-max(0.01, simDt) * 0.65)`).
  - `illumination` follows $0.05 + 0.5(1 + \sin(0.05\,t_{\text{sim}}))(0.2 + 0.75\,y_{\text{norm}})$.
  - `EnvironmentalWorldManager` water temperature, flow, turbidity, turbulence, and ecological activity evolve via exponential relaxation (`1 - exp(-safeDt / tau)`).
- **Audited Findings & Limitations (Updated after M1.3)**:
  1. **Scratch-buffer allocation & CFL stability (Resolved in M1.3)**: `DiscreteEnvironmentalFieldGrid` reuses pre-allocated `_nutrientCopy` and `_foodCopy` typed buffers (zero per-step allocations), rejects `NaN`/`Infinity` in `worldToGrid`, `set`, `add`, and `update`, and sub-steps diffusion (`alpha <= 0.85`).
  2. **Sinking floor & `NaN` guards (Resolved in M1.3)**: `ResourceSystem.update()` clamps `res.position.y >= -6.5` (matching `EcologicalAgent` dead-carcass benthic floor clamp `bounds.minY + 0.3 = -6.7`), bounds dissolved nutrient/oxygen/food deltas, and `EnvironmentalWorldManager`, `DriveSystem`, and `EcologicalAgent` guard against `NaN`/`Infinity` and oversized timesteps.
  3. **Non-Conservative Budgets (M3.2 target)**: `DiscreteEnvironmentalFieldGrid` clamps oxygen at `>= 0`, `ResourceSystem.consume()` injects `taken * 0.08` nutrients unconditionally without tracking dissolved nitrogen stoichiometry, and `DiscreteEnvironmentalFieldGrid` vs `VolumetricEcologyField` remain decoupled instances.
  4. **Unseeded RNG (M6 target)**: `Math.random()` remains in `EnvironmentalField.ts:244` and `ResourceSystem.ts:89, 104, 136`.
- **Tests**: `tests/environment.test.ts`, `tests/simulation.test.ts`, `tests/model_register_audit.test.ts`, `tests/integration_invariants.test.ts`.

---

### 2.9 4D Continuous Terrain Manifold & Differential Geometry

- **Code**: `src/landscape/Landscape4DField.ts`, `src/landscape/LandscapeGeometry.ts`, `src/landscape/LandscapeEvolutionSystem.ts`, `src/landscape/LandscapeProjection.ts`.
- **Equations**:
  - Scalar terrain manifold $H(x, z, w)$ (`Landscape4DField.ts:296–325`):
    $$H(x,z,w) = H_0 + \sum_{m=1}^{10} A_m \sin\!\big(k_{x,m} x + k_{z,m} z + \phi_m + \omega_{w,m} w\big) + \sum_{f=1}^{4} H_{\text{peak},f}\max(0, 1 - r_{4,f}^2)^3$$
    where $H_0 = -6.72$, Modes 1–6 have integer cyclic $w$-harmonics of period $100$ (`nw * 2π/100`), Modes 7–10 add seeded continuous perturbations, and localized hyper-ellipsoids use normalized 4D distance $r_{4,f}^2 = (\frac{x-c_x}{R_x})^2 + (\frac{z-c_z}{R_z})^2 + (\frac{\Delta w_{100}}{R_w})^2$ with $C^2$-smooth $(1 - r^2)^3$ cubic falloff.
  - Analytical gradient $\nabla H = (\partial_x H, \partial_z H)$, exact Hessian $\mathbf{H} = \begin{pmatrix}H_{xx} & H_{xz}\\ H_{xz} & H_{zz}\end{pmatrix}$, and exact Laplacian $\Delta H = H_{xx} + H_{zz}$ (`Landscape4DField.ts:330–430`).
  - Surface differential invariants (`LandscapeGeometry.ts:66–130`), letting $g = 1 + H_x^2 + H_z^2$:
    $$H_{\text{mean}} = \frac{(1 + H_z^2)H_{xx} - 2 H_x H_z H_{xz} + (1 + H_x^2)H_{zz}}{2 g^{3/2}}, \quad K_{\text{gauss}} = \frac{H_{xx}H_{zz} - H_{xz}^2}{g^2}$$
    Morphological classification partitions Hessian eigenvalues $\lambda_1, \lambda_2$ around threshold $0.035$ into `basin`, `peak`, `saddle`, `ridge`, `valley`, `flat`.
- **Deformation Modes (`LandscapeEvolutionSystem.ts`)**: Superimposes 6 low-dimensional modes (`breathing`, `ridge_migration`, `basin_expansion`, holomorphic `conformal_wave`, $\tanh$-bounded `quasi_conformal_pulse` clamping Beltrami dilatation $\le 0.45$, and Laplacian `curvature_flow`) onto base $H$.
- **Boundary Conditions & Limitations**: Periodic in $w$ (Modes 1–6 & formations; Modes 7–10 wrap via `(nw)` harmonic step `W_STEP` as well — see lines 155–183); `LandscapeProjection` interpolates keyframes lazily in rendering; `VolumetricEcologyField` static bed cache updates only when `|w - lastW| > 0.05`.
- **Tests**: `tests/task_007_landscape_evolution.test.ts`, `tests/task_007a_landscape_features.test.ts`, `tests/task_007b_projection_conformance.test.ts`, `tests/geological_features.test.ts`.

---

### 2.10 Submarine GPU Shallow-Water Bingham Lava & Thermal Quench Solver

- **Code**: `src/rendering/gpuLavaSimulation.ts` (`LAVA_FLUX_SHADER`, `LAVA_TRANSPORT_SHADER`, `stepCoarseProbe`, lines 1–1489).
- **Physical Constants & FP16-Safe Encoding**:
  - Ambient deep-water $T_{\text{amb}} = 298.15\,\text{K}$ ($25^\circ\text{C}$), basalt crust solidus $T_{\text{solid}} = 973.0\,\text{K}$ ($\approx 700^\circ\text{C}$), eruption $T_{\text{erupt}} = 1423.0\,\text{K}$ ($\approx 1150^\circ\text{C}$), normalized onto $[0, 1]$ via $T_{\text{norm}} = (T - 298.15)/1200$ to avoid FP16 (`HalfFloatType` max $65504$) overflow in $T^4$.
- **Equations (3-Pass GPU Virtual Pipes, $64\times 64$ apron $4.2 \times 4.2\,\text{m}$, $5$ substeps/frame, `clampedDt <= 0.05 s`)**:
  1. **Terrain & Crust Accretion Pass**: When molten lava cools to $T \le 973\,\text{K}$ (or stalls at $h < 0.85 h_{\text{crit}}$ while $T \le 1038\,\text{K}$), molten depth freezes into solid crust (`deltaFreeze = h * clamp(uFreezeRate * uDt, 0, 0.35)`), subtracted equally in Pass 3 and clamped `hCrust <= 0.55` (slow thermal weathering above `0.36`).
  2. **Virtual Pipes Flux Pass**:
     - Bingham yield strength:
       $$\tau_y(T) = 0.004 + 0.085\left(1 - \operatorname{clamp}\!\left(\frac{T - 973}{450}, 0, 1\right)\right)^3$$
     - Critical spreading thickness against bed slope $|\nabla H_{\text{total}}|$:
       $$h_{\text{crit}} = \frac{\tau_y(T)}{\max(0.05, |\nabla H_{\text{total}}|)}$$
     - Effective driving head drops below threshold when $h \le 0.45 h_{\text{crit}}$ (`mobility = smoothstep(0.45 hCrit, 1.45 hCrit, h)`). Pipe outflow across 4 cardinal neighbors is CFL-scaled so $\sum_{\text{dirs}} q_{\text{out}} \le 0.22\, h_{\text{lava}}$.
  3. **Mass Transport & Thermal Quench Pass**:
     - Conservative volume flux update + crater vent injection (`hNew = clamp(hRem + inTotal, 0, 0.72)`), mass-weighted thermal advection (`sum(h_k T_k) / hNew`) plus weak lateral conduction (`mix(T, T_avg_wet, min(0.18, 4.5*uDt))`), and scaled Stefan-Boltzmann quench:
       $$\Delta T = \frac{k_{\text{rad}} \max\!\big(0, (T/1000)^4 - (T_{\text{amb}}/1000)^4\big)\,\Delta t}{\max(0.09, h_{\text{new}})}$$
- **Boundary Conditions & Limitations**:
  1. Border ring `1 texel` around all edges enforces zero outflow; outer apron bed smoothly tapers to $-0.24\,\text{m}$ under sand.
  2. Domain height caps (`0.72` molten, `0.55` crust) and Pass 1 vs Pass 3 independent crust weathering create non-conservative bounds under prolonged maximum eruption (`heatDrive = 1.25`).
  3. **Coarse CPU Probe Asymmetry**: `stepCoarseProbe()` ($16\times 16$) routes flow along only **2 downwind directions** (`kFront` and `kEast` in `gpuLavaSimulation.ts:1309–1328`) rather than 4 isotropic cardinal pipes, making headless CPU diagnostics directional and only an approximation of the 4-pipe GPU solver.
  4. Lives under `src/rendering/` and stops stepping when `volcanoPresence <= 0.04` (`gpuLavaSimulation.ts:1380`), tying geophysical evolution to $w$-biome visibility.
- **Tests**: `tests/gpu_lava.test.ts`, `tests/surface_maps.test.ts`, `tests/model_register_audit.test.ts`.

---

### 2.11 Cognitive Drives, Perception, Antics & Ecological Succession

- **Code**: `src/agents/drives/DriveSystem.ts`, `src/agents/perception/PerceptionSystem.ts`, `src/antics/scheduler/AnticScheduler.ts`, `src/antics/candidates/AnticCandidateGenerator.ts`, `src/phases/transitions/PhaseTransitionEngine.ts`.
- **Audited Behavior**:
  - **`DriveSystem` (`src/agents/drives/DriveSystem.ts:25, 38–44, 75–81`)**: Declares both `accumulationRate` and `decayRate` per drive (`fear: { accumulationRate: 0, decayRate: 0.25 }`), **but `DriveSystem.update(simDt)` only integrates `val += config.accumulationRate * simDt` and ignores `decayRate`**. Drives decrease *only* when explicitly reduced via `satisfy()` (e.g., `'hunger'` on eating), meaning `fear` and fatigue accumulate or remain latched without passive recovery.
  - **`PerceptionSystem` (`src/agents/perception/PerceptionSystem.ts:91–145`)**: Combines turbidity-attenuated cone-of-vision radius `visualRadius / (1 + turbidity / 0.4)` and omnidirectional `auditoryRadius = 3.5`, plus toroidal 4D slice gating `toroidalDistanceW(selfLatent.temporalW, targetLatent.temporalW) * latentSensitivity <= 14.0` (`<= 17.5` $w$-units) and smooth salience attenuation.
  - **`AnticScheduler` (`src/antics/scheduler/AnticScheduler.ts:128–169`)**: Evaluates rule-matched candidates (`AnticCandidateGenerator` enforcing toroidal `temporalW <= 17.5` slice compatibility on paired/grouped agent antics), applies `history.getRepetitionPenalty`, adds uniform jitter `(random - 0.5) * 0.3` ($\pm 15\%$), gates on `finalScore > 0.4`, modulates `isManifest` by observer state (`WATCHING` / `AWAY` / `INTERACTING`), and caps active antics at `3`. Offspring spawned in `EcologySimulation.handleAgentReproduction` inherit geodesic `toroidalMidpointW` across parents.
  - **`PhaseTransitionEngine` (`src/phases/transitions/PhaseTransitionEngine.ts:31–195`)**: Deterministic 9-state FSM (`GENESIS`, `COLONISATION`, `ESTABLISHMENT`, `DIVERSIFICATION`, `EQUILIBRIUM`, `PERTURBATION`, `SUCCESSION`, `COLLAPSE`, `REGENERATION`) with $15\,\text{s}$ hysteresis dwell time, Shannon-Wiener index $H' = -\sum p_i \ln p_i$, fixed scalar thresholds (`disturbance > 0.6`, `biodiversity > 0.8`), and an exogenous `algaeCoverage` parameter defaulting to `20.0` (`totalBiomass = count*1.5 + algaeCoverage*0.2`).
- **Tests**: `tests/metric_4d.test.ts`, `tests/agent.test.ts`, `tests/behaviour.test.ts`, `tests/antics.test.ts`, `tests/phases.test.ts`, `tests/simulation.test.ts`, `tests/model_register_audit.test.ts`.

---

## 3. Scripted Behaviours vs. Emergent Mechanisms Ledger

To keep scientific claims accurate, this table classifies behaviours observed in code:

| Behaviour / Phenomenon | Classification | Underlying Mechanism & Source |
| :--- | :--- | :--- |
| School cohesion, alignment, obstacle avoidance & wake drafting | **Emergent (Dynamical)** | Local 4D neighbor forces + ellipsoid deflection + Bergmann Eq. 24 turning constraint + wake energy relief (`boids4D.ts`) |
| Bioluminescent firefly phase synchronization (`orderR`) | **Emergent (Coupled Oscillator)** | Mean-field Kuramoto coupling $d\theta_i/dt = \omega_i + Kr\sin(\dots)$ (`boids4D.ts:1859–1913`), modulated by a prescribed travelling sine wave |
| Phytoplankton self-shading blooms, benthic silt scour & ripples | **Emergent (Continuum PDE)** | 3D semi-Lagrangian advection + Beer-Lambert vertical integral + Shields shear stress threshold (`VolumetricEcologyField.ts`) |
| Channelized submarine lava levees & crust solidification | **Emergent (Shallow-Water PDE)** | Virtual pipes flux + cubic Bingham yield strength $h_{\text{crit}}$ + $T^4$ quench (`gpuLavaSimulation.ts`) |
| Depth separation of passive vs. depth-keeping plankton | **Emergent from Coupled Kinematics** | Identical Garwood Mode-1 field produces horizontal convergence vs. vertical sweeping (`InternalWaveField.ts` + `boids4D.ts:1986–2000`) |
| Reef / Arch Portal curiosity visits & Cleaning Station orbits | **Scripted Heuristic** | Random roll `Math.random() < 0.0028` selects hardcoded `archPortals` or zones for timed wandering (`boids4D.ts:864–980`) |
| Meso bubble-ring play around airstone | **Scripted Heuristic** | Hardcoded proximity check to `(-8, -2.5)` with `bubblePlayCooldown` timer (`boids4D.ts:1283–1330`) |
| Macro ray/discus figure-8 pelagic gliding & gentle bob | **Scripted Kinematics** | Prescribed `Math.sin(nowSec * ...)` Lissajous target when idle (`boids4D.ts:1566–1575`) |
| Named episodic antics (`COURTSHIP_DISPLAY`, `TERRITORIAL_STANDOFF`, etc.) & spawning | **Rule-Based Scored FSM** | Threshold candidate rules + $\pm 15\%$ jitter + `onReproduction` callback (`AnticCandidateGenerator.ts`, `AnticScheduler.ts`) |
| 9-epoch ecosystem succession (`GENESIS` $\to$ `EQUILIBRIUM`) | **Threshold-Gated FSM** | Hardcoded inequality switches on $H'$, biomass, energy, and disturbance (`PhaseTransitionEngine.ts`) |
| Away-mode camera tour & vignette | **Scripted Director / Projection** | Timed spline framing around landmark zones (`tankTourDirector.ts`, `screenSpaceDisplacement.ts`) |

---

## 4. Source/Sink Accounting & Consolidated Audit Summary

### 4.1 Explicit Source, Sink & Non-Conservation Accounting

Most biological and biogeochemical quantities represent open dissipative aquarium pools rather than closed closed-box invariants:

| Quantity / Pool | Sources (+) | Sinks (−) | Hard Bounds / Normalization | Closed Conservation? |
| :--- | :--- | :--- | :--- | :--- |
| **Volumetric `bloom`** (`VolumetricEcologyField`) | Plant spores, decaying `foodPellets`, hydrothermal vents, Chrono-Lens beam, Beer-Lambert logistic photo-growth | Meso-boid grazing (`-0.08 * dt * alpha`), linear decay (`-0.042 * advBloom * dt`), obstacle mask zeroing | `[0.01, 0.95]` (`0` inside obstacles) | **No** (open external sources & bounding clamp) |
| **Volumetric `silt`** (`VolumetricEcologyField`) | Shields shear resuspension (`tau > 0.34`), high-speed/low-altitude fish wake, black/white smoker plumes | Stokes settling (`vy - 0.34`) + bed/column linear deposition decay (`0.22` / `0.14`) | `[0, 0.95]` | **No** (not tied mass-for-mass to `erosionHeight`) |
| **Volumetric `biolum`** (`VolumetricEcologyField`) | Painted vortices, Chrono-Lens, plant spores, white smokers, fast/biolum boid wakes, abyssal + Milky Sea source | Linear dark relaxation (`-0.18 * advBiolum * dt`) | `[0, 0.95]` | **No** (pure excitation/decay tracer) |
| **Benthic `erosionHeight`** (`VolumetricEcologyField`) | Slack-water deposition (`(0.34 - shear)*0.025 + bedSilt*0.032`) | High-shear crest scour (`-(shear - 0.34)*0.045`), artificial equilibrium restoring spring (`-0.04 * H`), 2D Laplacian smoothing | `[-0.18, +0.18]` m | **No** (explicit restoring spring breaks sand mass conservation) |
| **Grid `nutrients` & `food`** (`DiscreteEnvironmentalFieldGrid`, `ResourceSystem`) | Dropped `food_pellet` dissolution, expired pellet/detritus decomposition (`+0.15` / `+0.35`), excretion on consume (`taken * 0.08`), feeding antics (`+0.12`) | Boundary Dirichlet/zero-flux interior stencil, benthic stochastic settling (`* 0.998`), bacterial dissolved `foodDecay` | Non-negative (`>= 0`) | **No** (coupled metabolic intake vs excretion is decoupled from organism mass stoichiometry; **M3.2 target**) |
| **Grid `oxygen`** (`DiscreteEnvironmentalFieldGrid`) | Biofilm / vegetation photosynthesis (`+0.02 * light * dt`), relaxation toward `InternalWaveField` (`exp(-0.65 * dt)`) | Organic decomposition (`-0.05` clamped at `>= 0`) | Non-negative (`>= 0`) | **No** (background `InternalWaveField` acts as infinite thermal/aeration bath) |
| **Organism Energy & Biomass** (`EcologicalAgent`, `PopulationManager`) | Food/detritus consumption (`consumeFood`) & offspring spawn (`energy = 80`) | Velocity-dependent metabolic burn (`metabolicRate + 0.04 * speed`), senescence (`1.25x`), reproduction cost, carcass decomposition (`biomass * 1.5` detritus) | `energy, health ∈ [0, 100]` | **No** (energy dissipates metabolically; carcass detritus ratio `1.5x` is phenomenological) |
| **Submarine Lava** (`GpuLavaSimulation`) | Active caldera vent inflow when `ventDrive > 0` | Pass 1 thermal crust accretion (`deltaFreeze`), domain outflow tapering | `hLava <= 0.72`, `hCrust <= 0.55` | **Bounded** up to height caps & thermal crust weathering |

### 4.2 Consolidated Audit Status (After M1.3)

1. **Unused `DriveSystem.decayRate`**: `DriveSystem.update()` intentionally omits `decayRate` until **M3** (input guards added in M1.3).
2. **Non-Toroidal $w$ & 3D Wake Metric (Resolved in M1.1)**: `PerceptionSystem.canPerceive` and firefly wake dispersal use `toroidalDistanceW` and canonical 4D distance (`src/space/Metric4D.ts`).
3. **Triple Clock & $w$ Separation (Resolved in M1.2)**: Cyclic $w$, monotonic `simulationTime`, and wall-clock `ObserverModel` / RAF pacing are strictly separated with pause, scrub/reverse, background-tab throttling, and bounded `catchUpIdleTime`.
4. **Wall-Clock Leaks (Resolved in M1.2) vs. Unseeded PRNG Leaks (M6 target)**: Wall-clock leaks in simulation loops removed; remaining `Math.random()` calls in ecology/fauna modules remain targeted for **M6**.
5. **Sub-Tick Ecology Cadence Distortion (Resolved in M1.3)**: `SimulationClock.advance()` exports exact `channelDts`; `EcologySimulation` now integrates downsampled $2\,\text{Hz}$ and $0.1\,\text{Hz}$ channels over `channelDts.behaviour` and `channelDts.ecology` rather than `simDt * 5.0` / `simDt * 10.0`.
6. **Frame-Rate Dependent Damping & Extreme-Step Diffusion Blow-Up (Resolved in M1.3)**: `BoidSimulation4D` (`b.vw`, `fb.vw`, `foodPellets`), `EcologicalAgent` swimming/sinking drag, and `EnvironmentalWorldManager` thermal relaxation use exponential time decay; `DiscreteEnvironmentalFieldGrid` uses sub-stepped diffusion (`alpha <= 0.85`) with zero per-step scratch allocations; `NaN`/`Infinity` guards protect field, drive, steering, and resource updates.
7. **Projection & Slice Inspection Isolation (Resolved in M2.1)**: `src/space/Projection4D.ts` separates visual slice evaluation (`current_slice`, `adjacent_slices`, `multi_slice_comparison`, `diagnostic_w`; `quadratic`, `gaussian`, `hard_band`) from authoritative simulation via `physicalSliceAlpha`, and provides pair/neighborhood mismatch diagnostics (`diagnoseBoidPairProximity`, `scanProjectionMismatches`).
8. **Remaining Structural Limitations**:
   - *Dual Agent/Boid Representation*: Visual/flocking `BoidSimulation4D` bodies and cognitive `EcologySimulation` agents remain separate pools until **M3**.
   - *First-Order Kinematic Integration*: Boids and `EcologicalAgent` use Symplectic/Semi-Implicit Euler with bounded dt (`<= 0.05 s` / `<= 0.25 s`) rather than higher-order RK4, so sharp steering trajectories remain first-order accurate in `dt`.
   - *Non-Conservative Stoichiometry & Exogenous `algaeCoverage`*: Deferred to **M3.2**.
   - *Lava CPU Coarse Probe Asymmetry*: `stepCoarseProbe` routes flow along 2 downwind pipes (`+X`, `+Z`) whereas GPU virtual pipes use all 4 cardinal neighbors. Target for **M5.2 / M5.3**.

---

## 5. Linked Executable Tests

- `tests/projection_slice_inspection.test.ts` — Executable **M2.1** verification covering all 4 projection modes & 3 slice selection rules across $S^1$ wrap boundaries, `visual_overlap_non_interacting` vs `separated_but_interacting` (faded slice-edge & `0/100` seam cases) and $\lambda_w$ sensitivity, bit-identical physics invariance under projection & Chrono-Lens toggling, shader uniform/attribute wiring, and UI command boundary enforcement.
- `tests/integration_invariants.test.ts` — Executable **M1.3** verification covering `SimulationClock.channelDts` exact elapsed cadence across `0.01s`/`0.1s` and `10x` timeScale, `EcologySimulation` 60 Hz vs 10 Hz age invariance, exponential velocity/pellet damping invariance, extreme velocity/mass/`NaN`/`dt` boundedness across `BoidSimulation4D`, `DiscreteEnvironmentalFieldGrid`, `VolumetricEcologyField`, `EnvironmentalWorldManager`, `DriveSystem`, `EcologicalAgent`, and `ResourceSystem`, 650+ dense clustered agent stress stability, deterministic seeded runs, and explicit source/sink signs.
- `tests/model_register_audit.test.ts` — Executable M0.3 numerical audit covering Mode-1 divergence-free continuity ($\partial_x v_{\text{horiz}} + \partial_y w_{\text{iw}} \approx 0$) and boundary vertical-flux vanishing, `BoidSimulation4D` finite/bounded stability & toroidal $w$ invariants under extreme steps, `VolumetricEcologyField` positivity/clamping under extreme shear, `GPULavaSimulation` Kelvin encoding & Bingham monotonicity & zero-vent mass behavior, and explicit regression baseline assertions.
- Subsystem suites: `tests/clock_separation.test.ts`, `tests/metric_4d.test.ts`, `tests/biome_field.test.ts`, `tests/internal_waves.test.ts`, `tests/boid_morphology_locomotion.test.ts`, `tests/boids_obstacles.test.ts`, `tests/volumetric_ecology.test.ts`, `tests/gpu_lava.test.ts`, `tests/jellyfish_softbody.test.ts`, `tests/morphology.test.ts`, `tests/task_007_landscape_evolution.test.ts`, `tests/task_007b_projection_conformance.test.ts`, `tests/simulation.test.ts`, `tests/agent.test.ts`, `tests/antics.test.ts`, `tests/phases.test.ts`, `tests/environment.test.ts`.
