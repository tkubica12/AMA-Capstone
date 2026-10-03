# Local state and tools

## Layout

```text
.agents\skills\visual-design\
.agents\skills\ui-framework-loop\
.github\extensions\design-workbench\
.env
.design-workbench\projects\<project-id>\
    project.json
    rounds\
    feedback\
    approved\
        style-guide.md
        acceptance.json
    scene\
        scene.json
        scenarios.json
    notifications\
    implementation\
    evaluations\
    events.jsonl
```

The project folder contains local plain files. This repository versions design
artifacts and supplied assignment materials with the participant's explicit
authorization; follow the current `.gitignore` and repository access boundaries.
Skills, extension source, example configuration and tests can also be versioned.
Git-ignore is not access control or a backup. Do not publish project images or
prompts to another destination without user authorization. Credentials and
local environment files remain excluded.

`project.json` is the logical project snapshot. `revision` is used for optimistic
concurrency. Rounds record five variant IDs, prompts, settings, reference lineage,
request state, image paths and outcomes. Feedback records include actor,
per-image integer scores, optional comments, selection, overall guidance and
an explicit decision. History must not be rewritten to fit a newer narrative.

After material generation completes, reconcile discovered contradictions before
approval. The round must retain its original specification provenance; a
corrected canonical scene must not pretend to have generated the earlier images.
Prepare the executable acceptance contract using the framework skill's contract
guide before implementation begins. A separate derived proposal may be reviewed
after material handoff without rewriting the approved image/scene files.

Images, approved direction and submitted feedback survive a new canvas panel,
agent session, app restart or extension reload. Project IDs must be lower-case
slugs. Do not derive storage from `instanceId`, accept arbitrary asset paths, or
serve the repository as a static web root.

## Canvas operations

Discover the actual schema before calling. Open `canvasId: "design-workbench"`
with `{projectId,title,brief,aiTestMode?}` and a distinct panel handle.

| Action | Purpose |
|---|---|
| `get_state` | Current project, activity, feedback, settings and framework status |
| `preflight` | Entra and configured deployment check; no image generation |
| `plan_round` | Exactly five named prompts with rationale, reference IDs and expected revision |
| `generate_round` | Start the saved batch; returns immediately |
| `configure_agent_review` | Opt in the current unsubmitted round; freeze generic criteria and repair caps |
| `get_agent_review_packet` | Verified current image/attempt/hash identities, selected references and optional evidence; no prior scores or generation prompts |
| `record_agent_review` | Agent-only pass/fail/blocked findings bound to saved attempts, never human ratings |
| `prepare_image_repairs` | Revised prompts for failed, uncapped images only; preserves earlier originals and makes no paid calls |
| `stop_agent_review` | Cancel an active review without passing it or resetting its budget |
| `save_specification` | Style guide, canonical scene, scenarios, acceptance contract |
| `submit_ai_test_feedback` | AI-authored test feedback only in an authorized AI-test project |
| `propose_framework_contract` | Display reviewed calibration anchors, numeric checks and scenarios as a draft |
| `approve_ai_test_contract` | Explicit test-only contract approval; cannot approve a human project or the finished framework |

`get_state` defaults to a summary with stopping state, compact cycle history and
`framework.latestCycle` evidence identities. Contract proposals and approvals expose
their metadata, not duplicate rubric/scenario bodies. Use `{detail:"full"}` for
complete calibration, scenarios, run contract, artifact inventories and history.
The browser always receives full
state for its review controls.

There is intentionally **no agent-callable human-rating action**. Human ratings,
draft saves and approval decisions originate in the canvas controls. The
automation test action cannot be used in a normal human-directed project.
The canvas has a separate contract-review section: actual calibration images,
scoring/check/scenario details and two explicit confirmations. Draft metadata
must stay pending until approval; the runner records the real actor and time.
Human contract approval wakes the agent to start the bounded implementation loop.
It is not final software acceptance.
Final framework acceptance is also browser-only. It appears only after the
runner reaches `AWAITING_HUMAN_APPROVAL` in a human-directed project. The user
checks the frozen hands-on scenario list and approves the exact artifact/contract
hashes. The runner rechecks evidence and rejects stale builds and AI-test projects.

