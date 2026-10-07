import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { cargoContainers } from '../src/cargo-containers.mjs';
const THREE = createRequire(new URL('../../../tools/ui-framework-tools/package.json', import.meta.url))('three');
const fixture = { position: [0, 0, 0], width: .23, height: .16, depth: .36 };
const resources = group => new Set(group.children.flatMap(mesh => [mesh.geometry, mesh.material]));
const dispose = group => { group.children.forEach(mesh => mesh.dispose()); resources(group).forEach(resource => resource.dispose()); };
const triangles = group => group.children.reduce((sum, mesh) => sum + mesh.geometry.index.count / 3 * mesh.count, 0);
const near = (a, b, tolerance = 1e-6) => assert.ok(Math.abs(a - b) <= tolerance, `${a} != ${b}`);
const rootMatrix = fixture => new THREE.Matrix4().makeRotationY(fixture.rotation ?? 0).setPosition(...fixture.position);

function inspect(group, fixtures, detail) {
  assert.equal(group.name, 'cargo-containers'); assert.equal(group.userData.assetFamily, 'cargo-containers-v1');
  assert.ok(group.children.length <= 8);
  group.updateMatrixWorld(true);
  const bounds = fixtures.map(() => new THREE.Box3()), localBounds = fixtures.map(() => new THREE.Box3());
  const counts = fixtures.map(() => 0), parts = fixtures.map(() => []), actualWorld = new THREE.Box3();
  const inverses = fixtures.map(fixture => rootMatrix(fixture).invert());
  for (const mesh of group.children) {
    assert.ok(mesh.isInstancedMesh); assert.equal(mesh.count, mesh.userData.parts.length);
    assert.ok(mesh.instanceMatrix.array.every(Number.isFinite));
    if (mesh.instanceColor) assert.ok(mesh.instanceColor.array.every(Number.isFinite));
    const position = mesh.geometry.attributes.position, normal = mesh.geometry.attributes.normal, index = mesh.geometry.index.array;
    assert.ok(position.array.every(Number.isFinite)); assert.ok(normal.array.every(Number.isFinite));
    assert.ok(index.every(value => Number.isInteger(value) && value >= 0 && value < position.count));
    for (let vertex = 0; vertex < normal.count; vertex++)
      near(new THREE.Vector3().fromBufferAttribute(normal, vertex).length(), 1);
    for (let triangle = 0; triangle < index.length; triangle += 3) {
      const [a, b, c] = [...index.slice(triangle, triangle + 3)].map(vertex => new THREE.Vector3().fromBufferAttribute(position, vertex));
      const cross = b.sub(a).cross(c.sub(a));
      assert.ok(cross.lengthSq() > 0);
      assert.ok(cross.dot(new THREE.Vector3().fromBufferAttribute(normal, index[triangle])) > 0);
    }
    for (let instance = 0; instance < mesh.count; instance++) {
      const matrix = new THREE.Matrix4(); mesh.getMatrixAt(instance, matrix); assert.ok(matrix.determinant() > 0);
      const { fixtureIndex, role } = mesh.userData.parts[instance], partBounds = new THREE.Box3();
      counts[fixtureIndex] += index.length / 3;
      const transformed = [];
      for (let vertex = 0; vertex < position.count; vertex++) {
        const world = new THREE.Vector3().fromBufferAttribute(position, vertex).applyMatrix4(matrix).applyMatrix4(mesh.matrixWorld);
        transformed.push(world); bounds[fixtureIndex].expandByPoint(world); actualWorld.expandByPoint(world);
        const local = world.clone().applyMatrix4(inverses[fixtureIndex]);
        localBounds[fixtureIndex].expandByPoint(local); partBounds.expandByPoint(local);
      }
      for (let triangle = 0; triangle < index.length; triangle += 3) {
        const [a, b, c] = [...index.slice(triangle, triangle + 3)].map(vertex => transformed[vertex].clone());
        assert.ok(b.sub(a).cross(c.sub(a)).lengthSq() > 0);
      }
      parts[fixtureIndex].push({ role, bounds: partBounds });
    }
  }
  fixtures.forEach((fixture, index) => {
    const { width: w, height: h, depth: d } = fixture;
    const expected = new THREE.Box3(new THREE.Vector3(-w / 2, 0, -d / 2), new THREE.Vector3(w / 2, h, d / 2));
    assert.deepEqual(group.userData.attachments[index].localBounds, { min: expected.min.toArray(), max: expected.max.toArray() });
    for (const end of ['min', 'max']) for (let axis = 0; axis < 3; axis++)
      near(localBounds[index][end].getComponent(axis), expected[end].getComponent(axis));
    const envelope = expected.clone().applyMatrix4(rootMatrix(fixture));
    for (const end of ['min', 'max']) for (let axis = 0; axis < 3; axis++)
      near(bounds[index][end].getComponent(axis), envelope[end].getComponent(axis));
    assert.ok(counts[index] <= (detail ? 1200 : 700));
  });
  const computed = new THREE.Box3().setFromObject(group);
  assert.ok(computed.min.distanceTo(actualWorld.min) < 1e-6);
  assert.ok(computed.max.distanceTo(actualWorld.max) < 1e-6);
  return parts;
}

