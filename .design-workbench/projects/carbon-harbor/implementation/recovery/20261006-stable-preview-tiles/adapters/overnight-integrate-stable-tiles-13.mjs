import { readFile, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const root = 'D:\\AMA-Capstone', scratch = path.dirname(fileURLToPath(import.meta.url));
const artifact = path.join(scratch, 'overnight-13-stable-tiles-01');
const files = JSON.parse(await readFile(path.join(scratch, 'overnight-13-package-01', 'artifact-files.json')));
for (const file of files) assert.equal(createHash('sha256').update(await readFile(path.join(artifact, file.path))).digest('hex'), file.sha256);
let body = await readFile(path.join(scratch, 'overnight-preview-tile-phase.mjs'), 'utf8');
body = body.slice(body.indexOf('    const result = await page.evaluate(mode => {'), body.indexOf("    const bytes = Buffer.from(result.image.split(',')[1]"));
assert.ok(body.includes('}, mode);'));
body = body.replace('await page.evaluate(mode => {', 'await tilePage.evaluate(({ mode, time }) => {')
  .replace('views.time = 0;', 'views.time = time;').replace('}, mode);', '}, { mode, time });');
const check = `  report.checks.stablePreviewTiles = [];
  for (const dpr of [1, 2]) {
    const tileContext = await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: dpr });
    try {
      const tilePage = await tileContext.newPage(); observe(tilePage);
      await tilePage.goto(url);
      await tilePage.waitForFunction(() => window.cityFramework?.ready, null, { timeout: 60000 });
      await tilePage.evaluate(async () => {
        const { MiniatureViews } = await import('./miniatures.mjs'), render = MiniatureViews.prototype.render;
        MiniatureViews.prototype.render = function (...args) { window.phaseViews = this; return render.apply(this, args); };
        window.cityFramework.capture({ scenarioId: 'route-simulation-keyframes', selectedId: 'shipment-026', time: 0,
          camera: { position: [48, 45, 34], target: [20, 0, 1], zoom: 1.25 } });
      });
      await tilePage.waitForFunction(() => window.phaseViews?.state().visible === 4);
      await tilePage.waitForTimeout(250);
      for (const limited of [false, true]) {
        if (limited) await tilePage.evaluate(height => { window.phaseViews.limits.height = height; }, 250 * dpr);
        const frames = [];
        for (const [index, time] of [0, 12, 0].entries()) for (const mode of ['all', 'inspector']) {
${body}
          const bytes = Buffer.from(result.image.split(',')[1], 'base64');
          const file = \`stable-tiles-dpr\${dpr}-limited\${limited}-\${index}-\${mode}.png\`;
          await writeFile(path.join(output, file), bytes, { flag: 'wx' }); delete result.image;
          frames.push({ mode, time, file, sha256: createHash('sha256').update(bytes).digest('hex'), ...result });
        }
        for (let index = 0; index < frames.length; index += 2) {
          assert.equal(frames[index].sha256, frames[index + 1].sha256);
          assert.deepEqual(frames[index].camera, frames[index + 1].camera);
          assert.deepEqual(frames[index].backing, frames[index + 1].backing);
          assert.equal(frames[index].calls.filter(call => !call.target).length, 4);
          assert.equal(frames[index + 1].calls.filter(call => !call.target).length, 1);
        }
        assert.equal(frames[0].sha256, frames[4].sha256); assert.notEqual(frames[0].sha256, frames[2].sha256);
        report.checks.stablePreviewTiles.push({ dpr, limited, frames });
      }
      await tilePage.evaluate(() => window.cityFramework.dispose());
    } finally { await tileContext.close(); }
  }
`;
await writeFile(path.join(scratch, 'overnight-13-package-01', 'stable-tiles-check.txt'), check, { flag: 'wx' });
let preview = await readFile(path.join(scratch, 'overnight-preview-check-12.mjs'), 'utf8');
const anchor = '  const planeGuard = await page.evaluate(async () => {';
assert.equal(preview.split(anchor).length, 2); preview = preview.replace(anchor, check + '\n' + anchor);
const previewFile = path.join(scratch, 'overnight-preview-check-13.mjs');
await writeFile(previewFile, preview, { flag: 'wx' });
for (const [script, target] of [
  [previewFile, 'overnight-13-preview'],
  [path.join(root, 'apps', 'carbon-harbor', 'scripts', 'snapshot-capture.mjs'), 'overnight-13-captures'],
  [path.join(root, 'apps', 'carbon-harbor', 'scripts', 'smoke.mjs'), 'overnight-13-smoke'],
]) {
  console.log(`Running ${path.basename(script)} into ${target}`);
  execFileSync(process.execPath, [script], { stdio: 'inherit',
    env: { ...process.env, FRAMEWORK_ARTIFACT_ROOT: artifact, FRAMEWORK_OUTPUT: path.join(scratch, target) } });
}
console.log(JSON.stringify({ status: 'INTEGRATION_CAPTURED', artifact, files: files.length }));
