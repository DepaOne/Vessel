# Stage 2C.2b.1 — Contract, ownership and lifecycle

Preparatory increment, 19 December 2026. Production rendering, parameter solving,
capacity calculations and editor previews still use their existing paths. No
consumer has been individually migrated. There are no ongoing unified geometry
calculations alongside the production pipeline.

The 17 formatting-only changes were independently checked for executable AST
identity (CSS for whitespace equivalence), committed and pushed as `8b5b770`.
The pre-existing untracked offset-engine proposal was not changed.

## Interfaces and ownership

`deriveDesignGeometry(design, options)` remains the sole new derivation entry
point. Its defensive source checks now reject missing, non-array, sparse and
non-finite sampled coordinates before provenance generation, and sparse or
malformed Bezier anchors/handles before sampling. Existing stage diagnostics,
legacy interpretation, source precedence and geometry algorithms are preserved.
Non-finite scaled exteriors are rejected; overflowed legacy capacity stays null
without being exposed as an available measurement.

`createGeometryOwner(context)` owns one immutable published design snapshot and
one lazy geometry cache. Context is `current`, `draft` or `candidate`:

- `publish(design, {sessionId, options})` copies/freezes plain domain data. It never
  derives geometry and never freezes or changes caller-owned source objects.
- `getSnapshot()` returns the current publication with design ID, session ID,
  publication revision and geometry revision.
- `evaluate()` derives on demand, recursively freezes the owned result, and
  shares that same result with all consumers of this geometry revision. It also
  returns measurements, working-volume convention and explicit preview metadata.
- `reset()` releases cached source/results/retention. Revisions remain monotonic.

`useGeometryOwnership(context)` is the small React publication adapter. Its
snapshot is reactive; its stable `evaluate` callback is deliberately unused by
production in this increment. No global store, worker, persistence extension or
history payload is introduced.

App publishes at initial document creation, parameter changes, direct profile
changes, Apply, history restoration and successful load. Save publishes the same
canonical design without invalidating unchanged geometry. An effect publishes
scalar appearance/preferences and authored dimension state; it does not call a
constructor. A successful load starts a fresh session even for the same design
ID. Failed loads/saves and cancellation retain the existing document semantics.

ProfileWorkspace owns a separate draft publication, based on the existing
`previewModel` boundary. ProfileEditor still edits and validates immediately and
publishes on its existing 120 ms cadence (including existing immediate validity
transitions). Publication reuses the existing candidate dimensions without
additional sampling or geometry construction. Cancel/unmount discards draft
ownership; Apply publishes the canonical document through the current owner.
The existing rendered last-valid preview and diagnostic overlay are unchanged.

`createSolverCandidateEvaluator(design, configuration)` snapshots a base design
and returns an independent dimension-patch evaluator. Each call applies its
patch to that base, not to the preceding trial. It cannot publish into current or
draft ownership. The production solver has not been migrated.

## Invalidation and cost

Publication compares domain data structurally, without render-time serialization.
Exact repeat publications reuse the same snapshot. Publication revision changes
for any authored design change; geometry revision changes for:

- Profile kind/interpretation, points, legacy samples, anchors/handles and segment
  provenance (including their stable identities).
- Height, diameter, thickness, rim radius and fill percentage. Fill percentage is
  conservatively included because legacy usable volume depends on it.
- Explicit derivation options, design identity or document session.

Target volume, material appearance and preferences publish new snapshots but
reuse geometry. Viewport/camera/render-mode state is outside the design geometry
inputs. Other designs are neither cloned nor recalculated. There is no
historical revision cache: undo/redo republishes authored snapshots and invalidates
as necessary. Memory holds only the current snapshot/result and, for a draft,
one retained result. Publication copying/comparison is linear in that design's
source size; geometry work retains existing engine bounds.

## Selectors and failure policy

`geometrySelectors.js` depends only on the unified result contract, never the
bounded-miter constructor or its diagnostic internals:

- `selectDrawableGeometry`: supported material first, otherwise a valid current
  exterior. Returns actual drawable bounds for framing. No default substitution.
- `selectGeometryMeasurements`: authored exterior dimensions only, in mm; invalid
  current geometry yields null measurements.
- `selectGeometryAvailability`: per-stage status, reason and availability;
  unavailable/incomplete/unrun stages remain explicit.
- `selectWorkingVolume`: resolved geometric brim in mL and optional percentage
  working-volume convention. Ordered `usableMl` remains null; unavailable brim
  and working volume remain null, never zero.
- `selectVisualFillGeometry`: ordered geometry always yields null. An explicit
  sublevel integration request does not establish a product-facing fill plane.

Only invalid/invalid-input **draft exteriors** may retain an evaluated last-valid
preview. Metadata includes freshness, source revision and current revision.
Retained preview measurements are null; current measurements always come from
current geometry. A valid current exterior replaces an older solid even when
material/cavity/capacity fails. Incomplete analysis is not silently treated as an
invalid transient edit. Design/session changes clear retention. Current and
candidate owners never retain old geometry.

## Verification and remaining activation work

Focused tests cover malformed inputs, immutable publication/results, cache
sharing, every dimensional invalidation, appearance/target cache reuse, options,
provenance, sessions/design switching, undo/redo, context isolation, stale drafts,
current exterior preference, incomplete analysis, capacity/fill semantics and
legacy/default interpretation. App workflow tests assert that the unified
constructor is never invoked, including during editor publication.

Verification completed:

- Focused contract/ownership/workflow tests: 3 suites, 39 tests passed.
- Full regression suite with `--testTimeout=15000`: 37 suites passed; 542 tests
  passed, one existing test skipped.
- Changed-file ESLint: zero errors, six pre-existing App warnings.
- Production build: passed, with existing App/svgProfile lint and CRA/Browserslist
  dependency warnings.
- `git diff --check`: clean.

Existing production rendering, save/reopen,
profile Apply, large-profile and history regressions remain part of that suite.

No further architectural decision is required for this increment. Atomic
activation remains a separate approved implementation step: wire consumers to
one evaluated current/draft result, migrate the solver to independent candidate
evaluation, and remove superseded calculations together. The capacity/fill and
stale-preview policies above become visible only then. Material construction
remains replaceable behind the existing derivation contract; no library,
offset, rim, renderer or persistence change is included here.
