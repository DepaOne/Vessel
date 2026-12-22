# Ware — development handover

Updated **22 December 2026**. Start here, verify Git, then consult the
[documentation index](README.md). The root handover is historical.

## Stage 3b.3 checkpoint · owner accepted

The owner accepted [Dimensional locks and Volume reliability](STAGE_2C2B3B3_DIMENSIONAL_LOCKS.md)
after visual and interaction review on 22 December 2026. This checkpoint on
`feature/ordered-profile-geometry` follows the
[Stage 3b.2.1 rim checkpoint](STAGE_2C2B3B21_RIM_INTERACTION.md) at `7b12496`.
The local rollback branch for this checkpoint is `backup/ware-before-3c`.

The next development stage is **Stage 3c — Professional Profile Drawing Tools**.
Work has not started.

- Height and Diameter padlocks store full-precision finished measurements
  per design in Ware v3. Volume lock remains session-only. With proportions
  off, locking one dimension and Volume lets the other dimension compensate
  in the live profile preview. Apply confirms the resize as one edit.
- Earlier strict v3 readers cannot open files with the new lock field.
  Legacy profiles without verified physical extents keep nominal controls.
- A synthetic 192-point vessel exposed an early Volume rejection. Nearby
  edits now verify. The 1000 mL target still crosses a wetted-surface
  boundary on this fixture. The original owner profile was unavailable.
- The checkpoint rerun passed 364 focused tests in 23 suites and 1,411
  tests in 75 full suites with one optional local reference skipped.
  Changed-file lint, production build, diff and link checks passed with
  existing warnings. Pre-review Chrome checks passed 51 workflow steps
  including the 220 mL café cup. See the report for timing.
- The dense bowl remains slow. The existing
  [legacy floor clearance issue](STAGE_2C2B3B21_RIM_INTERACTION.md#legacy-floor-clearance)
  remains open. The independent Geometry Lab is unchanged.

## Preserved work

- The tag `ware-manifold-integration` and local branch
  `backup/ware-3b-before-3b1` retain Stage 3b at `73956b6`.
- Existing work outside this stage remains in the root `README.md` and
  untracked `AGENTS.md`, `WARE_GEOMETRY_RD.md`,
  `docs/STAGE_2C1D1B_OFFSET_ENGINE_PROPOSAL.md` and `docs/Ware-UI-Study-01.html`.
