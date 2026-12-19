# Stage 2C.1D.1d — Isolated cavity, opening and spill classification

`classifyOrderedCavity(materialResult, options)` consumes the supported 1c result.
It reads the validated material boundary and connectivity, never reconstructs the
exterior or offset, and returns a new section with cavity/opening/spill results.
Exterior and material objects remain shared read-only and unchanged on every
classification outcome. The input's material diagnostics also remain intact;
classification status/diagnostics belong to the new result.

## Physical interpretation and method

This is an upright, rotationally symmetric, hydrostatic **geometric spill basin**.
Gravity is negative y; units are millimetres. Surface tension, trapped air, pouring
history and tilt are not modelled. Capacity remains unavailable.

For one simple material region attached to the axis along one interval, the axis
above the upper attachment is open to the atmosphere. Below the highest material
crest, a path through material from the axis attachment to that crest forms a
barrier from the axis to the horizontal liquid plane. Liquid in the central basin
cannot reach unbounded external space without crossing that barrier or climbing
above that plane. At the crest it can escape. This reasoning depends on the
single-component/axis-attachment topology and rotational symmetry: it is not a
general maximum-height rule for arbitrary meshes, multiple bodies or notched rims.

The classifier walks the existing boundary in reverse from the upper axis
attachment (liquid on the left, material on the right), through interior, terminal
closure and, where necessary, exterior edges. It reaches the first escape crest
and closes the candidate basin horizontally to the axis, then down the symmetry
axis. A unique crest run, unobstructed radial opening, simple positive-area basin
and resolved numerical separation are required. Separate competing crest runs
remain ambiguous rather than choosing which basin or branch to retain.

This identifies material, the accessible basin at incipient spill, and surrounding
unbounded space. The latter is represented by its material-facing edge references,
not a fabricated bounded polygon. External underside recesses are excluded; no
sorting by height/radius or source modification occurs.

## Opening and terminal-rim semantics

`opening.kind = 'basin-opening-at-spill'` describes the circular free-space
aperture of this basin at its escape plane. It is **not** a minimum neck diameter
or a claim that the terminal mouth lies in that plane. The terminal closure's
actual edge references and coordinates are returned separately.

- Cylinder: the horizontal cap's inner edge defines the aperture; spill is at
  the cap height. R32/H60/t3 gives radius29, spill60, interior floor3.
- Outward flare: the normal cap slopes upward inward. Its inner edge is higher
  than the authored terminal, so spill can exceed authored absolute height.
- Inward taper: liquid wets the sloping cap before escaping over its outer edge;
  the lower inner terminal is not the spill plane.
- Returning rim: the liquid-facing path can include the cap and part of the
  authored exterior before reaching the escape crest. The tested return has
  terminal55, highest interior59, spill60 and a basin aperture radius24.

The supplied closure geometry governs classification; the classifier contains no
normal-offset or rim-radius formula. A subdivided cap fixture demonstrates that
future closure treatments can use the same edge/connectivity interface.

## Result and failure contracts

Resolved results include a closed CCW cavity polygon, material-edge provenance,
an axisymmetric opening disc/radial segment, absolute spill height and standing-
relative spill elevation. The existing exterior height measurement is unchanged.
Cavity, opening and spill have separate states. Volume values remain null and
`capacityAvailable` remains false until 1e.

Supported fixtures: straight cylinder, inward/outward tapers, shallow plate,
rounded bowls, recessed foot ring, angular/curved shoulders, narrow-neck bulbous
vessel and a returning rim below maximum height.

Explicitly unresolved cases include competing crest runs, near-level crests,
additional axis contacts, disconnected material/multiple axis attachments,
unsupported connectivity, non-simple basin candidates and numerical ambiguity.
A valid flat disc has supported material but no positive retaining cavity.
Unsupported or ambiguous cavity classification never invalidates its material.

Classification is bounded to 10,000 material edges and 1,000,000 broad-phase pair
visits. Lower limits can be supplied. Default length tolerance is 1e-8 mm; it
never snaps a crest or changes the material. Coordinates whose roundoff exceeds
that tolerance and exhausted budgets return explicit incomplete analysis. The
boundary walk is linear; the existing bounded sweep validates basin topology.

## Before 1e

The geometric basin at spill is resolved; connectivity at arbitrary LOWER liquid
levels is not. Recessed floors and returned rims can create annular sublevel
regions, overhangs, or pockets separated by lower saddles. The result explicitly
reports `fillConnectivity: 'not-classified'` and flags non-monotonic boundaries.
A future fill solver must not treat these as a single height-to-radius graph or
silently count every disconnected slice as filled from the axis.

Recommended 1e sequence: integrate the supported closed basin for geometric brim
capacity, then explicitly classify horizontal sublevel connectivity before fill
height/usable-volume calculations. Agree how disconnected pockets, pouring
history and trapped air should affect product-facing usable capacity; an ideal
geometric capacity and a practical filling model are different quantities.

No volume/fill integration, production rendering, UI, rim changes or manufacturing
export is introduced. The Profile Editor overlay remains the existing raw-offset
and clearance diagnostic. New classification remains isolated and uncommitted
for review.

## Verification

22 targeted tests passed, including analytical cap/crest coordinates, a
1,024-segment sampled bowl, preserved supported material on unresolved cavity
classification, input immutability and a contract-only access test that throws
if source/offset reconstruction data is read. Full suite with a 15-second Jest
timeout: 33 suites / 489 tests passed, one optional client-data test skipped.
Direct lint passed. Production build passed with existing CRA/Browserslist and
App/svgProfile warnings. No production module imports the classifier.

Approved 1c checkpoint: `fdc2658`, pushed to `origin/feature/ordered-profile-geometry`.
The new 1d files remain uncommitted; the pre-existing untracked offset-engine
proposal was not changed or included in either checkpoint.
