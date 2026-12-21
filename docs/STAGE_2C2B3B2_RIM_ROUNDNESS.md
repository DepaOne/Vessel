# Ware · Stage 3b.2 · Interactive corrections and rim roundness

21 December 2026 · Accepted checkpoint on `feature/ordered-profile-geometry`
from `9cb677c`. This supplements the [numerical controls report](STAGE_2C2B3B2_NUMERICAL_CONTROLS.md).

## Reproduction and change

Opening synthetic ordered cylinders in Chrome reproduced two independent
failures. Studio hid the control at zero. A saved 0.75 mm request returned
`rounded-complete-exterior-rim-not-supported` before Manifold ran. Normal,
Horizontal and Custom +30° all showed an open exterior without capacity.

- The ordered control stays mounted. [Pointer rates](../src/components/numberScrubbing.js)
  use the former Shift speed for normal and Shift drags. Option/Alt uses the
  former normal speed. Each displacement uses its current modifier. Keyboard
  steps, decimal entry, the 3 px threshold and the edit transaction are unchanged.
- [Construction](../src/domain/growth/materialGrowth.js) finishes the requested
  termination and validates the sharp Manifold section, including exterior
  coverage, source tracing, topology and clearance. Zero returns that same
  section. Its temporary mask and horizontal probe never supply rim geometry.
- [Roundness](../src/domain/growth/roundRim.js) intersects equal inward offsets
  of the cap and adjacent wall supports. The walk stays on the terminal run,
  including collinear splits and sampled curves. Where adjacent concave samples
  leave a gap, a short tangent continues into the cut inside the preceding
  facet. Both rolling discs must clear the original boundary. The two cap
  contacts must be in order and on the face. Coincident contacts share one
  vertex. The completed ring must be simple, smaller, positive and clear of
  the axis except at its existing attachment.
- Only the local derived material changes. The authored profile, anchor and
  segment IDs, handles, construction sizes and original terminal witness stay
  intact. The finished contour carries both arcs and any remaining flat as
  one connected rim. It supplies Section, Solid, Wireframe and Technical,
  physical extrema, cavity, spill and capacity. Every swept axis extremum is
  explicit. The maximum chord deviation is 0.00005 mm. Calculations keep
  binary64 coordinates and integrate the represented polygon.
- [Spill classification](../src/utils/orderedCavityClassification.js) distinguishes
  a cap tangent immediately beside its own crest from a competing crest.
  The opening still requires a single unobstructed run. A returning lip can
  spill on its shoulder. An obstructed central crown still withholds capacity.
- [Sizing](../src/domain/sizingPaths.js) remeasures the requested physical
  axis at every rounded Volume-compensation trial. Sharp-cylinder and constant
  allowance shortcuts remain restricted to their original cases. The wet
  branch is identified by underlying source features so subdivisions cannot
  break a lock. A real branch change can still reject a locked solve.
  [Verification](../src/domain/growth/growthSizingVerification.js) checks
  the applied radius, physical bounds and independently integrated signed
  volume. Worker construction and solver policies are 3, classifier 2.
  No new file fields or dependencies were required for these corrections.

## Limits and recovery

The field accepts 0–10 mm subject to the actual face, wall run, clearance
and topology. A rejected edit leaves the previous design, interior and
history intact. A saved infeasible radius has no previous accepted geometry.
Where the sharp cap is valid, Studio explicitly labels that preview, retains
the saved value and withholds physical sizing and capacity until repair.
A failed sharp construction retains its existing exterior diagnostics.
No automatic radius clamp, termination change or profile rewrite occurs.

## Physical and visual checks

The [contact tests](../src/domain/growth/roundRim.test.js) check both
tangencies, exact arc extrema, positive connected edges, source evidence,
signed cavity volume and all four display paths. For a 3 mm parallel wall,
the flat length is 3 − 2r. At 1.5 mm the centres and cap contacts coincide.
The analytical cylinder comparison allows 0.00003 mL for arc subdivision.

