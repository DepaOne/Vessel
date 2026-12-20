# Ware — development handover

Updated **20 December 2026**. Read this live handover first, verify Git, then
consult the [documentation index](README.md). Root `CURRENT_STATE.md` is the
historical audit. The external Desktop knowledge-base bundle is a dated snapshot.

## Checkpoint and scope

- `feature/ordered-profile-geometry` tracks `origin/feature/ordered-profile-geometry`.
  The 3a.4 documentation checkpoint follows `05330a0`
  ([3a.3 session isolation](STAGE_2C2B3A3_SESSION_ISOLATION.md)).
- **[2C.2b.3a.4 performance audit](STAGE_2C2B3A4_PERFORMANCE_AUDIT.md)
  accepted for documentation checkpointing.** Temporary experiments only.
  No permanent scheduler, worker, physical change or production activation.
- Production still uses 1C and the existing parameter path, including the
  98.285 mL result for the [9 mL case](STAGE_2C2B3A2_SOLVER_HARDENING.md).
  App and ProfileWorkspace publish without unified evaluation. The hardened
  solver remains isolated. The persistent scene is active.

## Approved requirement and review point

**[Overall constructed physical dimensions](STAGE_2C2B3A4_PERFORMANCE_AUDIT.md#1-authoritative-physical-dimensions)
are authoritative when material is valid.** Height runs from the physical
standing plane to the highest material point. Diameter is twice the greatest
material radius. Keep exterior measurements separate and label exterior-only
results. This supersedes earlier guidance for dimensions, drawings and
future sizing. A dedicated plan is required. Preserve saved inputs on reopen.
No implementation, reinterpretation or migration approved.

Review the proposed single worker, exact release handling and dense pending
policy. Skipping slider ticks can change rounding and repair behaviour.
Compatibility, residual feedback, physical-size tolerance, foreground
latency, [manual rendering](STAGE_2C2B2_RENDERING_LIFECYCLE.md#manual-visual-acceptance-still-required)
and [file and gesture checks](STAGE_2C2B3A3_SESSION_ISOLATION.md#outstanding-real-browser-acceptance)
remain open. **Stop before permanent implementation or activation.**

## Worktree and verification

- Only the new audit and this handover belong to 3a.4. Unrelated root
  README edit and untracked `AGENTS.md`, `WARE_GEOMETRY_RD.md` and
  `docs/STAGE_2C1D1B_OFFSET_ENGINE_PROPOSAL.md` remain untouched.
- Node and headless Chrome probes are recorded separately from acceptance.
  Focused 13 suites / 298 passed. Full 45 suites / 817 passed, one optional
  reference skipped, 15 s timeout. Local links, tables and whitespace checked.
  No application build or changed-file lint for the documentation-only change.
