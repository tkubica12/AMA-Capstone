# Frozen contract, evidence and local integration

## Storage schema (version 1)

The `run.mjs` exports validate the following contract. JSON is data, never executable
code. All evidence paths are relative to the selected project; traversal, absolute
paths, drive prefixes and symlink/reparse paths are rejected. IDs must match
`^[a-z0-9][a-z0-9-]{0,63}$`.

| File | Content |
|---|---|
| `implementation/run.json` | Mutable view: `id`, `projectId`, `revision`, `projectRevision`, `startedAt`, `status`, `reason`, `aiTestMode`, `limits`, `inputHash`, `acceptanceHash`, `contract`, `references`, `cycles`, `noProgress`, `bestScore`, `bestFunctionalFailures`, `checks`, `humanApproval`. |
| `implementation/frozen-acceptance.json` | Write-once accepted contract; checked against both approved source and run view. |
| `implementation/frozen-scenarios.json` | Write-once executable scenarios selected at run start; canonical views are retained in a derived supplement. |
| `implementation/frozen-evidence-policy.json` | Write-once mock-judge policy. Normal CLI/backend runs disallow simulated judging, including AI-only pilots. |
| `implementation/contract-proposals/contract-UUID.json` | Write-once DRAFT numeric acceptance/test supplement, bound to untouched source-specification hashes. Never runnable approval. |
| `implementation/framework-acceptance.json` | Optional write-once explicitly approved derived contract/scenarios, proposal identity and approval provenance. Does not alter image/material/core approval. |
| `implementation/journal/000001.json` | Append-only mutation events, previous journal SHA-256, run revision and resulting status. |
| `implementation/artifact/**` | Entire built deployment; every regular file participates in sorted path + SHA-256 identity. No excluded mutable files; source maps/config changes also change identity. |
| `evaluations/0001/artifact.json` | Write-once cycle binding and complete artifact file hashes. |
| `evaluations/0001/captures.json` | Original report plus copied/hashed actual PNG attachments. |
| `evaluations/0001/functional.json` | Guard observations plus copied/hashed JSON/text/video evidence. |
| `evaluations/0001/blind-judge-packet.json` | Approved intent/style/rubric, copied reference images and this cycle's captures/tests. No prior history or builder rationale. |
| `evaluations/0001/judge.json` | Blind report, packet identity and scores. |
| `evaluations/0001/evaluation.json` | Computed guard results and invalidation reason. |
| `implementation/human-approval.json` | Write-once real browser approval of artifact/acceptance identities and hands-on scenario IDs. |

A report `binding` is exactly:

```json
{
  "runId":"UUID",
  "cycle":1,
  "projectRevision":7,
  "inputHash":"SHA256",
  "acceptanceHash":"SHA256",
  "artifactHash":"SHA256"
}
```

Use the actual `cycles[-1].binding` returned by `beginCycle`; do not reconstruct it.
`inputHash` includes approved artifacts, approved reference content/IDs, specification,
project revision and AI-test mode. The acceptance hash is the selected source file's
SHA-256: `approved/acceptance.json` or explicitly approved
`implementation/framework-acceptance.json`, recorded as `run.acceptanceSource`.
The artifact hash covers path/content pairs, not a screenshot or editable version tag.
Original v1 runs without derived-contract fields retain their existing input hash,
canonical scenario binding, counters and timestamps on resume; they cannot select a
derived contract after starting.

An OPEN cycle becomes EVALUATED exactly once. Evidence types cannot be replaced.
Changing a build, recorded report, attachment or approved input invalidates its proof.
Record failures may leave orphan evidence on disk (for example interrupted disk writes);
do not erase/reuse it to conceal failure—seal and begin another cycle.

## Acceptance schema

See the complete [template](acceptance.example.json). Fill placeholders and calibrate it
before start. These are required:

- `schemaVersion: 1`, `intent` (approved scope, >10 characters).
- `approval: {actor: "human", approvedAt: ISO timestamp}`. AI-only test projects may
  instead use `ai-test`; they can never receive final human acceptance.
