# Ware — development handover

Updated **20 December 2026**. Read this live handover first, verify Git, then
consult the [documentation index](README.md). Root `CURRENT_STATE.md` is the
historical audit. The external Desktop knowledge-base bundle is a dated snapshot.

## Checkpoint and scope

- `feature/ordered-profile-geometry` at `01e42ba`, the accepted
  [3a.5 physical dimensions plan](STAGE_2C2B3A5_PHYSICAL_DIMENSIONS_PLAN.md).
  Pushed only its four documents. HEAD, upstream and the remote feature branch
  matched after the push.
- **[2C.2b.3a.6 authoritative measurements](STAGE_2C2B3A6_PHYSICAL_MEASUREMENTS.md)
  implemented in isolation and uncommitted for review.** Version 1 covers
  current, draft and full or compact candidates. Valid material establishes
  physical dimensions even when capacity fails. Exterior-only cases retain
  explicit exterior measurements. Generated default material requires evidence.
  Historical custom bounds and volumes remain separate estimates.
- Production still uses 1C and the existing parameter path, including the
  98.285 mL result for the [9 mL case](STAGE_2C2B3A2_SOLVER_HARDENING.md).
  App and ProfileWorkspace publish without unified evaluation. The hardened
  solver remains isolated. The persistent scene and session isolation are active.

## Review point

Use `selectPhysicalMeasurements` and its stage availability for future sizing.
The Ø80 flare at h100 t3 measures H100.239236. The lower return at h60 d80
stands at −3 and measures 66 × 86 with terminal z3 and spill z66. Preserve
full precision and stored inputs. Requested Volume is separate from achieved
working mL. See the [accepted direction](../WARE_STAGE_2.md#approved-product-decisions--20-december-2026).

**Stop for review before 3a.7.** Next proposed scope is isolated inverse
sizing and exact candidate verification. Dense derivations still exceed the
ordinary main-thread target. Worker work, production migration, lock controls,
persistence changes and manual browser acceptance remain separate.

## Worktree and verification

- 3a.6 changes cover domain modules, regression fixtures and tests, stage
  report, roadmap, index and this handover. No 3a.6 commit or push. Preserved
  the unrelated root README edit and untracked `AGENTS.md`, `WARE_GEOMETRY_RD.md`
  and `docs/STAGE_2C1D1B_OFFSET_ENGINE_PROPOSAL.md`. Geometry Lab untouched.
- Focused 15 suites / 499 passed. Full 47 suites / 915 passed, one optional
  reference skipped, 15 s timeout. Changed-file lint passed. Production build
  passed with existing warnings. 238 differential checks matched the checkpoint
  outside the new field. Local links, tables and whitespace checked.
