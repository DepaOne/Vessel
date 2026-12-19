# Ware — Stage 2C.1D.1: Ordered Interior and Rim Audit

**Status:** Read-only architectural proposal

**Base checkpoint:** `005848cadd739ff5b4db611d15dba5ab461f4d13` on `feature/ordered-profile-geometry`

**Recovery/tag:** `ware-pre-geometry-refactor` resolves to `d485820e2021c9a53978144e1dea3e458176af85`

**Scope:** Continue Stage 2C.1D.1 without implementing future increments.

**Implementation status:** 2C.1D.1a is implemented: exterior measurements and additive section contracts are available; offset, capacity, rendering and UI behavior are unchanged.

## Approved Amendments

- The exterior is a continuous ordered contour, not a height-ordered radius function.
- Exterior validity, offset constructability, material-section validity and cavity validity are separate states.
- Valid exteriors remain editable and visible even when later construction is unsupported or ambiguous.
- Derived measurements and geometry remain separate from persisted source data.
- Absolute vessel height is maximum exterior y minus standing y.
- The terminal endpoint is the final contour point; it need not equal maximum exterior, opening or spill height.
- Opening geometry is derived from completed material/cavity geometry, not inferred prematurely from the exterior.
- Spill height is the gravity escape threshold and is not assumed from a terminal or maximum point.
- Thickness is normal to the contour; join handling is geometrically explicit rather than globally prescribed.
- Returning profiles, ledges, undercuts and reversals remain eligible when valid material geometry can be constructed.
- 2C.1D.1a uses an ordered polygonal section contract direction; source curves remain authoritative.
- Rim radius is deferred.
- Capacity remains unavailable for unresolved cavity construction/classification.
- Diagnostics distinguish invalid geometry, unsupported construction, ambiguous classification and resolved construction.

The approved sequence is:

1. 2C.1D.1a: exterior measurements and section-level geometry contracts.
2. 2C.1D.1b: continuous ordered-contour offset engine.
3. 2C.1D.1c: material section construction, closure and validation.
4. 2C.1D.1d: cavity classification, opening and spill semantics.
5. 2C.1D.1e: generalised volume integration and fill calculation.
6. 2C.1D.1f: rendering, parameter and history integration.

## Executive Conclusion

The preliminary findings are substantially correct: many 2C.1C construction failures are implementation limits, not fundamental restrictions on an ordered exterior profile.

The current implementation still conflates several independent quantities:

- Absolute vessel height.
- The terminal profile/rim endpoint.
- The opening plane.
- The spill height.
- Interior cavity floor height.
- Usable volume.

It also uses a conservative horizontal-floor cavity and a line-offset approximation. That is sufficient for a limited subset, but it is not a general contour-following or returning-rim construction.

A 2C.1D.1 implementation should add explicit material-section semantics and cavity/rim boundaries. It should not reintroduce y-ordered exterior sampling or classify valid returning profiles as invalid just because they are not monotonic.

## 1. Current Architecture

### Ordered external source

The authoritative exterior representation is:

- `profile.sectionKind === 'complete-exterior'`.
- Ordered sampled points in physical y-up coordinates.
- The first point remains on the axis.
- Traversal order is preserved.
- Local y reversals, ledges and repeated heights are not reordered.

The owning modules are:

- `src/utils/orderedExternalProfile.js`.
- `src/utils/orderedSvgProfile.js`.
- `src/utils/editableProfile.js`.
- `src/domain/designProfile.js`.
- `src/utils/wareDocument.js`.

The external validator checks finite coordinates, axis placement, degenerate segments, overlap/retrace and spatial self-intersection.

### Exterior dimensions

`exteriorBounds()` currently derives:

- `standingY` as global minimum y.
- Absolute height as maximum y minus standing y.
- Diameter as twice maximum x radius.
- `undersideElevation` relative to the first point.

This is a valid exterior envelope model. It is not a cavity model.

### Conservative interior construction

`src/utils/orderedVesselGeometry.js` constructs a limited cavity:

- Split the exterior at y = 0 points to identify a base and ascending wall.
- Set floor height to the highest base point plus wall thickness.
- Reject wall segments that do not increase monotonically.
- Reject returning walls and horizontal wall ledges.
- Offset the ascending wall using adjacent segment normals.
- Clip the offset wall at the floor and overall height.
- Build a floor-to-rim inner profile.
- Validate segment clearance and simple self-intersection.

