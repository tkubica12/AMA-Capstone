import { createRequire } from 'node:module';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';

const root = 'D:\\AMA-Capstone', scratch = path.dirname(fileURLToPath(import.meta.url));
const cpuOnly = true;
const output = path.join(scratch, 'overnight-glazing-stage-profile-01');
const input = path.join(scratch, 'overnight-bridge-glazing-01');
const bindingBytes = await readFile(path.join(input, 'report.json')), binding = JSON.parse(bindingBytes);
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
assert.equal(binding.status, 'CAPTURED');
for (const file of binding.files) assert.equal(hash(await readFile(path.join(binding.artifact, file.path))), file.sha256);
const control = {}, candidate = {};

const variant=binding.variants.find(variant=>variant.id==='recessed-frames');
const world=await readFile(path.join(input,'recessed-frames','world.mjs'));
assert.equal(hash(world),variant.worldSha256);
candidate['world.mjs']=world.toString('utf8');
const probe = await readFile(path.join(scratch, 'overnight-stage-probe.mjs'), 'utf8');
const replace = (source, before, after) => {
  assert.equal(source.split(before).length, 2, `Unique replacement: ${before}`); return source.replace(before, after);
};
async function instrument(overrides) {
  let source = overrides['miniatures.mjs'] ?? await readFile(path.join(binding.artifact, 'miniatures.mjs'), 'utf8');
  source = source.replace(/\r\n/g, '\n');
  source = `import { StageProbe } from './overnight-stage-probe.mjs';\n${source}`;
  source = replace(source, '    this.metrics.contexts = 1;', `    this.metrics.contexts = 1;\n    this.stageProbe = new StageProbe(this.renderer, { gpu: ${!cpuOnly} }); window.__harborStageProbe = this.stageProbe;`);
  source = replace(source, '      this.initialize();', '      this.initialize();\n      this.stageProbe.beginFrame(now, this.time);');
  source = replace(source,
    '          if (rig.reflection.update(this.renderer, rig.scene, rig.camera, width, height)) this.metrics.reflectionRenders++;\n          this.renderer.render(rig.scene, rig.camera);',
    `          const metadata = { kind: canvas.dataset.modelKind, id: canvas.dataset.modelId, width, height };
          this.stageProbe.measure('reflection', metadata, () => {
            if (rig.reflection.update(this.renderer, rig.scene, rig.camera, width, height)) this.metrics.reflectionRenders++;
          }, true);
          this.stageProbe.measure('main', metadata, () => this.renderer.render(rig.scene, rig.camera), true);`);
  source = replace(source,
    '          context.clearRect(0, 0, width, height);\n          context.drawImage(this.renderer.domElement, 0, this.renderer.domElement.height - y - height, width, height, 0, 0, width, height);',
    `          this.stageProbe.measure('copy', { kind: canvas.dataset.modelKind, id: canvas.dataset.modelId, width, height }, () => {
            context.clearRect(0, 0, width, height);
            context.drawImage(this.renderer.domElement, 0, this.renderer.domElement.height - y - height, width, height, 0, 0, width, height);
          });`);
  source = replace(source, '      this.metrics.frames.push({ at: now, time: this.time, count: sizes.length });', '      this.stageProbe.endFrame();\n      this.metrics.frames.push({ at: now, time: this.time, count: sizes.length });');
  source = replace(source, '    return { ...this.metrics, available:', '    return { ...this.metrics, stageProfile: this.stageProbe?.snapshot(), available:');
  source = replace(source, '    this.scenes.clear(); this.entries.clear();', '    this.stageProbe?.dispose();\n    this.scenes.clear(); this.entries.clear();');
  return { ...overrides, 'miniatures.mjs': source, 'overnight-stage-probe.mjs': probe };
}
const variants = { control, candidate, 'control-timed': await instrument(control), 'candidate-timed': await instrument(candidate) };
await mkdir(output, { recursive: false });
const report = { scope: 'Installation-only source09 versus framed-glazing component. Follow-up attribution of adverse installation cadence from independent12trialABBA. Balanced uninstrumented/CPU-stage observations, not a search for a passing performance score. GPU queries deliberately disabled; pixel noninterference checked separately afterward.', status: 'RUNNING', gpuQueriesRequested: !cpuOnly, startedAt: new Date().toISOString(), launch: { channel: 'msedge', headless: true },
  input: { file: path.join(input, 'report.json'), sha256: hash(bindingBytes) }, base: { root: binding.artifact, files: binding.files }, variants: {}, trials: [], errors: [],
  limitations: ['CPU submission and copy timings include host scheduling and GPU waits; these are not pure CPU compute.',
    'GL elapsed queries cannot attribute cross-context 2D/compositor GPU work; copy timing is host-observed.',
    'Balanced instrumented/uninstrumented observations expose gross observer effects, but shared-host order is not a causal control.',
    'No screenshot, video recording or forced browser/driver flags during moving measurements. No visual approval or promotion.'] };
