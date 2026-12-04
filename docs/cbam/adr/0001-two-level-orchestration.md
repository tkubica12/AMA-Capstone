# ADR 0001: Separate Business Orchestration from AI Execution

**Status:** Accepted  
**Files:** `apps/cbam-backend/carbon_harbor/process.py`, `service.py`, `runtime.py`, `workflows.py`

## Context
CBAM work spans months for evidence, corrections, and approvals. AI document extraction and opportunity scans run in seconds or minutes and produce nondeterministic output.

## Decision
1. One `ProcessManager` owns business state, revisions, and stage transitions.
2. Commands, accepted results, and approvals append events to Azure SQL with transactional projections and outbox rows.
3. Durable Task Python runs each bounded AI or calculation case asynchronously and returns results through Service Bus.
4. Workers never choose the next business stage. Rebuilding projections reads SQL events without calling AI.

## Trade-offs
- **Rejected:** Worker-to-worker choreography (obscures ownership) and one long-running workflow for all approvals (couples audit retention to task history).
- **Cost:** Explicit correlation and stale-input checks between outer and inner histories.
