# Crab locomotion: literature-derived specification

**Reference taxon:** sideways-walking brachyuran, primarily *Carcinus maenas*.
**Non-goal:** claim that this specification validates the separate hermit-crab approximation.
**Primary source index:** [reference/literature/README.md](../reference/literature/README.md). Machine-readable bibliography: [crab-locomotion.bib](../reference/literature/crab-locomotion.bib).

## Evidence hierarchy

1. Direct *Carcinus maenas* locomotion and neuromuscular recordings (Clarac et al., 1987; Libersat et al., 1987).
2. Direct comparative brachyuran anatomy and gait evidence (Vidal-Gadea et al., 2008; Herreid & Full, 1988).
3. Decapod sensory/reflex mechanisms (Zill et al., 1985; Bush et al., 1978; Cattaert & Edwards, 2017).
4. Comparative taxa and broader arthropod syntheses (Jamon & Clarac, 1997; Chapple, 2012; Nirody, 2023).

A result from crayfish, lobster, hermit crabs, or swimmerets is comparative evidence, not a direct measurement of the shore-crab gait.

## Biological requirements

### 1. Alternating support coordination, not cloned limbs

- Preserve the two broad brachyuran tetrapod support classes: L2/L4/R3/R5 and L3/L5/R2/R4.
- Adjacent ipsilateral walking legs alternate their principal support/swing roles.
- Do not require exact phase locking inside a support class. Phase, stride amplitude, swing height and duty factor may vary between limbs.
- A fixed left/right label is not a permanent leading/trailing identity. Determine leading/trailing roles from the crab's travel direction.
- A forward-walking metachronal wave is not the default for a sideways-walking *Carcinus*-like crab.

### 2. Leading and trailing legs have different mechanics

- Leading legs perform a less forceful pull; trailing legs provide the principal propulsive push.
- The swing/return stroke and stance/power stroke must not be identical mirrored curves with only a sign change.
- The current kinematic model must expose a direction-relative leading/trailing role and allow distinct stride excursion, joint sequencing and contact-load response.
- Chelipeds are not to be treated as ordinary walking legs.

### 3. Contact and proprioceptive coupling

- The dactyl is the terminal substrate-contact structure.
- Contact/load state is meaningful during stance; it is not merely a target-height test.
- A contact transition can influence the leg's own phase and neighbouring legs. This coupling must be bounded and deterministic in the simulation.
- A planted stance anchor must not slide when the body advances.
- A leg must not remain stuck in swing or stance after its contact/phase state has changed.

### 4. Joint sequencing and anatomy

- Preserve six serial podomeres and the TC/CB/BM/MC/CP/PD joint sequence in the articulated shore-crab model.
- Keep the alternating horizontal/vertical joint-plane structure already specified in the anatomy contract.
- Distal joint limits must be expressed in the IK solver's actual bind-frame angular convention. A zero-crossing hinge interval must be encoded as a wrapped interval in [0, 2π), not as a negative lower bound.

### 5. Cautious but non-robotic motion

- Swing must have finite, continuous position and velocity at lift-off and touchdown.
- Per-leg timing differences must be stable for a given animal identity, not frame-random.
- Motion must remain non-uniform without stop-start discontinuities or reversals.
- The model may use modest deterministic phase and amplitude dispersion; it must label these as modelling choices unless a paper reports the corresponding measured values.
- A slower gait must remain distance-coupled to body travel or otherwise compensate stance displacement; slowing oscillator phase independently of body translation causes foot sliding.

## Quantitative project gates

| Requirement | Testable gate | Basis |
|---|---|---|
| Tetrapod support groups | Group centres remain separated by approximately half a cycle; within-group phase dispersion bounded to ±0.11 cycles | Herreid & Full (1988), Barnes pattern summarized therein |
| Limb individuality | Different legs on a support class have non-identical phase, stride and swing profiles; stable across repeated calls | Sensory-feedback and inter-leg variability evidence; exact range is a project parameter |
| Leading/trailing asymmetry | Role derived from travel direction; trailing stance can express greater propulsive excursion/load than leading stance | Clarac et al. (1987); Libersat et al. (1987) |
| Contact gating | Swing/stance transitions preserve continuity; stance target remains world-fixed | Libersat et al. (1987); Zill et al. (1985) |
| Neighbour coupling | Perturbing one leg's contact state can produce a bounded change in adjacent-leg timing/stance state | Libersat et al. (1987); Cattaert & Edwards (2017) |
| Joint branch stability | Solver-facing hinge bounds lie in [0, 2π); no full-range single-frame joint flips | IK-threejs solver contract + kinematic acceptance |
| Temporal stability | No unexplained target reversal, phase discontinuity, contact teleport or solver branch switch over seeded gait cycles | Project verification contract |

The ±0.11-cycle phase-dispersion limit is a deliberately conservative implementation envelope chosen to make limb individuality measurable while retaining distinct support groups. It is **not** presented as an experimentally measured *Carcinus* distribution.

## Known implementation gaps

