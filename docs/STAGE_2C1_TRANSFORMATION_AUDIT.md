# Ware — Stage 2C.1: Transformation and Constraint Audit

**Status:** Read-only architectural proposal

**Scope:** Existing Stage 2A parameter editing, Stage 2B history, technical/stipple work and future Stage 2D compatibility.

## 1. Existing Behaviour

### Height

**Canonical source of truth:**

- React `height` state in `src/App.js`.
- Resolved design dimensions in `src/domain/parameterEditing.js`.
- Saved dimensions in `src/utils/wareDocument.js` and legacy save/load in `src/utils/saveLoad.js`.

**Transformation:**

- Custom profile: sets height directly.
- If `preserveProfileProportions` is true, derives diameter from the normalized profile bounds using `getDiameterForProfileHeight()`.
- If false, retains the current diameter.
- Recalculates usable volume from actual custom-profile interior geometry at the selected fill level.
- Default profile: clamps height to `thickness + 0.1`, then derives diameter that restores the stored target usable volume at the current fill level.

**Undo/redo and persistence:**

- Slider drag: one `beginDesignTransaction()` / `commitDesignTransaction()` pair.
- Number edit: atomic `pushDesignEdit()` snapshot.
- Saved as `dimensions.height` and dependent `dimensions.diameter` / `dimensions.volume`.

### Diameter

**Canonical source of truth:**

- React `diameter` state and the resolved design dimensions.
- Profile-bound relationship comes from `src/utils/profileDimensions.js`.

**Transformation:**

- Custom profile: sets diameter directly.
- If `preserveProfileProportions` is true, derives height from profile bounds using `getHeightForProfileDiameter()`.
- If false, retains the current height.
- Recalculates usable volume from actual custom-profile interior geometry.
- Default profile: clamps diameter to `thickness * 2 + 0.2`, then derives height that restores the stored target usable volume.

**Undo/redo and persistence:**

- Same transaction boundary as height.
- Saved as dimensions and dependent capacity in the active Ware design document.

### Capacity / usable volume

**Canonical source of truth:**

- `volume` stores usable volume in millilitres.
- Brim capacity is derived separately using:

```text
brim capacity = usable volume × 100 / fill percentage
usable volume = brim capacity × fill percentage / 100
```

**Transformation:**

- The resolver converts the target usable volume to target brim capacity.
- Default profile: uniformly scales a candidate height/diameter pair until actual brim capacity matches.
- Custom profile: uniformly scales the normalized profile and overall dimensions until actual custom-profile capacity matches.

**Undo/redo and persistence:**

- Stored as `dimensions.volume` with `volumeMode: 'usable'`.
- A legacy capacity or usable-volume format is migrated to usable volume on load.

### Wall thickness

**Canonical source of truth:**

- React `thickness` and `dimensions.thickness`.

**Transformation:**

- Default profile: preserves target usable volume by scaling height and diameter.
- Custom profile: recomputes perpendicular inner-wall geometry and solves height/diameter for the target brim capacity.
- The default geometry uses `thickness` for the inner radius and bottom floor.
- Custom geometry uses perpendicular offsetting and a rim construction.

**Undo/redo and persistence:**

- One parameter transaction or atomic number edit.
- Persisted as `dimensions.thickness`.

### Rim radius

**Canonical source of truth:**

- React `rimRadius` and `dimensions.rimRadius`.

**Transformation:**

- Updates the default or custom rim construction.
- Preserves target usable volume by compensating height and diameter.
- Custom rim geometry uses `rimRadius` only where it remains within the available height and wall geometry.

**Undo/redo and persistence:**

- One undoable edit.
- Persisted from 0–10 mm in the Ware document validator.

### Fill percentage

**Canonical source of truth:**

- React `fillLevel` and `dimensions.fillLevel`, constrained to 1–100.

**Transformation:**

- Keeps usable volume fixed.
- Converts it to the required brim capacity at the new fill percentage.
- Scales default or custom H/D geometry to meet that brim capacity.
- Recalculates fill-line height and radius from the actual interior profile.

**Undo/redo and persistence:**

- One undoable parameter edit.
- Persisted as `dimensions.fillLevel`.

### Proportion locking

**Canonical source of truth:**

- `preserveProfileProportions` in design preferences.
- Existing UI is visible only for custom profiles.

**Effects:**

