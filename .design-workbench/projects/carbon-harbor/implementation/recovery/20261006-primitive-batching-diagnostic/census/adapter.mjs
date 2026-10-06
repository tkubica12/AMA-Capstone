import { createRequire } from 'node:module';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';

const root = 'D:\\AMA-Capstone', scratch = path.dirname(fileURLToPath(import.meta.url));
const artifact = path.join(scratch, 'overnight-10-bridge-glazing-03');
const output = path.join(scratch, 'overnight-primitive-census-01');
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const files = JSON.parse(await readFile(path.join(scratch, 'overnight-10-package-03', 'artifact-files.json')));
for (const file of files) assert.equal(hash(await readFile(path.join(artifact, file.path))), file.sha256);
await mkdir(output, { recursive: false });
await writeFile(path.join(output, 'adapter.mjs'), await readFile(fileURLToPath(import.meta.url)), { flag: 'wx' });
const report = { status: 'RUNNING', startedAt: new Date().toISOString(), artifact, files,
  scope: 'Actual source10 scene census; unchanged runtime. No performance improvement or visual equivalence inferred from candidate batch counts.',
  launch: { channel: 'msedge', headless: true }, viewport: [1920, 1080], dpr: 2, scenes: [], errors: [] };
const { chromium } = createRequire(path.join(root, 'tools', 'ui-framework-tools', 'package.json'))('@playwright/test');
const { startServer } = await import(pathToFileURL(path.join(root, 'tools', 'ui-framework-tools', 'scripts', 'server.mjs')));
const server = await startServer({ root: artifact, port: 0 });
let browser;
try {
  browser = await chromium.launch(report.launch); report.browserVersion = browser.version();
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 2 });
  page.on('pageerror', error => report.errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') report.errors.push(message.text()); });
  await page.goto(`http://127.0.0.1:${server.address().port}`);
  await page.waitForFunction(() => window.cityFramework?.ready);
  await page.evaluate(async () => {
    const { MiniatureViews } = await import('./miniatures.mjs'), render = MiniatureViews.prototype.render;
    MiniatureViews.prototype.render = function (...args) { window.censusViews = this; return render.apply(this, args); };
  });
  await page.evaluate(() => window.cityFramework.capture({
    scenarioId: 'world-reverse-installation', selectedId: 'installation-demo-sokhna', time: 0,
  }));
  await page.waitForTimeout(300);
  report.scenes = await page.evaluate(async () => {
    const views = window.censusViews, results = [];
    for (const port of views.source.ports) views.sceneFor('port', port.id);
    views.sceneFor('vessel', 'shipment-026');
    for (const [id, rig] of views.scenes) {
      const records = [], parents = new Map(), materials = new Map();
      rig.scene.updateMatrixWorld(true);
      rig.scene.traverse(object => {
        if (!object.isMesh) return;
        if (!parents.has(object.parent)) parents.set(object.parent, parents.size);
        const array = Array.isArray(object.material) ? object.material : [object.material];
        const ids = array.map(material => {
          if (!materials.has(material)) materials.set(material, materials.size);
          return materials.get(material);
        });
        const properties = array.map(material => ({
          type: material.type, color: material.color?.getHexString(), roughness: material.roughness,
          metalness: material.metalness, transparent: material.transparent, opacity: material.opacity,
          side: material.side, depthWrite: material.depthWrite, depthTest: material.depthTest,
          programKey: material.customProgramCacheKey(), vertexColors: material.vertexColors,
        }));
        records.push({ name: object.name, parent: parents.get(object.parent), parentName: object.parent.name,
          type: object.geometry.type, parameters: object.geometry.parameters, materials: ids, properties,
          instances: object.isInstancedMesh ? object.count : 1, instanced: !!object.isInstancedMesh,
          vertices: object.geometry.attributes.position.count, castShadow: object.castShadow, receiveShadow: object.receiveShadow });
      });
      const opportunities = (semanticMaterials = false) => {
        const groups = new Map();
        for (const record of records.filter(record => !record.name && !record.instanced)) {
          const key = JSON.stringify([record.parent, record.type, record.parameters,
            semanticMaterials ? record.properties : record.materials, record.castShadow, record.receiveShadow]);
          if (!groups.has(key)) groups.set(key, []);
          groups.get(key).push(record);
        }
        return [...groups.values()].filter(group => group.length > 1).map(group => ({
          type: group[0].type, parameters: group[0].parameters, parent: group[0].parent,
          meshes: group.length, potentialMeshReduction: group.length - 1,
          materials: [...new Set(group.flatMap(record => record.materials))], color: group[0].properties[0].color,
        })).sort((a, b) => b.potentialMeshReduction - a.potentialMeshReduction);
      };
      results.push({ id, meshes: records.length, materials: materials.size,
        byType: Object.fromEntries([...new Set(records.map(record => record.type))].map(type =>
          [type, records.filter(record => record.type === type).length])),
        exactMaterialOpportunities: opportunities(), semanticMaterialCandidates: opportunities(true), records });
    }
    return results;
  });
  await page.evaluate(() => window.cityFramework.dispose());
  assert.deepEqual(report.errors, []); report.status = 'MEASURED';
} catch (error) { report.status = 'FAIL'; report.failure = error.stack; throw error; }
finally {
  await browser?.close(); await new Promise(resolve => server.close(resolve));
  report.completedAt = new Date().toISOString();
  await writeFile(path.join(output, 'report.json'), JSON.stringify(report, null, 2) + '\n', { flag: 'wx' });
}
console.log(JSON.stringify({ output, status: report.status, scenes: report.scenes.map(({ id, meshes, byType, exactMaterialOpportunities, semanticMaterialCandidates }) =>
  ({ id, meshes, byType, exactMaterialOpportunities, semanticMaterialCandidates: semanticMaterialCandidates.slice(0, 5) })) }));
