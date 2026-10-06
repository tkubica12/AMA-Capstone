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
pan and scroll to zoom. The entity register provides keyboard-equivalent selection.
Workspaces without geographic content hide the atlas. Story provides five shared
CEO/CFO/CTO chapters, context inspection and restoration of the previous work state.
Arrow keys navigate Story; Space pauses and Escape exits. Reduced motion disables
camera travel and illustrative route movement.
Shipment cards, selected ship/port inspectors and the installation close-up render
real geometry with a slow camera orbit. **Pause camera** controls these illustrative
previews independently of transport rehearsal; reduced motion freezes them too.
They never imply a known ship likeness, live AIS position or surveyed installation.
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
Visible inset scenes are rendered into separate full-resolution scissored tiles
before their pixels are copied to the UI. Combined atlases that exceed the device's
renderbuffer/texture/viewport limits split into batches; an oversized individual
preview fails explicitly rather than silently downsampling. Preview context loss
stops animation, disables its motion controls and retains the text context with a
visible error; reloading is required to restore these models.
Paused partial repaints retain the tile positions of all visible previews, while
rendering and copying only dirty entries. The shadow filter samples framebuffer
coordinates, so repacking only dirty entries would change frozen pixels without a
camera or model change. Browser guards compare all/inspector-only repaints at DPR1
and DPR2 with normal and forced split batches, and compare reported frame counts
with actual render calls. This guarantees the tested fixed-layout behavior, not
pixel identity across different visible layouts, devices or shadow implementations.
These disposal/reproducibility repairs are not a visual-quality or frame-rate gain.
Inset cameras follow a bounded slow arc rather than an unlimited spin. Framing fits
the complete model bounds. `terminal-ground.mjs` gives port/installation previews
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
Flat, unmodified pavement markings share four instance batches per terminal.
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
materials rather than a single pale finish. Hull and waterline normals are smoothed
across nearby faces with a 60-degree crease limit; their positions, UVs and silhouette
remain unchanged. A disposable enlarged geometry avoids the utility's coarse weld
grid at this model scale; only its resulting normals are retained. The separate
foredeck is not smoothed. Browser checks cover both detail tiers and loading states,
finite unit normals, unchanged positions/UVs and non-collapsing weld buckets.
Supplemental native-image review found a small hull-shading gain, not convincing
painted steel or reference-quality geometry; moving-performance parity remains open.
Navigation panes sit inside actual extruded frame and gasket apertures rather than
standing off the bridge walls. Three shared instance batches hold seven front panes
in the coarse tier and fifteen front/side panes in close-up. These remain opaque
illustrative glazing, not transparent cabin interiors. Existing materials, cabin,
roof, hull and loading geometry are unchanged. Browser checks cover both detail
tiers and loading states, pane counts, attachment depth, clear frame apertures and
placement within the cabin's flat faces. Independent component and integrated
reviews found only a small local framing gain; oblique outlines can still stipple.
Moving measurements retain adverse installation cadence and host/order variation.
CPU-stage attribution overlaps between variants and does not establish parity or
isolate a causal penalty; the small added draw cost is not described as free.
Close-up vessels include stepped accommodation, hatch coamings, braced cargo
booms and deck fittings. Water uses continuous fragment normals and the standard lighting/shadow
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
to a flat ceiling. Negative heights are not used as bathymetry. Shores taper to water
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
