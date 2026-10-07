import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { landsideBuildings } from '../src/landside-buildings.mjs';

const THREE = createRequire(new URL('../../../tools/ui-framework-tools/package.json', import.meta.url))('three');
const EPS = 2e-6;
const fixtures = [
  { position: [-7.1, .125, -6.7], width: 3.85, height: .52, depth: 1.85 },
  { position: [12.3, .125, -8.35], width: 3.4, height: .42, depth: 2.2 },
];
const meshes = group => { const items = []; group.traverse(item => { if (item.isMesh) items.push(item); }); return items; };
const resources = group => new Set(meshes(group).flatMap(mesh => [mesh.geometry, mesh.material]));
const dispose = group => { for (const resource of resources(group)) resource.dispose(); };
const triangleCount = group => meshes(group).reduce((sum, mesh) =>
  sum + (mesh.geometry.index?.count ?? mesh.geometry.attributes.position.count) / 3, 0);
const close = (actual, expected, message = '') => assert.ok(Math.abs(actual - expected) < EPS, `${message}: ${actual} != ${expected}`);
const onSurface = (solid, point) => {
  const p = new THREE.Vector3(...point);
  return solid.triangles.some(triangle => triangle.closestPointToPoint(p, new THREE.Vector3()).distanceTo(p) < EPS);
};

function inspect(group) {
  group.updateMatrixWorld(true);
  const solids = new Map(), actual = new THREE.Box3();
  for (const mesh of meshes(group)) {
    const { position, normal } = mesh.geometry.attributes;
    assert.ok(position.array.every(Number.isFinite));
    assert.ok(normal.array.every(Number.isFinite));
    for (let index = 0; index < normal.count; index++)
      close(new THREE.Vector3().fromBufferAttribute(normal, index).length(), 1, 'unit vertex normal');
    assert.equal(mesh.geometry.index, null);
    assert.ok(mesh.geometry.boundingBox && mesh.geometry.boundingSphere);
    const used = new Set();
    for (const part of mesh.userData.parts) {
      const triangles = [], bounds = new THREE.Box3(), edgeCounts = new Map();
      const vertexKey = point => point.toArray().map(value => value.toPrecision(12)).join(',');
      for (let index = part.vertexStart; index < part.vertexStart + part.vertexCount; index += 3) {
        const points = [0, 1, 2].map(offset => {
          assert.ok(!used.has(index + offset)); used.add(index + offset);
          const value = new THREE.Vector3().fromBufferAttribute(position, index + offset).applyMatrix4(mesh.matrixWorld);
          bounds.expandByPoint(value); actual.expandByPoint(value);
          return value;
        });
        const triangle = new THREE.Triangle(...points);
        assert.ok(triangle.getArea() > 1e-14, `${part.id}: degenerate face`);
        const expected = new THREE.Vector3().fromBufferAttribute(normal, index)
          .applyMatrix3(new THREE.Matrix3().getNormalMatrix(mesh.matrixWorld)).normalize();
        close(expected.length(), 1);
        assert.ok(triangle.getNormal(new THREE.Vector3()).dot(expected) > .99999, `${part.id}: normal winding`);
        triangles.push(triangle);
        for (let edge = 0; edge < 3; edge++) {
          const key = [vertexKey(points[edge]), vertexKey(points[(edge + 1) % 3])].sort().join('|');
          edgeCounts.set(key, (edgeCounts.get(key) ?? 0) + 1);
        }
      }
      assert.ok([...edgeCounts.values()].every(count => count === 2), `${part.id}: closed manifold solid`);
      const center = bounds.getCenter(new THREE.Vector3());
      assert.ok(triangles.every(triangle => triangle.getNormal(new THREE.Vector3())
        .dot(triangle.a.clone().sub(center)) > 0), `${part.id}: outward convex faces`);
      solids.set(part.id, { triangles, bounds, part });
    }
    assert.equal(used.size, position.count, 'no unused geometry vertices');
  }
  assert.equal(solids.size, group.userData.parts.length);
  for (const end of ['min', 'max']) for (let axis = 0; axis < 3; axis++)
    close(actual[end].getComponent(axis), group.userData.bounds[end][axis], 'geometry-derived bounds');
  const computed = new THREE.Box3().setFromObject(group, true);
  assert.ok(computed.min.distanceTo(actual.min) < EPS && computed.max.distanceTo(actual.max) < EPS);
  return { solids, actual };
}

