# ADR 0003: Python Backend and Managed Durable Task Scheduler

**Status:** Accepted  
**Files:** `apps/cbam-backend/carbon_harbor/workflows.py`, `activities.py`, `runtime.py`, `pyproject.toml`

## Context
The commercial agent selects tools dynamically. Compliance arithmetic must stay deterministic. Execution must survive worker restarts without rerunning finished AI calls.

## Decision
1. Use the Durable Task Python SDK with managed Azure Durable Task Scheduler (Consumption).
2. Keep orchestrations strictly deterministic; place network, clock, OCR, and LLM calls in activities.
3. Use explicit workflow versions and stable, non-replaceable instance IDs.
4. Execute financial and CBAM tools in Python inside the same trust boundary.

## Trade-offs
- **Rejected:** Custom replay engine, Durable Functions Function App, and Foundry Agent Service / LangGraph (keeps full control over `Store.claim` and retries).
- **Constraint:** Activity execution is at-least-once, not exactly-once; pair with ADR 0004.
