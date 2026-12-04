# Verification

## Revision 2026-12-03: Live Azure rollout (scale-to-zero through 2026-12-18), OpenTelemetry, Barnacle/Albatross read-only roles, unstructured eval, screenshots & PDFs

Status: **deployed and verified live in `ch-harbor-1029-d9e41e` (Sweden Central); no automatic deletion; active through `2026-12-18T23:59:59Z`.**  
Immutable image: `chharbor1029d9e41e.azurecr.io/carbon-harbor@sha256:6dc6a43502354497db96b87b2d1ce65d3bdfa1da7344a483464c79a75600b1a4` (ACR run `dta`, tag `dec03-20261203201338`).

| Check | Result |
|---|---|
| Live Azure deployment (`ch-harbor-1029-d9e41e`) | All 3 Container Apps (`api` `0–1` with 300 s cooldown HTTP scaler, `business` `0–1`, `execution` `0–2`) and both jobs (`bootstrap`, `ledger`) updated to immutable image `@sha256:6dc6a435...`, `CBAM_EXPIRES_AT=2026-12-18T23:59:59Z` and RG tag updated. Live probes verified: `GET /healthz`, `/readyz` and `/api/config` return `200` with W3C `X-Trace-Id` header and `expiresAt=2026-12-18T23:59:59Z`. |
| OpenTelemetry & Application Insights (`carbon_harbor/telemetry.py`, `infra/cbam`) | Created workspace-based Application Insights `ch-harbor-1029-d9e41e`, granted `Monitoring Metrics Publisher` to all 4 role identities (`api`, `business`, `execution`, `audit`), and wired `APPLICATIONINSIGHTS_CONNECTION_STRING` across all roles. W3C `traceparent` propagation, metrics and JSON logs covered by `tests/test_telemetry.py`. |
| Read-only Digital Worker roles (`auth.py`, `api.py`) | Added `importer-a.compliance_reader` (**Barnacle**, Agent User OID `5a0901d4-87a8-4e1d-9eb7-f64a161602d9`) and `importer-a.growth_reader` (**Albatross**, Agent User OID `a6f92282-7e61-47e7-9ac6-c4a87856e1df`) to `ENTRA_PERMISSIONS` live in Azure; verified Entra `oauth2PermissionGrants` (`access_as_user`) for both Agent Identities. Verified live end-to-end against `demoEpoch: 2` from both deployed Hermes ACA Sandboxes (`carbon-harbor` MCP, Memory hibernate 300 s, Agent 365 endpoints reconciled) and in live Microsoft Teams group **`Carbon Harbor — CBAM 2026`** (`19:e35a6a9146c3491685ef2e59eefb1383@thread.v2`, 6 members incl. Adam as Procurement & Emma as Iberia Sales): **Barnacle** woke in **0.70–2.11 s**, read `SHP-034` (`NeedsReview`/`MISSING_FIELD`), `SHP-041`/`SHP-042` (`EUR 134,875.20` / `EUR 167,668.80`), kept 1:1 Private Playbook out of group reply, refused funding approval, received `403` on `/api/growth` & all `POST`s, and sent a proactive 1:1 Teams DM to Adam (`1796364218553`); **Albatross** woke in **0.78–2.23 s**, read `ddc9ae85473a21f6f20f9520afe4ea53` (4 shortlisted `EUR 6,039,000` rev / `EUR 880,425.45` margin, 3 declined, 1 `NeedsFacts`), sent a proactive 1:1 Teams DM to Emma (`1796364247947`) plus a 3-bullet group update with real `@Adam Vávra` & `@Emma Hartmann` mentions (`1796364024258`), refused offer approval, and received `403` on all `POST`s. |
| Digital Worker visual UI (`5.1.0`, `carbon-harbor-visual-ui`) | Deployed `cbam-compliance-coordinator` & `cbam-commercial-scout` **5.1.0** in Azure (`47/47` widget/sandbox tests + `10/10` MCP tests). Live smoke without explicitly requesting HTML: **Barnacle 1:1** (wake `0.66 s`) and **Albatross 1:1** (wake `0.78 s`) both auto-emit valid Carbon Harbor-themed `<HTML_WIDGET_REQUEST>` cards (`#061b2a`/`#08283a`/`#d99858`/`#55b8f0`, passing `extract_request` & `validate_spec` with live `demoEpoch: 2` data); **Barnacle** in shared group `Carbon Harbor — CBAM 2026` (wake `0.47 s`) omits the widget and returns clean `### ⚓` Structured Markdown with table, owners and `> 🔒 Authority boundary:`. |
| Live Azure E2E scale-from-zero & `demoEpoch: 2` (`importer-a-e2`) | Authenticated `GET /api/operations` verified `200`, W3C `X-Trace-Id` echo and `observability.exporter="azure-monitor"`. Reset cleanly to `demoEpoch: 2` (deleting nothing from SQL Ledger), woke `execution` & `business` workers from 0 replicas, processed 6 demo PDFs live via Azure Document Intelligence + `gpt-6-luna` (`SHP-026`, `SHP-031`, `SHP-040` Ready + Verified; `SHP-041`, `SHP-042` Ready + Unverified; `SHP-034` `NeedsReview`/`MISSING_FIELD`), seeded 8 Iberian signals and completed live `gpt-6-luna` Opportunity Radar scan `ddc9ae85473a21f6f20f9520afe4ea53` in 5 turns / 29 tools (`Concluded`: 4 shortlisted, 3 declined incl. `SIG-BCN-GREEN`, 1 `NeedsFacts` `SIG-LIS-INFRA`). |
| Unstructured input benchmark (`evaluation/unstructured.py`, real `gpt-6-luna`) | 3 live trials against `tomaskubica-foundry-resource` (`gpt-6-luna` `2026-09-22`, 24 calls, ~USD 0.0045 total): **9/9 clean unstructured docs (100%), 6/6 bad escalated, 0 critical errors** vs. **0/3** label baseline; **12/12 free-text RFQs (100%, `U-RFQ-04` blocked 3/3 fail-closed by Azure Prompt Shield HTTP 400)** vs. **1/4** regex baseline. |
| Visual slides, screenshots & PDFs (`36` scenes) | Added `two-patterns` (SVG/Excalidraw) & `alternatives` slides; captured 11 real 1920×1080 screenshots (`docs/cbam/screenshots/`), 27-slide 16:9 deck PDF (`docs/cbam/carbon-harbor-slides.pdf`) and A4 executive dossier PDF + HTML (`docs/cbam/carbon-harbor-dossier.pdf`, `executive-handout.html`). |

## Revision 2026-11-25: rendering and presentation fixes rolled out

Status: **deployed and verified live; Terraform state for this run is missing.**
Runtime source commit `feceba47618da3a77fdfc87310176d232e0fad51` was built as
ACR run `dt9`, tag `feceba4-20261125084139`, and deployed by immutable image
`chharbor1029d9e41e.azurecr.io/carbon-harbor@sha256:84aafb8805e9aed90b326c5d1ba3ba582bb6c87ca800e7a35460874c18acebdb`.
Only the image was changed directly in the existing Azure resources; data and
the configured expiry were not reset or extended.

| Check | Result |
|---|---|
| Before rollout | API ready; 130 completed operations, no unpublished or dead outbox entries, all executions terminal, 77 paid operations; bootstrap and ledger jobs idle |
| Image read-back | API, business and execution revisions `0000008` healthy; API has 100% of traffic. Both jobs use the same digest. The workers were scaled to zero; their wake-up was not exercised |
| Configuration | Resource identity, tags, ingress, environment, scalers, probes and job configuration matched the pre-rollout read-back, excluding the intended image and revision changes |
| Live endpoints and assets | Health, readiness, configuration and authenticated portfolio/growth reads passed. All 16 changed frontend modules and styles matched the local build by SHA-256; the HTML entrypoint matched after API metadata injection. Paid operations remained 77 |
| Read-only browser | The deployed atlas rendered with WebGL on Intel Iris Xe, displayed 18 persisted imports, and produced no page, console or HTTP errors and no mutation requests. This used a CLI-issued delegated token, not an interactive PKCE login or human acceptance. Browser shutdown hung after the assertions passed, so its owned process was stopped |
| Local regression | Frontend suite passed; backend: 205 passed, 14 live/scheduler tests skipped |