- `visual.calibration: {status:"approved", actor, examples:[{id,imageHash,score,reason},…]}`.
  At least two reviewed actual image identities. An anchor resolves by ID/hash across
  all project images, including unselected variants and recorded attempts, or includes
  its project-relative `imagePath`. A known image ID must match that image's hash;
  descriptive anchor IDs can resolve by hash. Approval/start verifies
  those bytes and the blind packet contains immutable copies. Invented hash strings
  cannot replace missing image evidence. Calibration sets the interpretation of
  the rubric; it does not automatically validate the quality of the scoring model.
- `visual.minimumScore`, `minimumDimensionScore` in `(0,100]`, and strictly positive
  `meaningfulImprovement`. Explicitly approved before execution.
- `visual.dimensions:[{id,description,weight>0}]`, at least two unique dimensions.
  Overall score is the weighted mean; every dimension also meets its minimum.
- `visual.invariants:[{id,description}]`, uniquely identified required assertions.
- `checks:[{id,measure,operator:"eq"|"gte"|"lte",value:number}]`. Must include `orbit`,
  `pan`, `zoom`, `picking`, `event-contract`, `camera-presets`, `animation`, `scene-loading`.
  The pilot adds real geometry and visible motion-displacement guards. Every check is
  required. Report `PASS` alone is insufficient; its measured value must meet the guard.
- `captures:{width:1920,height:1080,seed:integer,heldOutScenarioIds:[id],frames:[…]}`.
  Each unique frame declares `id`, `kind`, `time>=0`, `camera:{position:[x,y,z],
  target:[x,y,z],zoom>0}`, optional `selectedId`. Must cover `overview`, `angle`,
  `detail`, `selected`, `animation`, `held-out`. Record exact ordered frame definitions.
- `humanScenarios:[{id,description}]`: nonempty unique explicit hands-on checks.
- Optional `limits` no larger than 25 cycles, 21,600,000 elapsed milliseconds and
  3 consecutive no-progress cycles. Unknown project payloads are not commands.

## Reports

**Captures:** `{binding, seed, viewport:{width,height}, frames:[{...frozenFrame,
file:"implementation/incoming/<unique>/frame.png"}]}`. Actual PNG dimensions are
checked. PNG SHA-256 and viewport/camera/time metadata accompany the copied image.

**Functional:** `{binding, heldOutScenarioIds:[...frozenIds], checks:[{id,status,
measured}], evidenceFiles:["implementation/incoming/<unique>/observations.json",…]}`.
Check statuses: `NOT_RUN`, `PASS`, `FAIL`, `BLOCKED`. Include actual input events,
ray/triangle hits, camera before/after, screenshot/video or pixel proof, and raw runner
output. Reports missing a required check cannot pass. The adapter—not the judge—executes
the tests. A recorded numeric failure cannot be excused by visual quality.

For the shared scenario adapter, canonical `scene/scenarios.json` stays an array compatible
with the parent backend. Retain conceptual view objects and add one explicit
`{id,kind:"picking",entityIds:[...]}` entry (at least three distinct IDs), plus
`{id,kind:"held-out",steps:[...]}` entries. Camera-only arrays cannot satisfy the
executable interaction checks; no picking/path evidence is silently invented.
The earlier native object `{schemaVersion:1,pickEntityIds,heldOut}` remains supported.
See `tools/ui-framework-tools/src/scenarios.mjs` and its neutral unit tests.

**Judge:**

```json
{
  "binding": {},
  "packetHash": "SHA256_FROM_cycle.judgePacket.sha256",
  "model": "actual-provider/model-version",
  "independentContext": true,
  "contextPolicy": "references-intent-rubric-captures-tests-only",
  "verdict": "PASS",
  "dimensions": {"composition":90,"coherence":89,"craft":88,"usability":90},
  "invariants": [
    {"id":"real-3d","pass":true,"evidence":"Name specific captures/tests here"}
  ],
  "motionLimitationAcknowledged": true,
  "designChangeRequested": false,
  "findings": ["Current actionable findings, never builder rationale or prior scores"],
  "simulated": false
}
```