- Custom height edit: if on, derive diameter from profile bounds; if off, retain diameter.
- Custom diameter edit: if on, derive height from profile bounds; if off, retain height.
- Turning it on recalculates diameter from current height and recomputes usable volume.
- It does not lock capacity explicitly and does not change the source profile.

### Capacity locking

There is currently no separate capacity-lock preference or constraint model.

Usable volume is implicitly preserved during:

- Default height/diameter compensation.
- Capacity edits.
- Thickness edits.
- Rim edits.
- Fill-percentage edits.

Custom height/diameter edits currently recalculate volume instead of preserving it.

### Manual Bézier profile editing

**Canonical source of truth:**

- Live draft: `ProfileEditor` React state.
- Draft undo: local 100-entry history inside `ProfileEditor`.
- Applied source:
  - `kind: 'bezier'` for an editable profile.
  - Bézier anchors retain stable IDs and handles.
  - Segment IDs and segment types are retained.
  - Legacy stored samples may remain for migration/conflict detection.

**Current Apply behavior:**

- Samples the Bézier profile.
- Derives diameter from current height using profile bounds.
- Recalculates usable volume from custom interior geometry.
- Commits one design-history entry.
- Cancel discards the draft and adds no unified history entry.

**Current limitations:**

- Apply silently recalculates diameter and volume.
- It does not consult explicit height, diameter or capacity constraints.
- Live compensation does not exist beyond the live profile preview.
- There are no fixed/adjustable profile regions.

## 2. Architecture Boundaries

The following existing files establish useful boundaries:

- Parameter rules: `src/domain/parameterEditing.js`
- Design document editing: `src/utils/wareDocument.js`
- Per-design history: `src/domain/designHistory.js`
- Default capacity: `src/utils/vesselCapacity.js`
- Custom interior/capacity: `src/utils/customProfileCapacity.js`
- Fill-line/bisection math: `src/utils/revolvedProfileVolume.js`
- Profile bounds and scaling: `src/utils/profileDimensions.js`
- Profile source representation: `src/domain/designProfile.js`
- Profile draft editing: `src/components/ProfileEditor.jsx`
- React/view bridge: `src/App.js`

The pure parameter resolver is already the correct owner for future constraint resolution. It is React-, Three.js- and file-independent.

## 3. Existing Functionality to Retain

- Pure `resolveParameterEdit()` and `editDocumentDesign()` operations.
- Per-design history stacks keyed by stable design ID.
- Bounded 100-entry history.
- One undo entry for a complete slider drag.
- Atomic direct number edits.
- One undo entry for Profile Apply.
- No history entry for Profile Cancel.
- Native text-field undo remains separate from design undo.
- Camera, selection, zoom and view mode remain outside design history.
- Source profile identity and sampled/display geometry remain distinct.
- Legacy profile data and migration provenance remain preserved.
- Existing default and custom capacity calculation behavior should be treated as a compatibility baseline until deliberately replaced or extended.

## 4. Proposed Unified Constraint Model

### Proposed design preferences

```js
{
  lockHeight: false,
  lockDiameter: false,
  lockCapacity: false,
  preserveProfileProportions: true,
  maintainProfile: false
}
```

A lock should describe designer intent, not infer intent from whichever dimension happens to remain unchanged.

### Three kinds of parameter state

1. **Active parameter**

   The parameter currently being edited.

2. **Explicit constraints**

   Parameters the designer has asked to keep fixed:

   - Height
   - Diameter
   - Usable capacity
   - Profile proportions

3. **Compensating parameters**

   Unlocked dimensions available to restore constraints:

   - Height
   - Diameter
   - Internal profile scale

For a height edit, height is active and diameter is normally compensating. For a diameter edit, diameter is active and height is normally compensating. Locking one changes whether it may remain a dependent parameter.

### Proposed resolver result

```js
{
  ok: true,
  dimensions,
  preferences,
  compensated: ['diameter'],
  residual: 0.002
}
```

or:

```js
{
  ok: false,
  reason: 'incompatible_constraints',
  conflicts: ['lockHeight', 'lockDiameter', 'lockCapacity']
}
```

Recommended pure signature:

```js
resolveDesignConstraintEdit(design, intention, derivedProfile)
```

It should not read React state or modify a renderer. Every edit should include `designId` and a complete constraint snapshot.

## 5. Transformation and Compatibility Matrix

`A` = active edit. `H/D/C` = height, diameter and usable capacity. `PP` = preserve profile proportions.

