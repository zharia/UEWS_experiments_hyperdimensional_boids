# CRAB-W Systematic Resolution Process

**Status:** Active; Gate A complete, Gate B multi-start validation in progress; production locomotion acceptance blocked  
**Last verified source commit:** `6d4d9cbbd709aff3d38a95846f23bce4906b071c`  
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

## Failure ledger at the entry point

The restored CCD correction composition is at `6d4d9cbb`. CI for that commit completed:
- Typecheck, production build and browser functional smoke passed.
- Vitest: **10 failed, 536 passed (546 total)**.
- Pages generation failed at its test gate; deployment was skipped.
- The nine crab locomotion failures persist: descending terminal residual about 0.202; rest residual about 0.0875; five heading residuals about 0.180–0.269; adjacent-frame joint rotation 0.689493 rad against 0.30; stance tip-to-anchor error 0.318888 against 0.08.
- One additional jellyfish heading/propulsion test failed in this run. It is a separate regression to triage after the crab solver experiment; do not attribute it to crab anatomy.
- The immediately preceding damping experiment increased the suite to 11 failures and broke exact CCD frame composition (0.006136 error against 0.00001). That damping patch was reverted. Do not reintroduce it.

The same-pose frame-52 counterfactual remains important but limited: full constrained CCD residual 0.214736; CP-only 0.013511; PD-only 0.020434; MC+CP 0.010228. The reduced cases omit constraints and therefore are not anatomically admissible solutions. They show that simultaneous joint constraints interact with the current CCD update; they do not establish that the full-chain target is unreachable.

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

### Gate B — Paired constrained solver benchmark

**Candidates:** existing production CCD and the vendored FABRIK implementation, through the same `IKChainSolver` boundary. If FABRIK cannot enforce the current hinge constraints correctly, record that as a candidate rejection; do not loosen constraints.

**Protocol:**
- Clone/restore the same skeleton pose for each algorithm.
- Use identical chains, targets, constraint objects, limits and starting angle state.
- Compare at fixed iteration budgets and at a separately reported equal-work budget.
- Record per-leg terminal residual, per-joint limit violation, segment-length error, iteration count, convergence status, frame-to-frame joint delta, and execution time.
- Include left/right matched targets and the difficult seed-1 frame-52 state.
- Repeat each paired trial from at least three deterministic starting poses to detect branch dependence.

**Decision:** candidate advances only if it improves aggregate residual and worst-case residual without violating a single joint/segment invariant or worsening continuity. If neither candidate passes, retain CCD as baseline and design a project-owned constrained whole-chain method (e.g. bounded Jacobian/DLS) as a separate candidate, with explicit derivation and tests. Do not silently substitute unconstrained FABRIK.

**Exit:** benchmark report and a justified solver decision. No production default changes before this gate.

### Gate C — Joint-limited workspace and target feasibility

**Actions:**
- Replace the assumption that radial maximum reach implies feasibility with a joint-space feasibility query using the validated chain model.
- Generate workspace samples by forward kinematics under the actual joint limits; retain joint configuration and branch labels with each sample.
- Build a conservative per-leg workspace representation indexed by body-relative azimuth/elevation and heading/leg identity. Document interpolation error and boundary uncertainty.
- Classify each target as feasible, infeasible, or indeterminate. Do not project an infeasible target to an arbitrary point without recording the displacement and reason.
- Test terrain height, stance anchors, obstacles, and inter-leg clearance separately so one projection stage cannot conceal another's error.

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
| 1 | Gate A | In progress | Deterministic pose/target snapshot and restore helper |
| 2 | Gate B | Blocked on A | Paired CCD/FABRIK benchmark using identical constrained fixtures |
| 3 | Gate C | Pending | Forward-kinematic joint-limited workspace sampler |
| 4 | Gate D | Pending | Stance/swing acceptance after solver selection |
| 5 | Gate E | Pending | Evidence-backed leg-local CPG and contact feedback |
| 6 | Gate F | Pending | Full CI and release report |

## Stop / escalation rules

- If candidate FABRIK violates hinge constraints, reject it and retain the measurements; do not spend cycles tuning it with relaxed limits.
- If a target is infeasible under the present ROM, report the workspace deficit and identify which target-generation assumption created it. Do not widen ROM.
- If a target is feasible but both CCD and FABRIK fail, proceed to a separately specified constrained Jacobian/DLS candidate.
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
