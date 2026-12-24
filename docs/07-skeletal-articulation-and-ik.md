---
title: "Skeletal Articulation, Inverse Kinematics & Terrain Contact"
abstract: "This document records the integrated skeletal-articulation architecture, constrained inverse-kinematics solvers, appendage rigs, and terrain-contact queries, together with its stated implementation boundaries."
domain: biomechanics
tags: ["skeletal articulation", "inverse kinematics", "terrain contact", "animation"]
authors: []
authorshipStatus: unknown
implementationStatus: not-assessed
evidenceClass: not-assessed
lastReviewed: null
relatedEntries: []
references: []
---

# Skeletal Articulation, Inverse Kinematics & Terrain Contact

**Status:** first integrated implementation committed in source; crab walking legs use constrained CCD, chelipeds use native three-bone merus/propodus/dactylus chains with a constrained dactyl hinge, shrimp abdomen and rigid appendage roots use a branched native Three.js skeleton, and BVH terrain queries are registered against the live sand mesh and refitted after terrain deformation. Fish axial skeletons remain follow-on work; task-driven cheliped grasp IK is out of scope.  
**Design objective:** reuse established geometric solvers while keeping anatomy, gait, contact policy and ecological state project-owned.

## 1. Implemented architecture

The runtime now has four distinct layers:

1. **Anatomy:** topology-independent joint definitions, segment lengths, joint kinds, axes, angular ranges and preferred bend directions.
2. **Motion controller:** species-specific gait phase, stance/swing timing, foothold commitment, obstacle clearance and unreachable-contact release.
3. **Algorithm adapters:** CCD and FABRIK are exposed behind a project-owned solver factory; the crab reference rig currently uses CCD.
4. **Rendering/contact:** Three.js `Bone`/`Skeleton` transforms drive articulated meshes. `three-mesh-bvh` accelerates downward raycasts against explicitly registered walkable meshes.

Simulation coordinates and velocities remain authoritative. Skeletal transforms are presentation state; IK must never write back into ecological simulation state.

### Data flow

```text
Simulation state + species behaviour
                |
                v
        Project-owned gait controller
                |
        persistent foot anchors / swing targets
                |
                v
    Terrain contact + obstacle clearance
                |
                v
    Project IK adapter -> CCD or FABRIK
                |
                v
       Three.js Bone / Skeleton hierarchy
                |
                v
          Existing renderer
```

## 2. Dependencies and adoption

| Library | Version / status | Responsibility |
|---|---|---|
| Three.js | Existing `^0.186.0` dependency | Bone hierarchy, Skeleton, transforms, quaternion/matrix operations |
| Vendored IK-threejs | Upstream commit `7898f4a82c86adf5968d62b807b55e8884c6a29d`; see `vendor/ikthree` | CCD and FABRIK algorithms, with local fixes for hinge-axis singularity handling and omitted iteration defaults |
| `three-mesh-bvh` | `0.9.18`, direct dependency | BVH-accelerated raycasts and mesh spatial queries |
| Rapier | Not added | Reserved for future cases requiring actual rigid-body joint dynamics |

The upstream solver is vendored under `vendor/ikthree` from commit `7898f4a82c86adf5968d62b807b55e8884c6a29d`, with its MIT licence retained. Two narrow defects are patched locally: an impossible conjunction in the hinge-axis singularity guard, and an iteration configuration expression that produced NaN when the optional iteration count was omitted. The integration remains isolated behind `src/articulation/IKSolverFactory.ts`; the FABRIK/FABRIK algorithms themselves are not reimplemented.

No Rapier dependency is present. Creating rigid bodies for every crab segment would add unnecessary solver and collision work for the current kinematic locomotion model.

## 3. Project-owned anatomical schema

`src/articulation/Anatomy.ts` defines topology-independent `SkeletalAnatomyDefinition`, `AnatomicalJointDefinition`, `PodomereDefinition`, and `ArticulationDefinition` types, plus `validateBrachyuranWalkingLegOntology`. Validation rejects:

