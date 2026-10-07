import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import { portBuildings } from '../src/port-buildings.mjs';

const THREE = createRequire(new URL('../../../tools/ui-framework-tools/package.json', import.meta.url))('three');
const ports = ['port-tangier', 'port-barcelona'], EPSILON = 2e-6;
const meshes = group => { const result = []; group.traverse(object => { if (object.isMesh) result.push(object); }); return result; };
const resources = group => new Set(meshes(group).flatMap(mesh => [mesh.geometry, mesh.material]));
const dispose = group => { meshes(group).forEach(mesh => mesh.dispose()); resources(group).forEach(resource => resource.dispose()); };
const triangleCount = group => meshes(group).reduce((sum, mesh) =>
  sum + (mesh.geometry.index?.count ?? mesh.geometry.attributes.position.count) / 3 * mesh.count, 0);

function inspectGeometry(group) {
  group.updateMatrixWorld(true);
  const actual = new THREE.Box3(), solids = new Map();
  for (const mesh of meshes(group)) {
    assert.ok(mesh.isInstancedMesh);
    assert.ok(mesh.instanceMatrix.array.every(Number.isFinite));
    const { position, normal } = mesh.geometry.attributes;
    const indices = mesh.geometry.index?.array ?? Array.from({ length: position.count }, (_, i) => i);
    assert.ok(position.array.every(Number.isFinite)); assert.ok(normal.array.every(Number.isFinite));
    assert.ok(indices.every(index => Number.isInteger(index) && index >= 0 && index < position.count));
    for (let i = 0; i < normal.count; i++)
      assert.ok(Math.abs(new THREE.Vector3().fromBufferAttribute(normal, i).length() - 1) < 1e-6);
    for (let instance = 0; instance < mesh.count; instance++) {
      const matrix = new THREE.Matrix4(); mesh.getMatrixAt(instance, matrix); matrix.premultiply(mesh.matrixWorld);
      assert.ok(matrix.determinant() > 0);
      const vertices = Array.from({ length: position.count }, (_, i) =>
        new THREE.Vector3().fromBufferAttribute(position, i).applyMatrix4(matrix));
      const triangles = [], bounds = new THREE.Box3();
      vertices.forEach(vertex => { bounds.expandByPoint(vertex); actual.expandByPoint(vertex); });
      for (let i = 0; i < indices.length; i += 3) {
        const triangle = new THREE.Triangle(...Array.from(indices.slice(i, i + 3), index => vertices[index]));
        assert.ok(triangle.getArea() > 1e-14, `${mesh.name}: degenerate transformed triangle`);
        const expected = new THREE.Vector3().fromBufferAttribute(normal, indices[i])
          .applyMatrix3(new THREE.Matrix3().getNormalMatrix(matrix)).normalize();
        assert.ok(triangle.getNormal(new THREE.Vector3()).dot(expected) > .99999);
        triangles.push(triangle);
      }
      const id = mesh.userData.parts[instance].id;
      if (id) {
        const center = bounds.getCenter(new THREE.Vector3());
        assert.ok(triangles.every(triangle =>
          triangle.getNormal(new THREE.Vector3()).dot(triangle.a.clone().sub(center)) > 0), `${id}: inward faces`);
        solids.set(id, { triangles, bounds });
      }
    }
  }
  for (const end of ['min', 'max']) for (let axis = 0; axis < 3; axis++) {
    const value = actual[end].getComponent(axis), limit = group.userData.bounds[end][axis];
    assert.ok(end === 'min' ? value >= limit - EPSILON : value <= limit + EPSILON);
  }
  assert.ok(Math.abs(actual.min.y - .14) < EPSILON);
  const computed = new THREE.Box3().setFromObject(group);
  assert.ok(computed.min.distanceTo(actual.min) < EPSILON);
  assert.ok(computed.max.distanceTo(actual.max) < EPSILON);
  return { solids, actual };
}

function onSurface(solid, point) {
  const target = new THREE.Vector3(...point), closest = new THREE.Vector3();
  return solid.triangles.some(triangle => triangle.closestPointToPoint(target, closest).distanceTo(target) < EPSILON);
}

