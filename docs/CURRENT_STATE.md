# Ware — development handover

Updated **20 December 2026**. Read this live handover first, verify Git, then
consult the [documentation index](README.md). Root `CURRENT_STATE.md` is the
historical audit. The external Desktop knowledge-base bundle is a dated snapshot.

## Checkpoint and current work

- `feature/ordered-profile-geometry` at `0339dae`, the approved
  [3a.6 authoritative measurements](STAGE_2C2B3A6_PHYSICAL_MEASUREMENTS.md).
  Pushed only the 15 reviewed files. HEAD, upstream and the GitHub feature
  branch matched after the push.
- **[3a.7 physical sizing](STAGE_2C2B3A7_PHYSICAL_SIZING.md) implemented
  in isolation and uncommitted for review.** `solvePhysicalSize` verifies
  the reconstructed design. `editPhysicalDesign` covers seven intentions,
  independent proportion and transient Volume locks, and explicit repair
  paths. Manual resize preview and acceptance are separate domain calls.
- Production still uses 1C and existing parameter behaviour, including
  the [9 mL regression](STAGE_2C2B3A2_SOLVER_HARDENING.md). The new solver
  achieves 9 mL within tolerance. App and ProfileWorkspace still publish
  without unified evaluation. The persistent scene and session isolation
  remain active.

## Review point

543 of 588 size requests passed after exact Ware reopen, including all
542 previous successes. The remaining 45 lose material. Eleven of 16
mixed axis and Volume probes passed. General coupled Volume solving
remains unsupported. A 4,999-point solve took up to 503 ms locally.

**Stop for review.** The proposed next stage is isolated transaction
identity, stale delivery and cancellation with the
[single-worker direction](../WARE_STAGE_2.md#approved-product-decisions--20-december-2026).
No worker, production migration, UI, new persisted locks or reinterpretation
of saved dimensions. Browser and gesture acceptance remain open.

## Worktree and verification

- 3a.7 covers 14 JavaScript files including tests and validation exports,
  the report, roadmap, index and this handover. No staging or commit for
  3a.7. Preserved the root README edit and untracked `AGENTS.md`,
  `WARE_GEOMETRY_RD.md` and `docs/STAGE_2C1D1B_OFFSET_ENGINE_PROPOSAL.md`.
  Geometry Lab untouched.
- Focused 11 suites / 348 tests passed. Full 51 suites / 995 passed, one
  optional local reference skipped, 15 s timeout. Changed-file lint and
  production build passed with existing toolchain, App and SVG warnings.
  Local documentation links, tables, whitespace and diff checks passed.
