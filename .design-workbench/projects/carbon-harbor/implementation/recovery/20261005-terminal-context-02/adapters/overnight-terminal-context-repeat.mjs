import { createRequire } from 'node:module';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';

const root = 'D:\\AMA-Capstone', scratch = path.dirname(fileURLToPath(import.meta.url));
const artifact = path.join(scratch, 'overnight-04-terminal-context'), output = path.join(scratch, 'overnight-04-port-repeat');
await mkdir(output, { recursive: false });
const require = createRequire(path.join(root, 'tools', 'ui-framework-tools', 'package.json'));
const { chromium } = require('@playwright/test');
const { startServer } = await import(pathToFileURL(path.join(root, 'tools', 'ui-framework-tools', 'scripts', 'server.mjs')));
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const files = JSON.parse(await readFile(path.join(scratch, 'overnight-04-captures', 'artifact-files.json')));
const verify = async () => { for (const file of files) assert.equal(hash(await readFile(path.join(artifact, file.path))), file.sha256); };
await verify();
const report = { status: 'RUNNING', artifact, files, startedAt: new Date().toISOString(), frames: [], errors: [] };
const server = await startServer({ root: artifact, port: 0 }), browser = await chromium.launch({ channel: 'msedge', headless: true });
const context = await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 2 });
try {
  const page = await context.newPage();
  page.on('pageerror', error => report.errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') report.errors.push(message.text()); });
  await page.goto(`http://127.0.0.1:${server.address().port}`);
  await page.waitForFunction(() => window.cityFramework?.ready, null, { timeout: 60000 });
  const source = JSON.parse(await readFile(path.join(artifact, 'data', 'scene.json')));
  for (const port of source.ports) {
    const frames = [];
    for (const [index, time] of [0, 12, 0].entries()) {
      const frame = { scenarioId: 'world-port-angle', selectedId: port.id, time };
      await page.evaluate(frame => window.cityFramework.capture(frame), frame); await page.waitForTimeout(180);
      const state = await page.evaluate(() => window.cityFramework.getState());
      assert.equal(state.selectedId, port.id); assert.equal(state.miniatures.time, time); assert.deepEqual(state.miniatures.errors, []);
      const file = `${port.id}-${time}-${index}-native.png`;
      const bytes = await page.locator('#inspector canvas[data-model-kind=port]').screenshot({ path: path.join(output, file) });
      const record = { ...frame, file, sha256: hash(bytes), viewport: [1920, 1080], dpr: 2,
        primaryAtlasCamera: state.camera, miniatureCamera: 'Deterministic bounded arc and bounds fit in exact retained miniatures.mjs at the recorded miniatureTime',
        miniatureTime: state.miniatures.time, renderer: state.renderer, capturedAt: new Date().toISOString() };
      frames.push(record); report.frames.push(record);
    }
    assert.equal(frames[0].sha256, frames[2].sha256, `${port.id} must exactly repeat its native frozen pixels`);
    assert.notEqual(frames[0].sha256, frames[1].sha256, `${port.id} must visibly respond to a different camera time`);
  }
  await verify(); assert.deepEqual(report.errors, []); report.status = 'PASS';
  await page.evaluate(() => window.cityFramework.dispose());
} catch (error) { report.status = 'FAIL'; report.failure = error.stack; throw error; }
finally {
  report.completedAt = new Date().toISOString();
  await writeFile(path.join(output, 'report.json'), JSON.stringify(report, null, 2) + '\n', { flag: 'wx' });
  await context.close(); await browser.close(); await new Promise(resolve => server.close(resolve));
}
console.log(JSON.stringify({ status: report.status, frames: report.frames.length, output }));
