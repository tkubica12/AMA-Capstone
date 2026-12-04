# Carbon Harbor architecture

**An event-sourced business process manager outside; managed durable Python
execution inside.** This is orchestration, not a worker-to-worker choreography.
Both layers are asynchronous. All production backend code is Python; JavaScript
is limited to the browser, rendering, build and browser-verification tools.

The implemented pilot covers the compliance journey, an adaptive commercial
order investigation and an opportunity radar that reuses verified compliance
evidence for growth. Every business record and commercial scenario is
synthetic. Extraction is not accredited verification. Funding approval does not
buy anything; filing and supplier clarification use explicitly simulated adapters.

## Two lifecycles, two histories

| Boundary | Application-owned business process | Managed case execution |
|---|---|---|
| Owner | `ProcessManager`, invoked by API commands and business-result consumer | Python Durable orchestrations and Durable Task Scheduler |
| Lifetime | Business events can arrive weeks apart | One document, calculation, commercial case or radar scan |
| Facts retained | Originals, revisions, extracted evidence, rules, calculations, approvals, proposal and receipt identities | Scheduled/completed activities, results, exceptions, timers and orchestration progress |
| Persistence | Azure SQL event streams and folded projections; original files in Blob | Managed scheduler execution history |
| Recovery | Rebuild projections from business events without external calls | Replay deterministic control flow using recorded activity outcomes |
| Authority | Accept results, reject stale work, choose next business stage, enforce human gates | Execute only the exact case authorized by the outer process |
| Retention | Application policy; this disposable demo is removed at its expiry (automatic cleanup, or the manual teardown when that is disabled) | Consumption history is retention-limited, not a regulatory archive |

Durable Task uses execution-history/event-sourcing techniques under the hood.
That removes our need to build a task-execution journal, timer service and replay
engine. It does **not** remove the business event store. Conversely, the business
store is not a second scheduler: `execution/<id>` contains request ownership and
acceptance metadata, not a copy of every Durable activity event.

## Components and deployment

![Logical responsibilities](docs/cbam/diagrams/mechanisms.svg)

| Component | Responsibility | Azure deployment |
|---|---|---|
| Browser | 3D atlas, authoritative business workspaces, guided presentation, PKCE login | Static assets served by the API |
| API | Authentication, scoped commands/read-back (incl. read-only digital worker profiles), source retention, outbox relay, terminal execution reconciliation | Container App; HTTP scaler, 0-1 replicas (300 s cooldown) |
| Business consumer | Accept retained results and advance the central business process; reconcile simulated filing effects | Container App; Service Bus scaler, 0-1 replicas |
| Execution worker | Run `document_case`, `calculation_case`, `commercial_case`, `growth_scan` and their activities | Container App; Durable orchestration/activity scalers, 0-2 replicas |
| SQL | Append-only ledger business events; mutable projections, inbox/outbox, paid-call records, counters and mock receipts | Entra-only Azure SQL Basic, private endpoint |
| Originals | Digest-addressed PDF/XLSX retention and read-back | Private, no-key, versioned Cool Blob |
| Business transport | Result notifications and mock filing commands | One Service Bus Standard queue, `business` |
| Managed execution | Durable dispatch, history, timers, replay and instance identities | Durable Task Scheduler Consumption |
| Model/OCR | Structured extraction and adaptive tool selection; no financial authority | Pinned Foundry deployment (`gpt-6-luna`, explicit request semantics per model family, response identity checked; [model evaluation](docs/cbam/model-evaluation.md)); Document Intelligence prebuilt read |
| Bootstrap / cleanup | Schema and contained-user grants / expiry-gated owned-resource removal | Separate Container Apps jobs and managed identities; the cleanup job exists only with `enable_automatic_cleanup` (disabled for the current run, see below) |
| Ledger audit | Verify historical external checkpoints, generate/export/read back a new native SQL digest | Hourly Container Apps job; separate audit identity and private `ledger-digests` container, no locked retention |
| Observability | W3C `traceparent` correlation across API, Service Bus, Durable scheduling and Foundry; token/latency histograms and structured JSON logs | Application Insights backed by Log Analytics (`azurerm_application_insights.pilot`) + OpenTelemetry SDK (`carbon_harbor/telemetry.py`), plus Azure Monitor `ledger-failed` metric alert |