`plan_round` accepts an optional `settings` object with model, size, and quality.
It cannot redirect the configured endpoint. Store settings with the round so
later environment changes cannot silently change a partially completed batch.

Its optional `agentReview` policy enables the generic post-generation feedback
loop described in `references\agent-review.md`. Review is not automatically
enabled for existing projects. Additional images, documents and internet
evidence are optional and used for checking, not silently sent to Foundry.
Every attempt consumes the same durable cap; review findings are separate from
`feedback`, `approvedDirectionIds`, and `approvedMaterialIds`. Current image
hashes, attempt counts, review statuses and latest findings appear in summaries.

## Configuration

Use `.env.example` to create a local `.env`. Environment values override file
values. Credentials remain in the existing Azure CLI authentication context.
Entra tokens are acquired for API calls, never sent to the browser or persisted.
Changing model deployments must be explicit; preflight does not deploy models
or change permissions. A model catalog result is not a successful generation;
the live test must exercise the image endpoint itself.

For Sunburst, 3840x2160 satisfies the documented size constraints; sizes above
2560x1440 are experimental. Other models may have different capabilities.
Unsupported settings produce an error, not a downgraded image.

Documentation:
[Microsoft Foundry image generation](https://learn.microsoft.com/azure/foundry/openai/how-to/dall-e).

## Failure recovery

Save each image as it arrives. Five saved images are required for a completed
round. A partial batch must remain visibly partial.

An interrupted paid POST may have succeeded at the service even if the local
image is missing. Never assume it is free or safely retryable. Preserve
successful images and record the failed/uncertain slots. Retrying unsuccessful
slots requires explicit authorization; acknowledge unknown outcomes when
appropriate. Do not re-run all five to recover one missing image.

On a stale revision, reload and reconcile. Do not override a lock belonging to
an active process. On an expired Entra session, ask the user to authenticate;
do not fall back to keys or another account.

Notification failure is separate from feedback persistence. The saved decision
can be continued manually even when the attached agent could not be notified.
Sending again is an explicit user action, not an automatic retry loop.

## Validation

From the repository root:

```powershell
copilot skill list --json
node --test .github\extensions\design-workbench\core.test.mjs .github\extensions\design-workbench\foundry.test.mjs .github\extensions\design-workbench\server.test.mjs .github\extensions\design-workbench\integration.test.mjs .github\extensions\design-workbench\summary.test.mjs
node .github\extensions\design-workbench\ui-smoke.mjs
```

Both `visual-design` and `ui-framework-loop` must be enabled project skills at
their `.agents\skills` paths. An already-running agent may retain its old catalog:
use `/skills reload` or start a new session. Reloading canvas extensions alone
does not reload that catalog; a subagent inheriting it is not a fresh CLI discovery
check.

The browser smoke test uses the shared framework tools' approved-feed Playwright
dependency and installed Microsoft Edge. Mock tests do not spend Foundry calls.
Live runs must separately record actual deployment, dimensions, usage when
provided, and AI/human feedback provenance.

After opening the real canvas, run `live-canvas-check.mjs --url <canvas-url>
--round <completed-round-id>` from the extension directory to check actual saved
image delivery, native dimensions, enlargement and desktop/narrow-panel layout.
This does not submit feedback or fabricate human approval. Its evidence is
separate from the mock browser smoke report.

The optional `cli.mjs` in the extension directory supports `preflight`, `create`,
`state`, `plan`, `generate`, `ai-feedback`, `specification`, and `images`.
Supply JSON with `--input <file>` and bind existing work with `--project <id>`.
`generate` additionally requires `--round <id>` and waits for the batch; unlike
the canvas action, it does not return a background job. Do not start it in
parallel with generation of the same project from the canvas.

The CLI also supports `configure-review`, `review-packet`, `record-review`,
`prepare-repairs`, and `stop-review`, using `--project <id> --input <file>`.
These operate on the same guarded state as canvas actions. The CLI does not
launch a reviewer by itself. The foreground skill agent drives inspection and
repair with existing multimodal/research tools and authorized paid calls.

For originals too large to inspect directly, `image-previews.mjs --project <id>
--round <id>` creates explicitly derived previews/contact sheets with installed
Edge. It never replaces or upscales the native original. The preview utility
uses the same approved-feed browser-test dependency as the smoke test.
