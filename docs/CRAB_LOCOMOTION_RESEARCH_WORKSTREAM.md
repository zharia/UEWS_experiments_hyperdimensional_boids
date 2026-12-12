# Crab Locomotion Research & Validation Workstream

**Workstream ID:** CRAB-W  
**Status:** In progress; CRAB-0.1 source audit recorded; CRAB-2 solver acceptance blocked by failing CI. Execution is governed by the [systematic resolution process](research/crab-resolution-process.md).  
**Reference taxon:** sideways-walking green shore crab (*Carcinus maenas*)  
**Boundary:** hermit crabs (Anomura) require a separate species-specific evidence and validation programme.

## Mission

Develop crab locomotion as a reproducible, literature-traceable biological simulation. Anatomy, joint mechanics, gait coordination, substrate interaction and sensory feedback should be grounded in empirical research wherever evidence exists. Where the literature does not provide a value or mechanism at the required resolution, expose the choice as an explicitly labelled modelling assumption and test its consequences.

This is not a mandate to maximize complexity. It is a mandate to make every important claim auditable, every algorithm attributable, every approximation visible and every biological assertion falsifiable.

## Scientific and engineering rules

1. **Typed evidence.** Every parameter and behaviour is classified as direct measurement, derived measurement, comparative evidence from another taxon, theoretical/mechanical consequence, or project heuristic. A heuristic is never described as an experimentally measured crab constant.
2. **Species and context.** Record taxon, leg pair, leading/trailing role, substrate, medium, speed and experimental context where known. Do not combine values from different species or leg pairs into a fictitious universal crab.
3. **Anatomy is not gait.** Anatomical range of motion (ROM), bind pose, joint coordinate frame, solver interval and active gait excursion are distinct data.
4. **Anatomical joints are not automatically active gait DOFs.** Preserve anatomical articulation count separately from measured mobility, muscle actuation evidence and gait-specific motor/strut function. For *Carcinus*, Vidal-Gadea et al. (2008) identify six articulations, while Dewell & Belanger (2008) describe five joints contributing to walking output and assign gait-dependent motor/strut roles. BM remains anatomically represented; its active contribution to the modelled sideways gait is unresolved and must not be assumed.
5. **Simulation is not rendering.** Authoritative pose, contact state and locomotor phase must be testable without visual inspection. Renderer transforms must not mutate solved anatomy or displace planted contact points.
6. **Algorithm provenance.** Record source paper or upstream implementation, exact version/commit, adaptations, numerical assumptions and tests. An algorithm's presence does not establish biological validity.
7. **No threshold laundering.** Do not weaken tests to match a defective implementation. Any changed threshold requires written rationale and evidence.
8. **Reproducible evidence.** Store source metadata, extraction notes, units, raw/derived values where redistribution is permitted, fixtures, seeds, scripts and exact commit/CI results. Respect copyright; link to restricted sources rather than committing unauthorized PDFs.
9. **Retain negative results.** Record failed solvers, rejected models, uncertainty and contradictory evidence.
10. **No premature physics claims.** A kinematic controller with contact heuristics is not a force-resolved neuromechanical model.

## Current baseline and known gaps

Existing source documents:
- [Anatomy and locomotion audit](08-crab-anatomy-locomotion-audit.md)
- [Verification contract](09-crab-locomotion-verification-contract.md)
- [Literature-derived specification](10-crab-locomotion-literature-specification.md)
- [Research corpus](../reference/literature/README.md) and [BibTeX](../reference/literature/crab-locomotion.bib)
- [Skeletal articulation and IK monograph](07-skeletal-articulation-and-ik.md)
- [Joint-angle calibration contract](research/crab-joint-angle-calibration.md)

The repository has meaningful foundations: six named podomeres in the newer anatomy contract, joint-specific ROM metadata, constrained-CCD production path, alternating brachyuran support groups, deterministic limb individuality, stance anchors, terminal dactyl contact tests and terrain-aware targets. These implementation elements do not yet establish complete biological fidelity.

