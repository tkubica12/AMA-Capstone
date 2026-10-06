import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const scratch=path.dirname(fileURLToPath(import.meta.url));
let source=(await readFile(path.join(scratch,'overnight-preview-check-08.mjs'),'utf8')).replaceAll('\r\n','\n');
const anchor='  const initial = await page.evaluate(() => window.cityFramework.getState());';
assert.equal(source.split(anchor).length,2);
source=source.replace(anchor,anchor+`
  report.checks.hullNormalContinuity = await page.evaluate(async () => {
    const [THREE, { vessel }, { vesselOutline, VESSEL_BEVEL }] = await Promise.all([
      import('three'), import('./world.mjs'), import('./vessel-contract.mjs'),
    ]);
    const checks = [];
    for (const detail of [false, true]) for (const loading of [false, true]) {
      const model = vessel('#244452', { detail, loading }), group = model.children[0];
      const hull = group.children.find(object => object.geometry?.parameters?.options?.depth === .22 && object.material.color.getHexString() === '244452');
      if (!hull) throw new Error('Actual hull mesh was not found');
      const reference = new THREE.ExtrudeGeometry(new THREE.Shape(vesselOutline().map(point => new THREE.Vector2(...point))),
        { depth: .22, bevelEnabled: true, bevelSize: VESSEL_BEVEL, bevelThickness: .045, bevelSegments: detail ? 4 : 2, steps: 1 });
      reference.rotateX(-Math.PI / 2); reference.rotateY(Math.PI);
      const attributes = hull.geometry.attributes, expected = reference.attributes;
      for (const name of Object.keys(expected).filter(name => name !== 'normal')) {
        if (attributes[name].array.length !== expected[name].array.length ||
          attributes[name].array.some((value, index) => value !== expected[name].array[index]))
          throw new Error('Hull non-normal attribute changed: ' + name);
      }
      let changed = 0, maxUnitError = 0, minOriginalDot = 1;
      for (let i = 0; i < attributes.normal.count; i++) {
        const actual = new THREE.Vector3().fromBufferAttribute(attributes.normal, i);
        const before = new THREE.Vector3().fromBufferAttribute(expected.normal, i);
        if (![actual.x, actual.y, actual.z].every(Number.isFinite)) throw new Error('Non-finite hull normal');
        maxUnitError = Math.max(maxUnitError, Math.abs(actual.length() - 1));
        minOriginalDot = Math.min(minOriginalDot, actual.dot(before));
        if (actual.distanceTo(before) > .00001) changed++;
      }
      const scaled = reference.clone(); scaled.scale(1000, 1000, 1000);
      const welds = new Map();
      for (let i = 0; i < scaled.attributes.position.count; i++) {
        const point = new THREE.Vector3().fromBufferAttribute(scaled.attributes.position, i);
        const key = point.toArray().map(value => Math.trunc(value * (1 + 1e-10) * 100)).join(',');
        if (welds.has(key) && welds.get(key).distanceTo(point) > .0001)
          throw new Error('Normal-source weld grid collapsed distinct hull positions');
        welds.set(key, point);
      }
      const stripe = group.children.find(object => object.geometry?.parameters?.options?.depth === .22 && object.material.color.getHexString() === '713c31');
      if (detail && (!stripe || stripe.geometry.attributes.normal.array.some((value, i) => value !== attributes.normal.array[i])))
        throw new Error('Bootstripe normals no longer derive from the hull');
      checks.push({ detail, loading, vertices: attributes.position.count, changed, maxUnitError, minOriginalDot,
        positionsAndUVsExact: true, separatedWeldPositions: true, bootstripeDerived: detail ? true : null });
      reference.dispose(); scaled.dispose();
      const geometries = new Set(), materials = new Set();
      model.traverse(object => {
        if (object.isInstancedMesh) object.dispose();
        if (object.geometry) geometries.add(object.geometry);
        if (object.material) materials.add(object.material);
      });
      for (const geometry of geometries) geometry.dispose();
      for (const material of materials) material.dispose();
    }
    return checks;
  });
  for (const check of report.checks.hullNormalContinuity) {
    assert.ok(check.changed > check.vertices * .1);
    assert.ok(check.maxUnitError < .000001);
    assert.ok(check.minOriginalDot > .4999);
  }
`);
const output=path.join(scratch,'overnight-preview-check-09.mjs');
await writeFile(output,source,{flag:'wx'});
console.log(output);