SQL and Blob are private. Scheduler, Service Bus and AI endpoints are publicly
reachable over authenticated TLS; the design does not claim an all-private
network. Container Apps is VNet-integrated. Each role uses its own managed identity
and ACR pull authorization. Execution cannot append domain events, modify domain
projections or create filing receipts; it can retain execution results and paid
I/O records. `bootstrap.py` defines the SQL grants.

The verified Durable scaler is language-independent. Terraform uses the ARM-native
AzAPI Container App resource because the installed AzureRM provider's custom-scaler
enumeration rejects `azure-durabletask-scheduler`. This is not a custom always-on
polling service. Local/SDK verification uses a separate
`carbonharbor-integration` task hub and must not share the live worker's hub.

## Why SQL, and what the event history lets us explain

SQL gives the outer process **one atomic consistency boundary** for the event,
its projection, concurrency revision, inbox and outgoing work. It also makes the
business history directly queryable: how many processes exist, their current
states, which step is waiting, when a change occurred, and how long a business
case has elapsed. Current-state dashboards use folded projections; investigations
use retained events and join their importer/stream/revision identities.

For example, these are real schema-level queries, not model-generated metrics:

```sql
SELECT scope, JSON_VALUE(body, '$.status') AS status, COUNT(*) AS processes
FROM dbo.streams
WHERE id LIKE 'shipment/%'
GROUP BY scope, JSON_VALUE(body, '$.status');

SELECT scope, stream, COUNT(*) AS events,
       MIN(known_at) AS first_recorded_at, MAX(known_at) AS last_recorded_at,
       DATEDIFF_BIG(second, CONVERT(datetimeoffset, MIN(known_at)),
                           CONVERT(datetimeoffset, MAX(known_at))) AS recorded_elapsed_seconds
FROM dbo.events
WHERE scope = @importer
GROUP BY scope, stream;
```

The first query counts shipment process states, not every kind of business
process. The second measures recorded chronology, not CPU/model duration, and
does not imply that an unfinished case is complete. Production reporting needs
explicit definitions, authorization, suitable indexes/projections and isolation
from the write workload; Basic-tier pilot queries are not a BI capacity claim.

An event is a fact that was recorded, not a mutable current-state row. Corrections,
cancellations and compensating actions append new facts; they do not rewrite
what the system previously knew. This supports audit explanation and future
independent observers while leaving the central business routing orchestrated.

### SQL Ledger: append-only enforcement plus verifiable history

`dbo.events` is created as an **append-only SQL ledger table**. SQL rejects
UPDATE, DELETE and TRUNCATE, including ordinary DML by a database administrator.
Only this table is ledger-enabled: projections and delivery/paid-operation
state must still change normally. Rebuilding projections is not erasing events.
Local SQLite guards UPDATE/DELETE/REPLACE, but is explicitly not cryptographic
SQL Ledger and cannot provide equivalent administrator protection.

Ledger builds SHA-256/Merkle transaction hashes and chained block hashes. A
native database digest can leave SQL and later be checked by SQL's native
verification procedure, including against an appropriately restored database.
**This is not a personal digital signature on every event, proof of input truth,
a backup, or automatic AI Act/CBAM compliance.** The digest covers protected
ledger rows, not every mutable operation record or original blob in the system.

The audit job first verifies the 48 most recent exported digests, then generates a new one,
writes it without overwrite, reads it back and checks verified-block coverage.
An external incarnation manifest prevents silently accepting a different history
under the same database name. API/execution identities cannot write the digest
container; the audit identity cannot write business events.

For this demo the destination is private, versioned **unlocked** Blob storage.
It is outside the SQL instance, but not WORM or independently governed archival:
someone controlling both stores can still attack both. Production anchoring can
use locked immutable Blob storage under a separate authority or Azure
Confidential Ledger. No irreversible retention lock, legal hold or external
blockchain is created in the disposable demo.

### Change capture is an extension option, not the current work transport

