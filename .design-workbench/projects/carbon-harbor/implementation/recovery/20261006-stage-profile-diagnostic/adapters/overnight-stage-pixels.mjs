import { createRequire } from 'node:module';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';

const root = 'D:\\AMA-Capstone', scratch = path.dirname(fileURLToPath(import.meta.url));
const output = path.join(scratch, 'overnight-stage-pixels-01');
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const modes = [
  ['control', '01', 'control'], ['control-gpu', '01', 'control-timed'], ['control-cpu', '02', 'control-timed'],
  ['candidate', '01', 'candidate'], ['candidate-gpu', '01', 'candidate-timed'], ['candidate-cpu', '02', 'candidate-timed'],
];
const profiles = new Map();
for (const id of ['01', '02']) {
  const folder = path.join(scratch, `overnight-stage-profile-${id}`), bytes = await readFile(path.join(folder, 'report.json'));
  const report = JSON.parse(bytes); assert.equal(report.status, 'MEASURED');
  profiles.set(id, { folder, report, sha256: hash(bytes) });
}
const base = profiles.get('01').report.base;
for (const file of base.files) assert.equal(hash(await readFile(path.join(base.root, file.path))), file.sha256);
await mkdir(output, { recursive: false });
await writeFile(path.join(output, 'capture-adapter.mjs'), await readFile(fileURLToPath(import.meta.url)), { flag: 'wx' });
const report = { status: 'RUNNING', createdAt: new Date().toISOString(), base,
  scope: 'Sampled observer noninterference at native DPR2; captured separately after all moving profiling. Not full-cycle equivalence or visual approval.',
  launch: { channel: 'msedge', headless: true }, variants: [], comparisons: [], errors: [] };
const require = createRequire(path.join(root, 'tools', 'ui-framework-tools', 'package.json')), { chromium } = require('@playwright/test');
const { startServer } = await import(pathToFileURL(path.join(root, 'tools', 'ui-framework-tools', 'scripts', 'server.mjs')));
const server = await startServer({ root: base.root, port: 0 }), browser = await chromium.launch(report.launch);
report.browserVersion = browser.version();
try {
  for (const [id, profileId, variantId] of modes) {
    const folder = path.join(output, id); await mkdir(folder);
    const profile = profiles.get(profileId), variant = profile.report.variants[variantId];
    const entry = { id, profileId, variantId, profileSha256: profile.sha256, sources: variant.sources, captures: [] };
    report.variants.push(entry);
    const context = await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 2 });
    try {
      for (const file of variant.sources) {
        const bytes = await readFile(path.join(profile.folder, variantId, file.file)); assert.equal(hash(bytes), file.sha256);
        await context.route(`**/${file.file}`, route => route.fulfill({ contentType: 'text/javascript', body: bytes }));
      }
      const page = await context.newPage();
      page.on('pageerror', error => report.errors.push(`${id}: ${error.message}`));
      page.on('console', message => { if (message.type() === 'error') report.errors.push(`${id}: ${message.text()}`); });
      await page.goto(`http://127.0.0.1:${server.address().port}`);
      await page.waitForFunction(() => window.cityFramework?.ready, null, { timeout: 60000 });
      for (const [scenarioId, selectedId, name, selector] of [
        ['world-reverse-installation', 'installation-demo-sokhna', 'installation', '#workspace canvas[data-model-kind=port]'],
        ['presentation-evidence-journey', 'shipment-026', 'story', '#story-spatial-context canvas'],
        ['shipment-tracking-declaration', 'shipment-026', 'vessel', '#inspector canvas[data-model-kind=vessel]'],
      ]) for (const [index, time] of [0, 12, 0].entries()) {
        await page.evaluate(frame => window.cityFramework.capture(frame), { scenarioId, selectedId, time });
        await page.waitForTimeout(250);
        const state = await page.evaluate(() => window.cityFramework.getState());
        assert.equal(state.selectedId, selectedId); assert.equal(state.miniatures.time, time); assert.deepEqual(state.miniatures.errors, []);
        const bytes = Buffer.from((await page.locator(selector).evaluate(canvas => canvas.toDataURL())).split(',')[1], 'base64');
        const file = `${name}-${time}-${index}-native.png`;
        await writeFile(path.join(folder, file), bytes, { flag: 'wx' });
        const capture = { file, sha256: hash(bytes), scenarioId, selectedId, time, viewport: [1920, 1080], dpr: 2, renderer: state.renderer,
          primaryCamera: state.camera, miniatureCameras: state.miniatures.cameras, capturedAt: new Date().toISOString() };
        entry.captures.push(capture);
        if (index === 2) assert.equal(capture.sha256, entry.captures.find(item => item.scenarioId === scenarioId && item.time === 0).sha256);
        if (index === 0) {
          const full = `${name}-full.png`, bytes = await page.screenshot({ path: path.join(folder, full) });
          entry.captures.push({ ...capture, file: full, sha256: hash(bytes), kind: 'full-page' });
        }
      }
      await page.evaluate(() => window.cityFramework.dispose());
      if (id.includes('-')) {
        const disposed = await page.evaluate(() => window.__harborStageProbe.snapshot());
        assert.equal(disposed.created, disposed.deleted); assert.equal(disposed.pending, 0);
        entry.queryDisposal = { created: disposed.created, deleted: disposed.deleted, pending: disposed.pending };
      }
    } finally { await context.close(); }
  }
  const historical = JSON.parse(await readFile(path.join(scratch, 'overnight-coastal-batch-poc-03', 'report.json')));
  for (const variant of report.variants) for (const capture of variant.captures.filter(item => !item.kind)) {
    const parent = variant.id.startsWith('candidate') ? 'candidate' : 'control';
    const reference = report.variants.find(item => item.id === parent).captures.find(item => item.file === capture.file);
    const prior = parent === 'candidate' ? historical.variants.find(item => item.id === 'batched').captures.find(item => item.file === capture.file) : null;
    report.comparisons.push({ variant: variant.id, file: capture.file, sha256: capture.sha256, parentSha256: reference.sha256,
      sameAsUninstrumented: capture.sha256 === reference.sha256, historicalSha256: prior?.sha256, sameAsHistorical: prior ? capture.sha256 === prior.sha256 : null });
  }
  assert.deepEqual(report.errors, []);
  report.status = report.comparisons.every(item => item.sameAsUninstrumented && item.sameAsHistorical !== false) ? 'CAPTURED_EXACT' : 'CAPTURED_WITH_DIFFERENCES';
} catch (error) { report.status = 'FAIL'; report.failure = error.stack; throw error; }
finally {
  await browser.close(); await new Promise(resolve => server.close(resolve));
  report.completedAt = new Date().toISOString();
  await writeFile(path.join(output, 'report.json'), JSON.stringify(report, null, 2), { flag: 'wx' });
}
console.log(JSON.stringify({ output, status: report.status, variants: report.variants.length, native: report.comparisons.length,
  differences: report.comparisons.filter(item => !item.sameAsUninstrumented || item.sameAsHistorical === false) }));
