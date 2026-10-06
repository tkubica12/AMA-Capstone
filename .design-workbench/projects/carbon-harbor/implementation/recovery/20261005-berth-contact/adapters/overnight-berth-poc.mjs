import { createRequire } from 'node:module';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';

const root = 'D:\\AMA-Capstone', scratch = path.dirname(fileURLToPath(import.meta.url));
const artifact = path.join(scratch, 'overnight-05-story-harbor-03'), output = path.join(scratch, 'overnight-berth-poc-02');
await mkdir(output, { recursive: false });
const require = createRequire(path.join(root, 'tools', 'ui-framework-tools', 'package.json'));
const { chromium } = require('@playwright/test');
const { startServer } = await import(pathToFileURL(path.join(root, 'tools', 'ui-framework-tools', 'scripts', 'server.mjs')));
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const original = await readFile(path.join(artifact, 'world.mjs'), 'utf8');
const hardware = await readFile(path.join(scratch, 'overnight-berth-detail.mjs'), 'utf8');
const replace = (source, before, after) => {
  const newline = source.includes('\r\n') ? '\r\n' : '\n';
  const expected = before.replaceAll('\n', newline);
  assert.ok(source.includes(expected), before);
  return source.replace(expected, after.replaceAll('\n', newline));
};
let contact = "import { berthDetail } from './berth-detail.mjs';\n" + original;
contact = replace(contact, "  beveledBox(group, [3.1, .12, .5], [0, -.04, 1.25], stone);",
  "  beveledBox(group, [3.1, (top - bottom) / scale, .58], [0, ((top + bottom) / 2 - .055) / scale, 1.21], stone);");
contact = replace(contact, `  for (const x of [-1.3, -.65, 0, .65, 1.3]) {
    cylinder(group, .04, .1, [x, .22, 1.4], dark, 8);
    box(group, [.13, .04, .05], [x, .28, 1.4], metal);
  }`, '');
contact = replace(contact, `  for (const x of [-1.45, -.75, 0, .75, 1.45]) {
    cylinder(group, .045, .17, [x, .045, .91], dark, 12).rotation.x = Math.PI / 2;
    for (const dx of [-.045, .045]) box(group, [.012, .14, .012], [x + dx, .11, .943], metal);
  }`, '');
contact = replace(contact, "[-1.48 + joint * .225, .021, 1.25]", "[-1.48 + joint * .225, .142, 1.25]");
contact = replace(contact, '  group.userData.berth = berth;', '  group.userData.berth = berth;\n  berthDetail(group, berth, detail);');
let loader = replace(contact, 'const outletBottom = hatch.y + .12, outletTop = 1.14', 'const outletBottom = hatch.y + .12, outletTop = .87');
loader = replace(loader, '[hatch.x, 1.23, hatch.z]', '[hatch.x, .96, hatch.z]');
loader = replace(loader, 'const discharge = cylinder(group, .045,', 'const discharge = cylinder(group, .026,');
loader = replace(loader, 'cylinder(group, .049, .012, [hatch.x,', 'cylinder(group, .030, .008, [hatch.x,');
const variants = [{ id: 'control', world: original }, { id: 'connected-berth', world: contact }, { id: 'connected-slim-loader', world: loader }];
const files = JSON.parse(await readFile(path.join(scratch, 'overnight-05-captures', 'artifact-files.json')));
for (const file of files) assert.equal(hash(await readFile(path.join(artifact, file.path))), file.sha256);
const report = { status: 'RUNNING', artifact, files, createdAt: new Date().toISOString(),
  scope: 'Bounded actual berth relationship: control vs continuous quay at main apron height, seated scale-reduced bollards, seaward fenders and real mooring lines; plus separately shortened/slimmer loader. Existing hull, terminal primary forms, lighting/materials and cameras unchanged. Supplemental, not adopted.',
  launch: { channel: 'msedge', headless: true }, variants: [], errors: [] };
const server = await startServer({ root: artifact, port: 0 }), browser = await chromium.launch(report.launch);
report.browserVersion = browser.version();
try {
  for (const variant of variants) {
    const folder = path.join(output, variant.id); await mkdir(folder);
    const record = { id: variant.id, sources: [], captures: [] }; report.variants.push(record);
    const context = await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 2 });
    try {
      for (const [file, body] of [['world.mjs', variant.world], ['berth-detail.mjs', hardware]]) {
        await writeFile(path.join(folder, file), body, { flag: 'wx' });
        record.sources.push({ file, sha256: hash(body) });
        await context.route(`**/${file}`, route => route.fulfill({ contentType: 'text/javascript', body }));
      }
      const page = await context.newPage();
      page.on('pageerror', error => report.errors.push(`${variant.id}: ${error.message}`));
      page.on('console', message => { if (message.type() === 'error') report.errors.push(`${variant.id}: ${message.text()}`); });
      await page.goto(`http://127.0.0.1:${server.address().port}`);
      await page.waitForFunction(() => window.cityFramework?.ready, null, { timeout: 60000 });
      for (const [scenarioId, selectedId, name, selector] of [
        ['world-reverse-installation', 'installation-demo-sokhna', 'installation', '#workspace canvas[data-model-kind=port]'],
        ['presentation-evidence-journey', 'shipment-026', 'story', '#story-spatial-context canvas'],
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
