# Crab Walking-Leg Anatomy and Locomotion Audit

**Audit status: NOT ANATOMICALLY COMPLETE.** This audit compares the current implementation with published brachyuran morphology and locomotion. It records verified defects rather than treating a passing unit test as evidence of biological fidelity.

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

## Segment proportion audit and current adjustment\n\nVidal-Gadea et al. (2008) report *Carcinus maenas* L5 merus, carpus and propus lengths normalised to thorax size of approximately 0.34, 0.09 and 0.23. The authored values are 0.32, 0.09 and 0.23, respectively. The remaining coxa, basiischium and dactylus values are model-specific approximations because the paper excludes coxa and dactyl from its direct segment-length comparison. The whole-leg length plotted for *Carcinus* is approximately 1.3–1.4 thorax-size units.\n\nThe user-facing silhouette nevertheless read too elongated. The complete limb is therefore uniformly scaled to 0.92 at the coxa root. This preserves the published-like proportions among podomeres and reduces total reach by 8%; it is an explicit visual proportion adjustment, not a claim that the paper measured a 0.92 correction. The coxa socket remains fixed to the carapace, and distal reachable-workspace calculations use the same factor. A regression test asserts the factor and checks the scaled bone lengths.\n\n## Required implementation work before claiming anatomical correctness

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
