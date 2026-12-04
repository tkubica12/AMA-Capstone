# Verification Evidence

All numbers below come from synthetic pilot fixtures (`apps/cbam-backend/carbon_harbor/fixtures.py`) and live Azure verification against resource group `ch-harbor-1029-d9e41e` (Sweden Central).

## 1. Reference Run Outcome (2026-10-29)

- **Portfolio:** 6 synthetic 2026 imports, 40,400 tonnes, 4 supplier countries (Egypt, Morocco, Türkiye, Ukraine).
- **Verified evidence impact:** Certificate exposure drops from **EUR 2.78m on default values to EUR 1.26m** (`−EUR 1.52m`, `−55%` total, `−61%` per verified euro) with 4 of 6 imports on verified actual emissions (`SHP-026`, `SHP-031`, `SHP-034`, `SHP-040`).
- **Exception handling:** `SHP-034` stops with `MISSING_FIELD` (indirect emissions) without guessing; corrected upload (`SHP-034-clean.xlsx`) recalculates and keeps original revision in audit history.
- **Opportunity Radar (live `gpt-6-luna` run `ddc9ae85473a21f6f20f9520afe4ea53`):** 4 shortlisted opportunities (`EUR 6,039,000.00` revenue, `EUR 880,425.45` margin), 3 explicit declines (`SIG-BCN-GREEN`, `SIG-VLC-PORT`, `SIG-BIO-UREA`), 1 `NeedsFacts` (`SIG-LIS-INFRA`).

## 2. Security, Ledger, and Durability Proof

| Control | Observed Evidence |
|---|---|
| **SQL Ledger append-only** | `dbo.events` rejects `UPDATE`/`DELETE`/`TRUNCATE`. Native digest verification rejected an altered digest with SQL error `37368`. |
| **Hourly audit job** | `ch-d9e41e-ledger` completed `100/101` scheduled digest runs (`99%` success, avg `37 s`). |
| **Scale-to-zero & Durable Task** | `ch-d9e41e-business` observed at `0` replicas idle; Durable Task Scheduler `carbonharbor-ledger-v1` shows `15` completed orchestrations, `0` failed, `0` idle workers (`growth_scan` 34 s Gantt trace). |
| **Digital Workers RBAC** | Live verification against `ch-d9e41e-api`: `@Barnacle` (`compliance_reader`) returns `200` on `/api/portfolio`, **`403`** on `/api/growth` and all `POST`; `@Albatross` (`growth_reader`) returns `200` on `/api/growth`, **`403`** on all `POST`. |
| **Teams 3-surface UI** | Verified live on `@Barnacle` & `@Albatross` (`5.2.1`): sandboxed Carbon Harbor HTML widgets in 1:1, Structured Markdown in `Carbon Harbor — CBAM 2026`, native Adaptive Cards in proactive Graph DMs to Adam and Emma. |

## 3. Target SLOs vs. Pilot Observations

| Metric | Production SLO Target | Pilot Observation |
|---|---|---|
| API read / command (p95) | ≤ 250 ms / ≤ 500 ms | Sub-100 ms warm (not load-tested; scale-to-zero cold start ~15–30 s) |
| Document extraction E2E | ≤ 15 s | Arena p50 `2.4 s` / p95 `3.1 s`; unstructured p50 `3.17 s` |
| Opportunity scan E2E | ≤ 75 s | Arena p50 `13.2 s`; live Durable `growth_scan` `34 s` |
| Dead outbox / failed ledger audits | `0` / `0` | `0` dead outbox; hourly audit alert configured in App Insights |
