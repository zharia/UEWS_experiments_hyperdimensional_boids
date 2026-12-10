# M0.2 — Baseline Performance Profile & Workload Fixtures

**Status**: Recorded on `2026-12-09` for Milestone `M0.2` (`docs/DEVELOPMENT_ROADMAP.md`).  
**Reproducible command**: `npm run benchmark` (`node --expose-gc --import tsx scripts/benchmark-baseline.ts`)  
**Fixture definitions**: [`src/benchmarks/workloadFixtures.ts`](../../src/benchmarks/workloadFixtures.ts)  
**Harness implementation**: [`src/benchmarks/baselineHarness.ts`](../../src/benchmarks/baselineHarness.ts)

---

## 1. Non-Contaminating Instrumentation Contract

Prior to M0.2, `PerformanceBenchmarkEngine` (`src/utils/performanceBenchmark.ts`) initialized with `enabled = true`, causing every production animation frame in `AquariumSceneManager.render()` to record 13 `performance.now()` timestamps, update ring buffers, and check hitch heuristics even while the Benchmark HUD (`B` key) was closed.

M0.2 enforces zero production contamination in two ways:

1. **Opt-in live HUD telemetry (`PerformanceBenchmarkEngine`)**:
   - `enabled` defaults to `false` and `isActive()` returns `this.enabled || this.listeners.size > 0`.
   - When the Benchmark HUD (`BenchmarkPanel.tsx`) is closed and no programmatic subscriber is attached, `beginFrame()`, `markStage()`, and `endFrame()` exit immediately on `!this.isActive()` with zero timestamp calls or allocations.
   - Transitioning from inactive to active resets frame delta timestamps so the first sampled frame after pressing `B` does not include idle wall time.
   - `getSnapshot()` reuses a pre-allocated `Float32Array` scratch buffer (`sortedScratch`) and includes `p50FrameMs` alongside `p95FrameMs` and `p99FrameMs`.
2. **Isolated headless workload harness (`src/benchmarks/baselineHarness.ts`)**:
   - Instantiates fresh simulation subsystems outside the React / `requestAnimationFrame` loop.
   - Fixes `boidSim.fireflyCycle.enabled = false` after initialization so entity counts remain strictly invariant throughout the measured window.
   - Measures neighbor-query cost (`measureNeighborQueryCost`) in an isolated post-run pass rather than inserting `performance.now()` branches inside `BoidSimulation4D.updateFishBoids()`.

---

## 2. Deterministic Workload Fixtures

All three fixtures run with fixed timestep `dt = 1 / 60` s (`16.6667` ms target budget) and deterministic PRNG seed `5005`:

| Tier | Seed | Fish (`macro + meso`) | Fireflies | MicroFauna (`C/S/Sh/M`) | Ecology Agents | Warmup Ticks | Measured Ticks | Simulated Duration | Purpose |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---|
| `small` | `5005` | `41` (`1 + 40`) | `60` | `8` (`2/2/2/2`) | `10` | `60` (`1.0 s`) | `300` (`5.0 s`) | `5.0 s` | Fast smoke & low-density neighbor floor |
| `nominal` | `5005` | `193` (`3 + 190`) | `240` | `16` (`4/4/4/4`) | `20` | `120` (`2.0 s`) | `600` (`10.0 s`) | `10.0 s` | Matches launch defaults (`App.tsx` + balanced preset) |
| `stress` | `5005` | `508` (`8 + 500`) | `500` | `30` (`8/6/8/8`) | `60` | `120` (`2.0 s`) | `600` (`10.0 s`) | `10.0 s` | Upper boid slider limits + elevated benthic/agent load |

Shared field and mesh dimensions across all fixtures:
- `VolumetricEcologyField`: `28 × 14 × 12` voxels (`4,704` voxels) stepped at `30 Hz` (every 2nd 60 Hz tick).
- `LandscapeProjection`: `28.36 × 12.36` seabed grid with `64 × 32` segments (`2,145` vertices).

---

## 3. Baseline Environment Metadata

Measured headless capture (`npm run benchmark`):

- **Timestamp**: `2026-12-09T12:10:55.123Z`
- **Runtime**: `Node.js v22.23.5 (V8 12.4.254.21-node.57)`
- **Platform / Arch**: `linux/x64`
- **Device Class**: Headless Node CPU container
- **CPU Model**: `unknown` (containerized virtual CPU), **Logical Cores**: `2`, **RAM**: `4 GB`
- **Execution Mode**: `tsx/TypeScript ESM (--expose-gc)`
- **Renderer Coverage**: CPU simulation steps + Three.js CPU matrix/quaternion/attribute packing + `LandscapeProjection` sand-mesh vertex/normal updates. WebGL2 GPU shaders, post-processing bloom, procedural 2D glass flora canvas draws, and browser compositor overhead require a live browser WebGL2 context (Section 6).

