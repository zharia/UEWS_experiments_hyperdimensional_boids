# Skeletal Articulation, Inverse Kinematics & Terrain Contact

**Status:** architecture decision and implementation specification; library integration and creature-rig implementation are pending.  
**Scope:** reusable skeletal and appendage machinery for crabs first, then fish, shrimp, anemones and other articulated or deformable organisms.  
**Design objective:** reuse mature geometry and constraint algorithms while retaining project-owned anatomy, locomotion, ecological behaviour and simulation state.

## 1. Design decision

Chronos Aquarium should not reimplement general-purpose FABRIK, cyclic coordinate descent (CCD), quaternion/matrix transforms, mesh acceleration structures or generic constraint solvers. These are established algorithms with mature implementations.

The project should compose a small set of specialised libraries:

| Concern | Preferred foundation | Role | Adoption status |
|---|---|---|---|
| Skeletal hierarchy, transforms, skinning and animation | Three.js `Bone`, `Skeleton`, `SkinnedMesh`, `Quaternion`, `Matrix4`, `AnimationMixer` | Canonical render-side skeleton and deformation | Already available through existing Three.js dependency; actual creature-rig adoption pending |
| Inverse kinematics | `@upf-gti/ikthree` (IK-threejs) | FABRIK/CCD chain solving and constrained joint posing | Candidate; API, package publication, licence, maintenance and Three.js compatibility must be verified before installation |
| Mesh contact and spatial queries | `three-mesh-bvh` | Accelerated raycasts and geometric queries against detailed terrain/obstacle meshes | Candidate; not currently listed as a direct dependency |
| Physical rigid-body joints | Rapier JavaScript/WASM bindings | Optional rigid-body articulation, motors and collision response where physically necessary | Optional; not part of the initial crab IK implementation |
| Flexible appendage dynamics | Existing project Verlet/spring machinery; evaluate a dedicated constraint library only if a concrete gap remains | Tentacles, antennae and other compliant structures | Reuse existing machinery first; no new dependency selected |

**Important:** this document records an implementation direction, not a claim that these libraries have already been installed or integrated. The current `package.json` lists Three.js but does not list IK-threejs, three-mesh-bvh or Rapier. Do not describe the proposed stack as runtime functionality until the dependency audit, integration and acceptance tests are complete.

## 2. Separation of responsibilities

The architecture has five layers:

1. **Anatomical definition (project-owned):** named segments, rest lengths, joint axes, allowed angular ranges, preferred bend planes, attachment points and species-specific proportions.
2. **Pose and gait controller (project-owned):** chooses foot targets, stance/swing phases, body posture, gait timing and behavioural responses.
3. **Geometric solver (library-backed):** solves joint positions or rotations subject to chain lengths and supported constraints.
4. **Terrain/contact query (library-backed where useful):** obtains surface intersections, normals, clearances and candidate footholds.
5. **Rendering/deformation (Three.js):** updates bone transforms, skinning and procedural meshes.

The solver must not own the creature's biological model. It receives a chain and target, solves a pose, and returns transforms or joint positions. The anatomy layer remains authoritative.

### Data flow

```text
Ecological behaviour / locomotion intent
                 |
                 v
        Gait and pose controller
                 |
        stance anchors / swing targets
                 |
                 v
       Terrain contact query layer
                 |
        target + surface normal
                 |
                 v
     IK chain solver (FABRIK / CCD)
                 |
        constrained joint solution
                 |
                 v
      Anatomical joint hierarchy
                 |
                 v
       Three.js bones / skinning
                 |
                 v
          Existing renderer
```

Simulation state and rendering state must remain distinct. The authoritative creature position, velocity, gait phase and contact state must not be reconstructed from rendered bone matrices. Rendering may interpolate a solved pose, but must not feed presentation-only transforms back into ecological simulation.

## 3. Crab implementation: first reference rig

Crabs are the first implementation target because their current navigation and foot placement already expose visible weaknesses around grass, rocks and coral.

### 3.1 Anatomical chain model

Represent each walking leg as a named, ordered chain with explicit segment lengths and joint constraints. The anatomical schema must be species-configurable rather than hard-coded into the IK library.

A candidate decapod walking-leg chain is:

- coxa — body attachment;
- basis — proximal segment;
- ischium;
- merus;
- carpus;
- propodus;
- dactylus — terminal foot/claw segment.