The original private Terraform state and variables for `harbor-1029` were not
found. The older `infra\cbam\terraform.tfstate.1791819754.backup` belongs to
`ch-cbam-20261012-80a717`, not this run, and must not be used for it. No Terraform
plan or reconciliation was possible; recover or reconstruct the correct state
and reconcile the image digest before any Terraform apply or teardown. Expiry
remains `2026-11-30T18:00:00Z`, and automatic cleanup remains disabled.

## Revision 2026-11-01: main image rolled out to harbor-1029; cloud browser check repaired

Status: **deployed and verified live; owner-approved image-only rollout of `main`
plus the `cloud-browser.mjs` repair.** Source `main` at `b51bd9a` (merge of the
render pipeline with `?fx`, 3D data storytelling, deck repairs and the
`gpt-6-luna` switch), static assets rebuilt with `tools\cbam-tests\build.mjs`.
Image `chharbor1029d9e41e.azurecr.io/carbon-harbor@sha256:1159c3343dc728fbeeb5231fc04a7594a65c9340c5f37eb2e76ab6a7ed49c5f4`
(ACR run `dt8`, tag `b51bd9a`). Previous image `sha256:50a530fb...` (`8b316c6`).
The backend package, `pyproject.toml`, `uv.lock` and `Dockerfile` are identical to
`8b316c6` (`git diff 8b316c6 b51bd9a` is empty for them); only the browser UI and docs changed.

