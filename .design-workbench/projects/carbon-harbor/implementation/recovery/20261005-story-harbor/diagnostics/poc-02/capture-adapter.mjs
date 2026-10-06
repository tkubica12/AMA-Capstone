import { createRequire } from 'node:module';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';

const root = 'D:\\AMA-Capstone', scratch = path.dirname(fileURLToPath(import.meta.url));
const artifact = path.join(scratch, 'overnight-04-terminal-context'), output = path.join(scratch, 'overnight-story-harbor-poc-02');
await mkdir(output, { recursive: false });
const require = createRequire(path.join(root, 'tools', 'ui-framework-tools', 'package.json'));
const { chromium } = require('@playwright/test');
const { startServer } = await import(pathToFileURL(path.join(root, 'tools', 'ui-framework-tools', 'scripts', 'server.mjs')));
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const original = {};
for (const file of ['app.mjs', 'miniatures.mjs', 'views.mjs', 'styles.css']) original[file] = await readFile(path.join(artifact, file), 'utf8');
const replace = (source, before, after) => { assert.ok(source.includes(before), before); return source.replace(before, after); };
let app = replace(original['app.mjs'], "const preference = matchMedia('(prefers-reduced-motion: reduce)');",
  "const preference = matchMedia('(prefers-reduced-motion: reduce)');\nconst storyDesktop = matchMedia('(min-width:1200px)');");
app = replace(app, "  markup('#story-spatial-context', renderStoryInstallation(scene, state));", `  markup('#story-spatial-context', renderStoryInstallation(scene, state));
  const storyCanvas = $('#story-spatial-context canvas');
  const harbor = state.mode === 'story' && state.chapter === 'evidence' && storyDesktop.matches && world.available && Boolean(storyCanvas);
  app.dataset.storyHarbor = String(harbor);
  if (storyCanvas) storyCanvas.dataset.modelFraming = harbor ? 'harbor' : '';
  if (harbor) { $('#story-spatial-context').hidden = false; $('#story-link-leader').hidden = true; }`);
app = replace(app, '  world.setVisible(spatial);', '  world.setVisible(spatial && !harbor);');
app = replace(app, '  if (spatial) world.resize();', '  if (spatial && !harbor) world.resize();');
app = replace(app, "      caption.hidden = storyLeader.hidden = !hasStoryContext;", `      const harbor = app.dataset.storyHarbor === 'true';
      caption.hidden = harbor ? false : !hasStoryContext;
      storyLeader.hidden = harbor || !hasStoryContext;`);
app = replace(app, '      if (hasStoryContext) {', '      if (hasStoryContext && !harbor) {');
app = replace(app, "  $('#view-select').innerHTML = scenarios.map", "  listen(storyDesktop, 'change', () => render());\n  $('#view-select').innerHTML = scenarios.map");
let views = replace(original['views.mjs'],
  "return `<small>Linked supplier installation / illustrative detail</small><strong>${escape(shipment.supplier)}</strong><span>${escape(shipment.displayId)} / retained source v1 / p.2</span>${modelPreview('port', route.from, shipment.supplier, false, false)}<small>Representative geometry / not a surveyed site</small>`;",
  "return `<div class=\"story-harbor-label\"><small>Linked supplier installation / illustrative detail</small><strong>${escape(shipment.supplier)}</strong><span>${escape(shipment.displayId)} / retained source v1 / p.2</span><small>Representative geometry / not a surveyed site</small></div>${modelPreview('port', route.from, shipment.supplier, false, false)}`;");
