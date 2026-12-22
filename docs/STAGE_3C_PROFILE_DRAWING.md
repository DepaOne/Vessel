# Stage 3c — Professional profile drawing and precision tools

**22 December 2026 · Owner accepted.** Stage 3c passed visual and interaction
review, including the final drawing and grid refinements. This checkpoint on
`feature/ordered-profile-geometry` follows the [3b.3 checkpoint](STAGE_2C2B3B3_DIMENSIONAL_LOCKS.md)
at `43a8b79`. The local rollback branch for Stage 3c is `backup/ware-before-3d`.

## Drawing

Open **Edit profile**. Use **Clear** to start again inside the draft.
The first anchor stays on the revolution axis. Draw towards the rim in
authored order. The left side is a mirror preview. The path stays open.

| Tool | Interaction |
|---|---|
| V · Selection | Select the complete profile. Vertical movement keeps it centred. |
| A · Direct Selection | Click, Shift-click, marquee or Shift-marquee. Drag a selected anchor to translate the group. Shift constrains movement to one axis. |
| A · Segment | Pull the wall where it should bend. Option-drag moves both ends. Curve and Line affect a picked segment, the edges inside a selection or both sides of a single anchor. |
| P · Pen | Click for straight runs, drag out tangents, continue at the end or click a marked insertion position. The + tool only inserts. |
| Shift+C · Anchor Point | Click to switch corner and smooth. Drag to draw opposing tangents, Option-drag for one side. Choose Corner, Smooth or Symmetrical in the properties row. |
| Handles | Shift constrains the angle to 45° increments. Option breaks continuity. Delete or Retract removes one handle. |
| H · Hand, Z · Zoom | Pan, zoom in or Option-click to zoom out. Wheel zoom follows the cursor. Space-drag or middle-drag temporarily pans. Fit includes visible construction bounds. |

- ⌘A selects all. Arrows move 0.1 mm, Shift-arrows 1 mm. Escape cancels the
  current gesture or clears selection. ⌘Z and ⇧⌘Z undo and redo. Ctrl and Alt
  are supported. Editing text keeps the field's shortcuts.
- **Smooth** on a contiguous run writes ordinary cubic controls through its
  anchors using centripetal Catmull–Rom tangents. Split uses de Casteljau
  subdivision. If subdivision shortens one side of a symmetrical pair, the
  join becomes smooth to preserve the neighbouring curve. Partial deletion
  keeps the axis point and bridges deleted runs with straight lines.
- Height is positive above the fixed drawing baseline. Radius is distance
  from the axis and Diameter is twice Radius. Click for numerical entry or
  scrub horizontally with Option for finer changes. Select several points
  for relative offsets, or a handle for angle and length. Any group containing
  the centre point moves vertically only. Preview measurements include the
  effects of the rim and compensation. Drawing fields show the authored edit.

## Construction grid and precision

New designs start with a hidden 118.57 × 105.11 mm grid matching the startup
drawing. Existing files restore their own settings. With no saved grid, the
first editor entry takes the current drawing bounds. That starting reference
survives Cancel and subsequent resizes in the same session. Opening another
document clears it, even if the design ID is the same. Applying a shape change
or custom grid saves the reference. An untouched older file keeps its format.

| Command | Effect |
|---|---|
| **Fit grid to drawing** | Shows the grid and copies the current authored bounds once. Keeps the viewport, divisions, guides and snap settings. |
| **Fit grid** | Shows and frames the current rectangle without resizing it. |
| **Fit** | Frames the drawing and visible construction grid together. |

The [grid calculation](../src/domain/profileConstruction.js) includes the
derivative roots of both cubic coordinates. Its full width is twice the
greatest distance from the axis even when the mirror is hidden. Its bottom
edge stores the lowest authored elevation relative to drawing zero. The
standing reference, rulers and baseline snap stay at zero. All grid lines
and grid snaps use the fitted bottom. A profile can move outside the grid
or be resized under compensation without moving it. Empty or flat drawings
cannot replace an existing grid. An empty editor starts at 80 × 100 mm.

- **Grid & snap** updates Width, Height, Columns, Rows and Subdivisions
  continuously. Scrub a millimetre per CSS pixel or one count per four pixels.
  Option slows a scrub tenfold. Type a value and press Enter or leave the
  field to finish. Arrows step by one, Shift by ten and Option by 0.1 mm.
  A scrub, entry or held arrow sequence makes one local Undo step. Escape or
  lost pointer capture cancels the scrub. Returning to the starting value
  leaves Redo intact. Numerical edits keep the drawing viewport fixed.
- Visibility and all seven snap options are independent. Drag a ruler to
  create a guide, use Direct Selection to move it and drag back to a ruler
  or outside to remove it. Hold ⌘ or Ctrl to bypass snaps. Targets engage
  within 6 CSS pixels with 2 pixels of retention.

