# Ware Step 2A — parametric editing engine

17 December 2026. Extracted and verified on `feature/cup-design-controls`, starting
from `4bf9183`. Step 2B has not begun.

Reviewed `CURRENT_STATE.md`, `WARE_STAGE_2.md`, `docs/WARE_STEP_1.md` and the current
implementation. The audit describes the older single-vessel application; the
current Ware document boundary and dense-profile safeguards remain authoritative.

## Architecture

`src/domain/parameterEditing.js` contains the seven existing parameter rules and
three composable entry points. It imports only mathematical/profile utilities,
not React, Three.js, file operations or document serialization. It generates no
IDs and performs no I/O. Inputs are not mutated.

`src/domain/designProfile.js` selects the existing displayed profile and owns the
unchanged physical-outline comparison previously located in `wareDocument.js`.
A default source yields null; sampled sources retain their original points;
Bezier sources use preserved legacy display samples when present, otherwise derive
samples from the editable curve. The file adapter shares this selection function,
and continues re-exporting `profilesAgree` for compatibility.

Calculated outlines, cavities, meshes, brim capacity, actual usable capacity and
fill height remain outside persisted design data. The existing math utilities
and rendering calculations are unchanged. Numeric edits never move or rewrite
source points, anchors, handles or segment identities.

## Editing API

```js
const intention = {
  type: 'set-parameter',
  designId: 'stable-design-id',
  parameter: 'height',
  value: 120
};

const nextDesign = editDesign(design, intention);
const nextDocument = editDocumentDesign(document, intention);
```

Supported parameter names:

- `height` — mm
- `diameter` — mm
- `targetUsableVolume` — mL; maps to persisted `dimensions.volume`
- `wallThickness` — mm; maps to `dimensions.thickness`
- `rimRadius` — mm
- `fillPercentage` — percent; maps to `dimensions.fillLevel`
- `preserveProfileProportions` — boolean

`editDesign` expects an already validated design and a matching stable target ID.
It returns a new design record with updated dimensions/preferences. Material,
source data and unrelated design fields retain their references. Legacy source
conflict flags are checked at the new physical dimensions: if the flag changes,
only its profile wrapper is copied; both underlying representations remain intact.
This existing diagnostic is not a geometry correction or resolution of the conflict.

`editDocumentDesign` selects by design ID, independent of active selection. It
copies the document shell and design index and replaces only the targeted design.
It neither deep-clones nor validates/recalculates the entire document. Inactive
designs, placements, workspace, units and migration metadata remain shared. The
index copy is O(number of designs); geometry work concerns only the selected target.
Callers must treat structurally shared results as immutable.

Unknown intentions/parameters, mismatched or missing targets, non-finite numeric
values and incorrectly typed locking values throw descriptive errors before any
input can be changed. This is a small action API, not a constraint solver. Full
file/schema validation stays at load/save boundaries; it is not repeated across
all designs for every adjustment.

The lower-level bridge is:

```js
const { dimensions, preferences } = resolveParameterEdit(
  { id: designId, dimensions: currentDimensions, preferences: currentPreferences },
  intention,
  displayedProfilePoints // explicit array for custom profiles, null for default
);
```

It accepts the existing derived outline separately and returns only parameter
records. This avoids storing derived geometry or resampling curves already
available to the UI. Callers must supply the outline belonging to the named design.

## Integration with the current interface

The seven handlers in `App.js` now delegate to this bridge. The component still
owns its current React state and publishes the returned values to the same controls
and renderers. The existing project document supplies stable identity; a new
unsaved project establishes it once on the first edit or save. Subsequent numeric
adjustments do not serialize, clone or validate the whole document.

This is intentionally an incremental adapter: `documentRef` remains the persistence
snapshot, not a new live store. The save adapter reconciles the latest React state
as before, including profiles edited/imported since the last snapshot. Step 2B can
move committed state behind a reducer using `editDocumentDesign`, without copying
the solving rules again.

Reset to default, profile import, profile Apply, view state and appearance remain
on their existing paths; those are not among Step 2A's seven parameter operations.
No new UI, renderer changes, history, multi-object editing or geometry algorithms
were introduced.

## Preserved parameter relationships

| Intention | Default profile | Sampled/Bezier custom profile |
|---|---|---|
| Height | Preserve usable target; solve diameter. Height at least wall + 0.1 mm. | Lock on: derive diameter from source aspect. Lock off: hold diameter. Recalculate usable target, floored at 1 mL. |
| Diameter | Preserve usable target; solve height. Diameter at least 2 × wall + 0.2 mm. | Lock on: derive height from source aspect. Lock off: hold height. Recalculate usable target, floored at 1 mL. |
| Target usable volume | Solve both dimensions at current ratio, subject to existing physical minima. | Scale both dimensions at current ratio using custom cavity solver. |
| Wall thickness | Store wall; solve both dimensions for unchanged usable target. | Same intent, custom solver, irrespective of proportion checkbox. |
| Rim radius | Store rim; solve both dimensions for unchanged usable target. | Same intent, custom solver, irrespective of proportion checkbox. |
| Fill percentage | Floor percentage at 1; solve both dimensions for unchanged usable target. | Same intent, custom solver, irrespective of proportion checkbox. |
| Proportion lock | Store preference only; no default-profile checkbox is exposed. | Turning on restores diameter from source aspect at current height and recalculates target. Turning off changes only preference. |

