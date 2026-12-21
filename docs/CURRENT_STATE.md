# Ware — development handover

Updated **21 December 2026**. Start here, verify Git, then consult the
[documentation index](README.md). The root handover is historical.

## Stage 3b.2 checkpoint · owner accepted

The owner accepted Stage 3b.2 after visual and interaction review on
21 December 2026.
This checkpoint on `feature/ordered-profile-geometry` includes
[numerical controls and current proportions](STAGE_2C2B3B2_NUMERICAL_CONTROLS.md)
and [scrubbing and physical rim corrections](STAGE_2C2B3B2_RIM_ROUNDNESS.md).
Its parent is [Stage 3b.1](STAGE_2C2B3B1_INTERACTIVE_CORRECTIONS.md) at `9cb677c`.

- Normal and Shift scrubs use the former coarse rate. Option/Alt uses
  the former normal rate. Arrow steps and direct precision are unchanged.
- Ordered rims now use tangent fillets on the verified Manifold boundary.
  Sharp geometry remains unchanged at zero. Infeasible edits preserve the
  last accepted design. Invalid saved radii require an explicit repair.
- **#005** captures the exact current construction proportions. The
  preference and construction sizes already persist. Locked historical
  profiles retain full precision on proportional resizes.
- The checkpoint rerun passed 55 focused tests in 4 suites. Full CI passed
  1,325 tests in 68 suites with one optional local reference skipped.
  ESLint passed on all 46 changed JS/JSX paths. The production build,
  diff and link checks passed with the existing toolchain and SVG warnings.
- Chrome verified 659 worker comparisons, Save As/Open, Undo, Redo,
  compensation, 16 base cases and all modes. Native Section reached
  60 Hz. Rim scrubs drew 71 distinct sections per 72 moves in each 3D
  mode at full quality. Technical varied from 49.6 to 59.1 Hz. The
  separate 4,999-point bowl remains slow at 1.67 Hz.
- **Minor interaction refinements remain open.** The owner recorded them
  separately for later review. Further work awaits owner direction.
  No merge, deployment, migration or Geometry Lab changes.
- The tag `ware-manifold-integration` and local branch
  `backup/ware-3b-before-3b1` retain Stage 3b at `73956b6`.
  Explicit rim settings require Ware v2 and a separate destination on upgrade.
- Existing work outside this stage remains in the root `README.md` and
  untracked `AGENTS.md`, `WARE_GEOMETRY_RD.md`,
  `docs/STAGE_2C1D1B_OFFSET_ENGINE_PROPOSAL.md` and `docs/Ware-UI-Study-01.html`.
