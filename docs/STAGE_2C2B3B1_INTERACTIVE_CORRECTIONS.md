# Ware · Stage 2C.2b.3b.1 · First interactive testing corrections

21 December 2026. Stage 3b.1 checkpoint on `feature/ordered-profile-geometry`.
The [integrated checkpoint](STAGE_2C2B3B_PRODUCTION_INTEGRATION.md) was
already committed at `73956b6`. The annotated tag `ware-manifold-integration`
and the local branch `backup/ware-3b-before-3b1` identify that same
commit. The comparison used a separate archive of the checkpoint inside
the ignored workspace output directory. The existing README and untracked
files stayed in place. No changes to Geometry Lab, file formats, geometry
policy, solver tolerances or the meaning of the proportions switch.

## #001 · Centre of the base

**Cause.** A vertical drag at the pole already moved the first anchor with
x fixed at zero. The ordered sampler reverses editor y and subtracts the
standing datum. The workspace passes the new exterior bounds with the
authored curve. Each change advances the drawing revision even if H and Ø
are unchanged. Manifold preserves the relative pole elevation in the
verified exterior. The worker's section, centred Float32 lathe positions
and installed filled mesh all followed the movement.

Wireframe draws line segments alone. The 1° crease filter compares normals
of *adjacent sectors*. A shallow cone's radial lines fall below this angle.
At 64 sectors the transition occurs near 5.78 mm of rise over 32 mm radius,
or 10.70 mm over 59.285 mm radius. Thickness does not set that threshold.
Before the change, Chrome drew no pole spokes for ±0.1, ±0.5 or ±1 mm on
the 64 mm cylinder, then 128 at ±6 mm.

**Correction.** [Ordered Wireframe](../src/rendering/displayPreparation.js)
keeps the connected meridians of the indexed lathe at every slope, including
flat. [Edge extraction](../src/rendering/latheEdges.js) recognises either
side of the welded pole and suppresses duplicates at seams and merged
corners. Other crease lines retain their 1° test. Technical keeps its 18°
edges and shaded surface. Default and legacy displays keep their prior
edge policy. No generated geometry feeds back into the drawing.

**Verification.** [Numerical checks](../src/rendering/growthDisplay.test.js)
cover both the initial 105.11 × 118.57 mm editor and a 60 × 64 mm cylinder,
with 0.1 and 3 mm walls. They compare the first point **relative to the
foot** in drawing millimetres, the scaled section, the centred mesh and
actual line endpoints. A raised centre leaves a 60 mm overall height.
A centre 0.5 mm below the foot moves the standing datum and gives 60.5 mm.
At 3 mm thickness the exact −0.1, 0, +0.1 mm cases give 150.703071,
150.598527 and 150.493906 mL brim. The original physical measurements and
capacity already responded. The Chrome probe follows fractional mouse
coordinates through the live SVG transform to the packet drawn by Three.

## #002 · Continuous full-quality editing

**Cause.** A 120 ms draft timer and 16 ms range timer limited sample starts.
Every new move also revoked both an unfinished physical calculation and
any pending display. A sustained gesture could therefore finish no frames.
Provisional meshes above 4,096 projected vertices dropped to 16 or 12
sectors. A separate quiet timer restored full draft quality. All Bézier
jobs were considered heavy, so releasing during a short job could discard
a warm worker and reload WASM.

**Correction.** The [edit host](../src/execution/editHost.js) batches inputs
from the same event turn. While one sample is being verified and drawn, a
single pending value or drawing follows the latest input. The host starts
that sample as soon as the slot is free. Each issued sample can complete
its display in order during the same gesture. If newer input exists, its
predecessor can illustrate motion with pending status, without current
overlays, a confirmable resize, document changes or history. On invalid
drawings, retention follows the last validated display. Release, Apply,
Cancel, Undo, Open and disposal still revoke superseded work. The final
parameter edit is independently verified from the original design.

[Presentation](../src/execution/presentation.js) requests full quality on
every pass. The isolated reduced-quality display API remains available for
comparison tests. There is no delayed quality swap in the app. Compatible
meshes still bind the transferred arrays directly. The scene, controls,
materials and Technical passes survive buffer replacement. Known dense
sources over 257 anchors or samples still permit immediate preemption.
Ordinary work gets up to 48 ms to drain on release, covering the measured
ordinary calculation times while bounding a blocked final. The scheduler
still protects the release and retries a failed final transport once.

## #003 · Appearance on Apply

**Cause and correction.** The editor previously stored its own copy of
the render mode. [Studio](../src/App.js) now supplies both viewports with
the same mode and appearance controls. The [editor](../src/components/ProfileWorkspace.jsx)
updates that preference directly. Apply keeps the selected mode. Cancel
restores the incoming mode. A 2D workspace remains in 2D and remembers
the selection for the next switch to 3D. No new persistence fields.