Wall, rim and fill values remain fixed during height/diameter edits. Numeric edits
retain the source geometry; dimensions determine how it is interpreted physically.
Volume means target **usable** volume. Required brim capacity is target × 100 /
fill percentage, and fill percentage means fraction of cavity volume, not height.
Actual capacity and fill height continue to be calculated independently.

Existing binary searches, 60-iteration solving, solver rounding to 0.01 mm and
profile-aspect rounding remain unchanged. Target recalculation for custom edits
retains its full numeric precision. Controls still round submitted values to two
decimal places and constrain direct number input to their existing ranges:
height/diameter 10–1000 mm, wall 0.1–10 mm, rim 0–10 mm, fill 1–100%, target 1–10,000 mL.

The domain receives those already-normalized UI values. It does not add a second
UI-range clamp or round again. Apart from the original physical minima/fill floor,
out-of-range finite programmatic inputs retain the old handler semantics. API
callers must honour their input contract; this module is not a universal validator
for arbitrary expressions or generated parameter sets.

## Existing inconsistencies retained for deliberate future work

- Custom dimension edits overwrite the usable target with calculated volume;
  default dimension edits hold the target fixed. Explicit target/actual workflows
  must change this deliberately, not as a side effect of extraction.
- Proportion locking uses the source aspect, not an already stretched H/D ratio.
  Enabling it can visibly change diameter and volume; disabling it changes neither.
- Wall/rim/fill/target edits scale both dimensions even when custom proportion
  locking is off. The checkbox is not a general dimension-lock system.
- The 1 mL floor after custom dimension edits can leave target and actual capacity
  unequal. Rounded dimensions also introduce small capacity residuals.
- Solved dimensions can lie outside direct-input control ranges. Custom dimension
  edits do not apply the default cup's wall-dependent dimension minima.
- The low-level fill handler floors at 1, while capacity utilities clamp percentage
  to 1–100. Direct callers passing over 100 can produce state unsuitable for saving;
  the existing interface prevents this. No new clipping policy is introduced.
- Existing solvers assume feasible inputs and do not return structured infeasibility
  diagnostics or bounded failure reasons. The known 220 mL / approximately
  217.28 mL local-reference discrepancy remains unchanged.
- Conflict diagnostics depend on physical scale and may cross the existing
  0.01 mm threshold after dimensions change. Neither representation is discarded.

## Verification

Each operation was extracted and verified in order: height, diameter, target
volume, wall, rim, fill and locking. Fixed reference data was captured from the
original App handlers at `4bf9183` before replacement. The 114 synthetic cases
cover each operation, both lock states, three source fixtures, fractional values,
control boundaries, physical minima and mixed sequences. Expected numbers are not
recomputed with the new engine; comparisons are exact.

Additional domain tests run in a Node environment and explicitly reject imports
of React or Three.js. Frozen inputs establish immutability. Tests verify stable
IDs, fresh Bezier and legacy dual-source handling, reference sharing, inactive
geometry not being accessed, targeting a design independently of selection,
conflict-flag changes and JSON/save-adapter round-trips after mixed edits.

UI regression tests exercise all seven operations through the existing controls,
compare the original numeric results and verify preview restoration and preservation
of an inactive design through save/reopen. The existing Step 0 and 10,000-point
profile regression suites are retained.

Final verification: **21 suites / 253 tests passed**, including the opt-in local
reference, with no skips. Production build succeeds (207.66 kB main JavaScript
gzip, 4.07 kB CSS). Existing unused-variable, Browserslist/CRA dependency and
React test-act warnings remain; no new build warnings were introduced.
`git diff --check` passes. No dependency or schema-version changes were needed.

Changed production files: `src/App.js`, `src/utils/wareDocument.js`; added
`src/domain/parameterEditing.js` and `src/domain/designProfile.js`. Added the domain
and UI regression suites, synthetic reference data/readme and this report.
No renderer, CSS, solver, file-picker or profile-editor implementation changed.

Actual WebGL and native file-dialog checks remain manual; UI tests mock Cylinder's
render boundary and browser file handles. No manufacturing validation is implied.

## Step 2B recommendations — not implemented

Use these explicit intentions as the inputs to a committed-state reducer. Group
continuous slider changes into one transaction with a before/after design snapshot;
commit profile Apply once and keep Cancel/history inside the draft until applied.
Keep selection, camera, pan, zoom and display preferences outside design undo.
Test new-file/open/reset boundaries, redo invalidation and inactive-design isolation
before changing the document/UI ownership arrangement.

The five future capabilities have clear extension points without implementing them:
explicit locks and chosen transformations belong in design intent/policy; drawing
and numerical views should dispatch through the same edit path; expressions should
resolve values upstream rather than storing executable code in these functions;
generators should operate on independent snapshots and explicit targets. Keep
actual measurements derived, preserve the user's source geometry, and make any
future geometry redistribution an explicit choice. Do not reinterpret today's
proportion checkbox as those future constraints.
