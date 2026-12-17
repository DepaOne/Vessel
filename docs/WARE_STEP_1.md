# Ware Step 1 — one design document

17 December 2026. Step 1 is complete; Step 2 has not begun.

## Checkpoint proposal

Starting branch: `feature/cup-design-controls`, HEAD
`404b38afeaf1f2169e4babf7c47b16a6f28903a3`.

Proposed pre-Step-1 commit:
`Checkpoint Vessel UI and geometry work with Ware Step 0 baseline`

Scope: the 44 modified/untracked files present at the start of this session:
`public/index.html`, existing changes under `src/` (including the synthetic
Step 0 fixtures and tests), `CURRENT_STATE.md`, and `WARE_STAGE_2.md`.
There were no client files in this set. Dependencies, build outputs, private files
and unrelated files are excluded. No files were staged or committed: the request
was to propose the checkpoint. Nothing was pushed.

A byte-for-byte pre-Step-1 archive and SHA-256 manifest were saved locally at
`/tmp/ware-pre-step1-checkpoint.tar.gz` and
`/tmp/ware-pre-step1-checkpoint.json`. These are temporary recovery aids, not a
substitute for a Git commit. The working tree now contains both the checkpoint
work and Step 1, so committing its entirety would not create the earlier checkpoint.

## Document contract

`src/utils/wareDocument.js` owns the new format, validation, migration and adapters.
The legacy `saveLoad.js` remains intact as a compatibility decoder/encoder used
inside the boundary; application file loading now uses `readProject`.

Ware v1 has:

- `type: "ware-project"`, `version: 1`, stable `id`, `name` and explicit
  `units: { length: "mm", volume: "mL" }`.
- `designs` keyed by stable design IDs. Each contains `id`, `profile`,
  `dimensions`, `material` and `preferences`.
- `placements`: stable IDs, design references and `x/y` positions in mm.
- `workspace`: active placement, existing view preferences and theme.
- Optional migration provenance containing the original type and version.

Multiple designs and placements validate and round-trip today. Only the selected
placement's design is shown and updated by the existing interface; all others
are retained unchanged. No multi-object UI has been introduced.

Dimensions retain the established parameter names and `volumeMode: "usable"`.
`dimensions.volume` is the **target usable capacity**, never calculated brim
capacity. Actual usable capacity, brim capacity and fill height remain derived
using the unchanged utilities. The proportion preference retains its existing
meaning, including different behaviour for height and thickness edits.

Profile representations:

- `default`: preserve the default generator, without storing generated points.
- `sampled`: original ordered point source, without invented handles.
- `bezier`: original anchors/handles with stable IDs and explicit line/cubic
  segments referencing anchor IDs. Existing paired-handle rules determine types.

Newly edited Bezier sources regenerate samples rather than persisting a geometry
cache. Migrated dual-source profiles additionally retain the original
`legacySamples`, an explicit `display: "legacy-samples"` choice and a conflict
flag. This deliberately retains source evidence, not a disposable derived cache.
Both representations survive migration, parameter edits and saving. Apply in the
editor is an explicit source edit and replaces the previous source, as before.

The comparison scales both outlines into current physical dimensions and checks
both directed point-to-segment distances against 0.01 mm, matching existing
parameter resolution. It is a comparison of sampled outlines, not a proof of
continuous-curve or manufacturing equivalence. New files must carry a consistent
conflict flag; incompatible legacy data is preserved and flagged in the existing
file-status UI, with the original displayed samples retained.

No meshes, buffers, thumbnails, calculated cavities or temporary editor drafts
are persisted. Camera orbit and surface-noise roughness remain unsaved, matching
the Step 0 baseline; material roughness is preserved separately.

## Validation and legacy defaults

Known legacy formats are `vessel-project` integer versions 1–6. Older Vessel
loaders reject the distinct new type. Other/future versions are rejected.
Legacy profiles must be valid nondegenerate point arrays, with valid editable
anchors when supplied; malformed handles are rejected rather than silently lost.

Missing legacy fields retain the existing decoder's defaults:
H100 mm, D110 mm, wall1 mm, fill90%, rim0, stored volume1000 mL; unless
`volumeMode` is `usable`, stored volume is treated as brim target and multiplied
by fill percentage. Missing proportion lock and lock-right default true; missing
mirror defaults false, matching the legacy loader. View defaults to 3D, zoom1,
wireframe (or surface for old showMesh=true), annotations off, viewport null.
Material defaults are opacity0.8, metalness0.1, roughness0.8, flatShading=false;
theme defaults to #363636. Missing editor preferences use the migrated profile
preferences. Defaults do not excuse malformed supplied numeric values, flags,
colours or handles.

