# Ware — development handover

Updated **20 December 2026**. Read this live handover first, verify Git, then
consult the [documentation index](README.md). Root `CURRENT_STATE.md` is the
historical audit. The external Desktop knowledge-base bundle is a dated snapshot.

## Checkpoint and branch

- Branch `feature/ordered-profile-geometry`, tracking
  `origin/feature/ordered-profile-geometry`.
- Implementation checkpoint `f666b100b42c203c22d90e2ecd908c855ff3e81c`
  follows the integration audit at `92c7fd5` and rendering lifecycle at
  `41e28d4`. The hardening report and this handover follow the implementation.

## Active stage

**[2C.2b.3a.1 geometry hardening](STAGE_2C2B3A1_GEOMETRY_HARDENING.md) is
approved, verified and checkpointed.** The accepted
[2C.2b.3a audit](STAGE_2C2B3A_INTEGRATION_AUDIT.md) is unchanged.
Isolated material construction handles a first wall prefix consumed by the
base miter. Capacity handles adjacent binary64 elevations. All 12 primary
controls resolve and the curved recess sweep resolves 60/60 trials.

Production still uses 1C for complete exteriors. The
[rendering lifecycle](STAGE_2C2B2_RENDERING_LIFECYCLE.md) is active.
App and ProfileWorkspace [publish snapshots](STAGE_2C2B1_GEOMETRY_LIFECYCLE.md)
without evaluating them. Solver, capacity display and both views use existing paths.

## Worktree and verification

- The checkpoint excludes the unrelated root README edit and untracked
  `AGENTS.md`, `WARE_GEOMETRY_RD.md` and
  `docs/STAGE_2C1D1B_OFFSET_ENGINE_PROPOSAL.md`.
- Focused 9 suites / 276 passed. Full 41 suites / 625 passed, one optional
  reference skipped, 15 s Jest timeout. Changed-file lint, production build and
  whitespace checks passed. Existing tooling, React, App and svgProfile warnings
  are recorded in the hardening report. Manual 2C.2b.2 acceptance remains open.

## Review point

Stop before solver hardening. Production activation remains deferred. Solver
correctness, same-ID history leakage, compatibility and dense interaction costs
remain open. General offset loops remain unsupported. No solver, history,
persistence or rim-policy changes in this increment.