The documents contain historical contradictions (including earlier four-piece anatomy/FABRIK descriptions versus later six-podomere/constrained-CCD decisions). CRAB-0 reconciles them against current source and exact test results before subsequent work treats any claim as settled.

Known gaps to carry into the programme:
- leading/trailing role is not yet implemented as direction-relative asymmetric stroke mechanics;
- dactyl contact/load is not yet a sensory state that modulates the leg's own phase and neighbouring legs; 1986 *Carcinus* evidence also links contact-sensitive afferents in the last walking-leg pair to walking/swimming mode selection;
- gait trajectories and duty factors are not calibrated against digitised empirical time series;
- terrain response is predominantly kinematic, not force/torque resolved;
- rock traversal has only a deliberately narrow first vertical slice: two low travertine stone bodies are registered as candidate support surfaces and swing lift samples their height; arbitrary rock selection, continuous foothold search, support stability and contact-force modelling remain absent;
- hermit-crab locomotion is not validated by brachyuran evidence;
- anatomical joint count versus gait-active DOFs (especially BM), joint ROM, neutral-pose allocation and solver coordinate convention need one canonical machine-readable source; current directional endpoint splits are provisional heuristics where the cited literature reports only total ROM;
- the production IK chain currently solves BM/MC/CP/PD and holds TC/CB fixed, whereas Dewell & Belanger (2008) identify TC/CB/MC/CP/PD as joints contributing to walking output and assign gait-specific motor/strut roles; solver participation is not muscle actuation, and this discrepancy blocks biological solver acceptance;
- BM is measured anatomically, contributes to resting stance configuration, and rotates the leg axis forwards. It is absent from the representative dynamic joint traces in Clarac & Coulmance (1971) and Vidal-Gadea et al. (2008), and from Dewell & Belanger's five-joint walking-output account. Treat BM as a posture/orientation-coordinate hypothesis rather than a demonstrated cyclic gait actuator; this remains unresolved, not a proven absence of cyclic BM motion;
- preferred operating posture is not currently modelled independently from hard joint constraints; it must not be inferred from interval midpoints or from rig-construction angles;
- generic IK adapter, vendored IK-threejs implementation and instantiated crab solver must remain explicitly connected and regression-tested.

## Milestones and sprints

Milestones are dependency-ordered. Each sprint is bounded and must include implementation, documentation and verification. Do not begin a dependent sprint until its entry criteria are met. A sprint may be split further if its deliverable cannot be completed safely in one increment.

### CRAB-0 — Evidence baseline and source-of-truth reconciliation
**Outcome:** accurate, source-derived baseline; no unresolved contradictions about runtime behaviour.

**CRAB-0.1 — Runtime and documentation reconciliation**
- Trace anatomy definition, rig construction, joint frames, constraints, solver factory, gait profile, contact state machine and terrain resolver from source.
- Reconcile docs 07–10, comments, README claims and tests. Mark obsolete statements as historical or replace them transparently.
- Produce capability ledger: implemented and tested / implemented but weakly tested / partial / visual-only / absent.
- Confirm test names, commands, CI workflows and baseline commit; run relevant tests and report actual results.
- **Acceptance:** every segment and joint maps to a runtime frame; production solver is identified from runtime construction; no unverified capability or test is described as verified.

**CRAB-0.2 — Evidence register and provenance schema**
- Define structured claim/parameter records: identifier, claim, taxon, anatomical region, context, evidence class, value/range, unit, uncertainty, source locator (page/table/figure/DOI), extraction method, code consumer and validation test.
- Add parameter provenance table linking source constants to symbols and tests.
- Correct bibliographic metadata and malformed entries; distinguish primary evidence, reviews and robotics analogues.
- Record missing data as missing; label any interpolation or inference.
- **Acceptance:** every biological constant has provenance or is marked heuristic; each reference is verifiable from DOI or stable repository link.

