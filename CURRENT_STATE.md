# Vessel — Current State Audit

**Audit date:** 2026-12-17
**Audit scope:** Current workspace, source tree, tests, build configuration and live application behavior
**Repository state:** Feature branch `feature/cup-design-controls`, with local/uncommitted edits present at audit time

This document describes the application as implemented at the time of the audit. Items marked “Verified” were established from source or an executed test/build. Items marked “Assumption” are inferred where runtime or design intent could not be proven. Items marked “Recommendation” are architectural guidance rather than current behavior.

---

## 1. Project overview

### Current functionality

Verified current features:

- Parametric vessel editor for overall height and diameter.
- Usable-volume and 90%-default fill-percentage controls.
- Wall-thickness and rim-roundness controls.
- Default cup profile and selectable custom/imported/drawn profiles.
- Proportion locking for custom profiles.
- Hollow custom geometry with an inner wall and base.
- 2D side-profile view with mirrored wall rendering.
- 3D surface, wireframe and technical render modes.
- 3D orbit controls, default/front/top/fit camera views and zoom.
- 2D trackpad zoom and fixed 2D dimension control.
- 2D and 3D dimension overlays.
- Optional fill-level ring/line.
- 2D profile drawing/editing workspace with live 3D preview.
- SVG profile import and profile sampling.
- Project naming, save/open/download and browser file-picker support.
- Undo/redo inside the profile editor.
- Draft isolation: profile changes are previewed separately until Apply.
- Cancel restores the previously applied vessel/profile.

Not currently implemented:

- STL, OBJ, GLB or other mesh export.
- Print-bed or prototype/mould generation.
- Handles, spouts or assemblies.
- Catalogue, collections or rating systems.
- Infinite 2D canvas or multiple objects.
- Cross-object selection/focus.
- Parametric generative arrays.
- Non-destructive object history outside profile undo/redo.
- Boolean/CSG modelling.
- Lofted, multi-section or solid cross-sectional modelling.

### Technology stack

- React 18.3.1.
- Create React App 5 / `react-scripts` 5.0.1.
- JavaScript with JSX; no TypeScript.
- Three.js 0.169.0 for WebGL rendering and lathe geometry.
- `three/examples/jsm/controls/OrbitControls` for 3D orbit.
- Three.js postprocessing: `EffectComposer`, `RenderPass`, `OutlinePass`, `OutputPass`.
- `bezier-js` for cubic profile segment projection/splitting in the editor.
- Browser SVG APIs and the DOM SVG path parser for 2D editing/import.
- `three-csg-ts` is listed in dependencies but no active import or use was found.
- Testing Library, Jest and `react-scripts` test runner.
- HKGrotesk local font files.

The package name remains `cylindrical-container-calculator`, despite the application header naming changing to “Ware”. Internal types and file formats are still vessel-oriented.

### Build and development environment

Scripts:

- `npm start` — CRA development server.
- `npm test` — Jest/React Testing Library.
- `npm run build` — production bundle.
- `npm run eject` — ejects CRA; not currently used.

Verified baseline:

- 14 test suites pass.
- 50 tests pass.
- `npm run build` succeeds.
- Production bundle is small enough for the current prototype, with a main bundle roughly 203 KB gzip at the audit run.
- Build output has existing ESLint warnings for unused functions/imports and hook dependencies.
- CRA/Browserslist and `babel-preset-react-app` deprecation notices are present.

The README is still largely the default Create React App document and does not describe Vessel's actual feature set or geometry model.

---

## 2. Architecture

### Directory structure

```text
public/
  index.html
  manifest.json
  favicon/logo assets

src/
  App.js                     Central application state and parameter handlers
  App.css                    Main application, inspector and viewport styling
  index.js                   React entry point
  index.css                  Global defaults
  setupTests.js              Jest DOM setup

  styles/
    theme.css                CSS custom properties and palette

  components/
    ContainerSVG.js          Pure 2D side-profile renderer
    Cylinder.js              Three.js vessel renderer and render modes
    DimensionOverlay.jsx     Shared SVG height/diameter annotation graphic
    Cylinder.css             3D viewport and dimension overlay styling
    ProfileEditor.jsx        Editable Bezier/anchor drawing workspace
    ProfileEditor.css        Editor and split-workspace styling
    ProfileWorkspace.jsx     Live draft state plus 3D preview
    SVGImporter.js           SVG element/path import and sample extraction
    SliderWithInput.js       Reusable range/number control
    ProjectFiles.jsx         Browser save/open/download UI

  utils/
    vesselCapacity.js        Default cylindrical/rim volume math and dimension solving
    customProfileCapacity.js Custom-profile wall, cavity, rim and fill geometry
    defaultCupProfile.js     Default profile point/rim construction
    profileDimensions.js     Profile bounds and aspect/scale helpers
    revolvedProfileVolume.js General revolution integration and fill-height solver
    editableProfile.js       Anchor-to-SVG sampling and saved editor-model conversion
    svgProfile.js            SVG path tokenizer/sampler/normalizer
    cameraView.js            Three.js camera framing and exact view controls
    dimensionLayout.js       3D projected dimension placement
    saveLoad.js              JSON project serialization and migration
```

