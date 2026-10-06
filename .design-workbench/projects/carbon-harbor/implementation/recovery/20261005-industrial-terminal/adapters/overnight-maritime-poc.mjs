import { createRequire } from 'node:module';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';

const root = 'D:\\AMA-Capstone', scratch = path.dirname(fileURLToPath(import.meta.url));
const output = path.join(scratch, 'overnight-maritime-poc-03');
const artifact = path.join(scratch, 'six-hour-13-regional-relief');
await mkdir(output, { recursive: false });
const require = createRequire(path.join(root, 'tools', 'ui-framework-tools', 'package.json'));
const { chromium } = require('@playwright/test');
const { startServer } = await import(pathToFileURL(path.join(root, 'tools', 'ui-framework-tools', 'scripts', 'server.mjs')));
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const originalWorld = await readFile(path.join(artifact, 'world.mjs'), 'utf8');
const originalMiniature = await readFile(path.join(artifact, 'miniatures.mjs'), 'utf8');
const change = (source, from, to) => {
  assert.equal(source.split(from).length, 2, `Nonunique/missing anchor: ${from.slice(0, 100)}`);
  return source.replace(from, to);
};
const start = originalWorld.indexOf('  const outline = new THREE.Shape(vesselOutline()');
const end = originalWorld.indexOf('  beveledBox(group, [.54, .06, 1.45]', start);
assert.ok(start > 0 && end > start);
const hull = `
  const hullPositions = [], hullIndices = [], stations = detail ? 96 : 32;
  const section = [[-1, .255], [-1.01, .23], [-1, .16], [-.97, .09], [-.9, .03],
    [-.72, -.018], [-.38, -.04], [0, -.045], [.38, -.04], [.72, -.018], [.9, .03],
    [.97, .09], [1, .16], [1.01, .23], [1, .255]];
  for (let station = 0; station <= stations; station++) {
    const z = -.9 + station / stations * 2.14;
    const bow = Math.max(0, (z - .42) / .84);
    const aft = Math.min(1, (z + .9) / .6);
    const width = (.25 + .075 * Math.sin(aft * Math.PI / 2)) * Math.max(.008, Math.pow(1 - bow * bow, .72));
    const sheer = .018 * Math.pow(Math.abs((z - .1) / 1.15), 3);
    for (const [x, y] of section) hullPositions.push(x * width, y + sheer, z);
  }
  const stride = section.length;
  for (let station = 0; station < stations; station++) for (let i = 0; i < stride - 1; i++) {
    const a = station * stride + i, b = a + stride;
    hullIndices.push(a, a + 1, b, a + 1, b + 1, b);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(hullPositions, 3));
  geometry.setIndex(hullIndices); geometry.computeVertexNormals();
  const mesh = new THREE.Mesh(geometry, hull); mesh.castShadow = true; mesh.receiveShadow = true; group.add(mesh);
  for (const station of [0, stations]) {
    const sectionShape = new THREE.Shape(section.map(([x, y], i) => {
      const offset = (station * stride + i) * 3;
      return new THREE.Vector2(hullPositions[offset], hullPositions[offset + 1]);
    }));
    const cap = new THREE.ShapeGeometry(sectionShape);
    if (station === 0) cap.rotateY(Math.PI);
    cap.translate(0, 0, hullPositions[station * stride * 3 + 2]);
    const plate = new THREE.Mesh(cap, hull); plate.castShadow = true; plate.receiveShadow = true; group.add(plate);
  }
  const deckOutline = [];
  for (let station = 0; station <= stations; station++) {
    const offset = station * stride * 3;
    deckOutline.push(new THREE.Vector2(hullPositions[offset], hullPositions[offset + 2]));
  }
  for (let station = stations; station >= 0; station--) {
    const offset = (station * stride + stride - 1) * 3;
    deckOutline.push(new THREE.Vector2(hullPositions[offset], hullPositions[offset + 2]));
  }
  const deckSurface = new THREE.ShapeGeometry(new THREE.Shape(deckOutline));
  deckSurface.rotateX(-Math.PI / 2); deckSurface.rotateY(Math.PI); deckSurface.translate(0, .252, 0);
  const deckPlate = new THREE.Mesh(deckSurface, deck); deckPlate.receiveShadow = true; group.add(deckPlate);
`;
let fairWorld = originalWorld.slice(0, start) + hull + originalWorld.slice(end);
const stripeStart = fairWorld.indexOf('  const waterline = new THREE.Mesh(geometry.clone()');
const stripeEnd = fairWorld.indexOf('  const foredeck = new THREE.Shape();', stripeStart);
assert.ok(stripeEnd > stripeStart && stripeStart > 0);
fairWorld = fairWorld.slice(0, stripeStart) + fairWorld.slice(stripeEnd);
fairWorld = change(fairWorld, '  const mesh = new THREE.Mesh(geometry, hull); mesh.castShadow = true; mesh.receiveShadow = true; group.add(mesh);',
  `  const paintCompile = hull.onBeforeCompile;
  hull.onBeforeCompile = shader => {
    paintCompile.call(hull, shader);
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\\nvarying float hullHeight;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\\nhullHeight = position.y;');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\\nvarying float hullHeight;')
      .replace('#include <color_fragment>', '#include <color_fragment>\\ndiffuseColor.rgb = mix(vec3(.168, .047, .03), diffuseColor.rgb, smoothstep(.163, .166, hullHeight));');
  };
  hull.customProgramCacheKey = () => 'overnight-fair-hull-v1';
  const mesh = new THREE.Mesh(geometry, hull); mesh.castShadow = true; mesh.receiveShadow = true; group.add(mesh);`);
