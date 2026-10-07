import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { industrialLights, industrialLightingAsset } from '../src/industrial-fixtures.mjs';
import { validateAssetContract } from '../../../tools/ui-framework-tools/src/asset-contract.mjs';
const require = createRequire(new URL('../../../tools/ui-framework-tools/package.json', import.meta.url));
const THREE = require('three');
const fixtures = [
  { kind: 'road', position: [-1, .14, 0], height: .55, rotation: Math.PI / 2 },
  { kind: 'apron', position: [1, .195, 0], height: .67 },
];
const dispose = group => {
  const geometries = new Set(), materials = new Set();
  group.traverse(object => {
    if (object.isInstancedMesh) object.dispose();
    if (object.geometry) geometries.add(object.geometry);
    if (object.material) materials.add(object.material);
  });
  geometries.forEach(geometry => geometry.dispose()); materials.forEach(material => material.dispose());
};
test('lighting family keeps anchors, bounded geometry, silhouette variants and local instancing in both tiers', () => {
  for (const detail of [false, true]) {
    const group = industrialLights(THREE, fixtures, { detail }); group.updateMatrixWorld(true);
    assert.equal(group.userData.fixtures.length, 2); assert.ok(group.children.length <= 8);
    assert.deepEqual(group.userData.attachments.map(anchor => anchor.ground), fixtures.map(fixture => fixture.position));
    let triangles = 0;
    group.traverse(mesh => {
      if (!mesh.geometry) return;
      assert.equal(mesh.isInstancedMesh, true);
      for (const attribute of Object.values(mesh.geometry.attributes)) assert.ok(attribute.array.every(Number.isFinite));
      assert.ok(mesh.instanceMatrix.array.every(Number.isFinite));
      const position = mesh.geometry.attributes.position, normal = mesh.geometry.attributes.normal;
      for (let i = 0; i < normal.count; i++) assert.ok(Math.abs(Math.hypot(normal.getX(i), normal.getY(i), normal.getZ(i)) - 1) < 1e-5);
      if (mesh.geometry.index) assert.ok(mesh.geometry.index.array.every(index => index >= 0 && index < position.count));
      triangles += (mesh.geometry.index?.count ?? position.count) / 3 * mesh.count;
    });
    assert.ok(triangles <= fixtures.length * (detail ? 1800 : 500), `${triangles} triangles`);
    const bounds = new THREE.Box3().setFromObject(group);
    assert.ok(Math.abs(bounds.min.y - .14) < 1e-6);
    assert.ok(bounds.max.y <= .195 + .67 + 1e-6);
    assert.equal(group.children.find(mesh => mesh.name === 'lighting-housing-paint').count, 3);
    assert.ok(group.children.find(mesh => mesh.name === 'lighting-rod-steel').count > 3);
    dispose(group);
  }
});
test('independent lighting assemblies do not share owned resources or leak disposal across scenes', () => {
  const first = industrialLights(THREE, fixtures), second = industrialLights(THREE, fixtures);
  const resources = group => new Set(group.children.flatMap(mesh => [mesh.geometry, mesh.material]));
  const a = resources(first), b = resources(second);
  assert.ok([...a].every(resource => !b.has(resource)));
  let disposed = 0; b.forEach(resource => resource.addEventListener('dispose', () => disposed++));
  dispose(first); assert.equal(disposed, 0); dispose(second); assert.equal(disposed, b.size);
});
test('invalid fixture data fails explicitly rather than producing empty or nonfinite geometry', () => {
  for (const input of [null, [], [{}], [{ ...fixtures[0], height: 0 }], [{ ...fixtures[0], position: [0, NaN, 0] }],
    [{ ...fixtures[0], kind: 'unknown' }], [{ ...fixtures[0], rotation: Infinity }]])
    assert.throws(() => industrialLights(THREE, input), /fixture|Lighting/);
});
test('actual unit-height variants fit their versioned declared bounds and individual LOD caps', () => {
  assert.deepEqual(validateAssetContract({ schemaVersion: 1, nodes: [industrialLightingAsset] }), ['industrial-light-family']);
  for (const kind of ['road', 'apron']) for (const detail of [false, true]) {
    const group = industrialLights(THREE, [{ kind, height: 1, position: [0, 0, 0] }], { detail });
    const bounds = new THREE.Box3().setFromObject(group), declaration = industrialLightingAsset;
    for (let axis = 0; axis < 3; axis++) {
      assert.ok(bounds.min.getComponent(axis) >= declaration.bounds.min[axis] - 1e-6, `${kind}/${detail} lower bound axis${axis}`);
      assert.ok(bounds.max.getComponent(axis) <= declaration.bounds.max[axis] + 1e-6, `${kind}/${detail} upper bound axis${axis}`);
    }
    const caps = declaration.lods[detail ? 1 : 0].caps;
    assert.ok(group.children.length <= caps.drawCalls);
    const triangles = group.children.reduce((sum, mesh) => sum + (mesh.geometry.index?.count ?? mesh.geometry.attributes.position.count) / 3 * mesh.count, 0);
    assert.ok(triangles <= caps.triangles, `${kind}/${detail}: ${triangles} > ${caps.triangles}`);
    dispose(group);
  }
});
