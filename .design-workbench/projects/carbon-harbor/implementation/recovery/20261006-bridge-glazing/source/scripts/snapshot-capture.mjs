import { createRequire } from 'node:module';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { startServer } from '../../../tools/ui-framework-tools/scripts/server.mjs';
import { scenarioCapturePlan } from '../../../.agents/skills/ui-framework-loop/scripts/capture-plan.mjs';
import { decodePng } from './png.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const implementation = path.join(root, '.design-workbench', 'projects', 'carbon-harbor', 'implementation');
const artifact = process.env.FRAMEWORK_ARTIFACT_ROOT, output = process.env.FRAMEWORK_OUTPUT;
if (!artifact || !output || !path.isAbsolute(artifact) || !path.isAbsolute(output)) throw new Error('Explicit absolute artifact and new output roots are required');
await mkdir(output, { recursive: false });
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
async function identity() {
  const entries = await readdir(artifact, { recursive: true, withFileTypes: true });
  return Promise.all(entries.filter(entry => entry.isFile()).map(entry => path.relative(artifact, path.join(entry.parentPath, entry.name))).sort()
    .map(async file => ({ path: file, sha256: hash(await readFile(path.join(artifact, file))) })));
}
const files = await identity();
const contractBytes = await readFile(path.join(implementation, 'frozen-acceptance.json'));
const contract = JSON.parse(contractBytes), frozen = JSON.parse(await readFile(path.join(implementation, 'frozen-scenarios.json')));
const scenarios = Array.isArray(frozen) ? frozen : frozen.scenarios;
const viewport = { width: contract.captures.width, height: contract.captures.height };
const require = createRequire(path.join(root, 'tools', 'ui-framework-tools', 'package.json'));
const { chromium } = require('@playwright/test');
const report = { status: 'RUNNING', scope: 'Supplemental immutable snapshot captures; not a canonical evaluation or human approval',
  startedAt: new Date().toISOString(), artifact, artifactFiles: files, contractHash: hash(contractBytes),
  seed: contract.captures.seed, browser: 'Installed Edge', headless: true, launchFlags: [], frames: [], errors: [] };
await writeFile(path.join(output, 'artifact-files.json'), JSON.stringify(files, null, 2) + '\n', { flag: 'wx' });
let server, browser;
try {
  server = await startServer({ root: artifact, port: 0 });
  browser = await chromium.launch({ channel: 'msedge', headless: true });
  report.browserVersion = browser.version();
  for (const [dpr, frames] of [
    [1, contract.captures.frames.map(frame => ({ ...frame, viewport, captureViewport: viewport }))],
    [2, [
      ...scenarioCapturePlan(scenarios, viewport).map(frame => ({ ...frame, scenarioId: frame.id, id: `native-spatial-${frame.id}` })),
      ...contract.nativeCaptureInventory.map(frame => ({ ...frame, id: `native-${frame.scenarioId}` })),
    ]],
  ]) {
    const context = await browser.newContext({ viewport, deviceScaleFactor: dpr });
    try {
      const page = await context.newPage();
      page.on('pageerror', error => report.errors.push(error.message));
      page.on('console', message => { if (message.type() === 'error') report.errors.push(message.text()); });
      page.on('response', response => { if (response.status() >= 400) report.errors.push(`HTTP ${response.status()} ${response.url()}`); });
      await page.goto(`http://127.0.0.1:${server.address().port}`);
      await page.waitForFunction(() => window.cityFramework?.ready, null, { timeout: 60000 });
      for (const frame of frames) {
        assert.match(frame.id, /^[a-z0-9-]+$/);
        await page.setViewportSize(frame.viewport);
        await page.evaluate(frame => window.cityFramework.capture(frame), frame);
        await page.waitForTimeout(150);
        const state = await page.evaluate(() => window.cityFramework.getState());
        assert.equal(state.selectedId, frame.selectedId ?? null);
        assert.deepEqual(state.miniatures.errors, []);
        if (frame.camera) assert.deepEqual(state.camera, frame.camera);
        const bytes = await page.screenshot({ path: path.join(output, `${frame.id}.png`) }), png = decodePng(bytes);
        assert.equal(png.width, frame.captureViewport.width); assert.equal(png.height, frame.captureViewport.height);
        report.frames.push({ ...frame, file: `${frame.id}.png`, sha256: hash(bytes), capturedAt: new Date().toISOString(),
          actualCamera: state.camera, actualScenario: state.viewId, selectedId: state.selectedId,
          renderer: state.renderer, devicePixelRatio: dpr, rendererPixelRatio: state.rendererPixelRatio,
          actualPixels: [png.width, png.height], simulationTime: state.time, miniatureTime: state.miniatures.time,
          miniatureCameras: state.miniatures.cameras });
      }
      await page.evaluate(() => window.cityFramework.dispose());
    } finally { await context.close(); }
  }
  assert.deepEqual(report.errors, []);
  assert.deepEqual(await identity(), files, 'Deployment changed during capture');
  report.status = 'CAPTURED';
} catch (error) {
  report.status = 'FAIL'; report.failure = error.stack; throw error;
} finally {
  report.completedAt = new Date().toISOString();
  await writeFile(path.join(output, 'captures.json'), JSON.stringify(report, null, 2) + '\n', { flag: 'wx' });
  await browser?.close();
  if (server) await new Promise(resolve => server.close(resolve));
  console.log(JSON.stringify({ status: report.status, frames: report.frames.length, output, errors: report.errors }));
}