**Verification.** Chrome reproduced Technical and Solid returning to
Wireframe, then verified Technical, Solid (Surface) and Wireframe after
Apply. Mode switches dispatched display work only. [Appearance tests](../src/ProfileEditing.test.jsx)
also exercise stippling, roughness, shading, opacity, material settings
and return from 2D. [Ownership checks](../src/GeometryOwnershipWorkflow.test.jsx)
cover Cancel, no new derivation on a mode switch and clean history.

## #004 · Locked Volume judder

**Cause.** A native Chrome drag exposed three separate jumps. The active
range kept pointer capture, but each new input cleared the preview and
restored the *compensating* field to its initial value. Release discarded
the active request before the verified answer arrived. For example, 113.1
mm flashed back to 100 mm. A repeated lock conflict moved the track down
and up by 41 CSS pixels as its message entered and left the panel layout.
The unrounded Volume anchor and the gesture-start design remained stable.

**Correction.** [SliderWithInput](../src/components/SliderWithInput.js)
keeps the request through final confirmation. The inspector holds the last
verified compensation between samples. The solver never consumes that
feedback. Errors remain visible outside the track layout. A rejection
restores the accepted values once and leaves history unchanged.

**Verification.** On a straight zero-radius cylinder at 3 mm thickness,
90% Fill, 220 mL locked and proportions off, the independent reference
is Ø = 6 + 2√(220000 / (0.9π(H − 3))) in millimetres.

| H (mm) | Reference Ø (mm) | Chrome Ø (mm) | Working volume (mL) |
|---:|---:|---:|---:|
| 90 | 65.8116 | 65.81161 | 220 |
| 100 | 62.6447 | 62.64470 | 220 |
| 110 | 59.9328 | 59.93284 | 220 |

Native Chrome input on the local development build exercised 34-move
slow and rapid drags, reversals, pauses, off-track movement and eight
held-key steps. Height finished at 113.1 × 59.16814 mm and diameter at
61.72561 × 78.8 mm. Both kept 220 mL. The conflict test kept the track
at y = 476.40625 throughout, then reverted once. Twelve-move drags on a
waisted Bézier and a sampled taper preserved 193.37004 and 176.51868 mL
respectively. Each successful gesture had one final, one worker during
the drag and one Undo. No observed active-input mismatches or compensation
resets. [Regression tests](../src/LockedGestureWorkflow.test.jsx) compare
numeric entry, consecutive confirmations and rejected gestures.

## #005 · Proportions review deferred

Enabling Preserve Profile Proportions continues to restore the original
authored aspect. Review capturing the current adjusted aspect when the
switch is enabled alongside the wider dimension controls. This remains
a product proposal.

## Browser comparison

The before and after runs below are from 20 December 2026.

The [sustained interaction probe](../scripts/displayExecution/interaction.js)
ran the integrated App, dedicated worker, local Manifold and WebGL2 in
isolated Chrome 159 at 1440 × 1000, scale 1. The same probe ran first
against the archived checkpoint with `--baseline`, then against the
corrections. Each row below used 72 moves at one per animation frame.
The slower reversal used 24 inputs at one per four frames. The probe
matches transferred position or line arrays to the actual Three scene
after rendering. Hz counts distinct newly drawn samples while held.
Latency uses the next animation frame after the first draw of that sample.
It estimates visible feedback and excludes physical scanout. The p95 is
for represented inputs only. Each release column is a single gesture.
A dash means no new frame appeared during motion.

| Gesture and mode | Before Hz | After Hz | Before p95 ms | After p95 ms | Before release ms | After release ms |
|---|---:|---:|---:|---:|---:|---:|
| Centre · Wireframe | 6.7 | 59.2 | 34.0 | 34.5 | 116.8 | 17.5 |
| Locked height · Wireframe | 29.2 | 59.2 | 35.0 | 35.0 | 33.4 | 33.4 |
| Slow height reversal · Wireframe | 15.0 | 15.0 | 51.1 | 34.5 | 34.2 | 34.8 |
| Locked diameter · Wireframe | 29.2 | 59.2 | 34.9 | 34.9 | 33.4 | 33.3 |
| Waist thickness · Technical | 27.5 | 40.8 | 34.9 | 67.8 | 49.2 | 66.1 |
| Waist Volume · Technical | 0 | 20.0 | — | 100.3 | 150.6 | 67.5 |
| Waist locked height · Technical | 0 | 20.0 | — | 84.7 | 150.3 | 99.6 |
| Waist handle · Wireframe | 0 | 38.3 | — | 68.1 | 149.8 | 50.9 |
| Rim angle · Surface | 29.2 | 59.2 | 34.8 | 34.9 | 33.2 | 34.1 |