const css = `${original['styles.css']}
@media(min-width:1200px){
  #app[data-story-harbor=true] #spatial{display:none}
  #app[data-story-harbor=true] #main::after{z-index:2;background:linear-gradient(90deg,#061b2af5 0%,#061b2ae8 25%,#061b2a88 43%,transparent 65%),linear-gradient(0deg,#061b2a88,transparent 35%)}
  #app[data-story-harbor=true] #story-spatial-context{inset:0!important;width:100%;height:100%;z-index:1;padding:0;border:0;border-radius:0;pointer-events:none;text-shadow:none}
  #app[data-story-harbor=true] #story-spatial-context>.model-preview{display:block;position:absolute;inset:0;width:100%;height:100%;margin:0;border:0;border-radius:0}
  #app[data-story-harbor=true] #story-spatial-context canvas{width:100%;height:100%;border-radius:0}
  #app[data-story-harbor=true] #story-spatial-context .preview-caption{position:absolute;right:6vw;bottom:2vh;background:#061b2ab8;padding:4px 10px;border-radius:4px}
  #app[data-story-harbor=true] #story-spatial-context .preview-qualification{display:none}
  #app[data-story-harbor=true] .story-harbor-label{position:absolute;right:6vw;bottom:7vh;z-index:2;background:#061b2ade;border-left:2px solid var(--copper);padding:12px 16px;max-width:36vw}
  #app[data-story-harbor=true] .story-harbor-label strong{font-size:21px}
  #app[data-story-harbor=true] .story-harbor-label span{font-size:13px;margin-bottom:5px}
  #app[data-story-harbor=true] .story-harbor-label small{font-size:12px}
}
`;
const cameraSource = (elevation, azimuth) => {
  let source = replace(original['miniatures.mjs'], '          rig.camera.aspect = width / height; rig.camera.zoom = 1;', `          const harbor = canvas.dataset.modelFraming === 'harbor';
          rig.camera.clearViewOffset();
          rig.camera.aspect = width / height; rig.camera.zoom = 1;`);
  source = replace(source, '          const theta = -.9 + Math.sin(this.time * .14) * .28;',
    `          const theta = harbor ? ${azimuth} + Math.sin(this.time * .14) * .12 : -.9 + Math.sin(this.time * .14) * .28;`);
  source = replace(source, '          rig.camera.lookAt(rig.target); rig.camera.updateMatrixWorld();', `
          if (harbor) rig.camera.position.copy(rig.target).add(new THREE.Vector3(Math.sin(theta) * distance * Math.sqrt(1 - ${elevation} ** 2), distance * ${elevation}, Math.cos(theta) * distance * Math.sqrt(1 - ${elevation} ** 2)));
          rig.camera.lookAt(rig.target); rig.camera.updateMatrixWorld();`);
  source = replace(source, '          rig.water.userData.time.value = this.time;', `
          if (harbor) {
            rig.camera.zoom = 1; rig.camera.updateProjectionMatrix();
            const projected = rig.corners.map(corner => corner.clone().project(rig.camera));
            const xExtent = Math.max(...projected.map(point => Math.abs(point.x)));
            const yExtent = Math.max(...projected.map(point => Math.abs(point.y)));
            rig.camera.zoom = Math.min(2.4, .55 / xExtent, .82 / yExtent);
            rig.camera.setViewOffset(width, height, -width * .19, -height * .05, width, height);
            globalThis.__storyPocCamera = { position: rig.camera.position.toArray(), target: rig.target.toArray(), zoom: rig.camera.zoom, fov: rig.camera.fov, view: { ...rig.camera.view } };
          }
          rig.water.userData.time.value = this.time;`);
  return source;
};
const variants = [
  { id: 'control', sources: original },
  { id: 'harbor-high', sources: { ...original, 'app.mjs': app, 'views.mjs': views, 'styles.css': css, 'miniatures.mjs': cameraSource(.54, -.9) } },
  { id: 'harbor-low', sources: { ...original, 'app.mjs': app, 'views.mjs': views, 'styles.css': css, 'miniatures.mjs': cameraSource(.32, -.55) } },
];
const files = JSON.parse(await readFile(path.join(scratch, 'overnight-04-captures', 'artifact-files.json')));
for (const file of files) assert.equal(hash(await readFile(path.join(artifact, file.path))), file.sha256);
const report = { status: 'RUNNING', artifact, files, createdAt: new Date().toISOString(),
  scope: 'Evidence Story composition: existing inset over atlas vs one full-viewport genuine harbor scene with high/low bounded cameras. Same models/materials/light/water, claims, source actions and fixtures. Desktop only; narrow layouts retain prior context. Supplemental PoC, not adopted.',
  variants: [], errors: [] };
