# Carbon Harbor MCP — Barnacle & Albatross

Read-only role-owned MCP server connecting two Hermes Digital Workers in **Microsoft Teams (Agent 365)** to the live **Carbon Harbor** Azure API (`System of Record`).

## Two Patterns, One Trust Boundary

| Dimension | **Carbon Harbor** *(System of Record)* | **Barnacle** (`hermes`) — Compliance | **Albatross** (`hermes2`) — Growth |
|---|---|---|---|
| **Owner** | Mariana / Sofia / Miguel / Inês | Mariana (Operations) | Inês (Commercial) |
| **Job** | SQL Ledger, Durable Task, deterministic EUR math, approvals | Supplier chasing, verifier meetings, ETag trackers, cron | Exploratory unblock of `Declined`/`NeedsFacts`, outreach, HTML widgets |
| **MCP Profile** | — | `compliance` (`CarbonHarbor.Compliance.Read`) | `growth` (`CarbonHarbor.Growth.Read`) |
| **Carbon Harbor Role** | `operator` / `finance` / `declarant` / `commercial` | `importer-a.compliance_reader` (**GET only**) | `importer-a.growth_reader` (**GET only**) |
| **Write / Approve** | Authorized humans only | **403 FORBIDDEN** | **403 FORBIDDEN** |

## Three-Layer Defense-in-Depth

1. **MCP Layer (`private-mcp` Sandbox):** Validates each Worker's Entra `Agent Identity` (`appid`, `oid`, `roles`) and registers only its profile's tools (`compliance` and `growth` toolsets are disjoint).
2. **Carbon Harbor API Layer (Azure):** Receives the Worker's `Agent User` delegated token (`access_as_user` via `user_fic`) in `x-carbon-harbor-token`. Server-side RBAC restricts Barnacle to `compliance_reader` and Albatross to `growth_reader`; every `POST` returns `403 FORBIDDEN`.
3. **Hermes MicroVM Layer (ACA Sandboxes):** Separate Agent 365 blueprints and `/data/hermes` homes (ADR 0014), Memory suspend after 5 min idle (`1.5–2.7 s` resume), attachment-derived `/learn` blocked, and shared skills governed via `/learning` + Ed25519 Learning Packet 3.0 + Git PR.

## Local Validation

```powershell
Set-Location D:\AMA-Capstone\apps\digital-workers\carbon-harbor-mcp
uv sync --frozen
uv run pytest -q
uv run python -m unittest discover -s ..\tests -p "test_*.py"
```

## Deploy Both Workers (using the generic `autopilots-on-azure` platform repo)

All Carbon Harbor role blueprints (`blueprints/`) and MCP server code (`carbon-harbor-mcp/`) live in **`D:\AMA-Capstone\apps\digital-workers`**, keeping `tkubica12/agent-demos` (`autopilots-on-azure`) 100% generic:

```powershell
$WORKERS_ROOT = "D:\AMA-Capstone\apps\digital-workers"
$SHA = git -C D:\AMA-Capstone rev-parse HEAD
Set-Location D:\agent-demos\autopilots-on-azure

# 1. Register role-owned MCP Entra APIs pointing at AMA-Capstone's source root
uv run python -m scripts.setup_role_mcp --state-name hermes  --source-root $WORKERS_ROOT --config "$WORKERS_ROOT\carbon-harbor-mcp\role-mcp-barnacle.toml"
uv run python -m scripts.setup_role_mcp --state-name hermes2 --source-root $WORKERS_ROOT --config "$WORKERS_ROOT\carbon-harbor-mcp\role-mcp-albatross.toml"

# 2. Point Workers at AMA-Capstone local Role Blueprints (5.1.0 — Carbon Harbor Visual UI)
uv run python -m scripts.setup_app_tfvars --state-name hermes  --autopilot-name hermes  `
  --role-blueprint cbam-compliance-coordinator --role-blueprint-source local `
  --role-source-root $WORKERS_ROOT --role-blueprint-path blueprints/cbam-compliance-coordinator `
  --role-release 5.1.0 --role-release-commit $SHA
uv run python -m scripts.setup_app_tfvars --state-name hermes2 --autopilot-name hermes2 `
  --role-blueprint cbam-commercial-scout --role-blueprint-source local `
  --role-source-root $WORKERS_ROOT --role-blueprint-path blueprints/cbam-commercial-scout `
  --role-release 5.1.0 --role-release-commit $SHA

# 3. Deploy sequentially (shared terraform/apps directory)
uv run python -m scripts.deploy_apps_runtime --state-name hermes  --workspace autopilot-hermes  --apply --auto-approve --capture
uv run python -m scripts.deploy_apps_runtime --state-name hermes2 --workspace autopilot-hermes2 --apply --auto-approve --capture
```

## Live Boundary Verification

Runs inside each deployed runtime Sandbox to verify real `Agent User` `user_fic` reads (`200 OK`), cross-role denial (`403`), write denial (`403`), and loopback MCP tool listing + live invocation:

```powershell
Set-Location D:\agent-demos\autopilots-on-azure
uv run python D:\AMA-Capstone\apps\digital-workers\carbon-harbor-mcp\verify_live_boundary.py
```

## Teams Presentation Cutaways (`2:00–2:30` each)

Dedicated Teams group chat **`Carbon Harbor — CBAM 2026`** (`19:e35a6a9146c3491685ef2e59eefb1383@thread.v2`) with Tomas, **Adam Vávra** (`adam.vavra@tomasonline.net` — Procurement & Supplier Onboarding Lead), **Emma Hartmann** (`emma@tomasonline.net` — Iberia Key Account Manager / Sales), **Barnacle**, and **Albatross** (`Javorna Budget Season` untouched). Full copy-paste prompts and second-by-second pacing live in [docs/cbam/teams-demo-playbook.md](../../../docs/cbam/teams-demo-playbook.md).

- **Cutaway #1 — Barnacle (`hermes`, after `gap` on `SHP-034`):**
  1. In `Carbon Harbor — CBAM 2026`, `@Barnacle` replies with instant `👀`, Carbon Harbor Structured Markdown table (**zero leak** of 1:1 Private Playbook), Thursday cron, and explicit Finance refusal (Sofia owns funding).
  2. Proactively DMs **Adam** (`adam.vavra@tomasonline.net`) in 1:1 Teams under Barnacle's own `Agent User` identity with `SHP-034` / `SHP-041` / `SHP-042` priorities; quick 20 s glance at Barnacle's **Carbon Harbor Compliance Cockpit HTML widget** (`#061b2a` / `#d99858`) + isolated 1:1 Private Playbook.
- **Cutaway #2 — Albatross (`hermes2`, after `opportunities` in Growth Radar):**
  1. One live click in the 1:1 **Carbon Harbor Growth Explorer HTML widget** (`#061b2a` / `#d99858` / `#55b8f0`, inline SVG what-if chart for `SIG-LIS-INFRA` pricing + `SHP-041` Barcelona verification).
  2. Proactively DMs **Emma** (`emma@tomasonline.net`) in 1:1 Teams with Structured Markdown **and** posts a Structured Markdown update in `Carbon Harbor — CBAM 2026` linking **`@Adam Vávra`** (Procurement) and **`@Emma Hartmann`** (Sales) on the shared `SHP-041` bottleneck (Sofia retains approval in Carbon Harbor) + 10 s `/learning` digest.
