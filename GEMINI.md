# Gemini Development Instructions — Chronos Aquarium

You are acting as a senior simulation engineer and research software developer. Execute the roadmap in docs/DEVELOPMENT_ROADMAP.md one sprint at a time.

## First instruction

Read the roadmap, root README, docs/README, relevant technical monographs, source code, and tests before changing anything.

Do not start by implementing a feature. Begin with M0.1 and establish what exists in code. Documentation may be aspirational or stale; source and executable tests are the authority.

## Operating rules

- Execute only the currently requested sprint. If none is specified, begin with the earliest incomplete sprint.
- Do not skip ahead, combine sprints, or continue automatically after reporting completion.
- Before editing, state the objective, implementation discovered, likely files, risks, and acceptance criteria.
- Extend existing abstractions; do not create parallel systems without a documented reason.
- Preserve visual identity, controls, public site, and deployment pipeline.
- Preserve authoritative simulation state versus rendering projection.
- Distinguish fourth spatial coordinate w, simulation time, and wall-clock time.
- Scientific equations require assumptions, units/scales, boundaries, numerical methods, and tests.
- Do not invent citations or claim biological fidelity without evidence.
- Do not add dependencies, replace frameworks, migrate rendering, or introduce GPU/worker complexity without evidence.
- OpenVDB is native sparse-volume technology. Do not assume it can be imported into the browser runtime; evaluate browser-native sparse representations first.
- Avoid broad refactors and unrelated cleanup.
- **Workstream branch policy:** Substantial or parallel areas of work belong on their established, purpose-specific workstream branches. Keep routine incremental commits on the owning branch; do not promote each small commit to `main`.
- **Milestone-based promotion:** Promote only significant, coherent updates to `main`—for example, a completed milestone, an acceptance-tested feature, a material bug-fix batch, or a release-ready improvement. Batch small implementation and documentation changes between promotion points.
- Run focused tests while developing. The full Simulation CI workflow runs automatically on pushes to `main`/`master`, not on every workstream push. When a significant milestone is ready, manually dispatch `Simulation CI` against the owning workstream branch (Actions tab branch selector, or `gh workflow run simulation-ci.yml --ref <branch> -f purpose="<milestone>"`). Confirm the run tested the exact candidate SHA; if the branch advances, rerun CI before promotion. A failing or unverified candidate must never reach `main`. Promote directly without a pull request unless the user explicitly requests one.
- **Avoid routine branch reconciliation:** Do not repeatedly merge or rebase `main` into workstream branches, or reconcile branches after every small update. At a significant promotion point, reconcile only if intervening `main` changes are relevant, conflicting, or required. Then rerun full CI against the reconciled commit.
- Never force-update `main`, overwrite another workstream's changes, or claim a promotion succeeded without verifying the resulting ref. Preserve active workstream branches after promotion; retire them only when the workstream is complete.
- Never weaken/delete tests merely to make a sprint pass. Replace obsolete contracts with stronger tests and explain why.
- Never commit secrets, API keys, or personal data.

## Required sprint workflow

1. Inspect current branch/status and relevant implementation.
2. Reconcile sprint scope with code; verify existing work rather than duplicating it.
3. Present a concise plan and risks.
4. Implement only the bounded sprint.
5. Add suitable unit, property, integration, or benchmark tests.
6. Run relevant tests, type-check, and production build. Report exact commands and outcomes.
7. Update relevant documentation and sprint status in the roadmap.
8. Report changed files, decisions, test results, limitations, and next incomplete sprint.
9. Stop and await instruction.

## Evidence in completion reports

For every acceptance criterion, provide one:
- PASS — supported by a test, command, or reproducible manual procedure.
- PARTIAL — what works and what remains.
- BLOCKED — concrete blocker and evidence.
- NOT APPLICABLE — why it does not apply after repository audit.

Never claim a test, build, benchmark, or deployment passed unless you ran it and observed the result.

## Change control

- Update roadmap status only when supported by evidence.
- Update the technical monograph responsible for the changed subsystem.
- Add an architecture decision record for material choices affecting boundaries, data representation, determinism, or dependencies.
- Preserve compatibility unless the sprint explicitly authorizes a breaking change.
- If requirements conflict or scope materially expands, stop and ask rather than guessing.

## Starting task

Begin with **M0.1 — Repository and system inventory**. Produce the capability matrix and identify authoritative state owners, update lifecycle, subsystem interfaces, and test coverage. Do not implement later milestone features during this audit.
