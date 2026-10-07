import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { terminalServiceNetwork } from '../src/terminal-service-network.mjs';

const require = createRequire(new URL('../../../tools/ui-framework-tools/package.json', import.meta.url));
const THREE = require('three');
const tolerance = 3e-6;
const close = (a, b, epsilon = tolerance) =>
  assert.ok(Math.abs(a - b) <= epsilon, `${a} != ${b} (tolerance ${epsilon})`);
const vertices = mesh => {
  const attribute = mesh.geometry.attributes.position;
  return Array.from({ length: attribute.count }, (_, index) =>
    [attribute.getX(index), attribute.getY(index), attribute.getZ(index)]);
};
const cross = (a, b, c) => (b[0] - a[0]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[0] - a[0]);
const resources = group => new Set(group.children.flatMap(mesh => [mesh.geometry, mesh.material]));
const surfaces = group => ['terminal-service-road', 'terminal-access-road'].map(name => group.getObjectByName(name));
const variants = [[false, false], [false, true], [true, false], [true, true]];

function triangles(mesh) {
  const points = vertices(mesh);
  return Array.from({ length: points.length / 3 }, (_, index) => points.slice(index * 3, index * 3 + 3));
}

function heights(meshes, x, z, epsilon = 1e-7) {
  const point = [x, 0, z], result = [];
  for (const mesh of meshes) for (const [a, b, c] of triangles(mesh)) {
    const area = cross(a, b, c);
    const u = cross(b, c, point) / area, v = cross(c, a, point) / area, w = 1 - u - v;
    if ([u, v, w].every(value => value >= -epsilon && value <= 1 + epsilon))
      result.push(u * a[1] + v * b[1] + w * c[1]);
  }
  return result;
}

function height(meshes, x, z) {
  const found = heights(meshes, x, z);
  assert.ok(found.length, `No surface at ${x},${z}`);
  for (const y of found) close(y, found[0], 1e-7);
  return found[0];
}

function actualApron() {
  // Read the authoritative grade without importing terminalGround's world cycle.
  const source = readFileSync(new URL('../src/terminal-ground.mjs', import.meta.url), 'utf8');
  const expression = source.match(/const apronHeight = z => ([^\r\n]+);/)?.[1];
  assert.ok(expression, 'Retained terminalGround apron grade is the oracle');
  const at = Function('THREE', `return z => ${expression};`)(THREE);
  const geometry = new THREE.PlaneGeometry(7.2, 2.7, 1, 12);
  geometry.rotateX(-Math.PI / 2);
  const position = geometry.attributes.position;
  for (let index = 0; index < position.count; index++) {
    const z = position.getZ(index) - 2.02;
    position.setXYZ(index, position.getX(index), at(z), z);
  }
  const nonIndexed = geometry.toNonIndexed(); geometry.dispose();
  return { geometry: nonIndexed };
}

function partTriangles(group, role) {
  return group.userData.parts.filter(part => part.role === role).flatMap(part =>
    triangles(group.getObjectByName(part.meshName)).slice(part.vertexStart / 3, (part.vertexStart + part.vertexCount) / 3));
}