This is deliberately conservative and is clearly separated from exterior validity in 2C.1C.

### Capacity and fill

`src/utils/customProfileCapacity.js` dispatches complete-exterior construction and legacy construction.

For a complete exterior:

- Capacity exists only when construction status is `valid`.
- Capacity is calculated from `innerProfile` using the existing positive-height frustum formula.
- Fill line is calculated by `getFillLineForProfile()`.
- Parameter edits block capacity-dependent operations while the cavity is unavailable.
- Successful thickness/rim repair can recalculate volume.

`src/utils/revolvedProfileVolume.js` remains monotonic:

- Upward segments only contribute volume.
- Downward segments are ignored.
- Fill radius is found by scanning upward segments.
- The fill-height search assumes a low/high monotonic bracket.

That is appropriate only for a cavity boundary that is suitable for the existing solver. It is not suitable for arbitrary ordered closed cavity boundaries.

### Rim and terminal endpoint handling

The current implementation has no separate rim feature model.

It assumes:

- The terminal exterior endpoint is the rim/opening endpoint.
- Height is the spill plane.
- A valid opening is horizontal at `y = height`.
- Rim radius must be zero for complete exteriors.

None of these assumptions is general for a returning rim.

## 2. Known Root Causes

### 1. Base identification is implicit

The current construction finds points near y = 0 and uses the last such point as the foot split.

Problems:

- A recessed underside can contain several support regions.
- A support ring or re-entering foot may have a meaningful y range.
- The base and the cavity floor are different surfaces.
- A horizontal underside segment can be separate from the standing plane.

Base detection must use the exterior boundary and cavity region, not the first occurrence of y = 0.

### 2. Floor height is not an offset boundary

The current floor is:

```text
floorY = highest base point y + thickness
```

This produces a horizontal surface even when the source underside is curved or recessed.

It can exclude liquid volume beneath a horizontal floor and represent material thickness inconsistently above the foot.

The contour-following goal is to derive the floor/interior boundary from the underside and wall rather than introduce a separate artificial plane.

### 3. Wall extraction assumes monotonic y

The wall construction rejects any segment where `next.y <= current.y`.

This rejects:

- Returning rims.
- Under-cut shoulder geometry.
- Re-entering wall/foot regions.
- Horizontal ledges.
- Any profile whose interior must be separated from the exterior using a 2D cavity polygon.

A returning wall is not fundamentally invalid. The current solver simply cannot classify its radial side or offset it safely.

### 4. Offset construction is local, not contour-complete

The current normal calculation uses adjacent segment normals and a miter-like divisor.

Current limitations:

- Miter length can become extreme or divide by small quantities.
- Bevel and round joins are not represented.
- Concave and convex corners require different treatment.
- An offset can cross itself before a separate self-intersection check detects it.
- Axis clearance and distance-to-exterior are checked in different stages.

A robust implementation needs a complete contour offset or a tested 2D polygon offset library, with explicit join policy and intersection validation.

### 5. Rim rounding is rejected instead of derived

Complete exteriors currently mark `rimRadius > 0` unsupported because the legacy rim constructor modifies the source exterior.

This is an implementation boundary that should be solved in the rim-feature layer:

- Keep the source-defined terminal exterior.
- If a radius is a physical edit, derive compatible inside/outside rim curves around a rim landmark.
- Never silently use the legacy fillet on a complete exterior.

### 6. Material clearance is checked after a candidate is built

The clearance check compares generated inner segments against exterior segments.

This can produce false negatives and false positives because:

- It has no complete signed offset/cavity distance field.
- It may measure clearance at vertices rather than across a boundary region.
- It does not distinguish cavity void, exterior material and exterior recesses clearly.
- It does not support branching or disconnected wall regions.

### 7. Fill/volume uses inner-profile traversal rather than a closed cavity boundary

The existing integration assumes `upper.y > lower.y`.

This cannot correctly calculate a cavity with:

- A returning rim.
- A lower terminal endpoint.
- A horizontal opening segment.
- A spill notch or overhang.
- Multiple cavity branches intersected by a horizontal plane.

