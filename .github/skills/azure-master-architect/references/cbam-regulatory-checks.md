# CBAM regulatory checks

Primary EU sources, retrieved **2026-09-11**. This is a dated architecture/research reference, **not a legal opinion, production calculation specification or approved factor library**. Source IDs S1-S6 resolve below. Authentic Official Journal acts control; consolidated texts and Commission FAQs have different authority.

## Reporting and certificate clocks

| Obligation | Verified rule | Source |
|---|---|---|
| Transitional reporting | 1 October 2023 through 31 December 2025; quarterly reports due no later than one month after quarter-end. The ordinary final Q4 2025 deadline was 31 January 2026. | S1, Articles 32, 35 |
| Definitive regime | Applies from **1 January 2026**. Delayed certificate sales do not remove obligations associated with 2026 imports. | S1, Article 36 |
| Certificate sales | Begin **1 February 2027**. | S1, Article 20(1) |
| Annual declaration | By **30 September of the following year**; first declaration covers 2026 imports and is due **30 September 2027**. | S1, Article 6(1) |
| Annual surrender | Same annual deadline; first surrender for 2026 imports is due **30 September 2027**. | S1, Article 22(1) |
| Separate quarterly holdings | From 2027, Article 22 generally requires quarter-end holdings of at least 50% of year-to-date embedded emissions, using its prescribed calculation and taking free allocation into account. Threshold-crossing timing has a separate provision. | S1, Article 22(2)-(2a) |

**Quarterly transitional reports, an internal quarterly close, quarterly certificate holdings and annual definitive declarations are different things.** Model them separately. Preserve import year, reporting period, price period, purchase date and surrender deadline.

## The 50-tonne threshold

The exemption applies where cumulative covered imported **net mass does not exceed 50 tonnes per importer per calendar year**, aggregated across cement, fertilisers, iron/steel and aluminium. Exactly 50 tonnes remains within the threshold. It is not an allowance per shipment, supplier, broker, product or Member State. [S1, Article 2a; Annex VII]

- Crossing the threshold brings **all relevant imports for that calendar year**, including earlier imports, into the obligations. Retain the data needed for backfill.
- Declare reliance on the exemption in the customs declaration.
- Electricity and hydrogen are excluded from this mass-threshold exemption.
- The threshold can be amended; a changed threshold applies from the following January 1. Version it, rather than burying an eternal constant in prompts.
- Do not apply this definitive-regime exemption retrospectively to 2025 transitional reporting.
- Confirm the legal importer and which imports count; do not aggregate unrelated legal entities or split one importer across local systems to manufacture exemptions.

Importer, authorised CBAM declarant and indirect customs representative are distinct roles. Delegating submission does not transfer the authorised declarant's legal responsibility. [S1, Article 5]

## Product classification comes before arithmetic

Annex I identifies goods by **CN code**, with relevant greenhouse gases. A commercial product name is insufficient. Some default-factor selections require more detailed TARIC/product distinctions. [S1, Annex I; S6]

| Product group | Reviewed scope details |
|---|---|
| Cement/clinker | Clinker `2523 10 00`; specified cements `2523 21 00`, `2523 29 00`, `2523 30 00`, `2523 90 00`; also ex `2507 00 80`, excluding non-calcined kaolinic clays. Relevant listed gas: CO2. |
| Fertilisers and related inputs | `2808 00 00`, `2814`, `2834 21 00`, `3102`, and `3105` except `3105 60 00`. Ammonia lists CO2; the other listed fertiliser groups include CO2 and N2O. Not every agricultural fertiliser is covered. |
| Finer default-value distinctions | Corrected tables distinguish white and other/grey clinker, including TARIC `2523100010` versus `2523100090`, and white versus other/grey hydraulic cement. Calcined clay is identified as `2507008080`. One eight-digit CN heading can map to different factors. |

Cement and fertilisers are not in Annex II's direct-only list. Include applicable **indirect emissions**, subject to the detailed methodology and evidence conditions, rather than assuming plant direct emissions are sufficient. [S1, Article 7; Annexes II, IV]

Processing and precursors create additional boundaries: inward processing can produce obligations even when the processed output is outside Annex I; outward processing and returned goods have specific rules. An exempt-origin precursor does not automatically exempt the final product. These are classification/methodology review points, not scenarios this reference fully implements. [S1, Article 6(3)-(5); Annex IV(3)]