- duplicate or empty joint, podomere, or articulation identifiers;
- missing parents, multiple roots and disconnected joints;
- cycles in the parent hierarchy;
- non-finite or invalid segment lengths and podomere-to-joint length mismatches;
- missing, duplicated, misordered, or wrong-plane canonical brachyuran frames (`coxa..dactylus`, `TC..PD`);
- invalid hinge limits, non-unit or non-orthogonal axes, and invalid `localFrame` handedness/orthogonality;
- invalid measured ROM uncertainty or missing evidence fields (`measuredRom`, `muscleActuation`, `gaitRole`, `solverParticipation`) under strict brachyuran validation;
- invalid preferred bend directions.

Anatomy definitions are independent of mesh vertex topology. Mesh replacement or retopology must not require a change to joint identity or chain topology.

### Crab reference anatomy

`CRAB_WALKING_LEG_ANATOMY` (`appendageClass: 'walking_pereopod'`) defines six serial podomeres (`CRAB_PODOMERE_LENGTHS`) and six named joint frames: `TC`, `CB`, `BM`, `MC`, `CP`, and `PD`, each separating anatomical presence, measured ROM/uncertainty, muscle actuation evidence, gait motor/strut role, and numerical IK solver participation. The renderer has independent bones for coxa, basiischium, merus, carpus, propodus and dactylus, plus a terminal foot-tip effector; `CrabArticulationRig` reads segment lengths directly from `CRAB_PODOMERE_LENGTHS`.

| Joint | Anatomical articulation | Solver constraint |
|---|---|---|
| TC | Thorax–coxa | Ball-socket; narrow polar excursion, unrestricted azimuth (`tangent_plane_disk_2d`) |
| CB | Coxa–basiischium | Vertical-plane hinge |
| BM | Basiischium–merus | Horizontal-plane hinge (`muscleActuation: unresolved`; `gaitRole: posture_orientation_hypothesis`) |
| MC | Merus–carpus | Vertical-plane hinge |
| CP | Carpus–propodus | Horizontal-plane hinge |
| PD | Propodus–dactylus | Vertical-plane hinge |

Cheliped anatomy (`CRAB_CHELIPED_ANATOMY`, `appendageClass: 'cheliped'`) remains a separate three-bone merus/propodus/dactylus chain with disjoint skeletons; task-driven grasp IK is out of scope.

## 4. Crab implementation

### 4.1 Bone hierarchy and solver

Each walking leg retains all six anatomical articulations, but foothold IK is deliberately bounded to [foot tip, dactylus, propodus, carpus, merus]. The horizontal merus/BM hinge may yaw the knee to reach lateral footholds; the coxa/TC and basiischium/CB joints remain fixed, preserving the authored outward and slightly upward support-thigh elevation. This is an explicit solver boundary, not an assertion that the proximal joints are anatomically fused. Shore crabs receive four walking-leg pairs; hermit crabs receive three.

**IK-threejs bind-frame convention is material to the limits.** The library constructs a canonical frame in which +Z follows the bind-pose child bone and +Y is projected anatomical up. The +X hinge axis therefore controls vertical-plane flexion; +Y controls horizontal-plane excursion. Its hinge angle is measured from an internal `swingRight` reference, not from zero quaternion rotation. The vertical hinge uses -X so its bind neutral is 0 radians; the horizontal hinge uses +Y and its bind neutral is 3π/2 radians. Authored angular limits are offsets from those neutral angles and are converted to the solver's absolute [0, 2π) intervals. The TC ball-socket uses +Z, the bind-bone direction, as its polar axis; azimuth remains unrestricted. These conventions prevent the solver from snapping a neutral limb to a constraint boundary.

Left/right mirroring is produced by transforming the canonical frame through each limb's actual bind direction. The constraint axis and scalar limits are therefore shared across contralateral limbs; negating the scalar limits again would double-mirror the joint.

