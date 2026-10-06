import { createRequire } from 'node:module';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';

const root = 'D:\\AMA-Capstone', scratch = path.dirname(fileURLToPath(import.meta.url));
const artifact = path.join(scratch, 'overnight-02-contact'), output = path.join(scratch, 'overnight-water-light-poc-01');
await mkdir(output, { recursive: false });
const require = createRequire(path.join(root, 'tools', 'ui-framework-tools', 'package.json'));
const { chromium } = require('@playwright/test');
const { startServer } = await import(pathToFileURL(path.join(root, 'tools', 'ui-framework-tools', 'scripts', 'server.mjs')));
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const original = await readFile(path.join(artifact, 'miniatures.mjs'), 'utf8');
const replace = (source, from, to) => {
  assert.equal(source.split(from).length, 2, `Missing/nonunique anchor ${from}`); return source.replace(from, to);
};
const softenWater = `
    const compileWater = water.material.onBeforeCompile, cacheWater = water.material.customProgramCacheKey;
    water.material.onBeforeCompile = shader => {
      compileWater.call(water.material, shader);
      const lighting = THREE.ShaderChunk.lights_fragment_begin;
      const anchor = 'directionalLightShadow.shadowIntensity,';
      if (lighting.split(anchor).length !== 2) throw new Error('Pinned directional shadow shader changed');
      shader.fragmentShader = shader.fragmentShader.replace('#include <lights_fragment_begin>',
        lighting.replace(anchor, 'directionalLightShadow.shadowIntensity * .25,'));
    };
    water.material.customProgramCacheKey = () => cacheWater.call(water.material) + '-water-shadow-quarter';
`;
const variants = [
  { id: 'control', source: original },
  { id: 'water-unshadowed', source: replace(original, 'const water = ocean(); scene.add(model, water);', 'const water = ocean(); water.receiveShadow = false; scene.add(model, water);') },
  { id: 'water-quarter', source: replace(original, 'const water = ocean(); scene.add(model, water);', `const water = ocean(); ${softenWater} scene.add(model, water);`) },
  { id: 'pcf-soft', source: replace(replace(original, 'this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;', 'this.renderer.shadowMap.type = THREE.PCFShadowMap;'), 'sun.shadow.normalBias = .008;', 'sun.shadow.radius = 3.5; sun.shadow.normalBias = .008;') },
];
const report = { status: 'RUNNING', artifact, createdAt: new Date().toISOString(),
  scope: 'Fixed geometry, water material, camera and reflection; isolate water shadow treatment. Not adopted or canonical evaluation.',
  variants: [], errors: [] };
const server = await startServer({ root: artifact, port: 0 }), browser = await chromium.launch({ channel: 'msedge', headless: true });
try {
  for (const variant of variants) {
    const folder = path.join(output, variant.id); await mkdir(folder);
    await writeFile(path.join(folder, 'miniatures.mjs'), variant.source, { flag: 'wx' });
    const record = { id: variant.id, sourceSha256: hash(variant.source), captures: [] }; report.variants.push(record);
    const context = await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 2 });
    try {
      await context.route('**/miniatures.mjs', route => route.fulfill({ contentType: 'text/javascript', body: variant.source }));
      const page = await context.newPage();
      page.on('pageerror', error => report.errors.push(`${variant.id}: ${error.message}`));
      page.on('console', message => { if (message.type() === 'error') report.errors.push(`${variant.id}: ${message.text()}`); });
      await page.goto(`http://127.0.0.1:${server.address().port}`);
      await page.waitForFunction(() => window.cityFramework?.ready, null, { timeout: 60000 });
      for (const [scenarioId, selectedId, name, selector] of [
        ['world-reverse-installation', 'installation-demo-sokhna', 'installation', '#workspace canvas[data-model-kind=port]'],
        ['shipment-tracking-declaration', 'shipment-026', 'shipment', '#inspector canvas[data-model-kind=vessel]'],
      ]) for (const time of [0, 12, 0]) {
        await page.evaluate(frame => window.cityFramework.capture(frame), { scenarioId, selectedId, time });
        await page.waitForTimeout(300);
        const state = await page.evaluate(() => window.cityFramework.getState());
        assert.equal(state.selectedId, selectedId); assert.deepEqual(state.miniatures.errors, []);
        const repetition = record.captures.filter(item => item.scenarioId === scenarioId && item.time === time).length;
        const file = `${name}-${time}-${repetition}-native.png`, bytes = await page.locator(selector).screenshot({ path: path.join(folder, file) });
        const entry = { file, sha256: hash(bytes), scenarioId, selectedId, camera: state.camera, viewport: [1920, 1080], dpr: 2,
          time: state.time, miniatureTime: state.miniatures.time, renderer: state.renderer, reflectionRenders: state.miniatures.reflectionRenders };
        if (repetition) assert.equal(entry.sha256, record.captures.find(item => item.scenarioId === scenarioId && item.time === time).sha256);
        if (!repetition && time === 0) {
          const full = `${name}-full.png`; const fullBytes = await page.screenshot({ path: path.join(folder, full) });
          entry.full = { file: full, sha256: hash(fullBytes) };
        }
        record.captures.push(entry);
      }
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
