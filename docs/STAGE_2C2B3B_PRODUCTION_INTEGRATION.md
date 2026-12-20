# Ware · Stage 2C.2b.3b · Manifold and coordinated production integration

**20 December 2026 · Integrated development build · Approved for checkpointing**

Ware now runs the approved material growth in the application. Open
`http://127.0.0.1:3073` in Chrome. To restart from the repository use
`BROWSER=none HOST=127.0.0.1 PORT=3073 npm start`. Use Node 22.16 and the
locked npm dependencies for the checks below. This is a loopback development
server. No external deployment or client projects were used.

The annotated tag `ware-manifold-integration` marks the Stage 3b recovery
point on `feature/ordered-profile-geometry`, including the display work
begun under 3a.8b. Initial owner testing identified interaction issues
for Stage 3b.1. The earlier [3a.8a checkpoint](STAGE_2C2B3A8A_WORKER_EXECUTION.md)
at `fc2ab6e4fe3511881c46ec337d5f1f66e439d303` predates integration.
Geometry Lab remains independent. No Lab file, local import,
generated project, browser capture or benchmark output is required to build Ware.

## Try the integrated application

1. In the default vessel enter an overall height, drag the slider and Undo once.
   Open **Edit profile**. Move the centre base anchor up and down. Try **Clear**,
   local Undo, a handle edit and **Cancel**. Apply an ordered drawing to expose
   rim termination. Untagged historical walls retain their compatibility controls.
2. Compare **2D** with dimensions and **3D** in Wireframe, Surface and Technical.
   Orbit, zoom and use Top, Fit and Default. Check the bottom, shoulder and lip.
   On a straight wall compare Normal, Horizontal and Custom at −30°. Set the
   finished height to 100 mm and verify both drawings.
3. Start from an ordered cylinder with proportions off. Request 225 mL at
   90%, then change Fill to 80%. Achieved Volume should be 200 mL. Lock it
   and return to 90%. Size should compensate. Try an incompatible axis edit
   with both locks, then release a lock. Edit the drawing with Volume locked.
   Inspect the proposed physical size and explicitly confirm it.
4. Save a copy, change the design and reopen. Check anchors, handles, rim,
   dimensions, achieved and requested values, empty history and unlocked Volume.
   Try a 6 mm wide rectangular foot at 2.9, 3 and 3.1 mm wall thickness. A
   normal central crown should measure 65.4 × 92 mm with capacity unavailable.

## Construction and authority

- The Lab 3a.9a comparison used 3a.7 at `9974d56`. Ported the tested growth,
  end treatment, masking and profile fixtures into [the growth kernel](../src/domain/growth/growthKernel.js)
  and [Ware fixtures](../src/testFixtures/ordered/growthProfiles.js). The
  npm dependency and lock pin `manifold-3d` **4.0.0**. The ESM wrapper and WASM
  matched the tested Lab assets byte for byte. [Worker startup](../src/execution/loadManifold.js)
  loads both from bundled local URLs and runs setup once per worker. Initialization
  failure is explicit. Native objects are released after Boolean operations.
- [Derivation](../src/domain/deriveDesignGeometry.js) preserves the validation,
  scale and ordered sampling contract. A complete exterior starts exactly on
  the axis and stays off it thereafter. Directed strips grow on its left.
  Supporting tangent fans cover outward turns with a 0.0001 mm subdivision
  target. Manifold merges overlaps and closes narrow channels. Axis start
  handling uses the initial offset or the smooth pole tangent. The physical
  terminal face is completed before the temporary envelope is routed.
- [Rim termination](../src/domain/growth/rimConstruction.js) uses the scaled
  authored endpoint tangent where available. Normal is implicit. Horizontal
  must intersect the local wall run. Custom rotates from the normal within
  ±70°. Local trimming or extension preserves the authored tip. Reject remote
  contact, exterior intersections, lost cap coverage and degenerate faces.
  Rim radius remains separate. A saved positive ordered radius yields the
  exterior and an explicit roundness repair control. No automatic reset.
