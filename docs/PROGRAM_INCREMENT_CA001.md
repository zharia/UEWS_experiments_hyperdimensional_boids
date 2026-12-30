# PI-CA-001 — Deterministic Cross-Simulation Organism Migration

**Programme:** Chronos Aquarium / UEWS Experiments — Simulation Federation  
**Companion Hyrx increment:** HyrxMQ — HyrxWASM AMQP 0-9-1 browser compatibility  
**Status:** Planned; no implementation is implied by this document  
**Scope:** Move complete boid identities between independently executing simulations, using HyrxWASM/HyrxMQ as the messaging test substrate.  
**Priority:** Evolve the simulation and exercise HyrxWASM. Scientific fidelity is deliberately secondary to coherent, deterministic, inspectable behaviour.

## 1. Purpose and outcome

Enable an organism in one Chronos Aquarium simulation to cross a world boundary and continue as the same organism in another simulation. Support both simulations hosted in one browser application and independently running browser instances connected through a HyrxMQ broker. For remote browser-to-broker interconnection, **WSS (WebSocket Secure) carrying AMQP 0-9-1 is the preferred path**. Worlds may be independent or form a hybrid federation: they can have distinct environmental conditions and clocks while retaining explicit organism continuity.

This is a simulation evolution programme and an applied HyrxWASM test case. It is not a general-purpose distributed simulation platform, a scientifically validated ecological model, or a new messaging protocol.

**Golden-path demonstration:** start two differently configured seeded worlds; identify one organism; cause it to cross a migration boundary; transfer its complete authoritative state through Hyrx; reconstruct it in the destination; verify that its identity and individual random stream continue; and show that the source no longer evolves a second authoritative copy.

## 2. Non-negotiable invariants

1. **Complete identity migration.** Migration transfers the organism's complete authoritative identity and all state that can influence subsequent behaviour—not merely its mesh, position, species label or a subset of visible attributes.
2. **Deterministic continuation.** Preserve the organism's PRNG algorithm, state/counter/stream identity and all deterministic inputs needed to continue its individual sequence. Never reseed it from the destination world.
3. **Seed provenance.** Retain the originating world seed and provenance as identity metadata. The destination world keeps its own seed for its own processes. These are distinct random domains.
4. **No network-timing causality.** Message arrival time, retry order and wall-clock scheduling must not directly determine biological outcomes. Handoffs commit at explicit logical simulation boundaries.
5. **Single authoritative owner.** At most one simulation may advance an organism as authoritative at a time. A transfer may be pending, but must not create two independently evolving owners.
6. **Recoverable handoff.** Failure, duplicate delivery, restart or reconnect must not silently lose or duplicate an organism. In-doubt transfers are detectable and reconcilable.
7. **Simulation/transport separation.** Simulation rules do not depend on Hyrx APIs. A transport adapter carries versioned migration records.
8. **AMQP scope.** Inter-simulation messaging uses AMQP 0-9-1 semantics and supported HyrxMQ transports. No custom wire protocol is introduced.
9. **Honest scientific claims.** This increment prioritises deterministic software behaviour and useful experiments. It does not claim biological realism or scientific validation.
10. **Scope discipline.** Do not introduce clustering, consensus, arbitrary distributed locking, multi-broker federation, a general plugin framework, or a wholesale simulation rewrite.

## 3. Explicit boundaries and assumptions

### Included

- Audit and define the authoritative boid/agent identity boundary, including the current boid-to-ecological-agent identity bridge.
- A versioned, complete organism migration envelope and canonical serialization.
- Per-organism deterministic random-stream continuity.
- Local same-application federation and remote federation through a broker.
- AMQP 0-9-1 queue/exchange/routing, message properties, delivery acknowledgement, retry/recovery and bounded backpressure as required by this use case.
- Explicit ownership state machine, deduplication and handoff reconciliation.
- World/coordinate/time adaptation at a deliberately small, explicit adapter boundary.
- A minimal federation UI/diagnostic view, deterministic replay fixtures, failure-injection tests and performance measurements.

### Excluded

