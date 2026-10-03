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
