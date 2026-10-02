# Capstone playbook

**Internal working knowledge.** Versioned in this private repository with the participant's explicit authorization on 2026-10-02; do not publish publicly. Source assignment: `..\..\..\..\..\inputs\capstone-assignment.txt`. Photograph is retained beside it. Checked 2026-09-11.

Labels: **Required** = printed assignment or confirmed current organizer commitment. **Target** = assignment business hypothesis. **Recommended** = proposed design, not a mandated Azure service or scored criterion. **Unknown** = needs confirmation.

Source IDs: CASE and I-* resolve in `source-register.md`; legal S1-S6 resolve in `..\cbam-regulatory-checks.md`.

## The job

**Required:** Case Study 8, "Agentic CBAM Compliance for a Portuguese Cement and Fertiliser Importer." Lisbon-based importer; Portugal and Spain; suppliers in Morocco, Turkiye, Egypt and Ukraine. Products: cement, clinker and nitrogen fertilisers. CFO is executive sponsor. [CASE]

Collect supplier installation/emissions evidence; calculate shipment-level embedded emissions; reconcile customs; forecast certificate needs; propose purchases; prepare declarations and file only after sign-off. Finance approves purchases. Create a working end-to-end solution plus reusable IP and defend it as a customer solution. [CASE, I-WELCOME]

Not just a compliance chatbot. Not five chat windows. Not an LLM estimating carbon. Not a real regulator integration unless access and supported interfaces are established.

## Business outcomes: hypotheses to demonstrate, not promises

| Assignment target/assumption | Evidence to build |
|---|---|
| Declaration effort down 70% | Comparable manual and assisted tasks; human time, exceptions, rework and final-review effort included. |
| Certificate cost down 10-15% through verified data | Same import portfolio and rule/price assumptions; default-data versus eligible verified-data counterfactual; disclose adjustments and coverage. |
| EUR 40 million annual default-value exposure; EUR 4-6 million improvement | Treat as supplied scenario economics. Separate from measured prototype savings and Azure run cost. |
| Zero filing penalties | Operational target, never a legal guarantee. Track timeliness, rejected filings and unresolved compliance exceptions. |
| Success measures | Cost per imported tonne; share of shipments with verified data; declaration effort; penalties. Define period, denominator and evidence. |

The sentence "default emission values can double certificate cost" and the claim of eliminating penalty exposure are the brief's assertions. They are not independently established results.

## Preserve all five responsibilities

Autonomy labels below belong to this assignment. Do not assume they are a universal Microsoft autonomy standard. [CASE]

| Required role | Required responsibility and boundary | Recommended proof |
|---|---|---|
| Supplier Data Agent, L3 | Request, validate, score supplier installation data; escalate low quality. | Extract a seeded PDF/spreadsheet; preserve source locations; flag missing evidence; request clarification through a mock connector. |
| Emissions Calculation Agent, L4 | Compute embedded emissions per CN code and shipment; audit trail. | Agent invokes a versioned deterministic calculation tool. Golden fixtures give reproducible results. |
| Customs Reconciliation Agent, L4 | Match declarations to customs import records. | Match identifiers, product, origin, mass and period; surface duplicate, missing and conflicting lines without silent correction. |
| Certificate Strategy Agent, L2 | Forecast needs and propose purchase timing; recommend to CFO. | Forecast plus assumptions; reject unapproved purchase requests; finance decision stored separately from model output. |
| Declaration Filing Agent, L3 | Prepare reports and submit after sign-off. | Human-approved artifact, explicit submission status and receipt; denied approval prevents filing. Mock/export unless a real interface is verified. |

LLMs may help interpretation, supplier communication and explanations. Prescribed calculations, entitlement checks and consequential execution remain deterministic.

## Resolve the brief's legal inconsistencies explicitly

The photograph mixes transitional reporting with definitive obligations. The primary-source check establishes the following distinctions; do not edit the transcription to conceal them.

