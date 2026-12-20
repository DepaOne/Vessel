# Ware · Stage 2C.2b.3a.3 · Document-session isolation

20 December 2026 · Checkpoint based on `9f8d9f7` · Automated verification passed

## Reproduction

The [integration audit](STAGE_2C2B3A_INTEGRATION_AUDIT.md#4-what-the-capacity-display-can-mean)
identified a history leak and a stale target field. Three new App regressions
failed before any production changes.

| Sequence | Before | After |
|---|---|---|
| Edit height in A, open B, Ctrl+Z | A's 6 mm recess replaced B's flat base | B stays flat at H60. Both history buttons are disabled |
| Edit height in A, undo in A, open B, Ctrl+Shift+Z | A's edited recess returned | B stays flat at H60. Both stacks are empty |
| Move the waisted recess axis from editor y54 to y66, Apply, reject 222 mL, blur, open the untagged projected profile | The number field still read 222 with a 100 mL target | Number and range both read 100. The old alert is gone. The legacy calculated brim is 138.5 mL |

The first two tests reuse project, placement and design IDs and the same
saved scalar dimensions, changing only the authored points. Open previously
advanced the geometry session while retaining the history map keyed by design
ID, a shared pending transaction and the parameter error. The number control
only synchronized local text on a changed value or empty blur.

## Corrected lifecycle

- [ProjectFiles](../src/components/ProjectFiles.jsx) gives native and fallback
  reads one shared request slot. The newest started read owns the result,
  destination, error and busy state. Superseded completions are ignored even
  if the newer request fails. JSON decoding and [Ware validation](WARE_STEP_1.md)
  precede adoption. Saves and opens exclude one another while writing.
- [App](../src/App.js) advances the existing [publication session](STAGE_2C2B1_GEOMETRY_LIFECYCLE.md)
  synchronously on every accepted open, including a reopen. It replaces the
  entire per-design history, drops pending range and profile transactions,
  clears the error, publishes the accepted design and closes the workspace.
  Session keys recreate inspector inputs, SVG state and project text/file
  controls even when scalar values match. The file owner and main view stay
  outside the keyed inspector. Persisted IDs and file formats are unchanged.
- Callbacks compare their published session with the live session. A draft
  also needs the exact active transaction for Apply, Cancel and dimension
  controls. There is no fallback Apply after a transaction expires. Unmount
  already clears the editor's 120 ms interval and releases its local undo,
  publication and last-valid preview. A delayed preview can only target its
  original workspace.
- [SVGImporter](../src/components/SVGImporter.js) tracks one reader, aborts
  superseded reads and checks reader identity on success and error. A new
  selection, design revision, draft transition or unmount invalidates the read.
  A still-current read uses the latest callback and reports success only after
  acceptance. Import and reset remain undoable edits within the session.
- Failed and cancelled opens leave document, selection, drafts, history,
  session, destination and migration protection intact. Save and Save As keep
  history and session identity. The original migration source remains protected
  after a successful copy. Existing [Step 2B](../WARE_STAGE_2.md#6b--stage-2b-implementation-status)
  rules remain in force, including 100 entries per design, one entry per
  slider gesture or Apply, atomic numeric changes, local draft undo/redo,
  native text shortcuts and exclusion of camera and viewport changes.

## Verification and limits

[DocumentSessionWorkflow](../src/DocumentSessionWorkflow.test.jsx) covers the
three reproductions, different IDs, identical reopen, editing after replacement,
two inactive histories, pending sliders, native key routing, retained draft,
out-of-order reads, import/reset, failed and cancelled loads, save destinations
and protected legacy sources. With no design switcher, the inactive stacks
are seeded through the existing domain operations at the App edit boundary.
[GeometryOwnershipWorkflow](../src/GeometryOwnershipWorkflow.test.jsx) checks
session identity, rejected opens and late publication, Apply and Cancel against
a fresh draft while the unified constructor stays dormant.

- Focused 13 suites, 95 passed. Full `CI=true npm test -- --watchAll=false --runInBand --testTimeout=15000`
  passed 45 suites, 817 tests, one optional local reference skipped.
- Changed-file ESLint passed with four existing App warnings (unused handlers
  and keyboard effect dependencies). Production build passed with those and
  existing svgProfile unused variables. Existing React test act deprecation,
  Browserslist and CRA Babel notices remain. The short-run Jest open-handle
  diagnostic identified the Babel plugin warning timer.
- Whitespace and local document links checked.

## Outstanding real-browser acceptance

These checks remain unperformed. The workflow tests use jsdom, mocked file
handles and a Cylinder stand-in.

- Exercise native picker permissions, cancellation and failed opens. Verify
  Save and Save As destinations on disk, including protection of migrated
  originals and aliases. Check fallback downloads separately.
- Check native undo in numeric and project-name fields, then open a same-ID
  document with matching values. Verify that rejected text, errors and undo
  from the previous document cannot return.
- Exercise slider drags, held keys and profile Apply/Cancel with real input.
  Check that a pending read or draft cannot change a replacement document.

This corrects production session isolation. It leaves same-session rejected
text editing behavior unchanged. Future asynchronous work must retain session
and request checks. Unified geometry and the hardened solver remain inactive.
Performance work and coordinated production activation are still deferred.
