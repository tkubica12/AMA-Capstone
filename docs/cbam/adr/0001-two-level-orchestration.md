# ADR 0001: separate business orchestration from case execution

Status: Accepted. Date: 2026-10-20.

## Context

Compliance and commercial work combines nondeterministic AI execution with
long-lived business facts, input corrections and consequential human decisions.
A worker choosing and publishing the next business worker obscures ownership.
Managed task history has a different purpose and retention from a business archive.

## Decision

One application-owned `ProcessManager` routes business work. Business commands,
accepted results and approvals append SQL domain events with transactional
projections and outbox intents. An inner Durable Task orchestration executes each
authorized document, calculation or bounded commercial case asynchronously.
Workers return retained results to the outer manager through Service Bus.

Durable execution history supplies restart/replay and activity results. It does
not replace source retention, business events or artifact-bound approvals.
Business `execution/<id>` records ownership and acceptance, not duplicate task
history. Domain projection rebuild makes no external calls.

## Alternatives and consequences

Worker-to-worker choreography was rejected for the core regulated journey:
the next stage must have one owner. Future independent analytics/integrations
may subscribe to intentionally published business events; no unused event mesh
is added now. One month-long inner workflow owning all approvals was rejected
because it couples business evolution and retention to one execution/version.
Separate histories require explicit correlation and stale-result checks, but
make replay, authority and audit boundaries defensible.

Implementation: `process.py`, `service.py`, `runtime.py`, `workflows.py`.
