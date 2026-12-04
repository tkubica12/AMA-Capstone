# Carbon Harbor

**Evidence into control. Control into growth.**  
*Tomáš Kubica — Solution Engineer, Czechia, EMEA · Azure Master Architect Capstone*

Carbon Harbor is an auditable AI platform for EU CBAM compliance and low-carbon commercial opportunity discovery, paired with autonomous read-only Digital Workers (`@Barnacle` and `@Albatross`) in Microsoft Teams.

## Quick Links

| Deliverable | Path / URL |
|---|---|
| **Live Azure App (Sweden Central)** | https://ch-d9e41e-api.redsmoke-968680e5.swedencentral.azurecontainerapps.io *(scale-to-zero; expiry `2026-12-18`)* |
| **Executive One-Pager** | [Standalone HTML](docs/cbam/carbon-harbor-one-pager.standalone.html) · [PDF (A4)](docs/cbam/carbon-harbor-one-pager.pdf) |
| **Teams Digital Workers Player** | [Standalone Offline Player](docs/cbam/teams-demo-player.html) · [Playbook](docs/cbam/teams-demo-playbook.md) |
| **System Architecture & ADRs** | [ARCHITECTURE.md](ARCHITECTURE.md) · [ADRs 0001–0007](docs/cbam/adr/) |
| **Evaluation & Verification** | [Model Evaluation](docs/cbam/model-evaluation.md) · [Verification Evidence](docs/cbam/verification.md) · [Deployment Guide](docs/cbam/deployment.md) |
| **Published Thought Leadership** | [Digital Worker Hermes on Azure](https://tomaskubica.cz/en/2026/digital-worker-hermes-na-azure/) |

## Visual Preview

| 3D Compliance & Exposure Proof | 3D Opportunity Radar (Iberia) |
|---|---|
| ![Compliance Results](docs/cbam/screenshots/04-results.jpg) | ![Opportunity Radar](docs/cbam/screenshots/06b-radar-3d.jpg) |

| Live Azure Sweden Central Resources | Live Durable Task Scheduler Timeline (`34 s`) |
|---|---|
| ![Azure Resources](docs/cbam/screenshots/azure-proof/01-resources.jpg) | ![Durable Timeline](docs/cbam/screenshots/azure-proof/05-durable-timeline.jpg) |

## Architecture Summary

1. **Formal AI Platform (`apps/cbam-backend/`, `apps/carbon-harbor/`, `infra/cbam/`):**
   - **Event-sourced Azure SQL Ledger (`dbo.events`):** Append-only business history, transactional read projections, outbox, and hourly external SHA-256 digest checks.
   - **Durable AI Execution:** Durable Task Scheduler (Python SDK) orchestrates Foundry `gpt-6-luna` and Document Intelligence. Python owns 100% of CBAM tCO2e, EUR exposure, and margin math. `Store.claim` blocks blind retries on unknown paid outcomes.
   - **Scale-to-Zero & Telemetry:** Azure Container Apps (`api` 0–1, `business` 0–1, `execution` 0–2), private SQL/Blob, Service Bus, and OpenTelemetry W3C `traceparent` spans to Application Insights.
2. **Read-Only Teams Digital Workers (`apps/digital-workers/`):**
   - **`@Barnacle` (Compliance Autopilot)** and **`@Albatross` (Growth Autopilot)** run in isolated ACA Sandboxes (Memory hibernate, ~1–2 s wake) as dedicated Entra Agent Users via Microsoft Agent 365.
   - Both read Carbon Harbor strictly through a private loopback MCP server (`compliance_reader` / `growth_reader`; all write requests return `403 FORBIDDEN`).
   - Built-in **Present Mode** plays all 7 live Teams recordings full-screen alongside the 3D Mediterranean atlas and Azure proof captures.

## Local Run & Verification

```powershell
# 1. Build 3D UI, fixtures, Teams clips, and Azure proof captures
node tools\cbam-tests\build.mjs

# 2. Run unit tests (frontend + backend)
node --test apps\carbon-harbor\tests\presentation.test.mjs
uv run --directory apps\cbam-backend pytest -q

# 3. Start local showcase preview on http://127.0.0.1:8080
apps\cbam-backend\.venv\Scripts\python.exe -u -m evaluation.seed_showcase --data "$env:TEMP\ch-local" --port 8080
```