test('actual finite closed geometry fits the original two warehouses and preserves exact roof envelope', () => {
  for (const detail of [false, true]) {
    const group = landsideBuildings(THREE, fixtures, { detail });
    const { solids } = inspect(group);
    assert.equal(group.userData.assetFamily, 'landside-buildings-v1');
    assert.equal(group.children.length, 2);
    for (const [index, fixture] of fixtures.entries()) {
      const { position: [x, y, z], width, height, depth } = fixture;
      const bounds = new THREE.Box3();
      for (const solid of solids.values()) if (solid.part.fixtureIndex === index) bounds.union(solid.bounds);
      const expected = { min: [x - width / 2 - .045, y, z - depth / 2 - .045],
        max: [x + width / 2 + .045, y + height + .2, z + depth / 2 + .045] };
      for (const end of ['min', 'max']) for (let axis = 0; axis < 3; axis++) {
        close(bounds[end].getComponent(axis), expected[end][axis], 'old roof bounds');
        close(bounds[end].getComponent(axis), group.userData.fixtureBounds[index][end][axis], 'per-fixture bounds');
      }
      const shell = solids.get(`building-${index}-shell`);
      close(shell.bounds.min.x, x - width / 2); close(shell.bounds.max.x, x + width / 2);
      close(shell.bounds.min.z, z - depth / 2); close(shell.bounds.max.z, z + depth / 2);
    }
    dispose(group);
  }
});

test('every cornice, bay, roof and rafter has real surface contacts connecting to a grounded closed shell', () => {
  for (const detail of [false, true]) {
    const group = landsideBuildings(THREE, fixtures, { detail }), { solids } = inspect(group);
    const graph = new Map([...solids.keys()].map(id => [id, new Set()]));
    for (const { a, b, points } of group.userData.contacts) {
      assert.ok(points.length > 0);
      for (const point of points) {
        assert.ok(onSurface(solids.get(a), point), `${a}: missing physical contact ${point}`);
        assert.ok(onSurface(solids.get(b), point), `${b}: missing physical contact ${point}`);
      }
      graph.get(a).add(b); graph.get(b).add(a);
    }
    for (const [index, fixture] of fixtures.entries()) {
      const shellId = `building-${index}-shell`, visited = new Set([shellId]), queue = [shellId];
      assert.ok(onSurface(solids.get(shellId), fixture.position), 'real ground-bearing bottom');
      while (queue.length) for (const id of graph.get(queue.shift())) if (!visited.has(id)) { visited.add(id); queue.push(id); }
      const expected = [...solids.values()].filter(solid => solid.part.fixtureIndex === index);
      assert.equal(visited.size, expected.length, 'no floating ornament or disconnected gable');
    }
    dispose(group);
  }
});

test('existing loading-door/window footprints remain on bare exact facade planes with clear structural bays', () => {
  const group = landsideBuildings(THREE, fixtures), { solids } = inspect(group);
  assert.ok(!group.children.some(child => child.userData.assetFamily === 'facade-fixtures-v1'));
  assert.ok(!group.userData.parts.some(part => /door|window|pane|glazing/.test(part.role)));
  for (const [index, fixture] of fixtures.entries()) {
    const { width, height, depth, position: [x, y, z] } = fixture;
    const shell = solids.get(`building-${index}-shell`);
    for (let bay = 0; bay < 5; bay++) for (const [bottom, fw, fh] of [[0, .39, .28], [height - .1375, .34, .065]]) {
      const centerX = x - width * .39 + bay * width * .195;
      for (const horizontal of [-.5, 0, .5]) for (const vertical of [0, 1])
        assert.ok(onSurface(shell, [centerX + horizontal * fw, y + bottom + vertical * fh, z + depth / 2]));
      const fixtureBounds = new THREE.Box3(new THREE.Vector3(centerX - fw / 2, y + bottom + .00001, z + depth / 2 + .0005),
        new THREE.Vector3(centerX + fw / 2, y + bottom + fh, z + depth / 2 + .04));
      for (const solid of solids.values()) if (solid.part.fixtureIndex === index && solid.part.role !== 'walls-and-gables')
        assert.ok(!solid.bounds.intersectsBox(fixtureBounds), `${solid.part.id}: overlaps existing facade fixture`);
    }
    for (const wall of group.userData.attachments[index].walls) assert.ok(onSurface(shell, wall.point));
  }
  dispose(group);
});

