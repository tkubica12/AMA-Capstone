import { createRequire } from 'node:module';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';

const root = 'D:\\AMA-Capstone', scratch = path.dirname(fileURLToPath(import.meta.url));
const artifact = path.join(scratch, 'overnight-02-contact'), output = path.join(scratch, 'overnight-vessel-form-poc-03');
await mkdir(output, { recursive: false });
const require = createRequire(path.join(root, 'tools', 'ui-framework-tools', 'package.json'));
const { chromium } = require('@playwright/test');
const { startServer } = await import(pathToFileURL(path.join(root, 'tools', 'ui-framework-tools', 'scripts', 'server.mjs')));
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const original = await readFile(path.join(artifact, 'world.mjs'), 'utf8'), miniatures = await readFile(path.join(artifact, 'miniatures.mjs'), 'utf8');
const loft = await readFile(path.join(scratch, 'overnight-vessel-shell.mjs'), 'utf8');
const start = original.indexOf('  const outline = new THREE.Shape(vesselOutline()'), end = original.indexOf('  beveledBox(group, [.54, .06, 1.45]', start);
assert.ok(start > 0 && end > start);
let formed = `import { vesselShell } from './vessel-loft.mjs';\n` + original.slice(0, start) + `
  const data = vesselShell(detail), geometry = new THREE.BufferGeometry();
  const positions = [...data.positions], indices = [...data.indices], deckVertices = new Map();
  for (let index = data.sideIndexCount; index < indices.length; index++) {
    const original = indices[index];
    if (!deckVertices.has(original)) {
      deckVertices.set(original, positions.length / 3); positions.push(...data.positions.slice(original * 3, original * 3 + 3));
    }
    indices[index] = deckVertices.get(original);
  }
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3)); geometry.setIndex(indices);
  geometry.addGroup(0, data.sideIndexCount, 0); geometry.addGroup(data.sideIndexCount, data.indices.length - data.sideIndexCount, 1);
  geometry.computeVertexNormals();
  const paintCompile = hull.onBeforeCompile, paintKey = hull.customProgramCacheKey;
  hull.onBeforeCompile = shader => {
    paintCompile.call(hull, shader);
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\\nvarying float hullHeight;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\\nhullHeight = position.y;');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\\nvarying float hullHeight;')
      .replace('#include <color_fragment>', '#include <color_fragment>\\ndiffuseColor.rgb = mix(vec3(.168, .047, .03), diffuseColor.rgb, smoothstep(.163, .166, hullHeight));');
  };
  hull.customProgramCacheKey = () => paintKey.call(hull) + '-loft-paint-v2';
  const mesh = new THREE.Mesh(geometry, [hull, deck]); mesh.name = 'vessel-hull'; mesh.castShadow = true; mesh.receiveShadow = true; group.add(mesh);
` + original.slice(end);
const stripeStart = formed.indexOf('  const waterline = new THREE.Mesh(geometry.clone()'), stripeEnd = formed.indexOf('  const foredeck = new THREE.Shape();', stripeStart);
assert.ok(stripeStart > 0 && stripeEnd > stripeStart); formed = formed.slice(0, stripeStart) + formed.slice(stripeEnd);
const foreStart = formed.indexOf('  const foredeck = new THREE.Shape();'), foreEnd = formed.indexOf('  for (const z of [-.2, .28, .7])', foreStart);
assert.ok(foreStart > 0 && foreEnd > foreStart); formed = formed.slice(0, foreStart) + formed.slice(foreEnd);
for (const [before, after] of [
  ['  beveledBox(group, [.54, .06, 1.45], [0, .28, -.02], deck);', ''],
  ['    for (let panel = 0; panel < 10; panel++) box(group, [.008, .075, .003], [side * .326, .155, -.13 + panel * .067], dark);', ''],
  ['    cylinder(group, .05, .11, [0, .395, z], deck, 12);', '    cylinder(group, .05, .16, [0, .39, z], deck, 12);'],
]) { assert.ok(formed.includes(before)); formed = formed.replace(before, after); }
const variants = [
  { id: 'control', world: original, miniatures },
  { id: 'prior-shell', world: await readFile(path.join(scratch, 'overnight-vessel-form-poc-02', 'shell', 'world.mjs'), 'utf8'), miniatures },
  { id: 'tapered-shell', world: formed, miniatures },
];
await writeFile(path.join(output, 'vessel-loft.mjs'), loft, { flag: 'wx' });
const report = { status: 'RUNNING', artifact, createdAt: new Date().toISOString(), loftSha256: hash(loft),
  scope: 'Production control vs prior unified shell vs tapered/raked/flared shell with separate deck normals. Identical original water/lighting for all. Original hatch binding/camera/scales retained. Not adopted.',
  variants: [], errors: [] };