test('both tiers fit actual port bounds with finite outward nondegenerate geometry and bounded draw/triangle cost', () => {
  for (const port of ports) for (const detail of [false, true]) {
    const group = portBuildings(THREE, port, { detail });
    assert.ok(group.isGroup); assert.equal(group.userData.portId, port);
    assert.equal(group.userData.siteProfile.illustrative, true);
    assert.deepEqual(group.userData.bounds, { min: [-1.58, .14, -.69], max: [1.58, .92, -.125] });
    assert.ok(meshes(group).length <= 20); assert.ok(triangleCount(group) <= 5000);
    const { solids } = inspectGeometry(group);
    assert.equal(solids.size, group.userData.parts.length);
    assert.ok(meshes(group).some(mesh => mesh.count > 1));
    dispose(group);
  }
});

test('declared wall/roof and building joints touch actual surfaces, with every structural part supported', () => {
  for (const port of ports) {
    const group = portBuildings(THREE, port), { solids } = inspectGeometry(group);
    const adjacency = new Map(group.userData.parts.map(part => [part.id, new Set()]));
    for (const { a, b, points } of group.userData.contacts) {
      assert.ok(solids.has(a) && solids.has(b));
      assert.ok(points.length > 0);
      for (const point of points) {
        assert.ok(onSurface(solids.get(a), point), `${a}: missing contact ${point}`);
        assert.ok(onSurface(solids.get(b), point), `${b}: missing contact ${point}`);
      }
      adjacency.get(a).add(b); adjacency.get(b).add(a);
    }
    for (const socket of group.userData.roofSockets) {
      assert.ok(group.userData.parts.find(part => part.id === socket.roof).role.includes('roof'));
      assert.ok(group.userData.parts.find(part => part.id === socket.wall).role.includes('wall'));
    }
    // Real ground/face intersections also join corners and supported shell partitions.
    const entries = [...solids];
    for (let i = 0; i < entries.length; i++) for (let j = i + 1; j < entries.length; j++) {
      const [a, first] = entries[i], [b, second] = entries[j];
      if (first.bounds.clone().expandByScalar(EPSILON).intersectsBox(second.bounds) &&
          first.triangles.some(triangle => [triangle.a, triangle.b, triangle.c].some(vertex => onSurface(second, vertex.toArray())))) {
        adjacency.get(a).add(b); adjacency.get(b).add(a);
      }
    }
    const grounded = entries.filter(([, solid]) => Math.abs(solid.bounds.min.y - .14) < EPSILON).map(([id]) => id);
    const visited = new Set(grounded), queue = [...grounded];
    while (queue.length) for (const id of adjacency.get(queue.shift())) if (!visited.has(id)) { visited.add(id); queue.push(id); }
    assert.equal(visited.size, solids.size, 'all parts must connect to actual ground-supported shells');
    const connected = new Set([grounded[0]]), connectedQueue = [grounded[0]];
    while (connectedQueue.length) for (const id of adjacency.get(connectedQueue.shift()))
      if (!connected.has(id)) { connected.add(id); connectedQueue.push(id); }
    assert.equal(connected.size, solids.size, 'one connected assembly, not separated floating buildings');
    const roofs = group.userData.parts.filter(part => part.role.includes('roof') && !part.role.includes('wall'));
    assert.ok(roofs.every(roof => group.userData.roofSockets.some(socket => socket.roof === roof.id)));
    const walls = group.userData.parts.filter(part => part.role.includes('wall'));
    assert.ok(walls.every(wall => adjacency.get(wall.id).size > 0));
    dispose(group);
  }
});