Azure SQL offers CDC and Change Tracking, but neither automatically makes a
business event stream or replaces delivery/checkpoint management. **CDC is not
supported on our DTU Basic tier**; DTU S3+ or a suitable vCore tier is required.
We therefore keep the transactional outbox and Service Bus, including their
native worker wake-from-zero behavior. Future loosely coupled observers should
receive semantic events through dedicated topic subscriptions, not steal
commands from the process manager's work queue. CDC-based analytics remains a
documented option, not a capability we claim to have enabled.

The reset boundary is the disposable database and its Durable task-hub
generation, controlled by `data_epoch`. Stop roles, replace both, bootstrap,
then restart. Dropping/truncating individual ledger rows is not a reset path.
The demo and its unlocked digest storage remain deletable as a whole.
See [ADR 0006](docs/cbam/adr/0006-append-only-ledger-and-external-digests.md)
for trust assumptions, constraints and primary sources.

## One compliance transition

1. A scoped command checks role and expected revision. Original bytes are retained
   under their digest. The SQL transaction appends a domain event, folds its state
   and records the next work intent together.
2. The API relay submits a stable Durable instance ID. It never replaces a
   completed or failed instance. An existing instance must have the same workflow
   name and input hash.
3. The document orchestration schedules activities for source reading, optional
   Azure OCR, structured extraction and exact source validation. Clock, network,
   credentials, database reads and model calls stay outside replayed control flow.
4. An activity retains the final result in SQL and enqueues only its identity/hash.
   The relay publishes that notification to `business`.
5. The business manager checks scope, owner, result hash, current input/rule
   revisions and inbox identity. Only it accepts evidence and requests a new
   calculation case. Activities never publish a downstream calculation command.
6. Deterministic Python calculates exposure and customs reconciliation. Accepted
   results become business events. A stale execution cannot overwrite newer input.

![Transactional history and acceptance](docs/cbam/diagrams/history.svg)

Events, projections and intents commit in one serializable SQL transaction guarded
per importer. This deliberately favors consistency and a simple auditable pilot
over maximum throughput. SQLite WAL/`BEGIN IMMEDIATE` supplies the same transaction
contract for local tests; it is not Azure capacity evidence. Inbox keys survive
broker duplicate-detection windows. The outbox is at-least-once, not exactly-once.

## Replay, retry and paid AI outcomes

Determinism, idempotency and replay are different properties:

- **Deterministic orchestration:** the same recorded history chooses the same
  control flow. Durable returns the saved activity result instead of redoing it.
- **Idempotent business acceptance:** duplicate result delivery changes business
  state once under its inbox, execution and artifact identities.
- **At-least-once activity execution:** a worker can die after an external effect
  but before its result is recorded. Durable alone cannot make a paid model
  request exactly-once.

Before a paid POST, `Store.claim` commits its stable step ID, complete sanitized
request/input hash, attempt count and cumulative budget reservation. The raw
provider response is retained before interpretation. A completed response is
reused. A claim without a reliable response is `Claimed`/`OutcomeUnknown` and
cannot blindly issue another POST. Transport timeout is not evidence of rejection.
An operator must investigate; a new source revision is a new explicit attempt,
not an undocumented replay.

Ownership, current input/dependency revisions, cancellation and expiry are
checked inside the same importer-locked transaction as the paid claim and
reservation. That commit is the authorization boundary: earlier cancellation
prevents a new claim/POST. An already authorized in-flight call may finish, but
cannot revive the cancelled business result.

Only a known HTTP 429 rejection can be retried automatically: at most three paid
attempts, never before the retained provider Retry-After deadline. Durable timers
handle remaining waits, with a 120-second cumulative wait budget per paid step.
Paid activities have no additional SDK retry policy: this single Durable timer
loop owns all their retry waits, including replay. Generic bounded SDK retries
apply only to non-paid activities.
Malformed or excessive windows fail closed. Other activity retries are bounded
and cannot bypass this ledger. The global default is 500 reserved paid operations,
including known rejections and potentially charged unknown requests.

Application projection rebuild does not schedule work, call a model or repeat
filing. Scheduler replay and an intentional new AI investigation are never
presented as the same operation.

## Commercial agent

![Durable commercial loop](docs/cbam/diagrams/agent-runtime.svg)

