import { createRequire } from 'node:module';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
const root = 'D:\\AMA-Capstone', scratch = path.dirname(fileURLToPath(import.meta.url));
const output = path.join(scratch, 'six-hour-lighting-poc-01');
await mkdir(output, { recursive: false });
const require = createRequire(path.join(root, 'tools', 'ui-framework-tools', 'package.json'));
const { chromium } = require('@playwright/test');
const { startServer } = await import(pathToFileURL(path.join(root, 'tools', 'ui-framework-tools', 'scripts', 'server.mjs')));
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const artifact = path.join(scratch, 'six-hour-12-route-context'), world = await readFile(path.join(artifact, 'world.mjs'), 'utf8');
const variants = [
  { id: 'control', replacements: [] },
  { id: 'low-fill', replacements: [
    ["'#89947b', .55", "'#89947b', .28"],
    ["'#fff0d8', 3.2", "'#fff0d8', 3.6"],
  ] },
  { id: 'higher-key', replacements: [
    ["'#89947b', .55", "'#89947b', .38"],
    ["'#fff0d8', 3.2", "'#fff0d8', 3.4"],
    ["sun.position.set(-50, 38, -35)", "sun.position.set(-50, 58, -35)"],
  ] },
  { id: 'grazing-key', replacements: [
    ["'#89947b', .55", "'#89947b', .38"],
    ["'#fff0d8', 3.2", "'#fff0d8', 3.6"],
    ["sun.position.set(-50, 38, -35)", "sun.position.set(-50, 24, -35)"],
  ] },
];
const report = { scope: 'Matched lighting-only response experiment; geometry, cameras, UI and inset lighting unchanged',
  status: 'RUNNING', artifact, baseWorldHash: hash(world), variants: [] };
const server = await startServer({ root: artifact, port: 0 }), browser = await chromium.launch({ channel: 'msedge', headless: true });
try {
  for (const variant of variants) {
    let source = world;
    for (const [from, to] of variant.replacements) {
      assert.equal(source.split(from).length, 2); source = source.replace(from, to);
    }
    await writeFile(path.join(output, `${variant.id}-world.mjs`), source, { flag: 'wx' });
    const record = { id: variant.id, sourceSha256: hash(source), frames: [], errors: [] }; report.variants.push(record);
    const context = await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 2 });
    try {
      await context.route('**/world.mjs', route => route.fulfill({ status: 200, contentType: 'text/javascript', body: source }));
      const page = await context.newPage();
      page.on('pageerror', error => record.errors.push(error.message));
      page.on('console', message => { if (message.type() === 'error') record.errors.push(message.text()); });
      await page.goto(`http://127.0.0.1:${server.address().port}`);
      await page.waitForFunction(() => window.cityFramework?.ready, null, { timeout: 60000 });
      for (const scenarioId of ['world-approved-overview', 'route-simulation-keyframes', 'world-port-angle']) {
        await page.evaluate(frame => window.cityFramework.capture(frame), { scenarioId, selectedId: 'shipment-026', time: 0 });
        await page.waitForTimeout(150);
        const state = await page.evaluate(() => window.cityFramework.getState()), file = `${variant.id}-${scenarioId}.png`;
        const bytes = await page.screenshot({ path: path.join(output, file) });
        record.frames.push({ file, sha256: hash(bytes), camera: state.camera, renderer: state.renderer,
          viewport: [1920, 1080], dpr: 2, time: state.time, layer: state.layer, capturedAt: new Date().toISOString() });
      }
      await page.evaluate(() => window.cityFramework.dispose());
      assert.deepEqual(record.errors, []);
    } finally { await context.close(); }
  }
  assert.equal(hash(await readFile(path.join(artifact, 'world.mjs'))), hash(world));
  report.status = 'CAPTURED';
} catch (error) { report.status = 'FAIL'; report.failure = error.stack; throw error; }
finally { await browser.close(); await new Promise(resolve => server.close(resolve)); await writeFile(path.join(output, 'report.json'), JSON.stringify(report, null, 2)); }
console.log(JSON.stringify({ status: report.status, output }));