- The envelope constrains the union. Its routing edges and the temporary
  horizontal opening probe never supply measured geometry, spill or capacity.
  [Boundary validation](../src/domain/growth/growthContract.js) checks coverage
  of the complete exterior and cap, connectivity, orientation, contacts,
  simplicity, area and clearance. Each exposed return is traced to source
  strips or corners, including incident contributors and solidified features.
  Canonical vertices restore exact authored traversal, with distinct rim and
  axis edges. Enclosed probe contours are diagnostic only.
- [Physical measurements](../src/domain/physicalMeasurements.js) keep authored
  bounds and construction inputs separate from overall H = max y − min y and
  Ø = 2 max r of verified material. Terminal and spill elevations use the
  physical standing plane. Opening is the aperture at spill. The existing
  cavity walk and slice integration operate only on the validated boundary.
  Sizing checks raw Manifold extrema and an independent signed frustum sum
  on the classified liquid polygon. Lower-level liquid connectivity remains unverified. Ordered fill lines stay disabled.
- Unsupported material leaves a valid editable exterior, marked as such.
  Sealed and multiple-ring examples keep independent drawable contours and
  their bounds for framing. They withhold physical sizing and liquid measures
  pending a validated multi-ring contract. A supported body can still have
  unavailable capacity. No failure invokes the earlier offset constructor.
  The offset differential remains test-only for suites without WASM setup.

## Edits, storage and compatibility

[App](../src/App.js), the [editor workspace](../src/components/ProfileWorkspace.jsx),
parameter controls, both renderers and overlays use one [transaction host](../src/execution/editHost.js).
Each gesture samples the same starting design, coalesces intermediate values
and protects the release. A changed accepted design enters history once.
Provisional results, rejected edits and lock-only switches create no design entry.
Subsequent confirmations bind to the preceding accepted result. Errors remain
visible above the scrolling controls. Typed text commits on Enter or blur.
Cancellation or a failed edit interrupting initial load restores a measurement.
Draft anchors stay free. Apply flushes the latest drawing, and a locked resize
requires confirmation tied to the exact preview. Undo and redo restore design
and associated lock evidence. Opening a document clears history and transient
locks even for the same ID.

The [3a.7 sizing rules](STAGE_2C2B3A7_PHYSICAL_SIZING.md) remain bounded to
128 evaluations. H and Ø edits normally hold the other measured axis.
Preserve Profile Proportions instead uses the authored construction aspect.
Volume is achieved working mL, geometric brim × Fill / 100. Show the saved
request separately. Changing Fill while unlocked reuses the body. Lock Volume
captures the achieved value. Under lock, sizing must verify compensation and
preserve the wet source features and spill branch. An explicit Volume edit
can set a new target. Reject incompatible locks, unsupported coupled solves,
branch changes and unverified results. Keep thickness and source fixed except
for the requested edit. Length tolerance is the smaller of 0.000001 mm and
1e−7 × target. Relative volume tolerance is 1e−10. Display rounding is never
written back on Open.

- The default generator keeps its established shape, roundness and historical
  integral. Verified default dimensions and independent Volume locking are
  active. Untagged custom walls retain nominal dimensions, legacy sizing,
  saved target control, historical calculation and fill projection. No Volume
  lock on those walls. A signed negative-radius historical rim can fail display
  explicitly. No substitute vessel. An unchanged or locally undone historical
  drawing keeps exact source and conflicting samples. Replacing it requires
  confirmation. Reset or import while locked requires an explicit unlock.
- [Document validation](../src/utils/wareDocument.js) accepts Ware v1 and v2.
  Explicit `dimensions.rimMode` or `rimAngle` promotes v1 to v2. No other
  schema change. V2 stays v2 on Undo. Vessel v1–6 migration and v1 promotion
  protect the opened original via a separate destination in
  [ProjectFiles](../src/components/ProjectFiles.jsx). Keep copies for testing.
  Older builds cannot read v2. Stored construction sizes, authoring coordinates,
  IDs, handles, inactive designs, placements and migration evidence survive
  reopening. Recalculation can change the visible dimensions and brim at the
  same saved inputs. Physical output, history, resources and transient Volume
  lock stay outside JSON.
