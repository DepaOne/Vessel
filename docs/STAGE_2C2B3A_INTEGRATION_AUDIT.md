# Ware · Stage 2C.2b.3a · Unified production geometry integration audit

**20 December 2026 · Investigation and plan only · Awaiting review**

[Undersides](#2-undersides-a-and-b) · [Rims](#3-inward-terminal-sweep-c-and-d) ·
[Capacity display](#4-what-the-capacity-display-can-mean) · [Counterexamples](#5-counterexamples-and-activation-risk) ·
[Consumer map](#6-production-consumer-and-migration-map) · [Architecture](#7-proposed-ownership-and-failure-contract) ·
[Benchmarks](#8-performance-and-regression-budget) · [3b plan](#9-implementation-plan-for-2c2b3b) ·
[Decisions](#10-decisions-for-review-and-verification-record)

## Recommendation

Keep one physical derivation contract and three independent owners. **Do not switch
production over yet.** The existing unified constructor resolves all 12 primary
synthetic fixtures, including the projected underside and returned lip. A prop
change alone would still leave the inspector, editor and solver disagreeing with
both views. More importantly, ordinary editable curves can lose material, a
resolved cavity can lose capacity under a very small resize, and a search can
return a plausible shape far from its target.

Start 3b with the regression cases and safety gates below. Resolve or explicitly
scope the compatibility losses before a single coordinated activation. Keep the
current release intact until then. No geometry algorithm, UI, dependency, file
format, history or production behaviour changed in this audit.

| Manual observation | Both production checkpoints | Isolated unified result | Confidence and limit |
|---|---|---|---|
| A · Recess | Horizontal floor imposed by construction | Interior follows the underside at normal offset | High for the sampled cases. Curved foot and capacity limits below |
| B · Projection | First offset point crosses the axis and the whole interior is rejected | Initial overshoot trimmed on the first offset line | High for the cone. Later crossings still fail |
| C · Inward ascent | Successful control at +8 mm, with an extended horizontal closure | Successful with a different normal closure and brim | High. A small positive rise can already fail in production |
| D · Inward descent | Lower terminal rejected before offsetting the wall | Material, opening and spill resolved at −8 mm | High for this return. Steeper miters and competing crests remain limited |

These are synthetic reproductions of the observed mechanisms. No original coordinates,
handles, rim settings, file interpretation or GPU captures accompanied the examples.
The production failures occur before presentation. This does not certify camera,
shading or gesture behaviour.

## 1. Evidence and reproducible inputs

The verified checkout was `feature/ordered-profile-geometry` at
`41e28d41bc106405fc792071a0c54ef850ae506d`. HEAD and the local tracking ref for
`origin/feature/ordered-profile-geometry` were 0 ahead / 0 behind. No network
refresh. The comparison base was `5ecec61a5ecd071ba5bfd49923ea55de12400b24`.
The existing root README edit and untracked `AGENTS.md`, `WARE_GEOMETRY_RD.md`
and `docs/STAGE_2C1D1B_OFFSET_ENGINE_PROPOSAL.md` were preserved.

`git diff 5ecec61..41e28d4 -- src` limits the executable changes to Cylinder,
ContainerSVG, scene/adapter, dimension layout and lathe input handling. App,
ProfileWorkspace, physical constructors, owners and parameter rules are unchanged.
Both production callers omit `derivedGeometry`. The persistent scene is active,
the new physical path is dormant. In this report **production** means the active
2C.1C complete-exterior path at **both** commits. **Legacy custom** means a source
without `sectionKind`, which has a separate wall interpretation even after activation.

Temporary Node 22.16.0 probes loaded each commit's modules from `git show <ref>:<path>`
through the installed Babel transforms with independent module caches. Compared
production results and unified evaluations by deep equality across the commits and
against the working sources. No branch switch, reset, installation or application
patch. Used synthetic inputs only. Fixture recipe in physical (radius, y) mm:

```js
const points = pairs => pairs.map(([x, y]) => ({ x, y }))
function underside(z, waist) {
  const wall = waist ? [[32, 12], [26, 30], [32, 48]] : []
  return points([[0, z], [32, 0], ...wall, [32, 60]])
    .map(p => ({ x: p.x, y: p.y - Math.min(0, z) }))
}
function inward(z, q) {
  return points([[0, z], [32, 0], [32, 60], [20, 60 + q]])
}
// underside: z in [0, 6, -6], waist in [false, true]
// inward: z in [0, 3], q in [8, 0, -8]
function sampleDesign(points) {
  return {
    id: 'test',
    profile: { kind: 'sampled', sectionKind: 'complete-exterior', points },
    dimensions: {
      height: Math.max(...points.map(p => p.y)), diameter: 64,
      thickness: 3, rimRadius: 0, fillLevel: 90, volume: 100, volumeMode: 'usable'
    }
  }
}
```

- The projected case moves only the first point in the authoring frame. Moving
  the standing datum down 6 mm raises all other elevations by 6 mm. H becomes
  66 mm. No negative sampled coordinates are saved. The rim sweep fixes the
  shoulder and radial run. H is `60 + max(0,q)`. All use the default stage budgets.
- For each design call `getCustomProfileInterior`, `getCustomProfileCapacityMl`
  and `getCustomProfileFillLine` with the same points, dimensions and interpretation
  (fill precedes rim in the line signature). Compare with `createGeometryOwner('current')`
  → `publish(design)` → `evaluate()`, which calls `deriveDesignGeometry`. Inspect
  `diagnostics.material`, directed edges, `cavity`, `opening`, `spill`, `capacity`
  and `workingVolume`. Test the derived adapter only where it exists, at HEAD.
- Replayed all 12 as editable line segments with `editorY = H − physicalY`, stable
  anchor and segment IDs and matching section tags. Checked equivalent production
  sections and unified boundary vertices/capacities. Used the synthetic Step 0
  default state for remaining fields in `updateDocument`. JSON round-trip through
  `readProject` preserved both representations, including IDs and traversal.
  Both exterior arrays equal the original physical points for every primary case.
- Exercised `createOrderedLatheGeometry` on the actual paths at 64 sectors,
  checked finite positions and counted non-degenerate triangles. Rendered
  `ContainerSVG` to static markup with the dimension overlay stubbed. Production
  markup matched between commits. Checked closure, fill-line presence and open
  strokes against the unified path. These are CPU and markup tests.
- Cross-checked all 12 unified brims to within `1e−8 mL` using the independent
  signed sum `π Σ (y₁−y₀)(r₀²+r₀r₁+r₁²)/3000` on the **classified CCW cavity**
  including descending edges. This checks integration of the supplied polygon.
  It cannot establish whether the classification matches a real pouring process.

## 2. Undersides A and B

All six exteriors are valid in all paths. Values below are rounded for display
only. Floor pairs give elevations on the axis and at the first inner wall
(r = 29). Volumes are mL. The last column gives production / unified triangle counts.

| Wall | Axis z | Production floor | Production brim | Unified first offset | Unified floor | Spill | Unified brim | 90% convention | Triangles |
|---|---:|---|---:|---|---|---:|---:|---:|---:|
| Straight | 0 | 3 → 3 | 150.599 | unchanged | 3 → 3 | 60 | 150.599 | 135.539 | 512 / 512 |
| Straight | +6 | 9 → 9 | 134.746 | extend | 9.052 → 3.615 | 60 | 144.185 | 129.767 | 512 / 512 |
| Straight | −6 | none | null | trim | 3.052 → 8.490 | 66 | 156.735 | 141.062 | 192 / 512 |
| Waisted | 0 | 3 → 3 | 131.311 | unchanged | 3 → 3 | 60 | 131.311 | 118.180 | 1280 / 1280 |
| Waisted | +6 | 9 → 9 | 115.459 | extend | 9.052 → 3.615 | 60 | 124.898 | 112.408 | 1280 / 1280 |
| Waisted | −6 | none | null | trim | 3.052 → 8.490 | 66 | 137.448 | 123.703 | 576 / 1280 |

**Production evidence.** [deriveOrderedVessel](../src/utils/orderedVesselGeometry.js)
(lines 48–104) removes collinear turns for construction, finds the *last* standing
contact, splits base from wall and sets `floorY = max(base.y) + thickness`. In A,
the underside never enters the wall offset. The recess remains outside the liquid,
but material above the low part is unnecessarily thick. For B the axis itself is
the last standing contact. The cone enters the rising wall. Its initial left
normal puts the first candidate radius at −0.552866 mm. Line 68 rejects any
non-positive offset radius before the floor can be clipped. The exact reason is
`Wall thickness reaches or crosses the axis.` No independent 1b raw offset is
evaluated on this path.

In the four successful rows the production section reports supported material
and cavity. It concatenates the full exterior with the reversed inner profile,
implying a rim bridge, with 6 or 12 points respectively. SVG closes on the axis
and fills, the lathe traverses the array without an explicit axis edge. Production
brim sums rising inner frusta to H. Opening and spill are explicitly unavailable
even on success. In both B rows `unsupported-interior` yields unavailable material,
unsupported cavity, empty inner array and null capacity/line. The lathe receives
only 3 or 6 exterior points and SVG strokes an open path.

**Unified evidence.** All six raw offsets were `generated` with no diagnostic
issues. The initial radius for A is +0.552866 mm. The existing 1c rule meets
the axis at `source[0].y + t / firstTangent.x` for either slope. It extends or
trims just that first line. The full interior clears the exterior at 3 mm within
tolerance. All six have supported material, resolved cavity, resolved spill and
a resolved aperture radius of 29 mm. Each directed CCW ring has 6 or 12 edges,
including a horizontal normal cap and an axis closure. The adapter visits 7 or
13 points including the start again. The axial strip adds no area. No opening
disc is meshed. The two descending inner floors are non-monotone. Their extra
9.439 mL each comes from following the base, without counting the outer recess.

**What the waist changes.** The segmented waist is neither necessary nor
sufficient for A or B. A separate smooth waist using the same six anchors,
with drawing-space controls (32,42) → (26,36) on the approach to the waist
and (26,24) → (32,18) on departure, also resolves all three in unified geometry.
The flat/recess/project samples number 196/196/192 and produce 131.305/124.892/
137.441 mL. Production gives 131.305/115.452/null. A different curve starting
immediately at the foot exposes an independent limit in section 5.

## 3. Inward terminal sweep C and D

All six exteriors stayed valid and unchanged. Here `q` is vertical travel over
12 mm radially inward. T is terminal y. Opening radius and spill are the unified
classifier's results. Production gives neither physical measurement in any row.

| Base z | q | T / H | Production construction | Production brim mL | Unified opening r / spill y | Unified brim mL | 90% convention mL | Triangles, production / unified |
|---:|---:|---:|---|---:|---:|---:|---:|---:|
| 0 | +8 | 68 / 68 | supported, extended lip | 161.214 | 20 / 68 | 161.963 | 145.766 | 896 / 768 |
| 0 | 0 | 60 / 60 | ledge rejected | null | 20 / 60 | 146.442 | 131.798 | 320 / 768 |
| 0 | −8 | 52 / 60 | lower terminal rejected | null | 32 / 60 | 146.556 | 131.901 | 320 / 768 |
| 3 | +8 | 68 / 68 | supported, extended lip | 153.288 | 20 / 68 | 158.790 | 142.911 | 896 / 768 |
| 3 | 0 | 60 / 60 | ledge rejected | null | 20 / 60 | 143.270 | 128.943 | 320 / 768 |
| 3 | −8 | 52 / 60 | lower terminal rejected | null | 32 / 60 | 143.384 | 129.046 | 320 / 768 |

**Production.** C works at +8 mm on both bases. The inner offset reaches
(18.3359,65.5038), then line 73 extends it to (14.5917,68). The implicit
horizontal cap back to r=20 is about 5.4083 mm wide. The nine-point lathe
path includes that extra segment, SVG closes the section and a 90% fill line is
available. The flat inner floors are at y=3 and y=6. Capacity uses the same
historical supported-cavity integration as in A.

At horizontal, line 58 requires strictly increasing wall y and rejects the ledge.
For D, even earlier, line 57 sees `52 < 60 − 1e−8` and returns
`No supported open cavity above the underside.` Neither failure reaches the wall
offset, termination, or a cavity calculation. Both leave the four-point exterior
visible (open SVG and lathe), no cap, unsupported cavity and null brim and line.
The standing contact and waist are immaterial to this terminal test.

**Unified.** In all six, 1b generated joined offsets without diagnostics, 1c
supported a single closed CCW material section, and 1d and 1e resolved. With
`L = hypot(12,q)`, the inward terminal segment ends at (20,60+q). The existing
straight normal cap ends at `(20 − 3q/L, 60 + q − 36/L)`. The inner shoulder
lies at `(29, 60 − 36/(L+q))`.

| q | Inner shoulder y | Inner terminal (r, y) | Shoulder miter ratio | Wet material edges, in cavity order |
|---:|---:|---|---:|---|
| +8 | 58.3944 | (18.3359, 65.5038) | 1.1342 | 6, 5, 4, 3 |
| 0 | 57.0000 | (20, 57) | 1.4142 | 6, 5, 4, 3 |
| −8 | 54.3944 | (21.6641, 49.5038) | 2.1193 | 6, 5, 4, 3, 2 |

- Edges 0–2 are exterior, 3 is the actual terminal cap, 4–6 traverse interior
  back to the axis, 7 closes the axis. Each cap is 3 mm long and perpendicular
  to the terminal tangent. Each offset segment shares its join, maintains
  positive progress along the source tangent and projects to 3 mm along the
  source normal at both ends (checked within 1e−10 mm across all 12 fixtures).
  This is positional continuity with angular joins. The clearance minimum in
  every row is `tolerance-boundary` at 3 mm, excluding connectors as specified
  in [1c](STAGE_2C1D1C_MATERIAL_SECTION.md). The recessed interior runs from
  (0,6.0132) to (29,3.2944). Both renderers follow the eight declared edges.
- [1d](STAGE_2C1D1D_CAVITY_CLASSIFICATION.md) walks backwards from the upper
  axis attachment. C wets the cap up to the outer endpoint. The horizontal
  case has a **single contiguous crest**, first reached at r=20. In D liquid
  at incipient spill also faces the returning exterior all the way back to
  (32,60). Hence the escape aperture radius is 32 although the terminal is at
  r=20, y=52. This is the aperture at spill, distinct from the throat or a
  minimum mouth diameter. That extra wetted region helps explain why lowering
  the lip need not reduce geometric brim. Lower-level connectivity remains open.
- The normal connection changes even C's capacity. The larger difference with
  a recess combines the floor and cap changes. These changes follow the
  existing 1c policy, without a new termination rule.

### Where the transition actually occurs

Both base elevations gave the same sequence in a discrete sweep from +100 to
−50 mm, including near-zero and limit probes. Thresholds below apply to this
radius, run, thickness, straight approach and scaling only.

| q or interval | Production | Unified |
|---|---|---|
| +1.821 vs +1.820 | Pass then fail the floor/rim connection | Material and capacity resolve on both |
| +1e−6 | Fails connection | Closed material, aperture 20, spill 60.000001 |
| ±1e−9 | Positive fails connection, negative fails the rising-wall test | Closed material remains. Separate nearly level crest heights yield `ambiguous / near-level-crest`, no opening, spill or capacity |
| exactly 0 | Fails rising-wall test | One crest run, closed material, opening and capacity resolve |
| −1e−6 and −8 | Fails lower-terminal test | Closed material, aperture 32, spill 60 |
| −21.6887 vs −21.6888 | Both fail lower-terminal test | Supported then `raw-offset-unresolved` with `miter-limit-exceeded`. Only the open valid exterior remains in the latter |

For positive rise, extending the inner line to H requires
`r = 20 − 3L/q > 0`. The theoretical lower bound is `36/√391 ≈ 1.820598` mm.
For small negative travel within the 1e−8 height gate, the non-increasing wall
test still applies. The 1d comparison uses the **represented** separation from
the crest. At 60 mm, nominal ±1e−8 produced a difference slightly greater than
1e−8 and resolved. The ±1e−9 probes avoid that boundary. Immediately outside
the ambiguous region the aperture changes sides while the flat-base volumes
approach 146.4422 mL from both directions. Do not interpolate classifications.

For the descending shoulder, the miter ratio is `sqrt(2/(1+q/L))`. The default
limit 4 is reached at `q = −84/√15 ≈ −21.688707` mm. Measured ratios on either
side were 3.999999 and 4.000014. This is an actual construction limit. The
near-horizontal numerical ambiguity is downstream and must never hide material.

## 4. What the capacity display can mean

**A number can remain visible without a supported ordered interior.** Its origin
matters. In the active complete path, `getCustomProfileCapacityMl` and
`getCustomProfileFillLine` both return null when construction fails. The same
current ordered construction cannot supply a fresh calculated brim in that
state. The inspector still binds the field headed “Usable volume” to the stored
intention. The hidden committed inspector also continues calculating while a
different draft is on screen.

A jsdom replay used real App, editor, controls, SVG and ProjectFiles with a
synthetic file picker and a Cylinder prop recorder. These are observed UI states:

1. Open waisted A with target 100 mL. The inspector reports 115.5 mL calculated,
   103.9 mL at 90%. Drag the first editor point from y=54 to 66. The B preview
   reports 66 × 64 mm, exterior only and no line. The hidden committed readout
   still describes A. Apply makes the calculated value unavailable, leaves the
   target at 100 and produces an unfilled open SVG with no line.
2. Type 222 in the target field and blur. The error is correct, but the number
   field still says 222 while the controlled range remains 100. The local
   `SliderWithInput.inputValue` only follows a changed prop or empty blur.
   This is stale input text, separate from both target and capacity.
3. Open a second document with the same design ID, same target and B points
   **without** the section tag. The displayed 138.5 mL and 124.6 mL at 90%
   are fresh legacy calculations (138.458820 mL brim), despite the previous
   error and rejected input text remaining. Undo was enabled and restored A
   from the prior document. This is a reproducible cross-session history leak.
4. Clear a valid flat draft with fill enabled. The footer marks the previous
   dimensions as last valid and withholds volume, but the retained Cylinder
   still receives its previous line. Cancel discards the draft.

For an untagged wall the historical constructor sorts, merges and offsets a
different geometry. Omission of the tag on the same six points intentionally
selects this branch. Its result cannot validate a missing ordered section.
Conversely, an old production calculation can be perfectly current while an
isolated unified stage fails on the same input (examples below). Never combine
their outputs. There is no evidence here of a cached calculated brim surviving
a failed production complete construction. A WeakMap keyed by array identity
would be vulnerable to in-place source mutation, which the editing flow must avoid.

The unified contract carries one trap. `classifyOrderedCavity` sets
`cavity.capacityAvailable=false`. Integration copies that cavity with true on
success, but `deriveDesignGeometry` lines 244–265 retain the earlier cavity and
copy only capacity/fill. The flag was false even in all 12 resolved rows. Gate
on the final capacity status and finite value via `selectWorkingVolume`. Reconcile
or explicitly deprecate the redundant flag in the unified adapter and test it.
Keep classification success, integration success and drawable availability separate.

## 5. Counterexamples and activation risk

The successful matrix alone would overstate coverage. Additional probes used
the same production and isolated entry points, without changing tolerances.

### Material coverage depends on segmentation

- Replace the straight wall in the three-point underside fixture with **one**
  cubic from the foot to the lip, using editor controls (24,40) and (24,20).
  At 130 sampled points the production flat/recess/project brims are
  110.156/96.698/null mL. Unified validates all three exteriors and generates
  the raw offsets, then rejects segment 1 as `offset-segment-collapsed-or-reversed`.
  On the flat version the inner join is (27.582,3), the next raw sample is
  (29.023,−0.630). It points backwards. The early short edge, rather than
  waist presence alone, matters. There is no lawful 1c ring, classification
  or volume on these inputs. The actual manual examples could share this limit.
- Even a straight cylinder with an extra collinear (32,1) after (32,0) changes
  from 150.599 mL to `raw-offset-topology-unresolved`. The new offset goes
  (0,3) → (29,3) → (29,1) → (29,60). The analyser reports contact and overlap.
  At 0.5 mm thickness it resolves. Production omits the split for offset work.
  At 5,000 uniformly distributed total points on this base/wall (one axis
  point, rest on the wall) the 3 mm case again fails topology. At 5,001 and
  10,000 it is `incomplete / section-point-budget-exceeded`. All three retain
  the production 150.599 mL and a valid unified exterior.
- Keeping an open exterior is the correct failure presentation. Restoring
  material coverage for these drawings requires separately reviewed geometry
  work or an explicit acceptance of reduced coverage. Do not hide this by
  simplifying authored curves, changing the offset budget or retrying 1C.

### Integration can disappear while the material stays sound

Replayed all 14 `validProfiles` in [the ordered corpus](../src/testFixtures/ordered/profiles.js)
at H59, Ø92, t2, rim 0. Production resolves 8 and unified resolves 10 brims.
The overlap matters more than the totals. Unified gains `equalHeights`,
`reversal`, `ledge` and `rimBelowHighest`. It loses `horizontalFoot` and
`deepRecess`. Both paths withhold `reversals` and `reentrantCorner`, for
different reasons. The separate `curvedRecessEditor` (198 points) also loses
its production 328.284 mL result.

| Source | Production mL | Unified material / cavity | Unified integration at scale 1 |
|---|---:|---|---|
| horizontalFoot | 286.260 | supported / resolved | incomplete, band 0 |
| deepRecess | 237.203 | supported / resolved | incomplete, band 0 |
| reversals | null | supported / resolved | incomplete, band 0 |
| curvedRecessEditor | 328.284 | supported / resolved | incomplete, band 0 |

[uniqueSortedLevels and integrateBelow](../src/utils/orderedCavityCapacity.js)
only remove exactly equal levels, then require a strictly interior representable
midpoint. In all four, adjacent levels 1.9999999999999998 and 2 mm give
`unresolvable-height-band`. No midpoint exists in binary64. Scaling H and Ø
of `horizontalFoot` together by 0.999 / 1 / 1.001 at fixed wall gives
294.873 / null / 296.721 mL. In 60 nearby trials on `curvedRecessEditor`
only 26 resolved. This is deterministic numerical sensitivity, not an invalid
exterior, lack of opening, or an acceptable signal for binary search. Keep
the material and the explicit null. A narrowly reviewed 1e numerical fix with
error bounds, genuine thin-band and multiple-interval tests is a prerequisite
for reliable solving on these profiles. No snapping or alternative volume
algorithm was used to populate a missing result.

### Existing project and view compatibility

| Probe | Result | Required disposition |
|---|---|---|
| Complete sampled [(1e−9,0),(32,0),(32,60)], H60 Ø64 t3 | Ware v1 round-trip and 1C pass. Zero rim reaches 1c's exact-axis check and yields invalid `exterior-axis-contract` with no drawable. Rim 1 uses `validateExterior` and gives a valid open exterior | Reconcile exterior acceptance separately from material eligibility. Preserve the source and its validated drawable when only 1c eligibility fails. Never silently snap the axis |
| Physically tiny edge after scaling | `validateExterior` tests the source in 1C, whereas 1c tests scaled millimetres with distinct segment/intersection rules. See the scaled-degeneracy test in `domain/deriveDesignGeometry.test.js` | Distinguish file validity, authoring validity and physical analysis. Reject invalid new edits atomically. Keep accepted files recoverable with explicit diagnostics and source editing |
| Legacy sampled [(1,0),(0,1)], H100 Ø40 t3 rim1 | Ware accepts it. Generated legacy rim reaches r=−0.8. Both calculations give 22.849 mL. `prepareDerivedGeometry` rejects `invalid-drawable-coordinates` even though the selector reports legacy material | This is a presentation incompatibility. Pin the existing legacy path coordinates and decide how to preserve their display before cutover. No absolute-value repair, default substitution or claim of validated thickness |
| Complete flare [(0,0),(32,0),(40,60)], H60 Ø80 t3 | Production 197.925 mL. Unified spill 60.3965 mm, brim 199.631 mL | Use drawable extent to fit, authored H60 to label. Accept the current normal cap's overshoot explicitly before shipping |
| Complete straight control with rim 1 | Production and unified both retain only the exterior. Unified skips raw offset and reports `rounded-complete-exterior-rim-not-supported` | Preserve the requested radius, allow return to zero. Never apply a legacy fillet to the authored exterior |

The 1c normal route also has bounded exterior analysis. Budget exhaustion can
leave `exterior.status=incomplete`, unlike a proven valid exterior with incomplete
material. A previously valid 1C file must remain editable. Do not advertise
unverified physical measurements, use a retained solid for incomplete analysis,
or allow rim settings alone to decide whether a source exists.

### Search and arithmetic

An observed failure of the **current** solver used `inward(0,2)`, H62 Ø64 t3,
90% and a 9 mL target. `editDesign` stored 9 and returned H56.57 Ø58.39. The
rounded geometry measured **109.206 mL brim, 98.285 mL at 90%**. During custom
bisection `null < positiveTarget` is true. Unsupported trials act like zero
until the search reaches a support boundary. Testing the final shape only for
non-null capacity accepts a false solution. A naive substitution of unified
capacity would also encounter intermittent missing values.

Replayed the 210 recorded dimension states in the 114 synthetic
[Step 2A cases](../src/testFixtures/step2a/README.md) with their original
Step 0 sources. All were drawable. Brim, legacy `capacity.usableMl` and lines
projected from `cavity.profile` matched production exactly. Six states had a
numeric zero brim. Preserve the distinction between zero and null.
`selectWorkingVolume.targetWorkingMl` differed at the last bits in 76 states
(maximum 7.28e−12 mL) because `brim * (fill / 100)` and `(brim * fill) / 100`
round differently. Use the legacy operation order on that branch. These are
fixed-state comparisons, not proof of parity through a migrated search.

## 6. Production consumer and migration map

Paths below are relative to `src/`. Contract references are the
[roadmap](../WARE_STAGE_2.md), [1C](STAGE_2C1C_ORDERED_EXTERIOR.md),
[1a amendments](STAGE_2C1D1_INTERIOR_AUDIT.md),
[1b](STAGE_2C1D1B_CLEARANCE_CHECKPOINT.md), [1c](STAGE_2C1D1C_MATERIAL_SECTION.md),
[1d](STAGE_2C1D1D_CAVITY_CLASSIFICATION.md), [1e](STAGE_2C1D1E_GEOMETRIC_CAPACITY.md),
[2a](STAGE_2C2A_UNIFIED_GEOMETRY.md), [2b.1](STAGE_2C2B1_GEOMETRY_LIFECYCLE.md)
and [2b.2](STAGE_2C2B2_RENDERING_LIFECYCLE.md). Historical milestones describe
their own checkpoints. The following traces use the executable code.

### Source, coordinates and construction

| Current entry point | Work today | 3b responsibility |
|---|---|---|
| `domain/designProfile.js` · `getDesignProfilePoints`, `profilesAgree` | Default null, sampled points, Bézier prefers stored legacy samples over resampling. Conflict compares both directed outline distances at current scale within 0.01 mm | Keep source selection and conflict checks. Share an immutable source preparation result for dimensions and derivation. Never treat null from failed sampling as a default design |
| `utils/editableProfile.js` · `createEditorModel`, `validateEditorModel`, `sampleEditorProfile` | Fits anchors and handles to current dimensions. Sampled designs become point anchors. Default starts a complete three-point drawing. Old wall curves follow `anchorsToPath` → `utils/svgProfile.js` · `svgPathToPoints/normalizeProfile`, using min-x and endpoint-based y flip | Keep editor fitting separate from physical scaling. Preserve editor y down. Keep endpoint guesses and optional uniform-y resampling out of complete paths |
| `utils/orderedExternalProfile.js` · `inspectExteriorEditor`, `sampleOrderedEditorPoints/Geometry`, `normalizeExterior`, `exteriorMeasurements`, `scaleExterior`, `validateExterior` | Adaptive subdivision with derivative extrema, ordered x/y traversal. Editor x=0 axis. Negate drawing y, shift global minimum to zero. Detailed sampler adds IDs and parameter intervals | Use one sampler contract. Preserve returns, ledges and underside position. Keep source bounds for aspect, scaled bounds for output. Do not feed display samples back as authorship |
| `utils/profileDimensions.js` · `getProfileBounds`, `scaleProfilePoints`, ratio helpers | Uses max−min width, min-x origin and 0.01 mm ratio rounding. Current SVG and custom lock reuse these helpers | Legacy only for min-x scaling. For complete sources use twice max radius about the explicit axis and global y span, retaining intended ratio rounding |
| `components/SVGImporter.js` · `handleFileUpload/parseProfile`, `utils/orderedSvgProfile.js` · `sampleOrderedSvgPath`, `App.js` · `handleProfileImported` | Asynchronous read. Greatest vertical-span path, count tie-break, then polyline/polygon/lines/rect fallbacks. Open M/L/H/V/C/S/Q/T, no transforms, arcs, Z or multiple subpaths within a path. First x is axis. Stores ordered samples. Current H retained, Ø fitted by source ratio or previous Ø when rounded to zero | Preserve import interpretation and scale. Guard late callbacks by session/revision. Validate before atomic install and one history edit. Replace misleading success from `svgContent` set before validation. Report failed sizing explicitly. Fallback element lists do not reconstruct SVG topology |
| `utils/profileLimits.js` · `editorLimitError` | 10,000 source anchors/points, estimated curve work and actual ordered samples bounded at 120,000. Different from 1c point cap | Retain file, sampling and analysis limits separately. No silent point removal |
| `utils/defaultCupProfile.js` · `createDefaultCupProfile` | Generated flat-base cup, capped rounding with arc samples, separate inner points | Call once inside default derivation. Preserve both historical profiles and clamping |
| `utils/customProfileCapacity.js` · `getCustomProfileInterior` | Untagged wall sorts y, merges equal heights by largest radius, resamples 64–400 levels, offsets/clamps and sorts inner points, builds its own floor and rim. Tagged input dispatches to 1C | Keep legacy internals only behind the legacy branch. Remove ordered dispatch and consumer wrappers after migration. Legacy material path and integrated inner points differ, so retain both |
| `utils/orderedVesselGeometry.js` · `deriveOrderedVessel` | Source-array WeakMap with last H/Ø/t/rim, collinear reduction for wall offset, 512-turn gate, quadratic clearance, horizontal floor, strict ascent and H-plane termination | Retire from production entirely. Preserve comparison evidence as isolated tests or archived fixture outputs. No fallback on unified failure |
| `domain/deriveDesignGeometry.js` · `deriveDesignGeometry` | Dormant entry for default, legacy and complete. Complete scales source and composes stages, remaps sampled edges to authored IDs/intervals | Sole physical contract. Keep supported upstream stages on later failure. Separate shared source preparation internally and address inconsistent validation/flag semantics |
| `utils/orderedContourOffset.js`, `orderedContourIntersections.js`, `orderedContourClearance.js`, `orderedSegmentGeometry.js`, `orderedMaterialSection.js` · `constructOrderedMaterialSection` | 1b bounded left offset, topology, predicates and clearance. 1c checks exact axis, direction, adjusted first endpoint, whole ring and CCW area | Remain private stages. No UI or solver dependency on raw segments, no generated axis or terminal cap in views |
| `utils/orderedCavityClassification.js` · `classifyOrderedCavity`, `utils/orderedCavityCapacity.js` · `calculateOrderedCavityCapacity` | Directed material walk → unique spill basin → parity intervals and compensated quadratic slab integration in mm³ / 1000 | Consume once in order. Respect unresolved opening, competing crests and work limits. Never integrate an arbitrary inner traversal as an ordered cavity |

### Editing, readouts, persistence and history

| Current entry point | Work today | 3b responsibility |
|---|---|---|
| `App.js` · `initialDimensions`, `resetToDefaultProfile` | Solves from target 1000 at 90%, H100 Ø112.8 t1 initially. Reset solves current target with default shape | Evaluate a real default candidate in both cases. Reset is an explicit source replacement and one undoable edit. No implicit default on a failed solve |
| `App.js` · `applyParameterEdit` and seven update handlers, `components/SliderWithInput.js` | Numeric input clamps and rounds to two decimals, updates directly. Slider pointer/key transactions group updates. App sends a partial design containing only `profile.sectionKind` plus a separate points array | Supply the full canonical design to the domain. Use the existing disabled prop and reset rejected input text. Keep live numeric edits and single transaction per continuous range gesture |
| `domain/parameterEditing.js` · `resolveParameterEdit/editDesign/editDocumentDesign` | Default/custom dispatch by null points, repeated current/proposed checks and custom target recalculation. Only the domain document API shares inactive designs and refreshes conflict independently | Route App and domain users through the same full-source edit path. Inject an isolated evaluator for trial dimensions. Return one validated next design or a reason. Preserve the seven relationships below |
| `utils/vesselCapacity.js` · `getInternalCapacityMl`, `getDimensionsForCapacity/getHeightForCapacity/getDiameterForCapacity`, `utils/customProfileCapacity.js` · `getCustomProfileCapacityMl/getDimensionsForCustomProfileCapacity` | Duplicate rising-frustum integrals. Default doubles high without a bound. Custom tries up to 60 expansions. Both bisect 60 times and round final dimensions to 0.01 mm | Remove duplicate production integrals and searches. Retain explicit scalar conversions and parity-tested search rules behind the domain evaluator |
| `App.js` lines 513–655, `ProfileWorkspace.jsx` lines 19–74 | Recompute construction, brim, percent and optional line independently. Repeated ordered calls can hit a one-key array cache. Default/legacy repeatedly rebuild. Preview multiplies brim inline | Read one evaluation per context through `domain/geometrySelectors.js`. Distinguish target, geometric brim, percentage convention and historical usable. Diagnose the first failing stage |
| `utils/vesselCapacity.js` · `getDefaultCupFillLine`, `utils/customProfileCapacity.js` · `getCustomProfileFillLine`, `utils/revolvedProfileVolume.js` | Both rebuild the cavity, reintegrate full brim, bisect cumulative positive-y volume 60 times and interpolate one radius | Keep `getRevolvedProfileVolumeMl` for historical profiles. Project `getFillLineForProfile` lazily over that evaluated inner profile using the known brim. Remove source-based line helpers from production. Never use on a complete return |
| `components/ProfileEditor.jsx` · `sourceChanged`, `inspected`, `publishModel`, `onDone` | Immediate validity and local anchor undo/redo. Initial/validity transitions publish immediately, other changes on a 120 ms interval. Actual edit with initial x=0 promotes a legacy draft. Unchanged/fully undone retains interpretation | Retain local editing, promotion, IDs, handles and cadence. Publish inspection plus source revision. Apply the latest model even before a timer fires. Validate separately from downstream support |
| `components/ProfileWorkspace.jsx` · `initialModel/previewModel`, `candidate`, `publishDraft`, `lastValidPreview` | Resamples after editor inspection. Complete preview takes drawn H/Ø, legacy keeps H and fits rounded Ø. Candidate built before dormant publication. Extra ref retains old dimensions and line | Construct draft source and dimensions without a second physical path. Consume the draft owner's freshness metadata only. Keep memoized viewport and fixed readout regions |
| `components/ProfileGeometryDiagnostics.jsx` · `inspect` | Development-only 150 ms overlay with 5,000 sample cap, y negation without standing shift, raw untrimmed left offsets and reduced intersection/clearance budgets | Keep clearly separate and compiled out of production. It cannot authorize material, Apply, or volume |
| `App.js` · `beginProfileTransaction/handleProfileFromEditor/commitDirectDesignChange`, Cancel | Resamples latest model (old path-string fallback), fits dimensions as in preview, recomputes target, identifies editor, updates document, commits once, returns to 3D. Cancel drops transaction and unmounts | Reuse draft preparation with final canonical IDs. Validate exactly what will be installed. Publish current once on success. Keep draft open on failure. Cancel leaves current, redo and file state untouched |
| `App.js` · `getProject/currentDesignSnapshot/publishDocumentGeometry/loadProject` and scalar effect | Multiple writers. Reading a history snapshot calls `getProject` which changes the document and publishes. Effect overlays scalar state on the active design. Successful open increments session | Make document/design publication a single action. Separate read-only snapshots and view/appearance updates. Reset pending work, history and diagnostics on successful session replacement |
| `utils/wareDocument.js` · `readProject/validateDocument/documentToState/updateDocument/identifyEditor`, `utils/saveLoad.js` · `serializeProject/deserializeProject` | Strict Ware v1, migrates Vessel 1–6, old brim target × fill/100 unless already usable. Rehydrates display points, keeps dual sources, conflict and migration. `updateDocument` clones, serializes, compares source JSON and validates both old and new documents | Keep schema, metadata, identities, active placement, colours and exact sources. Full validation at file boundaries, focused validation on edits. Avoid whole-document rebuilding and source comparisons per tick |
| `components/ProjectFiles.jsx` · `loadFile/open/handleUpload/save` | Validate before adoption, native handle or download, migration Save As and protected original, conflict notices | Continue snapshot-at-click semantics. No automatic resize or save on reopen. Preserve document, selection, destination, session and history on load failure or cancellation |
| `domain/designHistory.js`, `App.js` · `begin/commitParameterTransaction`, `undoDesign/redoDesign/applyDesignSnapshot` | Per-design bounded 100-entry before/after snapshots, no-op suppression, new edit clears redo, native input and editor shortcuts separated. Current restore republishes then sets scalar mirrors | Keep authored snapshots only. Scope stacks to document session. Restore source and target exactly, invalidate as needed, never resolve an edit or feed measured capacity back during restore |

### Rendering and lifetime

| Current entry point | Work today | 3b responsibility |
|---|---|---|
| `components/Cylinder.js` · presentation effect | Without a result, rebuilds lathe via `createCustomCupLatheProfile` or default. Legacy filter takes absolute input x and caps path at 400. Exceptions or fewer than three points can substitute the default | Always pass an explicit result or null, eliminate physical helper imports and fallback. Decide legacy display sampling parity above 400, since the new path bypasses that cap. No decimation of ordered traversal |
| `components/ContainerSVG.js` · `getSideProfileScale/buildSideProfilePath` | Reconstructs from `strokeWidth` as thickness when unadapted. Uses y down, mirrored paths, open stroke or filled closure and exact dashed fill diameter | Same result as Cylinder. Remove reconstruction and thickness-as-stroke coupling. Keep zoom, colours, aspect fit, bottom datum, mirroring and explicit open/closed distinction |
| `rendering/derivedGeometryAdapter.js` · `prepareDerivedGeometry/boundaryTraversal`, `utils/orderedLatheGeometry.js` | Reads selector output. Traverses declared indices, rejects malformed chains and negative radii. Ordered lathe traverses again, filters collapsed triangles. Arrays follow path order | Validate on projection and surface adapter errors. Never infer caps from array order. Reuse validated traversal where measured. Distinguish an adapter rejection from physical failure |
| `components/DimensionOverlay.jsx`, `utils/dimensionLayout.js`, `utils/cameraView.js` | SVG uses viewBox placement, 3D projects per frame and positions Ø at widest exterior. Old framing generally uses H/Ø and −H/2 | Label measured authored extent only. Fit drawable bounds and centre. Test SVG overlay pixels against viewBox after reopening at a different viewport. Suppress stale overlays and their controls |
| `rendering/vesselScene.js` · `createVesselScene/disposePresentation`, `rendering/technicalStippleMaterial.js`, `technicalStippleScale.js` | Persistent scene, camera, controls, RAF and observer per mounted Cylinder. Group, edges, lights setup, noise, technical passes and stipple run on display data. 128-point fill ring inset 0.05 mm | Replace presentation only as required. Keep geometry identity stable during orbit, zoom and stale repeats. Preserve growth fit, draft view, ordered underside orbit, stipple scale and disposal. A view/editor switch currently unmounts the main viewport |

## 7. Proposed ownership and failure contract

### One publication boundary

1. **Current.** Keep the validated active design in the canonical document, with
   view state separate. Bootstrap one stable design/session before the first
   visible evaluation. A single install operation in `App.js` accepts successful
   initial creation, edit, Apply, import, reset, restore or load. Resolve active
   placement once, check the expected session/design/revision, update document,
   transaction and publication together. Read inspector fields from that
   publication. Eliminate the overlapping scalar effect and `getProject` side
   effects. Appearance changes still update the design. Saving validates and
   reads a snapshot. It must never recalculate or replace a target.
2. **Publication and demand.** Keep `domain/geometryOwnership.js` lazy.
   `publish` copies and freezes domain-only data. Exact repeats reuse the
   snapshot. Design changes advance revision. Interpretation, samples,
   legacy precedence, anchors/handles/segment identities, H, Ø, t, rim, fill
   and options invalidate geometry. Session/design changes clear retention too.
   Target, appearance, mirror and locks can reuse the physical result when the
   geometry inputs are unchanged. Keep conservative fill invalidation initially.
   View, zoom, camera, resize, draw mode, hover and diagnostics visibility do
   not publish geometry. No historical geometry cache.
3. **React.** `hooks/useGeometryOwnership.js` currently returns a reactive
   snapshot plus a stable callback reading a mutable latest owner. Calling it
   from render can read a different revision or retain speculative draft data.
   Add an explicit demand operation at the action/publication boundary, outside
   render and state updaters. When visible or needed for a decision, evaluate
   once and expose one immutable {snapshot, evaluation} pair through React state.
   For deferred work show pending, accept only a matching session, design,
   revision and geometry revision, and discard superseded work. Use `null` for
   no drawable. `undefined` opts back into the old constructors today. Make
   initialization and cleanup idempotent under `src/index.js` StrictMode.
4. **Source preparation.** Separate bounded authoring inspection from physical
   derivation. Share the sampler, unscaled bounds and provenance within a
   revision. An internal immutable preparation keyed by exact source and
   segment identity can be reused for solving and drafting. Do not accept
   arbitrary point arrays from React as a second source, cache by viewport
   resolution or put samples in the document. Keep authoritative physical
   validation after scaling. Avoid a circular dependency in which measured
   H/Ø feeds an effect that sets H/Ø and publishes again.
5. **Draft.** Create one owner per editor lifetime keyed to the opening
   session/design. Immediate source validation gates editing and Apply, while
   expensive publication follows the existing cadence. Publish invalid states
   too. Only an invalid/invalid-input exterior may retain the previous evaluated
   drawable within that draft. Use `preview.geometry` for drawing only and
   `preview.freshness/sourceRevision/currentRevision` for labelling. Hide
   numbers, fill, and dimensions on retention, including Cylinder's internal
   overlay. Valid exterior-only replaces an older solid immediately. Unavailable
   without a retained drawable clears the presentation. Keep the viewport
   mounted where possible. Cancel/unmount releases the owner, timers and pending
   responses. No current-design or candidate retention.
6. **Apply and identity.** Synchronously prepare the latest live model, reconcile
   IDs once by surviving directed anchor pair, and evaluate the proposed canonical
   source even when the preview lags. `ProfileEditor` currently spreads old
   segments across splits/deletions. The sampler allows missing anchor IDs as
   wildcards. Omit uncertain draft IDs and re-identify new adjacency exactly
   once. `App` and `sourceFromState` can currently issue different new IDs.
   Ware v1 has no `profile.id` despite the draft copy of that field. Never use
   it as a key. Keep untouched/undone interpretation and handles, including
   preserved legacy display samples. Separate a deliberate curve replacement
   from a fitted preview, mirror toggle or unchanged conflict. When the draft
   previews alternate legacy curves, disclose the change before replacement.
   Preserve established default-to-complete drawing semantics, including the
   effect of a nonzero rim. Validate document minima (0.001 mm for H/Ø/t)
   before closing. A supported exterior can be applied without a cavity.

### Stage-aware presentation

Use `selectDrawableGeometry`, `selectGeometryMeasurements`,
`selectGeometryAvailability`, `selectWorkingVolume` and
`selectVisualFillGeometry`. Drive inspector, footer, warnings, overlays and
solver eligibility from the same current evaluation. Show the first limiting
stage and reason, even if downstream fields only say `not-evaluated`.

| Evaluated state | Draw and label | Volume and controls |
|---|---|---|
| Missing/invalid physical exterior, unverified incomplete analysis | No fabricated object or measurement. Keep source recovery. Only invalid draft retention as above | No actual volume or solve. Reject invalid Apply |
| Valid exterior, material unavailable/unsupported/incomplete | Current open curve/surface, authored dimensions, specific thickness/construction warning | Null brim and working result. Retain target intention. Permit source, size and repair edits |
| Supported material, unresolved cavity/opening/spill or failed 1e | Keep the closed material and dimensions. Distinguish ambiguous cavity from integration failure | No inferred capacity, line or target-dependent solve |
| Resolved complete | Declared material, authoritative dimensions and separate opening/spill data | Geometric brim and optional percentage convention. `usableMl=null`. Withhold visual fill |
| Default/legacy | Preserve historical section and labels. Show any adapter rejection explicitly | Historical finite brim and usable volume. Lazy line only for fresh valid geometry with positive capacity |

Absolute height is maximum exterior y minus standing y. Terminal elevation
references the final authored point, including a return below the maximum.
Opening describes a classified aperture with actual terminal closure stored
separately. Spill is the physical escape threshold under the supported gravity
model. Derived overshoot, display roughness and projected screen bounds cannot
change authored dimensions.

For complete sources retain persisted `dimensions.volume` and `volumeMode='usable'`
for compatibility. Present it as **target working volume** pending wording
approval. Show **geometric brim at spill** and **working volume at p% of brim**
separately. `targetWorkingMl` is calculated from the actual brim, distinct from
the stored target. Surface any mismatch on reopening. Do not silently resize
or rewrite existing designs. An explicit `options.capacity.fillHeight` is a
physical y, possibly clamped to `heightUsed`, yielding sublevel volume only.
It cannot supply a fill line or usable volume. Preserve the saved show-line
preference but explain and disable it for complete designs. For default/legacy,
the adapter currently has no `fill.visualGeometry`. Memoize one projection by
geometry identity and percentage on demand and pass it identically to both
views. Never derive fill for trials or retained geometry.

### Candidate evaluation and the seven intentions

Keep the [Step 2A relationships](WARE_STEP_2A.md). Use the selected design's
immutable base for `createSolverCandidateEvaluator`, one evaluator per edit or
solve. Every patch includes **all** trial changes, including wall, rim and fill.
No trial inherits the preceding trial's patch, changes current/draft, allocates
renderer resources, persists data or enters history.

| Intention | Preserve |
|---|---|
| Height / diameter | Default holds target, clamps H to at least t+0.1 or Ø to 2t+0.2, solves the other. Custom holds the other when unlocked or derives it from the source ratio when locked. Recompute custom target from available working volume, floored at 1 mL. Preserve prior intention on unavailable |
| Target | Both dimensions scale at their current ratio, respecting existing default minima. Required brim = target × 100 / percentage |
| Thickness / rim | At fixed target scale both irrespective of custom lock. If current or proposed ordered capacity is unavailable, allow the direct construction edit without solving. Keep target while unavailable, recompute on direct recovery |
| Fill percentage | Clamp per existing UI, store the new percentage and scale both to preserve target. Guard the same availability as target edits |
| Proportion lock | Unlock changes preference only. Relock custom restores source aspect at current H and updates target when possible. Default has no exposed lock |

- Use current evaluation for current availability and at most one distinct
  proposed preflight per patch. For custom direct, import and Apply edits,
  compute the intended target from the proposed geometry before committing.
  Avoid another solve driven by that target update. An accepted result gets
  its own current publication. A candidate cache must never become a global
  source of truth.
- Keep existing scalar searches, with bounded expansion, finite positive
  dimensions, known supported endpoints and explicit failure. Search around
  the supported starting scale in the required direction. Never evaluate
  invalid zero scale as a shape or classify missing results by arithmetic.
  A missing endpoint cannot establish a bracket. Stop on a gap inside a
  bracket, contradictory sampled ordering, ambiguous status, budget exhaustion
  or lack of progress. Do not promise global monotonicity or jump to another
  branch. Surface a specific failure and leave the last committed design intact.
- Check the exact rounded 0.01 mm candidate again. Track the measured residual
  after rounding and compare against an approved, dimension-resolution-aware
  tolerance. A practical test is to bound rounding error using supported
  neighbouring quantized values around a converged **continuous** solution.
  Reject unsupported or grossly mismatched results like the 9 mL probe. Keep
  the Step 0 0.2 mL allowance local to those modest fixtures. Do not impose
  it globally or loosen exact historical parameter expectations.
- Retain existing iteration counts for compatibility until parity is proved.
  For ordered searches stop when convergence and the rounded result are
  determined, with a hard trial/work limit. Debounce or coalesce continuous
  requests, never the final pointer/key release. Associate asynchronous work
  with transaction and request IDs as well as session/revision. A newer edit,
  Cancel, undo or replacement document must invalidate late completions.

## 8. Performance and regression budget

Local arm64 Node/Babel, synthetic inputs, elapsed milliseconds from
`performance.now()`. Median of 15 after three warmups, last column seven
batches after two warmups. Fixed source with changing H and Ø together.
Owner change includes publication, evaluation, diagnostics and freezing.
Target-only republishes a different target at fixed geometry and evaluates,
with the same physical object and no new derivation asserted. Document cost
is one `updateDocument` with one active design. Mesh cost is adapter + ordered
lathe and disposal at Cylinder's sector count. These are independent probes,
not additive frame times. No React rendering, browser layout, GPU, edges,
composer, file I/O or manual gesture timing is included.

| Input | Samples | Old brim | Unified derivation | Owner change | Target only | Document | Mesh | 60 candidate evaluations |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Step 0 default | generated | 0.001 | 0.005 | 0.025 | 0.012 | 0.011 | — | 0.88 |
| Step 0 legacy | 3 | 0.020 | 0.034 | 0.066 | 0.022 | 0.014 | — | 2.77 |
| Segmented waist A | 6 | 0.028 | 0.129 | 0.177 | 0.024 | 0.023 | 0.32 | 5.55 |
| Smooth waist A | 196 | 2.761 | 1.573 | 2.560 | 0.492 | 0.641 | 2.95 | 150.85 |
| curvedRecessEditor | 198 | 0.585 | 1.944 | 2.858 | 0.470 | 0.624 | 3.36 | 149.67 |
| Sampled bowl | 257 | 0.027* | 1.339 | 2.645 | 0.663 | 0.228 | 4.64 | 164.81 |
| Sampled bowl | 1,025 | 0.055* | 8.272 | 13.618 | 2.960 | 1.192 | 21.51 | — |
| Sampled bowl | 4,999 | 0.236* | 75.683 | 100.790 | 14.857 | 6.566 | 31.47 | — |
| Sampled bowl | 5,001 | 0.248* | 0.322* | 4.909 | 3.091 | 5.491 | 20.83 | — |

Asterisk marks a path returning no capacity. Bowl samples are
`(40u,40u²)`, u evenly spaced from 0 through 1, H40 Ø80 t2. At 5,001 the
material budget stops work early, leaving an exterior. Candidate batches use
one fresh evaluator, dimensions multiplied by `1 + 0.0005j` for j=1…60, fixed
wall and rim. This measures changing trial cost, not a complete solver or its
eventual iteration count. The matched old 60-call runs were 0.56, 157.03 and
38.94 ms respectively on segmented waist, smooth waist and curved recess.
The first two unified batches resolved all trials, the last only 26. A simple
constructor substitution can therefore be expensive even when one preview is fast.

**Where to spend work first**

- Exact-repeat `evaluate()` returns the same evaluation. A changed target still
  copies and compares source and `freezeResult` walks already-frozen geometry
  again in the evaluation wrapper. Even without rederivation this cost reached
  14.86 ms. Reuse trusted immutable subtrees and fixed-source preparation within
  one owner. Avoid recloning the base for every trial and walking diagnostics
  twice. Preserve isolation, ownership and bounded memory. Profile before
  introducing an alternate execution environment.
- `updateDocument` calls `documentToState(previous)` and `validateDocument`
  across all designs. It serializes and resamples even on ordinary App parameter
  edits, contrary to the old hot-path assumption. Direct snapshots can add
  another pass. Use structural sharing for already validated active edits.
  Account separately for `profilesAgree` (potentially quadratic), history clones,
  immediate editor inspection, preview sampling and large development logs.
- Coalesce changed inputs, avoid re-evaluating the hidden committed view during
  a draft and keep graphics dependencies narrow. Avoid repeated indexed traversal
  and Vector2 allocation where profiling warrants it. Presentation effects still
  rebuild meshes and technical passes on appearance changes. The 160,000-vertex
  target is soft. A 120,000-point open exterior at the 12-sector minimum can
  allocate 1.56 million positions before edges and other buffers. Never trade
  source fidelity for the appearance of a faster benchmark.

**Proposed acceptance criteria, to measure on agreed browser hardware**

1. Instrument publications, physical derives, trial counts, solver residuals,
   input-to-visible latency, frame times, mesh lifetimes and memory. Require
   one current/draft physical derive per demanded changed geometry revision,
   shared across consumers, zero new derives for repeated reads, save, orbit,
   zoom, resize, mode, colour or target-only publication. A solve that actually
   changes dimensions is a different revision. Zero trial meshes/history entries.
2. Compare matched sessions at both checkpoints with the candidate build.
   For the ordinary 3–257 sample cases target p95 main-thread work under
   50 ms per visible update across at least 30 changes. Retain the 120 ms draft
   cadence with immediate validity feedback and aim for ≤170 ms p95 from input
   to settled preview. Track dropped frames against the 16.7 ms budget at
   60 Hz during orbit. No scene recreation or geometry work on orbit.
3. Avoid a synchronous 150+ ms solve per slider tick. Target ≤50 ms blocking
   work per slice and ≤250 ms p95 to settle ordinary solves after release.
   If this fails, stop activation and review bounded scheduling or worker
   isolation with cancellation. A timer cannot interrupt a single long derive.
   Test 1,025, 4,999, 5,001 and 10,000 points and the high sampling limit
   separately. Preserve every source point, explicit pending/incomplete states,
   final edit and recoverability. Upper-budget latency remains unaccepted.
4. After 20 editor open/close and mode cycles, no growing live canvas, observer,
   RAF, event listener or GPU-resource counts after cleanup. Retention is bounded
   to one current result, one draft plus its last drawable and one current trial
   per active solve. Check the browser heap after settling, not just JS timings.

## 9. Implementation plan for 2C.2b.3b

**Recommendation for the next authorization** — start with steps 1–2, keeping
the present production paths active. Review their evidence
before committing to the activation scope. Steps 3–6 form one coordinated
release. No partial production flags per renderer, profile, or measurement.

### 1 · Establish the differential tests first

- Add the recipes above to `src/testFixtures/ordered/integrationProfiles.js`
  and a proposed `src/domain/geometryIntegration.test.js`. Pin the 12 rows,
  the signed-volume check, closure roles, source IDs/intervals, mirrored SVG,
  finite lathe, near-level ambiguity, steep miter and all section 5 sentinels.
  Include the smooth waist with lead-in and the cubic starting at the foot.
  Sweep heights in both directions, test returns, flare overshoot and nonzero
  rims. Record old behaviour separately from new physical expectations.
- Extend `src/domain/deriveDesignGeometry.test.js` and `geometryOwnership.test.js`
  for stage reasons, legacy zero, stale metadata, failed and repeated
  publications, dense inputs, source changes, isolated patches and final
  capacity authority. Add negative tests to `src/domain/parameterEditing.test.js`
  for the false solution, bracket gaps, impossible targets, rounded support loss,
  repairs and failed transactions. Keep the 114 exact cases intact.
- Reproduce the UI sequence in `src/OrderedProfileWorkflow.test.jsx` and
  `src/ParameterEditingWorkflow.test.jsx`. Add same-ID history isolation,
  late import, rejected text, malformed open, conflict preservation, new
  adjacency IDs, unchanged/undone legacy drafts, Apply before timer, rapid
  Cancel/re-entry and invalid/recovery. Capture baseline CPU and browser
  measurements. Keep `GeometryOwnershipWorkflow.test.jsx`'s dormant-owner
  assertion until the coordinated switch.

### 2 · Resolve release gates without wiring production consumers

- In `src/domain/deriveDesignGeometry.js`, `geometrySelectors.js` and
  `src/rendering/derivedGeometryAdapter.js` specify the validation boundary,
  legacy compatibility, flag authority, first-failure messages and projection
  of historical lines. Pin a drawable outcome for accepted sources and an
  explicit rejection for malformed boundaries. Preserve existing open designs.
- Require a separate decision and verified numerical treatment of the 1e
  adjacent-level case in `src/utils/orderedCavityCapacity.js` and its tests
  before relying on ordered scale solves. Require a coverage decision for
  short edges and dense profiles. Any material algorithm change needs its own
  approval and tests. Do not quietly include offset or rim work in integration.
- Agree on labels, support losses, tolerances and latency gates below. If a
  required preservation case fails, hold activation. Retain the previous build.

### 3 · Prepare shared evaluation and edit boundaries

- In `src/domain/designProfile.js` share source inspection with the sole
  derivation path. In `geometryOwnership.js` and `src/hooks/useGeometryOwnership.js`
  implement revision-matched demand, immutable reuse and context disposal.
  Instrument cache hits and expensive traversals. Keep candidate diagnostics
  independent of current and draft.
- Factor the existing scalar searches into a small proposed
  `src/domain/capacitySearch.js` accepting candidate evaluation. Connect
  `parameterEditing.js` to the full validated source, implement the section 7
  failure rules and distinguish direct repairs from solves. Test against all
  recorded states and candidate costs before enabling controls.
- Prepare `src/utils/wareDocument.js` focused validation and canonical ID
  handling, and a single App install path. Keep `saveLoad.js` format stable.
  Verify no inactive design access on live ticks and no history, view or
  session data in persisted geometry.

### 4 · Switch all callers together

- `src/App.js` uses one published current design for bootstrap, seven edits,
  reset, import, Apply, load, save, undo/redo, inspector and both main views.
  `components/SliderWithInput.js` handles disabled and rejected values.
  `SVGImporter.js` guards asynchronous results. `ProjectFiles.jsx` retains
  protected originals. Scope history and transactions to the session.
- `components/ProfileEditor.jsx` and `ProfileWorkspace.jsx` use latest-model
  Apply, separate draft publication and freshness-aware rendering. Wire
  `Cylinder.js` and `ContainerSVG.js` to the same contract for every kind,
  with explicit unavailable results, stable display dependencies, historical
  fill projection and stale suppression. Retain scene and camera ownership.
- Remove superseded physical imports, default catches, duplicated capacity
  loops, old custom dispatch and legacy render-time construction from live
  code. Remove production reachability of `orderedVesselGeometry.js`. Keep
  default/legacy geometry and selected scalar conversions behind the shared
  domain boundary. Verify imports statically and with spies that fail on any
  bypass. No shadow calculation in ordinary rendering.

### 5 · Verify the release candidate

- Replace the dormant-constructor sentinel in `src/GeometryOwnershipWorkflow.test.jsx`
  with per-owner derive counts, identity, mode, interaction, load and cache
  assertions. Update source-prop mocks in `ProfileEditing.test.jsx`,
  `OrderedProfileWorkflow.test.jsx`, `ParameterEditingWorkflow.test.jsx`,
  `Step0Baseline.test.jsx`, `ProfileLimitsWorkflow.test.jsx` and
  `components/ProfilePreviewStability.test.jsx`
  to inspect actual published results. Replace the old “reversal is unavailable”
  UI fixture with a genuinely unsupported one. Keep old flat-floor and return
  assertions in `utils/orderedExternalProfile.test.js` scoped to historical
  comparisons. Test that previously unsupported reversals now resolve.
- Extend `src/rendering/derivedGeometryAdapter.test.jsx`, `vesselScene.test.jsx`,
  `components/ContainerSVG.test.js`, `utils/cameraView.test.js` and
  `dimensionLayout.test.js`. Include real ordered traversal, roughness isolation,
  retained/cleared output, overshoot, malformed edges, signed legacy rim,
  dense historical display, line visibility and StrictMode resource disposal.
- Run `ProfileLimitsWorkflow.test.jsx`, `domain/designHistory.test.js`,
  `utils/wareDocument.test.js`, `utils/saveLoad.test.js` and both ProjectFiles
  suites. Verify exact source round-trips, migration Save As, failed actions,
  session reset, inactive designs, conflict, colours and no derived data.
  Run focused suites first, full CI with the 15 s timeout, explicit changed JS/JSX
  lint, production build and diff checks. Repeat section 8 on real hardware.

### 6 · Manual acceptance and rollback

- Compare default, editable legacy, sampled legacy, the 12 primary cases and
  adverse cases in 2D and wireframe, solid and technical 3D. Inspect from below
  and above. A follows the foot, B closes only to the axis, C has an open
  mouth and normal cap, horizontal retains its ledge, D has a visible return.
  Check section/mesh agreement, spill vs endpoint, labels vs overshoot,
  ordered fill suppression and legacy line agreement at low, 90% and 100%.
- Orbit, dolly, Default/Top/Fit and resize while editing. Check growth fit,
  underside orbit, fixed panes, valid → invalid → valid, supported → exterior
  only, ambiguous cavity and budget exhaustion. No camera jump within a mounted
  viewport, stale line, unexplained disappearance, default flash or duplicate
  canvas. Inspect stipple, edges, lighting, roughness, opacity and user colours.
- Exercise continuous edits, rejected solves, target retention, repairs,
  local undo, Apply/Cancel before the next preview tick, one global undo/redo,
  SVG import, protected Save As, reopen at different viewport and same-ID
  replacement. Compare the actual manual vessels when available with permission.
  Record visual sign-off separately from test and performance results.
- **Rollback** if a source is lost, any consumer disagrees, solve residuals or
  responsiveness fail, or visual acceptance regresses. Withdraw the entire
  coordinated change and redeploy the verified pre-activation build (currently
  `41e28d4`). Verify the original fixtures, target, source, history and reopen
  on copies. No schema rollback or file rewrite. Earlier geometry may display
  different capacity for the same saved dimensions. Preserve those dimensions
  and targets. Never use a per-design fallback to mix versions.

## 10. Decisions for review and verification record

**Required before activation**

1. Accept or defer use of the existing straight normal cap, including overshoot,
   different brim values and an escape aperture wider than the terminal throat.
   The audit recommends displaying the distinction and preserving saved targets.
2. Confirm the ordered working-volume convention, labels and withholding of
   ordered fill, and agree residual tolerances and failure feedback for sizing.
   Keep historical default and legacy semantics.
3. Decide whether reduced material coverage on formerly supported short-edge
   or dense designs is acceptable. Recommend holding the release if preservation
   cannot be demonstrated. Resolve exact-axis eligibility, signed legacy display
   and unchanged dual-source Apply explicitly. Approve any separate geometry
   investigation on its own merits.
4. Confirm representative hardware and latency targets. Resolve intermittent
   numerical capacity, missing trial handling, stale input/session state,
   coherent publication and real browser acceptance as integration gates.

**Deferred.** General offset-loop resolution, automatic simplification,
additional rim or termination policy, fill connectivity, trapped air, physical
usable volume, manufacturing validation and export, arbitrary constraints,
library adoption (including Manifold/Clipper2), new dependencies, file-format
changes and unrelated refactors are outside this work. No such feature is
needed to explain the four observations.

**Audit checks on 20 December 2026.** The temporary probes described above were
separate from Jest. The focused run covered ordered exterior, material,
classification, capacity, derivation, ownership, parameter editing, ownership
and ordered workflows, preview stability, rendering adapter and scene lifecycle.
It passed **12 suites / 298 tests**. The full
`CI=true npm test -- --watchAll=false --runInBand --testTimeout=15000` run
passed **39 suites / 561 tests with one optional local reference skipped**.
Re-executed the embedded recipe and checked both primary tables against the
code. Local links, table structure and whitespace checks passed. Observed the existing
ReactDOMTestUtils.act deprecation and the Babel probes' outdated Browserslist
notice. The green suite describes the current code, including deliberate
dormancy. It does not cover a production migration. No JS/JSX changes, lint
or application build for this documentation-only task. No GPU or manual
acceptance claimed.

Only this report and the [live handover](CURRENT_STATE.md) are audit deliverables.
The fixture recipes are retained here. No scripts, logs or generated data were
added to the repository. No commit or push. **Stop for review before 3b.**