let bulkWorld = change(originalWorld, '  for (let i = 0; i < 2; i++) {',
  "  for (let i = 0; i < (detail && ['port-ain-sokhna', 'port-sines', 'port-odesa'].includes(port.id) ? 0 : 2); i++) {");
bulkWorld = change(bulkWorld, "const containerCount = ['port-tangier', 'port-barcelona'].includes(port.id) ? 18 : 6;",
  "const containerCount = ['port-tangier', 'port-barcelona'].includes(port.id) ? 18 : 0;");
const integratedWorld = change(change(fairWorld, '  for (let i = 0; i < 2; i++) {',
  "  for (let i = 0; i < (detail && ['port-ain-sokhna', 'port-sines', 'port-odesa'].includes(port.id) ? 0 : 2); i++) {"),
  "const containerCount = ['port-tangier', 'port-barcelona'].includes(port.id) ? 18 : 6;",
  "const containerCount = ['port-tangier', 'port-barcelona'].includes(port.id) ? 18 : 0;");
let softened = change(originalMiniature, "this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;", "this.renderer.shadowMap.type = THREE.PCFShadowMap;");
softened = change(softened, 'sun.shadow.normalBias = .008;', 'sun.shadow.radius = 3.5; sun.shadow.normalBias = .008;');
softened = change(softened, "scene.environmentIntensity = .4;", "scene.environmentIntensity = .6;");
softened = change(softened, "new THREE.DirectionalLight('#fff0d8', 3.1)", "new THREE.DirectionalLight('#fff0d8', 2.6)");
const variants = [
  { id: 'control', world: originalWorld, miniatures: originalMiniature },
  { id: 'fair-hull', world: fairWorld, miniatures: originalMiniature },
  { id: 'bulk-layout', world: bulkWorld, miniatures: originalMiniature },
  { id: 'integrated-soft', world: integratedWorld, miniatures: softened },
];
const report = { status: 'RUNNING', scope: 'Diagnostic modified-response components; no source production edits',
  artifact, createdAt: new Date().toISOString(), variants: [], errors: [] };
const server = await startServer({ root: artifact, port: 0 });
const browser = await chromium.launch({ channel: 'msedge', headless: true });
try {
  for (const variant of variants) {
    const folder = path.join(output, variant.id); await mkdir(folder);
    const record = { id: variant.id, sources: [], captures: [] }; report.variants.push(record);
    for (const file of ['world', 'miniatures']) {
      await writeFile(path.join(folder, `${file}.mjs`), variant[file], { flag: 'wx' });
      record.sources.push({ file: `${file}.mjs`, sha256: hash(variant[file]) });
    }
    const context = await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 2 });
    try {
      for (const file of ['world', 'miniatures']) await context.route(`**/${file}.mjs`, route => route.fulfill({ status: 200, contentType: 'text/javascript', body: variant[file] }));
      const page = await context.newPage();
      page.on('pageerror', error => report.errors.push(`${variant.id}: ${error.message}`));
      page.on('console', message => { if (message.type() === 'error') report.errors.push(`${variant.id}: ${message.text()}`); });
      await page.goto(`http://127.0.0.1:${server.address().port}`);
      await page.waitForFunction(() => window.cityFramework?.ready, null, { timeout: 60000 });
      for (const [scenarioId, selectedId, name] of [
        ['shipment-tracking-declaration', 'shipment-026', 'shipment'],
        ['world-reverse-installation', 'installation-demo-sokhna', 'installation'],
      ]) {
        await page.evaluate(frame => window.cityFramework.capture(frame), { scenarioId, selectedId, time: 0 });
        await page.waitForTimeout(400);
        const state = await page.evaluate(() => window.cityFramework.getState());
        assert.deepEqual(state.miniatures.errors, []);
        assert.equal(state.selectedId, selectedId);
        if (name === 'installation') assert.equal(await page.locator('#workspace canvas[data-model-kind=port]').count(), 1);
        const bytes = await page.screenshot({ path: path.join(folder, `${name}.png`) });
        record.captures.push({ file: `${name}.png`, sha256: hash(bytes), scenarioId, selectedId,
          camera: state.camera, viewport: [1920, 1080], dpr: 2, time: state.time, miniatureTime: state.miniatures.time });
      }
      await page.evaluate(frame => window.cityFramework.capture(frame), { scenarioId: 'shipment-tracking-declaration', selectedId: 'shipment-026', time: 0 });
      const figure = page.locator('#inspector [data-model-preview]');
      await figure.evaluate(node => {
        node.id = 'overnight-hero';
        node.style.cssText = 'position:fixed;left:480px;top:220px;width:960px;z-index:1000';
        const canvas = node.querySelector('canvas');
        canvas.style.cssText = 'width:960px;height:600px;max-height:none;aspect-ratio:auto';
        document.body.append(node);
      });
      await page.waitForTimeout(400);
      const hero = await page.locator('#overnight-hero canvas').screenshot({ path: path.join(folder, 'ship-hero-native.png') });
      record.captures.push({ file: 'ship-hero-native.png', sha256: hash(hero), viewport: [960, 600], dpr: 2, time: 0,
        qualification: 'Enlarged actual inset diagnostic1920x1200 rendered pixels, not an approved UI framing' });
      await page.evaluate(() => window.cityFramework.dispose());
    } finally { await context.close(); }
  }
  assert.deepEqual(report.errors, []);
  report.status = 'CAPTURED';
} catch (error) { report.status = 'FAIL'; report.failure = error.stack; throw error; }
finally {
  await browser.close(); await new Promise(resolve => server.close(resolve));
  await writeFile(path.join(output, 'report.json'), JSON.stringify(report, null, 2), { flag: 'wx' });
}
console.log(JSON.stringify({ status: report.status, output, variants: report.variants.map(({ id }) => id), errors: report.errors }));