Tests are colocated with components and utilities. There are 14 suites covering profile handling, dimensions, persistence, camera framing, project files and profile editing.

### Major responsibilities

#### `src/App.js`

`App` is the application coordinator and currently owns nearly all user-facing state:

- Usable volume.
- Overall height and diameter.
- Wall thickness and rim radius.
- Fill percentage and fill-line visibility.
- Active 2D/3D view.
- 2D/3D zoom.
- Render mode.
- Mesh appearance options.
- Stroke colour.
- Custom profile and editable profile model.
- Editor open state.
- Proportion-lock preference.
- Dimension visibility.
- Project load/save callbacks.

It also contains parameter synchronization logic. Changing a parameter usually recalculates geometry dimensions to preserve usable volume. This is a strong feature concept but is implemented in a large component rather than a domain state/store abstraction.

Key handlers include:

- `updateFromVolume()`
- `updateDiameterFromHeight()`
- `updateHeightFromDiameter()`
- `updateThickness()`
- `updateFillLevel()`
- `updateRimRadius()`
- `updateProfileProportionLock()`
- `handleProfileImported()`
- `handleProfileFromEditor()`
- `getProject()` / `loadProject()`

#### `src/components/ContainerSVG.js`

Renders the side-profile view as a filled SVG. It:

- Fits the profile in the viewport.
- Uses separate short/wide and tall/aspect fit ratios.
- Mirrors the right-hand wall path to the left-hand wall.
- Draws custom/default rim and cavity profiles.
- Draws the optional fill line.
- Hosts the fixed 2D dimensions view as a shared `DimensionOverlay`.

The function `buildSideProfilePath()` converts profile points into an SVG `M/L/Z` path.

#### `src/components/Cylinder.js`

Owns the Three.js scene lifecycle:

- Creates camera, renderer, controls and scene.
- Builds default or custom lathe profiles.
- Applies surface roughness in vertex space.
- Adds fill ring geometry.
- Creates surface, wireframe or technical render modes.
- Configures technical `EffectComposer` outlines.
- Projects dimension annotations in the animation loop.
- Disposes geometries/materials/renderer/context on effect cleanup.

The effect rebuild is rerun for many state/appearance dependencies. Camera state is preserved through `cameraViewRef` and `configureVesselCamera()`.

#### `src/components/ProfileEditor.jsx`

Provides a direct SVG editor for anchor points and cubic Bézier handles. It has:

- Select, draw, insert and pan tools.
- Anchor and handle drag operations.
- Curve/line conversion.
- Smooth selected anchor.
- Delete selected point.
- Undo/redo.
- Fit to drawing.
- Clear.
- Mirror preview.
- Lock X to zero or to the right of the axis.

History is in component refs and contains snapshots of the current anchor array. It is not a reusable editing-history service.

#### `src/components/ProfileWorkspace.jsx`

A split profile-editing view:

- `ProfileEditor` owns temporary draft state.
- `ProfileWorkspace` samples the draft every state change.
- It computes preview diameter and capacity.
- It creates a live `Cylinder` preview.
- Cancel restores the original vessel because no draft is applied to `App`.
- Apply calls `App.handleProfileFromEditor()`.

This is one of the strongest recent architectural additions.

#### `src/components/ProjectFiles.jsx`

Manages project naming and browser file operations:

- File System Access API save/open when available.
- Reuses a save handle for Save.
- Save As chooses a new destination.
- Fallback download/upload for browsers without the File System Access API.
- Async status/error UI.

### Data flow

Verified simplified flow:

```text
User parameter -> App state handler
               -> geometry utility recalculates height/diameter
               -> customProfile/default profile utility
               -> App rerenders 2D ContainerSVG and/or 3D Cylinder

User profile edit -> ProfileEditor model
                  -> 120 ms published snapshot
                  -> ProfileWorkspace preview model
                  -> sample points + preview capacity
                  -> live Cylinder preview

Apply profile -> sampleEditorProfile/editable model
              -> App customProfile/editableProfile state
              -> 2D and 3D renderers

Save -> App getProject() -> serializeProject() -> JSON
Open -> deserializeProject() -> App loadProject() -> state restoration
```