`commercial_case` is a bounded tool-using agent, not a narrated fixed pipeline.
Foundry chooses `list_offers`, `read_offer`, `evaluate_offer`,
`request_missing_fact` and `conclude` through typed allowlists. Each model step
and tool step is a Durable activity with recorded results. There are at most
eight model turns and 24 tool calls. Zero-turn admission and cancellation do not
authorize a new paid request.

Python tools calculate whole-order landed cost, margin, funding, compatibility,
capacity and deadline feasibility. A conclusion must read/evaluate the complete
offer inventory and choose the highest feasible known margin, with a lexical
tie-break. Missing decision-critical facts produce `NeedsFacts`, not fabricated
zeros or a definitive `NoGo`. This deterministic selection baseline is also the
oracle against which the model's investigation is checked; the agent adds
adaptive fact/tool discovery, not better arithmetic or proven commercial growth.

Recoverable decision-precondition rejections are returned to the model as
explicit recorded tool errors, under the same eight-turn/24-tool budget. An
unsupported `NoGo` cannot become accepted business state; the agent may correct
its choice to `NeedsFacts`. Unknown tools, scope/argument overrides, cancelled/
stale owners and infrastructure errors still fail closed rather than being
turned into success-shaped observations.

Current catalog, offer, source and rules digests bind admission and human review.
Changed inputs invalidate old proposals and in-flight results. Cancellation closes
outer acceptance and requests termination; it does not assert an already
in-flight provider request was stopped. Model rationale and selected tool calls
are shown, not hidden chain-of-thought. No tool can grant a role, approve its own
proposal, send a supplier message or place an order.

## Opportunity radar

`growth_scan` reuses the same bounded-agent runtime for a different question:
which synthetic market signals (tenders, customer requests, Scope 3 programmes)
can be won profitably because our supplier evidence is verified? Foundry chooses
`list_signals`, `read_signal`, `list_supply`, `evaluate_match`,
`record_missing_fact` and `conclude`; at most 12 model turns and 80 tool calls.
Signal text is untrusted data: an embedded instruction is flagged and has no
authority.

Supply options are derived, not stored: each supplier's Verified, Unverified or
Missing status, intensity and CBAM cost per tonne come from the current
compliance portfolio, with a default-value benchmark for the same terms. Python
evaluates product, capacity, delivery window, intensity threshold, premium
eligibility, landed cost and margin against the policy minimum. A conclusion
must classify every signal once (shortlist, declined, needs facts), evaluate
every product-compatible option and shortlist the highest-margin feasible one;
a rejected conclusion lists every problem so the model can correct it in one
turn. Live progress is written as non-authoritative operation rows by the
activities and read by the UI; it never creates business events.

Commercial prepares an offer from an exact run artifact and submits it; only
Finance approves it, and the agent cannot. Capacity is reserved across current
offers. Catalog, supplier-evidence or rules changes make runs and offers stale.
No offer, tender response or message is sent.

## Compliance and human authority

Versioned synthetic 2026 rules support grey/white clinker and a bounded urea case
with separately attributed ammonia precursor evidence. Six-place fixed point and
two-place half-up money are explicit policies. Missing factors, unsupported
classifications/units, ambiguous labels and unsourced fields stop the case.
Only full-year 2026 rule revisions are supported; future/mid-year effective
dates are rejected rather than silently applied.

The 50-tonne threshold is importer-year aggregate, not per shipment. Existing
2026 obligations use import-quarter prices, not purchase-day repricing.
Unknown costs remain null; negative scenario differences remain negative.
The actual-data route requires a clearly fake verifier fixture; OCR is not
verification. Production legal datasets, classification and accredited evidence
remain outside this synthetic contract.

Separate Finance and Declarant permissions bind the exact annual artifact and
current dependencies. Source, customs or rules changes require renewed review.
`Dispatching`/`OutcomeUnknown` freezes dependencies. The mock registry retains one
receipt under the original effect key, so timeout-after-effect can reconcile
without another effect. One tester with all roles proves authorization checks,
not independent human segregation of duties.

## Operations, lifecycle and limits

