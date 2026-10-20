# Development Instruction: Feature Registry v2 Completion and Environmental Coupling

**Repository**

`https://github.com/zharia/UEWS_experiments_hyperdimensional_boids`

**Program Increment**

`v0.0.3`

**Task**

`program_increments/v0.0.3/task_002_feature_registry_v2_completion.md`

---

# 1. Mission

Complete and harden the Feature Registry v2 implementation introduced by Task 001.

This task exists because the Task 001 architecture is substantially implemented, but repository review identified several gaps between the intended architecture, the implementation, and the implementation report.

The purpose of this task is therefore:

> **Make the existing Feature Registry v2 architecture internally coherent, deterministic, environmentally aware, and honestly documented.**

Do **not** use this task to expand the feature taxonomy substantially.

Do **not** introduce a new simulation architecture.

Do **not** implement a complete ecological simulation.

Instead, close the outstanding conformance gaps and establish the environmental sampling infrastructure required for the next stage of the project.

---

# 2. Existing architectural baseline

Task 001 established:

```text
World Specification
        ↓
Deterministic Generators
        ↓
Feature Registry
        ↓
Feature Relationship Graph
        ↓
Landscape / Habitat / Phenomena
        ↓
Renderer
```

The existing repository also contains the earlier 007A/007B 4D landscape architecture:

```text
4D Landscape
        ↓
explicit-w evaluation
        ↓
Feature projection
        ↓
Renderer
```

Preserve this architecture.

The authoritative environment remains independent of the renderer.

The renderer remains a projection of authoritative state.

---

# 3. Problems this task MUST resolve

The repository review identified the following issues.

## P-001 — Environmental suitability is not wired into default generation

`FeaturePopulation` supports environmental condition sampling and suitability filtering.

However, the default generator path does not currently provide a meaningful environmental sampler.

The architecture therefore claims more environmental causality than is actually being exercised.

Resolve this.

---

## P-002 — Spatial clusters are not fully represented semantically

The repository contains population clustering and spatial hierarchy concepts.

However, generated cluster centres/populations are not consistently represented as semantic `SpatialCluster` entities in the registry.

Resolve this.

---

## P-003 — World-spec validation is too permissive

Dangling parent and relationship references can currently be reported as warnings.

For authoritative world specifications, structural referential-integrity errors must be rejected.

Resolve this while preserving useful warnings for non-fatal conditions.

---

## P-004 — Feature counts/documentation are inconsistent

The implementation report contains inconsistent feature totals.

Do not manually guess the number of generated features.

Create deterministic introspection/counting and generate or verify the report against actual registry state.

Resolve this.

---

## P-005 — Default generation and WorldCompiler generation do not share the same environmental sampling model

The default registry path and the world-spec compiler path currently have different degrees of environmental context.

They must converge on the same deterministic generation semantics.

Resolve this.

---

## P-006 — Procedural causality is currently only partially realised

Generators execute in an environmental order, but much biological content remains explicitly positioned.

This task must introduce enough environmental sampling infrastructure that generated features can actually be placed according to environmental conditions.

Do not attempt a complete ecological simulation.

---

## P-007 — Experiential validation is incomplete

The repository report claims that the resulting environment is visually rich.

This needs explicit validation.

Add a deterministic scene/environment validation mechanism and document what has and has not been visually verified.

---

# 4. Core architectural requirement

Introduce a shared authoritative environmental sampling abstraction.

Conceptually:

```ts
interface EnvironmentalSampler {

    sample(
        position: Vector3,
        w: number
    ): EnvironmentalConditions;

    sampleRegion(
        bounds: SpatialBounds,
        w: number
    ): EnvironmentalField;

    suitability(
        requirements: EnvironmentalPreferences,
        conditions: EnvironmentalConditions
    ): SuitabilityResult;
}
```

The exact API is up to the implementation agent.

Do not blindly copy this interface.

Adapt it to the existing architecture.

The important requirement is:

> Every procedural generator that makes environmentally constrained placement decisions must be able to query the same authoritative environmental context.

---

# 5. Environmental conditions

Establish a minimal deterministic environmental condition model.

It should be capable of representing, at minimum:

```text
depth
slope
surface elevation / height
substrate
light
current
temperature
salinity
nutrients
exposure
```

Not every value needs a sophisticated physical simulation.

Where a quantity does not yet have a dedicated simulation, derive a deterministic proxy from existing authoritative landscape/feature state.

Explicitly distinguish:

```text
MEASURED / SIMULATED
DERIVED
APPROXIMATED
PLACEHOLDER
```

Do not represent a placeholder as though it were a physical simulation.

