import { createRequire } from 'node:module';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
const root = 'D:\\AMA-Capstone', scratch = path.dirname(fileURLToPath(import.meta.url));
const output = path.join(scratch, 'six-hour-depth-order-poc-03');
await mkdir(output, { recursive: false });
const require = createRequire(path.join(root, 'tools', 'ui-framework-tools', 'package.json'));
const { chromium } = require('@playwright/test');
const { startServer } = await import(pathToFileURL(path.join(root, 'tools', 'ui-framework-tools', 'scripts', 'server.mjs')));
const { decodePng, changedPixels } = await import(pathToFileURL(path.join(root, 'apps', 'carbon-harbor', 'scripts', 'png.mjs')));
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const artifact = path.join(scratch, 'six-hour-13-regional-relief'), original = await readFile(path.join(artifact, 'world.mjs'), 'utf8');
const from = 'const group = new THREE.Group(); group.add(mesh, coast); return group;';
assert.equal(original.split(from).length, 2);
const waterFrom = 'this.sea = ocean(3); this.land = terrain(terrainData);';
assert.equal(original.split(waterFrom).length, 2);
const early = original.replace(from, 'const group = new THREE.Group(); group.renderOrder = -1; group.add(mesh, coast); return group;')
  .replace(waterFrom, 'this.sea = ocean(3); this.sea.material.depthFunc = THREE.LessDepth; this.land = terrain(terrainData);');
for (const [name, source] of [['control', original], ['early-ground', early]]) await writeFile(path.join(output, `${name}-world.mjs`), source, { flag: 'wx' });
const report = { status: 'RUNNING', scope: 'Matched ABBA draw-order diagnostic; no source production change, resolution reduction or shader simplification',
  artifact, controlSourceHash: hash(original), candidateSourceHash: hash(early), trials: [], pixelComparisons: [] };
const images = new Map();
const server = await startServer({ root: artifact, port: 0 }), browser = await chromium.launch({ channel: 'msedge', headless: true });
try {
  for (const [index, id] of ['control', 'early-ground', 'early-ground', 'control'].entries()) {
    const record = { index, id, errors: [], captures: [] }; report.trials.push(record);
    const context = await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 2 });
    try {
      await context.route('**/world.mjs', route => route.fulfill({ status: 200, contentType: 'text/javascript', body: id === 'control' ? original : early }));
      const page = await context.newPage();
      page.on('pageerror', error => record.errors.push(error.message));
      page.on('console', message => { if (message.type() === 'error') record.errors.push(message.text()); });
      await page.goto(`http://127.0.0.1:${server.address().port}`);
      await page.waitForFunction(() => window.cityFramework?.ready, null, { timeout: 60000 });
      await page.locator('#view-select').selectOption('route-simulation-keyframes');
      await page.locator('#context [data-action=simulation]').click();
      await page.waitForTimeout(1800);
      record.observation = await page.evaluate(async () => {
        const before = window.cityFramework.getState(), intervals = [], start = performance.now(); let last;
        await new Promise(resolve => {
          const sample = now => {
            if (last != null) intervals.push(now - last); last = now;
            if (now - start < 6000) requestAnimationFrame(sample); else resolve();
          };
          requestAnimationFrame(sample);
        });
        const after = window.cityFramework.getState();
        return { renderer: after.renderer, rendererDpr: after.rendererPixelRatio, intervals,
          atlasRenders: after.worldMetrics.renders.filter(frame => frame.at >= start),
          previewRenders: after.miniatures.renders - before.miniatures.renders, visiblePreviews: after.miniatures.visible,
          timeAdvanced: after.time - before.time, observedAt: new Date().toISOString() };
      });
      const ordered = [...record.observation.intervals].sort((a, b) => a - b);
      Object.assign(record.observation, { median: ordered[Math.floor(ordered.length / 2)], p95: ordered[Math.ceil(ordered.length * .95) - 1],
        max: ordered.at(-1), mean: ordered.reduce((a, b) => a + b, 0) / ordered.length });
      assert.ok(record.observation.previewRenders > 20 && record.observation.visiblePreviews >= 2);
      assert.ok(record.observation.atlasRenders.length > 20);
      if (index < 2) for (const scenarioId of ['world-approved-overview', 'route-simulation-keyframes', 'world-port-angle']) {
        await page.evaluate(frame => window.cityFramework.capture(frame), { scenarioId, selectedId: scenarioId === 'world-port-angle' ? 'port-tangier' : 'shipment-026', time: 0 });
        await page.waitForTimeout(150);
        const state = await page.evaluate(() => window.cityFramework.getState()), file = `${id}-${scenarioId}.png`;
        const bytes = await page.screenshot({ path: path.join(output, file) });
        images.set(`${id}:${scenarioId}`, decodePng(bytes));
        record.captures.push({ file, sha256: hash(bytes), camera: state.camera, renderer: state.renderer, viewport: [1920, 1080], dpr: 2, time: state.time });
      }
      assert.deepEqual(record.errors, []);
      await page.evaluate(() => window.cityFramework.dispose());
    } finally { await context.close(); }
  }
  for (const scenario of ['world-approved-overview', 'route-simulation-keyframes', 'world-port-angle']) {
    const before = images.get(`control:${scenario}`), after = images.get(`early-ground:${scenario}`);
    report.pixelComparisons.push({ scenario, exactBytesEqual: before.pixels.equals(after.pixels),
      pixelsChangedByMoreThan10: changedPixels(before, after, { left: 0, top: 0, right: before.width, bottom: before.height }),
      totalPixels: before.width * before.height });
  }
  report.status = 'COMPARED';
} catch (error) { report.status = 'FAIL'; report.failure = error.stack; throw error; }
finally { await browser.close(); await new Promise(resolve => server.close(resolve)); await writeFile(path.join(output, 'report.json'), JSON.stringify(report, null, 2)); }
console.log(JSON.stringify({ status: report.status, output, trials: report.trials.map(({ id, observation }) => ({ id, median: observation.median, p95: observation.p95, mean: observation.mean })), pixels: report.pixelComparisons }));