test('facades reuse the factory in both tiers and bottom centers sit on real outward wall planes; doors are grounded', () => {
  for (const port of ports) for (const detail of [false, true]) {
    const group = portBuildings(THREE, port, { detail }), { solids } = inspectGeometry(group);
    const facade = group.children.find(child => child.userData.assetFamily === 'facade-fixtures-v1');
    assert.ok(facade); assert.equal(facade.userData.fixtures.length, group.userData.wallSockets.length);
    for (const socket of group.userData.wallSockets) {
      const fixture = facade.userData.fixtures[socket.fixtureIndex];
      assert.deepEqual(fixture.position, socket.position);
      const tangent = [socket.outward[2], 0, -socket.outward[0]];
      for (const horizontal of [-.5, 0, .5]) for (const vertical of [0, 1]) {
        const corner = socket.point.map((value, i) =>
          value + tangent[i] * horizontal * fixture.width + (i === 1 ? fixture.height * vertical : 0));
        assert.ok(onSurface(solids.get(socket.wall), corner), `${socket.wall}: facade corner is not on wall`);
      }
      const delta = new THREE.Vector3(...fixture.position).sub(new THREE.Vector3(...socket.point));
      assert.ok(delta.distanceTo(new THREE.Vector3(...socket.outward).multiplyScalar(.0005)) < 1e-10);
      const center = new THREE.Vector3(...socket.point).add(new THREE.Vector3(0, fixture.height / 2, 0));
      assert.ok(solids.get(socket.wall).triangles.some(triangle =>
        triangle.closestPointToPoint(center, new THREE.Vector3()).distanceTo(center) < EPSILON &&
        triangle.getNormal(new THREE.Vector3()).dot(new THREE.Vector3(...socket.outward)) > .99999));
      if (fixture.kind !== 'window') assert.equal(fixture.position[1], .14);
      assert.deepEqual(facade.userData.attachments[socket.fixtureIndex].wall, fixture.position);
    }
    const roles = facade.children.flatMap(mesh => mesh.userData.parts.map(part => part.role));
    assert.equal(roles.includes('gasket'), detail);
    dispose(group);
  }
});

test('interior facade probes hit the actual wall instance after port translation, without relaxing contact distance', () => {
  for (const port of ports) for (const detail of [false, true]) for (const rotation of [0, .63]) {
    const group = portBuildings(THREE, port, { detail }), parent = new THREE.Group();
    parent.position.y = .055; parent.rotation.y = rotation; parent.add(group); parent.updateMatrixWorld(true);
    assert.deepEqual(parent.scale.toArray(), [1, 1, 1]);
    const shell = group.children.filter(child => child.isMesh);
    const facade = group.children.find(child => child.userData.assetFamily === 'facade-fixtures-v1');
    for (const socket of group.userData.wallSockets) {
      const outward = new THREE.Vector3(...socket.outward).transformDirection(group.matrixWorld);
      const origin = new THREE.Vector3(...socket.position);
      origin.y += socket.height / 2;
      origin.applyMatrix4(group.matrixWorld).addScaledVector(outward, .002);
      const cast = point => new THREE.Raycaster(point, outward.clone().negate(), 0, .025).intersectObjects(shell, false)[0];
      const assertMounted = point => {
        const hit = cast(point);
        assert.ok(hit, `${port}/${socket.wall}: no interior wall hit`);
        assert.equal(hit.object.userData.parts[hit.instanceId].id, socket.wall);
        assert.ok(hit.distance <= .0031, `${port}/${socket.wall}: detached by ${hit.distance}`);
        assert.ok(Math.abs(hit.distance - .0025) < 1e-7);
      };
      assertMounted(origin);
      // Also derive a non-edge mounting point from the actual sill/threshold box.
      const mesh = facade.children.find(child => child.userData.parts.some(part =>
        part.fixtureIndex === socket.fixtureIndex && ['sill', 'threshold'].includes(part.role)));
      const instance = mesh.userData.parts.findIndex(part =>
        part.fixtureIndex === socket.fixtureIndex && ['sill', 'threshold'].includes(part.role));
      const matrix = new THREE.Matrix4(); mesh.getMatrixAt(instance, matrix); matrix.premultiply(mesh.matrixWorld);
      const box = new THREE.Box3().setFromBufferAttribute(mesh.geometry.attributes.position);
      const backCenter = box.getCenter(new THREE.Vector3()); backCenter.z = box.min.z;
      backCenter.applyMatrix4(matrix).addScaledVector(outward, .002);
      assertMounted(backCenter);
      const detached = cast(origin.clone().addScaledVector(outward, .001));
      assert.ok(detached && detached.distance > .0031, 'the unchanged threshold still rejects an extra .001 gap');
    }
    dispose(group);
  }
});

