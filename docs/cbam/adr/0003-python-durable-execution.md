# ADR 0003: Python backend and managed Durable Task SDK

Status: Accepted. Date: 2026-10-20.

## Context

The owner requires readable Python backend code and managed durable execution.
The commercial investigation must adapt its tool choices; compliance arithmetic
must remain deterministic. An agent framework does not by itself establish
durable execution, safe paid retries or regulatory event retention.

## Decision

Use the locked Python Durable Task SDK with Azure Durable Task Scheduler
Consumption. Register document, calculation and commercial orchestrations and
their activities in one execution pool. Orchestrations contain deterministic
control flow only; I/O, clock, source/model access and current-input checks are
activities. Use explicit workflow version, strict version matching and stable
nonreplaceable instance IDs.

The commercial model chooses typed tools adaptively. Each model/tool invocation
is an activity. Python owns financial tools and conclusion validation.
No production Node.js backend, Pregel engine, Microsoft Agent Framework runner
or Foundry-hosted agent service is introduced. Browser/Three.js and build/browser
test tools remain JavaScript.

## Alternatives and consequences

A custom task/replay engine was rejected as unnecessary infrastructure to own.
Durable Functions would add a different hosting model when Container Apps already
hosts the application; the standalone SDK fits the chosen boundary. A graph/
agent framework may become useful for richer agent composition later, but is
not required for this bounded tool loop and is not represented as implemented.

Activity execution is at-least-once. Managed replay is not an exactly-once claim
for external model calls. Version changes need an explicit drain/coexistence
strategy before production; this disposable clean-slate pilot migrates no old
backend state. Verification workers use a separate task hub.

Implementation: `workflows.py`, `activities.py`, `runtime.py`, `uv.lock`.
