# Carbon Harbor: run and demonstrate

Carbon Harbor combines a source-to-declaration compliance journey with an adaptive
commercial opportunity investigation. **All business inputs, offers, verifier
exhibits, prices and registry effects are synthetic.** Azure model/OCR, identity,
database, storage, broker and Durable execution are real when running Azure mode.
No real supplier communication, order, purchase or filing is possible.

Start with [ARCHITECTURE.md](../../ARCHITECTURE.md) and its six ADRs. See
[deployment/recovery](deployment.md), [actual verification status](verification.md)
and the [model evaluation and unit economics](model-evaluation.md).
Old Node workers and design documents were removed, not migrated or archived.

## Start locally

Prerequisites: Python 3.12, `uv`, Node 24 for browser/build tooling, the existing
approved framework-tool dependencies, and an installed Edge for browser checks.
Backend dependencies are locked to the approved Microsoft feed.

```powershell
uv sync --directory apps\cbam-backend --locked
node tools\cbam-tests\build.mjs
$env:AZURE_CONFIG_DIR = "<isolated profile authenticated to the intended tenant>"
$env:DURABLE_TASK_ENDPOINT = "<managed scheduler HTTPS endpoint>"
$env:DURABLE_TASK_HUB = "carbonharbor-integration"
$env:FOUNDRY_ENDPOINT = "<Foundry endpoint>"
$env:MODEL_DEPLOYMENT = "<deployment name; Azure uses evidence>"
$env:MODEL_FAMILY = "gpt-6-luna"   # explicit request semantics; gpt-4.1-mini only for rollback
uv run --directory apps\cbam-backend python -m carbon_harbor
```

Open `http://127.0.0.1:8080`. Local mode uses SQLite and retained files with real
managed Durable scheduling. When `DOCUMENT_ENDPOINT` and `FOUNDRY_ENDPOINT` are set,
supplier documents are read exactly as in Azure (Document Intelligence OCR for PDF,
Foundry extraction); with `FOUNDRY_ENDPOINT` only, PDFs are read from their text
layer and the extractor says "Local PDF text layer (no OCR) + Foundry"; without
either a deterministic local parser is used and the evidence says so. Commercial
and radar runs always use real Foundry calls. `MODEL_FAMILY` selects the request
semantics (`gpt-6-luna`: `max_completion_tokens`, no temperature,
`reasoning_effort: "none"`); an unknown family stops at start-up, and a response
from a different model is rejected.
A loopback Durable emulator is supported explicitly, but does not count as the
managed-service proof. Different stores/worker registrations must never run
concurrently on one task hub. Azure uses the separate `carbonharbor-<data_epoch>`
business hub (Terraform `data_epoch`: a full, owner-approved database reset).
Between rehearsals use **Start fresh demo** (Present mode `cast` slide or the account
panel) instead: an in-app demo epoch that partitions the importer's data and deletes
nothing, so a new `CBAM_DATA` folder is no longer needed.

Data is under `apps\cbam-backend\var`; built static assets under `public`.
Neither is image source or committed runtime state. Never reset a paid ledger
to make another attempt appear free. The API injects the connection marker into
its HTML entrypoint; the separately served framework remains view-only.

## Demonstrate compliance

1. As Mariana (Operations) open Trade and **Load the six demo imports**. Five
   supplier files are read and calculated on default values; SHP-034 stops with an
   evidence gap.
2. In Evidence, SHP-034's retained file shows the missing indirect-emissions line.
   **Request missing value from supplier** records a simulated request (no message
   is sent). Upload `SHP-034-clean.xlsx` from `artifacts\cbam-runs\local\fixtures`
   (also linked in the presentation guide).
3. **Review customs correction** and record the reviewed 5,200 t.
4. In Insights, **Attach received reports** adds the synthetic verifier reports for
   SHP-026, SHP-031, SHP-034 and SHP-040. Exposure is recalculated with verified
   actual emissions (EUR 2.78m on default values to EUR 1.26m). This is not
   accredited verification.
