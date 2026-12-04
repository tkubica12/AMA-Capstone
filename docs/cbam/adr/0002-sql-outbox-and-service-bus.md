# ADR 0002: Azure SQL Event Store, Transactional Outbox, and Service Bus

**Status:** Accepted  
**Files:** `apps/cbam-backend/carbon_harbor/store.py`, `runtime.py`, `infra/cbam/main.tf`, `apps.tf`

## Context
The system needs atomic commits across events, projections, revision checks, inbox deduplication, and outgoing work. Workers must wake from zero replicas without an always-on change-feed reader.

## Decision
1. Store event streams, read projections, inbox, outbox, and paid-call claims in Azure SQL.
2. Serialize each importer transaction with an explicit control-row lock.
3. Dispatch Durable Task starts and Service Bus messages from the outbox relay.
4. Use Service Bus as work transport, not as the event store. Connect SQL and Blob through private endpoints.

## Trade-offs
- **Rejected:** Cosmos DB or SQL CDC as core store/dispatcher (CDC is unavailable on SQL Basic and requires a persistent reader).
- **Constraint:** SQL Basic and importer-scoped locks fit pilot scale; production sizing needs load measurement.
