# Deploy and recover the Python/Durable architecture

Use a confirmed tenant, subscription and human object ID. The global Azure CLI
profile on a shared machine is not deployment authority. Bind a separate
`AZURE_CONFIG_DIR`, Terraform backend path and ignored variables file to this run.
Never reuse the old implementation's state, app registration or paid counters.
The owner authorized USD 1,500 maximum and seven days after verified handoff,
not an indefinitely running environment.

## Provision and build

`infra\cbam\pilot.tfvars.example` defines required nonsecret parameters.
The deployment needs ARM privileges, permission to create the owned Entra app/SP,
and tenant-admin consent for the cleanup identity's exact Graph application role
`Application.ReadWrite.OwnedBy`. Resource-group Owner is not that consent.
If a tenant administrator creates the assignment out of band, read back the
exact principal/resource/role identifiers and import that existing assignment
into `azuread_app_role_assignment.cleanup[0]` before the final full reconciliation;
do not grant a broader directory role or create a duplicate.

```powershell
terraform '-chdir=infra\cbam' init -input=false -reconfigure '-backend-config=path=<absolute private state path>'
terraform '-chdir=infra\cbam' fmt -check
terraform '-chdir=infra\cbam' validate
terraform '-chdir=infra\cbam' plan '-var-file=<absolute private variables>' '-out=<absolute reviewed plan>'
terraform '-chdir=infra\cbam' apply '<absolute reviewed plan>'
uv sync --directory apps\cbam-backend --locked
node tools\cbam-tests\build.mjs
Push-Location apps\cbam-backend
az acr build --registry <this-runs-registry> --image carbon-harbor:<unique-tag> --file Dockerfile . --no-logs
Pop-Location
az acr repository show --name <this-runs-registry> --image carbon-harbor:<unique-tag> --query digest --output tsv
```

Build only from the bounded backend context. `.dockerignore` excludes local
state, credentials, tests and development caches. The image installs locked
Python runtime dependencies, ODBC 18, and fresh static assets; Node and fixture
generation are not runtime requirements. Service Bus uses AMQP-over-WebSockets:
`websocket-client` is an explicit locked dependency.

Set `image_digest` to the read-back SHA256, never a mutable tag.
Keep `bootstrap_only=true`, plan/apply and start the named bootstrap job.
Confirm its execution is Succeeded before enabling applications.
Contained SQL managed-identity users bind to client/application IDs with tested
GUID byte order. Bootstrap refuses to replace a different existing SID.
Business events must be a native append-only ledger table; bootstrap explicitly
rejects an old regular events table. The separate audit SQL user has SELECT
and VIEW LEDGER CONTENT, but no business-write permission. The native generation
procedure is executable by public; Azure SQL rejects a separate
`GRANT GENERATE LEDGER DIGEST` statement. Verification and external publication,
not exclusive access to hash generation, are the audit identity's boundaries.

Set `bootstrap_only=false`, plan/apply and read back all three role images and
active ready revisions. API probes must pass. Execution/business may legitimately
have zero replicas while idle; prove they wake from their actual scalers.
The ARM-native Container App definitions support the Durable scaler despite
the installed AzureRM provider's older scaler enumeration.
Keep the ARM service's canonical ingress casing/probe ordering and declare the
jobs' Consumption profile explicitly. Suppressing broad configuration drift is
not a substitute for a true no-op plan.

## Change the model

`model_name`/`model_version` (validated pair: `gpt-6-luna`/`2026-09-22`, or
`gpt-4.1-mini`/`2025-04-14` for rollback) set both the `evidence` deployment and
every role's `MODEL_FAMILY`. A model change replaces the deployment (it was
absent for about 30 s on 1 November), so change it only together with an image
that has the matching request semantics, after reading operations and confirming
no extraction, scan or investigation is in flight. Use a targeted plan listing
`azurerm_cognitive_deployment.extraction`, the three `azapi_resource.app`
instances and the bootstrap/ledger jobs when other configuration (for example an
unapproved alert) must stay out; then run a targeted no-op plan and a full plan
and read back the deployment model, revision images and `MODEL_FAMILY`.
`apps\carbon-harbor\scripts\build.mjs` needs `npm ci` in
`tools\ui-framework-tools` (approved feed) for its vendored three.js.