**CRAB-0.3 — Reproducible baseline fixtures**
- Define deterministic fixtures for each leg pair and side, both travel directions, multiple speeds, flat/irregular terrain and representative headings.
- Capture joint trajectories, dactyl paths, stance/swing intervals, contact state, segment lengths and solver residuals.
- Add machine-readable baseline reports and deterministic regeneration.
- Visual captures are supplementary, never a substitute for numeric evidence.
- **Acceptance:** same commit/configuration/seed reproduces the report within declared tolerances; defects are recorded without relaxing gates.

### CRAB-1 — Anatomical ontology and geometric fidelity
**Outcome:** coherent species-labelled skeleton with validated geometry and joint frames.

**CRAB-1.1 — Podomere and joint ontology**
- Canonical podomeres: coxa, basiischium, merus, carpus, propodus, dactylus. Canonical articulations: TC, CB, BM, MC, CP, PD.
- Define one schema for segment length, local frame, axis/plane, bind pose, joint type, measured ROM and uncertainty. Add separate evidence fields for muscle actuation, gait-specific motor/strut role and solver participation; do not infer these from anatomical presence.
- Reconcile anatomy arrays, joint metadata, bone offsets and renderer rig. Keep chelipeds distinct from walking pereopods.
- **Acceptance:** tests prove six distinct segments and six anatomical articulations per brachyuran walking leg; schema rejects missing, duplicated or misordered frames.

**CRAB-1.2 — Species- and leg-specific proportions**
- Reassess *Carcinus maenas* measurements in Vidal-Gadea et al. (2008) and comparative fifth-pereiopod morphology in Schmidt et al. (2020).
- Extract only reported values, retaining thorax normalization and measurement landmarks.
- Separate measured dimensions from approximations and presentation scaling; evaluate whether uniform visual scaling obscures meaningful reach.
- **Acceptance:** every proportion has a source/normalization or is labelled heuristic; geometry tests verify dimensions and fixed segment lengths.

**CRAB-1.3 — Three-dimensional joint-frame audit**
- Derive joint planes from selected species evidence; document handedness, axes and neutral directions.
- Validate left/right transforms as mirrored frames, not ad hoc sign changes.
- Verify axis orthogonality, parent-child orientation, rest silhouette and outward/slightly elevated proximal thigh geometry.
- Add debug overlays for axes, joint centres, ROM arcs and segment endpoints.
- **Acceptance:** mirrored-pose and axis tests pass for every leg; proximal support assembly retains intended outward/upward geometry.

### CRAB-2 — Joint mechanics and inverse kinematics
**Outcome:** stable constrained chain with independently testable numerical behaviour.

**CRAB-2.1 — ROM and bind-pose calibration**
- Keep anatomical neutral, measured ROM endpoints, operational solver bounds and preferred operating posture as independent fields; never assume neutral is the ROM midpoint.
- Establish directional endpoints only where the source reports them; otherwise retain total ROM and mark endpoint allocation unknown or heuristic.
- Treat the current CRAB_REST_ANGLES as rig-construction geometry, not calibrated preferred postures.
- Calibrate bind frames and solver angles with signed sweeps before changing endpoint allocations.
- Audit Vidal-Gadea et al. (2008) Table 3 joint mapping against the actual *Carcinus* convention. Reconcile its six anatomical articulations with Dewell & Belanger's five joints contributing to walking output; retain BM anatomically while marking its gait-actuation role unresolved unless further evidence resolves it.
- Store measured total ROM separately from endpoint allocation, solver limits and gait excursion.
- Document uncertainty and species/leg dependence; mean ± SD is not an absolute individual limit.
- Verify wrapped intervals and solver-facing angles after bind-frame transformation.
- **Acceptance:** tests verify appropriate interval widths and coordinate conventions; inferred endpoint allocation is labelled as inference.

