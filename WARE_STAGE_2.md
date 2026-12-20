# Ware · Stage 2

**Designing a family of vessels**  
17 December 2026  ·  Product and engineering plan for Vessel  ·  Proposed scope

## Approved product decisions · 20 December 2026

These decisions supersede conflicting earlier guidance. The recommended
product positions in the [physical dimensions and sizing plan](docs/STAGE_2C2B3A5_PHYSICAL_DIMENSIONS_PLAN.md)
have been accepted. The [local integrated application](docs/STAGE_2C2B3B_PRODUCTION_INTEGRATION.md)
uses approved Manifold growth for complete exteriors, [physical sizing](docs/STAGE_2C2B3A7_PHYSICAL_SIZING.md)
and [worker execution](docs/STAGE_2C2B3A8A_WORKER_EXECUTION.md). The display work
started under 3a.8b belongs to this coordinated activation.

- **Overall size.** Use all valid constructed material, including the interior,
  joins and rim closures. Height runs from the lowest material plane to the
  highest point. Diameter is twice the greatest radius about the axis.
  Controls, drawings and sizing must agree. A 100 mm request must measure
  100 mm within an approved numerical tolerance. Retain full internal precision
  and round only for presentation. Keep construction inputs, authored exterior
  size, terminal, opening and spill distinct. Label exterior-only results explicitly.
  Never clip, thin the wall, distort closures or scale a finished mesh to fit.
- **Volume and Fill.** Volume means working volume. Fill is a percentage of
  geometric brim capacity at spill. Keep requests, achieved values, availability
  and errors distinct. An explicit Volume edit requests a new working volume.
  Changing Fill preserves geometry when unlocked and compensates size to
  preserve Volume when locked. For 250 mL brim at 90%, changing to 80% gives
  200 mL unlocked or requires 281.25 mL brim to maintain 225 mL locked.
- **Existing work.** Ware is pre-beta. Preserve creative work, editable sources,
  handles and identities wherever practical. Open saved inputs without resizing.
  Support straightforward conversion and never silently overwrite an original.
  Review breaking changes and any reinterpretation or migration first. Historical
  fixtures document compatibility. Approved corrections may change results
  without keeping obsolete implementations alive.
