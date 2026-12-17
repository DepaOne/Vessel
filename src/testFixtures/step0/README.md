# Ware Step 0 baseline — 17 December 2026

## Scope and preservation

Reviewed CURRENT_STATE.md and WARE_STAGE_2.md in full against the working code.
Branch: `feature/cup-design-controls`; HEAD: `404b38afeaf1f2169e4babf7c47b16a6f28903a3`.
The starting tree had 24 modified tracked files and 15 untracked files: existing UI,
geometry, persistence, tests and the two planning documents. All were retained.
No application, dependency, existing test or planning-document changes; no commit,
reset or stash. This directory and `src/Step0Baseline.test.jsx` are the additions.

Fixtures are synthetic, not Skinny Dip designs:

- `default.json`: v6, straight default cup, H100 / D80 / wall2 mm, no rim,
  90% fill; target independently calculated from the cylindrical cavity.
- `editable.json`: v6, three anchors including a cubic wall with two handles;
  stored samples agree with the curve. H100 / D80 / wall2 mm, 90% fill.
  Target is computed with the current custom-capacity implementation, not a
  claim of independently validated physical capacity.
- `legacy.json`: v1, three sampled points and no editor model. Stored brim target
  300 mL becomes usable target 240 mL at 80%. This tests legacy interpretation;
  the legacy target is not assumed consistent with its dimensions.

A read-only temporary copy of the locally available file
`vessel-2026-12-12T22-01-50-936Z.json` was also checked. This is the reference from
the earlier screenshot, not independently confirmed to be named Skinny Dip.
It is v5, H60.43 / D83.3 / wall2.5 / rim1.7 mm, target220 mL, fill90%, 720 samples,
no editable anchors. No client data is included here. Optional local coverage:

```sh
WARE_BASELINE_PROJECT=/path/to/read-only-copy.json CI=true npm test -- --watchAll=false --runInBand
```

Without that environment variable, only the client-reference test is skipped.

## Verification

Before: **14 suites / 50 tests passed**. Production build succeeded, main JS
203.53 kB gzip and CSS 4.07 kB. Matches the audit's baseline.
After: **15 suites / 63 tests passed**, including the optional local-reference
check. Production build succeeded with the same bundle sizes and hashes.

Warnings: React Testing Library's deprecated ReactDOMTestUtils.act usage;
Browserslist's outdated caniuse-lite; CRA Babel preset's undeclared private-property
plugin dependency; existing unused variables in App, SVGImporter and svgProfile.
The build did not reproduce the audit's hook-dependency warnings. Jest briefly
reported its delayed-exit diagnostic on the focused run and then exited normally;
no forceExit was used. Dependencies and warnings were not changed in Step 0.

New coverage: fixture opening and JSON round-trip; height followed by thickness
edits for default, editable locked/unlocked and sampled locked/unlocked vessels;
real SVG section changes and exact section restoration; unchanged source samples
and saved handles; loaded Bezier Clear/Cancel and Apply/save/reopen/editor reopening;
independent cylinder and taper cavity capacity and fill-height formulae. Existing
editor and ProjectFiles tests continue covering additional editing/file flows.

Tolerances: file/source round-trips use exact equality; fixture sampling agrees to
10 decimal places. Analytical cavity capacity (mL) and fill height (mm) agree to
8 decimal places, permitting floating-point arithmetic only. Solvers round each
output dimension to 0.01 mm; these modest fixtures permit 0.2 mL propagated
capacity error and 0.0002 dimension-ratio error. These are fixture-specific
regression tolerances, not manufacturing accuracy guarantees.

## Edit trace and current constraints

Inputs in SliderWithInput invoke App.updateDiameterFromHeight / updateThickness.
Default solving uses vesselCapacity; custom solving uses customProfileCapacity.
App then calculates brim capacity and a cumulative-volume fill height. Its volume
input is a target usable volume, while displayed capacity is derived. Fill percent
is percentage of cavity volume, not percentage of height.

ContainerSVG constructs the section using createDefaultCupProfile.points or
getCustomProfileInterior.latheProfile. Cylinder uses the same default profile or
createCustomCupLatheProfile, validates points, caps density at 400 points, then
builds a 64-segment LatheGeometry, translating it by -height/2. Surface noise is a
later renderer operation. App.getProject -> serializeProject -> ProjectFiles
writes JSON; opening parses/deserializes before App.loadProject replaces state.

The integration tests exercise the real input handlers, solvers, SVG, editor and
file component, capturing Cylinder props at the renderer boundary. This is not a
WebGL end-to-end test. Source inspection traces the remaining renderer path.

