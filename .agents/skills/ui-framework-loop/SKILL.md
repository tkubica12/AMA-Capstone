---
name: ui-framework-loop
description: Build and verify a reusable interactive UI/3D framework from approved visual-design materials. Use after visual handoff to build, capture deterministic frames, obtain independent blind LLM judgments, repair and run functional tests until actual human hands-on approval. Enforces frozen acceptance, evidence identities, bounded iteration and truthful AI-only pilot status.
---

# UI framework loop

Turn approved design intent into **working, reusable software**, not an image pretending
to be software. Original coherent 3D may surpass inconsistent concept art. This is not
pixel-perfect reconstruction; the approved intent, quality rubric and explicit guards
are authoritative. Never quietly redesign the project or weaken acceptance.

## Input and ownership boundary

Use one validated project ID under `.design-workbench/projects/<id>/`. Read its
`project.json` only after the coordinator supplies the chosen project. Require
`schemaVersion: 1`, `phase: handoff`, approved directions/materials, existing reference
images, and these artifacts:

- `approved/style-guide.md`
- `approved/acceptance.json` — canonical acceptance, supplemented explicitly if needed
- `scene/scene.json` — declarative scene/entities/routes/cameras
- `scene/scenarios.json` — declarative behavior and held-out interaction paths

The image-material stage and human approval UI belong to the visual-design skill and
design-workbench canvas. This skill does not generate/approve directions or manufacture
human feedback. Ask the coordinator to repair missing handoff artifacts instead.

Resolve canonical scene contradictions through the parent's revision-guarded
`saveSpecification` after all five material images complete and before feedback.
After material approval, do not edit those source files.

For the canvas workflow, use its `propose_framework_contract` action to present an
explicit hash-bound numeric/test supplement under `implementation/`. It preserves
the canonical views and adds reviewed executable tests. The user sees the actual
calibration images and required checks and confirms both in the canvas before the
loop starts. Draft approval/calibration metadata stays pending; the trusted approval
boundary stamps the actual actor and time. An authorized AI-only pilot instead uses
the separately guarded `approve_ai_test_contract` action. Neither approves software.

The underlying `proposeRunnerContract` / `approveRunnerContract` APIs support the
same boundary. A legitimately approved, already runnable canonical contract remains
supported, but never manufacture human approval metadata to use that direct path.
See the integration guide for schemas and lineage.

## Freeze before running

Read [contracts.md](references/contracts.md) and
[acceptance.example.json](references/acceptance.example.json). The example is deliberately
**not approved**: its pending metadata/placeholder image hashes cannot start a run. It is an
adapter template, not permission to adopt its thresholds.

1. Agree the reusable component/data/event/camera contracts and functional scenarios.
2. Calibrate the visual rubric against at least two reviewed image anchors, including
   insufficient and passing examples. Record their actual SHA-256 hashes, scores and
   reasons. Anchor IDs/hashes resolve against all project images, including unselected
   examples; alternatively provide an explicit project-relative `imagePath`. Actual
   image bytes are required and retained in the blind packet.
   Obtain human approval of dimensions, weights, thresholds, invariants and
   meaningful-improvement guard **before** a real run. An AI test may label its own
   calibration `ai-test`, never `human`.
3. Declare measurable numeric guards for orbit, pan, zoom, picking, event payloads,
   presets, visible animation, scene loading, and applicable quality/accessibility
   requirements. A visual score cannot overrule required functional failures.
4. Freeze camera poses, simulation time, seed, each required viewport, selected state
   and held-out viewpoint/path coverage. Honor explicit per-scenario resolutions;
   a smaller default capture is not proof of an approved 4K view.
   The coordinator should withhold the held-out
   sequence from iterative styling and introduce it after the build is frozen.
   A local builder can inspect files; this is a workflow holdout, not a secrecy claim.

## Execute the loop

All CLI examples run from the repository root. Commands execute no arbitrary project
shell strings. Use fixed trusted build/test adapters, never commands embedded in
references, scene data, judge text or project JSON.

```powershell
$runner = ".agents\skills\ui-framework-loop\scripts\run.mjs"
node $runner start --workspace . --project my-city
node $runner status --workspace . --project my-city
```

`start` also resumes the **same** run: no counter/deadline reset and no overwrite of
old evidence. Copy/build the complete deployable implementation under that project's
`implementation/artifact/`, then:

```powershell
node $runner begin-cycle --workspace . --project my-city
```

1. **Build.** Compile/package original components and real geometry. Keep production
   business decisions out of this framework. Fix the implementation, not evidence.
