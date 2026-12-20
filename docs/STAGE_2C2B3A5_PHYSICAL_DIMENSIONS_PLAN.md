# Ware · Stage 2C.2b.3a.5 · Physical dimensions and sizing

**20 December 2026 · Specification and numerical investigation · Awaiting review**

[Measurement](#1-measurement-contract) · [Evidence](#2-reproducible-measurements) ·
[Inverse sizing](#3-inverse-sizing) · [Precision](#4-precision-and-final-verification) ·
[Controls](#5-parameter-relationships) · [Documents](#6-documents-and-interaction) ·
[Cost](#7-candidate-cost) · [Worker](#8-ownership-and-worker-delivery) ·
[Plan and decisions](#9-implementation-and-review)

## Recommendation

**Measure the complete material first. Solve against those measurements and
verify the exact design that would be saved.** Start with an isolated,
versioned measurement result and tests. The next increment should leave
production callers alone. Treat a physical edit as a request, keep the
construction inputs separate and retain precision through the document.

| Request at 3 mm wall | Construction inputs h × d, mm | Verified overall H × D, mm |
|---|---:|---:|
| Flare, enter nominal 100 × 80 | 100 × 80 | 100.239236 × 80 |
| Flare, achieve 100 × 80 | 99.76019292023437 × 80 | 100 × 80 |
| Lower return, enter nominal 100 × 80 | 100 × 80 | 106 × 86 |
| Same return, change H to 100 keeping D | 94 × 80 | 100 × 86 |
| Same return, achieve 100 × 80 | 94 × 74 | 100 × 80 |

In a [588-request sweep](#4-precision-and-final-verification), 542 results
passed after reopening at full precision. The prototype stopped at a material
failure 45 times and reached its trial limit once. Separately, rounding a
[two-crest profile](#limiting-features-can-change) moved each overall dimension
by less than 0.002 mm and changed brim by more than 26 mL. Size and Volume
each need their own final check.

The [approved decisions](../WARE_STAGE_2.md#approved-product-decisions--20-december-2026)
cover physical authority, Volume and Fill, pre-beta compatibility, performance
and gestures. They supersede conflicting parts of the [editing rules](WARE_STEP_2A.md),
[ownership](STAGE_2C2B1_GEOMETRY_LIFECYCLE.md),
[rendering](STAGE_2C2B2_RENDERING_LIFECYCLE.md) and
[integration proposal](STAGE_2C2B3A_INTEGRATION_AUDIT.md).
One persistent, replaceable worker is the accepted direction.
**All new algorithms, tolerances, lock details and conversion choices below
are proposals.** No activation, permanent prototype, worker, control, schema,
dependency, material or rim change is included.

At `1a2786c`, App still uses the 1C and historical parameter paths.
The [unified constructor](STAGE_2C2A_UNIFIED_GEOMETRY.md),
[geometry hardening](STAGE_2C2B3A1_GEOMETRY_HARDENING.md) and
[bounded solver](STAGE_2C2B3A2_SOLVER_HARDENING.md) supply the isolated
evidence below. The scene and [session fixes](STAGE_2C2B3A3_SESSION_ISOLATION.md)
are active. None of the numbers below demonstrate a live control.

## 1. Measurement contract

### Frames and quantities

Use a single immutable domain result, provisionally `measurementVersion: 1`,
with length in mm, volume in mL and percentage in points from 1 to 100.
Keep this version independent of project format. Each value group carries
its basis, frame, availability, limiting stage and reason. Include the
source interpretation, derivation version, options and owner revision
references with the result. Missing quantities have null values.

1. **Source.** Preserve editor coordinates, handles, stable IDs, original
   order and interpretation. For an ordered editor sample in drawing space,
   subtract the explicit axis from x and negate y. Ordered point arrays
   already use radius and y up. Record the source minimum y, vertical span
   `e` and maximum radius `R` before scaling. Keep source units and transform
   provenance. Never sort ordered traversals or move the axis to the leftmost
   wall point.
2. **Construction.** Lowercase `h,d` are the stored scaling inputs. For an
   ordered profile, [the existing transform](../src/utils/orderedExternalProfile.js)
   gives `r = x d/(2R)` and `y = (yUp − minYUp) h/e`. Require positive
   finite spans. Measure the validated scaled exterior independently.
   Record its radial and vertical bounds, span, twice maximum radius, first
   point, terminal and widest positions. Exterior zero is its lowest plane.
   Keep the mapping back to the source. Legacy scaling has a different
   origin, described below.
3. **Material.** With the axis fixed and the vessel upright, scan the whole
   validated material section in that same frame. Let `b = min y`,
   `u = max y` and `m = max r`. The physical standing plane is `y = b`,
   overall **H = u − b** and **D = 2m**. Include exterior, interior, all
   joins, caps, rim closures and any other material. A point contact counts.
   This measures extent and makes no claim about stability on a table.
4. **Physical frame.** Use `z = y − b`, inverse `y = z + b`, radius
   unchanged. Keep both elevations and the datum with every feature. A
   drawing can map to `screenY = baseline − scale × z` and mirror `±r`.
   Place height witnesses at `0,H` and diameter witnesses at `±m` on a
   true widest run. Apply the same transform to section, lathe placement,
   guides, overlays and any available liquid geometry. Preserve native
   coordinates for construction and integration. A translation changes no
   volume, thickness or relative separation. Never write it into the source.
5. **Terminal, opening, spill.** Keep the final authored exterior point
   `(rT,yT)` and, when possible, `zT`. Keep the classified opening kind,
   radius, disc centre, crest, radial segment and terminal closure references
   separately. Record spill criterion, crest witnesses, `ySpill` and
   `zSpill = ySpill − b`. The escape aperture can be wider than the throat.
   Never infer spill or opening from the endpoint, widest radius or top.
   A resolved spill survives an integration failure.

The [classifier](../src/utils/orderedCavityClassification.js) currently
computes `spill.heightAboveStanding` from **exterior** standing Y. The
lower return gives `height = heightAboveStanding = 63` at h60, yet stands
at −3. Physical spill is **66**, terminal elevation **3** and opening radius
**17**. Keep the old coordinate explicit inside the domain and project once
into named physical fields. A blind alias or a second subtraction is wrong.

### Evidence for extrema

For today's [piecewise linear section](STAGE_2C1D1C_MATERIAL_SECTION.md),
each edge is linear in r and y. Its extremes occur at vertices, with the
whole edge tied if constant. Accumulate bounds in the current domain pass
over the supported, finite, connected, closed boundary. Require valid indices,
full coverage, nonnegative radii and the established material checks.
Never derive dimensions from a cavity, sampled display, tessellation, strokes,
roughness, fit box, shader displacement or a retained mesh.

- Record each exact extremal vertex and contiguous tied edge run, including
  wraparound. For the widest positions retain disjoint y and z intervals and
  isolated points. For a single label propose the midpoint of the first
  maximal run in declared traversal order, or the first isolated maximum
  if encountered first. Report other ties. Near-equality can aid label layout
  but must never change a bound or bridge a gap.
- Carry component, vertex and incident edge indices, roles (`exterior`,
  `interior`, `rim-closure`, `axis-closure`) and source references. Link
  joins to both contributing edges. Preserve sampled point indices or Bézier
  segment/anchor IDs and `t0,t1` through the existing provenance. Closures
  can have null source indices. Attach adjacent references and construction
  roles without inventing authored segments. Keep the extremum's feature
  distinct from the cavity's wetted edges.
- Full results can reference the boundary by index. Trials need only scalar
  bounds, availability and compact feature/branch references. Rebuild full
  witnesses on acceptance. Future analytic arcs or curves require endpoints,
  interior stationary points in both coordinates and flat intervals over
  their true domains, with certified error bounds where necessary. Union
  every validated material component. Withhold authority if coverage is
  incomplete. Today's curve evidence is for Ware's sampled construction.

### Availability by stage

| Current evidence | Measurement and permitted use |
|---|---|
| Valid material, resolved cavity and capacity | Authoritative H,D, standing and witnesses. Publish terminal, opening, spill, brim and working values on their own evidence. |
| Valid material, unresolved cavity | Keep H,D, drawable and terminal. Withhold unresolved opening, spill and capacity. A size-only request can succeed. |
| Valid material, classified cavity, exhausted integration | Keep H,D and classification. Withhold brim and Volume. Reject a hard capacity constraint. |
| Valid exterior, unsupported or incomplete material | Show **Exterior only** with measured exterior size, terminal in exterior coordinates and reason. Keep editing and explicit construction repair available. No physical size, physical datum, implied closure or solved overall request. |
| Incomplete exterior validation, invalid or malformed input | Distinguish pending, budget exhaustion and invalidity. No certified current size. Expose the first diagnostic and any safe editing information. |
| Generated or legacy material without validity evidence | Keep nominal inputs, available source information and clearly identified generated bounds or historical calculations. No physical certification until the applicable contract passes. |
| Pending or stale preview | Show checking or last valid with its originating revision. Suppress stale dimensions as current, stale liquid and successful-Apply claims. Never substitute a default. |

Current, draft and candidate use the same formulas and stage gates. A fresh
valid exterior supersedes an old closed preview. A drawable failure after
valid derivation is a presentation error and cannot change the numerical
outcome. Keep availability independent in both directions.

## 2. Reproducible measurements

### Setup

Verified `feature/ordered-profile-geometry` at
`1a2786c5d11981e97067bc1d32d00f5c4e50b75c`, after `05330a0` and
`9f8d9f7`. HEAD and the local tracking ref for
`origin/feature/ordered-profile-geometry` were 0 ahead / 0 behind.
No network refresh. Preserved the root README edit and untracked
`AGENTS.md`, `WARE_GEOMETRY_RD.md` and
`docs/STAGE_2C1D1B_OFFSET_ENGINE_PROPOSAL.md`.

Temporary Node 22.16.0 scripts outside the checkout used installed Babel
CommonJS transforms with project configuration disabled. Use
[the integration fixtures](../src/testFixtures/ordered/integrationProfiles.js)
and [deriveDesignGeometry](../src/domain/deriveDesignGeometry.js).
Synthetic inputs only. Start with `sampleDesign(points)`, complete exterior,
t = 3 mm, rim = 0, Fill = 90%, stored target 100 mL and default stage options.
Set `dimensions.height,diameter` for each trial. Points below are `[r,y]`
pairs converted to `{x:r,y}`. Retain order. Use h = source span and d = twice
maximum radius unless varied.

| Short name | Source or recipe |
|---|---|
| Straight, recess, projection | `underside(z)` with z = 0, +6, −6. Projection raises the remaining points by 6. |
| Inward | `inward(0,q)` for q = +8, 0, −8 and limit cases. Shoulder (32,60), terminal (20,60+q). |
| Waist | `smoothWaist(6)` editable with two cubics and 196 samples |
| Bowl n | `u = i/(n−1)` for i = 0…n−1, `(40u,40u²)`, **t = 2** |
| Flare | (0,0) (32,0) (40,60) |
| Down wall | (0,0) (20,0) (20,60) (40,60) (40,20) |
| Lower return | Down wall with last point replaced by (40,0) (30,0) |
| Sloping return | Down wall with last point replaced by (30,0) |
| Shelf | Lower return with last two points at y = 3 |
| Wide foot | (0,0) (43,0) (43,10) (20,10) (20,60) (40,60) (40,25) |
| Two crests | (0,0) (10,0) (10,60) (20,60) (30,40) (40,57) (50,40) |

For the primary cases, independently reduce `material.boundary.vertices`
and compare all four extrema with `material.bounds`. Read the last
`exterior.profile` point, `opening.geometry.radius` and `spill.height`.
For resolved brim cross-check `signedVolumeMl(cavity.boundary)` within
10⁻⁸ mL, including descending edges. This checks integration of that polygon.
It cannot validate the physical model of escape. Checked prepared versus
fresh full results on supported controls. Tables round for reading.

### Forward results

All rows below supported material and resolved capacity. T and spill use the
exterior frame. Add `−b` to each elevation to obtain physical heights. This
repeats [all ten performance examples](STAGE_2C2B3A4_PERFORMANCE_AUDIT.md#why-the-difference-matters)
and adds curved and base cases.

| Source | h × d | T (r,y) | b … u | H × D | Opening r / spill y | Brim mL |
|---|---:|---:|---:|---:|---:|---:|
| Straight | 60 × 64 | 32,60 | 0 … 60 | 60 × 64 | 29 / 60 | 150.598527 |
| Inward +8 | 68 × 64 | 20,68 | 0 … 68 | 68 × 64 | 20 / 68 | 161.962548 |
| Inward 0 | 60 × 64 | 20,60 | 0 … 60 | 60 × 64 | 20 / 60 | 146.442200 |
| Inward −8 | 60 × 64 | 20,52 | 0 … 60 | 60 × 64 | 32 / 60 | 146.556177 |
| Flare | 60 × 80 | 40,60 | 0 … 60.396491 | 60.396491 × 80 | 37.026316 / 60.396491 | 199.630588 |
| Flare | 100 × 80 | 40,100 | 0 … 100.239236 | 100.239236 × 80 | 37.009554 / 100.239236 | 336.638409 |
| Flare | 100 × 133.33 | 66.665,100 | 0 … 100.396481 | 100.396481 × 133.33 | 63.691315 / 100.396481 | 1005.360937 |
| Down wall | 60 × 80 | 40,20 | 0 … 63 | 63 × 86 | 17 / 63 | 54.475217 |
| Lower return | 60 × 80 | 30,0 | −3 … 63 | 66 × 86 | 17 / 63 | 54.475217 |
| Lower return | 100 × 80 | 30,0 | −3 … 103 | 106 × 86 | 17 / 103 | 90.792028 |
| Recess | 60 × 64 | 32,60 | 0 … 60 | 60 × 64 | 29 / 60 | 144.185464 |
| Projection | 66 × 64 | 32,66 | 0 … 66 | 66 × 64 | 29 / 66 | 156.735341 |
| Waist | 60 × 64 | 32,60 | 0 … 60 | 60 × 64 | 29 / 60 | 124.891612 |
| Bowl 257 | 40 × 80 | 40,40 | 0 … 40.895827 | 40.895827 × 80 | 38.211846 / 40.895827 | 88.473046 |
| Sloping return | 100 × 80 | 30,0 | −0.298511 … 103 | 103.298511 × 86.629925 | 17 / 103 | 90.792028 |

### Failures at different stages

- `inward(0,1e-9)` gives H60.000000001 × D64 and, at h100, H100 × D64.
  Both have supported material and `ambiguous / near-level-crest`.
  Neither supplies opening, spill or brim. A tiny positive rise is not a
  reliable tie breaker.
- Flare h60 with `{capacity:{maxSliceVisits:1}}` keeps H60.396491 × D80,
  opening and spill. Capacity is `incomplete / capacity-slice-work-budget-exceeded`.
- Lower return h100, d80, rim 1 gives a valid 100 × 80 exterior and
  `rounded-complete-exterior-rim-not-supported`. Bowl 5,001 keeps a valid
  40 × 80 exterior and `incomplete / section-point-budget-exceeded`.
  Neither establishes an overall dimension.
- `inward(0,−21.6887)` at 60 × 64 is supported. At 100 × 64 material
  fails with `raw-offset-unresolved`. Changing aspect changes the miter.
  A two-point ordered source returns `source-sampling-unavailable`.
  (0,0) (32,32) (32,0) (0,32) at 32 × 80 is rejected with
  `exterior-axis-contract`. Do not promote a raw point span to valid size.

### Default and historical profiles

Read each [Step 0 fixture](../src/testFixtures/step0/README.md) through
`readProject`, changing only the stated inputs on copies. Check Ware JSON
round-trip by deep equality and derive without mutating the document.
Compare generated material bounds, cavity and `prepareDerivedGeometry`.
Here `material.status` is `legacy` even for default. Opening and spill are
`not-evaluated` throughout. These are **generated observations**.

| Fixture at h100 d80 t2 | Generated H for rims 0 / 1 / 3 | Generated D in the same order | Historical brim mL |
|---|---|---|---|
| default.json | 100 throughout | 80 / 80 / 80 | 444.573060 / 444.624734 / 444.729299 |
| legacy.json | 100 throughout | 80 / 79.8 / 79.4 | 340.476874 / 340.221169 / 339.634905 |
| editable.json | 100 throughout | 79.974885 / 79.986852 / 79.991326 | 382.791434 / 384.865970 / 385.256136 |

- [Default](../src/utils/defaultCupProfile.js) has nominal construction
  dimensions and a generated outline, no independent authored path. Its
  `points` cover the section. A valid ordinary cylindrical body with the
  current top construction has a direct inverse after validity checks.
  h10 d80 t12 rim 0 also opens, yields generated span 12, zero brim and a
  drawable. A numerical zero and a valid object are separate assertions.
  Check requested versus effective rim and wall, bore and shoulder limits.
- [Untagged custom](../src/utils/customProfileCapacity.js) uses
  [width-relative scaling](../src/utils/profileDimensions.js) from min x,
  then sorts, merges and samples 64–400 elevations up to the shoulder.
  Keep the original wall and its transformed bounds separately. It is not
  a complete authored exterior. Inspect the whole `latheProfile` for
  generated extent. At rim 0 on legacy.json the separate inner profile
  reaches y100.199007 while material ends at 100. Never use that liquid
  profile as the measuring outline.
- At rim 1 on the same sample, zero-based edges 87→88 and 89→90 of
  `getCustomProfileInterior(points,100,80,2,1).latheProfile` cross at
  (38.904963,99.999838). Both segment pairs straddle the opposite line
  by strict cross-product signs. Top radii are 38.9 and 38.909926.
  The adapter still draws and brim is positive. A second case uses
  default.json with `profile.data` set to points (1,0) (0,1), h100 d40
  t3 rim 1. Historical brim is 22.849287 mL, minimum radius −0.8,
  adapter `invalid-drawable-coordinates`. Never take an absolute radius,
  clamp or reinterpret the source to pass.
- Before physical claims, establish per-generator evidence for complete
  traversal, axis, finite coordinates, closure, simplicity, wall/rim
  applicability and extent. Validate cavity and spill independently for
  Volume. Retain any safely drawable historical preview with explicit
  status. Quarantine uncertain measurements, preserve editability and
  offer reviewed conversion. Any changed construction or reduced support
  needs a separate decision. No new geometric acceptance policy is applied here.

## 3. Inverse sizing

The constructor takes `(source, h, d, t, rim, options)`. It returns
separately available observations `H,D,B` where B is geometric
brim in mL. Preserve every source coordinate and fixed wall/rim input.
Change only the permitted construction parameters and derive again.
Never clip, thin a wall, alter termination, distort a closure or scale
a finished mesh. A valid exterior by itself cannot satisfy an overall solve.

### Reduce the degrees of freedom first

| Known branch or constraint | Smallest useful transformation |
|---|---|
| Exterior witnesses still bound the whole material | Try `h = H*, d = D*`. Accept only after measuring. Straight and the three ordinary inward cases work here. |
| Fixed axial or radial extensions | Subtract the proved allowances on that branch. Down wall `H=h+t, D=d+2t`. Lower return `H=h+2t, D=d+2t`. Recheck support, active features and residuals. |
| One free aspect-preserving scale | Set `(h,d)=s(h₀,d₀)`. Solve the requested scalar quantity on the supported branch. Check any other constraints separately. |
| Fixed input or one eliminable physical constraint | Substitute it analytically. Use direct inversion or a bounded scalar root for the remaining unknown. |
| Two independent overall requests | Start with the requested pair or a correction from the base. Measure both, then use a bounded simultaneous correction if necessary. |
| One physical axis and fixed B or Volume | Use direct cylinder algebra or eliminate one axis where justified. Otherwise use a separately validated two-variable path or return unsupported. |
| More independent requirements than free inputs | Check redundancy and compatibility. Accept an exact compatible candidate only. Otherwise report conflicting requirements before changing anything. |

Here `*` denotes a request. A fixed **construction** dimension can let the
corresponding **physical** dimension drift. For the 100 × 80 physical flare,
holding h ≈ 99.7601929202
while changing d to 120 gives H ≈ 100.11848. To keep H100 with D120,
use h ≈ 99.6412959499. Diameter-only editing can require both inputs.

With a fixed sampled ordered path, fixed t and uniform input scaling,
directions are constant. On an unchanged join and termination branch, points
are scaled source coordinates plus constant offsets. Thus each coordinate
is affine in s. H is the difference of two envelopes and D is twice an
envelope, piecewise affine while those assumptions hold. An active pair of
features can propose a scale. Re-evaluate every extremum and all support
conditions. Independent axis scaling changes directions. Changes to sampling,
joins, eligibility or rim treatment invalidate the shortcut. Scaling t with
the object would solve a different problem.

### The flare estimate

The final segment runs outward by `a=d/10` over rise h. Its inward unit
normal has vertical component `a/√(h²+a²)`. The existing normal cap's
inner endpoint is highest, the foot stands at zero and the terminal is
widest. On this branch

`H(h,d) = h + t a/√(h²+a²)` and `D(h,d) = d`.

For d80, t3, solve `h + 24/√(h²+64) = 100`. At h97 the value is below
100 and at h100 it is above. The derivative
`1 − 24h/(h²+64)^(3/2)` exceeds 0.997 throughout this interval.
Independent Python decimal arithmetic, precision 50 and 150 bisections,
gave **99.7601929202343719618794… mm**. At the closest tested binary64
input 99.76019292023437 the unchanged constructor measured exactly 100.
The independent estimate **99.7602 mm** is correct to four decimal places.

For a fixed **source ratio** d/h = 80/60 the allowance stays
`24/√(60²+8²)`. Hence h = 99.6035088397, d = 132.8046784530 and H = 100.
The old grid pair 99.60 × 132.80 gives H99.9964911603. Preserving the
original **physical** ratio instead requests D = 100 × 80/60.3964911603,
a different problem. The three examples with d80, d133.33 and proportional
construction therefore answer different questions.

### Reconstructing H100

Inputs below are shown rounded, with residuals measured **before** display
rounding. Each was checked on a fresh full construction.

| Profile and requested D | h | d | Measured H × D | Brim mL |
|---|---:|---:|---:|---:|
| Straight, 64 | 100 | 64 | 100 × 64 | 256.281704 |
| Inward +8 / 0 / −8, 64 | 100 | 64 | 100 × 64 | 243.439654 / 252.125377 / 251.662778 |
| Recess / projection, 64 | 100 | 64 | 100 × 64 | 245.445463 / 241.456634 |
| Editable waist, 64 | 100 | 64 | 100 × 64 | 214.473124 |
| Flare, 80 | 99.7601929202 | 80 | 100 × 80 | 335.815813 |
| Down wall, 86 / 80 | 97 | 80 / 74 | 100 × 86 / 80 | 88.068267 / 73.212461 |
| Lower return, 86 / 80 | 94 | 80 / 74 | 100 × 86 / 80 | 85.344506 / 70.948158 |
| Sloping return, 80 | 96.7166631158 | 73.4038415439 | 100 × 80 | 71.601526 |
| Bowl 257, 80 | 99.6055339099 | 80 | 100 × 80 | 218.477406 |
| Inward +10⁻⁹, 64 | 100 | 64 | 100 × 64 | Unavailable |

At t4 the lower return's previous 94 × 74 becomes 102 × 82. A request
to maintain both overall dimensions needs 92 × 72. The h100 d80 flare
now measures H100.318981 and needs h99.6800016437 for H100. Recompute
after thickness changes even when no sizing is requested. A nonzero
ordered rim currently removes material support. There is no numerical
workaround or authorization for a different rim.

### Coupled dimensions and a bounded prototype

In the sloping return let `q=d/(8h)` and `L=√(1+q²)`. The inner terminal
drops below zero and the upper right miter sets the maximum radius.
For t3 on the observed branch `H=h+3+3q/L` and `D=d+6(L+q)`.
Independently bisect `8q(100−3−3q/L) − (80−6(L+q))` on [0,1]
for 60 halvings. The resulting q ≈ 0.09486969357 gives
h96.7166631158118 d73.40384154392333. Full construction confirms 100 × 80.

The following experiment required no shape-specific code. Each trial ran
the existing physical pipeline. A production solver must also enforce the
branch, request, precision and budget checks below.

```text
h,d ← H*,D*
previous ← infinity
for at most 12 trial constructions
    stop if either input is inadmissible or required material is unavailable
    measure H,D on the immutable base with those inputs
    e ← max(abs(H* − H), abs(D* − D))
    if e ≤ 1e−9 mm, independently rederive and verify the exact candidate
    if e ≥ previous, stop with no progress
    previous ← e
    h,d ← h + (H* − H), d + (D* − D)
otherwise report the trial limit
```

The sloping return's largest error fell through 6.62993, 0.033956,
0.00018992, 1.0604 × 10⁻⁶, 5.92 × 10⁻⁹ and 3.31 × 10⁻¹¹ mm in six trials.
This subtracts the last measured allowances. It works locally when those
allowances change slowly enough. There is no general contraction guarantee.
An unsupported first guess does not prove infeasibility. Prefer a supported
starting design for interactive continuation, test a bounded shorter step
towards a proposal when justified and stop on a gap, cycle or failed progress.
Keep direct known inverses ahead of iteration. No general constraint engine
is warranted by these results.

### Limiting features can change

Scale the original h and d by s at fixed t3. These three cases distinguish
a change in the measuring witness from loss of a valid capacity branch.

- **Shelf.** `b = min(0,3s−3)` and `u = 60s+3`. At s = 0.8, 1, 1.2,
  H = 51.6, 63, 75. Contact moves from the inner shelf through a tie to
  the exterior foot. An allowance learned at one scale fails at another.
- **Wide foot.** `D = max(86s,80s+6)` gives 70, 86, 103.2 at those scales.
  At s = 1, r43 occurs on [0,10] and [25,63]. A dimension line at y20
  would touch neither. Recompute both runs and their sources.
- **Two crests.** `H = max(60s+3,57s+3√(1+1.7²))` locally. At
  `s₀ = hypot(1,1.7)−1 ≈ 0.9723082923316018`, the crest switches.
  Material remains supported for every row.

| s or applied inputs | H | D | Aperture r | Brim mL or cavity reason |
|---|---:|---:|---:|---|
| s₀ − 10⁻⁶ | 61.338440540 | 102.402334524 | 38.892292 | 34.960474 |
| s₀ ± 10⁻⁹ | ≈61.338498 | ≈102.402435 | — | near-level-crest |
| s₀ | 61.338497540 | 102.402434524 | — | multiple-spill-crest-runs |
| s₀ + 10⁻⁶ | 61.338557540 | 102.402534524 | 6.723093 | 8.284071 |
| Both outer probes rounded to 58.34 × 97.23 | 61.340075581 | 102.401650867 | 38.892 | 34.960918 |

Both physical residuals from the positive probe are below 0.002 mm after
rounding. Brim changes by more than 26 mL. The unchanged `solveCapacity`
from s = 0.8 rejects 18 mL working with `contradictory-order` after two
trials. From s = 1 it reaches 18.000283 mL. For 12 mL the two starts yield
42.83 × 71.38 and 66.08 × 110.14, achieving 11.999177 and 11.999443 mL.
There can be two answers. Stay on a supported local branch for hard volume
constraints. Check opening/crest and wet-boundary provenance for branch
changes. A changing widest feature alone need not disqualify a size solve.

### Fixed capacity without nesting searches

At fixed Fill p, preserving working W is equivalent to preserving
`B = 100W/p`. For an ordinary straight zero-rim cylinder,
`B = π(D/2−t)²(H−t)/1000`. With positive bore and depth, fixed H gives
`D = 2(t + √(1000B/(π(H−t))))` and fixed D gives
`H = t + 1000B/(π(D/2−t)²)`. Check the physical construction, including the
base and rim, after substitution. Simultaneously fixing H, D, t and a
different B is infeasible on this branch.

**One scalar path.** To request H100 and W225 at 90% on the flare, let
`k = d/(10h)`, `h = 100−3k/√(1+k²)` and `d = 10kh`. This removes one
unknown exactly. Run [searchCapacity](../src/domain/capacitySearch.js) with
start 0.08, degree 2, target 225 and its existing bracket guards, comparing
both input dimensions rounded to 0.01 for `sameCell`. Require supported
material, |H−100| ≤ 10⁻⁸ and resolved capacity on each probe. Six evaluations
and one fresh verification yielded h99.7902736233 d69.9332746854,
H100 and W225.0000000018. Quantizing to 99.79 × 69.93 gives H99.9997171763
and W224.9760753164. Neither constraint follows from the other.

**Experimental two-variable path.** As a cost and feasibility check, start
at the unmodified design. For fixed H* and W* propose
`h′=h+H*−H`, `d′=d√((W*/W)(h/h′))`. For D* and W* propose
`d′=d+D*−D`, `h′=h(W*/W)(d/d′)²`. These are local predictions from a
volume proportional to hd². Measure both residuals anew. Stop on missing
support, invalid inputs, non-decreasing maximum relative error or 20 trials.
Require axis error below 10⁻⁹ mm and relative working error ≤10⁻¹⁰, then
rederive. Use positive W only.

- Increase each physical axis separately by 10% with W fixed at the starting
  90% result on straight, lower return, sloping return, flare, inward −8,
  waist, two crests and bowl 257. Of 16 requests, 15 reached the numerical
  checks in 4–15 evaluations including verification. Two crests H stopped
  on the second trial when maximum relative error grew from 0.091 to 3.14.
  These tests did not certify branch continuity.
- The flare H100/W225 example took 12 evaluations on this path. Omitting
  the compensating h/h′ or (d/d′)² factors stalled all 16 increase tests
  at the second trial with this stopping rule. A size correction and a
  separate volume correction can easily undo one another.

Prefer direct or reduced scalar paths first. Keep the two-variable Volume
method experimental pending branch tests and tolerance approval. Defer or
explicitly refuse uncovered combinations. Never launch a complete volume
solve from each dimension probe or silently release a constraint.

## 4. Precision and final verification

### Independent errors

For the d80 flare request H100, signed error is measured minus requested.
Relative error is the absolute error divided by 100. D error was zero.
Values below agree with independent decimal calculations to the shown
precision apart from normal binary rounding.

| h, mm | Signed H error, mm | Relative H error |
|---:|---:|---:|
| 100 | +0.23923566685 | 2.39236 × 10⁻³ |
| 99.75 | −0.01016857223 | 1.01686 × 10⁻⁴ |
| 99.76 | −0.00019245945 | 1.92459 × 10⁻⁶ |
| 99.77 | +0.00978365808 | 9.78366 × 10⁻⁵ |
| 99.7602 | +0.00000706286 | 7.06286 × 10⁻⁸ |
| 99.760193 | +0.00000007958 | 7.95751 × 10⁻¹⁰ |
| 99.76019292023437 | 0 in binary64 construction | 0 observed |

**Grid experiment.** Use the 12-trial H,D correction from section 3 on all
pairs of H = 30,45,60,75,90,100,130 and D = 40,55,64,80,95,110,140.
Run straight, flare, lower return, down wall, sloping return, shelf, wide
foot, inward +8/0/−8/−21.6887 and two crests. Start each trial sequence
at the requested pair with no locks. For each success put the original
sampled profile and solved dimensions into the active design of a Ware
document converted from Step 0 default.json. JSON stringify, parse,
`readProject`, deep-compare and measure afresh. No project written to disk.

Of 588 requests, **542** met the trial threshold and survived reopen.
Seven wide-foot trials stopped on `raw-offset-topology-unresolved`.
One inward −8, 22 steep and 15 two-crest trials stopped on
`raw-offset-unresolved`. Two crests at 45 × 40 reached the trial limit.
These stops leave the existence of other solutions open.
No volume was constrained. Round both successful inputs independently
with `Number(x.toFixed(n))` and rederive for each row.

| Input precision | Both errors ≤10⁻⁶ mm | Outside | Largest absolute error, mm | Largest relative error |
|---|---:|---:|---:|---:|
| Full, after reopen | 542 | 0 | 9.473 × 10⁻¹⁰ | 3.158 × 10⁻¹¹ |
| 2 decimals | 384 | 158 | 0.005248732 | 1.725 × 10⁻⁴ |
| 4 decimals | 392 | 150 | 0.000050785 | 1.593 × 10⁻⁶ |
| 6 decimals | 542 | 0 | 5.181 × 10⁻⁷ | 1.587 × 10⁻⁸ |
| 8 decimals | 542 | 0 | 5.337 × 10⁻⁹ | 1.779 × 10⁻¹⁰ |

No rounded sample in this subset lost material. Three two-crest cases
exceeded 0.005 mm on the two-decimal grid, worst at 60 × 95. Separately,
`inward(0,−21.6887)` at 60.006 × 64.0064 resolves to the same H,D
and 144.660415 mL brim. Rounding to 60.01 × 64.01 loses material.
The sloping return at 96.72 × 73.40 measures 100.003312501 × 79.996104361.
Half a construction tick does not bound physical error.

### Recommended tolerance for review

- **Keep full finite binary64 construction inputs** through preflight,
  solving, history and serialization. Round user presentation separately.
  The existing range step 0.1 mm, live two-decimal input handling, solver
  grid 0.01 mm and source-agreement test 0.01 mm serve different purposes.
  Never feed rounded display values back during redraw, focus, blur without
  editing, reopen or undo. Define allowed request resolution explicitly.
- For each positive requested or held physical axis X*, propose final
  `|X−X*| ≤ min(10⁻⁶ mm, 10⁻⁷ × X*)`, with X* in mm. Aim internally for
  `min(10⁻⁹ mm, final tolerance / 10)`. This caps absolute error at the
  ordinary 10–1000 mm input range and guards relative error below it.
  All full-precision successes above pass with margin. The cap leaves room
  for arithmetic while staying far below display increments. If input scale,
  representation or conditioning prevents verification, report a precision
  limit. Never inflate the allowance to fit. Report both residuals per axis.
  For a construction aspect k = d/h check `d−kh` in mm against the d tolerance
  as well as the ratio residual. Check fixed inputs exactly.
- For an unquantized, positive hard W target propose retaining the hardened
  relative convergence bound 10⁻¹⁰ at final verification. Check a hard B
  directly in its own units too. Record achieved, signed and absolute mL
  error, relative error, policy and pass/fail independently of dimension
  tolerances. Zero needs separate semantics and cannot be a positive target.
  Full precision and the resulting tighter volume policy need review against
  existing projects. If keeping a grid, preserve [3a.2's directional neighbour
  protection](STAGE_2C2B3A2_SOLVER_HARDENING.md) for its applicable scalar
  paths and separately approve achievable physical tolerances. Its volume
  allowance cannot validate a coupled solution.
- These limits concern consistency with the **computed material**.
  Bowl h for H100 at d80 changes from 99.605533910 to 99.606091702 to
  99.606239280 at 257, 1,025 and 4,999 source samples. Model discretization
  alone exceeds the proposed numerical tolerance. This is no estimate of
  actual ceramic accuracy, shrinkage, firing, measurement or manufacturing
  tolerance. Never promise extra workshop precision from solver digits.

### One acceptance path

1. Freeze the base, active constraints and versions. Validate units, domains,
   representability and context. Count starting preflights, expansion,
   corrections, neighbors, retries and final derivation together. Propose
   retaining the upper bound of **128 physical evaluations per request**,
   reserving the final check inside it and retaining the 120 scalar iteration
   and per-stage work limits. Use smaller caps for simple methods. Reject
   exhaustion explicitly. No independent budgets inside a nested call.
2. Use a direct solution where available. For a scalar path reuse the
   hardened supported-start, midpoint expansion, barrier approach, bounded
   interpolation and bisection safeguards. Verify expected ordering. Null,
   ambiguity, nonfinite results and work exhaustion never supply an ordinate.
   A known support boundary outside a bracket can bound a search. Stop at
   a missing interior measurement, conflicting order or incompatible branch.
   Probe from the base before large steps. Finite probes cannot prove there
   is no narrower gap. Do not accept a small interval without a measured hit.
3. Form the exact prospective source record including any canonicalization
   or approved rounding. Validate document fields and source interpretation.
   Recompute dual-source agreement if affected. Derive full geometry from
   that record, validate required stages and recompute **every** residual,
   including held size, aspect, capacity and fixed t/rim. Check the same
   branch for constrained volume. Reject silent effective clamps. A successful
   final derivation may supply the new publication after identity checks.
4. Return a structured failure with stage, reason, attempted request,
   diagnostics, remaining constraint errors and counts where measurable.
   Distinguish impossible algebra, incompatible locks, unsupported scope,
   invalid source, unavailable construction, branch ambiguity, stalled
   search, numerical precision, budget and stale delivery. No installable
   candidate on failure. A later explicit repair is a separate intention.

## 5. Parameter relationships

**Approved terminology.** **Volume** is working volume W, **Fill** is p% of
**Brim capacity** B, the geometric capacity at spill. `W = B × (p/100)`.
This is a design convention. It establishes neither an actual liquid height
nor trapped-air behaviour. Keep ordered visual fill unavailable pending a
connectivity decision. Explicit sublevel queries remain separate. Label
historical capacity estimates where spill is unverified.

**Implementation gap.** [Production editing](../src/domain/parameterEditing.js)
and [isolated editing](../src/domain/unifiedParameterEditing.js) have seven
intentions, no independent volume lock. Default H or D solves the other
for stored target, with input floors. Custom H or D sets an exterior input
and optionally derives its partner from source aspect. An available direct
custom result can set a target floored at 1 mL. Fill currently resizes to
preserve target. Thickness and rim normally rescale both inputs, with an
ordered direct repair path when support is missing. These cannot all be
the future meaning of one lock.

### Proposed interaction matrix

P means preserve profile proportions. V means lock Volume. Apart from the
explicit edit, keep source, t, rim and p fixed. Unlocked size changes update
achieved W when available. For P assume **authored construction ratio** on
custom designs, consistent with the current relock concept. For a lone
capacity constraint with P off, propose retaining the starting h:d to
choose one path. Call that choice the scale path below. With P on it uses
the source ratio. These choices, default lock states and compensation
rules require approval. The approved Fill cases and meaning of explicit
Volume edits are fixed.

| Existing intention | V off | V on | Constraints and decisions |
|---|---|---|---|
| `height` | Request H*. With P off hold measured D. With P on solve one scale and let D follow. | Hold W* and request H*. With P off solve h,d together. | P + V leaves one scale and two demands. Require agreement or reject. |
| `diameter` | Request D*. With P off hold measured H. With P on solve one scale and let H follow. | Hold W* and request D*. With P off solve h,d together. | Same conflict. A fixed physical axis can require two construction changes. |
| `targetUsableVolume` | Explicit new W* at fixed p. Solve `B* = 100W*/p` along the scale path. | Explicitly replace the locked request only on success. Same sizing path. | Both physical axes may change. Never use the previous target as another constraint. |
| `wallThickness` | Set t*, keep h,d, report new H,D,B,W. | Set t*, solve size along the scale path to hold W*. | Review whether unlocked edits should hold overall size instead. Never silently relax t. |
| `rimRadius` | Set rim*, keep h,d, report changed measurements or explicit support loss. | Set rim*, solve along the scale path if supported. | No implicit replacement rim. An unavailable ordered rim cannot satisfy V. |
| `fillPercentage` | Set p*, preserve physical geometry exactly. Compute W from existing B or mark unavailable. | Set p*, hold W*, solve for `B* = 100W*/p*` by changing size. | Fill alone never requests a physical liquid line. No locked success without verified capacity. |
| `preserveProfileProportions` | Off releases P only. On proposes restoring source aspect at current H. | Off releases P only. On proposes source aspect and W*, allowing H,D to move. | Confirm relock behaviour, mismatched imported aspects and whether default gets a P control. |

- **V toggle, future.** Propose capturing the current achieved, unrounded
  positive W once on lock, with no geometry change. Show a different saved
  intention separately. Never rebase on every rounded outcome. Unlock leaves
  geometry unchanged. Decide lock defaults for new and reopened designs,
  scope per design, anchor versus saved request, zero/unavailable eligibility
  and undo/persistence before implementing. Do not infer V from P or
  `volumeMode`. No silent change of aspect on a mismatched loaded design.
- **Two explicit axes.** With P and V off solve H*,D*. Each active lock adds
  a required check. Two axes plus a prescribed working or brim value usually
  conflict. At unchanged p a B constraint and its implied W are redundant.
  A changed p with both B and W fixed generally conflicts. Return the actual
  conflict and possible user choices. No hidden priority or automatic unlock.
- **Missing data.** Disable requests requiring absent measurements. Permit
  direct, explicitly identified exterior/repair edits when no hard constraint
  is lost. Never silently downgrade an overall request to a construction edit.
  Decide whether a newly unsupported unlocked t/rim change requires explicit
  confirmation or rejection. Keep the authored source recoverable.
- **Manual manipulation with V locked remains open.** The owner must decide
  between explicit resize on Apply, preserving the manual geometry after an
  explicit unlock, or blocking incompatible Apply. Include import and profile
  replacement in that review. Do not rescale handles or commit during a drag.
  P and V together require a stated treatment of the new source ratio.

### Approved Fill behaviour, verified example

Use straight d64 t3 and `h = 3 + 250000/(π × 29²) ≈ 97.6224394125`.
The constructor gives B250 and W225 at 90%. Changing Fill to 80% unlocked
leaves every physical input unchanged and gives W200. Locked W225 requires
B281.25. A pure percentage change cannot achieve that on unchanged geometry.

With this start and target 225, `solveCapacity(base,225,{patch:{fillLevel:80}})`
on the current scale path needed nine evaluations. Its continuous result
h101.2435051491 d66.3739235419 achieved W225.0000000000015. Applied at
101.24 × 66.37 it gave B281.203413 and W224.962730. The 0.037270 mL
error passes today's 0.060174 mL allowance. It would fail the proposed
full-precision hard lock. Preserve the continuous candidate for verification.
For comparison the unchanged 100 **mL** flare solve reproduced nine
evaluations, h50.06 d66.75, W99.992693 and **H50.456511**. Its volume
check establishes no physical height constraint.

## 6. Documents and interaction

### What survives save and undo

| Data | Owner and lifetime |
|---|---|
| Source and construction | Document and source-only history. Persist authored points or editor, stable IDs, handles, traversal, interpretation, both legacy representations where present, h,d,t,rim,p, existing target, preferences, material settings and migration metadata in their existing locations. |
| Requested H*,D*,W*, basis, held quantities, locks and tolerances | Immutable edit request and transaction. An existing stored Volume intention remains distinct. No new durable constraints without approval. |
| Measured exterior and material outcomes, datum, B,W, availability and residuals | Revision-matched derivation and edit feedback. Recompute geometry from source after restoration. No new fields in the document. |
| Boundary, offsets, diagnostics, caches, worker state and display resources | Ephemeral to the corresponding owner. Never in files, history or clipboard source data. |

1. Read and validate with [wareDocument](../src/utils/wareDocument.js).
   Preserve stored dimensions as **construction inputs** even when a label
   changes. A saved h100 d80 lower return reopens measuring 106 × 86.
   Never solve it to 100 × 80 on load, unchanged save, restore or draft
   entry. A newly confirmed overall request can deliberately change h,d.
   Preserve inactive designs, placement, preferences and protected originals.
2. Ware v1 accepts finite h,d,t and volume ≥0.001, p in [1,100], rim in
   [0,10] and `volumeMode: 'usable'`. It rejects unknown fields including
   a new lock preference. As a proposed bridge keep `volume` as an explicit
   or latent intention, never as proof of achieved W. A valid zero or an
   unavailable measurement needs its own readout. Never fabricate a 1 mL
   result or write zero/null into that field. Decide what an unlocked edit
   should persist before changing the adapter.
3. [Vessel v1–6 import](WARE_STEP_1.md#validation-and-legacy-defaults) already
   [converts](../src/utils/saveLoad.js) a non-usable stored value by p/100.
   Step 0 legacy.json stores 300 without the mode, p80. Its converted target
   is 240, historical achieved W272.381499. Do not convert twice or infer
   a lock. Keep migration provenance and [Save As protection](../src/components/ProjectFiles.jsx)
   even after a copy. Never silently overwrite an original.
4. Preserve editor and `legacySamples` when both exist. The samples take
   precedence. Changing `editable.json`'s `profile.data[10].x` to 32 on a
   copy set conflict true. Derivation matched the samples alone, B372.784438
   versus editor-only B382.791434. Recompute [profilesAgree](../src/domain/designProfile.js)
   at accepted h,d, retaining its bidirectional 0.01 mm definition.
   An unchanged or locally undone draft must preserve identities and both
   representations. Explicit replacement of conflicting creative work needs
   reviewed user-visible handling.
5. **Separate approval for migration.** Retain the existing reader and
   unchanged-save semantics. If durable V, its anchor, physical targets,
   lock basis, or changes to the meaning of h,d or volume are wanted, propose
   a versioned conversion with explicit defaults, old/new measurement
   comparison, protected copy, round-trip validation and a failure path
   leaving the original openable. Current Save As protections for Vessel
   conversion do not automatically cover future Ware upgrades. Verify
   destination aliases and fallback downloads on copies.

**Potentially breaking changes to review.** Displayed H,D and guide placement
can change without any file edit. Inverse edits can change both construction
inputs, alter precision and change old answers. Unlocked Fill and proposed
unlocked t/rim behaviour can invalidate historical target retention.
A new lock default, revised direct-entry confirmation, tighter residual
rules or unverified historical geometry can change successful workflows.
List differences fixture by fixture before shipping. Retain the
[114 captured parameter cases](../src/testFixtures/step2a/README.md) for
comparison, marking deliberate changes and preserving unaffected behaviour.
Pre-beta compatibility permits corrections. Retire obsolete production
calculations once replacements are accepted.

### One gesture, one starting design

- Capture the validated immutable starting design, measured values, any
  locked anchor and request policy at pointer down or first navigation
  keydown. For every preview and final, apply the absolute requested value
  to **that same start**. Intermediate values are provisional, replaceable
  and excluded from the committed document. Do not advance the base, round
  from a preview, commit a repair mid-gesture or re-anchor a lock.
- End on release or last relevant keyup. Deduplicate capture loss and blur.
  Propose explicit cancellation on Escape and a documented policy for
  pointer cancellation. A change without a start is atomic. A click without
  change stays a no-op. Use a single value parser and resolution for direct
  and final requests. [SliderWithInput](../src/components/SliderWithInput.js)
  currently clamps and rounds each typed change. Propose keeping incomplete
  text local, confirming once on Enter or edited blur, deduplicating both,
  and restoring the displayed value even when the underlying prop is unchanged.
- Protect a final from later previews. Accept the verified change atomically,
  adding one [history](../src/domain/designHistory.js) entry, or restore all
  starting fields and explain the failure with no entry or redo loss.
  Compare actual source before and after for a no-op. Releasing at x must
  match directly confirming x from the same start, including failure reason,
  targets and input precision. Confirmed edits are sequential. Serialize
  later edits behind unresolved finals and capture their base after settlement.
- [3a.4's gesture probes](STAGE_2C2B3A4_PERFORMANCE_AUDIT.md#which-events-can-be-dropped)
  showed 136 → 137 mL ending at h60.19 versus h60.20 from the start.
  At d16 the wall 8 → 4 sequence crossed support and changed the target.
  Replay both with delayed, dropped and reordered previews. Assert equivalence
  with direct entry under the approved rules, independent of old numbers.
- Restore the exact before/after source and preferences on global undo/redo,
  with a new epoch and no solve. Keep 100 entries per design, native text
  undo, separate local draft history and a fresh session on accepted open
  even with identical IDs. Failed or cancelled opens preserve the session.
  Invalidate superseded imports, serialize Save behind unresolved finals
  and capture the accepted snapshot. Keep navigation independent.
- A draft owns its source, revisions, candidate requests and last drawable.
  Apply uses the latest applied move and model even before a timer, validates
  the source and IDs, then commits once on success. Failure leaves the
  draft editable. Cancel invalidates pending Apply and releases local work.
  Neither provisional edits nor cancellation change the committed design.

## 7. Candidate cost

Apple M4 Pro, arm64, Node 22.16.0, `performance.now()` in ms. Four warmups
then 31 repetitions per cell, 15 for 1,025 and seven for 4,999. Median
and nearest-rank p95 where shown. Below 20 samples p95 is the maximum.
These isolated sequential timings include ordinary runtime variability.
They exclude browser scheduling, transfer, document validation, rendering
and GPU time. Small differences cannot establish a speedup.

- **Forward** freezes a fresh base and derives once at h100 and original d.
  It can miss the physical request. **Fresh** runs the section 3 correction
  for H100 and D equal to original d, deriving afresh per trial. **Prepared**
  runs the same loop reusing only the fixed unscaled source and provenance
  within one solve. Both include a separate final full derivation and
  equality checks on size and brim. Counts include that last evaluation.
- For prepared timing only, expose the existing private `derive` in memory
  before Babel compilation. Close over one empty source object per frozen
  base, merge each h,d patch independently into base dimensions and call
  `derive(patchedDesign, {}, source)`. This matches `createTrialDerivation`
  preparation while retaining bounds for measurement. No algorithm or file
  edits. Neither variant times future full witness lists or a worker.
- **Volume** is the separate unchanged `solveCapacity` with requested
  `0.9 × initial brim × 1.02`, scale mode, including its rounded verification
  and neighbors where needed. Counts exclude setup of the request and a
  subsequent installed full publication. Times across columns are independent.

| Source | Forward median | H,D calls | Fresh median | Prepared median / p95 | Volume calls | Volume median / p95 |
|---|---:|---:|---:|---:|---:|---:|
| Straight | 0.043 | 2 | 0.062 | 0.048 / 0.060 | 8 | 0.209 / 0.428 |
| Flare | 0.024 | 6 | 0.137 | 0.133 / 0.200 | 8 | 0.176 / 0.307 |
| Lower return | 0.057 | 3 | 0.159 | 0.133 / 0.147 | 9 | 0.281 / 0.675 |
| Sloping return | 0.026 | 7 | 0.189 | 0.163 / 0.285 | 9 | 0.231 / 0.733 |
| Waist 196 | 1.437 | 2 | 2.912 | 2.716 / 3.295 | 8 | 11.235 / 13.641 |
| Bowl 257 | 1.334 | 6 | 8.225 | 8.419 / 8.990 | 8 | 11.054 / 12.514 |
| Bowl 1,025 | 8.539 | 6 | 50.885 | 50.400 / 60.095 | 8 | 74.242 / 88.297 |
| Bowl 4,999 | 63.121 | 6 | 412.736 | 399.377 / 412.166 | 8 | 638.118 / 659.917 |

The reduced flare H/W search took 0.335 ms median, p95 1.106, seven calls
under the same 31-run protocol. For the dense bowl a **single** construction
already exceeds 50 ms here. Caching preparation helps some editable inputs
but leaves physical work per trial. Reducing the number of trials matters.
Even a six-by-eight nested search would imply 48 evaluations before extra
checks. No such search is needed for the verified cases.

[Prior browser evidence](STAGE_2C2B3A4_PERFORMANCE_AUDIT.md#4-browser-evidence)
is historical. A release flush after the applied move gave 100.0 ms p95
to frame versus 212.8 ms on the timer in the isolated stock preview.
The 5,000-point stock wireframe took 980.5 ms median to frame. Keep dense
jobs pending and cancellable. Neither those numbers nor this Node run
certify the new interactions, foreground performance or camera quality.

## 8. Ownership and worker delivery

Follow the [accepted performance direction](STAGE_2C2B3A4_PERFORMANCE_AUDIT.md#6-recommended-architecture)
with one persistent, replaceable Web Worker for expensive physical
calculation, bounded solves and display-buffer preparation. Keep document
authority, transactions, UI, SVG, camera, WebGL and disposal on the main
thread. Build the numerical path first as pure functions usable by both
contexts. No permanent worker was built for this investigation.

### Invalidation by dependency

| Layer | Identity and invalidation |
|---|---|
| Prepared source | Session, design, context, immutable source revision, kind, interpretation, source precedence, ordered points, handle geometry, anchor/segment IDs and adjacency, sampling and provenance versions/options. Use a fresh cache for a changed source or interpretation. |
| Physical construction | Prepared source plus actual h,d,t,rim, units, construction and validation versions, tolerances, work limits and relevant options. Revalidate scaled geometry and support on each changed candidate. A requested H or design ID alone is insufficient. |
| Material measurements | Exact physical result and measurement version including datum, validity and witness rules. A measurement version change invalidates affected projections, solve results and consumers. Never pair old widths with a new standing plane. |
| Classification and integration | Exact material, classifier and integrator versions, options and budgets. Explicit `capacity.fillHeight` is a distinct sublevel query. Downstream failure preserves upstream measurements. |
| Request and readout | Base revision, intended quantity, basis, units, held values, target, p, P,V, lock anchor, policy versions, numerical tolerances, rounding, budget, phase and request identity. Recompute W and residuals when these change. A new solve may yield new construction inputs. |
| Presentation | Accepted physical revision, measurement version, display mode, geometry-affecting style, quality and view revision. No physical invalidation from camera, resize, theme, appearance or quality. A changed annotation can need a new projection without a new mesh. |

**Dependency to fix first.** [geometryOwnership](../src/domain/geometryOwnership.js)
currently includes `fillLevel` in geometry inputs. Derivation bakes p into
default/legacy `capacity.usableMl` and [capacitySolve](../src/domain/capacitySolve.js)
reads it. [selectWorkingVolume](../src/domain/geometrySelectors.js) calls
the computed percentage `targetWorkingMl`. It is an achieved calculation.
Separate requested W, locked W, achieved W and residuals. Move percentage
arithmetic and historical line projection to revision-matched readouts
before removing p from the physical key. Preserve arithmetic order where
needed. Unlocked Fill, lock changes without resizing, or target-only
publication should then incur **zero** new physical derives. Keep explicit
sublevel options distinct. Use the final capacity stage and finite value,
never the classifier's earlier `capacityAvailable` flag.

### Requests, replies and cancellation

1. Keep one current result, one draft and at most its eligible last
   drawable. Only an invalid or invalid-input draft may use this retention.
   One candidate evaluator owns its own immutable base and options for a
   solve. Reuse validated unscaled preparation privately, retain scalar
   samples and the current trial only. No trial mesh, published history,
   document mutation, inactive-design evaluation or global result cache.
2. Send plain source once per changed revision, rehydrate on miss or
   restart and restore ownership after cloning. Require matching protocol,
   measurement, derivation and solver policy versions. A request carries
   worker generation, session, design ID, restoration epoch, owner/context,
   publication and physical revisions, transaction, local input/model
   sequence, request ID and preview/final phase, plus the complete intent
   and exact base inputs. Geometry may be reused across compatible requests.
   Acceptance authority always belongs to the live request.
3. Run the complete bounded operation in one context. Extend
   `createTrialDerivation` and `createSolverCandidateEvaluator` to project
   material extrema **before** discarding geometry. Preserve stage-specific
   availability, feature references, cavity branch evidence and B as needed.
   Current `measurementsOnly` omits bounds. A capacity-only evaluator cannot
   answer an overall request when capacity is missing. Reuse the hardened
   scalar safeguards through a quantity-aware interface. Avoid labelling a
   length as `workingMl` or using a rounded volume cell as a dimension test.
4. Return the ticket, exact proposed source patch, versions, both measurement
   sets, datum, witnesses, terminal, opening, spill, stage reasons, B, p,
   requested and achieved W, constraints, residuals, limits, counts and
   timing. Include explicit verification of the applied values. Transfer
   newly allocated traversal and display buffers only on demand. Never
   detach authoring, history or cached data. Allow detailed diagnostics to
   be retrieved by revision. Small exact cache hits can use the same contract.
5. Check the ticket, base, options, returned values, finite bounds, units,
   support, canonical patch and all tolerances again immediately before
   installation. Recompute simple residuals from the returned measurements.
   If installation would alter an input, invalidate and reverify. Consume a
   matching final once. Adopt one coherent full result across measurements,
   inspector and both views. Presentation buffers require their own matching
   revision. Suppress obsolete guides while waiting for matching geometry.
   A stale success, error or cleanup cannot affect busy state, history,
   resources, draft or a newer request.
6. Keep one running job, one replaceable preview and one protected final.
   Record input and revoke obsolete preview authority immediately. Coalesce
   provisional work, dispatch the final without a timer and serialize
   confirmed commands. A message cannot interrupt synchronous worker work.
   Retire an expensive obsolete job when blocking a final, advancing
   generation before replacement. Test the proposed short-job grace period
   from [3a.4](STAGE_2C2B3A4_PERFORMANCE_AUDIT.md#proposed-scheduling-rules).
   Bound retries, recover from worker crash or invalid payload with the same
   frozen request if still current, otherwise reject visibly and restore.
   Never expedite a later preview by terminating a protected commit.
7. Keep local editor motion and immediate validity feedback responsive.
   During a held drag retain the existing 120 ms preview cadence as a starting
   point. On release flush the **applied** move sequence exactly once,
   accounting for pending React state. On slow inputs show checking and
   disable unverified acceptance. Adapt only presentation, for example
   fewer radial sectors or postponed edge detail. Preserve the exact section,
   physical calculations, clearance, classification, volume and dimensions.
   Restore full requested presentation on settlement, including rejection
   and cancellation. Never decimate source, reduce analysis accuracy or
   change measurement validity for a frame-time target.

## 9. Implementation and review

### Smallest coherent sequence

Each step is future work. **Recommend authorizing only step 1 next.**

1. **Measurement contract and fixtures, isolated.** Extend
   `src/testFixtures/ordered/integrationProfiles.js` and
   `src/domain/geometryIntegration.test.jsx` with the cases in sections 2–4,
   including both source forms where applicable. Add a small proposed
   `src/domain/physicalMeasurements.js` with independent tests. Use
   `src/domain/deriveDesignGeometry.js` and `geometrySelectors.js` to expose
   verified measurements, transform and stage evidence to all three owners.
   Audit `src/utils/orderedExternalProfile.js`, `orderedMaterialSection.js`,
   `orderedCavityClassification.js` and `orderedCavityCapacity.js` at their
   boundaries. No change to algorithms. Resolve generated evidence with
   `defaultCupProfile.js`, `customProfileCapacity.js` and trusted legacy
   fixtures before promising coverage. Test `geometryOwnership.js` for full
   versus compact parity, pending, invalidation and immutability. Leave
   `GeometryOwnershipWorkflow.test.jsx`'s dormant-production guard intact.
2. **Pure sizing and Volume policies, after review.** Add proposed
   `src/domain/dimensionSolve.js` for constraint counting, direct inverses,
   bounded scalar paths and verified H,D correction. Keep shared budget
   and exact final validation with `capacitySearch.js` and `capacitySolve.js`.
   Extend `unifiedParameterEditing.js` under explicit policy tests.
   Cover the seven intentions, V off/on, hard conflicts, protected t/rim,
   support transitions, rounding and exact file replay. Hold uncovered
   coupled constraints until proved. Review conversion or new fields as
   separate work in `wareDocument.js` and `saveLoad.js`.
3. **Single execution and transaction path, isolated.** After numerical
   parity, exercise tickets and invalidation in a synchronous test host.
   Then add the accepted worker behind `src/hooks/useGeometryOwnership.js`
   and `src/domain/geometryOwnership.js`. Implement one scheduler for both
   delivery modes. Test bounded work, replacement, stale replies and resource
   lifetime. Move expensive display preparation behind the same revision
   checks in `src/rendering/derivedGeometryAdapter.js` and `vesselScene.js`.
   Benchmark the complete candidate before exposing it.
4. **One coordinated activation, separately approved.** Migrate
   `src/App.js`, `src/domain/parameterEditing.js`, `designHistory.js`,
   `src/components/SliderWithInput.js`, `ProfileEditor.jsx`,
   `ProfileWorkspace.jsx`, `SVGImporter.js` and `ProjectFiles.jsx` together
   with the inspector, editor footer and both views. The current selector
   returns the exterior and the adapter takes `widestY` and origin from that
   exterior. Update `ContainerSVG.js`, `Cylinder.js`, `DimensionOverlay.jsx`,
   `src/utils/dimensionLayout.js` and `cameraView.js` to use the same
   physical witnesses and datum, with independent camera framing. Preserve
   persistent scene ownership. Remove superseded live physical calculations.
   No partial activation by consumer or hidden fallback to historical geometry.

### Acceptance and rollback

- **Numerical.** Pin the independent flare root, both return offsets, H100
  cases, absolute and relative errors, per-axis and volume gates, tie runs,
  datum translations, curved source intervals, invalid and exterior-only
  states, legacy crossing and signed rim. Exercise both directions across
  crest switches, miter limits, thickness/rim edits, unsupported rounding,
  ambiguous classification, constrained and unconstrained capacity and work
  exhaustion. Keep the original 12 integration controls, [3a.1](STAGE_2C2B3A1_GEOMETRY_HARDENING.md)
  repairs and 3a.2 9 mL success and 1 mL refusal. Compare compact, full,
  synchronous, worker and post-reopen results for identical applied inputs.
- **Documents and gestures.** Extend `ParameterEditingWorkflow.test.jsx`,
  `DocumentSessionWorkflow.test.jsx`, `OrderedProfileWorkflow.test.jsx`,
  `ProfilePreviewStability.test.jsx`, domain history, save/load and both
  ProjectFiles suites. Require slider/direct equality including rejected
  finals, one entry for each changed success, sequential confirmed edits,
  exact undo/redo, Apply before timer, Cancel during Apply, conflict and
  ID preservation, same-ID replacement, late imports and protected Save As.
  No current or draft state affected by stale work. Verify original files
  and inactive designs remain intact.
- **Performance and presentation.** Re-run [matched foreground sessions](STAGE_2C2B3A4_PERFORMANCE_AUDIT.md#instrumentation-and-regression-gates)
  on agreed hardware with at least 30 changes per ordinary case and mode.
  Record queue, cold/restart, evaluations, input-to-preview, release-to-final,
  main work, transfer, install, next frame, quality recovery, camera frames
  and memory separately. Require ordinary main-thread p95 **below 50 ms**,
  profile preview p95 **≤170 ms** and ordinary completed solves p95
  **≤250 ms**. Include presentation in observed settlement. Check responsive
  camera movement during solves, no extra physical work on orbit, no
  accumulating scenes, listeners, workers or buffers after repeated cycles.
  Report dense and high-sampling cases separately, including pending,
  cancellation, final delivery and return to full quality.
- **Release.** Run focused and full CI, explicit changed-JS lint, build and
  diff checks on the implementation. Manually compare actual controls,
  baseline, terminal, opening, overshoot, widest witness, spill and labels in
  2D and wireframe, solid and technical 3D. Verify adaptive and final modes,
  fit, resize and underside orbit on the same designs. Complete outstanding
  [rendering](STAGE_2C2B2_RENDERING_LIFECYCLE.md#manual-visual-acceptance-still-required)
  and [session checks](STAGE_2C2B3A3_SESSION_ISOLATION.md#outstanding-real-browser-acceptance).
  Hold or withdraw the entire coordinated activation on disagreement, source
  loss, unapproved compatibility differences, stale results, failed numerical
  checks or missed performance gates. Restore the verified previous release
  without rewriting projects.

### Decisions still required

| Decision | Recommendation for review |
|---|---|
| Numerical precision, permitted input resolution, limits and residual feedback | Keep full-precision construction values, approve section 4 per-axis and volume checks, show achieved and requested values when different. |
| Meaning and defaults of P and V | Preserve custom source aspect, make lock states explicit, snapshot achieved W on lock, decide default/reopened state and mismatched ratios. |
| Underconstrained and conflicting edits | Review held companion axis, lone-volume scale path, t/rim behaviour, relock, manual manipulation and support-loss handling. Reject unresolved conflicts. |
| Historical compatibility and storage | Approve validity coverage, expected behavioural differences, unlocked target semantics, conflict handling and any separately proposed versioned conversion. |
| Solver coverage and release | Approve supported paths, branch evidence, coupled limits, hardware, dense pending policy, quality recovery and real gesture sign-off. |

General-purpose constraints, additional rim/offset policy, classification of
partial liquid connectivity, manufacturing tolerances, new geometry libraries,
multi-worker scheduling and a new file format can remain deferred.

### Verification record

20 December 2026. Focused run covering geometry integration and hardening,
derivation, ownership, search, solve, both parameter adapters, history,
document session and parameter workflows, preview, rendering, save/load and
Ware documents passed **17 suites / 476 tests**. Full
`CI=true npm test -- --watchAll=false --runInBand --testTimeout=15000` passed
**45 suites / 817 tests**, one optional local reference skipped. Existing
React test `act` deprecation and Babel probe Browserslist notice observed.
These tests describe the checkout. The numerical prototypes were separate.
Replayed the 15 forward rows and 15 H100 cases against their tabulated values.
Local links, table structure and whitespace checked. Temporary probes and
logs removed. No application build, JS lint, browser, GPU or manual acceptance
for this documentation-only increment. No commit or push. **Stop for review.**
