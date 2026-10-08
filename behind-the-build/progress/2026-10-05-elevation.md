# Supplemental checkpoint: geography became terrain data

## Identity and scope

Retained package:
`.design-workbench\projects\carbon-harbor\implementation\recovery\20261005-elevation`.
The status identifies `six-hour-11-elevation`, saved
**2026-10-05T11:02:25.810Z**, with `accepted:false`.

The making-of session read that status, verified all **56 capture image hashes**
and confirmed the original run remains **CAPPED**. Exact deployment, video,
source data, experiments and critique are retained. This is supplemental
development, not a new canonical acceptance cycle.

## Why this belongs in the main story

The design phase introduced comparison against real maps to catch invented
geography. This implementation checkpoint advances that idea from **external
checking evidence** to **source-backed terrain generation**.

Coarse geographically sourced relief replaces procedural folded hills. A
validated offline bilinear elevation sampler is shared by Node and browser.
The status records 99 original Mapzen zoom-5 Terrarium PNGs and response
headers; every tile header identifies **NOAA ETOPO1**. Preserve that precise
attribution rather than calling the dataset surveyed geometry or unspecified
"real maps".

The terrain is deliberately modified: negative heights clamped, light
low-pass filtering, vertical exaggeration and an unchanged two-unit cap.
It makes no surveyed-site or water-depth claim. Recorded derived terrain hash:
`b705f719e84971e03c7b255b6fcd740df3c195f9f94757d3226a71dffa0938d6`.

The making-of session has not independently checked all 99 tile headers or
recomputed the derived terrain. Source retention and attribution above are
from the package's status and sender, distinct from the verified capture hashes.

## A bounded experiment, not unlimited geometry

| Candidate/experiment | Retained result |
|---|---|
| Unsmooth DEM | 747,265 triangles exceeded the conservative 600,000-triangle ceiling; ceiling not relaxed |
| Heavily smoothed alternative | 218,101 triangles; captured but rejected for flattening relief |
| Lightly smoothed adopted terrain | Preferred in fresh blinded component criticism; status records exact prototype byte match |
| Water-normal paired-cost diagnostic | Timed out before first observation; no performance conclusion |

The sender calls the preferred prototype PoC03; the anonymized critique labels
it A. Preserve the mapping rather than treating these as different candidates.
The component comparison preferred this terrain with high confidence, but
**did not establish an integrated canonical score or human acceptance**.

This makes a strong supplemental visual sequence:
procedural terrain -> unsmooth budget failure -> over-smoothed flattening ->
lightly smoothed source-backed relief. Pair actual images later; do not infer
appearance from triangle counts alone.

## Verification coverage and observed limits

The status reports 26 unit tests, twenty smoke views and sixteen preview
lifecycle checks. These counts must not be confused with the original run's
26 canonical numerical guards. The capture set includes all 27 frozen frames
plus native-resolution inventory.

Reported browser-frame p95 for moving-route observations is **25 ms at DPR1**
and **41.4 ms at DPR2**, with maxima 25.4/41.8 ms. Shared-host timing is not a
controlled cross-build benchmark or proof of comfort.

Remaining reported limitations include blunt coastal shoulders, stylized
quay/land contacts, the paused Evidence-layer simulation hiding its journey
line and water glare near the destination. Candidate12 is testing those
visibility/glare issues but is **not part of this snapshot or a published
result** at this checkpoint.

## Editorial use

Connect this chapter to the original human geography feedback and the
Natural Earth-based design checks. Explain that external evidence can either
check an output or become a deterministic implementation input; those are
different interventions.

Use the fixed overview for the supplemental progress strip and native
terrain/installation crops to show the relief change. Label public source,
illustrative processing and remaining defects beside the comparison.

Local executable:
`http://127.0.0.1:50750/snapshots/20261005-elevation/index.html`.
Local video:
`http://127.0.0.1:50750/watch/20261005-elevation`.
The package, not these local endpoints, is the durable source.