### State management

- No Redux, Zustand, MobX or context store.
- `useState` and `useCallback` in `App` are the system of record.
- `ProfileEditor` owns draft-only state.
- `ProfileWorkspace` owns preview render mode and draft preview model.
- `Cylinder` owns Three.js scene/camera refs and animation state.
- `SliderWithInput` owns temporary text drafts while editing.
- `ProjectFiles` owns project name/status/save handle state.
- Persistence is JSON, not browser storage or a database.

This is understandable for a single vessel, but does not model multiple design objects or independent scene/document state.

---

## 3. Geometry engine

### Profile representation

The canonical render profile is currently a flat array of radius/height points:

```js
{ x: radius, y: height }
```

Important representations:

- `customProfile`: sampled normalized points used by the 2D/3D custom geometry.
- `editableProfile.editor.anchors`: persistent anchor/Bezier handle model.
- `anchorsToPath()`: converts anchor handles to an SVG path string.
- `svgPathToPoints()`: re-samples the path into point arrays.
- `normalizeProfile()`: removes x/y offsets and normalizes orientation.
- `createEditorModel()`: restores saved Bezier handles into the current overall dimensions.

The default profile is created by `createDefaultCupProfile()` and includes an outer and inner profile plus rim arcs.

### Curves and interpolation

`bezier-js` is used in `ProfileEditor` for:

- Finding the nearest cubic/linear segment.
- Splitting a segment.
- Projecting the mouse point onto a Bezier curve.

The editor stores optional `c1` and `c2` handles:

```js
{ x, y, c1: { x, y }, c2: { x, y } }
```

Segment `i -> i+1` uses:

- `anchors[i].c2` as curve control 1.
- `anchors[i+1].c1` as curve control 2.

The live profile implementation is mixed:

- The editor maintains true anchor/handle data.
- The renderer normally receives only a sampled point array.
- Cubic handles are not retained as geometric scene objects after sampling.
- Applying a profile stores both `customProfile` and `editableProfile`, but 3D geometry is derived from sampled points.

This supports editing but is not yet a non-destructive parametric curve model.

### SVG import

`SVGImporter.js` parses:

- Paths.
- Polylines.
- Polygons.
- Lines.
- Rectangles.

It prefers the path with the largest vertical span. It performs:

- Dedupe.
- Collinear simplification.
- Decimation.
- Center-axis translation.
- Upside-down flip.
- Y minimum translation.
- Uniform resampling by Y.

It is much stronger than a basic importer but is heuristic, not a general CAD/SVG profile importer.

Known limitations:

- Arc handling in `svgPathToPoints()` is currently a fallback rather than a complete robust elliptical-arc implementation.
- Imported paths are chosen heuristically rather than by an explicit user selection or profile-classification layer.
- Mirroring is a display/edit preference rather than a geometric topology guarantee.
- Imported profile quality is affected by SVG transforms, units and document transforms that are not all normalized explicitly.
- It is not clear that all SVG path commands are preserved semantically through sampling.

### 3D geometry generation

`Cylinder.js` creates `THREE.LatheGeometry(points, radialSegments)` from the profile.

Verified properties:

- Lathe profile points are in the X/Y plane.
- X is radius.
- Y is height.
- Radial segments are initially 64.
- The point array is capped around 400 profile points.
- Estimated vertex count caps radial segments to avoid unreasonable meshes.
- Geometry is translated down by `height / 2` so the vessel centre becomes world origin.
- Wireframe uses `THREE.EdgesGeometry`.
- Surface uses `THREE.MeshStandardMaterial`.
- Technical mode adds feature edges and `OutlinePass`.

There is currently no exportable mesh serialization or STL/OBJ pipeline.

### Default vessel geometry

`createDefaultCupProfile()` builds:

- Axis point at X=0, Y=0.
- Outer radius/base.
- Outer wall up the side.
- Rim arc in square/rounded/elliptical cases.
- Inner radius across top.
- Inner wall down to base thickness.
- Axis point at the base.

The default rim has Adobe-like qualitative behavior:

- 0 radius = square edge.
- Radius <= half wall thickness = rounded cross-section.
- Radius above that threshold = elliptical crown behavior.

### Custom wall and internal geometry

`customProfileCapacity.js` is now the custom-profile wall engine.

It:

