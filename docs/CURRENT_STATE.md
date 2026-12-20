# Ware — development handover

Updated **20 December 2026**. Read this live handover first, verify Git, then
consult the [documentation index](README.md). Root `CURRENT_STATE.md` and
the external knowledge-base bundle are historical snapshots.

## Checkpoint and scope

- `feature/ordered-profile-geometry` at `9974d56`. Pushed only the 18
  approved [3a.7 sizing](STAGE_2C2B3A7_PHYSICAL_SIZING.md) files. HEAD,
  upstream and the GitHub feature branch matched after the push.
- **[3a.8a isolated worker execution](STAGE_2C2B3A8A_WORKER_EXECUTION.md)
  implemented, unstaged and uncommitted for review.** The main host owns
  sessions, ordered confirmations and history. One persistent, replaceable
  worker and the synchronous executor share the physical engine. Verified
  Apply can transfer cache ownership. Fill reuses unchanged geometry.
- Production remains on 1C and historical parameter handling, including
  the [9 mL regression](STAGE_2C2B3A2_SOLVER_HARDENING.md). The dormant
  unified path and existing session and rendering protections remain intact.

## Evidence and next review

- Isolated Chrome passed 659 parity cases including 543/588 sizing successes.
  Ordinary verified solve p95 reached 9.9 ms, measured main work 0.2 ms
  and changed draft preview 143 ms including cadence. A 4,999-point solve
  reached 347.2 ms. Replacement reduced median release latency behind
  obsolete dense work from 408 to 30.2 ms. Zero worker targets remained
  after disposal and 20 further cycles.
- Focused 16 suites / 254 tests passed. Full 57 suites / 1,069 passed, one
  optional local reference skipped, 15 s timeout. Changed-file lint, production
  build with existing warnings, documentation and diff checks passed.
- **Stop before 3a.8b.** Review isolated display preparation and performance
  integration next. Full browser interaction, GPU lifetimes and coordinated
  activation remain open. No UI, document format, construction algorithm,
  dependency or Geometry Lab changes.

## Worktree

3a.8a includes six domain files, `src/execution/`, `scripts/workerExecution/`,
the stage report, roadmap, index and this handover. Preserved the root
README edit and untracked `AGENTS.md`, `WARE_GEOMETRY_RD.md` and
`docs/STAGE_2C1D1B_OFFSET_ENGINE_PROPOSAL.md`.
