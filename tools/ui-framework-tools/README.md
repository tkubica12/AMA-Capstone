# Shared UI-framework tools

This package contains reusable verification utilities, not a sample application or
an approved scene. New applications start from their own human-reviewed design
project; no earlier test project's images, approvals, geometry or scores apply.

The pinned dependencies and lockfile are preserved: `three@0.185.1` and
`@playwright/test@1.63.0`, resolved through the approved Microsoft feed. The
design-workbench image-preview and browser-check scripts use this package's
Playwright dependency with installed Microsoft Edge; no browser download is needed.

```powershell
npm --prefix tools\ui-framework-tools test
node .github\extensions\design-workbench\ui-smoke.mjs
```

Retained utilities:

- `src/asset-contract.mjs`: pure declarative asset/assembly/site DAG validation;
  separate from geometry/render observations and visual/human acceptance.
- `src/routes.mjs`: data-defined curves, including closed splines and linear roads.
- `src/labels.mjs`: bounded, collision-avoiding screen badges.
- `src/scenarios.mjs`: explicit picking/held-out scenario normalization.
- `scripts/graphics-metrics.mjs`: actual rendering/RAF timing summaries and honest
  renderer classification; these do not imply a performance or comfort pass.
- `scripts/artifact-identity.mjs`: rejects observations of a changed bound artifact.
- `scripts/browser-lifecycle.mjs`: disposal checks for adapters exposing
  `window.cityFramework.pause()`, `dispose()` and `getState()` with lifecycle/render
  counters. A new application must deliberately integrate or adapt that interface.
- `scripts/server.mjs`: loopback-only static serving of an explicit artifact directory.

To preview a built artifact, set `FRAMEWORK_ARTIFACT_ROOT` to its absolute directory
and optionally `FRAMEWORK_PORT`, then run:

```powershell
npm --prefix tools\ui-framework-tools run serve
```

No scene or default build is supplied. The foreground server serves GET/HEAD only,
rejects traversal/hidden paths and escaping symlinks, and applies a CSP. Stop the
owned process when the preview is no longer needed.

The independent evidence runner remains in
`.agents\skills\ui-framework-loop\scripts`. Build/capture adapters must be implemented
for the chosen project's approved contracts; these utilities do not start a run,
produce a visual judgment or approve software.

## Asset contract

`validateAssetContract(input)` throws a path-bearing error on invalid declarations;
otherwise it returns dependency-first node IDs without mutating input. It has no
dependencies, I/O, rendering or approval side effects. All fields below are required;
unknown fields are rejected. Input is JSON data with `schemaVersion: 1` and a nonempty
`nodes` array:

- Each node has a unique `id`, positive safe-integer `version`, `kind` (`asset`,
  `assembly`, `site`), and distinct `dependencies` IDs referring to this contract's
  nodes/versions. Forward references and shared dependencies work; cycles do not.
- IDs, attachment names and per-node LOD IDs match `[a-z][a-z0-9-]*`.
- `bounds.min/max` are finite local `[x,y,z]`, strictly min < max on every axis.
  `attachments` may be empty; each unique `name` has a finite `position` inside
  these inclusive bounds. The adapter defines consistent units/axes and placement;
  dependency edges alone do not specify transforms or attachment connections.
- `lods` is nonempty, ordered from smallest projected size. Bands are contiguous,
  half-open `[minPixels,maxPixels)`, start at zero and have finite endpoints.
  Footprint means the maximum width/height of the projected local bounding box in
  native framebuffer pixels (including DPR). The last upper bound is exclusive:
  adapters must flag uncovered sizes, not silently invent a fallback.
- Each LOD's `caps.triangles` and `caps.drawCalls` is a nonnegative safe integer
  (zero permits a culled representation). Caps describe the complete node instance,
  including its instantiated dependencies, in one declared render view/pass.
  Renderer adapters must separately observe transformed bounds, attachment fit,
  actual geometry/draw counts, instancing, multi-view/pass totals and disposal.
  The validator does not infer these from a DAG or certify declared caps are met.

Minimal **non-approved** example, illustrative numbers only:

```javascript
import { validateAssetContract } from './src/asset-contract.mjs';
const dependencyOrder = validateAssetContract({
  schemaVersion: 1,
  nodes: [{
    id: 'lamp', version: 1, kind: 'asset', dependencies: [],
    bounds: { min: [-0.5, 0, -0.5], max: [0.5, 4, 0.5] },
    attachments: [{ name: 'base', position: [0, 0, 0] }],
    lods: [{
      id: 'standard', minPixels: 0, maxPixels: 8192,
      caps: { triangles: 160, drawCalls: 2 },
    }],
  }],
}); // ['lamp']; no visual or human acceptance implied
```

Targeted check from repository root:

```powershell
node --test tools\ui-framework-tools\tests\asset-contract.test.mjs
```