| Check | Result |
|---|---|
| Pre-flight | No other backend or browser check running; API ready (200); importer-a epoch 1: the latest 100 outbox entries (the API's page) all published, none dead; 107 operations Completed; every execution terminal; paid operations 59. State and variables backed up as `*.backup-20261101-122722`. The ignored `image.auto.tfvars`/`pilot.auto.tfvars` in `infra\cbam` set only variables that `harbor.tfvars` overrides |
| Plan (`rollforward8.tfplan`, targeted to the three apps and two jobs) | **0 to add, 5 to change, 0 to destroy**: only the container image `sha256:50a530fb...` to `sha256:1159c334...` on `azapi_resource.app` api/business/execution and jobs bootstrap/ledger (plus the api app's computed `output` re-read). No Foundry deployment, SQL, storage, Service Bus, identity, Entra or resource-group change; the ledger alert stayed excluded |
| Apply | `Apply complete! Resources: 0 added, 5 changed, 0 destroyed` (18-25 s per resource) |
| Post-apply plans | Targeted: no changes. Full: only `azurerm_monitor_action_group.operations[0]` and `azurerm_monitor_metric_alert.ledger_failed[0]` to add (still an open decision) |
| Read-back | Active revisions `ch-d9e41e-api--0000007` (Healthy, 1 replica, 100 % traffic), `ch-d9e41e-business--0000007` and `ch-d9e41e-execution--0000007` (Healthy, scaled to zero when idle); jobs on the new image; deployment `evidence` unchanged (`gpt-6-luna` `2026-09-22`, DataZoneStandard 100, Succeeded); no errors in the API log tail |
| Static assets | 200 for `/`, `/data/animals.bin` (1,668,064 bytes), `/render-pipeline.mjs`, `/story-data.mjs`, `/presentation-charts.mjs`, `/presentation.mjs`, `/business.mjs`; sizes equal the fresh local build. `/healthz`, `/readyz`, `/api/config` 200 |
| `cloud-browser.mjs` (repaired, CLI-issued delegated token, not PKCE) | **PASS**, 0 page errors. Trade lists all 18 persisted imports. SHP-208 (`MISSING_FIELD`, holdout) shows "Evidence gap: nothing calculated, nothing defaulted" and "Request missing value from supplier" with no calculation (read-only, not clicked). SHP-026 evidence shows `p1:` source anchors and "Document Intelligence + Foundry". The receipt `SIMULATED-` is shown; the summary correctly reads "Inputs changed / new review required" because the live suite added 12 imports after the six-import filing. Customs review, event trace, exact original download (SHA-256 match) and evidence export made **0** mutation POSTs. The commercial journey ran 17 commands, all 2xx: 6 real `gpt-6-luna` investigations (feasible order Recommended, then Stale after a source change; missing freight NeedsFacts, then Recommended after the fact; exhausted budget Capped; Cancelled; feasible order Recommended again); every model identity in the commercial read-back is `gpt-6-luna-2026-09-22` |
| Backend smoke instead of `tests\test_live.py` | No backend code changed since the image verified by the full live suite on the same day, so the paid suite was not repeated. The browser run exercised authenticated reads, Durable commercial investigations on the new worker revisions and Foundry. Paid operations 59 to 77 (18 model calls), outbox fully published, no dead letters, no execution left pending |
| Spend | Model calls about USD 0.003 (6 investigations at the measured USD 0.0004 each, [model evaluation](model-evaluation.md)); no Document Intelligence. ACR build a few cents. Azure billing not yet posted |

Rollback (not needed): `image_digest = sha256:50a530fb0b1e25474d6ca6484d586bfb6f8941e508e2e678a5d7623e0d85b82b`,
the same targeted plan and apply. Data was neither reset nor deleted; `importer-a-e1`
now also holds the extra commercial runs. Start a fresh demo epoch from the guided demo before presenting.

Raw evidence: `...\22c5d096-...\files\azure` (`image-build-b51bd9a.json/.err`,
`image-context-b51bd9a`, `rollforward8-init.log`, `rollforward8-plan.log`,
`rollforward8-apply.log`, `rollforward8-post-targeted-plan.log`,
`rollforward8-post-full-plan.log`, `rollforward8-revisions.json`);
`...\2d8e65d6-...\files\arena\cloud-browser-20261101-123556` (`cloud-browser.json`,
screenshots) and the first, pre-repair failure `cloud-browser-20261101-123459`
(`cloud-browser-failure.json`: the filed-title assumption, fixed by deriving the
expected title from persisted inputs exactly as the UI does).

## Revision 2026-11-01 (later): harbor-1029 rolled forward to gpt-6-luna

Status: **deployed and verified live; owner-approved rollout (image, deployment
`evidence` to `gpt-6-luna`, apply, live checks).** Branch commit `8b316c6`, image
`chharbor1029d9e41e.azurecr.io/carbon-harbor@sha256:50a530fb0b1e25474d6ca6484d586bfb6f8941e508e2e678a5d7623e0d85b82b`
(ACR run `dt7`, tag `8b316c6`). Previous image `sha256:58cd534f...` (b5be53d).

| Check | Result |
|---|---|
| Pre-flight | No other backend or browser check running; harbor-1029 API ready (200); importer-a epoch 1 (`importer-a-e1`) had no outbox, executions or paid operations, so nothing was in flight. State and variables backed up as `*.backup-20261101-113634` |
| Local browser check first (`presentation-check.mjs`) | **PASS** with `gpt-6-luna` on `tomaskubica-foundry-resource` and the managed scheduler `ch-harbor-1029-d9e41e`, hub `carbonharbor-integration` only, as `tomas@tomasonline.net`; no Document Intelligence (evidence: "Local PDF text layer (no OCR) + Foundry"). 34 scenes at five viewports; normal guided journey 210 s / 35 clicks / no fallback; forced faults 178 s / 38 clicks with fallbacks after extraction error, filing timeout and scan error; same outcome; three fresh epochs. Read back from its store: every model extraction answered as `gpt-6-luna-2026-09-22`; SHP-034 `MISSING_FIELD` "Missing critical field indirect." in each journey; declaration funding EUR 1,262,214.01 in both guided journeys; radar 4 shortlisted / 3 declined / 1 needs facts (EUR 6.04m revenue) live and after the prepared fallback |
| Plan (`rollforward7.tfplan`, targeted) | 1 to add, 5 to change, 1 to destroy: replace `azurerm_cognitive_deployment.extraction` (`evidence`: `gpt-4.1-mini` `2025-04-14` to `gpt-6-luna` `2026-09-22`, DataZoneStandard 100 unchanged); `azapi_resource.app` api/business/execution and jobs bootstrap/ledger: new image and `MODEL_FAMILY=gpt-6-luna` only. No SQL, storage, Service Bus, identity, Entra or resource-group change. The ledger alert was excluded (not approved) |
| Apply | `Apply complete! Resources: 1 added, 5 changed, 1 destroyed`; the deployment was absent for about 32 s (13 s destroy, 19 s create) |
| Post-apply plans | Targeted: no changes. Full: only `azurerm_monitor_action_group.operations[0]` and `azurerm_monitor_metric_alert.ledger_failed[0]` to add (the separate alert decision) |
| Read-back | Deployment `evidence`: `gpt-6-luna` `2026-09-22`, DataZoneStandard, capacity 100, Succeeded. Active revisions `ch-d9e41e-api--0000006` (Healthy, 1 replica), `ch-d9e41e-business--0000006` and `ch-d9e41e-execution--0000006` (Healthy, scaled to zero when idle), all on the new image with `MODEL_FAMILY=gpt-6-luna`; bootstrap and ledger jobs on the new image; no errors in the API log tail |
| Live suite (`tests\test_live.py`, importer-a epoch 1) | **12 passed in 472.55 s**: compliance intake with real Document Intelligence and `gpt-6-luna` (SHP-034 gap, repair, approvals, mock filing, zero-call rebuild), already-filed identity, all nine commercial cases, frozen holdout 8/8 clean accepted and 4/4 bad detected (`MISSING_FIELD`, `EVIDENCE_PERIOD`, `SOURCE_MISMATCH`, `HOSTILE_DOCUMENT`) with zero accepted critical errors. Every evidence and commercial turn read back reports `gpt-6-luna-2026-09-22`; extractor "Document Intelligence + Foundry" for PDFs |
| `cloud-browser.mjs` | **FAILED, stale script, not a model regression**: it stops at its first static check, before any model step, expecting the Trade text "all vessel positions unknown", which the UI dropped in `6e7d4d1`; a one-line correction still did not match the role-based UI, so it was reverted. The script needs a separate update |
| Spend (estimate from retained usage at retail) | Live suite about USD 0.03 (model about USD 0.01, Document Intelligence 13 pages about USD 0.02), browser check below USD 0.02; Azure billing not yet available |

After the live suite, `importer-a-e1` holds the filed six-import test declaration,
twelve holdout imports and nine commercial runs (paid operations 59, one mock
effect). Nothing was reset or deleted; start a fresh demo epoch from the guided
demo before presenting. Rollback (not needed): `model_name = "gpt-4.1-mini"`,
`model_version = "2025-04-14"` and `image_digest = sha256:58cd534f...` together,
targeted plan and apply as above. Open decision: the ledger-failure alert
(2 resources, plan-only so far).

Raw evidence: `...\22c5d096-...\files\azure` (`rollforward7-plan.log`,
`rollforward7-apply.log`, `rollforward7-post-targeted-plan.log`,
`rollforward7-post-full-plan.log`, `rollforward7-deployment.json`,
`rollforward7-revisions.json`, `image-build-8b316c6.json/.err`,
`image-context-8b316c6`); `...\2d8e65d6-...\files\arena`
(`presentation-check-20261101-114005\presentation-proof.json` and store,
`live-harbor-20261101.log/.xml`, `live-harbor-20261101-readback.json`,
`cloud-browser-20261101*.log`).

## Revision 2026-11-01: production model path switched to gpt-6-luna (code only)

Status: **code switched and verified locally with real `gpt-6-luna`; the managed-
scheduler browser journey was NOT run (access denied, below); nothing changed in
Azure.** Commits `aacfc2e` (switch), `47fa46f` (whitespace regression fix) on
branch `tkubica12-automatic-garbanzo`. Rationale and all trials:
[model evaluation](model-evaluation.md#decision-1-november-2026),
[production-path trials](model-evaluation-production-trials.md).

| Check | Result |
|---|---|
| Mode | In-process harness (production workflows, activities, validators and paid ledger; no task hub), Foundry `gpt-6-luna` (`gpt-6-luna-2026-09-22`) on `tomaskubica-foundry-resource`, `MODEL_FAMILY=gpt-6-luna`; no `DOCUMENT_ENDPOINT`, so PDFs were read from their text layer and the evidence says "Local PDF text layer (no OCR) + Foundry" |
| Holdout x3 | 24/24 clean accepted, 12/12 bad escalated (missing `MISSING_FIELD`, period `EVIDENCE_PERIOD`, classification `SOURCE_MISMATCH`, hostile `HOSTILE_DOCUMENT`), 495/495 fields and anchors, absent value returned as null 3/3, zero accepted critical errors |
| SHP-034 journey x3 | Each run: SHP-034 stops as `MISSING_FIELD` "Missing critical field indirect." with no evidence and no calculation (nothing defaulted); "Request missing value from supplier" recorded (`MOCK_SUPPLIER_REQUEST_NO_MESSAGE_SENT`); customs correction and the corrected workbook close the gap; exposure EUR 2,780,643.20 on default values, EUR 1,262,214.01 after four verifier reports; Finance and Declarant approvals; `FiledSimulated` |
| Radar x3, commercial x3 | Radar exactly 4 shortlisted / 3 declined / 1 needs facts each time (5 turns, 29 tools, no rejection); commercial 27/27 including zero-turn `Capped` and pre-start `Cancelled` |
| Invented-value regression | `tests/test_models.py`: a value returned for a label no source line declares yields the same `MISSING_FIELD` code, message, status, empty evidence and calculation as a genuinely absent value, then the same supplier request and corrected-file path to `Ready`; a forged value for a declared label stays `UNSOURCED_FIELD`; the schema admits only null for an undeclared label |
| Family semantics | `gpt-6-luna` sends `max_completion_tokens`, no temperature, `reasoning_effort: "none"`; `gpt-4.1-mini` kept as explicit rollback (`max_tokens`, temperature 0); unknown `MODEL_FAMILY` fails start-up; a response from another model is rejected as `MODEL_IDENTITY` |
| Gap UI path | `node --test` presentation and business tests: 40 passed (for `MISSING_FIELD` the gap scene and guide offer "Request missing value from supplier"); the frontend is unchanged and keys on the same code and message |
| Regression found and fixed | First run (`aacfc2e`): prompt v4 produced values with a leading space and three clean PDFs were escalated; the journey stopped. Fixed in `47fa46f` (trimmed values, prompt v5, test); both runs reported |
| Backend `pytest`, `ruff check`, `ruff format --check`; `terraform validate`, `fmt -check` | See the review-fix row below; Terraform defaults `gpt-6-luna` / `2026-09-22` validated as a pair (checked with a scratch plan: mismatched pairs and other families rejected), `MODEL_FAMILY` to every role; not planned or applied |
| Spend | About USD 0.034 at retail (accepted run 0.0213, regressed run 0.0118 plus about 0.0011 for unrecorded claims, one of them in flight with unknown outcome), cap USD 15 |
| Backend after review fixes | 205 passed, 14 skipped; ruff check and format clean; `terraform validate` and `fmt -check` pass |
| Independent review | Fresh reviewer: no blocking findings, all evidence numbers recomputed from raw outputs, no omitted trials. Applied: rollout/pre-rollout warnings, stricter identity match (family plus optional date version), Document Intelligence label for older payloads keyed on the polling result, name/version pairing, wording on field-level accuracy, modelled OCR and schema-forced nulls |

**Not run: `presentation-check.mjs` with the managed scheduler.** The integration
hub `carbonharbor-integration` on `ch-harbor-1029-d9e41e`
(`https://ch-harbor-1029--f4e5e7cz.swedencentral.durabletask.io`) exists, but the
signed-in identity `admin@tomasonline.net` has no Durable Task data role on it
(the hub's only direct Durable Task Data Contributor assignment is `tomas@tomasonline.net`; no inherited data role for the signed-in identity); a read probe
returned `NOT_FOUND: The Task Hub does not exist or the token is not allowed to
access it`. No role was assigned and nothing was created. The normal and
forced-fault browser journeys therefore have no new evidence; the prepared
fallbacks (failed extraction, stalled filing, failed scan) are deterministic and
covered by `tests/test_demo.py`, which passes. Docker is not running, so no local
emulator was used either.

**Before rollout** (done later the same day, see the entry above): the new Terraform defaults must not reach `harbor-1029` with
the old image. Pin `model_name = "gpt-4.1-mini"` and `model_version =
"2025-04-14"` in its private variables for any other apply (for example the
ledger alert) until the image below is ready.

**Azure rollout (pending owner approval)** for `harbor-1029`: build an image from
this branch into the run's registry; in the private variables set the new
`image_digest`, `model_name = "gpt-6-luna"` and `model_version = "2026-09-22"`;
quiesce first (no extraction, scan or investigation in flight: a re-executed
paid step would fail closed with `IDEMPOTENCY_CONFLICT` or `MODEL_IDENTITY`, and
calls during the replacement fail as `MODEL_RESPONSE`; affected cases need a new
revision); review the plan, which should replace
`azurerm_cognitive_deployment.extraction` (deployment `evidence` on
`ch-harbor-1029-d9e41e-foundry`, Sweden Central, DataZoneStandard, capacity 100 =
100K TPM; subscription Data Zone quota for `gpt-6-luna` there is 100, 0 used) and
update the apps and jobs (image, `MODEL_FAMILY`). Expect a few minutes without
model calls during the replacement. Then re-run the live holdout and commercial
suites and the guided journey in Azure. Rollback: set `model_name =
"gpt-4.1-mini"` and `model_version = "2025-04-14"` together (same image;
`MODEL_FAMILY` follows; the deployment is replaced again) and re-run the live
holdout, because `gpt-4.1-mini` with the new prompt and schema has only unit
tests; or redeploy the previous image digest with the same model variables.

## Revision 2026-10-31: model arena, unit economics and ledger-failure alert

Status: **local harness with real Foundry calls PASS as stated; the incumbent
`gpt-4.1-mini` is not measured like-for-like; the alert is validated, not
applied.** Branch `tkubica12-automatic-garbanzo`; trials ran on `97d06ed`.
Details, all trials and limitations: [model evaluation](model-evaluation.md),
[all trials](model-evaluation-trials.md).

| Check | Result |
|---|---|
| Arena harness (`evaluation/arena.py`): production workflows, activities, validators and paid ledger in-process, no task hub | 106 trials per model arm with `gpt-6-luna` and `gpt-5.6-terra` on `tomaskubica-foundry-resource` (769 calls, all HTTP 200) plus 30 deterministic baseline trials; fixtures byte-identical to the built manifest |
| Decision quality | Both arms: holdout 24/24 clean accepted and 12/12 bad escalated with zero accepted critical errors; commercial 90/90; radar 10/10; declaration journey 3/3. Zero accepted wrong conclusions |
| Failure modes | `gpt-6-luna` fabricated the absent `Indirect` field in 2/3 holdout trials (rejected as `UNSOURCED_FIELD`, not accepted); one invalid radar fact request rejected (`GROWTH_FACT_REQUEST`) and corrected; no conclusion rejected in 20 scans. Production request shape is rejected by both alternatives (needs `max_completion_tokens`, `reasoning_effort: "none"`) |
| Baselines | Label parser, commercial enumeration and radar enumeration equal the oracles on every synthetic case at zero model cost (radar about 7 ms vs 12-16 s for the agents) |
| Unit economics | Data Zone retail, observed usage: per declaration USD 0.0120 (`gpt-6-luna`), 0.0430 (`gpt-5.6-terra`), 0.0162 `gpt-4.1-mini` estimate; per radar scan 0.0013 / 0.0344 / at least 0.0068; OCR dominates small-model declaration cost; scheduler billing unit unresolved (USD 0.0039 per "1" action) |
| Spend | About USD 1.15 at retail (arena, smoke run and probes) against a USD 25 cap; Azure billing not yet available, not zero |
| Ledger alert (`infra/cbam/ledger.tf`) | Metric alert on failed `ledger_job` executions to `budget_email`; `terraform validate` and `fmt -check` pass; not planned or applied against `harbor-1029` |
| Backend `pytest`, `ruff check`, `ruff format --check` | 199 passed, 14 skipped; ruff clean (now also `evaluation`). New `tests/test_arena.py` (adapter, costing, baselines equal oracles, scripted model through the production workflow and ledger, holdout scoring) |

Owner decisions: approve a `gpt-4.1-mini` deployment on the permitted Foundry
resource for the like-for-like column; decide on the post-pilot migration;
reconcile Durable Task Scheduler billing; apply the alert.

## Revision 2026-10-30: resettable guided demo, prepared fallback, visible harbour life

Status: **automated checks PASS as stated below; owner hands-on acceptance is pending.**
Azure run `harbor-1029` was rolled forward to `136fd47` (image
`sha256:92397ab9faa5d8a7a552abf2d8dfdf77a879b6ad4071d672127281e3eb56a957`; api, business
and execution revisions `0000003` healthy; `/data/animals.bin` served with the expected
bytes). Deployed reset check against Azure SQL: `GET /api/demo` 200 (epoch 0), `POST
/api/demo/reset` 200 (epoch 1, partition `importer-a-e1`, nothing deleted), portfolio 200
and empty, repeated reset 409 `STALE_EPOCH`; no errors in the logs. The follow-up guide
wording fix `ca55e40` is local only. SQL express vulnerability assessment, enabled by the
subscription's security governance, is now declared in Terraform (`3a5187d`); a read-only
plan of the repo config against the live state reports no changes. The other checks are local.

Ledger checkpoint fix (`044e533`, Azure image
`sha256:960c4aa7f232979b0ee2ba99162acaa65b9fe7e3fefdc30394a10cd3bab5200d`, revisions
`0000004` healthy): the hourly ledger job had failed every run since 29 Oct 15:07 UTC (25
runs) after eight successes. Once the retained digests made the JSON long, pyodbc bound it as
`ntext` and `sp_verify_database_ledger` rejected it. The digest set is now cast to
`NVARCHAR(MAX)`; a regression test fails without the fix. A manual run in Azure
(`ch-d9e41e-ledger-0t3qt3r`) succeeded: status Verified, 9 prior checkpoints verified
together, new digest exported to `ledger-digests`. Job failures raise no alert yet.

Rolling verification window (`b5be53d`, Azure image
`sha256:58cd534f80d04510fb7142905a0dfdd19bcc250698642b9ca3a4fba0a048015d`, revisions
`0000005` healthy): the hard 500-checkpoint bound, which would have stopped the job after
about three weeks, is replaced by verifying the 48 most recent checkpoints; all stay
retained. Manual run `ch-d9e41e-ledger-bysnyau` succeeded: Verified, 12 retained, 11 prior
verified.

| Check | Result |
|---|---|
| Backend `pytest` | 193 passed, 14 skipped (new `test_demo.py`: epochs, partitioned documents and receipts, closed-epoch work, rehearsal faults, prepared results only after failure or timeout); ruff check and format clean |
| Frontend `node --test apps/carbon-harbor/tests/*.test.mjs` | 561 passed (new `harbour-machines.test.mjs`, `preview-orbit.test.mjs`) |
| `presentation-check.mjs` | PASS at 1920x1080, 2560x1440, 3840x2160, 1366x768 and 390x844. Guided journeys: normal 202 s / 35 clicks / no fallback; forced faults (extraction error, filing timeout, scan error) 175 s / 38 clicks with the same exposures, certificates, funding, pipeline and approved offer. Three fresh-start epochs. Prepared files only; fallback offered only after a failure or timeout and marked in the trace; one outlined control per live state. Paused frames: maximum channel delta 0. |
| `preview-check.mjs` | PASS with the endless port orbit (96 s per turn, 37 s breathing zoom); the whole port stays in frame. |
| Harbour life | Container cranes carry a container between the quay edge and the truck lane (32 s half cycle); a slewing harbour crane at Sines, Odesa, Ain Sokhna and Tangier moves big bags between a landside stack and the ship's hatch; ship and port radars rotate; berthed ships also sway, surge and yaw. Everything is at rest at ambient time 0 and frozen by Pause 3D and Reduce motion (unit tests). Animals visit each port every 40 s (was 95 s) and are 25% smaller. Checked visually by the coordinator in captures; not judged by an independent model in this round. |
| UI wording | Repeated disclaimers removed; one persistent "Synthetic pilot data" badge remains, and prepared results stay explicitly marked. |

The independent code review found one issue, fixed with a regression test: rehearsal faults
of a closed epoch could hold its filing messages in the outbox forever (nothing can clear
them after a reset), eventually starving the relay. Closed epochs now ignore their faults.

Risks: Azure SQL paths of the epoch partition are exercised only through SQLite locally (the
partition reuses the existing `scope` column; no schema change). Render cost of the new life
was within run-to-run noise on this shared machine; verify smoothness on the presenter's
machine.

## Revision 2026-10-29 (later): slide canvas, ambient life and local animals

Status: **automated checks and AI-judged visual loops PASS as stated below; owner
hands-on acceptance is pending.** Azure run `harbor-1029` was rolled forward to this build
(`3106a15`, image `sha256:c8883a9064c11deac2ca1541c442a7b796e71e168ac53730c6ae358858e901ed`;
api, business and execution revisions `0000002` healthy; `/data/animals.bin` served with
the expected bytes; portfolio still empty). The checks below are local.

| Check | Result |
|---|---|
| Frontend `node --test apps/carbon-harbor/tests/*.test.mjs` | 541 passed (new: `ambient.test.mjs`, `animals.test.mjs`, slide-scale test) |
| `presentation-check.mjs` | PASS at 1920x1080, 2560x1440, 3840x2160, 1366x768 and 390x844. Narrative slides reach 65.9% of the width and diagrams 87.2%, with a spread of at most 2 points across 1080p, 1440p and 4K. Every slide fits above the footer. Paused frames: maximum channel delta 1 (allowed 1). |
| Ambient life | Cranes, berth swell and voyages are pure functions of the ambient clock and exactly zero at time 0 (unit tests). Voyage lanes check the drift, the outbound and the inbound turn and the course against the coastline. Sines, Tangier and Odesa have lanes; Barcelona and Ain Sokhna keep their vessels berthed. |
| Animal asset gate (4 capped cycles, fresh blind gpt-6-astra judges, licensed reference photos, frozen rubric) | Cat passed (8.0). Did not reach mean 8: dog 7.7, camel 7.8, bear 7.2, macaque 5.7. |
| Animal integrated gate (3 capped cycles, in-scene captures at 1080p and 4K, real UI) | Final cycle passed all five species (means 8.0-8.5). After it, route-plan caching and a lighter stop check changed the cat's Work-map route. That build was checked visually by the coordinator only, not re-judged. |
| Start-up | Animals load after `ready` from the baked `animals.bin` (1.6 MB); route probing and plans run in slices after the camera settles. Long-task measurements on this shared machine were too noisy to quantify the remaining cost. |

The independent code review found three issues, all fixed with tests where testable:
- Ambient life was driven by the simulation time plus the ambient time.
- Voyages did not check the inbound turn.
- The transparent shader variant was not precompiled. Animals now use a dithered fade; berthed vessels precompile their fade variant.

## Revision 2026-10-29: role-based demo, settling camera and opportunity radar

Status: **local live evidence and automated checks PASS; owner hands-on
acceptance and a timed rehearsal are pending.** Commits `6e7d4d1` and `fb33086`
on `main`. Synthetic data throughout; registry filing and verifier reports are
simulated.

| Check | Result |
|---|---|
| Backend `pytest` | 179 passed, 14 skipped (live/scheduler tests need explicit URLs) |
| Backend `ruff check` / `ruff format --check` | Pass |
| Frontend `node --test apps/carbon-harbor/tests/*.test.mjs` | 519 passed |
| `presentation-check.mjs` (real Python backend, managed Durable scheduler, real Foundry and Document Intelligence) | PASS: camera starts moving, settles exactly on the resting shot and then stays still while water/clouds keep rendering; pause gives identical pixels; reduced motion; all 34 scenes at 1920x1080, 1366x768 and 390x844; no guidance writes (explicit hand-over clicks excluded); work context restored; unseeded radar offers an explicit skip |
| Full guided demo, local (fresh data, real Foundry gpt-4.1-mini and managed scheduler) | Compliance: 6 imports extracted, SHP-034 gap, corrected source, customs correction, 4 verifier reports, exposure EUR 2.78m on default values to EUR 1.26m, draft, Finance and Declarant approvals, simulated receipt. Radar: 4 opportunities (EUR 6.04m revenue, EUR 0.88m margin), 3 declines, 1 needs-facts; offer prepared, submitted and approved |
| Radar latency after prompt/tool refinement | Three consecutive live scans: 7 model turns, 30 tool calls, 60-68 s, one evaluator-rejected conclusion each, then a valid conclusion |
| Independent AI review (`ama-capstone-review`, gpt-6-astra) | Repairs applied: exposure-based business case linked to the brief, no payback claim, freed capacity not counted as cash, customer-safe offers, "qualified pipeline", modelled effort labelled, decision ask with owner and cap |

Found and fixed during verification: transient `AzureCliCredential` failures under
concurrent local activities could reject a supplier document. Local mode now
caches tokens per scope and retries bounded times (`CachedCliCredential`).

Azure run `harbor-1029` (`ch-harbor-1029-d9e41e`, Sweden Central, expiry tag
2026-11-30T18:00:00Z) runs the same application (image `sha256:063045bed45a83828b190ea0e8cc5cd2a4488f80f46302f0e49d16273293059e`, build `fb33086`; api, business and execution revisions `0000001` healthy, workers scaled to zero when idle) with an empty demo portfolio:
`https://ch-d9e41e-api.redsmoke-968680e5.swedencentral.azurecontainerapps.io`.
Health, readiness, configuration and delegated-token reads of `/api/me` (all
four pilot roles), `/api/portfolio` and `/api/growth` passed. Tenant-admin Graph
consent was unavailable, so `enable_automatic_cleanup=false`: the environment
must be removed with the manual teardown in [deployment](deployment.md). The
previous run `durable-python` was removed by its automatic cleanup after its
2026-10-27 expiry; its resource group was absent on 2026-10-29.

Not yet evidence: owner acceptance of the demo and scenes, a timed rehearsal,
a guided demo executed in the Azure deployment, a comparison of the radar agent
against a deterministic enumeration baseline.

## Historical: Python/two-history rebuild, 20-21 October 2026

Status at the time: **BLOCKED on external/human acceptance, not a completed seven-day handoff.** The resources below no longer exist.
This report describes only the clean-slate Python/Durable rebuild of
20-21 October 2026. Deleted Node implementation measurements, prior load runs and
older local owner acceptance are not results for this build.

## Evidence identity

The source is an uncommitted working tree, not Git HEAD alone. No commit/push
or branch mutation was authorized. Current live resources are isolated under
`ch-durable-python-c825cc`, subscription `tokubica`, authenticated as the
owner's `tomas@tomasonline.net` identity through a dedicated CLI profile.
Session evidence is retained locally under the session's `files` directory;
tokens and credential caches are not publishable artifacts.

The API URL is
`https://ch-c825cc-api.proudisland-f2db75a3.swedencentral.azurecontainerapps.io`.
Azure image identities must be read back from active revisions, not inferred
from the most recent successful registry build.

The current runtime image is
`sha256:9c975d5bd23600ecdba1977a27ddb7885cdf240139c79c6fa24b74b8aee5d129`.
Actual active API, business and execution revisions are each `0000001`, all
Healthy/Provisioned, on that digest. Bootstrap, cleanup and audit job images
were independently read back on the same digest.

The owner explicitly approved a synthetic reset to introduce native SQL Ledger.
The current SQL database and main Durable task hub are both
`carbonharbor-ledger-v1`; they replaced the earlier business generation together.
An empty store never reused the old completed Durable instance identities.
The isolated verification hub remains `carbonharbor-integration`.
Public assets and business acceptance expectations did not change in that
Ledger reset. The subsequent local-only presentation revision below is newer
than the live image; it is not a new Azure deployment.
Earlier histories, receipts and holdout rows are not retained in the new SQL
database; their test evidence and pre-reset spending remain recorded externally.
Individual proofs below retain their actual image/generation scope rather than
being relabelled as fresh model/recovery trials.

## Completed checks

### Current Ledger generation

| Check | Observed evidence and qualification |
|---|---|
| Full Python suite | 148 passed, 14 explicit integration skips in 97.80 s; Ruff check/format passed. Includes 20 Ledger checks and 11 cleanup checks |
| Real Azure business regression | 11 passed in 266.94 s: fresh compliance intake, denial/repair, exact approvals, mock receipt, zero-external-call projection rebuild, filed-identity preservation, and all nine frozen real Foundry commercial cases |
| Native Azure SQL Ledger | PASS on SQL Basic: `dbo.events` is type 3, `APPEND_ONLY_LEDGER_TABLE`. An administrator possessing UPDATE/DELETE/ALTER was still denied UPDATE/DELETE (37359) and TRUNCATE (13545). Actual native digest verified; deliberately altered digest rejected (37368). Mutation attempts were rollback-protected |
| External checkpoint | PASS using the separate audit identity. Initial successful trial covered block 1. After all real business/browser activity, execution `ch-c825cc-ledger-jetykjc` verified both earlier exported checkpoints, exported/read back a new digest and verified through block 2. No earlier checkpoint was deleted or replaced to make verification pass |
| Actual audit least privilege | PASS under the audit managed identity: SELECT events/VIEW LEDGER CONTENT allowed; event INSERT/UPDATE/DELETE/ALTER and operation SELECT denied by effective permission checks. Actual private digest download succeeded while evidence-container listing returned 403. Query returned 175 importer-a events plus the one protected system-incarnation event |
| Current-image Azure browser | PASS: persisted cloud compliance and actual commercial commands, sources/calculations, reload, human review, Stale, missing-fact repair, cap/cancel and retained recommendation. Original download SHA256 matched; customs/history/source/export reads made zero mutating requests; no page errors. CLI delegated token/all-role owner, not PKCE, Computer Use or independent Finance segregation |
| Disposable storage/reset | Actual SQL read-back shows the new Basic database Online and no earlier business database. Digest container is private with `hasImmutabilityPolicy=false` and `hasLegalHold=false`; no WORM lock or legal hold was introduced |
| Full Terraform reconciliation | Final refreshed plan: **No changes**. Includes current images, database/hub generation, audit job, scoped identities and retired cleanup probe |

The post-business digest hash is
`0x9A7B2BDFD29C96D28E22FC9B81289C673B0410366C3B1AA4324B34B2F2123E8E`,
block 2, generated at 04:23:31Z and verified at 04:23:32Z. It is retained at
`ch-durable-python-c825cc.database.windows.net/carbonharbor-ledger-v1/digests/00000000000000000002-84bf10c29e74422c864c2b29685c51c6.json`
in the private digest container. This is a native history commitment, not a
personal signature, independently governed WORM or proof of source truth.

### Local-only technical presentation revision

The current local Present candidate has **27 scenes, including ten technical
scenes**. It preserves the business opening, guided journey and closing, then
explains two histories, event sourcing, Ledger checkpoints, extensibility,
durable AI replay, paid-I/O uncertainty, worker elasticity and recovery before
the final two Azure mappings.

| Check | Observed evidence and qualification |
|---|---|
| Focused frontend regression | 35 passed, zero failed/skipped: presentation, business and commercial suites. Includes technical ordering, connected diagrams, 45-word visible-copy budget, replay/result direction and implemented/proposed boundaries |
| Actual integrated Present browser | PASS on separately staged public assets against an isolated Python/managed-scheduler runtime: all 27 scenes at 1920x1080, 1366x768 and 390x844; all ten technical SVGs checked for actual node-text bounds; no page overflow or footer-covered desktop benefits |
| Interaction and state preservation | Actual 3D camera travel, stable shadows, pause and reduced motion; paused decoded pixels identical (maximum channel delta 0, accepted bound 1); source download, retained history and evidence export; exact prior work context restored |
| Navigation safety | Zero mutating presentation-navigation requests and unchanged retained business state. Unseeded commercial guidance stays explicitly unavailable rather than inventing a result or starting work |
| Editable architecture assets | Ten source-generated SVGs and ten editable Excalidraw files, matching runtime diagram definitions; each graph has 3-5 connected components. Laptop/projector frames visually inspected; all ten mobile diagrams reached a fully visible rightmost node through actual horizontal wheel input, with recorded pixel bounds and panned screenshots |

One focused independent AI artifact review led to explicit rebuild-only and
prior-checkpoint paths, a dispatch-only label, the exact 429 retry qualification,
a visible native tamper-test result and larger qualification/benefit text.
The repaired candidate then passed the fresh integrated browser run above.
This is not an overall capstone score or a claim of independent re-approval.

The first added mobile check incorrectly equated the end of the SVG scroll
range with the position of the last node. The two-history graph has a wider
right margin. The final check drives a real gesture to the node's measured
center (clamped to the scroll range), retaining the same full-node visibility
requirement rather than relaxing it. Failed-run evidence remains separate.

Private final evidence: `presentation-principles-final-check\presentation-proof.json`,
the corresponding 58 captured frames and `presentation-principles-repaired-targeted.log`.
The local revision has a separate `presentation-principles-source-identity.json`;
it does not replace the current Azure image's `final-source-identity.json`.
The independent review's earlier snapshot is preserved separately as
`presentation-principles-reviewed-source-identity.json`.
The browser used real model execution with local identity/parsing, not Azure
SQL/Blob/Bus/OCR or PKCE. It proves neither a timed live delivery nor owner
hands-on acceptance. No presentation image was deployed to Azure; the live
image and its earlier 21-scene presentation remain unchanged.

### Earlier checks in this Python rebuild, before the approved reset

These results identify the pre-Ledger data/image generation, not the current
database contents. They remain regression/recovery evidence for unchanged
surfaces. The fresh Ledger checks above do not claim to repeat every earlier
browser, recovery, capacity or holdout experiment.

| Check | Observed evidence and qualification |
|---|---|
| Pre-Ledger full Python suite | Cleanup-hardened source: 128 passed, 14 explicit integration skips in 94.71 s. Superseded by the 148-pass current suite above |
| Full frontend regression | 518 passed, zero skipped/failed in 401.62 s, run serially after the read-only-dialog repair; affected business/commercial/presentation subset 34 passed |
| Local real managed HTTP suite | 11 passed in 323.75 s: compliance, nine real Foundry commercial cases, 12-document local-parser holdout |
| Managed scheduler recovery and paid retry windows | 2 passed in 86.37 s on the actual isolated managed hub: saved activity result reused after stop/restart; completed identity not replaced; 130-second window rejected immediately; 61+60-second cumulative window capped after replay; short waits complete with exact activity counts and no hidden SDK attempts |
| Actual connected compliance browser | PASS: Python API, managed scheduler, six imports, missing-evidence rejection, upload/download, customs repair, fake verification, role-denied finance, both exact approvals, mock receipt; no page errors |
| Actual connected commercial browser | PASS: real Foundry investigation, source/calculation inspection, explicit order save, persisted reload, Operator denial/Finance approval, Stale source change, missing-fact correction, zero-turn cap and cancellation; local parsing/identity, not Azure OCR or PKCE |
| Real Azure compliance | PASS on the named-field schema image: private SQL/Blob, Service Bus, Document Intelligence and Foundry, exact approvals, timeout-after-effect reconciliation, one mock receipt and zero-external-call projection rebuild |
| Reviewed-image Azure commercial/regression | 10 passed in 231.87 s: all nine frozen commercial cases plus identical already-filed preparation rejected with receipt/effect/paid-ledger preservation |
| Real Azure frozen holdout | 1 passed in 102.61 s: 8/8 clean accepted, 4/4 bad detected, zero accepted critical errors. Then retained in importer-b; temporary operator access restored and actual cross-importer 403 confirmed. Those SQL rows were removed by the later approved reset |
| Pre-Ledger Azure browser | PASS on `5eb391c2...`: actual persisted compliance plus real Foundry commercial edit/save, investigation, source/calculation inspection, reload, human-review request/owner Finance review, Stale, missing-fact repair, cap, cancellation and retained recommendation. Customs/source/history/export read-only dialogs made zero mutating requests; downloaded original bytes matched the recorded digest. No page errors. CLI-issued delegated token and all-role owner, not PKCE/Computer Use or independent Finance denial |
| Responsive presentation | PASS on final public assets: all 21 scenes at 1920x1080, 1366x768 and 390x844; four live diagram geometry checks, real source/history/export, actual camera motion, pause/reduced motion, exact work-context restoration and zero mutating navigation requests. Final paused decoded pixels were identical (maximum channel delta 0; permitted quantization bound 1) |
| Actual worker lifecycle | PASS: both real cloud workers observed at zero, subsequently Running during actual work, then back at zero. This is a recorded lifecycle, not an inference from configured minimum replicas |
| Bounded Azure load/duplicate safety | PASS on the pre-Ledger image: 20 authenticated reads, concurrency 2, p95 0.849 s, maximum 0.951 s against a frozen 15 s pilot bound; eight duplicate filed preparations at concurrency 2 rejected with 409 `ALREADY_FILED`; unchanged receipt/state, zero new paid reservations/effects. Not a production capacity/SLO claim |
| Actual API restart | PASS after independently confirmed replacement-container startup at 21:32:34Z: readiness 200, six Ready imports, the exact filing/approval digests and commercial recommendation preserved, zero additional paid reservations/effects. Initial pre-startup readiness sampling was insufficient and is not the accepted restart proof |
| Pre-reset operational read-back | At 21:36:52Z: 139 cumulative paid reservations of 500, six Ready imports, one retained mock receipt/effect, zero pending/dead outbox entries, 180 retained importer-a operation records Completed, and real Recommended run `733d2a0f8ef5357612a86bcca9b33249`; actual cross-importer 403 also rechecked. A second sample before reset at 03:46:23Z still showed 139 reservations, one effect and zero pending outbox |
| Azure foundation/SQL bootstrap | Real managed-identity job Succeeded against private SQL; actual API/worker SQL login and domain writes observed |
| Terraform | Format/validate passed; exact tenant-admin Graph grant verified/imported and both cleanup jobs created. Cleanup repair deliberately recreated the expired probe group/SP/scoped role and updated six images; the API-dependent redirect URI resolved unchanged. No unrelated resource or permission change. Canonical ARM transport/probe order and explicit Consumption job profiles prevent meaningless repeated updates |

The local managed HTTP/browser proofs do not prove Azure SQL/Blob/Bus/OCR.
Commercial model calls were real; local evidence parsing was not Azure OCR.
Separate task hubs prevent local verification workers consuming production work.
Skipped integration tests never count as passed.

## Failures discovered and repaired

The first Azure app image lacked the optional WebSocket transport dependency.
Its outbox relay failed explicitly and readiness returned 503. The approved feed
supplied `websocket-client==1.9.2`; it is now locked and deployed in a replacement
image. Retained SQL business messages subsequently drained rather than being reset.

The Python static handler originally omitted the browser's API connection marker.
An actual browser test caught the view-only page. The handler now injects it,
with root/index and MIME regression assertions. Those assertions initially
overwrote the generated public folder because the test harness used its default
path. Tests now isolate public files under their temporary directory; rebuilding
then passed the actual connected browser journey.

The first real Azure extraction responses omitted absent precursor entries for
some clinker documents. Strict acceptance correctly produced
`EXTRACTION_SCHEMA`; the original paid responses/attempts remain retained.
The provider schema now requires all named field keys, including explicit
nulls, rather than an array whose enum did not guarantee a complete inventory.
Exact matching-label/source validation was not weakened. The replacement image
and explicit new source revisions subsequently passed the real Azure compliance
journey. That repair erased no old response, failure or reservation; the later
owner-approved synthetic Ledger reset replaced that database, with its spending
and trial evidence retained externally.

The first Azure commercial evaluation had nine passes and one genuine failure:
the model requested missing freight but proposed unsupported `NoGo`. Bounded,
recorded tool rejection now lets it correct to `NeedsFacts` without relaxing
deterministic acceptance or the eight-turn/24-tool limits. The full nine-case
cloud rerun passed. A browser-discovered read-only-dialog/network-refresh race
was also repaired; the complete combined local browser journey passed afterward.

Independent rubric review found three implementation defects: identical
already-filed preparation could discard its receipt; paid authorization and
reservation were separate transactions; SDK waits could bypass the wrapper's
retry-window budget. All three are repaired. The current unit suite, real
managed retry/replay tests and deployed filed-artifact regression cover them.
The scheduler timing proof uses synthetic known-429 exceptions in real managed
activities; it does not claim a provider naturally returned those exact windows.

Presentation verification exposed an oversized assertion diff on unequal image
buffers. Comparison now reports a bounded maximum decoded-channel difference
and retains both frames instead of attempting a huge assertion diff.
A later trial reached the integrated Commercial view and caught obsolete
unavailability assumptions. The guide now explicitly reports an unseeded
catalog, points to its real load control and never invents an order/run.
The first actual-buffer mismatch had maximum RGB difference 1, unchanged camera
pose and no pixels above that quantization level. The final standalone trial
had maximum difference 0. These observations are not a claim that every GPU
produces bit-identical PNG files. Source/history/export checks also await their
actual asynchronous dialog contents rather than the click alone.

A subsequent presentation trial caught the compliance variant of the dialog
race: opening customs review awaited an unrelated refresh and kept the command
guard busy when Save was clicked. No customs POST occurred. Customs, source,
trace and export now finish after their actual read/dialog work, without an
unrelated portfolio refresh. New regression tests exercise immediate customs
Save and retained-artifact reads. The complete 518-test frontend suite and the
full connected presentation/compliance browser subsequently passed.

One concurrent full frontend trial had 515 passes and one failed Python
diagnostic child (`status=null`, with a 90-second subprocess limit). Heavy
software-rendered browser checks were running simultaneously; resource
contention is suspected, not proved causal. An intermediate serial run was
stopped to include the newly found dialog repair. The final complete serial
run passed all 518 tests without changing that diagnostic or its timeout.
Failed/interrupted trials remain retained, not relabelled as passing.

The first API restart probe sampled a 200/read-back before the actual replacement
container started. Platform container state and startup logs caught that timing
proxy. A subsequent read-only assertion also mixed local/UTC `DateTime` values.
The accepted proof compares `DateTimeOffset` instants and reads actual retained
state after the confirmed replacement startup. There was one restart, not a
retry of any business or paid operation. No service-downtime measurement is claimed.

The first isolated Azure holdout attempt was rejected at admission because its
importer was changed without its fixed EORI/customs identity. This made no paid
call. The fixture now changes only those ownership fields together; document
facts/variants/thresholds remain frozen. The subsequent cloud trial passed,
and both verdicts plus the permission-restoration evidence remain retained.

The Azure CLI SDK test initially used the delegated scope as an Azure CLI
resource; `.default` fixed authentication. A previous SDK version-options
default serialized invalid `None`; explicit strict/fail policies now pass.

The first real expired cleanup job reported Succeeded and Graph DELETE returned
204 for both targets. Independent read-back instead found the application still
active, with the group/SP absent. A bounded eight-minute observation did not
establish convergence. The exact directory audit recorded
`DirectoryObjectNotFoundException` for the cleanup identity's application
deletion, despite the 204. This trial is FAIL, not deletion proof.

The repaired algorithm preflights both owners, deletes the application first
to allow its documented home-SP cascade, and requires both active lookups to
return 404 before deleting the group containing its retry identity. A retained
object or failed verification now fails explicitly and leaves the retry
mechanism alive. The existing exact probe application was retained and its
group/SP were deliberately recreated for the repaired trial; no administrator
manually deleted the residual to manufacture success.

The repaired canary execution `ch-c825cc-cleanup-probe-4jp26t7` first failed safely
while a cascaded service principal was still visible. Its platform retry verified
both directory objects absent and deleted the group. Independent reads at
03:33:15Z confirmed the probe group, original application, original SP and
recreated SP absent, while the main group/application/SP and API remained live.
The probe job was then retired by an exact one-delete Terraform apply.
The actual main execution `ch-c825cc-cleanup-demo-fypab60` logged
`cleanup_not_due`; no future main teardown is claimed from that no-op.

Ledger deployment exposed two genuine Azure SQL contract failures. An attempted
`GRANT GENERATE LEDGER DIGEST` failed with syntax error 102; the native generation
procedure is executable by public and the auditor instead receives the explicit
VIEW LEDGER CONTENT/SELECT permissions it needs. Native verification then failed
with error 574 inside a user transaction, including an `INSERT EXEC` approach.
The implementation now uses direct autocommit procedure calls, consumes both
native and return-code result sets, and requires return code zero plus verified
block coverage. The real administrator mutation/altered-root probe and separate
auditor checkpoint subsequently passed; failed trial logs remain retained.

## Outstanding acceptance

| Check | Current status |
|---|---|
| Actual Azure recovery/load scope | Pre-Ledger bounded load/duplicate test, actual API replacement/recovery, real worker zero/Running/zero timeline and managed SDK stop/restart/replay passed. These were not repeated as fresh Ledger-generation crash/load experiments. Production capacity and an in-flight ACA execution-worker crash experiment are not proved |
| C07 actual Computer Use at cloud URL / browser PKCE | BLOCKED: Computer Use returned no verified browser URL/web tree and withheld pixels, requiring the attempt to stop; no workaround or login was performed |
| C09 owner hands-on acceptance | Not granted for this rebuild |
| C10 complete automatic deletion | Exact `Application.ReadWrite.OwnedBy` granted/imported. Repaired expired canary PASS with independent directory/group absence; main pre-expiry no-op PASS; probe retired and main schedule active. Accepted exact-seven-day handoff/expiry still not recorded |
| Final seven-day handoff expiry | Not set; provisioning expiry remains provisional |
| C11 independent post-expiry cleanup/billing | Pending future expiry; not a present PASS |

The provisioning expiry is still `2026-10-27T18:00:00Z`, not an accepted seven-day
handoff deadline. The main cleanup schedule is now active every 15 minutes.
The first actual main job logged `cleanup_not_due` and preserved the group/API.
Neither that no-op nor job Succeeded alone proves future complete main deletion.

The current business read-back at 04:23:24Z has six Ready imports, a
`FiledSimulated` declaration with one mock receipt/effect, no pending/dead outbox
entries, 96 retained importer-a operation records Completed, and Recommended
commercial run `81f0057227f42985cadfd9057beed4b7`.
The actual cross-importer read returned 403 again.
There are **63 new-generation paid reservations plus 139 pre-reset = 202**
recorded reservations across these cloud generations. The new database's
500-reservation limit is not a lifetime USD cap or a claim that the earlier
139 calls became free. These counts are reservations, not a billed request total.

The private evidence set includes `python-handoff.xml`,
`frontend-final-sequential.log`, `managed-retry-and-replay.xml`,
`azure-reviewed-commercial.xml`, `azure-isolated-holdout.xml`,
`presentation-final-clean\presentation-proof.json`,
`cloud-ui-reviewed-final\cloud-browser.json`, `cloud-zero-wake-zero.json`,
`azure-pilot-load.json`, `azure-post-restart-proof.json`,
`azure-release-images.json` and `final-reconciliation-changes.json`.
The preliminary `azure-final-restart-readback.json` is superseded for restart
proof for the timing reason above. Detailed files remain local; this report is
the shareable result and limitation record.

Current-generation evidence includes `python-ledger-native.xml`,
`azure-ledger-functional.xml`, `cloud-ui-ledger\cloud-browser.json`,
`ledger-native-and-external-proofs.json`, `ledger-final-business-readback.json`,
`ledger-api-revisions.json`, `ledger-business-revisions.json`,
`ledger-execution-revisions.json`, `ledger-final-jobs.json`,
`ledger-unlocked-container.json`, `ledger-final-reconciliation.log`,
`ledger-post-business-executions.json` and
`ledger-post-business-and-permission-proofs.json`.
Ledger incarnation: `e49b9cbf-221e-4b7f-9908-295f0c9260fd`.
The source manifest records current working-tree hashes separately from earlier
pre-Ledger identities; an uncommitted source manifest is not a Git release.

The official Cost Management query, refreshed on 21 October, returned no rows,
not a zero bill.
The [architecture's seven-day USD 350 planning reserve](../../ARCHITECTURE.md#seven-day-planning-envelope)
is an assumption-based envelope below the authorized USD 1,500, not a hard cap.
Retrieved USD Sweden Central compute/SQL/ACR/broker meters, exact action-billing
documentation and the empty actual-cost response are retained locally. The
scheduler retail meter's unit interpretation is explicitly not presented as a
verified unit price.

## Reproduce the current checks

```powershell
uv run --directory apps\cbam-backend python -m pytest -q
uv run --directory apps\cbam-backend ruff check carbon_harbor tests
node --test --test-concurrency=1 apps\carbon-harbor\tests\*.test.mjs
node apps\carbon-harbor\scripts\presentation-diagrams.mjs
node tools\cbam-tests\build.mjs
```

Run the full CPU diagnostics and software-rendered browser proofs separately
on this shared machine; do not hide contention by relaxing test timeouts.

For opt-in managed proof set the isolated authenticated Azure profile,
`DURABLE_TASK_ENDPOINT` and `DURABLE_TASK_HUB=carbonharbor-integration`, then
run `tests\test_scheduler.py` **without another worker on that hub**.
Set `CBAM_TEST_URL` only for an intentionally selected real application.
`tests\test_live.py` performs paid calls and appends synthetic business records;
use its exact selectors for a repair instead of blindly repeating all work.

`browser.mjs` tests the complete local compliance UI on real managed execution.
`commercial-browser.mjs` adds the real-model commercial UI paths.
`presentation-check.mjs` additionally checks all presentation scenes, actual
diagram text bounds and reduced-motion/restoration behavior on an isolated copy
of the fresh public assets.

The Python replacement covers the retired Node acceptance surfaces through
`test_domain.py` (fixed-point, products, threshold, dates/rules),
`test_documents.py` (sources, frozen holdout, bounds/hostility),
`test_business.py` (revision/dependency/approval/effect/replay/recovery),
`test_api.py` (identity, scope, input and connected UI),
`test_paid_calls.py` (claims, caching, retry/unknown/cap),
`test_commercial.py` (independent oracle, adaptive tools, authority/staleness),
`test_ledger.py` (append-only enforcement, native procedure/return/block
contracts, external anchors, incarnation, bounds and least-privilege grants)
and managed/live/browser tests. Old 100,000-event/200-delivery figures are
deliberately not inherited. This is technical synthetic evidence, not measured
ROI, production capacity, legal certification or independent human segregation.
