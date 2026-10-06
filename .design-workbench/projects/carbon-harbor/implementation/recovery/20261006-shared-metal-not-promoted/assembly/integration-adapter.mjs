import { cp, mkdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const root = 'D:\\AMA-Capstone', scratch = path.dirname(fileURLToPath(import.meta.url));
const base = path.join(scratch, 'overnight-10-bridge-glazing-03');
const prototype = path.join(scratch, 'overnight-primitive-batching-02', 'shared-metal');
const artifact = path.join(scratch, 'overnight-11-shared-metal-01'), output = path.join(scratch, 'overnight-11-package-01');
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const manifestBytes = await readFile(path.join(prototype, 'effective-artifact-files.json')), manifest = JSON.parse(manifestBytes);
assert.equal(manifest.length, 43);
for (const file of manifest) assert.equal(hash(await readFile(path.join(file.path === 'world.mjs' ? prototype : base, file.path))), file.sha256);
await mkdir(output, { recursive: false });
await cp(base, artifact, { recursive: true, errorOnExist: true, force: false });
await cp(path.join(prototype, 'world.mjs'), path.join(artifact, 'world.mjs'));
const parent = await readFile(path.join(artifact, 'build.json'));
await writeFile(path.join(output, 'parent-build.json'), parent, { flag: 'wx' });
await writeFile(path.join(artifact, 'build.json'), JSON.stringify({
  ...JSON.parse(parent), builtAt: new Date().toISOString(), status: 'supplemental-candidate-not-human-accepted',
  assembly: { method: 'Exact source10 plus shared per-vessel pale-metal material. No torus batching; original rings retained.',
    prototypeEffectiveManifestSha256: hash(manifestBytes), parentBuildSha256: hash(parent) },
}, null, 2) + '\n');
const files = [];
for (const file of manifest) files.push({ path: file.path, sha256: hash(await readFile(path.join(artifact, file.path))) });
assert.deepEqual(files.filter(file => file.sha256 !== manifest.find(expected => expected.path === file.path).sha256).map(file => file.path), ['build.json']);
await writeFile(path.join(output, 'artifact-files.json'), JSON.stringify(files, null, 2) + '\n', { flag: 'wx' });
await cp(fileURLToPath(import.meta.url), path.join(output, 'integration-adapter.mjs'), { errorOnExist: true, force: false });
const check = `  report.checks.vesselPrimitiveSharing = await page.evaluate(async () => {
    const [THREE, { vessel }] = await Promise.all([import('three'), import('./world.mjs')]);
    const checks = [];
    for (const detail of [false, true]) for (const loading of [false, true]) {
      const model = vessel('#244452', { detail, loading }), silver = [], geometries = new Set(), materials = new Set();
      model.traverse(object => {
        if (!object.isMesh) return;
        geometries.add(object.geometry); materials.add(object.material);
        if (object.material.color.getHexString() === 'b0c2c4') silver.push(object);
      });
      const rungs = silver.find(object => object.geometry.parameters.width === .08);
      const positions = [];
      if (rungs) {
        const matrix = new THREE.Matrix4();
        for (let index = 0; index < rungs.count; index++) {
          rungs.getMatrixAt(index, matrix); positions.push(new THREE.Vector3().setFromMatrixPosition(matrix).toArray());
        }
      }
      checks.push({ detail, loading, meshes: silver.length, distinctMaterials: new Set(silver.map(object => object.material)).size,
        rungsInstanced: !!rungs?.isInstancedMesh, rungCount: rungs?.count ?? 0, positions,
        material: silver[0] ? { roughness: silver[0].material.roughness, metalness: silver[0].material.metalness } : null });
      model.traverse(object => { if (object.isInstancedMesh) object.dispose(); });
      for (const geometry of geometries) geometry.dispose();
      for (const material of materials) material.dispose();
    }
    return checks;
  });
  for (const check of report.checks.vesselPrimitiveSharing) {
    assert.equal(check.meshes, check.detail ? 2 : 0);
    assert.equal(check.distinctMaterials, check.detail ? 1 : 0);
    assert.equal(check.rungsInstanced, check.detail);
    assert.equal(check.rungCount, check.detail ? 14 : 0);
    if (check.detail) {
      assert.deepEqual(check.material, { roughness: .38, metalness: .55 });
      const expected = [];
      for (const side of [-1, 1]) for (let rung = 0; rung < 7; rung++)
        expected.push(Array.from(new Float32Array([side * .25, .325 + rung * .034, -.79 + rung * .025])));
      assert.deepEqual(check.positions, expected);
    }
  }
`;
await writeFile(path.join(output, 'sharing-check.txt'), check, { flag: 'wx' });
let preview = await readFile(path.join(scratch, 'overnight-preview-check-10.mjs'), 'utf8');
const anchor = '  const initial = await page.evaluate(() => window.cityFramework.getState());';
assert.equal(preview.split(anchor).length, 2);
preview = preview.replace(anchor, anchor + '\n' + check);
const previewFile = path.join(scratch, 'overnight-preview-check-11.mjs');
await writeFile(previewFile, preview, { flag: 'wx' });
for (const [script, target] of [
  [previewFile, 'overnight-11-preview'],
  [path.join(root, 'apps', 'carbon-harbor', 'scripts', 'snapshot-capture.mjs'), 'overnight-11-captures'],
  [path.join(root, 'apps', 'carbon-harbor', 'scripts', 'smoke.mjs'), 'overnight-11-smoke'],
]) {
  console.log(`Running ${path.basename(script)} into ${target}`);
  execFileSync(process.execPath, [script], { stdio: 'inherit',
    env: { ...process.env, FRAMEWORK_ARTIFACT_ROOT: artifact, FRAMEWORK_OUTPUT: path.join(scratch, target) } });
}
console.log(JSON.stringify({ status: 'INTEGRATION_CAPTURED', artifact, files: files.length }));
