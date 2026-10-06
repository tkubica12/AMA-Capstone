import { createRequire } from 'node:module';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';

const root = 'D:\\AMA-Capstone', scratch = path.dirname(fileURLToPath(import.meta.url));
const artifact = path.join(scratch, 'overnight-01-terminal'), sources = path.join(scratch, 'overnight-contact-poc-03');
const output = path.join(scratch, 'overnight-contact-profile-02'); await mkdir(output, { recursive: false });
const require = createRequire(path.join(root, 'tools', 'ui-framework-tools', 'package.json'));
const { chromium } = require('@playwright/test');
const { startServer } = await import(pathToFileURL(path.join(root, 'tools', 'ui-framework-tools', 'scripts', 'server.mjs')));
const server = await startServer({ root: artifact, port: 0 }), browser = await chromium.launch({ channel: 'msedge', headless: true });
const report = { scope: 'ABBA actual native moving insets; no recording or deterministic capture API during measurement', artifact, sourceReport: path.join(sources, 'report.json'), trials: [], errors: [] };
const summary = values => {
  const sorted = [...values].sort((a, b) => a - b);
  return { samples: sorted.length, p50: sorted[Math.floor(sorted.length * .5)], p95: sorted[Math.floor(sorted.length * .95)], max: sorted.at(-1) };
};
try {
  for (const variant of ['control', 'focused', 'focused', 'control']) {
    const context = await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 2 });
    try {
      for (const file of ['world.mjs', 'miniatures.mjs']) {
        const body = await readFile(path.join(sources, variant, file), 'utf8');
        await context.route(`**/${file}`, route => route.fulfill({ contentType: 'text/javascript', body }));
      }
      for (const [pattern, file] of [['**/water-reflection.mjs', 'water-reflection.mjs'], ['**/vendor/Reflector.js', 'Reflector.js']]) {
        const body = await readFile(path.join(sources, file === 'water-reflection.mjs' ? variant : '', file), 'utf8');
        await context.route(pattern, route => route.fulfill({ contentType: 'text/javascript', body }));
      }
      const page = await context.newPage();
      page.on('pageerror', error => report.errors.push(error.message));
      page.on('console', message => { if (message.type() === 'error') report.errors.push(message.text()); });
      await page.goto(`http://127.0.0.1:${server.address().port}`);
      await page.waitForFunction(() => window.cityFramework?.ready, null, { timeout: 60000 });
      for (const scenario of ['world-reverse-installation', 'route-simulation-keyframes']) {
        await page.locator('#view-select').selectOption(scenario);
        if (scenario === 'route-simulation-keyframes') await page.locator('#context [data-action=simulation]').click();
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
        report.trials.push({ variant, scenario, dpr: 2, browserFrameTimes: observations, miniatureFrames: movingFrames,
          atlasRenders, reflectionRenders: (after.miniatures.reflectionRenders ?? 0) - (before.miniatures.reflectionRenders ?? 0),
          browser: summary(observations.slice(1).map((value, index) => value - observations[index])),
          miniature: summary(movingFrames.slice(1).map((value, index) => value.at - movingFrames[index].at)),
          activeModels: after.miniatures.visible, renderer: after.renderer });
      }
      await page.evaluate(() => window.cityFramework.dispose());
    } finally { await context.close(); }
  }
  assert.deepEqual(report.errors, []); report.status = 'MEASURED';
} catch (error) { report.status = 'FAIL'; report.failure = error.stack; throw error; }
finally {
  await browser.close(); await new Promise(resolve => server.close(resolve));
  await writeFile(path.join(output, 'report.json'), JSON.stringify(report, null, 2), { flag: 'wx' });
}
console.log(JSON.stringify({ status: report.status, trials: report.trials.map(({variant,scenario,browser,miniature,activeModels}) => ({variant,scenario,browser,miniature,activeModels})) }));
