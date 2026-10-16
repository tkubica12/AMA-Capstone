# Carbon Harbor implementation evidence

Run: `cbam-20261012`. This is an implemented, technically verified **synthetic
CBAM pilot**, not a certified compliance system. The local application remains
reproducible; the temporary cloud deployment has been destroyed through Terraform.

**Formal Goal Card result: CAPPED, not DONE.** C01-C07 have passing technical
evidence. For that retained build, C08 was blocked on the owner's hands-on
acceptance. C09 cannot pass:
four complete local load runs plus one Azure load run exceeded the frozen
three-run limit. The overrun is recorded, not retroactively waived or hidden.
No further benchmark or paid processing is authorized by that exhausted run.
Independent cloud and temporary-credential cleanup read-backs both passed.

## Subsequent local owner walkthrough / 16 October 2026

The owner personally completed the guided local journey and explicitly accepted
the updated local synthetic demo: persona selection, Finance approval, exact-draft
Declarant approval, one mock registry receipt and downloaded evidence pack.
The accepted UI has named initials avatars, automatic selector dismissal,
persistent action feedback and a four-step declaration workflow. It hides the
unrelated shipment inspector in Declarations, distinguishes recorded approvals
from pending steps, and prevents repeated completed approval/filing clicks.

The retained owner confirmation identifies checkpoint `9f30d2b` plus the exact
deployed UI hashes in
`artifacts\cbam-runs\local-ux-20261016-owner-walkthrough\owner-acceptance.json`.
The live draft reached revision 8 / `FiledSimulated`; its two approval digests
and receipt digest match artifact
`b97d61e35af395f62a581486a6376f13012b368b63a84ca0c431afbc239c9fde`.
Six sources are retained, with one mock effect and zero paid operations.

The updated implementation passed 64 targeted backend/framework/business tests,
an isolated end-to-end browser journey, and a read-only check of the actual
local URL in a fresh Chrome. Browser evidence is retained under
`artifacts\cbam-runs\local-ux-20261016-approval-feedback-final`.
No cloud deployment or full load run was performed.

This is acceptance of a subsequent **local synthetic build**, not retrospective
C08 acceptance for the earlier cloud build, production/legal certification,
independent human segregation of duties, or a waiver of the C09 overrun.
The historical `cbam-20261012` result remains **CAPPED, not DONE**; its records
and counters have not been rewritten.

## What is implemented

The existing UI now has connected Trade, Finance, Evidence, Insights, Alerts and
Declarations views. Trade exposes retained shipment/customs facts and explicitly
unknown vessel positions. Finance separates known charges from incomplete landed
totals. Insights compare the same portfolio under documented assumptions, show
source-backed deltas and provide scenario forecasts, not trained predictions or
measured customer savings. The original framework and Story remain view-only.

The backend uses deterministic six-place fixed-point arithmetic and independent
fixture truth. Source, customs and rule revisions invalidate dependent
calculations and exact-draft approvals. Finance and declarant decisions are
enforced by backend policy, not by hidden buttons or model instructions.

The Azure implementation is not a single workflow container. Independently
deployed API, evidence, calculation and reporting pools exchange work through
Service Bus. Azure SQL atomically commits events, folded state and outbox work;
an inbox deduplicates delivery. Originals are retained in private versioned Blob
Storage. Paid extraction claims are durable, and uncertain mock filing outcomes
are recovered by reading the original idempotency key. Replay makes no AI or
effect calls.

Terraform created all application resources, including Foundry, its pinned
`gpt-4.1-mini` `2025-04-14` deployment, Document Intelligence, private SQL/Blob
networking, the registry, Container Apps, managed identities, queues, Entra
application and delayed budget notification. No existing application resource
was reused.

## Observed technical results

| Check | Observed result | Evidence |
|---|---|---|
| Backend acceptance | 36/36 tests; T01-T32 plus evaluator, fixture, cutoff and SQL identity controls | `final-acceptance.txt`; latest local `acceptance.txt` |
| Existing framework regression | 13/13 model and preview-layout tests | `framework-regression.txt` |
| Reproducible sources | Seeded PDF/XLSX generation, independent oracle, six demonstration imports, eighteen source fixtures, twelve holdouts and a 200-import annual inventory | Generator and fixture manifest |
| Actual local UI commands | Missing-evidence denial, upload/download, customs repair, fake verifier, forecast, operator finance denial, both approvals and one mock receipt | Latest local `browser-controls\browser-controls.json` |
| Actual Azure journey | Six imports; six actual/default comparisons; private SQL, broker, real OCR/model extraction, approvals and one recovered mock receipt | Cloud `journey.json`, `evidence-pack.json` |
| Replay | Nine streams, 82 events; canonical state preserved; zero new AI/effect calls | Cloud `journey.json` and before/after operations |
| Azure extraction holdout | 8/8 clean accepted with correct critical facts/provenance; 4/4 bad detected | Cloud `cloud-holdout.json` |
| Actual Azure UI | Connected persisted trade, finance, provenance/model identity and receipt; no local role switch | Cloud `cloud-browser.json` and four screenshots |
| Queue read-back after proof | Evidence, calculation and reporting each: zero active, scheduled and dead-letter messages | Cloud `queues-readback.json` |
| English HTML | Source and isolated standalone each passed 2,278 browser checks across laptop/projector sizes; eight palettes inspected; offline, no-JS, reduced-motion, print and mobile checks retained | HTML validation reports and contact sheets |

