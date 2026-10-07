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
const artifact = process.env.FRAMEWORK_ARTIFACT_ROOT, output = process.env.FRAMEWORK_OUTPUT;
if (![artifact, output].every(value => value && path.isAbsolute(value))) throw new Error('Explicit absolute artifact and new output roots required');
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const inventory = async () => Promise.all((await readdir(artifact, { recursive: true, withFileTypes: true }))
  .filter(entry => entry.isFile()).map(entry => path.relative(artifact, path.join(entry.parentPath, entry.name))).sort()
  .map(async file => ({ path: file, sha256: hash(await readFile(path.join(artifact, file))) })));
await mkdir(output);
const report = { status: 'RUNNING', startedAt: new Date().toISOString(), artifact, files: await inventory(),
  adapterSha256: hash(await readFile(fileURLToPath(import.meta.url))), frames: [], errors: [],
  qualification: 'Read-only projected-size measurement, not a visual improvement or acceptance cycle. Actual app camera and canvas dimensions; production model factories. Bounds are geometric footprints before panel/terrain occlusion, not visible pixel counts. Detailed fixtures are measured as proposals, not claimed present in the coarse atlas.' };
await writeFile(path.join(output, 'artifact-files.json'), JSON.stringify(report.files, null, 2), { flag: 'wx' });
const server = await startServer({ root: artifact, port: 0 });
let browser;
const deadline = setTimeout(() => { report.errors.push('Six-minute measurement deadline'); void browser?.close(); }, 360000);
try {
  browser = await chromium.launch({ channel: 'msedge', headless: true, timeout: 30000 });
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 2 });
  page.setDefaultTimeout(60000);
  page.on('pageerror', error => report.errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') report.errors.push(message.text()); });
  await page.goto(`http://127.0.0.1:${server.address().port}`);
  await page.waitForFunction(() => window.cityFramework?.ready);
  for (const scenarioId of ['world-approved-overview', 'world-port-angle', 'world-reverse-installation', 'route-simulation-keyframes']) {
    await page.evaluate(scenarioId => window.cityFramework.capture({ scenarioId, time: 0,
      selectedId: scenarioId === 'world-port-angle' ? 'port-tangier' : scenarioId === 'world-reverse-installation' ? 'installation-demo-sokhna' : 'shipment-026' }), scenarioId);
    await page.waitForTimeout(250);
    const measurement = await page.evaluate(async () => {
      const THREE = await import('three'), { portModel } = await import('./world.mjs');
      const source = await fetch('./data/scene.json').then(r => r.json()), state = window.cityFramework.getState();
      const canvas = document.querySelector('#world'), rect = canvas.getBoundingClientRect(), dpr = state.rendererPixelRatio;
      const camera = new THREE.PerspectiveCamera(45, rect.width / rect.height, .1, 420);
      camera.position.fromArray(state.camera.position); camera.zoom = state.camera.zoom;
      camera.lookAt(...state.camera.target); camera.updateProjectionMatrix(); camera.updateMatrixWorld();
      const project = bounds => {
        const points = [];
        for (const x of [bounds.min.x, bounds.max.x]) for (const y of [bounds.min.y, bounds.max.y]) for (const z of [bounds.min.z, bounds.max.z])
          points.push(new THREE.Vector3(x, y, z).project(camera));
        const x = points.map(p => (p.x + 1) * rect.width * dpr / 2), y = points.map(p => (1 - p.y) * rect.height * dpr / 2);
        return { width: Math.max(...x) - Math.min(...x), height: Math.max(...y) - Math.min(...y),
          intersectsCanvas: Math.max(...x) >= 0 && Math.min(...x) <= rect.width * dpr && Math.max(...y) >= 0 && Math.min(...y) <= rect.height * dpr,
          depthValid: points.every(p => p.z >= -1 && p.z <= 1) };
      };
      const ports = source.ports.map((port, index) => {
        const tiers = [false, true].map(detail => {
          const model = portModel(port, state.worldMetrics.portModels[index], { detail }); model.updateMatrixWorld(true);
          const geometries = new Set(), materials = new Set(), fixtures = [];
          let triangles = 0, draws = 0;
          try {
            model.traverse(object => {
              if (object.geometry) geometries.add(object.geometry);
              for (const material of object.material ? (Array.isArray(object.material) ? object.material : [object.material]) : []) materials.add(material);
              if (object.isMesh) { draws++; triangles += (object.geometry.index?.count ?? object.geometry.attributes.position.count) / 3 * (object.count ?? 1); }
              if (!object.userData.assetFamily || !Array.isArray(object.userData.fixtures)) return;
              for (const fixture of object.userData.fixtures) {
                const bottom = object.localToWorld(new THREE.Vector3(...fixture.position));
                const top = object.localToWorld(new THREE.Vector3(...fixture.position).add(new THREE.Vector3(0, fixture.height, 0)));
                const a = bottom.clone().project(camera), b = top.clone().project(camera);
                fixtures.push({ family: object.userData.assetFamily, kind: fixture.kind,
                  projectedHeight: Math.hypot((a.x - b.x) * rect.width * dpr / 2, (a.y - b.y) * rect.height * dpr / 2),
                  worldHeight: bottom.distanceTo(top) });
              }
            });
            return { detail, bounds: project(new THREE.Box3().setFromObject(model)), berth: project(new THREE.Box3().setFromObject(model.userData.berth)), triangles, draws, fixtures };
          } finally {
            model.traverse(object => { if (object.isInstancedMesh) object.dispose(); });
            for (const geometry of geometries) geometry.dispose();
            for (const material of materials) material.dispose();
          }
        });
        return { id: port.id, tiers };
      });
      return { camera: state.camera, canvas: { width: rect.width, height: rect.height, dpr }, ports };
    });
    const bytes = await page.screenshot({ timeout: 20000 }), decoded = decodePng(bytes);
    assert.equal(decoded.width, 3840); assert.equal(decoded.height, 2160);
    const file = `${scenarioId}.png`;
    await writeFile(path.join(output, file), bytes, { flag: 'wx' });
    report.frames.push({ scenarioId, file, sha256: hash(bytes), ...measurement });
    await writeFile(path.join(output, `checkpoint-${report.frames.length}.json`), JSON.stringify(report, null, 2), { flag: 'wx' });
  }
  await page.evaluate(() => window.cityFramework.dispose());
  assert.deepEqual(report.errors, []); assert.deepEqual(await inventory(), report.files);
  report.status = 'MEASURED';
} catch (error) { report.status = 'FAIL'; report.errors.push(error.stack); process.exitCode = 1; }
finally {
  clearTimeout(deadline); await browser?.close();
  server.closeAllConnections(); await new Promise(resolve => server.close(resolve));
  report.completedAt = new Date().toISOString();
  await writeFile(path.join(output, 'footprints.json'), JSON.stringify(report, null, 2), { flag: 'wx' });
  console.log(JSON.stringify({ status: report.status, errors: report.errors,
    frames: report.frames.map(frame => ({ id: frame.scenarioId, ports: frame.ports.filter(p => p.tiers[0].bounds.intersectsCanvas && p.tiers[0].bounds.depthValid)
      .map(p => ({ id: p.id, width: Math.round(p.tiers[0].bounds.width), height: Math.round(p.tiers[0].bounds.height),
        lampPixels: p.tiers[1].fixtures.filter(f => f.family === 'industrial-lighting-v1').map(f => Math.round(f.projectedHeight)),
        draws: p.tiers.map(t => t.draws), triangles: p.tiers.map(t => t.triangles) })) })) }));
}