test('all LOD/climate variants stay within measured budgets and exact fixed footprints', () => {
  for (const [detail, dry] of variants) {
    const group = terminalServiceNetwork(THREE, { detail, dry });
    assert.equal(group.name, 'terminal-service-network');
    assert.equal(group.userData.illustrative, true);
    assert.equal(group.children.length, detail ? 4 : 3);
    const actualResources = resources(group);
    const count = group.children.reduce((sum, mesh) => sum + mesh.geometry.attributes.position.count / 3, 0);
    assert.equal(count, group.userData.budget.triangles);
    assert.ok(count <= 3000); assert.ok(group.children.length <= 6);
    assert.equal(actualResources.size, detail ? 7 : 5);
    const bounds = new THREE.Box3().setFromObject(group);
    assert.deepEqual(group.userData.bounds, { min: bounds.min.toArray(), max: bounds.max.toArray() });
    close(bounds.min.x, -20); close(bounds.max.x, 20);
    close(bounds.min.y, .12); close(bounds.max.y, detail ? .2 : .199);
    close(bounds.min.z, -3.915); close(bounds.max.z, -.67);
    const [service, access] = surfaces(group);
    for (const [mesh, min, max] of [
      [service, [-20, .12, -3.915], [20, group.userData.junction.max[1], -3.365]],
      [access, [-.6, .123, -3.37], [.6, .198, -.67]],
    ]) {
      const own = mesh.geometry.boundingBox;
      min.forEach((value, axis) => close(own.min.getComponent(axis), value));
      max.forEach((value, axis) => close(own.max.getComponent(axis), value));
    }
    for (const mesh of group.children) {
      assert.equal(mesh.geometry.index, null);
      assert.equal(mesh.geometry.groups.length, 0);
      assert.equal(mesh.receiveShadow, true);
      assert.equal(mesh.castShadow, false, 'Flush layers must not cast detached decal shadows');
      assert.deepEqual(mesh.position.toArray(), [0, 0, 0]);
      assert.deepEqual(mesh.scale.toArray(), [1, 1, 1]);
      assert.equal(mesh.material.transparent, false);
      assert.equal(mesh.material.side, THREE.FrontSide);
      assert.ok(mesh.material.depthTest && mesh.material.depthWrite);
      assert.equal(mesh.material.polygonOffset, false);
      assert.equal(Object.values(mesh.material).some(value => value?.isTexture), false);
      for (const [x, , z] of vertices(mesh)) {
        const inService = x >= -20 - tolerance && x <= 20 + tolerance &&
          z >= -3.915 - tolerance && z <= -3.365 + tolerance;
        const inAccess = Math.abs(x) <= .6 + tolerance && z >= -3.37 - tolerance && z <= -.67 + tolerance;
        assert.ok(inService || inAccess, 'No new road footprint');
      }
    }
    group.dispose();
  }
});

test('every Float32 face is finite, nondegenerate, upward facing and has unit finite normals', () => {
  for (const [detail, dry] of variants) {
    const group = terminalServiceNetwork(THREE, { detail, dry });
    for (const mesh of group.children) {
      for (const attribute of Object.values(mesh.geometry.attributes)) assert.ok(attribute.array.every(Number.isFinite));
      assert.ok(mesh.geometry.boundingSphere.radius > 0);
      const normal = mesh.geometry.attributes.normal;
      for (let index = 0; index < normal.count; index++) {
        close(Math.hypot(normal.getX(index), normal.getY(index), normal.getZ(index)), 1);
        assert.ok(normal.getY(index) > .97);
      }
      for (const [a, b, c] of triangles(mesh)) assert.ok(cross(a, b, c) < -1e-12);
    }
    group.dispose();
  }
});

test('access follows the actual old 12-facet apron, not a differently tessellated analytic grade', () => {
  const apron = actualApron(), group = terminalServiceNetwork(THREE);
  const [, access] = surfaces(group);
  for (let index = 0; index <= 540; index++) {
    const z = -3.37 + index * .005;
    for (const x of [-.59, 0, .59])
      close(height([access], x, z) - height([apron], x, z), .003, 4e-8);
  }
  const originalRows = [...new Set(vertices(apron).map(point => point[2]))].sort((a, b) => a - b);
  assert.equal(group.userData.apronRows.length, 13);
  assert.deepEqual(group.userData.apronRows.map(row => row.z), originalRows);
  for (const row of group.userData.apronRows) close(height([apron], 0, row.z), row.y, 1e-8);
  let maxGrade = 0;
  for (let index = 1; index < originalRows.length; index++) {
    const a = originalRows[index - 1], b = originalRows[index];
    const grade = (height([access], 0, b) - height([access], 0, a)) / (b - a);
    assert.ok(grade >= -1e-7);
    maxGrade = Math.max(maxGrade, grade);
  }
  assert.ok(maxGrade > .2 && maxGrade < .23, `Preserved original sampled grade ${maxGrade}`);
  apron.geometry.dispose(); group.dispose();
});

