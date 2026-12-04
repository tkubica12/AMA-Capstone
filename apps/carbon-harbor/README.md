# Carbon Harbor framework

Original browser components and Three.js geometry for the twenty approved Carbon
Harbor reference views. This is a **synthetic, view-only implementation under
evaluation**, not an accepted production system, an AIS service or a CBAM calculator.

## Run locally

The trusted build uses the existing dependencies of `tools\ui-framework-tools`.
It does not download models, install packages or execute project-supplied commands.

```powershell
$env:FRAMEWORK_BUILD_ROOT = "<new absolute staging directory>"
node apps\carbon-harbor\scripts\build.mjs
$env:FRAMEWORK_ARTIFACT_ROOT = $env:FRAMEWORK_BUILD_ROOT
node apps\carbon-harbor\scripts\serve.mjs
```

Open the loopback URL printed by the server. Drag the atlas to orbit, right-drag to
pan and scroll to zoom. With the atlas focused, arrow keys orbit, Shift+arrows
pan, and `+`/`-` zoom. The entity register provides keyboard-equivalent selection.
Workspaces without geographic content hide the atlas. **Present** opens the local
integrated presentation: business opening, guided real workspaces, logical
architecture, brief Azure mapping and a closing decision. The working narrative is
in `docs\cbam\presentation-story.md`. PageDown/PageUp navigate; narrative scenes also
support arrow keys. Use **Skip live step** explicitly when a required capability,
record or authority is unavailable. **Show next action** highlights/focuses a real
control but never clicks it. Escape exits and restores the original view, selection
and camera without restoring old authentication or changing persisted data.
In live scenes the guide names one real control (**Click ...**) and outlines it,
scrolled into view, until the step is done; then it outlines **Next scene**.
**Start fresh demo** (on the `cast` slide and in the account panel) starts an empty
data epoch for the importer after confirmation; nothing is deleted. Present mode
offers only prepared demo files (`./demo/`), uploaded and processed through the
normal API. After a failure or timeout, and only then, the guide shows **Complete
with prepared result**, which records the known-good result through the normal
path, marked `prepared-demo-result` in the trace. A skipped earlier step is offered
from the guide instead of a dead end. Details: `docs\cbam\presentation-story.md`.
The commercial workspace is integrated when served by the Python backend.
The view-only framework explicitly reports that backend as unavailable.
The current Azure deployment includes these presentation assets; guided navigation
remains read-only and never starts an investigation or supplies missing evidence.
Every scene retains the actual WebGL map with model-bounds-framed ports/ships or
an Iberian overview. On entry the camera moves from wherever it is, peaks about one
second in, decelerates and stops on the scene's authored resting shot after about
5.5 seconds; long port-to-port hops lift the camera mid-flight. The camera then stays
locked. Consecutive scenes always have different resting shots. Slides are authored
for a 1920x1080 story area and zoomed uniformly (`--slide-scale`), so narrative slides
cover about two thirds and architecture diagrams about 87% of the width at 1080p,
1440p and 4K alike. Ambient life keeps running in Present and Work mode: water and
clouds, working container cranes, swelling berthed vessels, an occasional departure
and return where the coastline allows, and occasional local animals (procedural
skinned 3D, baked at build time into `data\animals.bin`) walking past a port.
**Pause 3D**, global **Reduce motion** and the system preference freeze movement;
hidden tabs suspend rendering; `cityFramework.capture` holds ambient life at rest. Growth scenes add illustrative demand beacons and
supply arcs. It is illustrative geometry, not live tracking. Two data storytelling layers read only
persisted read-backs: CBAM exposure stacks per import at its destination port (one block per EUR 100k;
amber default values, teal verified with a frame at the default-value height, an open frame for a
missing value) from `arrive` to `business-case`, and radar beacons that follow the agent's recorded
tool calls with a small probe, a hidden-instruction-ignored shield and short decline tags. Details:
`docs\cbam\presentation-story.md` (Data storytelling layers). Presenter-only notes
are not rendered. Presentation terrain uses
a small raster depth bias against shoreline flicker, without moving land, water or
vessel geometry. The shadow projection stays fixed for each scene instead of
following the camera; ordinary work rendering is unchanged.
**Cinematic render pipeline** (`render-pipeline.mjs`, `render-quality.mjs`): the main
atlas renders into a 4x MSAA half-float target with a depth texture, then adds
ground-truth ambient occlusion (three's `GTAOPass` at half resolution, quarter above
4.2 MP, with a depth-rebuilt normal buffer and depth-aware upsampling; full weight at
port range, half on the regional atlas, fading out beyond 2.5x the camera-target depth
so far relief gets no specks), a miniature depth of field only for port
close-ups (camera target on a port, never the regional atlas and never behind a
slide; at most 2.5 px of blur at 1080p, it eases in and out with motion and snaps when
held) and a filmic finish (the renderer's ACES tone mapping and sRGB, slight
contrast/saturation, vignette). The occlusion target follows the actual drawing buffer
on resize: at 3840x2160 it is 960x540 while the scene stays native resolution.
`low` keeps occlusion (fewer samples) and the finish;
`high` adds denser occlusion and the depth of field.
**Settings → 3D graphics quality** changes the policy for the running page without
reloading. `?fx=off|low|high` pins the initial level; without it the level is `auto`: it starts at
`high` and steps down one level at a time (high, low, off; never back up) when the
median of 45 GPU frame times
(`EXT_disjoint_timer_query_webgl2`; otherwise intervals of continuously rendered frames)
exceeds the budget. `fx=off` skips post-processing; lighting and material changes
apply to all levels. The procedural sky puts its brightest reflection in the direction
of each scene's sun, including the separate miniature lighting rig.
Captures use no temporal accumulation; GTAO's random denoise texture is replaced
by a seeded one. Render-on-demand,
the 30 fps ambient budget, Pause 3D and Reduce motion are unchanged; `worldMetrics.fx`
reports the level, downgrades, GPU frame times and the current frame's focus, AO radius and AO target size.
SMAA (softened texture detail on top of MSAA), bloom (no pixel above threshold in the
daylight scene) and an ordered dither were evaluated and dropped. The miniature
previews use the shared sky but do not run the atlas post-processing passes.
Ten connected vector diagrams explain the architecture chapter, including benefits
and limitations. Regenerate matching SVG and editable Excalidraw files in
`docs\cbam\diagrams` with `node apps\carbon-harbor\scripts\presentation-diagrams.mjs`.

