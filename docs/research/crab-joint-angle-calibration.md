# Crab Joint-Angle Calibration: Neutral, ROM and Preferred Posture

**Status:** design contract; current runtime is documented, but the proposed calibrated posture model is not yet implemented.  
**Reference taxon:** *Carcinus maenas* (brachyuran shore crab).  
**Workstream:** CRAB-W, principally CRAB-1.3 and CRAB-2.1.

## 1. The quantities must remain separate

A joint's neutral coordinate is not assumed to be halfway between its permitted endpoints. Four concepts are represented independently:

1. **Anatomical neutral,** \(\theta_n\): the chosen reference configuration of the joint in a documented anatomical or model bind frame. It is a coordinate reference, not necessarily the animal's most common posture.
2. **Anatomical range of motion (ROM):** the measured or inferred lower and upper excursions available about a specified reference, with taxon, leg, plane, loading and measurement convention recorded.
3. **Operational solver envelope:** the subset of ROM admitted by a particular controller or task. It may be narrower for stability, reachability or support, but must not be reported as anatomical ROM.
4. **Preferred operating posture,** \(\theta_p\): a context-dependent target or distribution during standing, stance, swing, climbing or recovery. It may vary with gait phase, speed, substrate and load.

For a reference angle \(\theta_n\), represent asymmetric excursions as:

\[
\theta_{min}=\theta_n-\Delta_-,
\qquad
\theta_{max}=\theta_n+\Delta_+
\]

There is no requirement that \(\Delta_- = \Delta_+\), and no requirement that \(\theta_n=(\theta_{min}+\theta_{max})/2\). The interval midpoint is a derived geometric statistic only.

The preferred posture is independent:

\[
\theta_p=f(\phi, v, L, S, R, \ldots)
\]

where \(\phi\) is gait phase, \(v\) speed, \(L\) loading, \(S\) substrate state and \(R\) limb role/context. Until supported by measurements, this function is a controller design hypothesis, not a biological fact.

## 2. What the current source actually encodes

The runtime currently declares CRAB_HINGE_LIMITS as asymmetric offsets around the chosen bind-neutral coordinate. The solver converts these excursions into its own angular coordinate convention: vertical-plane hinges use neutral 0 rad; horizontal-plane hinges use neutral 3π/2 rad. These solver coordinates must not be confused with Three.js Euler angles or absolute anatomical joint angles.

| Articulation | Current negative excursion | Current positive excursion | Interval midpoint relative to bind neutral |
|---|---:|---:|---:|
| CB / basiischium | −6.88° | +131.12° | +62.12° |
| BM / merus | −11.46° | +14.54° | +1.54° |
| MC / carpus | −20.05° | +102.95° | +41.45° |
| CP / propodus | −13.75° | +65.25° | +25.75° |
| PD / dactylus | −10.31° | +140.69° | +65.19° |

The total widths correspond to the ROM values attributed in source comments to Vidal-Gadea et al. (2008), Table 3: CB 138°, BM 26°, MC 123°, CP 79° and PD 151°. The source provides the widths, but the current endpoint allocations are hand-authored offsets. The table therefore describes the present implementation, **not measured absolute flexion/extension endpoints**.

CRAB_IK_OPERATIONAL_LIMITS narrows CB to ±0.12 rad and BM to ±0.20 rad; MC, CP and PD currently retain their configured full interval widths. This is an engineering operating envelope, not evidence that the animal routinely uses those ranges.

CRAB_REST_ANGLES currently stores coxa, merus, carpus and dactylus geometric parameters used when constructing segment offsets and mesh orientations. They are not a complete set of measured joint preferred angles, nor are they a dynamic posture objective.

The production controller solves distal foot targets using constrained CCD. It does not currently expose a separate per-joint preferred-angle objective or load-conditioned posture distribution. Consequently, the solver's result is primarily determined by target geometry, chain configuration, iteration history and hard constraints. Do not describe the current rig as balancing joints around a biologically calibrated preferred posture.

## 3. Evidence classification

Every joint parameter must carry one of these evidence labels:

- **Measured:** directly reported or digitised from a source, with exact taxon, leg, context, landmark and source locator.
- **Derived:** calculated from measured quantities with the transformation and uncertainty recorded.
- **Comparative:** measured in another species or appendage and used only with an explicit transfer rationale.
- **Mechanical:** follows from a declared geometric or mechanical model, not direct biological observation.
- **Heuristic:** selected for numerical stability, visual plausibility or controller behaviour; it must remain visibly labelled as such.

A published total ROM width does not, by itself, identify the neutral pose or the split between negative and positive excursions. Nor does a model bind pose prove that a real animal's anatomical neutral coincides with it. Where a paper reports only total excursion, retain the total width as measured and mark endpoint allocation as unknown or heuristic.

## 4. Proposed canonical joint record

The eventual source-of-truth schema should represent at least:

| Field | Meaning |
|---|---|
| jointId, species, legPair, side | Anatomical identity and scope |
| coordinateFrame, axis, plane, handedness | Explicit joint coordinate convention |
| bindPose / neutralCoordinate | Reference configuration and its provenance |
| rom.minimum, rom.maximum | Anatomical endpoints or asymmetric excursions |
| rom.evidence, rom.uncertainty | Evidence class, source locator and uncertainty |
| operational.minimum, operational.maximum | Task/controller-specific bounds |
| preferredPosture | Context-conditioned target or distribution, if evidence supports it |
| preferredPosture.provenance | Measured, derived, comparative or heuristic classification |
| validationFixtures | Tests that exercise the frame, bounds and posture behaviour |

Do not duplicate the same values independently across joints, podomeres, articulations, solver descriptors and tests. Until the canonical schema exists, tests must explicitly identify which representation they validate.

## 5. Solver implications

Hard limits answer “where may the joint go?” A posture objective answers “which valid configuration is preferred?” These are different optimisation terms.

A candidate asymmetric posture penalty is:

\[
E_p(\theta)=
\begin{cases}
w_-(\theta-\theta_p)^2,&\theta<\theta_p\\
w_+(\theta-\theta_p)^2,&\theta\geq\theta_p
\end{cases}
\]

with independent weights \(w_-\) and \(w_+\). This can express a directional preference without shrinking anatomical ROM. A phase-conditioned target or distribution is preferable to a single static target when empirical trajectories become available.

This equation is a proposed model, not current CCD behaviour. The vendored JCHinge does use the interval midpoint once to select the nearest unwrapped representation of the first requested angle when no previous angle exists. That is a numerical branch-selection rule for a circular coordinate; it is not a physical neutral, a preferred posture, or an optimisation target. Subsequent samples unwrap around the previous constrained angle. Before integrating a soft joint objective, establish whether the chosen solver can incorporate it without post-editing solved transforms or violating terminal contact. Candidate approaches include a constrained optimisation adapter, a null-space/posture term, or a deterministic secondary objective applied within the solver iteration. Any approach must preserve joint limits, mirrored-frame invariants, target convergence and temporal continuity.

A static preference should not overpower stance contact. If contact is authoritative, the solver must first satisfy the contact task within tolerance; posture preference should resolve redundant degrees of freedom or trade-offs only where the kinematics permit.

## 6. Required calibration and falsification sequence

1. **Frame calibration:** establish bind-neutral coordinates from actual bind matrices for all active hinges, both sides and all leg pairs.
2. **Endpoint calibration:** determine whether each source reports total ROM, directional endpoints or excursions from a defined neutral. Record unknown endpoint allocation as unknown; do not invent symmetry.
3. **Posture evidence:** extract stationary and locomotor joint trajectories where available, separated by leg pair, leading/trailing role, speed and substrate.
4. **Operational envelope:** justify any narrower controller limits against reachable footholds and support stability; retain full anatomical ROM separately.
5. **Solver tests:** verify interior-angle preservation, both endpoint clamps, wrapped-interval continuity, mirrored equivalence and no discontinuous branch changes.
6. **Behavioural tests:** compare joint trajectories and foot-contact residuals across phase, speed, loading and terrain. Keep contact and temporal acceptance thresholds unchanged.

The immediate next experiment is a controlled signed-angle sweep for each actual hinge constraint: perturb the bind direction to known positive and negative angles, pass it through the solver's constraint operation, and verify the measured solver angle and clamp endpoint. This tests coordinate semantics; it does not validate biological ROM.

## 7. Acceptance criteria