test('Tangier bottom-anchor ray miss is Float32 lower-edge sampling, not a disconnected facade', () => {
  for (const detail of [false, true]) {
    const group = portBuildings(THREE, 'port-tangier', { detail }), parent = new THREE.Group();
    parent.position.y = .055; parent.add(group); parent.updateMatrixWorld(true);
    const shell = group.children.filter(child => child.isMesh);
    for (const socket of group.userData.wallSockets.slice(0, 5)) {
      const outward = new THREE.Vector3(...socket.outward).transformDirection(group.matrixWorld);
      const origin = new THREE.Vector3(...socket.position).applyMatrix4(group.matrixWorld).addScaledVector(outward, .002);
      const ray = new THREE.Raycaster(origin, outward.clone().negate(), 0, .025);
      assert.equal(ray.intersectObjects(shell, false).length, 0);
      assert.equal(origin.y, .195);
      const mesh = shell.find(child => child.userData.parts.some(part => part.id === socket.wall));
      const instance = mesh.userData.parts.findIndex(part => part.id === socket.wall), matrix = new THREE.Matrix4();
      mesh.getMatrixAt(instance, matrix); matrix.premultiply(mesh.matrixWorld);
      const bounds = new THREE.Box3().setFromBufferAttribute(mesh.geometry.attributes.position).applyMatrix4(matrix);
      const lowerEdgeRounding = bounds.min.y - origin.y;
      assert.ok(lowerEdgeRounding > 0 && lowerEdgeRounding < 2e-8);
      origin.y += socket.height / 2;
      ray.set(origin, outward.clone().negate());
      const hit = ray.intersectObjects(shell, false)[0];
      assert.ok(hit && hit.distance <= .0031);
      assert.equal(hit.object.userData.parts[hit.instanceId].id, socket.wall);
    }
    dispose(group);
  }
});

test('shell walls have consistent thickness and all roofs are closed supported slabs, not decorative planes', () => {
  for (const port of ports) {
    const group = portBuildings(THREE, port), { solids } = inspectGeometry(group);
    for (const part of group.userData.parts) {
      const solid = solids.get(part.id);
      if (part.role.includes('wall')) {
        const size = solid.bounds.getSize(new THREE.Vector3());
        assert.ok(Math.abs(Math.min(...size.toArray()) - .025) < EPSILON, `${part.id}: shell thickness`);
      } else if (part.role.includes('roof')) {
        const center = solid.bounds.getCenter(new THREE.Vector3()), intersections = [];
        const ray = new THREE.Ray(new THREE.Vector3(center.x, 2, center.z), new THREE.Vector3(0, -1, 0));
        for (const triangle of solid.triangles) {
          const hit = ray.intersectTriangle(triangle.a, triangle.b, triangle.c, false, new THREE.Vector3());
          if (hit && !intersections.some(y => Math.abs(y - hit.y) < EPSILON)) intersections.push(hit.y);
        }
        assert.equal(intersections.length, 2, `${part.id}: closed slab`);
        assert.ok(Math.abs(Math.max(...intersections) - Math.min(...intersections) - .022) < EPSILON,
          `${part.id}: consistent vertical roof thickness`);
      }
    }
    dispose(group);
  }
});

