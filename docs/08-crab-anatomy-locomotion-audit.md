---
title: "Crab Walking-Leg Anatomy and Locomotion Audit"
abstract: "This audit compares the current crab walking-leg implementation with published brachyuran morphology and locomotion, documenting anatomical gaps and distinguishing current findings from historical implementation notes."
domain: biomechanics
tags: ["crab anatomy", "brachyuran locomotion", "audit", "morphology"]
authors: []
authorshipStatus: unknown
implementationStatus: not-assessed
evidenceClass: not-assessed
lastReviewed: null
relatedEntries: []
references: []
---

# Crab Walking-Leg Anatomy and Locomotion Audit

**Audit status: NOT ANATOMICALLY COMPLETE.** This audit compares the current implementation with published brachyuran morphology and locomotion. It records verified defects rather than treating a passing unit test as evidence of biological fidelity.

> **Version note:** several early findings tables and append-only implementation notes below describe historical rigs and solver selections. They are not a current runtime specification. For present topology, active solver chain, exact test inventory and CI status, use [CRAB-0.1 runtime baseline](https://github.com/zharia/UEWS_experiments_hyperdimensional_boids/blob/main/docs/research/crab-runtime-baseline.md) and the [current research workstream](https://github.com/zharia/UEWS_experiments_hyperdimensional_boids/blob/main/docs/CRAB_LOCOMOTION_RESEARCH_WORKSTREAM.md). The six-podomere runtime now supersedes the old four-piece/FABRIK descriptions; historical entries are retained for provenance.

## Reference model

The primary morphological comparison is the green shore crab (*Carcinus maenas*) in Vidal-Gadea, Rinehart & Belanger (2008), supplemented by Schmidt, Hazerli & Richter (2020) and the Portunus walking-leg kinematics study by Hu et al. (2024).

A brachyuran walking leg has six serial podomeres:

1. Coxa
2. Basis + ischium (fused as the basiischium)
3. Merus
4. Carpus
5. Propodus (also called propus)
6. Dactylus

There are six articulations when the thorax-coxa joint is counted: TC, CB, BM, MC, CP and PD. The TC joint has two principal degrees of freedom in the simplified Portunus description; the remaining joints are predominantly uniplanar hinges. For *Carcinus*, the measured joint planes are not interchangeable: TC, BM and CP act in the horizontal plane, while CB, MC and PD act in the vertical plane. This is not a chain of six equivalent hinges.

The 2008 *Carcinus* comparison reports mean ranges of motion of approximately TC 123°, BM 26°, CP 79°, CB 138°, MC 123° and PD 151°. These are species- and leg-specific measured ranges, not universal hard limits; they are useful validation references, not values to copy blindly into every crab.

## Findings against the repository

| Area | Current implementation | Audit result |
|---|---|---|
| Segment topology | Coxa, merus, one combined carpus/propodus mesh, dactylus | **Fail.** Basiischium is absent and carpus-propodus is not separately articulated. |
| Joint topology | Body socket, merus root, knee, distal ankle, foot-tip effector | **Fail.** The six anatomical joints TC/CB/BM/MC/CP/PD are not represented as six independent joint frames. |
| Joint-axis geometry | The authored rest chain is planar in local XY; the solver constraint had used +X as the hinge axis | **Corrected in commit 66e1c51.** For this current XY-plane distal approximation, the hinge normal is local +Z. This fixes an internal axis/plane contradiction; it does not supply the missing 3D joint-axis sequence. |
| Proximal articulation | Coxa and merus are excluded from FABRIK and remain fixed | **Partial.** It preserves the requested outward/upward knee profile, but removes natural TC/CB/BM motion and cannot adapt the proximal assembly to changing footholds. |
| Distal articulation | One carpus-propodus visual segment and one dactylus | **Fail.** MC, CP and PD cannot be independently represented; the solver has fewer meaningful degrees of freedom than the animal. |
| Segment proportions | Six independent podomeres; *Carcinus*-like merus/carpus/propodus dimensions are close to published L5 thorax-normalised values | **Improved.** The complete articulated limb now receives a uniform 0.92 presentation scale, preserving all six relative proportions while modestly reducing its span against the carapace. |
| Brachyuran gait | Alternating tetrapod groups: L2/L4/R3/R5 versus L3/L5/R2/R4 | **Supported as a useful *Carcinus*-like gait abstraction.** The implementation now has a regression check covering all eight legs. This does not validate phase duration, stance duty factor, speed dependence or turning transitions. |
| Forward-walking gait | Old documentation described a metachronal wave as the crab gait | **Corrected in documentation.** Metachronal progression is appropriate to forward-walking decapods such as *Libinia* and crayfish; it must not be the default for sideways-walking *Carcinus*. |
| Hermit crab | Three pairs of generic crab walking-leg rigs and a separate phase progression | **Unverified/species-dependent.** The brachyuran evidence does not validate an anomuran gait. Land-hermit-crab literature describes taxa using two pairs of walking legs with posterior appendages adapted to hold the shell; a generic three-pair walking rig must not be presented as universally correct. |

## Important interpretation of the locomotion evidence

Sideways walking is not simply a forward-walking metachronal wave rotated by 90 degrees. In *Carcinus*, one side leads while the contralateral side trails, with the legs coordinated in alternating support groups. The measured joint excursions are also joint-specific: the MC and PD profiles do not move as one rigid distal hinge. Forward-walking *Libinia* uses a metachronal pattern and has different joint range distributions. A single universal gait is therefore inappropriate.

The current code's alternating tetrapod phase assignment is consistent with the published group pattern, but its foot trajectory is still a procedural approximation. The current rig advances swing targets along local Z while the body heading is intentionally offset from its direction of travel for sideways progression. That relationship needs a body-frame trajectory test and visual trajectory comparison; a phase-only unit test cannot establish that the feet propel the crab in the correct direction.

## Segment proportion audit and current adjustment\n\nVidal-Gadea et al. (2008) report *Carcinus maenas* L5 merus, carpus and propus lengths normalised to thorax size of approximately 0.34, 0.09 and 0.23. The authored values are 0.32, 0.09 and 0.23, respectively. The remaining coxa, basiischium and dactylus values are model-specific approximations because the paper excludes coxa and dactyl from its direct segment-length comparison. The whole-leg length plotted for *Carcinus* is approximately 1.3–1.4 thorax-size units.\n\nThe user-facing silhouette nevertheless read too elongated. The complete limb is therefore uniformly scaled to 0.92 at the coxa root. This preserves the published-like proportions among podomeres and reduces total reach by 8%; it is an explicit visual proportion adjustment, not a claim that the paper measured a 0.92 correction. The coxa socket remains fixed to the carapace, and distal reachable-workspace calculations use the same factor. A regression test asserts the factor and checks the scaled bone lengths.\n\n## Distal contact and stance audit (11 December 2026)

The user's report that the claws appear to drag across the terrain is consistent with a specific implementation defect: after the IK solver placed the terminal dactyl tip at its contact target, the update loop clamped the ankle/dactyl-root quaternion to a maximum per-frame rotation. That post-solve edit changed the solved chain geometry and displaced the actual tip from its target. The target remained planted, but the rendered contact point did not. This was a direct contradiction between the contact invariant and the presentation smoothing.

**Correction committed:** the post-IK ankle quaternion clamp and its now-obsolete previous-quaternion state have been removed. The solver's terminal effector is the dactyl tip, and no cosmetic joint transform is applied after solving. Continuity remains the responsibility of the eased swing-foot trajectory, not a post-solve mutation that breaks contact.

The target trajectory already distinguishes the two locomotor phases:
- **Swing:** lift the dactyl tip, carry it to a projected landing location with a quintic-eased path, then lower it to the substrate.
- **Stance:** retain the world-space foothold and solve the articulated chain so the dactyl tip remains at that location while the body advances.
- **Contact:** the target is sampled from terrain height with a small 0.025-unit clearance to avoid visual penetration. This is a numerical/rendering tolerance, not a claim that the animal's dactyl is physically floating.

The biological interpretation is deliberately more precise than "claws": in a walking pereopod, the distal dactylus is the terminal contact structure. Chelipeds (the true claws) have a distinct role. In brachyurans, the dactyl's distal mechanoreceptors signal substrate contact, while more proximal dactyl receptors are sensitive to loading; during lateral walking, trailing legs generate stronger propulsive forces than leading legs. The stance phase is therefore a loaded, planted interaction, not a continuous foot-drag animation (Zill, Libersat & Clarac, 1987; Zill, Libersat & Clarac, 1985). Herreid & Full's land-crab synthesis also distinguishes walking-leg strokes from cheliped support/contact behaviours in the taxa discussed. The Chinese mitten crab study further cautions that gait coordination adapts to terrain roughness rather than preserving a fixed idealized cycle.

### New executable acceptance gate

`tests/crab_locomotion_spec.test.ts` now samples the moving brachyuran gait over 120 deterministic phases and checks every stance leg's actual world-space dactyl tip against both:
1. its latched stance anchor; and
2. the current IK target.

Each error must remain below 0.08 model units, and the test requires more than 100 stance samples so it cannot pass vacuously. This tests the rendered effector, not merely the invisible target or ankle joint. The existing planted-anchor, swing-lift, multi-heading contact, and full-cycle finite-pose tests remain in place.

This change addresses the identified mechanical cause. A passing automated test will establish geometric contact fidelity, not by itself prove visually natural force distribution or validate a full rigid-body dynamics model. The simulation still uses kinematic IK rather than a force/torque-integrating multibody solver.

### Additional locomotion sources

- Zill, S.N., Libersat, F. & Clarac, F. (1987). “Force-sensitive mechanoreceptors of the dactyl of the crab: single-unit responses during walking and evaluation of function.” *Journal of Neurophysiology*. PMID: 3585482.
- Zill, S.N., Libersat, F. & Clarac, F. (1985). “Single unit sensory activity in free walking crabs: force sensitive mechanoreceptors of the dactyl.” *Brain Research* 336(2):337–341. DOI: 10.1016/0006-8993(85)90663-8.
- Chapple, W. (2012). “Kinematics of walking in the hermit crab, *Pagurus pollicarus*.” *Arthropod Structure & Development* 41(2):119–131. DOI: 10.1016/j.asd.2011.11.004.
- “An Experimental Study on the Gait Patterns and Kinematics of Chinese Mitten Crabs.” *Journal of Bionic Engineering* 10(3), 2013, 305–315. DOI: 10.1016/S1672-6529(13)60226-7.

## Required implementation work before claiming anatomical correctness

1. Replace the four-piece render chain with six independent podomeres: coxa, basiischium, merus, carpus, propodus and dactylus.
2. Represent TC, CB, BM, MC, CP and PD as distinct joint frames. Do not collapse CP into the carpus/propodus mesh or conflate MC with CP.
3. Give each joint its own anatomical local axis and bounded range. For the *Carcinus*-like reference, TC/BM/CP and CB/MC/PD must not share one hinge axis.
4. Solve the full articulated chain with fixed segment lengths and constraints in correctly transformed bind-local joint frames. Validate both left and right limbs independently; reflection must mirror the joint frames and bend branch, not merely negate scalar limits.
5. Preserve the intended neutral silhouette: coxa/basiischium/merus extend outward and slightly dorsally to an elevated knee; carpus/propodus turn distally toward the substrate; dactylus is the terminal contact segment. This is a rest-pose constraint, not a substitute for articulation.
6. Add post-solve tests for all joint frames, segment lengths, per-joint axis orthogonality, left/right mirrored poses, foot reach error, knee height, no segment reversal, and the actual body-frame swing path.
7. Validate the gait over measured phases and multiple directions: sideways lead/trail, forward, backward, diagonal and turning. Keep hermit-crab locomotion separately specified by the represented taxon.

## Sources

- Vidal-Gadea, A.G., Rinehart, M.D. & Belanger, J.H. (2008). “Skeletal adaptations for forwards and sideways walking in three species of decapod crustaceans.” *Arthropod Structure & Development* 37:95–108. DOI: 10.1016/j.asd.2007.06.002.
- Schmidt, M., Hazerli, D. & Richter, S. (2020). “Kinematics and morphology: A comparison of 3D-patterns in the fifth pereiopod of swimming and non-swimming crab species.” *Journal of Morphology* 281:1547–1566. DOI: 10.1002/jmor.21268.
- Hu, S. et al. (2024). “Leg Mechanism Design and Motion Performance Analysis for an Amphibious Crab-like Robot.” *Journal of Marine Science and Engineering* 12(1):10. DOI: 10.3390/jmse12010010.
- Herreid, C.F. II & Full, R.J. (1988). “Energetics and locomotion.” In *Biology of the Land Crabs*, pp. 357–376.


## Phase dispersion and solver branch audit (11 December 2026)

The previous per-leg variation used an FNV-1a hash of a string ending in the pair index. Adjacent pair indices changed only the final hash input and yielded strongly correlated values. For a fixed crab identity, the resulting phase offsets were nearly identical for legs on the same side. The apparent per-leg variation was therefore largely illusory.

The hash now receives a 32-bit avalanche finalizer before conversion to a unit interval. Brachyuran legs retain the two alternating tetrapod support classes, but each leg receives an independently dispersed phase of up to ±0.11 cycles around its class. Stride amplitude, swing amplitude and duty factor also vary independently and deterministically. This preserves the broad support pattern without requiring every member of a support group to execute a cloned trajectory. The numerical dispersion envelope is a controllable simulation parameter, not a directly measured biological constant.

A separate solver defect was identified in the vertical hinge conversion. The authored carpus range [-0.35, 1.25] straddles the solver's zero-angle bind pose, but the implementation passed -0.35 directly to IK-threejs. The solver's hinge representation is [0, 2π), so the correct interval is [2π - 0.35, 1.25], wrapping through zero. Passing a negative lower bound selects the wrong angular branch and is consistent with the observed full-range distal-joint flips. The adapter now wraps negative absolute bounds into [0, 2π). This correction is intended to remove a concrete solver discontinuity, not cosmetically smooth its output.

The same commit records the failed exact-commit CI baseline: 15 of 536 tests failed on commit 14af308, including the wrapped hinge assertion, a 1.23-radian adjacent-frame dactyl joint jump, target convergence, stance contact and inter-foot clearance. These failures are not waived. The next CI run must establish whether the hinge correction resolves the branch-switch and associated contact failures.


### Solver-selection discrepancy (11 December 2026)

The audit found that the crab constructor selected `ccd` even though the documented and tested architecture specified constrained FABRIK. This mismatch meant the production rig was not running the algorithm described by its own implementation contract. The crab rig now explicitly selects FABRIK; CCD remains available through the shared factory for other chains. A regression test asserts the actual runtime solver class.


### Distal-chain correction (11 December 2026)

The previous solver chain included coxa, basiischium and merus despite target projection being calculated from the carpus/knee. This allowed distal target error to rotate the entire proximal support thigh, violating the required outward/upward silhouette. The production chain now contains only the terminal dactyl tip, dactylus, propodus and carpus. The carpus is the fixed anchor of the distal solve; the proximal support thigh retains its authored pose. The verification contract now checks this boundary explicitly.

## Evidence update: load-dependent gait and contact sensing (12 December 2026)

The evidence register has been extended with Schreiner (2004) and Bévengut, Libersat & Clarac (1986). Schreiner's LSU repository abstract confirms 3D motion reconstruction and reports for *Carcinus* greater trailing-leg than leading-leg MC excursion on land, faster return-stroke angular velocity on land than underwater, shorter swing duration under loaded conditions, and a PD role that changes from weight-supporting strut to thrust generator in trailing legs on land. Exact numerical effect sizes and uncertainty remain pending full thesis figure/table extraction.

Libersat et al. (1987) report dactyl force-sensitive receptors active during stance and silent during swing. Bévengut et al. (1986) report contact-sensitive afferents in the terminal segment of the last walking-leg pair associated with walking/swimming mode selection. These sources make a procedural stance anchor insufficient as a biological contact model: anchor retention is a kinematic invariant, while contact, load, sensory input and locomotor-mode selection are separate biological quantities.

### BM interpretation — explicitly provisional

Vidal-Gadea et al. (2008) measure BM anatomical ROM and include BM in resting-stance joint-angle analysis (Figure 8). Their representative L4 leading-leg dynamic trace (Figure 1) plots TC, CB, MC, CP and PD, not BM. Clarac & Coulmance (1971) report dynamic CB/MC/PD angles; Dewell & Belanger (2008) describe five joints contributing to walking output without listing BM. This makes a cyclic BM command unsupported by the currently cited dynamic data, but does not prove BM is stationary during gait. Keep BM in the skeleton, preserve its anatomical ROM and posture contribution, and treat a posture/orientation-only BM coordinate as a hypothesis to be tested—not a settled biological fact.

The repository's test-only QP ablation compares four solver coordinates (PD/CP/MC/BM) with three (PD/CP/MC, BM held). It answers only whether BM freedom improves numerical convergence to the current procedural targets. It cannot determine muscle activation or biological joint function.

### Leg-pair scope

The *Carcinus* L5 is shorter and wider and specialized for swimming. Do not treat all four walking-leg pairs as identical in every context. The current generic four-pair rig remains an approximation until L5 walking/swimming use is represented separately or explicitly excluded from the intended behaviour.

See the [Carcinus kinematic evidence register](https://github.com/zharia/UEWS_experiments_hyperdimensional_boids/blob/main/reference/literature/carcinus-kinematics-evidence-register.md) for source methods, numerical ROM, figure-level limits and provenance.

## Radial leg-fan correction (12 December 2026)

The rendered *Carcinus*-like leg array had a sign error in its proximal yaw fan. Across the four walking-leg pairs, the authored socket positions progress along the body longitudinal axis, but the coxa yaw rotated each outward lateral axis **toward** the longitudinal midline. The result was an inwardly converging proximal coxa fan. This is a proximal orientation defect; it does not by itself establish the correct distal dactyl positions or whole-animal stance envelope.

The production bind-pose yaw now uses the opposite sign while retaining the existing 0.26-radian per-pair fan increment. Posterior and anterior coxa axes therefore acquire the intended opposing fore/aft obliquity while retaining lateral emergence from the thorax. This corrects the proximal bind fan only; it does not prescribe the distal dactyl trajectory, which remains free to sweep through its articulated workspace. It does not arbitrarily enlarge joint ROM or lengthen the limbs.

The correction is constrained by the *Carcinus* stance observations in Vidal-Gadea et al. (2008): the species adopts a broad elliptical stance, its stance width increases with leg length, and its TC joint angles are close to perpendicular to the body longitudinal axis. The reported BM and CP resting angles also contribute to anterior–posterior spread. These observations support a broad elliptical dactyl support envelope with a species-specific, comparatively non-radial proximal arrangement—not a perfectly symmetric eight-spoke wheel. See [the source paper](https://doi.org/10.1016/j.asd.2007.06.002), Figures 7–8.

A regression assertion now checks the bind-frame lateral axis for every shore-crab leg: posterior sockets must point toward negative longitudinal Z and anterior sockets toward positive Z. This is a geometry/orientation invariant, not a biological gait oracle. The hermit-crab yaw model is unchanged.

**Implementation:** src/articulation/CrabLegArticulation.ts; regression: tests/crab_behavior.test.ts.


## Whole-limb and footfall validation correction (12 December 2026)

The first whole-rig regression gate overreached. It treated outwardness at the coxa and proximal limb as though it must remain true at the distal dactyl. That is not a valid anatomical invariant. A multi-jointed crab leg can flex, sweep fore/aft, and place its dactyl according to leading/trailing role and gait phase. The distal foot is not constrained to lie on a ray extending away from its socket, nor must its distance from the body centre increase monotonically along the limb.

The following assertions were removed from the shore-crab test: distal home point longitudinally farther outward than its own socket; greater body-centred radius than the socket; mandatory lateral outwardness; and strict posterior-to-anterior ordering of all distal endpoints as a universal gait invariant. The proximal coxa fan and elevated proximal limb checks remain separate, limited bind-pose geometry checks. They do not prescribe the distal endpoint trajectory.

The production gait was corrected as well: swing landing and lift-off positions no longer receive an additional side-dependent outward X offset. Sideways stride is applied along the travel axis, while nominal lateral stance width comes from the articulated limb pose and actual planted contact. This avoids artificially pushing every foot farther outboard on each step. Stance anchors remain authoritative during stance; swing feet traverse the body-relative stride path and the IK chain articulates to reach them within its workspace.

**Biological basis:** Vidal-Gadea et al. (2008) measured stance width between contralateral dactyls and anterior-posterior placement relative to the centre of mass. They report *Carcinus* dactyls arranged in an ellipse elongated in the preferred sideways-walking direction; the species is less radial than *Libinia* and less parallel than *Procambarus*. Their Figure 1B shows a time-varying trajectory for a leading L4 during sideways walking. This supports a broad elliptical resting support pattern and phase-dependent foot trajectories—not a requirement that each foot remain radially outward from its own socket throughout gait. See [Vidal-Gadea et al. (2008)](https://doi.org/10.1016/j.asd.2007.06.002), especially Figures 1, 7 and 8, and the methods defining stance width and dactyl displacement.

**Acceptance rule:** test proximal attachment and bind-pose anatomy, joint/workspace feasibility, planted-contact stability and swing continuity, and the whole-animal stance envelope as separate concerns. Do not turn a local joint-axis direction into a distal-foot constraint. Do not claim quantitative biological fidelity until independent dactyl coordinates and uncertainties have been digitised. Rendered visual inspection remains mandatory at the tested commit.