## Ledger checkpoints and a clean synthetic reset

The hourly `ledger_job` uses its own identity, private connectivity and
`ledger-digests` container. Start it manually after bootstrap and again after
real business activity. Retain its actual console result and independently
inspect the exported digest. Native verification must cover the supplied block,
and an altered digest must fail. Verification checks prior external checkpoints
before generating a fresh one; do not "repair" an integrity failure by deleting
the checkpoint or substituting a newly generated digest.

A failed `ledger_job` execution (after its replica retries) fires the metric
alert `ch-<suffix>-ledger-failed` (job `Executions` with `state=Failed`) to
`budget_email` through the `ch-<suffix>-operations` action group. A job that is
no longer scheduled emits no failed execution and is not covered by that alert.
The rule is validated with `terraform validate` only until it is applied and a
deliberate failed execution is observed to notify.

Azure SQL's native verification procedure must run outside a user transaction.
Use an autocommit connection and consume its native result set plus the separate
procedure return-code result set. `INSERT ... EXEC` also creates a transaction
and is not a workaround. A successful ODBC call without return-code and
verified-block checks is not sufficient verification.

No immutable-storage policy or legal hold is created. Versioning and
`overwrite=False` are not WORM. A production independent anchor needs a separate
authority and an approved locked destination. Removal at expiry (the automatic
cleanup, or the manual teardown when it is disabled, as for the current run) remains
able to remove this entire demo.

Only after explicit owner approval to erase synthetic data: set
`bootstrap_only=true` and change `data_epoch` (for example `ledger-v1` to
`ledger-v2`). Inspect the full plan: application roles stop; SQL database and
business task hub are replaced together; identity/transport infrastructure is
preserved. Confirm no active work or pending outbox before applying.
Run the new bootstrap successfully, then set `bootstrap_only=false`,
plan/apply and reseed through the ordinary application/API.
Read back the physical SQL database and hub names; matching stable execution IDs
in an old hub must never supply the results of a new empty store.

The new database name selects a new digest namespace. Same-name database
replacement with a different ledger incarnation fails against the retained
manifest rather than silently trusting a new history. Individual ledger-table
DROP retains internal historical artifacts and TRUNCATE is unsupported; full
database replacement is the clean reset. Old Blob versions/backups can retain
data under their normal service policies, not a promise of immediate physical
erasure. Prior run costs/paid reservations remain counted in external evidence.

## Authenticate and verify

The SPA uses S256 PKCE with delegated
`api://<application-client-id>/access_as_user`. Backend verifies signature,
tenant, issuer, audience, delegated scope and explicit object-ID/importer roles.
Azure forbids local synthetic sessions. A single tester with all pilot roles
does not prove independent human segregation.

For SDK verification, `AzureCliCredential` requests
`api://<application-client-id>/.default`; using the delegated scope suffix
directly with that credential constructs the wrong resource. Keep tokens in
memory or process environment only, never files or console output.

```powershell
$env:CBAM_TEST_URL = "<actual application URL>"
uv run --directory apps\cbam-backend python -m pytest tests\test_live.py -q -s
```

The live suite covers real SQL/Blob/Bus/OCR/model execution, nine commercial
cases and twelve holdouts. It appends synthetic records. Do not rerun a
repaired/filed demonstration as if it were a new extraction trial; use retained
history and explicit new source revisions for corrections. Keep all attempts
and paid reservations. Holdouts intentionally create review-required records;
they are not a clean annual declaration dataset.

Use `CBAM_TEST_IMPORTER=importer-b` for the frozen holdout when preserving a
filed six-import demonstration. The live fixture changes only the synthetic
importer/EORI/customs ownership together; documents, expected evidence facts,
bad-input variants and acceptance thresholds remain frozen. Grant the existing
test operator temporary access to that exact isolated scope, restore the original
application allowlist in a `finally` path, and prove the actual cross-importer
403 afterward. Keep the retained holdout events, provider responses and global
paid counter; do not truncate test records into an apparently free demo.