New documents require explicit fields, finite positive dimensions/target, valid
fill/rim/material ranges, valid profiles, unique identities within their scopes,
valid segment endpoints/types, valid placements and a valid active selection.
Unexpected fields are rejected rather than accidentally persisting renderer state.
The schema currently limits sampled sources to 10,000 points and Bezier sources
to 1,000 anchors. This is structural validation, not certification that a wall
offset is manufacturable or a requested capacity is achievable.

## Save protection and failure handling

A migrated open sets a session-level Save As requirement and protects the source
file handle/name. Even Save opens the destination picker, suggesting a `-ware`
filename. Before requesting a writable stream, native handles are checked with
`isSameEntry`; selecting an alias of the original is rejected. Without identity
comparison, matching names are conservatively rejected. Source protection remains
active after successful saving to another destination for the rest of that open
session, including subsequent Save As actions.

Only successful stream write **and close** adopt the new destination/name and
clear the Save As requirement. Write/close failures abort the stream where possible.
Load validation completes before replacing application state or its destination.
Cancellation and failures retain current work. Existing Ware files save normally.

Fallback downloads use a distinct suggested filename. Browser downloads provide
no handle or reliable completion/overwrite acknowledgement; the migration
requirement is retained. The application cannot stop a user manually choosing
an old destination in the browser/OS download interface. Native picker behaviour
still needs a real-browser smoke check; mocks establish the application contract.

## Changes and verification

Step 1 modifications relative to the local checkpoint:

- `src/App.js`: document adapter/ref at save/load; identity metadata on profile Apply.
- `src/utils/editableProfile.js`: retain anchor IDs when fitting editor coordinates.
- `src/components/ProjectFiles.jsx`: Ware loading, conflict status and save protection.
- `src/Step0Baseline.test.jsx`: retain behavioural assertions while reading saved
  geometry through the new document adapter; ignore added identity metadata when
  comparing legacy handle coordinates.
- `src/components/ProjectFiles.test.jsx`: existing-file overwrite tests now use Ware.

Added `src/utils/wareDocument.js`, `src/utils/wareDocument.test.js`,
`src/components/ProjectFilesMigration.test.jsx`, and this report.
All other pre-existing files were unchanged relative to the checkpoint archive.
No CSS, geometry solver, renderer, dependency or client-project changes.

Final verification: **17 suites / 110 tests passed**, including the opt-in,
read-only local reference. Production build succeeds; existing CRA/Babel,
Browserslist, unused-variable and test act-deprecation warnings remain.
A build initially caught the older ESLint configuration not recognising the
standard globalThis builtin; an explicit global declaration resolved it.
`git diff --check` passes. Tests cover:

- All three fixtures and the local reference through the new format.
- Legacy versions/defaults and rejection of malformed/unsupported documents.
- Exact source/handle/dimension preservation and unchanged parameter behaviour.
- Conflicting sources, stable identity, editor fitting/insertion, and multiple
  designs without inactive-design loss.
- Forced Save As, original/alias rejection before writing, cancellation,
  write/close failures, malformed load, normal Ware saving and download naming.

No client data was added to the repository. Actual WebGL output, browser picker
permissions, disk-level behaviour, slicer validation and physical trials remain
manual checks. The existing 220 mL target versus approximately 217.28 mL actual
usable-capacity discrepancy remains unchanged and unresolved.

## Step 2 recommendation

Extract the current height rule first into a pure edit function targeting a stable
design ID. Cover default/custom and proportion-lock distinctions with the existing
baseline fixtures, then extract diameter, volume, wall, rim and fill individually.
Do not combine extraction with solving corrections. Document unsatisfied constraints
separately before changing how they behave.

After each rule is proven equivalent, move committed edits behind a reducer and
transaction history. Group one drag into one undo entry; Apply commits one profile
transaction, Cancel commits none, and draft undo remains local. Keep viewport,
selection and camera changes outside design history. Preserve the stable source
IDs and migration data established here. Test inactive-design isolation before
introducing any multi-object interface in Step 3.