Volume and fill height require a true 2D cavity polygon or a reusable radial cross-section representation.

### 8. Height is used for both geometry and spill semantics

The current source uses the overall `height` as:

- The physical rendering height.
- The top plane for cavity clipping.
- The fill-line upper bracket.
- The default rim plane.

These values are not interchangeable around a returning rim.

## 3. Proposed Architectural Changes

### 1. Add a section-level geometry model

Recommended derived structures:

```js
{
  exterior: OrderedExteriorProfile,
  underside: OrderedBoundary,
  opening: OpeningDefinition,
  rim: RimFeature,
  cavity: CavityBoundary,
  material: MaterialSection,
  diagnostics: ConstructionDiagnostics
}
```

These structures should be derived and cacheable. They should not become the persisted source of anchors or sampled profiles.

### 2. Add explicit height definitions

A complete exterior should expose separate values:

```js
{
  absoluteHeight,
  profileTerminalHeight,
  openingHeight,
  spillHeight,
  standingHeight,
  rimLipHeight,
  floorHeight,
  usableInteriorHeight
}
```

Definitions:

- **Absolute vessel height:** maximum exterior y minus standing y.
- **Terminal profile endpoint height:** y of the last exterior point, relative to standing plane.
- **Opening height:** highest/nominal y of the liquid-facing opening boundary.
- **Spill height:** lowest y at which liquid can leave the vessel by the actual rim geometry.
- **Floor height:** highest material/floor constraint relevant to usable liquid, if any.

The terminal endpoint can differ from both opening and spill height.

Example: an exterior terminates at a low returning rim inside a vessel, while the spill lip is higher on an outside-facing part. The terminal point is not the spill plane.

### 3. Represent opening and rim separately

The rim feature should be derived from landmarks rather than inferred from global height.

Minimum rim fields:

```js
{
  terminalPointIndex,
  innerLipPoint,
  outerLipPoint,
  openingCenter,
  openingRadius,
  openingPlaneY,
  spillPlaneY,
  returnDirection,
  mode
}
```

The opening and spill heights may share a point but must not be assumed to do so.

### 4. Represent cavity as a closed ordered boundary

The cavity should be represented as a valid 2D cross-section boundary:

- Ordered polygon/curve segment chain.
- Axis closure points where applicable.
- Opening edge and rim references.
- Inside/outside winding normalized once.
- Signed area and axis-only segments identified.
- Separate liquid and solid regions.

This boundary should support:

- Contour-following underside interiors.
- Returning walls.
- Horizontal ledges.
- Multiple intersections with a horizontal fill plane.

### 5. Separate wall offset from interior construction

Recommended operation:

```text
deriveInsideBoundary(exterior, thickness, rimFeature)
```

The operation should:

- Use true exterior contour joins.
- Preserve segment ids or use derived segment identities.
- Support miter, bevel or round join policies explicitly.
- Reject offset crossings or branching rather than silently selecting points.
- Test axis clearance.
- Test signed interior material distance.
- Preserve the source exterior unchanged.

This can remain planar for 2C.1D.1. It should not introduce full manufacturing/release/mould logic.

### 6. Use sign/winding for cavity classification

Do not infer cavity membership from y or wall direction alone.

For a candidate horizontal plane:

- Intersect the complete ordered cavity boundary with that plane.
- Keep every valid interval/radial segment.
- Ignore external recess voids.
- Ignore material regions outside the cavity.
- Integrate only intervals enclosed by the cavity boundary.

This supports lower openings and returning rims without relying on a single radius.

### 7. Preserve existing legacy construction

Historical wall-only profiles should continue to use `getLegacyOuterRadiusProfile()` and legacy rim construction.

Complete exteriors should use the new model exclusively.

The `sectionKind` compatibility boundary is useful and should remain explicit:

- `legacy-wall` or omitted means legacy behavior.
- `complete-exterior` means ordered construction semantics.
- Unknown kinds remain invalid.

## 4. Affected Files and Data Structures

### Current geometry modules

- `src/utils/orderedExternalProfile.js`
  - Add distinct bounds and height definitions.
  - Keep exterior-only validation independent of cavity construction.