The exact segmentation and joint axes must be checked against the intended crab species and the existing procedural model before finalising the rig. Chelipeds (claw-bearing limbs) require a distinct chain definition and pose controller; do not assume the walking-leg rig describes the claw.

Each joint definition should provide, as applicable:

- stable identifier and parent/child relationship;
- rest transform and local joint axis;
- segment length or attachment offset;
- minimum/maximum angular range;
- preferred bend direction / bend plane;
- optional rest angle and stiffness-like pose preference;
- role (walking leg, cheliped, antenna, mouthpart);
- mapping to the corresponding Three.js bone.

The anatomical schema must be independent of mesh vertex topology. A change to a shell mesh must not require redefining the creature's skeleton.

### 3.2 IK solver responsibilities

Use FABRIK as the initial solver for multi-segment walking legs. It is well suited to reaching a foot target while maintaining segment lengths. Use CCD as an alternative for chains or effectors where its iterative joint-rotation formulation is more convenient, including selected claw poses.

The integration adapter must:

- translate project joint definitions into the solver's chain representation;
- enforce or post-validate anatomical joint limits;
- preserve preferred bend planes and prevent left/right limb flips;
- handle unreachable targets deterministically (extend toward target or clamp to a reachable workspace);
- use a bounded iteration count and positional/angular tolerances;
- return finite, stable transforms when targets are degenerate or invalid;
- avoid per-frame allocations by reusing chain and solver buffers where the library permits;
- expose iteration count, residual error and failure/fallback status for tests and diagnostics.

Do not run an expensive IK solve for every joint indiscriminately. Solve only active limbs whose targets or body pose have materially changed, and use fixed-step simulation cadence.

### 3.3 Stance-aware gait and foothold control

A leg alternates between two semantically different phases:

**Stance**
- The foot is anchored to a world-space contact point.
- The body advances relative to the planted foot.
- The foot must not slide merely because the body heading changes.
- Contact may be released when the target becomes obstructed, unreachable or invalid.

**Swing**
- The foot is lifted from its previous contact.
- A target foothold is selected ahead of the body.
- The trajectory clears grass, coral and rocks with a configurable margin.
- The foot returns to the terrain along a smooth, bounded trajectory.
- Contact is established only after the foot reaches a valid surface.

The gait controller owns tripod/alternating phase relationships and body compensation. IK only solves the limb pose needed to reach the current target. A foot target must not be randomly resampled every frame: waypoint and foothold selection require hysteresis, deterministic tie-breaking and a minimum commitment interval to prevent high-frequency target switching.

### 3.4 Terrain contact

Use the existing terrain and obstacle systems as the authoritative first source for crab walkability. Add a BVH-backed query only where detailed mesh intersection materially improves contact accuracy.

A foothold query should return a structured result:

- hit position and surface normal;
- source surface / obstacle identity;
- clearance from nearby geometry;
- local slope and walkability score;
- whether the point is stable for the intended stance interval.

The query must distinguish walkable ground from visual geometry. Grass blades, anemone tentacles and soft flora should not automatically become rigid support surfaces. Rocks and coral may be walkable only where their collision/contact policy explicitly permits it.

The existing sand-bed grounding rule for crabs must remain consistent with obstacle clearance and contact queries. Do not reintroduce the previous inconsistency in which grounding used one surface while collision clearance used another.

### 3.5 Smooth contact response

IK must not conceal abrupt collision corrections. The contact layer should provide bounded, deterministic depenetration and contact release. Large positional corrections should be treated as recovery events, not silently fed into ordinary gait animation.

Use velocity-aware smoothing and bounded acceleration for body motion; use stable foothold commitment and stance anchoring for foot motion. These are complementary: filtering steering alone cannot eliminate jitter caused by repeated hard positional correction or rapidly changing foothold targets.

## 4. Reuse across other organisms

The framework should be extensible without forcing every organism into a conventional rigid skeleton.

