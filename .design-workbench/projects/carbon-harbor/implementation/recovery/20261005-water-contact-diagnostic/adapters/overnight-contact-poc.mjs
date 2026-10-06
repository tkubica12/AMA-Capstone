import { createRequire } from 'node:module';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';

const root = 'D:\\AMA-Capstone', scratch = path.dirname(fileURLToPath(import.meta.url));
const artifact = path.join(scratch, 'overnight-01-terminal'), output = path.join(scratch, 'overnight-contact-poc-03');
await mkdir(output, { recursive: false });
const require = createRequire(path.join(root, 'tools', 'ui-framework-tools', 'package.json'));
const { chromium } = require('@playwright/test');
const { startServer } = await import(pathToFileURL(path.join(root, 'tools', 'ui-framework-tools', 'scripts', 'server.mjs')));
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const originalWorld = await readFile(path.join(artifact, 'world.mjs'), 'utf8');
const originalMiniatures = await readFile(path.join(artifact, 'miniatures.mjs'), 'utf8');
const reflection = await readFile(path.join(scratch, 'overnight-water-reflection.mjs'), 'utf8');
const reflector = await readFile(path.join(root, 'tools', 'ui-framework-tools', 'node_modules', 'three', 'examples', 'jsm', 'objects', 'Reflector.js'), 'utf8');
const replace = (source, from, to) => {
  assert.equal(source.split(from).length, 2, `Missing/nonunique anchor ${from}`); return source.replace(from, to);
};
let materials = originalWorld;
materials = replace(materials, "pale = surface('#b6b8b1', { roughness: .62, strength: .1 })", "pale = surface('#bdc4c4', { roughness: .35, metalness: .22, strength: .035 })");
materials = replace(materials, "metal = surface('#536b76', { roughness: .37, metalness: .6 })", "metal = surface('#607a89', { roughness: .28, metalness: .72, strength: .045 })");
materials = replace(materials, "stone = surface('#9b9686', { roughness: .9, scale: 35, strength: .12 })", "stone = surface('#8d8e84', { roughness: .95, scale: 35, strength: .065 })");
materials = replace(materials, "hull = surface(color, { roughness: .42, metalness: .35 })", "hull = surface(color, { roughness: .3, metalness: .24, strength: .055 })");
materials = replace(materials, "cabin = surface('#d6d8cf', { roughness: .55 })", "cabin = surface('#d6d8cf', { roughness: .35, metalness: .1, strength: .045 })");
let reflective = `import { waterReflection } from './water-reflection.mjs';\n${originalMiniatures}`;
reflective = replace(reflective, 'this.scenes.set(key, entry); return entry;', 'entry.reflection = waterReflection(water); this.scenes.set(key, entry); return entry;');
reflective = replace(reflective, 'this.renderer.render(rig.scene, rig.camera);', 'if (rig.reflection?.update(this.renderer, rig.scene, rig.camera, width, height)) this.metrics.reflectionRenders = (this.metrics.reflectionRenders ?? 0) + 1;\n          this.renderer.render(rig.scene, rig.camera);');
reflective = replace(reflective, 'release(rig.scene); rig.sun.shadow.dispose();', 'release(rig.scene); rig.sun.shadow.dispose(); rig.reflection?.dispose();');
const variants = [
  { id: 'control', world: originalWorld, miniatures: originalMiniatures, reflection },
  { id: 'reflection', world: originalWorld, miniatures: reflective, reflection: await readFile(path.join(scratch, 'overnight-contact-poc-01', 'water-reflection.mjs'), 'utf8') },
  { id: 'fragmented', world: originalWorld, miniatures: reflective, reflection: await readFile(path.join(scratch, 'overnight-contact-poc-02', 'fragmented', 'water-reflection.mjs'), 'utf8') },
  { id: 'focused', world: originalWorld, miniatures: reflective, reflection },
];
const report = { status: 'RUNNING', artifact, scope: 'Fixed-geometry material/contact diagnostic, not adopted', createdAt: new Date().toISOString(), variants: [], errors: [] };
await writeFile(path.join(output, 'water-reflection.mjs'), reflection, { flag: 'wx' });
await writeFile(path.join(output, 'Reflector.js'), reflector, { flag: 'wx' });
report.sharedModules = { reflectionSha256: hash(reflection), vendorReflectorSha256: hash(reflector), vendorVersion: 'three0.185.1' };
const server = await startServer({ root: artifact, port: 0 });
const browser = await chromium.launch({ channel: 'msedge', headless: true });
try {
  for (const variant of variants) {
    const folder = path.join(output, variant.id); await mkdir(folder);
    const record = { id: variant.id, captures: [], sources: [] }; report.variants.push(record);
    for (const file of ['world', 'miniatures']) {
      await writeFile(path.join(folder, `${file}.mjs`), variant[file], { flag: 'wx' });
      record.sources.push({ file: `${file}.mjs`, sha256: hash(variant[file]) });
    }
    await writeFile(path.join(folder, 'water-reflection.mjs'), variant.reflection, { flag: 'wx' });
    record.sources.push({ file: 'water-reflection.mjs', sha256: hash(variant.reflection) });
    const context = await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 2 });
    try {
      for (const file of ['world', 'miniatures']) await context.route(`**/${file}.mjs`, route => route.fulfill({ contentType: 'text/javascript', body: variant[file] }));
      await context.route('**/water-reflection.mjs', route => route.fulfill({ contentType: 'text/javascript', body: variant.reflection }));
      await context.route('**/vendor/Reflector.js', route => route.fulfill({ contentType: 'text/javascript', body: reflector }));
      const page = await context.newPage();
      page.on('pageerror', error => report.errors.push(`${variant.id}: ${error.message}`));
      page.on('console', message => { if (message.type() === 'error') report.errors.push(`${variant.id}: ${message.text()}`); });
      await page.goto(`http://127.0.0.1:${server.address().port}`);
      await page.waitForFunction(() => window.cityFramework?.ready, null, { timeout: 60000 });
      for (const [scenarioId, selectedId, name, selector] of [
        ['world-reverse-installation', 'installation-demo-sokhna', 'installation', '#workspace canvas[data-model-kind=port]'],
        ['shipment-tracking-declaration', 'shipment-026', 'shipment', '#inspector canvas[data-model-kind=vessel]'],
      ]) {
        for (const time of [0, 12, 0]) {
          const frame = { scenarioId, selectedId, time };
          await page.evaluate(frame => window.cityFramework.capture(frame), frame); await page.waitForTimeout(300);
          const state = await page.evaluate(() => window.cityFramework.getState());
          assert.equal(state.selectedId, selectedId); assert.deepEqual(state.miniatures.errors, []);
          const repetition = record.captures.filter(item => item.scenarioId === scenarioId && item.time === time).length;
          const filename = `${name}-${time}-${repetition}.png`;
          const bytes = await page.screenshot({ path: path.join(folder, filename) });
          const native = await page.locator(selector).screenshot({ path: path.join(folder, `${name}-${time}-${repetition}-native.png`) });
          const entry = { file: filename, sha256: hash(bytes), nativeSha256: hash(native), scenarioId, selectedId,
            camera: state.camera, viewport: [1920, 1080], dpr: 2, time: state.time, miniatureTime: state.miniatures.time };
          if (repetition) assert.equal(entry.nativeSha256, record.captures.find(item => item.scenarioId === scenarioId && item.time === time).nativeSha256, 'Native frozen component must repeat');
          record.captures.push(entry);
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
console.log(JSON.stringify({ status: report.status, output, errors: report.errors }));
