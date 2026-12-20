# Ware · Stage 2C.2b.3a.7 · Physical sizing and parameter constraints

**20 December 2026 · Isolated domain implementation · Awaiting review**

[Methods](#1-sizing-contract) · [Editing](#2-parameter-behaviour) ·
[Verification](#3-verification-and-failure) · [Accuracy](#4-numerical-results) ·
[Sweep](#5-replaying-all-588-requests) · [Costs](#6-performance) ·
[Handover](#7-verification-and-next-stage)

**543 of 588 physical size requests passed after reopening.** All 542
previous successes remain supported. The extra case needed one more
correction trial. No construction failure was reclassified. For mixed
axis and Volume requests, 11 of 16 representative cases have verified
direct or scalar solutions. The five remaining combinations are refused.

This implements [step 2 of the physical dimensions plan](STAGE_2C2B3A5_PHYSICAL_DIMENSIONS_PLAN.md#9-implementation-and-review)
against [3a.6 measurements](STAGE_2C2B3A6_PHYSICAL_MEASUREMENTS.md).
The starting checkpoint is `0339daeb6a42841da49f44441e3181e9cc8b1eff`
on `feature/ordered-profile-geometry`. The 15 reviewed 3a.6 files were
committed and pushed. A fresh GitHub branch query, HEAD and upstream matched.
This new work stays uncommitted. Production still uses 1C and its existing
parameter rules.

## 1. Sizing contract

[solvePhysicalSize](../src/domain/dimensionSolve.js) takes a validated
design, a request and optional `geometryOptions` and `maxEvaluations`.
Inputs use mm, mL and percentage points. Lowercase h,d denote saved
construction inputs. Uppercase H,D measure all supported material, including
the standing plane, interior and closure. B is geometric brim at spill,
p is Fill and W = B × (p / 100). Only the verified capacity group supplies
B and W.

```js
const sized = solvePhysicalSize(design, { height: 100, diameter: 80 })
const mixed = solvePhysicalSize(design, { height: 100, workingMl: 225 })
const brim = solvePhysicalSize(design, { brimMl: 250 })
```

The solver returns a frozen prospective design on success. It changes
only h,d plus any explicitly requested construction edit. A request can
specify `preserveProfileProportions` for that solve or inherit the custom
design's preference. The parameter adapter owns preference and stored
target updates. Requesting an axis alongside a construction patch or
asking for a simultaneous construction edit and explicit relock is outside
the single-intention interface.

### Supported paths

| Active constraints | Construction proposal and verification |
|---|---|
| H and D, including one held axis | For a flat cylinder use h = H, d = D. Down wall uses h = H − t, lower return h = H − 2t. Both returns take d = D − 2t. Recognize these sections from their actual ordered edges. |
| Other H,D pairs | Start at the requested pair. Update both inputs by the signed shortfalls in the measured extents. Re-evaluate the complete material each time. Stop at 24 trials, non-decreasing maximum error in units of the internal tolerances, lost support or exhausted budget. |
| One axis and profile proportions P | Solve one positive scale on the authored d/h ratio. Use the requested measured axis as the scalar ordinate. The other physical dimension follows. |
| W or B alone | Use one scale on the current construction ratio or the authored ratio with P. A hard W implies a hard B at the selected Fill. Check both independently. |
| One axis and W or B, P off | Use the cylinder inverse, flare slope reduction, fixed return allowances or a verified exterior-controlled fixed axis. Recheck that axis at every reduced scalar trial. |
| Both axes with P or Volume, or one axis with both locks | Solve the constrained size and test every additional demand. Return a conflict if they disagree. A compatible unchanged request also gets a fresh check. |

[Reduced paths](../src/domain/reducedSizing.js) use the positive bore and
depth of a flat, upright, zero-rim cylinder. Fixed H gives
`D = 2(t + √(1000B / (π(H − t))))`. Fixed D gives
`H = t + 1000B / (π(D/2 − t)²)`. For the outward flare, let r be the
current radial run and k the proposed run divided by the proposed height.
At fixed H use `h′ = H − t k / hypot(1,k)` and `d′ = h′ k d / r`.
This leaves a single unknown k. The first trial uses r/H.

The [path selector](../src/domain/sizingPaths.js) offers no general
two-variable Volume iteration. An unsupported branch, a nonpositive
inverse or a lost fixed-axis condition cannot authorize a different
constraint set. Size-only correction can change extremal witnesses.
It never changes source samples, handle positions, wall or closure to
reach a requested extent.

## 2. Parameter behaviour

The [unified editing module](../src/domain/unifiedParameterEditing.js)
exports `editPhysicalDesign` alongside the historical `editUnifiedDesign`.
The [physical adapter](../src/domain/physicalParameterEditing.js) accepts
the existing `set-parameter` intention with the matching design ID. Pass
`options.lockedWorkingMl` separately. Use null or omit it for unlocked.
The optional `lockVolume` toggle is a domain operation. No control, new
file field or implicit lock was added.

| Intention | Volume unlocked | Volume locked |
|---|---|---|
| Height | Hold measured D with P off. Follow authored proportions with P on. | Hold W and compensate D where supported. With P also active require agreement. |
| Diameter | Hold measured H with P off. Follow authored proportions with P on. | Hold W and compensate H where supported. With P also active require agreement. |
| Target usable Volume | Set requested W at current Fill. Scale at current h:d or authored ratio with P. | Replace the lock with the explicit request only on success. |
| Fill percentage | Preserve h,d,t,rim and source exactly. Recalculate achieved W if B exists. | Set Fill and solve the implied B at fixed W. |
| Wall thickness | Change t only. Report the resulting dimensions and availability. | Keep the new t exact and solve scale for W. |
| Rim radius | Change the input only. Preserve an explicitly unsupported ordered rim as exterior-only. | Require the requested treatment and verified W. A nonzero ordered rim cannot satisfy this. |
| Preserve Profile Proportions | Release changes preference only. Enabling restores the custom source ratio at current measured H. | Release retains W. Enabling restores source ratio at fixed W with both physical dimensions free. |

P uses twice the original source radius divided by its height. It is
independent of V. An existing aspect mismatch survives open, lock capture
and an unlocked Fill edit. The generated default has no custom aspect.
Capturing V reads the **positive unrounded achieved W** once. Repeating
the toggle preserves the anchor. Unlock leaves geometry alone. For an
explicit W change the new anchor is the requested value after verification,
so later edits cannot accumulate round-off by adopting successive outcomes.

The successful result exposes `requestedWorkingMl` from `dimensions.volume`,
`achievedWorkingMl`, `lockedWorkingMl` and `brimMl` separately. Only an
explicit Volume edit replaces the stored request. An unavailable W remains
null. A rejected edit keeps the previous anchor and returns no design.
No calculated outcome, proposal or lock is written into the document.

**Fill example.** The ordered cylinder reached 250 mL brim and 225 mL
working at 90% within tolerance. Selecting 80% unlocked left the constructed
geometry unchanged and yielded 200 mL. Locked compensation reached 281.25 mL
brim and 225 mL working. The historical adapter still tests the previous
stored-target semantics. No liquid line is inferred from the percentage.

**Manual drawing.** Leave the edited draft alone during manipulation.
`previewProfileResize(draft, options)` solves on the edited source, using
its own aspect when P is active and its own starting basin. It returns
measurements, proposed h,d and an immutable copy of the draft and options.
There is no installable preview design. Explicit
`applyProfileResize(draft, preview, options)` checks that basis, repeats
the bounded solve as a new request and requires the same full-precision
inputs. A changed handle, option, anchor or proposal fails. Preview and Apply
each have their own budget. A future transaction host still needs session,
revision and cancellation checks even when two documents have equal content.

## 3. Verification and failure

1. Copy and freeze the source, request and options. Reuse the existing
   [Ware identity, source and parameter checks](../src/utils/wareDocument.js).
   The source, including editor IDs, adjacency and controls, stays identical
   within the immutable prospective design. The caller supplies a validated
   design. Whole-document validation and inactive designs stay outside the
   inner loop.
2. Count the full starting derivation, compact measurements and fresh final
   construction against one budget of at most **128 physical evaluations**.
   Reserve the final pass inside that limit. Direct construction edits and
   lock checks only need the full unchanged or proposed record. A search
   that cannot afford another trial can stop below its cap.
3. Reuse [3a.2 scalar safeguards](../src/domain/capacitySearch.js) for
   dimensions and brim. Use positive finite trials, directed midpoint and
   expansion probes, sampled ordering checks, bounded interpolation and
   periodic bisection. The scalar iteration limit remains 120. Only a
   known unsupported material boundary outside a bracket can be approached
   from the supported side. Stop for a missing interior measurement,
   contradictory ordering, ambiguity, incomplete work, loss of a required
   feature or lack of progress. The earlier capacity API retains its own
   rounding checks.
4. Within one unchanged source, 1d walks one contiguous chain of wet edges
   in reverse to a single crest run. [Full and compact measurements](../src/domain/physicalMeasurements.js)
   retain the first index, length and last index of each run as `spill.branch`.
   Every hard capacity trial and final pass must match the starting branch.
   The key has no meaning across different sources. This detects a sampled
   switch. Finite probes cannot rule out an unseen narrow gap.
5. Reconstruct the exact prospective record, revalidate dimensions and
   derive it in full. [Verify](../src/domain/sizingVerification.js) all
   requested and held quantities independently, source identity, t, rim,
   Fill and protected inputs. A forced discrepancy in the fresh thickness
   measurement rejects even a direct analytical hit.

For each physical axis X the final absolute error must be at most
`min(1e−6 mm, 1e−7 × X*)`. Internal correction aims for
`min(1e−9 mm, final tolerance / 10)`. Check d − kh against the d tolerance
and d/h against k to relative 1e−7 for an active ratio. W and B each require
relative error at most 1e−10. The scalar brim search aims for half that.
Retain finite binary64 throughout. These are numerical acceptance tests
for the constructed samples. They give no manufacturing guarantee.

A failure reports stage, reason, attempted solver request, constraints,
diagnostics, evaluation count and measurable residuals. Each residual
carries target, actual, signed, absolute and relative error, tolerance and
pass state. If the last trial lost support the previous supported errors
can be inspected separately. Both `design` and `measurements` are null
on rejection.

**Availability.** An unconstrained Volume permits dimension edits on
supported material with unavailable capacity. A hard Volume requires
verified spill and positive capacity on the right branch. Ordered
exterior-only geometry permits explicit unlocked construction repairs,
including restoring t or disabling a rounded rim. It cannot satisfy a
physical size request. A verified generated default can supply dimensions.
An effective default clamp fails. The default's historical integration
and untagged custom estimates cannot supply a verified W. Untagged sources
are excluded from physical resizing, so dual-source agreement and stored
migration information stay intact.

## 4. Numerical results

The [numerical suite](../src/domain/dimensionSolve.test.js) reconstructs
from each returned h,d and the original source, checks actual material
vertices and integrates the classified cavity independently. Values below
are abbreviated for reading. All four use a 3 mm wall and zero rim.

| Physical request H × D (mm) | Returned h × d (mm) | Signed H error (mm) | Signed D error (mm) | Evaluations |
|---|---|---:|---:|---:|
| Flare 100 × 80 | 99.76019292024216 × 80 | +7.77e−12 | 0 | 7 |
| Flare 100 × 120 | 99.6412959499122 × 120 | +5.65e−11 | 0 | 7 |
| Lower return 100 × 80 | 94 × 74 | 0 | 0 | 2 |
| Sloping return 100 × 80 | 96.71666311579698 × 73.40384154389045 | −1.49e−11 | −3.31e−11 | 8 |

- At H100 the proportional flare gives h99.6035088397 and d132.804678453.
  With H100 and W225 at 90% the reduction gives h99.7902736233 and
  d69.9332746854. H error is zero, W error +1.78e−9 mL and B error
  +1.98e−9 mL. With all constraints active the compatible lower return
  H96 D126 takes h90 d120. Perturbing either W or B by 0.001 mL fails.
- All [12 original integration profiles](STAGE_2C2B3A_INTEGRATION_AUDIT.md#1-evidence-and-reproducible-inputs)
  reached H100 at held D64 with verified capacity. The shelf changes
  standing feature and the wide foot changes widest feature as scale moves
  from 0.8 to 1.2. Their dimensions remain measurable. The editable waist
  retains handles and edge provenance. A 1,025-sample bowl requires
  h99.6060917020 for H100 D80.
- The [9 mL regression](STAGE_2C2B3A2_SOLVER_HARDENING.md) with +2 mm
  inward rise reached 8.999999999993493 mL at h28.1930673419 d29.1025211272.
  The descending −8 mm variant reached 8.999999999827704 mL. Its 1 mL
  request stopped at `support-boundary` after 39 evaluations. The last
  supported W was about 5.143784 mL. Neither the unsupported trial nor a
  near-boundary shape is installable. Production's existing +2 mm result
  of 98.285087 mL remains a historical control.
- For two crests let `s₀ = hypot(1,1.7) − 1` and scale h60 d100 by s.
  The two sides at s₀ ± 1e−6 give B34.960474 and B8.284071. Both round
  to h58.34 d97.23 with B34.960918. The tied crest and both ±1e−9
  probes block a Volume request. Starting at 0.8 and 1, W12 produces
  two local solutions at h42.8296405231 and h66.0837509811. For W18
  the search from 0.8 detects a branch change on expansion and stops.
  From 1 it reaches 18.0000000003 mL. A separate start at s₀ − 1e−6
  reaches W18 at h48.7817430334. A refusal describes the sampled path,
  without establishing global impossibility.

### Mixed requests

Repeated the [16 exploratory requests](STAGE_2C2B3A5_PHYSICAL_DIMENSIONS_PLAN.md#fixed-capacity-without-nesting-searches)
with each physical axis separately raised 10% at the original W. The
earlier experiment reached 15 numerical checks without proving branch
continuity. This implementation restricts support to the reductions above.

| Fixture | H + W evaluations | D + W evaluations |
|---|---:|---:|
| Straight | 2 | 2 |
| Lower return | 5 | 5 |
| Sloping return | Unsupported | Unsupported |
| Flare | 8 | 8 |
| Inward −8 | 7 | 7 |
| Curved waist | 7 | 8 |
| Two crests | Unsupported | Unsupported |
| Bowl 257 | Unsupported | 8 |

All 11 accepted requests had zero measured axis error. The largest
relative W error was 2.32e−11. For the other five, the requested axis
depends on changing material allowances outside the supported reductions.
They return `unsupported-combination` after the initial measurement.
These are deliberate coverage limits, separate from the H,D sweep.

## 5. Replaying all 588 requests

The [permanent sweep](../src/domain/dimensionSweep.test.js) uses the
[synthetic profiles](../src/testFixtures/ordered/integrationProfiles.js)
at H = 30, 45, 60, 75, 90, 100, 130 and D = 40, 55, 64, 80, 95, 110,
140 mm with P and V off. Each of the 12 profiles starts afresh for
each pair. Every successful record goes through JSON and `readProject`.
The test checks exact source, all other fields, full construction
precision and the reopened material extrema.

| Profiles | Requests | 3a.5 passed | 3a.7 passed | Remaining failure |
|---|---:|---:|---:|---|
| Straight, flare, lower return, down wall, sloping return, shelf, inward +8 and horizontal | 392 | 392 | 392 | None |
| Wide foot | 49 | 42 | 42 | Seven unresolved offset topologies at H30 |
| Inward −8 | 49 | 48 | 48 | One unresolved offset at 130 × 40 |
| Inward −21.6887 | 49 | 27 | 27 | 22 unresolved offsets |
| Two crests | 49 | 33 | 34 | 15 unresolved offsets |
| **Total** | **588** | **542** | **543** | **45** |

An independent replay using raw vertex extrema reproduced the old 12-trial
limit. At 45 × 40 on two crests, trial 12 missed the internal 1e−9 mm
goal with H error +1.6844e−9 mm. Trial 13 gave h37.16978293521892
d34.294874600334566, H error −2.7773e−10 and D error −2.2602e−11 mm.
The new cap allows 24 improving corrections. The recovered case costs
15 evaluations including start and final verification. The other failures
all lose material, 44 on the first proposal and one on the second
(two crests 100 × 80). None received a substitute construction.

Maximum absolute error after reopening was **9.473e−10 mm** and maximum
relative error **3.158e−11**, unchanged from the original successes.
Successful solves used 2–15 physical evaluations, median 3 and p95 11.
In a separate sensitivity replay, rounding h,d to two decimals caused
159 of 543 to fail the dimensional gate. The largest error was 0.005249 mm.
Four decimals failed 151. Six and eight decimals passed this grid, which
cannot establish safe quantization near a capacity discontinuity.

## 6. Performance

Local arm64 Node 22.16.0 with installed Babel transforms. Timed each
synchronous `solvePhysicalSize` call with `performance.now()`, including
snapshot, validation, derivations, compact trials and final verification.
Used three warmups followed by 15 timed repetitions per row, seven for
4,999 and 5,001 samples. Each repetition starts from the same source and
dimensions with a new solve. H alone requests 100 mm at held measured D.
W alone requests 225 mL at 90% unless indicated. Bowls use (40u,40u²),
uniform u from 0 to 1, h40 d80 t2. Times are elapsed milliseconds.

| Case | Evaluations | Median ms | Maximum ms |
|---|---:|---:|---:|
| Straight H | 2 | 0.185 | 2.138 |
| Straight H and W | 2 | 0.152 | 0.206 |
| Flare H100 D80 | 7 | 0.420 | 0.752 |
| Flare H and W | 7 | 0.254 | 0.460 |
| Sloping return H100 D80 | 8 | 0.549 | 0.805 |
| Two crests 45 × 40 | 15 | 0.674 | 1.290 |
| Inward +2 W9 | 10 | 0.409 | 0.602 |
| Inward −8 W1, refused | 39 | 1.388 | 2.502 |
| Editable waist H | 3 | 4.355 | 8.369 |
| Editable waist W | 7 | 10.592 | 12.248 |
| Bowl 257 H | 7 | 9.269 | 10.467 |
| Bowl 257 W | 6 | 7.902 | 8.100 |
| Bowl 1,025 H | 7 | 57.141 | 66.970 |
| Bowl 1,025 W | 6 | 51.093 | 64.484 |
| Bowl 4,999 H | 7 | 476.068 | 503.153 |
| Bowl 4,999 W | 6 | 409.606 | 418.214 |
| Bowl 5,001 H, material limit | 1 | 2.926 | 3.081 |

The worst successful time observed was 503.153 ms. The 5,001-sample case
stops early with unavailable material. A small evaluation count alone
cannot protect interaction latency. Even 1,025 points can exceed 50 ms.
These measurements exclude worker transfer, browser scheduling, display,
document installation, history and gestures. They cannot establish the
browser latency targets.

## 7. Verification and next stage

The [edit tests](../src/domain/physicalParameterEditing.test.js) cover the
seven intentions, both locks, unsupported treatments and repairs, unchanged
mismatched source on open, stale draft rejection, full-precision Volume file
replay and ten identical repeats per selected edit without numerical drift.
The [reduction tests](../src/domain/reducedSizing.test.js) exercise the
analytical paths independently of the solver.

- Focused run with the 15 s timeout passed **11 suites / 348 tests**.
  Covered sizing, sweep, reductions, physical and historical edits, capacity
  search and solve, measurements, ownership, its dormant-production guard
  and Ware document validation.
- `CI=true npm test -- --watchAll=false --runInBand --testTimeout=15000`
  passed **51 suites / 995 tests**. One optional local reference was skipped.
  The 114 Step 2A expectations and historical production controls remain
  intact. The isolated physical policy has separate expectations.
- ESLint passed on all 14 changed or new JavaScript files. `npm run build`
  passed with output directed to a temporary directory. Existing warnings
  remain for React test-utils act, Babel's CRA plugin dependency,
  Browserslist, unused App handlers and SVG arc parameters and App hook
  dependencies. No UI, GPU, manual or worker acceptance was attempted.
- Checked local links and anchors, tables and whitespace in the changed
  documentation, Git diff and new files. Temporary Node probes used
  synthetic data. No project data, generated output or probe belongs in
  this change.

**Ready for review of an isolated transaction host and the
[accepted single-worker direction](STAGE_2C2B3A4_PERFORMANCE_AUDIT.md#6-recommended-architecture).**
Keep a frozen gesture start and one replaceable execution owner. Include
the source revision, session, request identity, options, locks, anchor and
final-release state when testing stale replies. Verify synchronous parity,
cancellation, transfer and actual interaction latency before consumer
migration. A final release must match direct entry and produce at most
one accepted history change.

Remaining risks include conservative support boundaries, unobserved
gaps between finite probes, unsupported general mixed constraints, legacy
certification and expensive dense trials. The manual preview repeats work
at Apply and carries an immutable draft copy. Measure that cost and test
revision replacement before wiring the editor. No worker, production
activation, UI, schema conversion, geometry growth, offset change, rim
policy or new dependency is part of this stage. **Stop for review.**
