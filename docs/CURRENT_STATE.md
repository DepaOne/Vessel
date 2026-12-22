# Ware — development handover

Updated **22 December 2026**. Start here, verify Git, then consult the
[documentation index](README.md). The root handover is historical.

## Stage 3b.2.1 checkpoint · owner accepted

The owner accepted the [rim refinements](STAGE_2C2B3B21_RIM_INTERACTION.md)
after visual and interaction review on 22 December 2026, including percentage
roundness and its relationship with thickness and termination angle.
This checkpoint on `feature/ordered-profile-geometry` follows Stage 3b.2
at `2365384`, covering
[numerical controls and current proportions](STAGE_2C2B3B2_NUMERICAL_CONTROLS.md)
and [scrubbing and physical rim corrections](STAGE_2C2B3B2_RIM_ROUNDNESS.md).

- The initial generated cup offers Normal, Horizontal and Custom. Roundness
  is 0–100% with a derived physical radius. Thickness changes preserve the
  percentage. The selected angle orients the remaining flat. At 100% the
  flat disappears and the saved angle no longer lowers the rim.
- Scrubbing moves 0.5 percentage points/px or 0.05 with Option/Alt. Verified
  stops can narrow the range at either end, including under Volume lock.
- Ware v3 saves percentage designs. Compatible old radii convert on Open.
  Legacy inclined cuts retain their position until a rim or thickness edit.
  Upgrades save to a separate file.
- **Known migration issue.** If a legacy generated cup already exceeded
  floor clearance, conversion can leave the section unavailable. The
  [stage report](STAGE_2C2B3B21_RIM_INTERACTION.md#legacy-floor-clearance)
  records the reproduction.
- Chrome verified startup, angle sweeps, physical dimensions and capacity,
  stops, modifiers, release, Escape, Undo/Redo, Volume lock and Save As/Open.
- The checkpoint rerun passed 312 focused tests in 19 suites and 1,394 tests
  in 72 full suites with one optional reference skipped. Lint, build, diff and link
  checks passed with existing warnings. Each 3D mode showed 71 distinct
  full-quality sections per 72 scrub inputs. The dense bowl remains slow.
- Further work awaits owner direction. Stage 3b.3 has not started.
  No merge, deployment or Geometry Lab changes.
- The tag `ware-manifold-integration` and local branch
  `backup/ware-3b-before-3b1` retain Stage 3b at `73956b6`.
- Existing work outside this stage remains in the root `README.md` and
  untracked `AGENTS.md`, `WARE_GEOMETRY_RD.md`,
  `docs/STAGE_2C1D1B_OFFSET_ENGINE_PROPOSAL.md` and `docs/Ware-UI-Study-01.html`.