Focused presentation checks use the existing Node runner:
`node --test apps\carbon-harbor\tests\presentation.test.mjs apps\carbon-harbor\tests\ambient.test.mjs apps\carbon-harbor\tests\animals.test.mjs apps\carbon-harbor\tests\business.test.mjs apps\carbon-harbor\tests\model.test.mjs apps\carbon-harbor\tests\story-data.test.mjs`.
The browser check is
`node apps\carbon-harbor\scripts\presentation-check.mjs "<absolute fixture root>" "<new absolute output directory>" "<absolute isolated presentation-* runtime>"`.
Stage only a copy of the freshly built `apps\cbam-backend\public` folder under
that runtime's `public` directory. The check launches the repository's Python
backend and requires an authenticated, isolated integration Durable task hub.
The check creates its own database, runs the synthetic business journey, then
checks guidance, retained source/trace/receipt, no navigation writes, original
work-context restoration, cinematic camera travel, fixed shadow projection,
pixel-identical paused frames across refreshes, absent presenter notes, diagram
text bounds, all 35 scenes at five viewport sizes (1920x1080, 2560x1440, 3840x2160,
1366x768, 390x844) and a constant slide share across the three large screens. It
then drives two complete guided journeys by clicking only the outlined control:
one normal and one with rehearsal faults (failed corrected-file extraction,
stalled filing receipt, failed radar scan), asserts exactly one outlined, visible,
correctly named control per state, a fallback only after a failure or timeout, the
same outcome in both journeys, and a fresh start to an empty state. Never pass the accepted demo
runtime; this is local evidence, not cloud verification or owner acceptance.

The twenty canonical reference views retain the original five view-only Story
chapters, context inspection and work-state restoration. Arrow keys navigate that
reference Story; Space pauses and Escape exits. Reduced motion disables
camera travel and illustrative route movement.
Shipment cards, selected ship/port inspectors and the installation close-up render
real geometry with a bounded camera orbit and subtle zoom out/in. Redundant
per-preview/register camera pause buttons are removed; the global **Reduce motion**
control and system reduced-motion preference freeze these illustrative previews.
They never imply a known ship likeness, live AIS position or surveyed installation.
The three shipment illustrations now use different lengths, beams, hatch layouts,
crane counts, bow/stern shapes, accommodation proportions, mast arrangements and
funnel structures with one common camera-fit envelope, so smaller ships remain
visibly smaller. Compact register icons use fixed individual camera angles;
inspectors retain the common comparison angle so presentation cannot substitute for
structural differences. Both retain the bounded orbit and complete-model fit.
Simulation selection replaces only the owned vessel body, retaining
its marker, picking identity and supported-route rules. Static berths use explicit
illustrative profiles; Sines remains ambiguous rather than claiming a known occupant.
Five whole-site scale recipes also distinguish port layouts, warehouses and local
terrain. Quays, vessel waterlines, loading outlets, moorings and ground context use
the same transforms. Coarse regional vessels retain inexpensive scaled geometry;
close port detail uses the complete profile. Regional terrain uses filtered retained
elevation, connected relief and a separate calmer sea material. These are
user-directed candidates, not visually or human-approved replacements.
The regional atlas additionally derives a mipmapped normal raster from the retained
elevation samples, with the same vertical mapping as its geometry. It restores
measured slope detail between mesh vertices rather than adding procedural mountains.
The layer fades at its geographic coverage boundary and sea-level coast, owns one
RGBA texture per terrain material, and releases that texture with the material.
It changes lighting detail, not coastlines, physical elevation or surveyed accuracy;
native comparison and moving-workload evidence still govern its use.
The Evidence Story chapter uses one full-background harbor scene on desktop, using
the same genuine linked model rather than a supplied image or a duplicate atlas.
A lower bounded camera frames the terminal beside the evidence; the hidden atlas
stops rendering. Story Pause/Resume also governs
that camera; other chapters do not retain this illustration. Narrow layouts keep the
linked text context without crowding the claim with a second large surface.
Crossing the desktop breakpoint restores the appropriate scene automatically.
The retained source and its inspection action remain above the non-interactive
background. Ordinary previews reset the cached camera's asymmetric Story framing.
An unavailable WebGL context produces an explicit atlas error, not a simulated
successful renderer; the independent map-free workspaces remain usable.
Transport filters never change the selection or compliance state. Ports with more
than one linked shipment require an explicit context choice. Installation inspectors
retain their own identity; missing documents are not substituted from another shipment.

## Components and boundaries

`model.mjs` validates scene data and the typed view-only intention contract.
`world.mjs` owns geometry, camera, picking, render metrics and resource disposal.
Atlas disposal explicitly releases instance attributes and the directional shadow
target before renderer disposal. Browser checks observe the actual GPU buffers and
texture while the context remains alive, including repeated disposal.
`miniatures.mjs` reuses its model builders in one shared offscreen WebGL renderer,
copying freshly rendered frames to ordinary clipped/scrolled UI canvases (not image
assets). It renders at up to 30 Hz/DPR2, uses 15 Hz for the slowly moving insets while
the primary atlas animates, suspends hidden/offscreen views, supports
deterministic capture time and disposes its models, shadows and environment.
Visible preview camera poses, projection offsets and clock values are exposed in
capture metadata so a Story view is not described only by its hidden atlas camera.
`water-reflection.mjs` adds a clipped reflected-camera pass for inset tiles whose
short edge is at least 192 device pixels. It reflects the actual current scene,
not a reference image. A 768-pixel reflection target is distorted by the existing
water normals; small thumbnails skip that extra pass without reducing model or
canvas resolution. Reflections share the preview clock, pause and lifecycle, and
restore renderer state before the next tile. They improve local water contact but
cost an additional scene render; this is not a claim of reference-quality water.
The current `water-surface.mjs` candidate combines filtered swell and capillary
normals through the same caller-owned clock. Its reflection shader samples once
instead of blending five displaced samples, without adding another pass or changing
the target size. This targets sharper reflected forms, not measured speed or
approved water quality; compiled shaders, native motion and visual review remain
separate requirements.
Visible inset scenes are rendered into separate full-resolution scissored tiles
before their pixels are copied to the UI. Combined atlases that exceed the device's
renderbuffer/texture/viewport limits split into batches; an oversized individual
preview fails explicitly rather than silently downsampling. Preview context loss
stops animation and retains the text context with a
visible error; reloading is required to restore these models.
Paused partial repaints retain the tile positions of all visible previews, while
rendering and copying only dirty entries. The shadow filter samples framebuffer
coordinates, so repacking only dirty entries would change frozen pixels without a
camera or model change. Browser guards compare all/inspector-only repaints at DPR1
and DPR2 with normal and forced split batches, and compare reported frame counts
with actual render calls. This guarantees the tested fixed-layout behavior, not
pixel identity across different visible layouts, devices or shadow implementations.
These disposal/reproducibility repairs are not a visual-quality or frame-rate gain.
Inset cameras follow a bounded arc rather than an unlimited spin. The user-directed
October 7 feedback doubles the orbit phase rate from 0.18 to 0.36 radians per
preview-clock second, without expanding its angle range. A smooth synchronized zoom
cycle pulls back by at most 2.5% from the complete-model fit and returns; it never
pushes closer than that fit. Time zero retains the previous pose. Deterministic
capture pause, reduced motion and hidden/offscreen suspension govern both effects
through the same clock. Selecting a normal view restores preview motion unless
reduced motion is enabled; Story and simulation retain their distinct transport controls.
The reported camera metadata includes the safe fit and zoom multiplier.
`preview-envelope.mjs` retains the measured pre-expansion port framing envelope.
Nested instance matrices and slightly smaller replacement landmarks no longer
change the production camera fit. Actual geometry must remain inside that authored
envelope, with a one-millionth-unit allowance only for construction precision;
camera metadata and image comparisons are still exact. An out-of-envelope model
fails explicitly rather than silently clipping or changing the framing contract.
`industrial-fixtures.mjs` starts the reusable asset hierarchy with road-arm and
paired apron lights: grounded footplates, tapered columns, supported brackets,
shaped housings and downward lenses. Each assembly owns its resources and shares
primitive geometry through local instance batches; the Three.js module is passed
explicitly so this factory has no circular dependency on the world builder.
Quay, landside and district builders consume the same family. Its coarse and
detailed geometry tiers are tested, but the regional atlas still uses its existing
coarse port model without these lamps at regional scale.
The versioned unit-height declaration is consumed by the shared asset-contract
validator and checked against actual road/apron geometry. Its 32-pixel LOD split is
a proposed authoring policy, not an active or approved selection threshold.
An unpublished atlas candidate uses `screen-detail.mjs` to select terminal detail at
256 drawing-buffer pixels and return to coarse below 192, using stable model bounds
and the actual camera, viewport and DPR. It lazily caches at most one alternate per
port; overview ports stay coarse. At close range the projection clips the box
against the camera's near/far planes before measuring its visible extent: a corner
behind the camera no longer makes a screen-filling terminal switch back to coarse.
The detailed tier uses the complete illustrative
vessel profile. Each tier transforms its own deck frame into the loading outlet
and berth hardware, preserving contact when detail changes during a zoom.
Preview defaults remain detailed. Picking and selection address the active tier,
while disposal releases both cached tiers. Deterministic capture resets hysteresis
for its requested pose without discarding cached resources; ordinary interaction
keeps the hysteresis band. This policy is experimental, not an approved threshold,
site-composition improvement or whole-scene acceptance.
`scripts\atlas-footprint.mjs` records projected port/fixture sizes using actual
application cameras and native drawing-buffer dimensions; these geometric bounds
do not claim to count visible pixels through panels or terrain. `atlas-detail-check.mjs`
compares paired native frames and checks real tier allocation, picking, geographic
anchors, vessel/transfer geometry, cache reuse and exactly-once disposal.
The first atlas-detail candidate passed these guards and received a favorable
native-scale local review; it remains supplemental and unpublished.