| Normal radius (mm) | Flat (mm) | Opening at spill (mm diameter) | Working volume at 90% (mL) |
|---:|---:|---:|---:|
| 0 | 3 | 58 | 135.53867 |
| 0.25 | 2.5 | 58.5 | 135.54088 |
| 0.75 | 1.5 | 59.5 | 135.55859 |
| 1.5 | 0 | 61 | 135.61879 |

All four measured 60 × 64 mm and spilled at 60 mm. On the outward flare,
Custom −30° with a 0.75 mm radius measured 61.47658 × 79.8987 mm from
60 × 80 mm construction inputs. On the cylinder, locking 135.53867 mL and
applying 0.75 mm gave 59.99730 × 63.99711 mm. Tests also cover inward
taper, returning lips, 0.1 and 10 mm walls, ±70° and ±0.001°, sub-limit
collisions, excessive radius, thinning, and the exact collinear split.

The [Chrome Studio workflow](../scripts/displayExecution/browser.js)
checked all seven inputs, synthetic Save As/Open, profile identity, rejected
edits, repair of a saved impossible radius, compensation, Undo and Redo.
One worker returned 126 physical and 126 display replies with zero reported
errors. The local review captures magnify the actual Studio section SVG.
The comparison sheets use those same paths. Visual inspection confirmed the
flat narrows continuously and both corners meet at the maximum. The four
flare sections show Normal, Horizontal, Custom +30° and Custom −30° at a
fixed radius. The owner accepted the visual and interaction results.
Minor interaction refinements remain recorded separately.

## Final validation

- Focused Jest passed 177 tests in 9 suites. Full CI passed 1,325 tests
  in 68 suites. The optional local read-only reference was skipped.
- Explicit ESLint passed all 46 changed JS/JSX paths. Production build
  passed in a temporary directory. Diff, new-file whitespace and local
  documentation links passed. No change to dependencies in this correction.
- Existing warnings remain for React test-utils act, Browserslist data,
  CRA's undeclared Babel plugin, deprecated dev-server hooks and the five
  unused arc variables in `src/utils/svgProfile.js`.
- The [worker comparison](../scripts/workerExecution/parity.js) matched
  659 trials, including 588 verified pairs in the size sweep and eight
  expected refusals overall. A simulated failure recovered on one retry.
- Native pointer events in Chrome 159 on the local Studio produced 56
  distinct full-quality closed sections from 0.40 to 1.50 mm at 60 Hz.
  +5 px, Shift +2 px and Option +5 px gave 0.50, 0.70 and 0.75 mm.
  Reversal, Escape, one Undo, Redo and a refused 2 mm entry passed. With
  Volume locked, 44 moves to 0.9 mm held 135.53867 mL on the cylinder and
  186.36375 mL on the Custom −30° flare. The last replay displayed 41 and
  44 distinct compensating heights respectively.

### Sustained interaction

Two [Chrome runs](../scripts/displayExecution/interaction.js) on the M4 Pro
used the same 1440 × 1000 viewport. The first overlapped the end of Jest.
The repeat ran with Jest finished. Each mode drew 71 different held sections
from 72 radius moves at full quality with 64 sectors. Both runs had one
verified final edit, no reversed revisions, incorrect inputs, compensation
resets, camera or control travel, worker replacements or errors on these
gestures. Each gesture undid in one step.

| Rim scrub | First Hz | Repeat Hz | Feedback p95 range (ms) | Release range (ms) |
|---|---:|---:|---:|---:|
| Solid | 59.16 | 59.17 | 34.7–34.8 | 32.7–32.9 |
| Wireframe | 59.16 | 59.15 | 34.2–34.8 | 32.1–33.4 |
| Technical | 59.13 | 49.57 | 34.6–34.9 | 33.1–33.7 |

The original 616-input sequence produced 462 and 461 held draws, compared
with 478 in the archived 3b.1 run. All 16 base checks passed. Locked
height and diameter stayed near 59 Hz. The curved Technical Volume case
managed 20.82 Hz versus 23.3 Hz at 3b.1. Its p95 remained near 85 ms.
The separate 4,999-point Technical bowl remains slow at 1.67 Hz with a
784–800 ms release and one worker replacement. It retained the existing
full-quality 15-sector budget. No reduced-detail interaction path was added.
