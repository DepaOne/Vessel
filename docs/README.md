# Ware documentation index

Start with [CURRENT_STATE.md](CURRENT_STATE.md) for live status and consult
repository instructions when present for working conventions. Verify Git;
stage reports record their own checkpoints, not necessarily today's checkout.
Read only documents relevant to the active task.

## Direction and active contracts

| Document | Purpose and status |
|---|---|
| [Stage 2 roadmap](../WARE_STAGE_2.md) | Shared product/engineering direction, technical ownership decisions, build order and accumulated milestone notes. Future scope is not blanket authorization. |
| [Solid rendering, Porcelain 01 and Terracotta 01](SOLID_RENDERING.md) | Owner-accepted checkpoint. Ceramic shading, surface controls, session overrides, Ware v5 compatibility and Chrome checks. |
| [3c profile drawing and precision tools](STAGE_3C_PROFILE_DRAWING.md) | Owner-accepted checkpoint. Tools, shortcuts, live construction grid, guide and handle persistence, library decisions and Chrome results. |
| [3b.3 dimensional locks and Volume reliability](STAGE_2C2B3B3_DIMENSIONAL_LOCKS.md) | Owner-accepted checkpoint. Finished dimensions, live profile compensation, per-design locks, Volume recovery and Chrome comparison. |
| [3b.2.1 percentage rim roundness](STAGE_2C2B3B21_RIM_INTERACTION.md) | Accepted checkpoint. Startup controls, Custom angle and rim position, verified scrub limits, Volume compensation and Ware v3 compatibility. |
| [2C.2b.3b.2 numerical controls and current proportions](STAGE_2C2B3B2_NUMERICAL_CONTROLS.md) | Accepted checkpoint. Inspector scrubbing, precise entry, cancellation, #005 adjusted proportions, browser checks and timing comparison. |
| [3b.2 interactive corrections and rim roundness](STAGE_2C2B3B2_RIM_ROUNDNESS.md) | Accepted with 3b.2. Original scrub rates, physical tangent fillets, geometry limits, sizing and Chrome verification. |
| [2C.2b.3b.1 interactive corrections](STAGE_2C2B3B1_INTERACTIVE_CORRECTIONS.md) | First owner review, centre visibility, full-quality live motion, appearance on Apply, locked slider feedback and browser measurements. Supersedes the 3b preview cadence and quality policy. |
| [2C.2b.3b production integration](STAGE_2C2B3B_PRODUCTION_INTEGRATION.md) | Local integrated application, Manifold growth, physical sizing, rim settings, worker display preparation, compatibility, browser evidence and acceptance steps. |
| [2C.2b.3a.8a isolated worker execution](STAGE_2C2B3A8A_WORKER_EXECUTION.md) | Checkpointed transaction host, replaceable worker, verification, failure handling and isolated browser results. |
| [2C.2b.3a.7 physical sizing](STAGE_2C2B3A7_PHYSICAL_SIZING.md) | Checkpointed inverse solver, seven parameter intentions, transient locks, manual resize proposal, limits and regression evidence. |
| [2C.2b.3a.6 physical measurements](STAGE_2C2B3A6_PHYSICAL_MEASUREMENTS.md) | Physical measurements, provenance, failure rules, generated evidence and candidate parity. |
| [2C.2b.3a.5 physical dimensions and sizing](STAGE_2C2B3A5_PHYSICAL_DIMENSIONS_PLAN.md) | Accepted product positions, numerical evidence and future sizing and interaction plan. |
| [2C.2a unified derivation](STAGE_2C2A_UNIFIED_GEOMETRY.md) | Implemented contract, provenance, stage availability, performance and production blockers. |
| [2C.2b.1 ownership/lifecycle](STAGE_2C2B1_GEOMETRY_LIFECYCLE.md) | Approved, implemented and checkpointed ownership, invalidation, capacity/fill and retained-preview decisions. |

2C.2b.2 is implemented and automated checks pass, with manual visual and gesture
acceptance pending. See [the rendering stage report](STAGE_2C2B2_RENDERING_LIFECYCLE.md)
and [live handover](CURRENT_STATE.md). Stage 3b activates the shared pipeline locally.
There is no separate ADR collection: retain decisions in the applicable stage
document rather than creating a competing architecture record.

## Implemented foundations and stage records

| Document | Read when working on |
|---|---|
| [Step 1 document model](WARE_STEP_1.md) | Stable identities, source representations, migration, save protection, dense-profile limits. |
| [Step 2A editing engine](WARE_STEP_2A.md) | Parameter intentions, preserved relationships and known behavioural inconsistencies. |
| [Stage 2B in roadmap](../WARE_STAGE_2.md#6b--stage-2b-implementation-status) | History, transaction boundaries and validation. |
| [2C.1C ordered exterior](STAGE_2C1C_ORDERED_EXTERIOR.md) | Authored traversal, editor/import interpretation, validation and conservative production limitations. |
| [Offset/clearance checkpoint](STAGE_2C1D1B_CLEARANCE_CHECKPOINT.md) | Independent primitives, diagnostics overlay and limitations; not comprehensive offset resolution. |
| [1c material section](STAGE_2C1D1C_MATERIAL_SECTION.md) | Isolated construction, boundary connectivity, closure and manufacturing provisions. |
| [1d cavity classification](STAGE_2C1D1D_CAVITY_CLASSIFICATION.md) | Opening, accessible cavity, physical spill and unsupported cases. |
| [1e geometric capacity](STAGE_2C1D1E_GEOMETRIC_CAPACITY.md) | Axisymmetric integration, approved physical assumptions, unavailable capacity and sublevel limits. |
| [Technical stippling](TECHNICAL_STIPPLING.md) | Proven rendering path, artistic controls and dimension-relative scale. |
| [Step 0 fixtures](../src/testFixtures/step0/README.md), [Step 2A fixtures](../src/testFixtures/step2a/README.md) | Regression fixture provenance and scope. |

## Historical audits, proposals and deferred work

- [Root CURRENT_STATE.md](../CURRENT_STATE.md) is the **17 December 2026 audit**,
  not the live handover. Preserve it as historical evidence.
- [Transformation audit](STAGE_2C1_TRANSFORMATION_AUDIT.md): proposed locking,
  transformation and constraint architecture; not a claim of implementation.
- [External-profile audit](STAGE_2C1B_EXTERNAL_PROFILE_AUDIT.md): historical
  diagnosis/proposals; later ordered-exterior work supersedes parts of it.
- [Interior audit](STAGE_2C1D1_INTERIOR_AUDIT.md): approved amendments, staged
  contract direction and deferred choices. Later 1c/1d/1e reports describe what
  was actually built. Historical 1f integration intent is now pursued through
  the approved 2C.2 increments; do not start a second integration track.
- Offset-engine proposal: existing **untracked proposal**, preserved untouched;
  `docs/STAGE_2C1D1B_OFFSET_ENGINE_PROPOSAL.md` may be absent in a clean clone.
  Its presence does not authorize implementation or inclusion in a commit.
- Deferred: comprehensive topology-aware offsets and additional rim policies
  (interior/material reports); reliable visual fill-plane/connectivity policy
  (capacity/lifecycle reports); multi-object canvas, catalogue, generators and
  manufacture/export (roadmap). Separate geometry-library experiments do not
  change the approved production contract.

Older “not begun”, “next milestone”, test counts and approval boundaries describe
the document's historical checkpoint. Use the live handover plus current user
instructions to determine today's approved scope; do not rewrite old reports
merely to keep these historical statements current.