Four independent authoring scopes feed the next site-hierarchy candidate:
`port-buildings.mjs` replaces repeated Tangier/Barcelona warehouses with distinct
connected stepped sheds and a sawtooth hall, using the shared facade family;
`atlas-terrain-material.mjs` separates anchored region, soil, rock and filtered
finish without changing elevation or coastline. Its bump calculation differentiates
unmasked height fields, then applies exposure and pixel filtering to avoid deriving
normals from mask boundaries. These colors suggest climate/material context, not
surveyed land cover. The latest material candidate adds antialiased, slope-following
rock/soil contacts and broader face structure rather than extra noise octaves;
geographic vertices and elevation data remain unchanged. Native and moving evidence
is still required for this material revision.
`cargo-containers.mjs` supplies stacked corner-supported frames,
closed corrugated sheets and paired doors; `storage-tanks.mjs` supplies seated caps,
base chimes, ladders and pipe connections for the background coastal tanks. Their
owning assemblies instance repeated parts locally and expose attachment metadata.
That earlier candidate left foreground bulk silos and vessel/transfer geometry unchanged.
Independent construction does not mean
concurrent GPU capture or acceptance: source deliveries still need actual native
renders, contact guards and a fresh review.
The expanded authoring contract uses five useful levels: surface finish/shared
geometry, attached fittings, connected equipment/buildings, distinct port districts,
and the anchored regional scene. Separate family owners can build in parallel;
one coordinator integrates their fixed bounds and sockets and serializes GPU checks.
Current additional work covers cranes, silos, quay hardware, pipes, service skids,
landmarks, warehouse shells, coastal revetments and terminal inland materials.
These are implementation workstreams, not ten accepted improvements; each still
needs consumer integration and intended-use-scale evidence.
The expanded families now feed the actual port/district builders. Cranes, silos,
quay hardware and landmarks replace their old primitive loops; warehouses, service
skids, supported pipes and a connected faceted revetment compose the coastal district.
The inland material is separate from regional atlas terrain. The expanded frozen
candidate passed its 56-frame local comparison and preview/motion/lifecycle checks,
including all actual instance-matrix and instance-color buffers. A fresh review
found useful native gains but identified warehouse/soil material and Barcelona
recognition regressions. The next frozen repair restores warehouse cladding and
the existing weathered finish through an owned-material callback, supported low
Barcelona crenellations, and restrained terminal grain. It has its own 20-view
smoke, preview/motion/lifecycle evidence and 56-frame frozen/native inventory.
A new independent review confirms useful warehouse and machinery gains but still
flags regional rock streaking and distant Tangier contrast. These mixed unpublished
results do not establish canonical, full-scene, performance or human acceptance;
the two reviews disagree about the unchanged regional material's net benefit.
The next connected-infrastructure candidate adds flush running strips under the
unchanged crane wheels and optional `pipeGallery` tank connections derived from the
same storage-tank fixtures and an explicit gallery-local foundation footprint.
`conveyor-gallery.mjs` replaces the three bulk-terminal conveyor runs with joined
belt/trough assemblies inside their original envelopes; the receiving hatch,
support tower, pivot, cable and named discharge remain unchanged. These are
independently owned factories composed by the site builders, not flow or lifting
simulation. Native comparison determines their usefulness, not triangle counts.
The current gallery candidate adds continuously supported shoulder covers around
an open central feed slot and separates steel from rubber. The three-run set adds
72 triangles in either tier without changing its three draws, bounds or sockets;
the revised finish has not yet passed native visual review.
The connected bundle's independent comparison found native gains in the tank
connections and conveyor/loading construction without a demonstrated material
regression; the running-strip gain was mainly visible in magnification. Its smoke
and preview checks passed and the full frozen/native inventory was retained, but
the paired Story capture failed exact repeatability. That original failure remains
blocking: a favorable local review does not promote this unpublished bundle.

The separately authorized site-composition candidate adds `port-profiles.mjs`, a
validated immutable registry for all five ports. Original illustrative identities
are expressed through geometry as well as color: stepped Sines, denser paired Odesa,
lower open Ain Sokhna, Barcelona's ordered transit yard and Tangier's asymmetric
low stacks. `bulk-terminal-site.mjs` owns height-aware silos, galleries and attached
office fittings; `container-terminal-site.mjs` composes the existing building,
silo, crane and container families. Building palette overrides retain the original
default factory output. `world.mjs` still owns the fixed quays, vessel placement,
loader/hatch/discharge interfaces and geographic anchors; profile data cannot move
them or enlarge the retained camera envelopes.

