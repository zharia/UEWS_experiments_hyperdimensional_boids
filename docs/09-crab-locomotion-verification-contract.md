---
title: "Crab Locomotion Verification Contract"
abstract: "This document defines executable acceptance criteria for crab anatomy and locomotion, including podomere topology, joint planes, mirrored limb axes, and evidence requirements beyond isolated unit tests."
domain: biomechanics
tags: ["crab locomotion", "verification", "acceptance criteria", "anatomy"]
authors: []
authorshipStatus: unknown
implementationStatus: not-assessed
evidenceClass: not-assessed
lastReviewed: null
relatedEntries: []
references: []
---

# Crab Locomotion Verification Contract

**Purpose:** make anatomical and locomotor acceptance executable. This document defines the gates exercised by `tests/crab_locomotion_spec.test.ts`. A passing articulation unit test or a visually plausible bind pose is not sufficient evidence of a functioning crab. The current source/CI snapshot and unresolved failures are recorded in [CRAB-0.1 runtime baseline](https://github.com/zharia/UEWS_experiments_hyperdimensional_boids/blob/main/docs/research/crab-runtime-baseline.md).

## Reference taxon and scope

The primary acceptance model is a *Carcinus maenas*-like brachyuran shore crab. Hermit-crab locomotion is kept separate and is not certified by the brachyuran evidence. The present renderer may continue to expose a hermit-crab approximation, but it must not inherit a claim of anatomical validation from these tests.

The six serial podomeres are coxa, basiischium (fused basis + ischium), merus, carpus, propodus and dactylus. The six articulations are thorax-coxa (TC), coxa-basiischium (CB), basiischium-merus (BM), merus-carpus (MC), carpus-propodus (CP) and propodus-dactylus (PD).

For the *Carcinus*-like reference, the joint-plane sequence is TC horizontal, CB vertical, BM horizontal, MC vertical, CP horizontal and PD vertical. TC is modelled with at least two principal degrees of freedom; the remaining joints are bounded hinge-like articulations. Axes must be represented in each joint's bind-local frame and transformed correctly for mirrored limbs. A single global hinge axis is a failure.

## Automated gates

| Gate | Executable evidence | Acceptance condition |
|---|---|---|
| Morphology | Anatomy schema | Exactly six separately addressable podomeres in serial order; no merged carpus/propodus; positive finite lengths |
| Joint topology | Anatomy schema | Six distinct TC/CB/BM/MC/CP/PD frames with explicit plane, local axis, degrees of freedom and limits |
| Joint-plane geometry | Joint-frame metadata | Alternating horizontal/vertical plane assignments; axes unit length and orthogonal across the two plane families |
| Proximal silhouette | Rendered Three.js rig | Coxa/basiischium/merus project outward and slightly upward; knee is above and laterally displaced from socket; no proximal drop from carapace |
| Independent articulation | Rendered skeleton | Basiischium, carpus and propodus are independent bones/segments, not merely labels or mesh subdivisions |
| Segment integrity | Post-solve world transforms | Each segment retains its authored length within numerical tolerance |
| IK convergence | Post-solve terminal effector | Every dactyl tip is within 0.08 model units of its target; no test may substitute ankle position for the dactyl tip |
| Mirroring | Left/right joint frames and poses | Reflected frames preserve lengths, plane sequence and bend branch; no left-side sign-only workaround |
| Gait grouping | Deterministic phase profiles | L2/L4/R3/R5 and L3/L5/R2/R4 retain two alternating support classes; members are dispersed by up to ±0.11 cycles rather than phase-cloned |
| Limb individuality | Per-leg phase/amplitude profiles | Hash outputs must be decorrelated across pair indices; same-side legs must not share numerically identical phase, stride and swing profiles |\n| Duty factor | Phase profiles | Swing fraction remains bounded; no zero-duration or unbounded swing |
| Stance | World-space anchors and rendered dactyl effector | The actual terminal dactyl tip remains within 0.08 units of both the latched world-space anchor and IK target throughout stance; testing the invisible target alone is insufficient |
| Swing | Target trajectory | Smooth lifted arc, deterministic touchdown, no instantaneous target teleport or ground penetration |
| Body-frame stride | Multiple headings | The stride vector rotates with body heading; it must not remain accidentally fixed to world X/Z |
| Terrain | Height resolver plus explicitly registered BVH meshes | Contact follows the nearest valid upward-facing registered surface; unregistered decorative geometry is ignored; steep faces are rejected |
| Obstacles | Obstacle fixtures and terrain-aware swing samples | Ordinary obstacle hulls remain avoidance constraints; registered elevated footholds are not pushed outside their own hull; swing lift clears sampled support geometry |
| Temporal stability | Multi-frame simulation | No NaN/Infinity, no branch-switch flick, bounded joint angular change and stable contact |
| Behavioural integration | Simulation + renderer | Foraging, resting, burrowing, retreating and turning do not bypass gait/contact invariants |

## Initial rock-traversal regression coverage

The first rock-contact slice is intentionally narrow. Two low, broad travertine stone bodies are explicitly registered as walkable meshes; raised rims, animated mineral pools, higher steps, basalt columns and all other geological/decorative formations remain excluded. The terrain-contact unit tests now assert that the highest registered surface wins, a higher but unregistered decorative mesh is ignored, and steep support faces are rejected.

A pure swing-clearance test asserts that flat terrain preserves the ordinary lift amplitude and that a sampled obstacle raises the sine-arc amplitude only by the amount required to clear the surface plus the declared heuristic margin. These tests validate the contact-query and clearance primitives; they do **not** yet demonstrate full-body traversal, support stability, actual dactyl-tip clearance in the rendered scene, or biologically validated climbing.

Browser acceptance must separately inspect the two registered steps and record actual terminal dactyl-tip contact, penetration, body clearance, joint continuity and support-group availability. The automated helper tests must not be cited as proof that the complete crab can climb the formation.

## Test interpretation

The test suite intentionally contains hard specification assertions, not permissive snapshots of the current implementation. A failure is a real outstanding acceptance item. In particular, missing podomere/joint metadata and terminal target error above 0.08 must remain visible as failures; do not weaken thresholds or rewrite assertions to match an incomplete rig.

The renderer constructs six independent podomere bones per walking leg and exposes the six named articulations in the anatomy definition. Constrained CCD solves the five-frame terminal-to-merus chain. The merus/BM hinge supplies bounded horizontal knee yaw, while TC and CB remain fixed so the proximal support thigh retains its authored outward/upward elevation. The proximal coxa/basiischium/merus joints use narrower operational limits than their full literature ROM to preserve the outward/upward support-thigh pose. The IK-threejs constraint axes and angular limits are expressed in its canonical bind frame: +Z follows the child bone, -X gives the vertical hinge a zero-radian neutral, +Y gives the horizontal hinge a 3π/2-radian neutral, and TC polar excursion is measured about +Z. Authored limits are offsets from those bind-pose neutral angles. Left/right reflection is supplied by the transformed bind frame, not by negating the scalar limits. This is an implementation change, not yet a release claim: the exact-commit CI results and browser inspection must still demonstrate target convergence, stable stance/swing, and natural rendered motion.

## Evidence required for release

A release claim requires all of the following:

1. The complete Vitest suite passes on the exact commit under review.
2. GitHub Actions build and simulation workflows both pass on that commit.
3. The test output includes the morphology, joint-frame, kinematic, gait, stance/swing and terrain-contact gates above.
4. Browser-level visual acceptance is recorded separately for open sand, grass boundaries, irregular rocks, coral margins and narrow passages. Automated geometric tests cannot prove visual naturalism, but visual inspection cannot waive a failed numeric invariant.

## Research basis

- Vidal-Gadea, A.G., Rinehart, M.D. & Belanger, J.H. (2008). “Skeletal adaptations for forwards and sideways walking in three species of decapod crustaceans.” *Arthropod Structure & Development* 37:95–108. DOI: 10.1016/j.asd.2007.06.002.
- Schmidt, M., Hazerli, D. & Richter, S. (2020). “Kinematics and morphology: A comparison of 3D-patterns in the fifth pereiopod of swimming and non-swimming crab species.” *Journal of Morphology* 281:1547–1566. DOI: 10.1002/jmor.21268.
- Hu, S. et al. (2024). “Leg Mechanism Design and Motion Performance Analysis for an Amphibious Crab-like Robot.” *Journal of Marine Science and Engineering* 12(1):10. DOI: 10.3390/jmse12010010.


### Phase individuality gate

The alternating tetrapod pattern is a support-group description, not a mandate for identical limb trajectories. Stable per-leg phase offsets must be generated from decorrelated identity hashes. Brachyuran offsets remain within ±0.11 cycles of the corresponding support-group phase, so the two broad alternating groups remain distinct while legs within a group do not move as one rigid unit. Stride length, swing height and swing duty factor also vary per limb. The chosen numeric bounds are project-level visual/kinematic parameters and must not be misrepresented as directly measured species constants.

### Wrapped hinge-angle gate

IK-threejs represents hinge angles in [0, 2π). A joint interval that crosses the zero-angle bind pose must be represented as a wrapped interval, e.g. [-0.35, 1.25] authored excursions become [2π - 0.35, 1.25] solver bounds. Passing a negative lower limit is a solver-contract violation and may induce a branch flip. Regression tests must check the actual solver-facing limits, not merely the authored metadata.


### Solver acceptance decision

Production crab walking legs use constrained CCD. The pinned FABRIK implementation failed the terminal-contact and temporal-stability gates on the current chain and constraint model; it remains available through the generic adapter for isolated comparison. No release acceptance threshold is relaxed to accommodate either solver.


### Distal-chain boundary

The production distal IK chain contains exactly five frames in effector-to-root order: terminal dactyl tip, dactylus/PD, propodus/CP, carpus/MC and merus/BM. Four hinge constraints are active. The merus/BM joint is the proximal chain root; the coxa/TC and basiischium/CB retain their authored support pose during target solving. Tests must check distal target convergence and invariance of the proximal support-thigh frames.


### Empirical PD range gate

The propodus-dactyl (PD) hinge's configured interval spans 151° total, corresponding to the total ROM attributed to *Carcinus maenas* in Vidal-Gadea et al. (2008), Table 3 (151 ± 11°). The current source allocates approximately 10.3° to the negative side and 140.7° to the positive side of the selected bind-neutral coordinate. These directional allocations are project-authored offsets, not measured extension/flexion endpoints: the cited total width alone does not establish the endpoint split or its anatomical sign. The wrapped interval width is asserted in the locomotion specification tests.


### Hinge branch continuity

Wrapped hinge limits use a 0.12-radian boundary-selection hysteresis band. If the unconstrained joint angle lies near the bisector between the two allowed endpoints, the solver retains the previous endpoint choice. It changes branches only when the requested angle clearly favours the other endpoint. This prevents full-range flips caused by tiny target perturbations without smoothing or post-editing the solved pose.


### Literature ROM acceptance

The solver-facing total hinge widths must match the Carcinus maenas reference values in Table 3 of Vidal-Gadea et al. (2008): CB 138°, BM 26°, MC 123°, CP 79°, PD 151°. TC retains its authored narrow polar cone [0, 0.34] rad; the published 123° TC ROM remains a reference datum rather than an active azimuth constraint. The authored endpoint split remains a modelling assumption; tests verify total widths and axis/plane compatibility.


### Reach-reserve invariant

The home foothold interpolation and distal horizontal workspace projection must use the same exported `CRAB_DISTAL_REACH_FRACTION` (0.88). A mismatch makes the nominal target and the IK workspace disagree and can create unreachable dactyl targets. The regression suite asserts the shared value.


### Anatomical ROM is not the active gait envelope

The literature's total joint ROM values are anatomical excursion limits, not default per-cycle targets or solver operating intervals. Runtime active limits remain bind-pose-relative and conservative. Tests check the active envelope and the measured maximum ROM metadata separately; never widen solver limits to the published total ROM without demonstrating that the IK implementation can reach and smoothly traverse that range.


### Gait distance identity

For each species, the distance-coupled phase coefficient must satisfy `2π / coefficient = strideLength / (1 - baseSwingFraction)`. For each limb, `swingFraction = 1 - strideScale × (1 - baseSwingFraction)`, so stance travel equals `strideLength × strideScale`. The stride displacement is along body-local X, the lateral travel axis. Tests enforce these identities and reject a fore-aft body-local Z stride.


### Operational gait envelope

The full literature ROM is retained in the anatomical specification. The production IK solver uses a narrower gait envelope for the support and intermediate joints: TC polar cone [0, 0.34] rad about the authored bind direction, CB [-0.12, 0.12] rad, BM [-0.20, 0.20] rad, MC and CP use their full measured mechanical ROMs (123° and 79° respectively), as does PD. TC, CB and BM remain bounded to preserve the support-thigh trajectory. This separation allows the proximal leg to reposition for lateral steps without permitting the thigh to collapse during ordinary gait.


### ROM and swing timing

The solver-facing total hinge widths are CB 138°, BM 26°, MC 123°, CP 79° and PD 151°, based on Vidal-Gadea et al. (2008), Table 3. The absolute endpoint allocation around the bind pose remains a model assumption. These are mechanical limits, not prescribed gait excursions. Swing duration is independently constrained to 0.38–0.44 of the cycle and must remain distinct from the stance interval.


### Bounded limb-to-limb stride variation

The per-leg stride scale is constrained to 0.94–1.06. With a 0.42 base swing fraction and a 0.40–0.44 active swing interval, this keeps the stance-distance mismatch below 0.011 simulation units while preserving measurable limb-to-limb amplitude variation. Phase dispersion remains the principal source of asynchronous timing.


## Joint-angle calibration gate

The acceptance model distinguishes four independent quantities: anatomical neutral/bind reference, anatomical ROM, operational solver envelope and context-dependent preferred operating posture. Neutral is not assumed to equal the interval midpoint. Total ROM widths do not establish directional endpoints; endpoint allocation must be source-supported or labelled heuristic/unknown. The current runtime's CRAB_REST_ANGLES are rig geometry parameters, not empirical preferred joint angles, and no dynamic preferred-posture objective is currently implemented.

Tests must exercise signed excursions from the actual mirrored bind frames, verify both endpoint clamps and wrapped-interval continuity, and keep hard limits independent from any future soft posture objective. A posture preference must not displace authoritative stance contact. See [Crab Joint-Angle Calibration](https://github.com/zharia/UEWS_experiments_hyperdimensional_boids/blob/main/docs/research/crab-joint-angle-calibration.md) for the parameter contract and calibration sequence.


## Test-oracle validity and biological evidence boundary

The current 0.08-unit contact and 0.30-radian-per-frame continuity limits are provisional software tolerances, not published biological bounds. The home foothold and stance anchors are generated procedurally from the rig's authored bind pose, stride parameters and terrain projection; they are not independent observed foot-contact data. Target-convergence and anchor-following tests remain useful implementation invariants, but cannot certify biological foot placement or gait. The legacy descending-leg test also applies one contact criterion to both shore and hermit crabs; this is an invalid cross-taxon validation claim and must be split. See [Crab Locomotion Test-Oracle Audit](https://github.com/zharia/UEWS_experiments_hyperdimensional_boids/blob/main/docs/research/crab-test-oracle-audit.md) for the failure-by-failure classification, anchor provenance and required independent reference corpus.

## Oracle validity and evidence boundaries (December 2026)

The numeric gates above are **software/geometry acceptance criteria**, not automatically biological validation criteria. The distinction is mandatory:

| Existing oracle | What it can establish | What it cannot establish |
|---|---|---|
| Segment lengths and topology | Rig construction and FK preserve authored geometry | That the authored dimensions match a particular specimen |
| Joint bounds and mirrored frames | Solver respects its declared coordinate/constraint contract | That directional bounds or preferred angles are biologically correct |
| 0.08-unit terminal residual against a generated target | The constrained solver tracks the current target pipeline within a provisional engineering tolerance | That the target is a measured biological foothold or that 0.08 is an empirically justified biological tolerance |
| Heading fixtures | Coordinate-frame and solver behaviour is invariant under specified body rotations | That the tested headings reproduce observed animal trajectories |
| 0.30-rad adjacent-frame rotation guard | A numerical discontinuity detector at the selected timestep | A biological angular-velocity limit; at 60 Hz it corresponds to 18 rad/s, which is only a unit conversion |
| Stance-anchor error | The rendered dactyl follows the simulation's latched world-space anchor | Real substrate contact, normal force, friction, load sensing or proprioceptive control |
| Alternating support-group phase | The controller implements the selected broad tetrapod grouping | Empirical phase distributions, duty factors or load-dependent gait transitions |

Accordingly, retain these gates as implementation regressions, but do not report them as biological pass/fail results. Their thresholds remain provisional engineering values until measurement uncertainty, body-size normalization, acquisition rate and published tracking error justify them.

### Independent biological evidence required

- **Dynamic joint kinematics:** Vidal-Gadea et al. (2008) Figure 1 provides one representative L4 leading-leg trace at 30 fps. TC/CB angles are inferred from landmark displacement; distal angles are measured directly. It is a digitisation candidate, not a population-level reference corpus.
- **Leading/trailing and load dependence:** Schreiner (2004) reports 3D motion analysis and load-dependent MC excursions, return-stroke angular velocity, swing duration and PD strut/thrust role. The current repository record contains abstract-level results; exact numerical extraction remains pending from the thesis figures/tables.
- **Sensory contact:** Libersat et al. (1987) report dactyl force-sensitive receptor firing during stance and silence during swing. Bévengut et al. (1986) specifically report contact-sensitive afferents in the terminal segment of the last walking-leg pair associated with walking/swimming mode selection. These do not justify applying one identical sensory threshold to all legs.
- **BM:** retain anatomical ROM and resting-posture contribution. The absence of BM from the cited representative dynamic traces does not prove that it is stationary. A cyclic BM command remains an unvalidated model assumption.
- **Leg-pair scope:** *Carcinus* L5 is shorter/wider and specialized for swimming; it must not be silently treated as an ordinary copy of L2–L4 in all behavioural contexts.

No test using targets, anchors, gait phases or thresholds generated by the simulation itself may independently validate the biological assumptions used to generate them. Biological validation requires held-out, independently measured observations with source provenance, coordinate registration and uncertainty.


## Support-preserving reach correction

Foothold reach correction is not allowed to silently substitute a different terrain surface. The terrain index returns the exact registered mesh identity with each downward hit; the crab target pipeline retains that identity while testing a projected point. A projection is accepted only when it still intersects the same mesh. If it intersects another mesh, sand fallback, or no registered surface, the original contact target is retained and any resulting IK residual remains visible to the existing diagnostics.

Registered elevated supports are not horizontally projected by the active distal-chain reach clamp. This deliberately favours an honest unreachable-contact result over a visually plausible but physically unrelated contact. It does **not** make the limb capable of reaching the support; bounded same-surface foothold candidate search remains a separate future step.

The identity comparison is geometric implementation evidence only. It does not establish friction, load-bearing capacity, stability margins, or biological climbing competence.

### Bounded same-support landing selection

At swing commitment, an out-of-reach target on an explicitly registered walkable mesh may trigger a deterministic search over a small fixed neighbourhood on that exact mesh. A candidate must lie within the active merus-to-dactyl reach sphere; the nearest valid candidate is selected. The search is not run during stance or intermediate swing frames. If no candidate qualifies, the original target and resulting IK residual are retained. The adjacent-surface rejection tests establish mesh identity, not successful climbing: actual dactyl-tip contact, support-group availability, body clearance, and multi-frame recovery still require integration and browser verification.

## Runtime reconciliation — 13 December 2026

Production crab walking legs now instantiate `CrabDlsIKSolver` (`createIKSolver(this.skeleton, 'dls', ...)`) on the seven-frame `TC/CB/BM/MC/CP/PD` chain using `CRAB_IK_OPERATIONAL_LIMITS` (`TC` polar `[0, 0.34]`), side-aware horizontal hinge neutrals, nonsingular `(u, v)` socket coordinates (with Euclidean temporal disk clamping and verified `<= 1` angular-speed operator norm), and `solveBoxConstrainedQuadraticIterative`. All unchanged thresholds (`0.08`, `0.30`, `0.25`, `1e-5`, `1e-6`) remain intact. Local verification establishes **79/80 test files passing (613/615 tests)**, with `tests/crab_behavior.test.ts` (18/18), `tests/articulation.test.ts` (15/15), `tests/crab_target_pipeline_diagnostic.test.ts` (3/3), `tests/crab_jacobian_qp.test.ts` (10/10), `tests/crab_hinge_coordinates.test.ts` (14/14), `tests/joint_limited_workspace.test.ts` (10/10), `tests/crab_qp_temporal_sweep.test.ts` (10/10, covering `foraging`/`eating`/`retreating` across `1/30`, `1/60`, `1/120` s plus full 7-DOF `full-seven-frame-chain` workspace audit), and 26/28 assertions in `tests/crab_locomotion_spec.test.ts` passing (including descending leg, stance anchor, temporal continuity, all five heading fixtures, and contralateral mirror symmetry).

Under the Stop Rule (do not widen ROM or silently move targets), two contract conflicts remain explicitly open and **Gate D / release acceptance remain blocked**:
1. **Full-cycle workspace deficit (`crab_locomotion_spec.test.ts:957`, residual `0.3769 > 0.08`):** `constrainTargetToActiveChain` clamps only outer reach (`<= 1.515`) while `homeLocal = 0.88 * bind` plus lateral `stride = ±0.175` places leading-side lifted gait targets at inward `X = -0.90..-0.92`, inside the joint-limited inward reach wall (`max X = -1.2057` under `TC polar <= 0.34` and upward-skewed `CRAB_HINGE_LIMITS`). Exhaustive constrained multi-start solves confirm global minima of `0.1820..0.2758`.
2. **Proximal rest-knee silhouette vs. active `TC`/`CB` solve (`crab_locomotion_spec.test.ts:397`, `rise = 0.3832 > 0.1906`):** the pure bind pose satisfies `rise / horiz = 0.2359 < 0.25`, whereas solving frame-0 elevated ground targets (`renderer.update(1 / 60)`) with active proximal hinges saturates `MC`/`PD` downward and lifts `CB`/`TC_v` (`0.505..1.242`).

