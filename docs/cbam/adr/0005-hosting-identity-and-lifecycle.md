# ADR 0005: scoped Python roles and a disposable seven-day Azure demo

Status: Accepted. Date: 2026-10-20.

## Context

The owner authorized a real Azure build, at most USD 1,500, seven days of demo
availability after verified handoff, and automatic removal. The environment is
shared; unrelated identities/resources must not be changed or deleted.

## Decision

Use a confirmed subscription and isolated CLI profile/Terraform state. Deploy
one immutable Python image as API (1 replica), business consumer (0-1) and
Durable execution (0-2). Give each role its own managed identity and SQL grants.
Bootstrap and cleanup have distinct identities. SQL/Blob are private; scheduler,
Service Bus and AI are explicitly authenticated public TLS boundaries.

Use native Service Bus and Durable orchestration/activity KEDA scalers.
AzAPI defines Container Apps because the installed AzureRM provider does not
accept the new Durable scaler name. Explicit API health/readiness probes surface
stopped runtime threads and SQL unavailability.

Run a scheduled Python cleanup job every 15 minutes. Before deletion it verifies
the exact group/object IDs, run/expiry tags and application ownership. Its ARM
Contributor scope is only the owned group; Graph permission is
`Application.ReadWrite.OwnedBy`, not tenant-wide application modification.
Preflight ownership of both Entra objects, then delete the application before its
home service principal, allowing the documented application-deletion cascade.
Require independent 404 read-back for both before starting group deletion so
permission failures, directory failures hidden behind a 204, and delayed removal
leave a retrying cleanup mechanism. Prove the path using an expired disposable
probe, then remove that probe from desired state.

## Alternatives and consequences

Tags alone and a local timer were rejected as automatic-expiry evidence.
Azure budget alerts are delayed notifications in billing currency, not hard
dollar caps. Replica, model/tool, document and cumulative paid-operation caps
supplement cost monitoring. Tenant admin consent for the Graph application
permission is a real deployment prerequisite; resource-group Owner does not
confer it. Consent or deletion failures remain explicit blockers.

This pilot is not multi-region DR or legal WORM. Human approval and customer
outcome measurements cannot be manufactured by automated verification.

The 21 October canary exposed why read-back is required: Graph returned 204 for
application deletion, but its directory audit recorded a failure and the
application remained active after the service principal was removed first.
This observation does not establish a universal Graph defect; it invalidates
our former response-code-only completion rule.

Implementation: `infra/cbam`, `bootstrap.py`, `cleanup.py`, `runtime.py`.

## Current state (2026-10-31)

The decision above remains the design and the Terraform default. Its automatic
deletion depends on tenant-admin Graph consent, so `enable_automatic_cleanup` makes
it optional. The current run `harbor-1029` was deployed with it disabled because
that consent was unavailable: it has no cleanup job, cleanup identity or Graph
grant, and nothing deletes it automatically. Paid work is still refused after
`expires_at`; the operator removes the run with the reviewed manual teardown in
[deployment](../deployment.md). The verified canary and scheduled cleanup described
above belong to the earlier run `durable-python`, which that cleanup removed after
its expiry ([verification](../verification.md), historical).
