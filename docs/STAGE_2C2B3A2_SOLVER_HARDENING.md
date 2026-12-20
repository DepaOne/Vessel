# Ware · 2C.2b.3a.2 · Capacity solver correctness and numerical reliability

**20 December 2026 · Isolated solver checkpoint · Parent `c5b54e3`**

The new solver reaches the [audit's 9 mL target](STAGE_2C2B3A_INTEGRATION_AUDIT.md#search-and-arithmetic)
within the existing 0.01 mm dimension resolution. **Production still runs the
old solver and can reproduce the error.** No App, editor, renderer, history,
persistence, construction policy or dependency changes.

## Reproduction and independent check

Use [inward(0, 2)](../src/testFixtures/ordered/integrationProfiles.js), H62 Ø64
t3, rim 0 and 90% fill. The old custom bisection gets null at half scale.
JavaScript treats `null < positiveTarget` as true. The search converges on the
edge of construction support and accepts a non-null final capacity without
checking its distance from the target.

| Path | H × Ø in mm | Brim mL | Working mL |
|---|---:|---:|---:|
| Production with stored target 9 | 56.57 × 58.39 | 109.205652 | 98.285087 |
| Unified continuous scale 0.454726892612 | 28.193067 × 29.102521 | 10.000000 | 9.000000 |
| Unified after rounding | 28.19 × 29.10 | 9.996573 | 8.996916 |

The [regression](../src/domain/capacitySolve.test.js) independently reconstructs
the normal cap from the scaled terminal rise and radial run. It sums the wall,
shoulder-to-inner-lip and cap frusta at both continuous and rounded dimensions.
It agrees with the classified polygon and the independent estimates to the
reported precision. The rounded residual is 0.003084095 mL (0.034268%).
Rounding H and Ø separately changes both the overall scale and the lip slope.
The two paths also have different rim closures.

## Evaluation and ownership

- [solveCapacity](../src/domain/capacitySolve.js) takes a design, requested
  working mL and optional dimension patch, search mode, budgets and geometry
  options. [editUnifiedDesign](../src/domain/unifiedParameterEditing.js) is
  the isolated Step 2A entry point. Neither is wired into production.
- One [candidate evaluator](../src/domain/geometryOwnership.js) snapshots and
  freezes the base and options. Its new `measurementsOnly` mode merges each
  patch into the same base. The [shared derivation](../src/domain/deriveDesignGeometry.js)
  reuses unscaled source points and ordered provenance within that evaluator.
  Scaling, physical validation, material, classification and integration run
  afresh. Only frozen scalar measurements and stage status leave the evaluator.
  Trial rings and diagnostics are discarded. There is no cross-design cache,
  preview publication, mesh, document write or history entry.
- Availability requires a successful final capacity stage and finite,
  nonnegative measurements. The earlier classifier flag `capacityAvailable`
  has no authority over integration. A genuine legacy zero is a measurement.
  Null, invalid, ambiguous and incomplete values cannot be search ordinates.
  Ordered working mL is brim × (percentage / 100). Historical default and
  legacy use their existing usable mL and arithmetic order. The stored target
  remains distinct. Ordered physical usable mL and visual fill stay unavailable.

## Bounded search and failure contract

[searchCapacity](../src/domain/capacitySearch.js) starts at positive scale 1
after applying the edit. It searches up by doubling or down by halving to the
physical minimum, probing halfway before each endpoint. It never evaluates
zero scale. Only supported samples can form a bracket. An unsupported
expansion probe sets a barrier. Further probes bisect the distance to it from
the supported side. This matters for the descending −8 mm return. A 9 mL
solution exists above the unsupported scale 0.375. A 1 mL target fails at the
support boundary. Even the cylinder below the inner shoulder exceeds 1 mL
at the limiting scale for a forward return.

Within a bracket, interpolate in cube-root volume for joint scaling, square
root for diameter and volume for height. These proposals exploit the ideal
power laws. Actual geometry decides each step. Every fifth step and any
out-of-bracket proposal use bisection. A missing interior measurement,
contradictory order beyond 32 machine epsilons relative to the larger value,
an unresolved stage, overflow or no representable progress stops the solve.
The checks apply to sampled points. Finite probing cannot certify the absence
of a narrower unsampled gap or prove global monotonicity.

An exact hit suffices. Otherwise both bracket endpoints must round to the
same dimensions and one must have relative working residual ≤ 10⁻¹⁰.
A small interval alone cannot accept a volume jump. A near-hit probe displaced
by √ε in relative scale helps close the rounding interval. The relative
threshold is a convergence criterion on computed values, independent of the
later manufacturing increment and polygon sampling accuracy.

Hard limits are 120 scalar iterations after the starting sample and 128
evaluations including verification. Callers can lower either. Each candidate
also retains existing geometry work limits. A changed ordered wall or rim
counts the original preflight and reuses the proposed preflight as scale 1.
Only the current bracket, barrier and a bounded number of measurements are
needed. Exhaustion fails explicitly.

Success supplies dimensions, continuous and rounded results, requested and
achieved working mL, geometric brim, absolute and relative residual, tolerance,
iteration and evaluation counts, rounding cost in evaluations and reason.
Failure returns `ok: false`, a reason, `dimensions: null` and any available
diagnostic evidence. A rejected rounded measurement is diagnostic only.
The edit adapter returns the original design by identity on failure.

## Rounding decision

1. Apply the historical `Number(value.toFixed(2))` to each solved dimension.
   Re-evaluate that exact candidate, including on an exact continuous hit.
   Reject lost support. A return at −21.6887 mm resolves at H60.006 Ø64.0064
   but exceeds the miter limit at H60.01 Ø64.01.
2. If the rounded result exceeds numerical slack, evaluate both quantized
   neighbours on the same scale path at `s ± 0.01 / min(varying base sizes)`,
   respecting the physical lower bound and any known barrier. The smallest
   varying dimension moves a full tick, so both dimensions participate even
   on stretched designs. Fixed dimensions stay fixed. Require both neighbours
   to support and enclose the request and rounded measurement within slack.
3. Let A be the rounded working mL, T the target and N the neighbour toward T.
   Accept only when `|A − T| ≤ |N − A| / 2 + 10⁻¹⁰ T`. This is the midpoint
   decision between A and N in measured volume. A large jump away from the
   target cannot enlarge the allowance. For 9 mL the neighbours give 8.985500
   and 9.008341 mL, admitting 0.005713 mL. The rule retains the nearest
   dimensions to the continuous solution. It does not optimize an independent
   H/Ø grid or promise the closest volume over every possible quantized pair.

The rule is local and conservative. A rejected edit can have another feasible
solution. The historical default Ø1,000 edit has a 0.423323 mL residual.
The 10,000 mL cylinder achieves 9,999.447170 mL. A global 0.2 mL cutoff would
reject both. The existing fixture-specific allowance is unchanged.

## Compatibility and regression evidence

The [seven-intention tests](../src/domain/unifiedParameterEditing.test.js)
replay all 114 [Step 2A cases](WARE_STEP_2A.md) exactly through the new adapter,
covering 210 states and 134 solves. The old tests and reference data remain
intact. Default height or diameter retains the target and solves the other
dimension with existing minima. Custom size and relock use authored aspect
when locked, update an available target with its 1 mL floor and otherwise
retain intention. Unlock changes preference only. Target, wall, rim and fill
scale both dimensions regardless of custom lock. Unavailable ordered wall
and rim changes remain direct repairs, including recovery. A failed solve
cannot turn into an automatic repair.

[Scalar tests](../src/domain/capacitySearch.test.js) exercise gaps, contradictory
samples, discontinuities, zero, invalid values, stalled progress, both budgets,
unavailable neighbours and candidate isolation. Real geometry tests cover all
12 primary fixtures, curved recess, subdivided cylinder, small and large targets,
physical infeasibility and rounded support loss. The [3a.1](STAGE_2C2B3A1_GEOMETRY_HARDENING.md)
suites still pass. Separate local probes resolved all 1,212 trials over the 12
fixtures at targets `10^(1 + 3j/100)` mL for j = 0…100, and 600 cylinder trials
at 1.001…1.100 times starting working volume for H/Ø pairs 60/64, 90/12,
12/90, 600/32, 30/650 and 300/8 mm.

## Completed solve timings

Local arm64 Node 22.16 / Babel, milliseconds. Two warmups then nine paired
runs (three at 4,999 points), alternating full candidate publication and the
measurement path. Same search, answers and counts. Totals are medians including
snapshot creation. Peak is the slowest individual measurement across timed
runs. Rounding is the median combined time of the final three measurements,
already included in the total. Fixtures follow [the audit](STAGE_2C2B3A_INTEGRATION_AUDIT.md#8-performance-and-regression-budget).

| Input | Target mL | Trials incl. rounding | Full owner ms | Measurement ms | Peak trial ms | Rounding ms |
|---|---:|---:|---:|---:|---:|---:|
| Inward +2 | 9 | 13 | 1.27 | 0.89 | 0.34 | 0.19 |
| Inward −8 | 9 | 14 | 1.32 | 0.74 | 0.42 | 0.15 |
| Segmented waist A | 100 | 9 | 0.90 | 0.41 | 0.29 | 0.13 |
| Smooth waist A | 100 | 9 | 24.31 | 14.11 | 2.44 | 4.41 |
| Curved recess | 325 | 8 | 19.72 | 10.48 | 1.90 | 3.93 |
| Bowl, 257 points | 100 | 8 | 22.19 | 10.71 | 1.96 | 3.93 |
| Bowl, 1,025 points | 100 | 8 | 118.11 | 72.59 | 14.58 | 26.41 |
| Bowl, 4,999 points | 100 | 8 | 840.37 | 605.35 | 90.26 | 231.06 |

**Keep production activation deferred.** Dense synchronous solves exceed the
audit's proposed 50 ms blocking budget. Even one 4,999-point evaluation can
exceed it. Continuous slider scheduling, latency on agreed browser hardware,
rounded residual feedback and handling of unsupported intervals need review.
No browser/GPU acceptance, worker or asynchronous scheduling in this increment.
Same-ID document-session history remains a separate task.

## Verification

Focused Jest passed 459 tests in 11 suites. Full serial Jest with a 15-second
per-test timeout passed 803 tests in 44 suites with one optional local reference
skipped. ESLint passed on all eight changed JS files. Production build and
whitespace checks passed. Existing React act, Babel and Browserslist notices
and App hook/unused-variable and svgProfile unused-variable warnings remain.
