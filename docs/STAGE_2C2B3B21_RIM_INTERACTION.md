# Ware · Stage 3b.2.1 · Percentage rim roundness

22 December 2026 · The owner accepted Stage 3b.2.1 after visual and
interaction review, including percentage roundness, thickness changes and
termination angle. This checkpoint follows [Stage 3b.2](STAGE_2C2B3B2_RIM_ROUNDNESS.md)
at `2365384` on `feature/ordered-profile-geometry`.

## What changed

Chrome reproduced two problems. The [inspector](../src/App.js) previously
offered termination only for complete ordered exteriors. The untouched
[generated cup](../src/domain/defaultRim.js) now offers Normal, Horizontal
and Custom immediately and retains its generated profile. On its upright
wall, Normal and Horizontal coincide.

The old inclined cut held the virtual sharp corner fixed. Increasing the
angle pushed the tangent points down the wall even after the flat had
disappeared. On a straight Ø64 × 60 mm wall, 6 mm thick with a 3 mm radius,
Chrome measured the following heights in mm.

| Custom angle | Previous cut | New 100% rim |
|---:|---:|---:|
| 0° | 60 | 60 |
| +20° | 58.71556 | 60 |
| +40° | 56.56648 | 60 |
| +60° | 51.80385 | 60 |

The design now stores `dimensions.rimRoundness` from 0 to 100. The physical
radius is derived each time the wall changes. A straight Normal wall at
100% gives 5 mm on a 10 mm wall and 3 mm on a 6 mm wall. At 50% the latter
gives 1.5 mm. A thickness edit that cannot realise the percentage fails
without changing the accepted design.

## Termination and physical geometry

- **0%** retains the sharp termination. For a partial fillet the [ordered
  construction](../src/domain/growth/roundRim.js) seats the outer circle
  against the terminal normal, then inclines the remaining flat at the
  selected angle to find the inner tangent. On a vertical wall of thickness
  `t`, the outer centre lies `r` below the end and the inner centre lies
  `r + (t − 2r) tan(angle)` below it. Negative cuts can raise the inner crest.
  Physical height and spill follow that shape.
- **100%** requires the two tangent circles to share a centre. With no flat
  face left, the stored angle has no effect on the crown. Reducing the
  percentage reveals the selected angle again. The straight ordered case
  above held 60 mm and 103.50394 mL working volume through ±60°.
- Curved and returning walls use the local offset contacts to find full
  closure. A short support, floor or collision can limit the reachable
  percentage. The construction checks finite spans, clearance, the finished
  boundary and full closure separately. It keeps the original exterior,
  anchors, handles and source identities. Temporary supports stay outside
  the saved design.
- Section, Solid, Technical and Wireframe use the resulting material.
  Measurements report the full and applied radii separately from the
  construction inputs. Sizing, capacity and Volume compensation check the
  new shape, including changes of angle through zero.

## Editing and files

[Rim Roundness](../src/components/numberScrubbing.js) travels 0.5 percentage
points per CSS pixel or 0.05 with Option/Alt. Shift keeps the ordinary drag
rate. Full travel takes 200 px on any unrestricted wall. Direct entry keeps
numerical precision. Invalid typed values are refused. Other rates are
unchanged.

The [field](../src/components/WareNumberField.jsx) discards overtravel.
When a projected edit hits the floor or a compensated wall becomes too
short, [scrubbing](../src/execution/rimScrub.js) narrows the rejected interval
with verified edits from the gesture start. This uses the five-decimal
pointer grid and respects higher-precision accepted values. Probes stay out
of the display and history. Release accepts one change, Escape cancels and
the first pixel back moves off the stop, even before a worker reply.

[Ware v3](../src/utils/wareDocument.js) stores the percentage alone for
percentage designs. Versions 1 and 2 remain readable. On first measurement
the [edit host](../src/execution/editHost.js) converts a compatible active
absolute radius without recording an Undo step. Old zeroes can stay in their
original format until edited. Inactive designs retain their own records.
Saving an upgrade requires a separate destination.

