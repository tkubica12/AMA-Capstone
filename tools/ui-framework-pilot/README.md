# Harborlight UI-framework pilot

Original procedural island-city diorama, not a game clone or a CBAM/shipment backend.
The current profile follows the Harborlight AI-pilot direction: a low rounded U-shaped
slate model around a water channel, three city clusters, 30 simple buildings, sparse
trees, Emberhaven's cylindrical beacon, Bridgeford's single-span arched bridge and
Verdant Quay's single glass dome. Cyan routes, amber moving markers, warm windows and
a restrained keyboard-accessible DOM navigator/inspector/layer controls are original
code/geometry. The SVG logo is original. There are no proprietary game assets and no
reference artwork rendered as a fake interactive scene.

**Acceptance is project- and artifact-specific.** The runner records each actual
functional/visual result and its artifact hash under the project's `evaluations/`;
an independent pass is not inherited by another build or scene. Passing unit tests
alone does not claim a visual pass, production performance or human acceptance.
Canonical entities and spatial relationships take precedence over inconsistent
generated details; still-image pixel matching is not the goal.

## Run and validate

Requirements: Node 24+, installed Microsoft Edge and the approved Microsoft npm feed.
Pinned and resolved: `three@0.185.1`, `@playwright/test@1.63.0`. No browser download.

```powershell
Set-Location tools\ui-framework-pilot
npm ci --registry=https://packagefeedproxy.microsoft.io/npm/ --ignore-scripts
npm test
npm run test:browser
npm run test:adapter
npm run serve
```

`test:browser` builds then runs Playwright. Playwright owns and shuts down its loopback
server, refuses an already-running server, uses installed Edge/SwiftShader, fixed
locale/timezone, seed and times. The frozen baseline uses 1920×1080/DPR 1.
Explicit canonical `viewport` values control CSS dimensions; `captureViewport` controls
actual native rendered pixels through a uniform device scale factor, not image resizing.
The browser test has a bounded five-minute timeout for the additional native-resolution
views; this is not a performance guard or a change to the run's six-hour budget.
Its process is never detached.
Paused and hidden scenes do not maintain an application RAF chain. Camera/selection
changes still render on demand. `framework.dispose()` cancels animation, disconnects
controls/observers/listeners and releases geometry, textures, shadows and the WebGL
context; mutation after disposal is rejected. The verification adapter records all
interaction/motion video first, disposes and closes that context, then takes every
required still capture in non-recording contexts. Disposal/idle counters and context
close durations are retained as raw evidence; no timeout or acceptance guard is widened.
Project-scoped Playwright results/video/failure screenshots now live in each unique
incoming directory, so a subsequent validation cannot erase an earlier failed report.
`serve` stays in the foreground at `http://127.0.0.1:4178`; stop it when finished.
The static server allows GET/HEAD only, prevents traversal/hidden paths and escaping
symlinks, applies a CSP and serves no remote textures or resources.

Outputs (generated; do not commit):

- `output/build/` — actual static deployable artifact, including pinned Three.js modules.
- `output/captures/` — nine overview, angle, beacon/bridge/dome detail/selected,
  3s/6s animation and held-out
  screenshots plus functional measurements and raw observations.
- Explicit canonical views additionally produce `canonical-<scenario-id>.png`.
  They supplement, never replace, the frozen baseline. Harborlight's overview is a
  genuine 3840×2160 PNG/WebGL buffer at a 1920×1080 CSS viewport; the four other
  canonical views remain 1920×1080. Missing camera zoom has the explicit default 1.
  The capture report's `scenarioFrames` binds each exact camera/time/selection and
  both sizes. The runner requires every requested view, verifies PNG dimensions and
  copies all attachments into the blind packet. Unsupported aspect/scale requests
  fail explicitly; canonical files and acceptance thresholds are not rewritten.
- `output/playwright/` — live-interaction WebM, failure screenshots if needed.
- `output/playwright-results.json` — runner result.

Identical camera/time/seed re-capture is compared by SHA-256 within the same browser
environment. Pixel identity across GPU/browser versions is **not** promised.

### Supplementary default-graphics observation

