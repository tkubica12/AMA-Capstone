# Harborlight: first genuine bound cycle

The fixture is original geometry aligned to the AI-approved Midnight model table
direction, not a certified visual pass. No model judgment is synthesized by the
fixture or harness. The builder must not grade its own implementation.

Generated pilot projects, images and evaluation outputs are not included in the
repository and may be removed after testing. On a clean checkout, first use
`visual-design` to create and approve a project. The commands below require that
real handoff; historical revision numbers are examples, not preexisting state
or permission to recreate approvals.

## Parent-controlled handoff

The renderer imports the existing canonical Harborlight scene directly. The backend
owns image feedback, specification revisions and material snapshots. Its
revision-guarded `saveSpecification` permits corrections before feedback when the
current material round is complete and all five PNGs are saved and integrity-verified.
Planned, generating or partial rounds and post-handoff edits remain blocked.
Use that service/CAS operation, keeping `scenarios` an array. **Never edit
`project.json` or canonical `approved/` / `scene/` files directly
to bypass that policy.** Material approval means approved images, not approved
framework calibration, successful implementation or human hands-on acceptance.

The round's original `specificationRevision` and `specificationSnapshot` remain
immutable. Material approval records `reviewedProjectRevision`,
`approvedSpecificationRevision`, `approvedSpecificationHash` and
`generationSpecificationRevision`, distinguishing approved corrections from the
specification that generated the images. Freeze the runner contract only after the
final correction/material-approval transition.

## Recommended path: material handoff, then canvas contract review

The original Harborlight pilot approved its materials at project revision 39.
For an existing handoff, preserve descriptive canonical acceptance and add a
separately reviewed numerical contract. That supplement needs no additional image
generation or canonical rewrite.

1. Read fresh backend state. Require `handoff`, actual approved material IDs and
   integrity-verified images. Resolve any geometry contradictions through the
   parent-controlled service **before** that material approval, never afterward.
2. Preserve every canonical camera-array entry unchanged. For the reviewed executable
   scenario supplement, append the two objects from
   `tools/ui-framework-pilot/data/scenarios.json` exactly once:
   `pointer-picking` and `reverse-crossing`. Do not replace the array with a versioned
   object or discard approved views or their explicit viewport requirements.
3. Complete the actual calibration below. Use `acceptance.example.json` as a draft
   shape, retaining all mandatory canonical visual/functional requirements. Review
   its proposed 14 guards, nine frames, seed, dimensions, thresholds and human
   scenarios; template defaults are not approval. Explicit canonical per-scenario
   viewports take precedence over a default capture viewport.
4. Call the canvas's `propose_framework_contract` with `{contract, scenarios}`.
   It resolves actual calibration images, creates an immutable proposal and presents
   images, scores, reasons and guards in the canvas. Leave approval metadata pending.
   Draft creation does not permit a run.
5. In human-directed projects, wait for both actual browser review confirmations.
   Only an explicitly authorized `aiTestMode` pilot may use
   `approve_ai_test_contract` with the exact proposal ID/hash and source-specification
   hash. The trusted approval helper stamps the real actor/time without changing
   reviewed thresholds, examples or scenarios. This is not software acceptance.
6. Verify the approved supplement and unchanged canonical revision, then run the
   first-cycle commands below. Never replace a contract or reset an existing run.

This flow writes immutable proposals under `implementation/contract-proposals/`
and the approved selection to `implementation/framework-acceptance.json`.
`start` freezes the selected acceptance and scenarios under `implementation/`.
The underlying `proposeRunnerContract` / `approveRunnerContract` APIs implement the
same boundary; the canvas additionally verifies and displays the actual images.

A legitimately approved, already runnable canonical contract remains supported.
Do not fabricate approval metadata or force a post-handoff specification save to
use that alternative. See `contracts.md` for source lineage, metadata-only
finalization and compatibility details.

## Safe path and footprint corrections

The original Harborlight handoff inspected at project revision 39 contained the
following corrections. These are also the fixture's current defaults.
For another revision, verify the actual canonical snapshot rather than hardcoding 39.