- `src/utils/orderedVesselGeometry.js`
  - Replace the conservative horizontal-floor constructor incrementally.
  - Return structured cavity, rim and material diagnostics.

- `src/utils/customProfileCapacity.js`
  - Dispatch complete-exterior geometry.
  - Return capacity only for a valid cavity.
  - Expose spill and opening geometry to the UI without forcing zero fill volume.

- `src/utils/revolvedProfileVolume.js`
  - Add or consume a closed-cavity integration API.
  - Preserve existing legacy use until complete-exterior integration is implemented and tested.

- `src/utils/orderedLatheGeometry.js`
  - Lathe the authoritative exterior/material section without profile decimation.
  - Add diagnostics for material boundaries and invalid winding if needed.

### Source/document modules

- `src/domain/designProfile.js`
  - Add cavity/rim metadata only if it becomes persisted intent.
  - Keep sampled source and derived construction separate.

- `src/utils/editableProfile.js`
  - Preserve terminal endpoint and ordered handles.
  - Separate editor coordinates from normalized physical profile data.

- `src/utils/wareDocument.js`
  - Validate new optional derived intent fields explicitly.
  - Do not persist derived cavity polygons or solved mesh arrays.

- `src/domain/parameterEditing.js`
  - Use construction status before capacity solves.
  - Preserve height/diameter target intent while capacity is unavailable.
  - Prevent capacity edits from guessing an unsupported cavity.

### Views

- `src/App.js`
  - Read cavity/rim status separately from exterior validity.
  - Display absolute height and spill height only when meaningfully available.

- `src/components/ContainerSVG.js`
  - Draw closed valid material sections.
  - Draw open exterior-only outlines when cavity is unavailable.
  - Draw fill/rim information only from a valid cavity/rim feature.

- `src/components/Cylinder.js`
  - Rebuild from the validated exterior/material section.
  - Retain camera and preview lifetime behavior.

- `src/utils/cameraView.js`
  - Frame on absolute exterior bounds.
  - Optionally frame spill/opening landmarks without changing physical scale.

## 5. Approved Implementation Sequence

### 2C.1D.1a: Exterior measurements and section contracts

Implemented in this increment:

- Explicit absolute and standing-relative exterior measurements.
- Additive section contract with exterior, material, cavity, opening, spill and diagnostics states.
- Unavailable opening/spill/cavity values remain explicit nulls rather than estimates.
- Existing `status`, profiles and construction behavior remain unchanged.

Contract fields:

- `exteriorMeasurements.absolute.standingY`
- `exteriorMeasurements.absolute.maximumExteriorY`
- `exteriorMeasurements.absolute.terminalEndpointY`
- `exteriorMeasurements.relative.absoluteHeight`
- `exteriorMeasurements.relative.maximumExteriorElevation`
- `exteriorMeasurements.relative.terminalEndpointElevation`
- `exteriorMeasurements.relative.undersideEndpointElevation`
- `deriveOrderedVessel(...).section.exterior`
- `.section.material`
- `.section.cavity`
- `.section.opening`
- `.section.spill`
- `.section.diagnostics`

## Subsequent increments

### 2C.1D.1b: Continuous ordered-contour offset engine

Derive an offset candidate directly from the complete ordered exterior contour.
Do not reconstruct base, foot, wall and rim as separate permanent constructors.

Acceptance:

- Normal thickness uses contour tangents.
- Join candidates are explicit and local to geometry.
- Returning, ledge and undercut contours are tested before classification.
- Genuinely invalid and unsupported offset cases remain distinguishable.

### 2C.1D.1c: Material section construction, closure and validation

Close the material section only after exterior and offset boundaries are validated.

Acceptance:

- Recessed bases can retain a contour-following interior.
- Section closure is explicit.
- Material intersection, axis and thickness failures remain diagnostic states.
- Valid exteriors remain visible if material construction fails.

### 2C.1D.1d: Cavity classification, opening and spill semantics

Derive opening and spill information only from a completed material/cavity boundary.

Acceptance:

- Opening geometry is independent of terminal endpoint identity.
- Spill height represents the physical gravity escape threshold.
- Ambiguous classification is reported rather than guessed.
- Unsupported construction and genuine invalid geometry remain separate.

### 2C.1D.1e: Generalised volume integration and fill calculation