test('Tangier roof cassettes and grounded frame lines express the loading bays without changing the footprint', () => {
  for (const detail of [false, true]) {
    const group = portBuildings(THREE, 'port-tangier', { detail }), { solids, actual } = inspectGeometry(group);
    assert.ok(actual.min.distanceTo(new THREE.Vector3(-1.518, .14, -.668)) < EPSILON);
    assert.ok(actual.max.distanceTo(new THREE.Vector3(1.518, .692, -.189)) < EPSILON);
    const sheets = group.userData.parts.filter(part => part.role === 'raised-sheet-cassette');
    const posts = group.userData.parts.filter(part => part.role === 'expressed-frame-post');
    const fascias = group.userData.parts.filter(part => part.role === 'eave-fascia');
    assert.equal(sheets.length, 4); assert.equal(posts.length, 12); assert.equal(fascias.length, 4);
    for (const sheet of sheets) {
      const bounds = solids.get(sheet.id).bounds, center = bounds.getCenter(new THREE.Vector3());
      const socket = group.userData.wallSockets.find(socket =>
        socket.wall === `${sheet.building}-front` && Math.abs(socket.position[0] - center.x) < EPSILON);
      assert.ok(socket, 'each broad roof cassette must register to a loading bay');
      assert.ok(bounds.max.x - bounds.min.x >= .55 && bounds.max.z - bounds.min.z >= .46);
      assert.ok(group.userData.contacts.some(contact => contact.kind === 'roof-sheet' && contact.b === sheet.id));
      const frameXs = posts.filter(post => post.building === sheet.building && post.id.includes('-front-'))
        .map(post => solids.get(post.id).bounds.getCenter(new THREE.Vector3()).x).sort((a, b) => a - b);
      assert.ok(frameXs.some((x, index) => index < 2 && center.x > x && center.x < frameXs[index + 1]),
        'roof/load bay lies between grounded frame lines');
    }
    for (const post of posts) {
      const bounds = solids.get(post.id).bounds;
      assert.ok(Math.abs(bounds.min.y - .14) < EPSILON);
      assert.ok(Math.abs(bounds.max.x - bounds.min.x - .048) < EPSILON);
      assert.ok(group.userData.contacts.some(contact => contact.kind === 'frame-roof' && contact.a === post.id));
    }
    const sheetMesh = meshes(group).find(mesh => mesh.userData.parts.some(part => part.role === 'raised-sheet-cassette'));
    const roofMesh = meshes(group).find(mesh => mesh.userData.parts.some(part => part.role === 'mono-pitch-roof'));
    assert.ok(sheetMesh.isInstancedMesh && sheetMesh.count === 4);
    assert.ok(sheetMesh.material.color.getHSL({}).l < roofMesh.material.color.getHSL({}).l);
    assert.equal(meshes(group).length, 16);
    assert.equal(triangleCount(group), detail ? 1920 : 1176);
    dispose(group);
  }
});

test('coarse tier preserves exact structural geometry, sockets and full footprint while reducing facade surfaces', () => {
  for (const port of ports) {
    const coarse = portBuildings(THREE, port, { detail: false }), detailed = portBuildings(THREE, port);
    for (const key of ['parts', 'contacts', 'siteProfile', 'roofSockets', 'wallSockets'])
      assert.deepEqual(coarse.userData[key], detailed.userData[key]);
    const a = inspectGeometry(coarse).actual, b = inspectGeometry(detailed).actual;
    assert.ok(a.min.distanceTo(b.min) < EPSILON && a.max.distanceTo(b.max) < EPSILON);
    const structure = group => group.children.filter(child => child.isMesh).map(mesh => ({
      positions: [...mesh.geometry.attributes.position.array], matrix: [...mesh.instanceMatrix.array],
      count: mesh.count, parts: mesh.userData.parts,
    }));
    assert.deepEqual(structure(coarse), structure(detailed));
    assert.ok(triangleCount(coarse) < triangleCount(detailed) * .8);
    dispose(coarse); dispose(detailed);
  }
});

function roofline(group) {
  group.updateMatrixWorld(true);
  const ray = new THREE.Raycaster(), result = [];
  const structural = group.children.filter(child => child.isMesh);
  for (let i = 0; i < 60; i++) {
    ray.set(new THREE.Vector3(-1.475 + i * .05, 2, -.45), new THREE.Vector3(0, -1, 0));
    result.push(ray.intersectObjects(structural, false)[0]?.point.y ?? .14);
  }
  return result;
}

test('ports have genuinely different color-independent rooflines: two low sheds versus three sawtooth bays', () => {
  const tangier = portBuildings(THREE, ports[0]), barcelona = portBuildings(THREE, ports[1]);
  const a = roofline(tangier), b = roofline(barcelona);
  assert.ok(a.filter((value, index) => Math.abs(value - b[index]) > .07).length >= 30);
  assert.equal(tangier.userData.parts.filter(part => part.role === 'mono-pitch-roof').length, 2);
  assert.equal(barcelona.userData.parts.filter(part => part.role === 'sawtooth-roof').length, 3);
  assert.ok(b.filter((value, index) => index > 0 && value < b[index - 1] - .15).length >= 3);
  assert.equal(tangier.userData.contacts.filter(contact => contact.kind === 'building-joint').length, 2);
  assert.equal(barcelona.userData.contacts.filter(contact => contact.kind === 'building-joint').length, 1);
  dispose(tangier); dispose(barcelona);
});