| Design | Height edit to 120 mm | Thickness edit to 3 mm afterwards |
|---|---|---|
| Default | Target stays 400.115754 mL; D becomes 73.26 mm | Target stays fixed; H122.54 / D74.81 |
| Editable, lock on | D102.93; target recalculated to 704.487985 mL | Target stays fixed; H122.09 / D104.73 |
| Editable, lock off | D stays 80; target becomes 415.522078 mL | Target stays fixed; H122.56 / D81.71 |
| Sampled, lock on | D96; target becomes 481.144011 mL | Target stays fixed; H122.12 / D97.69 |
| Sampled, lock off | D stays 80; target becomes 327.450406 mL | Target stays fixed; H122.51 / D81.67 |

Height edits leave wall, rim, fill percentage and profile source unchanged.
Custom lock-on uses the *source* aspect ratio; it does not necessarily preserve
an already stretched saved H/D ratio. Lock-off keeps diameter fixed. Thickness
edits scale both dimensions at their current ratio, with fixed target, fill and
rim, regardless of the custom proportion checkbox. The default has no proportion
checkbox. Capacity-target edits likewise scale both dimensions. This distinction
must survive extraction before deliberate constraint changes are introduced.

Cancel removes the draft without changing the committed vessel. Apply resamples
and normalizes curves, fits diameter to profile aspect and recalculates usable
volume; it is not a promise that an untouched draft is numerically identical.
Handles persist through save/reopen; editor coordinates are fitted to the current
physical dimensions when reopened. Legacy point-only sources cannot recover handles.

## Concerns, not regression requirements

1. The real local reference preserves file data but currently computes brim
   241.425116 mL / usable217.282604 mL against target220. The discrepancy predates
   this work. No test asserts it as correct. Establish a trusted reference before
   changing wall/rim algorithms or declaring manufacturing accuracy.
2. Repeated-height radii collapse to their maximum in custom wall construction;
   concave offsets may cross. SVG uses the full section while the renderer can
   decimate it. Source preservation, rendered equivalence and printable validity
   need separate checks. No manifold, slicer or physical-print proof exists here.
3. Loader accepts any numeric version and does not fully validate dimensions or
   sampled data. Invalid editor handles are silently dropped. Step 1 must reject
   unsupported/future formats and structural errors before replacing state.
4. Files may carry both curves and samples. They are currently unverified against
   one another. Compare reconstructed outlines in physical coordinates with a
   documented geometric tolerance, not raw arrays or sample counts. Keep original
   representations and flag conflicts; do not silently select the curves.
5. App's geometric surface-noise roughness is not saved (material roughness is).
   Camera orbit is also not persisted. Define workspace persistence explicitly;
   these are existing omissions, not reasons to alter behaviour during migration.
6. Native Save currently reuses an opened handle, including legacy files. An
   upgraded document must retain a migration flag through open/save and require a
   fresh Save As before that handle can be used. Failed import/save must leave the
   current document and destination intact.
7. Stable anchor/segment identity is absent. The audit's illustrative meshRef
   should not become persisted geometry: Stage 2's derived-data boundary is better.
   Renderer reuse already exists; scene/controls still rebuild on many changes.
   Refactor those lifetimes later, measuring rebuilds and orbit preservation.

## Proposed Step 1 — not implemented

Introduce a small versioned document module and strict migration/serialization
boundary around one design and one placement. Use stable project/design/placement
IDs, explicit mm/mL units and distinct default/Bezier/sampled source variants.
Retain legacy provenance and conflicting data without feeding ambiguous new
geometry into the current application. Make target/actual/brim semantics explicit;
keep calculations derived, and preserve legacy solving results.

Use an adapter between that document and today's component props; keep the same
UI and existing handlers. Do not simultaneously rewrite solvers, add history,
move to a new renderer or introduce multi-design UI. Store/reuse IDs across saves;
add anchor IDs without altering coordinates or losing handles, and derive segment
types from the current paired-handle rule. Define workspace fields separately from
future design history, while retaining existing persisted preferences.

Test all three synthetic sources and the opt-in local reference through migration
and round-trip; test incompatible curve/sample pairs, missing/invalid coordinates,
unsupported versions, invalid references and malformed JSON. Assert failure leaves
current work untouched. Test first upgraded native Save invokes Save As, cancellation
preserves the original handle/document, and only successful writing adopts the new
handle. Browser fallback should likewise produce a distinct upgraded filename.

Discuss schema identity, conflict representation and strict-versus-legacy defaults
before broadening migration. The architecture direction is sound; two independent
beakers with reliable recovery remains the right first product milestone.

Manual checks still outstanding: real browser picker permissions/cancellation and
filesystem writes, actual WebGL/camera/technical shading, perceived two-pane scale,
touch gestures, client confirmation of Skinny Dip identity/reference capacity,
complex ledges/concavities/heavy rims, mesh validity and physical manufacturing.
Step 1 has not begun.
