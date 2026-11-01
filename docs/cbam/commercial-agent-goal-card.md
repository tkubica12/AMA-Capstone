# Goal Card: Commercial opportunity agent on Azure

Implementation binding, 20 October 2026: the owner's clean-slate instruction
replaces the previous backend, child-checkout approach, deployment and budget
with the Python/two-history architecture in [ARCHITECTURE.md](../../ARCHITECTURE.md).
This revision updates that authorized scope, not the C01-C11 acceptance bar.
Historical load measurements and earlier acceptance are not evidence for this
build. Current results and blockers are in [verification.md](verification.md).

## OBJECTIVE

Card: GC-CBAM-02 | Version: 2.0 | Readiness: Draft - not ready to run
Type: Build | Mode: bounded repair loop | Owner: Tomas Kubica

Continuation prerequisites: usable Computer Use browser access and owner
hands-on acceptance remain blocked. Tenant-admin cleanup consent was resolved for
the October 20-21 run `durable-python` (run `harbor-1029`, deployed on 29 October,
has automatic cleanup disabled; see [verification](verification.md));
the repaired real deletion canary passed with independent group/app/SP absence,
and the disposable probe was retired. Existing implementation evidence is retained; this status does not
authorize a new environment or manufacture acceptance.

Extend Carbon Harbor with a working commercial opportunity agent. Help an
importer decide whether and how to serve an additional customer order, not
only reduce declaration effort or certificate exposure.

Prove one complete journey: customer demand and commercial constraints ->
agent-led investigation -> deterministic scenario evaluation -> evidence-linked
recommendation -> human review. Run the actual application, model and tools
on Azure. A local-only implementation, scripted answer or architecture proposal
does not satisfy this card.

Preserve the existing five CBAM responsibilities, calculations, evidence,
approvals and mock filing. Do not make regulated arithmetic nondeterministic.
Do not place real orders, send real offers, contact suppliers, buy certificates
or claim accredited verification or production compliance.

Work stays in the owner's current in-place checkout. All production backend
functionality is Python. Preserve the approved presentation and unrelated
visual/3D work while replacing obsolete backend code and documentation.

## OUTPUT

| Result | Destination | Write rule |
|---|---|---|
| Integrated application and tests | Existing backend, Carbon Harbor UI and test directories | Extend existing patterns; preserve the old journey and unrelated work. |
| Azure deployment and expiry | `infra\cbam` and related deployment tooling | Terraform-managed, isolated new state/resources; never reuse the old run's state. |
| Architecture and operating guide | `ARCHITECTURE.md`, `docs\cbam\adr`, related README/deployment sections | Explain logical and deployed architecture, alternatives, contracts, security, operations, costs and limitations. |
| Goal contract | `docs\cbam\commercial-agent-goal-card.md` | Preserve this version; material changes need owner approval. |
| Evidence and plain-language status | `docs\cbam\verification.md`; this rebuild's private session `files` directory | Report checks, failed trials, next action, resources, meters and expiry. Retain detailed local evidence; never publish tokens or credential caches. |
| Working owner demo | Authenticated Azure application URL | Retain for seven days after accepted handoff, then remove automatically. |

Persist code in `D:\AMA-Capstone` on the owner's existing branch. Partial
results remain explicitly incomplete. No commit, push, branch/worktree creation,
PR or merge is authorized by this card.

## DONE WHEN

All checks are mandatory. Record NOT_RUN, PASS, FAIL or BLOCKED with evidence.
The executor may add tests, not weaken these conditions to obtain a pass.

1. **C01 - Real Azure feasibility and isolated environment**
   Pass: the target account, access, regional/model availability and seven-day
   cost forecast are checked. A minimal real model/tool round trip succeeds in
   this run's Azure environment before broad feature implementation. No local
   parser or canned response substitutes for a failed cloud call.
   Verify: executor records account read-back, reviewed Terraform plan, ready
   resource identities and a small real request with its returned tool result.
   Evidence: preflight and smoke results under the evidence root.
   If it fails: repair only within the envelope; stop for missing access or
   unavailable required capability with the exact unblock action.
   Recheck: C01 and any deployment-dependent checks.