The production crab CCD solver is configured for 192 iterations per renderer update (current source: `CrabLegArticulation.ts`). This is a configured maximum, not evidence that all iterations are always consumed. Targets are projected into reachable workspace, and the terminal dactyl tip—not the ankle—is the effector. No post-solve quaternion edits are allowed: they would invalidate the solved contact point.

The project-owned `createIKSolver` factory also exposes FABRIK through the same interface. FABRIK is available for later claw or specialised chain work; it is not needlessly run alongside FABRIK for the same leg.

### 4.2 Stance and swing

The crab rig now uses a committed foothold model:

**Stance**
- A foot target is stored in world space.
- The target remains fixed while the body translates or rotates.
- The target is converted into the crab's local frame before each solve.
- An unreachable anchor is released instead of pulling the limb indefinitely into a singular, fully extended pose.

**Swing**
- A phase-offset target advances along the body-relative stride.
- The foot follows a smooth lifted arc.
- The target is projected away from ordinary ellipsoidal obstacle bounds, except where it is already on an explicitly registered elevated support surface.
- Contact height is sampled at the target rather than copied from the crab body.
- At swing initiation, nine interior samples along the committed path determine the minimum sine-arc amplitude needed to clear registered terrain, while preserving exact lift-off and touchdown anchors. Sampling follows the same eased horizontal path parameter as the rendered swing; vertical lift remains parameterized by gait phase.

For brachyuran sideways walking, phase offsets form two alternating tetrapod support groups: left P2/P4 with right P3/P5, alternating against left P3/P5 with right P2/P4. Footholds are committed at the swing-to-stance transition rather than randomly resampled each frame, reducing foot sliding and target chatter. Newly generated targets are constrained to the reachable workspace of the distal chain.

### 4.3 Inter-limb coordination

Walking-leg targets are coordinated as a set before the IK solve. A swing leg is
kept at least a nominal 0.19 world units from the horizontal projection of
every other leg's current target. Four bounded relaxation passes distribute
corrections when multiple legs are in swing simultaneously. Pair corrections
are accumulated symmetrically from a per-pass snapshot (Jacobi relaxation), so
the result does not depend on leg iteration order. Stance targets are read-only
during this pass: a moving limb yields around a planted contact rather than
dragging the planted foot. The corrected target is re-sampled against the
walkable seabed while retaining its current swing-arc lift.

The default swing duty factor is 0.40. Per-limb stride and swing amplitudes are independently varied by stable identity-derived factors. Swing timing uses a bounded, monotonic
time warp that adds a subtle hesitation through the middle of the arc while
preserving exact lift-off and touchdown endpoints. This is intentionally a
small modulation, not a stop-start gait or a reversal of foot travel.

This is a foothold-level coordination constraint, not a full rigid-body
self-collision solver. It prevents multiple legs from requesting the same
foothold and reduces the most direct source of crossed distal trajectories.
It does not, by itself, mathematically guarantee non-intersection of every
intermediate podomere. Visual acceptance must therefore inspect the complete
limb silhouettes, including proximal segments, during simultaneous swing and
stance. A future segment-capsule constraint must be integrated with the IK
solve itself; post-solve bone edits are prohibited because they invalidate
terminal contact and joint limits.

### 4.3 Contact policy

The crab rig first uses the BVH terrain index and then the analytical sand profile as fallback. The optional `crabFootingHeightResolver` remains an additional project-owned adjustment, not a substitute for registered 3D contact geometry.

Obstacle clearance uses both the existing base obstacle list and dynamic extra obstacle list. A target inside an expanded horizontal obstacle ellipse is moved to its deterministic outward boundary unless the target coincides with an elevated, explicitly registered support surface. This exception is deliberately narrow: an elevated sand profile or arbitrary visual mesh is not implicitly made climbable.

### 4.4 Curated rock contact: first vertical slice

