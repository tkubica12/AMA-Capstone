import { createRequire } from 'node:module';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';

const root = 'D:\\AMA-Capstone', scratch = path.dirname(fileURLToPath(import.meta.url));
const artifact = path.join(scratch, 'overnight-02-contact'), output = path.join(scratch, 'overnight-terminal-context-poc-01');
await mkdir(output, { recursive: false });
const require = createRequire(path.join(root, 'tools', 'ui-framework-tools', 'package.json'));
const { chromium } = require('@playwright/test');
const { startServer } = await import(pathToFileURL(path.join(root, 'tools', 'ui-framework-tools', 'scripts', 'server.mjs')));
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const world = await readFile(path.join(artifact, 'world.mjs'), 'utf8'), miniatures = await readFile(path.join(artifact, 'miniatures.mjs'), 'utf8');
const ground = await readFile(path.join(scratch, 'overnight-terminal-ground.mjs'), 'utf8');
const start = miniatures.indexOf('function backland(portId)'), end = miniatures.indexOf('function release(scene)', start);
assert.ok(start > 0 && end > start);
const connected = `import { terminalGround as backland } from './terminal-ground.mjs';\n${miniatures.slice(0, start)}${miniatures.slice(end)}`;
const variants = [{ id: 'control', world, miniatures }, { id: 'connected-yard', world, miniatures: connected }];
const report = { status: 'RUNNING', artifact, createdAt: new Date().toISOString(),
  scope: 'One hypothesis: a contiguous raised/graded terminal apron, retaining shoreline and restrained inland relief better integrate the existing terminal into its environment. Existing terminal/vessel, light, water, camera, identity and atlas unchanged. Supplemental, not adopted.',
  variants: [], errors: [] };
const server = await startServer({ root: artifact, port: 0 }), browser = await chromium.launch({ channel: 'msedge', headless: true });
report.browserVersion = browser.version(); report.launch = { channel: 'msedge', headless: true };
try {
  for (const variant of variants) {
    const folder = path.join(output, variant.id); await mkdir(folder);
    const record = { id: variant.id, sources: [], captures: [] }; report.variants.push(record);
    const context = await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 2 });
    try {
      for (const [file, body] of [['world.mjs', variant.world], ['miniatures.mjs', variant.miniatures], ['terminal-ground.mjs', ground]]) {
        await writeFile(path.join(folder, file), body, { flag: 'wx' }); record.sources.push({ file, sha256: hash(body) });
        await context.route(`**/${file}`, route => route.fulfill({ contentType: 'text/javascript', body }));
      }
      const page = await context.newPage();
      page.on('pageerror', error => report.errors.push(`${variant.id}: ${error.message}`));
      page.on('console', message => { if (message.type() === 'error') report.errors.push(`${variant.id}: ${message.text()}`); });
      await page.goto(`http://127.0.0.1:${server.address().port}`);
      await page.waitForFunction(() => window.cityFramework?.ready, null, { timeout: 60000 });
      for (const [scenarioId, selectedId, name, selector] of [
        ['world-reverse-installation', 'installation-demo-sokhna', 'installation', '#workspace canvas[data-model-kind=port]'],
        ['world-port-angle', 'port-sines', 'sines', '#inspector canvas[data-model-kind=port]'],
      ]) for (const time of [0, 12, 0]) {
        await page.evaluate(frame => window.cityFramework.capture(frame), { scenarioId, selectedId, time }); await page.waitForTimeout(300);
        const state = await page.evaluate(() => window.cityFramework.getState()); assert.equal(state.selectedId, selectedId); assert.deepEqual(state.miniatures.errors, []);
        const repetition = record.captures.filter(item => item.scenarioId === scenarioId && item.time === time && item.kind !== 'full-page').length;
        const file = `${name}-${time}-${repetition}-native.png`, bytes = await page.locator(selector).screenshot({ path: path.join(folder, file) });
        const capture = { file, sha256: hash(bytes), scenarioId, selectedId, time: state.time, miniatureTime: state.miniatures.time, camera: state.camera,
          viewport: [1920, 1080], dpr: 2, renderer: state.renderer, capturedAt: new Date().toISOString() };
        if (repetition) assert.equal(capture.sha256, record.captures.find(item => item.scenarioId === scenarioId && item.time === time).sha256);
        record.captures.push(capture);
        if (name === 'installation' && time === 0 && repetition === 0) {
          const full = 'installation-full.png', bytes = await page.screenshot({ path: path.join(folder, full) });
          record.captures.push({ ...capture, file: full, sha256: hash(bytes), kind: 'full-page' });
        }
      }
      await page.evaluate(() => window.cityFramework.dispose());
    } finally { await context.close(); }
  }
  assert.deepEqual(report.errors, []); report.status = 'CAPTURED';
} catch (error) { report.status = 'FAIL'; report.failure = error.stack; throw error; }
finally {
  await writeFile(path.join(output, 'report.json'), JSON.stringify(report, null, 2), { flag: 'wx' });
  await browser.close(); await new Promise(resolve => server.close(resolve));
}
console.log(JSON.stringify({ status: report.status, output, errors: report.errors }));