---

# 6. Integrate with the existing 4D landscape

Environmental sampling MUST support explicit `w`.

The fundamental operation should be conceptually:

```text
sample(x, z, w)
```

and not:

```text
sample(x, z)
    ↓
implicitly read mutable time4D
```

Preserve the Task 007B temporal-isolation invariant.

For the same:

```text
x
z
w
```

the same environmental conditions must be returned regardless of the current mutable simulation time.

---

# 7. Centralise surface/environmental evaluation

Do not allow each generator to independently reconstruct:

- depth;
- terrain height;
- slope;
- normals;
- currents;
- substrate;
- or other environmental properties.

Create one authoritative evaluation path.

Conceptually:

```text
LandscapeGeometryEvaluator
        ↓
SurfaceResolution
        ↓
EnvironmentalSampler
        ↓
EnvironmentalConditions
```

The exact architecture may differ.

The critical invariant is:

> There must be one authoritative interpretation of the environment at a given `(x,z,w)`.

---

# 8. Environmental suitability

Implement deterministic suitability evaluation.

Conceptually:

```text
requirements
       +
conditions
       ↓
SuitabilityResult
```

The result should distinguish at least:

```text
suitable
unsuitable
score
reasons
```

For example:

```text
coral colony
    depth: suitable
    substrate: suitable
    slope: suitable
    current: suitable
    overall: 0.87
```

versus:

```text
coral colony
    depth: unsuitable
    substrate: suitable
    overall: 0.21
```

Do not reduce all environmental requirements to a single opaque boolean.

Retain enough diagnostic information for debugging and tests.

---

# 9. Population generation MUST use environmental sampling

Modify `FeaturePopulation.generateInstances()` and its callers as necessary.

A population generator should be able to perform:

```text
candidate location
        ↓
environmental sample
        ↓
suitability evaluation
        ↓
accept / reject / adjust
        ↓
feature instance
```

The same deterministic seed must always produce the same result.

Do not use runtime nondeterminism.

Do not use `Math.random()`.

---

# 10. Deterministic candidate generation

For every population:

```text
seed
+
population ID
+
region
+
candidate index
```

must produce a deterministic candidate.

Do not allow:

```text
iteration order
Map ordering
object insertion order
renderer state
wall-clock time
```

to influence authoritative generation.

Add tests specifically designed to expose ordering-dependent nondeterminism.

---

# 11. Generator dependency order

Make the environmental generation pipeline explicit.

The intended dependency graph is:

```text
Geology
   ↓
Geomorphology
   ↓
Substrate
   ↓
Structures
   ↓
Environmental Fields
   ↓
Biology
   ↓
Habitat
   ↓
Phenomena
```

The exact ordering may be refined after examining the existing code.

Do not create circular generator dependencies.

---

# 12. Spatial clusters

Promote generated population clusters to semantic entities where appropriate.

The hierarchy should become:

```text
World
 └── Region
      └── Zone
           └── Cluster
                └── Feature
```

A cluster should have:

```text
id
parentId
position
bounds
kind
population identity
seed
wRange
relationships
```

The cluster is a semantic spatial grouping.

It is not merely an implementation detail of a random-number generator.

---

# 13. Cluster semantics

Clusters must be queryable.

The registry should support operations conceptually equivalent to:

```text
getCluster(id)

getClustersByZone(zoneId)

getClustersByKind(kind)

getFeaturesInCluster(clusterId)
```

Do not introduce an expensive spatial database.

A simple deterministic indexed structure is sufficient.

---

# 14. Preserve distinction between hierarchy and coordinates

The hierarchy:

```text
Region
Zone
Cluster
Feature
```

is semantic organization.

It is NOT:

- a replacement coordinate system;
- a second spatial transform hierarchy;
- an alternative to the existing 4D coordinates.

The feature's authoritative spatial state remains its existing 4D representation.

---

# 15. Relationship integrity

Change structural reference validation so that the following are hard errors:

```text
nonexistent parent
nonexistent relationship target
duplicate authoritative ID
invalid hierarchy reference
invalid population reference
invalid domain/kind combination
```

Warnings may remain appropriate for:

```text
unusual but legal density
very low suitability
optional metadata
deprecated aliases
non-critical presentation issues
```

The validator must expose:

```text
isValid === false
```

for structurally invalid world specifications.

---

# 16. Relationship graph validation

Add explicit graph validation.

Validate:

- dangling references;
- duplicate relationships;
- invalid source feature;
- invalid target feature;
- illegal relationship types;
- hierarchy contradictions.

Do not ban all cycles.