2. **C02 - Frozen commercial problem and independent expected results**
   Pass: a synthetic customer order, compatible product specification, supplier
   offers, capacities, lead times, sales prices, costs, funding constraints and
   evidence revisions support a real commercial decision. Before tuning the
   agent, freeze at least eight named cases: feasible order; competing feasible
   offers; missing decision-critical fact; capacity/deadline conflict; all offers
   infeasible; changed evidence or offer; hostile document instruction; exhausted
   budget or cancelled run. Expected feasibility and financial results are
   calculated independently of the production scenario tool.
   Verify: inspect the fixture inventory and oracle; execute fixture checks.
   Evidence: versioned fixtures, expected outcomes and check output.
   If it fails: correct fixture errors before evaluation; owner approval is
   needed to change an already frozen acceptance expectation.
   Recheck: C02-C09 as affected.

3. **C03 - Genuine bounded agent behavior**
   Pass: the deployed model chooses tools and next steps based on observed
   results, rather than narrating a fixed pipeline. Cloud traces demonstrate
   different paths for complete data, missing data and invalidated alternatives.
   New information changes the investigation or recommendation. Infeasible,
   unsupported and capped cases stop visibly. A final LLM paragraph over a
   preselected result is insufficient.
   Verify: run the frozen cases against the actual Azure agent; inspect selected
   tool calls, results, snapshot versions and concise decision rationale.
   Evidence: scrubbed cloud run traces and case verdicts, not hidden reasoning.
   If it fails: repair orchestration/tool contracts and rerun affected cases.
   Recheck: C03-C09 and cost/expiry checks if deployment changes.

4. **C04 - Deterministic and honest commercial evaluation**
   Pass: typed tools calculate supported CBAM exposure, comparable landed cost,
   contribution margin and required funding from explicit inputs. Every frozen
   financial case matches its independent expected result under stated rounding.
   Missing material costs remain unknown; they cannot produce a complete total,
   invented probability or unconditional recommendation. Compare equivalent
   products and periods. Do not reprice existing 2026 obligations by purchase day.
   Verify: golden tool tests plus read-back of cloud scenario results.
   Evidence: test output, inputs, rule versions and scenario breakdowns.
   If it fails: repair the tool, not the expected answer or model wording.
   Recheck: C04 and all affected agent, UI and regression cases.

5. **C05 - Authority, confidentiality and freshness**
   Pass: backend tools enforce importer/role scope and tool allowlists. The agent
   cannot approve its own proposal, alter authoritative rules, execute a real
   commercial effect or access another importer's evidence. Untrusted document
   instructions cannot expand authority. Input changes make an old recommendation
   visibly stale and prevent approval of the superseded artifact. Repeated
   requests do not duplicate state-changing effects. Azure forbids local persona
   token shortcuts.
   Verify: negative API/tool cases, stale-input case and hostile-input case.
   Evidence: denials and persisted read-back, with no leaked sensitive content.
   If it fails: repair enforcement before enabling the affected capability.
   Recheck: C05-C09; do not claim independent human segregation from one tester.

6. **C06 - Usable integrated cloud experience**
   Pass: an authorized user can open the commercial workspace, enter the order
   goal and constraints, start an investigation, understand progress, inspect
   sources and calculations, compare options, handle missing data, cancel and
   request human review. Success, failure, capped and stale states are explicit.
   A reload preserves the true outcome. Existing workspaces remain usable.
   Verify: execute these actions at the authenticated Azure URL and read back
   persisted backend results. Supplement with browser regression checks.
   Evidence: UI action/result record and relevant cloud records.
   If it fails: repair the affected UI/backend contract, not a screenshot.
   Recheck: C06-C09 and any invalidated earlier checks.

