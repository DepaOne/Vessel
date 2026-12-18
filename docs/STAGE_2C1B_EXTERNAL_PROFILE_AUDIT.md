# Ware — 2C.1B: Unrestricted External Profile Drawing Audit

**Status:** Read-only investigation

**Scope:** Drawing, SVG import, normalization, sampling, validation, revolution, interior construction, capacity, rendering and export.

## Executive Summary

The profile pipeline does not currently preserve an arbitrary ordered external cross-section. It mixes two different profile concepts:

1. A free continuous exterior path, which can contain local y reversals and horizontal segments.
2. A monotonic exterior-wall profile generated from y-ordered points and used to construct an interior wall.

The drawing editor itself is close to the required model. It creates ordered Bézier anchors and samples them in traversal order. The restrictions appear when sampled or imported points are normalized and when `getOuterRadiusProfile()` converts the profile into a y-ordered wall.

The smallest robust change is:

- Preserve an ordered external profile as the source of truth.
- Remove endpoint-based Y flipping and uniform-Y sorting from normalization/import.
- Establish a standing plane from the lowest y coordinate in the complete profile.
- Keep the central underside endpoint on the axis and allow it to be freely moved vertically.
- Build the visible exterior directly from the complete ordered profile.
- Build a separate interior profile for capacity and wall thickness; do not infer that profile from the exterior y-sorting assumptions.
- Add explicit planar/axis, self-intersection and wall-thickness validation.

## 1. Pipeline Trace

### Drawing and anchor positioning

Relevant code:

- `src/components/ProfileEditor.jsx`
- `src/utils/editableProfile.js`
- `src/utils/profileLimits.js`

The editor already permits an anchor to move freely in x and y:

- Anchor movement is constrained only to `x >= 0` when `lockRight` is enabled.
- It does not sort anchors by y.
- It does not reject y reversals.
- Bézier handles are moved with their anchors or edited independently.
- Segment insertion and splitting preserve the ordered segment list.

This is compatible with an unrestricted external path.

A current limitation is that `lockRight` is a profile/axis preference, not a complete axis-crossing validator. It prevents direct anchor movement to negative x but handles and sampled curves can still reach negative or invalid values.

The editor uses one local coordinate system and can already represent:

- Axis at x = 0.
- A central underside point with editable y.
- A foot that moves inward/outward.
- A wall that later moves upward.
- Horizontal segments.
- Local y reversals.

### Bézier sampling

Relevant code:

- `src/utils/editableProfile.js`
- `src/utils/svgProfile.js`
- `src/utils/profileLimits.js`

`anchorsToPath()` builds an ordered SVG path:

- M for the first anchor.
- C for cubic segments.
- L for line segments.

`svgPathToPoints()` then samples in path traversal order. It does not sort the sampled points. Cubic and quadratic sampling support local y reversals.

The subsequent `sampleEditorProfile()` checks only:

- The anchor limit/sample work limit.
- Minimum 2 anchors.
- Finite points.
- Minimum width and height.

It then calls `normalizeProfile(points)`, where the traversal-order assumptions begin.

### SVG import

Relevant code:

- `src/components/SVGImporter.js`
- `src/utils/svgProfile.js`

The SVG parser preserves path, polyline or polygon point order sufficiently for an ordered profile before normalization.

`SVGImporter.parseProfile()` selects a path with the largest y range and preserves all parsed points for its selected path.

The first restriction is at normalization:

- X coordinates are shifted so the minimum x becomes zero.
- Y is flipped based on `firstY > lastY`.
- Y is shifted by the global minimum.
- Uniform resampling sorts all points by y and interpolates by y.

This first-versus-last heuristic assumes that the first point is the bottom and the last is the top. That is false for a complete exterior path starting on the underside axis and ending at the rim.

It can also misorient a valid profile solely because the endpoint heights are in the wrong relative order.

### Normalization

Relevant code:

- `src/utils/svgProfile.js`
- `src/utils/editableProfile.js`
- `src/utils/profileDimensions.js`