Use a closed ordered cavity section for volume and fill calculations.

Acceptance:

- Recess voids are excluded.
- Multiple horizontal intersections are handled.
- Returning rims and lower terminals do not rely on monotonic y integration.
- Capacity is null while cavity classification is unresolved.

### 2C.1D.1f: Rendering, parameter and history integration

Consume the validated section contract in existing 2D/3D and parameter workflows.

Acceptance:

- Rendering and fill geometry use the same cavity section.
- Parameter edits preserve source/history semantics.
- Unsupported or ambiguous cavity states display no stale capacity.

## 6. Regression and Geometric Edge Cases

### Exterior and traversal

- Flat standing rings.
- Recessed underside curves.
- Horizontal underside segments.
- Repeated heights.
- Returning rims.
- Rim lower than global maximum y.
- Inner/outer nested radii.
- Deep reentrant corners.
- Vertical reversals on consecutive segments.
- Three or more segments crossing the same height.
- Axis endpoints and axis-adjacent curves.

### Interior and thickness

- Straight taper wall.
- Straight concave underside.
- Convex foot/curved base.
- Contour offset at convex corners.
- Contour offset at concave corners.
- Wall/miter crossing.
- Thin-wall minimum.
- Thick-wall cavity disappearance.
- External recess larger than proposed thickness.
- Undercut wall with no simple y-ordered inner boundary.

### Rim and spill

- Simple level rim.
- Outward rolled rim.
- Inward returning rim.
- Lip above terminal endpoint.
- Terminal endpoint lower than spill lip.
- Spill notch or overhang.
- Different inner and outer rim heights.
- Ambiguous multiple spill candidates.

### Capacity and fill

- Cylinder analytical volume.
- Taper analytical volume.
- Recessed base with known cavity volume excluding recess void.
- 50/90/100 percent fill at each rim configuration.
- Lower external opening with blocked cavity branch.
- Fill plane through ledges and multiple radial intervals.
- Capacity solving with fixed height and fixed diameter.

### Validation and history

- Invalid curve remains draft-only.
- Apply is atomic.
- Cancel adds no history entry.
- Undo restores source, handles and construction intent.
- Independent design history remains isolated.
- Save/reopen preserves exact source/traversal and omits derived cavity arrays.

## 7. Approved Decisions and Deferred Choices

The following design decisions are approved and require no further 2C.1D.1a interpretation:

- Absolute height uses maximum exterior y minus standing y.
- The terminal endpoint is final contour point only.
- Opening and spill values are unavailable until later material/cavity construction resolves them.
- Thickness is normal to contour; join policy is not universal.
- Returning profiles and reversals remain permitted when geometry is valid.
- Rim radius remains deferred.
- Unsupported or ambiguous construction never fabricates capacity.

No further decisions are required for 2C.1D.1a.

Implementation details to establish within later increments include:

- Geometrically appropriate join selection for concave and convex contour corners.
- Explicit ambiguous-classification thresholds and diagnostics.
- Cache representation for derived polygonal sections, while keeping source curves authoritative.

## 8. Conflict Check

No conflict was found between the 2C.1C implementation and the brief's stated 2C.1D.1 direction.

One clarification is important: the brief mentions terminal endpoint, opening height and spill height separately. The current implementation does not contain those data structures and deliberately uses overall height as the cavity clip plane. That is not a valid 2C.1D.1 implementation assumption; it must be replaced by explicit rim/opening/cavity fields rather than guessed from the terminal point.

No standalone 2C.1D.1 brief file was found outside `WARE_STAGE_2.md` and `docs/STAGE_2C1C_ORDERED_EXTERIOR.md`. The text in `WARE_STAGE_2.md` is authoritative for this turn.

## 9. Implementation Risk Summary

Low-risk incremental work:

- Add height metadata.
- Add construction diagnostics.
- Preserve source and history behavior.

Medium-risk work:

- Contour-following underside offset.
- Returning-wall cavity classification.
- Rim/opening feature derivation.

High-risk work:

- Closed-boundary volume integration.
- Offset crossing and undercut handling.
- Reconciled parameter solving across changing absolute, opening and spill heights.

These risks should be addressed in independent increments with tests before adding UI controls or constraint solving.