7. **C07 - Actual Computer Use verification**
   Pass: use the available Computer Use tools to operate the real browser window
   at the Azure URL. Observe the commercial happy path, a missing-fact or
   infeasible path, an authority denial and a changed-input outcome. Observe the
   existing declaration journey too. API-only, Playwright-only, localhost and
   screenshots without performed actions cannot replace this check.
   Verify: current accessibility-tree observations, addressed UI actions and
   subsequent state/read-back; screenshots only where useful or necessary.
   Evidence: action log, cloud URL, tested revision and observed outcomes.
   If it fails: repair application behavior; missing app consent, login or MFA
   is BLOCKED and goes to the owner, never a foreground or credential workaround.
   Recheck: C07 plus affected functional checks.

8. **C08 - Whole-solution regression and agent evaluation**
   Pass: replacement domain/business/identity and directly affected UI tests remain
   green; the existing synthetic end-to-end cloud journey still works. Every
   frozen commercial case meets feasibility, arithmetic, source support and
   authority expectations. Compare recommendations with a simple deterministic
   selection baseline; state where agent investigation helps and where it does
   not. Report all trials, errors, latency and paid calls, not selected successes.
   Verify: known starting commands include
   `uv run --directory apps\cbam-backend python -m pytest -q`
   and `node --test apps\carbon-harbor\tests\*.test.mjs`.
   Before evaluation, record exact new test selectors and cloud procedures.
   Live tests append paid synthetic records; use exact selectors against an
   intentionally selected importer. No obsolete verifier or old load result
   substitutes for this implementation's checks.
   Evidence: commands, exit results, finite case inventory and cloud reports.
   If it fails: isolate and repair the defect; rerun dependent checks.
   Recheck: C02-C08 as affected; no passing verdict from skipped tests.

9. **C09 - Architecture and owner acceptance**
   Pass: documentation matches the final code and deployment. Include logical
   and Azure diagrams; adaptive loop/state, tool and data contracts; event history
   and freshness; deterministic/agent alternatives; threat/control/residual-risk
   mapping; identity/network boundaries; recovery; and proposal unit-cost method.
   Label real, simulated and proposed capabilities. Tomas personally accepts
   the new Azure commercial journey on the identified deployed revision.
   Verify: reconcile diagrams/docs with deployed configuration and C01-C08;
   obtain explicit owner acceptance after hands-on use.
   Evidence: architecture guide, acceptance decision and tested revision.
   If it fails: repair inconsistencies or leave acceptance BLOCKED; previous
   local acceptance cannot be reused for this new build.
   Recheck: C09 and functional checks invalidated by changes.

10. **C10 - Seven-day availability and automatic expiry**
    Pass: the accepted Azure demo has a recorded handoff time and expiry exactly
    seven days later. A durable automatic teardown runs without relying on this
    chat or a local terminal staying open. Prove its scope and execution using
    a short-lived run-owned canary before handoff. Cover all run-owned billable
    infrastructure, generated resources and directory objects, or stop for the
    precise missing permission. Establish a provisional expiry during setup so
    failed delivery cannot leave infrastructure running indefinitely.
    Verify: read back the scheduled trigger, exact owned resource scope and
    canary deletion. Read back URL responsiveness at handoff and after a restart.
    Evidence: schedule, timestamps, canary outcome and final resource inventory.
    If it fails: repair lifecycle control before handoff; do not silently replace
    automatic cleanup with a reminder or grant broad tenant permissions.
    Recheck: C10 and security/cost checks affected by the repair.

