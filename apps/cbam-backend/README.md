# Carbon Harbor Python backend

The production backend is entirely Python. See [the architecture](../../ARCHITECTURE.md)
for the outer event-sourced business manager and inner managed Durable execution;
[the operating guide](../../docs/cbam/README.md) covers the integrated UI.

From the repository root, with Python 3.12 and `uv` already available:

```powershell
uv sync --directory apps\cbam-backend --locked
uv run --directory apps\cbam-backend python -m pytest
uv run --directory apps\cbam-backend ruff check carbon_harbor tests
```

The manifest and lock use the approved Microsoft package feed. Do not replace
the lock or switch to a public registry to work around availability.

```powershell
$env:AZURE_CONFIG_DIR = "<your isolated, authenticated Azure CLI profile>"
$env:DURABLE_TASK_ENDPOINT = "<this deployment's managed scheduler HTTPS endpoint>"
$env:DURABLE_TASK_HUB = "carbonharbor-integration"
$env:FOUNDRY_ENDPOINT = "<this deployment's Foundry endpoint>"
node tools\cbam-tests\build.mjs
uv run --directory apps\cbam-backend python -m carbon_harbor
```

Local mode uses SQLite and local PDF/XLSX parsing, but the real Durable SDK.
Commercial investigations still require a real Foundry model. The loopback-only
synthetic persona switch is disabled in Azure. A configured loopback Durable
emulator is also supported; it is not the managed-service integration proof.
Never run different local stores or different worker registrations on one hub
concurrently.

Entrypoint roles: `CBAM_ROLE=api|business|execution|bootstrap|audit`. Azure supplies
their managed identity and service configuration through Terraform. Bootstrap
must succeed before application roles start. `python -m carbon_harbor.cleanup`
is a separate exact-target expiry job. The image contains no Node backend or
development dependencies; build/fixture tooling runs before image creation.

Only the SQL `events` table is an append-only ledger; SQLite has behavioral
write guards, not SQL's cryptographic guarantees. The audit job uses native
generation/verification and round-trips digests through its own private,
unlocked Blob container. It cannot write business data. See
[ADR 0006](../../docs/cbam/adr/0006-append-only-ledger-and-external-digests.md).
For a destructive synthetic reset, replace the SQL database and business hub
generation together using Terraform `data_epoch`, bootstrap, then re-enable
roles. Never truncate events or reuse completed execution identities.