- Neutral, anatomical ROM, operational envelope and preferred posture are distinct fields and concepts.
- A ROM width is never silently converted into symmetric endpoints.
- No interval midpoint is used as a neutral or preferred posture by default.
- Every endpoint allocation has provenance or is explicitly labelled heuristic/unknown.
- Preferred posture remains independent of hard limits and is not invented in the absence of empirical data.
- Solver tests exercise signed excursions and both endpoints in the actual mirrored bind frames.
- Contact convergence and temporal continuity remain independent acceptance gates.

## References

- Vidal-Gadea, A. G., Rinehart, M. D. & Belanger, J. H. (2008). *Skeletal adaptations for sideways walking in the American lobster and green crab*. Journal of Experimental Biology. The project currently cites Table 3 for total joint ROM widths; exact endpoint conventions must be checked against the paper before assigning absolute directional limits.
- IK-threejs vendored implementation, vendor/ikthree/js/IKSolver.js: JCHinge defines the solver's internal angular reference and wrapped interval behaviour. This is implementation provenance, not biological evidence.


## 8. CI #224: joint-space feasibility is now the immediate calibration question

The requested-versus-applied hinge instrumentation in Simulation CI #224 shows that the same scalar radial reach margin can conceal a target outside the actual joint-limited workspace. In the diagnostic pose, unconstrained CCD reaches all eight targets to within 0.03 units, while constrained residuals are approximately 0.025–0.046 on side -1 and 0.141–0.162 on side +1. The limiting hinge also differs by side: PD/dactylus initially clamps at its lower endpoint on side -1; MC/carpus persistently clamps at its lower endpoint on side +1. See the [runtime baseline report](crab-runtime-baseline.md#11-requested-versus-applied-hinge-diagnostics--simulation-ci-224) for the raw values and CI record.

This does not justify shifting the neutral or widening either interval. It establishes that endpoint calibration cannot be separated from task feasibility: the controller must be tested against the reachable set induced by the complete chain, not merely a sphere whose radius is the sum of segment lengths.

The next calibration experiment must therefore map the constrained workspace with controlled target sweeps, holding body transform and terrain fixed. A separate minimal CCD test must determine whether the vendored solver composes its local correction quaternion in the correct frame when the parent is rotated. Until those experiments discriminate between geometry, endpoint allocation and solver-frame composition, retain the current biological ROM metadata as provisional and do not tune it to make the locomotion tests pass.



## 9. CI #235: frame-composition candidate changes the mirrored residual pattern

The production CCD local-frame composition candidate was exercised in [Simulation CI #235](https://github.com/zharia/UEWS_experiments_hyperdimensional_boids/actions/runs/48806826760). The isolated rotated-parent regression passed, but the gait suite still failed. Constrained residuals improved on side +1 (approximately 0.013–0.038) and worsened on side -1 (approximately 0.161–0.292); the side -1 diagnostic repeatedly saturated MC/carpus and, on the outer pair, PD/dactylus. This is evidence that the composition change materially affects the solve, not evidence that the remaining endpoint allocations are biologically wrong.

Keep the CCD composition as a candidate pending a matched mirrored-target sweep. That fixture must reflect parent transforms, joint axes, bind frames and target coordinates together, then compare residuals and requested/applied hinge angles under the same solver configuration. A mere sign flip of one angle is not a sufficient mirror test. Do not adjust ROM endpoints, bind-neutral values or operational limits to conceal the asymmetry. See [runtime baseline §12](crab-runtime-baseline.md#12-production-ccd-frame-composition-candidate--simulation-ci-235).


## 10. Production mirror-equivalence remains untested

Simulation CI #238 passed the isolated rotated-parent CCD test for both original and reflected hierarchies (2/2), but the production rig still exhibits a large side difference: constrained residuals are 0.161–0.292 on side -1 and 0.013–0.038 on side +1. This is not evidence of biological left/right asymmetry. The fixture currently verifies two target reaches, not equality of the complete transformed solved poses under reflection.

The next diagnostic should instrument corresponding production hinges and compare reflected local/world axes, bind/current quaternions, interval endpoints, requested/applied angles and terminal residuals. Find the first divergent articulation in chain order. Preserve the measured ROM widths and current operational limits until that divergence is explained. Runtime baseline §13 records CI #238 and the exact failures.