test('service-to-access throat, overlap sides and all base mesh joins are watertight', () => {
  const group = terminalServiceNetwork(THREE), [service, access] = surfaces(group);
  const zJoin = group.userData.apronRows[0].z;
  for (let index = 0; index <= 40; index++) {
    const x = -.6 + index * .03;
    close(height([service], x, zJoin), height([access], x, zJoin), 1e-8);
    for (const side of [-1, 1]) {
      const z = zJoin + index / 40 * (Math.fround(-3.365) - zJoin);
      close(height([service], side * Math.fround(.6), z), height([access], side * Math.fround(.6), z), 1e-8);
    }
  }
  const edges = new Map(), key = p => p.join(',');
  for (const mesh of surfaces(group)) for (const points of triangles(mesh))
    for (const [a, b] of [[0, 1], [1, 2], [2, 0]]) {
      const edge = [key(points[a]), key(points[b])].sort().join('|');
      const entry = edges.get(edge) ?? { points: [points[a], points[b]], count: 0 };
      entry.count++; edges.set(edge, entry);
    }
  for (const { points, count } of edges.values()) {
    assert.ok(count === 1 || count === 2, 'Nonmanifold or doubled road face');
    if (count === 2) continue;
    const all = predicate => points.every(predicate);
    assert.ok(
      all(p => Math.abs(p[0] + 20) < tolerance) || all(p => Math.abs(p[0] - 20) < tolerance) ||
      all(p => Math.abs(p[2] + 3.915) < tolerance) ||
      all(p => Math.abs(p[2] + 3.365) < tolerance && Math.abs(p[0]) >= .6 - tolerance) ||
      all(p => Math.abs(p[2] + .67) < tolerance) ||
      [-1, 1].some(side => all(p => Math.abs(p[0] - side * .6) < tolerance && p[2] >= -3.365 - tolerance)),
      `Unexpected open seam: ${JSON.stringify(points)}`);
  }
  const area = surfaces(group).flatMap(triangles).reduce((sum, triangle) => sum - cross(...triangle) / 2, 0);
  close(area, 40 * .55 + 1.2 * 2.7 - 1.2 * .005, 1e-5);
  for (const x of [-20, -19, -10, -.82, .82, 10, 19, 20])
    for (const z of [-3.915, -3.64, -3.365].map(Math.fround)) close(height([service], x, z), .12, 1e-8);
  assert.ok(group.userData.junction.max[1] - .12 < .0042, 'Only the original lip/overlap is stitched');
  group.dispose();
});

test('road coverage is single-valued and original road endpoints/central corridor remain usable', () => {
  const group = terminalServiceNetwork(THREE), base = surfaces(group);
  for (let index = 0; index < 801; index++) {
    const x = -20 + index * .05;
    for (const z of [-3.914, -3.75, -3.64, -3.5, -3.367]) height(base, x, z);
  }
  for (let index = 0; index < 271; index++) {
    const z = -3.37 + index * .01;
    for (const x of [-.599, -.3, 0, .3, .599]) height(base, x, z);
  }
  group.dispose();
});

test('every edge/paint face lies on the actual road facets with its precise positive offset', () => {
  const apron = actualApron();
  for (const [detail, dry] of variants) {
    const group = terminalServiceNetwork(THREE, { detail, dry }), base = surfaces(group);
    for (const mesh of group.children.filter(mesh => !base.includes(mesh))) {
      const expected = mesh.name === 'terminal-road-guidance' ? .002 : .001;
      for (const triangle of triangles(mesh)) {
        const samples = [...triangle, [0, 1, 2].map(axis => triangle.reduce((sum, p) => sum + p[axis], 0) / 3)];
        for (const [x, y, z] of samples) {
          close(y - height(base, x, z), expected, 7e-8);
          const retained = heights([apron], x, z);
          if (retained.length) assert.ok(y - retained[0] > .0039, 'Overlay clears the retained concrete apron');
        }
      }
    }
    group.dispose();
  }
  apron.geometry.dispose();
});