| Organism | Representation | Reusable machinery | Project-owned behaviour |
|---|---|---|---|
| Shore/hermit crab | Branched bone hierarchy; multi-segment legs and chelipeds | Three.js bones, FABRIK/CCD, terrain queries | Tripod gait, stance/swing, obstacle-aware footholds |
| Shrimp | Articulated trunk and appendage chains | Bone transforms, constrained chains; optional physical dynamics | Pleopod metachronal rhythm and tail-flip escape |
| Fish | Axial/spinal chain plus fin structures | Bone hierarchy, quaternion interpolation, skinning | Species-specific travelling waves, fin phase and hydrodynamic locomotion |
| Anemone | Flexible tentacle chains, not a rigid animal skeleton | Existing Verlet/spring constraints; optional collision queries | Flow response, contact retraction and species-specific motion |
| Jellyfish | Bell deformation plus trailing flexible tentacles | Existing spring-damper and Verlet systems | Bell pulse, jet propulsion and tentacle wake response |
| Snail | Muscular body deformation and local contact profile | Existing procedural mesh/terrain queries | Peristaltic locomotion and adhesion |

The fish spine should not replace the current single-manifold CPU/GPU morphology until a measured visual or functional benefit justifies the migration. The skeletal framework may initially drive secondary articulation (tail, fin rays or local posture) while preserving the existing procedural manifold.

## 5. Library evaluation and adoption gates

### Three.js

Three.js is already a direct project dependency. Use its native `Bone`, `Skeleton`, `SkinnedMesh`, `Quaternion` and `Matrix4` facilities rather than adding a second scene graph or skeletal renderer.

