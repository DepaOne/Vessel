# Ware — Stage 2C.1C: Ordered external profile geometry

Date: 18 December 2026. Status: implemented locally; awaiting review. **Not committed or pushed**, following the supplementary instruction. Stage 2C.1D has not begun.

Branch: `feature/ordered-profile-geometry`. Behavioural baseline: `d485820e2021c9a53978144e1dea3e458176af85` (`ware-pre-geometry-refactor`). No branch merge, dependency changes or client-file changes.

## Root causes and intentional corrections

The old complete-profile path was repeatedly interpreted as a single-valued wall radius at each height. Endpoint-based inversion, uniform-Y resampling, Y sorting and equal-height maximum-radius merging lost underside recesses, ledges and returning curves. Rendering then reconstructed a flat underside and used an artificial floor above it.

Complete exteriors now bypass all those operations. Their ordered source defines the exterior. The historical algorithms remain explicitly confined to sources without the new interpretation metadata; existing files do not acquire new semantics merely by being opened.

Preview judder had two additional causes: an invalid draft unmounted `Cylinder`, losing its camera, and an inserted validation paragraph resized the panes. Invalid drafts now retain the last valid preview. Validation occupies the existing fixed-height footer; a stale badge overlays the unchanged viewport. Capacity is not reported for the invalid draft. When validity returns, the existing preview component receives the new geometry without remounting. Draft camera restoration retains the exact saved orbit offset, including an underside viewpoint. Normal non-editor framing rules remain unchanged.

`ProfileEditing.test.jsx` intentionally no longer expects an invalid draft to remove the preview. No baseline geometry snapshots were rewritten.

## Geometry architecture and API

| Module | Responsibility |
| --- | --- |
| `orderedExternalProfile.js` | Ordered normalization/scaling, global bounds, adaptive cubic sampling with analytical extrema, structured exterior validation and spatial intersection checks |
| `orderedSvgProfile.js` | Explicit ordered SVG line/cubic/quadratic sampling, including relative and smooth commands; malformed or unsupported input is rejected |
| `orderedVesselGeometry.js` | Separate authoritative exterior, conservative generated cavity, material section and construction diagnostics |
| `orderedLatheGeometry.js` | Existing Three.js revolution winding/normals with collapsed pole triangles removed; no external-profile decimation |
| `customProfileCapacity.js` | Dispatch between unchanged legacy construction and complete exterior construction; existing cavity integration/fill calculations remain in use |
| `editableProfile.js`, `designProfile.js`, `wareDocument.js` | Editor fitting, derived samples, interpretation metadata, stable source identities, strict load/save validation |
| `parameterEditing.js` | Propagate interpretation and prevent capacity solving against unavailable interiors; permit construction repairs |
| `ProfileWorkspace.jsx`, `ProfileEditor.jsx`, `cameraView.js` | Live/stale preview handling, immediate validity transitions, bounded continuous-drag publication, stable draft camera |

The main calculation is:

```js
deriveOrderedVessel(points, height, diameter, thickness, rimRadius)
// { status, validation, reason?, outerProfile, innerProfile, latheProfile }
```

Statuses are `invalid-exterior`, `unsupported-interior` and `valid`. `validateExterior()` reports a reason and affected sampled segment indices where applicable. Samples and construction outputs are derived data; they are not added to persisted editable source geometry.

`getCustomProfileCapacityMl()` and `getCustomProfileFillLine()` accept `sectionKind` as their final argument. They return `null` for unavailable construction, never a plausible zero or the previous design's measurement. `createCustomCupLatheProfile()` and the 2D section consume the same construction output.

## Coordinate conventions and dimensions

- Editor and SVG coordinates have **y down**. Physical radial profiles have **y up**.
- Editor x=0 is the rotational axis. In a newly imported SVG, the first endpoint's x establishes the axis; crossing to its left is rejected. Transformed SVGs must have transforms applied before import.
- SVG/editor conversion explicitly negates y, then shifts by the global minimum. No endpoint comparison decides orientation.
- The physical standing plane is `minY` over the complete exterior. Overall height is `maxY - minY`; diameter is twice the maximum radius. The rim need not be the highest point.
- Cubic x/y derivative roots are included in sampling, so extrema between anchors participate in bounds. Adaptive subdivision uses a control-hull distance bound of 1e-5 times the source control bounds' characteristic span. Samples retain traversal order.
- The underside endpoint stays at x=0 and moves freely in y. A 3 mm recess remains 3 mm above the standing plane at its original dimensions.
- Complete editor Apply uses the drawn physical bounds. Numerical edits scale the complete profile without sorting it. SVG import retains the existing fit-to-current-height workflow, with its radial proportions preserved.
- Rendering shifts by `-height/2` after standing-plane normalization. 2D/3D annotations share the same overall dimensions.

## Source and file compatibility

`profile.sectionKind: 'complete-exterior'` distinguishes new interpretation from the historical wall interpretation. Editable models carry the same metadata, which strict validation checks for agreement. Omitted metadata means legacy interpretation; unknown metadata is rejected. Older strict Ware readers reject the additional field instead of silently interpreting a new exterior as a wall.

