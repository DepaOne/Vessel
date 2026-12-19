# Stage 2C.1D.1b — Part 3A and diagnostic checkpoint

Part 1 (`3df65c0`) generates directed open offsets. Part 2 (`74712e3`)
analyses raw intersections. Part 3A adds continuous source-to-candidate
clearance, with shared segment predicates, spatial pruning, explicit tolerance
boundaries and incomplete-workload results. These remain independent of
production geometry. Clearance alone does not establish material validity.

The temporary development-only Profile Editor overlay displays raw offsets,
intersections and clearance violations on the editable SVG. It is disabled by
default, excluded from production JS, uses the current thickness, defers updates
150 ms, hides stale geometry, and imposes smaller interactive workload limits.
It does not change the separate 2D view or live 3D construction.

## Manual findings reported by the user

- Conventional recessed foot rings work in the raw offset diagnostic.
- Tested mixed angular/curved profiles and direction reversals work.
- Tested offset intersections and clearance violations are identified.
- Extreme acute corners can reach `miter-limit-exceeded`; accepted limitation.
- Narrow neck offsets can cross the revolution axis without a clearance warning.
  Axis crossing is a subsequent material-section constraint, not a clearance test.

These observations apply to tested examples, not all possible profiles.
Automated regressions include all nine underside-axis transition elevations,
non-local clearance failures without self-intersections, and a 120,000-point
source/candidate workload. Before checkpoint: full suite 432 passed, one optional
client-data test skipped; production build passed with existing warnings.

## Next approved milestone

Use existing Stage **2C.1D.1c** numbering for isolated material-section
connectivity, explicit base/axis and terminal closures, orientation, intersection
and clearance validation. Comprehensive loop resolution from 1b remains deferred:
unsupported raw topology must fail explicitly, never be silently repaired.
Opening/spill and cavity semantics remain 1d; volume/fill remain 1e; production
renderer/parameter integration remains 1f. No manufacturing/export or shrinkage
implementation belongs to this checkpoint.