`cloud-browser.mjs` reads the actual deployment with a CLI-issued delegated
token. That is browser/projection proof, not PKCE login, Computer Use or human
acceptance. It expects a filed annual declaration in the current demo epoch,
derives the expected declaration view from the persisted inputs, and checks a
`MISSING_FIELD` evidence gap read-only when the epoch has one. It also exercises
explicit synthetic commercial commands and leaves
a persisted recommendation for inspection. The cloud owner has all pilot roles,
so this run does not prove a Finance denial or independent segregation.
Local `browser.mjs` and `commercial-browser.mjs` launch the direct
Python executable and use an isolated data directory and verification task hub.
Never run different worker registrations/stores concurrently on that hub.

## Recover without duplicate paid work

Read health, outbox, paid-call and execution state before changing anything.
Worker interruption is not permission to delete an instance, clear a claim,
truncate SQL or replay a paid POST. Completed results are reused; unknown
outcomes fail closed. New case work requires an explicit business revision.

Inspect API and worker console/system logs. The API supervises its relay:
a fatal thread failure makes health/readiness fail instead of leaving a
success-shaped UI. Publication and broker delivery are each capped at five.
Scoped audited redrive keeps the original delivery payload/instance identity.
Broker DLQ re-enqueue is an operator repair, not an automatic poison-message loop.

Only the business manager selects the next business stage. SDK replay reuses
recorded activities. Domain projection rebuild invokes no external service.
Version `1.0.0` uses explicit strict matching; production workflow changes need
a drain/coexistence plan, not a claim of arbitrary compatible hot upgrades.

## Prove and schedule complete cleanup

When tenant-admin consent for the cleanup identity is unavailable, set
`enable_automatic_cleanup=false`. Terraform then omits the Graph grant, the cleanup
jobs, their identity and roles, and the probe, and tags every resource for manual
teardown by `expires_at`. The application still refuses paid work after expiry,
but nothing deletes the demo: the operator must run a reviewed destroy plan with
the exact private state and variables, then confirm the resource group and Entra
application are gone:

```powershell
terraform '-chdir=infra\cbam' init -input=false -reconfigure '-backend-config=path=<absolute private state path>'
terraform '-chdir=infra\cbam' plan -destroy -input=false '-var-file=<absolute private variables>' '-out=<absolute destroy plan>'
terraform '-chdir=infra\cbam' apply -input=false '<absolute destroy plan>'
az group exists -n <resource group>; az ad app show --id <application client id>
```

Always pass `-var-file`; ignored `*.auto.tfvars` files from earlier runs may
otherwise load. Subscription governance policy can add network security groups
(and reformat `expires_at` tags) inside the run's resource group; they are not in
Terraform state, so detach and delete them before the destroy, or the resource-group
deletion fails. With the default `true`, plans are unchanged and the process
below applies.

Keep a provisional expiry from foundation provisioning. With
`enable_cleanup_probe=true`, the manual cleanup job targets an already-expired,
exact-owned probe group/app/SP. Run it and independently verify all three are
absent. Then set the flag false and reconcile so a normal apply cannot recreate
deleted proof resources.

Run the main cleanup job before expiry and confirm a no-op. Read back its
15-minute schedule, exact IDs, tags, image and identity. On verified handoff set
`expires_at` to exactly seven days later consistently across resource tags,
application write limits and cleanup configuration, then perform a full clean
Terraform reconciliation. Partial `-target` applies are repair steps, not a
completed deployment.

The job preflights ownership of both directory objects, deletes the application
first (which cascades to its home service principal), and tolerates an already
absent service principal. It independently requires both active-object lookups
to return 404 before requesting deletion of its exact owned group. A Graph
error or an object still visible after a 204 leaves the job/identity alive for
the next scheduled retry; acceptance of DELETE alone is not success.
At expiry independently check the app group, generated infrastructure group and
active directory objects are absent. Tags, a cron expression, empty state and
an accepted ARM deletion request alone are not completed cleanup evidence.

If Graph consent is missing, full automatic cleanup is **blocked**. Do not
silently downgrade to a reminder, group-only cleanup or broad tenant permission.
Delayed native-currency Azure budget alerts are not hard USD spending caps.
Keep the current resource inventory and forecast, cumulative paid meters and
cleanup reserve; unavailable billing remains unknown.

Manual owner-authorized teardown uses a reviewed `terraform plan -destroy`
against this exact state/vars. Inspect any run-owned generated remnants before
reconciling them. Never disable broad deletion safeguards or touch unrelated
groups. No commit, push or branch mutation is part of deployment.