---

## 4. Measured Baseline Results (Headless CPU Simulation & Projection Prep)

### 4.1 Total Step Time Percentiles & 60 Hz Budget Utilization

| Fixture | Total Fish | Fireflies | Mean Step (ms) | P50 (ms) | P95 (ms) | P99 (ms) | Max (ms) | 60 Hz CPU Budget % | Synthetic CPU FPS Ceiling |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| `small` | `41` | `60` | `6.202` | `5.419` | `14.808` | `30.317` | `46.278` | `37.2%` | `161` |
| `nominal` | `193` | `240` | `8.934` | `8.760` | `16.007` | `40.685` | `67.329` | `53.6%` | `112` |
| `stress` | `508` | `500` | `23.502` | `21.891` | `34.664` | `72.214` | `110.708` | `141.0%` | `43` |

### 4.2 Per-Subsystem Breakdown (`mean / P95` ms per tick)

| Fixture | `BoidSimulation4D` | Morphology & Matrix/Attr Packing | `VolumetricEcologyField` (Amortized / Step Tick) | `LandscapeProjection` (`setRenderTime4D` + `projectOntoMesh`) | `MicroFaunaSimulation` | `EcologySimulation` |
|---|---:|---:|---:|---:|---:|---:|
| `small` | `1.040 / 2.354` | `0.346 / 0.575` | `3.402 / 6.803` | `1.055 / 3.609` | `0.148 / 0.273` | `0.211 / 0.844` |
| `nominal` | `4.000 / 8.896` | `0.612 / 1.087` | `2.779 / 5.557` | `1.037 / 3.436` | `0.282 / 0.405` | `0.224 / 0.798` |
| `stress` | `17.207 / 24.628` | `1.593 / 2.472` | `2.710 / 5.419` | `1.042 / 3.395` | `0.517 / 0.939` | `0.434 / 1.967` |

### 4.3 Neighbor-Query Cost (`7 × 4 × 3` Spatial Partition vs. All-Pairs Brute Force)

| Fixture | Boids (`N`) | Grid Build (ms) | Spatial Lookup (ms) | Spatial Total (ms) | Brute-Force $O(N^2)$ (ms) | Speedup | Candidates Tested / Boid | Matched Neighbors / Boid |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| `small` | `41` | `0.0333` | `0.3338` | `0.3672` | `0.3327` | `0.91x` | `23.6` (`57.6%` of `N`) | `1.6` |
| `nominal` | `193` | `0.0564` | `2.2768` | `2.3331` | `2.8853` | `1.24x` | `98.3` (`50.9%` of `N`) | `6.3` |
| `stress` | `508` | `0.0821` | `12.3696` | `12.4517` | `18.5809` | `1.49x` | `256.8` (`50.5%` of `N`) | `13.6` |

### 4.4 Memory Growth & GC Telemetry (`--expose-gc` + `PerformanceObserver`)

| Fixture | Source | Pre-Run Forced GC | Start Heap (MB) | End Heap (MB) | Peak Heap (MB) | Delta (MB) | Est. Alloc / Tick (KB) | Observed GC Events | GC Pause (ms) | End RSS (MB) |
|---|---|---|---:|---:|---:|---:|---:|---:|---:|---:|
| `small` | `node_process` | `yes` | `21.59` | `36.27` | `41.10` | `14.68` | `50.12` | `0` | `0.00` | `171.36` |
| `nominal` | `node_process` | `yes` | `23.01` | `50.91` | `50.91` | `27.90` | `47.62` | `0` | `0.00` | `176.77` |
| `stress` | `node_process` | `yes` | `24.68` | `53.55` | `53.55` | `28.87` | `49.27` | `0` | `0.00` | `195.57` |

---

## 5. Diagnostic Findings (Baseline Evidence Only — No Premature Optimizations Applied)

1. **Coarse `7 × 4 × 3` spatial grid yields minimal pruning (`1.24x–1.49x` over $O(N^2)$)**:
   - Because `cellSize = 4.5` across `[-14..14] × [-7..7] × [-6..6]` produces `colsZ = 3`, a `3 × 3 × 3` neighbor stencil always scans **100% of tank depth (`Z`)** and **75% of tank height (`Y`)**, testing **~50.5%–57.6% of all boids** per individual before distance/4D filtering.
   - At `stress` (`508` fish), spatial lookup alone consumes **`12.37 ms/tick`** (`72%` of `BoidSimulation4D` step time), pushing total CPU step time to **`23.50 ms` mean (`141%` of a 60 Hz frame budget)** before any WebGL rendering begins.
