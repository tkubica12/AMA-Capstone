import { createRequire } from 'node:module';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';

const root = 'D:\\AMA-Capstone', scratch = path.dirname(fileURLToPath(import.meta.url));
const output = path.join(scratch, 'overnight-industrial-poc-02'), artifact = path.join(scratch, 'six-hour-13-regional-relief');
await mkdir(output, { recursive: false });
const require = createRequire(path.join(root, 'tools', 'ui-framework-tools', 'package.json'));
const { chromium } = require('@playwright/test');
const { startServer } = await import(pathToFileURL(path.join(root, 'tools', 'ui-framework-tools', 'scripts', 'server.mjs')));
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const originalWorld = await readFile(path.join(artifact, 'world.mjs'), 'utf8');
const originalMiniatures = await readFile(path.join(artifact, 'miniatures.mjs'), 'utf8');
const component = await readFile(path.join(scratch, 'overnight-bulk-terminal-component.mjs'), 'utf8');
const replace = (source, from, to) => {
  assert.equal(source.split(from).length, 2, `Missing/nonunique source anchor ${from}`);
  return source.replace(from, to);
};
let world = replace(originalWorld, 'export function portModel(', `${component}\nexport function portModel(`);
const bulkStart = world.indexOf('  for (let i = 0; i < 5; i++) {', world.indexOf('export function portModel'));
const bulkEnd = world.indexOf("  if (port.id === 'port-sines') {", bulkStart);
assert.ok(bulkStart > 0 && bulkEnd > bulkStart);
world = world.slice(0, bulkStart) + `  const isBulk = ['port-ain-sokhna', 'port-sines', 'port-odesa'].includes(port.id);
  if (isBulk) bulkTerminal(group, { pale, metal, copper, dark }, detail);
  else {
${world.slice(bulkStart, bulkEnd)}
  }
` + world.slice(bulkEnd);
world = replace(world, "scale: 35, strength: .3", "scale: 35, strength: .12");
world = replace(world, "roughness: .68, strength: .26", "roughness: .62, strength: .1");
let campus = originalMiniatures;
campus = replace(campus, 'positions.setXYZ(index, x, .018 + inland * (.15 + noise(x * .45, z * .45) * .6), z);',
  `const yard = Math.max(1 - THREE.MathUtils.smoothstep(Math.abs(z + 3.6), .4, .9),
      (1 - THREE.MathUtils.smoothstep(Math.abs(x), 2.9, 4.5)) * (1 - THREE.MathUtils.smoothstep(Math.abs(z + 2), 2.2, 3.7)));
    positions.setXYZ(index, x, .018 + inland * (.1 + noise(x * .45, z * .45) * .24) * (1 - yard), z);`);
campus = replace(campus, "scale: 3.4, strength: .3", "scale: 9.4, strength: .12");
campus = replace(campus, "new THREE.PlaneGeometry(18, .65)", "new THREE.PlaneGeometry(40, .55)");
campus = replace(campus, "road.position.set(0, .038, -1.55)", "road.position.set(0, .038, -3.6)");
campus = replace(campus, "index < 24", "index < 56");
campus = replace(campus, "dash.position.set(-8.5 + index * .74, .041, -1.55)", "dash.position.set(-20 + index * .74, .041, -3.6)");
campus = replace(campus, "new THREE.PlaneGeometry(.7, .85)", "new THREE.PlaneGeometry(5.6, 2.6)");
campus = replace(campus, "access.position.set(1.4, .043, -1.03)", "access.position.set(0, .043, -2.15)");
campus = replace(campus, "access.receiveShadow = true; group.add(access);", `access.receiveShadow = true; group.add(access);
  const wall = weatheredMaterial('#8e948b', { scale: 24, strength: .1, roughness: .82 });
  const roof = weatheredMaterial('#536976', { scale: 20, strength: .12, metalness: .2, roughness: .56 });
  const dark = new THREE.MeshStandardMaterial({ color: '#213b48', roughness: .65 });
  const addBox = (size, position, mat) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size), mat);
    mesh.position.set(...position); mesh.castShadow = true; mesh.receiveShadow = true; group.add(mesh);
  };
  for (const x of [-1.75, 1.6]) {
    addBox([1.35, .36, .9], [x, .222, -2.35], wall);
    addBox([1.4, .04, .96], [x, .421, -2.35], roof);
    for (let door = 0; door < 3; door++) addBox([.23, .21, .008], [x - .44 + door * .44, .17, -1.895], dark);
    for (const dz of [-.24, .24]) addBox([.18, .04, .13], [x, .466, -2.35 + dz], wall);
  }
  for (let i = 0; i < 11; i++) addBox([.16, .003, .014], [-2.4 + i * .47, .049, -1.39], paint);
  for (const x of [-2.7, 2.7]) {
    addBox([.028, .64, .028], [x, .37, -2.75], roof);
    addBox([.18, .025, .09], [x, .703, -2.75], wall);
  }`);