`normalizeProfile()` performs two irreversible-looking operations:

```js
if (pts[0].y > pts[pts.length - 1].y) {
  // flip the complete profile vertically
}
```

and, optionally:

```js
const sorted = [...pts].sort((a, b) => a.y - b.y);
// resample in uniform y bands
```

The endpoint flip is the explicit first-point/last-point monotonic assumption.

Uniform resampling by y is the explicit single-height/single-radius assumption. It discards traversal order and cannot represent:

- A concave underside where radius changes while y remains constant or reverses.
- Multiple radii at the same height.
- Foot ledges.
- Backtracking profiles.
- Any segment that moves downward after starting upward.

`normalizeProfile()` also shifts the minimum y to zero. This is useful for standing-plane setup, but it must mean the lowest point of the complete profile, not the lowest sampled opening/wall point or the first point.

`createEditorModel(profile, savedModel, ...)` does not retain the reverse assumption for an existing saved editor model. It transforms saved anchor and handle coordinates by the profile bounds.

The fallback for saved-sample-only profiles does introduce a direction assumption:

```js
profile.map(p => ({
  x: ...,
  y: height - (p.y - bounds.minY) * height / bounds.height
}))
```

This reverses y relative to the SVG-style normalized coordinate system. It should be removed or made explicitly profile-orientation-neutral in favor of the stored ordered y coordinate.

### `getProfileBounds()` and profile dimensions

Relevant code:

- `src/utils/profileDimensions.js`

The bounds implementation is scalar and does not impose monotonicity. It reports:

- Minimum x.
- Maximum x.
- Minimum y.
- Maximum y.
- Width.
- Height.

This is compatible with an unrestricted profile.

The dimension coupling helpers derive overall diameter and height from the complete bounds:

- `height × width × 2 / heightSpan`
- `diameter × heightSpan / (width × 2)`

These helpers need care for full cross-sections: profile width may include the complete underside-to-wall extent rather than the wall opening radius. For an ordered exterior profile, overall diameter should remain the maximum radial extent, and overall height should remain the maximum y minus the standing-plane y.

### Ware document validation

Relevant code:

- `src/utils/wareDocument.js`

Current sampled-profile validation requires:

- 2–10,000 finite points.
- x and y >= 0.
- The profile has positive x and y ranges.

It does not reject y reversals or require y monotonicity.

This is important: the data/document layer is not the primary blocker. It can already persist some local reversals and the Bezier editor can already persist arbitrary anchor y values.

The blocker is downstream interpretation and normalization.

## 2. Exterior Revolution Restrictions

### Custom exterior construction

Relevant code:

- `src/utils/customProfileCapacity.js`
- `src/components/Cylinder.js`
- `src/components/ContainerSVG.js`

`getOuterRadiusProfile()` currently does the following:

```js
scaled = scaleProfilePoints(profile, height, diameter)
  .filter(...)
  .sort((a, b) => a.y - b.y);
```

It then merges equal-y points by keeping only the maximum radius and resamples in y bands from 0 to `topY`.

This destroys:

- Traversal order.
- Local y reversals.
- Underneath concavity.
- Horizontal ledges with more than one radius at the same y.
- Backtracking or concave exterior regions.

It is also what makes `getCustomProfileInterior()` interpret a profile as a single-valued external wall rather than a complete revolved section.

`getCustomProfileInterior()` assumes the exterior profile is an open wall boundary sorted upward from base to rim.

It identifies:

- `floorY` from wall thickness and overall height.
- `outerProfile` from the y-sorted wall.
- `outerShoulder` as the last profile point.
- Rim geometry from that shoulder.
- Inner wall from a vertical floor point and perpendicular offsets.

It therefore imposes a flat artificial underside:

```js
const floorY = Math.min(wallThickness, Math.max(0, height - 0.01));
```

and inserts:

```js
{ x: 0, y: floorY }
{ x: floorOuterRadius - wallThickness, y: floorY }
```

