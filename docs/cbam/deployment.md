# Deployment and Operations Guide

## 1. Local Development

```powershell
# Build 3D UI, fixtures, video clips, and Azure proof assets into apps/cbam-backend/public
node tools\cbam-tests\build.mjs

# Run backend tests
Set-Location apps\cbam-backend
uv run pytest -q

# Run frontend presentation tests
Set-Location D:\AMA-Capstone
node --test apps\carbon-harbor\tests\presentation.test.mjs

# Start local showcase server with seeded portfolio and Opportunity Radar
Set-Location apps\cbam-backend
.\.venv\Scripts\python.exe -u -m evaluation.seed_showcase --data "$env:TEMP\ch-local" --port 8080
```

## 2. Live Azure Deployment (`ch-harbor-1029-d9e41e`, Sweden Central)

- **URL:** `https://ch-d9e41e-api.redsmoke-968680e5.swedencentral.azurecontainerapps.io`
- **Entra App ID:** `f866203d-e1fd-4b6c-a1a9-82577baf7c18` (Tenant `6ce4f237-667f-43f5-aafd-cbef954adf97`)
- **Scaling:** `ch-d9e41e-api` (`0–1`, 300 s cooldown), `ch-d9e41e-business` (`0–1`, Service Bus), `ch-d9e41e-execution` (`0–2`, Durable Task)
- **Audit job:** `ch-d9e41e-ledger` (hourly SQL Ledger verification + Blob digest export)
- **Expiry:** `2026-12-18T23:59:59Z` (paid calls stop after expiry; manual teardown via Terraform destroy)

### Build and Roll Out Container Image
```powershell
node tools\cbam-tests\build.mjs
az acr build --registry chharbor1029d9e41e --image carbon-harbor:<tag> apps\cbam-backend
# Pin the immutable @sha256:... digest in infra/cbam and apply or update all 3 Container Apps + jobs.
```

### Deploy Digital Workers (`@Barnacle` and `@Albatross`)
Role blueprints and read-only MCP code live in `apps/digital-workers/`. Deploy through the generic platform runner in `autopilots-on-azure` using `--role-source-root` and `--source-root`. See [apps/digital-workers/carbon-harbor-mcp/README.md](../../apps/digital-workers/carbon-harbor-mcp/README.md).

### Manual Teardown
```powershell
Set-Location infra\cbam
terraform destroy -var-file=<run>.tfvars
```
