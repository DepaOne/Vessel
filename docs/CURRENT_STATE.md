# Ware — development handover

Updated **29 December 2026**. Start here, verify Git, then consult the
[documentation index](README.md). The root handover is historical.

## Solid rendering, Porcelain 01 and Terracotta 01 · owner accepted

The owner accepted the [Solid replacement and both presets](SOLID_RENDERING.md#terracotta-01)
on 29 December 2026. The local checkpoint on `feature/ordered-profile-geometry`
follows Stage 3c at `427f9ba`. It has not been pushed. Choose
**3D → Appearance → Solid → Terracotta 01** for Custom colour `#873521`.
The ordinary Terracotta swatch remains separate. Startup remains Wireframe.
Recall leaves the camera alone. In **Advanced → Surface** try particle
density 4. Both presets start at 3× strength, size 0.8 and density 0.

Ware v5 saves finish and custom colour. It stores grain strength up to 2×
as a percentage. Higher strengths up to 10×, particle size, density and
wheel marks are per-piece session overrides with design undo. Scene
lighting, tone and blur stay outside design history. Reopening restores
saved values and clears session settings. Earlier readers cannot open
v5 and an upgrade requires Save As.

All 85 suites passed with 1,557 tests and one optional skip. The 260
focused tests, lint, build, diff checks and 53 Chrome workflow steps
passed. [Eight zero-density comparisons](SOLID_RENDERING.md#terracotta-verification)
matched the previous shader byte for byte.

## Stage 3c checkpoint · owner accepted

The owner accepted [Professional Profile Drawing and Precision Tools](STAGE_3C_PROFILE_DRAWING.md)
on 22 December 2026 after visual and interaction review, including the final
drawing and grid refinements. The local rollback branch
`backup/ware-before-3d` remains at `427f9ba`.

The next development milestone is **Stage 3d — Multiple Forms and Canvas
Workspace**. Work has not started. Wait for separate instructions.

- The Profile Editor uses React, SVG and Ware's own curve and selection
  tools. **Fit grid to drawing** captures mirrored width, curve extrema and
  elevation once. Live grid edits keep the view fixed and reuse verified
  geometry. The Volume solver and Geometry Lab are unchanged.
- Ware v4 introduced construction settings, anchor behaviour and displaced
  drawing datums. New designs retain the startup grid. Older grids without
  an elevation rest at zero.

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
  The supplied `docs/Ware-Solid.md` brief also remains unchanged and untracked.
