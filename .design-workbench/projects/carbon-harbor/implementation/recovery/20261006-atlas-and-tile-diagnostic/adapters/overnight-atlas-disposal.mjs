import { createRequire } from 'node:module';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';

const root = 'D:\\AMA-Capstone', scratch = path.dirname(fileURLToPath(import.meta.url));
const output = path.join(scratch, 'overnight-atlas-disposal-01');
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const { chromium } = createRequire(path.join(root, 'tools', 'ui-framework-tools', 'package.json'))('@playwright/test');
const { startServer } = await import(pathToFileURL(path.join(root, 'tools', 'ui-framework-tools', 'scripts', 'server.mjs')));
await mkdir(output, { recursive: false });
await writeFile(path.join(output, 'adapter.mjs'), await readFile(fileURLToPath(import.meta.url)), { flag: 'wx' });
const report = { status: 'RUNNING', startedAt: new Date().toISOString(), scope: 'Actual atlas GPU buffer and sun-shadow resource disposal with context kept alive. Control versus explicit instance/shadow disposal. Instrumented diagnostic, not performance or visual acceptance.', variants: [], errors: [] };
let browser;
try {
  browser = await chromium.launch({ channel: 'msedge', headless: true }); report.browserVersion = browser.version();
  for (const build of ['10', '11']) {
    const base = path.join(scratch, build === '10' ? 'overnight-10-bridge-glazing-03' : 'overnight-11-shared-metal-01');
    const files = JSON.parse(await readFile(path.join(scratch, build === '10' ? 'overnight-10-package-03' : 'overnight-11-package-01', 'artifact-files.json')));
    for (const file of files) assert.equal(hash(await readFile(path.join(base, file.path))), file.sha256);
    const original = await readFile(path.join(base, 'world.mjs'), 'utf8');
    const anchor = '    this.scene.traverse(object => { if (object.geometry) geometries.add(object.geometry);';
    assert.equal(original.split(anchor).length, 2);
    assert.equal(original.split('    this.environment.dispose(); this.scene.environment = null;').length, 2);
    const fixed = original.replace(anchor, '    this.scene.traverse(object => { if (object.isInstancedMesh) object.dispose(); if (object.geometry) geometries.add(object.geometry);')
      .replace('    this.environment.dispose(); this.scene.environment = null;', '    this.sun.shadow.dispose();\n    this.environment.dispose(); this.scene.environment = null;');
    const server = await startServer({ root: base, port: 0 });
    try {
      for (const [id, source] of [['control', original], ['explicit-disposal', fixed]]) {
        const folder = path.join(output, `${build}-${id}`); await mkdir(folder);
        await writeFile(path.join(folder, 'world.mjs'), source, { flag: 'wx' });
        const effectiveFiles = files.map(file => file.path === 'world.mjs' ? { ...file, sha256: hash(source) } : file);
        await writeFile(path.join(folder, 'effective-artifact-files.json'), JSON.stringify(effectiveFiles, null, 2) + '\n', { flag: 'wx' });
        const context = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
        try {
          await context.route('**/world.mjs', route => route.fulfill({ contentType: 'text/javascript', body: source }));
          const page = await context.newPage();
          page.on('pageerror', error => report.errors.push(error.message));
          page.on('console', message => { if (message.type() === 'error') report.errors.push(message.text()); });
          await page.goto(`http://127.0.0.1:${server.address().port}`);
          await page.waitForFunction(() => window.cityFramework?.ready, null, { timeout: 60000 });
          await page.evaluate(async () => {
            const { SpatialViewport } = await import('./world.mjs'), original = SpatialViewport.prototype.render;
            SpatialViewport.prototype.render = function (...args) { window.disposalAtlas = this; return original.apply(this, args); };
            window.cityFramework.capture({ scenarioId: 'route-simulation-keyframes', selectedId: 'shipment-026', time: 0 });
          });
          await page.waitForFunction(() => !!window.disposalAtlas);
          const result = await page.evaluate(() => {
            const world = window.disposalAtlas, renderer = world.renderer, gl = renderer.getContext(), buffers = new Map();
            let instances = 0;
            world.scene.traverse(object => {
              if (!object.isInstancedMesh) return;
              instances++; object.frustumCulled = false;
              for (const key of ['instanceMatrix', 'instanceColor']) {
                const attribute = object[key]; if (!attribute) continue;
                const previous = attribute.onUploadCallback;
                attribute.onUpload(function () {
                  previous.call(this); buffers.set(gl.getParameter(gl.ARRAY_BUFFER_BINDING), { name: object.name, attribute: key });
                });
                attribute.needsUpdate = true;
              }
            });
            renderer.render(world.scene, world.camera);
            const target = world.sun.shadow.map;
            const shadowTexture = renderer.properties.get(target.texture).__webglTexture;
            const before = { buffers: [...buffers.keys()].filter(buffer => gl.isBuffer(buffer)).length, shadowTexture: gl.isTexture(shadowTexture) };
            window.cityFramework.dispose();
            const after = { buffers: [...buffers.keys()].filter(buffer => gl.isBuffer(buffer)).length, shadowTexture: gl.isTexture(shadowTexture) };
            world.dispose(); window.cityFramework.dispose();
            const repeat = { buffers: [...buffers.keys()].filter(buffer => gl.isBuffer(buffer)).length, shadowTexture: gl.isTexture(shadowTexture) };
            const result = { instances, trackedBuffers: buffers.size, before, after, repeat, contextLost: gl.isContextLost(),
              disposed: world.disposed, rendererDisposed: world.metrics.rendererDisposed, listeners: world.metrics.listeners,
              survivingAttributes: [...buffers.entries()].filter(([buffer]) => gl.isBuffer(buffer)).map(([, value]) => value) };
            renderer.forceContextLoss();
            return result;
          });
          assert.ok(result.before.buffers > 0); assert.equal(result.before.shadowTexture, true);
          assert.equal(result.contextLost, false); assert.equal(result.disposed, true); assert.equal(result.listeners, 0);
          if (id === 'explicit-disposal') {
            assert.equal(result.after.buffers, 0); assert.equal(result.after.shadowTexture, false);
            assert.deepEqual(result.repeat, result.after);
          }
          report.variants.push({ build, id, base, files: effectiveFiles, worldSha256: hash(source), result });
        } finally { await context.close(); }
      }
    } finally { await new Promise(resolve => server.close(resolve)); }
  }
  assert.deepEqual(report.errors, []); report.status = 'MEASURED';
} catch (error) { report.status = 'FAIL'; report.failure = error.stack; throw error; }
finally {
  await browser?.close(); report.completedAt = new Date().toISOString();
  await writeFile(path.join(output, 'report.json'), JSON.stringify(report, null, 2) + '\n', { flag: 'wx' });
}
console.log(JSON.stringify({ status: report.status, variants: report.variants.map(({ build, id, result }) => ({ build, id, ...result, survivingAttributes: undefined })) }));
