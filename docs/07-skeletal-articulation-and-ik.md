# Skeletal Articulation, Inverse Kinematics & Terrain Contact

**Status:** first integrated implementation committed in source; crab walking legs use constrained FABRIK, chelipeds use native three-bone merus/propodus/dactylus chains with a constrained dactyl hinge, shrimp abdomen and rigid appendage roots use a branched native Three.js skeleton, and BVH terrain queries are registered against the live sand mesh and refitted after terrain deformation. Fish axial skeletons remain follow-on work; task-driven cheliped grasp IK is out of scope.  
**Design objective:** reuse established geometric solvers while keeping anatomy, gait, contact policy and ecological state project-owned.

## 1. Implemented architecture

The runtime now has four distinct layers:

1. **Anatomy:** topology-independent joint definitions, segment lengths, joint kinds, axes, angular ranges and preferred bend directions.
2. **Motion controller:** species-specific gait phase, stance/swing timing, foothold commitment, obstacle clearance and unreachable-contact release.
3. **Algorithm adapters:** FABRIK and CCD are exposed behind a project-owned solver factory; the crab reference rig currently uses FABRIK.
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
    Project IK adapter -> FABRIK or CCD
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
| `@upf-gti/ikthree` | Pinned GitHub dependency at `7898f4a82c86adf5968d62b807b55e8884c6a29d` | FABRIK and CCD inverse-kinematics algorithms, hinge and ball-socket constraints |
| `three-mesh-bvh` | `0.9.18`, direct dependency | BVH-accelerated raycasts and mesh spatial queries |
| Rapier | Not added | Reserved for future cases requiring actual rigid-body joint dynamics |

The IK project is not published under this package name in the public npm registry, so the dependency is pinned directly to its GitHub source commit rather than a nonexistent registry release. The repository includes its built ES module. The repository's `LICENSE` is MIT, while its `package.json` metadata declares Apache-2.0; this upstream inconsistency is recorded rather than silently conflated. The integration is isolated behind `src/articulation/IKSolverFactory.ts`, and ambient types live in `src/types/ikthree.d.ts`.

No Rapier dependency is present. Creating rigid bodies for every crab segment would add unnecessary solver and collision work for the current kinematic locomotion model.

## 3. Project-owned anatomical schema

`src/articulation/Anatomy.ts` defines topology-independent `SkeletalAnatomyDefinition` and `AnatomicalJointDefinition` types. Validation rejects:

- duplicate or empty joint identifiers;
- missing parents, multiple roots and disconnected joints;
- cycles in the parent hierarchy;
- non-finite or invalid segment lengths;
- invalid hinge limits and degenerate joint axes;
- invalid preferred bend directions.

Anatomy definitions are independent of mesh vertex topology. Mesh replacement or retopology must not require a change to joint identity or chain topology.

### Crab reference anatomy

`CRAB_WALKING_LEG_ANATOMY` in `src/articulation/CrabLegArticulation.ts` currently defines a compact four-joint render chain:

| Joint | Parent | Rest segment length | Constraint |
|---|---|---:|---|
| Coxa | Body/root | 0 | Ball-socket |
| Coxa segment | Body/root → merus joint | 0.14 | Fixed proximal frame |
| Merus (thigh) | Merus → knee | 0.32 | Fixed proximal frame |
| Carpus/propodus visual assembly | Knee → dactylus joint | 0.34 | Bounded hinge |
| Dactylus | Dactylus joint → tip | 0.26 | Bounded terminal hinge |

This is the first articulated approximation matching the existing procedural crab geometry, not a claim that it exhausts decapod limb anatomy. Cheliped anatomy is now a separate three-bone merus/propodus/dactylus chain with a constrained hinge; task-driven grasp IK remains a later extension. Future species-specific refinement can insert basis/ischium or subdivide the propodus without changing the IK solver interface.

## 4. Crab implementation

### 4.1 Bone hierarchy and solver

