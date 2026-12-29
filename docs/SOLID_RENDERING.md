# Solid rendering and appearance

**29 December 2026 · Local checkpoint following `427f9ba` · Owner accepted**

## Review in Ware

Start Ware and select **3D → Appearance → Solid**. The Profile Editor uses
the same renderer. The startup preference remains Wireframe. The main
selector previously read Surface and retains the saved value `surface`.

- **Finish** changes the active design. Porcelain, Warm white, Terracotta,
  Red oxide and Charcoal leave the piece’s Custom colour intact.
- **Lighting** changes the whole scene. Studio is the default. Daylight
  brightens the scene and Gallery uses a dark ground and directional light.
- **Advanced** starts closed. Direction spans ±180°, exposure spans ±4 EV
  and ground shadows start on. Reset lighting restores those defaults and
  Studio while keeping tone, surface settings and blur. Grain strength
  spans 0–10× and starts at 1×. Drag the value,
  hold Option/Alt for fine adjustment, type, step with the arrows or press
  Escape to cancel. A completed piece gesture creates one design edit.
  Lighting and disclosure state stay outside design history. Open starts
  a fresh scene with default lighting.
- Orbit, wheel zoom, right-drag pan and the existing camera buttons work
  in Solid. Other render modes keep their previous camera bindings. Opacity,
  stroke and surface displacement remain available in the views that use
  them. The ceramic material is opaque and uses the undisplaced mesh.

## Terracotta 01

Select **Terracotta 01** beside **Porcelain 01** in Appearance. It sets
Custom colour to `#873521` and applies the entire recipe. The ordinary
Terracotta finish stays available as a separate swatch. The Applied
indicator checks the actual values. Either button can be used again to
restore its recipe, including shadows, without moving the camera. **Copy
settings** in Advanced includes full precision, particle controls, the
active custom hex and shadow state. If the browser blocks clipboard
access a selectable text field appears.

| Controls | Terracotta 01 |
|---|---|
| Finish, lighting, ground shadows | Custom colour #873521, Studio, on |
| Contrast, saturation | 94.08594%, 144.01953% |
| Shadow lift, highlight roll-off | −76.25781%, −6.12109% |
| Haze, light softness | 14.79726%, −100% |
| Direction, exposure | −12°, −0.49664 EV |
| Grain strength, wheel marks | 3×, 46.17578% |
| Particle size, density | 0.8, 0 |
| Lens blur | 0.25 CSS px |

Under **Advanced → Surface**, start at density 4 to see the mineral
particles. Increasing size widens them around stable centres. Increasing
density reveals more of the same population. Strength controls both grain
and inclusions through a nonlinear response, with extra compression above
3×. Zero turns both off while leaving wheel marks independent. Both presets
and pieces without particle settings start at size 0.8 and density 0.

| Field | Range | Drag per CSS px | Option or Alt per CSS px |
|---|---|---:|---:|
| Grain strength | 0–10× | 0.04 | 0.004 |
| Particle size | 0.05–4 | 0.015 | 0.0015 |
| Particle density | 0–30 | 0.12 | 0.012 |

## Porcelain 01

**Porcelain 01** preserves the piece’s stored custom colour. It restores
the same 3× response previously labelled 300%.

| Controls | Recipe | Range |
|---|---|---|
| Finish, lighting, ground shadows | Porcelain, Studio, on | Existing choices |
| Contrast, saturation | 197%, 119% | 0–200% each |
| Shadow lift, highlight roll-off | −100%, −89% | ±100% each |
| Haze | 10.0% | 0–100%, step 0.1 |
| Light softness | 31% | −100% to 200% |
| Direction, exposure | −12°, −0.10 EV | ±180°, ±4 EV |
| Grain strength, wheel marks | 3×, 44% | 0–10×, 0–100% |
| Particle size, density | 0.8, 0 | 0.05–4, 0–30 |
| Lens blur | 0.25 CSS px | 0–3 CSS px, step 0.01 |

## Saving and history