- **Performance.** Adopt [one persistent, replaceable Web Worker](docs/STAGE_2C2B3A4_PERFORMANCE_AUDIT.md#6-recommended-architecture)
  for expensive physical work, solves and display buffers. Target ordinary
  main-thread p95 below 50 ms, profile preview p95 within 170 ms, ordinary
  completed solves p95 within 250 ms and responsive camera interaction.
  Display quality may adapt during demanding interactions and must recover
  fully on settlement. Preserve physical accuracy, clearance, source fidelity
  and capacity at every quality level.
- **Interaction.** Each slider gesture uses one immutable starting design.
  Provisional previews and the final release all start there. Release must
  match direct entry of that value. Commit a changed success once. Restore
  the start and explain any final rejection. Separately confirmed edits are
  sequential. Draft editing and cancellation remain independent.

## The first studio session worth building

Open the existing Skinny Dip beaker. Put a second version alongside it. Make one wider and lower, keeping the usable capacity fixed. Compare them at the same scale, flick between them from the same camera angle, pick one and save. Reopen tomorrow. The originals, edits, ratings and arrangement should all be exactly where you left them.

That is the first release target. It tests the most important architectural decisions with a real piece of work. A shelf of two designs is enough to start. Once it works, let the shelf expand into a canvas.

**Stage 2 is complete when** you can generate a family from two designs, keep the best candidates, refine them independently and recover the project reliably. Printing gets its own acceptance tests and can progress alongside the design tools.

## 1 · What the audit tells us

The 17 December audit covers the working tree on `feature/cup-design-controls`, including local changes. It reports 50 passing tests across 14 suites and a successful production build with warnings. These are reported results. Recheck the actual checkout before starting.

| Existing work | Decision |
|---|---|
| Bézier anchors, handles, segment insertion and draft preview | Keep the editor. Give its data a home outside the component. |
| Capacity solvers, custom wall construction and fill line | Preserve the current results first. Test and improve each calculation separately. |
| SVG sections, dimensions and camera framing | Reuse them in the first comparison. Add a common scale and baseline. |
| Project files, version handling and legacy import | Extend the existing loader. Keep the original project untouched on migration. |
| Parameter handlers in `App.js` | Move one edit rule at a time into testable JavaScript functions. |
| Scene construction in `Cylinder.js` | Separate scene lifetime from changes to geometry, camera and appearance. |

The geometry is partly independent already. Maths lives in utilities, decisions about what must stay fixed live in the interface, and the renderer builds the final mesh. Those boundaries explain where to start.

*Audit references — lines 1–6, 74–83, 134–236, 279–324, 638–690 and 754–768.*

## 2 · How the studio works

### Three views of the same designs

**Canvas** holds drawings at a common physical scale. Drag to rearrange, select a group to compare, and zoom into a profile for precise work. Start with elevations and sections. Add snapping to axis, baseline, guides and significant points before introducing more specialised drawing aids.

**Focus** opens the selection in 3D with the inspector. The first version can switch between two pieces in a single viewport. Hold the camera and scale steady so an increase in diameter remains visible. Later, frame a group together or let the user orbit a single piece. Escape returns to the same selection, pan and zoom. An open profile draft must be resolved explicitly.

**Catalogue** starts as a filtered view of this project. Give each design a pick flag, zero to five stars and membership of any number of collections. A design can belong to both “Skinny Dip” and “Foot tests”. Show in Canvas returns you to the drawing. Removing it from a collection preserves the design. A cross-project archive can follow once file identity and indexing are dependable.

### Three kinds of work within each view

| Discipline | First useful action | Later possibilities |
|---|---|---|
| Construction | Adjust the section while watching capacity and proportions | Grids, curvature, lofted sections, push/pull and mathematical deformation |
| Composition | Compare two pieces at actual relative size | Place a cup on a saucer, test clearances, position handles and spouts |
| Exploration | Duplicate, vary, compare and pick | Editable sequences, selective synchronisation and saved families |

Keep the canvas sparse. Show dimensions and edit handles on selection. Keep production warnings accessible even when annotations are hidden.

### The distinction that protects experiments

A **design** describes a piece. A **placement** puts a drawing of it somewhere on a canvas. An **assembly** says how real pieces fit together. Moving the saucer drawing across the sheet must never move it from beneath the cup in a saved set.

- **Duplicate** makes an independent design with new identities. The original survives every edit.
- **Another view** places the same design again. An edit is visible in both places.
- **Sync** applies selected settings once, with a preview of affected pieces and a single undo.
- **Link** keeps a relationship live. Introduce this later with visible dependencies, conflict handling and an unlink action.

A picked variation from a live array deserves special care. Picking it should capture that exact version as an independent design with a record of its origins. Changing the endpoints tomorrow must never change yesterday’s favourite.

## 3 · Technical decisions

Start with plain JavaScript, React, the existing utilities and a reducer. The following names describe proposed responsibilities. Introduce modules only as a milestone needs them.

| Owner | Contents |
|---|---|
| Project document | Schema version, project ID, units, designs by stable ID, placements, collections and eventually assemblies and generators |
| Design | Source profile, dimensions, explicit constraints, material choices, metadata and rating |
| Workspace | Active selection, viewport, camera, display mode and open draft. Save useful view preferences separately from design history. |
| Geometry calculations | Sampled outlines, cavity, bounds, capacity, fill height and diagnostics derived from the design |
| Renderer | Disposable meshes, buffers, materials, lighting and thumbnails. Rebuildable from source data. |

**Keep one authoritative description of each profile.** Preserve the default generator, editable Bézier curves and legacy point-only imports as distinct source types. For curves, retain stable anchor IDs, handle coordinates and segment types. When a legacy file contains both anchors and samples, check the reconstructed outline against the stored one before choosing a source. Preserve incompatible data and flag it for review. Never invent lost handles.

**Use millimetres for lengths and millilitres for capacity.** Record what the user intends to hold fixed. Distinguish target usable volume, actual usable volume at the selected fill percentage, and brim capacity. Display an unsatisfied constraint rather than silently changing a locked value. Preserve existing solving behaviour until a deliberate change is covered by tests.

**Use one edit path.** An edit names its target design and the user's action. A pure function resolves the parameters and returns the next design or a reason the edit failed. Both views consume the same calculated result. While dragging, update the draft. Apply commits one undoable edit. Cancel removes the draft. Undo during a draft stays local. Pan, zoom and orbit stay out of design history.

**Keep graphics work proportional to what is visible.** Draw lightweight SVG outlines on the sheet and use a shared Three.js scene in Focus. Changing a rating should perform no geometry work. Orbiting should leave the mesh intact. Cache by geometry inputs and quality. Measure visible object count, drag latency, rebuilds and memory on real hardware before choosing workers or a different renderer.

**Preserve files.** Load a legacy vessel as one design and one placement. Validate before replacing the open document. Use Save As for the first upgraded save, including when a browser file handle is available. Preserve the previous file, document and selection on failed import. Persist neither GPU objects nor temporary drafts.

## 4 · Build order and acceptance tests

Each row is a stopping point with a working application. Run the tests and production build at every step. Record any change to existing behaviour explicitly.

| Step | Deliverable | Proof before moving on |
|---|---|---|
| 0 · Baseline | Representative project fixtures and tests for existing behaviour | A default cup, editable custom cup and older sampled profile open correctly. Apply, Cancel, save and reopen preserve the expected results. |
| 1 · One design | Versioned document around the current vessel. Same interface. | Old projects migrate and round-trip. No lost curves, changed dimensions or accidental overwrite. A malformed project leaves existing work intact. |
| 2 · Editing | Extract dimension and volume rules. Add a committed edit history. | Test changing height, diameter, thickness, rim, fill and proportion lock. One continuous edit undoes in one step. Cancel changes nothing. |
| 3 · Two beakers | Duplicate, select, show side by side, switch in Focus, rate and save. | Run the opening studio session. Editing B leaves A unchanged. Verify the same after undo, redo and reopen. |
| 4 · Free canvas | Placements, hit testing, pan, zoom, multi-selection and group Focus | Compare six pieces at one scale. Return to the exact same view. Rearranging drawings does not affect dimensions, volume or physical relationships. |
| 5 · Catalogue | Project grid, collections, ratings, filters and selective one-off sync | Sync wall thickness across three designs with an explicit rule for what stays fixed. Preview dimensions and capacity changes, flag conflicts, then undo the entire action. |
| 6 · First generator | Two compatible endpoints and five intermediate beakers | Show seven evenly spaced variants including both endpoints. Change an endpoint, preserve a picked intermediate and reproduce the result after reopen. |

For the first generator, use a single compatible profile family. Interpolate a chosen dimension and solve its counterpart for a shared capacity where feasible. Mark impossible results. Add morphing between different curves later, matching landmarks such as the foot, shoulder and rim before interpolating between them.

## 5 · From screen to clay

Start geometry tests with step 0. Once the design calculations are separate, a single-vessel prototype export can progress alongside the canvas. Neither depends on a full catalogue.

**The first geometry risk is losing the line you drew.** The custom wall calculation keeps the greatest radius at a repeated height. A flat ledge with two radii at the same height can therefore lose a corner. The approximate inner offset can also cross itself near a tight curve. Keep the ordered source curve intact, detect unsupported shapes and show where they fail. Never silently simplify them for manufacture.

| Test piece | What to check |
|---|---|
| Straight cylinder and taper | Compare capacity and fill height against independent analytical calculations. |
| Skinny Dip beaker | Compare known dimensions, editable profile and capacity before and after migration. Use a real saved project if available. |
| Ledge, tight concavity, heavy rim | Preserve the source. Inspect joins, smallest wall thickness and self-intersections. Explicitly block invalid output. |
| First print | Build a clean mesh without visual surface noise. Check seams, poles, winding, manifold edges, intersections, degenerate faces and dimensions. Verify scale in a slicer, print and measure. |

A passing file round-trip proves preservation. A physical trial tests usefulness. Record intended fired size, prototype size and material-specific shrinkage separately. Keep mould release, parting surfaces, registration and case mould construction as later engineering work with actual casting trials.

*Audit references — lines 326–373, 393–476, 692–752 and 934–949.*

## 6B · Stage 2B implementation status

**Status:** Implemented and validated. Step 2C has not begun.

### Architecture implemented

- Added `src/domain/designHistory.js`, a React-, Three.js- and file-independent per-design snapshot history.
- History is keyed by stable design ID and stores bounded past/future snapshots with operation labels.
- Each snapshot contains the complete relevant Ware design data: dimensions/preferences, profile source/editor and material state.
- The implementation is immutable in practice: history entries and transactions clone design snapshots before storing them.
- The document adapter remains the save/load boundary. History entries do not persist in project JSON.
- Camera, selection, zoom, 2D/3D mode and panel visibility remain outside design history.

### Editing operations covered

- Height and diameter edits.
- Usable volume edits.
- Wall thickness edits.
- Rim-radius edits.
- Fill percentage edits.
- Proportion-lock changes.
- Profile import/reset changes.
- Profile Apply as one design edit; profile draft Cancel adds no history entry.

`ProfileEditor` retains its existing local anchor/history stack while a profile draft is open. Unified history begins at profile Apply, not at every draft drag or preview update.

### Transaction boundaries

- Range slider drag: begin on pointer/key interaction and commit on pointer/key release.
- Number-field edit: live onChange creates an atomic direct design snapshot; no extra Enter/blur commit is required.
- Parameter changes reached from direct checkboxes/one-shot actions are atomic no-op-aware edits.
- Profile Apply is one entry.
- Profile Cancel is not an entry.
- A new design edit after undo clears the redo branch.
- History is bounded to 100 entries per design.

### Interface integration

- Undo and Redo buttons were added to the inspector view state section.
- Buttons disable when no undo or redo exists for the active design.
- Cmd/Ctrl+Z undoes and Cmd/Ctrl+Shift+Z redoes.
- Ctrl+Y redoes on Windows-style keyboard handling.
- Native text-field undo behavior is respected: number/text inputs are excluded from global design undo while focused.
- Profile-editor undo/redo remains local to the draft while editing.
- Switching designs does not route undo to another design because history lookup is keyed by the active design ID.

### Remaining limitations

- Multiple-design UI is not implemented, although the domain history store is already keyed independently by design ID.
- Continuous mouse/trackpad drags outside slider controls are not all covered until the relevant operation participates in the transaction API.
- Numeric fields currently create direct atomic edits per confirmed onChange event rather than one transaction across a full manual typing sequence; native browser text undo remains native text undo, not design undo.
- History is in memory only and is not serialized by project save/load.
- Operation metadata currently has labels and snapshots, but no dedicated history panel or timeline UI.
- The profile editor retains a separate local 100-entry history; it is intentionally not yet unified with design history until Apply.
- The current implementation does not add cross-object sync, arrays, deformation, cross-sections or components.
- Viewport scale behavior and threshold-based camera reframing remain outside history and were preserved separately.

### Validation targets

Existing tests cover domain snapshot history, independent design stacks, redo invalidation, capacity limits and no-op behavior. Integration tests cover App-level parameter undo/redo, profile Apply undo/redo, numeric confirmation, slider interaction boundaries and keyboard shortcuts.

Manual acceptance still needed:

1. Drag one parameter slider and undo once: the complete design should return to the pointer-down state.
2. Enter a number and confirm it: one undo should remove the edit.
3. Clear redo by making a new edit after undo.
4. Undo/redo profile Apply once: source, handles, dimensions and dependent capacity should restore exactly.
5. Cancel profile editing: no unified history entry should appear.
6. Confirm zoom, pan, view mode and selection do not appear in undo history.

## 7 · Tests and completion notes

Final validation after Stage 2B:

- 22 test suites passed.
- 264 tests passed; 1 test skipped.
- Production build completed successfully.
- Build retains existing CRA/Browserslist, unused-variable and React exhaustive-deps/test-act warnings.
- Live browser verification confirmed that a numeric height edit enables Undo and Undo restores the previous height, with Redo subsequently enabled.
- Live and unit verification confirmed that viewport/camera state is not included in design history entries.

The implementation is complete for the scoped Stage 2B acceptance criteria. Remaining manual acceptance items are detailed above. No Step 2C functionality is included.

### What follows Stage 2

- **Sections and deformation.** Start with one closed horizontal contour repeated at different heights, then add scale, rotation and several contours with matched points. Validate volume and wall thickness independently before reporting them for non-circular shapes.
- **Sets and attachments.** Start with separate cup and saucer geometry and explicit seating relationships. Then test a handle as a positioned sweep. A printable joint and a spout with an open passage each require their own validation.
- **Production.** Prove a single simple shape through prototype, case mould, working mould and cast before generalising to multi-part tooling.

## 6 · First instruction for Codex in VS Code

Run this in the Vessel checkout. Limit the first pass to step 0.

```text
Read CURRENT_STATE.md and inspect the current working tree. Report the branch,
commit and any local edits. Preserve all existing work. Do not reset, stash,
commit, change dependencies or modify application behaviour.

Run the existing non-watch test suite and production build. Record the actual
results and warnings. Compare them with the audit. If the baseline fails,
isolate and report the failure before making any changes.

Add only focused tests and small representative project fixtures for the
current behaviour that is not already covered. Reuse the existing test setup.
Cover a default cup, a custom editable Bezier profile and a legacy point-only
project. If a real Skinny Dip project is available, use a read-only copy
locally. Do not commit client files. Label synthetic fixtures accurately.

Trace one height edit and one wall-thickness edit from input through solving,
2D section, 3D preview and save/reopen. Record what stays fixed for default
and custom designs with proportion lock on and off where applicable. Check
usable versus brim capacity, fill height, profile handles and Apply/Cancel.
Use numerical tolerances with reasons. Record any lossy or suspicious cases
separately rather than enshrining known geometry errors as desired behaviour.

Rerun tests and build. Report changed files, results, untested manual checks,
and the smallest proposed change for step 1. Stop before implementing step 1.
```

## Stage 2C.1C · Ordered external geometry (checkpointed)

18–19 December 2026. Work is on `feature/ordered-profile-geometry`, based on
`d485820e2021c9a53978144e1dea3e458176af85`. Stage 2C.1C is checkpointed at
`005848cadd739ff5b4db611d15dba5ab461f4d13` and pushed to the existing remote
branch. No merge or implementation beyond approved 2C.1D.1a is authorized.

The exterior is an ordered radial/vertical path, not a radius function of height.
Both coordinates may reverse; repeated heights, ledges, concave undersides,
overhangs and a rim below the highest point are valid exterior constructions.
New complete profiles bypass Y sorting, equal-height radius merging,
uniform-Y resampling and endpoint-based orientation guesses.

Editor/SVG coordinates use y down; physical geometry uses y up. Conversion is
explicit. The standing plane is the global minimum of the complete curve;
height is its vertical span and diameter is twice its maximum radius from the
axis. Adaptive sampling includes analytical Bézier extrema. The initial
underside endpoint remains on the axis and is freely editable vertically.

`profile.sectionKind: 'complete-exterior'` (also carried by editable models)
is the compatibility boundary. Omitted metadata retains historical wall
interpretation. Existing saved sources, IDs, handles and migration provenance
are not rewritten on load. New drawings/imports and actual edits of
axis-origin legacy drafts use the complete exterior path; an unchanged or
fully undone legacy draft retains its original interpretation.

`orderedExternalProfile` owns sampling, bounds and exterior validation;
`orderedVesselGeometry` separates exterior, conservative interior and material
section; both views consume that construction. Existing capacity integration
is used only for a supported cavity. Validation distinguishes invalid exterior,
valid exterior with unsupported interior, and fully supported construction.

The supported recessed-base cavity has a **horizontal floor above the highest
underside point plus thickness**, not a contour-following floor. Returning walls,
wall ledges, lower rim endpoints, unsafe offsets, nonzero complete-profile rim
rounding and excessive offset workloads can remain exterior-only. These designs
remain editable/saveable, with explicit unavailable thickness/capacity feedback.
No stale capacity drives a solve. The specified thickness is never silently
reduced. These are recognized limitations, not manufacturing restrictions.

Invalid editor drafts retain the last valid preview and its camera. Fixed
feedback regions prevent pane resizing. The stale preview is identified,
measurements are withheld, invalid Apply is disabled, and live geometry resumes
when validation succeeds. General intersection checks use spatial partitioning;
a monotonic fast path avoids repeated work on dense straight profiles without
restricting returning profiles. Existing history transactions and non-editor
viewport scaling remain intact.

Stage 2C.1D will establish complete ordered-contour interior geometry in
independently reviewed increments:

- 2C.1D.1a: exterior measurements and section-level geometry contracts.
- 2C.1D.1b: continuous ordered-contour offset engine.
- 2C.1D.1c: material section construction, closure and validation.
- 2C.1D.1d: cavity classification, opening and spill semantics.
- 2C.1D.1e: geometric brim capacity and sublevel volume integration (implemented).
- 2C.1D.1f: rendering, parameter and history integration.

The authoritative exterior remains a continuous ordered contour. Height-ordered
sampling and monotonicity requirements must not return. Interior construction
must operate on the complete contour, with exterior validity, offset
constructability, material validity and cavity validity represented separately.
A valid exterior remains editable and visible when later construction fails.

Absolute vessel height is maximum exterior y minus standing y. The terminal
endpoint is the final authored contour point and need not coincide with maximum
height, opening height or spill height. Opening geometry is derived only after
material and cavity geometry exist. Spill height is the physical liquid escape
threshold under gravity. Thickness is normal to the contour by default. Joining
policy is determined explicitly by local geometry. Rim radius is deferred;
capacity is unavailable until cavity construction/classification is resolved.
Stage 2C.1D.1e integrates the classified polygonal spill basin exactly for its
piecewise-linear representation. Fill-height output is geometric sublevel volume
only; lower-level fill connectivity and product-facing usable volume remain
unresolved. All derived geometry stays separate from persisted source geometry.

Do not introduce new modelling modes, manufacturing constraints or a general
constraint solver as part of this work. 2C.1D.1a and geometric capacity 1e are
implemented. Capacity consumes only the validated material/cavity contracts;
offset, classification, rendering and UI behavior are unchanged.

See [the implementation and acceptance report](docs/STAGE_2C1C_ORDERED_EXTERIOR.md)
for file responsibilities, supported cases, deliberate import restrictions,
performance measurements, automated verification and outstanding manual checks.

## Stage 2C.2a: Unified geometry derivation

An isolated pure design-level derivation composes the ordered 1c material, 1d
cavity and 1e capacity stages while retaining separate upstream results on
failure. Default and legacy designs explicitly retain their existing geometry
interpretations. Production consumers, persistence and history are unchanged.
See [the 2C.2a contract and benchmark notes](docs/STAGE_2C2A_UNIFIED_GEOMETRY.md).

## Stage 2C.2b.1: Geometry contract and lifecycle preparation

Immutable current-design, published-draft and isolated solver-candidate ownership
is implemented with lazy revision-based evaluation. Production consumers remain
on their existing paths pending atomic activation. See
[the ownership, invalidation and failure contract](docs/STAGE_2C2B1_GEOMETRY_LIFECYCLE.md).

## Stage 2C.2b.2: Rendering adapters and scene lifecycle

Opt-in unified Cylinder/SVG adapters and persistent scene/camera/control ownership
are implemented and automated checks pass.
App/editor consumers, solver and capacity display have not migrated. Manual visual
acceptance is outstanding. See [the rendering stage report](docs/STAGE_2C2B2_RENDERING_LIFECYCLE.md).

## Stage 2C.2b.3a.6 · Physical measurements

[Version 1 measurements](docs/STAGE_2C2B3A6_PHYSICAL_MEASUREMENTS.md)
are implemented inside unified derivation for current designs, drafts and
isolated trials. Valid material establishes overall size even if capacity
is unavailable. Verified geometric brim multiplied by the selected fraction
gives achieved working Volume. Keep the requested value with the edit or
publication. Generated and historical results carry separate evidence.
Saving and reopening preserve the original construction inputs.

## Stage 2C.2b.3a.7 · Physical sizing

[Isolated sizing and parameter editing](docs/STAGE_2C2B3A7_PHYSICAL_SIZING.md)
verify each active constraint against a fresh construction. With both locks
off, an axis edit holds the other measured dimension. Preserve Profile
Proportions uses the authored construction ratio. Lock Volume captures
achieved working mL independently of the saved request. A manual profile
resize requires a separate preview and explicit acceptance. Keep these
decisions outside saved geometry and history until transaction review.

The solver supports direct and bounded reductions for one axis plus Volume.
Return an explicit failure for uncovered coupled solves and conflicting
constraints. Production controls, rendering and document interpretation
remain unchanged.

## Stage 2C.2b.3a.8a · Isolated execution and transactions

The [execution host and browser tests](docs/STAGE_2C2B3A8A_WORKER_EXECUTION.md)
verify one immutable gesture start, ordered confirmations and exact draft
Apply. The main thread owns acceptance, history and document sessions.
One persistent, replaceable worker performs the bounded operation. The
synchronous executor shares the same physical code and acceptance checks.
Only an accepted Apply can promote a draft calculation to current. Fill
and saved target updates can reuse an unchanged construction.

The isolated worker was checkpointed at `fc2ab6e`. Dense solves remain expensive.

## Stage 2C.2b.3b · Coordinated production integration

[The integrated build](docs/STAGE_2C2B3B_PRODUCTION_INTEGRATION.md) uses
Manifold 4.0.0 for directed material growth. Normal, horizontal and custom
faces are distinct from roundness. Explicit termination metadata uses Ware v2
with protected original files. Verified dimensions, capacity, controls and
drawings share a physical revision. One worker prepares transferable display
buffers with temporary preview detail and full restoration. Historical walls
keep an explicit compatibility path. Owner acceptance remains open.
