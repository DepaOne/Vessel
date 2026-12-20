# Ware · 2C.2b.3a.1 · Pre-integration geometry hardening

**20 December 2026 · Isolated geometry only · Implementation checkpoint `f666b10`**

The [accepted audit](STAGE_2C2B3A_INTEGRATION_AUDIT.md#5-counterexamples-and-activation-risk)
is unchanged. The first regression run against `41e28d4` passed all 12 primary
controls and exposed 20 failures in 90 tests. Material construction came first
because it supplies the boundary for classification. The four capacity failures
already had valid classified basins, so their fix could be verified separately.

## Reproductions and results

[Fixtures](../src/testFixtures/ordered/integrationProfiles.js) and
[primary tests](../src/domain/geometryIntegration.test.jsx) cover the six
underside and six inward-rim cases as sampled and editable designs. All 12
still resolve with the audited brims, openings, spill heights, normal caps,
CPU meshes and SVG sections. A descending lip still spills at the shoulder.
[Additional tests](../src/domain/geometryHardening.test.js) compare brim with
the signed sum of edge frusta on the classified polygon, including negative
height increments. Figures below are unified geometric brim in mL.

| Reproduction | Before | After |
|---|---|---|
| Single cubic from foot, controls (24,40) and (24,20), flat / recess / projection | Reversed raw edge 1, no interior | 113.079 / 106.863 / 119.083 |
| Ø64 × 60 cylinder, 3 mm wall, split at y = 1 or 5,000 total samples | Raw contact and overlap, no interior | 150.599 for both, matching π × 29² × 57 / 1000 |
| Same cylinder at 5,001 and 10,000 samples | Exterior only | Same point-budget limit, null brim |
| H59 Ø92 t2 rim 0, horizontalFoot / deepRecess / reversals / curvedRecessEditor | Band 0 incomplete in all four | 295.796 / 306.738 / 283.887 / 341.514 |
| horizontalFoot at 0.999 / 1 / 1.001 scale, fixed t | 294.873 / null / 296.721 | 294.873 / 295.796 / 296.721 |
| Curved recess, 60 nearby dimensions | 26 resolved | 60 resolved, fresh values, then null on forced work exhaustion |

A separate differential replay scaled H and Ø of the 14 [corpus profiles](../src/testFixtures/ordered/profiles.js)
and curved editor together by `1 + 0.0005j` for j = −100…100. Of 3,015 trials,
all 2,478 previous brims stayed available and 336 more resolved. The remaining
201 were the excessive miter on reentrantCorner. Material and cavity boundaries
matched the checkpoint throughout this sweep. Maximum absolute differences
from previously available brims and from signed frusta were both below
2 × 10⁻¹³ mL. These checks concern the sampled polygon.

## First offset corner

A converging miter assumes the adjacent wall line continues to the join. On
the flat cubic, the joined offset goes from (27.582, 3) back to
(29.023, −0.630). On the split cylinder it retraces from y = 3 to 1.
The source edges are valid. The first wall translate has no forward portion
left between its joins.

[Material construction](../src/utils/orderedMaterialSection.js) now tries a
[local intersection](../src/utils/orderedOffsetCorner.js) only when the
first wall edge has nonpositive progress. The forward run must advance
strictly along the first segment's inward normal with no further converging
turn. Signed distance from the translated underside therefore increases
strictly up to the crossing. Intersecting that run with the finite translated
underside gives a unique join inside the existing miter bound. The cubic
cases retain wall edges starting at 9, 11 and 8 respectively. All three clear
the full source by 3 mm within the existing tolerance.

A straight split can turn a retrace into a tiny apparent crossing on a taper.
Raw contacts are eligible only in that prefix, with exact source collinearity
checked by the existing filtered orientation predicate and agreement with
the first miter within the existing translation residual. A true second turn
toward the floor stays unsupported. A positive sub-threshold edge stays
unresolved. See the [boundary tests](../src/utils/orderedMaterialSection.test.js).

Only derived vertices before the intersection are superseded. The exterior,
handles, sample spans and raw offset remain available. Diagnostics record the
join and first retained wall segment. Boundary and cavity provenance follow
the surviving source indices. Axis, rim, progress, clearance, intersection,
proximity, winding and work checks still apply. There is no general trim of
later corners, loop removal, thickness change or legacy retry.

## Adjacent elevations

The levels 1.9999999999999998 and 2 mm are distinct adjacent binary64 values.
The old midpoint rounded to a boundary and stopped integration. The
[capacity sweep](../src/utils/orderedCavityCapacity.js) retains both levels.
It orders active edges by lower then upper radius. Differences are affine,
so consistent order at both ends and strict separation at one end imply
strict order throughout the open band. Order reversal or coincidence at
both ends leaves capacity incomplete. Horizontal edges contribute no height.

For each even/odd interval, width and radius sum vary linearly. Their product
times π is the annular area. Simpson integration remains exact in real
arithmetic for this quadratic. Averaging endpoint widths and sums requires
no interior height. A partial cut interpolates those quantities in the full
band, preserving a thin annulus even when its cut radii round alike.

[Analytical tests](../src/utils/orderedCavityCapacity.test.js) isolate one-
and two-step bands, multiple intervals and partial fills across scales from
1/64 to 64 and elevations through 524,288 mm. The coordinate guard, compensated
sum and roundoff estimate of 32 ε × (bands + intervals) × Σ|term| remain.
The estimate covers arithmetic on the represented polygon. It does not bound
curve sampling error. Underflow, inconsistent crossings, unresolved classification
and exhausted budgets return unavailable measurements. Physical spill still
limits brim. Target working volume is derived separately and usable mL stays null.

## Editing cost and verification

Local arm64 Node 22.16 / Babel, milliseconds. [Audit method](STAGE_2C2B3A_INTEGRATION_AUDIT.md#8-performance-and-regression-budget)
using 15 changes after three warmups and seven 60-candidate batches after two
warmups. Each pair is **audit → hardened**. For the two rows marked * the
baseline is a matched replay of `41e28d4` that stopped before classification.

| Geometry (samples) | Derive | Publish + evaluate | 60 candidates |
|---|---:|---:|---:|
| Segmented waist (6) | 0.13 → 0.08 | 0.18 → 0.17 | 5.55 → 5.30 |
| Smooth waist (196) | 1.57 → 1.74 | 2.56 → 2.74 | 150.85 → 140.08 |
| Curved recess (198) | 1.94 → 1.42 | 2.86 → 2.21 | 149.67 → 133.26 |
| Sharp-foot cubic (130)* | 0.19 → 0.85 | 0.40 → 1.28 | 27.79 → 75.00 |
| Bowl (257) | 1.34 → 1.33 | 2.65 → 2.54 | 164.81 → 152.22 |
| Bowl (1,025) | 8.27 → 8.42 | 13.62 → 13.41 | — |
| Bowl (4,999) | 75.68 → 71.56 | 100.79 → 96.30 | — |
| Cylinder (5,000)* | 11.51 → 41.91 | 25.32 → 67.26 | — |

Ordinary edits remain inexpensive in isolation. Dense profiles and repeated
trial batches still exceed a 16.7 ms frame. No browser, GPU or gesture timing
is implied. The measurements are local medians and include run-to-run variation.

- Focused 9 suites, 276 passed. Full serial Jest with a 15 s timeout per test
  passed 41 suites and 625 tests. One optional local reference was skipped.
- ESLint passed on all 10 changed JS/JSX files. Production build and
  `git diff --check` passed. Existing React act, Babel and Browserslist notices,
  unused variables in App and svgProfile, and App hook warnings remain.

**Hold production activation.** Solver correctness and same-ID document history
remain separate findings. Compatibility, interactive performance and manual
acceptance still require review. No production consumer, solver, history,
dependency, rim policy or persistence change was made.
