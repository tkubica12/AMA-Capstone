# Diagnostic: measure the pipeline and the observer

Package:
`.design-workbench\projects\carbon-harbor\implementation\recovery\20261006-stage-profile-diagnostic`.
Status saved **2026-10-05T22:34:30.045Z** sets `accepted:false` and
`productionChanged:false`.

The making-of session verified all **161 inventoried files** and
`package-files.json` SHA-256
`2f20c19c6a036c73295019685e0ff2dec151f4926d69c205b51b485389984852`.
The following measurements are from the sender/retained diagnostic, not
independently repeated profiling by this session.

## From blind batching to stage evidence

Reported coverage includes 48 moving trials with GPU and CPU-only observers,
54 raw native plus eighteen full captures and eighteen exact repeats.
Thirty-six instrumented/control sample comparisons and twenty-seven
candidate/historical comparisons match. These are sampled noninterference
checks, not full 56-frame integration or acceptance.

Small **140x156-pixel cards** still submit **216-311 draw calls each**, with
approximately **5-12 ms host submission** versus **0.39-0.65 ms measured GPU**
per card. Story main GPU observations are **14.03-14.65 ms for source07**
versus **16.40-16.52 ms for the coastal candidate**.

Story copy CPU time is short, approximately **0.23-0.27 ms**, but copy/
compositor GPU cost is not attributed by these stage queries. Do not conclude
that copying is free, everything is CPU-bound or all frame cost is accounted
for. `stage-summary.json` separates same-ID small/large viewports; do not
aggregate them as equivalent workloads.

## Measuring can change the result

The observer often worsens cadence. Shared-host variability prevents a clean
causal-overhead claim or a pure-CPU diagnosis. Supported normal Edge trials
report zero disjoint/skipped queries and deletion of all **9,122 GPU queries**;
that verifies reported lifecycle discipline, not human comfort.

Original adapters, failed CRLF preflight, four test TAP records and eight
artifact inventories are retained. No image critic, full integration or
production optimization occurred. All 21 source files and the published
receiving-hold build remain unchanged according to the sender.

## Next hypothesis, not an achieved result

The next reported bounded test is batching equivalent **original flat ground
markings**, without reducing detail or DPR. Graded, named and support geometry
must remain intact.

Editorial lesson: **measure individual stages -> retain unattributed costs ->
check observer effects -> formulate a narrower hypothesis**.
Do not narrate the profiling itself as faster software or promote a diagnostic
into another accepted overview milestone.