Some ecological relationships may legitimately form cycles.

Instead distinguish:

```text
cycle allowed
cycle prohibited
cycle suspicious
```

depending upon relationship semantics.

At minimum, the implementation should document which relationship categories are acyclic.

---

# 17. WorldSpecification validation

Treat external/AI-generated specifications as untrusted.

The validation pipeline must be:

```text
raw specification
       ↓
schema validation
       ↓
semantic validation
       ↓
reference validation
       ↓
constraint validation
       ↓
deterministic compilation
```

No invalid specification should enter authoritative registry state.

---

# 18. WorldCompiler convergence

The `WorldCompiler` and default registry initialisation MUST use the same underlying generation mechanisms.

Avoid maintaining two subtly different procedural implementations.

The preferred architecture is:

```text
WorldSpecification
       ↓
GenerationContext
       ↓
Generators
       ↓
Registry
```

while the default world is simply a predefined specification or equivalent configuration.

Where technically practical:

```text
default environment
```

should itself be expressible as a `WorldSpecification`.

This is strongly preferred over maintaining a separate hidden default-generation algorithm.

---

# 19. Procedural specification versus state snapshot

Explicitly distinguish two forms of serialization.

### Procedural world specification

Contains:

```text
seed
regions
zones
populations
generator parameters
feature policies
```

and can reproduce the world.

### Runtime state snapshot

Contains:

```text
expanded features
evaluated state
relationships
current state
```

and represents a particular generated state.

Do not incorrectly describe an expanded runtime snapshot as a procedural specification.

If both are implemented, document both.

---

# 20. Procedural reproducibility test

Implement:

```text
specification
   ↓
compile
   ↓
registry A
```

and independently:

```text
specification
   ↓
compile
   ↓
registry B
```

Then compare canonicalized registry state.

They must be equivalent.

Canonicalization must not depend on object insertion order.

---

# 21. Environmental causality — minimum implementation

Do not attempt complete ecosystem simulation.

Instead, demonstrate genuine environmental placement using at least three feature classes.

Recommended:

```text
rocks
coral
vegetation
```

For example:

```text
geology
   ↓
surface/substrate
   ↓
rock population
   ↓
coral suitability
   ↓
coral colony placement
```

and:

```text
substrate/depth/current
   ↓
vegetation suitability
   ↓
kelp/seagrass placement
```

The resulting locations should be generated from environmental conditions rather than fixed coordinates.

---

# 22. Preserve some authored environmental anchors

Do not remove all authored features.

There should remain a distinction between:

```text
authored landmark
```

and:

```text
procedurally generated population
```

This allows the world designer to specify intentional landmarks while still generating surrounding environmental richness.

---

# 23. Avoid pathological generation

Introduce generation budgets.

A world specification must not be able to request unbounded feature counts.

Every population should have enforceable limits such as:

```text
maxInstances
maxCandidates
maxClusters
maxGenerationTime
```

The exact mechanism should be appropriate to the existing architecture.

The system must fail predictably rather than hanging or exhausting memory.

---

# 24. Environmental density validation

After generation, calculate at least:

```text
features by domain
features by kind
features by region
features by zone
features by cluster
population counts
rejected candidates
acceptance ratios
```

For suitability-driven populations, report:

```text
candidates
accepted
rejected
acceptance ratio
```

This will make environmental generation auditable.

---

# 25. Feature count correctness

Do not manually maintain feature-count claims in documentation.

Add a deterministic registry summary API.

For example:

```ts
getStatistics(): RegistryStatistics
```

with information equivalent to:

```text
totalFeatures
byDomain
byKind
byRegion
byZone
byCluster
relationships
populations
```

The implementation report must use these actual values.

---

# 26. Visual validation

Add a reproducible visual validation procedure.

At minimum evaluate several `w` slices:

```text
w = 0
w = 25
w = 50
w = 75
w = 100
```

or equivalent representative positions across the actual configured w-domain.

Verify:

- geological structures change;
- generated structures remain coherent;
- biological features remain associated with appropriate environments;
- negative space remains;
- regions remain distinguishable;
- feature density is not pathological.

If screenshots or rendered artefacts are available through the project's existing tooling, preserve them as validation evidence.

Do not claim visual validation if it was not actually performed.

---

# 27. Renderer independence

The environmental sampler and generators must be executable without:

- Three.js scene creation;
- browser DOM;
- WebGL;
- renderer initialization.

Add at least one headless test that:

```text
create registry
→ generate environment
→ sample environment
→ evaluate suitability
→ validate relationships
```

without creating a renderer.

---

# 28. 4D temporal isolation tests