## Actual emissions, defaults and verification

For goods other than electricity, the definitive regime permits **actual emissions or prescribed default values**. Actual-emissions claims require verification by a **CBAM-accredited verifier**. Supplier assertions, extracted PDFs, schema validation and model confidence are not accredited verification. [S1, Articles 7-8]

Keep separate states for extracted facts, technical validation, eligible verification evidence, approval and submission. Record which calculation route is used and why.

### A material 2026 correction

Implementing Regulation **2026/1740**, dated July 20 and published July 31, 2026, replaces Annexes I and IV of 2025/2621 and **applies from January 1, 2026**. This demonstrates a real need for retrospective rule/factor corrections. [S6, Articles 1-2]

The reviewed opening instructions of its corrected Annex I establish:

- Select the **total-emissions default** and apply the prescribed mark-up.
- Cement mark-ups: **10% for 2026**, **20% for 2027**, **30% from 2028**.
- Fertiliser mark-up: **1% from 2026 onward**.
- Where the specified country/product default is missing, use the prescribed **Other countries and territories** fallback.
- Do not reconstruct an authoritative total by adding rounded informational direct/indirect columns.

These are **default-emissions mark-ups**, not certificate prices, free-allocation percentages or effective tax rates. A prescribed fallback is a rule-selected, logged method, not permission for a model to invent a replacement factor.

The complete country-factor tables were **not** reviewed. No official factor has been selected or validated for a particular prototype shipment. The Commission's downloadable spreadsheet is informational; the legal act controls. [S5, S6]

## Price, quantity and financial claims

For emissions embedded in **2026 imports**, the certificate price uses the **quarterly EU ETS auction-price average for the quarter of importation**. The ordinary pricing rule is a **weekly** EU ETS auction-price average. Purchasing in 2027 does not turn a 2026 obligation into an ordinary 2027-priced obligation. [S1, Article 21(1)-(1a)]

Consequences:

- Do not promise 2026 savings from choosing a favourable later EUA spot price or purchase day.
- Separate the import portfolio, emissions method, certificate-price period, holding requirement and cash-flow recommendation.
- Certificates to surrender are adjusted for qualifying third-country carbon price and EU ETS free allocation. **Gross emissions multiplied by today's EUA spot price is not a complete liability calculation.**
- Actual-price deductions require evidence of effective payment and consideration of rebates/compensation.
- With default emissions, carbon-price reductions may only reference qualifying yearly default carbon prices; Commission provision of those values is discretionary from 2027. Do not assume a dataset exists or that an unsupported deduction is eligible.
- Compare actual/default scenarios using the same portfolio and applicable adjustments. Lower cost is an outcome to calculate, not a universal guarantee.

Detailed price weighting, rounding, benchmark and free-allocation formulas still require the relevant implementing acts. [S1, Articles 6(2)(c), 9, 21, 31; S5]

## Origin, exemptions and proposals

Use **non-preferential customs origin**, not seller address, shipping country or transit route. The reviewed Annex III lists Iceland, Liechtenstein, Norway and Switzerland, plus Busingen, Heligoland, Livigno, Ceuta and Melilla. The legal test concerns originating goods and the applicable listed territory. Trading through a listed location does not confer its exemption. [S1, Article 2; Annex III]

A national ETS, climate pledge, war or political alignment is not a self-executing exemption. Exceptional-country provisions require the prescribed Commission/legal process. This was not an exhaustive review of later country-specific amendments. [S1, Articles 2, 30(7)]

**Do not implement a blanket fertiliser suspension from the FAQ titled "new Article 27A."** The January 8, 2026 FAQ conditions the measure on adoption by the co-legislators. The reviewed Commission index lists COM(2025) 989 under proposals. Commission adoption of a proposal is not enactment by the co-legislators; no operative exemption is established merely by that FAQ. [S4, S5]

### Electricity: boundary guardrails, not an expansion of build scope

- Electricity/hydrogen do not use the 50-tonne exemption.
- Imported electricity generally uses defaults; the actual-emissions route has cumulative conditions, including PPA, network/capacity, timing, generation-emission and accredited-verification evidence. A renewable label is insufficient.
- Electricity produced in country A and traded through B uses the applicable production-country value, not B's.
- Electricity entering and leaving under customs transit without EU consumption is distinct from an import for EU consumption; EU-produced electricity is not subject to CBAM.
- Electricity-specific country exemptions require additional conditions and legal listing; point 2 of the reviewed Annex III names no exempt country.