test('coarse/detail share major geometry, bounds, attachments and roof silhouette; detail adds purposeful parts', () => {
  const coarse = landsideBuildings(THREE, fixtures, { detail: false }), detailed = landsideBuildings(THREE, fixtures);
  const a = inspect(coarse), b = inspect(detailed);
  assert.deepEqual(coarse.userData.bounds, detailed.userData.bounds);
  assert.deepEqual(coarse.userData.attachments, detailed.userData.attachments);
  assert.ok(triangleCount(coarse) < triangleCount(detailed) / 2);
  for (const [id, solid] of a.solids)
    assert.deepEqual(solid.triangles.map(t => [t.a.toArray(), t.b.toArray(), t.c.toArray()]),
      b.solids.get(id).triangles.map(t => [t.a.toArray(), t.b.toArray(), t.c.toArray()]));
  const roofMeshes = group => meshes(group).filter(mesh => mesh.material.name.endsWith('-roof'));
  const ray = new THREE.Raycaster();
  for (const fixture of fixtures) for (let i = 0; i <= 40; i++) {
    const x = fixture.position[0] + (fixture.width / 2 + .045) * (-.999 + i * 1.998 / 40);
    ray.set(new THREE.Vector3(x, 10, fixture.position[2]), new THREE.Vector3(0, -1, 0));
    const y1 = ray.intersectObjects(roofMeshes(coarse), false)[0]?.point.y;
    const y2 = ray.intersectObjects(roofMeshes(detailed), false)[0]?.point.y;
    close(y1, y2, 'tier roofline');
    close(y1, fixture.position[1] + fixture.height + .2 * (1 - Math.abs(x - fixture.position[0]) / (fixture.width / 2 + .045)),
      'original pitched roof');
  }
  assert.equal(detailed.userData.parts.filter(part => part.role === 'bay-pilaster').length, 24);
  assert.equal(detailed.userData.parts.filter(part => part.role === 'roof-edge-support').length, 20);
  dispose(coarse); dispose(detailed);
});

test('actual CPU draw/triangle budgets are economical, measured and scale linearly without unused resources', () => {
  for (const detail of [false, true]) for (const count of [1, 2, 12]) {
    const allocated = new Set(), wrapped = { ...THREE };
    for (const name of ['BufferGeometry', 'MeshStandardMaterial'])
      wrapped[name] = class extends THREE[name] { constructor(...args) { super(...args); allocated.add(this); } };
    const group = landsideBuildings(wrapped, Array.from({ length: count }, (_, i) =>
      ({ ...fixtures[i % 2], position: [i * 5, 0, 0] })), { detail });
    assert.deepEqual(resources(group), allocated);
    assert.equal(meshes(group).length, 3 * count);
    assert.equal(triangleCount(group), (detail ? 520 : 88) * count);
    assert.deepEqual(group.userData.actualBudget, { drawObjects: 3 * count, triangles: (detail ? 520 : 88) * count,
      geometries: 3 * count, materials: 3 });
    assert.ok(triangleCount(group) <= (detail ? 520 : 88) * count, 'never spend unused consumer headroom');
    assert.ok(meshes(group).length <= 12 * count);
    assert.ok(triangleCount(group) <= 5000 * count);
    dispose(group);
  }
});

