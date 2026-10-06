import { createRequire } from 'node:module';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';

const root = 'D:\\AMA-Capstone', scratch = path.dirname(fileURLToPath(import.meta.url));
const output = path.join(scratch, 'overnight-stable-count-13');
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const artifact = path.join(scratch, 'overnight-13-stable-tiles-01');
const files = JSON.parse(await readFile(path.join(scratch, 'overnight-13-package-01', 'artifact-files.json')));
for (const file of files) assert.equal(hash(await readFile(path.join(artifact, file.path))), file.sha256);
await mkdir(output, { recursive: false });
await writeFile(path.join(output, 'adapter.mjs'), await readFile(fileURLToPath(import.meta.url)), { flag: 'wx' });
const { chromium } = createRequire(path.join(root, 'tools', 'ui-framework-tools', 'package.json'))('@playwright/test');
const { startServer } = await import(pathToFileURL(path.join(root, 'tools', 'ui-framework-tools', 'scripts', 'server.mjs')));
const server = await startServer({ root: artifact, port: 0 });
const report = { status: 'RUNNING', artifact, files, startedAt: new Date().toISOString(),
  scope: 'Stable-tile candidate13 negative/positive frame-count control, frozen route/time/camera; record actual calls and reported frame count.',
  frames: [], errors: [] };
let browser;
try {
  browser = await chromium.launch({ channel: 'msedge', headless: true }); report.browserVersion = browser.version();
  const context = await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 2 });
  const page = await context.newPage();
  page.on('pageerror', error => report.errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') report.errors.push(message.text()); });
  await page.goto(`http://127.0.0.1:${server.address().port}`);
  await page.waitForFunction(() => window.cityFramework?.ready, null, { timeout: 60000 });
  await page.evaluate(async () => {
    const { MiniatureViews } = await import('./miniatures.mjs'), render = MiniatureViews.prototype.render;
    MiniatureViews.prototype.render = function (...args) { window.phaseViews = this; return render.apply(this, args); };
    window.cityFramework.capture({ scenarioId: 'route-simulation-keyframes', selectedId: 'shipment-026', time: 0,
      camera: { position: [48, 45, 34], target: [20, 0, 1], zoom: 1.25 } });
  });
  await page.waitForFunction(() => window.phaseViews?.state().visible === 4);
  await page.waitForTimeout(250);
  for (const [index, mode] of ['all', 'inspector', 'all', 'inspector', 'all'].entries()) {
    const result = await page.evaluate(mode => {
      const views = window.phaseViews, canvas = document.querySelector('#inspector canvas[data-model-kind=vessel]');
      views.stop(); views.paused = true; views.time = 0; views.last = null;
      const calls = [], renderer = views.renderer, render = renderer.render;
      renderer.render = function (scene, camera) {
        const value = render.call(this, scene, camera);
        calls.push({ target: !!this.getRenderTarget(), viewport: [this.getContext().getParameter(this.getContext().VIEWPORT)].flatMap(value => Array.from(value)) });
        return value;
      };
      try {
        for (const entry of views.entries.values()) entry.dirty = mode === 'all' || entry.canvas === canvas;
        views.render(performance.now());
        const rect = canvas.getBoundingClientRect(), entry = views.entries.get(canvas);
        return { image: canvas.toDataURL(), camera: entry.camera, backing: views.metrics.backingSize, calls, reportedCount: views.metrics.frames.at(-1).count,
          canvasRect: [rect.x * 2, rect.y * 2, rect.width * 2, rect.height * 2], time: views.time };
      } finally { renderer.render = render; views.stop(); }
    }, mode);
    const bytes = Buffer.from(result.image.split(',')[1], 'base64'), file = `${index}-${mode}.png`;
    delete result.image; await writeFile(path.join(output, file), bytes, { flag: 'wx' });
    report.frames.push({ mode, file, sha256: hash(bytes), ...result });
  }
  assert.equal(report.frames[0].sha256, report.frames[2].sha256);
  assert.equal(report.frames[0].sha256, report.frames[4].sha256);
  assert.equal(report.frames[1].sha256, report.frames[3].sha256);
  for (const frame of report.frames) assert.deepEqual(frame.camera, report.frames[0].camera);
  assert.deepEqual(report.errors, []); report.dirtySubsetChangesPixels = report.frames[0].sha256 !== report.frames[1].sha256;
  assert.equal(report.dirtySubsetChangesPixels, false);
  assert.equal(report.frames[1].calls.length, 2); assert.equal(report.frames[0].calls.length, 5);
  await page.evaluate(() => window.cityFramework.dispose()); await context.close(); report.status = 'MEASURED';
} catch (error) { report.status = 'FAIL'; report.failure = error.stack; throw error; }
finally {
  await browser?.close(); await new Promise(resolve => server.close(resolve));
  report.completedAt = new Date().toISOString();
  await writeFile(path.join(output, 'report.json'), JSON.stringify(report, null, 2) + '\n', { flag: 'wx' });
}
console.log(JSON.stringify({ status: report.status, dirtySubsetChangesPixels: report.dirtySubsetChangesPixels,
  frames: report.frames.map(({ mode, sha256, backing, calls, canvasRect }) => ({ mode, sha256, backing, calls, canvasRect })) }));