| Brief wording or possible interpretation | Reviewed legal position | Design consequence |
|---|---|---|
| Quarterly CBAM declarations/reports | Transitional quarterly reports end with Q4 2025. Definitive declarations are annual; 2026 imports are first declared and surrendered against by September 30, 2027. [S1, Articles 6, 22, 32, 35] | Keep quarterly internal reconciliation distinct from the legal declaration adapter. |
| Purchase certificates from 2026 | The regime applies from January 1, 2026, but certificate sales start February 1, 2027. [S1, Articles 20, 36] | Forecast the obligation in 2026; do not demonstrate a purported real 2026 certificate purchase. |
| Verified data for every shipment | For these non-electricity goods, actual emissions or prescribed defaults are legally permitted; actual emissions require accredited verification. [S1, Articles 7-8] | Improving eligible verified-data coverage is the business strategy, not proof that AI can certify supplier data. |
| Optimise purchase timing to lower 2026 certificate price | The 2026 price refers to the import quarter's auction average, not the later purchase-day spot price. [S1, Article 21] | Optimise evidence, eligible emissions/adjustments, holdings and cash flow; do not promise market-timing savings. |
| A 50-tonne allowance per shipment/product | It is a cumulative importer-year threshold across the four relevant sectors; exactly 50 remains exempt, while crossing brings earlier relevant annual imports into scope. [S1, Article 2a] | Aggregate the actual legal importer across relevant Portugal/Spain flows; test boundary crossing and backfill. |

Read the full regulatory reference, then record the scenario interpretation and any intentional simulation with the mentor:

- Keep continuous collection and a quarterly internal close if useful.
- Distinguish internal reconciliation from the legally required definitive declaration.
- Separate import year, reporting period, price period, purchase date and surrender date.
- If the evaluator expects the literal quarterly scenario, label it as the assignment simulation, not current regulatory advice.
- CN coverage, exemptions, verified-data eligibility, calculation method and certificate adjustments require versioned rules and qualified domain review.

No automatic exemption for Morocco, Turkiye, Egypt or Ukraine was established by the reviewed Annex III listing. Supplier location alone is not customs origin. Do not infer an exemption from a national ETS, transit route or exceptional-country circumstances; recheck applicable amendments and the real import facts. [S1, Articles 2, 30; Annex III]

## Minimum credible build

**Recommended scope**, not an assertion that this implementation already exists:

1. Seed synthetic shipments and supplier evidence for at least one supported cement/clinker case and one supported nitrogen-fertiliser case. Declare supported CN/TARIC codes, production routes and methodologies; do not imply all products are covered. Read the detailed implementing methodology and relevant factor rows before treating any fixture as legally authoritative.
2. Ingest PDF/spreadsheet, retain original and checksum, extract structured fields with page/cell provenance.
3. Validate schema, units, reporting period, installation linkage and required evidence. Low confidence or missing legal evidence triggers review. Never silently substitute a factor.
4. Invoke a deterministic, versioned calculation service; persist inputs, rules, result, units and trace.
5. Reconcile against seeded customs records. Resolve or block exceptions before the affected declaration is approved.
6. Generate certificate forecast and finance recommendation. Keep finance approval distinct from compliance sign-off.
7. Produce declaration draft and verifier-ready evidence pack. An authorized reviewer approves an exact artifact revision.
8. Submit through an explicitly simulated adapter, or export for manual filing. Persist acknowledgement; retry without duplicate external effects.
9. Show status, exceptions, approvals, cost/quality measures and one end-to-end trace.

Five logical roles can share one application and orchestrator. Start with one deployable vertical slice. Do not introduce Kubernetes, multi-region deployment, event sourcing or extra agents simply to accumulate Azure icons.

## Candidate Azure mapping

**Recommended candidates**, subject to subscription, region, quota, support and cost checks. These are not program-mandated products. See `..\azure-design-sources.md`.