11. **C11 - Cost controls and final lifecycle read-back**
    Pass: cumulative meters survive retries and resumes. Forecasts include the
    seven-day retention, model usage, idle infrastructure and cleanup reserve.
    No authorized limit is exceeded. At expiry, independently confirm absence
    of all run-owned Azure/directory resources and remove temporary credentials
    and helpers. Preserve code and scrubbed evidence. Delayed or unavailable
    billing stays unknown; do not certify a final billed total from call counts.
    Verify: meters and budget reservations before paid actions, billing queries
    when available, and actual resource read-back after automatic teardown.
    Evidence: cost status, expiry result and cleanup read-back.
    If it fails: stop new paid work; resolve only owned remnants within authority
    or escalate. Do not mark this check PASS before expiry actually occurs.
    Recheck: C11 and any affected authority/lifecycle checks.

Implementation can be handed over with a working demo while C11 is pending.
That is a delivery milestone, not terminal DONE for the whole card.

## QUALITY

Optimize for a defensible commercial decision, not number of agents or services.
One adaptive agent using existing tools is the starting design; add separate
agents only for a demonstrated responsibility/context need (C03, C09).
Explain unsupported options, uncertainty and reasons not to proceed (C02-C06).
Revenue and margin in synthetic fixtures are demonstrations, not measured
customer growth. A verifier fixture is not accredited verification.

Keep original evidence and exact approvals separate from advisory proposals.
The owner requested removal, not migration or archival, of obsolete attempts.
Do not erase this rebuild's paid ledger or failed provider attempts to make a
retry look new or free. Unavailable billing stays unknown.

## CONTEXT

| Source / prerequisite | Binding |
|---|---|
| Starting implementation | Repository `tkubica12/AMA-Capstone`, base HEAD `29900b34a7366166416a6d96aa2fd660554eebe2`; the current uncommitted source, not HEAD alone, identifies the rebuild. |
| Original case and interpretation | `inputs\capstone-assignment.txt`; `.agents\skills\azure-master-architect\references\internal\capstone-playbook.md`. |
| Existing implementation and limits | `docs\cbam\README.md`, `verification.md`, `deployment.md`; backend, UI, fixture and test sources. |
| Azure target | Subscription `tokubica`, `673af34d-6b28-41dc-bc7b-f507418045e6`; tenant `6ce4f237-667f-43f5-aafd-cbef954adf97`; Sweden Central. Owner explicitly approved this isolated target. |
| Current run | `durable-python`, group `ch-durable-python-c825cc`; isolated private CLI profile, state and variables. Do not recreate obsolete deployments. (Current when this card was written; removed after its 27 October expiry and superseded by `harbor-1029`, see verification.md.) |
| Owner decisions | USD 1,500 Azure/model maximum; real Azure implementation; seven days after accepted handoff, then complete automatic deletion. |
| Current authority and results | `ARCHITECTURE.md`, `deployment.md`, `verification.md`; local acceptance from a previous implementation does not transfer. |

Preflight: read the card and current code; verify the exact Azure account and
tenant, available scoped permissions, regional model/compute quota, CLI,
Terraform and browser/Computer Use access. Check official current Azure/API
support before selecting new SDKs or model versions. Verify effective package
registries and compatible approved-feed versions before dependency changes.
Keep lockfiles. Never use a public-registry or source-install bypass.

Bind actual resource IDs, model/version, state location, provisional expiry,
meter location and exact evaluation commands in the verification record before use.
User-approved subscription and region are fixed; changing them needs approval.
Pilot engineering caps below are conservative starting limits, not measured
customer requirements. Record what should change after this run.

## CONSTRAINTS

Act freely: implement in the current in-place checkout; operate directly in the
approved Azure target. Create, modify and delete only this run's uniquely tagged
resources, newly created app identities and narrowly scoped permissions needed
for the documented design. Scope storage, tools and telemetry to the run/importer.
Use synthetic counterparties and business data only.

Cloud/provider access does not authorize tenant-wide admin grants, unrelated
role changes, public exposure of protected storage, saved reusable credentials
or changes to existing environments. If minimum permissions need human admin
consent, stop with the exact request. Follow host approval rules.

