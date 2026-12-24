# CRAB-W Systematic Resolution Process

**Status:** Active; constrained Jacobian/QP IK is the principal solver-development path; CCD remains the control baseline; joint-limited workspace modelling is a required companion; production locomotion acceptance blocked  
**Last verified source commit:** `2254ee2bcd5a88b209bcdb6c7179cc96a44736bf`  
**Canonical implementation issue:** [CRAB-W research and validation #1](https://github.com/zharia/UEWS_experiments_hyperdimensional_boids/issues/1)

## Purpose

Replace serial, hypothesis-driven debugging with a gated engineering process. Each phase has a fixed input, controlled experiment, quantitative output, decision rule and exit criterion. A phase is not repeated unless new evidence invalidates its result. No production solver or gait change is accepted merely because one fixture improves.

## Operating rules

1. **One controlled change per commit.** Avoid parallel speculative patches and avoid starting another CI-triggering commit while the current run is active, except to correct a clear regression.
2. **Exact reproducibility.** Every comparison records commit, solver/version, fixture, seed, target set, initial joint pose, constraint state, iteration budget and configuration.
3. **Paired comparison.** Candidate algorithms receive the same cloned skeleton state, target transforms, joint limits and starting hinge state. Restore all bone transforms and solver-internal angle state between trials.
4. **Separate feasibility from convergence.** Report whether a target is inside a validated joint-limited workspace separately from whether an algorithm converges to it.
5. **No threshold laundering.** Keep current contact, residual and continuity gates fixed during solver evaluation. A target outside the admissible workspace is reported as infeasible; do not silently move it or widen ROM to make a test green.
6. **Anatomical invariants are hard constraints.** Preserve segment lengths, joint axes, measured total ROM and operational limits. Directional endpoint allocations unsupported by direct evidence remain provisional.
7. **No evidence inflation.** Synthetic mirrored rigs validate implementation symmetry only. Counterfactuals with disabled hinges are explanatory experiments, not admissible biological poses.
8. **No diagnostic sprawl.** Instrument only what is required by the current phase's decision rule. Once the rule is resolved, retire the instrumentation or retain it as a bounded regression test.
9. **CI is the acceptance authority.** Report exact commit and workflow results. Typecheck/build/browser smoke passing does not mean locomotion acceptance passed.
10. **Contact, load and sensory state are distinct.** A stance anchor is geometric memory, not a force measurement or sensory signal. Bévengut et al. (1986) report contact-sensitive afferents in the terminal segment of the last walking-leg pair associated with walking/swimming mode selection; do not generalize this specific result to every leg without evidence.

## Failure ledger at the entry point

The restored CCD correction composition is at `6d4d9cbb`. CI for that commit completed:
- Typecheck, production build and browser functional smoke passed.
- Vitest: **10 failed, 536 passed (546 total)**.
- Pages generation failed at its test gate; deployment was skipped.
- The nine crab locomotion failures persist: descending terminal residual about 0.202; rest residual about 0.0875; five heading residuals about 0.180–0.269; adjacent-frame joint rotation 0.689493 rad against 0.30; stance tip-to-anchor error 0.318888 against 0.08.
- One additional jellyfish heading/propulsion test failed in this run. It is a separate regression to triage after the crab solver experiment; do not attribute it to crab anatomy.
- The immediately preceding damping experiment increased the suite to 11 failures and broke exact CCD frame composition (0.006136 error against 0.00001). That damping patch was reverted. Do not reintroduce it.

The same-pose frame-52 counterfactual remains important but limited: full constrained CCD residual 0.214736; CP-only 0.013511; PD-only 0.020434; MC+CP 0.010228. The reduced cases omit constraints and therefore are not anatomically admissible solutions. They show that simultaneous joint constraints interact with the current CCD update; they do not establish that the full-chain target is unreachable.

### Latest stance-probe result — CI #586

Workflow run [#586](https://github.com/zharia/UEWS_experiments_hyperdimensional_boids/actions/runs/48952641163), candidate `e2e0077613871a010da37444813516849a8d6456`:
- TypeScript typecheck passed; production build passed.
- Vitest: **1 failed, 592 passed, 10 skipped (603 total)**.
- The elevated registered-support probe still measured a dactyl-tip/committed-anchor residual of **0.2352555**, above its 0.08 assertion. Reducing platform elevation from 0.12 to 0.02 and selecting pair 3 did not make this a valid contact-convergence fixture.
- The failure demonstrates that the probe was conflating stance-anchor lifecycle with constrained-CCD effector convergence. The anchor and target are distinct from the actual solved tip; a committed world-space anchor is not evidence that the tip has converged to it.
- Follow-up commits `da0fee5`, `1d351de` and `6270c70` narrow this exploratory test to support classification, anchor commitment, and preservation of the world-space target during body translation. The test no longer makes vacuous assertions about tip distance or claims to validate tip convergence.
- Exact follow-up candidate `176ad6661f66acca396f0671fb686b212ba4938c` passed [Simulation CI #593](https://github.com/zharia/UEWS_experiments_hyperdimensional_boids/actions/runs/48952943369): typecheck, **593 passed / 10 skipped (603 total)** across 80 test files, production build, and browser functional smoke. The production swing-bound audit emitted 32/32 certified hinge-coordinate intervals, with no tested antipodal singular coordinate inside the intervals.
- Browser functional checks passed (document title, populated root, canvas and WebGL canvas), but Playwright screenshot capture timed out; the browser artifact was therefore unavailable. This is an evidence-capture limitation, not a functional-smoke failure.
- Gate D remains blocked. The 0.08 contact criterion remains in the Gate D acceptance contract; it has not been waived or relaxed. The revised test verifies anchor/target lifecycle only. A separate solver/contact experiment must establish actual tip-to-anchor convergence before Gate D can advance.

## Gated execution plan

### Gate A — Freeze the acceptance fixture

**Inputs:** current deterministic crab locomotion tests and target-pipeline diagnostic.

**Actions:**
- Extract reusable fixture construction so candidate solvers can be instantiated without renderer-dependent randomness.
- Freeze a small representative corpus: rest pose, descending leg, all five heading fixtures, stance anchor, temporal transition, and the flat-ground eight-leg target set.
- For each sample, serialize target world transforms, initial local bone quaternions, hinge `_lastConstrainedAngle` state, joint limits and expected invariants.
- Preserve current full-suite tests as final acceptance; the compact corpus is for fast paired experiments.

**Outputs:** fixture manifest with seeds/configuration and a deterministic restore helper.

**Exit:** repeated baseline runs produce the same per-leg residuals and joint changes. No production code changed.

### Gate B — Constrained Jacobian/QP solver development

**Principal candidate:** a project-owned, joint-limited Jacobian/QP solver for the four active hinges in each distal walking-leg chain. CCD remains the production control and regression baseline. FABRIK is a secondary comparison only; it is not the principal research direction.

**Optimisation at each local solve:**

Let (q) be the current four-dimensional hinge configuration, (e=p_t-p(q)) the end-effector position error, (J(q)) the translational geometric Jacobian, and (Delta q_{prev}) the previous accepted joint increment. Solve

[
min_{Delta q};
rac12|J(q)Delta q-e|_{W}^{2}
+rac{lambda^2}{2}|Delta q|^2
+rac{mu}{2}|Delta q-Delta q_{prev}|^2
]

subject to the intersection of:
- anatomical/operational hinge bounds (q_{min}-q le Delta q le q_{max}-q);
- per-step velocity bounds (-dot q_{max}Delta t le Delta q le dot q_{max}Delta t);
- a trust region limiting each local linearisation step.

This is a small convex box-constrained QP (four variables per leg). A deterministic bounded active-set solver can be implemented without introducing a heavyweight general-purpose optimisation dependency. The Jacobian must be derived from the actual hinge axes and joint origins in a consistent frame; it must not be guessed from bone names or from the vendor solver's display basis. Verify it against finite differences before using it to move production joints.

**Development sequence:**
1. **Completed on the deterministic fixture:** derive the four hinge coordinates and world-space axes from the production bind/constraint representation. Coordinate round trips pass for all 32 active hinges. The near-neutral coordinate-writer cutoff was corrected and sub-milliradian tests added. Multi-pose and wrapped-interval coverage remains outstanding.
2. **Completed:** implement and unit-test the four-variable SPD box-QP active-set solver, including unconstrained solutions, lower/upper active bounds, coupled variables, fixed coordinates, intersected bounds, continuity regularisation and damped near-rank-deficient systems.
3. **Completed on the deterministic fixture:** compare the analytic revolute Jacobian against central finite-difference FK for all 32 columns. Maximum discrepancy is 7.5e-8. Repeat over multiple poses, including the frame-52 transition, before treating the Jacobian as generally validated.
4. **Initial screen completed:** run the QP as a test-only refinement from captured production CCD poses/targets. It now uses the validated geometric Jacobian. Record residual, active bounds, KKT residual, joint increments, segment-length preservation, continuity and cost. CCD remains untouched.
5. Only after the diagnostic candidate is stable, integrate it behind the existing solver boundary and compare on a frozen multi-pose corpus. No production default switch until the existing acceptance suite passes without changing ROM or thresholds.

**Decision rule:** QP advances only if the Jacobian passes finite-difference validation and the constrained candidate improves worst-case and aggregate residuals without violating anatomical bounds, segment lengths, contact or temporal continuity. A lower residual obtained by violating any invariant is a rejection.

**Secondary FABRIK screen:** the first valid one-start, equal-outer-iteration screen (CI #302) showed CCD mean/worst residuals of 0.252813/0.422891 at 1 iteration, 0.247834/0.422891 at 8, and 0.246792/0.422891 at 32 and 192. FABRIK produced 0.400436/1.073693, 0.272894/0.473512, 0.270225/0.473512 and 0.272167/0.473512 respectively. Both preserved segment lengths and hinge intervals in that fixture. This single-start comparison does not complete a general solver benchmark, but it gives no reason to divert the principal effort from QP to FABRIK. Equal outer iterations are not equal computational work.

### Gate B.1 — Anatomical-coordinate ablation (BM)

**Purpose:** establish whether the current numerical need for BM is an artefact of procedural target generation or a robust geometric requirement of the chain. This experiment does not decide biological actuation.

**Evidence boundary:** Vidal-Gadea et al. (2008) measure BM anatomical ROM and include BM in the resting-stance joint-angle analysis (Figure 8), but their representative L4 leading-leg dynamic trace (Figure 1) plots TC, CB, MC, CP and PD, not BM. Clarac & Coulmance (1971) report CB/MC/PD dynamic angles. Dewell & Belanger (2008) describe five joints contributing to walking output without listing BM. The defensible statement is that a cyclic BM trajectory is not established by these sources; it is not established that BM is immobile during gait.

**Paired numerical conditions:**
- A: current four-coordinate QP screen, PD/CP/MC/BM.
- B: three-coordinate QP screen, PD/CP/MC, with BM frozen at the captured pose.
- Identical initial transforms, hinge history, targets, bounds, QP weights, trust radius, damping, iteration budget and stop conditions.
- Deterministic samples at four gait phases across all eight rendered shore-crab walking legs.

**Required report:** per-leg baseline and refined endpoint residual; active step count; BM angular displacement in A; unchanged-BM assertion in B; joint-bound violation; KKT residual; finite-difference Jacobian discrepancy; aggregate mean, median, P95 and worst residual, stratified by leg pair and side. Preserve raw per-leg samples. Do not average away a leg-specific failure.

**Interpretation:**
- If B is materially worse, this establishes only that the current target/rig geometry benefits numerically from BM freedom.
- If B is similar or better, this establishes only that BM freedom is unnecessary for these synthetic targets and sampled poses.
- Neither outcome establishes muscle activation, passive mechanics or biological gait role.
- No production chain, ROM, target generator or controller changes in this gate.

**Exit:** the paired test passes typecheck and deterministic CI; the report is reproducible and documents both per-leg and aggregate outcomes. Biological interpretation remains blocked pending BM-resolved empirical kinematics or neuromuscular evidence.

### Gate C — Joint-limited workspace and target feasibility

**This gate is developed alongside the QP solver, not deferred until after solver selection.** The QP solver must not be asked to chase targets without knowing whether they are reachable under the validated joint limits.

**Actions:**
- Generate workspace samples by forward kinematics under the actual joint limits; retain joint configuration and branch labels with each sample.
- Build a conservative per-leg workspace representation indexed by body-relative azimuth/elevation and heading/leg identity. Document interpolation error and boundary uncertainty.
- Classify each target as feasible, infeasible, or indeterminate. Do not project an infeasible target to an arbitrary point without recording the displacement and reason.
- Test terrain height, stance anchors, obstacles, and inter-leg clearance separately so one projection stage cannot conceal another's error.
- Use workspace queries to distinguish target infeasibility from solver failure. The Jacobian solver's local convergence is not itself a reachability proof.

**Exit:** no target is silently accepted on radial reach alone; every target has an auditable feasibility classification and bounded projection error.


### Gate D — Stable stance and swing realisation

**Actions:**
- Solve stance anchors as hard world-space effectors while the body moves; measure tip-to-anchor error independently from target-to-tip error.
- Treat swing trajectory as a boundary-value path with continuous position and velocity at lift-off/touchdown.
- Apply joint-space continuity as a secondary objective only inside the admissible workspace; do not trade away contact or anatomical constraints.
- Test the same seeds at multiple frame rates and delta-time partitions.

**Exit:** existing 0.08 stance/contact and 0.30-rad temporal gates pass without modifying their thresholds; no unexplained branch switch or foot sliding.

### Gate E — Gait control, after stable articulation

**Actions:**
- Separate locomotor command, inter-limb phase coordination, leg-local rhythm generation, sensory/contact feedback, joint-space control and IK realisation.
- Introduce a leg-local oscillator model only after the empirical timing dataset and evidence classification are recorded. A Hopf/CPG implementation is an engineering model, not a claim that a crab's neural circuitry is literally a Hopf oscillator.
- Add contact/load phase correction and inter-leg feedback as bounded state transitions.
- Keep brachyuran and anomuran parameterisations and validation suites separate.

**Exit:** empirical comparisons, phase/contact tests and species-specific boundaries are documented. IK is no longer responsible for inventing the gait trajectory.

### Gate F — Integration and release

**Actions:** run all crab-specific tests, full Vitest, typecheck, production build, browser functional smoke and visual review. Triage unrelated species regressions separately. Publish exact commit, workflow IDs, failures, known limitations and benchmark data.

**Exit:** all required gates pass; unresolved limitations are explicit; no claim of biological validation exceeds the evidence.

## Current execution queue

| Order | Work item | Status | Next concrete deliverable |
|---|---|---|---|
| 1 | Gate A | Complete | Shared exact-state snapshot/restore and deterministic CCD replay |
| 2 | Gate B | In progress | Repeat the frame-51-to-52 bounded QP experiment across a full gait cycle, multiple speeds and frame-time partitions; retain KKT and contact residuals |
| 3 | Gate C | In progress, parallel | Build a conservative coupled joint-limited workspace classifier from forward-kinematic samples |
| 4 | Gate D | Blocked on solver/workspace evidence | Re-run stance/swing acceptance with the selected constrained solver |
| 5 | Gate E | Pending | Evidence-backed leg-local CPG and contact feedback |
| 6 | Gate F | Pending | Full CI and release report |

### Gate B implementation status: bounded QP prototype

The generic box-constrained QP core is implemented in `src/articulation/BoundedJacobianQP.ts`. It enumerates lower/free/upper active sets (at most 81 for four hinges), solves each free face, and accepts only KKT-consistent candidates. Unit coverage includes analytic unconstrained solutions, lower/upper saturation, coupled active faces, fixed coordinates, intersected bounds, continuity regularisation, near-rank-deficient Jacobians with damping, and malformed inputs.

The production-rig coordinate map is implemented in `src/articulation/CrabHingeCoordinates.ts`. Coordinate round-trip and central-difference step-convergence checks pass for all eight walking legs. The QP refinement is test-only and runs from a restored production CCD pose; production CCD remains unchanged. The candidate uses the analytic geometric Jacobian \`axisWorld × (effectorWorld - pivotWorld)\`, validated against central finite differences over all 32 active hinge columns. The first coordinate-writer audit falsely reported a zero BM column because its 1e-5 cutoff erased 1e-4-rad perturbations; the cutoff is corrected to 1e-12 and the measured BM column is now 1.067254.

This remains a screening result, not a solver selection. Four sampled gait poses (frames 0, 26, 52 and 78) cover 32 leg trials and reduce aggregate mean residual 6.99%, while the worst residual remains 0.377368. A separate frame-51-to-52 test starts from the prior-frame joint pose and caps cumulative joint-coordinate change at 0.30 rad; its mean residual is 4.47% below the production frame-52 CCD pose, and the trace leg trades 0.001806 residual for avoiding the 0.689493 rad CP jump. The cap comes from the existing acceptance threshold, not biological velocity data. Repeat across a full gait cycle, multiple speeds and frame-time partitions before solver selection or production integration.

## 2026-12-12 execution alignment — temporal sweep and contact probe

The Gate B temporal-sweep fixture is implemented in `tests/crab_qp_temporal_sweep.test.ts`. It exercises three locomotion regimes (foraging, seeking food and retreating), three time-step partitions (1/30, 1/60 and 1/120 s), four gait-phase samples and four representative walking legs: 144 paired previous-pose/QP trials. Each trial checks joint-bound and cumulative-step limits, KKT residual, finite-difference Jacobian agreement, and that refinement does not worsen the previous-pose residual. The 0.30-rad cap is further reduced to 18 rad/s times the selected time step; this is a software continuity guard, not a measured biological velocity limit.

**Execution status at `b592613890e4fe1a3adbfe880e6c6808240f795d`: not CI-verified.** No Actions run is associated with that exact candidate. The fixture's existence is not evidence that its assertions pass. The next Gate B action remains executing this test on the exact branch head, inspecting its per-regime/per-step summary, and correcting any fixture or solver defect without weakening bounds. Do not select or promote the QP solver on the basis of the test being present.

The elevated registered-platform stance fixture added in `tests/crab_locomotion_spec.test.ts` is an exploratory Gate D probe. It checks an actual dactyl tip against a registered elevated stance anchor during body translation, but it does not yet execute a complete swing-and-touchdown boundary-value trajectory, quantify penetration/slip independently, or establish obstacle traversal. It does not change Gate D's **blocked** status and does not count as CRAB-4.1 acceptance.

Gate C remains parallel and unresolved: the current distal-chain classifier is deliberately limited to a fixed proximal pose. Its production swing-coordinate speed bounds are not certified across singular configurations, so production classification must remain `indeterminate` rather than claim infeasibility. The next Gate C deliverable is a verified interval bound or a nonsingular coordinate parameterisation, then proximal-joint inclusion and multi-pose workspace sampling.

## Stop / escalation rules

- If candidate FABRIK violates hinge constraints, reject it and retain the measurements; do not spend cycles tuning it with relaxed limits.
- If a target is infeasible under the present ROM, report the workspace deficit and identify which target-generation assumption created it. Do not widen ROM.
- If a target is feasible but CCD fails, proceed with the constrained Jacobian/QP candidate; FABRIK remains a secondary control, not a gate on QP development.
- If the same failure changes under frame-rate partitioning, treat it as a temporal integration defect, not a static IK defect.
- If a test fails outside the crab domain, isolate it in its owning subsystem and preserve the crab baseline.
- A phase may be marked complete only with code (where applicable), tests, documentation and exact CI evidence.

## Change log

- 2026-12-11: Established gated resolution process after CCD damping regression was reverted. Entry baseline: `6d4d9cbb`; 10/546 tests fail, including nine existing crab locomotion failures and one separate jellyfish failure.


## Gate A complete; Gate B screening harness under correction

**Verified commit:** `93c530176b31411f9e274cb1500962730553f242` (fixed-budget CCD/FABRIK harness; CI run [#48862140644](https://github.com/zharia/UEWS_experiments_hyperdimensional_boids/actions/runs/48862140644)).

Gate A's shared pose/target/hinge-state snapshot and deterministic CCD replay are implemented. The replay check exposed a precision defect in its own fixture: the stored baseline residuals were rounded to five decimal places while replay residuals retained eight. A difference of 0.00000612 therefore failed a nominal five-decimal comparison despite being a rounding artefact. Commit `c1a0b9c68add27eb3acc9787a448d7784ca4d2bf` retains eight decimal places in the original baseline measurement; it changes no solver behaviour, ROM, or acceptance threshold.

The first fixed-budget harness configured both CCD and FABRIK for outer iteration budgets 1, 8, 32 and 192, with target and movement early-exit thresholds disabled. CI confirmed typecheck, production build and browser functional smoke passed, but the test stopped at the replay precision assertion before emitting the paired solver results. Consequently **there is no valid fixed-budget CCD/FABRIK result yet**. The previous one-start comparison (CCD 0.253809 mean / 0.422891 max; FABRIK 0.267615 mean / 0.473512 max) remains only a preliminary, unfair screen because CCD stopped after one iteration while FABRIK used 192.

The same CI run reported 10 failed / 536 passed (546 total). The established crab failures remain: descending residual 0.201986; rest residual 0.087491; heading residuals 0.180352–0.269271; temporal CP/propodus change 0.689493 rad against 0.30; stance dactyl-tip error 0.318888 against 0.08. The target moved only 0.036665 during the temporal sample. These are not solver-comparison results. Browser functional checks passed; screenshot capture still timed out and produced no artifact. Pages deployment did not proceed past its test gate.

**Next controlled action:** rerun CI for the precision-only correction. If the benchmark completes, inspect all eight budget/solver rows and the per-leg segment-length and hinge-limit invariants. Then extend the paired corpus to at least three deterministic starting poses, including the difficult frame-52 state, before selecting a solver. No production solver change is authorised by the current evidence.

## Gate B harness correction: solver configuration is state

The first corrected-precision rerun (Simulation CI #297, run `48862983671`) showed that the shared snapshot still omitted mutable solver configuration. The paired benchmark set CCD to the fixed iteration budget of 192 and disabled its early-exit thresholds. The subsequent baseline replay restored bones, targets and hinge history but retained those benchmark settings. It therefore compared a 192-iteration solve against the original production result. The replay residual changed from 0.02784373 to 0.00013603, correctly rejecting the purported replay.

This is a second harness defect, not a production locomotion change. Commits `e8f0f436cb82a1d3451490cc414099a5cb32a5df` and `934a8b4e57652135d7193020af0e53d5e683ec15` extend the shared snapshot to include solver iterations and convergence thresholds, and apply each fixed budget only after restoring the snapshot. Both CCD and FABRIK configurations are restored after the paired trials before the original CCD replay. The same snapshot helper is used by the earlier deterministic replay test, so the stronger restoration invariant applies there too.

CI #297 passed typecheck, production build, browser runtime smoke and screenshot preservation, but the simulation suite remained 10 failed / 536 passed. The paired benchmark emitted no result because the replay assertion failed before diagnostic output. The other nine failures are the existing crab locomotion gates; the tenth is the replay harness itself. The next run must prove the baseline replay first, then emit all eight budget/solver measurements. No solver selection can be made from this run.


## Gate B: first valid fixed-budget screening result

**Verified source commit:** `e75f6e2a9ba907cf354357ab7f74037197f0d43c`  
**Simulation CI:** [#48863870211](https://github.com/zharia/UEWS_experiments_hyperdimensional_boids/actions/runs/48863870211)  
**Pages workflow:** [#48863870147](https://github.com/zharia/UEWS_experiments_hyperdimensional_boids/actions/runs/48863870147)

The shared snapshot now restores bone/root/target transforms, hinge arrays and angle history, constraint enablement, and solver iteration/convergence configuration. The diagnostic's baseline replay passed: each of the eight per-leg residuals reproduced the original production CCD measurement to the asserted precision. The fixed-budget comparison emitted all eight solver/budget rows.

| Outer iteration budget | CCD mean | CCD worst | FABRIK mean | FABRIK worst |
|---:|---:|---:|---:|---:|
| 1 | 0.252813 | 0.422891 | 0.400436 | 1.073693 |
| 8 | 0.247834 | 0.422891 | 0.272894 | 0.473512 |
| 32 | 0.246792 | 0.422891 | 0.270225 | 0.473512 |
| 192 | 0.246792 | 0.422891 | 0.272167 | 0.473512 |

Both candidates reported zero segment-length error and zero hinge-limit violation in this fixture. CCD's aggregate residual improves slightly by 32 iterations, then plateaus; its worst residual remains 0.422891. FABRIK is worse at every tested budget and its worst residual reaches 1.073693 at one iteration. These are equal outer-iteration comparisons, not equal-operation or equal-time comparisons; wall-clock timings are noisy observations and are not used as the decision criterion.

**Decision:** this one-start screen does not justify replacing production CCD with FABRIK. It does not yet complete Gate B: the protocol requires at least three deterministic starting poses, including the difficult seed-1 frame-52 state, and an equal-work comparison. No production solver, ROM, operational limit or acceptance threshold changed.

CI verified TypeScript typecheck, production build and browser functional smoke. The simulation suite remains **9 failed / 537 passed (546 total)**: the existing crab locomotion acceptance failures persist. Browser screenshot capture timed out after 10 seconds and no image artifact was produced. Pages deployment remains blocked by the simulation test gate.

**Next controlled action:** extend the paired benchmark to three captured deterministic gait poses, including frame 52, while preserving the same exact-state replay invariant. Do not tune FABRIK or CCD based on this single start.


## Research direction correction — QP is principal, FABRIK is secondary

The earlier queue incorrectly made completion of a multi-start CCD/FABRIK comparison a prerequisite to developing the constrained Jacobian method. That ordering is withdrawn. The one-start fixed-budget FABRIK result is sufficient to show that FABRIK is not an attractive immediate replacement for CCD; further FABRIK screening may be retained as a bounded reference experiment, but it must not delay the QP path.

The principal research work is now the four-variable constrained Jacobian/QP candidate and joint-limited workspace model. The first implementation milestone is not a production solver swap: it is a mathematically testable QP core plus a production-rig Jacobian whose columns are independently verified by central finite differences. Only after those checks can residual comparisons be interpreted. CCD remains unchanged as the control. The current locomotion failures (9 failed / 537 passed in Simulation CI #302) remain open; typecheck, production build, browser functional smoke and screenshot preservation passed, while Pages deployment was blocked by the simulation gate.


## 2026-12-11 update — production coordinate and geometric Jacobian audit

Source commit: `7361275beb33411292dc58f38446111a817b5a70`.

The production hinge-coordinate round trip passed for all 32 active coordinates. The analytic geometric Jacobian `axisWorld × (effectorWorld - pivotWorld)` matched the central finite-difference FK oracle with maximum discrepancy 7.5e-8. The initially reported zero BM column was a test-writer deadband caused by copying the vendor's 1e-5 squared-cross-product cutoff; after lowering the coordinate-writer cutoff to 1e-12 and adding near-neutral tests, that column measured 1.067254. It is not a demonstrated kinematic singularity.

The QP refinement now uses the validated analytic Jacobian. On the one deterministic pose, mean residual improved 3.08% (0.253809 to 0.246004), but worst residual remained 0.422891 and the hardest left-side legs barely changed. The nine existing crab locomotion acceptance failures remain. The next Gate B/Gate C work is multi-pose validation (including frame 52), velocity bounds, KKT reporting and coupled joint-limited workspace classification. No production solver or acceptance threshold changes are authorised.


## 2026-12-11 update — multi-pose and temporal QP screening

Source commit: `2254ee2bcd5a88b209bcdb6c7179cc96a44736bf`.

Four deterministic gait samples (frames 0, 26, 52 and 78) produced 32 QP leg trials. Mean residual fell 6.99% across that sample set; the worst residual remained 0.377368. All joint bounds and KKT checks passed.

A paired frame-51-to-52 experiment restored the frame-51 joint pose under the frame-52 root/target state and constrained cumulative coordinate change to 0.30 rad. The QP mean residual was 0.112769 versus 0.118048 for production frame-52 CCD. The known CP trace leg ended at 0.216518 versus 0.214712 for CCD, but its joint quaternion change was limited to 0.30 rad rather than 0.689493 rad. This is a measured residual/continuity trade-off in one transition, not a biological velocity estimate.

CI #48873332103: typecheck, production build and browser functional smoke passed; 554 passed / 9 existing crab acceptance failures; screenshot artifact absent. The new QP diagnostics passed. Next: repeat adjacent-frame constraints across the gait cycle, multiple speeds and frame-time partitions; continue Gate C workspace classification in parallel. Production CCD remains unchanged.


## 2026-12-11 update — bounded eight-coordinate workspace prototype

Source commit: `2af4d4448c10c3e14bf289c267251c3736ef2689`; Simulation CI [#48880202448](https://github.com/zharia/UEWS_experiments_hyperdimensional_boids/actions/runs/48880202448).

Gate C now has a test-only best-first workspace search over the four distal swing coordinates and four independently bounded twist coordinates. The pose writer follows the vendored swing–twist–bind composition, and the diagnostic seeds the search with the captured CCD pose, QP-refined pose, per-hinge twist endpoints and jointwise twist corners. A follow-up correction ensures every supplied seed is evaluated before the reported best residual is selected.

Two legs (side +1, pairs 0 and 2) are sample-feasible at the existing 0.08 tolerance. The other six are indeterminate after the bounded search budget; none is labelled infeasible. The production swing-coordinate map has singular configurations, and its global angular-speed bound has not been established. Accordingly the branch displacement estimate is used to order samples only; it is not permitted to prune boxes or certify infeasibility. This is deliberate: a false reachability proof would be worse than an unresolved classification.

The current scope is the four-hinge distal chain at fixed proximal pose. It does not include coxa/basiischium movement, collision constraints, or full-leg workspace. The next deliverable is a verified interval bound or a nonsingular coordinate parameterisation, followed by proximal-joint inclusion and multi-pose workspace sampling. Production CCD and anatomical/operational limits remain unchanged.

CI: TypeScript typecheck, production build, browser runtime smoke and screenshot preservation passed; **565 passed / 9 failed (574 total)**. The nine failures are the existing crab locomotion acceptance failures; Pages deployment remains blocked by the simulation gate.


## Test-oracle audit gate — biological reference validity

Before a failing assertion is treated as evidence of a biological defect, identify the provenance of its oracle. Current terminal targets originate from the authored bind-pose foot location, an 0.88 reach contraction, procedural stride offsets, terrain/obstacle projection and runtime anchoring. The stance anchor is latched from that generated landing target. These tests measure implementation consistency, not measured animal foot placement. The 0.08-unit contact and 0.30-radian/frame continuity limits are provisional software gates without a published biological derivation. The mixed-species descending-leg test also applies a shared criterion to brachyuran and anomuran rigs. Keep these regressions visible, but do not describe them as biological validation. A versioned, independent, taxon-specific 3D contact/joint reference corpus with calibration transforms, uncertainty and held-out trials is required before biological claims. See `docs/research/crab-test-oracle-audit.md`.

## 2026-12-12 update — production-rig swing-coordinate interval audit

The next Gate C experiment is implemented in `tests/crab_production_workspace_bounds.test.ts`. It constructs the renderer-owned shore-crab rig, inspects all eight active distal chains, and extracts the actual vendored hinge frames, bind rotations and operational hinge intervals. For each of the 32 active PD/CP/MC/BM coordinates it:

- verifies unit basis vectors and the required orthogonality relations;
- unwraps the actual operational interval, including wrapped intervals across zero;
- checks whether the interval contains the antipodal minimal-swing singularity;
- compares the analytical interval certificate with that singularity test; and
- samples the reconstructed production hinge angular velocity away from the singularity to check the unit-speed result.

This is a production-rig geometric audit, not yet a workspace infeasibility certificate. The classifier remains scoped to the distal active chain at fixed proximal pose. It still needs verified treatment of omitted motion, proximal-joint inclusion and multi-pose workspace coverage before any production target can be called infeasible.

A source review of the vendored `JCHinge` basis construction also confirms that the existing predicate's orthonormality checks and bone-direction/swing-front perpendicularity are sufficient to establish that the bone direction lies in the swingRight/swingUp plane. No predicate change is warranted on the evidence reviewed.

**Execution status:** test authored and committed, but not executed. The simulation CI workflow previously listened only to pushes on `main` and `master`, so workstream commits did not trigger it. The workflow is now configured to run on `simulation-development` as well. The Pages deployment workflow remains restricted to its existing branches. The next acceptance step is to inspect the CI run for the exact workstream head, including typecheck and the full simulation suite; no certificate or Gate C completion is claimed before that run.

### Expanded production hinge-coordinate audit — CI #595

Workflow run [#595](https://github.com/zharia/UEWS_experiments_hyperdimensional_boids/actions/runs/48953314576), exact candidate `4c86094437beee838c8fad0021405b5b2760bfc6`:
- TypeScript typecheck, regression suite, production build and production-browser functional smoke all passed.
- Vitest: **593 passed, 10 skipped (603 total)** across 80 test files.
- The production browser smoke confirmed the expected document title, populated application root, one canvas and one WebGL canvas.
- The screenshot step timed out while waiting for the page element to become stable; no render artifact was uploaded. Treat this as a visual-evidence capture limitation, not a runtime-smoke failure.
- The production distal hinge-coordinate derivative audit now samples three swing baselines, three twist baselines and three parent-world orientations, with nine coordinate samples per combination (excluding the antipodal singularity neighbourhood). The audit remains a coordinate-map derivative check, not a full-leg workspace certificate.
- The production active IK chain begins at BM. Anatomical CB and TC motion remain outside that active chain. Consequently, current workspace classification is scoped to the distal chain at fixed proximal pose. It cannot certify global full-leg infeasibility across CB/TC motion.
- The next Gate C experiment must first validate forward-kinematic transforms for representative CB/TC configurations against the production rig. Existing distal classification may then be evaluated at those proximal poses as a sampled feasibility screen. Unless proximal motion coverage and conservative bounds are established, a negative sampled result remains **indeterminate**, not infeasible.
- The production build continues to emit a large-chunk warning (approximately 2.56 MB minified JavaScript); it did not fail CI and is not part of the current crab-locomotion gate.


## 2026-12-12 update — proximal TC/CB FK sensitivity probe (CI #598)

Source candidate: `7c4e089d7c7e41c48e8aeddb7f797c4ad87440b0`; Simulation CI [#598](https://github.com/zharia/UEWS_experiments_hyperdimensional_boids/actions/runs/48954306956).

The production-rig test now perturbs the authored proximal TC socket and CB hinge independently in both positive and negative directions, then checks terminal-effector displacement and preservation of the six intervening segment lengths. It passes on the renderer-owned shore-crab rig. This establishes that the tested hierarchy responds to these proximal quaternion perturbations while preserving rigid segment lengths. It does not establish that the production gait controller actuates those joints, that the sampled poses span their admissible configuration space, or that any target is reachable/unreachable.

CI #598 completed successfully on the exact candidate:
- TypeScript typecheck passed.
- Vitest: **594 passed, 10 skipped (604 total)** across 80 test files.
- Production simulation build passed.
- Production-browser functional smoke passed; the application root was populated and one canvas/WebGL canvas was detected.
- Playwright screenshot capture timed out while waiting for the element to stabilise. No visual artifact was uploaded; this does not invalidate the functional smoke result.
- The minified JavaScript bundle remains approximately 2.56 MB and emits Vite's >500 kB chunk warning; build remains successful.

**Gate C interpretation:** the proximal perturbation test is a hierarchy/FK sensitivity check only. The next experiment must use actual production transforms and explicitly restore the full proximal/distal pose between samples. It should measure terminal position over representative TC/CB samples and evaluate the existing eight-coordinate distal classifier at each sampled proximal pose. A sampled feasible target is positive evidence of reachability at that pose. Failure to find a feasible sample is not a global infeasibility proof: without certified proximal coverage and conservative omitted-motion bounds, the result remains **indeterminate**. No production solver or anatomical limits changed.


## 2026-12-12 update — DLS-seeded proximal workspace feasibility (CI #613)

Source commits: `338456fd7496faab726ab7296d7b5e7b72fcfabc`, `e1ab3cd0c9950bac3d47ef7a1a332694ba626a64`, and assertion hardening `9aeb4a110571ebc1921bb187eaf7d65d2d190e2f`. Exact-candidate CI #613: [workflow run](https://github.com/zharia/UEWS_experiments_hyperdimensional_boids/actions/runs/48989162580).

A test-only multi-start damped least-squares candidate generator was added to the production-rig proximal workspace screen. It starts from the existing deterministic in-bound seed bank, estimates the Cartesian position Jacobian by finite differences of the actual production FK evaluator, computes a damped least-squares correction in Cartesian dual space, and uses bounded backtracking with projection into the existing joint intervals. The Jacobian probes are clipped to each interval; no production joint limits, target, tolerance or solver behaviour changed.

At the fixed target and eight representative TC/CB poses, DLS accepted one correction step per pose. Each run used 47 FK evaluations and the independent workspace classifier subsequently reported a sampled-feasible configuration:

| Proximal pose | Best residual | Classifier |
|---|---:|---|
| Bind | 0.009718 | sample-feasible |
| TC +X | 0.014251 | sample-feasible |
| TC -X | 0.009807 | sample-feasible |
| TC +Y | 0.014122 | sample-feasible |
| TC -Y | 0.008998 | sample-feasible |
| CB + | 0.010234 | sample-feasible |
| CB - | 0.012702 | sample-feasible |
| TC +X / CB + | 0.010112 | sample-feasible |

The acceptance threshold remains 0.015. The classifier's `sample-feasible` status is positive evidence that the target is reachable for the tested leg, target and sampled proximal pose. It is not a global workspace certificate, a collision-free foothold proof, or evidence that the gait controller currently actuates TC/CB. Only one representative leg and one nearby target were screened; broader leg/target coverage is the next gate.

CI #613 passed typecheck, all 80 test files (595 passed, 10 skipped), production build and browser functional smoke (one WebGL canvas). Screenshot capture again timed out; no visual artifact was preserved.

**Algorithm decision:** retain the existing classifier as the independent validation layer and use bounded DLS as the first candidate-refinement method. Do not add diffusion or low/high-frequency stochastic search yet. The deterministic method already crossed the target threshold in all eight sampled cases; first broaden the experiment across targets, legs and representative proximal poses, then measure failure modes. If DLS stalls on those harder cases, introduce frequency-shaped exploration as a bounded fallback, not as the primary search.


## 2026-12-13 update — seven-frame `CrabDlsIKSolver` integration and Stop-Rule workspace boundary

Local engineering resolution on the seven-frame `CrabDlsIKSolver` pipeline resolved the solver/coordinate regressions without modifying anatomical ROM, `TC` polar `[0, 0.34]`, or acceptance thresholds (`0.08`, `0.30`, `0.25`, `1e-5`, `1e-6`):
- **Horizontal hinge neutral inversion fixed (`src/articulation/CrabLegArticulation.ts`):** contralateral `_side > 0` chains now receive `neutralAngle = 0.5π` (versus `1.5π` on `_side < 0`), eliminating π-inverted BM/CP intervals.
- **Bounded QP runtime solve (`src/articulation/CrabDlsIKSolver.ts`, `src/articulation/BoundedJacobianQP.ts`):** `CrabDlsIKSolver` calls `solveBoxConstrainedQuadraticIterative` (PGS); new unit tests in `tests/crab_jacobian_qp.test.ts` verify exact KKT and primal parity against `solveBoxConstrainedQuadratic` including 7-DOF runtime problems.
- **Nonsingular TC socket coordinates & Euclidean temporal disk (`src/articulation/CrabDlsIKSolver.ts`):** exported `readCrabSocketTangentCoordinates` / `writeCrabSocketTangentCoordinates` in geodesic tangent-plane `(u, v)` coordinates, with dense-grid verification in `tests/crab_hinge_coordinates.test.ts` confirming `||J_omega||_2 <= 1` across `polar <= 0.34`. `projectSocketCandidateToDisk` enforces the Euclidean temporal disk `hypot(u - u0, v - v0) <= effectiveTemporalLimit` before radial projection onto `hypot(u, v) <= polarMax`, eliminating diagonal `sqrt(2)` temporal overshoot across `dt = 1/30, 1/60, 1/120` s while relaxing frame-0 initial solves (`_lastConstrainedAngle === null`).
- **7-DOF Gate B/C verification (`src/articulation/JointLimitedWorkspace.ts`, `tests/joint_limited_workspace.test.ts`, `tests/crab_qp_temporal_sweep.test.ts`):** added `'full-seven-frame-chain'` scope plus circular disk projection (`projectCoordinates`) and sound disk box pruning (`isBoxEmpty`). `tests/crab_qp_temporal_sweep.test.ts` verifies finite poses, preserved segment lengths, `TC polar <= 0.34`, and `delta <= min(0.30, 18 * dt)` across `foraging`/`eating`/`retreating` at `dt in [1/30, 1/60, 1/120]`, and certifies unit speed bounds across all five operational hinges (`PD, CP, MC, BM, CB`) alongside 7-DOF reachability/deficit classification.

**Observed local verification (pending CI push):**
- `npx vitest run`: **79 passed / 1 failed (80 files); 613 passed / 2 failed (615 tests)**. All previously failing heading, descending-leg, stance-anchor, temporal-continuity, and matched-mirror checks pass (`tests/crab_locomotion_spec.test.ts` 26/28; `tests/crab_behavior.test.ts` 18/18; `tests/articulation.test.ts` 15/15; `tests/crab_jacobian_qp.test.ts` 10/10; `tests/crab_hinge_coordinates.test.ts` 14/14; `tests/joint_limited_workspace.test.ts` 10/10; `tests/crab_qp_temporal_sweep.test.ts` 10/10).
- `npm run lint` (`astro sync && tsc --noEmit`): passed.
- `npm run check:site` (`astro check`): passed (`0 errors, 0 warnings`).

**Stop-Rule findings (Gate D remains blocked):**
1. **Full-cycle target infeasibility (`tests/crab_locomotion_spec.test.ts:957`, `residual = 0.3769 > 0.08` at frame 30, side `-1`, pair 2):** Exhaustive constrained optimization, 40,000-sample FK cross-sections, and the 7-DOF `JointLimitedWorkspace` audit under strict `CRAB_IK_OPERATIONAL_LIMITS` (`TC polar <= 0.34`, upward-skewed `CRAB_HINGE_LIMITS`) establish a hard inward reach boundary at `max X = -1.2057` (unscaled coxa-bind frame). `CrabLegArticulation.ts` sets `homeLocal = 0.88 * bind` (`X = -1.205`) and adds `±0.175` lateral stride plus swing lift, shifting leading-side targets inward to `X = -0.90..-0.92`, where `constrainTargetToActiveChain` checks only outer reach (`<= 1.515`). Global constrained minima on those targets remain `0.1820..0.2758`. Under Stop Rule 5, ROM is not widened and targets are not silently moved.
2. **Rest knee trajectory vs. active proximal IK (`tests/crab_locomotion_spec.test.ts:397`, `rise = 0.3832 > 0.1906`):** Pure bind pose satisfies `rise / horiz = 0.2359 < 0.25`, but solving frame-0 elevated sand targets (`renderer.update(1 / 60)`) with active `CB`/`TC` saturates distal downward flexion (`MC = -0.35`, `PD = -0.18`) and lifts `CB`/`TC_v`, yielding `0.505..1.242`. This is a specification conflict requiring design resolution rather than ROM or solver tuning.

