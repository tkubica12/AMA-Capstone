# Model evaluation and unit economics

Status: **measured on 31 October 2026 with real Foundry deployments; synthetic data only.**
The incumbent `gpt-4.1-mini` could not be measured like-for-like (see
[Owner decisions](#owner-decisions)). Every trial is listed in the generated
[all-trials report](model-evaluation-trials.md); raw outputs are retained outside
the repository (see [Evidence](#evidence)).

## Answers first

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

## Recommendation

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
  This is the code change a migration needs; probes are retained.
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
  nothing wrong was accepted, but the operator sees a provenance error instead
  of the accurate `MISSING_FIELD`. `gpt-5.6-terra` and the parser returned null
  3/3. In all six journey runs the first extraction of the same gap returned
  `MISSING_FIELD`.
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

1. **Approve a `gpt-4.1-mini` (2025-04-14) deployment on
   `tomaskubica-foundry-resource`** (Sweden Central, DataZoneStandard to mirror
   production or GlobalStandard, about 100K TPM; pay per token, no fixed fee)
   so the harness can add the incumbent like-for-like:
   `--deployment <name> --shape production --price-model gpt-4.1-mini`.
   Estimated cost for the same 106 model trials: about USD 0.22-0.24 at Data
   Zone prices with prompt caching, about USD 0.47-0.48 without; more if it
   again needs extra radar turns.
2. Decide whether the post-pilot migration (request shape behind configuration,
   missing-field prompt fix, live re-verification) is in scope.
3. Reconcile Durable Task Scheduler billing for `harbor-1029` once Cost
   Management posts it (per action or per million actions).
4. Apply the new ledger-failure alert (`infra/cbam/ledger.tf`); only
   `terraform validate` was run.

## Evidence

- Harness and tests: `apps/cbam-backend/evaluation/arena.py`,
  `apps/cbam-backend/tests/test_arena.py`. Trials ran on commit `97d06ed`
  (later commits change only reporting).
- Raw outputs:
  `C:\Users\tokubica\.copilot\session-state\2d8e65d6-b5b1-42f0-8c27-31f50525f205\files\arena\run-20261031`
  (`results-*.jsonl`, `prices.json`, `scheduler-price.json`, `fixtures-check.json`,
  run logs, `summary.md/json`, and per trial an `events.sqlite` paid ledger with
  raw provider responses, `executions.json` and `result.json`). A pre-run harness
  check (one radar and nine commercial trials with `gpt-6-luna`, all correct,
  USD 0.0069) is in `...\arena\smoke1`; request-shape probes in `...\arena`.
- Spend: USD 1.147 (arena) + 0.007 (smoke) + about 0.001 (probes), about USD
  1.155 at retail from observed usage; cap USD 25.
- Independent check: a fresh reviewer recomputed every table value, count and
  failure mode from the raw outputs with its own scripts (`...\arena\review`),
  found no selective reporting (242 records, 242 trial directories, all log
  lines and ledger request IDs matched) and listed wording corrections, all
  applied.

Reproduce from `apps\cbam-backend` with an authenticated Azure CLI:

```powershell
$out = "<directory outside the repository>"
uv run python -m evaluation.arena prepare --out $out --reference-manifest <built fixtures\manifest.json>
uv run python -m evaluation.arena prices --out $out
uv run python -m evaluation.arena baseline --out $out --trials 3
uv run python -m evaluation.arena run --out $out --endpoint https://<foundry>.openai.azure.com `
  --deployment gpt-6-luna --shape reasoning-none --trials 3
uv run python -m evaluation.arena run --out $out --endpoint https://<foundry>.openai.azure.com `
  --deployment gpt-6-luna --shape reasoning-none --workloads commercial,radar --trials 10
uv run python -m evaluation.arena report --out $out
```