for (const [id, overrides] of Object.entries(variants)) {
  const folder = path.join(output, id); await mkdir(folder);
  const files = new Map(binding.files.map(file => [file.path, file.sha256])), sources = [];
  for (const [file, source] of Object.entries(overrides)) {
    await writeFile(path.join(folder, file), source, { flag: 'wx' });
    sources.push({ file, sha256: hash(source) }); files.set(file, hash(source));
  }
  const effective = [...files].map(([path, sha256]) => ({ path, sha256 })).sort((a, b) => a.path.localeCompare(b.path));
  await writeFile(path.join(folder, 'effective-artifact-files.json'), JSON.stringify(effective, null, 2), { flag: 'wx' });
  report.variants[id] = { sources, files: effective };
}
await writeFile(path.join(output, 'profile-adapter.mjs'), await readFile(fileURLToPath(import.meta.url)), { flag: 'wx' });
await writeFile(path.join(output, 'probe-tests.mjs'), await readFile(path.join(scratch, 'overnight-stage-probe.test.mjs')), { flag: 'wx' });
const require = createRequire(path.join(root, 'tools', 'ui-framework-tools', 'package.json'));
const { chromium } = require('@playwright/test');
const { startServer } = await import(pathToFileURL(path.join(root, 'tools', 'ui-framework-tools', 'scripts', 'server.mjs')));
const summary = values => {
  if (!values.length) return { samples: 0 };
  const sorted = [...values].sort((a, b) => a - b);
  return { samples: sorted.length, p50: sorted[Math.floor(sorted.length * .5)], p95: sorted[Math.floor(sorted.length * .95)], max: sorted.at(-1), mean: sorted.reduce((a, b) => a + b, 0) / sorted.length };
};
const browser = await chromium.launch(report.launch); report.browserVersion = browser.version();
try {
  for (const [index, variant] of ['control', 'candidate', 'candidate-timed', 'control-timed', 'control-timed', 'candidate-timed', 'candidate', 'control'].entries()) {
    const server = await startServer({ root: binding.artifact, port: 0 });
    const context = await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 2 });
    try {
      for (const [file, source] of Object.entries(variants[variant]))
        await context.route(`**/${file}`, route => route.fulfill({ contentType: 'text/javascript', body: source }));
      const page = await context.newPage();
      page.on('pageerror', error => report.errors.push(`${index}: ${error.message}`));
      page.on('console', message => { if (message.type() === 'error') report.errors.push(`${index}: ${message.text()}`); });
      const startup = performance.now(); await page.goto(`http://127.0.0.1:${server.address().port}`);
      await page.waitForFunction(() => window.cityFramework?.ready, null, { timeout: 60000 });
      const readyMilliseconds = performance.now() - startup;
      for (const scenario of ['world-reverse-installation']) {
        await page.locator('#view-select').selectOption(scenario);
        if (scenario === 'route-simulation-keyframes') await page.locator('#context [data-action=simulation]').click();
        if (scenario === 'presentation-evidence-journey') await page.locator('#context [data-action=pause]').click();
        await page.waitForTimeout(1800);
        const before = await page.evaluate(() => window.cityFramework.getState());
        assert.equal(before.miniatures.paused, false); assert.equal(before.miniatures.reduced, false);
        const browserFrames = await page.evaluate(() => new Promise(resolve => {
          const frames = [], start = performance.now();
          const tick = time => { frames.push(time); if (time - start < 5000) requestAnimationFrame(tick); else resolve(frames); };
          requestAnimationFrame(tick);
        }));
        await page.waitForTimeout(350);
        const after = await page.evaluate(() => window.cityFramework.getState());
        const within = value => value.at >= browserFrames[0] && value.at <= browserFrames.at(-1);
        assert.ok(after.miniatures.renders > before.miniatures.renders); assert.ok(after.miniatures.time > before.miniatures.time);
        assert.deepEqual(after.miniatures.errors, []);
        const frames = after.miniatures.frames.filter(within), atlasRenders = after.worldMetrics.renders.filter(within);
        if (scenario === 'route-simulation-keyframes') assert.ok(atlasRenders.length > 20);
        if (scenario === 'presentation-evidence-journey') assert.equal(atlasRenders.length, 0);
        const profile = after.miniatures.stageProfile, stages = profile?.records.filter(within) ?? [];
        const stageSummary = {};
        for (const stage of ['reflection', 'main', 'copy']) {
          const records = stages.filter(record => record.stage === stage);
          stageSummary[stage] = { cpu: summary(records.map(record => record.cpuMs)), gpu: summary(records.filter(record => record.gpuStatus === 'RESOLVED').map(record => record.gpuMs)),
            calls: summary(records.map(record => record.calls)), pixels: summary(records.map(record => record.width * record.height)),
            gpuStatuses: Object.fromEntries([...new Set(records.map(record => record.gpuStatus))].map(status => [status, records.filter(record => record.gpuStatus === status).length])) };
        }
        report.trials.push({ index, variant, scenario, readyMilliseconds, viewport: [1920, 1080], dpr: 2, renderer: after.renderer,
          browserFrames, frames, atlasRenders, stages, profile: profile ? { ...profile, records: undefined, frames: profile.frames.filter(within) } : null,
          activeModels: after.miniatures.visible, backingSize: after.miniatures.backingSize, batches: after.miniatures.batches,
          browser: summary(browserFrames.slice(1).map((value, i) => value - browserFrames[i])),
          miniature: summary(frames.slice(1).map((value, i) => value.at - frames[i].at)),
          frameCpu: summary(profile?.frames.filter(within).map(frame => frame.cpuMs) ?? []), stageSummary });
      }
      await page.evaluate(() => window.cityFramework.dispose());
      if (variant.endsWith('-timed')) {
        const disposed = await page.evaluate(() => window.__harborStageProbe.snapshot());
        assert.equal(disposed.pending, 0); assert.equal(disposed.created, disposed.deleted); assert.equal(disposed.disposed, true);
        report.trials.at(-1).queryDisposal = { created: disposed.created, deleted: disposed.deleted, pending: disposed.pending };
      }
    } finally { await context.close(); await new Promise(resolve => server.close(resolve)); }
  }
  assert.deepEqual(report.errors, []); report.status = 'MEASURED';
} catch (error) { report.status = 'FAIL'; report.failure = error.stack; throw error; }
finally {
  await browser.close(); report.completedAt = new Date().toISOString();
  await writeFile(path.join(output, 'report.json'), JSON.stringify(report, null, 2), { flag: 'wx' });
}
console.log(JSON.stringify({ output, status: report.status, trials: report.trials.map(({ variant, scenario, browser, frameCpu, stageSummary, profile }) =>
  ({ variant, scenario, browserP95: browser.p95, frameCpuP95: frameCpu.p95,
    stages: Object.fromEntries(Object.entries(stageSummary).map(([stage, data]) => [stage, { cpuMean: data.cpu.mean, gpuMean: data.gpu.mean, callsMean: data.calls.mean }])),
    gpuSupported: profile?.supported, skipped: profile?.skipped, disjointPolls: profile?.disjointPolls })) }));
