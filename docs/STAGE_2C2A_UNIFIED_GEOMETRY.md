# Stage 2C.2a: Unified geometry derivation

`deriveDesignGeometry(design, options)` in `src/domain/deriveDesignGeometry.js`
is an isolated, synchronous, pure design-level entry point. Production App,
renderers, editor, parameter rules, persistence and history do not call it.
It accepts a Ware design object containing `profile` and `dimensions`; it does
not mutate the design or persist derived geometry. No cache or worker is added.

## Result contract

- `interpretation`: `complete-exterior`, `legacy-custom`, `default`, or `unknown`.
- `exterior`: `status`, physical ordered `profile`, measurements and validation
  diagnostics where available. Standing coordinates are normalized to y=0 after
  physical dimension scaling; `measurements.absolute` refers to that coordinate
  system and `measurements.relative` to the standing plane.
- `material`: `status`, 1c boundary/connectivity, planar `bounds` and reason.
  `minX`, `maxX`, `minY`, `maxY` are physical radial/y coordinates. Bounds may
  extend beyond the exterior envelope. They do not certify a manufacturing mesh.
- `cavity`: classification `status`, boundary, connectivity and reason. `state`
  is retained from the underlying classifier rather than normalized away.
- `opening` and `spill`: classifier `status`, underlying `state`, geometry and
  height in the same physical y coordinate system when resolved.
- `capacity`: integration `status`, `brimMl`, `usableMl`, state and reason.
  `usableMl` stays null for complete exteriors; brim is geometric volume at spill.
- `fill`: optional geometric sublevel volume; its height is an absolute y in the
  derived standing-normalized coordinate system. It does not assert fill
  connectivity or product-facing usable volume.
- `diagnostics`: the material stage retains offset, axis and clearance
  diagnostics; classification retains diagnostics, work stats and surrounding
  space; capacity retains diagnostics and work stats.

Unrun stages have `status: 'not-evaluated'` and `reason:
'upstream-stage-unavailable'`; unrun capacity, opening, spill and fill values are
explicitly null. Completed stages preserve their original status vocabulary,
including `supported`, `resolved`, `unsupported`, `ambiguous`, `incomplete`,
`invalid`, and `invalid-input`. A failed later stage does not replace an earlier
result. Unsupported ordered geometry never becomes the default vessel.

## Dependency graph

For `complete-exterior`: persisted sampled points or ordered editor anchors ->
ordered sampling/normalization -> physical scaling ->
`constructOrderedMaterialSection` (which validates the scaled exterior) ->
`classifyOrderedCavity` -> `calculateOrderedCavityCapacity`. Each constructor is
invoked once per derivation. The adapter does not repeat 1c's exterior topology
validation on the normal path. It validates separately only when a rim/invalid
stage option or the 5,000-point material limit causes the constructor to exit
before it can establish exterior validity. Stage options are forwarded through
`options.material`, `options.classification` and `options.capacity`.

The detailed editor sampler returns one provenance record per sampled edge:
source segment index, stable segment ID where available, anchor IDs and Bézier
parameter interval `[t0,t1]`. Sampled point-only sources map directly to their
source point-edge index. The adapter carries these records onto exterior edges,
1c material boundary edges, raw-offset segments/joins, clearance witnesses and
cavity material-edge references. If an imported/draft editor source has no stable
segment IDs, indices and anchor IDs remain available and the segment ID is null.
This maps sampled straight edges back to the authored curve segment and span; it
does not claim a unique inverse parameter for clearance witnesses at shared
vertices or coincident/equidistant source edges.

For default and legacy custom designs, dispatch uses `createDefaultCupProfile`
or `getCustomProfileInterior` without converting or migrating the source. Their
existing inner profile is integrated with `getRevolvedProfileVolumeMl`. These
branches report `status: 'legacy'`: they retain historical geometry and
capacity semantics, but do not claim new 1c/1d boundary, opening or spill
validation. Fill-height geometry is not newly derived by this adapter.
For default and legacy designs, usable capacity is computed using the existing
fill-percentage semantics when a valid `fillLevel` is provided; otherwise it is
null. This is separate from the complete-exterior pipeline's unresolved usable
capacity.

