# Stage 2C.1D.1c — Isolated simple material sections

This increment follows the existing 1c roadmap. Comprehensive 1b offset-loop
resolution remains deferred. Production construction and the manually tested
raw-offset editor overlay are unchanged.

`constructOrderedMaterialSection(source, thickness, options)` accepts a sampled
ordered open exterior in physical millimetres, y up, starting exactly on x=0.
It does not sample curves, scale to a viewport, reorder or alter source points.

## Construction and result

1. Validate exterior topology independently, retaining the exterior snapshot.
2. Generate the existing left-sided bounded-miter offset and validate raw topology.
3. Reject later axis contacts/crossings and collapsed/reversed offset segments.
4. Meet the axis along the first offset line. Only this initial undershoot or
   overshoot is adjusted, with explicit trim/extend provenance; raw data remains.
5. Validate the entire adjusted interior against the entire exterior clearance.
6. Connect terminal endpoints with a straight normal rim cap, reverse the derived
   interior for boundary traversal, and close along the axis.
7. Validate the complete ring, including closures, for intersections, overlaps,
   degeneracy, numerical proximity, positive area and counterclockwise orientation.

For a first source tangent T, axis interior height is `source[0].y + t/T.x`.
This handles both signs of underside slope continuously, without flattening the
underside. Later negative-x geometry is never silently trimmed or repaired.

The result retains `rawOffset`, the derived interior and axis-connection metadata.
`section` follows the existing exterior/material/cavity/opening/spill conventions,
with explicit unavailable capacity measurements. Material supplies vertices and
indexed edges labelled exterior, interior, rim-closure and axis-closure, including
source-segment provenance. A supported result is one simple CCW planar region;
it does not establish cavity membership, capacity or manufacturing mesh validity.

Statuses distinguish invalid input/exterior, unsupported construction, incomplete
analysis and supported material. Unsupported derived geometry leaves a validated
exterior valid. No partial closed section is returned as supported.

## Clearance and closure policy

Requested clearance is a lower bound, with the existing computational tolerance
`1e-8 mm + 1e-10 * thickness` by default. The full interior, including its adjusted
axis endpoint, must satisfy that bound against every source segment.
Axis/rim connectors intentionally meet the source and are excluded from this
distance test; all connectors remain subject to ring topology validation. This
is not a minimum-thickness certificate for every possible measurement through an
end cap, nor an approved rounded-rim feature.

The terminal cap follows the final normal. For a sloping terminal segment its
inner endpoint can extend beyond the exterior's vertical envelope. The authored
absolute-height measurement remains unchanged; neither a horizontal opening nor
a spill plane is inferred. A future rim policy must settle any requirement to
keep derived material inside that envelope before production integration.

## Supported fixtures and deliberate limits

Fixtures cover cylinders, tapers, shallow plates, sampled bowls at three sampling
densities, angular/curved shoulders, recessed foot rings, mixed straight/curved
contours, local reversals, returning rims below maximum height and nine underside
axis-transition elevations. Cylinder area and taper normal offsets are analytical.

Acute/excessive miters, loops, reversed offsets, later axis contact/crossing,
clearance loss, numerical ambiguity and disconnected topology remain unsupported.
There is no general loop removal, branch selection, cavity classification, rim
rounding or thickness adjustment. Near-vertical initial tangents are unsupported.

Input is capped at 5,000 points for this isolated milestone. Each topology pass
allows at most 1,000,000 pair visits; clearance allows 1,000,000 pair tests and
8,000,000 tree visits. Lower budgets can be supplied for tests. Exhaustion is
explicitly incomplete. Existing 1e-8 mm segment/axis thresholds apply. Area must
exceed the clearance tolerance multiplied by the section's characteristic span.

## Manufacturing and next work

The function consumes a caller-chosen physical polygonization, retaining every
source vertex. Interactive sampling and future manufacturing tessellation can
therefore be selected independently outside this module; no pixel resolution,
visual roughness, shader material or camera transform enters construction.
Clearance is validated against the supplied polylines, not the unsampled original
Bézier curves; manufacturing accuracy must include a controlled curve sampling
error budget. A future mesher must share/weld ring vertices, handle axis edges as pole topology
rather than degenerate faces, and verify orientation, watertightness and manifold
connectivity. No such mesh certification or export is implemented here. Shrinkage
compensation should transform a derived manufacturing snapshot, never authored
source data.

Next: **2C.1D.1d**, cavity/opening/spill classification for these supported simple
sections, retaining ambiguity for complex returning/disconnected cases. Then 1e
volume/fill integration and validated 1f rendering/parameter integration. Review
the straight terminal-cap policy before live replacement. The existing diagnostic
overlay deliberately continues to show the raw offset, not a material preview.

## Verification

35 targeted material-section tests passed. Full suite with a 15-second Jest
timeout: 32 suites, 467 tests passed, one optional client-data test skipped.
Direct lint passed for the new module/tests. Production build passed with existing
CRA/Browserslist and App/svgProfile warnings. No production module imports this
constructor. The 1c implementation and this report remain uncommitted for review.