API liveness detects a stopped relay; readiness also checks SQL. Fatal supervised
worker errors are logged and stop their process; platform restart is not reported
as successful business completion. Outbox publication and Service Bus delivery
are each bounded at five attempts. Dead outbox redrive requires an authenticated
scoped operator, a recorded repair reason and the original payload/instance ID.
It cannot clear a paid-call unknown or replace a scheduler instance.

With `enable_automatic_cleanup` (the default), the scheduled cleanup runs every 15 minutes, does nothing before expiry, then
checks exact resource IDs, run/expiry tags and Entra ownership. It deletes the
owned application first, allows its home-service-principal deletion cascade,
and independently verifies both active objects return 404 before requesting
resource-group deletion. A 204 alone is insufficient: if removal fails or an
object remains visible, the cleanup identity/job remains available to retry.
Graph `Application.ReadWrite.OwnedBy` needs tenant-admin consent; Azure resource
group ownership alone is insufficient. Actual probe deletion, not tags or a
configured cron, is required evidence. That path was proven on the earlier run
`durable-python`, which its cleanup removed after expiry (historical evidence in
[verification](docs/cbam/verification.md)).

Current state: run `harbor-1029` was deployed with `enable_automatic_cleanup=false`
because tenant-admin consent was unavailable. It has no cleanup job, identity or
Graph grant, so nothing deletes it automatically. Its expiry tag is
2026-11-30T18:00:00Z ([verification](docs/cbam/verification.md)). The application
still refuses paid work after `expires_at`, and the operator removes the run with the
reviewed manual teardown in [deployment](docs/cbam/deployment.md).

The owner authorized at most USD 1,500 and seven days of demo availability after
verified handoff. Azure budget notifications are delayed native-currency alerts,
not a hard dollar spending stop. Replica, turn, tool, document and paid-operation
caps are separate controls. Application write-once semantics and Blob versioning
are not legal WORM retention. SQL Basic, one region and bounded synthetic tests
do not establish production throughput, disaster recovery, legal compliance,
customer ROI or human acceptance.

### Seven-day planning envelope

The working forecast is **USD 350 reserved for seven days**, not a bill, a hard
cap or a promise of zero idle cost. On 20 October 2026 the official USD Sweden
Central retail API returned USD 0.000024/vCPU-second and 0.000003/GiB-second.
Keeping all four maximum replicas active continuously (API + business + two
execution, each 0.5 vCPU/1 GiB) would therefore be about USD 36.29 for compute,
before free grants. SQL Basic at 0.161/day, ACR Basic at 0.1666/day and Service
Bus Standard at 0.013441/hour add about USD 4.55. Idle workers normally reduce
the compute component, not the other services.

The remaining envelope includes USD 50 for networking, storage, logs, builds
and requests; USD 100 for bounded model/OCR work; USD 80 for scheduler work
under a 20,000-action planning assumption; and USD 25 for cleanup/uncertainty,
rounded upward. Those allowances are assumptions, not measured usage or
independent hard limits. In particular, paid-call reservations do not meter
all scheduler actions. The scheduler retail meter's unit interpretation must
be reconciled with actual billing; its allowance is not an asserted unit price.
The actual Cost Management query returned no rows, which means billing is not
yet available, **not** that this run cost zero. Reforecast if duration, activity
or service configuration changes; do not extend an unverified deployment
indefinitely while lifecycle verification or human acceptance remains incomplete.