The base underside is not treated as part of the source exterior profile.

### Three.js rendering

Relevant code:

- `src/components/Cylinder.js`

`Cylinder.js` receives the final lathed profile from `createCustomCupLatheProfile()` and passes it to `THREE.LatheGeometry` in the supplied order.

Three.js can revolve an ordered profile with y reversals. `LatheGeometry` itself is not the blocker.

Current restrictions come before Three.js:

- The external profile is converted into `outerProfile` and sorted.
- The underside is replaced by an artificial floor.
- The final lathe profile is closed from the rim through an interior-wall profile.

The geometry then translates the whole mesh by `-height / 2`. That works only if the source y range and standing plane are consistent with the overall `height` convention.

For roughness, vertices are displaced without changing topology. That is independent of profile validity but can reveal or worsen self-intersections.

### 2D SVG rendering

Relevant code:

- `src/components/ContainerSVG.js`

The 2D section calls `getCustomProfileInterior(...).latheProfile` and converts it to an SVG path.

It therefore displays the generated interior wall/underside model, not the complete original external profile.

The current `buildSideProfilePath()` itself preserves array order and closes the path. It is not the restriction.

## 3. Volume and Fill-Line Restrictions

### `getRevolvedProfileVolumeMl()`

Relevant code:

- `src/utils/revolvedProfileVolume.js`

The volume function assumes every increasing-y segment can be integrated as a shell segment:

- It ignores segments where `upper.y <= lower.y`.
- For fill below a segment, it clips to an upper y.
- It assumes profile order is paired from lower y to upper y.

This is valid for a one-dimensional inner cavity profile composed only upward, but it is not valid for a complete closed exterior profile.

The same lower/upper assumptions appear in `getProfileRadiusAtY()`.

An interior cavity may still contain reversals depending on the geometry, so capacity cannot be derived merely by sorting the full exterior path.

### Fill-line construction

`getFillLineForProfile()` also assumes:

- An ordered inner profile.
- A start y and an end y that bracket the cavity.
- Capacity as a function of maximum y.
- A radius obtainable with a single segment at a queried y.

This is unsuitable until a separate interior boundary is generated and validated.

### Interior wall construction

The current perpendicular offset routine:

- Uses the previous and next point tangents.
- Flips the sign to the radial inward normal.
- Has no robust treatment of concave corners, local y reversals or closed contours.

It is a reasonable wall-offset primitive for an open upward wall, but not a complete robust operation for an arbitrary closed exterior section.

## 4. Validation Restrictions

The following assumptions should be separated:

### Endpoint assumptions

- The first point must be lowest.
- The last point must be highest.
- The first and last points define orientation.

These assumptions appear in:

- `normalizeProfile()`.
- `SVGImporter` STEP 2.
- Any uniform-Y resampler.

They should be removed for external-profile source data.

### Monotonic-height assumptions

- Height must increase from base to rim.
- The lower point precedes the upper point in every segment.
- Each y has one radius.

These assumptions appear in:

- `normalizeProfile(...resampleTarget)`.
- `resampleUniformByY()`.
- `getOuterRadiusProfile()`.
- `getRevolvedProfileVolumeMl()`.
- `getProfileRadiusAtY()`.
- The current inner-wall construction.

They should remain as validation/solver assumptions only for a derived interior profile, not for external-profile sampling.

### Flat-underside assumptions

- The underside begins at `floorY`.
- The underside includes `x = 0` at that floor height.
- The standing plane is wall thickness above zero.

These assumptions appear in `getCustomProfileInterior()`.

They should be replaced by:

- Lowest y of the complete external profile.
- Axis endpoint retained from the source path.
- External underside included in both 2D and 3D rendering.

## 5. Assumptions that are not genuine blocks

- `LatheGeometry` supports an ordered Vector2 array and does not require y monotonicity.
- Ware document validation allows local y reversals.
- `getProfileBounds()` can measure nonmonotonic profiles.
- The profile editor anchor movement does not sort y.
- `buildSideProfilePath()` preserves array order and closes the path.
- There is no manufacturing export implementation in the current source tree.