The aquarium now registers the two lowest, broad travertine stone steps as candidate crab support surfaces. The stone bodies remain separate meshes so the registry can distinguish them individually. Their raised calcite rims and animated mineral-pool lenses are excluded. Higher travertine steps, basalt columns, chimneys, arches, overhangs, monuments and decorative reef structures remain non-walkable pending their own geometry, slope and reachability review.

The existing `TerrainContactIndex` BVH raycast selects the nearest valid upward-facing intersection among registered meshes. It therefore supplies a real world-space contact point and surface normal for the selected foothold; it does not infer a top surface from an obstacle ellipsoid. The travertine formation's animated parent transform is resolved by the normal world-matrix update during queries; its static geometry does not require per-frame BVH refitting.

At swing initiation, nine interior points on the committed start-to-end path are sampled against the registered terrain. Sampling uses the same cautious, non-uniform path parameter as the rendered swing; the gait phase remains the independent parameter for vertical sine-arc lift. The required amplitude is increased only enough to clear the highest sampled surface plus a small heuristic margin. The base gait duty factor, limb phase relationships, stride, anatomical limits and stance anchors are unchanged.

The aquarium still registers the authoritative sand mesh and refits its BVH after live landscape projection. The new rock contacts are additional curated registrations. This is a kinematic foothold and clearance implementation, not a force-resolved model of grip, friction, load transfer, body stability or substrate failure.

### 4.5 Remaining traversal limitations

The current first slice does not yet implement explicit foothold search over a continuous candidate patch, multi-leg support-polygon/centre-of-mass stability, contact-force estimation, dactyl adhesion, or recovery from a failed climb. The two registered steps are a controlled demonstrator, not evidence that every rock or every crab species can climb arbitrary terrain. Hermit-crab acceptance remains separate from the *Carcinus maenas*-like brachyuran reference.

## 5. BVH terrain contact

`src/articulation/TerrainContact.ts` wraps `three-mesh-bvh` behind a small explicit registry:

- builds a bounds tree for registered static geometry when one is not already present;
- installs the library's accelerated Three.js mesh raycast implementation;
- casts bounded downward rays;
- transforms face normals into world space;
- rejects surfaces whose upward normal falls below the requested walkability threshold;
- reuses the returned hit record and vectors between queries;
- disposes only bounds trees created by this registry.

The caller owns the semantic decision about which meshes are walkable. The authoritative sand mesh is dynamic and is explicitly refitted after each landscape projection. Other dynamic/skinned/morphing geometry must not be registered without an appropriate BVH refit/rebuild strategy.

## 6. Reuse in other organisms

| Organism | Current implementation | Next justified extension |
|---|---|---|
| Shore and hermit crabs | Walking-leg Bone chains + constrained CCD distal-chain IK; cheliped merus/propodus/dactylus Bone chains with constrained hinge; stance/swing targets | Species-specific anatomical subdivision; register actual walkable seabed geometry |
| Ghost shrimp | Six abdominal somites, ten three-segment pereiopod chains, ten somite-parented pleopods and four tail-fan uropods form one branched 50-bone Skeleton; existing metachronal and gait controllers remain | Species-owned coxa/merus/dactylus limits now bound each gait pose; CCD for crab distal-chain contact; FABRIK remains an isolated alternative |
| Fish | Existing single-manifold GPU morphology and travelling-wave locomotion retained | Add a small axial/fin skeleton only if it can coexist with the current GPU manifold without duplicating deformation |
| Anemones and jellyfish | Existing compliant tentacle / soft-body Verlet systems retained | Reuse the anatomical schema for appendage metadata; do not force soft tissue into rigid bones |
| Snails | Existing muscular body and surface attachment model retained | No skeletal conversion justified at present |

The intent is shared mathematical infrastructure, not identical body plans. Flexible appendages remain deformable chains; rigid exoskeletal limbs use bones and IK; fish retain their efficient continuous GPU deformation until a targeted skeletal feature warrants migration.