The project-scoped `pilot` adapter additionally runs ordinary installed Edge headless
with **no added launch arguments**, after the deterministic SwiftShader browser closes.
It serves the same hashed artifact on an owned ephemeral loopback port; verifies every
served response against that artifact; and checks the complete artifact hash again
afterward. It does not choose a GPU or bypass driver blocklists. The server/browser
close on success or failure; the supplementary pass has a 120-second safety timeout.

`default-graphics.json` records actual unmasked GL renderer/vendor, browser version,
effective launch arguments, timestamps, viewport/DPR/drawing buffer, raw RAF timestamps,
actual application render-count deltas and application interval/CPU timing samples.
An eight-second no-video window has no screenshots, pixel readbacks or per-frame
state/layout polling. A fresh context separately records real orbit/pan/zoom/preset,
city/landmark raycast picks, pause controls and four seconds of visible marker motion.
Its 1280x720 WebM and two native 1920x1080 PNGs are supplementary, not replacement
baseline frames. The JSON, PNGs and video enter `functional.evidenceFiles`, so the
existing runner copies/hashes them into the same cycle's immutable blind packet.
Observer source hashes are included with the other trusted verifier files.

The raw report separates RAF pacing from application renders and simulation time,
includes mean/p95/max intervals and bounded-history truncation, and compares recorded
versus unrecorded timing without equating encoded video FPS to application FPS.
`HARDWARE_REPORTED`, `SOFTWARE_FALLBACK` and `UNKNOWN` classify observed identity only;
none is a performance PASS. Poor SwiftShader evidence and all frozen guards remain
unchanged. There is no new FPS threshold, visual judgment or human approval.

Stationary marker animation no longer recomputes static world-label projections or
reads label layout each frame; counters in the observations verify that. Camera,
selection, resize and label-visibility changes invalidate placement. Short leaders
join visible neighborhood roofs to collision-avoiding badges; badges are hidden when
no safe short association exists, while the DOM navigator retains all city names.

## Component contract

The pilot instantiates a single framework surface. `src/city.mjs` is the scene adapter;
the DOM shell is `index.html`/`styles.css`. Input data is local `data/scene.json`,
validated before replacing the live scene. No embedded commands/scripts or backend
business decisions are accepted.

`src/contracts.d.ts` provides the browser integration's typed scene, camera, entity,
layer, event and `window.cityFramework` contracts. Runtime guards remain authoritative
for external JSON; TypeScript types alone do not validate untrusted scene data.

```javascript
const framework = window.cityFramework;
framework.loadScene(sceneData);       // validates first; invalid input retains old scene
framework.setCameraPreset('overview'); // overview | angle | detail
framework.setCamera({position:[26,24,30],target:[0,0,0],zoom:1});
framework.setTime(3);                  // deterministic timeline seconds; no business clock
framework.select('harbor-beacon');     // controlled selection; null clears
framework.setLayer('routes', false);   // routes | markers | labels
framework.pause();
framework.play();
framework.getState();                 // scene, camera, selection, frame/render metrics
framework.projectEntity('harbor-beacon'); // visible geometry screen location; no selection
framework.markerPositions();          // world + projected marker positions
```

`projectEntity` finds an unoccluded real mesh point for testing; it does not dispatch
events, modify state or bypass pointer handlers. Tests then move/click the actual
browser pointer. Pointer selection itself casts a Three.js ray against city/landmark
geometry and emits hit triangle/ray evidence. Drag is not treated as selection.

**Canonical scene props** (`schemaVersion:1`):

`data/scene.json` is the executable example. The scene adapter consumes the parent's
canonical `entities` representation directly; there is no need to replace it with a
private renderer schema. The supported midnight profile has `upAxis:"Y"`, seed 1729
(or another explicit seed), low platform bounds `x:[-14,14],z:[-10,10]`, explicit
land/water heights and 3D entity `position:[x,y,z]`. Other platform dimensions require
an explicit geometry adapter, not a silent reinterpretation.

The midnight profile has exactly three cities and one landmark of each supported
signature type. Cities declare `kind:"city"`, `id`, `name`, `buildingBudget` (0–10
distinct slots per city), and `landmarkId`.
Landmarks declare `kind:"landmark"`, `cityId`, and
`geometryType:"lighthouse"|"bridge"|"dome"`. For the existing approved Harborlight
manifest, the three known IDs `harbor-beacon`, `arched-bridge`, `glass-conservatory`
also map explicitly to those types; arbitrary prose `geometry` is never interpreted
as code. Routes use `kind:"road"|"water"` and 3D `points`; camera conventions specify
the overview pose, with optional explicit `cameraPresets`.

