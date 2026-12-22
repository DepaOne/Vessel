# Stage 2C.2b.3b.3 — Dimensional locks and Volume reliability

The owner accepted Stage 3b.3 after visual and interaction review on
22 December 2026. This checkpoint on `feature/ordered-profile-geometry`
follows [Stage 3b.2.1](STAGE_2C2B3B21_RIM_INTERACTION.md) at `7b12496`.

## Using the locks

The padlocks beside Overall height and Overall diameter capture the accepted
finished measurements in mm at full precision. Toggling a lock is undoable
and keeps the current geometry and display. The locked value stays readable.

| Active constraints | Behaviour |
|---|---|
| One dimension | Hold that finished extent. The other remains editable. |
| One dimension and Volume | Compensate through the free dimension when proportions permit. |
| Both dimensions | Correct the construction to keep both finished extents. A Volume requirement must already fit that result. |
| Preserve profile proportions | Resize using the current measured ratio, including rim and foot allowances. One held dimension also fixes the other. |
| Proportions and Volume without a held dimension | Search a single scale of the finished pair, checking the allowances at each trial. |

The existing worker remeasures candidates and verifies all active constraints.
Conflicts leave the accepted design and locks intact. A lock change invalidates
the previous rim scrub limit. A shallow inclined cut can reach a full crown on
the first drag when the held height permits it.

In the profile editor, draw freely. The edited shape establishes the ratio for
any proportional resize. The worker compensates the preview through construction
sizes while anchors and handles stay under the pointer. **Apply profile** and
**Confirm resized profile** verify and commit the proposal as one undoable edit.
Cancel discards it. Release locks before replacing a profile by import or reset.

Ware v3 stores only the active references in each design's optional
`dimensionLocks` object. Older files open unlocked. Adding a lock to a pre-v3
design uses the existing upgrade and Save As protection. Earlier strict v3
readers cannot read the added field. Volume lock retains its session lifetime.
Legacy profiles without verified physical extents retain their nominal controls.

## Investigating the 192-point report

The original points and edit sequence were unavailable. A synthetic curved
profile reproduces the reported 276.53571 × 193.69124 mm size, 10 mm wall,
Normal 4.90547 mm radius (98.1094%), 4039.04733 mL brim and 3635.1426 mL
working Volume at 90% fill. It also carries the old 1000 mL target.

Changing Fill to 89% or 91% previously failed because an early 0.75× or 1.5×
trial changed the wetted surface before a nearby solution had been bracketed.
The search now approaches that boundary from the supported side for up to
eight retries during expansion. It retains the evaluation budget, spill and
cavity checks inside the bracket, and final independent volume verification.
Both fill changes pass with the original radius and the percentage equivalent.
The tests check relative volume error within `1e-10`.

The fixture can reach 3650 mL. At 0.75× its working volume still exceeds
1000 mL and the wetted surface has already changed. Ware safely rejects the
1000 mL request on this fixture. The original vessel's feasibility remains
unknown. The numerical field returns to accepted working Volume after rejection.
The inspector shows measured brim, actual Volume at the selected fill and any
accepted lock. It no longer presents an old sizing request as a current goal.

## Verification

- 364 focused tests passed in 23 suites. The full run passed 1,411 tests in
  75 suites with one optional local read-only reference skipped. Both used
  `CI=true npm test -- --watchAll=false --runInBand --testTimeout=15000`.
- ESLint passed on all 26 changed JS/JSX files. The production build,
  whitespace and local documentation link checks passed. Existing warnings
  cover React test `act`, the CRA Babel preset, stale Browserslist data and
  five unused SVG arc variables at `src/utils/svgProfile.js:134`.
- Chrome 159 ran `node scripts/displayExecution/run.js` with 51 workflow
  steps, one worker and no errors. Checks covered generated and ordered
  cylinders, a tapered beaker, recessed foot, returning lip, rounded rims,
  conflicting targets, recovery, Save, Save As and reopen.
- On a curved café cup, with proportions off, changing the shoulder widened
  the cup from 77.43519 to 78.58034 mm while holding 72.59549 mm height and
  220 mL at 90% fill (244.444… mL brim). Chrome checked live compensation,
  Cancel, the applied handle coordinates, Undo and Redo. Pointer checks also
  covered the padlocks at 1440 and 390 px viewport widths.

The same Chrome interaction probe (`--interaction`) ran against an isolated
copy of `7b12496` and the final local code. Rates are full-quality draws per
second during a gesture, with 72 inputs per run. Timing varies between runs.

| Gesture | 3b.2.1 | 3b.3 |
|---|---:|---:|
| Cylinder Height / Diameter edits with Volume held | 59.14 / 59.16 | 59.15 / 59.16 |
| Rim Roundness in Solid / Technical / Wireframe | 59.12 / 59.13 / 59.15 | 59.15 / 59.15 / 59.17 |
| Curved Technical Volume / Height with Volume held | 19.15 / 19.99 | 20.83 / 21.66 |
| Curved Technical thickness with Height + Volume / Diameter + Volume | — | 20.83 / 21.66 |
| 4,999-point stress bowl | 1.67 | 1.67 |

Both new 220 mL cases kept full 64-sector Technical rendering and the
locked values. The worker combined pending inputs, drawing 25 and 26
updates with 95th-percentile latencies of 83.9 and 83.7 ms. Release and
single-gesture Undo passed. Ordinary gestures showed no stale frames, jumps
or worker replacements. The stress bowl remains slow and replaced a busy
worker once on release in both versions.