- Samples the custom profile by Y.
- Deduplicates equal-Y points using the maximum radius.
- Resamples outer wall radius over 64–400 points.
- Creates a base at `thickness`.
- Generates an inner wall.
- Creates a closed lathe profile.
- Computes cavity volume by frustum integration.
- Generates fill-line interior points.
- Approximates perpendicular offsets for sloped wall segments.

A straight wall offset is handled as radius minus thickness; the floor join is explicit.

Known geometry cautions:

- The perpendicular offset is a point-normal approximation, not a robust 2D polygon offset or join operation.
- It is vulnerable to self-intersections on concave profiles or sharply changing curves.
- It may not preserve exact nominal thickness around joins.
- The inner rim construction is combined with a separate wall algorithm and needs validation for concave and undercut profiles.
- Base thickness is currently horizontal/vertical rather than derived as a proper closed offset surface.
- The default and custom cavity engines do not share one single canonical wall model.

### Volume calculations

Default volume uses inner height and inner radius:

```js
volumeMm3 = PI * innerRadius^2 * (height - thickness)
capacityMl = volumeMm3 / 1000
```

Custom volume is integrated with a frustum formula over inner profile segments:

```js
PI * segmentHeight * (r0^2 + r0*r1 + r1^2) / 3
```

Usable volume semantics:

```js
fullCapacity = usableVolume * 100 / fillLevel
```

The fill ring is solved by binary search against cumulative revolved interior volume.

`vesselCapacity.js` uses binary/analytical size solving for default cylinders.

`customProfileCapacity.js` uses binary scaling of overall height and diameter for custom profiles.

Dimensional constraints:

- Height has an explicit 10–1000 mm UI range.
- Diameter has an explicit 10–1000 mm UI range.
- Thickness is 0.1–10 mm.
- Rim radius is 0–10 mm.
- Fill level is 1–100%.
- Volume is 1–10,000 mL.

These constraints are UI/state constraints, not a complete manufacturability rule engine.

### Mesh/export integrity

There is no real mesh export implementation.

Verified gaps:

- No STL writer.
- No OBJ/PLY exporter.
- No 3MF exporter.
- No mold/prototype splitter.
- No mesh manifold repair.
- No topology validation.
- No normal/edge repair pass.
- No units manifest export.
- No separate hollow/solid boolean model.

`three-csg-ts` is unused and should not be assumed to solve handles/assemblies/booleans.

---

## 4. Editing and interaction

### 2D/3D relationship

The app provides two visual representations:

- 2D: mirrored side section in `ContainerSVG`.
- 3D: lathed representation in `Cylinder`.

They share:

- Overall dimensions.
- Wall thickness.
- Rim radius.
- Fill line.
- Custom profile points.
- Stroke colour.
- Dimension visibility.
- Zoom state where applicable.

They are not two independent parametric models. The 2D view derives a side profile from the same profile utility and 3D derives lathed geometry from the same profile.

Current 2D behavior:

- The profile is mirrored left/right.
- Wall is filled using stroke colour.
- Fill line is drawn horizontally.
- 2D dimensions use `DimensionOverlay` and move with zoomed geometry.
- Trackpad wheel zoom is scoped to the `.visualization-container` rather than the control panel.
- Inspector wheel/scrolling is not intercepted.
- Short/wide profiles use a smaller 62% fit; taller profiles use an 82% fit.

### Parameter editing

`SliderWithInput.js` is a reusable paired range/number control with a temporary text draft. It clamps numeric input to min/max and prevents blank input from immediately overwriting state.

Synchronisation behavior:

- Default profiles: every parameter change recalculates overall dimensions to preserve usable volume.
- Custom profiles: dimension controls can alter height/diameter.
- Proportion lock on: height/diameter remain aspect-ratio coupled.
- Proportion lock off: height and diameter stretch independently.
- Custom volume/thickness/rim/fill updates use uniform scaling against the custom cavity.

This is good prototype-level dimensional coupling, but parameter dependencies are spread across `App` rather than declared in a model or constraint solver.

### Editor tools

Verified profile editor tools:

- Select.
- Draw.
- Insert point.
- Pan.
- Smooth.
- Curve.
- Line.
- Delete.
- Undo.
- Redo.
- Fit.
- Clear.
- Mirror preview.
- Lock right of axis.
- Drag anchors and handles.
- Mouse wheel/SVG zoom.
- Space-drag pan.

Mouse/pointer handling is split between React state and native window mousemove/mouseup listeners. It is functional but manually managed.

### Undo/redo

History is:

- Session-local component refs.
- One snapshot per state mutation stack.
- Capped to 100 entries.
- Snapshot JSON is deep-cloned.
- No timestamp/operation metadata.
- No branch history or named state.
- No project-wide undo/redo.
- No cross-parameter undo/redo.
- Cancel drops the draft.