| Item | Explicit correction | Measurable boundary |
|---|---|---|
| Road | Keep `[-8,.8,4] -> [-8,.8,-5] -> [8,.8,-5]`; end at `[8,.8,1]`, not `[8,.8,4]`. | Keep dome at `[9,.6,5]`. Plinth radius is 2.05 and road half-width .37. Road centerlines must stay at least `2.05 + .37 + .5 = 2.92` units from the dome center for .5 edge clearance. Corrected endpoint distance is about 4.123. |
| Water | Replace the entire bank-crossing path, including old start `[-10,.2,9]`, with `[[-1,.2,7],[-1,.2,3],[0,.2,-4],[1,.2,3],[-1,.2,7]]`. | Keep the whole interpolated curve and .2272-radius marker ring inside conservative entirely-water corridor `x[-3.2,3.2], z[-5.8,8.2]` with at least .5 clearance. |
| Bridge | Preserve canonical X/Z crossing at `z=-5`. Lift approach/deck to actual bridge deck level using the explicit presentation adapter. | Piecewise-linear road segments cannot spline-overshoot the bridge deck. |

Do not relocate/shrink the dome or carve new terrain merely to hide intersections.
The water path's repeated endpoint declares a closed spline; the renderer removes the
duplicate interpolation point and uses periodic tangents, avoiding a heading jump at
the wrap. Tests sample 2,048 intervals per route and verify position/tangent continuity.
These are guards for the known conflicts, not general collision detection or an
aesthetic judgment. Measured minima on the corrected snapshot were 1.703 road/plinth
clearance and .971 marker/corridor clearance. Current template guards include `route-dome-clearance` and
`water-channel-clearance`, both proposed at .5 world units.

Canonical geometry edits still require the parent-controlled reconciliation before
material approval; never patch a handoff's frozen files. The numeric contract cannot
waive source constraints. The blind packet contains canonical acceptance/scene/views
and the frozen rubric.

## Real calibration, not a mock pass

1. Read the actual generated images through the backend. Use the approved direction,
   selected materials and reconciled canonical intent for review. Calibration for the
   derived contract may occur after material handoff; it does not alter that handoff.
   No new image generation is necessary.
2. Give a separate reviewer the approved intent and actual candidate calibration
   images. Choose at least one insufficient and one acceptable quality anchor; use
   real image identities, concrete reasons and reviewed scores. Do not reuse synthetic
   SVG anchors, unit-test scores or the template's 55/90 placeholder values.
3. Approve dimensions/weights, minima, invariants, improvement delta and all numeric
   guards. Template defaults 85 overall / 75 per dimension / 3-point improvement are
   proposals, not calibrated facts. The .5 clearance guards concern this fixed profile.
4. Put reviewed anchors into `visual.calibration.examples`. Each requires
   `{id,imageHash,score,reason}`. IDs/hashes resolve across all project images, including
   intentionally unselected negative anchors. Optional `imagePath` is project-relative
   for an anchor not represented in the project's image records. Compute the SHA-256 from actual bytes; do not
   invent it. For PowerShell, use `(Get-FileHash $image -Algorithm SHA256).Hash.ToLowerInvariant()`.
5. Replace placeholder examples with the reviewed IDs/hashes/scores/reasons, but
   keep approval metadata pending in the proposal. Review both calibration and guards
   through the canvas boundary above. It stamps `ai-test` only for an authorized
   pilot; real projects require actual human approval. Do not manually assign an
   approval timestamp or modify canonical acceptance. Do not enable `testFixture`;
   ordinary AI-only pilots reject simulated judges.

For an adapter-only check against a read-only copy of actual approved scene/scenarios:

```powershell
npm --prefix tools\ui-framework-pilot run test:adapter -- --source-project harborlight-ai-pilot
```

That command records source revision/hashes and checks source files remain unchanged.
It also checks that canonical scene/scenario values match `project.specification`.
It validates the direct canonical-contract path in an isolated test project. Its
acceptance/calibration are explicitly synthetic plumbing inputs; it performs no
visual judging and is **not** the genuine cycle below.

## Exact first-cycle commands

From the repository root, after creating the named project and approving its handoff:

```powershell
node .agents\skills\ui-framework-loop\scripts\run.mjs start --workspace . --project harborlight-ai-pilot
node .agents\skills\ui-framework-loop\scripts\run.mjs status --workspace . --project harborlight-ai-pilot
npm --prefix tools\ui-framework-pilot run pilot -- --project harborlight-ai-pilot
```