The bridge adapter retains the canonical X/Z road path and lifts its approach/deck
to sit on the actual bridge. This is a documented presentation correction, not route
optimization. The parent-reconciled handoff and current fixture defaults end the road at `[8,0.8,1]`
and replace the earlier bank-crossing water path with the closed central-channel loop
`[[-1,.2,7],[-1,.2,3],[0,.2,-4],[1,.2,3],[-1,.2,7]]`. The dome remains at `[9,.6,5]`.
Known-conflict guards sample the road/plinth and water-corridor clearances; closed
water paths use periodic tangents and have a tested wrap boundary. These are not
general collision detection or visual acceptance. Future canonical corrections require
parent approval. No application/backend decisions are invented.

**Legacy/native scene props** remain supported (`schemaVersion:1`):

- `id`, `title`, `seed`.
- `cities:[{id,name,description,position:[x,z],size:[w,d],
  palette:"harbor"|"garden"|"civic"|"works"}]` (1–12).
- `landmarks:[{id,cityId,name,description,position:[x,z],
  type:"lighthouse"|"hall"|"glasshouse"|"observatory"|"tower"|"market"}]` (up to 60).
- `routes:[{id,from,to,color,points:[[x,z],…],duration}]` (up to 30).
  These are presentation paths. A host chooses their input; the framework never
  calculates trade, emissions, compliance, transport or scheduling decisions.
- `cameraPresets:{overview,angle,detail}`, each containing finite `position`, `target`,
  `zoom` (0.65–4).

**Events** bubble from `#world`, using browser `CustomEvent`:

| Name | `detail` contract |
|---|---|
| `scene-ready` | `sceneId`, `schemaVersion`, `entityIds`, `seed` |
| `entity-select` | `entityId` or null, `entityType:city|landmark|null`, `sceneId`, `origin:api|pointer-raycast|control|scene-load` |
| `camera-change` | `camera:{position,target,zoom}` |
| `camera-preset` | `presetId`, `camera` |
| `animation-state` | `running`, `time` |
| `layer-change` | `layerId:routes|markers|labels`, `visible` |
| `pick-result` | `entityId`, `ray:{origin,direction}`, hit `triangle`, actual `pointer` coordinates |

The host can listen for selections and supply new props; it owns application state
outside the framework. Geometry/material construction is deterministic for the seed.
No screenshot images are used as terrain, scene billboards, selection targets or UI.

The bounded visual repair keeps all 30 buildings and named entity positions. Procedural
trees use conservative canopy/building/landmark footprints, a .18-unit minimum
building margin and at most two units of local relocation; an impossible placement
throws rather than hiding a tree. Tests reproduce the original conservatory-adjacent
collision and check the transformed geometry, independently of camera angle.
Recessed warm glazing, reveals and sills are instanced; frames stay below actual roofs.
The dome's interior lamps have visible bases/stems and its overhead light is suspended
from the apex. Water has restrained nonmetallic roughness instead of a view-dependent
high-energy clearcoat. A tighter cached shadow map and reduced shadow intensity improve
contact definition without recalculating static shadows for every animated marker.
Projected bounds keep city labels off geometry/controls, hiding them if no safe space
exists; the DOM navigator retains their names. Bridge selection outlines the deck
instead of circling unrelated water.

## What tests prove (and do not)

Tests exercise DOM presets and actual mouse orbit, right-drag pan, wheel zoom, city
and landmark raycasting, selection event payloads, scene re-import/invalid input, and
a held-out reverse camera → orbit → pan → zoom → pick → preset → pick path.
They also exercise keyboard Enter selection of city/landmark buttons and real
route/marker/label layer visibility. They check the exact 30-building/three-signature-
landmark inventory, rendered triangle count, visible marker movement and **changed pixels in
marker regions** while the animation runs against real elapsed time, then capture
separate deterministic timeline frames. The WebM retains actual input/motion.

