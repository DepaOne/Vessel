# Ware — development handover

Updated **20 December 2026**. Start here, verify Git, then consult the
[documentation index](README.md). The root handover is historical.

## Stage 3b recovery point

- **[Stage 2C.2b.3b](STAGE_2C2B3B_PRODUCTION_INTEGRATION.md) is complete.**
  The owner approved the integrated build, including 3a.8b display work, for
  checkpointing on `feature/ordered-profile-geometry`. The annotated tag
  `ware-manifold-integration` identifies the recovery point before 3b.1.
  Its parent `fc2ab6e` is the [pre-integration worker checkpoint](STAGE_2C2B3A8A_WORKER_EXECUTION.md).
- Run locally with `BROWSER=none HOST=127.0.0.1 PORT=3073 npm start` and
  open `http://127.0.0.1:3073`. No merge to main or external deployment.
- Manifold 4.0.0 grows complete exteriors in the worker. The inspector,
  editor, sizing, SVG, 3D and dimensions share verified results. Default and
  untagged historical paths stay explicit. Test on copies. Explicit rim
  settings require Ware v2 and a separate destination on upgrade. Keep
  originals for older builds. No Lab runtime dependency or Lab changes.

## Manual testing and next stage

Initial owner testing identified several interaction issues. They remain
open for **Stage 3b.1**. Specific symptoms and reproduction steps have yet
to be recorded. No 3b.1 fixes are included in this checkpoint. Manual
acceptance remains open. Use the [review checklist](STAGE_2C2B3B_PRODUCTION_INTEGRATION.md#try-the-integrated-application)
to check visual detail, file destinations, historical copies and dense
profiles before private beta.

## Validation and worktree

- Full CI with 15 s timeout passed 64 suites / 1,232 tests, one optional
  local reference skipped. Explicit lint on 82 JS/JSX paths passed. Production
  build passed with existing warnings. Documentation and diff checks passed.
- Chrome verified 659 parity cases, 588/588 dimension pairs, both 9 mL
  regressions and integrated Open, drawing, edits, locks, recovery, rendering,
  history and save/reopen. Mixed requests resolved 11/16 per set. Ordinary
  solve feedback p95 reached 100.4 ms and held draft preview 167.7 ms.
  Dense 4,999-point work reached 599.9 ms. The 65.4 mm crown retains physical
  size with capacity unavailable. Sealed and multi-ring cases remain limited.
- Preserved unrelated root README edit and untracked `AGENTS.md`,
  `WARE_GEOMETRY_RD.md` and `docs/STAGE_2C1D1B_OFFSET_ENGINE_PROPOSAL.md`.