| Active edit | Constraints/modifier | Existing equivalent | Proposed result |
|---|---|---|---|
| Height | No locks | Custom: direct or PP-derived diameter. Default: compensate diameter for capacity. | Preserve unlocked behavior. |
| Height | Lock height | Not currently expressible | Reject or show explicit unlock required. |
| Height | Lock diameter | No separate lock | Change height only unless capacity lock is active. Recalculate capacity. |
| Height | Lock capacity | No separate lock | Compensate unlocked diameter to maintain usable capacity. |
| Height | Lock capacity + lock diameter | No separate lock | Reject unless the fixed H/D geometry already satisfies capacity. |
| Height | Lock height + lock capacity | No separate lock | Reject direct height edit. |
| Diameter | No locks | Default: compensate height. Custom: direct or PP-derived height. | Preserve unlocked behavior. |
| Diameter | Lock diameter | Not currently expressible | Reject or show explicit unlock required. |
| Diameter | Lock height | No separate lock | Change diameter only and recalculate capacity. |
| Diameter | Lock capacity | No separate lock | Compensate height to maintain usable capacity. |
| Diameter | Lock capacity + lock height | No separate lock | Reject unless the fixed H/D geometry already satisfies capacity. |
| Diameter | Maintain Profile ON | Not currently expressible | Shift external wall radially, preserve shape and y coordinates, regenerate interior, solve constraints. |
| Capacity | No H/D locks | Existing uniform profile/dimension solve | Scale geometry while preserving available proportions. |
| Capacity | Lock height | No separate lock | Compensate diameter while holding height. |
| Capacity | Lock diameter | No separate lock | Compensate height while holding diameter. |
| Capacity | Lock height + diameter | No separate lock | Reject unless fixed geometry already satisfies capacity. |
| Thickness | No capacity lock | Existing: scale H/D to preserve volume | Preserve. |
| Thickness | Lock capacity | Implicit in UI but not explicit | Compensate H/D where unlocked. Reject where both are fixed and impossible. |
| Thickness | Lock height or diameter | No separate lock | Change the remaining compensating dimension. |
| Rim radius | No locks | Existing: scale H/D | Preserve. |
| Rim radius | Lock H/D/C | No separate lock | Apply the same constraint resolver. |
| Fill percentage | No lock | Existing: retain usable volume and scale geometry | Preserve. |
| Fill percentage | Lock height or diameter | No separate lock | Compensate remaining unlocked dimension or reject. |
| Fill percentage | Lock capacity | Capacity is currently implicit | Keep usable volume fixed and adjust geometry for brim capacity. |
| PP ON | Custom profile | Coupled H/D from profile bounds | Retain aspect coupling during height/diameter edits. |
| PP OFF | Custom profile | Independent H/D | Retain independent H/D edits. |
| Maintain Profile ON | Height edit | Not implemented | Height edit remains open; do not add an equivalent height transform in Stage 2C. |

### Incompatible configurations

- Lock height + lock diameter + a mismatched capacity request.
- Lock capacity + fixed height/diameter that cannot meet the target due to wall thickness or rim geometry.
- Active edit is also explicitly locked.
- Wall thickness or rim dimensions leave no feasible cavity.
- Custom profile cannot be scaled or translated within geometric validity limits.
- Rounded H/D values leave capacity outside the accepted tolerance.

The resolver should return a reason and leave the design unchanged on failure.

## 6. Capacity Solver Assessment

### What is sufficient

- The default and custom calculators use generated interior geometry.
- Usable and brim capacity conversion is explicit in `getCapacityForUsableVolumeMl()` and `getFilledVolumeMl()`.
- The fill line is based on revolved interior volume.
- Bisection is deterministic and currently tested at 60 iterations.
- Custom profile capacity compensation preserves the existing H/D ratio in the uniform scale solver.

### Numerical stability issues

- `getDimensionsForCustomProfileCapacity()` starts at scale `0` and doubles until the target is exceeded; extremely small or enormous targets may converge slowly or encounter geometry rounding.
- Default and custom solvers assume monotonic capacity within their search interval.
- Solvers can return a result after rounding that is slightly outside the target capacity.
- Rim radius is clamped in geometry generation but not necessarily reconciled with dimension preferences before solving.
- Minimum-scale calculations combine height and diameter thresholds without checking the complete generated profile.
- Perpendicular inner-wall offsets can cross themselves on concave/tight profiles.
- Inner-profile ordering is assumed by fill-volume and capacity bisection.
- No explicit post-solve result reports feasibility or residual volume.
- UI limits and validator limits do not define every geometrically valid combination.

