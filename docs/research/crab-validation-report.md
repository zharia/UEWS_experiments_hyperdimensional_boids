# CRAB-W Validation, Sensitivity & Release Report

**System classification:** Literature-informed, contact-proxy-capable **kinematic** crab locomotion approximation (NOT a force-resolved neuromechanical simulation).  
**Reference taxon:** *Carcinus maenas* (Brachyura).  
**Excluded placeholder:** `hermit_crab` (Anomura, 3 pairs, `brachyuranValidationApplicable: false`).  
**Machine-readable artifacts:**
- `reference/baselines/crab-locomotion-baseline.json` (CRAB-0.3: 11 scenarios, 1,230 frames, seed `41027`, bit-for-bit reproducible)
- `reference/baselines/crab-validation-report.json` (CRAB-2.2/5.1/5.2: solver benchmark, calibration audit, sensitivity sweeps, bit-for-bit reproducible)

## 1. Empirical Comparison Status (CRAB-5.1)
| Dataset | Status | Reason / Alignment Note |
|---|---|---|
| Vidal-Gadea et al. (2008) Fig. 1B (`L4` leading trace) | `excluded_pending_digitisation` | JSON retains `status="pending"` with `samples=[]` until pixel scale-bar calibration and two-pass digitisation; zero fabricated curves. |
| Schreiner (2004) load & role metrics | `excluded_pending_digitisation` | Full-text thesis tables not yet extracted; only abstract-level qualitative directionality used. |

## 2. Paired Solver Benchmark Summary (CRAB-2.2)
32 trials across 4 target offsets and both mirrored sides (`[-1, +1]`):

| Candidate | Mean Residual | Worst Residual | Max Segment Drift | Constraint Violations |
|---|---:|---:|---:|---:|
| `dls_7dof_full` | `0.017169` | `0.026325` | `1.39e-16` | `0` |
| `dls_6dof_bm_held` | `0.017104` | `0.026230` | `1.11e-16` | `0` |
| `ccd_4dof_distal` | `0.062053` | `0.104436` | `8.33e-17` | `0` |
| `fabrik_4dof_distal` | `0.068085` | `0.103554` | `5.55e-17` | `0` |

## 3. Parameter Sensitivity Classification (CRAB-5.2)
Evaluated deterministically in `src/articulation/CrabValidationReport.ts` and tested in `tests/crab_sensitivity_falsification.test.ts`:
- `CRAB_LEG_LENGTH_SCALE` (`[0.85..1.00]` → scaled reach) — classified from measured range.
- `BM_lower_endpoint_split_rad` (`[-0.25..-0.05]` → interval midpoint) — endpoint split uncertainty directly shifts midpoint.
- `strideScale` (`[0.90..1.12]` → clamped duty factor `[0.40, 0.44]`) — robust/bounded.
- `strideLength` (`[0.28..0.42]` → phase distance coefficient) — sensitive parameter governing cadence.
- `lossOrSlipDelayGain` (`[0.005..0.06]` → peak feedback offset under lost stance) — bounded below `0.08` cycles.
- `obstaclePenetrationThreshold` (`[0.02..0.09]` → obstacle contact flag) — discrete state sensitivity.

## 4. Behavioral & Telemetry Review Matrix (CRAB-5.3)
| Failure Mode | Numeric / Automated Coverage | Status |
|---|---|---|
| Segment length drift / stretch | `CrabJointFrameAudit`, `crab-locomotion-baseline.json` (`0 <= 1e-4`) | **PASS** |
| Joint/socket frame orthogonality & mirroring | `tests/crab_proportions_and_frames.test.ts` (`< 1e-6`) | **PASS** |
| Inter-leg foothold collisions / crossings | `resolveInterLegFootClearance`, `crab_locomotion_spec.test.ts` | **PASS** |
| Temporal flicks / branch flips | `overallMaxBoneDeltaRad = 0.3 <= 0.30` across 1,230 frames | **PASS** |
| Stance-anchor foot skating | `maxStanceAnchorDrift = 0 <= 1e-6` across walking scenarios | **PASS** |
| Synchronized same-side legs | 4-slot within-group dispersion (`crab_locomotion_spec.test.ts`) | **PASS** |
| Proximal knee slope at frame 0 | `tests/crab_locomotion_spec.test.ts:397` (`0.3832` vs `< 0.1906`) | **BLOCKED (Stop Rule)** |
| Full-cycle inward workspace residual | `tests/crab_locomotion_spec.test.ts:957` (`0.3769` vs `< 0.08`) | **BLOCKED (Stop Rule)** |
| Visual screenshot inspection | Headless browser screenshot capture timed out in CI | **PARTIAL (capture limitation)** |

## 5. Honest Outstanding Blockers
1. **Two Stop-Rule kinematic assertions** remain unchanged and unrelaxed (`tests/crab_locomotion_spec.test.ts:397` and `:957`) pending design adjudication between the `< 0.25` proximal slope requirement, `TC polar <= 0.34`, and inward stride-shifted target placement.
2. **External primary literature digitisation** (`vidal-gadea-2008-fig1b-carcinus-l4-leading.json` raster calibration and Schreiner 2004 full-text numerical tables) requires access to the source PDFs/figures and independent second-pass tracing.
3. **Visual screenshot capture & GitHub Actions remote run** cannot be executed inside this local no-git workspace (`repositoryRevision: 'working-tree-no-git'`).
