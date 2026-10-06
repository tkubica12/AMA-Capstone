import { createRequire } from 'node:module';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
const root = 'D:\\AMA-Capstone', scratch = path.dirname(fileURLToPath(import.meta.url));
const output = path.join(scratch, 'six-hour-story-stage-poc-02');
await mkdir(output, { recursive: false });
const require = createRequire(path.join(root, 'tools', 'ui-framework-tools', 'package.json'));
const { chromium } = require('@playwright/test');
const { startServer } = await import(pathToFileURL(path.join(root, 'tools', 'ui-framework-tools', 'scripts', 'server.mjs')));
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const artifact = path.join(scratch, 'six-hour-12-route-context');
const original = Object.fromEntries(await Promise.all(['miniatures.mjs', 'styles.css', 'views.mjs'].map(async file => [file, await readFile(path.join(artifact, file), 'utf8')])));
function replace(source, from, to) { assert.equal(source.split(from).length, 2, from); return source.replace(from, to); }
const stage = [
  ['sceneFor(kind, id) {', 'sceneFor(kind, id, presentation = false) {'],
  ['const key = `${kind}:${id}`;', 'const key = `${kind}:${id}:${presentation}`;'],
  ["scene.background = new THREE.Color('#092b40');", "scene.background = presentation ? null : new THREE.Color('#092b40');"],
  ['scene.add(backland());', 'if (!presentation) scene.add(backland());'],
  ['const water = ocean(); scene.add(model, water);', 'const water = ocean(); water.visible = !presentation; scene.add(model, water);'],
  ['this.sceneFor(canvas.dataset.modelKind, canvas.dataset.modelId)', "this.sceneFor(canvas.dataset.modelKind, canvas.dataset.modelId, Boolean(canvas.closest('#story-spatial-context')))"],
];
const stageCss = '\n@media(min-width:1200px){#story-spatial-context canvas{height:clamp(300px,44vh,490px)}#story-spatial-context .model-preview{overflow:visible}}\n';
const documentFrom = '<h2>Demo Sokhna Cement</h2><div class="excerpt-fact"><mark>18,000 t</mark><span>clinker / SHP-026</span></div>';
const documentTo = '<h2>Demo Sokhna Cement</h2><dl class="excerpt-fields"><div><dt>Product</dt><dd>Clinker</dd></div><div><dt>Declared mass</dt><dd><mark>18,000 t</mark></dd></div><div><dt>Shipment</dt><dd>SHP-026</dd></div><div><dt>Origin</dt><dd>Egypt</dd></div></dl>';
const documentCss = '\n.story-evidence .source-excerpt{padding:18px;gap:6px 16px}.story-evidence .source-label{padding-bottom:8px}.story-evidence .source-excerpt h2{grid-column:1/-1;font-size:22px}.excerpt-fields{grid-column:1/-1;display:grid;grid-template-columns:1fr 1fr;gap:4px 20px;margin:0}.excerpt-fields>div{border-top:1px solid #b8bdb5;padding-top:4px;display:flex;align-items:baseline;justify-content:space-between;gap:8px}.excerpt-fields dt{font-size:12px;color:#435766}.excerpt-fields dd{margin:0;font-size:15px}.excerpt-fields mark{font-size:20px}\n';
const report = { status: 'RUNNING', scope: 'Story-only component composition alternatives; frozen world camera and source facts preserved', artifact, variants: [] };
const server = await startServer({ root: artifact, port: 0 }), browser = await chromium.launch({ channel: 'msedge', headless: true });
try {
  for (const id of ['control', 'lower-framed', 'document-framed']) {
    const sources = { ...original };
    if (id !== 'control') {
      sources['styles.css'] += stageCss;
    }
    if (id !== 'control') {
      sources['miniatures.mjs'] = replace(sources['miniatures.mjs'],
        'Math.sin(theta) * distance * .84, distance * .54, Math.cos(theta) * distance * .84',
        "Math.sin(theta) * distance * (canvas.closest('#story-spatial-context') ? .94 : .84), distance * (canvas.closest('#story-spatial-context') ? .34 : .54), Math.cos(theta) * distance * (canvas.closest('#story-spatial-context') ? .94 : .84)");
    }
    if (id === 'document-framed') {
      sources['views.mjs'] = replace(sources['views.mjs'], documentFrom, documentTo);
      sources['styles.css'] += documentCss;
    }
    const record = { id, sources: {}, frames: [], errors: [] }; report.variants.push(record);
    const context = await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 2 });
    try {
      for (const [file, source] of Object.entries(sources)) {
        await writeFile(path.join(output, `${id}-${file}`), source, { flag: 'wx' });
        record.sources[file] = hash(source);
        await context.route(`**/${file}`, route => route.fulfill({ status: 200, contentType: file.endsWith('.css') ? 'text/css' : 'text/javascript', body: source }));
      }
      const page = await context.newPage();
      page.on('pageerror', error => record.errors.push(error.message));
      page.on('console', message => { if (message.type() === 'error') record.errors.push(message.text()); });
      await page.goto(`http://127.0.0.1:${server.address().port}`);
      await page.waitForFunction(() => window.cityFramework?.ready, null, { timeout: 60000 });
      for (const time of [0, 12]) {
        await page.evaluate(frame => window.cityFramework.capture(frame), { scenarioId: 'presentation-evidence-journey', selectedId: 'shipment-026', time });
        await page.waitForTimeout(200);
        const state = await page.evaluate(() => window.cityFramework.getState()), file = `${id}-${time}.png`;
        const bytes = await page.screenshot({ path: path.join(output, file) });
        record.frames.push({ file, sha256: hash(bytes), camera: state.camera, renderer: state.renderer,
          viewport: [1920, 1080], dpr: 2, time, capturedAt: new Date().toISOString() });
      }
      await page.evaluate(() => window.cityFramework.dispose()); assert.deepEqual(record.errors, []);
    } finally { await context.close(); }
  }
  report.status = 'CAPTURED';
} catch (error) { report.status = 'FAIL'; report.failure = error.stack; throw error; }
finally { await browser.close(); await new Promise(resolve => server.close(resolve)); await writeFile(path.join(output, 'report.json'), JSON.stringify(report, null, 2)); }
console.log(JSON.stringify({ status: report.status, output }));