test('detailed and coarse containers have finite, correctly oriented nondegenerate geometry and exact rotated bounds', () => {
  for (const detail of [false, true]) for (const rotation of [0, Math.PI / 2, Math.PI, -.67]) {
    const fixtures = [[.23, .16, .36], [1.5, 2.2, 4.5], [.08, .24, .1], [.5, .07, .2]].map(([width, height, depth], index) =>
      ({ position: [index * 3, .125, -2], width, height, depth, rotation }));
    const group = cargoContainers(THREE, fixtures, { detail });
    inspect(group, fixtures, detail); dispose(group);
  }
});

test('eight castings meet the exact ground/stack planes and the frame, walls and door hardware are seated', () => {
  for (const detail of [false, true]) {
    const group = cargoContainers(THREE, [fixture], { detail }), parts = inspect(group, [fixture], detail)[0];
    const byRole = role => parts.filter(part => part.role === role).map(part => part.bounds);
    const touches = (a, b) => a.clone().expandByScalar(1e-7).intersectsBox(b);
    const castings = byRole('corner-casting'), posts = byRole('corner-post');
    assert.equal(castings.length, 8); assert.equal(posts.length, 4);
    const bottom = castings.filter(bounds => Math.abs(bounds.min.y) < 1e-7);
    const top = castings.filter(bounds => Math.abs(bounds.max.y - fixture.height) < 1e-7);
    assert.equal(bottom.length, 4); assert.equal(top.length, 4);
    for (const post of posts) {
      assert.equal(bottom.filter(casting => touches(post, casting)).length, 1);
      assert.equal(top.filter(casting => touches(post, casting)).length, 1);
    }
    for (const rail of [...byRole('side-rail'), ...byRole('end-rail')])
      assert.equal(castings.filter(casting => touches(rail, casting)).length, 2);
    for (const role of ['side-wall', 'rear-wall', 'roof', 'floor', 'door-leaf'])
      for (const panel of byRole(role))
        assert.ok([...byRole('side-rail'), ...byRole('end-rail')].some(rail => touches(rail, panel)), role);
    assert.equal(byRole('door-leaf').length, 2);
    assert.ok(byRole('door-leaf')[0].max.x < byRole('door-leaf')[1].min.x);
    for (const strap of byRole('hinge-strap')) {
      assert.ok(byRole('hinge-pin').some(pin => touches(pin, strap)));
      assert.ok(byRole('door-leaf').some(leaf => touches(leaf, strap)));
      assert.ok(posts.some(post => touches(post, strap)));
    }
    for (const bracket of byRole('bar-bracket')) {
      assert.ok(byRole('locking-bar').some(bar => touches(bar, bracket)));
      assert.ok(byRole('door-leaf').some(leaf => touches(leaf, bracket)));
    }
    for (const handle of byRole('locking-handle')) assert.ok(byRole('locking-bar').some(bar => touches(handle, bar)));
    for (const fold of byRole('door-fold')) assert.ok(byRole('door-leaf').some(leaf => touches(leaf, fold)));
    const attachment = group.userData.attachments[0];
    assert.deepEqual(attachment.ground, fixture.position); assert.deepEqual(attachment.stackTop, [0, fixture.height, 0]);
    for (const [key, supports] of [['bottomCorners', bottom], ['topCorners', top]])
      for (const corner of attachment[key])
        assert.equal(supports.filter(support => support.clone().expandByScalar(1e-7).containsPoint(new THREE.Vector3(...corner))).length, 1);
    dispose(group);
  }
});

