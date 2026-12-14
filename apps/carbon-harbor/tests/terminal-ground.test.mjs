import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire, registerHooks } from 'node:module';
import { pathToFileURL } from 'node:url';
import { readFileSync } from 'node:fs';
import { portSpatialProfile, PORT_SPATIAL_PROFILES } from '../src/port-profiles.mjs';
import { createTerminalGroundSampler } from '../src/terminal-ground-sampler.mjs';
import { portPreviewEnvelope } from '../src/preview-envelope.mjs';
import { portPlacement } from '../src/spatial-geometry.mjs';

// Resolve the same installed vendor modules as the browser build without making
// an artifact, opening a browser, modifying node_modules or initializing WebGL.
const require = createRequire(new URL('../../../tools/ui-framework-tools/package.json', import.meta.url));
const moduleURL = pathToFileURL(require.resolve('three').replace('three.cjs', 'three.module.js')).href;
const hooks = registerHooks({
  resolve(specifier, context, nextResolve) {
    let url;
    if (specifier === 'three') url = moduleURL;
    else if (specifier === './vendor/Reflector.js') url = pathToFileURL(require.resolve('three/addons/objects/Reflector.js')).href;
    else if (specifier === './vendor/BufferGeometryUtils.js')
      url = pathToFileURL(require.resolve('three/addons/utils/BufferGeometryUtils.js')).href;
    else if (specifier.startsWith('./vendor/lines/'))
      url = pathToFileURL(require.resolve(`three/addons/lines/${specifier.split('/').at(-1)}`)).href;
    else if (/^\.\/vendor\/(postprocessing|shaders|math)\//.test(specifier))
      url = pathToFileURL(require.resolve(`three/addons/${specifier.slice(9)}`)).href;
    return url ? { url, shortCircuit: true } : nextResolve(specifier, context);
  },
});
const THREE = await import(moduleURL);
const { terminalGround } = await import('../src/terminal-ground.mjs');
const { portModel } = await import('../src/world.mjs');
hooks.deregister();

function resources(group) {
  const all = new Set();
  group.traverse(object => {
    if (object.geometry) all.add(object.geometry);
    if (object.isInstancedMesh) all.add(object);
    for (const material of Array.isArray(object.material) ? object.material : object.material ? [object.material] : []) all.add(material);
  });
  return all;
}
function costs(group) {
  const geometries = new Set(), materials = new Set();
  let drawObjects = 0, triangles = 0, instanceBytes = 0;
  group.traverse(object => {
    if (!object.isMesh) return;
    drawObjects++;
    geometries.add(object.geometry);
    for (const material of Array.isArray(object.material) ? object.material : [object.material]) materials.add(material);
    triangles += (object.geometry.index?.count ?? object.geometry.attributes.position.count) / 3 * (object.count ?? 1);
    instanceBytes += (object.instanceMatrix?.array.byteLength ?? 0) + (object.instanceColor?.array.byteLength ?? 0);
  });
  return {
    drawObjects, triangles, geometries: geometries.size, materials: materials.size, typedArrayBytes: instanceBytes +
      [...geometries].reduce((sum, geometry) => sum + (geometry.index?.array.byteLength ?? 0) +
        Object.values(geometry.attributes).reduce((subtotal, attribute) => subtotal + attribute.array.byteLength, 0), 0),
  };
}
const close = (a, b, message) => assert.ok(Math.abs(a - b) < 2e-6, `${message}: ${a} != ${b}`);

test('actual terminalGround assemblies consume five profiles with supported warehouses, facades and roof equipment', t => {
  for (const portId of Object.keys(PORT_SPATIAL_PROFILES)) {
    const group = terminalGround(portId), profile = portSpatialProfile(portId);
    try {
      assert.equal(group.userData.illustrative, true);
      assert.deepEqual(group.userData.spatialProfile, profile);
      assert.notEqual(group.userData.spatialProfile, profile);
      const warehouses = group.children.filter(child => child.name === 'landside-warehouse');
      assert.equal(warehouses.length, profile.warehouses.length);
      const facades = group.children.find(child => child.userData.assetFamily === 'facade-fixtures-v1');
      const roofs = group.children.find(child => child.userData.assetFamily === 'roof-fixtures-v1');
      const apron = group.getObjectByName('graded-terminal-apron');
      const apronAt = createTerminalGroundSampler(apron.geometry);
      for (const [index, recipe] of profile.warehouses.entries()) {
        const warehouse = warehouses[index], box = new THREE.Box3().setFromObject(warehouse);
        close(box.min.y, .195, 'Warehouse footing');
        close(box.max.y, .195 + recipe.height, 'Warehouse top');
        close(box.max.x - box.min.x, recipe.width, 'Warehouse width');
        close(box.max.z - box.min.z, recipe.depth, 'Warehouse depth');
        for (const x of [box.min.x, box.max.x]) for (const z of [box.min.z, box.max.z])
          close(box.min.y, apronAt(x, z), 'Every warehouse corner rests on the actual apron facets');
        for (const fixture of facades.userData.fixtures.slice(index * 3, index * 3 + 3)) {
          close(fixture.position[1], box.min.y, 'Door threshold');
          close(fixture.position[2], box.max.z + .0005, 'Door wall contact');
          assert.ok(fixture.position[0] - fixture.width / 2 > box.min.x);
          assert.ok(fixture.position[0] + fixture.width / 2 < box.max.x);
          assert.ok(fixture.position[1] + fixture.height < box.max.y);
        }
        for (const fixture of roofs.userData.fixtures.slice(index * 2, index * 2 + 2))
          close(fixture.position[1], box.max.y + .04, 'Rooftop socket rests on actual roof top');
      }
      group.traverse(object => {
        if (!object.isMesh) return;
        for (const attribute of Object.values(object.geometry.attributes)) assert.ok(attribute.array.every(Number.isFinite));
        if (object.instanceMatrix) assert.ok(object.instanceMatrix.array.every(Number.isFinite));
      });
      t.diagnostic(JSON.stringify({ portId, scope: 'actual-terminal-ground', ...costs(group) }));
    } finally { for (const resource of resources(group)) resource.dispose(); }
  }
});

test('visible coast faces use the actual finalized shoreline, reach below water and leave central contacts alone', () => {
  for (const portId of Object.keys(PORT_SPATIAL_PROFILES)) {
    const group = terminalGround(portId);
    try {
      const face = group.getObjectByName('terminal-coastal-face');
      if (portId === 'port-ain-sokhna') {
        assert.equal(face, undefined, 'The actual district revetment owns the arid shore');
        continue;
      }
      assert.ok(face);
      const inland = group.getObjectByName('terminal-inland').geometry.attributes.position;
      const edge = Array.from({ length: 121 }, (_, i) =>
        [inland.getX(inland.count - 121 + i), inland.getY(inland.count - 121 + i), inland.getZ(inland.count - 121 + i)]);
      const position = face.geometry.attributes.position, normal = face.geometry.attributes.normal;
      assert.equal(position.count / 3, 196);
      for (let i = 0; i < position.count; i++) {
        const point = new THREE.Vector3().fromBufferAttribute(position, i);
        assert.ok(Math.abs(point.x) >= 3.66, 'Faces flank rather than cut through the industrial apron');
        assert.ok(edge.some(([x, , z]) => x === point.x && z === point.z));
        assert.ok(Math.abs(point.y - .11) < 1e-7 || Math.abs(point.y + .18) < 1e-7);
        assert.ok(normal.getZ(i) > .5, 'Coastal face normals face the water');
      }
    } finally { for (const resource of resources(group)) resource.dispose(); }
  }
});

test('spatial ground transform preserves quay/apron heights at compact and extended scales without changing sockets', () => {
  for (const portId of Object.keys(PORT_SPATIAL_PROFILES)) {
    const group = terminalGround(portId), scale = portSpatialProfile(portId).localScale;
    try {
      group.scale.setScalar(scale); group.position.y = .055 * (1 - scale); group.updateMatrixWorld(true);
      const worldApron = group.localToWorld(new THREE.Vector3(0, .195, -1.1));
      close(worldApron.y, .055 + .14 * scale, 'Matches the existing port origin plus scaled quay datum');
      const road = group.localToWorld(new THREE.Vector3(0, .12, -3.64));
      assert.ok(road.y > 0, 'Compact local terrain stays above the retained sea');
    } finally { for (const resource of resources(group)) resource.dispose(); }
  }
});

test('complete independently owned grounds release geometry/material/instance resources exactly once through owner traversal', () => {
  const a = terminalGround('port-tangier'), b = terminalGround('port-tangier');
  const first = resources(a), second = resources(b);
  assert.ok([...first].every(resource => !second.has(resource)));
  const events = new Map([...first, ...second].map(resource => [resource, 0]));
  for (const resource of events.keys()) resource.addEventListener('dispose', () => events.set(resource, events.get(resource) + 1));
  for (const resource of first) resource.dispose();
  assert.ok([...first].every(resource => events.get(resource) === 1));
  assert.ok([...second].every(resource => events.get(resource) === 0));
  for (const resource of second) resource.dispose();
  assert.ok([...events.values()].every(count => count === 1));
});

test('Odesa has an actual eastern L-court and perpendicular inland approach, with no floating left-wing furnishings', () => {
  const odesa = terminalGround('port-odesa'), sines = terminalGround('port-sines');
  try {
    const apron = odesa.getObjectByName('graded-terminal-apron');
    const box = new THREE.Box3().setFromObject(apron);
    close(box.min.x, -.8, 'Eastern main apron edge'); close(box.max.x, 3.6, 'Unchanged outer eastern edge');
    const west = odesa.getObjectByName('odesa-apron-west-return');
    assert.ok(west);
    const westBox = new THREE.Box3().setFromObject(west);
    close(westBox.min.x, -1.8, 'Short west return meets the original working platform');
    close(westBox.max.x, -.8, 'Return shares the main apron edge');
    close(westBox.min.z, -2, 'Rear-west void is real geometry, not a recoloring');
    assert.equal(odesa.getObjectByName('terminal-service-road'), undefined);
    assert.ok(sines.getObjectByName('terminal-service-road'), 'Sines retains its long coastal approach');
    const access = odesa.getObjectByName('odesa-inland-access'), road = odesa.getObjectByName('odesa-inland-road');
    const at = createTerminalGroundSampler(odesa.getObjectByName('terminal-inland').geometry);
    for (const x of [-.475, 0, .475]) for (const z of [-8.9, -7, -5, -3.38])
      close(at(x, z), .11, 'Actual indexed terrain grades the inland approach');
    const accessBox = new THREE.Box3().setFromObject(access), roadBox = new THREE.Box3().setFromObject(road);
    close(accessBox.min.z, roadBox.max.z, 'Continuous road junction');
    close(accessBox.min.y, roadBox.min.y, 'No access/service road lip');
    const retaining = odesa.getObjectByName('odesa-apron-retaining-face').geometry.attributes.position;
    const apronAt = createTerminalGroundSampler(apron.geometry);
    for (let i = 0; i < retaining.count; i++) {
      const x = retaining.getX(i), y = retaining.getY(i), z = retaining.getZ(i);
      if (Math.abs(y - .11) < 1e-6) close(y, at(x, z), 'Retaining foot is grounded on the indexed land');
      else close(y, x < -.801 ? .195 : apronAt(x, z), 'Retaining cap touches the actual graded apron');
    }
    const warehouses = odesa.children.filter(child => child.name === 'landside-warehouse');
    assert.ok(warehouses.every(warehouse => new THREE.Box3().setFromObject(warehouse).min.x > .6));
    const [front, rear] = warehouses.map(warehouse => new THREE.Box3().setFromObject(warehouse));
    assert.ok(rear.max.x < front.min.x && rear.max.z < front.max.z,
      'Two offset eastern warehouses form an elbow, not the repeated west-side box');
  } finally {
    for (const group of [odesa, sines]) for (const resource of resources(group)) resource.dispose();
  }
});

test('all complete integrated ports including named ships fit the immutable preview envelopes after the landmark repair', () => {
  const scene = JSON.parse(readFileSync(new URL('../../../.design-workbench/projects/carbon-harbor/scene/scene.json', import.meta.url)));
  const land = JSON.parse(readFileSync(new URL('../data/land.json', import.meta.url)));
  for (const port of scene.ports) for (const detail of [false, true]) {
    const placement = { ...portPlacement(port, land.polygons), rotation: 0, scale: 1 };
    const model = portModel({ ...port, position: [0, 0, 0] }, placement, { detail });
    try {
      const actual = new THREE.Box3().setFromObject(model);
      const envelope = portPreviewEnvelope(THREE, port.id, actual);
      assert.ok(envelope.clone().expandByScalar(1e-6).containsBox(actual));
      close(model.scale.x, portSpatialProfile(port.id).localScale, 'Exactly one whole-site scale application');
      if (port.id === 'port-odesa') {
        const tower = model.getObjectByName('port-landmarks-port-odesa');
        const towerBox = new THREE.Box3().setFromObject(tower);
        assert.ok(towerBox.min.z > .10, 'Lighthouse is separated toward the waterside rather than behind the grain court');
        const bulk = model.getObjectByName('bulk-terminal-site');
        assert.equal(bulk.userData.silos.length, 3, 'Actual regional/native consumer uses the open three-tower grain elbow');
        for (const part of bulk.userData.parts) {
          const partBox = new THREE.Box3(new THREE.Vector3(...part.bounds.min), new THREE.Vector3(...part.bounds.max))
            .applyMatrix4(bulk.matrixWorld);
          assert.ok(!towerBox.intersectsBox(partBox), `Moved lighthouse must clear actual bulk part ${part.id}`);
        }
        const lights = model.children.find(child => child.name === 'industrial-lighting');
        assert.equal(Boolean(lights), detail, 'The retained world builder omits light fittings only in its coarse tier');
        lights?.traverse(mesh => {
          if (!mesh.isInstancedMesh) return;
          mesh.geometry.computeBoundingBox();
          for (let i = 0; i < mesh.count; i++) {
            const matrix = new THREE.Matrix4(); mesh.getMatrixAt(i, matrix); matrix.premultiply(mesh.matrixWorld);
            assert.ok(!towerBox.intersectsBox(mesh.geometry.boundingBox.clone().applyMatrix4(matrix)),
              `Moved lighthouse must clear retained ${mesh.name} instance ${i}`);
          }
        });
      }
    } finally { for (const resource of resources(model)) resource.dispose(); }
  }
});