test('custom roof rise and scaled valid fixtures retain connected finite geometry with no extra height', () => {
  for (const fixture of [
    { position: [0, 0, 0], width: 1, height: .2, depth: .5, roofRise: .08 },
    { position: [3, -.2, -8], width: 8, height: 2, depth: 4, roofRise: .6 },
    { position: [0, 0, 0], width: .1, height: .08, depth: .1, roofRise: .01 },
  ]) {
    const group = landsideBuildings(THREE, [fixture]), { solids, actual } = inspect(group);
    close(actual.max.y, fixture.position[1] + fixture.height + fixture.roofRise);
    for (const { a, b, points } of group.userData.contacts) for (const point of points) {
      assert.ok(onSurface(solids.get(a), point), `${a}: scaled contact`);
      assert.ok(onSurface(solids.get(b), point), `${b}: scaled contact`);
    }
    dispose(group);
  }
});

test('gable closures seat continuously between existing headbands and both roof slopes without covering facade fixtures', () => {
  for (const fixture of fixtures) {
    const group = landsideBuildings(THREE, [fixture]), { solids } = inspect(group);
    const { width: w, height: h, depth: d, position } = fixture, half = w / 2;
    const thickness = group.userData.attachments[0].roofThickness;
    const world = ([x, y, z]) => [x + position[0], y + position[1], z + position[2]];
    const closures = [...solids.values()].filter(solid => solid.part.role === 'roof-seated-gable-spandrel');
    assert.equal(closures.length, 2);
    for (const [side, sign] of [['front', 1], ['rear', -1]]) {
      const closure = solids.get(`building-0-gable-spandrel-${side}`);
      const cornice = solids.get(`building-0-cornice-${side}`);
      const z = sign * (d / 2 + .006);
      close(closure.bounds.min.y, cornice.bounds.max.y);
      assert.ok(closure.bounds.min.y > position[1] + h - .0725, 'entire retained window envelope stays below closure');
      for (let sample = 0; sample <= 20; sample++) {
        const x = half * (-1 + sample / 10), roof = solids.get(`building-0-roof-${x <= 0 ? 'west' : 'east'}`);
        const bottom = world([x, h - Math.min(.025, h * .08), z]);
        const top = world([x, h + .2 * (1 - Math.abs(x) / (half + .045)) - thickness, z]);
        assert.ok(onSurface(closure, bottom) && onSurface(cornice, bottom), 'full-width headband seat');
        assert.ok(onSurface(closure, top) && onSurface(roof, top), 'continuous sloping roof contact, not a floating gable cap');
      }
    }
    const brackets = [...solids.values()].filter(solid => solid.part.role === 'roof-edge-support');
    assert.equal(brackets.length, 10);
    assert.equal(brackets.filter(solid => solid.triangles.length === 8).length, 8,
      'closed triangular outer brackets replace twelve-face blocks');
    assert.equal(brackets.filter(solid => solid.triangles.length === 12).length, 2,
      'central eave bearings retain the full-section support');
    assert.equal(closures.reduce((count, solid) => count + solid.triangles.length, 0), 32);
    assert.equal(triangleCount(group), 520 - 8 * 4 + 32, 'fund the visible gables by simplifying existing supports');
    dispose(group);
  }
});

function fingerprint(group) {
  return meshes(group).map(mesh => ({ name: mesh.name, position: [...mesh.geometry.attributes.position.array],
    normal: [...mesh.geometry.attributes.normal.array], material: {
      color: mesh.material.color.getHex(), roughness: mesh.material.roughness, metalness: mesh.material.metalness,
    }, world: [...mesh.matrixWorld.elements], parts: mesh.userData.parts }));
}

