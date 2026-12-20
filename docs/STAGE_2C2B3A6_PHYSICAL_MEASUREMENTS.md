# Ware · Stage 2C.2b.3a.6 · Authoritative physical measurements

**20 December 2026 · Implemented in isolation · Ready for review**

[Contract](#measurement-contract) · [Evidence](#numerical-verification) ·
[Availability](#availability-and-generated-profiles) · [Cost](#ownership-and-cost) ·
[Checks](#verification-and-handover)

The [3a.5 product positions](STAGE_2C2B3A5_PHYSICAL_DIMENSIONS_PLAN.md)
were accepted. This implements [step 1](STAGE_2C2B3A5_PHYSICAL_DIMENSIONS_PLAN.md#9-implementation-and-review).
The unified path now measures the entire validated material and retains
the authored exterior independently. **An h100 d80 lower return measures
106 × 86 mm.** Reopening the saved design leaves h100 d80 intact.

The four reviewed 3a.5 documents were committed as
`01e42ba75b9c059de52357f36e253fd335bd72e0` on
`feature/ordered-profile-geometry`. After the push the live remote branch,
local upstream and HEAD matched, 0 ahead / 0 behind. This implementation
remains uncommitted. The root README edit, untracked instructions, geometry
R&D and offset-engine proposal are separate and unchanged. No Geometry Lab
work was used.

## Measurement contract

Use the [unified derivation](../src/domain/deriveDesignGeometry.js) and the
[new selector](../src/domain/geometrySelectors.js). Owners expose the same
record directly. This example uses a synthetic fixture.

```js
const design = measurementDesign('lowerReturn')
const geometry = deriveDesignGeometry(design)
const m = selectPhysicalMeasurements(geometry)
if (m.material.available) {
  const { height, diameter, standingY } = m.material  // 66, 86, −3 mm
}
const volume = selectWorkingVolume(geometry, design.dimensions.fillLevel, design.dimensions.volume)
```

[physicalMeasurements.js](../src/domain/physicalMeasurements.js) projects
every exit from construction, including failures, into a deeply frozen
plain record. `measurementVersion` and `derivationVersion` are 1, independent
of Ware's file version. Lengths are mm and volumes mL. No formatting,
quantization, meshes or visual approximations enter the record.

| Field | Meaning |
|---|---|
| `interpretation`, `construction`, `options` | Source interpretation, finite h,d,t,rim inputs and explicit scalar stage overrides. Invalid inputs cannot supply validated sizes. The owner snapshot supplies session, design ID, source, exact options, revision and geometry revision. |
| `source` | Source basis and representation, native bounds, minimum y after orientation, span, radial extent and transform coefficients when available. |
| `exterior` | Bounds and dimensions of the validated ordered exterior after scaling. Its standing Y is the exterior minimum. |
| `material` | Bounds of all verified material, physical standing Y, overall height, overall diameter and supporting features. |
| `first`, `terminal` | Initial and last exterior point in authored order, including radius, construction y, physical z if available, and a full-result witness. |
| `opening` | Classified aperture at spill, radius, y and z. Full results include axis and crest points, radial segment and terminal closure edge references. |
| `spill` | Classifier criterion, crest, construction y and physical z. Full results include every crest material vertex index. |
| `capacity` | Verified geometric brim at spill, Fill, working mL and independent working availability. An optional fill-height integral remains a separate query. |
| `generated`, `diagnostics` | Generated observations and historical values where applicable, verification status and reasons. Diagnostics retain underlying stage statuses. The parent geometry retains detailed analyses. |

Each measured group has `available` and, on failure, the limiting `stage`
and `reason`. Missing measurements are null. The selector returns null
for an absent contract. A failed current result retains its own diagnostic
record. Never take current measurements from the old geometry nested in
a retained drawable.

### Coordinate frames and physical authority

- Ordered sampled sources use radius and y up. For the editor, capture
  drawing bounds before normalization and preserve the explicit axis and
  y-down convention. `sourceToConstruction(m, point)` subtracts the stored
  origins and applies the two signed scales. `constructionToSource` reverses
  the transform. These describe the coordinate frame of the sampled source.
  Handles and IDs stay in the document. A historical wall uses its existing
  width-relative transform and selected points, including legacy samples
  where present. This cannot reconstruct a historical editor from samples.
- In the construction frame, let `b = minY` and `u = maxY` over the
  complete material. Physical standing is `y = b`. **H = u − b** and
  **D = 2 × maxX** about the fixed axis. `toPhysicalElevation(m,y)` returns
  `z = y − b`. `toConstructionElevation(m,z)` returns `z + b`. Radius is
  unchanged. Missing transforms and nonfinite arguments give null.
- The [1d classifier](../src/utils/orderedCavityClassification.js) still
  computes its historical `heightAboveStanding` relative to the exterior.
  The new projection uses the raw spill y and material b exactly once.
  All material extrema, endpoint and classified locations share the same
  datum. Neither the cavity polygon nor its integral is translated.
- For working Volume, `m.capacity.workingMl = brimMl × (fillLevel / 100)`
  on a successful final capacity stage and valid percentage. A missing
  percentage preserves brim. `workingVolume.requestedWorkingMl` comes from
  the current publication or trial patch. `achievedWorkingMl` uses verified
  brim. The compatibility field `targetWorkingMl` remains the computed
  ordinate used by the existing solver. It must never be read as a request.
  A historical estimate is kept separately. There is no inferred liquid
  height or new fill-connectivity claim.

### Supporting features

[measurementExtrema.js](../src/domain/measurementExtrema.js) consumes the
validated polygonal section. It checks the declared single closed CCW ring,
units, finite nonnegative radii, positive area evidence, complete indexed
connectivity, role sequence and coverage of the exterior. It uses the
existing topology and clearance decisions. Each linear edge reaches its
extremes at its endpoints or along the entire edge. All vertices contribute,
including inner offsets, joins, the normal rim cap and axis closure.

Full `exterior.extrema` and `material.extrema` each contain ordered arrays
`lowest`, `highest` and `widest`. Each entry is an isolated point or one
contiguous run. Inclusive `start` and `end` vertex indices identify all
intervening edges, with `wraps` for a seam crossing. Endpoints carry component
and vertex indices, coordinates and both incident edge references. These
include roles and the underlying sample pair or Bézier segment, anchor IDs
and parameter interval. A closure has no artificial authored segment.
Use the referenced full boundary or exterior provenance for intervening
vertices. Exact ties remain separate when disconnected. Near ties stay
distinct. `widestY` and `widestZ` locate the midpoint of the first actual
run, or the isolated point itself. No annotation is drawn in this stage.

## Numerical verification

The [fixtures](../src/testFixtures/ordered/integrationProfiles.js) and
[integration tests](../src/domain/geometryIntegration.test.jsx) exercise
all 15 forward rows and 15 recorded H100 cases from 3a.5. Lines run as both
sampled points and editable segments. The suite independently scans all
material vertices, compares every bound and checks resolved brim against
the signed edge-frustum sum on the classified cavity. Tables round only
for reading. Inputs here use t3, rim 0 and 90% Fill, except bowl t2.

| Shape | h × d | Material y range | H × D | Terminal z | Opening radius / spill z | Brim mL |
|---|---:|---:|---:|---:|---:|---:|
| Straight | 60 × 64 | 0 … 60 | 60 × 64 | 60 | 29 / 60 | 150.598527 |
| Flare | 100 × 80 | 0 … 100.239236 | 100.239236 × 80 | 100 | 37.009554 / 100.239236 | 336.638409 |
| Inward +8 | 68 × 64 | 0 … 68 | 68 × 64 | 68 | 20 / 68 | 161.962548 |
| Horizontal | 60 × 64 | 0 … 60 | 60 × 64 | 60 | 20 / 60 | 146.442200 |
| Inward −8 | 60 × 64 | 0 … 60 | 60 × 64 | 52 | 32 / 60 | 146.556177 |
| Down wall | 60 × 80 | 0 … 63 | 63 × 86 | 20 | 17 / 63 | 54.475217 |
| Lower return | 60 × 80 | −3 … 63 | 66 × 86 | 3 | 17 / 66 | 54.475217 |
| Lower return | 100 × 80 | −3 … 103 | 106 × 86 | 3 | 17 / 106 | 90.792028 |
| Sloping return | 100 × 80 | −0.298511 … 103 | 103.298511 × 86.629925 | 0.298511 | 17 / 103.298511 | 90.792028 |
| Recess / projection | 60 / 66 × 64 | 0 … 60 / 66 | 60 / 66 × 64 | 60 / 66 | 29 / 60 or 66 | 144.185464 / 156.735341 |
| Cubic waist | 60 × 64 | 0 … 60 | 60 × 64 | 60 | 29 / 60 | 124.891612 |
| Bowl 257 | 40 × 80 | 0 … 40.895827 | 40.895827 × 80 | 40 | 38.211846 / 40.895827 | 88.473046 |

Additional [measurement tests](../src/domain/physicalMeasurements.test.js)
verify source transforms and inverse elevation, immutability, precision,
edge roles and malformed evidence.

- For the Ø80 flare, seven applied h inputs match `h + 24/hypot(h,8)`.
  h99.76019292023437 measures H100 exactly in this calculation and survives
  a Ware JSON round-trip unchanged. The returned vessel at 94 × 74 gives
  100 × 80. Increasing t to 4 gives 102 × 82. These are preset forward
  evaluations. No inverse search is implemented.
- The wide foot has two distinct r43 runs at [0,10] and [25,63]. The
  label position is y5. A shelf switches its lowest feature through an
  exact tie. The two-crest fixture keeps supported material across the
  ambiguous transition. Rounding the positive-side construction to
  58.34 × 97.23 moves each overall dimension by less than 0.002 mm while
  brim changes from 8.284071 to 34.960918 mL. Rounding the steep return
  from 60.006 × 64.0064 to 60.01 × 64.01 loses material.
- The straight 250 mL brim control gives working Volume 225 at 90% and
  200 at 80% with the same physical inputs. The request can remain 225.
  A lock and compensation solve are outside this increment.

## Availability and generated profiles

| Evidence | Authoritative result |
|---|---|
| Incomplete or invalid exterior, failed source sampling | No exterior or material size, no physical datum. Preserve the input and reason. |
| Valid exterior with unsupported rim, failed clearance or material point limit | Exterior bounds and terminal y only. Material dimensions, terminal z, opening, spill and physical volumes are unavailable. |
| Valid material with ambiguous or exhausted classification | Keep both sizes, standing and terminal. Withhold opening, spill and volumes. |
| Resolved classification with failed integration | Keep physical dimensions, opening and spill. Brim and working Volume are unavailable. |
| Invalid or incomplete supporting records | Fail at the affected stage. A surviving box, opening height or numeric capacity cannot override missing evidence. |
| Invalid draft with retained drawing | Only the old drawable and its source revision survive as preview evidence. `preview.physicalMeasurements` is null. Incomplete analysis does not borrow that drawing. |

[Generated evidence](../src/domain/generatedMeasurements.js) has a separate
contract. The historical constructor still reports `legacy`. A nominal
input, drawable profile or positive historical capacity alone cannot
establish authoritative measurements.

- **Default.** Verify finite nonnegative section coordinates, positive
  bore and depth, unclamped rim, base, shoulder, inner wall, floor and
  axis endpoints. An inward cap above the shoulder with decreasing radii
  and the expected endpoints establishes the simple default traversal.
  Measure the generated points at full precision. The Step 0 default at
  100 × 80 t2 verifies 100 × 80 for rims 0, 0.5, 1 and 3. The 10 mm
  high, 12 mm thick default has generated span 12 and fails verification.
- **Historical custom.** Preserve selected samples, editor and conflict
  information. All untagged wall profiles remain uncertified for overall
  size. Record generated bounds and the historical calculation separately.
  [Step 0 tests](../src/domain/generatedMeasurements.test.js) give sampled
  diameters 80, 79.8 and 79.4 at rims 0, 1 and 3. The rim 1 cap has a
  proper crossing between edges 87 and 89 despite positive brim. A separate
  signed case reaches radius −0.8. The cap check is diagnostic only.
  Passing it does not validate a complete historical section.
- Neither path invents an authored complete exterior, terminal, classified
  aperture, physical spill or verified geometric capacity. Historical brim
  and working values remain explicitly named under `generated` and available
  to the unchanged compatibility path. Source conversion, legacy validation
  beyond this evidence and new geometry policies are separate work.

## Ownership and cost

[Ownership](../src/domain/geometryOwnership.js) retains one lazy geometry
per current or draft revision. A geometry publication includes immutable
source, provenance, construction parameters, Fill and stage options.
Changed identity, interpretation, source, dimensions, analysis options
or session invalidate the relevant result. Fill still participates because
historical usable volume depends on it. Target-only and appearance changes
reuse the physical record. The owner freezes the new publication wrappers
without revisiting the whole previously frozen geometry. No change to
production publication cadence.

Full candidates use the same owner semantics. Compact trials use the same
projection before discarding the graph. They retain scalar bounds, datum,
support indices, label position, opening and spill locations, volume and
diagnostics. They omit full run arrays, endpoint witnesses, detailed aperture
segments and crest lists. Unscaled source preparation is reused within a
solve. Every trial applies its patch to the frozen base. No trial publishes,
builds a mesh or enters history. [Ownership tests](../src/domain/geometryOwnership.test.js)
exercise parity, target-only changes, session and options invalidation,
segment identity, source isolation, immutability and retention.

### Local comparison

Apple M4 Pro, arm64, Node 22.16.0, installed Babel CommonJS transforms.
Temporary scripts loaded `deriveDesignGeometry`, `geometrySelectors` and
`geometryOwnership` from `git show 01e42ba:src/domain/<module>.js` with
the checkpoint imports connected to each other. The remaining construction
dependencies were unchanged. Compared the checkpoint with working modules
in one process, checkpoint first per case. Times below are medians in ms
per call from `performance.now()`, **checkpoint → 3a.6**.

| Input | Full derivation | Compact trial | Owner change | Target only |
|---|---:|---:|---:|---:|
| Flare | 0.032 → 0.032 | 0.022 → 0.021 | 0.051 → 0.062 | 0.015 → 0.004 |
| Lower return | 0.027 → 0.037 | 0.025 → 0.026 | 0.062 → 0.073 | 0.022 → 0.005 |
| Waist 196 | 1.488 → 1.415 | 1.258 → 1.265 | 2.297 → 1.869 | 0.459 → 0.009 |
| Bowl 257 | 1.277 → 1.289 | 1.242 → 1.261 | 2.511 → 1.938 | 0.686 → 0.071 |
| Bowl 1,025 | 8.266 → 8.230 | 8.131 → 8.178 | 13.347 → 10.687 | 2.881 → 0.285 |
| Bowl 4,999 | 71.767 → 71.722 | 75.058 → 71.627 | 105.197 → 83.947 | 15.331 → 1.405 |

Use the standard 3a.5 inputs at their original size. For each column run
three warmup batches, then 21 batches × 30 calls for the two short shapes,
15 × 3 for waist and bowl 257, 11 × 1 for bowl 1,025 and 5 × 1 for bowl
4,999. Let i start at zero after warmup and increment per call. Apply
`h = original h × (1 + 0.00001i)` or only `volume = 400 + 0.01i`.
Reuse a candidate evaluator per case and a current owner for publish plus
evaluate. Owner change includes snapshot and freezing costs. These are
separate probes. Differences in short timings and small sample counts are
no basis for speed claims.

The ordered scans are linear in contour size. Full records retain supporting
features proportional to the number of tied runs. Compact records avoid
that retention. Target changes still copy and compare the active source.
A dense derivation alone can exceed 50 ms. These are CPU observations,
without browser input, rendering, worker or GPU timing. The accepted
performance direction and release checks in [3a.4](STAGE_2C2B3A4_PERFORMANCE_AUDIT.md)
still apply.

### Differential check

In 238 synthetic comparisons, removing only the new `physicalMeasurements`
field left each full derivation deeply equal to the checkpoint. Also compared
compact and full exterior and material fields excluding run lists, source
frames and capacity. Reproduction inputs were the [valid and invalid
corpus](../src/testFixtures/ordered/profiles.js) at 59 × 92 t2 with both
axes scaled by 0.8, 1 and 1.2, the seven named measurement fixtures in
sampled and editable form at h60, 100 and 99.76019292023437 with standard
options or independent material pair limit 1, classification edge limit 4
or capacity slice visit limit 1, three Step 0 designs at rim 0, 1 and 3,
the smooth waist and bowls of 257, 4,999 and 5,001 samples.

## Verification and handover

- Focused geometry, ownership, material, classification, integration, solver,
  parameter, dormant workflow and rendering-adapter checks passed **15 suites,
  499 tests**. The [dormant guard](../src/GeometryOwnershipWorkflow.test.jsx)
  remains unchanged.
- `CI=true npm test -- --watchAll=false --runInBand --testTimeout=15000`
  passed **47 suites, 915 tests**, one optional local reference skipped.
  Changed-file ESLint passed on the 11 JS/JSX files. `npm run build` passed
  with a temporary build destination. Existing warnings cover three unused
  App handlers, keyboard effect dependencies and five unused SVG arc values.
  React test `act` deprecation, Browserslist and the CRA Babel plugin notice
  remain. A short isolated Jest run printed the exit-delay notice. The full
  suite completed normally.
- Local documentation links, anchors, table structure, whitespace, diff
  and worktree scope checked. Temporary probes, logs and build output were
  kept outside the checkout and removed. No manual browser or GPU acceptance.

**Ready for review before 3a.7.** A future isolated inverse sizing path can
use this versioned evidence and verify all active constraints on the exact
applied inputs. Preserve the compatibility selector `selectGeometryMeasurements`
for the existing adapter until coordinated migration. The new selector
supplies physical authority. Production still uses the historical path.
No inverse solving, new lock or parameter behaviour, worker, production
wiring, UI, renderer, schema, material merging, offset or rim policy change
is included. No commit or push of 3a.6.
