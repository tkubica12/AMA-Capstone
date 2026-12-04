# ADR 0007: Read-Only Digital Workers in Microsoft Teams

**Status:** Accepted  
**Files:** `apps/digital-workers/`, `apps/cbam-backend/carbon_harbor/auth.py`, `api.py`

## Context
Formal CBAM milestones live in Carbon Harbor. Day-to-day supplier chasing, reminders, and Sales–Procurement coordination happen in Microsoft Teams. Giving chat agents write access to the SQL Ledger weakens separation of duties.

## Decision
1. Deploy two Hermes Digital Workers (`@Barnacle` for compliance, `@Albatross` for growth) on Azure Container Apps Sandboxes (Memory hibernate, ~1–2 s wake) and Microsoft Agent 365.
2. Assign each worker a dedicated Entra Agent Identity and Agent User (`hermes1`, `hermes2`).
3. Enforce read-only Carbon Harbor roles (`importer-a.compliance_reader`, `importer-a.growth_reader`) on the API server; return HTTP `403 FORBIDDEN` on every `POST` and cross-domain `GET`.
4. Connect workers exclusively through a private loopback MCP Sandbox with disjoint compliance and growth toolsets. Surface on-the-job learning as visible diffs with Undo and signed Learning Packet PRs; never mutate Python CBAM rules.

## Trade-offs
- **Rejected:** Always-on VMs, shared service accounts, and direct database or write-API access.
- **Consequence:** All evidence uploads, customs edits, funding approvals, filings, and offer approvals remain explicit human actions inside Carbon Harbor.