test('construction is deterministic, inputs/metadata are cloned and calls independently own disposal', () => {
  for (let iteration = 0; iteration < 3; iteration++) {
    const input = structuredClone(fixtures), original = structuredClone(input);
    const a = landsideBuildings(THREE, input), b = landsideBuildings(THREE, input);
    assert.deepEqual(input, original);
    assert.deepEqual(a.userData, b.userData); assert.deepEqual(fingerprint(a), fingerprint(b));
    const resA = resources(a), resB = resources(b), eventsA = new Map(), eventsB = new Map();
    assert.ok([...resA].every(resource => !resB.has(resource)));
    for (const [resources, events] of [[resA, eventsA], [resB, eventsB]])
      for (const resource of resources) resource.addEventListener('dispose', () => events.set(resource, (events.get(resource) ?? 0) + 1));
    input[0].position[0] = 999; input[0].width = 999;
    assert.equal(a.userData.fixtures[0].position[0], original[0].position[0]);
    a.userData.fixtures[0].position[0] = 888; a.userData.contacts[0].points[0][0] = 888;
    assert.notEqual(b.userData.fixtures[0].position[0], 888); assert.notEqual(b.userData.contacts[0].points[0][0], 888);
    const before = fingerprint(b); dispose(a);
    assert.equal(eventsB.size, 0); assert.equal(eventsA.size, resA.size);
    assert.deepEqual(fingerprint(b), before); inspect(b); dispose(b);
    assert.equal(eventsB.size, resB.size);
    assert.ok([...eventsA.values(), ...eventsB.values()].every(value => value === 1));
  }
});

test('invalid input rejects before allocating Three objects, including sparse/non-renderable fixtures', () => {
  const guarded = { ...THREE };
  for (const name of ['Group', 'Mesh', 'BufferGeometry', 'Float32BufferAttribute', 'MeshStandardMaterial', 'Box3'])
    guarded[name] = class { constructor() { assert.fail(`allocated ${name} before validation`); } };
  for (const input of [undefined, null, {}, [], [null], new Array(1), [1], [[1]], [{ ...fixtures[0], position: new Array(3) }]])
    assert.throws(() => landsideBuildings(guarded, input), /fixtures|fixture/);
  for (const key of ['width', 'height', 'depth', 'roofRise']) for (const value of [0, -1, NaN, Infinity, '1', null])
    assert.throws(() => landsideBuildings(guarded, [{ ...fixtures[0], [key]: value }]), /fixture/);
  for (const position of [[0, 1], [0, 1, 2, 3], [NaN, 0, 0], [Infinity, 0, 0], ['0', 0, 0], new Float32Array(3)])
    assert.throws(() => landsideBuildings(guarded, [{ ...fixtures[0], position }]), /fixture/);
  for (const options of [null, [], 'yes', false, { detail: null }, { detail: 0 },
    { materialFactory: null }, { materialFactory: 1 }, { materialFactory: {} }])
    assert.throws(() => landsideBuildings(guarded, fixtures, options), /options|detail|materialFactory/);
  for (const namespace of [null, {}, { ...THREE, Mesh: null }])
    assert.throws(() => landsideBuildings(namespace, fixtures), /THREE/);
  for (const fixture of [{ ...fixtures[0], width: 1e100 }, { ...fixtures[0], height: 1e-100 },
    { ...fixtures[0], height: 1e20 }, { ...fixtures[0], position: [1e100, 0, 0] }])
    assert.throws(() => landsideBuildings(guarded, [fixture]), /renderable|degenerate|numeric/);
  assert.throws(() => landsideBuildings(guarded, [fixtures[0], { ...fixtures[1], width: -1 }]), /fixture/);
});

test('side cladding has seven spaced attached seams per side, no facade intrusion or roof growth', () => {
  const group = landsideBuildings(THREE, fixtures), { solids } = inspect(group);
  for (let index = 0; index < fixtures.length; index++) {
    const fixture = fixtures[index], seams = [...solids.values()].filter(solid =>
      solid.part.fixtureIndex === index && solid.part.role === 'side-cladding-seam');
    assert.equal(seams.length, 14);
    for (const seam of seams) {
      close(seam.bounds.min.y, fixture.position[1]);
      assert.ok(seam.bounds.max.y < fixture.position[1] + fixture.height);
      assert.ok(seam.bounds.min.z > fixture.position[2] - fixture.depth / 2);
      assert.ok(seam.bounds.max.z < fixture.position[2] + fixture.depth / 2);
      const size = seam.bounds.getSize(new THREE.Vector3());
      assert.ok(size.x <= .005 + EPS && size.z <= .012 + EPS);
      assert.ok(group.userData.contacts.some(contact => contact.a === seam.part.id && contact.kind === 'cladding-eave-joint'));
    }
  }
  dispose(group);
});

