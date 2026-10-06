import { createRequire } from 'node:module';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';

const root = 'D:\\AMA-Capstone', scratch = path.dirname(fileURLToPath(import.meta.url));
const artifact = path.join(scratch, 'overnight-06-berth-contact-02'), output = path.join(scratch, 'overnight-hold-poc-01');
await mkdir(output, { recursive: false });
const require = createRequire(path.join(root, 'tools', 'ui-framework-tools', 'package.json'));
const { chromium } = require('@playwright/test');
const { startServer } = await import(pathToFileURL(path.join(root, 'tools', 'ui-framework-tools', 'scripts', 'server.mjs')));
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const original = await readFile(path.join(artifact, 'world.mjs'), 'utf8');
const helper = await readFile(path.join(scratch, 'overnight-working-deck.txt'), 'utf8');
const replace = (source, before, after) => {
  const newline = source.includes('\r\n') ? '\r\n' : '\n', expected = before.replaceAll('\n', newline);
  assert.ok(source.includes(expected), before); return source.replace(expected, after.replaceAll('\n', newline));
};
const variant = articulated => {
  let source = replace(original, "export function vessel(color = '#244452', { detail = true } = {}) {",
    `${helper}\nexport function vessel(color = '#244452', { detail = true, loading = false } = {}) {`);
  source = replace(source, '  beveledBox(group, [.54, .06, 1.45], [0, .28, -.02], deck);',
    `  workingDeck(group, { detail, loading, articulated: ${articulated} }, { deck, copper, dark });`);
  source = replace(source, `  for (let i = 0; i < 4; i++) {
    box(group, [.44, .06, .19], [0, .32, -.27 + i * .24], dark);
    beveledBox(group, [.4, .025, .165], [0, .364, -.27 + i * .24], copper);
  }`, '');
  source = replace(source, '  const berth = vessel(undefined, { detail });', '  const berth = vessel(undefined, { detail, loading: isBulk });');
  source = replace(source, '    for (let hold = 0; hold < 4; hold++) box(group, [.024, .07, .19], [side * .22, .345, -.27 + hold * .24], deck);',
    articulated ? '' : '    for (let hold = 0; hold < 4; hold++) if (!loading || hold !== 1) box(group, [.024, .07, .19], [side * .22, .345, -.27 + hold * .24], deck);');
  if (articulated) {
    source = replace(source, '  for (const z of [-.2, .28, .7]) {', '  for (const z of [-.16, .1, .36]) {');
    source = replace(source, '    cylinder(group, .05, .11, [0, .395, z], deck, 12);', `    cylinder(group, .032, .08, [0, .35, z], deck, 16);
    cylinder(group, .035, .018, [0, .396, z], dark, 16);
    beveledBox(group, [.075, .085, .075], [-.039, .675, z - .02], copper);
    box(group, [.047, .029, .007], [-.039, .691, z + .021], glass);
    box(group, [.07, .045, .075], [0, .728, z - .074], copper);`);
    source = replace(source, '    cylinder(group, .025, .43, [0, .66, z], copper, 10);', '    cylinder(group, .032, .49, [0, .65, z], copper, 16);');
    source = replace(source, '    beam(group, [0, .82, z], tip, .011, copper);', '    beam(group, [0, .82, z], tip, .018, copper);');
    source = replace(source, '    beam(group, [0, .89, z], tip, .008, copper);', '    beam(group, [0, .89, z], tip, .011, copper);');
  }
  return source;
};
const variants = [{ id: 'control', world: original }, { id: 'receiving-hold', world: variant(false) }, { id: 'working-deck', world: variant(true) }];
const files = JSON.parse(await readFile(path.join(scratch, 'overnight-06-captures-02', 'artifact-files.json')));
for (const file of files) assert.equal(hash(await readFile(path.join(artifact, file.path))), file.sha256);
const report = { status: 'RUNNING', artifact, files, createdAt: new Date().toISOString(),
  scope: 'Actual open receiving hold versus control, then coherent coamings/folding covers and grounded cross-deck shipboard cranes. Existing hull/proportions/materials/lighting/cameras retained. Supplemental PoC, not adopted.',
  launch: { channel: 'msedge', headless: true }, variants: [], errors: [] };
const server = await startServer({ root: artifact, port: 0 }), browser = await chromium.launch(report.launch);
report.browserVersion = browser.version();
try {
  for (const variant of variants) {
    const folder = path.join(output, variant.id); await mkdir(folder);
    const record = { id: variant.id, sources: [], captures: [] }; report.variants.push(record);
    const context = await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 2 });
    try {
      await writeFile(path.join(folder, 'world.mjs'), variant.world, { flag: 'wx' });
      record.sources.push({ file: 'world.mjs', sha256: hash(variant.world) });
      await context.route('**/world.mjs', route => route.fulfill({ contentType: 'text/javascript', body: variant.world }));
      const page = await context.newPage();
      page.on('pageerror', error => report.errors.push(`${variant.id}: ${error.message}`));
      page.on('console', message => { if (message.type() === 'error') report.errors.push(`${variant.id}: ${message.text()}`); });
      await page.goto(`http://127.0.0.1:${server.address().port}`);
      await page.waitForFunction(() => window.cityFramework?.ready, null, { timeout: 60000 });
      for (const [scenarioId, selectedId, name, selector] of [
        ['world-reverse-installation', 'installation-demo-sokhna', 'installation', '#workspace canvas[data-model-kind=port]'],
        ['presentation-evidence-journey', 'shipment-026', 'story', '#story-spatial-context canvas'],
        ['shipment-tracking-declaration', 'shipment-026', 'vessel', '#inspector canvas[data-model-kind=vessel]'],
      ]) for (const [index, time] of [0, 12, 0].entries()) {
        await page.evaluate(frame => window.cityFramework.capture(frame), { scenarioId, selectedId, time }); await page.waitForTimeout(250);
        const state = await page.evaluate(() => window.cityFramework.getState()); assert.equal(state.selectedId, selectedId); assert.deepEqual(state.miniatures.errors, []);
        const raw = Buffer.from((await page.locator(selector).evaluate(canvas => canvas.toDataURL())).split(',')[1], 'base64');
        const file = `${name}-${time}-${index}-native.png`; await writeFile(path.join(folder, file), raw, { flag: 'wx' });
        const capture = { file, sha256: hash(raw), scenarioId, selectedId, time, viewport: [1920, 1080], dpr: 2,
          renderer: state.renderer, miniatureTime: state.miniatures.time, primaryCamera: state.camera,
          miniatureCameras: state.miniatures.cameras, capturedAt: new Date().toISOString() };
        record.captures.push(capture);
        if (index === 2) assert.equal(capture.sha256, record.captures.find(item => item.scenarioId === scenarioId && item.time === 0).sha256);
        if (index === 0) {
          const full = `${name}-full.png`, bytes = await page.screenshot({ path: path.join(folder, full) });
          record.captures.push({ ...capture, file: full, sha256: hash(bytes), kind: 'full-page' });
        }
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