### Recommended numerical preparation

- Centralize dimension and geometry validation.
- Validate monotonic capacity if it is used for a bisection solve.
- Return `{ value, feasible, residual, warnings }` from constrained solves rather than only dimensions.
- Recalculate capacity after rounding and apply a documented residual tolerance.
- Use a relative capacity tolerance for large vessels and an absolute tolerance for small vessels.
- Detect nonordered, folded or self-intersecting inner profiles before reporting capacity.
- Define rim/thickness feasibility separately from ordinary UI range limits.
- Recommend 0.01 mm dimension and 0.001–0.1 mL capacity tolerances depending on vessel scale.

## 7. Maintain Profile

### Recommended behavior

Associate Maintain Profile with diameter editing:

- `OFF`: retain existing radial scaling behavior.
- `ON`: translate the external wall profile radially while preserving local shape, curvature and relative control-point positions.

For a simple radial translation:

```text
ΔR = (newDiameter - currentDiameter) / 2
x' = x + ΔR
c1.x' = c1.x + ΔR
c2.x' = c2.x + ΔR
```

Do not scale profile x-coordinates by a horizontal factor. The rotational axis remains at `x = 0`.

### Profile source treatment

- Keep stable anchor IDs.
- Keep segment IDs and segment types.
- Shift each external anchor and its `c1`/`c2` handles by the same radial offset.
- Shift only wall points on the external side of the axis.
- Keep y coordinates unchanged.
- Keep relative handle vectors and Bézier curvature unchanged.
- Preserve mirrored profile behavior.
- Preserve `lockRight` meaning that positive-radius coordinates remain to the right of the axis.

### Geometry and dependent calculations

- Regenerate the inner wall from the translated external wall and unchanged thickness.
- Rebuild rim geometry from the translated outer shoulder and current rim radius.
- Recalculate actual interior capacity.
- Recalculate fill line.
- Recalculate usable volume unless capacity is locked.
- If capacity is locked, solve whether a remaining compensating dimension can satisfy it.

### Mathematical limits

- The minimum diameter should remain at least `2 × thickness + epsilon`.
- Negative translated radii are invalid.
- A wall profile cannot cross the rotational axis.
- Inner and outer profiles must not cross or fold.
- Perpendicular wall offsets must remain one-valued and ordered.
- Rim radius must fit within remaining height and wall geometry.
- Tight concave curves may become invalid or self-intersecting.
- Zero or degenerate profile segments are invalid.
- Bézier handles must remain finite and produce a valid sampled outline.

If translation would make the profile invalid, the resolver should reject the transformation and preserve the prior state or draft. It should identify the limiting condition rather than silently clamping each coordinate.

### Interaction with locked parameters

- Maintain Profile ON and diameter active: height remains fixed unless a separate compensation rule is selected.
- Locked usable capacity: compensate height or another allowed parameter if feasible.
- Locked height + locked capacity: reject a diameter change unless the resulting profile already meets capacity tolerance.
- Locked diameter: reject Maintain Profile diameter editing.

### Recommended Stage 2C scope

Implement only radial diameter translation. Do not implement an equivalent height transformation. Height extension, trimming and curvature redistribution remain open design questions.

## 8. Manual Profile Editing

### Recommended interaction model

**Phase 1: free draft**

- Continue allowing Bézier anchor and handle movement.
- Preview capacity and fill geometry without mutating saved dimensions.
- Report constraint conflicts rather than automatically changing unrelated values.

**Phase 2: Apply-time resolution**

- Apply sends the complete draft plus active constraints to the pure resolver.
- On success, commit profile and dimensions as one design-history entry.
- On failure, keep the draft open and identify the incompatible constraint or invalid geometry.
- Cancel remains a no-op to design history.

**Optional later live compensation**

- Show a live draft result and capacity residual.
- Optionally update a compensation parameter while dragging.
- Only commit on Apply to preserve the existing transaction boundary.

### Fixed versus adjustable regions

This stage should not invent automatic region redistribution.

Possible explicit regions can include:

- Fixed profile anchors.
- Fixed handles.
- Fixed height or diameter endpoints.
- Radially translated wall regions.
- An adjustable rim/foot region.

Without a separate selected-region model, Keep the first implementation free until Apply. Do not infer which region should remain fixed.

## 9. Future Stage 2D Compatibility

### Existing compatibility strengths