test('junction returns and access edge bands connect at full width, without regulatory markings', () => {
  for (const detail of [false, true]) {
    const group = terminalServiceNetwork(THREE, { detail });
    const edgeMesh = group.getObjectByName('terminal-road-aggregate-edges');
    for (const side of [-1, 1]) {
      for (const radius of [.14, .16, .18]) {
        height([edgeMesh], side * (.69 - radius), -3.275);
        height([edgeMesh], side * .69, -3.275 - radius);
      }
      for (let index = 0; index < 33; index++) {
        const angle = index / 32 * Math.PI / 2;
        height([edgeMesh], side * (.69 - .16 * Math.cos(angle)), -3.275 - .16 * Math.sin(angle));
      }
      height([edgeMesh], side * .53, -.716);
    }
    const allowedRoles = ['service-surface', 'access-surface', 'inland-edge', 'apron-edge',
      'west-junction-return', 'east-junction-return', 'west-access-edge', 'east-access-edge',
      'service-guidance', 'access-guidance'];
    assert.ok(group.userData.parts.every(part => allowedRoles.includes(part.role)));
    if (detail) {
      assert.equal(group.userData.parts.filter(part => part.role === 'access-guidance').length, 5);
      assert.ok(group.userData.parts.filter(part => part.role === 'service-guidance').length < 40);
      assert.ok(partTriangles(group, 'service-guidance').flat().every(p => Math.abs(p[0]) >= .95));
    } else assert.equal(group.getObjectByName('terminal-road-guidance'), undefined);
    group.dispose();
  }
});

test('dry branch openings leave existing lot roads and secondary quay access clear of new edges', () => {
  const group = terminalServiceNetwork(THREE);
  const edgeMesh = group.getObjectByName('terminal-road-aggregate-edges');
  for (const center of [-7.1, 6.7, 12.3]) {
    for (let index = 0; index <= 22; index++) {
      const x = center - .22 + index * .02;
      assert.equal(heights([edgeMesh], x, -3.865).length, 0);
    }
  }
  for (let index = 0; index <= 21; index++) {
    const x = -11.125 + index * .05;
    assert.equal(heights([edgeMesh], x, -3.435).length, 0);
  }
  const temperate = terminalServiceNetwork(THREE, { dry: false });
  const temperateEdges = temperate.getObjectByName('terminal-road-aggregate-edges');
  height([temperateEdges], -7.1, -3.865); height([temperateEdges], -10.6, -3.435);
  group.dispose(); temperate.dispose();
});

test('existing out-of-scope district level differences are preserved rather than concealed', () => {
  const group = terminalServiceNetwork(THREE), base = surfaces(group);
  // coastalDistrict's lot-road boxes: center Y .12, thickness .02, end Z -3.5.
  for (const x of [-7.1, 6.7, 12.3]) close((.12 + .02 / 2) - height(base, x, -3.5), .01, 1e-8);
  // Secondary access: center Y .119, thickness .012, rear Z -2.9 - 1.15/2.
  close((.119 + .012 / 2) - height(base, -10.6, -3.475), .005, 1e-8);
  group.dispose();
});

test('actual machinery, retained apron joints, warehouse courts and district lots are outside the network', () => {
  const group = terminalServiceNetwork(THREE);
  const exclusions = [
    { min: [-2.475, -2.83], max: [-1.025, -1.315] },
    { min: [.875, -2.83], max: [2.325, -1.315] },
    { min: [-3.4, -2.8], max: [-3.1, -2.5] },
    { min: [3.1, -2.8], max: [3.4, -2.5] },
    { min: [-9.5, -8.2], max: [-4.7, -4.5] },
    { min: [4.6, -7.55], max: [8.8, -4.25] },
    { min: [9.95, -9.95], max: [14.65, -6.05] },
  ];
  for (const mesh of group.children) for (const points of triangles(mesh))
    for (const rectangle of exclusions) {
      const minX = Math.min(...points.map(p => p[0])), maxX = Math.max(...points.map(p => p[0]));
      const minZ = Math.min(...points.map(p => p[2])), maxZ = Math.max(...points.map(p => p[2]));
      assert.ok(maxX < rectangle.min[0] || minX > rectangle.max[0] ||
        maxZ < rectangle.min[1] || minZ > rectangle.max[1]);
    }
  for (const side of [-1, 1]) for (const z of [-1.22, -2.76])
    assert.equal(heights(surfaces(group), side * .98, z).length, 0);
  group.dispose();
});