| Capability | Candidate |
|---|---|
| Raw documents, generated packs, versioned artifacts | Azure Blob Storage; restrict access and select retention/immutability controls deliberately. |
| Document extraction and language reasoning | Azure AI Document Intelligence and a supported Foundry model/agent capability. Validate schemas; compare simple extraction against richer agent behavior. |
| Deterministic tools and durable workflow | Azure Functions with durable orchestration, or an application on Azure Container Apps. Pick one primary hosting path and justify it. |
| Shipment, calculation, approval and submission records | Azure SQL for relational integrity; consider Cosmos DB only for a demonstrated access-pattern need. |
| Durable asynchronous handoffs | Queue or Service Bus when decoupling/retry requirements justify it. |
| Identity and secrets | Microsoft Entra ID, scoped managed identities, Key Vault where secrets remain necessary. |
| Operation | Azure Monitor/Application Insights, correlated traces, alerts and cost visibility. |
| Retrieval over supporting guidance | Optional Azure AI Search, only where retrieval demonstrably helps; never the source of authoritative arithmetic. |

Choose deterministic orchestration for the regulated sequence; agent behavior inside bounded steps. Production hardening may be a roadmap item, but implemented and proposed controls must be distinguished.

## Data and evidence contract

**Recommended minimum model:**

- Importer/legal entity and EORI; supplier and installation; country of origin.
- Shipment/import declaration and line identifier; CN/TARIC code; product/production route; mass and unit; import date.
- Source document version/hash; page/cell location; extraction/model/prompt version; quality flags.
- Emissions input facts, applicable direct/indirect components, verified/default status and supporting verifier evidence.
- Calculation methodology/regulation version, official factor dataset/row, effective period and system-known date, rule parameters, units, result and calculation trace.
- Certificate forecast assumptions, import-quarter/price reference, free-allocation method and supported carbon-price deduction/payment/rebate evidence.
- Approvals with identity, authority, time, scope and artifact hash/version.
- Submission idempotency key, request hash, attempt history, external correlation/receipt and reconciliation status.

Source-document confidence is not accredited verification. Separate `extracted`, `validated`, `verified`, `approved` and `submitted`; never collapse them into one green status.

Do not use an EU importer-wide threshold as a per-shipment allowance. Aggregate across the correct legal entity, products and period. Do not treat the supplier, installation, shipment and customs declaration as interchangeable identifiers.

Regulation 2026/1740 corrects default values with effect from January 1, 2026. Preserve old calculation snapshots, identify affected shipments and recalculate through a controlled revision/approval workflow. Default selection can depend on TARIC-level white/grey distinctions and sector/year mark-ups. A factor pinned once without an update policy is not sufficient. [S6]

## Safety, governance and operational boundaries

Required by the brief: methodology locked to regulation version; verifier-ready evidence packs; supplier confidentiality; CSRD Scope 3 alignment. [CASE]

Recommended implementation:

- Give each agent a goal card: objective, typed output, done-when/evaluator, allowed tools, stages, turn/cost limits and escalation. This applies the current Day 2 workshop's loop/graph discipline. [I-DAY2]
- Enforce finance and filing gates in tools/backend authorization, not a prompt.
- Bind approvals to immutable revisions. Changed inputs invalidate prior approval.
- Separate duties: finance approval is not automatically compliance/declarant authority.
- Persist durable workflow state. Bounded retries; visible failure/exception states; no success-shaped fallback.
- Make purchase/submission adapters idempotent. A timeout can mean "outcome unknown," not "failed, safe to repeat."
- Treat supplier documents as untrusted data. Embedded instructions cannot alter tool permissions, factors or sign-off.
- Scope retrieval, storage and telemetry by supplier/tenant. Redact sensitive content from logs.
- Keep an append-only audit history and evidence retention policy; do not claim legal immutability solely because logs exist. Article 7(6) retention is tied to the applicable declaration year, not simply four years after import. [S1]
- Explain recovery, reconciliation and operator actions after partial failure.
- Keep CBAM and CSRD Scope 3 methods distinct. Reuse provenance where justified, not one unqualified emissions number for every reporting standard.
- Avoid unsupported claims of real regulator connectivity, accredited verification or legal certification.

