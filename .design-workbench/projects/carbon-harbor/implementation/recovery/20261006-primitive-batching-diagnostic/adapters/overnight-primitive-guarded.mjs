import { readFile, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const scratch = path.dirname(fileURLToPath(import.meta.url));
let source = await readFile(path.join(scratch, 'overnight-primitive-batching-generated-02.mjs'), 'utf8');
source = source.replaceAll('overnight-primitive-batching-02', 'overnight-primitive-batching-03');
const before = "const variants = [['control', original], ['tori', tori(original)], ['shared-metal', shared], ['combined', tori(shared)]];";
assert.equal(source.split(before).length, 2);
source = source.replace(before, `const combined = replace(tori(shared), "if (first.geometry.type === 'PlaneGeometry') {",
  "if (['PlaneGeometry', 'TorusGeometry'].includes(first.geometry.type)) {");
const variants = [['control', original], ['combined', combined]];`);
const anchor = '      await page.evaluate(() => window.cityFramework.dispose());';
assert.equal(source.split(anchor).length, 2);
source = source.replace(anchor, `      if (id === 'combined') {
        record.primitiveGuard = await page.evaluate(async () => {
          const [THREE, { batchDetails }] = await Promise.all([import('three'), import('./world.mjs')]);
          const results = [];
          for (const modified of [false, true]) {
            const group = new THREE.Group(), material = new THREE.MeshStandardMaterial();
            for (let index = 0; index < 2; index++) {
              const geometry = new THREE.TorusGeometry(.225, .004, 4, 48);
              if (modified && index === 1) geometry.attributes.position.setX(0, geometry.attributes.position.getX(0) + .001);
              const mesh = new THREE.Mesh(geometry, material); mesh.position.x = index; group.add(mesh);
            }
            let error = null;
            try { batchDetails(group); } catch (failure) { error = failure.message; }
            results.push({ modified, error, meshes: group.children.length, instances: group.children[0].count ?? null });
            group.traverse(object => { if (object.isInstancedMesh) object.dispose(); object.geometry?.dispose(); });
            material.dispose();
          }
          return results;
        });
        assert.deepEqual(record.primitiveGuard, [
          { modified: false, error: null, meshes: 1, instances: 2 },
          { modified: true, error: 'Modified surface geometry cannot share an instance batch', meshes: 2, instances: null },
        ]);
      }
` + anchor);
const equality = "  assert.deepEqual(report.errors, []); report.status = 'CAPTURED';";
assert.equal(source.split(equality).length, 2);
source = source.replace(equality, `  const prior = JSON.parse(await readFile(path.join(scratch, 'overnight-primitive-batching-02', 'report.json')));
  for (const variant of report.variants) {
    const previous = prior.variants.find(item => item.id === variant.id);
    for (const frame of variant.captures) assert.equal(frame.sha256, previous.captures.find(item => item.file === frame.file).sha256);
  }
  report.all24CapturesMatchingPreGuardVariant = true;
` + equality);
const file = path.join(scratch, 'overnight-primitive-batching-generated-03.mjs');
await writeFile(file, source, { flag: 'wx' });
execFileSync(process.execPath, [file], { stdio: 'inherit' });
