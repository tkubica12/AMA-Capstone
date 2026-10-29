# ADR 0002: Azure SQL event store, transactional outbox, Service Bus

Status: Accepted. Date: 2026-10-20.

## Context

The pilot needs atomic domain events, consistent projections, revision checks,
inbox deduplication and outgoing work. Workers must wake from zero without an
application-owned always-on change-feed reader. A database change is not itself
a semantically complete business event.

## Decision

Use Azure SQL for application-owned streams, projections, inbox/outbox and
operational ledgers. Serialize each importer's business transaction through an
explicit control-row lock. The API relay dispatches stable Durable start intents
and publishes result/filing notifications to one Service Bus queue. The business
consumer alone accepts results and routes new stages. SQL/Blob use private endpoints.
Local SQLite implements the same transaction contract for tests, not the same capacity.

SQL also supplies directly queryable business chronology and state: counts by
projection status, outstanding deliveries, event timelines and explicitly defined
elapsed times. That operational/audit benefit complements, rather than replaces,
the atomic event/projection/outbox boundary. [ADR 0006](0006-append-only-ledger-and-external-digests.md)
adds native append-only protection and external cryptographic checkpoints.

## Alternatives and consequences

Cosmos DB plus change feed is valid for a different access/partition model, but
would not eliminate delivery semantics, lease/checkpoint management or the need
for a consumer capable of waking the target workers. CDC/change feed was not
selected merely to make database and transport appear to be one product.
In particular, CDC is not available on this DTU Basic tier. It is an integration
option after an explicitly justified tier/capture-consumer change, not an
implemented feature of the current pilot.
Service Bus is transport, not the event store; Durable Task Scheduler is the
inner execution backend, not another business message queue.

An API minimum replica keeps its relay/reconciliation live. The business queue
and managed Durable metrics wake their worker apps from zero. This trades a small
known idle API cost for simple reliable publication. SQL Basic and importer-wide
locking are pilot constraints; production sizing requires measured contention,
lag, recovery and operating cost. No local throughput is extrapolated to Azure.

Implementation: `store.py`, `runtime.py`, `infra/cbam/main.tf`, `apps.tf`.
