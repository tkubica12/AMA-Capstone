# Carbon Harbor

**Evidence into control. Control into growth.**  
*Azure Master Architect Capstone by **Tomáš Kubica** — Solution Engineer, Czechia, EMEA*

![Carbon Harbor — 3D Mediterranean CBAM Atlas](docs/cbam/screenshots/00-hero-3d.jpg)

## What It Is

EU Carbon Border Adjustment Mechanism (CBAM) compliance is an information problem: missing supplier evidence triggers expensive EU default values (**EUR 40m/yr** exposure in the brief), while unprovable records create audit and penalty risk.

**Carbon Harbor** solves this with two complementary AI patterns on Azure:
1. **Strictly orchestrated, auditable bounded-AI core:** Extracts and anchors supplier evidence to exact source lines in an append-only **Azure SQL Ledger**, cuts certificate cost by **61% per verified euro** (`EUR 2.78m → EUR 1.26m` reference run; **EUR 4.9m/yr** Year-1 gross saving at 20% verified, **4.4%** break-even), and turns verified emissions into new commercial opportunities (**EUR 6.0m** pilot Opportunity Radar pipeline / **EUR 880k** margin\*).
2. **Reasoning Digital Workers in Microsoft Teams:** Dedicated Entra Agent Users (`@Barnacle` for Compliance, `@Albatross` for Growth) join mixed human teams to handle unstructured chasing, interactive HTML widgets, Adaptive Cards, and on-the-job learning while staying strictly read-only to the core ledger.

> **Interactive Presentation & Live Demo inside the App:**  
> Open the live Azure deployment below and click **`Present`** in the top bar. The full executive deck, stage-by-stage interactive walkthrough, 7 full-screen Teams Digital Worker recordings, and live Azure Portal / Application Insights proof captures are built directly into the application.

## Key Deliverables & Links

| Deliverable | Link |
|---|---|
| **Live Azure App (Sweden Central)** | https://ch-d9e41e-api.redsmoke-968680e5.swedencentral.azurecontainerapps.io *(click **Present**; evaluator read-only passcode enabled alongside Entra ID)* |
| **Executive One-Pager (A4)** | [PDF](docs/cbam/carbon-harbor-one-pager.pdf) · [Standalone HTML](docs/cbam/carbon-harbor-one-pager.standalone.html) |
| **Full Presentation Deck (16:9)** | [PDF (with live 3D UI, Teams frames & Azure proof)](docs/cbam/carbon-harbor-slides.pdf) · [Offline Teams Video Player](docs/cbam/teams-demo-player.html) |
| **Digital Worker Architecture Deep Dive** | [Digital Worker Hermes on Azure — tomaskubica.cz](https://tomaskubica.cz/en/2026/digital-worker-hermes-na-azure/) *(explains the Hermes / ACA Sandbox / Agent 365 architecture powering `@Barnacle` & `@Albatross`)* |
| **Technical Docs & ADRs** | [ARCHITECTURE.md](ARCHITECTURE.md) · [ADRs 0001–0007](docs/cbam/adr/) · [Model Evaluation](docs/cbam/model-evaluation.md) · [Verification](docs/cbam/verification.md) · [Deployment](docs/cbam/deployment.md) |

## Quick Local Run

```powershell
# Build 3D UI, fixtures, Teams clips, and Azure proof captures
node tools\cbam-tests\build.mjs

# Start local showcase server on http://127.0.0.1:8080 (then click Present)
apps\cbam-backend\.venv\Scripts\python.exe -u -m evaluation.seed_showcase --data "$env:TEMP\ch-local" --port 8080
```

*\*Pilot Opportunity Radar pipeline and margin come from synthetic pilot fixtures, validated in weeks 9–12 and excluded from compliance break-even.*
