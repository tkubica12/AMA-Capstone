# Terraform deployment and destruction

All application infrastructure is new and Terraform-managed. Use a confirmed
subscription, tenant and human object ID; do not import an unrelated existing
application. A recovery import during this pilot covered only the storage account
already created by the same run when AzureRM failed its no-key data-plane check.
The final definition uses ARM/AzAPI and never temporarily opens private Storage.

Copy `infra\cbam\pilot.tfvars.example` to ignored `pilot.auto.tfvars` and bind
the real parameters. Keep the cost-alert email, state and tokens private.
The Azure budget is a delayed native-currency notification, **not** a hard
EUR limit. Enforce the owner's spending envelope, paid-call cap, replica limits
and prompt resource destruction separately.

```powershell
terraform '-chdir=infra\cbam' init
terraform '-chdir=infra\cbam' fmt -check
terraform '-chdir=infra\cbam' validate
terraform '-chdir=infra\cbam' plan '-out=foundation.tfplan'
terraform '-chdir=infra\cbam' apply foundation.tfplan
node tools\cbam-tests\build.mjs
docker build --tag carbon-harbor:pilot apps\cbam-backend
```

Push the image to **this run's** new registry. Scope Docker credentials to a
temporary ignored configuration; do not capture access tokens in logs. Read back
the registry manifest digest, then place it in ignored `image.auto.tfvars` with
`bootstrap_only = true`. Never deploy a mutable tag.

```powershell
terraform '-chdir=infra\cbam' plan '-out=bootstrap.tfplan'
terraform '-chdir=infra\cbam' apply bootstrap.tfplan
```

Start the Terraform-defined bootstrap job using Azure ARM/CLI and confirm its
execution is `Succeeded`. This proves private SQL schema initialization and
contained users without a Directory Readers grant. Do not start app identities
before that succeeds. Contained managed-identity users bind their SQL SID to
the **client/application ID**, not the directory object ID; the GUID's SQL binary
byte order is tested. The bootstrap reads the existing mapping and refuses to
replace an unrelated principal. Confirm an actual app-identity login, not merely
a successful schema job. Set `bootstrap_only = false`, plan/apply again, and read
the application URL from Terraform. The SPA redirect and API URI have dedicated
Terraform resources; the parent app ignores those independently managed fields.

Entra authenticates the browser with S256 PKCE. The server verifies signature,
tenant issuer, API audience, delegated scope and the explicit object-ID role map.
An Entra admin may be required once to manage the new enterprise application;
this does not authorize broad tenant grants. Use an isolated CLI configuration
for that admin operation and remove it after cleanup. The pilot does not rely on
Entra app-role assignment privileges.

Run the actual cloud journey with a delegated API token held only in the current
process environment:

```powershell
node tools\cbam-tests\journey.mjs <application-url> <fixture-directory> <evidence-directory>
node tools\cbam-tests\cloud.mjs <application-url> <fixture-directory> <evidence-directory>
node tools\cbam-tests\cloud-browser.mjs <application-url> <evidence-directory>
```

`CBAM_TOKEN` must be the actual token for the Terraform application's
`api://<client-id>/access_as_user` scope. Local identities are forbidden in Azure.
The cloud verifier must not substitute its local parser if OCR/Foundry fails.
Save per-field holdout results, queue/worker evidence, load metrics, image digest,
operations and the simulated evidence pack before teardown.
The second driver measures the 200-delivery real broker profile before registering
the 12 holdouts. Use a fresh synthetic set; rerunning the same identifiers after
repair or filing is not a fresh extraction evaluation.
The browser driver verifies real cloud projections using the delegated token;
it does not substitute for a human PKCE login or hands-on approval. Read back
the active/ready immutable image on every pool before making another paid
request; a retiring revision may still finish already queued work.

Count every complete local and cloud load execution against the same Goal Card
limit before launching it. The wrappers do not enforce that shared cap. The
recorded `cbam-20261012` run exceeded it and is CAPPED; do not restart it or reset
its counter. The [verification report](verification.md) preserves the exception.

## Destroy after verification

The owner explicitly requested destruction, not a permanently running cloud demo.
Use the same private variable binding and state. Review the destroy plan: only
this run's tagged resources and new Entra application/principal may be removed.

```powershell
terraform '-chdir=infra\cbam' plan '-destroy' '-out=destroy.tfplan'
terraform '-chdir=infra\cbam' apply destroy.tfplan
terraform '-chdir=infra\cbam' state list
```

Read back the application resource group's absence, the automatically created
Container Apps infrastructure group's absence, and the active Entra
application/principal's absence. State emptiness alone cannot prove cloud
cleanup. If an owned generated network
interface is left by a private endpoint, inspect that exact resource and reconcile
it through Terraform; do not disable safeguards or delete unrelated group contents.
An admin-only Entra teardown, if necessary, is a scoped Terraform recovery step.

This managed subscription also generated NSGs for the run's subnets outside
Terraform state. If the group safeguard reports such remnants, inspect their
exact IDs, run tags and associations. Only verified run-owned, detached objects
may be imported into a temporary cleanup-only Terraform definition and included
in a newly reviewed destroy plan. Never apply a normal creation plan during that
recovery or turn the safeguard off. Retain the recovery definition in ignored
evidence and remove it from the reusable deployment after destruction.

Retain source, fixtures/generator, package/provider locks, build identity, reports
and the local demo. Remove only this run's temporary credential configurations and
owned test helpers. No commit or push is part of this deployment procedure.

After destruction, the ignored image binding records a deleted registry's image.
Before a separately owner-authorized fresh foundation deployment, clear
`image_digest` and set `bootstrap_only = true`, then build/push/read back the new
registry's digest through the stages above. Do not reuse the old URL or assume
the image remains in Azure. Preserve the capped run's status and cumulative
spending evidence; a new identifier is not permission to reset its limits.