Old inclined cuts retain their original position and millimetres when
conversion would move the rim. The inspector explains the transition on a
rim or thickness edit. Undo restores the old cut. Where no equivalent
percentage exists, such as an oversized historical elliptical rim, the
field asks for an explicit replacement. Untagged historical walls keep
their existing nominal sizing path.

### Legacy floor clearance

A read-only checkpoint check found one exception on a synthetic legacy
generated cup of diameter 64 mm, height 10 mm and thickness 8 mm. Saved
radii of 1.5 and 1.9 mm reopened at 37.5% and 47.5% with verified material.
For a saved 3 mm radius the old generator drew a 1.9 mm rim and already
reported `clamped-default-rim`. Conversion uses the stored 3 mm, yielding
75%. This exceeds the available wall and the edit host reports
`exterior-unavailable`. The original file remains intact. This case is
open and the checkpoint retains the reviewed behaviour.

## Browser evidence

Thirteen native Chrome pointer cases covered startup, edited straight and
curved walls, flare, taper, all modes, both directions, modifiers, immediate
release, Escape, Undo, Redo, typed refusal and locked Volume. One pixel back
from 100% gave 99.5%, then one fine pixel gave 99.45%. Separate Custom sweeps
made 96 changes across two Bézier profiles, a flare and a taper. At each of
0%, 50% and 100% they ran from zero through +30°, +60°, +30°, 0°, −30°,
−60°, −30° and back to zero. All returned to their original sections.
At 100% height, section and volume stayed constant throughout each sweep.

| Ø64 × 10 mm wall | Limiting condition | Ordered | Generated |
|---|---|---:|---:|
| 8 mm, Normal | Upper stop | 49.99999% | 47.5% |
| 8 mm, Normal | Upper stop with Volume locked | 48.86233% | 46.46963% |
| 6 mm, Custom +60° | Lower stop as the flat lengthens | 86.47242% | 87.82518% |

The generator retains its 0.1 mm floor clearance. With Volume locked,
reversing one pixel before the first preview and releasing retained
48.36233% and 45.96963% respectively. Both displayed 3.2572 mL.
The two steep cuts also held their lower stop and reversed immediately.

The owner review images use Chrome Section paths at a common scale with
a 1 mm grid. They compare Custom angles at three percentages, the previous
and current full rim, thickness changes and all modes on a curved wall.
The four comparisons and three Studio screenshots are outside the repository.

## Final validation

- Chrome 159 passed all 43 [Studio steps](../scripts/displayExecution/browser.js),
  including Save As/Open, profile identity and reset, with one worker,
  289 physical replies, 243 display replies and no reported errors.
- The [sustained run](../scripts/displayExecution/interaction.js) drew
  71 distinct sections from 72 percentage inputs in each of Solid, Technical
  and Wireframe. All three ran at 29.58 Hz at full quality with 64 sectors.
  No jumps, obsolete frames, replacements or errors occurred during the rim
  scrubs. The separate 4,999-point bowl stress case remains slow at 1.25 Hz.
- The checkpoint rerun passed 312 focused tests in 19 suites in 28.73 s.
  The full run passed 1,394 tests across 72 suites in 122.355 s.
  Both skipped the opt-in local reference.
  Coverage includes the [locked proportions regression](../src/execution/currentProportions.test.js)
  for a tapered wall thinned from 3 mm to 1 mm at fixed percentage.
- ESLint passed on all 45 changed JS/JSX files. The production build passed
  in a temporary directory. Existing warnings remain for React test-utils
  act, Browserslist data, the CRA Babel plugin and five unused SVG arc
  variables in `src/utils/svgProfile.js`. No dependencies changed.
- Working-tree and staged diff checks passed. All 47 local links in the
  three changed documents resolved. The checkpoint excludes generated
  outputs, unrelated working-tree changes and the independent Geometry Lab.
