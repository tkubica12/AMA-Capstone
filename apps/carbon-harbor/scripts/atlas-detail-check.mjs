import { createRequire } from 'node:module';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { startServer } from '../../../tools/ui-framework-tools/scripts/server.mjs';
import { decodePng } from './png.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const { chromium } = createRequire(path.join(root, 'tools', 'ui-framework-tools', 'package.json'))('@playwright/test');
const control = process.env.FRAMEWORK_DIAGNOSTIC_CONTROL, candidate = process.env.FRAMEWORK_ARTIFACT_ROOT, output = process.env.FRAMEWORK_OUTPUT;
if (![control, candidate, output].every(value => value && path.isAbsolute(value))) throw new Error('Explicit absolute control, candidate and new output roots required');
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const inventory = async root => Promise.all((await readdir(root, { recursive: true, withFileTypes: true })).filter(entry => entry.isFile())
  .map(entry => path.relative(root, path.join(entry.parentPath, entry.name))).sort()
  .map(async file => ({ path: file, sha256: hash(await readFile(path.join(root, file))) })));
const scenarios = ['world-approved-overview', 'world-port-angle', 'world-reverse-installation', 'route-simulation-keyframes'];
await mkdir(output);
const report = { status: 'RUNNING', startedAt: new Date().toISOString(), variants: [], failures: [],
  adapterSha256: hash(await readFile(fileURLToPath(import.meta.url))),
  qualification: 'Supplemental atlas detail candidate only; frozen cameras/time/nativeDPR2. Exact repeated screenshots and unchanged overview required. No waiver of existing Story or integrated acceptance failures.' };
