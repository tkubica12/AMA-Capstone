import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createRequire, registerHooks } from 'node:module';
import { pathToFileURL } from 'node:url';
import { vesselWorkingFrame } from '../src/vessel-contract.mjs';

const require = createRequire(new URL('../../../tools/ui-framework-tools/package.json', import.meta.url));
const threeUrl = pathToFileURL(require.resolve('three')).href.replace('three.cjs', 'three.module.js');
// Production's browser import map and copied vendor files, resolved CPU-only to the pinned package.
registerHooks({
  resolve(specifier, context, next) {
    if (specifier === 'three') return { url: threeUrl, shortCircuit: true };
    if (specifier === './vendor/Reflector.js') return { url: new URL('../examples/jsm/objects/Reflector.js', threeUrl).href, shortCircuit: true };
    if (specifier.startsWith('./vendor/')) {
      const path = specifier.endsWith('BufferGeometryUtils.js') ? 'utils/BufferGeometryUtils.js' : specifier.slice(9);
      return { url: new URL(`../examples/jsm/${path}`, threeUrl).href, shortCircuit: true };
    }
    return next(specifier, context);
  },
});
const THREE = await import(threeUrl);
const { vessel } = await import('../src/world.mjs');
const { refineHeroVessel } = await import('../src/hero-vessel.mjs');
const near = (actual, expected, epsilon = 2e-7) => assert.ok(Math.abs(actual - expected) < epsilon, `${actual} != ${expected}`);
const accY = y => .428 + .72 * (y - .298);
const unitBounds = new THREE.Box3(new THREE.Vector3(-.5, -.5, -.5), new THREE.Vector3(.5, .5, .5));
const matrixAt = (mesh, index) => {
  const matrix = new THREE.Matrix4(); mesh.getMatrixAt(index, matrix); return matrix;
};
const instanceBounds = (mesh, index) => unitBounds.clone().applyMatrix4(matrixAt(mesh, index));
const resources = model => {
  const geometries = new Set(), materials = new Set(), instances = new Set();
  model.traverse(object => {
    if (object.geometry) geometries.add(object.geometry);
    if (object.material) materials.add(object.material);
    if (object.isInstancedMesh) instances.add(object);
  });
  return { geometries, materials, instances };
};
const release = model => {
  for (const set of Object.values(resources(model))) for (const resource of set) resource.dispose();
};
const footprint = model => {
  const { geometries, materials } = resources(model);
  let meshes = 0, instances = 0, triangles = 0, geometryBytes = 0, instanceBytes = 0;
  model.traverse(object => {
    if (!object.isMesh) return;
    meshes++; instances += object.count ?? 1;
    triangles += (object.geometry.index?.count ?? object.geometry.attributes.position.count) / 3 * (object.count ?? 1);
    instanceBytes += object.instanceMatrix?.array.byteLength ?? 0;
  });
  for (const geometry of geometries) {
    for (const attribute of Object.values(geometry.attributes)) geometryBytes += attribute.array.byteLength;
    geometryBytes += geometry.index?.array.byteLength ?? 0;
  }
  return { meshes, instances, triangles, geometries: geometries.size, materials: materials.size, geometryBytes, instanceBytes };
};

// Pre-edit fingerprints cover every rendered position, normal, index, material, transform and
// instance. Only the two replaced posts and four cradle Y extents are excluded in the detailed tier.
function protectedFingerprint(model, detail) {
  const hash = createHash('sha256');
  model.traverse(object => {
    object.updateMatrix();
    hash.update(JSON.stringify([object.type, object.name, object.matrix.elements, object.castShadow, object.receiveShadow]));
    if (!object.isMesh) return;
    for (const [name, attribute] of Object.entries(object.geometry.attributes)) {
      hash.update(name);
      hash.update(Buffer.from(attribute.array.buffer, attribute.array.byteOffset, attribute.array.byteLength));
    }
    if (object.geometry.index) {
      const array = object.geometry.index.array;
      hash.update(Buffer.from(array.buffer, array.byteOffset, array.byteLength));
    }
    const material = object.material;
    hash.update(JSON.stringify([material.type, material.color?.getHex(), material.roughness, material.metalness,
      material.side, material.transparent, material.opacity, material.depthWrite, material.customProgramCacheKey()]));
    if (object.isInstancedMesh) for (let index = 0; index < object.count; index++) {
      const matrix = matrixAt(object, index);
      if (detail && object.name === 'hero-cabin-decks-and-rails' && [7, 13].includes(index)) continue;
      if (detail && object.name === 'hero-lifeboat-cradles') { matrix.elements[5] = 0; matrix.elements[13] = 0; }
      hash.update(JSON.stringify(matrix.elements));
    }
  });
  return hash.digest('hex');
}
const fingerprints = [
  ['6be8be85ae82b9505d77e515d6d1b29f14179588ef1f0562584bad068960d4b4', 'e40ffb4a1241f47f9e7b67f822cb80b3be8fcbfcb2b58ed1ca5899cbe8d06830'],
  ['5dce2b695a066eb9da8bd2aee1fb097f65d0659ca56f5358d6f7f2295e773c43', '683f77bc985940c414bec6ec269e9aaab7b647de39b48ef2cb43c174f755bf53'],
];