test('every allocated resource is used, independent calls share nothing, and repeated create/dispose leaves the other owner intact', () => {
  for (let iteration = 0; iteration < 4; iteration++) for (const port of ports) {
    const allocated = new Set(), wrapped = { ...THREE };
    for (const name of ['BoxGeometry', 'BufferGeometry', 'MeshStandardMaterial'])
      wrapped[name] = class extends THREE[name] { constructor(...args) { super(...args); allocated.add(this); } };
    const a = portBuildings(wrapped, port, { detail: iteration % 2 === 0 });
    assert.deepEqual(resources(a), allocated);
    const b = portBuildings(THREE, port, { detail: iteration % 2 === 0 });
    assert.ok([...resources(a)].every(resource => !resources(b).has(resource)));
    assert.deepEqual(a.userData, b.userData);
    a.userData.parts[0].position[0] = 500;
    assert.notEqual(a.userData.parts[0].position[0], b.userData.parts[0].position[0]);
    const eventsA = new Map(), eventsB = new Map();
    for (const [group, events] of [[a, eventsA], [b, eventsB]])
      for (const item of [...resources(group), ...meshes(group)])
        item.addEventListener('dispose', () => events.set(item, (events.get(item) ?? 0) + 1));
    dispose(a); assert.equal(eventsB.size, 0);
    assert.equal(eventsA.size, resources(a).size + meshes(a).length);
    inspectGeometry(b); dispose(b);
    assert.equal(eventsB.size, resources(b).size + meshes(b).length);
    assert.ok([...eventsA.values(), ...eventsB.values()].every(count => count === 1));
  }
});

test('invalid namespace, port IDs and detail options reject before any Three allocation', () => {
  const guarded = { ...THREE };
  for (const name of ['Group', 'Object3D', 'Matrix4', 'BufferGeometry', 'Float32BufferAttribute',
    'BoxGeometry', 'MeshStandardMaterial', 'InstancedMesh'])
    guarded[name] = class { constructor() { assert.fail(`allocated ${name} before validation`); } };
  for (const port of [undefined, null, '', 'tangier', 'port-rotterdam', 1, {}, ['port-tangier']])
    assert.throws(() => portBuildings(guarded, port), /support only/);
  for (const options of [null, false, 1, 'detail', [], { detail: null }, { detail: 1 }, { detail: 'yes' }])
    assert.throws(() => portBuildings(guarded, ports[0], options), /options|detail/);
  for (const namespace of [undefined, null, {}, { ...guarded, Matrix4: null }])
    assert.throws(() => portBuildings(namespace, ports[0]), /THREE/);
});

function fingerprint(group) {
  const nodes = meshes(group).map(object => ({
    name: object.name,
    geometry: Object.fromEntries(Object.entries(object.geometry.attributes).map(([key, value]) =>
      [key, { itemSize: value.itemSize, normalized: value.normalized, array: [...value.array] }])),
    index: object.geometry.index ? [...object.geometry.index.array] : null,
    instances: [...object.instanceMatrix.array], colors: object.instanceColor ? [...object.instanceColor.array] : null,
    count: object.count,
    material: { name: object.material.name, color: object.material.color.getHexString(),
      roughness: object.material.roughness, metalness: object.material.metalness },
    parts: object.userData, castShadow: object.castShadow, receiveShadow: object.receiveShadow,
  }));
  return createHash('sha256').update(JSON.stringify({ name: group.name, userData: group.userData, nodes })).digest('hex');
}

