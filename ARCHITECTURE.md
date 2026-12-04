# Carbon Harbor — System Architecture

Carbon Harbor separates regulated EU CBAM compliance from exploratory teamwork through a hard trust boundary.

## 1. Two-Pattern Architecture

| Layer | Role | Runtime | Authority |
|---|---|---|---|
| **Carbon Harbor Core** | Formal system of record: evidence intake, deterministic CBAM and margin math, approvals, filing | Azure Container Apps (Python), Azure SQL Ledger, Durable Task Scheduler, Foundry `gpt-6-luna`, Document Intelligence | Authorized humans (`operator`, `finance`, `declarant`, `commercial`) |
| **Teams Digital Workers** | Everyday teamwork in Microsoft Teams: gap chasing, cron reminders, interactive HTML widgets, Adaptive Cards, governed skill learning | Azure Container Apps Sandboxes (Memory hibernate), Microsoft Agent 365, Private MCP Sandbox | Strictly read-only (`compliance_reader`, `growth_reader`; every `POST` returns HTTP `403`) |

## 2. Core Data and Execution Flow

1. **Ingress and RBAC (`api.py`, `auth.py`):** FastAPI validates Entra ID bearer tokens (and optional read-only reviewer passcodes). It checks importer scope and role permissions before every action.
2. **Outer Business Process (`process.py`, `service.py`, `store.py`):** One SQL transaction appends an immutable business event to `dbo.events` (`LEDGER = ON, APPEND_ONLY = ON`), folds the read projection, and inserts an outbox row. Rebuilding projections reads events without invoking AI.
3. **Inner AI Execution (`workflows.py`, `activities.py`, `runtime.py`):** Azure Durable Task Scheduler (Python SDK) orchestrates document extraction (`document_case`), deterministic recalculation (`calculation_case`), and commercial opportunity scans (`growth_scan`). Workers scale to zero on idle (`api` 0–1, `business` 0–1, `execution` 0–2).
4. **Paid-I/O Safety (`store.py: claim`, `activities.py`):** Each paid model or OCR call commits a claim row before `POST` and saves raw output before parsing. Crashes stop as `OutcomeUnknown` instead of blindly retrying. Only known HTTP `429` responses retry with Durable timers.
5. **Deterministic Arithmetic (`cbam.py`, `commercial.py`, `growth.py`):** Python owns 100% of tCO2e, EUR exposure, landed cost, and margin calculations. LLMs select tools and parse unstructured prose; validators verify verbatim source anchors.
6. **External Audit Checkpoints (`ledger.py`, `infra/cbam/ledger.tf`):** An hourly Container Apps job under a dedicated read-only audit identity verifies prior digests and exports SHA-256 SQL Ledger checkpoints to private versioned Blob storage.
7. **Observability (`telemetry.py`):** OpenTelemetry exports W3C `traceparent` spans, metrics, and structured JSON logs across API, Service Bus, Durable Task, and Foundry to Application Insights.

## 3. Repository Layout

| Path | Responsibility |
|---|---|
| `apps/cbam-backend/carbon_harbor/` | Python API, `ProcessManager`, SQL Ledger store, Durable workflows, Foundry/OCR activities, OTel telemetry |
| `apps/cbam-backend/evaluation/` | Structured model arena, unstructured prose/RFQ benchmark, showcase seeder |
| `apps/carbon-harbor/` | 3D Mediterranean WebGL UI, Workspaces, Present Mode (Walkthrough + embedded full-screen Teams clips + Azure proof slides) |
| `apps/digital-workers/` | Role blueprints (`@Barnacle`, `@Albatross`), private read-only MCP server (`carbon-harbor-mcp/`), Teams video EDL pipeline |
| `infra/cbam/` | Terraform (AzureRM + AzAPI) deployment for Sweden Central |
| `docs/cbam/` | Architecture Decision Records (`adr/0001–0007`), one-pager, deployment guide, evaluation, verification, Teams player |

## 4. Architecture Decision Records

- [ADR 0001](docs/cbam/adr/0001-two-level-orchestration.md): Two-level orchestration (outer business events vs. inner AI steps)
- [ADR 0002](docs/cbam/adr/0002-sql-outbox-and-service-bus.md): Azure SQL event store, transactional outbox, and Service Bus
- [ADR 0003](docs/cbam/adr/0003-python-durable-execution.md): Python backend and managed Durable Task Scheduler
- [ADR 0004](docs/cbam/adr/0004-paid-io-and-human-authority.md): Paid-I/O claim guard and server-enforced human authority
- [ADR 0005](docs/cbam/adr/0005-hosting-identity-and-lifecycle.md): Scoped managed identities, scale-to-zero hosting, and lifecycle expiry
- [ADR 0006](docs/cbam/adr/0006-append-only-ledger-and-external-digests.md): Append-only SQL Ledger and external digest verification
- [ADR 0007](docs/cbam/adr/0007-digital-workers-read-only-boundary.md): Read-only Teams Digital Workers (Hermes on ACA Sandboxes)