test('all hull, deck, hatch, load, mooring and glazing geometry stays exact; coarse vessels are wholly unchanged', () => {
  for (const detail of [false, true]) for (const loading of [false, true]) {
    const model = vessel(undefined, { detail, loading });
    try {
      assert.equal(protectedFingerprint(model, detail), fingerprints[Number(detail)][Number(loading)]);
      const bounds = new THREE.Box3().setFromObject(model);
      const expected = detail ?
        [[-.2775211840867996, -.004300001394748693, -.9594675302505493], [.2775211840867996, .8814523931585253, 1.309000015258789]] :
        [[-.27669310271739955, -.004300001394748693, -.9549999833106995], [.27669310271739955, .9044000046491623, 1.3158820867538452]];
      assert.deepEqual([bounds.min.toArray(), bounds.max.toArray()], expected);
    } finally { release(model); }
  }
  const group = new THREE.Group(), child = new THREE.Object3D(); group.add(child);
  refineHeroVessel(group, { detail: false, loading: true });
  assert.deepEqual(group.children, [child]); assert.deepEqual(group.userData, {});
});

test('replacement bridge-wing struts meet the retained lower deck and both upper wing platforms', () => {
  for (const loading of [false, true]) {
    const model = vessel(undefined, { loading }), batch = model.getObjectByName('hero-cabin-decks-and-rails');
    try {
      assert.equal(batch.count, 14);
      for (const [side, index, platform] of [[-1, 7, 2], [1, 13, 8]]) {
        const matrix = matrixAt(batch, index), lower = new THREE.Vector3(0, -.5, 0).applyMatrix4(matrix);
        const upper = new THREE.Vector3(0, .5, 0).applyMatrix4(matrix);
        const deck = instanceBounds(batch, 0), wing = instanceBounds(batch, platform);
        near(lower.x, side * .229); near(lower.y, accY(.478)); near(lower.z, -.6);
        near(upper.x, side * .294); near(upper.y, accY(.593)); near(upper.z, -.6);
        near(lower.y, deck.max.y); near(upper.y, wing.min.y);
        assert.ok(deck.clone().expandByScalar(2e-7).containsPoint(lower));
        assert.ok(wing.clone().expandByScalar(2e-7).containsPoint(upper));
        const bounds = instanceBounds(batch, index);
        assert.ok(bounds.intersectsBox(deck) && bounds.intersectsBox(wing));
        assert.ok(bounds.min.y > .382 + .13 + .048 / 2, 'Struts clear the unchanged lifeboats');
        assert.ok(bounds.min.z > -.7 && bounds.max.z < -.58);
        assert.ok(Math.max(Math.abs(bounds.min.x), Math.abs(bounds.max.x)) < .306, 'Stay inside the old rail envelope');
        assert.ok(matrix.determinant() > 0);
      }
      assert.equal(batch.geometry, model.getObjectByName('hero-hatch-coamings').geometry, 'Reuse the existing shared unit box');
    } finally { release(model); }
  }
});

test('all four retained cradle feet meet the deck and their tops intersect actual lifeboat hull triangles', () => {
  const model = vessel(), boats = model.getObjectByName('hero-lifeboats'), cradles = model.getObjectByName('hero-lifeboat-cradles');
  try {
    model.updateMatrixWorld(true);
    assert.equal(cradles.count, 4);
    for (let index = 0; index < cradles.count; index++) {
      const bounds = instanceBounds(cradles, index), center = bounds.getCenter(new THREE.Vector3());
      near(bounds.min.y, vesselWorkingFrame(true).deckY); near(bounds.max.y, .496);
      const origin = new THREE.Vector3(center.x, .6, center.z).applyMatrix4(boats.parent.matrixWorld);
      const down = new THREE.Vector3(0, -1, 0).transformDirection(boats.parent.matrixWorld);
      const ray = new THREE.Raycaster(origin, down), originalSide = boats.material.side;
      boats.material.side = THREE.DoubleSide;
      const hits = ray.intersectObject(boats).filter(hit => hit.instanceId === Math.floor(index / 2));
      boats.material.side = originalSide;
      assert.ok(hits.length >= 2, 'Probe must cross the actual curved boat shell, not its AABB');
      const underside = Math.min(...hits.map(hit => boats.parent.worldToLocal(hit.point.clone()).y));
      assert.ok(underside <= bounds.max.y && underside > bounds.max.y - .008, `Cradle/hull bearing overlap: ${bounds.max.y - underside}`);
    }
    assert.equal(cradles.geometry, model.getObjectByName('hero-hatch-coamings').geometry);
  } finally { release(model); }
});