## 6. Root Cause

The root cause is not Bézier drawing or Three.js revolution. It is the pipeline's repeated conversion of a complete ordered section into a y-ordered wall function.

The current pipeline has no way to distinguish:

- The complete external closed boundary.
- The exterior wall subset.
- The interior cavity boundary.
- The standing plane.

`customProfile` is used as the wall-profile source, and `getCustomProfileInterior()` synthesizes an opening/floor/rim model around it.

A concave underside cannot be represented until these concepts are separated.

## 7. Proposed External Profile Model

### Source representation

Retain the existing Bézier model and sampled profile source.

Add no new modelling mode. Keep:

- Ordered anchors.
- Ordered Bézier handles.
- Ordered sampled points.
- Stable IDs for editor anchors and segments.
- Existing SVG and legacy sampled sources.

The normalized sampled profile should preserve order and local y direction.

### Standing plane

The standing plane is:

```text
standingY = minY over the complete external profile
```

It must not be inferred from:

- The first point.
- The last point.
- The lowest wall point.
- Wall thickness.

The central underside endpoint should remain at x = 0, with y freely editable, and count as a candidate standing point only if it reaches or is below all other exterior support points.

### Orientation

SVG/profile normalization should not flip by first/last y.

Recommended precedence:

1. Preserve profile orientation and traversal order.
2. Normalize x by a chosen axis reference.
3. Shift y so the global minimum y becomes zero.
4. Scale y to overall height only by a deliberate dimension transform.

If import ambiguity remains, SVG importer UI should require orientation/axis confirmation. It should not silently reverse the path.

### Exterior rendering

Build the exterior surface from the complete ordered source profile revolved around the y axis.

For a closed 2D section, the lathed cross-section is:

```text
axis underside -> external profile -> rim/axis top
```

At minimum, each 3D point should be generated only from the validated complete exterior boundary. Do not sort or reindex by y.

Three.js `LatheGeometry` can consume the ordered points after the profile is validated.

## 8. Interior Construction

Interior construction should be isolated from exterior drawing.

It is a second, derived operation:

```text
validateExternalBoundary(externalProfile)
  -> deriveInteriorBoundary(externalProfile, thickness, rimRadius)
  -> validateInteriorBoundary(interiorProfile)
  -> calculateCapacity(interiorProfile)
  -> calculateFillLine(interiorProfile)
```

The initial implementation can use the existing perpendicular-offset concept for open wall regions, but it must add:

- Ordered offset control.
- Concavity handling.
- Intersecting-offset rejection.
- Wall-thickness limit reporting.
- A separately generated floor/underside boundary.

For a concave underside, the interior wall/floor relation needs to be derived from the exterior boundary rather than a fixed `floorY`.

If the requested thickness makes the exterior and derived interior intersect, reject or warn. Do not silently clamp wall thickness.

## 9. Capacity Calculation

Capacity should use the validated actual cavity boundary, not the complete exterior profile.

The revolved-volume routine should be rewritten to operate on a closed or intentionally open inner boundary in ordered form.

Possible implementation direction:

- Generate a polygonal cross-section with signed area.
- Use a mesh-independent signed-volume formula or existing revolution formula.
- Reject intersecting or axis-crossing inner polygons.
- Derive fill height by integration at y bands only after a valid inner boundary is identified.

Do not use the current `getRevolvedProfileVolumeMl(profile, maxY)` directly on the complete exterior boundary.

## 10. Validation

Reject or warn on:

- Self-intersecting exterior curves.
- Curve segments crossing the axis where x is intended to be radial-only.
- Negative sampled x coordinates.
- Degenerate or duplicated points.
- Interior/exterior wall intersection.
- Inner radius crossing zero.
- Unterminated/open curves that cannot create a usable closed section.
- Concavity so severe that thickness cannot be offset safely.
- A profile whose y range is not compatible with the overall vessel height convention.