test('omitted and empty palettes retain the captured pre-override factory fingerprints exactly', () => {
  const fingerprints = {
    'port-tangier': [
      'f39b910d149478b10f3233d63e076873897f4863abec31a24c4e45008761e7ad',
      '3a9bf3f24444b4479fa8e2bd4b7542cee3a9c11a5ce534df5fe3fd7258a05ade',
    ],
    'port-barcelona': [
      '7005c58471072bd2f22757b5d08c0eb3795a126aed1c513b46b9e405fb81fe0b',
      'e21c7b8ba162505de9c5932e33670b5b6b596ec4315613762c5b6cc817d07792',
    ],
  };
  for (const port of ports) for (const detail of [false, true]) for (const palette of [undefined, {}]) {
    const group = portBuildings(THREE, port, { detail, palette });
    assert.equal(fingerprint(group), fingerprints[port][Number(detail)]);
    dispose(group);
  }
});

test('all four palette roles change only existing coherent finishes with no extra resources or cross-call leaks', () => {
  const mapping = {
    'port-building-wall': 'wall', 'port-building-roof': 'roof', 'port-building-frame': 'metal',
    'port-building-sheet': 'metal', 'port-building-service': 'accent',
    'facade-frame': 'metal', 'facade-steel': 'metal',
  };
  for (const port of ports) for (const detail of [false, true]) for (const partial of [false, true]) {
    const palette = partial ? { metal: '#203040' } :
      { wall: '#123456', roof: '#456789', metal: '#203040', accent: '#abcd12' };
    const input = structuredClone(palette), allocated = new Set(), wrapped = { ...THREE };
    for (const name of ['BoxGeometry', 'BufferGeometry', 'MeshStandardMaterial'])
      wrapped[name] = class extends THREE[name] { constructor(...args) { super(...args); allocated.add(this); } };
    const baseline = portBuildings(THREE, port, { detail });
    const expected = fingerprint(baseline), styled = portBuildings(wrapped, port, { detail, palette });
    assert.deepEqual(resources(styled), allocated);
    assert.equal(resources(styled).size, resources(baseline).size);
    assert.equal(triangleCount(styled), triangleCount(baseline));
    assert.deepEqual(styled.userData, baseline.userData);
    assert.equal(meshes(styled).length, meshes(baseline).length);
    const used = new Set();
    meshes(styled).forEach((mesh, index) => {
      const original = meshes(baseline)[index], role = mapping[mesh.material.name], color = palette[role];
      if (color !== undefined) used.add(role);
      assert.equal(mesh.material.color.getHexString(), color?.slice(1) ?? original.material.color.getHexString());
      for (const key of ['roughness', 'metalness', 'transparent', 'opacity', 'depthWrite'])
        assert.equal(mesh.material[key], original.material[key]);
      for (const key of Object.keys(mesh.geometry.attributes))
        assert.deepEqual(mesh.geometry.attributes[key].array, original.geometry.attributes[key].array);
      assert.deepEqual(mesh.geometry.index?.array, original.geometry.index?.array);
      assert.deepEqual(mesh.instanceMatrix.array, original.instanceMatrix.array);
      assert.ok(!resources(baseline).has(mesh.geometry) && !resources(baseline).has(mesh.material));
    });
    assert.deepEqual([...used].sort(), Object.keys(palette).sort());
    assert.deepEqual(palette, input);
    palette.metal = '#ffffff';
    assert.equal(fingerprint(baseline), expected);
    inspectGeometry(styled);
    const baselineEvents = [];
    for (const resource of resources(baseline)) resource.addEventListener('dispose', () => baselineEvents.push(resource));
    dispose(styled);
    assert.deepEqual(baselineEvents, []);
    assert.equal(fingerprint(baseline), expected);
    dispose(baseline);
  }
});

test('invalid palette roles and colors reject before any allocation', () => {
  const guarded = { ...THREE };
  for (const name of ['Group', 'Object3D', 'Matrix4', 'BufferGeometry', 'Float32BufferAttribute',
    'BoxGeometry', 'MeshStandardMaterial', 'InstancedMesh'])
    guarded[name] = class { constructor() { assert.fail(`allocated ${name} before validation`); } };
  for (const palette of [null, false, 1, [], '#123456', Object.create(null), { wall: '#123' },
    { wall: 0xff00ff }, { roof: 'red' }, { metal: '#12345678' }, { accent: undefined },
    { unknown: '#123456' }, { [Symbol('wall')]: '#123456' }])
    assert.throws(() => portBuildings(guarded, ports[0], { palette }), /palette/);
});