- Scientific validation of ecological or evolutionary models.
- Replacing the existing simulation kernel, renderer, fixed-step scheduler or world model.
- Continuous multi-master replication or shared mutable organisms.
- Distributed consensus, broker clustering, automatic broker discovery across the public internet, service mesh, or multi-region deployment.
- General-purpose AMQP client completeness beyond the AMQP 0-9-1 features required and tested here.
- New AMQP extensions, proprietary frame formats or simulation-specific changes to Hyrx Core.
- Guaranteed identical trajectories when an organism enters a world with different environmental inputs or model versions. The requirement is deterministic continuation under a declared destination configuration, not identical outcomes across different worlds.
- GitHub Pages hosting a broker. Pages remains static hosting; remote federation requires a separately operated HyrxMQ WSS endpoint reachable over TLS.

## 4. Determinism contract

The simulation is seeded, but the seed by itself is not a sufficient continuation checkpoint. The migration contract must preserve:

- PRNG family/algorithm identifier and version;
- generator state, counter or equivalent stream position;
- stable organism stream identifier;
- originating seed and origin-world provenance;
- all organism-owned state and deterministic accumulators;
- logical simulation tick and the exact committed boundary at which the snapshot was taken;
- model/schema compatibility identifiers;
- any organism-local history or latent state consumed by future decisions.

Randomness must be isolated by stable organism identity or an equivalent independently checkpointable stream. A shared global RNG whose consumption order depends on unrelated organisms is not an acceptable migration foundation. Where existing code still uses shared or subsystem RNGs, M0 must identify them and M1/M2 must either capture the relevant stream state or explicitly constrain the first demonstrator to a verified deterministic path. Do not claim full determinism until this is tested.

A destination may apply explicit world adaptation to physical state (for example, coordinate transform, velocity transform or environmental reinitialisation). Such adaptation must be deterministic, versioned, visible in the event record and must not overwrite identity, lineage, memory or organism random state.

## 5. Canonical migration record

The exact schema is an M1 deliverable. It must include, at minimum:

- envelope schema version and serialization format;
- migration ID, organism ID, source-world ID and destination-world ID;
- source ownership epoch/fencing token and source logical tick;
- source seed/provenance and organism PRNG algorithm/state/stream identity;
- complete canonical organism snapshot, including linked cognitive/ecological state;
- coordinate frame and explicit dimensional coordinates, including w;
- simulation/model compatibility identifiers;
- source snapshot hash and integrity metadata;
- optional destination adaptation declaration and version;
- trace/correlation metadata that is not used as a biological input.

Serialization must be canonical enough to support stable hashing and round-trip equality. Define handling for floating-point values, non-finite values, typed arrays, maps/sets, optional fields and schema evolution. Do not silently omit fields merely because they are not currently rendered.

## 6. Milestones and sprints

Milestones are dependency ordered. Complete and verify a sprint before advancing to dependent implementation. Related documentation, tests and evidence are part of each sprint—not deferred cleanup.

### M0 — Baseline and feasibility audit

**Outcome:** a source-verified map of organism identity, state, randomness, stepping, serialization and browser execution boundaries.

- **M0.1 — Runtime and identity trace**
  - Trace Boid4D, EcologicalAgent, the identity bridge, population membership, lifecycle, event ledger and renderer references.
  - Identify which object is authoritative and which fields are duplicated, derived or presentation-only.
  - Produce an identity/state ownership matrix with source paths and tests.
  - Acceptance: every state field that can affect future behaviour has an owner and a migration disposition.
- **M0.2 — Determinism and random-stream audit**
  - Inventory seeded initialisation, global and subsystem PRNGs, random call sites, fixed-step boundaries and event ordering.
  - Verify whether two runs with the same seed/configuration produce matching authoritative checkpoints.
  - Identify random state not currently serialised.
  - Acceptance: documented determinism boundary and executable same-seed baseline fixture; unresolved nondeterminism is explicitly listed.
- **M0.3 — Snapshot and browser topology audit**
  - Inspect current toJSON/fromJSON paths, state restoration, worker/thread use, Vite deployment and GitHub Pages constraints.
  - Determine feasible same-app and cross-tab topologies; record whether SharedWorker, BroadcastChannel or a dedicated local coordinator is appropriate.
  - Acceptance: selected local and remote topology diagrams, with no assumption that separate WASM instances share memory.
- **M0.4 — HyrxWASM capability gap report**
  - Compare the existing wrapper and WASM exports against the required AMQP 0-9-1 client/broker path.
  - Classify each need as already supported, wrapper-only gap, WASM-engine gap, broker gap or out of scope.
  - Acceptance: agreed Hyrx companion backlog; no speculative rewrite.

