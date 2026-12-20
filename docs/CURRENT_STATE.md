# Ware — development handover

Updated **20 December 2026**. Read this live handover first, verify Git, then
consult the [documentation index](README.md). Root `CURRENT_STATE.md` is the
historical audit. The external Desktop knowledge-base bundle is a dated snapshot.

## Checkpoint and branch

- Branch `feature/ordered-profile-geometry` tracks
  `origin/feature/ordered-profile-geometry`.
- The 2C.2b.3a.3 checkpoint follows `9f8d9f7`
  ([isolated solver hardening](STAGE_2C2B3A2_SOLVER_HARDENING.md)).

## Active stage

**[2C.2b.3a.3 document-session isolation](STAGE_2C2B3A3_SESSION_ISOLATION.md)
is implemented, automatically tested and checkpointed.** Accepted opens
reset all per-design history, pending transactions, drafts, inspector text and
errors using the existing geometry session. Failed and cancelled opens retain
the session. Save and Save As retain history and migration protection.

Production still uses 1C and the existing parameter path, including the
98.285 mL false solution. App and ProfileWorkspace [publish snapshots](STAGE_2C2B1_GEOMETRY_LIFECYCLE.md)
without evaluating them. The [rendering lifecycle](STAGE_2C2B2_RENDERING_LIFECYCLE.md)
is active with manual acceptance still open.

## Worktree and verification

- Stage changes cover App, ProjectFiles, SVGImporter, two workflow suites,
  the stage report and this handover. Unrelated root README edit and untracked
  `AGENTS.md`, `WARE_GEOMETRY_RD.md` and
  `docs/STAGE_2C1D1B_OFFSET_ENGINE_PROPOSAL.md` remain untouched.
- Focused 13 suites / 95 passed. Full 45 suites / 817 passed, one optional
  reference skipped, 15 s Jest timeout. Changed-file lint, production build
  and whitespace checks passed. Existing warnings are in the report.

## Review point

The [real-browser checks](STAGE_2C2B3A3_SESSION_ISOLATION.md#outstanding-real-browser-acceptance)
for file handling, text undo and gestures remain open.
Stop before performance architecture work or production activation.
Compatibility, residual feedback and dense slider performance remain open.