test('wall folds form one closed surface per wall without overlapping duplicate faces or a hidden backing wall', () => {
  const group = cargoContainers(THREE, [fixture]);
  const wallBatch = group.children.find(mesh => mesh.name === 'cargo-sheet-paint');
  assert.equal(wallBatch.count, 4);
  assert.deepEqual(wallBatch.userData.parts.map(part => part.role).sort(), ['rear-wall', 'roof', 'side-wall', 'side-wall']);
  const position = wallBatch.geometry.attributes.position, index = wallBatch.geometry.index.array;
  const vertex = i => new THREE.Vector3().fromBufferAttribute(position, i).toArray().map(value => value.toFixed(7)).join(',');
  const faces = new Set(), edges = new Map();
  for (let i = 0; i < index.length; i += 3) {
    const points = [...index.slice(i, i + 3)].map(vertex), key = [...points].sort().join('|');
    assert.ok(!faces.has(key)); faces.add(key);
    for (let j = 0; j < 3; j++) {
      const key = [points[j], points[(j + 1) % 3]].sort().join('|');
      edges.set(key, (edges.get(key) ?? 0) + 1);
    }
  }
  // The flat back meets segmented top/bottom edges at T-junctions, so test
  // watertightness geometrically rather than requiring shared vertex indices.
  const boundaries = new Map();
  for (const [edge, count] of edges) {
    assert.ok(count <= 2);
    if (count === 2) continue;
    const [a, b] = edge.split('|').map(value => new THREE.Vector3(...value.split(',').map(Number)));
    assert.equal(a.z, -.5); assert.equal(b.z, -.5); assert.equal(a.y, b.y);
    if (!boundaries.has(a.y)) boundaries.set(a.y, []);
    boundaries.get(a.y).push([Math.min(a.x, b.x), Math.max(a.x, b.x)]);
  }
  for (const intervals of boundaries.values()) {
    const cuts = [...new Set(intervals.flat())].sort((a, b) => a - b);
    for (let i = 0; i < cuts.length - 1; i++) {
      const middle = (cuts[i] + cuts[i + 1]) / 2;
      assert.equal(intervals.filter(([a, b]) => a < middle && b > middle).length, 2);
    }
  }
  const roles = group.children.flatMap(mesh => mesh.userData.parts.map(part => part.role));
  assert.equal(roles.filter(role => role === 'side-wall').length, 2);
  assert.equal(roles.filter(role => role === 'rear-wall').length, 1);
  dispose(group);
});

test('18 default consumers batch family-wide and coarse remains cheaper with identical contacts', () => {
  const fixtures = Array.from({ length: 18 }, (_, index) => ({
    ...fixture, position: [-1.3 + index % 6 * .44, .14 + Math.floor(index / 6) * .16, .05],
  }));
  const detailed = cargoContainers(THREE, fixtures), coarse = cargoContainers(THREE, fixtures, { detail: false });
  inspect(detailed, fixtures, true); inspect(coarse, fixtures, false);
  assert.equal(detailed.children.length, 5); assert.equal(coarse.children.length, 3);
  assert.ok(triangles(detailed) <= 18 * 1200);
  assert.ok(triangles(coarse) < triangles(detailed) * .6);
  assert.deepEqual(detailed.userData.attachments, coarse.userData.attachments);
  assert.equal(new Set(detailed.children.map(mesh => mesh.geometry)).size, 3);
  assert.equal(new Set(coarse.children.map(mesh => mesh.geometry)).size, 1);
  dispose(detailed); dispose(coarse);
});

test('rotated attachment coordinates match actual castings and stacked containers have no contact gap', () => {
  const lower = { ...fixture, position: [2, .14, -3], rotation: -.41 };
  const upper = { ...lower, position: [2, .3, -3] };
  const group = cargoContainers(THREE, [lower, upper]), parts = inspect(group, [lower, upper], true);
  const [a, b] = group.userData.attachments;
  a.topCorners.forEach((corner, index) => corner.forEach((value, axis) => near(value, b.bottomCorners[index][axis])));
  near(a.outward[0], Math.sin(lower.rotation)); near(a.outward[2], Math.cos(lower.rotation));
  [a, b].forEach((attachment, index) => {
    for (const key of ['bottomCorners', 'topCorners']) for (const corner of attachment[key]) {
      const local = new THREE.Vector3(...corner).applyMatrix4(rootMatrix([lower, upper][index]).invert());
      assert.ok(parts[index].filter(part => part.role === 'corner-casting').some(part => part.bounds.clone().expandByScalar(1e-6).containsPoint(local)));
    }
  });
  dispose(group);
});

