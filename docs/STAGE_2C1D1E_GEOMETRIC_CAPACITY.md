# Stage 2C.1e — Geometric Capacity

**Status:** Implemented as a pure consumer of the committed 1c/1d contracts.

## Contract

`calculateOrderedCavityCapacity(classification, options)` consumes only:

- A `resolved` 1d classification result.
- A supported closed CCW cavity polygon in physical millimetres.
- A resolved `basin-opening-at-spill` and physical spill height.

It does not read or reconstruct from source exterior points, raw offsets, material profile snapshots or terminal endpoint data. Input geometry and classification remain unchanged. The result is a new object with a copied section, resolved brim capacity, optional sublevel geometric volume and diagnostics.

Unresolved classification, unavailable material/cavity/opening/spill contracts, malformed boundaries, numerical ambiguity or exhausted work budgets produce null capacity values and explicit non-resolved states. Exterior, material and cavity snapshots remain intact.

## Integration method

The cavity boundary is a validated ordered polygon. Its vertex elevations partition the integration range into slabs. Within one slab, no polygon vertex occurs, so each crossing edge is linear as a function of height.

At the slab midpoint, all active non-horizontal boundary edges are intersected with the horizontal line and sorted by radius. Even/odd crossing pairs identify every cavity interval, including multiple radial intervals in a non-monotone slice.

For one radial interval `[rL(y), rR(y)]`, the revolved cross-sectional area is:

```text
A(y) = pi * (rR(y)^2 - rL(y)^2)
```

Both radii are linear within the slab, so `A(y)` is quadratic. Composite Simpson integration over that single slab is exact for the polygonal representation. The implementation factors the integrand as `(rR-rL)*(rR+rL)` to reduce cancellation for thin intervals, and uses compensated summation across interval/slab contributions.

The summed volume is in mm^3 and is converted to mL by division by 1000. No curve resampling or height-to-single-radius approximation is introduced.

A sweep of edge start/end events maintains active crossings between consecutive vertex elevations. Slice visits and bands are bounded; exhausted work returns `incomplete` rather than an estimate.

## Fill-height volume

`options.fillHeight` is an absolute physical y coordinate. The requested height is bounded to the cavity floor/spill interval and the returned fill record reports both requested and used heights plus whether clamping occurred.

This is geometric volume below a horizontal plane within the classified spill basin. The 1d classifier intentionally leaves lower-level fill connectivity, air trapping and filling history unclassified, so this value is not a product-facing usable-volume claim for separated sublevel pockets.

## Scope and limitations

- Capacity is geometric brim volume at the classified gravity spill threshold.
- `usableMl` remains null; fill percentage and design parameter solving are not added.
- Multiple radial intervals are integrated using polygon parity.
- Multiple cavity rings, unclassified openings/spill, negative radii, malformed connectivity and unresolved numerical budgets do not produce a capacity.
- The 1d contract currently supports one simple classified basin; this module does not resolve loops, cavity branches or disconnected components.
- Existing material/exterior/classifier behavior, renderer, profile editor and persisted data are unchanged.

## Regression Coverage

Analytical fixtures cover cylinder, cone, frustum, piecewise-linear bowl, plate and stepped recessed floor. Additional cases cover multiple radial intervals, returning rim with terminal/max/spill heights distinct, fill monotonicity and spill agreement, unit conversion, unresolved states, immutable input, integration budgets and a 1,025-sample bowl.