This is adequate for curve editing but insufficient for future non-destructive object editing.

---

## 5. Rendering

### Rendering architecture

Two render paths exist:

1. 2D SVG DOM/SVG path rendering.
2. 3D WebGL scene using Three.js.

The app switches between the two; there is no shared scene graph or shared viewport/camera abstraction outside the profile data.

### Render modes

- Surface: lit `MeshStandardMaterial`.
- Wireframe: `EdgesGeometry` line segments.
- Technical: neutral mesh, feature edges, `OutlinePass`.

Technical mode is not a true CAD hidden-line engine. It combines:

- Neutral shaded mesh.
- Feature edges.
- A depth-based outline pass.

### Materials and lighting

Surface controls:

- Stroke colour.
- Roughness.
- Surface roughness vertex noise.
- Opacity.
- Metalness.
- Material roughness.
- Flat shading.

Lighting:

- Ambient light.
- Directional light.

The physical parameters are presentation controls and are not tied to a ceramic manufacturing/material database.

### Camera

`cameraView.js` calculates framing from vessel bounding sphere/field of view/aspect ratio.

Views:

- Default/elevated view.
- Front.
- Top.
- Fit.
- Orbit with no panning.
- Min/max camera distances.
- Relative zoom preservation across resize/profile changes.

Weaknesses:

- Resize handling is present but repeated effect rebuilds can recreate scenes.
- Camera state is primarily retained in component refs rather than scene/document state.
- Top view uses a near-horizontal z epsilon rather than a true orthographic CAD projection.
- No orthographic technical projection mode.
- No named camera bookmarks or multi-viewport canvas.

### Dimension graphics

3D dimension placement is in `dimensionLayout.js` and rendered by `DimensionOverlay.jsx`.

It uses projected bounds and hides height/diameter if annotations would be too close or off-screen. The 2D view also uses `DimensionOverlay`, with 2D projected dimension layout derived from scaled vessel bounds.

The shared overlay is reusable; the placement functions are separate and could be unified further.

### Performance considerations

Verified/bottlenecks:

- `Cylinder` effect depends on many appearance and geometry props and rebuilds the scene/geometry frequently.
- Custom profiles can contain up to 400 decimated lathe points; radial segments are adaptive but often 64.
- `ProfileEditor` publishes the complete model every 120 ms and live preview rebuilds as draft state changes.
- The live preview creates an additional `Cylinder` scene while editing.
- Technical mode adds postprocessing render targets and outline passes.
- SVG import resamples to up to 1200 points before decimation and uniform resampling; imported profiles can be costly.
- Roughness directly loops over every geometry position at changes.
- There is no Web Worker, WASM or geometry worker path.
- There is no debouncing beyond the editor 120 ms publisher and app state updates.
- There is no mesh cache or derived-state memoization.
- Project JSON data only; no large binary assets or undo snapshots in persistence.

The current app is likely acceptable for one profile and moderate point counts, but array/scene operations would expose the rebuild architecture quickly.

---

## 6. Code quality

### Strengths

- The default/custom wall, rim and cavity code is modular compared with the original implementation.
- The profile editor has a real anchor/Bezier model, live sampling and draft isolation.
- Project save/open is more robust than a plain JSON download implementation.
- The camera utility has independent tests and handles resizing/framing.
- Dimension layout is separated from rendering.
- Volume computations are tested at utility level.
- The 2D and 3D dimension overlay component is shared.
- Project files include version and migration heuristics.
- The app now has no active single-save/old-load-only path: `deserializeProject()` supports legacy volume conversion and editor-model fallback.

### Technical debt

- `App.js` is too broad: state, parameter solver calls, persistence, view switching and UI are all concentrated there.
- No reducer/store/domain model.
- State synchronization is imperative and repeated across parameter handlers.
- There is no canonical vessel document type.
- Geometry utility APIs accept similar but not identical arguments and occasionally return alternate structures.
- Default and custom geometry/cavity engines duplicate conceptually related logic.
- Custom wall offset is an approximation rather than a robust geometry offset system.
- 3D `Cylinder` is doing scene setup, geometry generation, rendering, dimension projection and cleanup.
- Profile editor pointer handling uses manual window listeners and React state.
- Numerous `console.log` statements remain in production code.
- Several obsolete functions/handlers remain: `toggleView`, `handleColorChange`, `handleZoomChange` among others.
- `three-csg-ts` is unused.
- SVG importer contains extensive legacy safeguards/constants and duplicated helper implementations.
- The README is generic CRA boilerplate.
- CSS diagnostics include an existing empty `.switch` rule.
- Some test cleanup/logging produces React `act` warnings.
- Current build warning: stale CRA/Browserslist/dependency notices and unused code.

