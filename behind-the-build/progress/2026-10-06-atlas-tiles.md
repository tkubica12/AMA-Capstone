# Diagnostic: dirty-tile packing changed screen-space shadow sampling

Package:
`.design-workbench\projects\carbon-harbor\implementation\recovery\20261006-atlas-and-tile-diagnostic`.
Status saved **2026-10-06T03:12:28.559Z** sets `accepted:false`, with
`CONFIRMED_DISPOSAL_AND_DIRTY_TILE_DEFECTS_CANDIDATE13_PENDING`.
Published source10 remains unchanged.

The making-of session verified all **382 file entries** and
`package-files.json` SHA-256
`405c19fa14b783a063a743e3695b423ef809d42e0438873d2a9b0e4fa7b0adc2`.
Causal/test findings below are from retained diagnostic/sender, not experiments
independently repeated by this session.

## Cleanup exposed another mechanism

Cleanup-only candidate12 passed reported full 56-frame/twenty-view/lifecycle
checks, but its route image changed **7,933 pixels, maximum delta 17**.
It was held before fresh visual review/publication instead of assuming a
resource-only repair could not affect images.

On **unchanged source10**, a controlled dirty-subset experiment compared all
four tiles with inspector-only rendering. The inspector's atlas placement
moved from y=468 to y=0, changing **7,934 raw pixels**, with exact repeats
within each mode.

Installed PCF rotates its kernel using `gl_FragCoord`, according to the
diagnostic. All 7,933 historical candidate route differences have exactly
matching signed RGBA changes at the same coordinates in this controlled test.
This provides a specific mechanism for **these route differences**: tile
packing changes screen-space shadow sampling.

A 77-pixel residual between raw canvas and composited screenshot is explicitly
qualified in the retained addendum. This finding does **not** explain older
candidate14 differences or Story text-edge nondeterminism. Keep attribution
bound to the tested images rather than claiming all historical differences
are solved.

## Candidate13 and adapter correction remain pending

Candidate13 keeps positions of all visible tiles stable while drawing/copying
only dirty ones. Five raw frames match source10 all-dirty control, and
inspector-only rendering still uses one main and one reflection pass,
according to the sender. Atlas instance-buffer/shadow cleanup is also included.

Initial normal/split DPR1/2 0/12/0 checks passed, but a new test adapter doubled
DPR1 rectangle metadata. The original failed/incorrect adapter evidence remains
retained; a corrected full preview rerun is required before promotion.
Captures/smoke are in progress, not accepted results.

The actual atlas disposal probe remains scoped to **262 buffers plus shadow
resources under a live context**, distinct from preview disposal and permanent
GC/lifetime claims.

## Editorial lesson

**Lifecycle-only change -> unexpected pixels -> hold publication -> unchanged-
source controlled reproduction -> shader sampling mechanism -> stable layout
repair -> correct the test metadata -> integration still pending.**

This is a strong reliability/evidence episode, not another visual-quality
milestone. No fresh candidate acceptance or canonical restart is asserted.