Reference: [Three.js documentation](https://threejs.org/docs/).

### IK-threejs (`@upf-gti/ikthree`)

Candidate for FABRIK/CCD solving. Before adoption, verify:

- exact npm package name and published version;
- repository maintenance and package provenance;
- licence of the exact version;
- supported solver algorithms and constraint semantics;
- whether its chain representation supports the required joint hierarchy;
- compatibility with the installed Three.js version;
- whether it mutates Three.js bones directly or can return solver state independently;
- allocation behaviour and ability to reuse working buffers.

Reference: [IK-threejs repository](https://github.com/upf-gti/IK-threejs).

### three-mesh-bvh

Candidate for accelerated raycasts and spatial queries against detailed geometry. It should be introduced only if the existing terrain/contact query path cannot provide sufficiently accurate or efficient footholds.

Verify Three.js version compatibility, supported geometry types, update costs for dynamic meshes, memory overhead and licence.

Reference: [three-mesh-bvh repository](https://github.com/gkjohnson/three-mesh-bvh).

### Rapier

Keep Rapier as an optional physical simulation layer. It provides rigid-body dynamics and joint constraints, but a rigid body for every crab segment would add needless state, collision pairs and solver work for a creature whose locomotion is better represented by kinematic chains plus IK.

Use Rapier only where actual inertia, impacts, articulated physical interaction or constraint forces are required and cannot be represented adequately by the existing simulation. Verify package version, WASM loading, browser build integration and licence before adoption.

Reference: [Rapier JavaScript joint documentation](https://rapier.rs/docs/user_guides/javascript/joints/).

### Alternatives not selected

- `THREE.IK`: historical Three.js IK implementation; its work-in-progress status and documented limitations make it a poor default for a new production integration.
- `IK.ts`: potentially useful FABRIK implementation, but less directly integrated with the project's Three.js representation.
- A general-purpose soft-body engine: not justified while the project already has Verlet and spring-damper implementations for jellyfish and flexible appendages.

No alternative should be added merely to increase the dependency count. Each dependency must close a demonstrated algorithmic gap.

## 6. Performance and numerical requirements

- Keep simulation updates on the existing fixed-step clock; do not make IK iteration count depend on render-frame rate.
- Bound iterations, chain length and active solve count.
- Reuse vectors, quaternions, matrices and solver buffers in hot paths.
- Avoid per-frame object creation, temporary arrays and avoidable garbage collection.
- Use squared-distance comparisons where normalised distances are unnecessary.
- Cache anatomical rest data and joint topology; invalidate only when a rig changes.
- Solve at simulation cadence and interpolate presentation transforms when appropriate.
- Do not run full IK for distant or visually insignificant organisms unless their authoritative interaction requires it.
- Keep deterministic tie-breaking and target selection so tests and replay remain reproducible.
- A solver failure must degrade gracefully to the last valid pose or a deterministic safe pose; never propagate NaN/Infinity into the renderer.

No FPS improvement is assumed. Measure the added CPU cost and visual benefit after the implementation milestones are complete; the existing project-wide performance audit remains a separate activity.

## 7. Implementation sequence and acceptance criteria

### A0 — Dependency and API verification
- Confirm package identity, current version, licence, maintenance and Three.js compatibility for IK-threejs.
- Confirm whether the library can solve the required constrained chains without taking ownership of authoritative simulation state.
- Evaluate three-mesh-bvh against the existing terrain query implementation.
- Do not add Rapier at this stage.

**Acceptance:** a short recorded compatibility decision with package/version/licence evidence and a minimal isolated proof-of-concept.

### A1 — Anatomical schema and Three.js rig adapter
- Define project-owned joint/segment types and validation.
- Build a single crab walking-leg rig and a separate cheliped rig.
- Map anatomical rest transforms to Three.js bones.
- Keep the rig independent of mesh topology and current gait logic.

**Acceptance:** hierarchy, segment lengths, transforms and joint limits are validated by deterministic unit tests; rendering a rest pose does not alter simulation state.

### A2 — IK adapter and solver tests
- Integrate the selected FABRIK implementation behind a project-owned interface.
- Add CCD only where a concrete chain/pose requires it.
- Test reachable and unreachable targets, degenerate targets, joint limits, preferred bend planes, left/right symmetry, finite output and bounded iteration count.

**Acceptance:** solver adapter tests pass without requiring a browser; no invalid values or uncontrolled chain-length drift.

### A3 — Crab stance/swing locomotion
- Introduce persistent stance anchors and committed swing targets.
- Couple foot targets to terrain contact queries.
- Add clearance-aware swing trajectories and deterministic target hysteresis.
- Preserve existing navigation and ecological behaviour while progressively replacing the current leg pose calculation.

**Acceptance:** planted feet remain stable relative to the world; swing feet clear obstacles; crabs do not become stuck on visual-only grass; no repetitive target switching or visible limb snapping in representative terrain scenarios.

### A4 — Secondary organism adoption
- Apply the same skeletal adapter to shrimp and selected fish appendages where useful.
- Retain current procedural fish manifold and existing jellyfish/anemone flexible-body systems unless a specific migration has demonstrated value.

**Acceptance:** at least two distinct creature rigs share the solver interface while retaining independent anatomical definitions and motion controllers.

### A5 — Optional physical-joint evaluation
- Evaluate Rapier only for a specific interaction that needs true rigid-body joint dynamics.
- Compare against kinematic IK on stability, CPU cost, complexity and visual result.

**Acceptance:** an explicit measured case justifies adoption; otherwise Rapier remains absent.

## 8. Required test coverage

At minimum, add tests for:

- anatomical hierarchy validity (no cycles, missing parents or invalid segment lengths);
- rest-pose reconstruction and stable local/world transform conversion;
- FABRIK convergence and segment-length preservation;
- CCD convergence for any chain using it;
- joint-limit and preferred-bend-plane enforcement;
- unreachable and degenerate target handling;
- mirrored left/right limb consistency;
- stance-anchor invariance while the body moves;
- swing-foot obstacle clearance and terrain contact validity;
- foothold hysteresis under noisy terrain samples;
- deterministic output for identical initial state and targets;
- no NaN/Infinity and bounded per-step solver work;
- separation between authoritative simulation state and render-only bone transforms.

Visual acceptance must include crabs crossing sand, grass boundaries, irregular rocks, coral margins and narrow passages. Unit tests alone cannot establish that locomotion looks natural.

## 9. Explicit non-goals

- Do not turn every joint into a rigid body.
- Do not replace the current fish morphology system wholesale.
- Do not use a humanoid animation package as the creature's anatomical authority.
- Do not make rendered bone transforms the source of truth for ecological simulation.
- Do not introduce a second physics engine without a measured requirement.
- Do not equate a converged IK solution with biologically plausible motion; gait timing, contact policy and anatomy remain project responsibilities.

## 10. Decision summary

The preferred architecture is **Three.js for skeletal representation and rendering, a verified FABRIK/CCD library for inverse kinematics, and optional BVH acceleration for detailed terrain contact**. Rapier remains a specialist option for genuinely physical articulated interactions.

The first deliverable is a constrained, stance-aware crab leg rig. The broader payoff is a common articulation substrate for multiple taxa, without homogenising their anatomy or behaviour.