test('the original detailed geometry, instance, material and draw-resource budgets do not grow', () => {
  for (const loading of [false, true]) {
    const model = vessel(undefined, { loading });
    try {
      const expected = loading ?
        { meshes: 51, instances: 313, triangles: 11362, geometries: 34, materials: 18, geometryBytes: 161372 } :
        { meshes: 40, instances: 299, triangles: 10738, geometries: 23, materials: 15, geometryBytes: 124628 };
      const { instanceBytes, ...actual } = footprint(model);
      assert.deepEqual(actual, expected);
      assert.equal(instanceBytes, (actual.instances - actual.meshes + resources(model).instances.size) * 64);
      model.traverse(object => {
        if (!object.isMesh) return;
        assert.ok(object.geometry.attributes.position.array.every(Number.isFinite));
        assert.ok(object.geometry.attributes.normal.array.every(Number.isFinite));
        assert.equal(object.material.map, null);
      });
    } finally { release(model); }
  }
});

test('repeated creation does not dispose live shared resources and final release disposes each resource once', () => {
  const disposed = new Set(), geometryDispose = THREE.BufferGeometry.prototype.dispose, materialDispose = THREE.Material.prototype.dispose;
  THREE.BufferGeometry.prototype.dispose = function () { disposed.add(this); return geometryDispose.call(this); };
  THREE.Material.prototype.dispose = function () { disposed.add(this); return materialDispose.call(this); };
  try {
    for (let iteration = 0; iteration < 4; iteration++) {
      const first = vessel(undefined, { loading: Boolean(iteration % 2) }), second = vessel();
      const a = resources(first), b = resources(second), events = new Map();
      for (const resource of [...a.geometries, ...a.materials, ...a.instances, ...b.geometries, ...b.materials, ...b.instances]) {
        assert.ok(!disposed.has(resource), 'Refinement must not dispose a material or geometry still used by the vessel');
        events.set(resource, 0); resource.addEventListener('dispose', () => events.set(resource, events.get(resource) + 1));
      }
      assert.equal(first.children[0].userData.heroVessel.ownedMaterials.length, 9);
      release(first);
      for (const resource of [...b.geometries, ...b.materials, ...b.instances]) assert.equal(events.get(resource), 0);
      release(second);
      assert.ok([...events.values()].every(count => count === 1));
    }
  } finally {
    THREE.BufferGeometry.prototype.dispose = geometryDispose;
    THREE.Material.prototype.dispose = materialDispose;
  }
});

test('support footprint uses the retained Story camera and native inspector camera, not a magnified diagnostic', t => {
  const model = vessel(undefined, { loading: true });
  // Exact time-zero site-composition-04 camera records; Story canvas 3840x1976, inspector 574x360.
  const views = [
    { id: 'Story', width: 3840, height: 1976, position: [-4.731188311653366, 4.0087918627581605, 8.433024706028348],
      target: [0, .9514999906532468, .7162605860829354], zoom: 1.0600504729927689, offset: [-729.6, -98.8] },
    { id: 'inspector', width: 574, height: 360, position: [-6.286504859263559, 6.110680024830289, 5.704923733067836],
      target: [0, .9514999906532468, .7162605860829354], zoom: .951780231437078 },
  ];
  try {
    model.position.set(0, -.14, 2.08); model.rotation.y = Math.PI * 1.5; model.updateMatrixWorld(true);
    const batch = model.getObjectByName('hero-cabin-decks-and-rails'), geometry = batch.geometry;
    for (const view of views) {
      const camera = new THREE.PerspectiveCamera(34, view.width / view.height, .05, 500);
      camera.position.fromArray(view.position); camera.lookAt(new THREE.Vector3(...view.target)); camera.zoom = view.zoom;
      if (view.offset) camera.setViewOffset(view.width, view.height, ...view.offset, view.width, view.height);
      else camera.updateProjectionMatrix();
      camera.updateMatrixWorld();
      for (const index of [7, 13]) {
        const matrix = matrixAt(batch, index).premultiply(batch.matrixWorld), points = [];
        for (let vertex = 0; vertex < geometry.attributes.position.count; vertex++)
          points.push(new THREE.Vector3().fromBufferAttribute(geometry.attributes.position, vertex).applyMatrix4(matrix).project(camera));
        const width = (Math.max(...points.map(p => p.x)) - Math.min(...points.map(p => p.x))) * view.width / 2;
        const height = (Math.max(...points.map(p => p.y)) - Math.min(...points.map(p => p.y))) * view.height / 2;
        assert.ok(width >= (view.id === 'Story' ? 12 : 2));
        assert.ok(height >= (view.id === 'Story' ? 20 : 3));
        t.diagnostic(`${view.id} strut ${index}: ${width.toFixed(2)} x ${height.toFixed(2)} native backing pixels; projection only, not an occlusion/visual pass`);
      }
    }
  } finally { release(model); }
});
