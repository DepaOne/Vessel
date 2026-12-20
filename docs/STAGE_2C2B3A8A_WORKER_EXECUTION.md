# Ware · Stage 2C.2b.3a.8a · Isolated worker execution and edit transactions

**20 December 2026 · Implemented in isolation · Awaiting review**

[Execution](#1-execution-and-ownership) · [Transactions](#2-transactions-and-session-safety) ·
[Delivery](#3-delivery-cancellation-and-recovery) · [Parity](#4-verification-and-adversarial-tests) ·
[Browser](#5-isolated-browser-results) · [Memory](#6-lifetime-and-memory) ·
[Next stage](#7-decision-for-review)

**One worker matched the synchronous executor and the public domain
functions on all 659 browser comparisons.** The 588-request sizing sweep
retained its 543 verified successes. In this run the slowest ordinary
fixture had a 9.9 ms p95 from submission to verified reply and 0.2 ms p95
of measured main-thread work. Curved draft previews including the 120 ms
timer reached 143 ms p95. A 4,999-point Volume solve took up to 347.2 ms.
No rendering or end-to-end interaction acceptance is implied.

The starting commit is `9974d56d0a68d2fd501f43df9e4cc0b17404fdbf`.
The 18 [3a.7 physical sizing](STAGE_2C2B3A7_PHYSICAL_SIZING.md) files
were reviewed, committed and pushed to `origin/feature/ordered-profile-geometry`.
HEAD, the tracking ref and a fresh GitHub query agreed. All 3a.8a work
remains local, unstaged and uncommitted.

## 1. Execution and ownership

[createEditHost](../src/execution/editHost.js) owns acceptance. Inject
[createWorkerTransport](../src/execution/workerTransport.js) for browser
operation. Omitting the factory selects the explicit
[synchronous reference](../src/execution/syncTransport.js) for isolated
tests. No worker error routes into synchronous calculation.

```js
const host = createEditHost({ design, createTransport: createWorkerTransport, onChange })
const gesture = host.beginGesture('height')
gesture.input(85)
gesture.end(100)
// The owner calls host.dispose() on teardown.
```

| Layer | Responsibility and lifetime |
|---|---|
| Main host | Immutable accepted design, protected confirmation, local draft, lock anchor, source patch checks and one history change. The active design stays authoritative while a replacement is pending. |
| [Scheduler](../src/execution/scheduler.js) | One in flight, one replaceable preview, one protected final. One lazy transport and generation at a time. |
| [Worker entry](../src/execution/physical.worker.js) and [bridge](../src/execution/workerBridge.js) | Await engine initialization, announce the protocol, restore immutability and send a complete operation. Cache one source per context. |
| [Physical engine](../src/execution/physicalEngine.js) | Validate source and legacy consistency. Prepare sampling and provenance. Use unified construction, classification, capacity, measurements and the original discrete and scalar sizing rules. Keep all trials and final verification together. |
| Main acceptance | Check the ticket, base, dimensional patch, measurements, active constraints and residuals. Reuse the owned authored profile. Leave UI, history, SVG, camera, WebGL and presentation resources outside computation. |

The two executors call the same engine. A job requests `measure`,
`edit`, `solve`, `draft` or `apply`. A worker answer carries a
scalar dimensions and preferences patch, stage evidence, full
[physical measurements](STAGE_2C2B3A6_PHYSICAL_MEASUREMENTS.md),
lock state, requested and achieved W, geometric B, constraints, residuals,
evaluation counts and cache counters. It omits the design graph, raw
offsets, trial rings and mesh data. Authoring and history never enter a
transfer list. The host holds the exact profile used for the job.

### Reuse and invalidation

- [Source ownership](../src/execution/ownedSource.js) distinguishes a
  private immutable copy from a shallow caller freeze. The main bridge
  sends the source once for a compatible revision and checks profile
  content before omitting it. The worker reconstructs plain data, freezes
  it and validates the source. A miss asks once for the same complete job.
- The source key includes generation, lifetime, session, restoration epoch,
  owner context, design identity, source revision and versioned policy.
  Kind, ordered interpretation and legacy precedence accompany the ticket.
  A new source invalidates sampling and provenance, including IDs, segment
  adjacency, handles and traversal. Geometry options, budgets and sublevel
  queries invalidate dependent geometry.
- Current and draft retain independent preparations and one full compatible
  result each. A candidate uses isolated preparation, compact trial
  measurements and no ordinary retained result. A successful Apply can
  hold its verified result until the main host acknowledges its exact
  ticket. Only that acknowledgement moves its preparation and result into
  the current slot. Cancel and failed import release their context.
- [Unified derivation](../src/domain/deriveDesignGeometry.js) and the
  [geometry owner](../src/domain/geometryOwnership.js) now separate Fill
  from physical construction. A cached brim produces the changed W at
  the new percentage. The generated historical usable-volume calculation
  retains its original arithmetic. Explicit `capacity.fillHeight` remains
  a physical query. Target-only changes, unlocked Fill, lock changes with
  unchanged construction, appearance and camera or viewport activity
  require no new physical derivation on a warm compatible owner.
- The [3a.7 solve](../src/domain/dimensionSolve.js) reuses a validated
  source and exact compatible starting construction. Changed proposals
  still require a full final construction. Logical evaluations, including
  cache hits, count against the same 128 limit. No numerical tolerances,
  material certification or unsupported combinations changed.

## 2. Transactions and session safety

One range gesture captures one immutable start and the active constraints.
Every input immediately revokes older preview authority. A 16 ms timer
coalesces provisional range work. Held navigation keys share the start
through the last relevant key up. The release clears the timer, discards
waiting previews and submits the latest absolute value immediately.
Repeated ends and a click without a change have no effect. An atomic
`edit(parameter, value)` takes the same acceptance path.

A second confirmed action can wait behind the first. Only its intention
is queued. Bind its source, dimensions and locks after settlement. A second
range can collect inputs during the preceding final. Further confirmations
return busy until there is room. A changed success uses
[the existing history implementation](../src/domain/designHistory.js)
once. A no-op, preview or rejection never clears redo. The previous
design and lock remain available on rejection.

The [accepted session](../src/execution/acceptedSession.js) holds up to
100 entries per design. Entries contain exact before and after design
snapshots and a label. A private weak association restores the lock before
and after each changed design. A lock-only capture leaves design history
unchanged. Undo and redo serialize with active confirmations, restore
source and dimensions directly, advance the epoch and request measurement
only. A stored target never drives restoration.

### Manual editing

The [draft transaction](../src/execution/draftTransaction.js) keeps a
free model and separate bounded local undo and redo. A move or local
restoration immediately invalidates the previous proposal. The 120 ms
deadline reads the latest model. An invalid source may show the last
eligible draft with its source revision and null measurements. A valid
open exterior replaces an earlier solid. Error and retention state stay
inside the active transaction.

- Unlocked Apply flushes the actual model even before the timer. A failed
  Apply leaves the model editable.
- With Volume locked a preview solves a separate size on the edited
  source. Calling Apply without an accepted proposal requests a protected
  preview immediately. The host requires the exact current preview for
  explicit acceptance, then verifies the resize again and checks the exact
  proposed h,d. The freely edited profile and handles remain unchanged.
- Cancel revokes even a pending Apply, clears timers, releases draft data
  and permits immediate re-entry. Controls from the old transaction expire.

### Document boundary

The host exercises the [3a.3 session rules](STAGE_2C2B3A3_SESSION_ISOLATION.md)
with [readProject](../src/utils/wareDocument.js). The latest open reader
alone can adopt a validated project. An accepted open immediately ends
the earlier session, including pending finals, queued actions, drafts,
import readers and history. This also applies to the same design ID and
identical content. Failure or cancellation leaves the session intact.

An import token expires on another import, competing action, draft entry,
open or disposal. A validated replacement is one undoable action. The
isolated direct import path declines while V is locked. A replacement
requiring Volume compensation uses the explicit draft approval path.
Save snapshot requests return busy during unresolved confirmation,
gestures, drafts and open reads. They never capture a proposed design.
Migration requires a separate destination. Original identity, same-entry
checks and conservative name comparison guard that original. A delayed
destination check cannot cross sessions. Actual file selection, writing,
names and destination ownership remain with the existing file controls.

## 3. Delivery, cancellation and recovery

[Protocol version 1](../src/execution/protocol.js) follows
[the physical plan's delivery contract](STAGE_2C2B3A5_PHYSICAL_DIMENSIONS_PLAN.md#8-ownership-and-worker-delivery).
Each immutable ticket carries the following groups.

| Identity | Fields |
|---|---|
| Lifetime | Worker generation, document session, host lifetime, design ID and restoration epoch |
| Publication | Current, draft or candidate context, publication, geometry and source revisions, source kind, interpretation and precedence |
| Policy | Engine, construction, sampling, provenance, validation, derivation, measurement, classifier, integrator and solver versions, options, units, precision, tolerances and limits |
| Request | Transaction, input and model sequences, request ID, phase, operation, exact intention, base dimensions including Fill and stored target, P and the V anchor |

The [receiving checks](../src/execution/verifyReply.js) match every ticket
field. They verify finite measured bounds, supporting extrema, physical
datum, stage availability, spill and capacity consistency, versions,
units, counters and patch shape. They use the shared parameter plan and
constraint rules to recompute errors, held axes, ratio, W and B. When
the accepted start is already measured, its independently held evidence
also checks the reported starting extent, branch and W. The receiving
side never accepts profile data in a patch. A matching record is frozen
again after structured cloning. The scheduler consumes the attempt before
delivery. The host checks the live session, base, pending ticket and draft
model again immediately before changing state.

A protected final behind obsolete work retires a known heavy request
immediately. The initial heuristic treats Bézier sources and sampled or
legacy sources over 257 points conservatively. For a likely short job the
default grace is 16 ms. The comparison below explicitly varies this
classification. Ordinary motion replaces waiting work without repeated
worker startup. Termination advances generation **before** disposal and
clears old timers. A later provisional edit cannot retire a protected live
final.

Initialization can be asynchronous. The worker signals readiness only
after initialization. Incompatible versions, malformed replies, calculation
exceptions, initialization failure and message errors retire the transport.
A configurable 30 s watchdog covers silent disappearance. A still-current
final can retry once on a new generation with its original snapshot. A
second failure is visible and leaves the document intact. A stale or
cancelled request cannot retry. A valid domain refusal, including budget
exhaustion, is delivered directly without transport retries. Grace and
watchdog timers are scheduling bounds subject to browser suspension.

## 4. Verification and adversarial tests

| Test | Evidence |
|---|---|
| [Execution engine](../src/execution/physicalEngine.test.js) | Independent owners, policy and source invalidation, exact reuse, Fill, locks, legacy conflict, protected source and manual compensation |
| [Protocol](../src/execution/protocol.test.js) | Missing identity fields, incompatible policy, mutated patches, non-finite bounds, witness loss, budget, branch and tolerance tampering |
| [Scheduler](../src/execution/scheduler.test.js) and [worker bridge](../src/execution/workerBridge.test.js) | Simulated clocks and V8 structured clones, H61…121 then H122, protected final, startup races, cache miss, acknowledgement, timeout, generation change and stale cleanup |
| [Host](../src/execution/editHost.test.js) | All seven intentions, P and V, held keys, direct and release parity, late and duplicate answers, history limit, redo, draft invalidation, cancellation, re-entry and verified Apply |
| [Session](../src/execution/sessionIsolation.test.js) | Same-ID replacement, superseded and failed opens, cancelled readers, imports, inactive designs, migration and exact project reopen |

Replayed the [slider counterexamples](STAGE_2C2B3A4_PERFORMANCE_AUDIT.md#which-events-can-be-dropped)
at Ø64 with targets 136 → 137 and Ø16 with wall 8 → 4. The release
matched direct 3a.7 entry from the starting design. The old rounded
sequential answers are historical observations. Simulated delivery of
stale 101 mL success, stale zero failure, matching 102 mL final and its
duplicate in all 24 orders produced one install and one history entry.

The browser compared the real worker with the synchronous scheduler and
the public domain calculations. All **659** cases matched, including
56 refusals. The **543/588** sizing sweep matches 3a.7. The cases include
the 12 integration shapes, historical and generated readouts, curved
and dense profiles, unsupported material, unresolved crests, the two
capacity branches, the 9 mL and 1 mL controls, mixed sizing, locked edits,
a deliberately tight roundoff budget and an exhausted evaluation budget.
The roundoff probe allows a measured H while refusing hard W.

A real interrupted worker was terminated after its start acknowledgement.
With a 1 s test watchdog the same final completed once on generation 2
with one history entry. The ordinary persistent run completed 877 jobs
on one worker without a retry or obsolete delivery.

## 5. Isolated browser results

Run `node scripts/workerExecution/run.js` at the project root with the
installed dependencies and Chrome. Set `CHROME_BIN` for another local
Chrome executable. The [runner](../scripts/workerExecution/run.js) uses
the existing CRA production webpack configuration with an isolated entry,
serves just the generated harness and chunks over loopback and launches a
fresh temporary profile. It prints JSON and cleans up the local server,
profile and output. No production entry import or package change is needed.

[Browser scenarios](../scripts/workerExecution/browser.js),
[parity cases](../scripts/workerExecution/parity.js) and
[timing definitions](../scripts/workerExecution/timing.js) use synthetic
sources only. Final run on local arm64 macOS with Node 22.16.0 and
headless Chrome 159.0.8154.112. Webpack emitted a separate 99,410-byte
worker chunk. The first ready signal took 13.1 ms. The next 19 worker
starts in the same browser took 3.7 ms median and 5.3 ms maximum.
Cold numbers include local loading, startup and initialization and vary
between runs.

### Warm Volume solves

All times below are milliseconds. The browser used the same frozen source
per row. An initial W224 request supplied the source. Two warmups preceded
W = 225 + i/20 for i starting at zero. Time the original 3a.7 public solve
separately in the same browser. Sample counts are small for dense cases.
The reported p95 is the nearest rank, hence the maximum for 5 or 10 runs.

| Source | n | Synchronous median / p95 | Worker calculation median / p95 | Release to verified median / p95 | Main p95 |
|---|---:|---:|---:|---:|---:|
| Straight | 30 | 0.2 / 0.4 | 0.2 / 0.5 | 0.4 / 0.7 | 0.1 |
| Flare | 30 | 0.2 / 0.3 | 0.2 / 0.4 | 0.3 / 0.4 | 0.1 |
| Editable waist | 30 | 7.8 / 9.4 | 7.6 / 9.7 | 7.8 / 9.9 | 0.2 |
| Bowl 257 | 30 | 6.2 / 6.7 | 5.9 / 6.4 | 6.2 / 6.7 | 0.2 |
| Bowl 1,025 | 10 | 35.4 / 36.0 | 35.5 / 75.5 | 35.9 / 75.9 | 0.2 |
| Bowl 4,999 | 5 | 319.1 / 325.6 | 324.6 / 346.8 | 326.0 / 347.2 | 0.2 |

Calculation includes preparation when needed, solving and final verification.
Release to verified includes request creation, queueing, messages and main
acceptance. Main work combines measured submission and reply-handler time.
It excludes browser-internal deserialization before the callback, initial
publication, installation into React, document history copying, rendering
and GPU work. Small values can be below timer resolution. The original
[3a.7 Node results](STAGE_2C2B3A7_PHYSICAL_SIZING.md#6-performance)
gave median W225 costs of 10.592 ms for the editable waist and 409.606 ms
for bowl 4,999. The paired browser columns are the closer comparison.
Worker execution removes solve work from the input thread. The dense
calculation itself still takes hundreds of milliseconds.

### Communication

Byte counts estimate UTF-8 JSON payload sizes outside timed intervals.
Actual transport uses structured clone. First-source timings are single
observations. First post to start includes messaging, clone work and the
return of the start acknowledgement. Preparation is separately measured
inside the engine. Warm overhead is total elapsed minus timed engine work.

| Input | First request bytes | Resident request bytes | Median reply bytes | First post to start ms | First preparation ms | Warm overhead p95 ms |
|---|---:|---:|---:|---:|---:|---:|
| Straight | 1,239 | 1,123 | 10,689 | 0.1 | <0.1 | 0.2 |
| Flare | 1,240 | 1,123 | 10,634 | 0.1 | <0.1 | 0.2 |
| Editable waist | 1,762 | 1,121 | 14,481 | 0.1 | 1.7 | 0.4 |
| Bowl 257 | 9,472 | 1,124 | 10,527 | 1.2 | 0.3 | 0.4 |
| Bowl 1,025 | 39,579 | 1,124 | 10,616 | 0.4 | 0.5 | 0.5 |
| Bowl 4,999 | 236,723 | 1,124 | 10,635 | 1.5 | 1.7 | 1.4 |

The start acknowledgement added 979–982 bytes on these warm requests.
The 4,999-point first request took 0.6 ms of observed main work. Already
owned sources avoid re-copy on every input. Replies contain measured
witnesses, so a pathological number of tied extrema could increase size.

### Cancellation and release

Wait for the real calculation-start acknowledgement before submitting a
protected curved final behind obsolete work. Check exact domain parity
and zero obsolete deliveries each time. Queue here runs from final release
to its start acknowledgement, including replacement startup where used.

| Obsolete job and policy | n | Retirements | Median queue ms | Median final calculation ms | Release to verified median / p95 ms |
|---|---:|---:|---:|---:|---:|
| Bowl 4,999, allow drain | 5 | 0 | 392.5 | 15.0 | 408.0 / 409.8 |
| Bowl 4,999, immediate retirement | 5 | 5 | 4.4 | 25.5 | 30.2 / 30.6 |
| Short curved probe, 16 ms grace | 10 | 0 | 12.0 | 9.5 | 21.6 / 24.8 |
| Same curved probe, immediate retirement | 10 | 10 | 4.5 | 24.5 | 29.2 / 29.8 |

Keep the short-job grace as an initial policy. In this sample all ten
short operations drained in time and preserved a warm worker. Immediate
replacement helped dense work even with a slower first calculation.
The classification is deliberately conservative for unknown curves.
Calibrate future cost estimates against observed sampling and stage work.

### Profile preview and Apply

Thirty locked previews and repeated Apply checks on the editable waist
used W = 135 + i/20. The synchronous 3a.7 preview took 7.8 / 8.1 ms
median / p95, Apply 7.8 / 8.3 ms. Corresponding verified worker replies
took 7.9 / 8.4 and 6.7 / 7.1 ms. Both operations had 0.2 ms p95 measured
main work. Each accepted proposal still gets its own full check.

The real host also coalesced H65…99 into an H100 release, then exercised
undo, Volume capture and 30 distinct changed drafts including the 120 ms
cadence. Settled preview latency was **138.5 / 143.0 ms** median / p95,
maximum 146.0 ms. One explicit acceptance took 8.2 ms and made one
history entry. Its next read had one cache hit, zero preparations and
zero physical derivations.

## 6. Lifetime and memory

The harness balanced 20 starts and 20 disposals. The page heap with
forced GC was 957,659 bytes initially, 1,058,385 after one cycle,
1,183,433 after ten and 1,189,621 after twenty. A separate temporary
Chrome debugging pipe probe used its own throwaway profile, attached
to page and worker targets, waited 150 ms after each settled operation,
requested garbage collection and read V8 used heap sizes.

| Probe state | Live worker targets | Worker used bytes |
|---|---:|---:|
| Curved candidate | 1 | 889,068 |
| 4,999-point candidate, first / tenth | 1 | 1,565,532 / 1,689,968 |
| Candidate released | 1 | 1,094,636 |
| Full dense current | 1 | 7,371,652 |
| Dense current and draft | 1 | 13,665,608 |
| Draft released | 1 | 7,422,460 |
| All contexts released | 1 | 1,099,128 |
| Disposed and after 20 further complete cycles | 0 | — |

The second probe's page grew from 751,420 bytes to 919,188 after disposal
and 933,336 after 20 further cycles. The observed workers disappeared and
retained worker heap fell after scoped release. These finite observations
exclude peaks, native browser memory, display buffers and GPU allocations.
The temporary target-level probe is separate from the repeatable harness.

## 7. Decision for review

**Ready for review before isolated 3a.8b display preparation.** The
ordinary samples were within the provisional 50 ms main-thread,
170 ms preview and 250 ms completed-solve targets in this isolated host.
The 4,999-point job exceeded 250 ms. Full editor, renderer and file-owner
integration, trusted input, orbit, resize, resource lifetimes with GPU
buffers and end-to-end latency remain unaccepted. The
[rendering lifecycle](STAGE_2C2B2_RENDERING_LIFECYCLE.md) and the
[existing production guard](../src/GeometryOwnershipWorkflow.test.jsx)
remain intact.

- Keep bounded preparations under measured load. Assess display-buffer
  costs, presentation revision checks, cancellation under contention,
  history cloning and memory peaks before any consumer switch. Display
  quality must never alter physical evidence.
- Future construction work can supply asynchronous initialization inside
  the existing ready handshake. Change the engine and policy versions
  and include every relevant construction option in identity. Invalidate
  old preparations on policy change and re-establish acceptance against
  measured evidence. A changed material contract requires separate review.
  No alternate constructor or plugin system was added.
- Existing geometric support losses, legacy limits and unsupported
  coupled solves still apply. The worker has no authority to relax a
  constraint or substitute geometry. No new dependencies, geometry
  library, persistence fields, offset or rim policy, UI, production
  wiring or Geometry Lab changes were made.

### Verification record

- Focused **16 suites / 254 tests** including six new execution suites,
  the existing sizing sweep, measurements, ownership, history, document
  session, activation guard and scene lifecycle.
- `CI=true npm test -- --watchAll=false --runInBand --testTimeout=15000`
  passed **57 suites / 1,069 tests**. One optional local reference skipped.
  ESLint passed on the 28 explicit changed or new JavaScript paths.
- `npm run build` passed with output under a temporary build path. The
  separate isolated harness verified actual worker bundling and startup.
  Existing warnings cover React test-utils act, CRA's Babel dependency,
  outdated Browserslist, unused App handlers, App hook dependencies and
  SVG arc parameters. The standalone Jest exit delay traced to an existing
  Babel plugin timer. No new lint or build warning was observed.
- Verified local links, headings, table widths and whitespace including
  new untracked files. No generated bundle, project data, browser profile
  or raw logs are part of the stage. **Stop for review before 3a.8b.**