const server = await startServer({ root: artifact, port: 0 }), browser = await chromium.launch({ channel: 'msedge', headless: true });
report.browserVersion = browser.version();
try {
  for (const variant of variants) {
    const folder = path.join(output, variant.id); await mkdir(folder);
    const record = { id: variant.id, sources: [], captures: [], checks: {} }; report.variants.push(record);
    const context = await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 2 });
    try {
      for (const [file, body] of Object.entries(variant.sources)) {
        await writeFile(path.join(folder, file), body, { flag: 'wx' }); record.sources.push({ file, sha256: hash(body) });
        await context.route(`**/${file}`, route => route.fulfill({ contentType: file.endsWith('.css') ? 'text/css' : 'text/javascript', body }));
      }
      const page = await context.newPage();
      page.on('pageerror', error => report.errors.push(`${variant.id}: ${error.message}`));
      page.on('console', message => { if (message.type() === 'error') report.errors.push(`${variant.id}: ${message.text()}`); });
      await page.goto(`http://127.0.0.1:${server.address().port}`);
      await page.waitForFunction(() => window.cityFramework?.ready, null, { timeout: 60000 });
      for (const [width, height] of [[1920, 1080], [1440, 900]]) {
        await page.setViewportSize({ width, height });
        for (const [index, time] of [0, 12, 0].entries()) {
          const frame = { scenarioId: 'presentation-evidence-journey', selectedId: 'shipment-026', time };
          await page.evaluate(frame => window.cityFramework.capture(frame), frame); await page.waitForTimeout(250);
          const state = await page.evaluate(() => window.cityFramework.getState());
          assert.equal(state.selectedId, frame.selectedId); assert.equal(state.miniatures.visible, 1); assert.deepEqual(state.miniatures.errors, []);
          assert.equal(await page.locator('#story-spatial-context canvas').getAttribute('data-model-id'), 'port-ain-sokhna');
          const file = `story-${width}-${time}-${index}.png`, bytes = await page.screenshot({ path: path.join(folder, file) });
          const camera = await page.evaluate(() => globalThis.__storyPocCamera ?? null);
          const canvasBytes = await page.locator('#story-spatial-context canvas').screenshot({ path: path.join(folder, file.replace('.png', '-canvas.png')) });
          const capture = { ...frame, file, sha256: hash(bytes), viewport: [width, height], dpr: 2, primaryCamera: state.camera,
            canvasSha256: hash(canvasBytes), miniatureCamera: camera, miniatureTime: state.miniatures.time, renderer: state.renderer, capturedAt: new Date().toISOString() };
          record.captures.push(capture);
          if (index === 2) {
            const first = record.captures.find(item => item.viewport[0] === width && item.time === 0);
            capture.fullFrameExactRepeat = capture.sha256 === first.sha256;
            capture.canvasElementScreenshotExactRepeat = capture.canvasSha256 === first.canvasSha256;
          }
          const rawCanvas = Buffer.from((await page.locator('#story-spatial-context canvas').evaluate(canvas => canvas.toDataURL('image/png'))).split(',')[1], 'base64');
          capture.rawCanvasFile = file.replace('.png', '-raw-canvas.png');
          await writeFile(path.join(folder, capture.rawCanvasFile), rawCanvas, { flag: 'wx' });
          capture.rawCanvasSha256 = hash(rawCanvas);
          if (index === 2) {
            capture.rawCanvasExactRepeat = capture.rawCanvasSha256 === record.captures.find(item => item.viewport[0] === width && item.time === 0).rawCanvasSha256;
            assert.equal(capture.rawCanvasExactRepeat, true);
          }
          record.checks.sourceAboveScene = await page.locator('#story .source-excerpt').evaluate(source => {
            const rect = source.getBoundingClientRect();
            return [[.1, .1], [.9, .1], [.1, .9], [.9, .9], [.5, .5]].every(([x, y]) => source.contains(document.elementFromPoint(rect.left + rect.width * x, rect.top + rect.height * y)));
          });
          assert.equal(record.checks.sourceAboveScene, true);
        }
      }
      await page.setViewportSize({ width: 1000, height: 900 });
      await page.waitForTimeout(300);
      if (variant.id !== 'control') assert.equal(await page.locator('#app').getAttribute('data-story-harbor'), 'false');
      record.checks.narrowRestoresAtlas = await page.locator('#spatial').isVisible(); assert.equal(record.checks.narrowRestoresAtlas, true);
      await page.setViewportSize({ width: 1920, height: 1080 }); await page.waitForTimeout(300);
      await page.locator('#story [data-action=inspect-story]').click(); await page.waitForTimeout(200);
      assert.equal((await page.evaluate(() => window.cityFramework.getState())).viewId, 'document-provenance-review');
      record.checks.sourceActionRetained = true;
      await page.locator('#header [data-action=story]').click(); await page.waitForTimeout(250);
      assert.equal((await page.evaluate(() => window.cityFramework.getState())).viewId, 'presentation-evidence-journey');
      record.checks.storyReturnRetained = true;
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