- SVG import retains traversal, checks malformed coordinates and refuses
  disjoint line chains. Pending reads are revoked across source changes,
  editing and replacement. Import success requires an accepted matching
  profile. The existing single-outline selection and SVG subset still apply.

## Execution and display

One replaceable dedicated worker owns initialization, preparation, derivation,
solves and [display preparation](../src/rendering/displayPreparation.js).
Current, draft and candidate have separate immutable sources. Source, session,
lifetime, epoch, generation, geometry and publication revisions, intent and
policy bind a job. Rim mode and angle participate in physical invalidation.
Fill and target changes can reuse construction. Trials stay private. Only
an accepted Apply can promote the cached candidate. One running job, one
replaceable preview and a protected final limit work. Heavy obsolete previews
can be retired on release. A failed final transport gets one fresh retry.
A failed display cannot undo a verified physical edit.

The [presentation owner](../src/execution/presentation.js) ties mode, roughness,
quality and revision to a physical reply. It reuses compatible construction or
rederives the same inputs after replacement. Pending or retained visual output
carries no current measurements, dimension overlay or fill line. An invalid
draft can retain its last drawable under a warning. Installing a new packet
replaces buffers in a mounted scene and preserves orbit controls, camera and
zoom. A view switch that unmounts the canvas can reset the camera. The old
renderer entry points remain available for comparison when the display prop
is omitted. App and draft always supply it, including explicit null on startup.

- Float64 section points retain every traversal. Mirrored SVG uses separate
  subpaths with even-odd filling for holes. Independent indexed lathe strips
  avoid bridges between contours. Sharp growth turns over 30° split shading
  normals. Roughness affects fresh display buffers only. Technical stipple,
  material and edge styling stay on the existing rendering path.
- The worker returns transferable mesh positions, normals, UVs, indices and
  applicable line buffers. [Validation](../src/rendering/displayValidation.js)
  checks shape, sizes, finiteness, bounds, indices, quality and measurement
  agreement before installation. No source array transfers ownership.
  Above 4,096 vertices, a compact [edge implementation](../src/rendering/latheEdges.js)
  matches Three r169 at 1° wireframe and 18° technical. Other revisions use
  Three's implementation. Local comparison found byte parity across 104
  Manifold cases (23 presets and three bowls, two roughness values and both
  thresholds) and 132 additional edge cases.
- Full sectors use `max(12, min(64, floor(160000 / pointCount)))`. Provisional
  3D requests above 4,096 projected vertices use at most 16 sectors, or 12
  above 100,000. Final parameter releases request full quality immediately.
  Draft changes coalesce at 120 ms with explicit flushing and full restoration
  after a 100 ms quiet interval following preview. No physical decimation.
  A 270,000 vertex and 52 MiB conservative transfer budget bounds 3D work.
  Ordered construction above 5,000 samples remains incomplete. Preserve
  the outline and report any further display refusal.

## Verification on 20 December

| Check | Result |
|---|---|
| [Material](../src/domain/growth/materialGrowth.test.js) | All 12 original cases as sampled and editable sources. Original traversal, correspondence, clearance, roles and signed brim verified. Circular joins change the three segmented waist brims. |
| Presets | 19/23 normal brims and 131/161 across Normal, Horizontal and Custom 0°, ±30°, ±70°. Normal exceptions are collision, central crown, narrow neck and collapse. |
| [Finished size](../src/domain/growth/growthSizing.test.js) | 588/588 H and Ø pairs across 12 profiles, seven heights and seven diameters, verified after JSON reopen. The 3a.8a reference resolved 543/588. Both 9 mL regressions verified. |
| Axis plus Volume | 11/16 historical requests and 11/16 at +10% measured axis with current Volume. Sloping return and two crests refuse both axes, bowl 257 refuses fixed H. |
| [Worker parity](../scripts/workerExecution/parity.js) | 659 matched direct, synchronous and dedicated-worker cases, including 588 verified pairs and 10 expected refusals. No obsolete deliveries. Simulated failure recovered with one retry in generation 2. |
| Regression | Focused 22 suites / 278 passed with one optional skip, then targeted recovery, protocol, import and UI checks. Full suite **64 suites / 1,232 passed**, one optional local reference skipped. Includes historical comparisons, measurement, rendering, session, history, protection and round-trip tests. |
| Toolchain | Explicit ESLint on all 82 changed or new JS/JSX paths passed. Production build passed with existing warnings. Checked tracked and new-file whitespace, documentation links, tables and repository state. |

