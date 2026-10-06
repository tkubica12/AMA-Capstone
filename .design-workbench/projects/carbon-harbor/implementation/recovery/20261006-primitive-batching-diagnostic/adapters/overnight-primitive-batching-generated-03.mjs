import { createRequire } from 'node:module';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';

const root = 'D:\\AMA-Capstone', scratch = path.dirname(fileURLToPath(import.meta.url));
const artifact = path.join(scratch, 'overnight-10-bridge-glazing-03'), output = path.join(scratch, 'overnight-primitive-batching-03');
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const files = JSON.parse(await readFile(path.join(scratch, 'overnight-10-package-03', 'artifact-files.json')));
for (const file of files) assert.equal(hash(await readFile(path.join(artifact, file.path))), file.sha256);
const original = await readFile(path.join(artifact, 'world.mjs'), 'utf8');
const replace = (source, before, after) => {
  assert.equal(source.split(before).length, 2, before); return source.replace(before, after);
};
const tori = source => replace(source, "geometryTypes = ['BoxGeometry', 'CylinderGeometry']",
  "geometryTypes = ['BoxGeometry', 'CylinderGeometry', 'TorusGeometry']");
const start = original.indexOf('export function vessel('), end = original.indexOf('const paleMetal =');
const body = original.slice(start, end);
assert.equal(body.split('paleMetal()').length, 3);
const sharedBody = body.replaceAll('paleMetal()', 'silver')
  .replace('  const group = new THREE.Group();', '  const group = new THREE.Group(), silver = paleMetal();');
const shared = original.slice(0, start) + sharedBody + original.slice(end);
const combined = replace(tori(shared), "if (first.geometry.type === 'PlaneGeometry') {",
  "if (['PlaneGeometry', 'TorusGeometry'].includes(first.geometry.type)) {");
const variants = [['control', original], ['combined', combined]];
const cases = [
  { id: 'installation', scenarioId: 'world-reverse-installation', selectedId: 'installation-demo-sokhna', selector: '#workspace canvas[data-model-kind=port]' },
  { id: 'story', scenarioId: 'presentation-evidence-journey', selectedId: 'shipment-026', selector: '#story-spatial-context canvas' },
  { id: 'vessel', scenarioId: 'shipment-tracking-declaration', selectedId: 'shipment-026', selector: '#inspector canvas[data-model-kind=vessel]' },
];
await mkdir(output, { recursive: false });
await writeFile(path.join(output, 'adapter.mjs'), await readFile(fileURLToPath(import.meta.url)), { flag: 'wx' });
const report = { status: 'RUNNING', startedAt: new Date().toISOString(), artifact, files, variants: [], comparisons: [], errors: [],
  scope: 'Source10 exact-primitive instancing: identical silo rings and per-vessel shared existing pale-metal material. No unit-geometry scaling, dimensions, materials, camera or shader changes.',
  launch: { channel: 'msedge', headless: true }, viewport: { width: 1920, height: 1080 }, dpr: 2,
  geometryBoundary: 'Expand every actual mesh instance into exact geometry/index/group/material/shader signatures plus Float32 local transform chains, excluding identity transforms introduced by batching. Parent/instance transform ordering otherwise preserved; pixel comparison still required because GPU shader arithmetic can differ.' };