Both presets preserve the existing Solid implementation’s Ware v5 format.
The live `grainStrength` is a multiplier. Only the legacy `grain` field is
in percent. For example 1% reads as 0.01× and 1.25× saves as 125%.
Grain up to 2× saves normally. A higher setting overrides the last
savable value in memory. Wheel marks, particle size and particle density
are also per-piece session settings. The overrides, finish and colour
share one undo entry when recalled.
Reapplying identical piece values adds no history. Scene lighting, tone and
blur stay outside design history. Opening a file clears session settings
and restores its saved finish, custom colour and grain. The preset never
runs automatically on open. Neither the test vessel nor the 33° comparison
angle is part of the recipe.

## Rendering and compatibility

The existing Three.js viewport owns a single mesh and a planar shadow
receiver in Solid. The viewport updates uniforms and shadow visibility on
the current presentation. Geometry changes replace its buffers. Camera,
measurement and physical construction ownership remain unchanged.

The renderer uses the original perspective camera and mesh normals. It
converts centred Y-up coordinates to millimetres above the standing plane.
The matte response uses a soft directional key, fine object-space grain
at 0.115, 0.186 and 0.267 mm and a neutral haze blend. Wheel marks perturb
lighting normals along a cumulative section length computed once per
display mesh. The coordinate accumulates across height reversals, repeats
at crease twins and restarts at each independent boundary. Unknown
correspondence disables marks and particles. No positions or physical normals change.
Particles use the same cumulative length with a fixed number of angular
columns per form. Candidate IDs wrap at the seam. The footprint uses
position derivatives before wrapping. Near-horizontal faces blend into
a planar chart. Candidate centres and ranks are independent of size, density,
strength and light direction. Filtering fades subpixel marks. Zero density
or strength bypasses the particle calculation. The existing mesh and
material are reused for every live setting.
The receiver uses the actual orbit elevation. Panning survives resizes
and profile changes. Fit recentres the view.

The shaders emit display sRGB once. The shadow matches the clear colour.
The Solid lens runs two separable Gaussian passes after shading and
before overlays. At ordinary desktop sizes it samples at twice CSS size,
so the reference sigma is 0.5 buffer pixels on both 1× and 2× displays.
Larger targets respect the device texture limit and a 16,777,216-pixel
budget, with sigma derived from the actual width. Zero bypasses the lens.
Targets are reused until teardown. A visible legacy fill line gets a
separate depth-tested draw. Technical retains its own postprocessing.
A shader setup or link failure retries on the existing mesh with a basic
matte material and an on-screen notice.

Ordered material edge roles identify the inner strips, including the
appropriate side of a crease. A rounded cap blends into the inner wall.
The default cup uses its known generator order. Depth shading is approximate
and attenuated on returns, narrow openings and complex cavities. Contact
comes from the lowest verified material points. Point contact, unclassified
contours and legacy walls without verified contact omit the shadow. The
receiver faces up so a view from below shows the actual underside. Exterior
only displays use front faces and omit the lining and shadow.

New projects use Ware v5. Each design can store a validated `material.solid`
with `finish`, `customColor` and `grain`. Old material fields survive.
Ware v1–4 remain readable and Open leaves them unchanged. Without an explicit
finish, the historical neutral stroke maps to Porcelain and other valid
RGB strokes map to Custom colour. Solid ignores legacy alpha. A change to
the shared stroke freezes previously implicit finishes in the save copy
so that reopening preserves their colour. An upgrade invokes the existing
Save As protection. Earlier Ware readers cannot open v5.

## Terracotta verification

The 15 focused suites passed 260 tests. The full CI run passed 1,557
tests in 85 suites with one optional local reference skipped. ESLint
passed on all 33 changed JS and JSX paths. The temporary production build
succeeded with the five existing unused-variable warnings in
`src/utils/svgProfile.js` line 134. Diff, new-file whitespace and local
documentation link checks passed. The existing React test-utils, Babel
and Browserslist notices remain. A short focused run also printed the
Jest delayed-exit notice associated with the Babel warning timer.

The production Chrome workflow passed all 53 steps with one worker and
zero extra physical or display jobs during appearance edits. It exercised
live values and shader uniforms, custom colour and shadows, one-step
recall, Undo/Redo, Save As and reopening a v5 copy with its underlying 155%
grain. Focused tests covered precise copying, Option/Alt, Escape, profile
edits and view switches. Percentage cases included 1, 100, 125 and the
previous session-only 300. A 1.23456× edit round-tripped as 123.456%.

