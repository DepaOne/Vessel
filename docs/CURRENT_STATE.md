# Ware — development handover

Updated **21 December 2026**. Start here, verify Git, then consult the
[documentation index](README.md). The root handover is historical.

## Stage 3b.1 checkpoint

[Stage 3b.1 interactive corrections](STAGE_2C2B3B1_INTERACTIVE_CORRECTIONS.md)
are complete on `feature/ordered-profile-geometry`. The annotated tag
`ware-manifold-integration` and local branch `backup/ware-3b-before-3b1`
retain the [Stage 3b integration](STAGE_2C2B3B_PRODUCTION_INTEGRATION.md)
at `73956b6`. No merge to main, deployment, file migration or Geometry Lab changes.

- **#001** Ordered Wireframe shows shallow centre-to-foot meridians through
  the standing plane. The physical section and capacity already tracked edits.
- **#002** Live edits draw full-quality samples while newer input coalesces.
  Release verifies the latest edit.
- **#003** Apply keeps the chosen 3D mode. Cancel restores the incoming mode.
- **#004** Volume-locked sliders retain the request through confirmation and
  hold the last verified compensation. Conflicts leave the track in place.
  A successful drag takes one Undo.
- The inspector places Undo/Redo below file controls, Dimensions above Capacity,
  fill controls above the readout and roughness in Appearance.
  [Technical colours](TECHNICAL_STIPPLING.md) add session-only Fill, Match
  stroke and independent Stipple. Defaults remain white fill and black dots.
- **#005 · Changes to Preserve Profile Proportions are deferred.** Enabling
  it still restores the authored aspect. Capturing the adjusted ratio
  remains a proposal for dimension control review.

## Verification and owner review

- **21 December** · Focused tests passed 9 suites / 117 tests. Full CI passed
  65 suites / 1,254 tests with one optional reference skipped. ESLint passed
  on all 24 changed JS/JSX files. The production build passed with existing
  warnings. Chrome verified all three modes, Technical colours and 16 base cases.
- Sustained Chrome editing drew 469 distinct samples for 616 inputs with one
  worker and no compensation resets. The cylinder centre and locked axes
  reached about 59 Hz. The curved handle reached 44.2 Hz. Curved Technical
  Volume and locked height reached 18.8 and 22.5 Hz respectively, with
  216.9 and 84.0 ms p95 feedback. Those solves can span several frames.
  Dense designs may remain pending. See the [measurements](STAGE_2C2B3B1_INTERACTIVE_CORRECTIONS.md#checkpoint-verification).
- **Owner visual acceptance remains outstanding.** Follow the
  [review checklist](STAGE_2C2B3B1_INTERACTIVE_CORRECTIONS.md#owner-review)
  on copies. Run `BROWSER=none HOST=127.0.0.1 PORT=3073 npm start` and open
  `http://127.0.0.1:3073`. Explicit rim settings require Ware v2 and a
  separate destination on upgrade. Keep originals for older builds.
- Preserved outside the checkpoint are the root `README.md` edit and untracked
  `AGENTS.md`, `WARE_GEOMETRY_RD.md`, `docs/STAGE_2C1D1B_OFFSET_ENGINE_PROPOSAL.md`
  and `docs/Ware-UI-Study-01.html`.