test('muted defaults and explicit colors tint every painted part without warnings, mutation or per-color draw calls', () => {
  const values = ['#abc', '#637b82', 0x9b7962, 'slategray', 'rgb(50, 60, 70)', 'rgb(20%, 30%, 40%)',
    'hsl(220, 15%, 40%)', 'rgba(40, 50, 60, 1)', 'hsla(200, 10%, 40%, 1)', new THREE.Color('#748887')];
  const fixtures = values.map((color, index) => ({ ...fixture, position: [index, 0, 0], color }));
  const before = fixtures.map(value => ({ ...value, position: [...value.position], color: value.color?.clone?.() ?? value.color }));
  const originalWarn = console.warn;
  console.warn = (...args) => assert.fail(`Unexpected warning: ${args.join(' ')}`);
  try {
    const group = cargoContainers(THREE, fixtures);
    assert.equal(group.children.length, 5); assert.deepEqual(fixtures, before);
    for (const mesh of group.children.filter(mesh => mesh.material.name === 'cargo-paint')) {
      mesh.userData.parts.forEach(({ fixtureIndex }, index) => {
        const actual = new THREE.Color(); mesh.getColorAt(index, actual);
        const expected = new THREE.Color(values[fixtureIndex]);
        for (const channel of ['r', 'g', 'b']) near(actual[channel], expected[channel]);
      });
    }
    fixtures[0].position[0] = 99; assert.equal(group.userData.fixtures[0].position[0], 0);
    fixtures.at(-1).color.setRGB(1, 0, 0); assert.notEqual(group.userData.fixtures.at(-1).color.r, 1);
    dispose(group);
    const defaults = cargoContainers(THREE, Array.from({ length: 4 }, () => ({ ...fixture })));
    const paint = defaults.children.find(mesh => mesh.name === 'cargo-sheet-paint');
    for (let i = 0; i < paint.count; i++) {
      const color = new THREE.Color(); paint.getColorAt(i, color);
      assert.ok(color.getHSL({}, THREE.SRGBColorSpace).s < .3);
    }
    dispose(defaults);
  } finally { console.warn = originalWarn; }
});

test('each group owns exactly its used resources and disposal never damages another call', () => {
  for (const detail of [false, true]) for (let iteration = 0; iteration < 3; iteration++) {
    const allocated = [], tracked = { ...THREE };
    for (const name of ['BoxGeometry', 'CylinderGeometry', 'BufferGeometry', 'MeshStandardMaterial'])
      tracked[name] = new Proxy(THREE[name], {
        construct(target, args) { const resource = Reflect.construct(target, args); allocated.push(resource); return resource; },
      });
    const first = cargoContainers(tracked, [fixture], { detail }), second = cargoContainers(THREE, [fixture], { detail });
    assert.deepEqual(new Set(allocated), resources(first));
    assert.ok([...resources(first)].every(resource => !resources(second).has(resource)));
    const a = new Map(), b = new Map();
    for (const [group, events] of [[first, a], [second, b]]) for (const resource of [...resources(group), ...group.children])
      resource.addEventListener('dispose', () => events.set(resource, (events.get(resource) ?? 0) + 1));
    dispose(first); assert.equal(b.size, 0); assert.equal(a.size, resources(first).size + first.children.length);
    inspect(second, [fixture], detail); dispose(second);
    assert.equal(b.size, resources(second).size + second.children.length);
    assert.ok([...a.values(), ...b.values()].every(count => count === 1));
  }
});

test('invalid descriptors, non-renderable numbers and invalid colors fail before any GPU resource allocation', () => {
  const invalid = [null, [], [null], Array(1), [{}], [{ ...fixture, rotation: Infinity }], [{ ...fixture, rotation: null }],
    ...[0, -1, NaN, Infinity, '1', null, Number.MIN_VALUE, 1e-38, 1e30, 1e100].flatMap(value =>
      ['width', 'height', 'depth'].map(key => [{ ...fixture, [key]: value }])),
    ...[null, [0, 0], [0, , 0], [0, Infinity, 0], [0, NaN, 0], [1e30, 0, 0]].map(position => [{ ...fixture, position }]),
    ...[null, false, {}, [], { isColor: true, r: 1, g: 0, b: 0 }, '', ' ', 'nonsense', '#12345', '#1234', 'rgb(1,2)',
      'rgb(1,2,3)junk', 'rgb(256,0,0)', 'hsl(20,101%,0%)', 'rgba(1,2,3,.5)', 'rgba(1,2,3,2)', 'transparent',
      NaN, Infinity, -1, 0x1000000, 1.5, new THREE.Color(NaN, 0, 0)].map(color => [{ ...fixture, color }])];
  const allocation = class { constructor() { assert.fail('allocated before validation'); } };
  const guard = { ...THREE, BoxGeometry: allocation, CylinderGeometry: allocation, BufferGeometry: allocation,
    MeshStandardMaterial: allocation, InstancedMesh: allocation };
  const originalWarn = console.warn;
  console.warn = (...args) => assert.fail(`Unexpected warning: ${args.join(' ')}`);
  try {
    for (const fixtures of invalid) {
      assert.throws(() => cargoContainers(guard, fixtures), /[Cc]argo/);
      if (Array.isArray(fixtures) && fixtures.length) assert.throws(() => cargoContainers(guard, [fixture, ...fixtures]), /[Cc]argo/);
    }
    assert.throws(() => cargoContainers(null, [fixture]), /THREE/);
    assert.throws(() => cargoContainers(guard, [fixture], { detail: 'yes' }), /detail/);
  } finally { console.warn = originalWarn; }
});