A separate production Chrome probe compared the previous fragment with
the new one on the same synthetic café cup, broad plate, deep bowl and
narrow bottle at 33°. With density 0 and 0.25 CSS px blur, all eight
framebuffer comparisons matched byte for byte. For Terracotta the previous
shader was given the new custom colour and recipe uniforms. Size 4 at zero
density and density 30 at zero strength each matched their respective
controls. Turning off wheel marks at zero strength still changed the image.

Matched cup captures used 3× at size 0.8 and density 4, then size 1.8,
then density 14, then 6×. Relative to the plain preset, all 1,080 pixels
whose red channel changed by at least six levels at the first step kept
the same sign after enlargement. At size 1.8 the count grew from 12,186
to 41,138 when density increased. These are pixel counts, not particle
counts. Additional checks covered 0 and 10×, size 0.05 and 4, densities
0 and 30, a full orbit with changing zoom and views of the seam, neck,
rim, floor and distant forms. Captures and disposable examples stayed
outside the repository.

The owner accepted the combined Solid rendering and preset work after
visual review on 29 December 2026 and authorised a local commit.

### Orbit frame times

Headless Chrome 159 on Apple M4 Pro, 1440 × 913 canvas at 1×. Terracotta
cup at 33°, strength 3×, size 0.8 and blur 0.25 CSS px. Medians of three
rounds with rotating test order. Each round measured 72 orbit frame
intervals. Another 36 draws forced a one-pixel readback immediately
after each render to include GPU completion. The readback adds overhead.
These measurements describe this machine and viewport only.

| Density | Median frame interval | p95 frame interval | Median draw with readback | p95 draw with readback |
|---:|---:|---:|---:|---:|
| 0 | 16.7 ms | 16.7 ms | 3.8 ms | 5.2 ms |
| 4 | 16.7 ms | 16.7 ms | 5.4 ms | 7.4 ms |
| 14 | 16.7 ms | 16.7 ms | 6.3 ms | 7.6 ms |

## Porcelain verification before Terracotta 01

The 15 focused suites passed 252 tests. The full CI run passed 1,549
tests across 85 suites with one optional local reference skipped.
Changed-file ESLint passed on all 33 JS and JSX paths. Diff, new-file
whitespace and local documentation link checks passed.
The production build succeeded with the same five unused
variables reported below. The focused Jest run also printed a delayed-exit
notice. The focused open-handle checks traced a timer to the existing
Babel dependency warning.

The Chrome workflow ran 53 steps including exact field and uniform checks,
one-step Undo/Redo, repeated recall, view switching, old-file migration
and reopening the saved v5 piece with its previous 155% grain. Matching
the look again reproduced the same framebuffer sum. No appearance-only
physical or display jobs, mesh replacements or camera changes were observed.
The 20-cycle lifetime probe included the lens and released all tracked
render resources. Additional Chrome checks exercised every numeric endpoint,
Option/Alt scrubbing, Escape, light-dependent wheel marks and resizing
from 960 × 730 to 1512 × 973 and back to 1440 × 1000. The resize probe
exposed a lost pan. After correction the view matrix retained the offset
and Fit restored the centre.

Temporary editable designs were opened in Ware for the café cup (Ø80 × 74
mm), narrow bottle, flared beaker, broad plate and deep bowl at 33° and
15°. Also checked a returned lip, an open exterior and the underside of a
recessed foot. These are synthetic examples. No owner designs were used.
On the cup, the 1× and 2× captures shared the same view matrix. Comparing
the 1× render with corresponding 2 × 2 pixel averages from the 2× render
over a 770 × 752 CSS pixel region gave a mean absolute difference of 0.148
and a maximum of 0.5 per 8-bit RGB channel. Sharp, neutral and preset
captures are separate. No screenshot or sample is bundled in the app.

### Porcelain interaction comparison