let checkpoint = 0, browser;
const persist = async () => writeFile(path.join(output, `checkpoint-${++checkpoint}.json`), JSON.stringify(report, null, 2), { flag: 'wx' });
const deadline = setTimeout(() => { report.failures.push('Eight-minute deadline'); void browser?.close(); }, 480000);
try {
  for (const [id, artifact] of [['control', control], ['candidate', candidate]]) {
    const folder = path.join(output, id); await mkdir(folder);
    const record = { id, files: await inventory(artifact), frames: [], errors: [] }; report.variants.push(record);
    await persist();
    const server = await startServer({ root: artifact, port: 0 });
    try {
      browser = await chromium.launch({ channel: 'msedge', headless: true, timeout: 30000 });
      const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 2 });
      page.setDefaultTimeout(60000);
      page.on('pageerror', error => record.errors.push(error.message));
      page.on('console', message => { if (message.type() === 'error') record.errors.push(message.text()); });
      await page.goto(`http://127.0.0.1:${server.address().port}`);
      await page.waitForFunction(() => window.cityFramework?.ready);
      for (const scenarioId of scenarios) {
        const selectedId = scenarioId === 'world-port-angle' ? 'port-tangier' : scenarioId === 'world-reverse-installation' ? 'installation-demo-sokhna' : 'shipment-026';
        const frame = { scenarioId, selectedId, time: 0 };
        const pair = [];
        for (let repeat = 0; repeat < 2; repeat++) {
          await page.evaluate(async frame => { await document.fonts.ready; await window.cityFramework.capture(frame); }, frame);
          await page.waitForTimeout(500);
          const state = await page.evaluate(() => window.cityFramework.getState());
          assert.equal(state.time, 0); assert.equal(state.selectedId, selectedId); assert.deepEqual(state.miniatures.errors, []);
          const bytes = await page.screenshot({ timeout: 20000 }), decoded = decodePng(bytes);
          assert.equal(decoded.width, 3840); assert.equal(decoded.height, 2160);
          const file = `${scenarioId}${repeat ? '-repeat' : ''}.png`;
          await writeFile(path.join(folder, file), bytes, { flag: 'wx' });
          pair.push({ file, sha256: hash(bytes), pixelSha256: hash(decoded.pixels), camera: state.camera, miniatureCameras: state.miniatures.cameras,
            portDetail: state.worldMetrics.portDetail ?? null, triangles: state.triangles });
          record.frames.push(pair.at(-1)); await persist();
        }
        if (pair[0].pixelSha256 !== pair[1].pixelSha256) report.failures.push(`${id}/${scenarioId} repeat mismatch`);
      }
      if (id === 'candidate') {
        record.behavior = await page.evaluate(async () => {
          window.cityFramework.dispose();
          const THREE = await import('three'), { SpatialViewport } = await import('./world.mjs'), { decodeTerrain } = await import('./terrain-data.mjs');
          const [scene, land, terrain, waterways] = await Promise.all([
            fetch('./data/scene.json').then(r => r.json()), fetch('./data/land.json').then(r => r.json()),
            fetch('./data/terrain.bin').then(r => r.arrayBuffer()), fetch('./data/waterways.json').then(r => r.json()),
          ]);
          const canvas = document.createElement('canvas'); document.querySelector('#world').replaceWith(canvas);
          const picks = [], world = new SpatialViewport(canvas, scene, land, decodeTerrain(terrain),
            { select: id => picks.push(id), cameraChanged() {}, labelsChanged() {}, reducedMotion: () => false }, waterways);
          const require = (condition, message) => { if (!condition) throw new Error(message); };
          const equal = (a, b, message) => require(JSON.stringify(a) === JSON.stringify(b), message);
          const geometrySignature = object => {
            const records = [];
            object.updateMatrixWorld(true); object.traverse(node => {
              if (!node.isMesh) return;
              records.push({ name: node.name, matrix: node.matrixWorld.elements, instances: node.instanceMatrix ? Array.from(node.instanceMatrix.array) : null,
                index: node.geometry.index ? Array.from(node.geometry.index.array) : null,
                attributes: Object.fromEntries(Object.entries(node.geometry.attributes).map(([name, attribute]) => [name, Array.from(attribute.array)])) });
            });
            return records;
          };
          const checks = [];
          let result;
          try {
            const overview = scene.cameraConventions.presets.overview;
            for (let index = 0; index < scene.ports.length; index++) {
              const port = scene.ports[index], levels = world.portLevels[index], anchor = world.portAnchor(port.id);
              world.setPose({ position: [anchor[0] + 4, anchor[1] + 5, anchor[2] + 6], target: anchor, zoom: 1 });
              world.render(performance.now());
              require(levels.tier === 'detail', `Close ${port.id} must use detail`);
              equal(world.portAnchor(port.id), anchor, 'Tier switch moved geographic anchor');
              equal(geometrySignature(levels.coarse.userData.berth), geometrySignature(levels.detail.userData.berth), 'Tier switch changed vessel');
              equal(levels.coarse.userData.bulkTransfer, levels.detail.userData.bulkTransfer, 'Tier switch changed transfer socket');
              equal(geometrySignature(levels.coarse.getObjectByName('berth-contact-assembly')), geometrySignature(levels.detail.getObjectByName('berth-contact-assembly')), 'Tier switch changed berth hardware');
              world.setSelection(port.id);
              equal(levels.coarse.userData.ring.material.color.toArray(), levels.detail.userData.ring.material.color.toArray(), 'Selection not synchronized');
              const rect = world.projectBounds(world.portBounds[index]), before = picks.length;
              for (let row = 1; row < 8 && picks.length === before; row++) for (let column = 1; column < 8 && picks.length === before; column++)
                world.pick(rect.left + (rect.right - rect.left) * column / 8, rect.top + (rect.bottom - rect.top) * row / 8);
              require(picks.at(-1) === port.id && picks.length > before, `Detailed ${port.id} cannot be picked`);
              const allocated = levels.detail;
              for (let repeat = 0; repeat < 3; repeat++) {
                world.setPose(overview); world.render(performance.now());
                require(levels.tier === 'coarse', 'Overview must use coarse');
                world.setPose({ position: [anchor[0] + 4, anchor[1] + 5, anchor[2] + 6], target: anchor, zoom: 1 }); world.render(performance.now());
                require(levels.detail === allocated, 'LOD crossing allocated another model');
              }
              checks.push({ id: port.id, stableAnchor: true, stableVessel: true, stableTransfer: true, stableHardware: true, pick: picks.at(-1), cacheReused: true });
            }
            require(world.metrics.portDetail.allocations === 5, 'At most one alternate per port');
            const disposal = { geometry: 0, material: 0, instance: 0 }, geometries = new Set(), materials = new Set(), instances = new Set();
            for (const levels of world.portLevels) for (const model of [levels.coarse, levels.detail]) model.traverse(object => {
              if (object.geometry) geometries.add(object.geometry);
              for (const m of object.material ? (Array.isArray(object.material) ? object.material : [object.material]) : []) materials.add(m);
              if (object.isInstancedMesh) instances.add(object);
            });
            for (const geometry of geometries) geometry.addEventListener('dispose', () => disposal.geometry++);
            for (const material of materials) material.addEventListener('dispose', () => disposal.material++);
            for (const instance of instances) instance.addEventListener('dispose', () => disposal.instance++);
            world.dispose(); world.dispose();
            equal(disposal, { geometry: geometries.size, material: materials.size, instance: instances.size }, 'Cached tiers not disposed exactly once');
            result = { checks, allocations: world.metrics.portDetail.allocations, switches: world.metrics.portDetail.switches, disposal };
          } finally { world.dispose(); }
          return result;
        });
        await persist();
      } else await page.evaluate(() => window.cityFramework.dispose());
      assert.deepEqual(record.errors, []); assert.deepEqual(await inventory(artifact), record.files);
    } finally {
      await browser?.close(); browser = null;
      server.closeAllConnections(); await new Promise(resolve => server.close(resolve));
    }
  }
  const [a, b] = report.variants;
  assert.equal(a.frames[0].pixelSha256, b.frames[0].pixelSha256, 'Regional overview must remain exact');
  for (let index = 0; index < a.frames.length; index++) {
    assert.deepEqual(a.frames[index].camera, b.frames[index].camera);
    assert.deepEqual(a.frames[index].miniatureCameras, b.frames[index].miniatureCameras);
  }
  assert.ok(b.frames[0].portDetail.ports.every(port => port.tier === 'coarse'));
  assert.ok(b.frames.find(frame => frame.file === 'world-port-angle.png').portDetail.ports.some(port => port.tier === 'detail'));
  report.status = report.failures.length ? 'FAIL' : 'PASS';
} catch (error) { report.status = 'FAIL'; report.failures.push(error.stack); process.exitCode = 1; }
finally {
  clearTimeout(deadline);
  report.completedAt = new Date().toISOString();
  await writeFile(path.join(output, 'diagnostic.json'), JSON.stringify(report, null, 2), { flag: 'wx' });
  console.log(JSON.stringify({ status: report.status, frames: report.variants.reduce((sum, v) => sum + v.frames.length, 0),
    behavior: report.variants.find(v => v.id === 'candidate')?.behavior, failures: report.failures }));
}
if (report.status === 'FAIL') process.exitCode = 1;