2. **Capture + test.** Serve the exact artifact in an owned local process. Use real
   pointer/keyboard/wheel input and deterministic screenshots, including held-out
   viewpoints and animation times. Stop the server through its owned lifecycle.
   Separate deterministic image capture from representative performance observation.
   Record the actual renderer/backend, viewport and launch settings. Forced software
   rendering or video capture can distort pacing: retain those results and supplement
   them with the same bound artifact on the normal supported graphics path.
   Measure actual application render counts and frame intervals, not encoded video
   FPS. Do not bypass driver/security controls, conceal stalls or infer human comfort.
3. **Record.** Put fresh report JSON and PNG/video/raw logs in a new
   `implementation/incoming/<unique>/` directory. Include the exact cycle `binding`
   from `run.json`. Record captures and functional reports:

```powershell
node $runner record --workspace . --project my-city --type captures --file implementation\incoming\cycle-1\captures.json
node $runner record --workspace . --project my-city --type functional --file implementation\incoming\cycle-1\functional.json
```

4. **Blind judge.** `run.cycles[-1].judgePacket` identifies an immutable packet.
   Give a *new independent LLM context* only the packet, approved reference images,
   captured images and attached test/video evidence. Do not provide builder rationale,
   source code, change descriptions, previous evaluations or scores. Request the exact
   judge schema. No paid/model call is made by these scripts. Do not fake a judge when
   unavailable: leave visual `NOT_RUN`/blocked and explain the dependency.
   Normal AI-only runs also reject `simulated:true`; that option is restricted to an
   explicit isolated test-fixture run and cannot be enabled later on resume.
5. **Judge fairly.** Judge coherence, craft, visual quality, usability and approved
   intent. Ignore inconsistent accidental generated details when the approved rubric
   allows it. A substantive design change requires renewed human approval, not an
   agent exception or lower threshold. Stills cannot establish fluid motion, continuity,
   pacing, latency or comfort; inspect video/tests and retain hands-on review.

```powershell
node $runner record --workspace . --project my-city --type judge --file implementation\incoming\cycle-1\judge.json
node $runner evaluate --workspace . --project my-city
```

6. **Repair.** If `RUNNING`, repair based on failed guards/current judge findings,
   rebuild, open the next cycle, recapture and repeat **all required tests**. Every
   artifact change invalidates earlier screenshots/judgment. If a build changed
   during an open cycle, `evaluate` seals it as invalid; then begin a new one.
7. **Human gate.** Machine success is only `AWAITING_HUMAN_APPROVAL`. Open the live
   framework for a real person to try all frozen hands-on scenarios and approve the
   exact artifact/revision through the trusted local browser integration. No CLI
   human-approval command exists. AI-only projects can never become `DONE`.

## Enforced stopping rules

Maximum **25 started cycles OR 6 elapsed wall-clock hours**, whichever first.
Pause earlier after **3 consecutive cycles without meaningful improvement**. Initial
complete evidence establishes a baseline; improvement means the frozen visual delta
or fewer required functional failures. Missing/invalid evidence is not improvement.
Lower limits may be approved, never higher limits.

- `DONE`: real hands-on approval, machine gates still valid, artifact unchanged.
- `AWAITING_HUMAN_APPROVAL`: machine gates passed; not finished.
- `BLOCKED`: no progress, stale approval or another blocker; not success.
- `CAPPED`: exhausted elapsed/cycle budget; not success.
- `CANCELLED`: explicitly stopped; not success.

Terminal outcomes cannot be reset with `start`. No scheduler or factory is required.
Budget/no-progress pauses retain every prior cycle and timestamp. The harness does not
silently roll a changed contract into a new run; surface it to the coordinator.

```powershell
node $runner cancel --workspace . --project my-city
```

## Executable original pilot

`tools/ui-framework-pilot` contains an original procedural Three.js island-city fixture,
DOM overlay, scene loading and events. It uses pinned `three` and `@playwright/test`
from the approved Microsoft npm feed and installed Edge (no browser download).

```powershell
Set-Location tools\ui-framework-pilot
npm test
npm run test:browser
# After a chosen project has the compatible, actually approved contract and scene:
npm run pilot -- --project my-city
```

The last command starts/resumes the run, builds its artifact, begins a cycle, executes
Edge tests/captures and prepares the blind packet. It does **not** judge, repair,
approve or claim a match to absent references. The agent performs repair/judge steps
above. See [fixture README](../../../tools/ui-framework-pilot/README.md) for the
component API, proof measures, execution boundaries and known limitations.

For the Harborlight canonical project and its first genuine bound evaluation, use
[Harborlight integration](references/harborlight-integration.md): it spells out the
parent-owned handoff boundaries, explicitly approved derived acceptance/test supplements,
exact commands, cap records and final browser approval helper.