This rejects a simple artwork-as-canvas substitute. It is not an adversarial proof
against someone rewriting tests or forging local evidence. Stills alone cannot judge
fluidity, route continuity, frame pacing, interaction comfort or latency. SwiftShader
is deterministic test rendering, **not a production performance benchmark**. A human
must freely navigate and watch live motion before accepting the implementation.
The fixture's fixed controls/overlay are intentionally small; touch/accessibility depth
and production responsiveness need explicit additional guards
in a project that requires them.

Raw observations now also include animation-only RAF intervals, render durations,
draw calls, measured FPS and p95 frame interval. Displacement or fewer draw calls
alone is not a fluidity claim. The pale-water pixel regression and footprint checks
cover the identified defects, not general visual quality or all possible collisions.

## Project-scoped evidence adapter

After visual handoff, use a compatible **actually calibrated/approved** acceptance
contract and scene/scenarios. Templates are at:

- `.agents/skills/ui-framework-loop/references/acceptance.example.json`
- `data/scene.json`, `data/scenarios.json`

```powershell
npm run pilot -- --project my-city
```

The project ID is validated. The adapter writes only that project's
`implementation/artifact`, `implementation/incoming`, `implementation/run.json` and
append-only `evaluations`. It runs only the fixed trusted local Playwright program
(`spawnSync` without a shell), never a project-supplied command. It binds evidence to
the project's revision, frozen acceptance and whole artifact tree.

The parent canonical scenario **array** is preserved. The explicitly reviewed test
supplement adds `{id,kind:"picking",entityIds:[...]}` and
`{id,kind:"held-out",steps:[...]}` objects (see `data/scenarios.json`) alongside every
unchanged original camera-view object. Camera-only arrays fail explicitly rather
than acquiring invented interaction proof. The earlier native object form remains
supported. Frozen acceptance independently carries exact camera/zoom/time/seed/frame
definitions; supplemental canonical captures also preserve explicit source viewports.

The recommended workbench path approves reconciled materials first, then presents
the numerical acceptance, actual calibration anchors and executable scenario
supplement through `propose_framework_contract`. The canvas requires separate
calibration and guard confirmations before the trusted approval helper stamps the
real actor/time. An authorized AI pilot uses `approve_ai_test_contract`; this does
not approve the software. The approved supplement stays under `implementation/`
without rewriting canonical `approved/` or `scene/` files. The underlying
`proposeRunnerContract` / `approveRunnerContract` APIs enforce the same boundary.
An already legitimately approved, runnable canonical contract also remains supported.
Do not bypass material/revision freeze or fabricate approval metadata. See
`.agents/skills/ui-framework-loop/references/harborlight-integration.md`.

The adapter stops after preparing a blind judge packet. The agent uses the
`ui-framework-loop` skill to judge independently, evaluate, repair and repeat. No LLM
or paid model calls, automatic visual PASS, human acceptance or scheduler are included.
An AI-only pilot remains `AWAITING_HUMAN_APPROVAL` even if real machine/judge gates pass.
Unit tests use explicitly synthetic judge data to exercise the harness, not to score
the actual fixture's design. Such reports require explicit isolated test-fixture mode;
normal CLI/backend AI-only pilots reject `simulated:true`.

For a hands-on preview, serve the **project's exact artifact**, not `output/build`.
From the repository root, in an owned terminal:

```powershell
$env:PILOT_BUILD_ROOT = (Resolve-Path .design-workbench\projects\harborlight-ai-pilot\implementation\artifact).Path
$env:PILOT_PORT = '54178'
node tools\ui-framework-pilot\scripts\server.mjs
```

Use the chosen project's ID and a free port; never reuse an unrelated server or
rebuild a passing artifact just to preview it. Open `http://127.0.0.1:54178/` and
reload after a new evaluated build so the browser is not showing cached modules
from an older cycle. Stop this process when finished. A preview is not approval;
the workbench's final checklist binds the current artifact and contract.

`npm run test:adapter -- --source-project harborlight-ai-pilot` checks a read-only copy
of that approved canonical scene/scenario snapshot and records source revision/hashes.
It validates the direct canonical-contract path, preserving the scenario array and
original source files. Acceptance/calibration remain
synthetic adapter inputs, so this does not replace actual calibration or a genuine
independent judge/repair cycle.