## Drawing appearance

[Drawing styles](../src/components/ProfileDrawingStyle.css) collect the
colours, weights, dashes and opacities. [Control sizes and hit testing](../src/components/profileDrawingControls.js)
use screen pixels. A hollow square spans about 6 px including its outline.
Selected squares fill with the accent colour. Round handle ends span about
5 px with 0.85 px tangents. Both profiles use 1.25 px non-scaling strokes
and the mirror uses half opacity. Controls accept hits up to 8 px from their
centre. Short segments retain space for bending and insertion.

At low zoom, overlapping marks are spaced roughly 9 px apart. Hover,
individual selection and zoom reveal more points. Dense curves show handles
beside the selection. The [grid layer](../src/components/ProfileConstruction.jsx)
omits minor lines below 6 px spacing, then draws fewer major lines as needed.
This changes paint only. The full lattice, authored coordinates and IDs stay
available. The grid remains finite and belongs to one design.

## Ownership and compatibility

The [editor](../src/components/ProfileEditor.jsx) retains one ordered anchor
array with paired cubic controls. [Bending](../src/domain/profileCurves.js)
projects the pointer to the segment once, then solves for the smallest combined
movement of the controls at that fixed parameter. An explicit linked join can
move the opposite handle. Pulling very close to an endpoint can generate long
controls. Undo or edit their lengths to refine them.

The [draft](../src/components/useProfileDraft.js) records one local edit per
gesture. Selection, navigation and construction changes schedule no material
work. Apply includes references with the verified geometry in one design
transaction. Cancel discards the lot. A grid-only edit keeps a generated
default or a historical dual source intact. When the draft is otherwise
identical to its starting design, Apply and global Undo/Redo reuse the current
measurements, Volume lock and display. A changed source follows the existing
verification path. Manifold, the solver and rendering quality are unchanged.

[Ware v4](../src/utils/wareDocument.js) is used when a project stores explicit
anchor behaviour, an offset drawing datum or per-design construction settings.
Horizontal guides and the optional grid `baseline` persist as elevations above
drawing zero. Earlier grids without that field rest at zero. Reopening fits the
source to current construction dimensions and retains its baseline offset.
Versions 1–3 and Vessel files remain readable. An upgrade invokes the existing
Save As protection. Earlier readers cannot open v4. Selection, hover, viewport,
draft history and worker output stay out of the new drawing data.

## Library decision

Ware retains its React and SVG drawing surface. Local JavaScript implements
curve projection, bending, splitting, selection, the grid and snapping.
The editor no longer imports `bezier-js`. Its existing package entry remains.
Grida informed the segment interaction. The grid shares the editor's SVG
transform. Neither Grida nor JSXGraph is a runtime dependency.