After the first native review, the user authorized bounded layout controls rather
than height/color-only recipes. Schema version 2 adds actual silo center groups
and attached office shifts for bulk sites, and freight-column centers and crane
spacing for container yards. The strict plain-data validator checks counts,
footprint spacing, bounds and deep immutability before geometry allocation.
Version 1 remains an explicit compatibility path; malformed version 2 data never
silently falls back to the old layout. These controls do not move geography, quay
outlines, vessel placement or the fixed bulk collector/loading endpoints. The
repair comparison uses the immediate rejected composition artifact as control,
with unchanged native cameras, evidence coverage and acceptance requirements;
implementation progress alone is not native visual qualification.
The current recipes use a descending staggered Sines line, a compact Odesa
two-row group, an open three-silo Ain Sokhna bank, and two cargo yards with
different bank spacing and crane rhythm. Grouped bulk feeders route around
front hoppers into the unchanged collector; galleries and ladders follow real
support/contact paths. Actual fixed-light solid checks caught and corrected
an Odesa collision that the old rear-Z-only check could not detect. Both
geometry tiers keep the original bounds, draw/triangle limits and explicit
version 1 behavior. Restored freight stacks cost more than the rejected
nine-container recipes; the unchanged site triangle limit still applies.

`warehouse-courts.mjs`, `tank-terminal-court.mjs` and `secondary-quay.mjs` compose
connected local courts and service infrastructure without replacing their existing
foundations or tank/manifold interfaces. `terminal-service-network.mjs` owns the
existing long road and graded central access, preserving their named surfaces and
the original apron facets. `terminal-landscape-bands.mjs` adds subordinate local
context, not new geographic relief. Its height callback comes from
`terminal-ground-sampler.mjs`, which samples the actual rendered indexed triangles
rather than approximating them with the analytic noise function. Explicit road,
apron and district-lot exclusions keep these bands outside working surfaces.
The new integration checks traverse nested court assemblies, retain their original
contact checks and verify landscape boundary contact, clearance and terrain-fit
limits. The removed road-dash batch is replaced by the network's own geometry;
remaining surface/GPU-buffer inventory checks reflect that replacement, not a
waived disposal requirement. Source/factory checks are not native visual approval:
this new composition bundle remains unpublished and under evaluation.
The latest repair replaces continuous pale hill ribbons with twelve separated,
irregular grounded outcrops, adds seated loading surrounds/thresholds within
the warehouse courts, and connects low tank-court drain corners and service
mouths. Existing facade counts, lot/roof limits and tank/pipe exclusions remain
unchanged. The second native comparison preferred Sines and Odesa's new layouts
and the quieter hillside, but found Tangier's cargo congested and Ain Sokhna's
industrial mass too sparse. This mixed result remains unqualified and does not
reclassify the rejected first comparison.
`terminal-landform.mjs` now owns the illustrative local backdrop: connected ridges,
foothills and erosion cuts on the same 21,600-triangle grid. Shoreline coordinates,
seaward heights and district grading remain unchanged; this does not alter the
regional geographic dataset. Its actual indexed mesh still supplies the outcrop
sampler. Both climates and geometry tiers retain all twelve outcrops within the
existing grounding and geometry limits. The paired local material retains four
filtered noise evaluations. These new surfaces require separate native, moving
and independent visual evidence before any claim of improvement.
The frozen surface bundle now has passing compiled-reflection, motion, contact and
resource checks, twenty-view smoke coverage, 56 snapshots and a complete matched
112-frame comparison. The first reflection probe observed an intermediate shader
copy rather than the renderer's final shader; its failure is retained alongside
the corrected observer's passing report for the unchanged artifact. Fresh visual
review preferred the control: sharper candidate reflections and calmer regional
plains did not offset conspicuous water striping and a flatter Story backdrop.
This is the third consecutive nonqualifying comparison, so this batch is paused
without resetting its counters. Earlier port-composition regressions also remain
unresolved. All original artifacts and judgments are retained; neither this
candidate nor the pause represents a new accepted or published version.

A separately authorized, bounded surface-clarity pilot now tests water, terrain
and the two unresolved port layouts independently against the retained third
composition control. Only independently demonstrated gains may enter its final
bundle. It does not reset the earlier pause or the canonical elapsed cap.
That pilot has now stopped after three nonqualifying comparisons. Its isolated
water has clearer close reflections but a fresh review still found distracting
background glare. Terrain and port repairs lack complete paired evidence after
browser cleanup and screenshot failures; their CPU checks are not visual approval.
All partial captures and the original rejection are retained. Separately authorized
physical construction work continues without importing these unqualified surfaces.
The first physical construction candidate trades four subpixel crane marks for
connected header shoes, replaces isolated vessel posts with bridge-wing supports,
seats lifeboat cradles on the existing deck, and closes warehouse gables against
the existing roof. It preserves the detailed resource budgets and coarse tiers.
The silo module is unchanged. These are small construction repairs, not a claim
of improved whole-scene detail; fresh native and moving evidence remains required.

The October 7 interim source checkpoint is a development snapshot, not an accepted
release. Its current-source preview includes unqualified surface and port experiments;
the isolated physical candidate described above does not. Both headless and normal
headed diagnostic attempts stalled in the unchanged control before native captures,
so no visual gain is claimed for the latest construction repairs. Historical
preview artifacts and rejected judgments remain unchanged.