Headless Chrome 159, Apple M4 Pro, 1440 × 1000 at 1×. Replayed three rounds
of 72 inputs per gesture against the uncommitted Solid implementation and
then with Porcelain 01 applied. Medians follow the same method as the
earlier comparison below. The comparison preceded the pan fix. The timed
gestures were unpanned. All runs used full 64-sector displays, with no
stale or wrong frames, camera travel or worker replacements recorded.

| Action | Updates/s before → preset | p95 ms before → preset | Release ms before → preset |
|---|---:|---:|---:|
| Cylinder centre anchor | 59.15 → 59.15 | 34.7 → 34.5 | 17.2 → 17.0 |
| Waisted profile handle | 55.01 → 55.82 | 34.5 → 34.4 | 16.2 → 16.6 |
| Cylinder rim roundness | 59.20 → 59.15 | 34.5 → 34.5 | 33.8 → 33.1 |

## Initial Solid verification before Porcelain 01

On 29 December 2026 the focused run passed **223 tests in 13 suites**.
The full CI run passed **1,525 tests in 84 suites** with the optional local
reference skipped. ESLint passed for all 30 changed JS and JSX files.
Diff checks, whitespace checks on new files and 40 local links passed.
The production build succeeded in a temporary output directory. It reported
the existing five unused variables on line 134 of `src/utils/svgProfile.js`.
The existing React test-utils `act`, Babel preset, Browserslist and webpack
development middleware notices also appeared.

The production Chrome workflow (`node scripts/displayExecution/run.js`)
passed 53 steps with one worker and no reported errors. The Solid step
checked three distinct framebuffers, disclosure, live controls, cancellation,
custom colour retention, Undo/Redo, lighting reset, an older file and a
protected v5 copy reopened through synthetic file handles. It measured
zero extra physical or display jobs across appearance edits and observed
the same canvas, camera transform, mesh, geometry and material. The host
tests changed the active placement in a two-design document on reopen
and checked independent settings. Ware still shows one active design.

In a separate Chrome run, inspected the running app with a pale bowl, red
beaker, tall charcoal waist, rolled return, recessed foot and open exterior.
Also exercised the default cup, downward lip and foot ring. Used real camera
gestures and captured the application window at 1440 × 1000. The native
colour dialog itself was not automated. Picker input and change events
were exercised through the control. A separate Chrome run used native
mouse and keyboard events for an Alt scrub, Escape, arrow stepping, Undo,
Redo and signed decimal entry. Forcing a real shader compilation error in
that isolated tab produced the visible matte fallback and notice. Switching
away and back restored the ceramic shader. Owner review remains separate.

An additional local sweep prepared, validated and bound 384 full-quality
Solid displays, including 24 exteriors. It used the default cup and all
23 growth fixtures, normal, horizontal and two angled terminations, each
at 0, 12.5, 50 and 100% roundness. The Chrome lifetime probe completed 20
mount, mode and editor cycles. Each cleanup left zero tracked canvases,
contexts, geometries, materials, composers, workers, observers or animation
frames. The document selection listener count stayed at one.

### Interaction comparison

Headless Chrome 159 on Apple M4 Pro, 1440 × 1000 at device scale 1. A
temporary copy of the production interaction probe replayed three rounds of
72 inputs per action on both the Stage 3c checkpoint and the new renderer.
The table gives medians across rounds. Rate counts distinct updates drawn
while held. Latency runs from the input to the animation frame after its
draw. Release measures time to the final frame.

| Solid action | Updates/s before → after | p95 ms before → after | Release ms before → after |
|---|---:|---:|---:|
| Cylinder centre anchor | 59.15 → 59.16 | 34.2 → 34.7 | 16.2 → 16.2 |
| Waisted profile handle | 57.49 → 53.34 | 34.1 → 34.4 | 16.5 → 16.3 |
| Cylinder rim roundness | 59.16 → 59.16 | 34.2 → 34.3 | 33.5 → 33.5 |

The handle run lost about 7% of its update rate. Its first new round had
50.6 ms p95 latency. All rounds retained full 64-sector display quality,
with zero recorded stale frames, incorrect displays, camera travel or
worker replacements. These measurements cover one machine and synthetic
gestures. The comparison used closed shapes before the final exterior-only
backface adjustment. No client files or generated images are in the repo.
