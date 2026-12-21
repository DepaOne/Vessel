# Ware · Stage 2C.2b.3b.2 · Numerical controls and current proportions

21 December 2026 · Accepted checkpoint on `feature/ordered-profile-geometry` from
[Stage 3b.1](STAGE_2C2B3B1_INTERACTIVE_CORRECTIONS.md) at `9cb677c`.
The [interactive corrections and rim report](STAGE_2C2B3B2_RIM_ROUNDNESS.md)
records the current geometry contract and latest validation.

## Inspector

[WareNumberField](../src/components/WareNumberField.jsx) uses
[Base UI Number Field](https://base-ui.com/react/components/number-field)
1.10.0 Root and Input for keyboard stepping, modifiers and bounds.
The published ScrubArea starts on press and attempts pointer lock. Ware
uses pointer capture on the field with a 3 CSS pixel horizontal threshold.
A click selects the value. Once focused, dragging selects text. Enter or
edited blur confirms once. Escape cancels. Scrolling never changes a value.
[Field styles](../src/components/WareNumberField.css) are local to the component.
Appearance and viewport sliders are unchanged.

| Parameter | Direct range | Up/Down | Normal or Shift per px | Option/Alt per px | Label double-click |
|---|---|---:|---:|---:|---:|
| Overall height and diameter | 10–1,000 mm | 1 | 1 | 0.1 | — |
| Wall thickness | 0.1–10 mm | 0.1 | 0.1 | 0.01 | 1 mm |
| Rim roundness | 0–10 mm | 0.1 | 0.1 | 0.01 | 0 mm |
| Custom termination | −70–70° | 1 | 1 | 0.1 | 0° |
| Working Volume | 1–10,000 mL | 1 | 10 | 1 | — |
| Fill | 1–100% | 1 | 2 | 0.2 | 90% |

[Scrub rates](../src/components/numberScrubbing.js) are independent of
keyboard steps. Option/Alt changes only new movement. Shift leaves the
pointer rate unchanged. Direct decimals keep their entered precision.
Height, diameter and Volume display up to five decimal places. Historical
Volume still denotes the saved target. A focus cycle never writes the
display value back. Ordered rim roundness remains editable at zero and
with every termination. Local geometry limits the accepted radius.

The [edit host](../src/execution/editHost.js) keeps a frozen design per
gesture, one replaceable preview and a protected final. Pointer and held
arrow edits keep the active request through verification. An accepted change
takes one Undo. Escape, lost capture, pointer cancellation and returning to
the starting value discard previews and restore the accepted display.
Cancelling a queued gesture preserves its predecessor's request and verified
compensation. A queued release uses the preceding final as its base.

## #005 · Current proportions

The existing construction pair supplies the exact aspect. Toggling changes
only the saved preference. Subsequent [physical solves](../src/domain/dimensionSolve.js)
scale both construction inputs together, verify the requested finished
measurements and keep wall thickness fixed. Releasing and recapturing use
the latest pair. Volume lock keeps its verified target. An incompatible
axis request leaves the design intact and reports the conflict.

Historical custom walls keep their nominal axes and integral. With
proportions enabled, [legacy capacity sizing](../src/domain/capacitySolve.js)
verifies the continuous scale because independent hundredth-millimetre
rounding changed the ratio. Unlocked legacy sizing and the default generator
retain their previous rules.
No new file fields, migration, authored geometry edits or renderer quality changes.

## Verification before the owner’s interactive corrections

- [Workflow tests](../src/DocumentSessionWorkflow.test.jsx) cover a 100 × 80
  drawing adjusted to 90 × 84, capture, 99 × 92.4, release, recapture and
  curved-profile persistence. [Solver checks](../src/execution/currentProportions.test.js)
  include 40 alternating edits on a return with fixed wall allowances.
- The [integrated Chrome run](../scripts/displayExecution/browser.js)
  used one worker, 105 physical and 107 display replies with zero reported
  errors. Each of the seven controls produced identical saved designs from
  typing and scrubbing. Verified Escape during a live preview, single Undo,
  Enter followed by blur, all modes, Technical colours, profile editing,
  repairs and in-memory Save As/Open. With 200 mL locked at 91 × 62.70319 mm,
  the 130 mm request was refused. A separate recapture survived reopen.
- Native Chrome input on the development server verified selection, browser
  text undo, exact 123.45678 mm entry on blur, held arrows, Shift/Alt changes
  outside the field, Escape, a 34-move locked reversal, Undo, thickness reset
  and wheel scrolling. Inspected idle, focused and active field screenshots.
- The orbit smoke check recorded 121 intervals at 16.7 ms p95 and 16.8 ms
  maximum. After 20 [lifetime cycles](../scripts/displayExecution/lifetime.js)
  and forced collection, no tracked workers, WebGL contexts, materials,
  geometries or transfer buffers remained live.
- Focused Jest passed 13 suites / 183 tests. Full CI passed 67 suites /
  1,285 tests. Both skipped the optional local reference. The separate
  [worker comparison](../scripts/workerExecution/parity.js) matched 659
  trials including 588 verified pairs and 10 expected refusals. Simulated
  transport failure recovered on one retry.
- ESLint passed all 29 changed JS/JSX files. Diff and link checks passed.
  The production build passed
  in a temporary output directory. Node 22.16.0, npm 10.9.2 and React 18.3.1
  accepted the pinned Base UI dependency without peer overrides.
- Existing warnings cover React test-utils act, Browserslist data, CRA's
  undeclared Babel plugin, deprecated dev-server middleware hooks and
  five unused arc variables in `src/utils/svgProfile.js`. Some short Jest
  runs printed a delayed exit notice. The full run exited normally.

## Initial interaction comparison before the corrections

The [sustained probe](../scripts/displayExecution/interaction.js) ran in
Chrome 159, Apple M4 Pro / ANGLE Metal, 1440 × 1000 at scale 1. The before
run used an isolated archive of `9cb677c` with its own range probe. The
review build used pointer moves with the same target sequence and cadence.
Hz counts distinct held draws. Feedback p95 measures represented inputs to
the animation frame following draw submission. Release times are single
observations. Each pair gives 3b.1 → 3b.2.

| Gesture | Held Hz | Feedback p95 ms | Release ms |
|---|---:|---:|---:|
| Base centre | 59.2 → 59.2 | 34.8 → 34.6 | 17.5 → 17.0 |
| Locked height | 59.1 → 59.2 | 34.9 → 34.6 | 33.9 → 33.2 |
| Slow reversal | 15.0 → 15.0 | 34.4 → 34.5 | 33.4 → 32.8 |
| Locked diameter | 59.1 → 59.1 | 34.7 → 34.8 | 32.3 → 32.7 |
| Waist thickness · Technical | 48.3 → 45.8 | 67.6 → 67.5 | 50.0 → 65.9 |
| Waist Volume · Technical | 23.3 → 22.5 | 84.7 → 83.9 | 66.9 → 83.3 |
| Waist locked height · Technical | 24.2 → 23.3 | 84.4 → 84.4 | 66.9 → 84.1 |
| Waist handle | 45.9 → 45.8 | 67.4 → 67.2 | 50.2 → 49.9 |
| Rim angle · Surface | 59.1 → 59.1 | 34.4 → 34.4 | 33.2 → 33.1 |

Each run used one worker for 616 inputs including a refused gesture.
Held draws were 478 → 473. Curved Technical releases took roughly one
extra frame in this sample. All ordinary draws kept 64 sectors. Neither
run showed reversed revisions, active input mismatches, compensation
resets, camera travel or control movement. All 16 base cases showed
128 pole endpoints. Apply retained each of the three modes.

The separate 4,999-point Technical bowl still feels slow. Of 72 Volume
moves at two-frame intervals, four were drawn while held (1.67 Hz,
567.3 ms p95). Full quality for this ring count is 15 sectors. Release
replaced the occupied worker once and took 733.8 ms. The final 231.2 mL
target verified and one Undo restored the original. No reduced-detail
path was used.

## Owner review

The owner accepted Stage 3b.2 after visual and interaction review, including
the subsequent scrubbing and physical rim corrections. Minor interaction
refinements are recorded separately for later consideration.

Run `node scripts/displayExecution/run.js` and repeat with `--interaction`
to reproduce the browser checks. These used synthetic documents and
in-memory file destinations. Use copies for real file checks at
[the local Studio](http://127.0.0.1:3073).