A low-risk validator can operate on sampled points first. Bézier segment-level validation can be added later.

Recommended validation result:

```js
{
  valid: true,
  warnings: [],
  standingY,
  bounds,
  lowestPoint,
  highestPoint
}
```

or:

```js
{
  valid: false,
  reason: 'self_intersection',
  segmentIndices: [a, b]
}
```

## 11. Existing Designs and Save/Restore

Existing profiles remain compatible if the pipeline gains an explicit profile kind/version:

- Existing wall-only profiles should retain their legacy interpretation unless their editor/source indicates the new complete-exterior form.
- Reopening Bezier and sampled profiles should preserve source points and traversal order.
- Normalization on load must not reorient or sort legacy profiles unexpectedly.
- Migration should not rewrite profile data unless an orientation change is explicitly validated.
- Add profile type/version metadata only if both old and new section semantics must coexist.

The smallest compatibility approach is:

- Add `profile.sectionKind: 'legacy-wall' | 'complete-exterior'` only if persisted source semantics are ambiguous.
- Keep legacy profiles on their current interpreter initially.
- Apply the unrestricted model to new complete-exterior imports and editor drafts.

## 12. Export

No STL, OBJ or GLTF exporter was found in the current source tree. Export, if future implementation is implied by “rendering and export,” currently means the 2D SVG section and 3D `LatheGeometry`, plus saved JSON project files.

For future manufacturing export:

- Export the validated lathed exterior and derived inner volume, not the source Bézier alone.
- Preserve physical scale and standing plane.
- Verify triangle winding and manifold closure.
- Verify that the underside and rim close to the axis.
- Reject export if offset geometry or wall thickness is invalid.
- Do not silently decimate a concave underside or fold the lathed surface.

## 13. Rendering Implications

- Surface and 2D section can use the complete exterior array directly.
- Technical feature edges and outline selection remain topology-independent.
- Stippling operates on object-space geometry and needs no profile direction assumptions.
- Camera framing should use the full profile bounds and lowest-standing-point offset, not the current assumed bottom y.
- Dimension overlays should use overall height and diameter from complete bounds.
- The current mesh-centering translation by `-height / 2` must be reevaluated for a source whose standing point is not y = 0 or whose minimum y differs from axis/rim bounds.

## 14. Smallest Robust Implementation

1. Remove first-vs-last Y flipping from `normalizeProfile()`.
2. Remove optional uniform-Y resampling as a geometry representation step.
3. Remove uniform-Y sorting/resampling from `SVGImporter.resampleUniformByY()` or disable it for profile-section imports.
4. Replace `getOuterRadiusProfile()` sorting with ordered external-profile scaling.
5. Introduce a standing-plane calculation based on `minY` of the complete profile.
6. Preserve the central underside endpoint at x = 0 and allow editable y.
7. Build exterior rendering directly from the complete ordered profile.
8. Separate interior derivation and capacity calculation from exterior profile traversal.
9. Add sampled-point self-intersection and axis-crossing validation.
10. Add concave underside fixtures and tests before changing parameter compensation.

No source code was modified for this investigation.

## 15. Proposed Tests

- Central axis underside at y = 3, foot curves down then up into wall.
- Horizontal underside segment with two or more radii.
- Local y reversals on the exterior wall.
- Concave foot with constant-y spans.
- Negative or positive endpoint y orientation that must remain unchanged.
- Start point not lowest and end point not lowest.
- Self-intersecting profile rejection.
- Axis-crossing sample/curve rejection.
- Thick wall in concave base: invalid warning rather than silent clamp.
- 2D section and 3D revolution use the same ordered profile.
- Fill line and capacity use derived inner profile, never complete exterior profile.
- Save/reopen/reopen-editor preserve point and handle traversal.
- Legacy wall profile remains interpreted compatibly.
- STL/OBJ/GLTF preparation, if added later, preserves physical scale and manifold closure.