### M1 — Organism identity and deterministic checkpoint

**Outcome:** one canonical organism snapshot can be captured, restored and verified without transport.

- **M1.1 — Canonical organism boundary**
  - Define the complete organism aggregate, including linked cognitive/ecological state and references that must be reconnected on restore.
  - Separate persistent identity/state from renderer instances and destination-owned world state.
  - Acceptance: field-by-field schema and ownership contract.
- **M1.2 — Deterministic random streams**
  - Add or formalise independently checkpointable organism random streams where required.
  - Preserve algorithm/version, state and counter; keep origin seed as provenance.
  - Acceptance: a restored organism consumes the same subsequent random sequence as the uninterrupted control organism.
- **M1.3 — Canonical snapshot codec**
  - Implement versioned encode/decode, validation, stable hash and round-trip tests.
  - Include w-coordinate, latent state, memory, drives, relationships, lifecycle, lineage and all future-behaviour inputs.
  - Acceptance: snapshot → restore → snapshot produces canonical equality; malformed/unsupported versions fail closed.
- **M1.4 — Deterministic continuation fixture**
  - Run a seeded organism uninterrupted and in a checkpoint/restore branch for a fixed number of steps.
  - Compare authoritative state at each checkpoint and record any expected exclusions.
  - Acceptance: exact equality for deterministic fields, documented tolerance only where an existing numeric representation requires it; no hidden reseeding.

### M2 — HyrxWASM AMQP 0-9-1 browser capability

**Outcome:** HyrxWASM can reliably carry bounded, versioned migration messages through the required AMQP 0-9-1 path.

- **M2.1 — AMQP 0-9-1 feature contract**
  - Specify the minimal interoperable client-facing subset needed: connection/channel lifecycle, exchange/queue declaration and binding, publish, consume/get as required, delivery tags, ack/nack/reject, routing, message properties/headers, content type/encoding, correlation/message IDs and bounded prefetch.
  - Reuse existing HyrxMQ semantics and AMQP adapter; do not invent simulation-specific AMQP behaviour.
  - Acceptance: feature-to-existing-code matrix and external-client interoperability test plan.
- **M2.2 — WASM API and memory-safety audit**
  - Audit exports, memory ownership, allocation/free paths, payload-size limits, integer conversions, errors and shutdown.
  - Replace ambiguous numeric success/failure returns with documented outcomes where necessary without breaking existing consumers.
  - Acceptance: bounded payload handling, no leaks/use-after-free in repeated publish/consume/reject cycles, explicit errors.
- **M2.3 — Message metadata and delivery semantics**
  - Expose the AMQP properties/headers required by the envelope and trace; preserve payload bytes exactly.
  - Ensure delivery acknowledgement occurs only after the application has accepted the transfer into its durable or recoverable ownership state.
  - Acceptance: round-trip metadata tests, duplicate/requeue tests and explicit acknowledgement contract.
- **M2.4 — Browser transport integration**
  - Prove local in-memory WASM use and remote AMQP 0-9-1 over a supported HyrxMQ browser transport (WSS where supported).
  - Document broker URL, vhost, credentials, TLS/origin configuration and deployment assumptions. GitHub Pages must not contain broker secrets.
  - Acceptance: browser client interoperates with the intended HyrxMQ endpoint; TLS/auth failures are visible and fail closed.
- **M2.5 — HyrxWASM qualification**
  - Add focused WASM tests and AMQP interoperability tests for the required subset, including payload limits, backpressure and reconnect/recovery behaviour.
  - Acceptance: exact test evidence and a clear supported/unsupported feature list. No claim of full AMQP client conformance.

### M3 — Ownership-safe migration protocol

**Outcome:** transfers are idempotent, recoverable and never create two authoritative evolving copies.

- **M3.1 — Ownership state machine**
  - Define states such as ACTIVE_SOURCE, PREPARED, SENT, ACCEPTED, COMMITTED, ABORTED and RECONCILIATION_REQUIRED.
  - Specify legal transitions, persistence points, timeouts and recovery rules.
  - Acceptance: transition table and tests for every legal/illegal transition.
- **M3.2 — Destination prepare and deduplication**
  - Validate envelope/version/world compatibility; deduplicate by migration ID and organism ID/epoch.
  - Stage reconstructed state without advancing it before commit.
  - Acceptance: repeated delivery produces one staged/committed organism and stable response.