Each walking leg is built from a five-bone native Three.js chain: coxa, merus, carpus, dactylus root and a terminal foot-tip effector. The segment meshes are attached to their anatomical parent bones. The coxa and merus form a fixed, shallow outward-and-upward proximal assembly from the carapace to a visibly elevated knee. FABRIK begins at that knee and solves only the distal carpus/propodus assembly and dactylus; it cannot rotate the proximal bones and collapse or invert the thigh profile. The distal segments turn down and outward from the knee toward the substrate. Shore crabs receive four walking-leg pairs; hermit crabs receive three. The FABRIK target is the terminal dactyl tip, not the ankle joint at the proximal end of the dactylus.

All walking-leg bones for an individual crab are bound into a Three.js `Skeleton`. The solver receives each chain in effector-to-root order. The current FABRIK configuration is bounded to thirty-two iterations per renderer update. The coxa and merus are deliberately excluded from the FABRIK chain and retain their authored outward/upward rest profile. The solver chain begins at the knee and applies bounded, side-mirrored hinge constraints only to the carpus/propodus visual assembly and dactylus. The distal reach is 0.60 units (0.34 + 0.26), allowing ordinary ground contacts without asking FABRIK to invert the proximal leg. This makes the elevated knee a structural invariant rather than a preferred solver outcome. The rest profile now turns progressively from lateral extension to a ventral dactyl tip. After each solve, local bone rotations are temporally damped using the renderer frame delta, suppressing branch-switch snaps without moving committed world-space footholds. Foothold targets retain 12% flexion reserve from the coxa socket rather than demanding full chain extension.

The project-owned `createIKSolver` factory also exposes CCD through the same interface. CCD is available for later claw or specialised chain work; it is not needlessly run alongside FABRIK for the same leg.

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
- The target is projected away from the existing ellipsoidal obstacle bounds.
- Contact height is sampled at the target rather than copied from the crab body.

The tripod-like phase offsets are deterministic. Footholds are committed at the swing-to-stance transition rather than randomly resampled each frame, reducing foot sliding and target chatter.

### 4.3 Contact policy

The crab rig first uses the existing seabed profile and optional `crabFootingHeightResolver`. This preserves the established distinction between sand-dwelling crab grounding and elevated decorative geological formations.

Obstacle clearance uses both the existing base obstacle list and dynamic extra obstacle list. A foot target that falls inside an obstacle's expanded horizontal ellipse is moved to its nearest deterministic outward boundary.

### 4.4 Current limitation

The BVH terrain index is exposed through `MicroFaunaRenderer.registerWalkableSurface(mesh)` and `unregisterWalkableSurface(mesh)`. Only explicitly registered meshes are queried; this prevents decorative grass, anemones or coral from accidentally becoming support surfaces.

The aquarium scene registers its authoritative sand mesh when the micro-fauna renderer is created. After each live landscape projection, the scene refits that mesh's BVH before crab updates. The analytical sand/footing resolver remains the fallback when the mesh is unavailable or no valid ray hit is found.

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
| Shore and hermit crabs | Walking-leg Bone chains + FABRIK; cheliped merus/propodus/dactylus Bone chains with constrained hinge; stance/swing targets | Species-specific anatomical subdivision; register actual walkable seabed geometry |
| Ghost shrimp | Six abdominal somites, ten three-segment pereiopod chains, ten somite-parented pleopods and four tail-fan uropods form one branched 50-bone Skeleton; existing metachronal and gait controllers remain | Species-owned coxa/merus/dactylus limits now bound each gait pose; FABRIK/CCD only if a concrete end-effector task emerges |
| Fish | Existing single-manifold GPU morphology and travelling-wave locomotion retained | Add a small axial/fin skeleton only if it can coexist with the current GPU manifold without duplicating deformation |
| Anemones and jellyfish | Existing compliant tentacle / soft-body Verlet systems retained | Reuse the anatomical schema for appendage metadata; do not force soft tissue into rigid bones |
| Snails | Existing muscular body and surface attachment model retained | No skeletal conversion justified at present |

The intent is shared mathematical infrastructure, not identical body plans. Flexible appendages remain deformable chains; rigid exoskeletal limbs use bones and IK; fish retain their efficient continuous GPU deformation until a targeted skeletal feature warrants migration.

### Shrimp pereiopod constraints

