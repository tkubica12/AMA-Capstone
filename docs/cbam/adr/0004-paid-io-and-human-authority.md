# ADR 0004: retain nondeterministic I/O and enforce authority outside prompts

Status: Accepted. Date: 2026-10-20.

## Context

A model is nondeterministic. A worker may disappear between provider acceptance
and task completion. Reissuing the same request can incur another charge or
different answer. Financial and declaration authority must not come from model
instructions, a UI click or an old artifact.

## Decision

Commit a stable paid-step claim and input hash before POST; retain the raw
response before parsing. Reuse completed results. An unresolved claim or
transport timeout blocks blind re-execution. Only known 429 rejections can retry,
at most three paid attempts, after the retained Retry-After deadline, under
bounded Durable timer waits (120 seconds cumulatively per step). Paid activities
have no additional SDK retry policy; one timer loop owns all waits and replays.
Global paid reservations are cumulative.

The importer-locked claim transaction rechecks execution ownership, input and
dependency revisions, cancellation and expiry before reserving a paid call.
Commit authorizes in-flight work. An earlier committed cancellation prevents a
new claim/POST; cancellation cannot retract an already authorized request, but
its response cannot revive a cancelled business result.

Backend tools enforce scope, allowlisted arguments, bounds and current inputs.
The agent cannot approve or execute a commercial effect. Missing material facts
remain unknown. Separate Finance and Declarant permissions approve the exact
artifact/dependency digest. Stale inputs invalidate authority; outstanding mock
filing freezes changes and reconciles by the original effect key.
Re-preparing the identical already-filed artifact is rejected without changing
its receipt, approvals or terminal state. A changed-input artifact is a new
explicit business revision, not a repeat of the existing filing.

## Alternatives and consequences

"Retry every exception" and "Durable means exactly-once AI" were rejected.
Unknown paid outcomes may require human investigation and an explicit new
revision; availability is deliberately subordinate to avoiding silent duplicate
charges/unsupported evidence. A deterministic function is not automatically
idempotent if it has effects, and an idempotent acceptance does not make an LLM
deterministic. One tester spanning roles does not prove human segregation.

Implementation: `store.py: claim/finish/effect`, `activities.py: paid_post/guard`,
`commercial.py`, `service.py: approval/file/process`.