**CRAB-2.2 — Solver audit and algorithm benchmark**
- Document constrained CCD and vendored IK-threejs provenance, pinned commit and local patches.
- Separate anatomical articulation, mechanical mobility, gait-specific muscle/strut role and numerical solver participation. The current BM/MC/CP/PD chain with fixed TC/CB is an engineering baseline, not a biologically established actuator set; compare it with evidence-aligned alternatives before biological acceptance.
- Specifically test the BM posture-coordinate hypothesis against a held-BM condition and the current active-BM chain; compare both with a chain exposing TC/CB/MC/CP/PD while distinguishing active motor joints from passive struts. Do not label any alternative biologically validated from the abstract/figure-level evidence alone.
- Compare CCD and FABRIK on identical chains, targets, constraints, initial poses and seeds. Benchmark the anatomically complete chain separately from gait-actuated coordinates; any passive/strut or unresolved coordinate treatment must be explicit and identical across solver candidates. Measure residual, constraint violation, iterations, branch changes, continuity and cost.
- Preserve rejected alternatives and explain production choice. Literature does not prescribe CCD or FABRIK.
- Verify distal solving cannot collapse proximal thigh or alter segment lengths.
- **Acceptance:** solver selection has repeatable benchmark evidence and runtime-class tests; outputs satisfy anatomical and proximal invariants.

**CRAB-2.3 — Reachability and continuity envelope**
- Map dactyl-tip workspace for each leg across headings and terrain heights.
- Ensure target generation respects the same validated reach model as IK.
- Test branch continuity, singularities, near-straight chains, limits and mirrored chains.
- Define residual tolerances from model scale and convergence, not visual convenience.
- **Acceptance:** no generated target lies outside validated workspace; no NaN, stretch, teleport or unexplained branch switch in seeded stress trajectories.

### CRAB-3 — Empirical gait kinematics and limb coordination
**Outcome:** gait trajectories and coordination compared with real crab observations.

**CRAB-3.1 — Empirical kinematic dataset**
- Find primary *Carcinus* datasets and supplements with joint-angle or foot-trajectory time series; other taxa remain explicitly comparative.
- Extract stride period, speed, duty factor, swing/stance duration, joint trajectories and footfall sequence only where measured.
- Retain raw files only where licensing permits; otherwise record extracted data, source locator, transcription method and checksums.
- **Acceptance:** each calibration target traces to a dataset/table/figure or is marked unavailable; no invented biological target.

**CRAB-3.2 — Direction-relative leading/trailing mechanics**
- Derive role from travel direction relative to body heading and leg attachment geometry.
- Implement distinct power/return stroke sequencing and excursion guided by Clarac et al. (1987) and direct evidence.
- Retain alternating support groups without exact phase-lock within a group.
- Make turning transitions continuous.
- **Acceptance:** seeded straight/turning runs show correct role assignment, distinct role profiles and bounded transitions; measured facts are separated from inferred control laws.

**CRAB-3.3 — Speed, duty factor and cautious swing calibration**
- Calibrate timing against empirical speed/stride relationships where available.
- Preserve distance-coupled stance so cadence changes cannot cause foot sliding.
- Require continuous position/velocity at lift-off and touchdown; arbitrary pauses/noise are not biological evidence.
- Treat phase dispersion as heuristic unless datasets support its range.
- **Acceptance:** multiple speeds and seeded individuals satisfy stride identities, anchoring and continuity; calibrated values include source locators and uncertainty.

### CRAB-4 — Substrate contact, loading and sensory coupling
**Outcome:** dactyl contact becomes a meaningful controller state with bounded feedback.

**CRAB-4.1 — Contact geometry and substrate mechanics**
- Validate dactyl contact on flat, sloped, stepped, rough and obstacle-rich terrain.
- Distinguish geometric contact, penetration, normal load, tangential slip and anchor error.
- Ensure post-solve rendering cannot displace the actual terminal effector.
- State limits of inference without force integration.
- **Acceptance:** tests inspect actual world-space dactyl tip; penetration/slip/residual metrics are bounded; target-only false passes are impossible.