The four bad cloud holdouts produced `MISSING_FIELD`, `EVIDENCE_PERIOD`,
`SOURCE_MISMATCH` and `HOSTILE_DOCUMENT`. This small, known synthetic set is not
a real-world accuracy estimate or proof against arbitrary malicious documents.
The golden arithmetic and accepted critical facts are compared with independent
truth, not with another invocation of the production calculator.

The cloud browser used an actual CLI-issued delegated Entra token. It did
**not** prove a human browser PKCE login or grant human acceptance. Local
role-switch denial tests and cloud cross-importer denial are separate evidence.
The single Azure human is allowed all three pilot roles; independent human
segregation of duties has not been demonstrated.

### Bounded Azure load

The profile submitted 200 recalculations through the real SQL/outbox/Service Bus
path and twenty duplicate deliveries. It observed 200 calculations and 200
persisted reporting projections, with 200 calculation timing samples.

| Metric | Observed result |
|---|---|
| Elapsed to the latest calculation event | 50,495 ms |
| Calculation throughput | 3.960788 calculations/s |
| p95 request-queued to calculation known-at | 49,126 ms |
| p95 broker-enqueued to calculation known-at | 40,673 ms |
| New paid extraction operations during load | 0 |
| New effects during load | 0 |
| Final mock effect count | 1 |

These latencies end at the calculation event's known-at timestamp, **not**
reporting commit, visible UI completion or document-to-declaration completion.
The `p95EndToEndMilliseconds` field in the raw report has that narrower meaning.
The profile excludes OCR/extraction, AIS and registry effects, uses SQL Basic
and at most one replica per pool, and does not establish production capacity.
The importer's SQL transaction guard remains a deliberate serialization point.

Cloud journey HTTP p95 was 682.38 ms across 140 requests. It is HTTP request
latency, not full workflow latency.

### Local load is a different measurement

The latest local profile retained 100,000 unique events across 10,000 streams,
with 10,000 duplicate deliveries: zero lost events, zero duplicate effects and
zero paid calls. It measured 1,218.15 events/s, a 10.61 ms p95 shipment
transaction, and an 8,945.59 ms replay with matching before/after hashes.
It excludes broker and source I/O and runs on this machine's SQLite.
It must not be presented as Azure throughput.

## Repairs made from actual evidence

The first deployed app could not log into private SQL. Contained
managed-identity users were bound to directory object IDs rather than
client/application IDs. The bootstrap now uses client IDs with tested SQL GUID
byte order and refuses to replace an unrelated existing principal. Both
bootstrap completion and actual app-identity login were observed.

The first model extraction safely rejected full-line anchors. Prompt
`evidence-fields-v2` constrains anchors to the supplied bare IDs or null.
Validation requires the matching field label and complete value, rejects
duplicate labels and rejects citing another field as numeric evidence. Known
rejected documents were explicitly resubmitted as new revisions; cumulative
paid counters were preserved. A retiring old worker handled one revision during
deployment, so its known rejection also required an explicit new revision after
the ready worker's build was confirmed. There is no local-parser fallback for
an Azure extraction failure.

Earlier screenshots captured an older UI during a concurrent build. The later
fresh integrated-control and cloud captures supersede those screenshots; they
are not interchangeable evidence.

## Identity, meters and run governance

All four final ready app revisions used this immutable image:

```text
sha256:b58b0efb3954674403d2e5e7231d510b42e0ae83b8575dae75ba458a95e59076
```

`build-identity.json` retains SHA-256 identities of important backend, UI,
fixture, verifier and Terraform sources and locks. This is an **uncommitted
working-tree build**, not a claim that Git HEAD identifies the image. No commit
or push was performed.

The final durable paid-operation counter was **46/60**. Fourteen retained
accepted-document model responses totalled 8,372 prompt and 3,777 completion
tokens. A separately retained diagnostic response used 427/317 tokens.
These response meters exclude rejected/replaced attempts and are **not** the
Azure bill. Reservations still count towards the durable operation cap.

The owner's EUR 2,000 ceiling is unchanged. A resource-group cost query returned
no rows; the platform-managed group's query returned HTTP 429. **Final billed
cost is unknown, not zero, and cannot yet certify financial cap compliance.**
Deletion does not make delayed charges disappear. Budget alerts are delayed
notifications, not a hard spending ceiling.