2. **Periodic multi-millisecond spikes (`P95`/`P99`) correlate with two fixed-cadence CPU tasks**:
   - `VolumetricEcologyField.step()` costs `~5.4–6.8 ms` on active `30 Hz` ticks (`nominal` mean `8.93 ms` jumps to `16.01 ms` at P95).
   - `LandscapeProjection.projectOntoMesh()` triggers keyframe rebuilds + `computeVertexNormals()` (`~3.4–3.6 ms` at P95 vs `~1.04 ms` mean).
3. **Baseline nursery heap allocation rate (`~47–50 KB/tick`)**:
   - Nearly identical across `small`, `nominal`, and `stress` (`14.68 MB / 300 ticks`, `27.90 MB / 600 ticks`, `28.87 MB / 600 ticks`), pointing to fixed-size per-tick allocations rather than per-boid scaling (candidate sources to investigate in M1/M5 include `LandscapeEvolutionSystem.resolveSurfaceAt` object returns and `EcologySimulation` `.filter().map()` chains).

---

## 6. Browser WebGL2 Render Capture Procedure

Headless Node cannot execute Three.js WebGL2 shaders, GPU lava ping-pong passes, procedural glass micro-flora canvas draws, or post-processing bloom. To collect matching full-pipeline browser telemetry:

1. Start the production preview or dev server (`npm run preview` or `npm run dev`).
2. Open the simulation in Chrome/Chromium (launch with `--enable-precise-memory-info` if inspecting JS heap metrics via `performance.memory`).
3. Let the aquarium settle, then press **`B`** to open the **Simulation Performance & Hitch Diagnostics** panel (profiling remains disabled until the panel is opened).
4. Record at least 10 seconds of steady frames (`120`-frame ring buffer) and click **Export Report** to copy the Markdown diagnostic report, which includes browser `userAgent`, `hardwareConcurrency`, `deviceMemory`, `P50/P95/P99`, stage averages (`webglRender`, `screenSpaceDisplacement`, `floraSim`, etc.), draw calls, triangles, and hitch events.


---

## 7. Follow-up Optimization: Radius-Correct Fine Spatial Grid

**Implementation status**: implemented in `src/simulation/boids4D.ts` and mirrored in the isolated benchmark harness.

The production grid now uses **2.25-unit cells** (previously 4.5 units). Query stencils are derived from each species/regime's actual interaction radius using:

`cellRange = ceil(queryRadius / cellSize)`

This is important for correctness: shrinking cells while retaining a fixed 3×3×3 stencil would silently omit valid neighbours. The new radius-derived stencil preserves the broad-phase completeness guarantee for the existing axis-aligned 3D distance prefilter; the final 4D toroidal-`w` metric remains authoritative.

The historical measurements in Sections 4–5 describe the pre-optimization baseline and must not be interpreted as post-change results. Run `npm run benchmark` to generate the new candidate counts and timing. No performance gain is claimed until that run is captured on a comparable runtime.

### Remaining measured opportunities

- `VolumetricEcologyField.step()`: profile its active 30 Hz step before changing the numerical method or grid resolution. Any lower-rate or sparse update must preserve diffusion stability, positivity, and elapsed-time invariance.
- `LandscapeProjection`: keyframe normals are already interpolated with keyframe positions. Investigate the reported P95 spikes with stage-level attribution before removing or throttling normal updates; stale normals would create visibly incorrect lighting.
- Allocation pressure: replace hot-path temporary collections only where allocation profiles identify them, not by speculative broad rewrites.

## Seeded stochastic update integrity (2026-12-10)

The boid simulation now routes its stochastic operations through its owned `SeededRandom` instance: firefly spawning, food-pellet identifiers and initial drift, pellet perturbation, firefly Brownian flutter, and temporal-velocity perturbation. Food IDs are monotonic within a simulation instance rather than derived from random text. This removes direct `Math.random()` calls from `src/simulation/boids4D.ts` and makes these stochastic paths reproducible when initialized and advanced with the same seed and call sequence.

Regression coverage: `tests/boid_seed_determinism.test.ts`. This does not yet establish whole-application determinism: other simulation subsystems, wall-clock inputs, and PRNG state persistence remain separate audit items. No runtime test or benchmark result is claimed in this documentation change.

## Ecological perception broad phase (2026-12-10)

