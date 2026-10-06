import { createRequire } from 'node:module';
import { cp, readFile, writeFile, mkdir, readdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
const root = 'D:\\AMA-Capstone', scratch = path.dirname(fileURLToPath(import.meta.url));
const output = path.join(scratch, 'six-hour-regional-poc-01');
const require = createRequire(path.join(root, 'tools', 'ui-framework-tools', 'package.json'));
const THREE = require('three'), { chromium } = require('@playwright/test');
const { startServer } = await import(pathToFileURL(path.join(root, 'tools', 'ui-framework-tools', 'scripts', 'server.mjs')));
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const triangulate = polygon => {
  const shape = new THREE.Shape(polygon[0].map(([lon, lat]) => new THREE.Vector2(2 * (lon - 15), 2 * (lat - 36))));
  for (const hole of polygon.slice(1)) shape.holes.push(new THREE.Path(hole.map(([lon, lat]) => new THREE.Vector2(2 * (lon - 15), 2 * (lat - 36)))));
  const geometry = new THREE.ShapeGeometry(shape), positions = geometry.attributes.position;
  const result = { points: Array.from({ length: positions.count }, (_, index) => [positions.getX(index), positions.getY(index)]), indices: geometry.index.array.slice() };
  geometry.dispose(); return result;
};
async function identity(artifact) {
  const files = await readdir(artifact, { recursive: true, withFileTypes: true });
  return Promise.all(files.filter(file => file.isFile()).map(async file => {
    const absolute = path.join(file.parentPath, file.name);
    return { path: path.relative(artifact, absolute), sha256: hash(await readFile(absolute)) };
  }));
}
const phase = process.argv[2];
assert.ok(['build', 'capture'].includes(phase));
if (phase === 'build') {
  await mkdir(output, { recursive: false });
  const report = { scope: 'Mediterranean high-detail elevation and smooth global height compression; unchanged camera, lighting, materials and maximum-height/geometry guards. Not adopted or accepted.', status: 'RUNNING', variants: [] };
  try {
    for (const id of ['control', 'alpine-soft', 'regional-soft']) {
      const artifact = path.join(output, id), record = { id, artifact, errors: [], frames: [] };
      report.variants.push(record);
      await cp(id === 'alpine-soft' ? path.join(scratch, 'six-hour-alpine-poc-02', 'alpine-soft') : path.join(scratch, 'six-hour-12-route-context'), artifact, { recursive: true, errorOnExist: true, force: false });
      if (id === 'regional-soft') {
        await cp(path.join(scratch, 'six-hour-regional-data-01', 'elevation-grid.json'), path.join(artifact, 'alpine-grid.json'));
        await cp(path.join(scratch, 'six-hour-regional-data-01', 'provenance.json'), path.join(artifact, 'data', 'alpine-source.json'));
        const motionPath = path.join(artifact, 'motion.mjs'), original = await readFile(motionPath, 'utf8');
        const from = 'return Math.min(2, .035 + Math.max(0, elevationAt(lon, lat)) * .00065);';
        assert.equal(original.split(from).length, 2);
        await writeFile(motionPath, `import alpine from './alpine-grid.json' with { type: 'json' };\n` + original.replace(from, `let height = elevationAt(lon, lat);
  const [west, south, east, north] = alpine.bounds;
  if (lon > west && lon < east && lat > south && lat < north) {
    const blend = eased(Math.min(1, lon - west, east - lon, lat - south, north - lat));
    height += (alpineAt(lon, lat) - height) * blend;
  }
  return .035 + 1.965 * Math.tanh(Math.max(0, height) * .00065 / 1.965);`) + '\nconst alpineAt = createElevationSampler(alpine);\n');
        const { portPlacement } = await import(pathToFileURL(path.join(artifact, 'spatial-geometry.mjs')));
        const { buildTerrainData, encodeTerrain } = await import(pathToFileURL(path.join(artifact, 'terrain-data.mjs')));
        const { waterwayMasks, subtractWaterways, waterwayShoreFactor } = await import(pathToFileURL(path.join(artifact, 'waterway-geometry.mjs')));
        const scene = JSON.parse(await readFile(path.join(artifact, 'data', 'scene.json')));
        const land = JSON.parse(await readFile(path.join(artifact, 'data', 'land.json')));
        const waterways = JSON.parse(await readFile(path.join(artifact, 'data', 'waterways.json')));
        const masks = waterwayMasks(waterways, triangulate);
        const terrain = buildTerrainData(land.polygons, scene.ports.map(port => portPlacement(port, land.polygons)), triangulate, waterwayShoreFactor(masks));
        record.terrainTriangles = terrain.indices.length / 3;
        assert.ok(record.terrainTriangles < 600000, 'Unchanged conservative PoC triangle ceiling');
        const clipped = subtractWaterways(terrain, masks);
        for (let i = 1; i < clipped.positions.length; i += 3) assert.ok(clipped.positions[i] <= 2.001);
        await writeFile(path.join(artifact, 'data', 'terrain.bin'), new Uint8Array(encodeTerrain(clipped)));
        const build = JSON.parse(await readFile(path.join(artifact, 'build.json')));
        Object.assign(build, { builtAt: new Date().toISOString(), status: 'diagnostic-prototype-not-accepted',
          geometry: 'Prior retained ETOPO1 relief plus mixed SRTM/GMTED2010/ETOPO1 Mediterranean detail. Source provenance retained; not survey data.' });
        await writeFile(path.join(artifact, 'build.json'), JSON.stringify(build, null, 2));
      }
      record.files = await identity(artifact);
    }
    report.status = 'BUILT';
  } catch (error) { report.status = 'FAIL'; report.failure = error.stack; throw error; }
  finally { await writeFile(path.join(output, 'build.json'), JSON.stringify(report, null, 2), { flag: 'wx' }); }
  console.log(JSON.stringify({ status: report.status, output, triangles: report.variants.map(({ id, terrainTriangles }) => ({ id, terrainTriangles })) }));
} else {
  const report = JSON.parse(await readFile(path.join(output, 'build.json')));
  assert.equal(report.status, 'BUILT');
  const captureOutput = path.join(output, 'captures');
  await mkdir(captureOutput, { recursive: false });
  const browser = await chromium.launch({ channel: 'msedge', headless: true });
  try {
    for (const record of report.variants) {
      assert.deepEqual(await identity(record.artifact), record.files);
      const server = await startServer({ root: record.artifact, port: 0 });
      const context = await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 2 });
      try {
        const page = await context.newPage();
        page.on('pageerror', error => record.errors.push(error.message));
        page.on('console', message => { if (message.type() === 'error') record.errors.push(message.text()); });
        await page.goto(`http://127.0.0.1:${server.address().port}`);
        await page.waitForFunction(() => window.cityFramework?.ready, null, { timeout: 60000 });
        for (const [name, camera] of [['overview', null], ['alpine-diagnostic', { position: [-12, 24, 8], target: [-10, 0, -20], zoom: 1 }], ['route', null], ['port', null]]) {
          await page.evaluate(frame => window.cityFramework.capture(frame), { scenarioId: name === 'route' ? 'route-simulation-keyframes' : name === 'port' ? 'world-port-angle' : 'world-approved-overview', selectedId: name === 'port' ? 'port-tangier' : 'shipment-026', time: 0, ...(camera ? { camera } : {}) });
          await page.waitForTimeout(200);
          const state = await page.evaluate(() => window.cityFramework.getState()), file = `${record.id}-${name}.png`;
          const bytes = await page.screenshot({ path: path.join(captureOutput, file) });
          record.frames.push({ file, sha256: hash(bytes), camera: state.camera, cameraScope: camera ? 'Explicit matched diagnostic camera, not canonical frame' : 'Canonical overview',
            renderer: state.renderer, triangles: state.triangles, viewport: [1920, 1080], dpr: 2, time: state.time, capturedAt: new Date().toISOString() });
        }
        await page.evaluate(() => window.cityFramework.dispose()); assert.deepEqual(record.errors, []);
        assert.deepEqual(await identity(record.artifact), record.files);
      } finally { await context.close(); await new Promise(resolve => server.close(resolve)); }
    }
    report.status = 'CAPTURED';
  } catch (error) { report.status = 'FAIL'; report.failure = error.stack; throw error; }
  finally { await browser.close(); await writeFile(path.join(captureOutput, 'report.json'), JSON.stringify(report, null, 2), { flag: 'wx' }); }
  console.log(JSON.stringify({ status: report.status, output: captureOutput }));
}
