# Ware · 2C.2b.3a.4 · Performance architecture and interaction scheduling

**20 December 2026 · Investigation and temporary experiments only · Architectural review required**

[Physical dimensions](#1-authoritative-physical-dimensions) · [Inputs](#2-checkpoint-and-reproduction) ·
[CPU](#3-synchronous-node-baseline) · [Browser](#4-browser-evidence) ·
[Scheduling](#5-interactions-and-cancellation) · [Architecture](#6-recommended-architecture) ·
[Release gates](#7-implementation-sequence-and-review)

## Decision in brief

**Hold production activation.** Use one persistent, replaceable Web Worker
for expensive edits. Run the complete bounded search there, derive the final
physical result once and prepare the requested display buffers. Keep the
document, history, React, controls, WebGL and final acceptance on the main
thread. Start with the existing Three.js edge builder. Simple synchronous
work remains viable. No worker pool or new dependency is justified.

| Review question | Evidence from this checkout | Recommendation |
|---|---|---|
| Is moving only the solver enough? | Smooth wireframe p95 main work was 65.7 ms synchronous, 54.6 ms with search in a worker, 55.5 ms with the full result returned and 0.6 ms with display buffers returned. | Include mesh and edge preparation in the execution boundary. |
| Can ordinary edits meet the targets? | Stock worker wireframe p95 release to the frame after drawing was 98.5 ms for the smooth waist and 130.7 ms for the 257-point bowl. Timed draft publication alone missed 170 ms. A release tied to the applied move reached 100.0 ms. | Keep the 120 ms cadence and flush the exact latest model on release. Verify the integrated UI under sustained input. |
| What happens on large designs? | A 5,000-point solve and wireframe took about 981 ms even with work off the main thread. A valid 119,924-sample drawing took 143 ms for editor inspection alone in Node. | Keep controls and camera responsive, expose pending analysis and prioritize finals. Defer expensive continuous work. Preserve all source data. |
| Can slider ticks be skipped? | The same final value can produce different rounded dimensions and even a different repair decision. | Decide which changes constitute accepted edits before coalescing. Keep confirmed actions ordered and lossless. |
| What does “height” mean? | The approved requirement changed during the audit. Existing labels and trial dimensions describe the exterior. | Plan physical measurement and inverse sizing separately before activation. Preserve saved inputs exactly. |

Browser figures are synthetic, local and headless. The frame measurement is a
presentation proxy. There is no hardware sign-off or claim that an integrated
release meets these budgets. All timings describe **today's** algorithms and
dimension semantics. The new dimension requirement has no implementation here.

## 1. Authoritative physical dimensions

**Approved product requirement, 20 December 2026. Dedicated plan required.
No implementation in this audit.** This supersedes the user-facing dimension
rule in [2b.1](STAGE_2C2B1_GEOMETRY_LIFECYCLE.md),
[2b.2](STAGE_2C2B2_RENDERING_LIFECYCLE.md) and the
[earlier integration proposal](STAGE_2C2B3A_INTEGRATION_AUDIT.md#7-proposed-ownership-and-failure-contract).
Their descriptions of existing code remain historical evidence.

| Quantity | Required meaning and availability |
|---|---|
| Authored exterior H and Ø | Scaled exterior span and twice its maximum radius. Keep separate for construction, editing and provenance. |
| Overall physical H and Ø | For valid material, use the full vertical extent from the **physical standing plane** to the highest material point and twice the largest radial extent about the axis. Include exterior, interior, joins, rim closures and any other physical material. Authoritative for user dimensions, technical drawings and future dimensional solves even if capacity fails. |
| Terminal endpoint elevation | Keep the authored terminal point and its elevation with an explicit datum. It may lie below the crest. |
| Opening geometry | Preserve the classified aperture and its position when resolved, separately from the terminal and maximum radius. |
| Physical spill height | Preserve the escape elevation and its reference plane. Report height above the physical standing plane when resolved. It need not be the top of the object. |

If only the exterior is valid, keep **explicitly exterior-only** dimensions
and the construction status. Overall size remains unavailable. An invalid,
unverified, pending or retained result cannot supply new physical dimensions.
Never infer material from a drawable alone.

### Why the difference matters

An independent scan of the unchanged ordered material ring gave the following
extrema, matching the supported material bounds. The current
[measurement selector](../src/domain/geometrySelectors.js) reports the
exterior column. T is the terminal (r,y). All elevations in this table are
in the existing exterior frame, in mm. All rows resolved at t3, rim 0,
90% fill. Use `sampleDesign(underside(0))`, `sampleDesign(inward(0,q))` and
these sampled (r,y) controls, setting construction H and Ø as tabulated.

- Flare uses (0,0), (32,0), (40,60).
- Downward outer wall uses (0,0), (20,0), (20,60), (40,60), (40,20).
- Lower return uses (0,0), (20,0), (20,60), (40,60), (40,0), (30,0).

| Source | Exterior H × Ø | T | Material minY…maxY | Overall H × Ø | Opening r / spill y |
|---|---|---|---|---|---|
| Straight | 60 × 64 | 32,60 | 0…60 | 60 × 64 | 29 / 60 |
| Inward +8 | 68 × 64 | 20,68 | 0…68 | 68 × 64 | 20 / 68 |
| Inward 0 | 60 × 64 | 20,60 | 0…60 | 60 × 64 | 20 / 60 |
| Inward −8 | 60 × 64 | 20,52 | 0…60 | 60 × 64 | 32 / 60 |
| Flare | 60 × 80 | 40,60 | 0…60.396491 | 60.396491 × 80 | 37.026316 / 60.396491 |
| Flare, H100 | 100 × 80 | 40,100 | 0…100.239236 | 100.239236 × 80 | 37.009554 / 100.239236 |
| Flare, H100 proportional | 100 × 133.33 | 66.665,100 | 0…100.396481 | 100.396481 × 133.33 | 63.691315 / 100.396481 |
| Downward outer wall | 60 × 80 | 40,20 | 0…63 | 63 × 86 | 17 / 63 |
| Lower return | 60 × 80 | 30,0 | −3…63 | 66 × 86 | 17 / 63 |
| Lower return, H100 | 100 × 80 | 30,0 | −3…103 | 106 × 86 | 17 / 103 |

The lower return stands at y=−3. Today its spill is recorded at 63 relative
to exterior y=0. It is **66 mm above the physical standing plane**, while
the terminal sits 3 mm above it. A datum conversion must move all reported
elevations consistently without translating stored points or changing
capacity. With rim 1 the H100 lower return gives only the exterior.
`inward(0,1e-9)` retains supported material H60.000000001 Ø64 despite null
spill and brim. Step 0 default agrees at H100 Ø80.

The isolated flare solve for **100 mL** took nine evaluations, returned
construction H50.06 Ø66.75 and achieved 99.992693 mL. Its material measured
H50.456511 Ø66.75. A capacity residual certifies no dimensional constraint.
Likewise **100 mm requested overall height must ultimately measure 100 mm
on the constructed object within an approved numerical tolerance**. Simply
assigning 100 to the input missed by 0.239236 mm on the flare and 6 mm on
the lower return. Clipping, modifying the rim to fit, scaling the finished
mesh or silently thinning the wall are unacceptable.

### Scope of the dedicated plan

1. **Derivation and datum.** Define a versioned in-memory measurement contract
   shared by current, draft and candidate paths. Capture physical extrema,
   their source/feature and widest elevation from the complete validated
   material before presentation changes. The existing piecewise-linear ring
   has extrema at vertices. Specify how analytic extrema and any additional
   components will be covered. Preserve both coordinate frames and their
   transform. Exclude roughness, camera bounds, stroke, tessellation and
   fill. Audit generated and historical profiles individually, including
   signed legacy rims. A legacy drawable is insufficient evidence of valid
   physical material.
2. **Sizing.** Separate requested overall size, internal construction inputs
   and measured outcome. Specify which degrees of freedom are available for
   each existing intention, lock and capacity constraint. Evaluate the
   complete construction at candidate inputs. Account for aspect, changes of
   limiting feature, support gaps and coupled H/Ø or volume constraints.
   Do not assume a constant allowance or monotonicity. Define an approved
   dimensional tolerance and storage/rounding policy. Check all applicable
   constraints on the exact final representable design. Report residuals
   and reject unsupported, infeasible or out-of-tolerance requests atomically.
   Preserve t and rim policy. Exterior edits can remain possible without
   claiming an overall size. Existing capacity limits and 0.01 mm rounding
   provide no approved physical-size tolerance.
3. **Caches and delivery.** Include measurement-contract version, interpretation,
   construction options, source identity, actual input dimensions, t and rim
   in physical invalidation. Keep requested quantity, basis, units, locks,
   tolerance and base revision in the solve request. A requested H alone
   cannot key a result. Return both measurement sets, datum, status and
   residuals in the same revision as the geometry. Extend measurement-only
   trials to retain needed extrema before discarding the graph. Rebenchmark
   the additional work, including coupled solves.
4. **Integration and compatibility.** Update selectors, inspector, draft,
   [adapter](../src/rendering/derivedGeometryAdapter.js), SVG, Cylinder,
   dimension lines, origins and [layout](../src/utils/dimensionLayout.js)
   together. Preserve saved points, handles, IDs, dimensions, targets,
   interpretation and migration provenance on reopen, undo and unchanged
   save. Never automatically solve on load. Any reinterpretation of existing
   parameters or migration needs explicit review. Test both kinds of
   overshoot, below-plane material, unresolved capacity, exterior-only
   recovery, defaults, legacy sources and a measured 100 mm round-trip.
   Agree the dedicated plan before implementation or production cutover.

## 2. Checkpoint and reproduction

Verified `feature/ordered-profile-geometry` at
`05330a0e9d7d8f1065b5507ce5d5d6ec2938ec10`, following `9f8d9f7` and
`c5b54e3`. HEAD was 0 ahead / 0 behind the local
`origin/feature/ordered-profile-geometry` reference. No network refresh.
Preserved the root README edit and untracked `AGENTS.md`, `WARE_GEOMETRY_RD.md`
and `docs/STAGE_2C1D1B_OFFSET_ENGINE_PROPOSAL.md`.

The [integration audit](STAGE_2C2B3A_INTEGRATION_AUDIT.md) predates the
[geometry fixes](STAGE_2C2B3A1_GEOMETRY_HARDENING.md),
[isolated solver](STAGE_2C2B3A2_SOLVER_HARDENING.md) and
[session fix](STAGE_2C2B3A3_SESSION_ISOLATION.md). App uses 1C and
`resolveParameterEdit` today. The historical 9 mL false solution is still a
production risk. [Owners](STAGE_2C2B1_GEOMETRY_LIFECYCLE.md) publish lazily.
The [persistent scene](STAGE_2C2B2_RENDERING_LIFECYCLE.md) is active. The
unified constructor and hardened solver were exercised only in isolation.

### Matched inputs

Use [integrationProfiles](../src/testFixtures/ordered/integrationProfiles.js).
All lengths are mm, volumes mL, times ms. Use independent objects with ID
`test`, mirror, right lock and preserve proportions true, opacity 1, metalness
0, material roughness 0.5, flat shading false, 90% fill, rim 0 and unchanged
analysis limits. Use the helpers' other defaults including target 100 except
for Step 0. All custom cases here are complete exteriors.

| Key | Reproduction |
|---|---|
| default | `{kind:'default'}` and [Step 0 dimensions](../src/testFixtures/step0/default.json) |
| segmented / smooth | `sampleDesign(underside(6,true))` / `smoothWaist(6)` |
| sharp | `editableDesign(underside(6))`, segment 1 cubic with drawing-space controls (24,40), (24,20) |
| recess | [curvedRecessEditor](../src/testFixtures/ordered/profiles.js), H59 Ø92 t2, IDs a0…a4 and s0…s3, cubics 0 and 2 |
| returning | `sampleDesign(inward(0,-8))` |
| bN | N samples at `u=i/(N-1)`, i from 0 through N−1, `{x:40*u, y:40*u*u}`, H40 Ø80 t2. Preserve operation order. |
| high | `editableDesign` on (0,0) then (20,60j/999) for j=0…999. Leave the foot straight. For wall span j→j+1 set outgoing and incoming control x to 38 and 2 respectively, drawing y to `60*(1-(j+f)/999)` with f=1/3 and 2/3. H60 Ø64 t3. 1,001 anchors, 999 cubics, 119,882 estimated work units. |

Use a temporary copy of the checkout's tracked sources and the installed
dependencies. For Node, transform project modules only with the installed
Babel CommonJS plugin, no project Babel config. For browser probes use the
same fixtures in a separate entry point. Use `performance.now()`, no CPU
throttling, on an Apple M4 Pro, 14 cores, 48 GiB, arm64, Darwin 24.1,
Node 22.16.0. Report medians and nearest-rank p95. Below 20 observations
p95 is simply the maximum. Sub-millisecond comparisons and small differences
are indicative. Measurements include runtime and collection variation.
Independent stage medians, nested calls and percentiles cannot be summed.

## 3. Synchronous Node baseline

### Physical work

Wrap the actual imports with elapsed timers, also instrumenting the private
`prepareOrderedSource` in an in-memory copy of
[deriveDesignGeometry](../src/domain/deriveDesignGeometry.js). Compare the
scale-1 result by deep equality with the original. Multiply H and Ø together
by `1 + 0.0005*j`, fixed wall. Warm at j=−3…−1, measure j=0…30, or 0…10
at ≥4,999 points. Check capacity status throughout. The default point count
includes the generated profile. Prep includes validation, sampling,
normalization and provenance as applicable. Material includes raw offset,
intersection analysis, construction and clearance. Derive includes the
subsequent classification, integration and diagnostic mappings when reached.
A dash means the call was absent.

| Case | Points | Prep | Sample | Material | Offset | Clearance | Classify | Integrate | Derive | p95 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| default | 6 | — | — | — | — | — | — | — | 0.005 | 0.09 |
| segmented | 6 | 0.001 | — | 0.11 | 0.005 | 0.05 | 0.017 | 0.009 | 0.14 | 0.30 |
| smooth | 196 | 0.15 | 0.11 | 1.46 | 0.11 | 1.22 | 0.13 | 0.12 | 1.98 | 2.37 |
| sharp | 130 | 0.08 | 0.06 | 0.61 | 0.025 | 0.42 | 0.08 | 0.040 | 0.96 | 1.23 |
| recess | 198 | 0.13 | 0.10 | 1.16 | 0.037 | 0.97 | 0.048 | 0.07 | 1.47 | 1.64 |
| returning | 4 | 0.001 | — | 0.008 | 0.001 | 0.003 | 0.003 | 0.003 | 0.018 | 0.07 |
| b257 | 257 | 0.007 | — | 1.54 | 0.05 | 1.23 | 0.08 | 0.09 | 1.99 | 3.79 |
| b1025 | 1025 | 0.023 | — | 8.07 | 0.20 | 6.85 | 0.31 | 0.31 | 8.97 | 14.24 |
| b4999 | 4999 | 0.10 | — | 73.82 | 1.60 | 66.35 | 2.42 | 2.43 | 79.76 | 94.25 |
| b5000 | 5000 | 0.09 | — | 72.40 | 1.51 | 65.96 | 2.44 | 2.44 | 78.67 | 97.78 |
| b5001 | 5001 | 0.08 | — | 0.001 | — | — | — | — | 0.33 | 0.87 |
| b10000 | 10000 | 0.21 | — | 0.001 | — | — | — | — | 0.71 | 1.24 |
| high | 19982 | 14.50 | 10.57 | 0.005 | — | — | — | — | 16.09 | 32.31 |

At b5000 the initial clearance ran **173,217 pair tests** and 200,342 node
visits. Intersection calls across material and cavity took a combined median
6.37 ms. Capacity used 4,999 bands and 9,998 slice visits. Clearance alone
exceeded the 50 ms budget. The cliff after 5,000 reflects lost coverage.
b5001, b10000 and high validated their scaled exteriors in 0.13, 0.29 and
0.57 ms respectively, then returned incomplete material with
`section-point-budget-exceeded`. They have no calculated capacity.

### Candidate and final verification

For each fixed base use `createCapacityEvaluator(d)({}).workingMl * 1.02`
at full precision or a rejection probe of 100 when unavailable. Time a
fresh evaluator and [solveCapacity](../src/domain/capacitySolve.js) in scale
mode, wrapping every evaluator call. Two warmups then 31 solves, nine at
b1025 and the three rejections, five at b4999 and b5000. Setup includes the
defensive snapshot (0.88 ms at b5000). First includes preparation. Later
pools subsequent trials. Peak is the slowest timed trial. Rounded is the
exact 0.01 mm recheck, Verify includes that and both neighbours here.
All are included in Total. Brim refers to the starting design. H × Ø are
the **existing construction inputs** returned by the solver.

| Case | Brim | Target | Trials | First | Later | Peak | Rounded | Verify | Total | p95 | H × Ø | Achieved | Abs error |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| default | 444.5731 | 408.1181 | 8 | 0.005 | 0.004 | 0.15 | 0.004 | 0.013 | 0.048 | 0.23 | 100.64 × 80.51 | 408.15193 | 0.033865 |
| segmented | 124.8979 | 114.6563 | 8 | 0.06 | 0.05 | 0.37 | 0.049 | 0.15 | 0.54 | 1.08 | 60.36 × 64.39 | 114.67364 | 0.017334 |
| smooth | 124.8916 | 114.6505 | 8 | 1.67 | 1.45 | 7.61 | 1.47 | 4.35 | 11.82 | 15.85 | 60.36 × 64.38 | 114.62900 | 0.021501 |
| sharp | 106.8630 | 98.1002 | 9 | 0.74 | 0.65 | 1.55 | 0.62 | 2.02 | 6.22 | 7.47 | 60.36 × 64.39 | 98.11164 | 0.011447 |
| recess | 341.5137 | 313.5096 | 8 | 1.43 | 1.23 | 1.63 | 1.25 | 3.64 | 9.84 | 10.22 | 59.38 × 92.59 | 313.56999 | 0.060416 |
| returning | 146.5562 | 134.5386 | 9 | 0.017 | 0.016 | 0.32 | 0.016 | 0.048 | 0.17 | 0.31 | 60.36 × 64.39 | 134.53662 | 0.001949 |
| b257 | 88.4730 | 81.2183 | 8 | 1.44 | 1.38 | 1.74 | 1.41 | 4.07 | 11.02 | 11.78 | 40.25 × 80.51 | 81.21565 | 0.002601 |
| b1025 | 88.4687 | 81.2142 | 8 | 9.09 | 8.89 | 14.81 | 9.00 | 26.54 | 70.56 | 78.15 | 40.25 × 80.51 | 81.21167 | 0.002573 |
| b4999 | 88.4674 | 81.2131 | 8 | 81.43 | 78.78 | 106.19 | 78.64 | 235.51 | 644.21 | 673.48 | 40.25 × 80.51 | 81.21053 | 0.002566 |
| b5000 | 88.4674 | 81.2131 | 8 | 79.91 | 79.43 | 100.17 | 78.97 | 243.27 | 647.28 | 648.66 | 40.25 × 80.51 | 81.21053 | 0.002566 |
| b5001 | — | 100.0000 | 1 | 0.45 | — | 0.47 | — | — | 1.33 | 1.79 | — | — | — |
| b10000 | — | 100.0000 | 1 | 1.05 | — | 1.53 | — | — | 3.01 | 3.42 | — | — | — |
| high | — | 100.0000 | 1 | 16.06 | — | 16.46 | — | — | 17.37 | 17.66 | — | — | — |

All ten supported cases converged within the solver's computed allowances.
The other three stopped at `unsupported-start` with null dimensions. Whole
reports matched on repetition and input JSON was unchanged. Original and
accepted rounded brims equalled fresh full derivations. The nine supported
ordered cases also agreed within 1e−8 mL with the independent signed cavity
frustum sum before and after sizing. This checks integration on the classified
polygon. Every synchronous solve occupies the calling thread across all its
trials, even where no individual trial exceeds 50 ms.

### Source reuse and diagnostics

Two warmups then 31 paired solves with rotating order, 11 at b1025 and five
at b5000. Same targets. All three variants produced deeply equal solver reports
including failure details.

| Case | Existing evaluator | Skip trial decoration | Reuse prepared evaluator |
| --- | --- | --- | --- |
| smooth | 10.53 | 10.31 | 10.33 |
| recess | 9.33 | 9.14 | 9.16 |
| b257 | 10.73 | 10.47 | 10.58 |
| b1025 | 69.62 | 68.23 | 68.78 |
| b5000 | 594.90 | 569.80 | 593.86 |
| b10000 | 3.31 | 3.28 | 0.53 |
| high | 16.18 | 16.07 | 1.15 |

The existing measurement evaluator already reuses the unscaled preparation
**within** a solve. The “Skip trial decoration” experiment omitted only the
decoration of raw segments, joins, nearest witnesses, material/cavity edges
and diagnostic wrappers. Numerical stages, validation, provenance sampling
and stage reasons remained. The last column reused a prewarmed evaluator
across identical-base solves to estimate the most that avoiding setup could
save. The large gains were on *rejections*. Keep distinct candidate contexts,
full current/draft diagnostics and all numerical checks. Defer further trial
optimization until profiling shows a material benefit.

### Publication, documents and history

Two warmups then nine observations through b257, five for larger inputs.
Doc+3 always uses five. Snapshot times `immutableGeometrySnapshot(design)`.
Compare times exact repeat publication against the owned copy, asserting
snapshot identity. H change and Target include current publish + evaluate.
Alternate which version runs first. Use the prior snapshot's
profile identity, first H+0.01i, then fixed last H and target V+i, starting
i=1 including warmups.

| Input | Snapshot | Compare | H change stock / shared | Target stock / shared | Doc | Doc+3 | History |
|---|---:|---:|---:|---:|---:|---:|---:|
| default | 0.004 | 0.004 | 0.037 / 0.033 | 0.013 / 0.010 | 0.036 | 19.774 | 0.010 |
| segmented | 0.005 | 0.003 | 0.192 / 0.179 | 0.022 / 0.008 | 0.019 | 17.649 | 0.009 |
| smooth | 0.012 | 0.006 | 3.215 / 2.724 | 0.370 / 0.010 | 0.672 | 17.746 | 0.019 |
| sharp | 0.008 | 0.005 | 1.710 / 1.586 | 0.205 / 0.008 | 0.419 | 17.903 | 0.013 |
| recess | 0.006 | 0.002 | 2.884 / 2.458 | 0.367 / 0.010 | 0.625 | 18.691 | 0.015 |
| returning | 0.006 | 0.003 | 0.070 / 0.050 | 0.025 / 0.009 | 0.013 | 17.655 | 0.007 |
| b257 | 0.057 | 0.017 | 3.063 / 2.516 | 0.509 / 0.007 | 0.269 | 17.609 | 0.251 |
| b1025 | 0.192 | 0.195 | 14.837 / 12.400 | 2.158 / 0.014 | 1.168 | 19.115 | 1.438 |
| b4999 | 0.909 | 0.350 | 103.623 / 91.304 | 11.824 / 0.010 | 6.822 | 24.902 | 7.712 |
| b5000 | 0.865 | 0.469 | 103.320 / 92.151 | 12.395 / 0.009 | 6.838 | 25.006 | 7.783 |
| b5001 | 0.867 | 0.313 | 4.563 / 1.647 | 2.831 / 0.043 | 5.719 | 23.700 | 6.119 |
| b10000 | 1.791 | 0.656 | 10.149 / 4.342 | 5.749 / 0.100 | 14.172 | 33.282 | 16.148 |
| high | 1.195 | 0.421 | 27.669 / 21.978 | 5.117 / 0.161 | 55.484 | 74.866 | 4.642 |

- [geometryOwnership](../src/domain/geometryOwnership.js) copies the design
  on a changed publication, freezes a new physical graph, then visits it
  again while freezing the wrapper. The prototype shared only the exact
  previous owner-created recursively frozen profile within one design/session.
  It copied the rest and seeded the wrapper's visited set with the owned
  snapshot, frozen geometry and known drawable aliases. Never trust a
  caller's shallow freeze. Initial and final evaluations of each series
  matched deeply on all fixtures. Repeat reads had identical evaluations and
  every target-only change kept the same physical object. Open paths still
  scan bounds. Current document cloning breaks this identity optimization.
- Doc times [updateDocument](../src/utils/wareDocument.js) on a Step 0
  workspace with the selected fixture, state prepared beforehand by
  `documentToState`, H+0.01i. Doc+3 adds three unchanged b10000 designs
  and placements. The previous document is JSON-cloned. Conversion validates
  all designs, serializes and compares sources, then validates again.
  [App](../src/App.js) can do another pass via `currentDesignSnapshot` →
  `getProject` and publishes scalar changes in an effect. Inactive designs
  added about 18 ms even to a small edit.
- History times [pushDesignEdit](../src/domain/designHistory.js) into
  empty history, including begin, equality and commit for a changed H.
  One b10000 design had 471,316 compact JSON bytes. Two copies × 100 entries
  represent about 94 MB of serialized data before any sharing. Actual heap
  usage was not measured. Keep design history independent of caches.

### Rendering preparation

Use [prepareDerivedGeometry](../src/rendering/derivedGeometryAdapter.js)
on the original result, then [Cylinder](../src/components/Cylinder.js)'s
Vector2 mapping, ordered lathe with explicit boundary when present, or
default LatheGeometry. Use `max(12,min(64,floor(160000/pathLength)))`
sectors, translate by the frame centre and compute the bounding box.
Use the preceding repetition counts except one warmup and three samples
for technical edges on a reusable lathe. Dispose times are CPU notifications
without renderer listeners. Base MiB counts only index and attributes.

| Input | Adapter | Lathe | Dispose | Edges 18° | Traversal × sectors | Positions | Base MiB |
|---|---:|---:|---:|---:|---:|---:|---:|
| default | 0.005 | 0.31 | 0.0010 | 0.99 | 6 × 64 | 390 | 0.02 |
| segmented | 0.004 | 0.33 | 0.0002 | 2.14 | 13 × 64 | 845 | 0.03 |
| smooth | 0.092 | 4.01 | 0.0021 | 81.42 | 393 × 64 | 25545 | 1.07 |
| sharp | 0.058 | 2.63 | 0.0019 | 62.02 | 251 × 64 | 16315 | 0.68 |
| recess | 0.045 | 4.38 | 0.0036 | 85.44 | 397 × 64 | 25805 | 1.08 |
| returning | 0.002 | 0.05 | 0.0002 | 0.91 | 9 × 64 | 585 | 0.02 |
| b257 | 0.070 | 5.22 | 0.0014 | 118.63 | 515 × 64 | 33475 | 1.40 |
| b1025 | 0.115 | 20.11 | 0.0012 | 645.22 | 2051 × 64 | 133315 | 7.07 |
| b4999 | 0.638 | 31.29 | 0.0014 | 780.25 | 9999 × 16 | 169983 | 8.85 |
| b5000 | 0.650 | 24.99 | 0.0017 | 689.24 | 10001 × 15 | 160016 | 8.32 |
| b5001 | 0.156 | 24.34 | 0.0016 | 749.43 | 5001 × 31 | 160032 | 8.43 |
| b10000 | 0.414 | 37.08 | 0.0019 | 755.92 | 10000 × 16 | 170000 | 8.85 |
| high | 0.752 | 59.49 | 0.0017 | 1265.59 | 19982 × 12 | 259766 | 13.42 |

The ordered adapter validates the traversal, then the lathe walks it again.
There are redundant point conversions. Their cost is small beside
`THREE.EdgesGeometry` at 18° (technical) or 1° (wireframe). Surface skips
edges. The 160,000 figure is a soft target owing to seam duplication and
the 12-sector minimum. These timings exclude display noise, GPU upload,
materials, passes, React and browser layout.

**Optional display-only experiment.** Intern Three r169's existing
`Math.round(component * 1e4)` triplet once per vertex. Use integer IDs for
directed pairs with a safe-integer check, an insertion-ordered map retaining
matched slots and a triangle index for each unmatched edge. Use
`Triangle.getNormal` with Float64 storage and the same dot test and output
order. Keep this rounding strictly in display edge extraction. After one
warmup, alternate stock and temporary indexed-lathe extraction for three
pairs at 18°, no noise, including CPU disposal.

| Input | Stock | Compact |
|---|---:|---:|
| smooth | 87.33 | 11.04 |
| sharp | 51.25 | 6.73 |
| b257 | 125.26 | 16.96 |
| b1025 | 655.78 | 138.75 |
| b5000 | 723.75 | 168.34 |
| high | 1300.15 | 311.61 |

Float32 line positions matched **byte for byte in 30 comparisons** across
13 fixtures at both thresholds plus smooth and b257 with Cylinder's 0.12
noise at both thresholds. This has extra map and normal storage, uncertain
peak memory and a dependency on Three internals. Defer replacement. Require
more seam, winding, degeneracy, coincidence, scale and rounding-boundary
tests plus repeated parity checks on Three upgrades if reconsidered.

### Sampling limits

Build a stress spiral with `editableDesign` starting at (0,0). Append
(45+rx,40+ry) for i=0…N, r=40−0.025i and (x,y) cycling through
(0,−1), (1,0), (0,1), (−1,0). Leave the first edge straight. In drawing
coordinates give each spiral anchor A incoming A+kr(y,x), outgoing A−kr(y,x)
where used, k=4(√2−1)/3. Set the remaining segments cubic, Ø169.95, H79.95,
t3. Seven fixed-size observations after two warmups.

- N=692 has 694 anchors, estimated work 83,042 and **119,924 valid samples**.
  `inspectExteriorEditor` alone took 143.38 ms in the instrumented probe
  and 125.43 ms in a separate unchanged replay. Derivation took 131.43 ms
  including 73.43 preparation (59.21 sampling) and 54.30 scaled validation.
  New publication cost 1.01 and evaluation 214.84. Material was incomplete
  and the 100 mL solve rejected the start in 142.72. An open lathe would
  have 1,559,012 positions at 12 sectors. No such mesh was allocated.
- N=693 estimates only 83,162, but trips the separate actual 120,000-sample
  guard. Instrumentation exposed the caught `profile_limit`. Unchanged
  derivation returned `invalid-input / source-sampling-unavailable` with no
  drawable in 66.22 ms. A 100 mL solve rejected the start in 64.87.
  Neither anchor count nor estimated work guarantees a safe synchronous
  time. Never publish a truncated curve.

## 4. Browser evidence

### Harness and measurement limits

- Used headless Chrome 159.0.8154.112 on the same machine, ANGLE Metal
  Apple M4 Pro, fresh temporary profiles, loopback HTTP, 1440 × 913 CSS
  pixels, DPR 1. Served a temporary `git archive HEAD src package.json`
  copy with the installed packages. No client data. Separate entry points
  exercised App and the isolated experiments. Only the latter invoked
  unified geometry. Timings use production-mode bundles.
- The installed react-scripts 5.0.1 webpack 5.95.0 configuration compiled
  `new Worker(new URL('./physical.worker.js', import.meta.url))` with
  separate chunks. Used the configuration factory programmatically with
  lint disabled for temporary probes and production source maps off.
  Development and production static bundles ran. Also ran webpack-dev-server
  4.15.2 with hot mode and the default development refresh plugin. The
  combined worker solved smooth at 100 mL, returned 100.0115790568932 mL
  and matched the main-thread buffers in both modes. First ready was 33.0
  ms in that dev check and 17.1 ms in production. These were single
  starts. Test actual deployment paths, CSP, chunk caching, Jest module
  isolation and dev reload cleanup before adoption.
- Observe `longtask` entries with PerformanceObserver. Timestamp input,
  publication, worker send/receipt, installation in `setPresentation` and
  return from the first renderer/composer call with that presentation.
  **Draw** is elapsed time to that return. **Frame** extends to the next
  animation callback. For SVG use the first and second callbacks after the
  DOM commit. These are scheduling proxies for visible output. They exclude
  hardware input delay and cannot certify GPU completion, compositor display
  or perceptual quality. Chrome reported headless CVDisplayLink errors.
  Frame intervals cannot establish real-screen 60 Hz acceptance.
- Each sample waited for the previous presentation. This isolates changed
  inputs from queue delay. Section 5 measures contention separately. The
  different scopes and viewport sizes below preclude an App speedup claim.

### Active App baseline

Mounted the actual App with scene timing hooks and verbose logging silenced.
Opened synthetic single-design Ware v1 documents through the fallback file
input with a browser File. Set the height range through the native value
setter, dispatching pointerdown, bubbling input and pointerup together.
Use H+1…H+33, drop the first three. Dispatch covers the synchronous event
sequence. The real inspector, existing editing path, document, history and
full-size 3D canvas ran. The unified derive counter stayed zero.

| App input and view | Dispatch p95 | Draw p95 | Frame p95 | Frame max | Long tasks | Worst task |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| default wireframe | 3.6 | 20.3 | 34.5 | 116.8 | 0 | — |
| smooth wireframe | 64.6 | 67.2 | 82.7 | 82.8 | 23 | 69 |
| smooth surface | 6.4 | 22.5 | 33.8 | 33.9 | 0 | — |
| b257 surface | 3.3 | 22.7 | 34.0 | 34.0 | 0 | — |

### Matched isolated release experiment

Use a 640 × 480 viewport, no noise, dimensions or line. At a synthetic
range release, use a fixed fixture base and vary the working target from
section 3 by +0…+31 mL in 1 mL increments. Discard the first two, giving
30 changed inputs per row. An initial 0.11 mL step exposed consecutive
requests with unchanged rounded geometry. For default, targets 411.418069
and 411.528069 both produced H100.90 Ø80.72. A legitimate cache hit must
settle without waiting for a new mesh. Use a separate test for that case.

Run the real hardened scale search. On success validate a single-design
document with `validateDocument`, push one design edit, check the final
brim against the solver, and render via React `flushSync`. Check the history
count after the series. These are independent benchmark edits with a fixed
base, outside App's live parameter adapter and document installation.
The isolated Cylinder copy accepted either the normal result or ready
buffers, using the same scene, controls, materials, passes and disposal.
SVG used the existing component. No trial entered the mesh or history code.

| Path | Work on worker | Work on main after reply |
|---|---|---|
| Sync | None | Search, publish and evaluate final with current owner, normal render |
| Search | Whole search and verification | Publish and evaluate final, normal render |
| Graph | Search then final derive | Adopt cloned full result through owner, freeze and render normally |
| Stock | Search, final derive, validated traversal, lathe and stock edges when used | Reconstruct display wrappers over transferred arrays and install |
| Compact | Same with experimental indexed edges | Same as Stock |

Main measures synchronous send plus reply handling through React commit
and presentation setup, excluding worker wait. Sync includes the search.
Main excludes subsequent renderer frames, browser work outside those
intervals and any unobserved message decoding. Long tasks count main-thread
entries over the measured series, including any unrelated runtime work.
Reply measures elapsed time from release until worker response. All time
columns are ms.

| Fixture and view | Path | Main p95 | Main max | Long tasks | Reply p95 | Draw p95 | Frame p95 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| default wireframe | Sync | 2.6 | 3.1 | 0 | — | 18.3 | 31.2 |
| segmented wireframe | Sync | 5.5 | 5.8 | 0 | — | 17.0 | 31.4 |
| returning wireframe | Sync | 4.0 | 4.1 | 0 | — | 16.9 | 31.3 |
| smooth surface | Sync | 18.6 | 19.2 | 0 | — | 26.7 | 31.9 |
| smooth wireframe | Sync | 65.7 | 72.5 | 30 | — | 67.3 | 67.6 |
| smooth wireframe | Search | 54.6 | 55.9 | 4 | 10.7 | 66.3 | 66.6 |
| smooth wireframe | Graph | 55.5 | 59.8 | 8 | 12.7 | 68.3 | 68.6 |
| smooth wireframe | Stock | 0.6 | 0.7 | 0 | 74.0 | 83.4 | 98.5 |
| b257 wireframe | Stock | 1.1 | 1.2 | 0 | 99.8 | 115.9 | 130.7 |
| b257 technical | Stock | 0.8 | 1.0 | 0 | 95.8 | 109.9 | 115.2 |
| smooth technical | Stock | 0.9 | 0.9 | 0 | 76.6 | 92.5 | 98.1 |
| smooth technical | Sync | 65.6 | 71.9 | 30 | — | 78.8 | 79.4 |
| b257 surface | Sync | 15.2 | 15.9 | 0 | — | 23.7 | 31.4 |
| smooth svg | Graph | 1.5 | 1.8 | 0 | 13.9 | 15.3 | 31.5 |

**The wireframe bottleneck survives a search-only worker.** Even the Graph
path exceeded 50 ms p95. Stock kept the sampled ordinary solves within
250 ms through the frame proxy and eliminated observed long tasks in those
rows. It can take longer end to end than synchronous work. Tiny cases were
already fast on the main thread. A synchronous path should be narrow and
measured. One successful 257-point surface run says little about wireframe,
a solve near a barrier, or input while orbiting.

Before each buffer series, compare worker output at the base target with a
local stock calculation. Compare solve report, adapter metadata, stage
availability and capacity, exact Float64 traversal and every typed position,
normal, UV, index and edge element including order. All checks passed. In
separate Compact runs, p95 frame times were 48.2 ms sharp, 64.8 recess,
64.2 smooth and 65.0 b257 in wireframe, and 64.2 smooth and 64.8 b257 in
technical mode. No visual equivalence claim follows from buffer equality.

### Profile preview

Mounted [ProfileEditor](../src/components/ProfileEditor.jsx) with its real
inspection, local drag state, live 120 ms interval and validity transitions.
A temporary callback sent the published smooth model for worker derivation
and wireframe preparation. Kept H60 Ø64, with the extremal anchors unchanged.
Use the 640 × 480 preview in a fixed split, preload the UI font, and project
drawing positions through the SVG screen transform. For j=0…32 alternate
the first handle (32,40+(j mod 5)) then first axis anchor (0,52+(j mod 5)).
After mousedown wait `7 + (37*j mod 115)` ms, issue one mousemove at rounded
screen coordinates and mouseup in the same turn. Measure from that move.
Discard three warmups. The three runs had identical brim sequences and
supported material throughout. No observed long tasks.

| Publication and worker edges | To publish p95 | Job p95 | Draw p95 | Frame p95 | Frame max | Over 170 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Flush, stock | 0.8 | 72.2 | 85.3 | 100.0 | 100.9 | 0 |
| Timer, stock | 116.7 | 80.5 | 197.8 | 212.8 | 216.6 | 12 |
| Flush, compact | 1.5 | 30.8 | 48.0 | 62.2 | 63.4 | 0 |

The unmodified cadence can spend nearly the entire budget waiting to publish.
In an early flush attempt, mouseup cleared drag before the pending React
coordinate update landed. The release effect saw the old model and the
real change still waited for the timer (112.7 ms p95 to publish). The
successful experiment recorded a move sequence synchronously, applied that
sequence with the coordinate update, and flushed only when the model carried
the matching sequence and drag had ended. Deduplicate timer and release by
model revision. Preserve the 120 ms cadence while held. This tests isolated
releases. Continuous drags, pauses without release and invalid transitions
still need separate latency acceptance. Screen coordinates and layout matter
for repeatability. Earlier unmatched layout runs also produced exterior-only
states, excluded from this supported-material comparison.

### Dense designs and transport

Two warmups then three measured releases per row. Same target increments
as above for supported cases. For b5001, b10000 and high the harness
changed H directly by 0.05 mm steps (+0.05…+0.25), held Ø fixed, and
rendered the valid open exterior. These are presentation probes outside
the lock and sizing adapter. MB is the last transferred display payload in
decimal MB. Medians except the indicated maximum.

| Fixture and view | Edges | Main | Worker search | Derive | Lathe | Edge build | Frame | Frame max | MB |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| b1025 wireframe | Stock | 1.2 | 52.6 | 6.1 | 22.9 | 337.4 | 447.4 | 447.5 | 10.31 |
| b5000 wireframe | Stock | 3.5 | 427.1 | 52.7 | 17.6 | 448.9 | 980.5 | 980.9 | 12.41 |
| b1025 wireframe | Compact | 1.7 | 54.7 | 6.4 | 16.4 | 85.0 | 180.9 | 214.1 | 10.31 |
| b4999 surface | — | 3.7 | 458.5 | 57.0 | 26.9 | — | 580.1 | 580.9 | 9.44 |
| b5000 wireframe | Compact | 3.2 | 462.7 | 56.3 | 28.1 | 118.3 | 697.5 | 714.1 | 12.41 |
| b5001 wireframe | Compact | 3.5 | — | 0.5 | 14.4 | 112.1 | 147.9 | 164.0 | 12.48 |
| b10000 wireframe | Compact | 5.9 | — | 1.5 | 22.5 | 111.0 | 165.1 | 197.5 | 13.20 |
| high wireframe | Compact | 11.2 | — | 13.1 | 23.3 | 172.7 | 230.0 | 280.2 | 15.54 |

No long tasks were observed in these release windows. Workers still spend
hundreds of ms in contiguous computation. Stock b5000 spends comparable
time in search and edge extraction. Even removing edge extraction entirely
would leave the dense solve outside the ordinary target. Use pending and
explicit analysis status. Do not switch mode or simplify the profile
silently.

In a separate warm worker, send the base and ask for a small acknowledgement
(Source echo). Request the already computed graph again without derivation
(Full echo). Measure fresh raw derivation and, separately, a compact reply
containing adapter metadata, stage results, capacity and transferable
Float64 x,y pairs. Transfer overhead is wall time less worker elapsed time
including packing, so it covers queues and messaging together. Search RTT
is the complete scalar solve or failure with a resident base, fresh evaluator
and the exact section 3 target. Use one warm cycle then seven transport
cycles, three at b4999 and b5000, then as many solves. Compare serialized
full results and reports against local calls on all 13 inputs and match
the compact fields and coordinates. Zero denotes timer resolution.

| Input | Source echo | Full echo | Graph kB | XY kB | Transfer overhead | Derive | Search RTT |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| smooth | 0.0 | 1.0 | 528.2 | 6.3 | 0.1 | 1.3 | 9.3 |
| b257 | 0.1 | 1.3 | 579.7 | 8.2 | 0.1 | 1.1 | 8.4 |
| b1025 | 0.3 | 4.9 | 2334.3 | 32.8 | 0.1 | 6.1 | 46.9 |
| b4999 | 1.8 | 25.4 | 11640.5 | 160.0 | 0.1 | 57.1 | 465.0 |
| b5000 | 2.7 | 28.2 | 11643.4 | 160.0 | 0.2 | 57.0 | 1240.5 |
| b5001 | 1.0 | 2.4 | 584.4 | 80.0 | 0.1 | 0.4 | 1.5 |
| b10000 | 1.8 | 4.8 | 1298.7 | 160.0 | 0.1 | 0.7 | 3.1 |
| high | 1.1 | 12.3 | 4118.0 | 319.7 | 0.1 | 13.1 | 13.3 |

Graph kB is compact JSON length for these ASCII cases, a scale indicator
only. Structured clone preserves graph aliases and may use different storage.
XY counts only transferred coordinate bytes. A resident empty echo was
typically 0–0.1 ms. The initial b5000 search batch was unusually slow
(1,240.5 ms median, 1,428.2 maximum). Two separate five-run batches with
one warmup each, resending the base, gave 463.3 and 465.5 ms medians. The
cause is unisolated. Keep the outlier in capacity planning. For the spiral,
two warmups and five runs of derive plus compact reply gave 121.3 ms
median at N=692 (1,918,784 coordinate bytes) and 44.6 ms at N=693 with
explicit sampling failure. Neither run included the huge mesh or editor DOM.

### Camera and cleanup

On the b257 Stock wireframe, 121 intervals during OrbitControls auto-rotation
had median 16.6 and p95 17.5 ms. With a smooth wireframe and five serial
b5000 worker searches at 81…85 mL, 121 intervals measured 16.5 and 17.6 ms.
Camera position changed, no intervals exceeded 20 ms and there were **zero
new current derivations or presentation replacements** in both windows.
The separate worker load was deliberate. The p95 values exceed 16.7 ms.

Across 20 mount → wireframe → surface → technical → unmount cycles on
one smooth graph there was one canvas mounted and none left after each
unmount. Renderer geometry/texture counts in those modes were 1/0, 1/0
and 3/9 on the first and last cycles, maxima 3/9. No additional main
physical derives. This check used the viewport, not the complete editor.
Listener, observer, RAF, process heap and driver resource lifetimes still
need measurement in the integrated release.

## 5. Interactions and cancellation

### Which events can be dropped?

[Step 2B](../WARE_STAGE_2.md#6b--stage-2b-implementation-status) groups
a range gesture into one history entry. App currently changes the design
on each accepted tick. Those two facts matter independently.

Use `sampleDesign(underside(0))`, unlocked proportions, H60 t3 rim0
fill90. Set Ø as shown and initialize the target from a direct H60 edit.
Compare the same absolute inputs through `editDesign` and
[editUnifiedDesign](../src/domain/unifiedParameterEditing.js).
Both paths gave the following answers.

| Ø and initial target mL | Inputs within one gesture | Accept each in sequence | Accept only the release from the same initial design |
|---|---|---|---|
| 64, 135.538674 | target 136 → 137 | H60.19 Ø64.21 | H60.20 Ø64.21 |
| 16, 4.029093 | wall 8 → 4 | H60 Ø16 target 2.533380 | H65.97 Ø17.59 target 4.029093 |

The first sequence rounds twice. In the second, t8 loses support and t4
directly repairs the exterior. Going straight from t3 to t4 preserves the
old target by resizing. The last preview that happened to finish is therefore
an unsafe base. It makes results depend on processor speed.

**Decision required.** Recommend treating range motion as provisional
absolute values against a frozen gesture-start design, followed by one
authoritative edit from that base. On final rejection, show the reason and
leave the start design unchanged. This changes observable tick semantics.
Until approved, preserve sequential acceptance. Coalesce presentation only
and apply back-pressure before admitting more changes. Exact sequential
replay and bounded final latency cannot both be promised for arbitrary
dense input streams. Separately accepted t8 then t4 must still repair.
Never merge distinct confirmed edits.

### Obsolete work in a real worker

Use a warmed persistent worker. Start a b4999 search at the section 3
target and wait for its start acknowledgement. Overwrite a host-side
waiting slot ten times, 4 ms apart, increasing the next target by 0.1 mL
each time. Release immediately after the tenth. The final is either b4999
in the same transaction or smooth in a new session with the same design
ID. Compare draining the old synchronous call and discarding its result
with terminating the obsolete worker and starting a replacement. Five
runs per row. Final solve reports matched the corresponding local solves.
These are release-to-**search reply** times, before installation or drawing.

| Final | Policy | Wait | Final search | Release to reply | Worst reply |
| --- | ---: | ---: | ---: | ---: | ---: |
| smooth | Drain | 402.2 | 12.7 | 416.0 | 477.4 |
| smooth | Restart | 11.5 | 28.1 | 39.6 | 97.2 |
| b4999 | Drain | 435.9 | 483.9 | 921.2 | 1069.2 |
| b4999 | Restart | 10.4 | 519.9 | 529.8 | 559.1 |

Ten warm worker starts had median 9.1 ms, maximum 11.5. During the restart
test one start took 42.5 ms. Restart lost warm execution speed but bounded
dependency on the obsolete computation. An injected worker exception was
caught. A new worker solved the unchanged smooth request successfully.
This does not establish a hard wall-clock bound or transparent recovery
of application state.

A posted cancellation message cannot interrupt a synchronous solve, single
clearance pass or edge builder. The receiver cannot process it until control
returns. A timer on the main thread can retire the worker. A cooperative
solver would still wait for the current trial (up to 106.19 ms in the Node
series), and would need separate yield points in rendering. Avoid changing
the numerical loops for this first implementation.

### Proposed scheduling rules

1. Keep **one running request, one replaceable preview and one protected
   final** at the host. Only post when the worker is available. Issuing a
   final clears the intermediate slot. Accept at most one following confirmed
   action while the final is busy. Hold its intention, bind its base after the
   preceding action settles, and show busy before accepting further actions.
   A later preview cannot displace a final. If the next action is already
   pending, commit the preceding result in order without presenting it as
   the answer to the new input.
2. Use one scheduler for synchronous and asynchronous delivery.
   Update the input ref and invalidate obsolete preview authority synchronously
   on every event, before a frame or timer. Keep the protected commit ticket
   separate from the latest visible input. For ordinary provisional motion replace
   the waiting value, dispatch at most once per animation frame and only
   after the previous job settles. For heavy or unknown work defer expensive
   provisional solves until release. Never delay a final for a cadence timer.
3. On a protected final behind **obsolete** running work, retire known
   expensive jobs immediately. For a likely short job allow at most a
   proposed one-frame grace (about 16 ms) before terminating it. Test this
   threshold. Advance worker generation before termination. Start once,
   resupply the exact immutable base and issue the protected request under
   fresh authority. Do not restart on every tick or terminate an earlier
   accepted command to expedite a later one. This bounds intentional queue
   wait to one obsolete job or the grace interval plus scheduling and
   startup. It cannot bound a final's own work or suspended browser timers.
4. Gate delivery with a ticket carrying worker generation, document session,
   design ID, restoration/lifetime epoch, publication revision, geometry
   revision, transaction, context, local input/model sequence, request ID
   and preview/final phase. Check the live ticket and base again immediately
   before install. A mesh also needs its matching presentation revision.
   A stale success, failure or cleanup callback has **no** authority over
   results, errors, loading indicators, retained data, history or newer
   resources. Consume a matching ticket once. Never key by design ID or
   matching scalar values alone. If the exact final geometry is already
   current, acknowledge the final against that identity without waiting for
   another mesh. Still verify the intention, residuals and history boundary.

| Event | Required handling |
|---|---|
| Range pointer / navigation keys | Capture one before snapshot on first down. Repeats share the transaction. Use the latest recorded change on pointer up/cancel or last relevant keyup. Deduplicate lost capture, blur and repeated ends. A click without a change is a no-op. A change without a start is atomic. A successful changed gesture commits exactly once after verification. |
| Number or one-shot control | Preserve [SliderWithInput](../src/components/SliderWithInput.js)'s finite, clamped, two-decimal live changes as separate atomic actions. Enter blurs and empty blur restores. No extra commit. Preserve native text undo. Label pending text and reconcile rejected text on settlement without wiping newer typing. |
| Point or handle motion | Keep local path, handles, constraints and local history responsive. Inspect ordinary sources immediately. On high work show cheap errors or “checking” immediately, run exact validation asynchronously, and never enable acceptance on a guess. Keep the 120 ms interval and immediate validity transitions. Flush the last applied move. A later local edit or local undo/redo invalidates work before the next tick. |
| Apply / Cancel | Apply captures the latest model even before a tick. Wait for its exact move, source validation, canonical IDs, document checks and coherent proposed result. Commit once or leave the draft editable with the reason. Cancel, including during pending Apply, ends that transaction and releases its timers, owner and retained preview. Re-entry receives a new identity. |
| Global undo / redo | Finish an active changed range and serialize behind a protected final. Invalidate outstanding previews before restoration. Restore the exact snapshot with a fresh epoch, never solve its target. Preserve redo clearing on new edits and 100 entries per design. |
| Replacement / import / save | Keep [3a.3](STAGE_2C2B3A3_SESSION_ISOLATION.md) semantics. Accepted open immediately invalidates the old session including pending edits, even for identical IDs. Failed or cancelled opens do not adopt. Guard delayed import by reader, session and revision. Serialize reset, import, draft entry and competing edits. Show busy before admitting Save during an unresolved commit, then save the snapshot at the accepted click. Preserve Save As protections. |
| Recovery | Keep an editable exterior and stored target when a later stage fails. Allow the existing direct size and wall/rim repair rules. Re-evaluate the new source and replace an old solid with a current open exterior immediately. A rejected target solve cannot become an automatic repair. |

### Adversarial delivery checks

A temporary deterministic Node host used the actual unified edit adapter,
owners and design history with flat and smooth synthetic designs. Compute
synchronously, store a cloned ticket with each answer, advance input or
session authority, then deliver by permutation or simulated clock. The host
compared all fields, rechecked the live owner and consumed a matching ticket
before side effects. Prepared fixtures stood in for the draft Apply source.

- **15 scenario groups passed.** All 24 orders of stale 101 mL success,
  stale 0 mL failure, matching 102 mL final and duplicate final gave exactly
  one install and one entry. Mutating any one of the 11 ticket fields
  blocked publication. Pending measurements stayed unavailable.
- At 1 ms intervals request H61…121, release H122 at t61 with an obsolete
  400 ms job running. Both drain and preemption sent only first and final,
  installed H122 once and rejected late duplicates. This models the proposed
  provisional range rule. The browser experiment above measures real delays.
- Checked held keys, separate numeric entries, a protected second range,
  number or undo, undo/redo with late replies, cancelled Apply and immediate
  draft re-entry, Apply before a tick, same-ID replacement, retained invalid
  draft → open exterior → recovery, failed target and direct repair,
  worker restart, no-op and history limit. A failed open was modeled as no
  adoption. This verifies the delivery rule under the tested schedules.
  React integration, actual file races and trusted input remain to be tested.

## 6. Recommended architecture

### Execution and ownership

Use one application-owned dedicated worker, created lazily and kept warm
while needed. A single active design and one visible editing context give
little useful parallelism. Search trials depend on previous measurements.
A pool duplicates graph and mesh memory and still needs prioritization.
The restart experiment gives a simpler response to a long obsolete job.
A pool was not benchmarked. Reconsider a small bound only when independent,
simultaneously demanded designs or array jobs demonstrate contention.
Keep dispatch explicit by design, operation, measurement contract and
geometry type. A future non-axisymmetric constructor must supply its own
extent and display contract. Do not build that infrastructure now.

| Owner | Work and lifetime |
|---|---|
| Main interaction and document | Capture intentions, local editing and cheap validation, track tickets and session, maintain a validated immutable active design, handle history and atomic install. Keep inspector, SVG, scene, camera, GPU uploads, materials, controls and disposal here. Apply one revision-matched result outside React render. |
| Physical computation | Keep [deriveDesignGeometry](../src/domain/deriveDesignGeometry.js) as the common boundary. Run exact source preparation, validation, full search when needed, final derivation and read-only projections in one execution context. Keep one full current result and one draft with at most one eligible last drawable. No global cache or history of derived graphs. |
| Candidate | One independent [measurement evaluator](../src/domain/geometryOwnership.js) per solve, one frozen base and options, each patch relative to that base. Retain only scalar search state, reusable unscaled preparation and the active trial. No trial meshes, publication, history, document writes or retained previews. |
| Presentation preparation | On demand, project the same final result for both views. Preserve validated traversal, closure, radial sectors, winding, pole filtering, translation, display noise order and edge thresholds. Build CPU mesh arrays away from input handling. The main thread attaches transferred arrays to the persistent scene and disposes the previous presentation. |

**Routing.** Start with a synchronous fast path only for measured small,
bounded work such as the ordinary generated default and exact cache hits.
Use the worker for custom searches, unknown or expensive sources and costly
presentation. Sending all uncertain jobs there is simpler than predicting
work from source length. A small Bézier source may expand drastically.
If the synchronous path cannot stay bounded, use the same worker for it.
Do not introduce separate algorithm or renderer-specific physical fallbacks.

**Data flow.** Send plain source by structured clone once per changed source
revision, then the exact dimensions, options and intent. Rehydrate on cache
miss or restart. Include authored order, IDs, handle coordinates, segment
adjacencies, interpretation, legacy precedence and conflict data. The worker
owns its copy. Cloning does not preserve freeze guarantees. Never detach
authoring, history or cached geometry buffers. Use small scalar replies
for measurements and solve diagnostics. Use freshly allocated transferable
Float64 traversal for large outlines and the renderer's native attributes
for meshes. Float32 display arrays never enter physical decisions.

Maintain a single immutable logical evaluation for each revision. A small
result may cross whole. Keep large graphs with their compute owner and
return checked projections carrying all required stages, reasons, units,
both measurement bases, datum, opening/spill, provenance references,
closure and bounds. Fetch detailed diagnostics only against that revision.
The timed compact packet exercised a subset of this interface. It cannot
replace the full consumer contract without parity tests. Validate schema,
lengths, active IDs, finite coordinates, connectivity and measurement
consistency before adoption. Handle typed arrays by exclusive ownership.
Drop references to stale packets before any GPU allocation. Limit live
display storage to the installed presentation and a bounded replacement.
Preflight counts and byte costs before allocating huge meshes. If drawing
cannot complete, keep the exact source and valid physical results accessible,
report the display limitation and offer retry. No automatic decimation.

### Cache and validation boundaries

- Current and draft have independent demand. Retain the existing
  [publication rules](STAGE_2C2B1_GEOMETRY_LIFECYCLE.md) and section 1's
  measurement version. Invalidate on session/design, source/provenance,
  construction H/Ø, wall, rim, fill or geometry options. Compare source
  at ingestion or change. Share only owner-created immutable subtrees.
  Use actual physical inputs for cache identity, with request authority
  checked separately. A target-only publication can reuse geometry. A
  successful solve that changes dimensions cannot.
- Require one current or draft derivation per demanded changed geometry
  revision. Share the result across inspector, editor footer, both views
  and overlays. Distinguish candidate checks in the counters. Adopt the
  verified final derivation without recomputing on the main thread. Skip
  hidden committed work during a draft. Keep [useGeometryOwnership](../src/hooks/useGeometryOwnership.js)
  from reading a newer mutable owner during render. Expose one immutable
  snapshot/result pair or an explicit pending state.
- Reuse exact inspection, ordered samples, bounds and provenance for an
  unchanged source. Keep authoring validation and scaled physical validation
  distinct. [ProfileWorkspace](../src/components/ProfileWorkspace.jsx)
  currently samples after editor inspection. [designProfile](../src/domain/designProfile.js)
  also resolves sources for sizing. Reconcile stable directed anchor pairs
  once at Apply, preserve unchanged or undone legacy drafts and resolve
  dual-source conflict explicitly. Validate every changed source. Do not
  substitute prepared points for canonical editable authorship.
- Replace whole-document work on active ticks with checked active changes
  and unchanged references for inactive designs. Keep dimension, preference
  and material invariants, and rerun scale-dependent `profilesAgree` when
  relevant (potentially quadratic). Move expensive checks off the main
  thread. Validate fully at ingest and save. Keep exactly the existing
  authored before/after history semantics. No derived data or worker IDs
  in saved designs, undo or redo.
- Cache a validated traversal once per physical result. Maintain separate
  display dependencies for mode, detail, roughness and materials. Camera,
  zoom, resize, mode, colours and unchanged save require zero new physical
  derivations. Mode changes can request different edges. Preserve the
  [scene lifetime](../src/rendering/vesselScene.js). If termination evicts
  a physical graph, keep the installed exact projections available for
  camera and mode operations. Rebuild worker state only on actual demand,
  accounting for recovery separately.
- Release draft data on exit and the whole session on replacement. Remove
  listeners and timeouts, invalidate generations, terminate on application
  teardown and make StrictMode remount safe. Retry a still-authoritative
  final once after worker error, message decoding failure or failed start.
  Verify protocol version on startup. For repeated failure, report the
  pending intention as failed and preserve the last committed design and
  source. Allow explicit retry. Never run an unbounded synchronous fallback
  or substitute another geometry implementation.

### Solver and presentation

Route the seven intentions through the existing isolated adapter only at
coordinated activation. Use its proposed preflight reuse, direct repair
distinction, default minima and historical arithmetic. Keep the supported
bracket, barrier handling, 120 iteration / 128 evaluation bounds, exact
rounded re-evaluation and measured neighbour tolerance. Keep geometry work
limits on every trial. Check status, actual final measurements, request,
residual and accepted dimensions against the final derivation before
commit. An earlier classifier flag has no authority over capacity. A valid
legacy zero remains a number. A missing value is never a search ordinate.
The approved physical-size requirement needs the independent checks in
section 1 before relying on these inputs as user-facing dimensions.

| State | What the user can rely on |
|---|---|
| Pending | Acknowledge the latest value immediately and distinguish it from committed values. Mark calculation or presentation in progress. No stale measurements, fill or dimension overlays. Keep navigation responsive. |
| Current | Only the matched evaluation can supply numbers or geometry. Use physical dimensions when material is valid. Separate stored target, geometric brim, achieved working volume and residual. Preserve legacy semantics and suppress ordered visual fill. |
| Retained | Only an invalid or invalid-input draft exterior may reuse its own last drawable. Label last valid, suppress every measurement, overlay and line. Keep source and current revision distinct. No retention across sessions. |
| Unsupported or incomplete | Show the first limiting stage and reason. Draw a validated current open exterior when material fails, or keep valid material when cavity or integration fails. Withhold unavailable stages. An unverified exterior cannot claim validity. |
| Failed | Reject that action, report its reason and residual when available, preserve the committed design and history. Keep a failed Apply editable. Reconcile controls with the accepted design unless newer input is pending. A presentation error cannot rewrite a physical result. |

For any absent drawable pass explicit unavailability. Today `undefined`
selects old constructors. Retain exactly one historical fill projection on
demand for fresh default/legacy geometry. Keep appearance and scene changes
out of the physical contract.

## 7. Implementation sequence and review

### Required before activation

1. **Review first.** Commission a dedicated physical-dimensions plan.
   The physical authority decision is settled. Agree on tolerance,
   representability, coupled constraints and treatment of stored parameters
   before changing code. Decide the range gesture semantics in section 5,
   rejected-release feedback, dense pending behaviour, hardware and latency
   acceptance. Keep the remaining [compatibility cases](STAGE_2C2B3A_INTEGRATION_AUDIT.md#existing-project-and-view-compatibility)
   open, including exact-axis eligibility, signed legacy display, source
   conflict and nonzero ordered rims.
2. **First bounded engineering increment after approval.** Pin all fixtures
   and both slider counterexamples. Add a deterministic host test around
   existing owners, the seven intentions, fake completion order and time.
   Define one checked worker request/reply and a replaceable executor with
   the current physical engine. Compare synchronous and asynchronous outputs
   and measure transport, startup and preemption in isolation. Keep App's
   dormant-owner sentinel. Review before expanding.
3. **Prepare integration in isolation.** Implement the separately approved
   dimension plan and verify its physical results. Establish immutable
   sharing, focused document validation, draft inspection reuse, coherent
   acceptance and the measured stock display-buffer path. Verify exact
   modes, line handling, measured bounds and retained/unavailable cases.
   Do not add an independent solver, alternate offset or second physical
   cache per consumer.
4. **Only on separate authorization**, migrate current and draft consumers,
   parameter handling, import/reset, both views and inspector together.
   Retire superseded live calculations and shadow paths. Run the full
   [release and rollback checks](STAGE_2C2B3A_INTEGRATION_AUDIT.md#9-implementation-plan-for-2c2b3b)
   with the revised physical dimension expectations. Require manual visual,
   native gesture, real file and sustained performance acceptance.

### Instrumentation and regression gates

- Correlate timestamps for input, local validity, publication, queue,
  worker start/finish, trial count and reason, verification, packet bytes,
  main acceptance, first draw and subsequent frame. Count derived results
  by context, source preparation, cache hits, superseded work, restarts,
  residuals, mesh creation/disposal and history commits. Keep instrumentation
  bounded, local and free of private source geometry.
- Compare matched foreground sessions on agreed hardware, at least 30
  changes per ordinary case and mode. Target p95 **under 50 ms** main work,
  no blocking slices above 50 ms, **120 ms** held draft cadence with
  **≤170 ms** p95 settled preview, and **≤250 ms** p95 ordinary solves after
  release. Measure worker queue and stale-job delay as well as end-to-end
  visibility. Verify 60 Hz camera behaviour against 16.7 ms where supported.
  Require zero camera-only physical derives and zero trial meshes or
  history commits. Repeat during continuous input, release, held keys,
  background/resume and unavailable recovery.
- For dense and upper cases track latency separately, show pending, keep
  every anchor and handle, measure actual heap peaks, outstanding transferred
  bytes, renderer resources and input responsiveness. Include editor DOM
  cost at 10,000 anchors, high-work curves and pathological intersections.
  After ≥20 real editor/mode cycles check settled heap, listeners, RAF,
  observers, canvases, workers and GPU resources. Dense and upper-budget
  acceptance remains open.
- Rerun the 114 Step 2A cases, geometry corpus, signed-volume checks, 9 mL
  regression, budget failures, neighbour support loss, dimension witnesses,
  session tests and every delivery permutation. Include stale worker errors,
  timer versus release, multiple rapid confirmations, Save As, undo, same-ID
  reopen, conflict, native text undo, handle IDs, protected migration,
  StrictMode and failed loading. Verify unchanged files and source-only
  history. Future code changes require focused and full CI, explicit lint,
  production build, worker deployment and manual acceptance.

**Later, only if warranted.** Compact display edges, specialized trial
diagnostic projection, cross-request preparation caches, finer material-only
updates, cooperative yielding and any worker pool need measured justification
and separate review. A permanent protocol for future arrays, a new geometry
library, simplification and renderer migration are outside this proposal.

**Rollback.** On disagreement between views and measurements, lost source,
changed reopen behaviour, stale install, failed residual, broken history,
unbounded resources or missed release gates, withhold or withdraw the
coordinated release. Invalidate tasks and dispose its worker and presentation
resources. Restore the verified pre-activation build as a unit, currently
based on `05330a0`. Check copies for source, IDs, dimensions, target, history
and protected reopen/save behaviour. No file rewrite or per-design mixing of
geometry versions.

### Audit verification

Temporary Node and Chrome experiments were separate from Jest. The focused
run covered geometry integration and hardening, derivation, ownership,
search, solves, unified editing, history, document sessions, dormant App
ownership, preview stability, rendering adapter and scene lifecycle.
**13 suites / 298 tests passed.** Full
`CI=true npm test -- --watchAll=false --runInBand --testTimeout=15000`
passed **45 suites / 817 tests with one optional reference skipped**.
Existing React test-act deprecation, CRA Babel dependency and outdated
Browserslist notices appeared. These tests describe the current checkout.
They do not exercise a production worker or the new dimension requirement.

Only this audit and the [live handover](CURRENT_STATE.md) are deliverables.
Checked local links, table shape, Git state and whitespace including this
untracked report. No production JS/JSX or dependency changes, application
build or changed-file lint. Temporary harness bundles were built separately
and removed with their scripts, profiles and results. No commit or push.
**Stop for architectural review.**
