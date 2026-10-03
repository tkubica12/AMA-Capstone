---
name: visual-design
description: Develop UI and 3D-world visual directions in a Copilot App canvas using Microsoft Foundry images. Generate five distinct variants, collect scores and comments, refine from feedback, approve a style, and create consistent reference materials for an interactive framework. Use for visual exploration, image-based UI prototyping, design boards, city-map interfaces, and resuming design-workbench projects.
---

# Visual design workbench

Use the project-scoped `design-workbench` canvas and its durable project files.
This is a human-directed design process, not an unattended image generator.
Read `references\workflow.md` for the stage-specific deliverables and
`references\state-and-tools.md` for exact operations and recovery.

## Start or resume

1. Identify the user's project and brief. Reuse an existing project ID when
   continuing. Never overwrite or silently reuse someone else's brief.
2. Verify the canvas is available using `list_canvas_capabilities` with
   `canvasId: "design-workbench"`. If absent, reload the repo's extension at
   `.github\extensions\design-workbench`, inspect its log, then retry.
   The skill lives in `.agents\skills`; canvas discovery uses `.github\extensions`.
3. Open with a new panel `instanceId` and input
   `{projectId, title, brief}`. Reopen the same project ID to restore its files.
   A panel ID is not a project ID. New projects require a meaningful brief.
4. Call `get_state`. Follow saved phase, feedback, approvals, and request status;
   do not infer them from chat memory. Rebind after reloading the extension.
5. Before the first paid batch, call `preflight`. It uses the existing Azure CLI
   Entra session. Ask the user to sign in if needed; do not solicit passwords,
   create deployments, change RBAC, or switch accounts/subscriptions.

Configuration comes from repo `.env` and environment variables. Start from
`.env.example`. Default deployment is `gpt-image-2.5-sunburst`, size
`3840x2160`, quality `max`; this is 16:9 desktop concept art. Above 2560x1440 is
experimental for Sunburst. Do not claim that upscaling a smaller image is native
4K. A different user-chosen deployment/size/quality can be passed in the
`plan_round.settings` object. Do not silently substitute a deployment, API,
resolution, or quality when the requested configuration fails.

## Five deliberate alternatives

For each round, use `plan_round` with exactly five variants. Each has a unique
title, complete prompt, and explicit `referenceIds` (an empty array is appropriate
for initial exploration). Plan meaningful alternatives, not five copies with
slight color changes. Examples of axes: spatial composition, material treatment,
information density, camera/projection, visual hierarchy, and map abstraction.
Keep the user's required functionality in every direction.

Write a short `rationale` before generating:

- What the latest feedback says to preserve.
- What it says to change or avoid.
- What each of the five alternatives is testing.
- Any unresolved conflict between a numeric score and a written comment.

Use the **latest project revision** for `expectedRevision`. Never suppress a
revision conflict: reload and reconcile the newer state.

Call `generate_round` once with the saved round ID, only when authorized by the
user's initial request, a submitted "next five" decision, or an explicitly
authorized AI pilot. It returns immediately. Read state later to inspect each
image's progress; do not issue a duplicate batch. Do other independent work
while generation runs. The round is ready only when all five images are saved.

## Optional agent feedback and repair

When requested or useful for concrete requirements, propose an **opt-in**
post-generation review within the same five-variant round. Do not make it a
mandatory step for every brief. Read `references\agent-review.md` when using it.
Configure `plan_round.agentReview`, or `configure_agent_review` on the current
unsubmitted round, with observable criteria derived from the brief and the
authorized repair budget. Do not infer permission for extra paid requests from
permission for a single batch. No map, internet source, or external image is
required: a reviewer may use the generated image alone, selected references,
local documents, or appropriate public evidence when it helps verify a claim.

Get the verified `get_agent_review_packet` and have one independent capable
multimodal reviewer inspect the saved images needing review. Do not give it the
builder's prompts, justifications, previous judgments, or human scores.
Record findings with `record_agent_review`; these are `actor: "agent-review"`,
not human ratings or AI-test approval. Use only actual inspected evidence.
For actionable failures, use `prepare_image_repairs` to save targeted revised
prompts, preserving the variant's purpose, liked layout, settings and reference
IDs. Then `generate_round` generates only pending repairs, not a new round.
Recheck every criterion on replaced images; unchanged passed images keep their
hash-bound evidence. The skill's agent drives this flow through separate tools;
the extension does not independently launch reviewers or browse the internet.