The five paired ghost-shrimp walking legs use a project-owned coxa/merus/dactylus anatomy definition. The existing gait controller remains responsible for pose targets; `applyShrimpPereiopodPose` clamps each local-X hinge to the species limits and resets non-finite targets to neutral. This is deliberately a pose constraint, not task-driven grasping or foot-target IK.

## 7. Performance and numerical constraints

- Crab FABRIK uses a fixed, bounded iteration count (currently thirty-two); only carpus and dactylus hinges are solved. The coxa/merus proximal assembly remains fixed in its authored outward/upward profile.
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

- `tests/articulation.test.ts`: anatomical schema validation, FABRIK/CCD adapter construction and solving, BVH raycast/walkability filtering, and shrimp abdominal/appendage bone hierarchy. `tests/crab_behavior.test.ts` also verifies the cheliped bone/skeleton structure and bounded pincer hinge.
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

The first functional articulation path is now present: **project-owned anatomy → Three.js bones/skeleton → FABRIK through a solver adapter → persistent stance/swing targets → optional BVH terrain contact → existing renderer**. Shrimp abdominal somites also use native bones. CCD is available through the adapter for future chains, while Rapier remains deliberately absent.

This establishes the reusable substrate without replacing the simulation's existing GPU fish morphology or compliant jellyfish/anemone dynamics.


### Runtime locomotion invariant

Crab velocity changes are bounded once per simulation frame against the velocity
at frame entry, after behavioural state selection and again after stuck-recovery
steering. This makes the acceleration envelope apply consistently to waypoint
steering and state-machine overrides (including transitions into stationary
behaviours), rather than relying solely on the steering helper's local limiter.


### Crab proximal-leg elevation and knee profile

The neutral walking-leg profile is deliberately not a drooping chain. Angles are measured from the downward vertical: coxa 1.92 rad and merus 2.12 rad both produce positive vertical offsets, lifting the proximal limb away from the carapace and placing the merus-to-carpus knee above the socket. The carpus at 0.78 rad reverses the trajectory and descends outwards; the dactylus continues down to the substrate. The articulation regression test asserts these signs so a future angle adjustment cannot silently return the thigh to a downward-sloping pose.


### Metachronal crab gait and limb individuality

Walking legs do not share one mirrored animation phase. Each leg receives a stable,
entity-specific phase offset: a progression along each side with a deliberately
non-half-cycle contralateral offset and a small deterministic perturbation. Stride
length, swing height and swing duration also vary slightly per limb. This yields a
coordinated metachronal wave without frame-random jitter, while preserving planted
stance anchors and the existing terrain-aware IK target solver. The variation is
deterministic for a given entity and limb, so identical simulation inputs remain
reproducible.


### Proximal leg profile

The coxa and merus are authored as a shallow outward-and-upward span, not a
steeply rising thigh. Their combined horizontal reach should substantially
exceed their vertical rise; the knee is the high point and the carpus is the
first segment that turns down towards the substrate. Regression coverage checks
the combined proximal reach/rise ratio so future angle changes cannot quietly
reintroduce an early-dropping or excessively steep profile.


### Proximal-frame regression correction

The full-chain experiment was rejected after its own post-solve test measured the knee 0.189 units below the coxa socket. That is a real inversion, not an acceptable solver variation. The production chain therefore fixes coxa and merus in their authored dorsal/lateral profile and solves only the distal links. The combined distal rest length was increased from 0.48 to 0.60 units to keep ground targets reachable without allowing the solver to flip the proximal assembly. The left/right hinge limits remain mirrored in the solver's per-bone frame; tests now assert the knee remains elevated and laterally outward on both sides after the render update.


### Brachyuran sideways-walking coordination

Shore-crab walking-leg phase is assigned as an alternating tetrapod support pattern rather than a uniform anterior-to-posterior phase ramp. The two diagonal support groups are offset by half a cycle: left P2/P4 with right P3/P5, then the opposing legs. A small deterministic per-limb phase perturbation prevents perfectly mechanical synchrony without destroying the support grouping. Hermit crabs retain a separate diagonal progression because their anomuran locomotor pattern is not interchangeable with brachyuran sideways walking. This follows the documented alternating support pattern in brachyuran crabs and avoids applying one generic gait to both taxa.
