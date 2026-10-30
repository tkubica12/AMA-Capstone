# ADR 0006: queryable business history with SQL Ledger and external checkpoints

Status: Accepted. Date: 2026-10-21.

## Context

The owner wants an explanation of why Azure SQL stores outer business events:
queryable operational/audit history, future downstream consumers, append-only
semantics and independently retained cryptographic evidence. The owner explicitly
approved resetting synthetic data rather than maintaining a migration. The demo
must remain entirely disposable; no irreversible retention lock is authorized.

## Decision

Keep Azure SQL because it combines relational queries with an atomic commit of
events, projections, revisions, inbox and outbox. Queryability is an important
benefit, not a substitute for that transaction boundary. Query current state
from projections and investigate chronology from the event log; measure business
elapsed time separately from model latency or active processing time.

Create only `dbo.events` with `LEDGER = ON (APPEND_ONLY = ON)`. Projections,
outbox status, operation claims and counters remain normal mutable tables.
Do not enable ledger for the entire database. Bootstrap rejects a pre-existing
regular events table rather than silently claiming that it is protected.
SQLite has UPDATE/DELETE/REPLACE guards for local behavioral fidelity, not
SQL Ledger's cryptographic or privileged-administrator protection.

A business fact is never corrected in place. Correction, cancellation,
supersession and any compensating business action append new events.
Compensation does not erase the original action or automatically reverse an
external effect. Projection rebuild deletes/recreates projections only.

SQL Ledger hashes rows/transactions using SHA-256/Merkle structures and chains
ledger blocks. It does **not** digitally sign every event as a person, prove the
truth of a supplier document, protect every non-ledger table/blob, or certify
CBAM/AI Act compliance. A digest commits to ledger history at a particular block;
verification recomputes integrity against an independently trusted digest.

Use a separate audit identity and an hourly scale-to-zero Container Apps job.
The identity can read events and generate/verify ledger digests; it cannot
insert or modify business data. Its Blob writer scope is only `ledger-digests`.
API/execution Blob roles are restricted to the separate `evidence` container.
The audit job verifies the 48 most recent retained checkpoints before generating a
new one, uploads without overwrite, downloads it again and verifies it with
SQL's native procedure. SQL return codes and verified block coverage are checked.
Verifying any digest recomputes the whole block chain up to it, so the window
bounds the hourly work without leaving older history unchecked; every checkpoint
stays retained. (2026-10-30: replaced an earlier hard 500-checkpoint bound,
which would have stopped the hourly job after about three weeks.)

An immutable system event identifies the database incarnation. The external
manifest must agree with it, so a same-name reset cannot silently establish a
different history. The manifest and digest bytes leave SQL, but remain in
private, versioned, **unlocked** Blob storage in this disposable deployment.
This demonstrates external verification, not WORM. An administrator controlling
both SQL and Blob remains inside the trust boundary. Production-grade independent
anchoring requires a separately governed locked WORM destination or Azure
Confidential Ledger; neither is provisioned here.

## Change capture and extensibility

SQL CDC is a potential downstream integration mechanism, not the source of
business semantics and not the selected work dispatcher. CDC is not supported
on this DTU Basic database; it needs DTU S3+ or an eligible vCore configuration.
Change Tracking is another feature, but is not a full immutable payload journal.
Do not call either a Cosmos-style automatically interchangeable change feed.

Keep transactional outbox and Service Bus for reliable work publication and
Container Apps wake-from-zero. Future independent observers can consume
published semantic events through dedicated topic subscriptions and deduplicate
by event ID. They must not compete with the process manager on its work queue.
CDC/analytics also require explicit checkpoints, retention, lag and cost design.

## Reset and consequences

An existing regular table cannot be converted; a ledger table cannot become
regular or be truncated. Dropping a ledger table retains internal ledger
artifacts rather than physically purging history.

For a clean synthetic reset, stop application roles, change `data_epoch`, and
replace the disposable SQL database **and business Durable task hub** together.
This avoids reconnecting an empty database to completed stable execution IDs
from an earlier generation. Bootstrap the new database before restarting roles.
The new physical database name selects a fresh external-checkpoint namespace.
No migration, ledger-disable trick, locked retention or blockchain cluster is
required. Full resource-group teardown still removes the demo and its digests.
Prior spending/evidence is not reset by deleting a paid-operation counter.

Implementation: `store.py`, `bootstrap.py`, `ledger.py`, `infra/cbam/ledger.tf`.

## Sources

- [Append-only ledger tables](https://learn.microsoft.com/sql/relational-databases/security/ledger/ledger-append-only-ledger-tables)
- [Ledger internals and trust](https://learn.microsoft.com/azure/azure-sql/database/ledger-overview)
- [Limits, conversion and dropped-table behavior](https://learn.microsoft.com/sql/relational-databases/security/ledger/ledger-limits)
- [Digest management and external trust](https://learn.microsoft.com/sql/relational-databases/security/ledger/ledger-digest-management)
- [Native digest generation](https://learn.microsoft.com/sql/relational-databases/system-stored-procedures/sys-sp-generate-database-ledger-digest-transact-sql)
- [Native verification](https://learn.microsoft.com/sql/relational-databases/system-stored-procedures/sys-sp-verify-database-ledger-transact-sql)
- [CDC service-tier requirements](https://learn.microsoft.com/azure/azure-sql/database/change-data-capture-overview)
