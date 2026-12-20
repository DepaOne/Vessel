# Ware — development handover

Updated: **20 December 2026**. Read this live handover first, verify actual Git,
then consult the [documentation index](README.md). Root `CURRENT_STATE.md` is the
historical audit; the external Desktop knowledge-base bundle is a dated snapshot.

## Checkpoint and branch

- Branch: `feature/ordered-profile-geometry`.
- Stage checkpoint: **Complete Stage 2C.2b.2 unified rendering lifecycle adapters**.
  Use Git to verify the current commit and remote synchronization.
- Parent checkpoint: `5ecec61a5ecd071ba5bfd49923ea55de12400b24` —
  **Establish unified geometry ownership and evaluation lifecycle** (2C.2b.1).
- Origin: `git@github.com:DepaOne/Vessel.git`.
- Earlier: `ac4f0ce` unified derivation; `8b5b770` formatting-only checkpoint.

## Active stage

**2C.2b.2 — rendering adapters and scene lifecycle: implemented, automated
verification passed. Manual WebGL appearance and gesture acceptance pending.**
See [the implementation/acceptance report](STAGE_2C2B2_RENDERING_LIFECYCLE.md).
2C.2b.3 has not begun.

Opt-in Cylinder/SVG adapters consume unified results without physical
reconstruction, follow explicit material connectivity and render open valid
exteriors when material is unavailable. Scene/camera/controls now persist across
mesh replacement; presentation resources are disposed independently.

App and ProfileWorkspace still do not pass unified results. Solver and capacity
display remain on existing paths. **The scene-lifecycle refactor is active on
existing rendering**, so browser visual acceptance remains necessary even though
the unified data path is inactive. Geometry algorithms, dependencies and
persistence are unchanged. Ownership policies remain in the
[2C.2b.1 contract](STAGE_2C2B1_GEOMETRY_LIFECYCLE.md).

## Worktree notes

- Pre-existing documentation retained separately: root README navigation edit;
  untracked `AGENTS.md` and `WARE_GEOMETRY_RD.md` (experimental evidence,
  not a production-approved constructor). Check Git for current worktree status.
- Pre-existing untracked `docs/STAGE_2C1D1B_OFFSET_ENGINE_PROPOSAL.md` remains
  untouched. Exclude it from commits unless explicitly instructed.

## Verification and remaining work

- Focused suite: **5 suites / 66 tests passed**.
- Full suite with 15-second timeout: **39 suites / 561 tests passed, one skipped**.
- Changed-file lint: **zero errors/warnings**. Production build: **passed**, with
  existing App/svgProfile and CRA/Browserslist warnings. Diff whitespace: clean.
- Rendering tests use actual Three.js geometry/camera math but mock GPU,
  OrbitControls and postprocessing resources. No browser visual acceptance was
  performed in this increment; do not claim gesture/appearance verification.
- Manual checklist in the stage report covers orbit/dolly while editing, viewport
  resize, preview invalid/recovery, modes/stippling/roughness, labels/fill and
  repeated editor/resource lifetimes. Unified paths need a harness while inactive.
- No confirmed code blocker remains. Future topology-aware offsets, rim policy,
  physical fill-plane derivation and manufacturing validation remain separate.

## Next agreed task

**Perform manual visual and gesture acceptance for 2C.2b.2.** Do not begin
2C.2b.3, migrate production consumers, or adopt the
separate geometry-library experiment without explicit authorization. Preserve
source geometry, existing documents, user colours and unrelated dirty work.