### Shrimp pereiopod constraints

The five paired ghost-shrimp walking legs use a project-owned coxa/merus/dactylus anatomy definition. The existing gait controller remains responsible for pose targets; `applyShrimpPereiopodPose` clamps each local-X hinge to the species limits and resets non-finite targets to neutral. This is deliberately a pose constraint, not task-driven grasping or foot-target IK.

## 7. Performance and numerical constraints

- Crab CCD uses a fixed, bounded iteration count (currently 192) and solves the four distal/intermediate hinges in the five-frame effector-to-merus chain.
- Solver work is limited to the active crab rigs already being rendered.
- Bone topology and rest geometry are created once per organism rig, not per frame.
- Foot targets, anchors and vector scratch objects are retained per leg.
- BVH acceleration is built once for registered static geometry.
- No per-frame BVH construction or mesh retopology is performed.
- Invalid/unreachable contacts are released; non-finite simulation values must not be accepted as valid targets.
- Rendering transforms never become the authoritative source of simulation position or velocity.

No FPS gain is claimed. The added IK cost and visual benefit must be measured in the browser after the functional acceptance checks.

## 8. Verification and acceptance

New tests are provided in:

- `tests/articulation.test.ts`: anatomical schema validation, FABRIK/FABRIK adapter construction and solving, BVH raycast/walkability filtering, and shrimp abdominal/appendage bone hierarchy. `tests/crab_behavior.test.ts` also verifies the cheliped bone/skeleton structure and bounded pincer hinge.
- `tests/crab_behavior.test.ts`: crab walking-leg Bone hierarchy, descending/outward rest silhouette, terminal dactyl-tip effector placement, solver-backed pose finiteness, and world-space stance-anchor persistence.

Visual acceptance still requires running the aquarium and inspecting crabs traversing open sand, grass boundaries, irregular rocks, coral margins and narrow passages. Automated tests cannot prove natural-looking gait or eliminate all visual foot sliding.

## 9. Remaining work / explicit non-goals

- Keep the authoritative walkable seabed registration and post-deformation BVH refit in sync if the scene's terrain ownership changes.
- Validate the exact published IK package artefact, upstream maintenance and licence metadata before production distribution.
- Refine crab anatomy against the target species. Task-driven cheliped grasp IK is explicitly out of scope; the current rig constrains pincer articulation and preserves the existing state-driven poses.
- Consider fish axial bones only as a measured extension to the existing GPU manifold.
- Do not convert every appendage into a rigid body.
- Do not introduce Rapier without a concrete interaction that requires physical joint forces.
- Do not claim that a converged IK solution is biologically plausible without stance, swing, contact and anatomical constraints.

## 10. Decision summary

The articulation path is: **project-owned anatomy → Three.js bones/skeleton → constrained CCD distal-chain IK → persistent stance/swing targets → optional BVH terrain contact → existing renderer**. Shrimp abdominal somites also use native bones. FABRIK is available through the adapter for future chains, while Rapier remains deliberately absent.

This establishes the reusable substrate without replacing the simulation's existing GPU fish morphology or compliant jellyfish/anemone dynamics.


### Runtime locomotion invariant

Crab velocity changes are bounded once per simulation frame against the velocity
at frame entry, after behavioural state selection and again after stuck-recovery
steering. This makes the acceleration envelope apply consistently to waypoint
steering and state-machine overrides (including transitions into stationary
behaviours), rather than relying solely on the steering helper's local limiter.


### Crab proximal-leg elevation and knee profile

The neutral walking-leg profile is deliberately not a drooping chain. Angles are measured from the downward vertical: coxa 1.92 rad and merus 2.12 rad both produce positive vertical offsets, lifting the proximal limb away from the carapace and placing the merus-to-carpus knee above the socket. The carpus at 0.78 rad reverses the trajectory and descends outwards; the dactylus continues down to the substrate. The articulation regression test asserts these signs so a future angle adjustment cannot silently return the thigh to a downward-sloping pose.