Default, sampled and editable sources remain distinct. Editable source anchors, handles, anchor IDs, segment IDs/types and document migration provenance are retained. New editable source files store curves rather than derived construction geometry.

New default drawing drafts and new SVG imports use complete exterior interpretation. An unchanged legacy editor draft retains its interpretation, including after local Undo restores all original coordinates. An actual geometry edit of an axis-origin legacy draft adopts complete exterior interpretation on Apply. Historical samples/curves with a conflict continue to be retained until an explicit profile edit replaces that source, as before.

Load validates before replacing work. Import and parameter editing validate before installing state. Invalid exterior drafts remain editable and cannot be applied. Apply is one history transaction; Cancel creates none. Undo/redo restores exact snapshots including interpretation. Inactive designs and their histories remain independent. Visual settings and camera stay outside design history. Existing migration Save As protections are unchanged.

## Supported exterior cases

Synthetic regression fixtures cover cylinders, conventional custom cups, bowls, flat bases, a 92 × 59 mm recessed cup, a horizontal standing ring, repeated heights with different radii, ledges, re-entrant corners, narrow necks/wide shoulders, successive vertical reversals, deep recesses and a rim below the highest point. A separate curved recessed fixture retains original Bézier handles through save/reopen.

There is no monotonic-height requirement on the exterior. Self-intersections, axis crossings, retraced/degenerate segments, nonfinite coordinates and insufficient geometry are rejected. Handles that move the actual curve across the axis are detected. No mould-release restrictions are imposed.

New SVG import supports open `M/L/H/V/C/S/Q/T` paths and ordered polyline/line data. Unsupported commands (including arcs and closed paths), multiple subpaths, unapplied transforms, malformed input and oversized sampled imports are reported instead of being silently approximated or truncated. Previously saved SVG-derived profiles still reopen through their stored legacy representation. SVG unit/transform support beyond these rules remains an import limitation.

## Interior limitations — explicitly deferred to 2C.1D

### A. Conservative horizontal floor

The supported cavity starts above the highest underside point preceding the last standing contact, plus requested thickness. Its floor is horizontal. The ascending wall uses perpendicular line offsets with miter joins, clipped at the floor and rim. Clearance is checked against every exterior segment in the bounded construction workload. The external recess is never counted as liquid volume.

For the 92 × 59 mm, 3 mm recessed fixture with 2 mm thickness and zero rim radius, the interior floor is at 5 mm. **This is not a contour-following inner underside.** Material above lower parts of the foot can be thicker than requested. The exterior is not flattened, and requested thickness is not silently reduced.

### B. Returning walls and unsupported cavities

A valid exterior may have no supported generated interior. Returning walls, horizontal wall ledges, a lower rim than the global top, severe offsets, excessive thickness, and other failed clearance checks produce an exterior-only result. Both 2D and 3D preserve that exterior. The 2D outline stays open and unfilled rather than implying a valid material section.

The viewport, inspector and editor communicate **exterior only, no validated material thickness or capacity**. Fill geometry and actual capacity are unavailable. Target volume and fill-dependent solving are blocked. Height/diameter editing continues; the existing target is retained as an intention while no actual capacity exists. Thickness/rim edits can repair construction without running an invalid capacity solve; successful repair recalculates actual usable volume.

Rounded rims on complete exteriors are currently unsupported when `rimRadius > 0`: the old fillet changes the authoritative outer curve, so it cannot be reused silently. A zero rim radius enables the supported cavity where the other checks pass. Legacy rounded rims remain unchanged.

Interior work is limited to 512 non-collinear turns after removing collinear vertices **only from the derived offset workload**. The full exterior/source is retained. Dense or complex exteriors outside this budget remain editable/saveable and visibly exterior-only.

## Performance and preview behaviour

- Source point/anchor limit remains 10,000. Existing estimated editor sampling-work safeguards remain; adaptive derived sampling is bounded at 120,000 points with a recursion limit. No overflow silently drops points.
- General intersection validation uses spatial bins and bounding-box rejection. Monotonic paths have a linear validation fast path after retracing checks; this is an optimization, not an acceptance restriction on returning paths.
- Construction caches the last result per source array and construction parameters. Source arrays are treated as immutable by the editing flow.
- Preview sampling depends on anchors/interpretation, not mirror preferences. Continuous drafts are coalesced at the existing 120 ms interval; validity transitions publish immediately. A memoized preview receives identical geometry throughout invalid updates, so it neither rebuilds the mesh nor remounts the renderer.
- Fixed-height feedback/readout regions prevent validation from resizing the WebGL viewport. Normal view controls remain available on the retained preview.
- Redundant document validation during reopening was removed without bypassing validation of untrusted input.

Observed locally, not cross-machine guarantees:

| Check | Observation |
| --- | --- |
| Checkpoint suite | 24 suites, 274 passed, 1 skipped; 10.334 s |
| Initial new dense document reopen investigation | approximately 376 ms |
| After validation optimization | approximately 50 ms for 10,000-point document reopen |
| Nonmonotonic 10,000-point validation plus 12-sided revolution | approximately 214 ms; 367 ms in the final run alongside the production build; all 10,000 profile points retained |
| Dense 1,001/10,000-point editor/file workflow suite | approximately 5.4 s after optimization, versus 9.7 s during investigation |
| Expanded suite, sequential verification | 27 suites, 315 passed, 1 skipped; 10.673 s |
| Final verification, concurrent with production build | 27 suites, 315 passed, 1 skipped; 13.809 s; dense workflow suite 6.455 s, document reopen 51.3 ms |

The suite command uses the same 15-second Jest timeout as checkpoint verification, not an increased timeout to conceal a regression. Testing Library's short asynchronous wait timeout was not increased. The extra full-suite time includes new geometry/preview/file tests. Existing 10,000-anchor DOM editing remains a significant cost. The 120,000-derived-sample upper workload has not received interactive hardware acceptance; Three.js's 160,000-vertex target is soft because it retains a minimum radial tessellation. Extreme drafts can still be costly and need a later explicit quality/budget policy that preserves source and geometric features.

## Automated verification

Commands:

```sh
CI=true npm test -- --watchAll=false --runInBand --testTimeout=15000
npm run build
git diff --check
```

The expanded suite covers exterior ordering/extrema, invalid actual curves, safe and unavailable interiors, capacity exclusion, pole triangles/normals, 2D/3D shared section data, SVG ordering/orientation/rejection, actual editor Apply/Cancel, history, source identity/handles, inactive designs, save/reopen, strict new metadata validation, retained preview mesh lifetime, exact underside camera restoration and dense-source timings. Existing camera threshold, technical stipple and legacy regression suites remain in place.

Final verification: **27 suites passed, 315 tests passed, 1 skipped**. `git diff --check` passes. Production build passes with the existing CRA/Babel/Browserslist, unused-variable and App hook dependency warnings. No new dependency was installed. The optional private-reference test remains skipped; synthetic fixtures were used throughout.

## Changed files

- Geometry/import: `src/utils/orderedExternalProfile.js`, `orderedVesselGeometry.js`, `orderedLatheGeometry.js`, `orderedSvgProfile.js`, `customProfileCapacity.js`.
- Source/document/edit adapters: `src/utils/editableProfile.js`, `wareDocument.js`, `src/domain/designProfile.js`, `parameterEditing.js`.
- Views and controls: `src/App.js`, `App.css`, `src/components/Cylinder.js`, `ContainerSVG.js`, `SVGImporter.js`, `ProfileEditor.jsx`, `ProfileEditor.css`, `ProfileWorkspace.jsx`, `src/utils/cameraView.js`.
- Verification: `src/testFixtures/ordered/profiles.js`, `src/utils/orderedExternalProfile.test.js`, `cameraView.test.js`, `src/OrderedProfileWorkflow.test.jsx`, `ProfileEditing.test.jsx`, `src/components/ProfilePreviewStability.test.jsx`, `ProfileEditor.test.jsx`.
- Documentation: `WARE_STAGE_2.md` and this report.

The working tree intentionally contains these uncommitted changes. HEAD remains the checkpoint `d485820e2021c9a53978144e1dea3e458176af85`; no remote write was made.

## Manual acceptance and review still needed

Designer-reported checks during this session successfully covered deep recesses, multiple vertical reversals, acute re-entrant corners, overhangs/returning walls and rim endpoints below maximum height. These are preserved in exterior regression fixtures.

Agent UI inspection confirmed a live editor and explicit unavailable-cavity feedback. An isolated native-browser test attempt stopped when the browser reported concurrent user interaction; the active drawing was not deliberately replaced. No complete agent-operated visual acceptance sequence or automated screenshot comparison is claimed.

Still requiring designer review: the new retained-preview behaviour through repeated self-intersections; camera continuity and stable pane layout on recovery; the 92 × 59 mm curved recess viewed upside down and in 2D; and visual confirmation of edit/Apply/re-edit/undo/redo/save/reopen. The corresponding data/history workflows are automated, but this does not substitute for visual acceptance. Confirm the conservative flat inner floor and explicit exterior-only presentation are understood before proceeding.

## Proposed Stage 2C.1D scope — not implemented

1. Define separate ordered exterior, underside/material boundary, inner cavity and opening/rim semantics. Separate overall height from rim/spill height.
2. Derive a contour-following interior for recessed bases, with explicit offset joins and robust intersection/axis/thickness validation. Preserve the authoritative exterior; never silently reduce specified thickness.
3. Extend interior support to returning walls and undercuts. Keep unsupported/invalid results explicit; do not impose manufacturing release angles.
4. Replace the monotonic-cavity integration assumption only after validating the cavity representation. Test signed/closed-boundary volume and fill clipping against independent analytical and synthetic cases; exclude external recesses and account for lower openings.
5. Reconcile rounded-rim construction with the source-defined exterior and validate complete material sections, normals, minimum thickness and cavity continuity in both views.
6. Integrate valid/unsupported results with existing parameter solving/history without introducing constraints, new editing modes, mould tools or export. Benchmark complex offsets and retain stable preview behaviour.

Stop after this review; do not merge or start 2C.1D automatically.