**CRAB-4.2 — Load and proprioceptive state model**
- Use Zill et al. (1985) and Libersat et al. (1987) for stance-linked dactyl mechanoreception and proximal load sensitivity.
- Implement bounded deterministic contact/load proxy from measurable simulation quantities; do not claim receptor-level neural simulation.
- Separate biological observation from proxy and control mapping.
- Test unloaded stance, early contact, slip, obstacle collision and lost contact.
- **Acceptance:** state changes trace to explicit signals; heuristic thresholds/gains are labelled; transitions are finite and reproducible.

**CRAB-4.3 — Inter-leg feedback and hybrid phase control**
- Add bounded contact-driven phase adjustment for the contacting leg and neighbours, guided by crustacean coordination research.
- Preserve baseline oscillator/support architecture as fallback.
- Prevent synchronization, deadlock, phase reversal and target teleport.
- Perturb one leg at a time and measure propagation.
- **Acceptance:** tests show bounded neighbour response and recovery, no permanent phase lock or stuck state; gains/bounds are documented.

### CRAB-5 — Biological validation and model comparison
**Outcome:** quantitative account of what the model reproduces and where it diverges.

**CRAB-5.1 — Trajectory and gait comparison**
- Compare outputs with digitised empirical data in aligned coordinate frames and normalized gait phase.
- Report joint-angle, foot-path, stride/duty-factor and phase errors with uncertainty.
- Document axis transforms; exclude invalid comparisons.
- **Acceptance:** reproducible report includes dataset provenance, alignment procedure, metrics and error distributions.

**CRAB-5.2 — Sensitivity, uncertainty and falsification**
- Sweep uncertain proportions, ROM endpoint allocations, contact thresholds, feedback gains and phase dispersion.
- Identify robust outputs and heuristic-sensitive outputs.
- Add adversarial cases: sudden direction change, contact loss, steep terrain, narrow footholds, asymmetric limb impairment and near-singular configurations where appropriate.
- **Acceptance:** sensitivity report and fixtures are reproducible; no fidelity claim rests on one tuned seed.

**CRAB-5.3 — Independent visual and behavioural review**
- Inspect gait across species, leg pairs, directions, speeds and terrain.
- Check crossings, self-intersection, knotting, flicks, flat/over-flexed limbs, foot skating, synchronized same-side legs and thigh collapse.
- Pair visual review with telemetry; neither waives failure in the other.
- **Acceptance:** required scenarios are reviewed; defects link to reproducible fixtures or are recorded as limitations.

### CRAB-6 — Integration, species boundaries and research release
**Outcome:** coherent maintainable research subsystem with complete provenance and honest claims.

**CRAB-6.1 — Integration and performance**
- Integrate validated controller with fixed-step scheduling, terrain, obstacle avoidance and organism behaviour.
- Verify deterministic replay and render-cadence independence.
- Profile representative populations before optimization; preserve measured performance budgets.
- Keep hermit-crab behaviour in a separate species model/evidence ledger.
- **Acceptance:** seeded integration tests pass; performance report includes hardware, browser, build, population and P50/P95/P99 timings; no unsupported cross-species validation.

**CRAB-6.2 — Research monograph and release gate**
- Update docs 07–10, corpus, BibTeX, model register and README navigation.
- Publish algorithm decision records, parameter provenance, source extraction notes, validation plots/tables and limitations.
- State whether the result is literature-informed kinematics, contact-coupled hybrid control or force-resolved neuromechanics.
- Run relevant tests and GitHub Actions on exact release commit.
- **Acceptance:** source-to-claim traceability is complete; references resolve; exact-commit CI passes; claims match verified implementation and uncertainty.

## Core research references

The maintained corpus is [reference/literature/README.md](../reference/literature/README.md), with BibTeX companion.

