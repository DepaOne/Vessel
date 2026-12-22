# Ware — development handover

Updated **22 December 2026**. Start here, verify Git, then consult the
[documentation index](README.md). The root handover is historical.

## Stage 3c checkpoint · owner accepted

The owner accepted [Professional Profile Drawing and Precision Tools](STAGE_3C_PROFILE_DRAWING.md)
on 22 December 2026 after visual and interaction review, including the final
drawing and grid refinements. The checkpoint is on
`feature/ordered-profile-geometry`. Its local rollback branch is
`backup/ware-before-3d`.

The next development milestone is **Stage 3d — Multiple Forms and Canvas
Workspace**. Work has not started. Stop at the Stage 3c checkpoint.

- The Profile Editor uses React, SVG and Ware's own curve and selection
  tools. **Fit grid to drawing** captures mirrored width, curve extrema and
  elevation once. Live grid edits keep the view fixed and reuse verified
  geometry. The Volume solver and Geometry Lab are unchanged.
- Ware v4 stores new construction settings, anchor behaviour and displaced
  drawing datums. New designs retain the startup grid. Older grids without
  an elevation rest at zero. Older projects still open. Upgrading invokes
  Save As protection. Earlier readers cannot open v4.
- Checkpoint validation passed 197 focused tests in 14 suites and 1,488
  tests in 82 full suites with one optional reference skipped. Changed-file
  ESLint, production build, diff and local link checks passed. Pre-acceptance
  Chrome checks covered 52 workflow steps, native gestures and sustained
  interaction. The report records existing warnings and timings.

## Outstanding investigations

- The owner reports unexpected Volume rejection resizing `cafe cru 1.json`
  despite a free compensating dimension. Custom, 166 points, H 57.97115 mm,
  Ø 92.00388 mm, wall 5.34141 mm, Normal rim 36.25%, 220 mL locked at 90%
  fill, both dimensions unlocked, proportions off. Reproduce separately.
- The [original 192-point Volume case](STAGE_2C2B3B3_DIMENSIONAL_LOCKS.md#investigating-the-192-point-report)
  still needs the owner's source and edit sequence. The synthetic vessel
  accepts nearby changes but crosses a wetted-surface boundary before
  reaching the old 1,000 mL target. Feasibility on the original is unknown.
- The 4,999-point bowl remains slow. The [legacy floor clearance issue](STAGE_2C2B3B21_RIM_INTERACTION.md#legacy-floor-clearance)
  remains open.

## Preserved work

- `backup/ware-before-3c` retains the [3b.3 checkpoint](STAGE_2C2B3B3_DIMENSIONAL_LOCKS.md) at `43a8b79`.
- The tag `ware-manifold-integration` and branch `backup/ware-3b-before-3b1`
  retain Stage 3b at `73956b6`.
- Existing work outside this stage remains in the root `README.md` and
  untracked `AGENTS.md`, `WARE_GEOMETRY_RD.md`,
  `docs/STAGE_2C1D1B_OFFSET_ENGINE_PROPOSAL.md` and `docs/Ware-UI-Study-01.html`.
