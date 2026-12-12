---
title: "Crab locomotion: literature-derived specification"
abstract: "This specification organises literature-derived requirements for sideways-walking brachyurans, prioritising direct shore-crab evidence and explicitly separating comparative taxa from direct measurements."
domain: biomechanics
tags: ["crab locomotion", "literature review", "brachyura", "gait"]
authors: []
authorshipStatus: unknown
implementationStatus: not-assessed
evidenceClass: not-assessed
lastReviewed: null
relatedEntries: []
references: []
---

# Crab locomotion: literature-derived specification

**Reference taxon:** sideways-walking brachyuran, primarily *Carcinus maenas*.
**Non-goal:** claim that this specification validates the separate hermit-crab approximation.
**Primary source index:** [reference/literature/README.md](https://github.com/zharia/UEWS_experiments_hyperdimensional_boids/blob/main/reference/literature/README.md). Machine-readable bibliography: [crab-locomotion.bib](https://github.com/zharia/UEWS_experiments_hyperdimensional_boids/blob/main/reference/literature/crab-locomotion.bib).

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

The sources and their limits are listed in [reference/literature/README.md](https://github.com/zharia/UEWS_experiments_hyperdimensional_boids/blob/main/reference/literature/README.md).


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

The crab rig uses constrained CCD on the terminal dactylus/propodus/carpus chain plus the horizontal merus/BM hinge. TC and CB remain fixed, preserving the elevated support thigh while BM permits bounded horizontal knee repositioning. Constrained FABRIK failed the current crab rig's target convergence and temporal continuity tests. This is an empirical implementation decision; the locomotion literature does not prescribe a particular inverse-kinematics algorithm. FABRIK remains vendored and available for future comparative work.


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






## Mechanical joint ROM and gait excursion

Vidal-Gadea et al. (2008), Table 3, report total joint ranges of motion for *Carcinus maenas*: TC 123° ± 24°, CB 138° ± 15°, BM 26° ± 6°, MC 123° ± 22°, CP 79° ± 11°, and PD 151° ± 11°.

The runtime hinge limits use the measured total ROM for CB, BM, MC, CP and PD, with the negative extension allocation retained as an explicit bind-pose modelling assumption. The paper reports total widths, not absolute endpoints relative to this rig's bind pose. The TC reference value remains metadata because the current authored ball-socket constraint uses a limited polar cone [0, 0.34] rad about the bind direction; the measured TC ROM must not be mistaken for a polar limit.

These limits define the mechanically permitted joint range, not the motion a leg should traverse on every step. Normal gait remains a smaller, target-driven trajectory. The swing interval is separately bounded to 0.38–0.44 of the gait cycle, with stride-dependent per-leg variation.


## Bounded stride variation

The active swing fraction is clamped to 0.40–0.44 of the gait cycle. Per-leg stride scaling is correspondingly bounded to 0.94–1.06, keeping the stance travel discrepancy below 0.011 simulation units while retaining distinct limb amplitudes. The per-leg phase offsets remain independent, so reducing amplitude variation does not synchronize ipsilateral limbs.

## 6. Load- and leg-role-dependent joint function

Schreiner (2004) reports 3D motion-analysis reconstruction of freely walking crabs. For *Carcinus maenas*, the repository abstract reports greater trailing than leading MC excursions on land, faster return-stroke angular velocities on land than underwater, and shorter swing duration under loaded conditions. It also reports that PD supports body weight as a strut during locomotion but acts as a thrust generator in trailing legs on land.

Consequences for the model:
- The controller must derive leading/trailing role from direction of travel, not from a permanent left/right label.
- MC excursion and return-stroke velocity may depend on role and loading condition.
- PD cannot be assigned one universal motor trajectory. Its model role must distinguish load-bearing support from active thrust.
- Swing duration must be allowed to respond to load; the existing fixed swing-fraction envelope is an engineering bound, not a biological invariant.
- These results are currently available in the repository as abstract-level evidence. Numerical effect sizes, sample sizes, uncertainty and per-leg trajectories remain unavailable until the thesis figures/tables are extracted.

Do not silently transfer these findings to hermit crabs, *Libinia*, or every leg pair of *Carcinus*. In particular, the posterior-most *Carcinus* leg (L5) is morphologically shortened/widened and specialized for swimming in Vidal-Gadea et al. (2008); its walking and swimming roles need separate treatment.

## 7. Contact sensing and locomotor-mode selection

Libersat et al. (1987) report dactyl force-sensitive receptors active during stance and silent during swing, with receptor responses differing by receptor location and leading/trailing use. Bévengut et al. (1986) report contact-sensitive afferents in the terminal segment of the last walking-leg pair and an association between support contact and walking versus swimming mode selection; stimulation of those afferents during swimming inhibited swimming.

These findings justify distinguishing at least four state variables in the model: geometric substrate contact, mechanical load, sensory/contact signal, and locomotor mode. A latched world-space stance anchor represents none of these by itself; it is only a kinematic constraint. A minimal contact proxy may be used as an explicitly simplified controller input, but it must not be described as force sensing or a reproduced neural mechanism. The 1986 last-pair result must not be generalized to identical thresholds or sensory roles across all legs.

## 8. BM: posture evidence versus cyclic gait evidence

Vidal-Gadea et al. (2008) measure BM anatomical ROM and include BM in the resting-stance joint-angle analysis (Figure 8). Their representative L4 leading-leg dynamic trace (Figure 1) plots TC, CB, MC, CP and PD but not BM; Clarac & Coulmance (1971) report CB/MC/PD dynamic angles; Dewell & Belanger (2008) describe five walking-output joints without listing BM. This evidence does not establish that BM is immobile during gait. It does establish that the current BM solver freedom is not independently justified as a cyclic biological actuator by the cited dynamic datasets. Numerical solver participation is not equivalent to muscle activation or a cyclic motor command.

Retain BM in the anatomical skeleton, retain its measured total ROM, and retain its contribution to resting posture. Treat BM as a posture/orientation coordinate rather than a demonstrated cyclic gait actuator as a **testable hypothesis** only. The test-only three-coordinate versus four-coordinate QP ablation measures sensitivity to BM freedom under the current synthetic targets; neither result can decide biological function.

## 9. Validation claim hierarchy

1. **Implementation verification:** topology, coordinate transforms, segment lengths, joint-bound enforcement, deterministic replay and solver convergence against supplied targets.
2. **Literature-informed kinematic comparison:** digitised representative traces and posture/ROM observations, with source-specific acquisition and measurement limitations.
3. **Biological validation:** held-out, independently measured trajectories and contact/phase observations, registered to an independent anatomical frame with uncertainty.
4. **Neuromechanical validation:** force-resolved contact, muscle activation or sensory-response evidence and a model capable of representing those quantities.

Passing a lower tier does not imply passing a higher tier. Current software tests are tier 1; no existing procedural-anchor test qualifies as tier 3 or 4.

## 10. Gait coordination evidence and scope

The Schreiner (2004) LSU thesis abstract reports that all four studied crab species predominantly used an alternating tetrapod gait during lateral walking. In *Libinia emarginata* walking forwards, a 4-3-2-1 metachronal sequence was reported across load conditions. The abstract also reports a significant shortening of swing duration under loaded conditions in *Uca pugilator*, *Sesarma mederi* and *Carcinus maenas*. These are species- and direction-conditioned observations, not a universal crab gait law.

The evidence currently available for this project is the thesis repository abstract, not a digitised extraction of the underlying trials. The repository record identifies the work as a 2004 LSU M.S. thesis and gives the unrestricted thesis URL as `https://www.etd.lsu.edu/docs/available/etd-06092004-130835/unrestricted/Schreiner_thesis.pdf`; that legacy endpoint was not retrievable during this review. Accordingly, do not encode the abstract's qualitative gait labels as exact phase offsets, duty factors, or per-leg trajectories.

Implementation implications:
- Keep lateral alternating-tetrapod coordination as a literature-supported candidate pattern for *Carcinus*, not as a fixed invariant across all directions, species, speeds, or loads.
- Do not transfer the *Libinia* forward 4-3-2-1 sequence to *Carcinus* lateral walking.
- Load-conditioned swing-duration changes should be represented as a testable controller dependency, but the abstract does not provide a numerical response curve.
- Leading/trailing leg role is a body- and travel-frame relation; it is not synonymous with left/right or a permanent leg index.
- Future gait validation must compare observed footfall events and phase relationships against independently digitised data. A procedural oscillator's own phase assignments are not a validation oracle.

**Evidence status:** qualitative abstract-level gait evidence only. The numerical thesis figures, trial counts, uncertainty, speed conditions and individual leg trajectories remain unextracted. Source record: `https://repository.lsu.edu/gradschool_theses/1349/`.

**Ablation interpretation caveat:** the test-only BM-active versus held-BM QP comparison forks each phase from that phase's captured production CCD pose. Its held condition freezes BM at the captured phase-specific value, not at one common neutral/rest angle. It therefore tests only the marginal value of *additional BM adjustment during QP refinement*, conditional on the existing pose. It does not test the necessity or biological validity of the runtime BM pose trajectory. The observed near-equality of residuals cannot justify either deleting BM from the solver or declaring BM posture-only. A common-reference-angle condition would be a useful additional numerical sensitivity experiment, but independent BM-resolved gait observations remain necessary for biological inference.

## Correction: proximal outwardness is not a distal-foot invariant (12 December 2026)

A previous acceptance gate incorrectly required every shore-crab dactyl home point to remain laterally and longitudinally outward from its coxa socket, with monotonically increasing body-centred radius. This conflated proximal limb emergence with distal foot placement. A crab leg is a multi-jointed appendage: its dactyl can sweep fore/aft, move beneath or inward relative to its socket, and occupy different positions during stance and swing. There is no biological basis for an eight-ray constraint on distal endpoints.

The production gait no longer adds a permanent side-dependent outward offset to each swing landing/lift-off target. Lateral stance width is established by the articulated resting limb and planted contacts; walking stride is applied along the body-relative travel axis. Stance anchors remain fixed in world space while planted, and swing trajectories interpolate between committed contact points.

Vidal-Gadea et al. (2008) measured contralateral dactyl spacing as stance width and each dactyl's anterior-posterior displacement from the centre of mass. Their results describe *Carcinus* as having an elliptical dactyl arrangement elongated in its preferred sideways direction. They explicitly describe *Carcinus* legs as less radial than *Libinia* and less parallel than *Procambarus*. The single-leg trajectory in Figure 1B is time-varying, with distinct stance and swing phases. Thus the evidence supports a broad, species-specific support envelope and articulated foot trajectories, not persistent radial extension of each distal foot.

**Revised mandatory acceptance sequence:**
1. Check attachment topology, segment dimensions, proximal joint axes and joint limits independently.
2. Check the reachable workspace of the complete chain without requiring distal radial monotonicity.
3. Check stance-anchor immobility, swing continuity, terrain contact and inter-leg collision/clearance.
4. Check the whole-animal dactyl support envelope in a defined resting pose; measure lateral stance width and fore-aft spread relative to the COM rather than relative to each coxa.
5. Check gait trajectories separately by leading/trailing role and phase; allow distal fore/aft and lateral excursions consistent with the measured locomotor mode.
6. Inspect the rendered animal at the exact tested commit.
7. Treat numerical biological claims as provisional until source coordinates, taxon, leg pair, locomotor mode, coordinate frame and measurement uncertainty are recorded.

These tests are engineering acceptance criteria unless explicitly tied to independent observations. Procedural home targets, solver convergence and latched anchors are never independent biological reference data.