`facade-fixtures.mjs` and `roof-fixtures.mjs` add independent owner-scoped families
for framed windows, personnel/sectional doors, ventilation housings and capped
exhausts. The coordinator integrates their wall/roof sockets into detailed port,
landside and district assemblies; the coarse atlas remains unchanged. A shared
facade batch replaces repeated plain rectangles rather than overlaying duplicate
doors. Flat roof pads are used only on the flat office/warehouse roofs, not pitched
roofs. A fresh paired review found useful native-scale improvement without a material
visual regression; they remain unpublished local candidates because integrated
Story repeatability is unresolved.
This is an asset candidate, not evidence of whole-scene reference quality or approval.
The trusted `scripts\asset-diagnostic.mjs` adapter compares complete control/candidate
builds using fixed component cameras and native application views, records exact
artifact identities and repeat failures, and refuses to overwrite output.
Set absolute `FRAMEWORK_DIAGNOSTIC_CONTROL`, `FRAMEWORK_ARTIFACT_ROOT` and
`FRAMEWORK_OUTPUT` paths plus `FRAMEWORK_DIAGNOSTIC_PROFILE=industrial-lighting`.
The `industrial-kit` profile adds office/warehouse assembly views. It prospectively
retains two fixed raster pre-roll captures per application view before comparing
the exact repeated pair; there is no adaptive matching, mask or pixel tolerance.
Earlier headline-edge repeat failures remain retained, not reclassified as passing.
The second integrated kit capture still failed both Story repeats, so the fixed
pre-roll is not a demonstrated cure. `diagnostic-packet.py` derives its camera and
repeat qualifications from the actual paired records, including failed diagnostics;
it does not carry forward assumptions from an earlier attempt.
The `port-compositions` profile (`port-compositions-v2` capture plan) compares all
five complete ports and native inspectors, retaining four native context scenarios
and their fixed pre-roll/exact-repeat pairs: 112 originals across both variants.
It requires `FRAMEWORK_DIAGNOSTIC_CONTRACT` to identify the prospectively frozen
artifact, adapter, camera and intent-anchor contract. Run the packet adapter with
`--profile port-compositions` and both declared `--reference` paths to derive
26 neutrally labelled images: ten complete-port views, ten unscaled inspector crops,
four full native Story/overview frames and two intent anchors. Context images keep
all original pixels, adding labels only outside their content. The local usefulness
guard requires native composition/recognition gains in at least two ports without
a material regression in any reviewed port or visible context; color-only changes
and unreadable or omitted families do not qualify. Neither this packet nor a passing
repeat check establishes whole-scene, motion or human approval.
The separately declared `--focus surface-hierarchy` packet is for water and terrain
work: it keeps eight full native Story, overview, reverse-installation and western
context images plus two original-size intent anchors. Its selection and local
improvement criterion must be present in the capture contract before rendering.
All 112 diagnostic originals remain required; this focus cannot approve omitted
port components or unreadable fittings. Both application and reference images
retain their original pixels and receive labels only in external padding. Surface
usefulness requires gains in at least two reviewed contexts without material
regression in terrain, water, object legibility or geographic/UI coherence, and
cannot replace a previous port-composition verdict or any technical/human gate.
The `--focus clarity` selection additionally requires an exact `clarityReview`
from the adapter's frozen `CLARITY_REVIEWS`. Water retains the same four native
contexts; terrain adds two paired neutral-material geometry diagnostics, each
with fixed cameras, retained pre-rolls and exact repeats. Neutral views are
diagnostics, not native-use proof, and require fresh captures for both variants.
The objects selection includes Tangier and Ain Sokhna components and unscaled
native inspectors. The integrated selection combines all four native contexts
with those two inspectors. Every selection preserves the full 112-frame primary
comparison and original-size anchors; omitted and unreadable families stay
unapproved. A focused preference never replaces moving checks or human approval.
The separate `construction` selection adds both complete-port pairs to those
four contexts and two native inspectors: 18 images including anchors. Its asset
criterion requires a visible connected-construction gain in at least one reviewed
crane, vessel-support or warehouse family without another reviewed regression.
Each family receives a separate finding; this does not weaken a surface or
integrated criterion. Primary capture and cleanup errors are both retained when
teardown also fails. A frozen `browserMode` may select the installed Edge's normal
headed path for a paired diagnostic; headless remains the default. Both variants
must use the same mode, which is disclosed in the review packet. No cross-mode
pixel equality or performance equivalence is implied. Explicit component context
loss did not resolve the headless hangs and was not retained as a workaround.
A cold native-control probe subsequently completed capture and cleanup. The new
adapter therefore closes and verifies the component browser before starting a
fresh application browser, instead of reusing a GPU process across phases.
New contracts explicitly freeze `browserLifecycle: "fresh-browser-per-phase"`;
reports retain component cleanup and both browser versions, and packets reject
missing cleanup, version changes or a different lifecycle. Both variants still
use identical modes, cameras, timing, pixels and guards. This is a bounded
capture-infrastructure repair, not proof of a visual improvement or a reset of
the earlier failed attempts.
The first composition comparison passed its technical checks but failed this
visual guard: the independent review preferred the retained control's native cargo
legibility and landscape coherence. Shorter bulk silhouettes and clearer component
supports were mixed gains, not five distinct sites. The new candidate remains
unqualified; fixed recipe footprints are an explicit limitation, not a reason to
weaken the recognition requirement.
For a prospectively scoped regional/landmark repair, `--focus regional-identity`
selects eight images from a complete `hierarchy-assemblies` diagnostic when supplied
the two intent anchors: paired Tangier components, world compositions and native
regional crops. It explicitly does not judge omitted families. Compare with the
immediate preceding artifact and verify the allowed changed files, rather than
repeatedly crediting old gains against an increasingly outdated baseline.
Each completed frame writes a new durable checkpoint; operations have explicit
timeouts and the diagnostic has an eight-minute wall-clock deadline. Cleanup has
its own bounded allowance so expiration does not skip closing the owned browser.
The adapter closes its explicit context before the browser and journals the primary
operation error before cleanup, preventing cleanup trouble from erasing the cause.
Component and application captures use separate owned contexts. A bounded recovery
can set `FRAMEWORK_DIAGNOSTIC_CONTROL_REPORT` to reuse a complete unchanged control:
the adapter checks its artifact inventory, fixed profile/cameras, raster policy,
image/pixel hashes, repeats and browser version. It retains the original report and
labels inherited images in the fresh critic packet; they are never called new captures.
The magnified component images do not replace intended-use-scale or integrated
checks. Useful asset-level improvements can accumulate before a scene milestone;
they cannot waive the frozen acceptance or hands-on boundary.
`terminal-ground.mjs` gives port/installation previews
a continuous concrete apron at quay level, a graded road connection, retaining
waterfront edges and supported landside buildings. Asphalt, concrete and subdued
inland terrain have distinct materials; this representative setting does not alter
atlas geography or imply surveyed site detail. Bulk terminals use a distinct silo, hopper,
catwalk and conveyor assembly rather than overlapping container gantries. The loading
spout follows an actual cargo hatch through the vessel's berth rotation, draft and
model scale; both atlas and close-up detail tiers retain this relationship. Browser
checks instantiate all five ports in both tiers and coordinate systems, inspecting
the actual discharge geometry against the transformed deck. Landside warehouses
avoid the existing Sines/Barcelona rear structures.
The working quay joins the main apron at the same height. `berth-detail.mjs`
seats scaled mooring fittings on that actual surface, attaches seaward rubber fenders,
and resolves close-up mooring lines through the vessel's real berth transform.
The loading drop is slimmer and shorter, without changing the existing hull or
its conservative clearance. Bulk-port models show a real aperture through the deck,
coamings, folded covers and a recessed cargo surface beneath that shared receiving
point. Separate vessel previews and non-bulk ports keep closed hatches. This is an
illustrative loading configuration, not evidence of an observed loading operation.
Browser rays verify that the spout points through the deck aperture to recessed cargo
rather than a closed cover. The shallow hold and cover mechanism remain simplified;
these contact cues are not a mooring, loading or port-engineering simulation.
These details are reusable geometry, not evidence of a supplier's actual process.
`coastal-district.mjs` extends only the illustrative dry Ain Sokhna inset with a
shaped shore, neighboring warehouses/storage and connecting access roads. Graded
land supports the foundations and roads; the original foreground berth and apron
remain unchanged. Its wider static shadow volume preserves the original
world-space texel density using a 4096-square map, with a correspondingly adjusted
depth bias. This increases shadow memory, not a claim of cheap or photorealistic
coastal detail. Regional geography and separate vessel previews are unchanged.
Remaining flat, unmodified pavement markings share three instance batches per
terminal; road-network markings are now batched by their own factory.
Named geometry, graded surfaces and local-space weathered materials are excluded;
the plane batching guard compares actual attribute/index values before sharing
geometry. Preview disposal explicitly releases instance buffers before shared
geometry/material resources. Supplemental comparison found a small site-context
gain, not improved foreground vessel craft; tight Story layouts have additional
background crowding and the wider environment remains simplified.
The regional atlas uses a coarse model-detail tier; close-up previews retain railings,
loading trusses and material grain. This avoids rendering subpixel detail at every
regional port. Surface normals use analytic noise derivatives rather than three
full finite-difference noise evaluations per pixel.
The architecture follows Three.js's
[multiple-scenes guidance](https://github.com/mrdoob/three.js/blob/r185/manual/en/multiple-scenes.html).
Continuous multiscale surface noise replaces regular sine-product surface patterns.
Story transitions keep the headline visible rather than fading the entire claim out.
`motion.mjs` supplies deterministic relief and shortest-azimuth orbital camera travel.
`mesh-topology.mjs` refines shared terrain edges and identifies continuous coast walls;
constrained interior-edge legalization improves skinny-triangle quality without
moving boundary coordinates or relaxing edge-length and height-error limits.
Port-label placement reuses the shared collision-aware badge planner, with leader
lines to ground-level geographic anchors, projected port/vessel geometry as collision
obstacles and explicit off-camera route endpoints. A null selection
has an empty inspector: no default shipment or source actions are borrowed.
The studio reflection environment is generated locally and disposed with the renderer;
material variation, subdued water ripples and beveled port edges remain illustrative,
not surveyed relief, water depth or operational port detail.
Expanded route controls remain a compact row rather than stretching between competing
top/bottom constraints. Unchanged component markup and canvas dimensions are retained
across layer changes instead of recreating controls or resizing the GPU drawing buffer.
The explicit deterministic capture API resets panel scroll positions; ordinary
interaction retains unchanged controls, focus and scroll.
The dashed illustrative route stays just above water rather than floating over canal
banks in close cameras. A replay-start cue explains the unchanged 22-second loop;
it is not a return voyage. Story Evidence adds one linked, qualified installation
illustration, not operational map chrome. Terrain pigment and surface
grain, pavement markings, warehouse ribs and vessel railings are original illustrative
craft; no surveyed elevations, bathymetry or port operations are inferred.
`vessel-contract.mjs` fixes bow direction, draft, waterline and conservative geometry bounds. `views.mjs`
renders shared business components; `app.mjs` coordinates selection and work/Story
state. Consumers can observe `carbon-harbor:intent` events. No event executes a
purchase, grants sign-off, sends a supplier request or creates a filing receipt.

Natural Earth coastline data is public domain, pinned and hashed by
`scripts\prepare-geography.mjs`. Terrain relief, miniature sites, canal detail and
moving ships are illustrative, not surveyed geometry or live position evidence.
Representative berth orientation and scale are deterministically fitted against the
pinned coastline without moving geographic anchors. Fitting tries the declared
relative scale first, then smaller fallbacks only when land and berth clearance
require them. Clearance includes the actual
beveled hull and quays, not an oppositely oriented hull proxy. Land-side buildings
remain attached to land, and local illustrative relief is flattened under foundations.
Ships sit at their draft rather than at route-line height; repeated industrial parts
are instanced. Shared vessel proportions preserve draft with explicit vertical
compensation; clearance checks use the transformed real hull and retain conservative
bounds, including the thin waterline paint band. Deck, cabin and hull use distinct
materials rather than a single pale finish. The coarse atlas hull keeps its original
positions/UVs and 60-degree crease-limited smoothed normals. A disposable enlarged
geometry avoids the utility's coarse weld grid at this model scale.
Detailed vessels use `hero-vessel.mjs`: a longitudinally lofted hull with a closed
keel and separate antifouling, boot-topping and topside paint bands, a rub strake,
deck plating, ribbed hatch covers, stepped accommodation and tapered deck cranes.
The forecastle has supported guard rails. `vesselWorkingFrame(detail)` raises the
detailed dry deck, receiving hold and mooring fittings together by 0.13 local units;
the discharge outlet follows the same receiving target. Coarse coordinates, draft,
outer transforms, underwater hull and waterline stay unchanged. Detailed
accommodation is compressed vertically to 0.72 of its former height above the deck,
with bridge, roof and named glazing transformed coherently. Repeated
fittings are instanced, with geometry owned per vessel rather than shared across
independently disposed models. Missing required baseline assemblies fail explicitly.
Browser checks retain the original coarse normal regression and separately verify
detailed finite unit outward normals, triangle winding, exact band junctions,
downward keel closure and waterline straddling. The separate foredeck is not smoothed.
Independent component and integrated reviews prefer the construction and paint
separation, but the whole-screen gain is small and reference intent remains unmet.
The proportion refinement also earns a small Story-scale gain across responsive
sizes; installation remains largely tied and compressed windows lose some separation.
Surface detail, water contact and cargo appearance remain illustrative.
Frozen main/port/Story cameras are unchanged, but standalone ship thumbnails derive
their fit from geometry bounds, so their recorded poses change slightly.
Navigation panes sit inside actual extruded frame and gasket apertures rather than
standing off the bridge walls. Three shared instance batches hold seven front panes
in the coarse tier and fifteen front/side panes in close-up. These remain opaque
illustrative glazing, not transparent cabin interiors. The detailed vessel retains
the original bridge geometry and frame/gasket/pane attachments under the shared
vertical transform. Browser checks cover both detail
tiers and loading states, pane counts, attachment depth, clear frame apertures and
placement within the cabin's flat faces. Independent component and integrated
reviews found only a small local framing gain; oblique outlines can still stipple.
Moving measurements retain adverse installation cadence and host/order variation.
CPU-stage attribution overlaps between variants and does not establish parity or
isolate a causal penalty; the small added draw cost is not described as free.
Separate native-DPR2 observations show fewer submitted draws but more triangles.
Route-preview cadence has adverse samples; neither speedup nor performance parity
is established. The original failed three-variant profile remains retained alongside
the completed fresh-process comparison.
The subsequent proportion-only comparison leaves draw totals unchanged and adds a
small number of triangles. Its short-window cadence and tails are mixed; no sustained
parity or speedup is claimed.
Water uses continuous fragment normals and the standard lighting/shadow
pipeline. Picking rejects terrain-occluded or submerged entity triangles.
Geometric checks do not replace visual review.
Selected trade routes use the pinned Three.js wide-line implementation at 3.5 CSS
pixels (1.5 for unselected routes), rather than platform-limited one-pixel WebGL
lines. The same canonical path, water-level offset and terrain depth test remain;
increased line visibility is not a live-position or surveyed-route claim. Three
static chevrons on the explicitly selected shipment's route show origin-to-destination
direction, not vessel positions or movement. They share the route's depth testing.
Outside Trade, routes remain hidden except during explicit route rehearsal: only the
selected supported shipment's illustrative path remains visible, including when
paused. Exiting rehearsal restores the chosen layer without changing it; unsupported
shipments and Story never borrow this route. This does not imply an observed track.
Illustrative relief uses a retained coarse 0.15-degree Mapzen/NOAA ETOPO1 base grid
and finer 0.05-degree Mediterranean detail over longitude -12 to 46 and latitude
25 to 53. The 99 base tile headers identify ETOPO1; the 308 zoom-7 detail tile headers
identify a mixture of SRTM, GMTED2010 and ETOPO1, not one guaranteed source per pixel.
Neither grid is a site survey. The detail is Gaussian-smoothed at sigma 0.0625 degrees
and blends into the base over one degree at its edges. A smooth hyperbolic-tangent
height response preserves differences between high peaks instead of clipping them
to a flat ceiling. Negative heights are not used as geometric bathymetry (the separate
terrain-detail texture only tints regional water by depth). Shores taper to water
and port foundations remain flattened.
The existing two-unit height ceiling, edge-error limits and mesh budget
remain unchanged; dimensional appearance must still be judged in actual captures.
`elevation.mjs` validates coverage and samples the same immutable offline grids in Node
and the browser; invalid data or out-of-coverage coordinates fail explicitly.
The generated grids live beside the source module so both runtimes resolve identical
bytes without a build-time import rewrite. `data\elevation-regional-source.json`,
linked from the atlas, records attribution, source URLs, hashes, modifications and
the base grid's `data\elevation-source.json` identity. The data and modifications are
not endorsed by NOAA, USGS or Mapzen and must not be used for
navigation, surveyed-site, engineering or compliance analysis.
To reproduce the grid in a clean source tree, run `scripts\prepare-elevation.mjs`
with the absolute retained directory containing the original `elevation-grid.json`,
`provenance.json` and `tiles` directory. It checks the pinned source hash and all 99
tile hashes, uses no network and refuses to overwrite existing outputs.
`scripts\prepare-regional-elevation.mjs` imports the separately retained reviewed
detail grid only after validating its pinned hash and all 308 original tile hashes;
it also works offline and refuses to overwrite outputs. Original tiles and derivation
adapters are retained with the supplemental development evidence.
Restrained pigment contrast separates surface coloration from the actual relief.
The atlas terrain shader uses actual mesh slope and elevation to distinguish exposed
rock faces from soil and vegetation-toned ground. Coherent surface pigment and
derivative-filtered tangent normal detail alter shading, not geographic geometry,
coastlines, foundations or elevation data. The same treatment appears behind Story
chapters that retain the atlas; the evidence-harbor illustration stays unchanged.
An independent overview/route comparison found a moderate application-scale material
separation gain, not reference-quality completion. Fine vertical face striations,
bright crest rims and broad smooth lowlands remain limitations. Native-DPR2 moving
observations retain order effects and outliers; no speedup, sustained parity or
artifact-free temporal rendering is claimed.

**Illustrative terrain detail (user-directed, 2026-10-08).** Terrain is now treated
like the port models: measured data anchors coasts, ridges and seafloor depth, and
illustrative craft may add detail the data cannot resolve. The earlier
measured-only restriction was not part of the approved style guide, and it kept the
terrain repairs too small to register in reviews. `scripts\bake-terrain-detail.py`
(Python, numpy/scipy/Pillow, offline) verifies every retained zoom-5 base and zoom-7
regional Terrarium tile hash, merges them at about 2.4 km per pixel over the full
land mesh extent, adds relief-scaled ridged noise to land normals only, and writes
`src\terrain-detail.png` plus `src\terrain-detail.json` (hashes, bounds, encoding,
seed, attribution). R/G hold a world-space normal and B holds signed elevation,
including ETOPO1 bathymetry. The browser verifies the PNG hash and shares one texture
between the land and regional water materials. Land derives illustrative climate
colour, rock, snow line, valley shading, dunes and derivative-filtered close-range
ridges from it. Regional water uses the bathymetry only for a depth tint. If the
texture is unavailable, the previous surfaces remain. None of this is surveyed,
navigational or engineering data. It is a terrain-only development candidate compared
against the prior control at the five camera presets. It does not amend the frozen
acceptance contract or constitute visual or human approval.
Follow-up (same day): `atmosphere.mjs` adds an illustrative edge-cloud overlay. It is
one transparent plane, does not write depth, ignores picking, casts no shadows and is
limited to the frame edges, beyond the near camera. The scene fog is a neutral
navy-grey aerial haze. The land shader adds stronger ridge slopes on high ground,
dunes whose direction varies by region, ochre/rust/hamada desert and mixed
farmland/forest palettes, close-range gravel and outcrops, snow caps on more southern
ranges and deeper valley shading. Regional water uses a teal-navy depth ramp, wider
noise-broken shelf blends, a soft coastal rim and slightly glossier, more visible
large waves. A fresh blind critic scored the earlier version of this follow-up 67/100
against the reference, versus 29/100 for the pre-terrain control. Its findings
(saturated sea, banded shelves, soft ranges, narrow palette, cloud coverage, cyan
haze) informed these changes. The final variant has not been re-scored.
Moving-orbit render rates on the observed Intel Iris Xe path (four alternating rounds,
app-reported counts) were 20.1 vs 19.7 fps at DPR1 and 14.7 vs 17.2 fps at DPR2 for
candidate vs control. That is about 15% slower at DPR2. Not a sustained-performance
claim.
```powershell
python apps\carbon-harbor\scripts\bake-terrain-detail.py <absolute base tile dir> <absolute regional tile dir> [--replace]
```
The atlas water combines fine ripples with a low-amplitude larger scale so distant
water does not disappear into a uniform fill. Lower atlas specularity keeps glare
from obscuring route endpoints; miniature water retains its local scale and finish.
The trusted build precomputes this modified indexed terrain into validated `terrain.bin`;
the browser does not repeat expensive coastline refinement on startup. Its bytes
participate in the same complete deployment identity as source and fixture data.
Distance-to-coast tapering brings illustrative relief continuously to the waterline
without altering the pinned polygon coordinates. Port labels follow scaled model
anchors instead of floating at an unrelated fixed world height.
The pinned 1:50m land remains the coastline authority. Additional pinned public-domain
Natural Earth 1:10m Suez centerlines and Great Bitter Lake outline supply the
previously unresolved inland passage. `waterway-geometry.mjs` removes lake/channel
coverage from the actual indexed terrain, including its picking surface, and tapers
the new shoreline to water. Intersections propagate across shared edges before
fragment triangulation, preserving edge chains instead of relying on XYZ welding.
Broad smooth grade transitions around the schematic channel and installation aprons
avoid near-vertical relief immediately beside the working waterfront; coastline
subtraction, geographic anchors and terrain refinement limits stay unchanged.
This replaces an intersecting blue tube, not the canonical
port or route anchors. Canal display width is explicitly schematic and exaggerated,
not surveyed width or bathymetry; source hashes and derivation are retained in
`data\waterways-source.json`. The trusted build uses retained data, not network calls.
To reproduce the waterway derivation, retain the two exact pinned GeoJSON sources
under their `natural-earth-10m-rivers-probe.geojson` and
`natural-earth-10m-lakes-probe.geojson` names, set `FRAMEWORK_GEOGRAPHY_CACHE` to
that absolute directory, then run `scripts\prepare-waterways.mjs`. The source
hashes identify the original bytes; the derivation does not fetch current/latest data.
Port shadows use a camera-sized orthographic volume while the world-space light
direction remains constant. Endpoint labels have explicit off-screen guidance.
Pointer/wheel interruption records actual in-flight pose and cancellation timing;
the evidence adapter exercises real pointer interruption and stable resulting state.
Route rehearsal follows the selected supported shipment; an unsupported route stops
simulation with an explicit explanation instead of borrowing a different ship's track.
Supplied unknown positions, missing verification and absent sign-off remain explicit.
The EUR 40m / 34m comparison is a separate conditional annual-portfolio hypothesis,
not measured savings or an aggregate of the sample shipments.

## Verification and immutable history

New supplemental recovery packages are preserved in full locally but ignored by
Git. Existing tracked history and the canonical evidence remain unchanged.
`implementation\evidence-index\` under the Carbon Harbor design-workbench project
retains archive inventories, SHA-256 identities and selected original reports,
including failures. `implementation\milestones\` retains 3-5 representative
full-screen renders per promoted milestone with their original capture metadata.
Keep native image bytes, not recompressed substitutes; add videos only for selected
milestones. Current implementation source remains versioned in this application.

These curated records are explicitly partial evidence, not complete deployable
archives or substitutes for full capture and review. A fresh clone cannot open
new local-only recovery builds or resolve every file in their inventories without
the original archive. Do not force-add full recovery directories or delete originals
to save Git space. Local retention is not an off-machine backup; any external
archive destination or remote history cleanup requires a separate decision.

The original acceptance run is **CAPPED**, not passed. Subsequent user-directed
recovery staging is supplemental development, not a resumed cycle or fresh approval.
Always set a new explicit build root to preserve its frozen deployment. The default
build destination is reserved for an active approved run; do not overwrite it after
the cap. New preview features do not amend the original acceptance contract.
Known recovery limitations remain: terrain depth, regional route prominence and
industrial/vessel craft are below the target references. Simultaneous moving atlas
and inset rendering is also slower than the old artifact on the observed Intel Iris
Xe path, especially at DPR2. Successful functional checks do not close these gaps.

```powershell
node --test apps\carbon-harbor\tests\*.test.mjs
$env:FRAMEWORK_OUTPUT = "<new absolute screenshot directory>"
node apps\carbon-harbor\scripts\smoke.mjs
$env:FRAMEWORK_OUTPUT = "<another new absolute evidence directory>"
node apps\carbon-harbor\scripts\preview-check.mjs
$env:FRAMEWORK_OUTPUT = "<another new absolute capture directory>"
node apps\carbon-harbor\scripts\snapshot-capture.mjs
```

The supplemental preview checks compare real canvas pixels at fixed and advancing
times, exercise pause/reduced motion/identity/hidden views/disposal, native-resolution
resizing, deliberately bounded batches and explicit context-loss handling, capture component
and operational screens, and record a separate motion video. Short DPR1/DPR2 moving
preview observations retain browser RAF intervals and actual preview/atlas render
counts, both for the installation and for a route with the atlas and insets moving
together. These short observations are not a sustained benchmark or proof of visual
acceptance.

Camera-interruption smoke checks resolve canvas bounds and position the pointer
before starting the timed transition. Real pointer input, the in-flight check and
the original 900ms cancellation limit remain unchanged; a late test gesture must
not be mistaken for input-response latency.

The browser checks also ray-test the coastal foundations, buildings and road
connections, check all five terminals' surface batches, and reject a modified
plane that cannot safely share geometry. A real five-port preview renderer captures
uploaded instance-buffer handles and verifies they are deleted by disposal while
the graphics context is still alive. This checks explicit resource cleanup; it
does not infer permanent leakage from unobserved garbage collection.

The supplemental snapshot adapter preserves all 27 frozen frames plus the native
spatial inventory (56 captures for the current contract). It records the actual
camera, viewport, DPR, simulation and miniature time, renderer, PNG hashes and every
deployment file hash, then verifies the complete artifact remained unchanged.
`FRAMEWORK_ARTIFACT_ROOT` must identify the exact staged deployment and the output
directory must not already exist. A `CAPTURED` result is evidence retention, not a
functional guard pass or a canonical evaluation.

The complete acceptance adapter requires an already-open cycle in the approved
`ui-framework-loop` run:

```powershell
node apps\carbon-harbor\scripts\evidence.mjs
```

`scripts\preview-history.mjs` publishes a loopback, read-only comparison gallery with
links to every preserved deployment and its recorded video. It never edits snapshots
or confers approval. Gallery and video pages use a same-origin SVG icon so browser
icon requests do not enter the snapshot-path validator; their content policy stays
unchanged. Explicit `recovery\YYYYMMDD-name` packages appear separately as
user-directed, non-canonical, unaccepted snapshots, with a file-manifest identity and
their own evidence/video. A staging build can use a new absolute `FRAMEWORK_BUILD_ROOT`;
the smoke adapter accepts the matching `FRAMEWORK_ARTIFACT_ROOT`. This allows checking
source repairs without changing the artifact bound to a currently open cycle.

Every attempt creates a new `implementation\incoming\cycle-N-TIMESTAMP` directory
inside the design project, retains the complete served `artifact-snapshot` and its
identity, and saves deterministic PNGs, native DPR2 views, observations and a separate
motion/Story video. The trusted runner retains bound reports and attachments under
`evaluations\NNNN`. Failures are evidence, not successful fallbacks. No prior images
or reports are overwritten. An independent blind judge and eventual genuine
hands-on approval are required; a smoke pass alone does not establish visual quality.