### Known/potential bugs

Verified by code or test path:

- `getInnerRadiusAtY()` is now partially replaced in custom wall code, but rim/offset joins should still be visually tested on concave profiles.
- `createCustomCupLatheProfile()` closes wall points through a loop that may not guarantee a manifold across non-monotonic profiles.
- Uniform SVG resampling in `svgProfile.js` chooses x at duplicate Y samples using the sorted values and may lose open/closed profile topology.
- SVG importer `A` handling is a fallback, not a guaranteed elliptical-arc parser.
- Imported paths are transformed heuristically and may not preserve exact SVG units/transforms.
- `Cylinder.js` max profile density and adaptive radial segments are independent caps, not true quality/cost controls.
- The custom wall offset is not a Minkowski/normal offset and can generate self-intersections.
- 2D wall fill, 3D surface and technical render all derive same points but not necessarily the same topology.
- 2D dimension labels and lines live in an SVG overlay; zoom may shift placement if viewport/CSS aspect changes during resize.
- Wheel zoom is DOM target scoped now, but split editor/preview and browser text inputs still need consistent gesture handling.
- Project loading validates only major shape/profile structures; it does not perform a full geometry validation pass.
- No export means no way to prove mesh manifold integrity or printer suitability.

Potential bugs needing runtime confirmation:

- Importing malformed/empty profiles.
- Thick rims that consume a large fraction of the vessel height.
- Concave taper transitions.
- Duplicate, descending or non-monotonic Y profile points.
- Very thin wall values.
- Very high zoom and narrow viewports.
- Browser differences for File System Access API and scrollbar CSS.

### Test coverage

Latest verified baseline:

- 14 test suites.
- 50 tests.
- 0 snapshot failures.
- Production build succeeds.

Coverage areas:

- Default cylinder capacity.
- Custom cylindrical capacity.
- Tapered profile fill volume.
- Profile bounds and aspect scaling.
- Custom wall rim/capacity behavior.
- Camera framing and resize behavior.
- Dimension layout.
- Editable profile sampling/handles.
- Draft isolation/cancel/apply/reopen.
- Slider blank-input behavior.
- Project save/open/migration.
- Container SVG paths and fit.

Test gaps:

- Browser WebGL screenshot assertions are sparse.
- No automated test for file mesh export because export does not exist.
- No manifold or degenerate geometry validation tests.
- No test for profile self-intersections.
- No test for SVG transforms/units/complex imported paths.
- No test for multi-object state because no such state exists.
- No test for accessibility keyboard workflows across the 3D/2D editors.
- No visual regression suite.

### Reusable implementations

Especially worth retaining:

- `editableProfile.js` for preserving and sampling the anchor model.
- `ProfileWorkspace` draft/preview isolation pattern.
- `cameraView.js` framing and state behavior.
- `DimensionOverlay.jsx` and `dimensionLayout.js` as shared annotation infrastructure.
- `revolvedProfileVolume.js` for cumulative volume and fill-line solving.
- `ProjectFiles.jsx` and `saveLoad.js` as project persistence foundation.
- `SliderWithInput.js` text-draft handling.
- `ProfileEditor` handle/segment/undo data model.
- 2D `ContainerSVG` side-profile derivation.

---

## 7. Readiness for future development

### Fully editable Bezier profiles

**Readiness: moderate.**

The application already has anchors, optional c1/c2 handles, smooth/curve/line conversion and live sampling. Missing foundations:

- Canonical curve object with stable IDs and object references.
- Accurate 2D/3D shared geometry model.
- Robust insertion/deletion and handle constraints.
- Miter/join rules.
- Non-destructive operation history.

Recommendation: retain the editor UI and `bezier-js` operations, but extract the profile model and history from React components.

### Live synchronised 2D and 3D editing

**Readiness: moderate.**

The live draft preview works, but 2D and 3D are not yet one continuously editable scene model. A shared document/geometry service should own profile curves and derived meshes.

Recommended foundation:

- Document/profile/mesh derived-state pipeline.
- One source of truth for control points.
- Incremental curve sampling and mesh updates.
- Explicit rendering subscriptions.

### Infinite 2D canvas containing multiple designs

**Readiness: low to moderate.**

The application has no document canvas, object coordinates, selection model or scene graph for multiple designs.

Required foundations:

- World-to-screen and screen-to-world transform.
- Design object IDs and geometry bounds.
- Selection/transform state.
- Viewport pan/zoom independent of object parameter zoom.
- Layer/catalogue grouping.
- Spatial hit testing.

### Individual and multiple-object 3D focus views

**Readiness: low.**

Only one vessel is currently rendered. `Cylinder` could become an object component, but scene/framing state and object transforms need to move to a scene/document layer.

Required:

- Object instances with transforms.
- Shared scene lighting/camera.
- Selection bounds and focus framing.
- Multi-object camera fit.
- Isolation mode and optional exploded view.

### Catalogue, collections and rating system

**Readiness: low.**

There is no catalogue schema or persistence beyond JSON project files.

Recommended design:

- Document model separate from project file.
- Object metadata.
- Asset thumbnails generated from the same scene.
- Indexed collection catalogue.
- Rating/tag/search state.

### Non-destructive parametric editing

**Readiness: low to moderate.**

The app has parameters and a draft profile model, but no operation stack or constraints engine.

Required:

- Parameter operation records.
- Derived-state invalidation.
- Reusable profile and wall nodes.
- Explicit reset/rebase semantics.
- Constraint dependencies.

### Selective parameter synchronisation between objects

**Readiness: low.**

There are no objects/links. A later shared parameter system should use references or constraints rather than a copy-only state.

Recommended primitives:

- Parameter definitions.
- Linked parameter nodes.
- User-selectable sync mappings.
- Independent overrides.
- Conflict resolution.

### Generative arrays and interpolation

**Readiness: moderate for interpolation, low for arrays.**

There are reusable profile point and parameter utilities. Missing:

- Stable point-by-arc-length resampling.
- Correspondence rules between profiles.
- Shape interpolation in anchor/handle space.
- Array object transforms and count/spacing controls.
- Deterministic preview regeneration.

### Cross-sectional modelling and lofting

**Readiness: low.**

The current profile is a single radial section, not a cross-sectional/lofting system.

Required:

- Ring/section model with section IDs.
- Corresponding point indices or contour matching.
- Interpolation in normalized height/angle space.
- 3D sweep/loft mesh builder.
- UV/normal and manifold validation.

### Algorithmic and manual deformation

**Readiness: low.**

Manual Bezier editing provides a base. Missing:

- Point/curve transform operators.
- Spatial deformation fields.
- Vertex constraints.
- Undoable operation nodes.
- Deformation preview and non-destructive mesh modifiers.

### Handles and spouts
n**Readiness: low.**

No separate component/attachment model exists. The lathe-only mesh cannot represent general out-of-axis features without scene objects or booleans.

Required:

- Component profiles and attachment frames.
- Union/offset/boolean topology.
- Attach-to-profile transforms.
- Cavity-aware handle/spout cuts.

### Assemblies such as cups and saucers

**Readiness: low.**

No hierarchy or assembly tree exists.

Required:

- Root document and object hierarchy.
- Transforms and constraints.
- Joints/docking frames.
- Assembly parameter propagation.
- Independent export of parts and whole assembly.

### Prototype and mould generation

**Readiness: very low.**

The app has no solid/manifold export or offset/boolean module.

Required foundations:

- Valid closed 2-manifold mesh generation.
- STL/3MF export.
- Parting line and section logic.
- Wall/core/cavity shells.
- Mould block subdivision.
- Shrinkage tolerances and draft angles.

---

## 8. Recommendations

### Retain

- React/Three.js for the prototype and incremental migration.
- `bezier-js` for editor segment operations, with a cleaner profile model around it.
- `ProfileWorkspace` as the pattern for isolated draft/live preview state.
- `cameraView.js` and `DimensionOverlay.jsx`/`dimensionLayout.js`.
- `revolvedProfileVolume.js` for volume and fill calculations.
- Project JSON versioning and migration in `saveLoad.js`.
- Browser File System Access/fallback logic in `ProjectFiles.jsx`.
- The existing test suite as a foundation for migration safety.

### Refactor before substantial feature development

1. Introduce a canonical `VesselDocument`/`DesignObject` model.

Suggested high-level shape:

```js
{
  id,
  name,
  profile: {
    anchors,
    handles,
    mirror,
    lockRight
  },
  parameters: {
    height,
    diameter,
    wallThickness,
    rimRadius,
    fillLevel
  },
  appearance: {
    strokeColor,
    renderMode,
    material
  },
  geometry: {
    sampledProfile,
    cavityProfile,
    meshRef
  },
  metadata,
  transform
}
```

This could be plain JavaScript initially, with a reducer/derived-state service rather than a full framework migration.

