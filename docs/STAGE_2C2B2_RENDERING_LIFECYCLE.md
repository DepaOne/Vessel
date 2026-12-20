# Stage 2C.2b.2 — Rendering adapters and scene lifecycle

20 December 2026. Implemented and automated checks passed. Based on `5ecec61`
on `feature/ordered-profile-geometry`. The six partial
rendering files found on resumption were completed without discarding other work.
2C.2b.3 has not begun. Manual visual acceptance remains outstanding.

## Opt-in rendering contract

`Cylinder` and `ContainerSVG` accept an optional `derivedGeometry` result from
`deriveDesignGeometry()`. Omit it (`undefined`) to retain the existing default/
custom profile construction paths. An explicitly supplied unavailable result
(including null) draws no vessel; it never falls back to the default cup.

`prepareDerivedGeometry()` in `src/rendering/derivedGeometryAdapter.js` reads the
unified selectors and exposes drawable points/boundary, closure, interpretation,
framing and authored measurements. It does not sample source curves, construct
an offset, classify cavities or calculate capacity. It reads frozen results
without modifying them. A valid current exterior renders as an open surface/path
when material is unavailable. Malformed declared material connectivity is rejected,
not repaired or implicitly closed. Retained-preview selection/freshness remains
owned by 2C.2b.1, not by these adapters; later consumer activation must route that
metadata and withhold current measurements for stale previews.

`boundaryTraversal()` consumes indexed `from`/`to` edges in their declared order.
Vertex-array order does not determine traversal. Consecutive edges must connect;
closure must match the explicit `closed` flag. Disconnected/repeated chains,
invalid indices or invalid radial coordinates are rejected. A supported material
boundary must explicitly be closed. No height sorting, axis inference or rim
construction occurs here.

`createOrderedLatheGeometry()` now accepts either this explicit boundary or its
existing open point-array input. The declared rim and axis closure edges are
included in the lathe path. Axis-only strips produce no area and the existing
collapsed-triangle filtering remains unchanged. There is no invented disc across
the opening or endpoint cap. Three.js winding and radial tessellation are retained;
this rendering mesh is not a welded/manufacturing-certified topology.

SVG follows the same traversal: filled closed material sections, stroked open
exteriors and mirrored graphic convention. Camera/SVG fitting uses drawable
extent; dimension values and their placement use authored exterior measurements.
`dimensionLayout` accepts an optional vertical centre (zero by default) so an
overshooting derived rim does not redefine physical height. Ordered visual fill
is withheld. Legacy paths may retain an explicitly supplied fill line without
reconstructing it in the unified adapter.

## Persistent scene and replaceable resources

`src/rendering/vesselScene.js` owns one scene, renderer, camera, OrbitControls,
lighting setup, resize observer and animation loop per mounted viewport.
`Cylinder` replaces a presentation group containing meshes/lines/materials and,
for technical mode, its composer/passes. Geometry updates do not replace controls,
reset orbit/dolly or create another observer/animation loop. Zoom updates framing
without rebuilding meshes. Resize uses the established camera utility and updates
renderer/composer size. Default/Top/Fit still use the existing camera functions.
Draft view preservation and the existing growth-to-minimum-fit behaviour remain.

Presentation disposal deduplicates geometries and materials, explicitly includes
the otherwise-unattached wireframe base geometry, and disposes all composer passes
and targets. Unmount also cancels animation, disconnects resize, disposes controls
and renderer, loses the context and removes the canvas. Cleanup is idempotent,
including React StrictMode remounts; late resize callbacks do no work.

Surface materials, technical stipple shader/uniform conventions, feature edges,
OutlinePass settings (including disabled pattern texture), lights and noise formula
remain unchanged. Roughness modifies newly allocated display vertices only;
physical source/results and capacity stay untouched. Appearance changes can still
replace the whole presentation; material-only update optimization is not part of
this increment.

## Scope boundary and files

Changed existing code: `Cylinder.js`, `ContainerSVG.js`,
`orderedLatheGeometry.js`, `dimensionLayout.js` and its test.
New rendering modules/tests: `derivedGeometryAdapter.js` / `.test.jsx`,
`vesselScene.js` / `.test.jsx`.

App and ProfileWorkspace do not pass `derivedGeometry` and were not modified.
No production solver/capacity activation, geometry-construction algorithm, rim
policy, offset, dependency or persistence change. The persistent scene lifecycle
is active on existing rendering paths; the new unified data path remains opt-in.
Existing agent/handover/R&D documents and the untracked offset proposal were
preserved. This report, the live handover/index and roadmap status were updated.
The external knowledge-base bundle is a dated snapshot and was not rewritten.

## Verification

- Focused adapters/lifecycle/camera/dimensions/ordered-exterior tests: **5 suites,
  66 tests passed**.
- Complete suite with `--testTimeout=15000`: **39 suites passed, 561 tests passed,
  one existing optional test skipped**.
- Changed-file ESLint: **zero errors and zero warnings** (toolchain emits existing
  CRA/Browserslist notices).
- Production build: **passed**, with existing App hook/unused-variable and
  svgProfile unused-variable warnings. Existing React test-act/CRA notices remain.
- `git diff --check`: clean.

Coverage includes permuted vertex indices, directed/reversing open traversal,
explicit/malformed closure, rim annulus and collapsed axis triangles, material
overshoot versus authored dimensions, exterior-only and unavailable states,
immutable unified inputs, no physical-helper calls on unified paths, default/
legacy profile coordinates, explicit legacy fill, roughness isolation, technical
shader/pass settings, resource deduplication, stable scene/control identities,
zoom/resize and draft framing, mode changes, unavailable transitions and StrictMode.
Tests use real Three.js geometry/camera math with mocked WebGL/OrbitControls and
postprocessing resources; they do not certify GPU appearance or gesture feel.

## Manual visual acceptance still required

1. Open default, legacy editable and complete ordered vessels. Orbit and dolly,
   then edit height/diameter/thickness, undo/redo and switch render modes. Confirm
   the same viewing direction and established scale/growth behaviour.
2. In Edit profile, drag valid geometry through a transient invalid state and back.
   Check retained-preview labelling, camera stability, split-pane resize and Apply/
   Cancel. Existing preview policy should remain unchanged.
3. Compare wireframe, solid and technical views: crisp edges, stippling controls,
   lighting, opacity and roughness. Check Default/Top/Fit, dimensions and legacy
   fill lines; resize while zoomed and after switching modes.
4. Before future unified activation, visually inspect opt-in cylinder, flare,
   recessed and returning profiles plus exterior-only/unavailable results in a
   local test harness: opening stays open, rim/axis connections follow the supplied
   boundary, physical labels do not include derived overshoot, no ordered fill.
5. Repeatedly open/close the editor and change modes; check for duplicate canvases,
   controls, loops or resource growth in browser diagnostics.

No confirmed implementation blocker remains. Multi-component material rendering,
manufacturing mesh validation, additional rim treatments and unified consumer
activation remain outside this increment. Stop for review before 2C.2b.3.
