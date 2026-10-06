import { createRequire } from 'node:module';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
const root = 'D:\\AMA-Capstone', scratch = path.dirname(fileURLToPath(import.meta.url));
const output = path.join(scratch, 'six-hour-elevation-normals-poc-01');
await mkdir(output, { recursive: false });
const require = createRequire(path.join(root, 'tools', 'ui-framework-tools', 'package.json'));
const { chromium } = require('@playwright/test');
const { startServer } = await import(pathToFileURL(path.join(root, 'tools', 'ui-framework-tools', 'scripts', 'server.mjs')));
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const artifact = path.join(scratch, 'six-hour-12-route-context');
const original = await readFile(path.join(artifact, 'world.mjs'), 'utf8');
const rawBytes = await readFile(path.join(scratch, 'six-hour-elevation-data-01', 'elevation-grid.json'));
assert.equal(hash(rawBytes), '3c4d3d9c050c4155a792ab2fb8a877cde1005064bc743953411df32c4527bed4');
const raw = JSON.parse(rawBytes), smoothBytes = await readFile(path.join(artifact, 'elevation-grid.json')), smooth = JSON.parse(smoothBytes);
assert.equal(raw.width, smooth.width); assert.equal(raw.height, smooth.height);
const { width, height } = raw, limit = .45, step = raw.stepDegrees * 2;
const residual = raw.values.map((value, index) => (Math.max(0, value) - smooth.values[index]) * .00065);
const values = [], encode = value => Math.round((Math.max(-limit, Math.min(limit, value)) / limit * .5 + .5) * 255);
for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
  const l = Math.max(0, x - 1), r = Math.min(width - 1, x + 1), s = Math.max(0, y - 1), n = Math.min(height - 1, y + 1);
  values.push(encode((residual[y * width + r] - residual[y * width + l]) / ((r - l) * step)),
    encode(-(residual[n * width + x] - residual[s * width + x]) / ((n - s) * step)), 0, 255);
}
const detail = JSON.stringify({ width, height, limit, values });
await writeFile(path.join(output, 'elevation-detail.json'), detail, { flag: 'wx' });
function replace(source, from, to) { assert.equal(source.split(from).length, 2, from); return source.replace(from, to); }
const sourceBase = original.replace(/\r\n/g, '\n');
const oldNormals = `vec2 uv = atlasPosition.xz * 3.7;
        vec2 slope = surfaceGradient(uv);
        float detailFade = 1. - smoothstep(.1, .8, length(fwidth(uv)));
        normal = normalize(normal + mat3(viewMatrix) * vec3(-slope.x, 0., -slope.y) * .065 * detailFade);`;
const report = { status: 'RUNNING', scope: 'Offline elevation residual shading experiment; vertex geometry, cameras, light and UI unchanged',
  artifact, rawGridHash: hash(rawBytes), smoothGridHash: hash(smoothBytes), detailHash: hash(detail),
  derivation: 'Central differences of clamped raw minus smoothed elevation at0.00065scale, world-Z north inversion; residual slope clamped +/-0.45 and encoded RG8. Shore/foundation attenuation by actual vertex elevation.',
  variants: [] };
const server = await startServer({ root: artifact, port: 0 }), browser = await chromium.launch({ channel: 'msedge', headless: true });
try {
  for (const [id, gain] of [['control', 0], ['residual-half', .5], ['residual-full', 1]]) {
    let source = sourceBase;
    if (gain) {
      source = "import elevationDetail from './elevation-detail.json' with { type: 'json' };\n" + source;
      source = replace(source, 'function terrain(data) {', `function terrain(data) {
  const detailTexture = new THREE.DataTexture(Uint8Array.from(elevationDetail.values), elevationDetail.width, elevationDetail.height, THREE.RGBAFormat);
  detailTexture.magFilter = detailTexture.minFilter = THREE.LinearFilter; detailTexture.generateMipmaps = false; detailTexture.needsUpdate = true;`);
      source = replace(source, "const mat = material('#ffffff', { roughness: .92, envMapIntensity: .18 });", "const mat = material('#ffffff', { roughness: .92, envMapIntensity: .18 });\n  mat.addEventListener('dispose', () => detailTexture.dispose());");
      source = replace(source, "shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\\nvarying vec3 atlasPosition;')",
        "shader.uniforms.elevationDetail = { value: detailTexture };\n    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\\nvarying vec3 atlasPosition;')");
      source = replace(source, '\\nvarying vec3 atlasPosition;\\n${SURFACE_NOISE}', '\\nvarying vec3 atlasPosition; uniform sampler2D elevationDetail;\\n${SURFACE_NOISE}');
      source = replace(source, oldNormals, `vec2 uv = (vec2((atlasPosition.x + 90.) / 180., (-atlasPosition.z + 72.) / 144.) * vec2(600., 480.) + .5) / vec2(601., 481.);
        vec2 slope = (texture2D(elevationDetail, uv).rg * 2. - 1.) * .45;
        float detailFade = smoothstep(.10, .8, atlasPosition.y);
        normal = normalize(normal + mat3(viewMatrix) * vec3(-slope.x, 0., -slope.y) * ${gain.toFixed(2)} * detailFade);`);
      source = replace(source, "'carbon-harbor-terrain-pigment-v7'", `'terrain-residual-poc-${gain}'`);
    }
    await writeFile(path.join(output, `${id}-world.mjs`), source, { flag: 'wx' });
    const record = { id, sourceSha256: hash(source), frames: [], errors: [] }; report.variants.push(record);
    const context = await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 2 });
    try {
      await context.route('**/elevation-detail.json', route => route.fulfill({ status: 200, contentType: 'application/json', body: detail }));
      await context.route('**/world.mjs', route => route.fulfill({ status: 200, contentType: 'text/javascript', body: source }));
      const page = await context.newPage();
      page.on('pageerror', error => record.errors.push(error.message));
      page.on('console', message => { if (message.type() === 'error') record.errors.push(message.text()); });
      await page.goto(`http://127.0.0.1:${server.address().port}`);
      await page.waitForFunction(() => window.cityFramework?.ready, null, { timeout: 60000 });
      for (const scenarioId of ['world-approved-overview', 'route-simulation-keyframes', 'world-port-angle']) {
        await page.evaluate(frame => window.cityFramework.capture(frame), { scenarioId, selectedId: 'shipment-026', time: 0 });
        await page.waitForTimeout(150);
        const state = await page.evaluate(() => window.cityFramework.getState()), file = `${id}-${scenarioId}.png`;
        const bytes = await page.screenshot({ path: path.join(output, file) });
        record.frames.push({ file, sha256: hash(bytes), camera: state.camera, renderer: state.renderer, triangles: state.triangles,
          viewport: [1920, 1080], dpr: 2, time: state.time, capturedAt: new Date().toISOString() });
      }
      await page.evaluate(() => window.cityFramework.dispose()); assert.deepEqual(record.errors, []);
    } finally { await context.close(); }
  }
  report.status = 'CAPTURED';
} catch (error) { report.status = 'FAIL'; report.failure = error.stack; throw error; }
finally { await browser.close(); await new Promise(resolve => server.close(resolve)); await writeFile(path.join(output, 'report.json'), JSON.stringify(report, null, 2)); }
console.log(JSON.stringify({ status: report.status, output }));