The default authorized ceiling is five paid attempts **per variant, including
the first generation and transport retries**; never more than 25 image calls
for one five-variant round. Stop earlier after three reviewed repairs without
real improvement. The backend preserves counters across resume and refuses
repairs to passed, blocked, capped, or human-reviewed images. Criteria cannot
be weakened to obtain a pass. Unknown paid outcomes still require explicit
acknowledgment; an attempt budget is not permission to retry an uncertain call.
Missing evidence is `blocked`, not a pass or a reason for repeated generation.

Stop when checks pass, the user cancels, a required check is blocked, or limits
are reached. Preserve partial results and state the remaining defects. Capped,
blocked and cancelled are **not validated**. Agent feedback never approves a
direction, materials, a framework contract or software. Return to the normal
human feedback gate after the optional review finishes.

Display the results in the canvas. Inspect the actual saved images before
describing their contents. Wait for scores/comments and an explicit next-step
decision. **Do not score for the user, infer approval from high scores, or
automatically launch successive rounds while waiting.**

## Feedback and approval

The canvas supports full-resolution inspection, side-by-side selection, scores
1-10, optional likes/dislikes, overall guidance, and saved feedback drafts.
Submitted ratings are immutable and identify their author.

- **Iterate:** keep selected references and synthesize the user's feedback into
  five new hypotheses. Reference conditioning should preserve liked details;
  rejected concepts must not return without an explicit reason.
- **Approve direction:** freeze the selected visual direction, reconcile the
  scene, save the specification, and develop related views in the same style.
- **Approve materials:** freeze the selected reference set and prepare the
  `ui-framework-loop` handoff. Do not implement business logic.

The canvas notifies the attached agent after saving feedback. If notification
delivery is uncertain, the saved feedback remains authoritative; continue from
chat or the "Continue with agent" control. Never ask the user to submit the same
feedback again just to wake the agent.

## From a direction to buildable materials

After direction approval, use `save_specification` before a materials round.
Provide all of:

- `styleGuide`: visual language, palette, lighting/materials, typography,
  density, hierarchy, readability, and explicit do/don't examples.
- `scene`: one canonical coordinate system and layout; persistent IDs for
  entities, landmark geometry, connections, scale, and camera conventions.
- `scenarios`: named screens, viewport sizes, camera poses, selected states,
  empty/loading/error states where relevant, and motion/keyframe sequences.
- `acceptance`: the user's must-haves, allowed deviations from inconsistent
  image geometry, visual rubric, functional tests, and final human review gate.

At handoff, read the `ui-framework-loop` contract guide. Its separate draft adds
genuinely inspected pass/fail calibration examples, numeric checks and the exact
frame/scenario inventory while preserving the approved intent. Use
`propose_framework_contract` to show it in the canvas. A descriptive paragraph
is useful intent, but is not a runnable calibrated check. Wait for the user's
explicit contract-review confirmations; never invent approval timestamps.
Keep canonical scenarios in the workbench's array shape. Derived test supplements
must preserve every approved view rather than rewrite source files.

Materials are also generated in batches of **five**, but each depicts a distinct
view or state of the **same** direction. Include approved image IDs as references
and the relevant canonical scene constraints in every prompt. Keep camera,
lighting, geometry, and entity names consistent. A different angle is not a
license to invent a different city.

Inspect the new materials for contradictions. Record and resolve them in the
canonical scene rather than pretending generative views are calibrated
multi-view reconstruction data. Have the user approve material selections.
Artwork is a reference, not a mesh, working component, or proof of interaction.

## Framework handoff

Leave a clear artifact inventory and invoke `ui-framework-loop` only when the
user requests framework implementation, including via the canvas's explicit
"Start framework loop" control. The contract allows the implementation to
surpass concept art in consistency and quality without changing approved intent.
Do not demand pixel equality to generated images or promise perfect results.

The build loop has a 25-cycle / six-hour limit, stops earlier after three
consecutive no-progress cycles, and requires independent judging, functional
evidence, and final human approval. Limits pause the work; they never make it pass.

## AI-driven skill tests

Only with user authorization, create a separate project with `aiTestMode: true`.
Use an original city-builder-inspired brief, not copied game art or branding.
Inspect the rendered images, then call `submit_ai_test_feedback`. All such
ratings and approvals must remain `actor: "ai-test"` and visibly labeled.
Do not automate the human feedback HTTP route to impersonate a user.

Exercise at least an initial five-image round, feedback-driven refinement,
direction approval, reference-conditioned materials, and a framework handoff.
Test real Entra/Foundry separately from mocks. A mocked image request is not
proof that the configured deployment works. Never report an AI pilot as final
human acceptance; preserve remaining gaps for the user's own trial.