`pilot` internally resumes without resetting, builds the chosen project's
`implementation/artifact`, calls `beginCycle`, serves that exact artifact in an
owned Edge test lifecycle, writes fresh PNGs/raw observations/test result/video to
`implementation/incoming/<unique>`, then records captures/functional evidence.

On the first cycle it returns the write-once
`evaluations/0001/blind-judge-packet.json` path and SHA-256; subsequent cycles have
their own numbered directories.
The packet binds run ID, project revision, approved artifacts/reference hashes,
acceptance hash, whole artifact tree and copied evidence. It contains no builder
rationale or old implementation scores. Reviewed calibration scores are part of
the frozen rubric. Give only that packet and its referenced files to an
independent judge context. Real canonical files stay parent-owned.

Have the independent judge produce the exact report in `contracts.md`, including
the cycle binding, packet hash, scores, invariant evidence, model identity and
motion-limit acknowledgment. Save its actual JSON under a unique incoming path.

Use a fresh context that has not seen builder messages, source, prior scores or this
repair history. Supply only the immutable packet and its referenced images/calibration/
test/video files. Ask it to evaluate every frozen dimension and invariant, name the
specific frame/region behind each finding, distinguish scene defects from inconsistent
generated details, and state motion limitations. It must return its actual model
identity, packet hash, cycle binding and `simulated:false`. No judge availability
means no judge report and visual `NOT_RUN`, not an invented PASS.

The builder then repairs actual code from the returned findings. Each repair requires
a newly built artifact, a newly consumed cycle, fresh captures/tests and a new blind
context. Never reuse old scores, lower frozen thresholds or pass a changed artifact
using an earlier packet. If judgment requests a substantive design change, return to
the parent approval boundary instead of changing intent inside the loop.

```powershell
node .agents\skills\ui-framework-loop\scripts\run.mjs record --workspace . --project harborlight-ai-pilot --type judge --file implementation\incoming\judge-1\judge.json
node .agents\skills\ui-framework-loop\scripts\run.mjs evaluate --workspace . --project harborlight-ai-pilot
node .agents\skills\ui-framework-loop\scripts\run.mjs status --workspace . --project harborlight-ai-pilot
```

`RUNNING` means repair, rebuild with `pilot`, recapture and rejudge a **new** cycle.
If a browser failure left an OPEN cycle, first `evaluate` to seal the failure rather
than deleting/replacing its evidence. A changed artifact invalidates the old judgment.
Unavailable judge means visual `NOT_RUN`, not an invented PASS.

For a different trusted adapter, replace `pilot` with an explicit fixed build plus
`begin-cycle`, then `record --type captures` and `record --type functional` using the
schemas in `contracts.md`. There is no arbitrary-command runner.

## Cap records and final human gate

Limits are enforced and persisted by `status/start/begin-cycle/evaluate`; no manual
cap flag is necessary. At 25 cycles or 6 elapsed wall-clock hours, status is `CAPPED`.
Three consecutive non-improvements yield `BLOCKED/NO_MEANINGFUL_IMPROVEMENT`.
`start` never resets IDs, cycle count or timestamps, including on resume. A cap is
not a pass. Explicit cancellation:

```powershell
node .agents\skills\ui-framework-loop\scripts\run.mjs cancel --workspace . --project harborlight-ai-pilot
```

Machine success yields `AWAITING_HUMAN_APPROVAL`. This AI-only pilot can never become
`DONE`, even if an API caller claims to be human. There is no approval CLI.
For a **real non-AI-test project**, the trusted local browser backend may call:

```javascript
const run = getStatus({ workspaceRoot, projectId });
recordHumanApproval({
  workspaceRoot,
  projectId,
  actor: 'human',
  source: 'local-browser',
  expectedRevision: run.revision,
  expectedProjectRevision: run.projectRevision,
  expectedArtifactHash: run.cycles.at(-1).artifactHash,
  expectedAcceptanceHash: run.acceptanceHash,
  handsOnConfirmed: true,
  handsOnScenarios: checkedScenarioIds,
});
```

Import those helpers from `scripts/run.mjs`. Use an actual human gesture after live
hands-on exploration, fresh state, and every displayed frozen scenario. Parent
protects same-origin/CSRF/session identity. The helper rechecks all machine/evidence
gates and exact identities; no stale approval, model callback or automated check
substitutes for a real person. Stills cannot establish motion quality or usability.