let soft = replace(campus, "this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;", "this.renderer.shadowMap.type = THREE.PCFShadowMap;");
soft = replace(soft, 'sun.shadow.normalBias = .008;', 'sun.shadow.radius = 2.5; sun.shadow.normalBias = .02;');
soft = replace(soft, 'scene.environmentIntensity = .4;', 'scene.environmentIntensity = .55;');
const variants = [
  { id: 'control', world: originalWorld, miniatures: originalMiniatures },
  { id: 'process-silhouette', world, miniatures: originalMiniatures },
  { id: 'grounded-campus', world, miniatures: campus },
  { id: 'soft-campus', world, miniatures: soft },
];
const report = { status: 'RUNNING', artifact, scope: 'Modified-response industrial scene diagnostic, not accepted',
  createdAt: new Date().toISOString(), variants: [], errors: [] };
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
      for (const [scenarioId, selectedId, name, time] of [
        ['world-reverse-installation', 'installation-demo-sokhna', 'installation', 0],
        ['world-reverse-installation', 'installation-demo-sokhna', 'installation-orbit', 12],
        ['presentation-evidence-journey', 'shipment-026', 'story', 0],
      ]) {
        await page.evaluate(frame => window.cityFramework.capture(frame), { scenarioId, selectedId, time });
        await page.waitForTimeout(400);
        const state = await page.evaluate(() => window.cityFramework.getState());
        assert.equal(state.selectedId, selectedId); assert.deepEqual(state.miniatures.errors, []);
        if (name === 'installation') assert.equal(await page.locator('#workspace canvas[data-model-kind=port]').count(), 1);
        const bytes = await page.screenshot({ path: path.join(folder, `${name}.png`) });
        record.captures.push({ file: `${name}.png`, sha256: hash(bytes), scenarioId, selectedId,
          camera: state.camera, viewport: [1920, 1080], dpr: 2, time: state.time, miniatureTime: state.miniatures.time });
        if (name === 'installation') {
          const detail = await page.locator('#workspace canvas[data-model-kind=port]').screenshot({ path: path.join(folder, 'terminal-native.png') });
          record.captures.push({ file: 'terminal-native.png', sha256: hash(detail), qualification: 'Actual native inset pixels; no resampling' });
        }
      }
      await page.evaluate(() => window.cityFramework.dispose());
    } finally { await context.close(); }
  }
  assert.deepEqual(report.errors, []); report.status = 'CAPTURED';
} catch (error) { report.status = 'FAIL'; report.failure = error.stack; throw error; }
finally {
  await browser.close(); await new Promise(resolve => server.close(resolve));
  await writeFile(path.join(output, 'report.json'), JSON.stringify(report, null, 2), { flag: 'wx' });
}
console.log(JSON.stringify({ status: report.status, output, variants: report.variants.map(({ id }) => id), errors: report.errors }));