The current controller is a kinematic approximation. It does not simulate receptor firing, muscle activation, force/torque balance, or a neural central pattern generator. The contact-feedback requirements above are therefore behavioural acceptance targets for a bounded hybrid controller, not a claim that the code reproduces crustacean neurophysiology.

The prior per-leg variation hash was strongly correlated across adjacent pair indices, causing same-side legs to receive nearly identical phase offsets. This has been corrected with a 32-bit avalanche finalizer and wider bounded phase dispersion.

The prior vertical hinge conversion passed a negative lower angle to a solver expecting [0, 2π). The solver-facing lower bound is now wrapped, preventing the zero-crossing interval from being interpreted on the wrong branch.

## Verification policy

A code change is not compliant merely because the specification has been written. Compliance requires:
- unit tests for deterministic, decorrelated phase profiles and alternating support classes;
- full-cycle stance/swing and planted-contact tests;
- per-joint angle and segment-length checks;
- seeded adjacent-frame joint-rotation tests;
- exact-commit CI pass;
- browser visual inspection of the rendered gait.

The sources and their limits are listed in [reference/literature/README.md](../reference/literature/README.md).


## IK solver implementation note

The CCD/CCD implementation is vendored from upstream IK-threejs commit `7898f4a82c86adf5968d62b807b55e8884c6a29d`. The audit found an impossible hinge-axis singularity condition (`dot < -0.9999 && dot > 0.9999`) and an omitted-iteration configuration path that assigned NaN. Both are patched in `vendor/ikthree/js/IKSolver.js`; provenance and exact changes are recorded in `vendor/ikthree/NOTICE.md`. This patch is independently testable and does not replace the upstream CCD or CCD algorithms.


## Solver-selection compliance

The crab walking rig must use the documented constrained CCD chain solver. The runtime constructor previously selected CCD despite the architecture document specifying CCD; this discrepancy is corrected and guarded by a test of the instantiated solver class. CCD remains available as an alternative in the generic solver factory but is not the crab walking-leg solver.


## Implementation compliance ledger

This ledger distinguishes a literature-derived requirement from a feature that is actually present in the runtime. “Specified” is not synonymous with “implemented” or “verified”.

| Requirement | Current implementation state | Evidence / outstanding work |
|---|---|---|
| Alternating brachyuran support groups | Implemented as two support classes with deterministic phase dispersion | `getCrabLegGaitProfile`; gait-group regression tests |
| Non-identical limb timing and amplitude | Implemented using separate identity-derived hash channels for phase, stride, swing and duty factor | Gait-profile tests check support separation and ipsilateral phase differences |
| Leading/trailing motor asymmetry | **Not yet implemented** | Current gait reverses a common stride direction; it does not yet assign direction-relative leading/trailing roles with distinct power/return stroke mechanics |
| Dactyl contact and load feedback | **Not yet implemented as a sensory controller** | Stance anchors and terrain contact exist, but gait phase is not reset or modulated by a measured contact/load signal; no inter-leg reflex model is present |
| World-fixed stance | Implemented in the target state machine; exact contact convergence remains a release gate | Stance-anchor and terminal-effector tests; latest exact-commit CI must pass |
| Continuous swing and touchdown | Procedural trajectory implemented; not yet biologically calibrated | Monotonic swing profile, endpoint and adjacent-frame joint tests |
| Anatomical hinge branch stability | Solver limits wrapped into [0, 2π); vendored upstream singularity guard corrected | Hinge-bound tests and seeded joint-rotation test |
| Crab solver architecture | Runtime explicitly selects constrained CCD | Solver-class regression test |
| Hermit-crab locomotion | **Unvalidated** | Separate anomuran evidence is indexed; no species-specific compliance claim is made |

### What remains before a biological-compliance claim

The next substantive locomotion increment is a bounded hybrid controller: retain the distance-coupled base oscillator, then permit contact events to adjust the local leg phase and neighbouring leg phase within explicit limits. The contact event must be derived from the solved dactyl/terrain relationship and stance-anchor error, not inferred from a foot target alone. Leading/trailing role must be computed from the crab's travel vector relative to its body frame, and the two roles must receive distinct stance/power-stroke kinematics. Those changes require dedicated perturbation tests: vary one leg's contact/load state and verify the expected, bounded response in its neighbours without phase lock or target teleport.

Until those gates exist and pass, the correct claim is **literature-informed kinematic approximation**, not a biologically validated crab locomotion model.


## Production solver selection

The crab rig uses constrained CCD as the production solver pending measured acceptance. Constrained FABRIK failed the current crab rig's target convergence and temporal continuity tests. This is an empirical implementation decision; the locomotion literature does not prescribe a particular inverse-kinematics algorithm. The FABRIK implementation remains vendored and available for future comparative work.


## Distal IK chain boundary

The production solver must solve the distal dactylus/propodus/carpus chain against the terminal dactyl tip while preserving the carpus as a proximal anchor. The coxa, basiischium and merus support-thigh geometry must not be allowed to collapse in response to distal foothold error. The anatomy still exposes all six podomeres and six articulations; this is a kinematic solver boundary, not an assertion that the proximal joints are anatomically fused.