Provide every invariant in frozen order, with specific evidence. The dimensions must
match the chosen contract. Replace the empty binding with the exact cycle binding.
`simulated` must be explicitly boolean. `true` is accepted only in an isolated
AI-test run created through `startRun({...options,testFixture:true})` for **harness
tests**, not a real visual review. The normal CLI and parent backend start path do
not enable it; `aiTestMode` alone is insufficient. This policy cannot change on
resume. Never label synthetic/unit-test scores as an actual independent judge.

## API integration

The module has no npm dependencies and can be dynamically imported from a trusted
local backend. Every operation accepts `{workspaceRoot,projectId}`:

- `proposeRunnerContract({...options,contract,scenarios})` — immutable DRAFT bound
  to canonical specification, files and approved direction. `file` may instead name
  a project-relative JSON `{contract,scenarios}` payload. Approval metadata may be
  missing, null or pending; do not fabricate approval timestamps/calibration status.
  Does not approve or start.
- `approveRunnerContract({...options,proposalId,expectedProposalHash,
  expectedSourceSpecificationHash,actor,source,calibrationConfirmed:true,
  guardsConfirmed:true})` — explicit supplement approval only. AI-test projects
  require actor/source `ai-test`; real projects require actor `human`, source
  `local-browser`. Rejects source drift, missing review and existing runs. Stamps
  `contract.approval={actor,approvedAt}` using its actual approval time and sets only
  calibration `actor`/`status:"approved"`; thresholds, examples (including hashes,
  scores and reasons), scenarios and all other reviewed content remain unchanged.
  The returned `approval` includes the recorded timestamp/provenance.
- `startRun(options)` — starts or resumes without resetting anything.
- `getStatus(options)` — validates current approval/evidence and returns state.
- `beginCycle(options)` — freezes exact artifact tree and consumes one cycle.
- `recordEvidence({...options,type,file})` — type `captures|functional|judge`;
  `file` is a safe project-relative JSON report. Trusted callers can pass `report`.
- `evaluateCycle(options)` — seals the cycle, computes gates, enforces stop rules.
- `cancelRun(options)` — explicit `CANCELLED`.
- `getArtifactIdentity(options)` — artifact hash and file manifest.
- `recordHumanApproval({...options, actor:"human", source:"local-browser",
  expectedRevision, expectedProjectRevision, expectedArtifactHash,
  expectedAcceptanceHash, handsOnConfirmed:true, handsOnScenarios:[ids]})`.

New derived approvals carry `approvalFinalizationVersion:1`. Input loading compares
the selected contract against deterministic approval-metadata-only finalization of
the immutable proposal, and compares scenarios exactly. A threshold/example change
is rejected even before run start. Earlier derived envelopes retain their original
strict exact-proposal comparison for compatibility. Direct canonical approved-source
contracts are not rewritten or restamped.

Use freshly returned **run revision**, not project revision, as `expectedRevision`.
Display every human scenario and the final artifact identity. Require a genuine browser
gesture after live hands-on exploration; server validates same-origin/CSRF/session.
Call the approval helper only from that trusted human endpoint, never from an agent,
CLI, test judge or auto-approval workflow. The helper rejects AI-test projects,
stale revisions/artifacts/acceptance and incomplete hands-on scenario confirmations.

The helper is an enforcement layer, not an authentication provider: a local filesystem
owner or arbitrary module caller can impersonate a caller. The host must protect that
boundary. Hashes detect accidental/stale/tampered evidence relative to recorded state;
they are not cryptographic attestation of an honest model/browser/OS. The tests are
transparent source and should be reviewed/owned independently of builders.

When core freezes canonical artifacts during material feedback/handoff, use the derived
proposal path; never directly edit approved files or bypass core revision/feedback policy.
Derived scenarios preserve every canonical view object and add only unique picking/
held-out entries. The original canonical scene/acceptance/views remain in the blind
packet. A derived rubric must preserve, not waive, approved design constraints.

`getStatus` on an accepted artifact detects later edits and marks it `BLOCKED` rather
than retaining a false `DONE`. Changed approved input blocks the existing run; there is
intentionally no restart/reset/amend command to evade counters or thresholds. Keep the
evidence and obtain a coordinator/human decision for a genuinely different scope.