test('material callback receives exact fresh palette properties once each and retains shader hooks and independent ownership', () => {
  const calls = [], allocated = [], shaderHook = () => {}, cacheKey = () => 'test-weathered-hook';
  const materialFactory = properties => {
    calls.push({ ...properties });
    const material = new THREE.MeshStandardMaterial(properties);
    material.onBeforeCompile = shaderHook; material.customProgramCacheKey = cacheKey;
    allocated.push(material);
    properties.color = '#000000';
    return material;
  };
  const a = landsideBuildings(THREE, fixtures, { materialFactory });
  const b = landsideBuildings(THREE, fixtures, { materialFactory });
  const expected = [
    { color: '#979b90', roughness: .86, metalness: 0 },
    { color: '#586873', roughness: .69, metalness: .18 },
    { color: '#536269', roughness: .77, metalness: .12 },
  ];
  assert.deepEqual(calls, [...expected, ...expected]);
  assert.deepEqual(Object.values(a.userData.materialPalette), expected);
  assert.deepEqual(fingerprint(a), fingerprint(b));
  assert.ok(allocated.every(material => material.onBeforeCompile === shaderHook && material.customProgramCacheKey === cacheKey));
  assert.deepEqual(new Set(meshes(a).map(mesh => mesh.material)), new Set(allocated.slice(0, 3)));
  assert.ok([...resources(a)].every(resource => !resources(b).has(resource)));
  let disposedB = 0;
  for (const material of allocated.slice(3)) material.addEventListener('dispose', () => disposedB++);
  dispose(a); assert.equal(disposedB, 0); inspect(b); dispose(b); assert.equal(disposedB, 3);
  const ordinary = landsideBuildings(THREE, fixtures);
  assert.deepEqual(Object.values(ordinary.userData.materialPalette), expected); dispose(ordinary);
});

test('invalid callback results/throws release owned materials before geometry allocation, not another owner', () => {
  const noGeometry = { ...THREE, BufferGeometry: class { constructor() { assert.fail('geometry allocated before materials validated'); } } };
  for (const result of [undefined, null, {}, [], { isMaterial: true, dispose() {} }, Promise.resolve(null)]) {
    let disposed = 0, calls = 0;
    const first = new THREE.MeshStandardMaterial();
    first.addEventListener('dispose', () => disposed++);
    assert.throws(() => landsideBuildings(noGeometry, fixtures, {
      materialFactory: () => ++calls === 1 ? first : result,
    }), /fresh THREE.Material/);
    assert.equal(disposed, 1);
  }
  for (const property of ['roughness', 'metalness', 'opacity', 'color']) {
    let disposed = 0;
    const bad = new THREE.MeshStandardMaterial();
    if (property === 'color') bad.color.r = NaN; else bad[property] = NaN;
    bad.addEventListener('dispose', () => disposed++);
    assert.throws(() => landsideBuildings(noGeometry, fixtures, { materialFactory: () => bad }), /invalid material properties/);
    assert.equal(disposed, 1);
  }
  let disposed = 0, calls = 0;
  const first = new THREE.MeshStandardMaterial(); first.addEventListener('dispose', () => disposed++);
  assert.throws(() => landsideBuildings(noGeometry, fixtures, {
    materialFactory: () => { if (calls++) throw new Error('factory failed'); return first; },
  }), /factory failed/);
  assert.equal(disposed, 1);
  const repeated = new THREE.MeshStandardMaterial(); let repeatedDisposals = 0;
  repeated.addEventListener('dispose', () => repeatedDisposals++);
  assert.throws(() => landsideBuildings(noGeometry, fixtures, { materialFactory: () => repeated }), /distinct/);
  assert.equal(repeatedDisposals, 1);
  const owner = landsideBuildings(THREE, fixtures), borrowed = meshes(owner)[0].material;
  let borrowedDisposals = 0; borrowed.addEventListener('dispose', () => borrowedDisposals++);
  assert.throws(() => landsideBuildings(noGeometry, fixtures, { materialFactory: () => borrowed }), /independently owned/);
  assert.equal(borrowedDisposals, 0); inspect(owner); dispose(owner); assert.equal(borrowedDisposals, 1);
});