Clean up: automatically at the approved expiry; on cancellation or a terminal
failure before accepted handoff, remove the run's paid resources safely. Keep
the accepted demo during its seven-day term unless the owner cancels or the
budget/safety boundary requires suspension. Explain any interrupted availability.
Preserve current source, this rebuild's test/provider evidence and unrelated
user work. Remove only obsolete implementations and explicitly inspected
run-owned runtime remnants, as the owner requested.

Never: rewrite the approved Story, manufacture acceptance or reset paid counters; send
real messages or offers; create orders/purchases/filings; export supplier data
to public services; bypass login/MFA/OS warnings; commit secrets; commit/push,
open a PR or merge without a separate request. No additional workers, recurring
workflows or open-ended cloud experiments. A bounded expiry/check trigger is
authorized for this lifecycle only.

Ask the owner only for unavailable access/login/MFA, permissions beyond this
envelope, a material contract change, extra budget or final hands-on acceptance.
Otherwise choose reversible implementation details, record them and continue.
For Computer Use, follow its per-action consent and interruption policy.

Retry: inspect actual state before repeating an uncertain cloud operation.
Use deduplication for business/run commands. Never retry an external effect
blindly. Reconcile only objects proven to belong to this run.

Keep fixed: required cases, checks, authority and caps. Maintain the verification record.
Reserve expensive operations before execution; resumes cannot reset counters.
No Azure budget alert is a hard spending stop. Forecast conservatively; stop
paid work if remaining exposure cannot be bounded.

## STAGES

0. Preflight and thin Azure slice: confirm authority and access, protect expiry
   and budgets, deploy the smallest real model/tool round trip. Stop for human
   prerequisites instead of substituting theoretical design.
1. Freeze cases and build the adaptive commercial journey using deterministic
   tools. Reuse the existing event, identity, data and UI patterns.
2. Complete cloud integration, regression/evaluation, Computer Use verification
   and architecture. Repair failed checks within caps; obtain owner acceptance
   and hand over the live URL with its seven-day expiry.
3. Let durable Azure lifecycle control remove the run at expiry. Perform the
   final independent read-back and report the card's actual terminal outcome.

## STOP-CAPS

- Maximum 12 assess-act-check-adjust cycles for the whole run, including resumes.
- Maximum 11 elapsed days from first run action, including waiting, deployment,
  seven-day retention, verification and cleanup. Aim for handoff within 72 hours;
  this is a pilot limit, not a promise.
- USD 1,500 maximum new Azure/model spend for this run, including retention and
  cleanup. Copilot session credits are outside this cloud ceiling.
- Stop new feature/paid evaluation work at USD 1,150 of conservative committed or
  forecast exposure; reserve USD 350 for retention/cleanup. Do not start a
  deployment whose remaining seven-day exposure cannot fit the total ceiling.
- Maximum 400 billable model invocations and 100 OCR invocations, including
  retries, evaluation, owner demo and retained operation. Maximum two full-load
  runs; prefer targeted functional verification. The implementation additionally
  enforces 500 combined paid reservations; that is not a dollar cap or a claim
  of separately enforced provider-kind ceilings. Never reset retained counters.
- Per investigation: maximum eight model turns and 24 tool calls, with visible
  cancellation/cap status. Enforce before launching the next operation.
- Stop after three consecutive cycles without a closed check, reduced defect
  count or evidenced narrowing of a blocker. Activity alone is not progress.

DONE: every required check passes, including actual expiry cleanup and owner
acceptance, with no unresolved constraint violation.
BLOCKED: required access, consent, source, feasible lifecycle mechanism or owner
action is missing and no in-scope work remains.
CAPPED: a limit ends work before DONE. Save partial results and remaining gaps.
CANCELLED: the owner stops the run; perform only bounded safe shutdown/cleanup.

At any exit, record exact remaining resources and the safest unblock/cleanup
action. Never call a cap, an unobserved future deletion or a confident summary
successful completion.
