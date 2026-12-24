# *Carcinus maenas* Kinematic Evidence Register

**Status:** literature extraction v0.1; source-backed constraints only.  
**Primary source:** Vidal-Gadea, Rinehart & Belanger (2008), *Arthropod Structure & Development* 37:95–108, DOI [10.1016/j.asd.2007.06.002](https://doi.org/10.1016/j.asd.2007.06.002). [Open full text](https://bpb-us-w2.wpmucdn.com/about.illinoisstate.edu/dist/d/46/files/2019/10/Vidal_Gadea_2008.pdf).

This register distinguishes what the paper measured from what is available to us in a reusable numerical form. It is not a reconstructed biological ground-truth dataset.

A machine-readable extraction record now exists at [`datasets/vidal-gadea-2008-fig1b-carcinus-l4-leading.json`](./datasets/vidal-gadea-2008-fig1b-carcinus-l4-leading.json), validated against [the companion JSON Schema](./carcinus-kinematics.schema.json). Its status is **pending**: it records the exact source panel and acquisition provenance, but contains no digitised samples until the figure crop and scale bars can be calibrated and independently traced.

## Evidence and acquisition

The study compared *Carcinus maenas* with *Libinia emarginata* and *Procambarus clarkii*. Six animals of each species were filmed, with five to eight trials per animal. Three cameras captured animals walking and standing on a flat, level felt substrate covered by a thin layer of sand. Recording rate was 30 frames/s. The authors used Peak Motus 3D motion analysis; raw coordinates were aligned and averaged in MATLAB to produce species caricatures.

For *Carcinus*, the carapace landmarks included the rostrum tip, repeated widest points, and posterior thorax midline. Leg landmarks were placed at distal segment ends. The ischium landmark on L2 was obstructed. Leg insertion points were measured in x/y/z relative to the rostrum. Distal joint angles were measured directly; proximal TC and CB angles were inferred from displacement of the ischium relative to the leg insertion point.

**Evidence classification:** direct 3D acquisition, but published numerical availability is incomplete. The article does not provide a downloadable per-frame 3D coordinate/angle table or raw video. Figure 1 publishes a representative fourth leading-leg trace with stance/swing shading and angular excursions; this is suitable for cautious figure digitisation, not equivalent to the original observations. Its plotted time and angle scale bars are 500 ms and 90°.

## Anatomical ontology

The *Carcinus* walking leg is described as six serial podomeres:

1. Coxa
2. Basiischium (basis and ischium fused)
3. Merus
4. Carpus
5. Propodus (also termed propus)
6. Dactylus

The six articulations, including the thorax attachment, are TC, CB, BM, MC, CP and PD. The paper describes the crab joints as predominantly uniplanar. TC and CP act in the frontal plane; CB, MC and PD act in the transverse plane. BM is diagonal to those planes (less so in *Carcinus* than in *Libinia*) and rotates the leg's longitudinal axis anteriorly. This anatomy must not be represented as six interchangeable hinges.

## Quantitative observations

### Joint total ranges of motion

Table 3 reports the following *Carcinus* total ROM values (mean ± reported dispersion, degrees):

| Joint | Total ROM | Evidence interpretation |
|---|---:|---|
| TC | 123 ± 24° | Horizontal/frontal-plane joint |
| BM | 26 ± 6° | Diagonal-plane joint |
| CP | 79 ± 11° | Horizontal/frontal-plane joint |
| CB | 138 ± 15° | Vertical/transverse-plane joint |
| MC | 123 ± 22° | Vertical/transverse-plane joint |
| PD | 151 ± 11° | Vertical/transverse-plane joint |

**Do not convert these total excursions directly into symmetric signed solver bounds.** The methods describe moving joints of cooled, anaesthetised animals through their available ranges. The table does not give a common signed zero convention or the directional endpoints required to define each model's lower and upper limits. Total ROM, directional endpoint allocation, operational solver bounds, gait excursion and preferred posture must remain separate fields. Mean ± dispersion is not an absolute individual limit.
The table presents pooled joint ranges rather than a complete leg-pair-specific ROM map. Do not assign each pooled mean ± dispersion to every pereopod as though each leg had an independently measured identical envelope. In particular, the same paper identifies Carcinus L5 as shortened/widened and specialised for swimming; L5 must remain separately parameterised until its own locomotor task and ROM are extracted.

### Resting TC joint angles

The paper reports the following *Carcinus* TC angles in its resting-stance analysis:

| Leg | Mean ± reported dispersion |
|---|---:|
| L2 | 159 ± 9° |
| L3 | 174 ± 4° |
| L4 | 175 ± 3° |
| L5 | 169 ± 6° |

These are posture observations, not ROM endpoints. The other resting joint-angle means are presented graphically in Figure 8, not as a machine-readable table in the article. Do not invent exact values by reading approximate bar heights as precise measurements.

### Segment proportions

For L5, the paper reports segment lengths normalised to thorax size. The merus is 0.34 ± 0.03, carpus 0.09 ± 0.01, and propus 0.23 ± 0.02. The coxa and dactylus were excluded from the authors' segment-length comparison because the CB musculature lies largely within the thorax and the dactyl houses no musculature. These values are not absolute lengths and must retain their thorax-size normalisation.

The study reports that *Carcinus* legs are generally similar in morphology and increase slightly in length posteriorly, except L5, which is shorter and wider and specialised for swimming. Do not copy L2–L4 proportions onto L5 or treat L5 as an ordinary walking leg.

### Whole-leg horizontal workspace and stance

The combined horizontal ROM for *Carcinus* legs is reported as 223 ± 5°. The authors also measured resting limb arrangements, insertion points, dactyl placement and stance width. Figure 7 provides averaged spatial caricatures and normalised plots, not individual per-frame footfall coordinates. These are morphology/posture constraints, not dynamic foot-placement ground truth.

### Dynamic gait evidence

Figure 1B shows the typical angular excursions of the fourth leading leg (right side in the illustrated sideways-walking example). It labels stance (ground contact) and swing (no ground contact), and plots TC, CB, MC, CP and PD angular traces. The figure caption describes trajectories of marked points along the leg and thorax. The representative trace is useful for qualitative phase and shape comparison; any digitised series must record image resolution, axis calibration, trace-picking uncertainty and the fact that it is a published representative trace rather than a population-level raw dataset.

## What this source can and cannot validate

| Candidate validation target | Status | Reason |
|---|---|---|
| Six-podomere topology and fused basiischium | Supported | Explicit anatomical description |
| Six named articulations and joint-plane distinctions | Supported | Explicit joint definitions and movement planes |
| Aggregate joint total ROM | Supported with caveats | Table 3; not signed limits or individual envelopes |
| L5 merus/carpus/propus proportions | Supported with caveats | Normalised segment measurements |
| Resting TC angles by leg | Supported | Explicit numerical values |
| Representative L4 leading-leg angular trace | Figure-level only | Digitisation required; one representative trace |
| Population distribution of complete joint trajectories | Not available | No raw per-frame numerical dataset |
| Per-leg 3D dactyl-tip trajectories over complete strides | Not available as downloadable data | 3D filming described, but raw coordinates not published |
| Contact force, friction, slip, substrate compliance | Not measured in this study | Flat substrate and kinematics, not force-resolved contact mechanics |
| Hermit-crab locomotion | Not supported | Different taxon; requires separate evidence |

## Required extraction protocol before using digitised figures

1. Preserve the source PDF and record its checksum, page number and figure/panel.
2. Digitise each plotted trace independently; do not infer hidden dimensions or reconstruct 3D coordinates from a 2D graph.
3. Calibrate the horizontal axis from the 500 ms scale bar and the vertical axis from the 90° scale bar; verify whether the plotted scale applies identically to all traces.
4. Record pixel coordinates, converted values, trace identity, stance/swing intervals and per-point digitisation uncertainty.
5. Have a second independent pass digitise the same trace; quantify inter-annotator disagreement.
6. Store the result as **figure-digitised representative kinematics**, not raw observations or a population distribution.
7. Keep it out of held-out validation if it was used to tune the gait profile.

## Source locator

- Methods: journal pp. 97–98 (three-camera filming, landmarking, 30 fps, coordinate processing and joint-angle measurement).
- Figure 1: journal p. 96 (representative dynamic trace and stance/swing intervals).
- Table 3: journal p. 102 (joint total ROM).
- Segment proportions: journal p. 103 (normalised segment lengths).
- Resting TC angles: journal p. 104 (resting joint posture).
- Figure 7: journal pp. 104–105 (insertion points, dactyl placement and stance geometry).

**Interpretive rule:** this source is strong enough to constrain anatomy, aggregate ROM, resting posture and a representative gait trace. It is not sufficient to manufacture a full 3D biological trajectory corpus. Missing raw data remains missing.

## Complementary leading/trailing motor-pattern evidence

Clarac, Libersat, Pflüger & Rathmayer (1987), “Motor Pattern Analysis in the Shore Crab (*Carcinus maenas*) Walking Freely in Water and on Land,” *Journal of Experimental Biology* 133:395–414, DOI [10.1242/jeb.133.1.395](https://doi.org/10.1242/jeb.133.1.395), recorded EMGs from both leading and trailing legs during free lateral walking on land and underwater.

The authors report distinct power-stroke/return-stroke muscle recruitment:
- **Trailing leg:** levator, flexor and closer muscles are active during the return stroke; depressor, extensor and opener muscles are active during the power stroke.
- **Leading leg:** flexor and closer muscles are active during the power stroke; extensor and opener muscles during the return stroke.
- Trailing steps are shorter and less variable in duration than leading steps.
- Overall EMG patterns are broadly similar on land and underwater, but on land the power stroke lasts longer and recruits additional motor-neuron activity in some muscles.

**Evidence class:** direct neuromuscular observation in *Carcinus*. It supports direction-relative leading/trailing role asymmetry and argues against assigning identical stroke mechanics to every leg. It does **not** provide a complete joint-angle or dactyl-tip trajectory dataset; EMG timing must not be relabelled as measured joint kinematics. The article's figures are potential sources for manual extraction of step-duration distributions, subject to figure resolution and sampling uncertainty.

## Functional joint use: a second, complementary source

Dewell, R.B. & Belanger, J.H. (2008). “Degree of neuromuscular facilitation is correlated with contribution to walking in leg muscles of two species of crab.” *Journal of Comparative Physiology A* 194:1031–1041. DOI [10.1007/s00359-008-0374-7](https://doi.org/10.1007/s00359-008-0374-7). [Open full text](https://citeseerx.ist.psu.edu/document?doi=d411048b8c1c85d3348c68448ee1402e0f91f1aa&repid=rep1&type=pdf).

This study compares sideways-walking *Carcinus maenas* with forward-walking *Libinia emarginata*. It describes **five joints contributing to walking output**: two operated by proximal muscles and three by distal musculature. For the third and fourth legs, TC, MC and PD act as motors during sideways walking but as struts during forward walking; CB and CP act as struts during sideways walking but as motors during forward walking. It further describes MC and PD as moving the leg mediolaterally and CP as moving it rostrocaudally.

This functional account does not list BM among the five joints contributing to walking output. That is not evidence that the BM articulation is anatomically absent: Vidal-Gadea et al. (2008) explicitly identify and measure BM and report its total ROM. The two papers answer different questions—anatomical articulation/range versus functional neuromuscular contribution—and their difference must remain visible in the model evidence.

**Modelling consequence:** do not equate six anatomical articulations with six independently actuated gait DOFs. Keep separate fields for anatomical articulation, measured mobility/ROM, muscle actuation evidence, gait-specific motor/strut role, and solver participation. BM's functional role in the target gait is unresolved by these sources; do not silently delete it or assume it is an independently commanded motor. This should be investigated in the joint-frame and actuator mapping sprint.

## Reconciliation against the current production rig

The current `src/articulation/CrabLegArticulation.ts` production chain is built as:

- **Solver coordinates:** BM, MC, CP and PD.
- **Held fixed:** TC and CB.
- **BM's implemented role:** horizontal merus yaw, used as the chain root to reposition the knee.
- **Effector:** terminal dactyl tip.

This is an engineering choice, not a literature-derived actuator map. It differs from Dewell & Belanger's functional account, which identifies TC, CB, MC, CP and PD as joints contributing to walking output, with TC/MC/PD acting as motors and CB/CP as struts during sideways walking. BM is not included in that five-joint account. The anatomical study nevertheless identifies BM as an articulation and reports a total ROM of 26 ± 6°.

The present implementation therefore has three unresolved biological mismatches:
1. It permits BM as an independent solver coordinate although the functional source does not identify it among the five walking-output joints.
2. It fixes TC and CB despite the functional source assigning them gait-dependent motor/strut roles.
3. It treats CP as a freely available IK coordinate, whereas the functional source describes it as a strut during sideways walking. A strut may move passively; it should not automatically be interpreted as an independently commanded motor.

This is not proof that the existing kinematic chain cannot realise plausible poses. It is proof that the present chain's active-coordinate selection is not yet biologically validated. An IK coordinate is a numerical degree of freedom, not a statement about muscle actuation. Keep at least these model properties separate: anatomical articulation, available mechanical mobility, active muscle/neuromuscular drive, passive/strut role, and numerical solver participation.

**Required follow-up before biological solver acceptance:** compare the current four-coordinate chain with evidence-aligned alternatives. At minimum, model TC/CB/MC/CP/PD functional roles explicitly and retain BM as an anatomical joint with unresolved gait-actuation status. Evaluate whether strut joints should be passive/compliant or simply remain geometric solver freedoms; do not silently map either choice to biological actuation. The constrained QP/CCD comparison remains a numerical solver experiment until this joint-role mapping is resolved.

## Direct leading/trailing joint kinematics and proprioception (1971)

Clarac, F. & Coulmance, M. (1971). “La marche latérale du crabe (Carcinus): Coordination des mouvements articulaires et régulation proprioceptive.” *Zeitschrift für Vergleichende Physiologie* 73:408–438. DOI [10.1007/BF00297955](https://doi.org/10.1007/BF00297955). [Publisher record and abstract](https://link.springer.com/article/10.1007/BF00297955).

The publisher's abstract reports that the authors filmed lateral walking at **50 frames/s**, measured three joint angles—CB, MC and PD—and recorded EMG from the meropodite flexor/extensor pair and the levator. It distinguishes leading from trailing legs and reports that the angular sector traversed at each articulation differs with leading/trailing role. The summary describes synchronous elevation of trailing legs with flexion/closure of distal segments, versus elevation, extension and closure of leading legs, with antagonist contraction alternating through the sequence. Joint fixation (CB or MC) and muscle cuts were used to expose intersegmental proprioceptive loops. The authors interpret elevation as centrally programmed and proprioceptively adjusted.

**Evidence class:** direct *Carcinus* kinematic/EMG study, but the accessible publisher record provides only the abstract; the full article is subscription content. It is strong evidence that joint excursions and motor pattern are direction-relative, and that proprioception adjusts centrally organised movement. It does not provide a reusable numerical trajectory dataset in the accessible record. Do not invent angular ranges or step timing from the abstract.

### What this adds to the BM question

This 1971 dynamic study measures CB, MC and PD, while Vidal-Gadea et al. (2008) Figure 1 plots TC, CB, MC, CP and PD during a representative *Carcinus* stride; BM is absent from both published dynamic joint sets. Vidal-Gadea et al. separately describe BM as rotating the leg axis forwards, and report its anatomical total ROM. Dewell & Belanger (2008) likewise identify five joints contributing to walking output—TC, CB, MC, CP and PD—without listing BM.

Together these sources support the **inference** that BM is principally an anatomical leg-orientation/posture articulation rather than a demonstrated cyclic gait actuator. This is not a direct proof that BM never moves during walking. For now, keep BM in the anatomical skeleton and retain its measured ROM, but do not treat its use as a cyclic independent gait command as biologically established. A fixed or slowly varying posture coordinate is a defensible hypothesis to test against the current active-BM implementation.

## Three-dimensional locomotion under changing load (2004 thesis)

Schreiner, J.N. (2004). *Adaptations by the locomotor systems of terrestrial and amphibious crabs walking freely on land and underwater*. M.S. thesis, Louisiana State University, Biological Sciences. DOI [10.31390/gradschool_theses.1349](https://doi.org/10.31390/gradschool_theses.1349). [LSU repository record and abstract](https://repository.lsu.edu/gradschool_theses/1349). The repository states that the entire work was released for worldwide access and provides a download link; the full PDF has not yet been ingested into this register, so detailed figure/table extraction remains pending.

The abstract reports free-walking video and 3D motion-analysis reconstruction for *Carcinus maenas* and three other crab species, on land and underwater. For shore crabs it reports:
- MC (meropodite-carpopodite) excursions of trailing legs significantly greater than leading legs on land.
- Return-stroke angular velocities significantly greater on land than underwater.
- PD (propodite-dactyl) joints acting as struts to support body weight during locomotion, but acting as thrust generators in trailing legs on land.
- Swing duration decreasing under increased load.
- Predominant alternating-tetrapod coordination during lateral walking.

**Evidence class:** direct 3D locomotor kinematics and behavioural/functional analysis for *Carcinus*, with results presently available here only from the thesis abstract. This is a high-priority source for full extraction because it directly addresses leg role, joint excursion, stroke velocity and load condition. Do not turn abstract-level significance statements into numerical values or per-leg trajectories until the thesis figures/tables are extracted.

### Implications for the model and test oracles

1. Leading/trailing asymmetry is not merely a phase label: MC excursion and return-stroke angular velocity differ by role and substrate/load condition.
2. PD is not adequately represented by one universal flexion trajectory. Its function can switch between supporting load (strut) and generating thrust (in trailing legs on land).
3. Swing fraction should be conditional on load state; a fixed swing fraction cannot be treated as a biological constant across land/water conditions.
4. A test that applies the same joint excursion, angular-velocity and contact-role oracle to every leg is biologically under-specified.
5. This source is suitable for defining future held-out validation strata: leading/trailing × land/underwater × load condition × leg pair. Exact sample sizes, numerical effect sizes and uncertainty must be extracted from the full thesis before use.

## Dactyl contact sensing during stance (1987)

Libersat, F., Clarac, F. & Zill, S. (1987). “Force-sensitive mechanoreceptors of the dactyl of the crab: single-unit responses during walking and evaluation of function.” *Journal of Neurophysiology* 57(5):1618–1637. DOI [10.1152/jn.1987.57.5.1618](https://doi.org/10.1152/jn.1987.57.5.1618). [PubMed record](https://pubmed.ncbi.nlm.nih.gov/3585482/).

The study recorded individual force-sensitive mechanoreceptors in the dactyl of freely walking *Carcinus maenas* and mechanically/electrically stimulated them in freely moving animals. The abstract reports that these receptors fire during stance and are silent during swing, with regular phase relationships to leg-muscle motor-neuron bursts. It also distinguishes the more forceful active push of trailing legs from the less forceful pull of leading legs.

**Evidence class:** direct sensory physiology during free walking. It does not supply dactyl-tip trajectories or force magnitudes in the accessible abstract, but it establishes that biological stance is coupled to dactyl loading/contact feedback, not merely to an internally scheduled gait phase.

### Consequence for stance-anchor tests

A test that proves only that the rendered dactyl remains at a latched procedural world-space anchor validates anchor retention, not biological stance. A stronger software contract must separately test: (a) geometric substrate contact, (b) contact/load state, (c) anchor creation only on touchdown/contact, (d) anchor persistence while stance load is present, and (e) release when the limb enters swing/unloads. Without a force/sensory model, the simulation can validate only its explicit kinematic contact-state abstraction; it must not claim to reproduce the crab's mechanoreceptor control loop.

## Contact-loss sensory gating and locomotion-mode transition (1986)

Bévengut, M., Libersat, F. & Clarac, F. (1986). “Dual locomotor activity selectively controlled by force- and contact-sensitive mechanoreceptors.” *Neuroscience Letters* 66(3):323–327. DOI [10.1016/0304-3940(86)90039-X](https://doi.org/10.1016/0304-3940(86)90039-x). [PubMed record](https://pubmed.ncbi.nlm.nih.gov/3725195/).

The authors recorded force- and contact-sensitive mechanoreceptors in the terminal segment of the last pair of walking legs in freely moving *Carcinus maenas*. The abstract reports receptor activity during stance and silence during swimming; loss of leg contact with the support coincided with the transition from walking to swimming. Selective electrical stimulation of the afferent fibres during swimming inhibited swimming.

**Evidence class:** direct sensory physiology and behavioural intervention in *Carcinus*. It supports a contact-dependent locomotor-mode gate, but the accessible abstract does not provide the full sensory transfer function, thresholds, force magnitudes or timing distributions. Do not implement an arbitrary binary contact switch and claim it reproduces this neural mechanism.

### Consequence for contact and gait-state architecture

The current simulation's stance anchor is a geometric memory of a procedural target. Biological evidence instead supports a layered state model: geometric proximity/contact, mechanical loading, sensory afferent activity, and locomotor-mode selection are distinct. A minimal kinematic approximation may implement a documented contact proxy and a separately documented mode transition; it must not conflate these with force-resolved substrate mechanics or a validated neural circuit. The last-pair evidence is especially relevant to the model's posterior-most walking leg and should not be indiscriminately applied as an identical sensory rule to every leg.

## Clarification of the 2008 kinematic and posture evidence

Full-text inspection of Vidal-Gadea et al. (2008) confirms several important scope limits:

- Six animals per species were filmed, with five to eight trials per animal, using three cameras and a 30-frame/s recording rate on an unobstructed, level felt substrate with a thin sand layer.
- Figure 1's *Carcinus* dynamic trace is a **representative fourth-leg (L4) leading-leg stride**, not a pooled or leg-pair-complete trajectory dataset. It plots TC, CB, MC, CP and PD; BM is not included in that dynamic trace. Distal joint angles were measured directly, whereas TC and CB were inferred from landmark displacement.
- Figure 5's individual-joint ROM distributions distinguish L2 and L5, with n=10 in the displayed boxplots; Table 3 reports aggregate joint ROM and must not be used as if it were a leg-specific signed limit.
- Figure 8 separately reports resting joint angles by leg pair, including BM. Therefore BM is demonstrably part of the anatomical/resting-posture configuration. Its omission from the representative dynamic trace does **not** prove it is immobile or never varies during gait. The defensible conclusion is narrower: the cited dynamic trace does not establish a cyclic BM trajectory, so cyclic BM actuation remains unvalidated.
- The authors report *Carcinus* L5 as shorter and wider and specialised for swimming. The four walking pairs L2–L5 therefore should not be assigned one undifferentiated locomotor role; L5's walking and swimming contexts need separate treatment.

**Correction to interpretation:** retain BM in the skeleton and preserve its anatomical ROM and resting-posture contribution. Treat “BM as posture/orientation coordinate rather than cyclic gait actuator” as a testable modelling hypothesis, not a literature-established fact. A decisive test requires BM-resolved time series or direct neuromuscular evidence during the relevant gait and leg-pair conditions.

## Parameter provenance table (CRAB-0.2)

Canonical machine-readable registry: [`crab-parameter-provenance.json`](./crab-parameter-provenance.json), validated against [`crab-parameter-provenance.schema.json`](./crab-parameter-provenance.schema.json) by `tests/crab_evidence_register.test.ts`.

| Provenance ID | Runtime Symbol (`src/`) | Evidence Class | Value / Range | Uncertainty / Boundary | Source Locator | Validation Test |
|---|---|---|---|---|---|---|
| `crab.anatomy.podomere_count` | `CRAB_WALKING_LEG_ANATOMY` (`CrabLegArticulation.ts`) | Direct measurement | `6` podomeres / articulations | Cheliped L1 excluded | Vidal-Gadea et al. (2008) §2, Fig. 1A (`10.1016/j.asd.2007.06.002`) | `tests/crab_locomotion_spec.test.ts` |
| `crab.anatomy.podomere.merus_carpus_propodus` | `CRAB_WALKING_LEG_ANATOMY.podomeres` | Comparative / approx. | `merus: 0.32`, `carpus: 0.09`, `propodus: 0.23` | L5 SD: `0.34±0.03`, `0.09±0.01`, `0.23±0.02`; merus `-0.02`; L5 pooled to L2–L5 | Vidal-Gadea et al. (2008) §3.3, p. 103 | `tests/crab_qp_temporal_sweep.test.ts` |
| `crab.anatomy.podomere.coxa_basiischium_dactylus` | `CRAB_WALKING_LEG_ANATOMY.podomeres` | Project heuristic | `coxa: 0.14`, `basiischium: 0.11`, `dactylus: 0.26` | Excluded in source length comparison | Chronos Aquarium + Vidal-Gadea et al. (2008) p. 103 exclusion | `tests/crab_locomotion_spec.test.ts` |
| `crab.anatomy.leg_length_scale` | `CRAB_LEG_LENGTH_SCALE` | Project heuristic | `0.92` | Visual carapace-to-leg silhouette balance | `src/articulation/CrabLegArticulation.ts` | `tests/crab_locomotion_spec.test.ts` |
| `crab.rom.tc.total_width_ref` | `CRAB_TC_ROM_RAD` | Direct measurement (ref.) | `2.146755` rad (`123°`) | `±24°` SD; unsigned width only | Vidal-Gadea et al. (2008) Table 3, p. 102 | `tests/crab_locomotion_spec.test.ts` |
| `crab.rom.cb.total_width_and_split` | `CRAB_HINGE_LIMITS.basiischium` | Direct width + heuristic split | `[-0.12, 2.2886]` rad (`138°` span) | Width `±15°` SD; `-0.12` split is heuristic | Vidal-Gadea et al. (2008) Table 3, p. 102 | `tests/crab_locomotion_spec.test.ts` |
| `crab.rom.bm.total_width_and_split` | `CRAB_HINGE_LIMITS.merus` | Direct width + heuristic split | `[-0.20, 0.2538]` rad (`26°` span) | Width `±6°` SD; `-0.20` split & cyclic role unresolved | Vidal-Gadea et al. (2008) Table 3, p. 102; Fig. 8 | `tests/crab_locomotion_spec.test.ts` |
| `crab.rom.mc.total_width_and_split` | `CRAB_HINGE_LIMITS.carpus` | Direct width + heuristic split | `[-0.35, 1.7968]` rad (`123°` span) | Width `±22°` SD; `-0.35` split heuristic | Vidal-Gadea et al. (2008) Table 3, p. 102 | `tests/crab_locomotion_spec.test.ts` |
| `crab.rom.cp.total_width_and_split` | `CRAB_HINGE_LIMITS.propodus` | Direct width + heuristic split | `[-0.24, 1.1388]` rad (`79°` span) | Width `±11°` SD; `-0.24` split heuristic | Vidal-Gadea et al. (2008) Table 3, p. 102 | `tests/crab_locomotion_spec.test.ts` |
| `crab.rom.pd.total_width_and_split` | `CRAB_HINGE_LIMITS.dactylus` | Direct width + heuristic split | `[-0.18, 2.4554]` rad (`151°` span) | Width `±11°` SD; `-0.18` split heuristic | Vidal-Gadea et al. (2008) Table 3, p. 102 | `tests/crab_locomotion_spec.test.ts` |
| `crab.ik.operational_bm_bounds` | `CRAB_IK_OPERATIONAL_LIMITS.merus` | Project heuristic | `[-0.20, 0.20]` rad | Software operational envelope | `src/articulation/CrabLegArticulation.ts` | `tests/crab_qp_temporal_sweep.test.ts` |
| `crab.ik.tc_polar_cone` | `getCrabCoxaConstraint` | Project heuristic | `polar: [0, 0.34]`, `twist: [-0.04, 0.04]` | Operational ball-socket cone; distinct from `123°` TC ROM | `src/articulation/CrabLegArticulation.ts` | `tests/crab_qp_temporal_sweep.test.ts` |
| `crab.posture.rest_angles` | `CRAB_REST_ANGLES` | Project heuristic | `{ coxa: 1.78, merus: 1.82, carpus: 0.78, dactylus: 0.55 }` | Bind geometry, not Fig. 8 empirical posture | `src/articulation/CrabLegArticulation.ts` | `tests/articulation.test.ts` |
| `crab.posture.radial_fan_per_pair` | `CRAB_RADIAL_FAN_ANGLE_PER_PAIR` | Project heuristic | `0.26` rad/pair | Qualitative elliptical spacing vs Fig. 7–8 | `src/articulation/CrabLegArticulation.ts` | `tests/crab_behavior.test.ts` |
| `crab.posture.distal_reach_fraction` | `CRAB_DISTAL_REACH_FRACTION` | Project heuristic | `0.88` | Shared home/reach reserve | `src/articulation/CrabLegArticulation.ts` | `tests/crab_locomotion_spec.test.ts` |
| `crab.gait.tetrapod_support_groups` | `getCrabLegGaitProfile` | Derived / synthesis | `L2/L4/R3/R5` vs `L3/L5/R2/R4` (`0.5` cycle) | Broad pattern; cycle-level variance uncalibrated | Herreid & Full (1988) pp. 357–376; Schreiner (2004) | `tests/crab_locomotion_spec.test.ts` |
| `crab.gait.shore_crab.phase_dispersion` | `getCrabLegGaitProfile` | Project heuristic | `±0.11` cycles (`strideScale` `0.94..1.06`, `swingScale` `0.84..1.16`) | Procedural variability bound (`0.1075 < 0.11`) | `src/articulation/CrabLegArticulation.ts` | `tests/crab_locomotion_spec.test.ts` |
| `crab.gait.shore_crab.stride_and_duty` | `CRAB_GAIT_CONFIG.shore_crab` (`crabGait.ts`) | Mechanical consequence + heuristic values | `strideLength: 0.35`, `swingFraction: 0.42` (`[0.40, 0.44]`) | Exact distance-coupled law; numerical speed scaling uncalibrated | `src/simulation/crabGait.ts` | `tests/crab_locomotion_spec.test.ts` |
| `crab.gait.hermit_crab.placeholder` | `CRAB_GAIT_CONFIG.hermit_crab` (`crabGait.ts`) | Project heuristic | `3` pairs, `strideLength: 0.29`, `swingFraction: 0.42` | Unvalidated anomuran placeholder | `src/simulation/crabGait.ts`; Chapple (2012) scope warning | `tests/crab_locomotion_spec.test.ts` |
| `crab.ik.temporal_continuity_guard` | `CrabDlsIKSolver.update` (`CrabDlsIKSolver.ts`) | Project heuristic | `min(0.30, 18 * dt)` rad | Software continuity cap, not actuator physiology | `src/articulation/CrabDlsIKSolver.ts` | `tests/crab_qp_temporal_sweep.test.ts` |

### Missing, pending, and inferred data

- **`crab.kinematics.fig1b_l4_leading_traces` (`status: pending_extraction`):** `datasets/vidal-gadea-2008-fig1b-carcinus-l4-leading.json` records `status = "pending"` with empty `samples: []` until the preserved page-96 figure raster, `500 ms` / `90°` pixel scale bars, and independent second pass are completed.
- **`crab.kinematics.schreiner_load_and_role_metrics` (`status: pending_extraction`):** Schreiner (2004) currently supplies abstract-level qualitative differences only; full-text thesis tables/figures are not yet extracted.
- **`crab.posture.empirical_resting_tc_angles` (`status: reference_only`):** Resting TC means (`L2: 159±9°`, `L3: 174±4°`, `L4: 175±3°`, `L5: 169±6°`) are recorded as reference-only posture data; non-TC resting means appear only graphically in Figure 8 and are not approximated.
- **Pair-specific L2–L4 podomere proportions (`missingDataNote`):** Vidal-Gadea et al. (2008) report normalised merus/carpus/propus lengths on L5 only; copying L5 ratios (with merus `0.34 -> 0.32`) across L2–L5 is explicitly labelled a comparative/heuristic approximation.
- **`crab.neuro.dactyl_load_and_mode_gating` (`status: missing`):** Libersat et al. (1987) and Bévengut et al. (1986) mechanisms remain outside the kinematic controller pending CRAB-4.2.