test('options and THREE validation fail before any allocations, without invoking accessors', () => {
  let allocations = 0, getterCalls = 0;
  const injected = Object.fromEntries(['Group', 'BufferGeometry', 'Float32BufferAttribute', 'MeshStandardMaterial', 'Mesh']
    .map(name => [name, class { constructor() { allocations++; } }]));
  for (const options of [null, [], false, 1, 'dry', new Date(), { other: true }, { detail: null },
    { dry: 'false' }, { detail: 0 }, { dry: NaN }, { [Symbol('dry')]: true },
    Object.defineProperty({}, 'detail', { get() { getterCalls++; return true; } })])
    assert.throws(() => terminalServiceNetwork(injected, options), /option|boolean/);
  for (const name of Object.keys(injected)) {
    assert.throws(() => terminalServiceNetwork({ ...injected, [name]: undefined }), new RegExp(`THREE.${name}`));
  }
  for (const invalid of [undefined, null, {}, 1]) assert.throws(() => terminalServiceNetwork(invalid), /THREE/);
  assert.equal(allocations, 0); assert.equal(getterCalls, 0);
});

test('construction is deterministic, climate never changes base geography, and inputs are not retained', () => {
  const options = { detail: true, dry: true };
  const a = terminalServiceNetwork(THREE, options);
  options.detail = false; options.dry = false;
  const b = terminalServiceNetwork(THREE), wet = terminalServiceNetwork(THREE, { dry: false });
  const defaults = terminalServiceNetwork(THREE, { detail: undefined, dry: undefined });
  for (const other of [b, defaults]) {
    assert.deepEqual(a.userData, other.userData);
    for (let index = 0; index < a.children.length; index++) {
      assert.deepEqual(a.children[index].geometry.attributes.position.array, other.children[index].geometry.attributes.position.array);
      assert.deepEqual(a.children[index].geometry.attributes.normal.array, other.children[index].geometry.attributes.normal.array);
    }
  }
  for (let index = 0; index < 2; index++)
    assert.deepEqual(surfaces(a)[index].geometry.attributes.position.array, surfaces(wet)[index].geometry.attributes.position.array);
  assert.notEqual(surfaces(a)[0].material.color.getHex(), surfaces(wet)[0].material.color.getHex());
  const aResources = resources(a), bResources = resources(b);
  assert.ok([...aResources].every(resource => !bResources.has(resource)));
  a.userData.apronRows[0].y = 99;
  a.children[0].geometry.attributes.position.setY(0, 99); a.children[0].material.color.set('#ff0000');
  assert.notEqual(b.userData.apronRows[0].y, 99);
  assert.notEqual(b.children[0].geometry.attributes.position.getY(0), 99);
  assert.notEqual(b.children[0].material.color.getHex(), 0xff0000);
  for (const group of [a, b, wet, defaults]) group.dispose();
});

test('disposal releases every owned resource exactly once, and leaves siblings renderable', () => {
  for (const [detail, dry] of variants) {
    const a = terminalServiceNetwork(THREE, { detail, dry }), b = terminalServiceNetwork(THREE, { detail, dry });
    const counts = new Map();
    for (const resource of [...resources(a), ...resources(b)]) {
      counts.set(resource, 0);
      resource.addEventListener('dispose', () => counts.set(resource, counts.get(resource) + 1));
    }
    a.dispose(); a.dispose();
    for (const resource of resources(a)) assert.equal(counts.get(resource), 1);
    for (const resource of resources(b)) assert.equal(counts.get(resource), 0);
    height(surfaces(b), 0, -2);
    b.dispose(); b.dispose();
    for (const count of counts.values()) assert.equal(count, 1);
  }
});

test('partial construction failure also disposes all resources allocated before the error', () => {
  const allocated = [], disposed = [];
  let meshCount = 0;
  const injected = {
    ...THREE,
    BufferGeometry: class extends THREE.BufferGeometry {
      constructor() { super(); allocated.push(this); this.addEventListener('dispose', () => disposed.push(this)); }
    },
    MeshStandardMaterial: class extends THREE.MeshStandardMaterial {
      constructor(options) { super(options); allocated.push(this); this.addEventListener('dispose', () => disposed.push(this)); }
    },
    Mesh: class extends THREE.Mesh {
      constructor(...args) { if (++meshCount === 2) throw new Error('injected mesh failure'); super(...args); }
    },
  };
  assert.throws(() => terminalServiceNetwork(injected), /injected mesh failure/);
  assert.ok(allocated.length > 0);
  assert.deepEqual(new Set(disposed), new Set(allocated));
  assert.equal(disposed.length, allocated.length);
});
