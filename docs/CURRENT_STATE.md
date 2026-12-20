# Ware — development handover

Updated **20 December 2026**. Read this live handover first, verify Git, then
consult the [documentation index](README.md). Root `CURRENT_STATE.md` is the
historical audit. The external Desktop knowledge-base bundle is a dated snapshot.

## Checkpoint and scope

- `feature/ordered-profile-geometry` at `1a2786c`, the accepted
  [3a.4 performance audit](STAGE_2C2B3A4_PERFORMANCE_AUDIT.md). The local
  tracking ref `origin/feature/ordered-profile-geometry` matched at inspection.
- **[2C.2b.3a.5 physical dimensions and sizing](STAGE_2C2B3A5_PHYSICAL_DIMENSIONS_PLAN.md)
  is a proposal for review.** Documentation and temporary experiments only.
  No implementation, worker, controls, persistence change or activation.
- Production still uses 1C and the existing parameter path, including the
  98.285 mL result for the [9 mL case](STAGE_2C2B3A2_SOLVER_HARDENING.md).
  App and ProfileWorkspace publish without unified evaluation. The hardened
  solver remains isolated. The persistent scene and [session isolation](STAGE_2C2B3A3_SESSION_ISOLATION.md)
  are active.

## Decisions and next review

[Approved product decisions](../WARE_STAGE_2.md#approved-product-decisions--20-december-2026)
cover whole-material dimensions, working Volume and Fill, pre-beta compatibility,
performance targets, one replaceable worker and immutable gesture starts.
Preserve stored construction inputs on reopen. Valid material determines
physical size even when capacity is unavailable. Label exterior-only results.

The Ø80 flare needs construction h99.7601929202 for H100 at t3. The lower
return needs h94 d74 for physical 100 × 80. Rounding can lose material or
switch the spill crest. [Review](STAGE_2C2B3A5_PHYSICAL_DIMENSIONS_PLAN.md#9-implementation-and-review)
precision and residuals, lock interactions including manual edits, legacy
validity, conversion and performance gates. Recommend authorizing isolated
measurement and fixtures first. **Stop for review before implementation.**

## Worktree and verification

- 3a.5 changes are the new plan, this handover, the Stage 2 roadmap and the
  documentation index. No commit or push. Unrelated root README edit and
  untracked `AGENTS.md`, `WARE_GEOMETRY_RD.md` and
  `docs/STAGE_2C1D1B_OFFSET_ENGINE_PROPOSAL.md` remain untouched.
- Numerical probes recorded in the plan and removed. Focused 17 suites /
  476 passed. Full 45 suites / 817 passed, one optional reference skipped,
  15 s timeout. Local links, tables and whitespace checked. No JS lint or
  build for documentation only. Browser, camera, file and gesture acceptance
  remain open.
