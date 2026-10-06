import { createRequire } from 'node:module';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';

const root = 'D:\\AMA-Capstone', scratch = path.dirname(fileURLToPath(import.meta.url));
const output = path.join(scratch, 'six-hour-gpu-timer-poc-01');
const artifact = path.join(scratch, 'six-hour-13-regional-relief');
await mkdir(output, { recursive: false });
const require = createRequire(path.join(root, 'tools', 'ui-framework-tools', 'package.json'));
const { chromium } = require('@playwright/test');
const { startServer } = await import(pathToFileURL(path.join(root, 'tools', 'ui-framework-tools', 'scripts', 'server.mjs')));
const hash = data => createHash('sha256').update(data).digest('hex');
const miniature = await readFile(path.join(artifact, 'miniatures.mjs'), 'utf8');
const miniFrom = 'this.renderer.render(rig.scene, rig.camera);';
assert.equal(miniature.split(miniFrom).length, 2);
const measuredMiniature = miniature.replace(miniFrom, "window.__measureGpu(this.renderer, rig.scene, rig.camera, 'inset');");
const report = { status: 'RUNNING', scope: 'Instrumented GPU query diagnostic, not acceptance or ordinary frame pacing',
  artifact, createdAt: new Date().toISOString(), trials: [], instrumentedFiles: [] };
const server = await startServer({ root: artifact, port: 0 });
const browser = await chromium.launch({ channel: 'msedge', headless: true });
try {
  for (const [index, variant] of ['control', 'early-ground', 'early-ground', 'control'].entries()) {
    const original = await readFile(path.join(scratch, 'six-hour-depth-order-poc-03', `${variant}-world.mjs`), 'utf8');
    const from = 'this.renderer.render(this.scene, this.camera);';
    assert.equal(original.split(from).length, 2);
    const measuredWorld = original.replace(from, "window.__measureGpu(this.renderer, this.scene, this.camera, 'atlas');");
    if (index < 2) {
      for (const [name, source] of [[`${variant}-world.mjs`, measuredWorld], [`${variant}-miniatures.mjs`, measuredMiniature]]) {
        await writeFile(path.join(output, name), source, { flag: 'wx' });
        report.instrumentedFiles.push({ path: name, sha256: hash(source) });
      }
    }
    const context = await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 2 });
    const trial = { index, variant, errors: [] }; report.trials.push(trial);
    try {
      await context.addInitScript(() => {
        const contexts = new WeakMap();
        window.__gpuResults = { enabled: false, samples: [], capabilities: {}, invalidated: 0 };
        window.__measureGpu = (renderer, scene, camera, label) => {
          const result = window.__gpuResults, gl = renderer.getContext();
          let state = contexts.get(renderer);
          if (!state) {
            const ext = gl.getExtension('EXT_disjoint_timer_query_webgl2');
            state = { ext, pending: [], issued: 0 }; contexts.set(renderer, state);
            result.capabilities[label] = { supported: Boolean(ext), version: gl.getParameter(gl.VERSION) };
          }
          const ext = state.ext;
          if (ext) {
            if (gl.getParameter(ext.GPU_DISJOINT_EXT)) {
              for (const { query } of state.pending) gl.deleteQuery(query);
              result.invalidated += state.pending.length; state.pending.length = 0;
              result.samples = result.samples.filter(sample => sample.label !== label);
            }
            while (state.pending.length && gl.getQueryParameter(state.pending[0].query, gl.QUERY_RESULT_AVAILABLE)) {
              const entry = state.pending.shift(), ns = gl.getQueryParameter(entry.query, gl.QUERY_RESULT);
              result.samples.push({ label, gpuMs: ns / 1e6, cpuSubmitMs: entry.cpuSubmitMs, at: entry.at });
              gl.deleteQuery(entry.query);
            }
          }
          const at = performance.now();
          if (ext && result.enabled && state.issued < 120 && state.pending.length < 12) {
            const query = gl.createQuery(); gl.beginQuery(ext.TIME_ELAPSED_EXT, query);
            renderer.render(scene, camera);
            gl.endQuery(ext.TIME_ELAPSED_EXT);
            state.pending.push({ query, at, cpuSubmitMs: performance.now() - at }); state.issued++;
          } else renderer.render(scene, camera);
        };
      });
      await context.route('**/world.mjs', route => route.fulfill({ status: 200, contentType: 'text/javascript', body: measuredWorld }));
      await context.route('**/miniatures.mjs', route => route.fulfill({ status: 200, contentType: 'text/javascript', body: measuredMiniature }));
      const page = await context.newPage();
      page.on('pageerror', error => trial.errors.push(error.message));
      page.on('console', message => { if (message.type() === 'error') trial.errors.push(message.text()); });
      await page.goto(`http://127.0.0.1:${server.address().port}`);
      await page.waitForFunction(() => window.cityFramework?.ready, null, { timeout: 60000 });
      await page.locator('#view-select').selectOption('route-simulation-keyframes');
      await page.locator('#context [data-action=simulation]').click();
      await page.waitForTimeout(2000);
      await page.evaluate(() => { window.__gpuResults.enabled = true; });
      await page.waitForTimeout(7000);
      trial.results = await page.evaluate(() => {
        window.__gpuResults.enabled = false;
        const state = window.cityFramework.getState();
        return { ...window.__gpuResults, renderer: state.renderer, rendererDpr: state.rendererPixelRatio,
          miniatures: state.miniatures, observedAt: new Date().toISOString() };
      });
      trial.summary = Object.fromEntries(['atlas', 'inset'].map(label => {
        const values = trial.results.samples.filter(sample => sample.label === label).map(sample => sample.gpuMs).sort((a, b) => a - b);
        return [label, values.length ? { count: values.length, medianGpuMs: values[Math.floor(values.length / 2)],
          p95GpuMs: values[Math.ceil(values.length * .95) - 1], meanGpuMs: values.reduce((a, b) => a + b) / values.length } : { status: 'NO_VALID_GPU_SAMPLES' }];
      }));
      assert.deepEqual(trial.errors, []);
      await page.evaluate(() => window.cityFramework.dispose());
      if (Object.values(trial.results.capabilities).every(capability => !capability.supported)) {
        report.status = 'UNAVAILABLE'; break;
      }
    } finally { await context.close(); }
  }
  if (report.status === 'RUNNING') report.status = 'MEASURED';
} catch (error) { report.status = 'FAIL'; report.failure = error.stack; throw error; }
finally {
  await browser.close(); await new Promise(resolve => server.close(resolve));
  await writeFile(path.join(output, 'report.json'), JSON.stringify(report, null, 2), { flag: 'wx' });
}
console.log(JSON.stringify({ status: report.status, output, trials: report.trials.map(({ variant, summary, results }) => ({ variant, summary, capabilities: results.capabilities })) }));