The 10Hz agent-perception stage previously evaluated every living agent against every other living agent. It now uses a rebuild-per-perception-tick 3D spatial hash at populations of 24 or more. The cell query is conservative: it uses each observer's maximum visual/auditory radius, then delegates all authoritative sensory decisions to the existing perception function. Smaller populations retain the direct scan. The new unit test checks candidate completeness across negative coordinates, cell boundaries and varied radii. Resource perception uses the same index when there are at least 32 resources. Resource IDs are monotonic and the stochastic dissolution decision now uses the ecology-owned seeded PRNG. No timing claim is made until the benchmark harness measures index construction and query cost at representative population sizes.


## Habitat occupancy snapshot reuse (2026-12-10)

The cognitive ecology perception pass now computes the habitat occupancy map once and shares that immutable-for-this-pass snapshot across all living observers. Previously, `HabitatManager.getOccupancy()` rescanned the full agent population and rebuilt the same map inside each observer's habitat-suitability evaluation. The change removes that repeated population scan and map allocation; habitat membership and suitability scoring semantics are unchanged during the pass.

Regression coverage: `tests/simulation.test.ts` asserts one occupancy computation for a perception pass. This is a structural cost reduction, not a measured millisecond claim. The current launch population is only 20 cognitive agents, so the absolute gain at defaults is likely modest; it scales with observer count and should be measured in the stress fixture.


## Volumetric internal-wave sampling fast path (2026-12-10)

The volumetric transport kernel evaluates the internal-wave field once at each of its 4,704 voxel centres and once at each of its 336 benthic columns per solver step. Those call sites consume only velocity, isopycnal-equilibrium depth, and along-isopycnal nutrient concentration. The general-purpose `InternalWaveField.evaluateAt()` also calculates stationary irradiance, two temperature samples, temperature anomaly, and oxygen; these diagnostics were unused by the transport kernel.

A new opt-in `includeThermodynamics = false` path skips those unused profile evaluations while preserving the exact wave kinematics, equilibrium depth, and nutrient value. The default remains the complete sample, so existing callers retain their prior behaviour. The volumetric solver uses the lean path at both call sites.

Regression coverage compares full and lean results over linear, weakly nonlinear, and soliton modes at multiple 3D coordinates/times. This is an operation-count reduction in a hot loop, not yet a measured speedup. The existing `npm run benchmark` reports the total volumetric-field step and should be rerun on the same host to quantify the effect.


## Volumetric solver loop-invariant hoisting (2026-12-10)

The 3D advection/reaction loop now computes grid inverse spans, interpolation bounds, Z stride, and weather source strengths once per solver step rather than once per voxel. The benthic column loop similarly reads the weather shear input once per step. These values are invariant during a call to `step()`; moving their evaluation does not change the stencil, interpolation, boundary handling, or numerical update order. This is a source-level reduction in repeated arithmetic/property reads; no timing gain is claimed until the baseline harness is rerun. The volumetric voxel loop also hoists the airstone's horizontal distance/updraft and the school-wake horizontal offsets/squared terms out of the vertical loop. The school-distance addition order is preserved to avoid changing floating-point threshold behaviour. The per-voxel vertical separation and all force application remain unchanged; no timing gain is claimed.


## Internal-wave horizontal-column reuse (2026-12-10)

The volumetric 3D transport loop samples a regular grid: the benthic bed sample and every voxel in an `(x,z)` column share the same horizontal wave phase and wave-shape terms at a given solver time. Previously `InternalWaveField.evaluateAt()` recomputed the phase and the mode-specific trigonometric/hyperbolic shape for each sample. It now exposes `prepareHorizontal()`; the benthic pass prepares one record per column, then both the bed sample and subsequent voxel pass reuse it. The 336 records are preallocated. The prepared record and output sample are preallocated, so the new path introduces no per-column heap allocation.

The default `evaluateAt()` API remains compatible and computes its own horizontal sample when none is supplied. Regression coverage compares prepared and ordinary samples across all three wave modes and five depths. The change reduces repeated horizontal shape evaluations from one per unmasked voxel to one per horizontal column (336 preparations per solver step); vertical eigenfunction and nutrient calculations remain per voxel. No measured timing gain is claimed pending a same-host benchmark.


## Vertical Mode-1 profile reuse (2026-12-10)

The volumetric solver samples the same 14 voxel-centre depths on every horizontal column. The Mode-1 vertical eigenfunction `phi(y)` and its derivative depend only on depth, so the solver now prepares both values once per vertical level per step and reuses them for every horizontal column. The benthic bed sample at `y = -6.35` has its own preallocated prepared value. No interpolation or approximation is introduced: the same sine/cosine expressions are evaluated at the original coordinates, merely moved out of the repeated column loops.

Regression coverage compares ordinary and prepared vertical sampling across all three internal-wave modes and seven depths. This removes repeated vertical sine/cosine evaluations from the 4,704-voxel and 336-column sampling paths. Runtime impact remains unmeasured pending a controlled benchmark.