const server = await startServer({ root: artifact, port: 0 }), browser = await chromium.launch({ channel: 'msedge', headless: true });
report.browserVersion = browser.version(); report.launch = { channel: 'msedge', headless: true };
try {
  for (const variant of variants) {
    const folder = path.join(output, variant.id); await mkdir(folder);
    const record = { id: variant.id, sources: [], captures: [] }; report.variants.push(record);
    const context = await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 2 });
    try {
      for (const name of ['world', 'miniatures']) {
        await writeFile(path.join(folder, `${name}.mjs`), variant[name], { flag: 'wx' }); record.sources.push({ file: `${name}.mjs`, sha256: hash(variant[name]) });
        await context.route(`**/${name}.mjs`, route => route.fulfill({ contentType: 'text/javascript', body: variant[name] }));
      }
      const hullSource = variant.id === 'prior-shell' ? await readFile(path.join(scratch, 'overnight-vessel-form-poc-02', 'vessel-loft.mjs'), 'utf8') : loft;
      await writeFile(path.join(folder, 'vessel-loft.mjs'), hullSource, { flag: 'wx' }); record.sources.push({ file: 'vessel-loft.mjs', sha256: hash(hullSource) });
      await context.route('**/vessel-loft.mjs', route => route.fulfill({ contentType: 'text/javascript', body: hullSource }));
      const page = await context.newPage();
      page.on('pageerror', error => report.errors.push(`${variant.id}: ${error.message}`));
      page.on('console', message => { if (message.type() === 'error') report.errors.push(`${variant.id}: ${message.text()}`); });
      await page.goto(`http://127.0.0.1:${server.address().port}`);
      await page.waitForFunction(() => window.cityFramework?.ready, null, { timeout: 60000 });
      if (variant.id !== 'control') {
        record.geometry = await page.evaluate(async () => {
          const [{ vessel }, THREE] = await Promise.all([import('./world.mjs'), import('three')]);
          const results = [];
          for (const detail of [false, true]) {
            const model = vessel('#244452', { detail }); model.position.y = -.14; model.updateMatrixWorld(true);
            const hull = model.getObjectByName('vessel-hull'); if (!hull) throw new Error('Actual named hull missing');
            const vertices = new Map(), welded = [], edges = new Map(), attribute = hull.geometry.attributes.position;
            for (let i = 0; i < attribute.count; i++) {
              const key = [attribute.getX(i), attribute.getY(i), attribute.getZ(i)].join(':');
              if (!vertices.has(key)) vertices.set(key, vertices.size); welded.push(vertices.get(key));
            }
            const indices = hull.geometry.index.array;
            for (let i = 0; i < indices.length; i += 3) for (let edge = 0; edge < 3; edge++) {
              const from = welded[indices[i + edge]], to = welded[indices[i + (edge + 1) % 3]];
              const key = [Math.min(from, to), Math.max(from, to)].join(':'), found = edges.get(key) ?? { count: 0, orientation: 0 };
              found.count++; found.orientation += from < to ? 1 : -1; edges.set(key, found);
            }
            const bounds = new THREE.Box3().setFromObject(hull);
            const top = new THREE.Raycaster(new THREE.Vector3(0, 2, 0), new THREE.Vector3(0, -1, 0)).intersectObject(hull)[0];
            const side = new THREE.Raycaster(new THREE.Vector3(-1, .015, 0), new THREE.Vector3(1, 0, 0)).intersectObject(hull)[0];
            results.push({ detail, bounds: [bounds.min.toArray(), bounds.max.toArray()], topMaterial: top?.face.materialIndex,
              sideMaterial: side?.face.materialIndex, topY: top?.point.y, sideX: side?.point.x,
              geometricallyClosed: [...edges.values()].every(edge => edge.count === 2 && edge.orientation === 0),
              finitePositions: hull.geometry.attributes.position.array.every(Number.isFinite), finiteNormals: hull.geometry.attributes.normal.array.every(Number.isFinite) });
            const geometries = new Set(), materials = new Set();
            model.traverse(object => { if (object.geometry) geometries.add(object.geometry); if (object.material) for (const mat of Array.isArray(object.material) ? object.material : [object.material]) materials.add(mat); });
            for (const geometry of geometries) geometry.dispose(); for (const material of materials) material.dispose();
          }
          return results;
        });
        for (const actual of record.geometry) {
          assert.equal(actual.finitePositions, true); assert.equal(actual.finiteNormals, true);
          assert.equal(actual.geometricallyClosed, true);
          assert.equal(actual.topMaterial, 1); assert.equal(actual.sideMaterial, 0);
          assert.ok(actual.topY > 0 && actual.sideX < 0);
        }
      }
      for (const [scenarioId, selectedId, name, selector] of [
        ['world-reverse-installation', 'installation-demo-sokhna', 'installation', '#workspace canvas[data-model-kind=port]'],
        ['shipment-tracking-declaration', 'shipment-026', 'shipment', '#inspector canvas[data-model-kind=vessel]'],
      ]) for (const time of [0, 12, 0]) {
        await page.evaluate(frame => window.cityFramework.capture(frame), { scenarioId, selectedId, time }); await page.waitForTimeout(300);
        const state = await page.evaluate(() => window.cityFramework.getState()); assert.equal(state.selectedId, selectedId); assert.deepEqual(state.miniatures.errors, []);
        const repetition = record.captures.filter(item => item.scenarioId === scenarioId && item.time === time).length;
        const file = `${name}-${time}-${repetition}-native.png`, bytes = await page.locator(selector).screenshot({ path: path.join(folder, file) });
        const capture = { file, sha256: hash(bytes), scenarioId, selectedId, time: state.time, miniatureTime: state.miniatures.time, camera: state.camera, viewport: [1920, 1080], dpr: 2,
          renderer: state.renderer, capturedAt: new Date().toISOString(), reflectionRenders: state.miniatures.reflectionRenders };
        if (repetition) assert.equal(capture.sha256, record.captures.find(item => item.scenarioId === scenarioId && item.time === time).sha256);
        record.captures.push(capture);
      }
      const figure = page.locator('#inspector [data-model-preview]');
      await figure.evaluate(node => {
        node.id = 'loft-hero'; node.style.cssText = 'position:fixed;left:480px;top:220px;width:960px;z-index:1000';
        node.querySelector('canvas').style.cssText = 'width:960px;height:600px;max-height:none;aspect-ratio:auto';
        document.body.append(node);
      });
      await page.waitForTimeout(400);
      const file = 'ship-hero-native.png', bytes = await page.locator('#loft-hero canvas').screenshot({ path: path.join(folder, file) });
      record.captures.push({ file, sha256: hash(bytes), viewport: [960, 600], dpr: 2, time: 0, qualification: 'Enlarged actual 3D component at1920x1200native pixels; not approved UI framing' });
      await page.evaluate(() => window.cityFramework.dispose());
    } finally { await context.close(); }
  }
  assert.deepEqual(report.errors, []); report.status = 'CAPTURED';
} catch (error) { report.status = 'FAIL'; report.failure = error.stack; throw error; }
finally {
  await writeFile(path.join(output, 'report.json'), JSON.stringify(report, null, 2), { flag: 'wx' });
  await browser.close(); await new Promise(resolve => server.close(resolve));
}
console.log(JSON.stringify({ status: report.status, output, errors: report.errors }));
