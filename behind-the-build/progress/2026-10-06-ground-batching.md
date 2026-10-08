# Diagnostic: fewer draw calls, explicit disposal, integration still pending

Package:
`.design-workbench\projects\carbon-harbor\implementation\recovery\20261006-ground-batching-diagnostic`.
Status saved **2026-10-05T22:58:51.281Z** sets `accepted:false` and
`productionChanged:false`.

The making-of session verified all **116 inventoried files** and
`package-files.json` SHA-256
`7deffc9bcf292076cb9c01c5c79b49583ed9a520b3dad5bba68c2310234883c7`.
Measurements below are attributed to retained evidence/sender, not this
session's independently repeated tests.

## A narrower optimization hypothesis

Original flat terminal planes, 70/73 per port, become four batches per port.
Reported actual draw calls decrease:

| View | Control | Candidate | Approximate reduction |
|---|---:|---:|---:|
| Installation | 1,463-1,464 | 1,277 | 13% |
| Story | 658-659 | 576 | 12.5% |
| Route | 324 | 324 | None |

Named geometry hashes, support checks and ten actual ground configurations
remain retained. Eighteen native/six full images and six exact within-build
repeats do **not** imply cross-build pixel equality: five of nine raw candidate
frames differ by small retained pixel sets, maximum channel delta 31.

A fresh sixteen-image critic records a visual tie, no confident regression
and `conceptIntentReached:false`. Original JSON, packet, mapping and references
remain preserved. Small differences are not declared harmless or used to
explain older unrelated changes.

## Actual resource observation, carefully scoped

The real `MiniatureViews` probe reports control **438/438 instance buffers still
live immediately after dispose** versus patched **458/458 deleted**, including
twenty new buffers, without context loss.

This is immediate explicit-disposal evidence. The test holds buffer handles;
it does not establish a permanent GC/lifetime leak. Do not inflate a concrete
resource-lifecycle defect into an unmeasured long-term memory claim.

## Draw-call reduction did not prove comfortable motion

Thirty-six ABC-CBA trials are retained. In the second set, without concurrent
critic work, installation p95 pairs were baseline **50.1/83.3 ms**, coastal
**66.8/83.1 ms** and batched candidate **66.8/67.1 ms**. Route was approximately
83.3 ms across candidates; Story approximately 50 ms. First adverse route
observations remain retained.

These are partial cost findings with host/order variability, not stable
performance parity or human comfort. Lower draw calls alone cannot pass
end-to-end acceptance.

## Next gate and editorial position

All 21 production files and published receiving-hold remain unchanged according
to the sender. No promotion, full 56-frame validation, twenty-view integration
or fresh integrated judgment has occurred in this diagnostic.

The next reported step is a complete bound candidate with full capture,
lifecycle, smoke and integrated critique, rather than another microbenchmark.
The reported 42-file candidate effective-manifest identity is
`4e40258a7be6fa8f1aee32ab249b27ab2b2c5b5fc595a870deb21249e9d4d09b`;
keep it distinct from the archive manifest verified above.

Editorial sequence: stage evidence -> targeted flat-geometry batching ->
measured draw-call reduction -> immediate disposal repair -> uncertain pacing
-> integration gate pending. This is not yet the next published milestone.