The rectangular foot loses exposed strips as the 6 mm gap closes at t = 3 mm.
Brims at 2.9, 3 and 3.1 mm were 193.35, 192.69 and 192.30 mL. A locked edit
crossing that change is rejected. The rolled lip has a 75.83 mm terminal,
85.140606 mm spill and 190.988732 mL brim. The normal crown has a 59 mm
terminal and 65.4 mm overall height. Its annular opening is diagnostic only.
Custom −70° gives 86.47477 mm overall and 208.870 mL brim.

**Browser coverage.** Production-mode webpack runs mounted the real App in
isolated headless Chrome with WebGL2 and a real worker. The integrated run
used one worker, 63 physical replies, 76 displays and zero reported errors.
Synthetic in-memory pickers exercised ProjectFiles. The tests checked Open,
Save As, reopen, history isolation, SVG import, reset, Undo/Redo, a decreasing
60 → 52 mm rim, recess and projection, foot merging, rolled return, crown,
all termination modes and recovery from a rim collision at t = 4.5 by
changing to 2 mm. The editor drew a new profile, moved anchors and handles,
retained an invalid preview, recovered, flushed, cancelled and applied.
Locked Apply verified 62.85214 × 62.70291 mm at 135.53867 mL. Both-lock
conflict refused the 130 mm request. The viewport produced distinct nonempty
Wireframe, Surface and Technical framebuffers. Checked Top, Fit and Default,
2D mirroring and dimension labels.

Separately, the live development URL received native Chrome keyboard and
pointer input. Enter at 125.25 mm, a 12-move slider drag and one Undo
restored 125.25 mm. All 23 synthetic review files reloaded through the
document reader. Three also opened through Chrome's file input. Checked
screenshots for the rolled lip, plate and crown, including the disabled Volume
display and Edit profile contrast. Owner visual and tactile acceptance and
real destination-picker checks remain separate.

## Measured interaction performance

Apple M4 Pro, Chrome 159, ANGLE Metal, 1440 × 1000 at device scale 1.
[Timing probe](../scripts/displayExecution/timing.js) used the production-mode
Studio with synthetic pointer gestures and a real worker. Timed during
integration before final import, recovery and inspector polish. One worker
handled 939 physical and 1,064 display replies. Cold mount to ready was
111.9 ms. Each ordinary row is p95 of 30 changes per mode after warmup.
Volume requests ranged from 225 to 254 mL. Dense rows show **maxima of
three** per mode. All times are milliseconds to the animation frame after
the first draw submission, with an equivalent frame marker for SVG.

| Profile and parameter | Surface | Wireframe | Technical | 2D |
|---|---:|---:|---:|---:|
| Cylinder · Volume | 34.6 | 33.4 | 34.5 | 34.3 |
| Waist · Volume | 67.6 | 67.5 | 67.4 | 50.3 |
| Recess · Volume | 33.8 | 33.9 | 35.5 | 33.4 |
| Descending · Volume | 34.5 | 33.3 | 34.3 | 34.2 |
| Rolled lip · H 90.5–105 mm | 84.1 | 100.2 | 100.4 | 66.8 |
| Bowl 257 · Volume | 51.1 | 50.9 | 50.8 | 34.2 |
| Bowl 1,025 · Volume | 100.4 | 166.7 | 150.2 | 84.3 |
| Bowl 4,999 · Volume | 484.1 | 534.4 | 599.9 | 483.1 |

- The rolled lip **refused 224 mL** in all four modes in 33.2–33.4 ms.
  An additional inner source strip became wet even though the crest stayed
  the same. Kept the branch check and timed supported axis edits separately.