5. Prepare the annual draft. Switch to Sofia (Finance) to approve funding, then to
   Miguel (Declarant) to approve the exact draft, file to the mock registry and
   export the evidence pack. In Azure, Entra assigns the roles; there is no
   persona-token shortcut.

The local identity selector names fictional people and preserves business data.
Completed approvals and pending/completed filing cannot be repeated. Replacing a
draft requires explicit confirmation and clears approvals.

## Demonstrate the opportunity radar

Switch to Ines (Commercial) and open Growth. **Load market signals** seeds eight
synthetic Iberian tenders, requests and Scope 3 programmes. Supply options are
derived from the current compliance portfolio: verified, unverified or missing
evidence, intensity and CBAM per tonne against the default-value benchmark.
**Start AI opportunity scan** runs a bounded Foundry agent (12 turns, 80 tools) on
the managed Durable runtime; live tool calls appear while it works. Python owns
all economics. After the compliance demo the reference outcome is four
opportunities, three declines and one needs-facts signal; with an all-unverified
portfolio nothing qualifies. **Prepare offer** and **Submit to Finance** (Commercial),
then **Approve offer** as Sofia (Finance). Nothing is sent. Changed evidence or
signals make runs and offers stale.

## Demonstrate commercial investigation

Open Commercial and load an explicit frozen case. Edit/save the order goal and
constraints, then **Start Azure investigation**. The model chooses tools, while
Python owns product compatibility, capacity/deadline feasibility, landed cost,
contribution and funding calculations. Inspect exact offer/source versions,
alternative breakdowns and recorded tool calls. A persisted reload must show
the same run, not start a new one.

`competing-feasible-offers` selects MA-B; `missing-critical-freight` requests a
fact and leaves material totals unknown. Review an explicit corrected source
before starting a new investigation. Source changes mark prior proposals Stale
and block their approval. Zero turns produces Capped without a paid call.
Cancellation prevents new acceptance but cannot retract an in-flight provider
request. Request human review before Finance review; neither creates an order.

The nine frozen cases and independent Decimal oracle are in `commercial.py` and
the Python commercial tests. Adaptive investigation is useful for fact/tool
discovery; no claim is made that it beats deterministic arithmetic or proves ROI.

## Presentation and diagrams

**Present** opens 35 scenes: opening, cast, nine live compliance steps, results
and business case, the growth bridge and five live radar steps, the architecture
chapter (including the Chosen vs. Deliberately Omitted trade-offs table) and the close. See [the presentation story](presentation-story.md) for
the script, timings and business-case assumptions. Each scene's camera starts
briskly and settles in about 5.5 s; then only water and clouds move. Guidance
reads persisted state and offers a hand-over button when another person must act;
it never seeds, approves, files or starts a model by itself. Unavailable steps are
labelled and skipped explicitly.

Ten matching SVG and editable Excalidraw diagrams for the architecture chapter
live in `diagrams`. Regenerate them with:

```powershell
node apps\carbon-harbor\scripts\presentation-diagrams.mjs
```

## Operate and recover

`GET /api/operations` exposes scoped event/effect, outbox, execution and cumulative
paid-operation state. Traces and evidence packs require authentication. Recovery
must preserve original identities, revisions and recorded provider responses.

| State | Required response |
|---|---|
| NeedsReview | Inspect rejection and source; explicitly submit corrected evidence, never invent a fact |
| Stale revision/approval | Reload, review dependencies, prepare/review the new exact artifact |
| Paid outcome unknown | Inspect retained claim/provider evidence; never blindly repost |
| Known 429 | Bounded retained attempt/Retry-After policy and Durable timer; no immediate retry |
| Filing outcome unknown | Business consumer reconciles the original mock registry effect key |
| Dead outbox | Repair cause; scoped `POST /api/operations/redrive` with original ID and audit reason |
| Broker DLQ | Inspect exact message/error; repair before operational re-enqueue under original identity |
| Projection repair | `POST /api/pilot/rebuild` folds events with zero external calls |

The importer-wide SQL lock is an explicit consistency/throughput trade-off.
Production classification, official rule datasets, accredited verification,
regulatory retention, multi-region recovery and independent human segregation
remain outside this synthetic pilot. Automated checks cannot grant owner acceptance.