Checked the [Grida catalogue](https://grida.co/packages),
[HUD contracts](https://grida.co/packages/@grida/hud),
[repository](https://github.com/gridaco/grida) and the published npm archives.
All four expose ESM and CommonJS. HUD and Ruler accept React 18 or 19.
No dependency or lockfile change.

| Published package | Licence evidence and decision |
|---|---|
| [@grida/hud 0.4.0](https://registry.npmjs.org/@grida/hud/-/hud-0.4.0.tgz) | MIT metadata, Apache-2.0 archive licence. Its canvas gesture system issues a `bend_segment` intent with a frozen parameter. Ware uses that interaction principle in its own SVG surface. |
| [@grida/vn 0.1.0](https://registry.npmjs.org/@grida/vn/-/vn-0.1.0.tgz) | No manifest licence, Apache-2.0 file. `bendSegment` mutates indexed network edges with relative tangents. Adapting it would duplicate the ordered model. |
| [@grida/cmath 0.2.4](https://registry.npmjs.org/@grida/cmath/-/cmath-0.2.4.tgz) | MIT. `solveTangentsForPoint` clears both tangents within 0.1 coordinate units of linear interpolation. Ware preserves smaller bends. Native snaps also support independent axis and baseline rules. |
| [@grida/ruler 0.0.1](https://registry.npmjs.org/@grida/ruler/-/ruler-0.0.1.tgz) | MIT. RulerCanvas and AxisRuler use a separate canvas. SVG ticks and guide hit areas can share the drawing transform directly. |

## Verification

- The checkpoint rerun passed 197 focused tests in 14 suites covering drawing, editing,
  locks, display ownership and documents. Full
  `CI=true npm test -- --watchAll=false --runInBand --testTimeout=15000`
  passed 1,488 tests in 82 suites with one optional local reference skipped.
  Explicit ESLint passed all 34 changed JS/JSX files. The production build
  passed in a temporary directory. Existing notices cover React test-utils
  act, the CRA Babel preset, outdated Browserslist data and five unused arc
  variables in `src/utils/svgProfile.js:134`. A short Jest run reported the
  Babel warning timer at exit. Full CI exited normally. Diff and local
  documentation link checks passed.
- Before owner acceptance, the [Chrome workflow](../scripts/displayExecution/drawingTools.js) via
  `node scripts/displayExecution/run.js` passed 52 steps with one worker,
  389 physical replies, 332 display replies and no reported errors. The 80 × 100 mm
  beaker reached Ø88.2 mm after a wall pull. The foot moved 3 mm, the shoulder
  reached Ø72.5 at 76.25 mm and the subdivided return retained ten anchors,
  closed material, capacity and a 70 mm guide through Save As and reopen.
  Checked global Undo/Redo, Cancel and Save using synthetic in-memory files.
- The synthetic locked cup held 72.59549 mm and 220 mL at 90% while diameter
  changed from 77.43519 to 78.59632 mm. The camera and drawn anchors stayed put.
- The [Chrome grid checks](../scripts/displayExecution/drawingGrid.js) covered
  the hidden initial bounds, a 50 × 112 mm drawing and a 118 × 56 mm drawing
  raised 3 mm. After refitting, a compensated change to H 68 mm left that
  second grid at 118 × 56 mm, 3 mm above zero, with 7 columns, 6 rows and
  3 subdivisions through Save As and reopen. The test releases the temporary
  Volume lock before comparing file readouts. The curved wall fit agreed with
  Chrome's SVG bounds. Grid edits produced no new physical reply, camera
  movement from Top, canvas replacement or change of drawing viewBox.
- Native Chrome 159 mouse and keyboard checks on the development server
  exercised the startup design, live movement and Escape on all five fields,
  typed entry, Enter, Undo, Redo and Cancel. Production and development
  captures at 1440 × 970 verified anchor and handle drags starting about
  6 px off centre and Undo at fit and 2.25× zoom. Stroke width stayed at
  1.25 px. The synthetic 166-point example showed 57 separated marks at fit.
  All 166 anchors remained in the drawing. Matching before/after captures
  use synthetic profiles and are outside the repository. No client files
  were used in the automated checks.

The [sustained Chrome probe](../scripts/displayExecution/interaction.js)
ran with `--interaction` on Apple M4 Pro / ANGLE Metal. All 16 base cases
passed, including ±0.1 mm. Existing controls respond to subpixel movement.
The probe now presses the current centre point on each reversal because the
editor preserves the pointer's grab offset. No stale draws, camera travel or
incorrect inputs were observed. These 72-input runs used full quality.
Regression tests were also running, so timing is indicative.

| Gesture | Held draws/s | Feedback p95 (ms) | Release (ms) |
|---|---:|---:|---:|
| Centre anchor, Wireframe | 59.15 | 34.7 | 17.2 |
| Waist handle, Wireframe | 43.33 | 67.2 | 49.8 |
| Thickness with Height and Volume held, Technical | 22.50 | 84.1 | 82.9 |
| Thickness with Diameter and Volume held, Technical | 22.50 | 84.0 | 100.3 |
| 4,999-point stress bowl, Technical | 1.67 | 567.0 | 750.2 |

## Outstanding issues

The dense bowl remains slow and replaced a busy worker once on release.
The ordinary cases retained 64 sectors and needed no worker replacements.

The owner reports an unexpected Volume rejection on resizing `cafe cru 1.json`
despite a free dimension. The custom profile has 166 points, H 57.97115 mm,
Ø 92.00388 mm, wall 5.34141 mm, Normal rim at 36.25% roundness and 220 mL
locked at 90% fill. Height and Diameter are unlocked, proportions off. This
needs a separate solver reproduction. The synthetic café check uses a different
profile and lock combination. The original 192-point report and
[legacy floor clearance](STAGE_2C2B3B21_RIM_INTERACTION.md#legacy-floor-clearance)
also remain open.

## Manual regression checklist

- Move the drawing vertically with V. Use Fit grid to drawing, resize the profile and check the grid stays put through Save and reopen.
- Scrub grid dimensions and divisions. Check Escape, Undo and the stationary framing. Inspect squares, handles, snapping and dense marks at several zoom levels.
- Fit an 80 × 100 mm grid with eight columns and five rows. Check 10 × 20 mm cells, guide placement and snapping while zoomed.
- Draw a silhouette with P, bend between anchors with A, then refine tangents, insert and smooth a run.
- Move a whole foot radially by 3 mm. Check its width and depth and the 6 mm change in foot diameter.
- Type shoulder Height and Diameter, scrub Radius, then check a locked 220 mL cup with Height held and proportions off.
- Inspect a recess and returning rim from above and below in Wireframe, Solid and Technical.
- On copies, check Escape, local Undo/Redo, Cancel, Apply, global Undo/Redo, Save, Save As and reopen.