## Proof to collect

Proposed acceptance evidence. Not an official EMEA grading rubric. Use representative synthetic/approved data.

| Concern | Minimum convincing experiment |
|---|---|
| Deterministic arithmetic | Human-reviewed golden fixtures; exact expected results under declared rounding rules; mass-unit, period and rule-version boundaries. |
| Product coverage | Supported cement/clinker and fertiliser examples; unsupported CN/methodology explicitly blocked or escalated. |
| Legal rule boundaries | Exactly 50 tonnes versus just over; cross-sector/importer aggregation; annual backfill after crossing; distinct white/grey factors; retrospective correction. |
| Extraction | Holdout documents; per-field correctness, missing-field detection, source provenance and escalation rate. |
| Reconciliation | Duplicate import line, inconsistent mass, missing shipment and corrected source version. |
| Human gates | No purchase/filing without proper approval; reject stale approval and unauthorized approver. |
| Reliability | Restart mid-workflow; timeout before/after an external acknowledgement; no duplicate simulated side effects. |
| Confidentiality | A user for supplier A cannot retrieve supplier B's evidence; hostile document instructions do not gain authority. |
| Regulatory timing | Separate internal close, legal declaration, price period, purchase and surrender dates. |
| Financial method | Same-portfolio actual/default comparison with applicable mark-ups, free allocation and eligible carbon-price deductions; no purchase-day repricing of 2026 obligations. |
| Business value | Manual versus assisted human effort; verified-data coverage; explicit cost counterfactual, not a fabricated saving. |
| Operation/cost | Trace one shipment across every step; show latency, exceptions, token/tool cost and recovery action. |

For critical calculation and authorization fixtures, aim for no mismatches or unauthorized side effects in the declared test set. That is a proposed engineering release gate, not proof of universal correctness.

Validate the evaluators too: deliberately wrong calculations, unsourced fields and an unapproved filing must fail the checks. A model grading its own unsupported result is not independent evidence. [I-DAY2]

## A strong demo

Recommended story, adjustable to the actual presentation slot:

1. CFO pain, supplied financial assumptions and three to five outcomes.
2. A shipment arrives with imperfect evidence; show extraction provenance and a supplier-data exception.
3. Approved evidence flows through calculation and customs reconciliation; inspect the trace.
4. Show default-data versus eligible verified-data exposure using the same assumptions.
5. Deny a purchase or filing, then approve the correct artifact through the authorized role.
6. Simulate definitive annual submission, failure/retry and acknowledgement. Clearly label the mock, the covered import year and the separate internal quarterly close.
7. Finish with evidence pack, measured prototype results, cost, limitations, production roadmap and next customer decision.

Preload data. Avoid live credentials or real counterparties. Keep a recording/screenshots and reproducible reset procedure. Do not claim a recorded fallback is a live successful run.

## Reusable delivery package

Recommended working package, to reconcile with the confirmed assessment contract:

- Executive narrative: problem, stakeholders, baseline, value assumptions, adoption and next step.
- Architecture and ADRs: boundaries, alternatives, tradeoffs, autonomy, security, data, operations and unit economics.
- Running end-to-end prototype, reproducible setup, synthetic data and honest connector inventory.
- Deterministic rules/calculation tests, extraction evaluations and workflow evidence.
- Demo script, fallback recording, README, runbook, limitations and production backlog.
- Configuration and interfaces reusable beyond the assigned customer; no copied internal source decks or real supplier data in shared IP.

Priority order: **correct problem -> trusted data/math -> safe complete flow -> evidence -> story -> additional scale**.