2. Extract geometry derivation from UI components.

A geometry service should receive a document and return:

- 2D outer/inner profiles.
- 3D lathe/loft mesh or mesh descriptor.
- Capacity.
- Fill-line placement.
- Bounding volume.
- Manifold status.

3. Replace independent parameter handlers in `App.js` with a constraint/derived-state layer.

Every parameter must define whether it changes:

- The profile shape.
- Overall dimensions.
- Usable volume.
- Wall geometry.
- Cavity volume.
- The 2D/3D presentation only.

4. Introduce a stable profile model rather than rebuilding from flat sampled arrays.

Profile-level identity should include:

- Stable point/handle IDs.
- Section IDs.
- Interpolation correspondence.
- Parametric constraints.
- Source/import metadata.

5. Split `Cylinder.js`.

Recommended modules:

- Scene setup.
- Geometry builder.
- Render mode/pass manager.
- Camera controller.
- Fill-line renderer.
- Dimension presenter.
- Dispose/resource manager.

6. Add a real command history/transaction service.

The existing editor history can become the first implementation, but future use should support:

- Transactions.
- Named operations.
- Undo/redo across parameters and objects.
- Draft commit/cancel.
- Persisted operation metadata if needed.

7. Stabilize project persistence.

Retain `FILE_VERSION` and migrations, but move to explicit typed schemas and validation.

Add:

- Project schema validation.
- Geometry validation.
- Unit metadata.
- Version/migration tests.
- Thumbnail or preview metadata.

### Potential rebuild areas

- The point-only custom geometry pipeline should be rebuilt when true offsets, concave profiles or lofted profiles are required.
- `SVGImporter.js` should be replaced by a dedicated SVG/profile parser with explicit command support and transform handling.
- `App.js` should be decomposed rather than expanded further.
- The current single-vessel Three.js effect should be replaced by a scene/object model for assemblies and arrays.
- The current technical outline pass should be replaced or augmented for proper CAD hidden-line drawings and orthographic projections.
- The 2D and 3D dimension implementations should share one layout/label model rather than separate placement logic.

### Architectural decisions before substantial feature development

The team should decide:

1. What is the canonical curve representation: sampled points, anchor/cubic curves or NURBS/splines?
2. What is the canonical dimensional unit: mm internally?
3. Are walls generated as perpendicular offsets, variable offsets or a separate inner profile?
4. Is capacity volume based on the exact cavity mesh or an approximate revolved profile?
5. Does a profile represent one surface/section or a complete closed vessel cross-section?
6. How are multiple objects stored and transformed?
7. Is the 2D canvas expected to be an editing plane or a document view?
8. Should 3D remain browser/WebGL-first or migrate to a geometry kernel/export service?
9. What mesh format and manifold requirements are required for mould/prototype work?
10. What operations must remain non-destructive versus destructive?

### Suggested foundational work order

1. Introduce a `VesselDocument`/design-object schema and central state store/reducer.
2. Move parameter synchronization and volume constraints into a derivation/constraint module.
3. Unify profile sampling and wall/cavity mesh generation into one canonical geometry pipeline.
4. Establish stable profile/anchor IDs and robust Bezier sampling correspondence.
5. Add an operation/transaction history system.
6. Add mesh validation and STL/OBJ/GLB export for one vessel.
7. Introduce 2D object selection and transforms, but keep the existing 2D/3D synchronization model.
8. Extend the scene from one vessel to object instances.
9. Add catalogue/collection metadata and persistence.
10. Add arrays/interpolation as derived objects.
11. Add lofting, variable cross-sections and deformation modifiers.
12. Add components and assembly constraints.
13. Add mould/prototype/parting operations only after a reliable manifold workflow exists.

---

## 9. Bottom line

Verified: Vessel is already more than a single-cylinder calculator. It has a functional profile editor, live 2D/3D preview, usable-volume solving, custom hollow profiles, rim controls, fill visualization, dimensions, project save/load and profile undo/redo.

The strongest foundation is the existing profile model, live draft preview, camera/framing utilities and volume/geometry utilities.

The main constraint is architectural: the app is still organized around one vessel in `App` and ad hoc React effects rather than a formal document/object/geometry system.

Future work should preserve the working user interactions and utility math while replacing `App`-centric coupling and point-only geometry with explicit document, profile, wall, mesh and history abstractions.

It is ready for a second-iteration implementation phase, but substantial additions such as assemblies, lofts, arrays or exports should begin with the foundational data model and mesh-generation work above rather than being added directly into `App.js` or `Cylinder.js`.