Add adversarial tests:

```text
registry.time4D = 0
sample(x,z,50)

registry.time4D = 75
sample(x,z,50)
```

The results must be identical.

Repeat for:

- surface;
- environmental conditions;
- suitability;
- feature evaluation;
- population generation.

---

# 29. Explicit-w environmental population generation

Population generation should eventually support:

```text
generateInstances(w)
```

or an equivalent explicit-time/context mechanism.

Do not silently use mutable global `time4D`.

If the current architecture requires an evaluation context, make the `w` dependency explicit in that context.

---

# 30. Dynamic phenomena

Do not implement fluid simulation in this task.

However, provide deterministic environmental field evaluation for at least the currently represented phenomena.

For example:

```text
CurrentFeature
      ↓
CurrentField.sample(x,z,w)

UpwellingFeature
      ↓
NutrientField.sample(x,z,w)

SedimentPlume
      ↓
TurbidityField.sample(x,z,w)
```

The fields may be analytical/parametric.

They must be deterministic and explicit-w.

This establishes the bridge for Task 003.

---

# 31. Causal demonstration

Create at least one test demonstrating actual environmental causality.

For example:

```text
rock population
    ↓
available attachment surface
    ↓
coral population
```

The test should prove that changing the environmental substrate configuration changes the valid coral placement set.

Do not merely test that the generators execute in sequence.

The test must demonstrate:

> environmental state changes generator output.

This is the critical distinction between orchestration and causality.

---

# 32. AI Studio / Gemini boundary

Preserve the existing architecture:

```text
Gemini
   ↓
WorldSpecification
   ↓
Validation
   ↓
Deterministic compiler
   ↓
Feature Registry
```

Do NOT add runtime Gemini calls.

Do NOT make API availability a prerequisite for simulation.

Do NOT make natural-language output authoritative.

Do NOT add cloud dependencies.

AI remains an optional authoring layer.

---

# 33. AI-generated specification validation test

Add adversarial specifications containing:

```text
unknown feature kind
invalid domain
duplicate ID
dangling parent
dangling relationship
negative density
excessive population
invalid w range
invalid environmental range
unknown morphology
cyclic prohibited relationship
```

Every structurally invalid specification must be rejected.

---

# 34. Do not expand taxonomy unnecessarily

This task is about completion.

Do not add another large collection of feature kinds unless required to demonstrate the missing functionality.

The existing taxonomy is already sufficient.

The next architectural problem is:

```text
semantic description
        ↓
environmental computation
```

not:

```text
54 kinds
        ↓
70 kinds
```

---

# 35. Performance

Benchmark:

### Registry creation

```text
initialisation time
```

### Procedural generation

```text
generator time by category
```

### Environmental sampling

```text
samples/sec
```

### Suitability

```text
evaluations/sec
```

### Relationship graph

```text
construction time
query time
```

### Full world

```text
total generation time
memory
feature count
```

Compare against Task 001 measurements.

Do not fabricate measurements.

---

# 36. Regression requirements

All existing tests from:

```text
Task 006
Task 006A
Task 007
Task 007A
Task 007B
Task 001
```

must continue passing.

Particular attention must be paid to:

- deterministic IDs;
- explicit-w isolation;
- renderer independence;
- existing rock identities;
- canonical geological formation IDs;
- feature projection;
- topology semantics.

---

# 37. Required new tests

At minimum create tests covering:

```text
environmental sampler
environmental suitability
population filtering
deterministic suitability
cluster registration
cluster hierarchy
relationship integrity
hard validation failures
world compiler/default generation equivalence
procedural reproducibility
registry statistics
explicit-w environmental sampling
dynamic field evaluation
causal placement
generation budgets
renderer independence
visual validation data
```

Use adversarial tests wherever possible.

---

# 38. Repository report

Update:

```text
program_increments/v0.0.3/reports/feature_registry_v2_implementation_report.md
```

Do not merely append a success statement.

Rewrite the report so that it reflects the actual implementation.

Every capability must be classified as:

```text
IMPLEMENTED
PARTIALLY IMPLEMENTED
ARCHITECTURALLY PREPARED
NOT IMPLEMENTED
```

Remove inaccurate claims.

---

# 39. Completion report

Create:

```text
program_increments/v0.0.3/reports/task_002_completion_report.md
```

The report must contain:

## 39.1 Executive summary

What was fixed.

## 39.2 Previous defects

For every P-001 through P-007:

```text
problem
root cause
solution
verification
status
```

## 39.3 Architecture

Show the resulting pipeline.

## 39.4 Environmental sampler

Explain exactly what is authoritative and what is derived.

