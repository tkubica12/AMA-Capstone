import { cp, mkdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const root = 'D:\\AMA-Capstone', scratch = path.dirname(fileURLToPath(import.meta.url));
const base = path.join(scratch, 'overnight-10-bridge-glazing-03');
const prototype = path.join(scratch, 'overnight-atlas-disposal-01', '10-explicit-disposal');
const artifact = path.join(scratch, 'overnight-12-atlas-disposal-01'), output = path.join(scratch, 'overnight-12-package-01');
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const files = JSON.parse(await readFile(path.join(prototype, 'effective-artifact-files.json')));
for (const file of files) assert.equal(hash(await readFile(path.join(file.path === 'world.mjs' ? prototype : base, file.path))), file.sha256);
await mkdir(output, { recursive: false });
await cp(base, artifact, { recursive: true, errorOnExist: true, force: false });
await cp(path.join(prototype, 'world.mjs'), path.join(artifact, 'world.mjs'));
const parent = await readFile(path.join(artifact, 'build.json'));
await writeFile(path.join(output, 'parent-build.json'), parent, { flag: 'wx' });
await writeFile(path.join(artifact, 'build.json'), JSON.stringify({
  ...JSON.parse(parent), builtAt: new Date().toISOString(), status: 'supplemental-candidate-not-human-accepted',
  assembly: { method: 'Source10 plus explicit atlas instance and sun-shadow disposal. No shared-metal or torus batching.',
    parentBuildSha256: hash(parent), diagnosticReportSha256: hash(await readFile(path.join(scratch, 'overnight-atlas-disposal-01', 'report.json'))) },
}, null, 2) + '\n');
const manifest = [];
for (const file of files) manifest.push({ path: file.path, sha256: hash(await readFile(path.join(artifact, file.path))) });
assert.deepEqual(manifest.filter(file => file.sha256 !== files.find(expected => expected.path === file.path).sha256).map(file => file.path), ['build.json']);
await writeFile(path.join(output, 'artifact-files.json'), JSON.stringify(manifest, null, 2) + '\n', { flag: 'wx' });
await cp(fileURLToPath(import.meta.url), path.join(output, 'integration-adapter.mjs'), { errorOnExist: true, force: false });
const fixture = await readFile(path.join(scratch, 'overnight-atlas-disposal.mjs'), 'utf8');
const start = fixture.indexOf('          const result = await page.evaluate(() => {');
const end = fixture.indexOf('          assert.ok(result.before.buffers > 0);');
assert.ok(start > 0 && end > start);
const body = fixture.slice(start, end).replace('await page.evaluate', 'await atlasPage.evaluate');
const check = `  report.checks.atlasGPUResources = await (async () => {
    const atlasContext = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
    try {
      const atlasPage = await atlasContext.newPage(); observe(atlasPage);
      await atlasPage.goto(url);
      await atlasPage.waitForFunction(() => window.cityFramework?.ready, null, { timeout: 60000 });
      await atlasPage.evaluate(async () => {
        const { SpatialViewport } = await import('./world.mjs'), original = SpatialViewport.prototype.render;
        SpatialViewport.prototype.render = function (...args) { window.disposalAtlas = this; return original.apply(this, args); };
        window.cityFramework.capture({ scenarioId: 'route-simulation-keyframes', selectedId: 'shipment-026', time: 0 });
      });
      await atlasPage.waitForFunction(() => !!window.disposalAtlas);
${body}
      assert.ok(result.before.buffers > 0); assert.equal(result.trackedBuffers, result.instances);
      assert.equal(result.before.shadowTexture, true); assert.equal(result.contextLost, false);
      assert.equal(result.disposed, true); assert.equal(result.rendererDisposed, true); assert.equal(result.listeners, 0);
      assert.equal(result.after.buffers, 0); assert.equal(result.after.shadowTexture, false);
      assert.deepEqual(result.repeat, result.after);
      return result;
    } finally { await atlasContext.close(); }
  })();
`;
await writeFile(path.join(output, 'atlas-check.txt'), check, { flag: 'wx' });
let preview = await readFile(path.join(scratch, 'overnight-preview-check-10.mjs'), 'utf8');
const anchor = '  report.checks.instanceGPUResources = instanceResources;';
assert.equal(preview.split(anchor).length, 2); preview = preview.replace(anchor, anchor + '\n' + check);
const previewFile = path.join(scratch, 'overnight-preview-check-12.mjs');
await writeFile(previewFile, preview, { flag: 'wx' });
for (const [script, target] of [
  [previewFile, 'overnight-12-preview'],
  [path.join(root, 'apps', 'carbon-harbor', 'scripts', 'snapshot-capture.mjs'), 'overnight-12-captures'],
  [path.join(root, 'apps', 'carbon-harbor', 'scripts', 'smoke.mjs'), 'overnight-12-smoke'],
]) {
  console.log(`Running ${path.basename(script)} into ${target}`);
  execFileSync(process.execPath, [script], { stdio: 'inherit',
    env: { ...process.env, FRAMEWORK_ARTIFACT_ROOT: artifact, FRAMEWORK_OUTPUT: path.join(scratch, target) } });
}
console.log(JSON.stringify({ status: 'INTEGRATION_CAPTURED', artifact, files: manifest.length }));