### Brachyuran sideways gait and limb individuality

The sideways-walking shore-crab profile uses the alternating tetrapod support pattern described for brachyurans: left P2/P4 and right P3/P5 alternate with the opposing group. Per-limb phase perturbations preserve the support grouping without making every limb mechanically identical. The hash is avalanche-mixed before conversion to a scalar; a plain FNV suffix hash produced strongly correlated values for neighbouring pair indices and effectively cloned same-side limb timing. Brachyuran phases may disperse by up to ±0.11 cycles around their support-group phase. This is an explicit procedural variability envelope, not a claim that one numerical range applies to all species or speeds. A metachronal anterior-to-posterior wave is appropriate to forward-walking decapods such as *Libinia* and crayfish, not the default for a sideways-walking *Carcinus*-like crab. Hermit-crab locomotion remains a separate anomuran model and is not validated by the brachyuran gait evidence.


## Solver selection evidence

The crab production rig uses constrained CCD. FABRIK remains available through the adapter, but its complete-chain attempt failed terminal reach, stance and temporal-continuity acceptance by a wide margin. CCD is retained because its measured errors are substantially smaller; the production chain is now bounded to the distal joints with a stable knee anchor. Reconsider FABRIK only after the same regression suite passes without weakened thresholds.


## Crab chain boundary

The crab's production IK chain contains four frames: terminal dactyl tip, dactylus, propodus, carpus and merus. The merus/BM joint supplies bounded horizontal knee yaw; TC and CB remain fixed to preserve the elevated support thigh.


### PD bind frame

The PD hinge uses the shared canonical vertical-plane axis; the per-bone bind frame transforms it into each mirrored limb's parent frame.


### FABRIK convergence budget

The constrained six-joint chain uses up to 128 FABRIK iterations per solve. The production chain contains only the distal joints, and the proximal thigh remains the stable anchor. The solver budget is intentionally higher than the earlier 32-iteration setting because the literature-calibrated joint intervals create a narrower feasible workspace than unconstrained IK.


### Continuous wrapped hinge angles

The CCD hinge adapter stores the last constrained angle in an unwrapped representation. Each new requested angle is mapped to its nearest equivalent modulo 2π, then clamped against the corresponding continuous interval. This removes the discontinuity at the atan2 branch cut; it is not a low-pass filter and does not delay a legitimate angular movement. The seeded adjacent-frame test is the acceptance gate.


## 8. Neutral pose, ROM and preferred posture are distinct

The bind-neutral coordinate is a solver-frame reference, not an assumed midpoint of the allowed interval and not necessarily the animal's habitual posture. Current hinge endpoints are authored as asymmetric excursions around the selected bind-neutral coordinate. The total widths are attributed to Vidal-Gadea et al. (2008), while the current directional endpoint allocations remain project assumptions until the source's measurement convention or an independent kinematic dataset establishes them.

The runtime also has narrower operational bounds for CB and BM. These must remain distinct from full anatomical ROM. CRAB_REST_ANGLES are geometric rig-construction parameters, not a complete measured preferred-angle profile. The production CCD solver currently has no independent context-conditioned preferred-posture objective; it solves foot targets subject to hard joint constraints.

