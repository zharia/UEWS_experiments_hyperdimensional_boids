# Crab Locomotion Algorithm Decision Records (CRAB-W)

**Status:** Active (CRAB-2.2 / CRAB-6.2)  
**Upstream IK provenance:** `https://github.com/upf-gti/IK-threejs`, pinned commit `7898f4a82c86adf5968d62b807b55e8884c6a29d`; local patches recorded in `vendor/ikthree/NOTICE.md`.  
**Reproducible benchmark artifact:** `reference/baselines/crab-validation-report.json` (`npx tsx scripts/generate-crab-validation-report.ts --check`).

> **Scope note:** No cited biological paper prescribes CCD, FABRIK, or box-constrained DLS/QP. Every algorithm below is an engineering tool evaluated against geometric constraints, continuity, and measured empirical boundaries.

## ADR-01 — Production Solver: Seven-Frame `CrabDlsIKSolver` (Iterative PGS Box-QP)
- **Problem:** Place the terminal dactyl tip while honoring joint limits across `TC/CB/BM/MC/CP/PD`, preserving segment lengths, and maintaining frame-to-frame continuity without branch flips.
- **Selected method:** `CrabDlsIKSolver` (`src/articulation/CrabDlsIKSolver.ts`) using `solveBoxConstrainedQuadraticIterative` (`src/articulation/BoundedJacobianQP.ts`) and geodesic tangent-plane `(u, v)` coordinates for `TC`.
- **Rejected/baseline alternatives:** 4-DOF distal `CCDIKSolver` (mean `0.0621`, worst `0.1044`) and 4-DOF distal `FABRIKSolver` (mean `0.0681`, worst `0.1036`).
- **Paired benchmark evidence (32 trials, rigid segments `< 1.4e-16` drift, 0 constraint violations):**
  - `dls_7dof_full`: mean `0.017169`, worst `0.026325`.
  - `dls_6dof_bm_held`: mean `0.017104`, worst `0.026230`.
  - `ccd_4dof_distal`: mean `0.062053`, worst `0.104436`.
  - `fabrik_4dof_distal`: mean `0.068085`, worst `0.103554`.
- **Biological divergence:** Solver participation is NOT muscle actuation. `BM` remains `muscleActuation.status: 'unresolved'` and `gaitRole.role: 'posture_orientation_hypothesis'`.
- **Status:** Adopted as production engineering solver; Gate D full-cycle acceptance remains blocked on the two Stop-Rule assertions (`tests/crab_locomotion_spec.test.ts:397`, `:957`).

## ADR-02 — BM Posture-Coordinate Ablation (`dls_6dof_bm_held`)
- **Problem:** Vidal-Gadea et al. (2008) measure BM anatomical ROM (`26 ± 6°`) and resting stance (Fig. 8), but omit BM from the representative dynamic L4 trace (Fig. 1B); Dewell & Belanger (2008) list 5 walking-output joints without BM.
- **Result:** On the 8 paired local target offsets in `CrabSolverBenchmark.ts`, holding BM fixed achieved mean `0.017104` / worst `0.026230`, matching the 7-DOF active-BM solve (`0.017169` / `0.026325`).
- **Decision:** Retain BM anatomically and retain the 7-DOF engineering solver for now; keep BM actuation explicitly labelled `unresolved` until time-resolved BM kinematic or EMG evidence is obtained.

## ADR-03 — Constrained CCD Baseline & FABRIK Comparison
- **Decision:** Retain vendored `CCDIKSolver` and `FABRIKSolver` behind `IKSolverFactory.ts` strictly as regression/benchmark baselines. Do not replace `CrabDlsIKSolver` with FABRIK (worse residuals on identical distal chains).

## ADR-04 — Joint-Limit Projection & Branch Continuity
- **Decision:** Express hinges in `[0, 2π)` wrapped coordinates with side-aware horizontal neutrals (`0.5π` on `+1`, `1.5π` on `-1`), nonsingular `TC` tangent disk `hypot(u, v) <= 0.34`, and Euclidean temporal cap `min(0.30, 18 * dt)` on frames `>= 1`. Never alter anatomical ROM to hide workspace deficits.

## ADR-05 — Foot Trajectory Generation & Distance-Coupled Timing
- **Decision:** Use distance-coupled phase progression `2π(1 - swingFraction) / strideLength` (`src/simulation/crabGait.ts`) with cautious monotonic swing easing (`getCautiousSwingProgress`) and terrain-aware nine-sample lift clearance (`computeObstacleAwareSwingClearance`). Speed-dependent duty-factor curves remain `project_heuristic` pending empirical extraction.

## ADR-06 — Alternating Tetrapod Support Groups & Leading/Trailing Asymmetry
- **Decision:** Maintain alternating tetrapod groups (`L2/L4/R3/R5` vs `L3/L5/R2/R4`) with deterministic FNV-avalanched within-group phase dispersion (`±0.11` cycles, `project_heuristic`). Derive leading/trailing roles strictly from body-relative lateral velocity (`resolveCrabLegLocomotorRole`), blending continuously through `neutral` during turns/reversals. Magnitude modifiers (`±4%` stride, `±6%` lift, `±10%` timing variability) are explicitly heuristic pending Schreiner (2004) numerical tables.

## ADR-07 — World-Space Contact Metrics & Proprioceptive Load Proxy
- **Decision:** Measure contact, penetration, slip, and anchor error directly on solved `footTipGroup` world positions (`src/articulation/CrabContactMetrics.ts`). Model mechanoreceptor-like state transitions (`unloaded_swing`, `touchdown`, `loaded_stance`, `slipping`, `obstacle_contact`, `contact_lost`) via `CrabSensoryProxyModel` (`src/articulation/CrabSensoryModel.ts`). Strictly scope the walking-to-swimming loss-of-contact gate to brachyuran posterior-most legs (`pairIndex === 3`) per Bévengut et al. (1986). All thresholds are `project_heuristic`.

## ADR-08 — Bounded Inter-Leg Phase Feedback
- **Decision:** `CrabInterLegPhaseFeedbackController` (`src/simulation/crabPhaseFeedback.ts`) applies damped, bounded (`±0.08` cycles, `±0.015` cycles/step) phase adjustments with exponential recovery (`2.5/s`) back to the baseline alternating tetrapod schedule. Prevents permanent phase lock, deadlock, phase reversal, and target teleport.

## ADR-09 — Terrain Contact & Support Identity Invariance
- **Decision:** Retain exact `THREE.Mesh` identity from `TerrainContactIndex` BVH ray hits. Reach projection may not swap one rock/sand mesh for another; swing-commitment same-support search checks at most 16 deterministic points (2 radii × 8 azimuths) on the exact hit mesh.

## ADR-10 — Taxonomic Boundary (Brachyura vs. Anomura)
- **Decision:** Scope all biological claims and Table 3 / Fig. 1B references strictly to *Carcinus maenas* (Brachyura). `hermit_crab` (Anomura) remains an explicitly unvalidated 3-pair placeholder (`brachyuranValidationApplicable: false`) excluded from brachyuran validation claims.
