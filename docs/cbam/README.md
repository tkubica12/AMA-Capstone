# Carbon Harbor synthetic CBAM pilot

The pilot connects the existing Carbon Harbor UI to a persistent event-driven
backend. **It is not a production CBAM calculator or legal certification.**
All business records, verifier exhibits, defaults, prices and effects are synthetic.
The editable architecture and single Goal Card are in
[the English design document](../solution-design/carbon-harbor-design.html).
The [implementation evidence and remaining acceptance boundaries](verification.md)
record the actual Azure journey, holdout and qualified load measurements.
The technical pilot is implemented; formal Goal Card acceptance is not DONE.

## Start locally

Prerequisites: Node 24, the repository's existing framework-tool dependencies and
an installed Edge browser for verification. Use the approved package proxy.

```powershell
Set-Location D:\AMA-Capstone
npm --prefix apps\cbam-backend ci --ignore-scripts --no-fund
node tools\cbam-tests\build.mjs
npm --prefix apps\cbam-backend start
```

Open `http://127.0.0.1:8080` and select **Load synthetic demo** in the import register.
The role switch is a **local-only test identity**; it is disabled in Azure.
The connected local header shows an initials avatar, the active fictional person
and their role. Select it to open **Demo people and permissions**: Mariana Silva
(Operations), Sofia Costa (Finance), or Miguel Santos (Declarant). The selected
card is marked **Active**. Selecting a person switches the identity, closes the
dialog automatically on success and returns focus to the header avatar. A failed
switch keeps the dialog open, preserves the previous identity and shows the error.
Operations can repair imports but cannot approve funding or file. Finance can
approve funding but cannot sign or file a declaration. The declarant can sign and
file to the mock registry but cannot approve funding. A role switch preserves
imports and declaration state; a new or reloaded page starts in Operations.
Names and avatars are presentation labels for the existing synthetic backend
identities, not real users, Entra impersonation or independent human sign-off.
API data and events persist in `apps\cbam-backend\var\events.sqlite`.
Originals persist separately in `apps\cbam-backend\var\evidence`.
Neither directory is committed or copied into the cloud image.

```powershell
node --test apps\cbam-backend\tests\acceptance.test.mjs apps\cbam-backend\tests\identity.test.mjs
node tools\cbam-tests\verify.mjs
```

The single verifier runs 36 backend tests including T01-T32, deterministic
fixtures, the local HTTP journey, actual browser business controls and a
10,000-stream/100,000-event local load.
It retains evidence under `artifacts\cbam-runs`, stops its own helper, and
does not manufacture human acceptance. Its SQLite result is not Azure throughput.
Set `CBAM_RUN_ID` to the authorized run ID and preserve its evidence. The complete
verifier includes a full load run: do not use it for every small repair. Its
shared three-run Goal Card limit is not automatically enforced; the recorded
pilot overrun prevents formal C09 acceptance. Prefer the targeted test command
above or `browser.mjs` for those narrower checks. The capped `cbam-20261012`
run must not be restarted or have its counters reset.

## Demonstrate the business journey

1. Inspect Trade and Finance: unknown vessel positions and incomplete cost totals
   remain unknown. The supplied framework Story stays view-only.
2. Load the demo. SHP-034 has missing indirect evidence and a customs mass
   discrepancy. Its annual draft must be blocked.
3. Select SHP-034 through Trade/search. Upload its generated `SHP-034-clean.xlsx`
   from the run's fixtures. Review the customs correction explicitly to `5200 t`.
4. Attach the **fake verifier fixture** where you want the actual-data scenario.
   Inspect original documents, field anchors, events and same-portfolio deltas.
5. Prepare the annual draft. An operator cannot approve finance or file.
   Select the header avatar and switch to Sofia / Finance to approve funding,
   then Miguel / Declarant to approve the exact draft. File only to the mock registry.
6. Export the evidence pack. Changed sources/rules require a new draft and approvals.

Declarations shows four explicit steps: annual draft, Finance approval, Declarant
approval and mock filing. A recorded Finance decision reads **Approved** with the
fictional person's name and timestamp; the summary then says **Funding approved /
awaiting declarant**, even though the backend draft status remains `Draft`.
Actions show progress and a persistent confirmation or error in the workspace.
The declaration workspace hides the unrelated selected-shipment inspector;
shipment verification status must not look like an annual approval result.
Completed approvals and an outstanding/completed filing cannot be clicked again.
The next step and any missing prerequisite remain visible; role checks still run
on the backend, including the deliberate operator-denied Finance demonstration.
Replacing an existing draft requires a separate confirmation because it clears
both approvals. A successful request whose read-back fails is explicitly
unconfirmed: refresh the recorded state before considering a retry.
The expandable technical record retains the exact artifact digest, audit actors
and stream revision. These are audit details, not the primary completion signal.