- The worst ordinary measured main-thread p95 was 4.9 ms against 50 ms.
  This sums dispatch, physical receipt to display submission, display receipt
  to React commit and the drawing callback. It omits intervening work, browser
  internals, GPU execution and scanout. The frame marker is a feedback proxy.
  Ordinary solves met the 250 ms target. At the rolled lip in Technical,
  p95 worker calculation was 40.7 ms, preparation 36.0, transfer 0.3,
  validation 1.4 and receipt through commit 2.0. These intervals overlap.
  At 4,999 samples Technical calculation reached 466.1 and preparation 95.2.
  Dense latency remains above target even with measured main work ≤9.5 ms.
- For 30 waist handle edits per mode, released draft previews took 50.1,
  50.1 and 50.4 ms p95 in Wireframe, Solid and Technical. Full quality
  returned by 167.5, 150.3 and 167.1 ms respectively. Held Wireframe
  including cadence reached 167.7 ms p95 against 170 ms. Full restoration
  took 300.2 ms from that input. Orbit produced 121 intervals at 16.7 ms
  p95, 16.8 ms max, with no extra physical or display work.
- Separate [lifetime check](../scripts/displayExecution/lifetime.js) ran 20
  mount, Open, edit, mode, draft, Cancel and unmount cycles at 1024 × 768.
  Tracked 20 worker transports, 60 observers, 60 GL contexts, 270 drawn
  geometries, 320 drawn materials, 20 composers and 180 packets. Zero live
  tracked resources, RAFs, canvases or transfer-buffer weak references after
  cleanup and forced GC. JS heap rose from 5.16 MB after cycle one to 6.40 MB
  after cycle 20. Native GPU and worker heaps were not measured directly.

## Reproduction and private beta work

Run from the repository root. The browser probes serve temporary optimized
bundles on loopback. Set `CHROME_BIN` if Chrome is in a different location.
The [lifetime script](../scripts/displayExecution/lifetime.js) includes the
resource instrumentation command. Use the JS/JSX paths from
`git diff --name-only fc2ab6e ware-manifold-integration` as explicit
arguments to `./node_modules/.bin/eslint`.

```sh
CI=true npm test -- --watchAll=false --runInBand --testTimeout=15000 src/domain/growth src/execution src/rendering
CI=true npm test -- --watchAll=false --runInBand --testTimeout=15000
npm run build
node scripts/workerExecution/run.js
node scripts/displayExecution/run.js
node scripts/displayExecution/run.js --timing
git diff --check
```

The build used a temporary `BUILD_PATH` outside the worktree. Existing
warnings include the React test-utils act deprecation, Browserslist data,
CRA's undeclared Babel plugin and unused SVG arc variables in
`src/utils/svgProfile.js`. Jest's synchronous transport covers the host and
protocol. Integration suites install the real Manifold package. Historical
unit suites retain the offset comparison. Browser runs check actual asynchronous
loading, structured cloning, buffer transfer and graphics.

Before private beta, prioritise these checks and improvements.

1. Review visual output, camera continuity, rapid gestures, cancellation,
   error messages and keyboard use on owner hardware. Check file destinations
   and compatibility with copies of real work, especially dual-source legacy
   curves and v1 promotion. Test additional browser and GPU combinations.
2. Profile dense Boolean evaluation, clearance, edge preparation, cloning,
   SVG path assembly and full-quality restoration on slower hardware. Extend
   long-session heap and GPU monitoring. Keep pending feedback, hard limits,
   release priority and full-fidelity physical checks.
3. Treat annular basins, complex topology, mixed constraints, branch changes,
   historical negative radii, additional rim cases and physical fill connectivity
   as explicit coverage gaps. No general pouring, air entrapment or manufacture
   guarantee. Expand support with verified fixtures.
4. Restore the integrated build from `ware-manifold-integration`. For a
   pre-integration comparison use a separate checkout of `fc2ab6e` with
   its own locked dependencies. Keep the
   3b tree and v2 copies intact. Reopen original compatible files on that
   build and expect earlier capacity and sizing behaviour. Never downgrade a
   v2 document by deleting fields or substitute engines per vessel.
