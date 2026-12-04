# ADR 0004: Paid-I/O Claim Guard and Server-Enforced Human Authority

**Status:** Accepted  
**Files:** `apps/cbam-backend/carbon_harbor/store.py`, `activities.py`, `commercial.py`, `service.py`

## Context
LLM calls are nondeterministic and billed per request. A worker crash between provider acceptance and activity completion can cause duplicate charges or conflicting answers. Prompts must never grant financial or filing authority.

## Decision
1. Commit a stable `Store.claim` row before every paid `POST` and store the raw provider response before parsing.
2. Reuse saved responses on replay. Stop crashes without saved output as `OutcomeUnknown`; never blindly retry.
3. Retry only known HTTP `429` rejections (maximum 3 attempts, Durable timers capped at 120 s).
4. Enforce role permissions (`operator`, `finance`, `declarant`, `commercial`) and hash/revision checks on the server. Any input change invalidates approvals.

## Trade-offs
- **Rejected:** Blind exception retries and prompt-based authorization.
- **Cost:** `OutcomeUnknown` pauses the case for reconciliation or a new explicit revision.
