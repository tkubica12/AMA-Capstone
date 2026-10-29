# Carbon Harbor: run and demonstrate

Carbon Harbor combines a source-to-declaration compliance journey with an adaptive
commercial opportunity investigation. **All business inputs, offers, verifier
exhibits, prices and registry effects are synthetic.** Azure model/OCR, identity,
database, storage, broker and Durable execution are real when running Azure mode.
No real supplier communication, order, purchase or filing is possible.

Start with [ARCHITECTURE.md](../../ARCHITECTURE.md) and its six ADRs. See
[deployment/recovery](deployment.md) and [actual verification status](verification.md).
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
uv run --directory apps\cbam-backend python -m carbon_harbor
```

Open `http://127.0.0.1:8080`. Local mode uses SQLite, retained files and local
PDF/XLSX parsing, but real managed Durable scheduling. Commercial runs use real
Foundry calls in both modes. A loopback Durable emulator is supported explicitly,
but does not count as the managed-service proof. Different stores/worker
registrations must never run concurrently on one task hub. Azure uses the
separate `carbonharbor-<data_epoch>` business hub.

Data is under `apps\cbam-backend\var`; built static assets under `public`.
Neither is image source or committed runtime state. Never reset a paid ledger
to make another attempt appear free. The API injects the connection marker into
its HTML entrypoint; the separately served framework remains view-only.

## Demonstrate compliance

1. Select **Load synthetic demo**. SHP-034 deliberately lacks indirect evidence
   and disagrees with customs. Annual preparation must reject incomplete work.
2. In Trade select SHP-034. Upload generated `SHP-034-clean.xlsx` from
   `artifacts\cbam-runs\local\fixtures`, then explicitly correct customs to 5200 t.
   Inspect original bytes, source anchors and retained history.
3. Attach the **fake verifier fixture** for the actual-data comparison. This is
   not accredited verification. Costs with missing components remain Unknown;
   scenario forecasts are not trained predictions or measured customer savings.
4. Prepare a draft. Operations cannot approve its funding. In local mode switch
   the header identity to Sofia / Finance, then Miguel / Declarant. In Azure use
   the authenticated role map; there is no persona-token shortcut.
5. Approve the exact artifact, request mock filing and wait for the recorded
   `SIMULATED-...` receipt. Acknowledged request, outstanding filing and recorded
   receipt are different states. Export the evidence pack.

The local identity selector names fictional people and preserves business data.
On success it closes and returns focus to the header; failures retain the prior
identity. Persistent workspace feedback exposes denied actions and unconfirmed
read-back. Completed approvals and pending/completed filing cannot be repeated.
Replacing a draft requires explicit confirmation and clears approvals.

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

**Present** opens the integrated narrative/guided workspace sequence.
[The presentation story](presentation-story.md) preserves the approved opening.
The twenty reference views remain available; all 21 presentation scenes retain
their atlas/camera behavior. Guidance never seeds, changes identity, approves,
files or starts a model. Unavailable evidence is labelled; skipping is explicit.

Four matching SVG and editable Excalidraw diagrams live in `diagrams`:
responsibilities, transactional history, commercial loop and Azure deployment.
Regenerate them with:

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