## 39.5 Procedural generation

Explain how environmental suitability actually affects placement.

## 39.6 Spatial hierarchy

Explain region → zone → cluster → feature.

## 39.7 World specifications

Distinguish procedural specification from runtime snapshot.

## 39.8 Validation

Report hard failures versus warnings.

## 39.9 Determinism

Report reproducibility tests.

## 39.10 4D behaviour

Report explicit-w isolation.

## 39.11 Performance

Report measured values.

## 39.12 Visual validation

State exactly what was actually inspected.

## 39.13 Remaining limitations

Do not hide limitations.

## 39.14 Recommended next task

Recommend the next PI based on actual remaining architectural gaps.

---

# 40. Acceptance gates

The task is COMPLETE only if all gates pass.

## Gate A — Environmental sampling

Generators can query authoritative environmental conditions.

**Required:** PASS.

---

## Gate B — Suitability-driven generation

At least three feature classes use environmental suitability to determine placement.

**Required:** PASS.

---

## Gate C — Spatial hierarchy

Region → Zone → Cluster → Feature is queryable and internally consistent.

**Required:** PASS.

---

## Gate D — Referential integrity

Invalid world specifications fail validation.

**Required:** PASS.

---

## Gate E — Deterministic reproducibility

Same specification + seed produces equivalent registry state.

**Required:** PASS.

---

## Gate F — Explicit-w isolation

Environmental sampling and suitability are independent of mutable current time.

**Required:** PASS.

---

## Gate G — Renderer independence

The authoritative environment can be generated and evaluated headlessly.

**Required:** PASS.

---

## Gate H — Dynamic environmental fields

At least current/upwelling/sediment phenomena have deterministic explicit-w field evaluation hooks.

**Required:** PASS.

---

## Gate I — Causal demonstration

A test demonstrates that environmental state actually changes generated feature placement.

**Required:** PASS.

---

## Gate J — Documentation accuracy

Implementation reports match actual source and measured runtime state.

**Required:** PASS.

---

## Gate K — Visual validation

A representative generated environment has been visually inspected and evidence recorded.

**Required:** PASS or explicitly BLOCKED with evidence.

---

# 41. Definition of done

The task is complete when the project can truthfully demonstrate:

```text
4D Landscape
      ↓
Environmental Conditions
      ↓
Suitability
      ↓
Procedural Population
      ↓
Semantic Feature Registry
      ↓
Feature Relationships
      ↓
Habitat
      ↓
Renderer / future Ecology
```

and when:

```text
same seed + same specification
        ==
same environment
```

regardless of:

- renderer;
- mutable simulation time;
- execution order;
- Gemini availability.

---

# 42. Critical final test

The development agent must perform this conceptual test:

### Test 1 — Remove Gemini

If Gemini disappeared completely:

> Can the environment still be generated exactly from the stored specification and seed?

If no:

**FAIL.**

---

### Test 2 — Remove renderer

If the renderer disappeared:

> Can the registry still describe and evaluate the environment?

If no:

**FAIL.**

---

### Test 3 — Change environment

Modify a substrate/geological condition.

Then ask:

> Does the set of environmentally suitable generated features change?

If no:

**FAIL.**

This is the most important test of the task.

---

### Test 4 — Change only mutable current time

Evaluate the environment at explicit `w`.

Then change the mutable runtime time and repeat.

If the explicit-w result changes:

**FAIL.**

---

### Test 5 — Change iteration order

Generate the same specification through different deterministic iteration orders.

If authoritative state changes:

**FAIL.**

---

# 43. What this task must NOT become

Do not turn this task into:

- full ecological simulation;
- fish AI redesign;
- fluid simulation;
- GPU simulation;
- renderer redesign;
- new physics engine;
- OpenUSD integration;
- OpenVDB integration;
- H3 integration;
- MLIR integration;
- Mojo integration;
- O3DE integration;
- ROS2 integration;
- Gemini runtime integration;
- network/cloud architecture.

Those belong to other architectural work.

This task is specifically:

> **complete Feature Registry v2 and make environmental context computationally meaningful.**

---

# 44. Final developer judgement

Do not declare COMPLETE because all tests pass.

The implementation must be assessed against the architecture.

In particular, distinguish:

```text
generator ordering
```

from:

```text
causal environmental generation
```

and:

```text
feature metadata
```

from:

```text
environmental computation
```

and:

```text
AI-generated specification
```

from:

```text
AI-dependent simulation
```

The goal is not simply to have a larger registry.

The goal is to have a registry that is becoming a **computable semantic model of the environment**.

# End of development instruction