The full-load run count is independently visible in four local `load.json`
files (`verification-1791821185624`, `verification-1791822505280`,
`verification-1791823539248`, `verification-1791824816078`) plus the Azure
`cloud-load.json`. The frozen card allowed three, not five. The verifier did
not durably enforce that shared run limit; repeated whole-verifier execution
exceeded it. This is a run-governance failure, not a failed business calculation,
and it prevents C09 PASS. Preserve the count and require an owner decision
before another authorized execution; do not reset it or relax the card silently.

| Goal Card check | Result |
|---|---|
| C01 Synthetic contract | PASS |
| C02 Data and evaluator controls | PASS |
| C03 Extraction and arithmetic | PASS |
| C04 Recovery and replay | PASS |
| C05 Revision-bound authority | PASS |
| C06 Shared business truth | PASS |
| C07 Actual Azure slice and measured load | PASS |
| C08 Reproducibility and owner hands-on acceptance | BLOCKED: acceptance NOT_GRANTED |
| C09 Persistent delivery, cleanup and respected caps | FAIL: load-run cap exceeded, despite successful cleanup |

## Cleanup and retained evidence

**Cleanup is confirmed**, with independent read-back at
`2026-10-12T18:12:57.6239905Z`. The reviewed destroy plan contained 61 run-owned
deletions. The first attempt removed seventeen but failed clearing Entra SPA
redirect URIs with a 404. An independent read showed the parent application
still existed and the service principal was absent; that error was not treated
as proof of complete cleanup. A refreshed plan contains only the remaining
forty-four owned deletions. That retry successfully removed the application and
services, but the resource-group safeguard then stopped on two platform-generated
NSGs left outside state.

Both NSGs were inspected: matching run tags, the exact new resource group, and
no subnet or NIC associations. A temporary cleanup-only Terraform definition
imported those two objects. The final reviewed plan removed exactly those NSGs,
the now-empty group and its random name seed. The temporary definition is
retained only in ignored evidence, not in the reusable deployment. No unrelated
resource was imported or removed, and
`prevent_deletion_if_contains_resources = true` remained enabled throughout.
The total managed inventory removed is the original 61 entries plus the two
owned generated NSGs. No manual Azure deletion was substituted for Terraform.

| Independent read-back | Result |
|---|---|
| Terraform state | Empty: 0 resources |
| Application resource group `ch-cbam-20261012-80a717` | Absent |
| Automatically created Container Apps infrastructure group | Absent |
| Active Entra application | Graph `Request_ResourceNotFound` |
| Active Entra service principal | Graph `Request_ResourceNotFound` |
| Run-owned isolated admin CLI and Docker credential directories | Removed; both paths independently absent |

Active directory-object absence is not a claim to purge recycle-bin tombstones.
The cloud URL is no longer a retained demo. Global Azure/Docker profiles and the
user-owned Docker daemon were not modified. Billing remains delayed/unknown.

Evidence root: `artifacts\cbam-runs\cbam-20261012` (ignored, local).
The most recent complete local verifier is
`verification-1791824816078`. Cloud evidence is under `cloud`.
Destruction/import logs are under `artifacts\cbam-runs`.
`cleanup-readback.json` and `credential-cleanup.json` retain the final checks.
State, private Terraform variables and temporary credential configurations
must never be published with these reports.

The reusable [operating guide](README.md), [Terraform procedure](deployment.md)
and [English standalone design](../solution-design/carbon-harbor-design.standalone.html)
remain available after cleanup. The HTML has seven chapters, fourteen cards and
twenty-three presentation surfaces. No PDF file was requested or generated.

## Boundaries before production

Supplier messages, customs interfaces, verifier accreditation, certificate
purchases and filing are simulated or absent. The receipt is explicitly
`SIMULATED-...`. All defaults, prices, effects and business entities are synthetic.
There is no real filing, purchase, ERP, AIS or accredited verifier integration.

Supported rules are the synthetic 2026 PT/ES grey/white clinker and urea/ammonia
contract, not general CBAM coverage. Official classification, prescribed units,
corrected defaults, full allocation equations, verified carbon-price deductions
and legal interpretation need separate review. Application event history and
Blob versioning are not legal WORM retention.

Three moderate dependency advisories remain in the
`mssql -> tedious -> sprintf-js` chain because a fixed release was unavailable
from the approved feed. The pilot is not a clean security audit. OCR page limits
are checked after the paid request, not before it. Capacity, retention, separated
human authority, end-user login and owner hands-on acceptance remain explicit
production/acceptance work, not inferred successes.

The deployed application image is digest-pinned, but the Dockerfile's
`node:24-bookworm-slim` base tag is not. A future rebuild can select a newer base
and is not claimed byte-identical to the verified image.