### Empirical PD range correction

Vidal-Gadea et al. (2008), Table 3, report a *Carcinus maenas* propodus-dactyl (PD) range of motion of 151 ± 11°. The previous runtime limit of 1.23 rad total (about 70°) was materially narrower than this measured range and, in isolated solver tests, the PD constraint alone prevented terminal dactyl convergence. The runtime now permits a 151° total range, represented as a near-extended bind pose with 10° extension and 141° flexion. This asymmetric split is an explicit modelling assumption because the published table reports total ROM, not the two absolute endpoint angles. A regression assertion checks the solver-facing wrapped interval width.


### PD endpoint allocation

The 151° total PD ROM is not centred symmetrically. The authored dactyl bind pose is near extension, so the current model allocates approximately 10° to extension and 141° to flexion (`[-0.18, 2.46]) relative to bind. This preserves the measured total while expressing a biologically plausible near-extended rest pose. The absolute endpoint split remains a modelling assumption until directly measured for the chosen species/leg.


## Hinge-limit branch continuity

The vendored IK-threejs hinge constraint retains the previous wrapped-limit endpoint when the requested angle is within 0.12 radians of the forbidden-arc bisector. It changes to the opposite endpoint only when the requested angle clearly favours that branch. This is a continuity rule for selecting a valid constrained solution, not a temporal pose filter. The seeded adjacent-frame rotation test is the acceptance gate.


## Mirrored PD constraint frame

The PD hinge uses a shared canonical vertical-plane axis; IK-threejs transforms it through each limb's own bind frame. Isolated diagnostics did not support a global side-specific axis sign. The measured 151° ROM remains identical on both sides.


## Distal foothold reach fraction

The home foothold is positioned at 88% of the carpus-to-dactyl-tip reach, and the horizontal workspace projection uses the same 0.88 factor. This preserves a small flexion reserve while avoiding the excessive dactyl folding produced by the earlier 0.80 target fraction. The two factors must remain identical; a regression assertion guards their source-level configuration.




## Anatomical maximum ROM versus active gait envelope

Vidal-Gadea et al. (2008), Table 3, report total joint ranges of motion for *Carcinus maenas*: TC 123° ± 24°, CB 138° ± 15°, BM 26° ± 6°, MC 123° ± 22°, CP 79° ± 11°, and PD 151° ± 11°.

These values describe measured anatomical excursion, not the angle traversed during every walking cycle. They must not be copied uncritically into the IK solver as its active gait envelope. In particular, the paper's total ROM values do not establish absolute endpoints relative to this project's bind pose, nor do they establish that every joint should approach its anatomical extreme during ordinary locomotion.

The runtime therefore retains a conservative, bind-pose-relative active envelope for the proximal joints (CB ±0.12 rad, BM ±0.20 rad, MC −0.35..1.25 rad, CP −0.24..0.82 rad), with the PD interval spanning the published 151° total ROM. TC retains its authored bind-frame polar cone (0..0.34 rad); the measured 123° TC maximum remains a reference datum, not a directly supported solver azimuth limit. Extending these active limits requires species- and pose-specific evidence plus measured solver convergence, not merely the existence of a larger anatomical ROM.


## Distance-coupled gait timing and lateral stride

The stride axis is body-local X, the crab's lateral travel axis after the renderer's 90° heading offset. It is not body-local Z (fore-aft). The gait phase coefficient is derived from each species' stride length and base swing fraction:

`cycleDistance = strideLength / (1 - baseSwingFraction)`

`gaitDistanceCoefficient = 2π / cycleDistance`

Each limb's swing fraction is then derived from its own stride scale:

`swingFraction = 1 - strideScale × (1 - baseSwingFraction)`

Thus stance travel per cycle equals that limb's actual stride length. This prevents the planted foot from being dragged farther than the leg's planned step before lift-off. Shore-crab and hermit-crab stride lengths remain distinct. The regression suite verifies the distance identity for minimum, nominal and maximum stride scales, and verifies that the rendered swing displacement is lateral in body coordinates.


## Wrapped hinge continuity

The dactyl PD hinge range crosses 0 radians. The solver must treat this as a single continuous interval, not independently compare normalised angles on either side of the 0/2π branch cut. The vendored CCD hinge therefore unwraps each requested angle to the equivalent nearest its previous constrained angle before applying the limits. This preserves continuous joint motion without smoothing the pose or weakening anatomical limits.


## Full-chain IK and operational envelope

The production solver now includes all six articulations in a seven-frame effector-to-coxa chain. Full literature ROM remains in the anatomy definition; the gait solver applies a narrower operational envelope to TC, CB and MC to preserve the outward/upward support thigh while allowing the knee to reposition for lateral footholds. BM, CP and PD retain their literature-derived ranges. This is a distinction between anatomical capacity and the subset exercised by the current walking controller.