- Across 616 inputs including the 16-move rejected gesture, distinct
  held draws rose from 170 to 451. Inputs coalesced before preview
  dispatch fell from 340 to 138. Display replies never drawn fell from
  seven to one. Neither run drew revisions in reverse order. Replacements
  fell from two to zero. One worker served the corrected run.
- Compensation returning to the initial value between inputs fell from
  93 observations to zero. Active slider mismatches stayed at zero while
  held. Corrected gestures showed no camera displacement, unexpected
  lock shifts or control movement. The native test separately checked
  the active value through the release interval.
- All 16 settled base cases had identical before/after relative heights,
  overall heights and brim results. All drew 64 outer and 64 inner pole
  endpoints after correction. All ordinary gestures kept the selected
  mode and full 64 sectors. The waist thickness test previously used
  16 sectors during motion. Full detail increased that row's individual
  frame latency even as more samples reached the screen. Curved solves
  can still exceed a display frame. Dense objects may remain pending.
  These observations describe this machine and run only.

## Verification and review

Run `node scripts/displayExecution/run.js --interaction` for the sustained
comparison workload. For the earlier side only, copy the new runner and
interaction script into a separate archive of `73956b6` with its matching
dependencies and add `--baseline`. The normal
`node scripts/displayExecution/run.js` integrated workflow passed with one
worker, 63 physical replies, 65 display replies and zero reported errors.
It exercised in-memory documents, file round trips, drawing, history,
recovery, locked Apply, 2D overlays, camera views and distinct WebGL
framebuffers for all three modes. A separate `--timing --smoke` run on
Apple M4 Pro / ANGLE Metal recorded 121 orbit intervals at 16.7 ms p95
and 16.8 ms maximum without issuing geometry or display requests.

On 20 December, focused tests passed 17 suites / 176 tests. The full 15 s timeout CI run
passed 65 suites / 1,252 tests with one optional local reference skipped.
Explicit ESLint passed on the 18 changed or new JS/JSX paths. The production
build passed in an isolated workspace output directory. Existing notices
covered React test-utils act, Browserslist data, CRA's Babel plugin and five
unused arc variables in `src/utils/svgProfile.js`.

### Checkpoint verification

On 21 December 2026 the checkpoint included the inspector reorder and
[Technical colour controls](TECHNICAL_STIPPLING.md). Undo/Redo sit below
file controls, Dimensions precedes Capacity, fill controls precede the
readout and roughness sits in Appearance. Fill, Match stroke and Stipple
are session preferences. Opening a project resets them to white, off and
black respectively. The existing stroke still loads from the project.

All nine changed test suites passed (117 tests). The full 15 s timeout
run passed 65 suites and 1,254 tests with one optional local reference
skipped. ESLint passed on all 24 changed JS/JSX paths. The production
build passed in an isolated output directory. The existing test, tooling
and SVG warnings above remain. The integrated Chrome 159 check passed
with one worker, 63 physical replies, 65 display replies and no reported
errors, including the new colour checks on the live mesh.

The sustained check ran separately after the full suite. The same
measurement method as the 20 December comparison gave the following
results on the checkpoint build.

| Gesture and mode | Held Hz | Feedback p95 ms | Release ms |
|---|---:|---:|---:|
| Centre · Wireframe | 59.2 | 34.3 | 17.0 |
| Locked height · Wireframe | 59.2 | 34.6 | 33.2 |
| Slow height reversal · Wireframe | 15.0 | 33.7 | 33.5 |
| Locked diameter · Wireframe | 59.2 | 34.5 | 33.0 |
| Waist thickness · Technical | 45.8 | 67.6 | 66.7 |
| Waist Volume · Technical | 18.8 | 216.9 | 83.6 |
| Waist locked height · Technical | 22.5 | 84.0 | 83.5 |
| Waist handle · Wireframe | 44.2 | 67.2 | 50.2 |
| Rim angle · Surface | 59.2 | 35.4 | 33.8 |

One worker served 616 inputs, including the expected lock conflict.
There were 469 distinct draws during motion, 119 coalesced inputs and
two undrawn replies. All drawn gestures kept full detail at 64 sectors.
All 16 base cases showed 128 pole endpoints. No compensation resets,
active value mismatches, out-of-order draws or track movement occurred.
Curved Technical Volume feedback took 216.9 ms at p95 across 26 drawn
samples, up from 100.3 ms in the earlier run. This variation and the
time needed for curved locked solves remain relevant for owner testing.

### Owner review

**Owner visual acceptance remains outstanding.** On the local build, orbit beneath a base
in Wireframe while gently dragging its centre through the foot plane.
Try the same motion plus a curved handle in Technical. Check Apply in all
three modes, then drag each locked axis, pause, reverse, release and Undo.
With both locks enabled, check the conflict message and stable track.
Dense designs, owner hardware and real file destinations remain separate
acceptance checks. Use copies.