Finance approval covers a synthetic funding proposal, not an executed purchase.
The 2026 price basis is the import quarter, not later purchase-day spot.
The threshold aggregates the whole importer-year across Portugal/Spain.
Separate importer identities have separate state and authorization.

## Architecture and controls

| Surface | Local mode | Azure mode |
|---|---|---|
| Persistence | SQLite WAL | New Entra-only Azure SQL Basic, private endpoint |
| Original documents | Digest-addressed files | New no-key, private, versioned Cool Blob |
| Delivery | Persistent outbox drain | New Standard Service Bus, duplicate detection and inbox |
| Extraction | PDF text/XLSX parser | Real Document Intelligence OCR and pinned Foundry structured extraction |
| Identity | Synthetic HMAC sessions on loopback | Entra RS256/issuer/audience/scope validation plus Terraform backend role allowlist |
| Processing | Bounded local workers | API plus independently deployed evidence/calculation/reporting Container Apps |
| Consequential effects | Mock supplier/registry | Same explicitly simulated adapters |

Events, folded state and outbox commit together. Positive expected revisions
protect edits. A dependency digest binds evidence, customs, rules and finance
proposal into the annual artifact. Dispatch freezes input mutation while its
outcome is outstanding. Registry read-back uses the original idempotency key.
Replay invokes no extraction or effects. A claimed extraction interrupted before
its result is recorded becomes review-required; paid calls are not blindly retried.

The API snapshot reads a consistent scoped state; the reporting pool also persists
versioned insight projections. SQL's importer-wide transaction guard is an
intentional consistency/throughput trade-off. The pilot caps each app at one replica;
worker queue scalers can start from zero. Production capacity requires measurement
on a suitable SQL tier, not an unsupported linear extrapolation from local SQLite.

## Supported synthetic contract

The engine implements grey/white clinker and one urea case with a separately
attributed ammonia precursor. Six-place fixed-point intermediates and two-place
half-up money rounding are pilot policies. Other classifications, unsupported
deductions, missing price/factor rows and mismatched functional units are blocked.

**Production gaps:** reviewed TARIC classification, prescribed units (particularly
fertilisers), corrected official default datasets, full free-allocation equations,
verified carbon-price payments/rebates, accredited verification and legal sign-off.
The urea quantity/intensity contract is a synthetic demonstration, not a universal
product-tonne method for fertilisers. Benchmark rows sourced from 2025/2620 do not
certify the entire scenario. No official 2026/1740 default row is claimed retrieved.

No AIS, ERP, accredited verifier, actual supplier messaging, certificate purchase
or regulator connector is integrated. CSRD method equivalence is not claimed.
Application append-only history and Blob versioning are not legal WORM retention.
Single-user pilot authorization demonstrates distinct roles, not independent
human segregation of duties.

## Operations and recovery

`GET /api/operations` exposes scoped outbox states, event/effect counts and the
durable paid-operation counter. `GET /api/shipments/<id>/trace` and the evidence
pack expose retained revisions. None of these endpoints is anonymous.

- `NeedsReview`: inspect the explicit error, original and field anchors. Upload a
  corrected revision; never invent a missing component.
- `STALE_REVISION`/`STALE_APPROVAL`: reload, inspect the changed dependency, prepare
  a new artifact and obtain both decisions again.
- `OutcomeUnknown`: do not overwrite inputs. The reporting worker reads the
  mock registry under the original key and records its existing receipt.
- `EXTRACTION_OUTCOME_UNKNOWN`: investigate the prior claim; a deliberate new
  source revision is required before another paid attempt.
- Dead outbox/broker delivery: inspect correlated logs and queue dead-letter
  metadata. Publication attempts and broker deliveries are each capped at five.
  Do not blindly replay paid extraction.

Authenticated pilot-only endpoints support rule revisions, replay, bounded
200-delivery recalculation load and one-shot mock timeout injection. They do not
enable real filing or purchases. `/api/pilot/fault` arms `before-effect` or
`after-effect` on an exact draft revision; `/api/pilot/rebuild` folds stored events.

## Dependency boundary

Exact backend versions and the approved feed are locked. An ExcelJS-scoped UUID
override removes its identified vulnerable version without changing the CJS API.
Three moderate npm advisories remain in the `mssql -> tedious -> sprintf-js`
chain; the approved feed did not supply a fixed sprintf-js release. Tedious uses
fixed internal format strings, not supplier-provided formats, but this is residual
dependency risk, not a clean audit or a production security sign-off.

See [Terraform deployment and destruction](deployment.md). Actual build-bound
evidence is indexed in [the verification report](verification.md) and retained
separately from this reusable guide. Final hands-on approval must come from
the owner.