- Design history is keyed by design ID.
- `editDocumentDesign()` edits only the target design object and document shell.
- Snapshots contain complete design state, independent of Three.js.
- Placements are separate from design definitions.
- Profile sources are independent of React view state.
- Stable IDs for Bezier anchors and segments support future profile comparison and interpolation.
- Independent design history is already implemented in the domain store.

### Architectural obstacles

- `applyParameterEdit()` reads React state and closes over the active vessel.
- `updateDocument()` determines the target design from `workspace.activePlacementId`.
- Several profile operations derive dimensions before updating the document/history boundary.
- Constraint state should be design data, not React/view state.
- Geometry-derived values should not be stored as source geometry.
- `documentToState()` and `updateDocument()` currently bridge an entire active state instead of explicit edit intentions.

### Recommended preparation

- Make every edit intention contain `designId` and the relevant constraint snapshot.
- Move profile Apply dimension resolution fully into the pure domain resolver.
- Preserve design IDs through duplication.
- Keep placement coordinates and placement IDs separate from design dimensions.
- Keep camera, active placement and synchronized workspace settings in workspace state.
- Keep derived capacity, fill height and sampled geometry cacheable rather than authoritative.
- Preserve each design snapshot independently for undo/redo and duplication.
- Do not couple constraint or interpolation logic to Three.js renderer lifetime.

No Stage 2D implementation is required for Stage 2C.

## 10. Decisions Requiring Designer Input

1. Should lock capacity mean usable volume or brim capacity?
2. Should incompatible locked edits be rejected immediately or offer an unlock-and-edit confirmation?
3. How should a maintain-profile edit interact with the base and axis?
4. Should changing diameter with Maintain Profile ON keep height fixed by default?
5. If capacity compensation would require height to change, should that invalidate Maintain Profile or become an explicit warning?
6. Should Profile Apply use live compensation or Apply-time constraint resolution?
7. Which regions should become fixed in a later manual-profile mode?
8. What capacity tolerance defines a satisfied constraint after dimension rounding?
9. Are wall thickness and rim radius hard manufacturing constraints or adjustable targets?
10. What behavior is expected when a profile cannot be translated without invalid geometry?

## 11. Proposed Stage 2C Implementation Sequence

1. Add constraint fields and migration defaults to the design preference schema.
2. Extend `resolveParameterEdit()` to accept height, diameter and capacity locks.
3. Add structured constraint outcome values and incompatibility reasons.
4. Extend document validation and save/load round-tripping.
5. Add UI indication for active and explicitly locked dimensions.
6. Implement Maintain Profile radial translation for diameter edits.
7. Shift all Bézier anchors and handles together while preserving IDs and segment structure.
8. Add inner-wall, rim, self-intersection and feasibility diagnostics.
9. Route Profile Apply through the same constraint resolver.
10. Add live preview residual reporting without mutating saved draft state unexpectedly.
11. Add matrix, rounding, undo/redo and save/reload tests.

## 12. Risks and Regression Coverage

### Major risks

- Silently changing a locked dimension.
- Breaking existing unlocked behavior for default and custom profiles.
- Losing Bézier IDs or handles during profile transformation.
- Producing invalid inner walls or self-intersections.
- Reporting capacity as satisfied after rounding or a rim clamp changes actual geometry.
- Coupling constraint resolution too deeply to React state.
- Replacing or losing legacy profile sources.
- Making technical/stipple appearance settings accidentally enter design history or save state.

### Required regression tests

- All lock combinations and active edits.
- Height/diameter/capacity edits with proportion locking ON and OFF.
- Default profile and custom profile capacity equivalence.
- Fill percentage, brim capacity and usable-volume calculations.
- Thickness and rim compensation at 1–100% fill.
- Minimum height and diameter.
- Rounding residual after solving.
- Rim/thickness infeasible combinations.
- Maintain Profile anchor and handle translation.
- Maintain Profile segment IDs and curvature preservation.
- Concave, tight, ledge and heavy-rim geometry.
- Profile Apply and Cancel history boundaries.
- Independent design history after future duplication.
- Save/load round-trips for constraint preferences.
- Legacy migration behavior.
- Capacity, fill-line and profile bounds independent of technical rendering state.

## 13. Audit Validation Performed

This audit was read-only.

- Inspected `WARE_STAGE_2.md` and the Stage 2A/2B implementation.
- Inspected parameter, profile, capacity, history and document boundaries.
- Ran 147 focused parameter/capacity tests across 4 suites successfully.
- Found no source modifications made for this report.
