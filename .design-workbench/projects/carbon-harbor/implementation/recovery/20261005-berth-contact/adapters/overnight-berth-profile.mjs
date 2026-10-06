import { createRequire } from 'node:module';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';

const root = 'D:\\AMA-Capstone', scratch = path.dirname(fileURLToPath(import.meta.url));
const artifacts = { control: path.join(scratch, 'overnight-05-story-harbor-03'), candidate: path.join(scratch, 'overnight-06-berth-contact-02') };
const output = path.join(scratch, 'overnight-berth-profile-03'); await mkdir(output, { recursive: false });
const require = createRequire(path.join(root, 'tools', 'ui-framework-tools', 'package.json'));
const { chromium } = require('@playwright/test');
const { startServer } = await import(pathToFileURL(path.join(root, 'tools', 'ui-framework-tools', 'scripts', 'server.mjs')));
const browser = await chromium.launch({ channel: 'msedge', headless: true });
const report = { scope: 'ABBA moving native DPR2 insets, animated atlas and Story background. No recording or capture during measurement; shared-host observational comparison.',
  startedAt: new Date().toISOString(), browserVersion: browser.version(), artifacts: {}, trials: [], errors: [] };
const summary = values => {
  const sorted = [...values].sort((a, b) => a - b);
  return { samples: sorted.length, p50: sorted[Math.floor(sorted.length * .5)], p95: sorted[Math.floor(sorted.length * .95)], max: sorted.at(-1) };
};
try {
  for (const [id, artifact] of Object.entries(artifacts)) {
    const files = [];
    for (const entry of await readdir(artifact, { recursive: true, withFileTypes: true })) if (entry.isFile()) {
      const file = path.join(entry.parentPath, entry.name);
      files.push({ path: path.relative(artifact, file), sha256: createHash('sha256').update(await readFile(file)).digest('hex') });
    }
    report.artifacts[id] = { root: artifact, files };
  }
  for (const variant of ['control', 'candidate', 'candidate', 'control']) {
    const server = await startServer({ root: artifacts[variant], port: 0 });
    const context = await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 2 });
    try {
      const page = await context.newPage();
      page.on('pageerror', error => report.errors.push(error.message));
      page.on('console', message => { if (message.type() === 'error') report.errors.push(message.text()); });
      await page.goto(`http://127.0.0.1:${server.address().port}`);
      await page.waitForFunction(() => window.cityFramework?.ready, null, { timeout: 60000 });
      for (const scenario of ['world-reverse-installation', 'route-simulation-keyframes', 'presentation-evidence-journey']) {
        await page.locator('#view-select').selectOption(scenario);
        if (scenario === 'route-simulation-keyframes') await page.locator('#context [data-action=simulation]').click();
        if (scenario === 'presentation-evidence-journey') await page.locator('#context [data-action=pause]').click();
        await page.waitForTimeout(1800);
        const before = await page.evaluate(() => window.cityFramework.getState());
        assert.equal(before.miniatures.paused, false); assert.equal(before.miniatures.reduced, false);
        const observations = await page.evaluate(() => new Promise(resolve => {
          const frames = [], start = performance.now();
          const tick = time => { frames.push(time); if (time - start < 5000) requestAnimationFrame(tick); else resolve(frames); };
          requestAnimationFrame(tick);
        }));
        const after = await page.evaluate(() => window.cityFramework.getState());
        assert.ok(after.miniatures.renders > before.miniatures.renders);
        assert.ok(after.miniatures.time > before.miniatures.time); assert.deepEqual(after.miniatures.errors, []);
        const movingFrames = after.miniatures.frames.filter(frame => frame.at >= observations[0]);
        const atlasRenders = after.worldMetrics.renders.filter(frame => frame.at >= observations[0]);
        if (scenario === 'route-simulation-keyframes') assert.ok(atlasRenders.length > 20);
        if (scenario === 'presentation-evidence-journey') assert.equal(atlasRenders.length, 0);
        report.trials.push({ variant, scenario, dpr: 2, browserFrameTimes: observations, miniatureFrames: movingFrames,
          atlasRenders, reflectionRenders: after.miniatures.reflectionRenders - before.miniatures.reflectionRenders,
          browser: summary(observations.slice(1).map((value, index) => value - observations[index])),
          miniature: summary(movingFrames.slice(1).map((value, index) => value.at - movingFrames[index].at)),
          activeModels: after.miniatures.visible, renderer: after.renderer });
      }
      await page.evaluate(() => window.cityFramework.dispose());
    } finally { await context.close(); await new Promise(resolve => server.close(resolve)); }
  }
  assert.deepEqual(report.errors, []); report.status = 'MEASURED';
} catch (error) { report.status = 'FAIL'; report.failure = error.stack; throw error; }
finally {
  await browser.close(); report.completedAt = new Date().toISOString();
  await writeFile(path.join(output, 'report.json'), JSON.stringify(report, null, 2), { flag: 'wx' });
}
console.log(JSON.stringify({ status: report.status, trials: report.trials.map(({ variant, scenario, browser, miniature, activeModels }) => ({ variant, scenario, browser, miniature, activeModels })) }));