These distinctions also warn against confusing imported electricity with electricity consumed to produce another imported good. [S1, Article 2; Annex IV(4.2), (5)-(6); S3]

## Architecture implications

Recommendations derived from the law, not prescribed Azure designs:

1. Use a deterministic, versioned engine. Record regime, import date, importer, CN/TARIC, origin, production route, emissions method, official dataset, mark-up, benchmark/free-allocation method and price period.
2. Store both **legal effective date** and **when the system learned the rule**. Identify affected prior imports after a retrospective correction; preserve previous calculations, reasons for revision and renewed approvals.
3. Link customs evidence, installation/precursor data, verification reports, factors and carbon-price payment/rebate evidence. Article 7(6) ties relevant record retention to the applicable declaration year, through the end of its fourth following year, not simply four years after import.
4. Separate historical quarterly reporting, definitive annual declaration and the certificate lifecycle: purchase, holdings, surrender, repurchase and cancellation.
5. Use an explicitly labelled mock/export submission adapter until supported Registry access is established. This research verified legal Registry obligations, **not a usable submission API, credentials or sandbox**.
6. Obtain qualified confirmation for importer identity, classification, origin, exemptions, verification and filing authority before real compliance use.

Suggested boundary cases: exactly 50 tonnes versus just above; multi-sector aggregation; all-year backfill after crossing; 2025/2026 regime boundary; 2026 import quarter versus 2027 purchase date; white/grey clinker sharing a CN heading; prescribed missing-factor fallback; retrospective factor correction; unsupported exemption or carbon-price deduction.

## Source ledger

All retrieved through indexed public WebIQ content on 2026-09-11. A crawl date is not an enactment date.

| ID | Primary source | Authority, version and reading limit |
|---|---|---|
| S1 | [Regulation (EU) 2023/956, consolidated 2025-10-20](https://eur-lex.europa.eu/eli/reg/2023/956/2025-10-20/eng) | Includes amendment 2025/2083. Relevant articles and annexes reviewed for dates, thresholds, methods, verification, pricing, origin and records. Consolidation is a documentation tool; authentic OJ acts control. |
| S2 | [Commission CBAM communication and news](https://taxation-customs.ec.europa.eu/carbon-border-adjustment-mechanism/cbam-communication-and-news_en) | Dynamic explanatory page, retrieved content crawled September 11, 2026. Corroborates reporting dates and corrected-default/FAQ publications; not legislation. |
| S3 | [Commission FAQ on CBAM and Electricity](https://taxation-customs.ec.europa.eu/document/download/918c5629-b1a1-4c4a-9e38-77c1f9e2df12_en?filename=FAQ-electricity-24Mar26.pdf) | Listed March 25, 2026; filename says March 24. Non-binding explanatory guidance on origin, transit and customs reconciliation. |
| S4 | [Commission Q&A on new Article 27A](https://taxation-customs.ec.europa.eu/document/download/412387b4-bf0c-4316-af9e-958857b3dea9_en?filename=Q%20%20A%20on%20Article%2027a.pdf) | January 8, 2026. Conditional explanation of a proposal, not proof of an enacted suspension. |
| S5 | [Commission CBAM legislation and guidance](https://taxation-customs.ec.europa.eu/carbon-border-adjustment-mechanism/cbam-legislation-and-guidance_en) | Dynamic legal index, retrieved content crawled September 10, 2026. Establishes linked instruments and proposal status; unvisited linked acts are not treated as fully reviewed. |
| S6 | [Implementing Regulation (EU) 2026/1740](https://eur-lex.europa.eu/legal-content/EN/TXT/?uri=OJ:L_202601740) | Authentic correcting act, July 20; OJ publication July 31, 2026; applies from January 1, 2026. Recitals, operative articles and opening corrected Annex I instructions reviewed, not complete country-factor tables. |

## Remaining legal research before implementation

The detailed calculation methodology **2025/2547**, price calculation **2025/2548**, free-allocation calculation **2025/2620**, and transitional-method concessions were not independently read. Their existence in the official index does not establish their complete formulas or rounding rules. Read them before implementing corresponding production logic.

Also recheck later amendments, current country/product coverage, actual verifier eligibility and dataset versions. Importer-specific conclusions require competent-authority/customs and qualified domain review. Do not describe this bounded source check as comprehensive legal certification.