Sources: [official retail API](https://prices.azure.com/api/retail/prices),
[scheduler billing/actions](https://learn.microsoft.com/en-us/azure/durable-task/scheduler/durable-task-scheduler-billing).
Exact retrieved meters and the empty actual-cost response are retained with
the local verification evidence, not inferred from a pricing calculator.

### Threats, controls and residual risks

| Threat/failure | Implemented boundary | Residual risk |
|---|---|---|
| Untrusted source or model instruction | Bounded documents, strict provenance/schema, typed tool allowlists, deterministic arithmetic and server-side authorization | Finite synthetic tests do not establish general extraction accuracy or legal correctness |
| Cross-importer access or stale approval | Exact Entra tenant/audience/delegated scope, object/importer allowlists, revision/digest checks and atomic paid admission | The pilot owner spans roles; this is not independent human segregation |
| Duplicate or uncertain external effect | Paid ledger, inbox/outbox, stable workflow/effect IDs, retained raw responses and explicit unknown outcomes | A provider can finish an authorized in-flight call after cancellation; unknown outcomes may require manual investigation |
| Data exposure or evidence loss | Private SQL/Blob, managed identities, minimal SQL grants and source/history retention | Other service endpoints are authenticated public endpoints; no legal WORM archive, multi-region recovery or production HA is claimed |
| Unexpected consumption or orphaned resources | Replica/document/agent/paid-call bounds, expiry checks, budget alerts; exact-owned scheduled cleanup when tenant-admin consent exists (canary deletion verified on the earlier run). The current run has no automatic cleanup and relies on the manual teardown by expiry | Alerts are delayed, static requests/other services still cost money; a missed manual teardown leaves the current run running after expiry; independent post-expiry absence/billing remains a separate gate |

## Two agent patterns, one trust boundary

One enterprise needs two complementary agent architectures separated by a hard
read-only trust boundary (`two-patterns` slide and [diagram](docs/cbam/diagrams/two-patterns.svg)):

- **Carbon Harbor (System of Record — bounded, deterministic):** owns regulated
  CBAM calculations, append-only SQL Ledger events, `Store.claim` paid-call
  idempotency, Durable Task replay and hash-bound human approvals.
- **Digital Workers in Microsoft Teams (Barnacle & Albatross — autonomous,
  learning coworkers on ACA Sandboxes / Microsoft Agent 365):** handle open-ended
  human coordination and exploration outside the compliance ledger via scoped
  read-only MCP profiles (`compliance_reader` for **Barnacle**, `growth_reader`
  for **Albatross**). Both authenticate with dedicated Entra Agent Identities and
  Agent User OIDs; Carbon Harbor enforces server-side `403 FORBIDDEN` on every
  `POST` from either worker and isolates their `GET` scopes (`auth.py`, `api.py`).

## Chosen vs. deliberately omitted alternatives

Every omitted Azure or agentic service is a deliberate boundary decision rather
than an oversight; the table below summarizes the pilot choice, the rejected
alternative and the explicit trigger for adopting it in production (also
presented on the `alternatives` architecture slide):

| Boundary | Chosen for pilot | Deliberately omitted in pilot | Why & when production adds it |
|---|---|---|---|
| System of record & audit | Azure SQL append-only Ledger + transactional outbox | Microsoft Fabric / Cosmos DB as core transactional store | Single ACID transaction binds event, projection, concurrency revision and outbox plus DB-enforced append-only hashes. Production adds Microsoft Fabric as a read-only downstream CSRD / Scope 3 analytics consumer via CDC or a semantic event topic. |
| Agent orchestration | Two-level event-sourced `ProcessManager` + Durable Task Scheduler Python | Foundry Agent Service / LangGraph | Keeps multi-month business history separate from short-lived execution replay, owns `Store.claim` paid-call ledger and `OutcomeUnknown` stops, and eliminates hidden SDK retry loops. |
| Tool & agent boundary | Typed in-process Python tool allowlists | MCP / A2A servers for internal math | Eliminates extra network hops and auth surfaces around regulated CBAM arithmetic and margin checks. Production adds MCP / A2A when federating external/cross-organization systems or connecting long-lived digital workers. |
| Model tier | Small model (`gpt-6-luna`) + deterministic validators | Frontier reasoning model (`gpt-5.6-terra`) | Measured 100% oracle match at 24–30× lower variable cost per agentic run; unstructured benchmark (3 Dec 2026) confirms 9/9 clean docs & 12/12 free-text RFQs vs. 0/3 & 1/4 for naive deterministic parsers at ~USD 0.0015 per 9-case run. |
| IaC & observability | Terraform (`azurerm` + `azapi`) + OpenTelemetry / App Insights | Bicep-only / ad-hoc console logs | AzAPI natively configures the `azure-durabletask-scheduler` scaler alongside explicit plan review gates; OpenTelemetry correlates W3C `traceparent` across API, Service Bus, Durable scheduling and Foundry without logging document contents. |

## Observability, tracing and SLO targets

`carbon_harbor/telemetry.py` instruments every role (`carbon-harbor-<role>`)
with OpenTelemetry tracing, metrics and single-line structured JSON logs
enriched with `trace_id` and `span_id`. No document text, bearer tokens or
personal data are written to spans or logs.

- **Distributed trace propagation:** FastAPI middleware extracts incoming W3C
  `traceparent` headers (or starts a root span) and returns `X-Trace-Id`; the
  outbox relay injects `traceparent` into Service Bus `application_properties`
  and wraps Durable scheduling; the business consumer extracts `traceparent`
  into a child span; `Activities.paid_post` records per-step AI latency, cache
  hits, HTTP status and token counters (`cbam.ai.tokens`, `cbam.ai.paid_calls`,
  `cbam.ai.call.duration_ms`).
- **Exporters:** Azure Container Apps roles receive
  `APPLICATIONINSIGHTS_CONNECTION_STRING` (backed by Log Analytics) and
  `Monitoring Metrics Publisher` RBAC; local setups can also set
  `OTEL_EXPORTER_OTLP_ENDPOINT` for OTLP/HTTP collectors or run in-process with
  zero network traffic. `GET /api/operations` surfaces the active exporter,
  service name, current `traceId` and target SLO table.
- **Target production SLOs vs. observed pilot timings:**

| Signal | Target production SLO | Observed pilot / arena evidence |
|---|---|---|
| API read latency (p95) | ≤ 250 ms | Local/live health & portfolio reads sub-100 ms; not load-tested at production concurrency |
| API command commit (p95) | ≤ 500 ms | Single SQL transaction per importer; Basic-tier pilot is not a throughput benchmark |
| Document extraction E2E (p95) | ≤ 15 s | Arena `gpt-6-luna` holdout p50 2.4 s / p95 3.1 s; unstructured prose p50 3.17 s / max 7.75 s (excl. OCR/scheduler dispatch) |
| Opportunity radar scan E2E (p95) | ≤ 75 s | Arena in-process p50 13.2 s / p95 15.7 s; historical managed-scheduler live scan 60–68 s (`gpt-4.1-mini`) |
| Ledger digest audit job | 0 failed hourly runs | Azure Monitor alert `ch-*-ledger-failed` defined in `infra/cbam/ledger.tf` (plan-validated; apply with next rollout) |
| Dead outbox deliveries | 0 unresolved | `GET /api/operations` reported 0 unpublished and 0 dead entries on `harbor-1029` pre-rollout checks |

## Decisions and evidence

- [ADR 0001: two-level orchestration](docs/cbam/adr/0001-two-level-orchestration.md)
- [ADR 0002: SQL, outbox and Service Bus](docs/cbam/adr/0002-sql-outbox-and-service-bus.md)
- [ADR 0003: Python and managed Durable execution](docs/cbam/adr/0003-python-durable-execution.md)
- [ADR 0004: nondeterministic paid I/O and authority](docs/cbam/adr/0004-paid-io-and-human-authority.md)
- [ADR 0005: hosting, identity and disposable lifecycle](docs/cbam/adr/0005-hosting-identity-and-lifecycle.md)
- [ADR 0006: queryable history, append-only Ledger and external digests](docs/cbam/adr/0006-append-only-ledger-and-external-digests.md)
- [Run and demonstrate](docs/cbam/README.md), [deploy/recover](docs/cbam/deployment.md),
  [actual verification status](docs/cbam/verification.md).

Primary platform references: [Durable agent patterns](https://learn.microsoft.com/en-us/azure/durable-task/sdks/durable-agents-patterns),
[deterministic orchestration constraints](https://learn.microsoft.com/en-us/azure/azure-functions/durable/durable-functions-code-constraints),
[Container Apps Durable autoscaling](https://learn.microsoft.com/en-us/azure/durable-task/sdks/durable-task-scheduler-auto-scaling),
[event sourcing](https://learn.microsoft.com/en-us/azure/architecture/patterns/event-sourcing),
[Graph application deletion](https://learn.microsoft.com/en-us/graph/api/application-delete?view=graph-rest-1.0).
Implementation proof and unresolved checks belong in the verification report,
not inferences from these product documents.