- **M3.3 — Commit, source relinquishment and fencing**
  - Destination acceptance is explicit; source relinquishes only after verified commit protocol step.
  - Use ownership epoch/fencing to reject stale transfers and stale owners.
  - Acceptance: no dual authority under duplicate, reordered, delayed or retried messages.
- **M3.4 — Failure and restart reconciliation**
  - Exercise failure before publish, after publish, after destination staging, after acceptance and during source relinquishment.
  - Reconcile in-doubt transfers after process/tab restart without relying on broker acknowledgement as a distributed transaction.
  - Acceptance: deterministic recovery table and failure-injection tests; no silent loss or duplicate ownership.

### M4 — Local federation and remote connectivity

**Remote transport decision:** use WSS with AMQP 0-9-1 over the WebSocket byte stream (RFC 7395 binding where applicable). The browser's native WebSocket API is the carrier; AMQP 0-9-1 framing, channels, methods and content remain the messaging protocol. Do not invent a JSON-over-WebSocket migration protocol or send raw simulation messages directly over WebSocket. HyrxMQ's existing WSS transport source documents the `/ws` endpoint and `Sec-WebSocket-Protocol: amqp` handshake; M0/M2 must verify this against an actual browser AMQP 0-9-1 client and broker build before treating it as operationally qualified. A browser AMQP 0-9-1 client such as [@cloudamqp/amqp-client](https://github.com/cloudamqp/amqp-client.js) may be used as an interoperability test client; adoption as a production dependency is a separate decision.

WSS origin policy must be explicitly configured for the deployed simulation origins. The current Hyrx WSS source documents allow-all as its default; production deployment must set an origin allowlist, TLS, authentication and least-privilege broker credentials. No credentials may be embedded in the static GitHub Pages bundle. If direct browser-to-broker credentials are not acceptable, a narrowly scoped credential-issuing/authentication gateway may be considered only if required, not assumed as part of the first golden path.

**Outcome:** two simulations can exchange organisms in one browser app and across independent browser instances.

- **M4.1 — Federation transport interface**
  - Define a transport-neutral publish/subscribe interface and adapter boundary.
  - Implement the local HyrxWASM path first; simulation code must not import AMQP details.
  - Acceptance: local integration test moves an organism between two in-process worlds.
- **M4.2 — Same-application world coordinator**
  - Coordinate world IDs, migration destinations, subscriptions, message routing and shutdown.
  - Ensure one WASM broker instance or explicitly bridged workers are used; do not assume separate instances share queues.
  - Acceptance: two seeded worlds in one app exchange a complete organism.
- **M4.3 — Remote broker adapter (WSS + AMQP 0-9-1)**
  - Connect independently running browser instances to HyrxMQ through WSS carrying AMQP 0-9-1.
  - Verify WebSocket handshake/subprotocol, binary frame handling, AMQP connection/channel negotiation, heartbeat, close/error propagation and broker-side routing with a real browser client.
  - Add explicit endpoint configuration and connection diagnostics; no automatic public broker discovery.
  - Acceptance: two browser instances on separate clients transfer an organism through a separately operated HyrxMQ broker using AMQP 0-9-1 over WSS. Raw WebSocket-only messaging does not satisfy this criterion.
- **M4.4 — Reconnect and bounded flow**
  - Handle offline/online transitions, bounded pending transfers, retry with stable migration IDs and backpressure.
  - Acceptance: reconnect does not duplicate organisms; overload is observable and does not grow memory without bound.

### M5 — World boundaries, adaptation and observable experience

**Outcome:** users can see and control organisms crossing between distinct worlds.

- **M5.1 — Explicit migration boundaries**
  - Define configurable boundary regions and destination selection for the demonstrator.
  - Trigger only at deterministic fixed-step boundaries; avoid render-frame-dependent crossing decisions.
  - Acceptance: same seed/configuration produces the same boundary-crossing event sequence.
- **M5.2 — World adaptation policy**
  - Define deterministic coordinate and velocity transforms, w handling, destination habitat checks and explicit environmental re-entry policy.
  - Preserve identity, lineage, memory and random stream exactly.
  - Acceptance: adaptation is versioned, logged and repeatable; unsupported transformations reject safely.
- **M5.3 — Migration presentation**
  - Show source/destination worlds, organism identity, transfer state and failure/retry status.
  - Visual transition is a presentation effect and cannot alter the migration event or organism state.
  - Acceptance: users can distinguish pending, committed, failed and reconciled transfers.
- **M5.4 — Minimal federation controls**
  - Add a bounded world/federation panel to create/select two worlds, connect/disconnect a broker and initiate/observe migration.
  - Acceptance: the golden path is executable without editing source code or browser storage manually.

### M6 — Reproducibility, resilience and release

**Outcome:** the feature is demonstrable, testable and documented as a bounded HyrxWASM field trial.

- **M6.1 — Deterministic migration replay**
  - Record migration events with logical ticks, migration IDs, source/destination IDs, state hashes and adaptation version.
  - Replay the event sequence against the same declared configurations.
  - Acceptance: event sequence and organism checkpoint hashes reproduce.
- **M6.2 — End-to-end failure matrix**
  - Test duplicate, reordered, delayed, rejected, oversized, malformed, disconnected and restarted transfers.
  - Acceptance: no dual authority, silent loss or unbounded retry; all failure outcomes observable.
- **M6.3 — Performance and resource profile**
  - Measure snapshot size/serialization cost, transfer latency, queue depth, memory overhead and population impact at small/nominal/stress organism counts.
  - Report local WASM and remote AMQP paths separately; do not compare unlike workloads.
  - Acceptance: reproducible report with hardware/browser/build/seed/configuration and raw results.
- **M6.4 — Documentation and release gate**
  - Update architecture docs, user guide, HyrxWASM compatibility matrix, tests and troubleshooting.
  - Demonstrate local and remote golden paths from a clean setup.
  - Acceptance: exact-commit CI/browser evidence, known limitations and reproducible setup instructions.

## 7. Golden-path execution order

1. M0 audit and feasibility.
2. M1 canonical identity snapshot and deterministic continuation, with no network.
3. M2 minimum HyrxWASM AMQP capability, qualified independently.
4. M3 ownership-safe handoff protocol using a deterministic in-memory test transport.
5. M4 local same-application federation.
6. M4 remote broker path.
7. M5 boundary crossing and presentation.
8. M6 replay, failure injection, profiling and release.

Do not start with remote networking or visual migration effects. The first hard proof is that one organism can be checkpointed and restored with its complete identity and deterministic stream intact. The second is that the ownership protocol survives failure. Hyrx transport integration follows those proofs.

## 8. Programme acceptance criteria

The programme is complete only when all are true:

- A complete organism identity/state snapshot is round-trip verified.
- Its individual PRNG sequence continues exactly after restore.
- Same-seed/same-configuration migration replay reproduces the same migration events and checkpoint hashes.
- Local and remote simulations can transfer organisms using the same transport-neutral protocol.
- The remote path uses AMQP 0-9-1 through HyrxMQ; no custom wire protocol is added.
- Duplicate/reordered/retried deliveries cannot create dual authoritative ownership.
- Failure/restart reconciliation is tested.
- Destination adaptation is explicit, deterministic and logged.
- Migration diagnostics expose queue/transfer state and errors.
- Performance and limitations are reported from reproducible runs.
- Scientific claims remain appropriately modest.

## 9. Risks and decisions to resolve during M0

- Whether Boid4D and EcologicalAgent are one aggregate or linked aggregates with separate state ownership.
- Whether all random processes affecting one organism are independently checkpointable today.
- Whether the existing WASM binary is an embedded Hyrx queue engine only or can already participate in the required AMQP 0-9-1 client path. Do not conflate in-memory queue APIs with a network AMQP client.
- Which HyrxMQ browser transport and authentication path is currently implemented and browser-compatible.
- Which state must be persisted locally to recover a handoff after browser termination.
- How to handle incompatible simulation/model versions: reject, or invoke an explicitly versioned migration adapter. Default is reject safely.
- Whether independent world clocks are paused during handoff or represented by source/destination logical ticks. The first demonstrator should use explicit committed ticks and avoid wall-clock coupling.

## 10. Change control

Any proposed feature must map to a named sprint and acceptance criterion above. If it does not, it is out of scope and requires an explicit programme revision. Do not add scientific research ambitions, new ecological subsystems, general broker features or unrelated visual features under this increment.

**Implementation reporting:** each sprint report must state changed files, exact commit, tests run and results, determinism evidence, failure cases exercised, remaining gaps and documentation updated. A sprint is not complete because code exists or a happy-path demo works.
