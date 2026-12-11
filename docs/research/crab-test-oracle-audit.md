# Crab Locomotion Test-Oracle Audit

**Status: current numerical failures are implementation regressions against authored model invariants, not independent biological validation.** This audit separates what the tests actually prove from what their names or documentation might imply.

## Exact failing set

Simulation CI [#48882063190](https://github.com/zharia/UEWS_experiments_hyperdimensional_boids/actions/runs/48882063190), commit `7ab1c8da3f86ff191553f9a5b62fdb4b797d8cfc`, reported 9 failures / 566 passes / 575 tests:

| Failure | Observed | What the assertion actually measures | Oracle status |
|---|---:|---|---|
| `crab_behavior.test.ts:167`, descending-leg/contact | 0.201986 | Rendered tip versus the runtime-generated target after one renderer update | Internal kinematic regression only; also incorrectly applies one contact criterion to both shore and hermit taxa |
| Rest target convergence | 0.087491 | Rendered tip versus target produced by the authored rest-foot projection | Internal solver/target consistency; not a measured resting foot position |
| Heading 0 | 0.198240 | Rendered tip versus runtime target after four gait updates | Useful transform/solver regression; target is not independent |
| Heading π/4 | 0.226726 | Same | Same |
| Heading π/2 | 0.180352 | Same | Same |
| Heading π | 0.221622 | Same | Same |
| Heading -π/2 | 0.269271 | Same | Same |
| Temporal continuity | 0.689493 rad | Largest adjacent-frame quaternion change in a deterministic authored gait sequence | Detects a discontinuity in this controller; 0.30 rad/frame is not a measured biological velocity bound |
| Planted stance contact | 0.318888 | Actual dactyl tip versus a latched world-space anchor and target | Valid internal contact-realisation test; anchor provenance is procedural, not biological |

These are nine failed test cases, but not nine independent biological observations. The five heading cases are one parameterised test. Several failures share the same target-generation and solver assumptions.

## Provenance of the current anchors

The current anchor is not loaded from a measured animal trajectory or an independently specified foot-placement dataset.

1. At rig construction, `homeLocal` is derived from the authored bind-pose terminal foot position, measured relative to the coxa socket, then contracted by `CRAB_DISTAL_REACH_FRACTION = 0.88`.
2. In stationary/rest mode, `setGroundTarget` transforms that authored local home point into world space, samples the procedural seabed, adds a 0.025 model-unit clearance, applies obstacle projection, and projects into a radial reach envelope.
3. During swing, the landing point is generated from `homeLocal`, authored side/crouch offsets and half-stride displacement; it is then ground- and reach-projected.
4. At touchdown, `stanceAnchorWorld` is assigned from that generated `swingEndWorld`. If no swing endpoint exists, it is assigned from a newly generated ground target.
5. During stance, the target is reconstructed from the stored world anchor and the IK solver attempts to place the terminal dactyl tip there.

Consequently, anchor immobility is a legitimate software invariant, but the anchor's location is endogenous to the model. The current tests establish neither the biological correctness of the home point nor the correctness of the stride endpoint, lead/trail placement, contact timing or loading distribution.

## Threshold provenance

- **0.08 model units:** the verification contract uses this as a geometric contact tolerance. The audit documentation explicitly calls the 0.025 target clearance a numerical/rendering offset. No published dactyl tracking error, physical body-length calibration, mesh-to-world calibration or convergence study has been supplied to derive 0.08. It is therefore a provisional software tolerance, not a biological acceptance limit.
- **0.30 rad per rendered frame:** this is a hard-coded adjacent-frame quaternion-difference gate. At 60 Hz it corresponds to about 18 rad/s if interpreted as a constant angular-rate bound. No species-/joint-specific measured angular-velocity envelope or timestep-normalised derivation has been supplied. It is useful as a gross discontinuity detector, but cannot be presented as biological.
- **0.025 contact clearance:** a rendering offset to avoid visible penetration, not physical floating height or a measured sensory/contact threshold.
- **0.88 home/reach fraction and the gait offsets:** authored model parameters. They are not direct measurements of preferred foot placement or joint posture.

Do not relax these thresholds merely to pass. First define the quantity and reference against which each is meant to be judged.

## Test-by-test validity judgement

### Retain as software invariants, with honest names

- Segment lengths and parent-child topology can be tested exactly against the declared rig specification.
- Mirrored synthetic targets can test reflection equivariance of the solver under a controlled geometry.
- Target-versus-tip residuals can test whether the solver realises the target it was given.
- A fixed world anchor can test that stance logic does not rewrite the anchor while the body moves.
- Actual tip-versus-anchor error can test whether the IK result realises that latched point.
- Quaternion continuity can detect a discontinuity in a fixed timestep fixture.

These are valuable regression tests. They should be labelled as rig, solver, target-pipeline or controller invariants rather than biological validation.

### Correct scope defects

- The `crab_behavior` descending-leg test iterates all simulated crab species and applies the same distal contact threshold to shore and hermit crabs. Split the fixtures and apply species-specific contracts. Brachyuran measurements must not certify the anomuran rig.
- The five-heading test checks solver convergence to targets generated by the same runtime. Retain it as a transform/solver test, but add an independent body-frame target fixture whose expected world coordinates are computed outside the production target-generation path.
- The rest test uses the procedural home-foot construction. Retain it as an authored-rest-pose consistency test; do not call it a biological rest-posture test.
- The temporal test's 0.30-radian threshold needs a timestep-aware software discontinuity criterion and, separately, an evidence-backed biological angular-velocity envelope. Do not conflate the two.

## Required independent reference corpus

Before claiming biological validation, construct a versioned reference corpus with provenance for every datum:

1. **Taxon and appendage identity:** species, sex/stage where available, walking-leg pair, leading/trailing side, substrate and locomotor mode.
2. **Body coordinate frame:** anatomical landmarks, body length/width normalisation, origin, axes, handedness, heading and calibration transform.
3. **Foot-contact observations:** measured 3D dactyl-tip positions over gait phase, stance/swing labels, contact onset/lift-off, and uncertainty bounds. Preserve raw source coordinates and the transform into the simulation frame.
4. **Joint observations:** measured joint centres/axes, segment lengths, joint-angle time series and uncertainty. Total ROM alone is not a preferred posture or a time-resolved trajectory.
5. **Ground truth independence:** test fixtures must be generated from the reference data, not from `homeLocal`, the runtime stride function, the solver output or the same target projection routine under test.
6. **Held-out validation:** use some animals/trials for calibration and separate animals/trials for acceptance. Never tune a controller and score it against the same trajectory samples.
7. **Tolerance derivation:** define each metric, normalise it to body or segment scale where appropriate, propagate measurement uncertainty, and set tolerances before running the candidate solver.
8. **Coverage:** multiple leg pairs, both sides, leading/trailing roles, multiple headings and speeds, and substrate conditions. Keep hermit/anomuran evidence separate from brachyuran evidence.

Where the literature does not provide digitised 3D foot trajectories, mark that validation item **unavailable**. Do not manufacture a pseudo-ground-truth trajectory from a schematic or from the rig's own rest pose.

## Immediate disposition

- Keep the nine failures visible as software acceptance failures; do not delete them or raise thresholds.
- Reclassify their evidential status as above.
- Split the mixed-species `crab_behavior` assertion before using it as a brachyuran gate.
- Preserve the current anchor-following test as a kinematic invariant, but rename/document its anchor as a procedurally generated touchdown anchor.
- Build the independent reference corpus before calling any test a biological gait or foot-placement validation.
- Continue solver development only against frozen, explicitly labelled synthetic fixtures until independent reference observations are available. A lower residual against a self-generated target is not evidence of a more biological crab.

## Mixed-taxon assertion remediation — 12 December 2026

Commit [`474f8b4`](https://github.com/zharia/UEWS_experiments_hyperdimensional_boids/commit/474f8b40b6f44dce2879861d3b64a1682de21e56) scopes the existing 0.08-unit target-pipeline residual assertion in `crab_behavior.test.ts` to the shore-crab (*Carcinus*-like) rig. The shared test still checks anatomy, parent-child topology, descending geometry and finite target residuals for both shore and hermit rigs, but no longer treats the shore-crab tolerance as an anomuran acceptance threshold.

This is an oracle-scope correction, not a threshold relaxation. The hermit-crab rig has not gained a replacement numerical contact threshold: its independent kinematic/contact evidence and taxon-specific reference contract remain unavailable. The test name now states that only shore-crab target realisation is numerically checked.

The latest observed complete simulation run remains [#48888864841](https://github.com/zharia/UEWS_experiments_hyperdimensional_boids/actions/runs/48888864841), which predates this correction and reports 567 passed / 9 failed. No Actions run was returned for commit `474f8b4` at the time of this update, so this change is **not yet CI-verified**.
