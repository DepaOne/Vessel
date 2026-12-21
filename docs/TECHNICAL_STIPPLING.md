# Technical stippling — manual aesthetic pass

The successful diagnostic material is now an opaque, unlit pen-and-ink stipple
material. The temporary diagnostic panel and failed volumetric-dot material have
been removed. OutlinePass's unwanted pattern fill remains disabled. Feature edges,
contour passes and output colour conversion are retained.

`src/rendering/technicalStippleMaterial.js` retains the diagnostic object-position
and normal varyings and blends the surface and dot colours. A jittered 2D surface
candidate grid replaces the diagnostic's regular dots. Candidate positions, sizes
and visibility ranks are deterministic; there is no time or screen-position seed.
Cylindrical candidate identities wrap at the angular seam. Predominantly horizontal
surfaces use a planar chart, as in the proven diagnostic.

Two independently controlled populations share these candidates:

- Uniform density selects marks by a stable random rank, independent of lighting.
- Directional shading adds marks using a separate rank and the dot product of the
  actual interpolated geometry normal with a virtual light above/front-left.

The light and normals share object coordinates. Orbiting the camera does not slide
the dots or turn the lighting into a camera-following effect. Inner-wall normals
participate naturally; normals are not flipped toward the camera. This is local
normal-based shading, not cast shadows, ambient occlusion or PBR lighting.

A directional strength of zero yields exactly the uniform population. Density zero
allows directional marks alone. Both zero yield an unmarked solid fill. Contrast
zero suppresses all marks. Lighting never modifies the background colour; only
marks and their antialiased boundaries carry tone. At very high density or shading
strength, populations naturally saturate and overlap.

## Controls and starting point

| Control | Range | Default |
|---|---|---|
| Fill Color | Solid vessel surface | White |
| Match stroke | Link the fill to Stroke Color | Off |
| Stipple Color | Uniform and directional dots | Black |
| Dot size | 0.05–4 relative size | 0.8 |
| Uniform density | 0–30 (0–100% candidate occupancy) | 4 |
| Contrast | 0–1 | 1 |
| Directional stipple shading | 0–3 | 1 |

In Technical, **Match stroke** links Fill Color to Stroke Color. Picking a
fill directly breaks the link. Turning Match stroke off restores the last
independent fill. Stipple Color stays independent throughout. The profile
preview uses the same colours. Opening a project resets the two new colours
and the link to their defaults and loads the project's existing stroke.
Only the stroke is saved among these three colours.

Candidate spacing is dimension-relative: let L = max(height, diameter), in mm.
Spacing is L / 250 and nominal dot diameter is dot-size control × L / 500.
The default 0.8 control therefore means a diameter of 0.0016 × L, before stable
0.7–1.3 variation. Both use the same scalar in every object-space direction;
axes are never independently normalised. Density reveals/hides candidates without
moving them; shading does likewise. Subpixel antialiasing affects mark boundaries, not the paper.

The ranges intentionally permit sparse pores, conspicuous dots and strongly packed
shadow regions. Use directional shading 0 to judge the uniform layer first; then
raise it while orbiting to inspect shoulders, inner walls and curved bases.

Controls reach both the main viewport and profile-editing preview. They remain
session/view settings, matching the existing stipple controls; they are not new
modelling parameters, history entries or file-schema fields. A hot-reloaded session
may retain its previous zero contrast: set contrast to 1 to begin reviewing.

## Limits and verification

This is a surface-chart stipple, not a physical porous material simulation. Angular
spacing is based on overall diameter; narrow necks compress the pattern. The switch
to planar mapping on horizontal regions can create a chart transition. These are
known aesthetic review points, not geometry changes. No surface offset, capacity,
profile, history or manufacturing logic was modified.

On 21 December 2026 the [Chrome check](../scripts/displayExecution/browser.js)
verified the rendered surface, matched stroke, white dots on dark fill and
restoration of the original drawing. At zero contrast changing dot colour
left the frame's RGB sum unchanged, while changing the fill still changed it.
No geometry or display worker requests were issued for these controls.
[Renderer tests](../src/rendering/vesselScene.test.jsx) cover in-place updates
and retention through resizing. [Control tests](../src/TechnicalStippleControls.test.jsx)
cover the live preview and history. Owner visual review remains pending.


## Dimension-relative recalibration

The previous fixed 2 mm grid provided only 30 rows over a 60 mm object but 500
rows over a 1,000 mm object. Fixed 0.8 mm dots likewise occupied very different
fractions of the vessel, explaining the much finer appearance at large dimensions.

The new calibration retains the old material proportions at a 500 mm reference,
and scales uniformly from there. It targets about 250 cells across the largest
vessel dimension, appropriate as a finer starting point for 60–300 mm ceramics:

| Characteristic size | Candidate spacing | Default nominal dot diameter |
|---|---|---|
| 60 mm | 0.24 mm | 0.096 mm |
| 100 mm | 0.40 mm | 0.160 mm |
| 150 mm | 0.60 mm | 0.240 mm |
| 300 mm | 1.20 mm | 0.480 mm |

Only the spacing/dot-size uniforms and height forwarding changed. The vertex and
fragment shaders, wrapped cylindrical seam, candidate hashing, planar chart,
directional shading, antialiasing and technical linework are unchanged. Uniformly
scaling a vessel now retains the same chart addresses, angular column count and
relative dot coverage. This is object-relative sampling, not a pixel-size lock:
zoom and camera distance still change apparent mark size naturally. Existing
surface-chart limitations described above are not redesigned in this pass.

The artistic control names and ranges are retained, but dot size is now relative,
not an absolute millimetre value. The UI help text reflects that distinction.
Absolute physical-scale sampling remains a possible future explicit mode: it
would bypass the characteristic scale and use the reference spacing/dot size.
No extra mode or control has been added yet.

Regression tests cover 60–300 mm and 1,000 mm sizes, uniformly scaled chart
coordinates, tall/wide symmetry, wrapped column counts and independent size control.
Numeric comparisons allow floating-point rounding only. GPU appearance still
requires manual review; no automated screenshot comparisons are used.
