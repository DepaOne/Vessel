# Ware — development handover

Updated **20 December 2026**. Read this live handover first, verify Git, then
consult the [documentation index](README.md). Root `CURRENT_STATE.md` is the
historical audit. The external Desktop knowledge-base bundle is a dated snapshot.

## Checkpoint and branch

- Branch `feature/ordered-profile-geometry` tracks
  `origin/feature/ordered-profile-geometry`.
- This 2C.2b.3a.2 checkpoint follows `c5b54e3` (3a.1 handover),
  `f666b10` ([geometry hardening](STAGE_2C2B3A1_GEOMETRY_HARDENING.md)) and
  `92c7fd5` ([integration audit](STAGE_2C2B3A_INTEGRATION_AUDIT.md)).

## Active stage

**[2C.2b.3a.2 solver hardening](STAGE_2C2B3A2_SOLVER_HARDENING.md) is implemented,
verified and checkpointed.** The isolated seven-intention adapter
uses bounded unified trials and verifies the actual rounded geometry. The
9 mL reproduction achieves 8.996916 mL at H28.19 Ø29.10. All 114 historical
Step 2A cases match exactly.

Production still uses 1C and the existing parameter path, including the
98.285 mL false solution. App and ProfileWorkspace [publish snapshots](STAGE_2C2B1_GEOMETRY_LIFECYCLE.md)
without evaluating them. The [rendering lifecycle](STAGE_2C2B2_RENDERING_LIFECYCLE.md)
is active with manual acceptance still open.

## Worktree and verification

- The checkpoint excludes the unrelated root README edit and untracked
  `AGENTS.md`, `WARE_GEOMETRY_RD.md`
  and `docs/STAGE_2C1D1B_OFFSET_ENGINE_PROPOSAL.md`.
- Focused 11 suites / 459 passed. Full 44 suites / 803 passed, one optional
  reference skipped, 15 s Jest timeout. Changed-file lint, production build
  and whitespace checks passed. Existing warnings are in the report.

## Review point

Stop before document-session history hardening. Production activation remains
deferred. Same-ID history leakage, compatibility, residual feedback and dense
slider performance remain open. The 4,999-point bowl solve took 605 ms locally.
No history, persistence, renderer, offset or rim policy changes.