The calibration contract is documented in [Crab Joint-Angle Calibration](https://github.com/zharia/UEWS_experiments_hyperdimensional_boids/blob/main/docs/research/crab-joint-angle-calibration.md). Do not centre intervals around zero, infer endpoints from total ROM, or use interval midpoints as neutral/preferred angles by default.

### Bounded terrain-query and inter-leg-clearance work

The crab swing controller caches the walkable-support classification from the terrain-height raycast and reuses it for the immediately following obstacle-clearance decision. This avoids issuing a second downward BVH ray at the same coordinates during each swing update. The cache is deliberately single-query and coordinate/height matched; it is not a long-lived terrain cache and therefore does not assume that deforming geometry remains unchanged across frames.

Inter-leg clearance now snapshots target positions once, performs three bounded Jacobi correction passes against the progressively corrected working positions, and reprojects only swing feet that were actually displaced. Uncontested swing feet therefore incur no extra terrain raycast or reach projection in the clearance stage. Scratch quaternion state is reused rather than cloned per swinging leg. These are constant-bounded operations; no whole-body IK search, dynamic rigid-body simulation or per-frame workspace subdivision has been added. The correction solver preserves planted stance targets.

## 9. Runtime update — Seven-frame constrained DLS/QP integration (13 December 2026)

`CrabLegArticulation.ts` now configures `createIKSolver(this.skeleton, 'dls', ...)` (`CrabDlsIKSolver` in `src/articulation/CrabDlsIKSolver.ts`) across the complete **seven-frame** walking-leg chain (`footTipGroup`, `dactylus`/PD, `propodus`/CP, `carpus`/MC, `merus`/BM, `basiischium`/CB, `coxa`/TC) using `CRAB_IK_OPERATIONAL_LIMITS` (`TC` polar cone `[0, 0.34]` rad plus the operational hinge bounds for `CB/BM/MC/CP/PD`). Horizontal hinges (`BM`, `CP`) use side-aware `neutralAngle` (`_side > 0 ? 0.5π : 1.5π`), resolving the earlier contralateral axis/neutral inversion.

Inside `CrabDlsIKSolver`:
- `TC` ball-socket orientation is parameterised in nonsingular geodesic tangent-plane `(u, v)` coordinates (`readCrabSocketTangentCoordinates` / `writeCrabSocketTangentCoordinates`), projected first onto the Euclidean temporal disk `hypot(u - u0, v - v0) <= min(0.30, 18 * dt)` on frames `>= 1` and then onto the polar cone `hypot(u, v) <= polarMax` whenever constraints are enabled (preventing diagonal `sqrt(2)` temporal overshoot across the 2-DOF socket). Its operator angular-speed norm is verified `||J_omega||_2 <= 1` across `polar <= 0.34`.
- The 7-DOF box-constrained damped Jacobian subproblem is solved by `solveBoxConstrainedQuadraticIterative` (projected Gauss-Seidel in `BoundedJacobianQP.ts`).
- Frame-0 initial solves (`_lastConstrainedAngle === null` across chain hinges) relax the per-frame `temporalLimit` while subsequent frames retain `min(0.30, 18 * dt)`.
- `JointLimitedWorkspace.ts` supports `'full-seven-frame-chain'` scope with circular disk projection (`projectCoordinates`) and sound disk box pruning (`isBoxEmpty`).

**Verified solver scope and open deficits:** under unchanged ROM bounds and unchanged tolerances (`0.08`, `0.30`, `0.25`, `1e-5`), descending leg (`< 0.08`), stance anchor (`< 0.08`), multi-regime/multi-`dt` temporal continuity (`1/30`, `1/60`, `1/120` s across foraging, eating, and retreating), all five heading fixtures, and contralateral mirror symmetry (`< 1e-5`) now pass (`tests/crab_locomotion_spec.test.ts` 26/28 passing; `tests/crab_behavior.test.ts` 18/18 passing; `tests/crab_qp_temporal_sweep.test.ts` 10/10 passing; full suite 79/80 files, 613/615 tests passing). Two gates remain blocked by authored ROM/target-generation conflicts rather than solver convergence failure: (1) full-cycle gait targets at `X = -0.90..-0.92` lie `0.18..0.28` units inside the inward reachable workspace wall (`max X = -1.2057` under `TC polar <= 0.34` and upward-skewed `CRAB_HINGE_LIMITS`); (2) frame-0 `renderer.update(1/60)` ground targets pull active `CB`/`TC` upward so post-update knee slope reaches `0.505..1.242 > 0.25`.