### Direct crab anatomy and locomotion
- Vidal-Gadea, A.G., Rinehart, M.D. & Belanger, J.H. (2008). “Skeletal adaptations for forwards and sideways walking in three species of decapod crustaceans.” *Arthropod Structure & Development*, 37, 95–108. DOI: [10.1016/j.asd.2007.06.002](https://doi.org/10.1016/j.asd.2007.06.002). Joint planes and ROM; preserve species/leg context.
- Clarac, F., Libersat, F., Pflüger, H.J. & Rathmayer, W. (1987). “Motor Pattern Analysis in the Shore Crab (*Carcinus maenas*) Walking Freely in Water and on Land.” *Journal of Experimental Biology*, 133, 395–414. DOI: [10.1242/jeb.133.1.395](https://doi.org/10.1242/jeb.133.1.395). Leading/trailing neuromuscular pattern evidence.
- Zill, S.N., Libersat, F. & Clarac, F. (1985). “Single unit sensory activity in free walking crabs: force sensitive mechanoreceptors of the dactyl.” *Brain Research*, 336, 337–341. DOI: [10.1016/0006-8993(85)90663-8](https://doi.org/10.1016/0006-8993(85)90663-8).
- Libersat, F., Clarac, F. & Zill, S.N. (1987). “Force-sensitive mechanoreceptors of the dactyl of the crab: single-unit responses during walking and evaluation of function.” *Journal of Neurophysiology*, 57, 1618–1637. DOI: [10.1152/jn.1987.57.5.1618](https://doi.org/10.1152/jn.1987.57.5.1618). Stance/load and sensory feedback evidence.
- Bévengut, M., Libersat, F. & Clarac, F. (1986). “Dual locomotor activity selectively controlled by force- and contact-sensitive mechanoreceptors.” *Neuroscience Letters*, 66, 323–327. DOI: [10.1016/0304-3940(86)90039-X](https://doi.org/10.1016/0304-3940(86)90039-X). Last-pair contact afferents and walking/swimming mode selection.
- Schreiner, J.N. (2004). *Adaptations by the locomotor systems of terrestrial and amphibious crabs walking freely on land and underwater*. LSU M.S. thesis. DOI: [10.31390/gradschool_theses.1349](https://doi.org/10.31390/gradschool_theses.1349). Abstract reports 3D motion analysis and load-dependent MC/PD/swing adaptations; numerical extraction remains pending.
- Schmidt, M., Hazerli, D. & Richter, S. (2020). “Kinematics and morphology: A comparison of 3D-patterns in the fifth pereiopod of swimming and non-swimming crab species.” *Journal of Morphology*, 281, 1547–1566. DOI: [10.1002/jmor.21268](https://doi.org/10.1002/jmor.21268). Comparative 3D morphology, not a universal walking dataset.
- Cattaert, D. & Edwards, D.H. (2017). “Control of Locomotion in Crustaceans.” In *Oxford Handbook of Invertebrate Neurobiology*. DOI: [10.1093/oxfordhb/9780190456757.013.23](https://doi.org/10.1093/oxfordhb/9780190456757.013.23). Review synthesis, not direct species measurement.

### Algorithms and numerical methods
- Aristidou, A. & Lasenby, J. (2011). “FABRIK: A fast, iterative solver for the Inverse Kinematics problem.” *Graphical Models*, 73(5), 243–260. DOI: [10.1016/j.gmod.2011.05.003](https://doi.org/10.1016/j.gmod.2011.05.003). FABRIK algorithm reference, not biological crab evidence.
- Wampler, C.W. (1986). “Manipulator inverse kinematic solutions based on vector formulations and damped least-squares methods.” *IEEE Transactions on Systems, Man, and Cybernetics*, 16(1), 93–101. DOI: [10.1109/TSMC.1986.289285](https://doi.org/10.1109/TSMC.1986.289285). Numerical IK context; not the origin of every CCD variant.
- Kenwright, B. (2012). “Inverse Kinematics – Cyclic Coordinate Descent (CCD).” *Journal of Graphics Tools*, 16(4), 177–217. DOI: [10.1080/2165347X.2013.823362](https://doi.org/10.1080/2165347X.2013.823362). CCD algorithm reference.
- Upstream provenance: [IK-threejs](https://github.com/lo-th/ik-three), pinned commit `7898f4a82c86adf5968d62b807b55e8884c6a29d`; local patches are recorded in [vendor/ikthree/NOTICE.md](../vendor/ikthree/NOTICE.md). This is implementation provenance, not a peer-reviewed biological model.

### Interpretation and algorithm decision records

The literature does not prescribe a single inverse-kinematics solver for a crab. CCD/FABRIK are engineering tools for geometric constraints; biological validity comes from anatomy, kinematics, contact mechanics and comparison data. A CPG, oscillator, hybrid state machine or phase-coupling law is a candidate controller abstraction, not proof that the animal uses that exact computational architecture.

For every adopted or rejected method, maintain a decision record covering problem, biological requirement, candidate methods and citations, coordinate conventions, state variables, numerical tolerances/iterations/failure modes, deterministic tests, benchmark results, rationale, biological divergence, exact source version and local modifications.

At minimum, maintain records for constrained CCD, FABRIK comparison, joint-limit projection/branch continuity, foot trajectory generation, support-group coordination, leading/trailing asymmetry, contact/load proxy, inter-leg feedback and terrain contact resolution.

## Definition of done

The workstream is complete only when articulated geometry and joint frames are coherent for the named species; every important parameter and algorithm has provenance or is explicitly heuristic; gait/contact behaviour is quantitatively compared to empirical observations where data exist; tests cover topology, joint frames, ROM, reachability, contact, coordination, perturbation recovery and determinism; visual review is recorded separately; exact-commit CI passes; and published claims state actual fidelity and uncertainty.

Until then, describe the system as a **literature-informed, kinematic crab locomotion approximation**.


## Current execution record

CRAB-0.1 has a source-traced runtime baseline in [docs/research/crab-runtime-baseline.md](research/crab-runtime-baseline.md). The anatomy and solver topology are documented, but the exact-commit simulation CI currently fails 10 crab tests. The diagnostic shows unconstrained CCD reaches the same targets closely while constrained CCD does not; constraint-space mapping/workspace remains under investigation. CRAB-0.1 is not complete. The next action is to add bind-frame/angle isolation tests and fix the constrained solver behaviour without relaxing target, contact or continuity gates.The benchmark protocol and current execution gate are specified in [CRAB-W Systematic Resolution Process](research/crab-resolution-process.md). The current production choice remains constrained CCD; FABRIK is a candidate only and has not passed the crab acceptance gates. No solver replacement is authorised before paired same-pose comparison.


### Evidence update — contact/load and BM coordinate ablation

The evidence register now includes the full-text methodological scope of Vidal-Gadea et al. (2008) and the abstract-level contact-gating result of Bévengut, Libersat & Clarac (1986). Important limits are explicit: the 2008 *Carcinus* gait trace is one representative L4 leading-leg stride at 30 fps; TC/CB are inferred from landmark displacement while distal angles are measured directly; the article's Figure 8 includes BM in resting stance posture, so BM's absence from the dynamic trace is not proof that it never moves cyclically. The 1986 sensory result concerns receptors in the terminal segment of the last walking-leg pair and must not be generalized as an identical measured rule for all legs.

A test-only QP ablation now compares the current four-coordinate screen (PD/CP/MC/BM) with a three-coordinate screen (PD/CP/MC, BM held at the captured pose) across four deterministic gait-phase samples and all eight rendered shore-crab walking legs. This is a numerical coordinate-sensitivity experiment on procedural targets, **not** a biological validation experiment and not a production solver change. Its result must be interpreted alongside baseline residual, Jacobian/KKT validity and per-leg dispersion; a lower residual alone cannot establish that BM is biologically inactive.

The test first materialises the renderer-owned rig before sampling. CI must pass typecheck before the experiment can run; a successful build or browser smoke test cannot substitute for that gate.

### Runtime-cost guardrails for terrain negotiation

The first performance-conscious terrain-negotiation increment is deliberately limited to bounded operations. The terrain support classification is reused between the height query and the immediately following walkability decision; inter-leg target correction uses a fixed three-pass Jacobi solve over the existing six/eight limbs; and terrain/reach reprojection is performed only for swing targets actually displaced by a conflict. Swing-path terrain sampling remains a fixed nine interior samples at swing commitment, not a continuous search. No new per-frame global IK feasibility search, rigid-body solver or expanding candidate enumeration is introduced.

This reduces redundant work but does not yet prove climbing capability. Elevated footholds still require empirical runtime validation for reachability, support stability, body clearance and descent.


### Support identity is invariant under reach correction

The next bounded correction closes a false-positive foothold path: a reach clamp must not replace an intended contact on one mesh with a nearby point on another mesh or the seabed. The crab articulation layer now retains the exact `THREE.Mesh` identity from the terrain ray hit. Horizontal reach projection is accepted only when its follow-up ray intersects that same mesh. When it does not, the original contact is restored, including the one-query support cache, so the active-chain check cannot accidentally reclassify the rejected projection. Registered elevated walkable supports are not projected by the active distal-chain clamp; an out-of-reach target remains visible as an IK residual instead of being disguised as a valid landing.

A regression fixture verifies that nearby samples on the registered rock and sand return distinct support identities and that samples on the same rock preserve identity. This is deliberately a conservative correctness improvement, not a climbing solution: bounded same-surface candidate selection, stance-load stability and descent remain open work. The identity guard adds no work to ordinary frames beyond the existing reach-correction query; it runs only when target construction performs a reach projection.

 
### Bounded same-support foothold search — 12 December 2026

A first commitment-time foothold-selection primitive is now implemented. When a swing landing target lies outside the active merus-to-dactyl chain's reach sphere, and its terrain query identifies a registered walkable mesh, the articulation layer may inspect a fixed neighbourhood on that **same mesh**. The search checks two radii (0.08 and 0.16 model units) at eight deterministic azimuths, accepts only candidates inside the active-chain reach sphere, and selects the smallest horizontal displacement. The terrain index reuses its raycast hit storage; the chosen point is re-queried before returning so the cache identifies the selected contact.

The search is enabled only while committing a new swing endpoint. Ordinary stance updates and intermediate swing frames do not enumerate candidates. If no same-mesh candidate is reachable, the original requested contact remains in place and the IK residual remains visible. A nearby sand patch, another rock mesh, an unregistered decorative mesh, or an empty ray is not an interchangeable substitute.

Unit tests cover a reachable candidate on the original mesh, an unreachable target, and rejection where the only candidates toward the limb anchor belong to an adjacent mesh. This verifies the bounded query primitive and support-identity rule; it does **not** yet prove that the rendered dactyl tip reaches the selected point, that the crab maintains stable support while stepping, or that the body traverses the obstacle. Browser and multi-frame integration acceptance remain outstanding. The change adds no work to ordinary frames and performs at most sixteen BVH queries only when an explicitly registered support target is outside the active-chain reach envelope at swing commitment.


### Gate C execution update — deterministic DLS candidate refinement (12 December 2026)

The production-rig proximal workspace screen now uses a test-only multi-start damped least-squares refinement from its deterministic in-bound seed bank. The finite-difference Jacobian is evaluated against the actual production FK, the Cartesian correction is damped and backtracked, and every candidate is projected into the existing joint intervals. No production solver, anatomical range, target or tolerance changed.

On one representative leg and one fixed target, eight sampled proximal configurations (bind, four TC perturbations, two CB perturbations and one combined TC/CB perturbation) all produced classifier-confirmed **sample-feasible** configurations at the unchanged 0.015 endpoint tolerance. Best residuals ranged from 0.008998 to 0.014251; each DLS refinement accepted one step using 47 FK evaluations. Exact-candidate Simulation CI #613 passed (595 tests passed, 10 skipped; typecheck, production build and browser WebGL smoke passed). Screenshot capture timed out.

This is a useful Gate C feasibility result, not global certification: coverage remains one leg, one target and eight sampled proximal poses; collision and support stability are not included. The immediate path is to broaden deterministic DLS validation across target offsets and additional legs before considering stochastic/diffusion search. Gate C remains in progress; Gate D remains blocked; production locomotion is unchanged.
