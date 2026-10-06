import { createRequire } from 'node:module';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';

const root = 'D:\\AMA-Capstone', scratch = path.dirname(fileURLToPath(import.meta.url));
execFileSync('python', [path.join(scratch, 'overnight-primitive-ray-points.py')], { stdio: 'inherit' });
const points = JSON.parse(await readFile(path.join(scratch, 'overnight-primitive-ray-points-01.json')));
const input = path.join(scratch, 'overnight-primitive-batching-02');
const binding = JSON.parse(await readFile(path.join(input, 'report.json')));
const output = path.join(scratch, 'overnight-primitive-rays-01');
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
await mkdir(output, { recursive: false });
const report = { status: 'RUNNING', startedAt: new Date().toISOString(), input,
  inputReportSha256: hash(await readFile(path.join(input, 'report.json'))), frames: [], errors: [],
  scope: 'Center and quarter-pixel neighborhood surface-ray attribution after exact frozen image reproduction. CPU intersection localization does not prove the GPU arithmetic cause or harmlessness of pixel differences.' };
const { chromium } = createRequire(path.join(root, 'tools', 'ui-framework-tools', 'package.json'))('@playwright/test');
const { startServer } = await import(pathToFileURL(path.join(root, 'tools', 'ui-framework-tools', 'scripts', 'server.mjs')));
const server = await startServer({ root: binding.artifact, port: 0 });
let browser;
try {
  browser = await chromium.launch({ channel: 'msedge', headless: true });
  report.browserVersion = browser.version();
  for (const variant of ['control', 'combined']) {
    const world = await readFile(path.join(input, variant, 'world.mjs'), 'utf8');
    assert.equal(hash(world), binding.variants.find(item => item.id === variant).worldSha256);
    const context = await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 2 });
    try {
      await context.route('**/world.mjs', route => route.fulfill({ contentType: 'text/javascript', body: world }));
      const page = await context.newPage();
      page.on('pageerror', error => report.errors.push(error.message));
      page.on('console', message => { if (message.type() === 'error') report.errors.push(message.text()); });
      await page.goto(`http://127.0.0.1:${server.address().port}`); await page.waitForFunction(() => window.cityFramework?.ready);
      await page.evaluate(async () => {
        const { MiniatureViews } = await import('./miniatures.mjs'), original = MiniatureViews.prototype.render;
        MiniatureViews.prototype.render = function (...args) { window.rayViews = this; return original.apply(this, args); };
      });
      for (const item of points) {
        const story = item.scene === 'story', selector = story ? '#story-spatial-context canvas' : '#workspace canvas[data-model-kind=port]';
        await page.evaluate(frame => window.cityFramework.capture(frame), {
          scenarioId: story ? 'presentation-evidence-journey' : 'world-reverse-installation',
          selectedId: story ? 'shipment-026' : 'installation-demo-sokhna', time: item.time,
        });
        await page.waitForTimeout(250);
        const bytes = Buffer.from((await page.locator(selector).evaluate(canvas => canvas.toDataURL('image/png'))).split(',')[1], 'base64');
        assert.equal(hash(bytes), variant === 'control' ? item.controlSha256 : item.candidateSha256);
        const file = `${variant}-${item.file}`;
        await writeFile(path.join(output, file), bytes, { flag: 'wx' });
        const attribution = await page.evaluate(async ({ selector, points }) => {
          const THREE = await import('three'), views = window.rayViews, canvas = document.querySelector(selector);
          const entry = views.entries.get(canvas), rig = views.scenes.get(`${canvas.dataset.modelKind}:${canvas.dataset.modelId}`);
          const pose = entry.camera, camera = rig.camera.clone();
          camera.fov = pose.fov; camera.aspect = pose.aspect; camera.zoom = pose.zoom;
          camera.position.fromArray(pose.position); camera.lookAt(new THREE.Vector3(...pose.target));
          if (pose.view?.enabled) camera.setViewOffset(pose.view.fullWidth, pose.view.fullHeight, pose.view.offsetX, pose.view.offsetY, pose.view.width, pose.view.height);
          else { camera.clearViewOffset(); camera.updateProjectionMatrix(); }
          camera.updateMatrixWorld(true); rig.scene.updateMatrixWorld(true);
          const meshes = []; rig.scene.traverseVisible(object => { if (object.isMesh && camera.layers.test(object.layers)) meshes.push(object); });
          return points.map(point => ({
            ...point, samples: [[0, 0], [-.25, -.25], [.25, -.25], [-.25, .25], [.25, .25]].map(offset => {
              const ray = new THREE.Raycaster();
              ray.setFromCamera(new THREE.Vector2((point.xy[0] + .5 + offset[0]) / canvas.width * 2 - 1,
                1 - (point.xy[1] + .5 + offset[1]) / canvas.height * 2), camera);
              const hit = ray.intersectObjects(meshes, false)[0];
              return { offset, hit: hit ? { name: hit.object.name, type: hit.object.geometry.type,
                color: hit.object.material.color?.getHexString(), instance: hit.instanceId ?? null,
                triangle: hit.faceIndex, point: hit.point.toArray(), distance: hit.distance } : null };
            }),
          }));
        }, { selector, points: item.points });
        report.frames.push({ variant, file, sha256: hash(bytes), scene: item.scene, time: item.time, attribution });
      }
      await page.evaluate(() => window.cityFramework.dispose());
    } finally { await context.close(); }
  }
  assert.deepEqual(report.errors, []); report.status = 'ATTRIBUTED';
} catch (error) { report.status = 'FAIL'; report.failure = error.stack; throw error; }
finally {
  await browser?.close(); await new Promise(resolve => server.close(resolve));
  report.completedAt = new Date().toISOString();
  await writeFile(path.join(output, 'report.json'), JSON.stringify(report, null, 2) + '\n', { flag: 'wx' });
}
console.log(JSON.stringify({ status: report.status, output, frames: report.frames.map(frame => {
  const hits = {};
  for (const point of frame.attribution) for (const sample of point.samples) {
    const key = sample.hit ? `${sample.hit.type}/${sample.hit.color}` : 'background';
    hits[key] = (hits[key] ?? 0) + 1;
  }
  return { variant: frame.variant, scene: frame.scene, time: frame.time, changedPixels: frame.attribution.length, hits };
}) }));
