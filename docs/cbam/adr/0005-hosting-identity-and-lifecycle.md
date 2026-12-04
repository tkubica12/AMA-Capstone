# ADR 0005: Scoped Managed Identities, Scale-to-Zero, and Lifecycle Expiry

**Status:** Accepted  
**Files:** `infra/cbam/apps.tf`, `durable.tf`, `main.tf`, `carbon_harbor/bootstrap.py`, `cleanup.py`

## Context
The Azure pilot runs under a fixed budget in a shared tenant and must isolate credentials, minimize idle compute, and refuse paid work after expiry (`2026-12-18T23:59:59Z`).

## Decision
1. Deploy one immutable SHA-256 Python image across three Container Apps with separate managed identities and SQL roles: `api` (0–1, 300 s cooldown), `business` (0–1, Service Bus scaler), and `execution` (0–2, Durable Task scaler via AzAPI).
2. Keep SQL and Blob private; enforce Entra authentication and explicit caps on replicas, model turns, and cumulative paid calls (`500`).
3. Refuse paid operations automatically after `expires_at`. Keep automatic tenant-cleanup optional (`enable_automatic_cleanup = false` when Graph admin consent is absent) with reviewed manual teardown.

## Trade-offs
- **Constraint:** Scale-to-zero introduces cold-start latency (~15–30 s on first request) and does not eliminate base SQL/Storage/Service Bus charges. Single-region pilot only.