const { chromium } = createRequire(path.join(root, 'tools', 'ui-framework-tools', 'package.json'))('@playwright/test');
const { startServer } = await import(pathToFileURL(path.join(root, 'tools', 'ui-framework-tools', 'scripts', 'server.mjs')));
const server = await startServer({ root: artifact, port: 0 });
let browser;
try {
  browser = await chromium.launch(report.launch); report.browserVersion = browser.version();
  for (const [id, source] of variants) {
    const folder = path.join(output, id); await mkdir(folder);
    await writeFile(path.join(folder, 'world.mjs'), source, { flag: 'wx' });
    await writeFile(path.join(folder, 'effective-artifact-files.json'), JSON.stringify(
      files.map(file => file.path === 'world.mjs' ? { ...file, sha256: hash(source) } : file), null, 2) + '\n', { flag: 'wx' });
    const record = { id, worldSha256: hash(source), captures: [], geometry: [] }; report.variants.push(record);
    const context = await browser.newContext({ viewport: report.viewport, deviceScaleFactor: 2 });
    try {
      await context.route('**/world.mjs', route => route.fulfill({ contentType: 'text/javascript', body: source }));
      const page = await context.newPage();
      page.on('pageerror', error => report.errors.push(`${id}: ${error.message}`));
      page.on('console', message => { if (message.type() === 'error') report.errors.push(`${id}: ${message.text()}`); });
      await page.goto(`http://127.0.0.1:${server.address().port}`);
      await page.waitForFunction(() => window.cityFramework?.ready, null, { timeout: 60000 });
      const frozen = async (item, time) => {
        await page.evaluate(frame => window.cityFramework.capture(frame), { scenarioId: item.scenarioId, selectedId: item.selectedId, time });
        await page.waitForTimeout(250);
        return Buffer.from((await page.locator(item.selector).evaluate(canvas => canvas.toDataURL('image/png'))).split(',')[1], 'base64');
      };
      const before = await frozen(cases[1], 0);
      await writeFile(path.join(folder, 'story-uninstrumented-native.png'), before, { flag: 'wx' });
      await page.evaluate(async () => {
        const { MiniatureViews } = await import('./miniatures.mjs'), render = MiniatureViews.prototype.render;
        MiniatureViews.prototype.render = function (...args) { window.primitiveViews = this; return render.apply(this, args); };
      });
      const after = await frozen(cases[1], 0);
      await writeFile(path.join(folder, 'story-instrumented-native.png'), after, { flag: 'wx' });
      record.instrumentation = { before: hash(before), after: hash(after) };
      assert.equal(record.instrumentation.before, record.instrumentation.after);
      for (const item of cases) {
        const hashes = [];
        for (const [index, time] of [0, 12, 0].entries()) {
          const bytes = await frozen(item, time), file = `${item.id}-${time}-${index}-native.png`;
          await writeFile(path.join(folder, file), bytes, { flag: 'wx' }); hashes.push(hash(bytes));
          const state = await page.evaluate(() => window.cityFramework.getState());
          record.captures.push({ file, sha256: hash(bytes), time, scene: item.id, capturedAt: new Date().toISOString(),
            cameras: state.miniatures.cameras, renderer: state.renderer, devicePixelRatio: 2 });
          assert.equal(state.selectedId, item.selectedId); assert.deepEqual(state.miniatures.errors, []);
          if (index === 0) {
            const full = `${item.id}-full.png`;
            record.captures.push({ file: full, sha256: hash(await page.screenshot({ path: path.join(folder, full) })), time, scene: item.id });
            const census = await page.evaluate(async selector => {
              const THREE = await import('three'), canvas = document.querySelector(selector), views = window.primitiveViews;
              const rig = views.scenes.get(`${canvas.dataset.modelKind}:${canvas.dataset.modelId}`);
              rig.scene.updateMatrixWorld(true);
              const meshes = [], records = [], attributes = new Map(), materials = new Map();
              rig.scene.traverse(object => { if (object.isMesh) meshes.push(object); });
              const digest = async bytes => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)),
                byte => byte.toString(16).padStart(2, '0')).join('');
              const signature = async attribute => {
                if (!attribute) return null;
                if (!attributes.has(attribute)) attributes.set(attribute, {
                  sha256: await digest(new Uint8Array(attribute.array.buffer, attribute.array.byteOffset, attribute.array.byteLength)),
                  type: attribute.array.constructor.name, itemSize: attribute.itemSize, normalized: attribute.normalized, count: attribute.count,
                });
                return attributes.get(attribute);
              };
              const matrix = new THREE.Matrix4(), identity = new THREE.Matrix4().elements;
              const pose = matrix => Array.from(new Float32Array(matrix.elements));
              const nonidentity = values => values.some((value, i) => value !== identity[i]);
              for (const mesh of meshes) {
                const chain = []; let parent = mesh.parent;
                while (parent) { chain.unshift(pose(parent.matrix)); parent = parent.parent; }
                chain.push(pose(mesh.matrix));
                const geometry = { attributes: {}, index: await signature(mesh.geometry.index), groups: mesh.geometry.groups };
                for (const [name, attribute] of Object.entries(mesh.geometry.attributes)) geometry.attributes[name] = await signature(attribute);
                const appearance = [];
                for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
                  if (!materials.has(material)) {
                    const data = material.toJSON(); delete data.uuid; delete data.metadata;
                    materials.set(material, { data, programKey: material.customProgramCacheKey(), compile: material.onBeforeCompile.toString() });
                  }
                  appearance.push(materials.get(material));
                }
                for (let instance = 0; instance < (mesh.isInstancedMesh ? mesh.count : 1); instance++) {
                  const transforms = [...chain];
                  if (mesh.isInstancedMesh) { mesh.getMatrixAt(instance, matrix); transforms.push(pose(matrix)); }
                  records.push(JSON.stringify({ name: mesh.name, geometry, appearance, transforms: transforms.filter(nonidentity),
                    castShadow: mesh.castShadow, receiveShadow: mesh.receiveShadow, visible: mesh.visible,
                    renderOrder: mesh.renderOrder, layers: mesh.layers.mask }));
                }
              }
              records.sort();
              return { meshes: meshes.length, instances: meshes.filter(mesh => mesh.isInstancedMesh).length,
                materials: materials.size, expandedPrimitives: records.length,
                canonicalSha256: await digest(new TextEncoder().encode(JSON.stringify(records))), records };
            }, item.selector);
            record.geometry.push({ scene: item.id, ...census });
          }
        }
        assert.equal(hashes[0], hashes[2], `${id}/${item.id}: repeat`);
        assert.notEqual(hashes[0], hashes[1], `${id}/${item.id}: motion sample`);
      }
      if (id === 'combined') {
        record.primitiveGuard = await page.evaluate(async () => {
          const [THREE, { batchDetails }] = await Promise.all([import('three'), import('./world.mjs')]);
          const results = [];
          for (const modified of [false, true]) {
            const group = new THREE.Group(), material = new THREE.MeshStandardMaterial();
            for (let index = 0; index < 2; index++) {
              const geometry = new THREE.TorusGeometry(.225, .004, 4, 48);
              if (modified && index === 1) geometry.attributes.position.setX(0, geometry.attributes.position.getX(0) + .001);
              const mesh = new THREE.Mesh(geometry, material); mesh.position.x = index; group.add(mesh);
            }
            let error = null;
            try { batchDetails(group); } catch (failure) { error = failure.message; }
            results.push({ modified, error, meshes: group.children.length, instances: group.children[0].count ?? null });
            group.traverse(object => { if (object.isInstancedMesh) object.dispose(); object.geometry?.dispose(); });
            material.dispose();
          }
          return results;
        });
        assert.deepEqual(record.primitiveGuard, [
          { modified: false, error: null, meshes: 1, instances: 2 },
          { modified: true, error: 'Modified surface geometry cannot share an instance batch', meshes: 2, instances: null },
        ]);
      }
      await page.evaluate(() => window.cityFramework.dispose());
    } finally { await context.close(); }
  }
  const control = report.variants[0];
  const historical = JSON.parse(await readFile(path.join(scratch, 'overnight-bridge-glazing-01', 'report.json')))
    .variants.find(variant => variant.id === 'recessed-frames');
  for (const frame of control.captures.filter(frame => frame.file.endsWith('-native.png'))) {
    assert.equal(frame.sha256, historical.captures.find(old => old.file === frame.file).sha256);
  }
  report.controlNativeFramesMatchingSource10 = 9;
  for (const variant of report.variants.slice(1)) {
    for (const census of variant.geometry) assert.equal(census.canonicalSha256,
      control.geometry.find(item => item.scene === census.scene).canonicalSha256, `${variant.id}/${census.scene}: expanded actual geometry`);
    for (const frame of variant.captures.filter(frame => frame.file.endsWith('-native.png'))) {
      const baseline = control.captures.find(item => item.file === frame.file);
      assert.deepEqual(frame.cameras, baseline.cameras, `${variant.id}/${frame.file}: cameras`);
      report.comparisons.push({ variant: variant.id, file: frame.file, sha256: frame.sha256,
        controlSha256: baseline.sha256, exact: frame.sha256 === baseline.sha256 });
    }
  }
  const prior = JSON.parse(await readFile(path.join(scratch, 'overnight-primitive-batching-02', 'report.json')));
  for (const variant of report.variants) {
    const previous = prior.variants.find(item => item.id === variant.id);
    for (const frame of variant.captures) assert.equal(frame.sha256, previous.captures.find(item => item.file === frame.file).sha256);
  }
  report.all24CapturesMatchingPreGuardVariant = true;
  assert.deepEqual(report.errors, []); report.status = 'CAPTURED';
} catch (error) { report.status = 'FAIL'; report.failure = error.stack; throw error; }
finally {
  await browser?.close(); await new Promise(resolve => server.close(resolve));
  report.completedAt = new Date().toISOString();
  await writeFile(path.join(output, 'report.json'), JSON.stringify(report, null, 2) + '\n', { flag: 'wx' });
}
console.log(JSON.stringify({ output, status: report.status,
  geometry: report.variants.map(variant => ({ id: variant.id, geometry: variant.geometry.map(({ scene, meshes, instances, materials }) => ({ scene, meshes, instances, materials })) })),
  comparisons: report.comparisons }));
