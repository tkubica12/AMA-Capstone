# Carbon Harbor Frontend (`apps/carbon-harbor`)

Browser UI and procedural Three.js Mediterranean atlas for Carbon Harbor. Served as static files by the Python FastAPI backend (`apps/cbam-backend/public/`).

## Key Modules

| File | Responsibility |
|---|---|
| `src/app.mjs` | Main UI controller, keyboard shortcuts, Work/Present switching, full-screen video and lightbox handlers |
| `src/business.mjs` | API client, Entra ID PKCE login, optional read-only evaluator passcode login, workspace rendering |
| `src/growth.mjs`, `src/commercial.mjs` | Opportunity Radar and Commercial Advisor workspaces + 3D Iberian map overlay |
| `src/presentation.mjs` | 47-scene executive presentation arc, KPI charts, business close, and 3D resting camera shots |
| `src/presentation-walkthrough.mjs` | Deterministic stage-by-stage walkthrough projection (zero live-click or timeout risk) |
| `src/presentation-workers.mjs` | Embedded Teams Digital Worker intro slides and full-screen MP4 video playback |
| `src/presentation-architecture.mjs`, `presentation-technical.mjs` | Visual SVG architecture diagrams, live Azure proof captures, and ADR trade-offs table |
| `src/world.mjs`, `src/terrain-data.mjs`, `src/story-data.mjs` | Procedural Three.js coastline/ports/vessels, 3D CBAM exposure towers, and radar beacons |

## Harbor close-ups

In **Present**, “From cost to growth” (Sines) and “Why this wins” (Barcelona) open at the berth, pull back for 3.8 seconds, then hold the camera and harbor still. **Reduce motion** goes directly to the readable shot. **Pause 3D** holds the current frame and reveals the text. These illustrative shots use a local animation clock, not shipment positions or business events.

The atlas and inset models share the detailed quays. The main atlas adds planar reflections only near detailed ports with effects enabled; the regional view and direct renderer skip the mirror pass.

## Build and Test

```powershell
# Build UI + fixtures + Teams clips + Azure proof captures into apps/cbam-backend/public
node tools\cbam-tests\build.mjs

# Run presentation, handout, and business unit tests
node --test apps\carbon-harbor\tests\presentation.test.mjs apps\carbon-harbor\tests\handout.test.mjs apps\carbon-harbor\tests\business.test.mjs
```
