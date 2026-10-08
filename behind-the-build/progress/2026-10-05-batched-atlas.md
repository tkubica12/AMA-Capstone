# Supplemental checkpoint: batched atlas and model previews

## Evidence identity and scope

Retained package:
`.design-workbench\projects\carbon-harbor\implementation\recovery\20261005-batched-atlas`.
The status record is saved at **2026-10-05T08:58:55.807Z**, names source build
`six-hour-04-batch-loss` and explicitly sets `accepted:false`.

The making-of session rechecked the original run: **CAPPED / ELAPSED_LIMIT**.
This package is another user-directed supplemental development checkpoint,
not cycle seven, a resumed canonical run or an acceptance result.

The package includes `snapshot`, `captures`, `evidence`, `smoke`, retained
`attempts`, `status.json` and `component-critique.json`.
`captures\captures.json` records **56 actual image files**, including all
27 frozen frames and native-resolution inventory. The making-of session
verified **every image SHA-256** against the capture report. The retained
motion video is present at `evidence\recovery-motion.webm`.

Capture metadata records frame/scenario identity, camera, selection, time,
viewport, actual pixels, renderer/DPR and capture timestamps. These are actual
runtime images, not re-rendered concept artwork. This check establishes image
integrity, not visual acceptance or independent execution of the tests.

## Reported implementation changes

The status record describes bounded folded terrain, screen-space trade routes,
full-size coast-fitting ports, native-resolution render-all/copy-all inset
tiles and persistent explicit preview context-loss handling.

Reported preview checks cover a real shared renderer, changing model pixels,
deterministic repetition, pause/reduced-motion behavior, resizing, entity
binding, hidden/offscreen suspension, opaque Story claims, disposal, bounded
fallback and explicit preview stopping on context loss. The status also
reports twenty smoke views. These are supplemental checks, not a canonical
26-guard cycle evaluation.

## Performance observations, not an acceptance claim

| Scenario | Renderer DPR | Browser-frame p95 | Maximum |
|---|---:|---:|---:|
| Reverse installation | 1 | 16.7 ms | 208.2 ms |
| Route simulation | 1 | 25.2 ms | 99.7 ms |
| Reverse installation | 2 | 16.3 ms | 33.3 ms |
| Route simulation | 2 | 33.6 ms | 33.9 ms |

These values come from the retained status record. Timing varies on the shared
host; moving routes with previews remain slower at DPR2. Do not hide maximum
stalls behind a favorable p95, equate browser-frame timing with application
FPS, or interpret different DPR samples as a controlled universal benchmark.
Neither comfort nor performance acceptance has been established.

## An asynchronous test-adapter failure was retained

The failed attempt lives at `attempts\smoke-unawaited-capture`. According to
the status record, a test's `page.evaluate` did not return its asynchronous
capture promise. The exact unchanged artifact passed after repairing the
adapter, with the failed screenshot retained.

Editorial treatment: **incorrect evidence synchronization -> failed capture ->
adapter correction -> unchanged-build rerun**. Do not count it as an improved
application version or erase it because the repaired test passed.

## Component criticism is not integrated-build judgment

`component-critique.json` explicitly reviews anonymized **PoC** candidates:
14 actual overview/Story/ship images and supplied visual references, not the
integrated retained checkpoint.

It supplies qualitative ordering and concrete findings rather than a canonical
acceptance score. The reviewer notes near-ties and framing limitations; one
pair's Story images was pixel-identical, so no Story improvement was invented.
A smaller reference derivative resolved an initial viewer size limitation,
while the native oversized original remained uninspected.

This is a useful visual-experiment chapter alongside the main implementation
sequence, but must not be attached to the integrated build as its independent
PASS or score. Terrain and industrial/vessel craft remain below the approved
intent, and no hands-on approval is recorded.

## Later editorial selection

Use the fixed `calibration-world-overview` capture as the overview candidate
for this supplemental checkpoint, and retain close-ups/Story images as
supporting views. Keep the chapter boundary after the capped six-cycle run.
Do not call all supplemental candidates cycles or draw one numerical quality
curve across incompatible component and canonical reviews.

The framework session reports work continuing under separate user direction
until **15:00 CEST on 2026-10-05**. This development horizon is not an extension
of the original frozen run's deadline.

Local convenience gallery: `http://127.0.0.1:50750/`.
Retained executable:
`http://127.0.0.1:50750/snapshots/20261005-batched-atlas/index.html`.
Video: `http://127.0.0.1:50750/watch/20261005-batched-atlas`.
Repository evidence, not these process-dependent URLs, is the durable source.