## Known blockers before production use

- 1c uses a bounded miter and straight normal terminal cap, not a general
  offset-loop resolver. Complete exteriors with nonzero rim radius remain
  explicitly unsupported; a physical rim policy needs approval.
- The classifier supports one simple axis-attached material component and a
  unique escape crest. Ambiguous or unsupported cavities remain unavailable.
- Geometric sublevel volume is not equivalent to usable volume where lower
  liquid-level connectivity, trapped air or filling history are unresolved.
- The 1c point budget is 5,000; denser valid exteriors remain available but
  material is incomplete. Curve polygonization error and sampling-to-source
  provenance need policy before manufacture or direct editor diagnostics.
- Current legacy algorithms use different source, capacity, rim and status
  conventions. Consumers must not equate `legacy` with 1c/1d validation.
- 1c validates its physical input again internally after exterior validation;
  removing that independent safety check requires an upstream API decision.
  No production consumer has been changed in this increment.

## Performance observations

The ordered Bézier sampler uses a flatness tolerance of `max(1e-10 mm,
1e-5 × control-bounds span)`, includes x/y derivative roots, and has a recursion
limit of 24. Editor source is limited to 10,000 anchors and an estimated
120,000 sample-work budget. Material construction separately accepts at most
5,000 sampled exterior points. It does not silently decimate a source to fit.

Single local Node/Babel benchmark, warmed median of seven runs after one warm-up.
All inputs below were authored as editor anchor profiles; line segments are
retained where no handles are present. Sampling and stage durations are replayed
as separate calls, so stage durations are diagnostic and need not sum to the
end-to-end total. Totals include sampling and one complete adapter invocation.
No cache or worker was used.

| Profile | Anchors | Samples | Sampling ms | Normalize ms | Exterior validation ms | Scale ms | Material ms | Cavity ms | Capacity ms | Total ms | Result |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| Simple cylinder | 3 | 3 | 0.002 | 0.001 | 0.004 | 0.001 | 0.035 | 0.012 | 0.010 | 0.095 | All resolved |
| Curved bowl | 3 | 247 | 0.194 | 0.022 | 0.082 | 0.012 | 2.219 | 0.222 | 0.282 | 2.842 | All resolved |
| Recessed foot with curved transition | 6 | 93 | 0.167 | 0.004 | 0.223 | 0.001 | 0.860 | 0.075 | 0.053 | 1.501 | All resolved |
| Returning rim | 7 | 7 | 0.002 | <0.001 | 0.002 | <0.001 | 0.019 | 0.009 | 0.006 | 0.045 | All resolved |
| Smooth multi-segment profile | 10 | 10 | 0.003 | <0.001 | 0.003 | <0.001 | 0.129 | 0.022 | 0.008 | 0.177 | All resolved |

An earlier angular ten-anchor profile sampled to 258 points and was correctly
`unsupported` by the bounded miter constructor; it is not represented as a
successful timing fixture. A separate 4,999-point sampled bowl took 97.12 ms in
the previous sampled-input benchmark; 5,001 points returns exterior-valid /
material-incomplete at the existing material limit. Typical small editable
profiles are far below 5,000 samples in these measurements, but the 10,000-anchor
and 120,000-sample budgets mean dense or highly curved authored profiles can
exceed it. Such a profile remains an exterior and is not simplified silently.
The 50 ms target is an initial goal, not a guarantee; upper-budget interactive
latency and memory need later hardware acceptance.
## Subsequent lifecycle preparation

Stage 2C.2b.1 adds defensive source validation, contract selectors and lazy,
immutable publication ownership around this entry point. Production consumers
still do not evaluate it. See [the lifecycle contract](STAGE_2C2B1_GEOMETRY_LIFECYCLE.md).
