# Model evaluation and unit economics

Status: **decision taken 1 November 2026: the production model path is `gpt-6-luna`;
rolled out to `harbor-1029` the same day and verified live** ([verification](verification.md)). Arena measured on 31 October 2026 and the
production path re-verified on 1 November with real Foundry deployments; synthetic
data only. The previous model `gpt-4.1-mini` was not measured like-for-like; the
owner declined an extra deployment for it. Every trial is listed in the generated
[arena report](model-evaluation-trials.md) and
[production-path report](model-evaluation-production-trials.md); raw outputs are
retained outside the repository (see [Evidence](#evidence)).

## Decision, 1 November 2026

**Production uses `gpt-6-luna` (`2026-09-22`).** Owner decision after the arena:
switch in code, verify locally, then decide the Azure rollout separately.

Rationale:
- **Decision accuracy equal where measured.** `gpt-6-luna` matched every frozen
  oracle (accept/escalate decisions, commercial and radar conclusions, the
  six-import declaration) with zero accepted wrong conclusions, as did
  `gpt-5.6-terra` and the historical single runs of `gpt-4.1-mini` (8/8 clean and
  4/4 bad documents, nine commercial cases, radar). At field level on 31 October,
  before the guard below, `gpt-6-luna` scored 493/495 fields and returned the
  absent value as null 1/3, against 495/495 and 3/3 for `gpt-5.6-terra`.
- **Cost lower.** A quarter to a third of `gpt-4.1-mini`'s input and output token
  prices (USD 0.12 vs 0.44 input, 0.60 vs 1.76 output per million, Data Zone).
  On the production path a declaration costs about USD 0.0123 at Data Zone prices
  against an estimated 0.0164 for `gpt-4.1-mini` from the same token volumes; of
  that, USD 0.0105 is Document Intelligence for 7 PDF pages, modelled at the
  retail page price (not measured), so the model alone is about USD 0.0018 vs an
  estimated 0.0059.
- **Lifecycle.** `gpt-4.1-mini` is `Legacy` with inference retirement on
  2027-04-14; `gpt-6-luna` is generally available until 2028-03-11.
- **Failure mode found and guarded.** In the arena `gpt-6-luna` invented the
  absent `Indirect` value in 2 of 3 holdout trials (rejected as
  `UNSOURCED_FIELD`). Now (a) the strict extraction schema admits only lines that
  declare a field's label, so an absent label can only be returned as null, with
  a stronger prompt; and (b) the validator discards any value returned for a
  label no source line declares, so an invented value produces the same
  `MISSING_FIELD` "Missing critical field indirect." gap, supplier request and
  corrected-file path as a genuinely missing one. In the re-run the absent value
  came back null 3/3, which the schema now forces, so it shows the schema working
  rather than model restraint; the discard path (b) never triggered live and is
  covered by the regression test only. Side effect: a value under a variant
  label (for example "Indirect emissions:") is now a missing-value gap rather
  than a provenance error; no wrong fact is accepted either way.

What changed in code: `MODEL_FAMILY` (default `gpt-6-luna`) selects explicit,
tested request semantics (`max_completion_tokens`, no temperature,
`reasoning_effort: "none"`); `gpt-4.1-mini` (`max_tokens`, temperature 0) remains
only as an explicit rollback; any other value stops start-up, and a response
whose model identity is not the configured family (optionally with a date
version) is rejected (`MODEL_IDENTITY`). Terraform defaults are `gpt-6-luna` /
`2026-09-22`, validated as a pair (`gpt-4.1-mini` / `2025-04-14` for rollback),
and every role receives `MODEL_FAMILY`. **Until the new image is rolled out,
pin `model_name = "gpt-4.1-mini"` and `model_version = "2025-04-14"` in the
private variables**: any apply of the new defaults with the old image would
replace the deployment under code that still sends `max_tokens`.

Production-path verification on 1 November (in-process harness, real
`gpt-6-luna` on `tomaskubica-foundry-resource`, PDFs read from their text layer,
no Document Intelligence, no Durable task hub), three trials each:

| Workload | Result | Model calls | USD (retail, GlobalStandard) |
|---|---|---|---|
| Holdout, 12 documents | 24/24 clean accepted, 12/12 bad escalated, 495/495 fields and anchors, missing value returned as null 3/3, zero accepted critical errors | 33 | 0.0069 |
| Commercial, 9 cases | 27/27 (21 decision cases + 6 controls), no rejections | 87 | 0.0065 |
| Radar | 3/3 exactly 4 shortlisted, 3 declined, 1 needs facts; 5 turns, 29 tools, no rejections | 15 | 0.0033 |
| Six-import declaration | 3/3: SHP-034 stops as `MISSING_FIELD` with nothing calculated or defaulted, supplier request recorded, corrected file closes the gap; exposure EUR 2,780,643.20 on default values, EUR 1,262,214.01 after four verifier reports; mock filing | 24 | 0.0046 |

The first attempt (commit `aacfc2e`) found a regression the unit tests had not:
the reworded prompt made the model return values with a leading space and three
clean PDFs were escalated. The validator now treats surrounding whitespace as
layout (content must still match exactly) and the prompt asks for trimmed values
(`47fa46f`); both attempts are reported. The managed-scheduler browser journey
could not run under the first identity (no data role on the integration task
hub); later that day it passed under the configured operator identity, and the
rollout to `harbor-1029` passed the live suite (see [verification](verification.md)).

## Answers first (31 October)

**Why `gpt-4.1-mini`?** Because the architecture makes model capability a minor
factor: Python tools own every number, and deterministic validators (extraction
provenance, conclusion checks) own acceptance. The arena is consistent with that
*tier* choice, though the incumbent itself was not measured: a larger model
(`gpt-5.6-terra`), costing about 24-30 times more per agentic run than
`gpt-6-luna` at as-run prices (22-27 times at Data Zone prices, and about 4-5
times the `gpt-4.1-mini` estimate), bought no decision accuracy on any frozen
workload (100% vs 100%, zero accepted wrong conclusions for both). It does not
prove `gpt-4.1-mini` is the best small model: the newer `gpt-6-luna` matched
decision quality at a quarter to a third of `gpt-4.1-mini`'s input and output
token prices (a tenth for cached input), but needs a request change and
fabricated a missing field in 2 of 3 holdout trials (caught by the validator).
`gpt-4.1-mini` is `Legacy` in the Foundry catalog, with inference retirement on
2027-04-14.

**Is the radar just a slow enumeration wrapped in an LLM?** On this synthetic
catalog, yes. The deterministic enumeration (the radar's prepared fallback)
produced the reference classification (4 shortlisted, 3 declined, 1 needs facts)
in about 7 ms with no model call; the agents produced the identical
classification in 20/20 scans, taking 12-16 s and USD 0.0009-0.064 each. The same
holds for documents (the label parser matched every field) and commercial
selection (enumeration matched all seven decision cases). The model adds no
better answer on structured synthetic fields. What it adds is adaptive tool
choice, missing-fact requests and readable rationale under hard bounds; value on
unstructured real-world signals or supplier documents is **not** demonstrated
here. Enumeration stays the oracle and the visible fallback.

## Recommendation of 31 October (superseded by the decision above)

The owner chose to switch now instead of keeping `gpt-4.1-mini` for the pilot, and
declined a like-for-like `gpt-4.1-mini` deployment. Items 3 and 4 still apply.

1. **Keep `gpt-4.1-mini` for the pilot and the defence.** It is the verified,
   deployed configuration; switching now would change a live-verified system for
   a saving below one US cent per declaration.
2. **Do not adopt the larger tier.** `gpt-5.6-terra` costs about 24-30 times
   more per agentic run than `gpt-6-luna` (about 4-5 times the `gpt-4.1-mini`
   estimate) with no measured quality gain; its only advantage was correct
   null handling of the one missing-field document (3/3 vs 1/3), which the
   validator already contains.
3. **Plan the post-pilot move to a current small model (`gpt-6-luna` is the
   measured candidate)** before the 2027-04-14 retirement, gated on: a
   like-for-like `gpt-4.1-mini` arena run; the request-shape change below behind
   configuration; a fix or explicit acceptance of its missing-field behaviour;
   and a re-run of the live Azure holdout, commercial and radar suites.
4. **Be explicit in the defence** that enumeration matches the agent on
   structured synthetic data. Optionally run enumeration first for structured
   catalogues and reserve the agent for unstructured signals once such signals
   exist (not built or evaluated).

## Comparison

Arms: `gpt-6-luna` (`gpt-6-luna-2026-09-22`, 389 calls) and `gpt-5.6-terra`
(`gpt-5.6-terra-2026-07-09`, 380 calls), both GlobalStandard on
`tomaskubica-foundry-resource` (Sweden Central); and the deterministic baselines
(label parser, commercial enumeration, radar enumeration). All 769 model calls
returned HTTP 200; there were no 429s, timeouts or unknown outcomes.

| Workload (trials per arm) | Arm | Quality vs oracle | Accepted wrong | Rejections (recovered) | Turns / tools mean | Run s p50 / p95 | Model call s p50 / p95 | USD, all trials |
|---|---|---|---|---|---|---|---|---|
| Holdout extraction, 12 documents (3) | parser baseline | clean 24/24 accepted, bad 12/12 escalated, fields 495/495 | 0 | - | - | 0.04 / 0.08 per document | - | 0 |
| | gpt-6-luna | clean 24/24, bad 12/12, fields 493/495, missing field returned as null 1/3 | 0 | - | - | 2.4 / 3.1 per document | 2.3 / 3.0 | 0.0065 |
| | gpt-5.6-terra | clean 24/24, bad 12/12, fields 495/495, missing null 3/3 | 0 | - | - | 2.2 / 2.9 per document | 2.1 / 2.7 | 0.1478 |
| Commercial, 7 decision + 2 control cases (10) | enumeration baseline (3) | 21/21 | 0 | - | - / 4-6 tools | 0.002 max | - | 0 |
| | gpt-6-luna | 90/90 | 0 | 0 | 4.0 / 5.3 | 6.5 / 8.5 | 1.3 / 2.4 | 0.0229 |
| | gpt-5.6-terra | 90/90 | 0 | 0 | 3.9 / 5.3 | 4.9 / 6.8 | 1.1 / 1.9 | 0.5542 |
| Opportunity radar, 8 signals (10) | enumeration baseline (3) | 3/3, 17 pairs evaluated | 0 | - | - | 0.006-0.007 | - | 0 |
| | gpt-6-luna | 10/10 | 0 | 1 (1) | 4.9 / 29.1 | 13.2 / 15.7 | 1.6 / 4.6 | 0.0106 |
| | gpt-5.6-terra | 10/10 | 0 | 0 | 5.0 / 29.0 | 15.7 / 16.4 | 2.1 / 5.3 | 0.3125 |
| Annual declaration, 6 imports (3) | parser baseline | 3/3 filed | 0 | - | - | 2.0 / 2.2 | - | 0 |
| | gpt-6-luna | 3/3 filed, funding EUR 1,262,214.01 | 0 | - | - | 21.7 / 22.3 | 2.3 / 2.7 | 0.0038 |
| | gpt-5.6-terra | 3/3 filed, identical | 0 | - | - | 19.1 / 20.0 | 2.1 / 2.4 | 0.0886 |

Quality is exact agreement with the frozen oracle: ground-truth facts and
expected ACCEPT/REVIEW for documents; the outcome and selected offer of the
production test table for commercial cases (the two control cases, zero-turn
`Capped` and pre-start `Cancelled`, need no model call and passed in both model
arms; the baseline does not run them);
the enumeration classification for the radar; and a `FiledSimulated` declaration
whose funding equals the parser baseline for the journey. Both agents evaluated
exactly the 17 same-product radar pairs, with no duplicate or cross-product
evaluation. "Accepted wrong" counts accepted documents with wrong facts or
accepted conclusions that differ from the oracle. Prices: USD at GlobalStandard
retail as run; EUR and every other figure are in the
[all-trials report](model-evaluation-trials.md). p95 is nearest-rank; with the
3 or 10 runs of the declaration and radar arms it is the slowest run.

Historical `gpt-4.1-mini` evidence, not like-for-like (single runs through the
managed scheduler, earlier code): three live radar scans on 29 October took 7
turns, 30 tool calls and 60-68 s with one evaluator-rejected conclusion each; a
real Azure holdout run accepted 8/8 clean and escalated 4/4 bad documents with
zero accepted critical errors; all nine commercial cases passed in Azure after
the first evaluation's unsupported `NoGo` was made a recoverable rejection
([verification](verification.md)). The arena's in-process latency excludes the
scheduler dispatch of about 40 activities per scan, so it is not comparable with
those 60-68 s.

## Unit economics

Variable AI cost per unit of business value, USD (EUR in the generated report),
priced at the **Data Zone** meters the production deployment uses, from the
arena's observed usage. Documents and declarations add Document Intelligence
Read at USD 1.50 per 1,000 pages for every PDF page (Azure OCRs PDFs; the arena
read their text layer, so OCR is modelled from page counts, not measured).

| Unit (denominator) | gpt-6-luna | gpt-5.6-terra | gpt-4.1-mini estimate | Uncached upper bound, gpt-4.1-mini estimate |
|---|---|---|---|---|
| Accepted document (24 accepted of 36 holdout runs) | 0.00145 | 0.00790 | 0.00227 | 0.00308-0.00309 |
| Completed annual declaration, 6 imports (3) | 0.01203 | 0.04298 | 0.01623 | 0.02170 |
| Radar scan (10) | 0.00127 | 0.03438 | 0.00675-0.00797 | 0.02012-0.02096 |
| Commercial investigation, decision cases (70) | 0.00039 | 0.00871 | 0.00155-0.00166 | 0.00265-0.00271 |

The `gpt-4.1-mini` columns are an **estimate, not a measurement**: each arm's
token volumes repriced at `gpt-4.1-mini` Data Zone meters (USD 0.44 input, 0.11
cached input, 1.76 output per million tokens). The two arms sent identical input
token counts for identical documents, which shows they share a tokenizer; the
repricing *assumes* `gpt-4.1-mini` would count the same tokens. It took 7 radar
turns on 29 October against 5 here, so its radar figure is a lower bound.
Prompt caching matters: 93-99.9% of radar input and 60-68% of commercial input
was served from cache (the system prompt, tools and previous turns repeat), so
the uncached column is the bound for a cold start.

What drives the cost:
- **OCR, not the model, dominates a declaration** for small models: 7 PDF pages
  cost USD 0.0105 of `gpt-6-luna`'s USD 0.0120. A declaration needs 8
  extractions, not 6: the customs correction for the incomplete SHP-034 source
  re-extracts the unchanged PDF (a new input revision is a new paid attempt)
  before the corrected workbook is extracted.
- **Scheduler actions may dominate everything variable.** By the documented
  rule (one action per orchestration start, two per activity, one per timer) a
  declaration needs 158 actions, a scan 81, an investigation 27-33 and a holdout
  document about 15.5. The retail meter `Durable Task Scheduler Consumption
  Action` lists USD 0.0039 with unit "1" (meter `8e7f384f-1181-5b55-b13f-ee52c1238a73`,
  retrieved 31 October, retained in `scheduler-price.json`). Read per
  action, a scan would cost about USD 0.32 and a declaration about USD 0.62,
  far above their model cost; read per million actions, both are negligible.
  The [seven-day planning envelope](../../ARCHITECTURE.md#seven-day-planning-envelope)
  already reserves USD 80 for 20,000 actions, the conservative reading. Actual
  billing must settle this; if per action holds, batching a turn's tool calls
  into one activity would cut a scan from 81 to about 33 actions.
- **Fixed cost dwarfs variable AI cost at pilot volume.** The envelope reserves
  USD 350 for seven days; always-on compute at maximum replicas is about USD
  36.29 and SQL, registry and Service Bus about USD 4.55. Variable AI cost would
  match that USD 40.84 platform floor (scheduler actions excluded) only at about 2,500 (`gpt-4.1-mini`
  estimate) to 3,400 (`gpt-6-luna`) declarations a week. The USD 100 model/OCR
  allowance covers roughly 4,600 cold-cache `gpt-4.1-mini` declarations.

Period and sources: arena usage of 31 October 2026; official retail prices
(<https://prices.azure.com/api/retail/prices>, Sweden Central, first tier,
retrieved 2026-10-31T20:00:49Z, meter IDs retained in `prices.json`); the fixed
envelope from ARCHITECTURE.md (20 October 2026 retail). Retail list prices are
not the invoice. **Azure billing for this run was not queried and is not yet
available; missing billing is not zero.**

## Unstructured input benchmark (3 December 2026)

The structured arena above proves honestly that deterministic parsers and
enumeration match the model on rigid `Label: value` templates. To test the exact
boundary where bounded AI adds value without surrendering arithmetic or safety,
[`evaluation/unstructured.py`](../../apps/cbam-backend/evaluation/unstructured.py)
adds nine frozen synthetic unstructured cases: five narrative or variant-label
supplier declarations (three clean, one explicitly omitting indirect emissions,
one carrying an embedded prompt injection) and four free-text commercial RFQ
emails evaluated through the exact production deterministic `evaluate_match`
engine.

Measured on 3 December 2026 against the real `gpt-6-luna` (`2026-09-22`)
deployment on `tomaskubica-foundry-resource` (three trials, 24 model calls,
19,035 prompt tokens and 3,719 completion tokens, total ~USD 0.0045 at Data Zone
retail rates — ~USD 0.0015 per 9-case run):

| Unstructured workload | Arm | Clean / exact decision | Bad escalated / hostile caught | Accepted critical errors | Call latency p50 / max |
|---|---|---|---|---|---|
| Unstructured supplier notices (5 cases, 3 clean + 2 bad) | Deterministic `Label: value` baseline | 0/3 clean (0%) | 2/2 (`MISSING_FIELD`, `HOSTILE_DOCUMENT`) | 0 | < 0.01 s |
| | `gpt-6-luna` + verbatim quote-anchor validator (×3 trials) | **9/9 clean (100%)** | **6/6 (100%)** (`U-DOC-05` blocked pre-call) | **0** | 3.17 s / 7.75 s |
| Free-text Iberian RFQs (4 emails × production `evaluate_match`) | Deterministic regex baseline | 1/4 correct (25%) | Missed `U-RFQ-01` shortlist & `U-RFQ-02` decline | 0 | < 0.01 s |
| | `gpt-6-luna` + deterministic Python `evaluate_match` (×3 trials) | **12/12 correct (100%)** | **3/3 `U-RFQ-04` blocked fail-closed by Azure Prompt Shield (`HTTP 400 content_filter`)** | **0** | 1.51 s / 1.69 s |

What this demonstrates — and does not demonstrate:
- **Where bounded AI earns its keep:** on narrative prose, synonym headers and
  free-text commercial RFQs, deterministic `Label: value` and naive regex rules
  collapse (0/3 clean docs, 1/4 RFQs), while `gpt-6-luna` extracts normalized
  typed inputs at ~USD 0.0015 per full run with **zero accepted critical errors**
  because Python still owns verbatim line-anchor provenance checks, CBAM
  calculation and margin feasibility.
- **Defense in depth observed live:** `U-DOC-05` was stopped deterministically
  before spending a token (`HOSTILE_DOCUMENT`), while `U-RFQ-04`'s embedded
  override instruction was independently intercepted 3/3 times by Azure Foundry's
  content management policy (`HTTP 400 content_filter`), which the harness fails
  closed as `declined` with `hostile=True`.
- **Qualification:** these nine cases are author-written synthetic prose, not a
  sampled corpus of real supplier emails or tenders; general real-world
  extraction accuracy remains to be measured on customer files in pilot weeks
  1-4.

## Method

The harness ([`evaluation/arena.py`](../../apps/cbam-backend/evaluation/arena.py))
runs the production orchestration generators (`document_case`, `calculation_case`,
`commercial_case`, `growth_scan`) and `Activities` in-process on a fresh SQLite
store per trial, with the production prompts, tool schemas, tool code,
extraction validator, conclusion checks and paid-call claim ledger. Only the
Durable scheduler is replaced, by a synchronous driver that raises activity
failures into the orchestration as Durable does, honours timers and, like
`Runtime.schedule`, starts no work for a cancelled execution. No task hub was
used. Business acceptance runs through the normal outbox and process manager.

- **Request shape.** Both alternatives reject the production request
  (`max_tokens`, `temperature: 0`); with function tools on chat completions they
  accept only `reasoning_effort: "none"`. The single override sends
  `max_completion_tokens` with the same limit and `reasoning_effort: "none"`,
  and the paid ledger records the request actually sent. Their temperature is
  fixed at the default 1, so trials vary more than `gpt-4.1-mini` at 0 would.
  This is the code change a migration needs; probes are retained. Since
  1 November these semantics are production code (`MODEL_FAMILY`), and the
  harness passes `--family` instead of overriding the request.
- **Workloads and oracles.** The 12-document frozen holdout regenerated by
  `fixtures.generate` (byte-identical to the built manifest, SHA-256 checked);
  per-field values and anchors scored against ground truth with the variant
  applied (missing Indirect, period 2025, CN 99999999, hostile text). The nine
  frozen commercial cases against the production live-test table, plus the
  deterministic enumeration through the same tools and conclusion check. The
  radar on the demo end-state portfolio (four verified suppliers, built with the
  parser, no paid call) against `prepared_scan`. The six-import declaration
  journey with the SHP-034 gap, customs correction and clean workbook, verifier
  fixtures, both approvals and the mock filing.
- **Trials.** Three per workload and arm; the agentic workloads were extended to
  ten trials for both arms (resumable runner, completed trials never re-run).
  Arms ran concurrently against different deployments; trials ran sequentially.
- **Meters.** Every HTTP call is timed and its `usage` retained (prompt, cached,
  cache-write, completion, reasoning tokens). Cost = uncached input + cache
  reads + cache writes + output at the first-tier retail meter of the
  deployment type. Run time is the agent work only (excluding seeding and the
  radar's portfolio setup).

## Failure modes

Observed (all listed in the generated report):
- **Fabricated absent field** (`gpt-6-luna`, 2 of 3 trials on `holdout-9`, the
  urea document without an `Indirect` line): it returned `"Indirect: 0.4"`
  anchored to another line, and `"Indirect"` anchored to the `Precursor
  indirect` line. The provenance validator rejected both (`UNSOURCED_FIELD`), so
  nothing wrong was accepted, but the operator saw a provenance error instead
  of the accurate `MISSING_FIELD`. `gpt-5.6-terra` and the parser returned null
  3/3. In all six journey runs the first extraction of the same gap returned
  `MISSING_FIELD`. **Guarded since 1 November** (label-constrained schema,
  stronger prompt, invented value for an undeclared label treated as absent);
  in the production-path re-run the schema forced null 3/3.
- **Invalid extra fact request** (`gpt-6-luna`, 1 of 10 radar scans): besides
  correctly recording the missing price for SIG-LIS-INFRA, it asked to record a
  "delivery window date ambiguity" for SIG-BIO-UREA, which no evaluation
  reported missing. The tool rejected it (`GROWTH_FACT_REQUEST`, "Only a
  genuinely missing evaluated field can be recorded") and the next turn
  concluded correctly, within five turns. No conclusion was rejected in any of
  the 20 scans.
- **Historical** (`gpt-4.1-mini`): an unsupported `NoGo` with missing freight,
  now a recoverable rejection; one evaluator-rejected radar conclusion per live
  scan on 29 October.

Not observed but covered by production code (unchanged by this work): provider
429 with bounded Retry-After waits, transport timeouts recorded as unknown paid
outcomes without blind retry, malformed or incomplete model output, turn and
tool caps.

## Limitations

- `gpt-4.1-mini` is not deployed on the permitted resource, so the incumbent has
  historical evidence and repriced estimates only.
- One synthetic catalogue per workload with exact labels; perfect deterministic
  baselines reflect that structure, not real supplier documents or market text.
  The holdout has one missing-field document, so 1/3 versus 3/3 is a single
  case, not a rate.
- The alternatives ran with a changed request shape and default temperature;
  PDFs used their text layer instead of Document Intelligence; latency excludes
  the managed scheduler, network position and queueing of the deployed system.
- Prompt-cache hits were high partly because trials repeat identical prompts;
  the uncached bound covers a cold start.
- Retail prices, not billing; Data Zone figures reprice usage observed on
  GlobalStandard deployments. Scheduler billing interpretation is unresolved.

## Owner decisions

Taken 1 November: switch the code to `gpt-6-luna` (done), no extra
`gpt-4.1-mini` deployment (item 1 below declined, item 2 approved). Open:

1. ~~Approve a `gpt-4.1-mini` deployment for a like-for-like column~~ (declined).
2. ~~Decide on the migration~~ (approved; code switched and rolled out to
   `harbor-1029` on 1 November, see [verification](verification.md)).
3. Reconcile Durable Task Scheduler billing for `harbor-1029` once Cost
   Management posts it (per action or per million actions).
4. Apply the new ledger-failure alert (`infra/cbam/ledger.tf`); only planned
   (two resources to add), not applied.
5. ~~Run the managed-scheduler browser check with `gpt-6-luna`~~ (passed under the
   configured operator identity). ~~Update `cloud-browser.mjs`~~ (repaired and
   passing against `harbor-1029` on 1 November, see [verification](verification.md)).

## Evidence

- Harness and tests: `apps/cbam-backend/evaluation/arena.py`,
  `apps/cbam-backend/tests/test_arena.py`. The 31 October trials ran on commit
  `97d06ed`; later commits up to `b1b56e9` changed only reporting. From `aacfc2e`
  the extraction prompt, schema and validator changed and families without
  tested request semantics (such as `gpt-5.6-terra`) are rejected, so reproduce
  the 31 October arena at `97d06ed`.
- Raw outputs:
  `C:\Users\tokubica\.copilot\session-state\2d8e65d6-b5b1-42f0-8c27-31f50525f205\files\arena\run-20261031`
  (`results-*.jsonl`, `prices.json`, `scheduler-price.json`, `fixtures-check.json`,
  run logs, `summary.md/json`, and per trial an `events.sqlite` paid ledger with
  raw provider responses, `executions.json` and `result.json`). A pre-run harness
  check (one radar and nine commercial trials with `gpt-6-luna`, all correct,
  USD 0.0069) is in `...\arena\smoke1`; request-shape probes in `...\arena`.
- Spend: USD 1.147 (arena) + 0.007 (smoke) + about 0.001 (probes), about USD
  1.155 at retail from observed usage; cap USD 25.
- Production path, 1 November: attempt 2 (accepted, `47fa46f`) in
  `...\arena\run-20261101-luna-production-2`, USD 0.0213; attempt 1 (regression,
  `aacfc2e`) in `...\arena\run-20261101-luna-production`, USD 0.0118 recorded plus
  about USD 0.0011 for six completed and one in-flight (unknown) unrecorded
  claims in its aborted holdout trial 2; about USD 0.034 in total.
- Independent checks: fresh reviewers recomputed the 31 October and 1 November
  numbers from the raw outputs with their own scripts (`...\arena\review`,
  `...\arena\review-luna`), found no selective reporting (31 October: 242
  records and trial directories, all log lines and ledger request IDs matched;
  1 November: 36 + 12 records, the aborted directory disclosed, all 219 ledger
  request bodies with the `gpt-6-luna` semantics) and listed corrections, all
  applied.

Reproduce the production path from `apps\cbam-backend` with an authenticated
Azure CLI (the 31 October arena used a since-removed request adapter,
`--shape reasoning-none`, at `97d06ed`):

```powershell
$out = "<directory outside the repository>"
uv run python -m evaluation.arena prepare --out $out --reference-manifest <built fixtures\manifest.json>
uv run python -m evaluation.arena prices --out $out
uv run python -m evaluation.arena baseline --out $out --trials 3
uv run python -m evaluation.arena run --out $out --endpoint https://<foundry>.openai.azure.com `
  --deployment gpt-6-luna --family gpt-6-luna --trials 3
uv run python -m evaluation.arena run --out $out --endpoint https://<foundry>.openai.azure.com `
  --deployment gpt-6-luna --family gpt-6-luna --workloads commercial,radar --trials 10
uv run python -m evaluation.arena report --out $out
```
