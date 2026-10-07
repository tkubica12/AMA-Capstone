import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { coastalRevetment } from '../src/coastal-revetment.mjs';
import { noise } from '../src/motion.mjs';

const require = createRequire(new URL('../../../tools/ui-framework-tools/package.json', import.meta.url));
const THREE = require('three');
const toe = new THREE.Vector3(0, -.186, .09), tolerance = 4e-6;
// A Float32 world-coordinate error is amplified when projecting onto .163-wide strips.
const parameterTolerance = 2e-5;
const close = (a, b, epsilon = tolerance) => assert.ok(Math.abs(a - b) <= epsilon, `${a} != ${b}`);
const unit = { start: [0, .111, -.62], end: [1, .111, -.62] };
const resources = group => new Set(group.children.flatMap(mesh => [mesh.geometry, mesh.material]));
const triangles = group => group.children.reduce((sum, mesh) => sum + mesh.geometry.attributes.position.count / 3, 0);
const position = (mesh, index) => new THREE.Vector3().fromBufferAttribute(mesh.geometry.attributes.position, index);
const pointKey = point => point.map(value => value.toPrecision(12)).join(',');
const edgeKey = (a, b) => [pointKey(a), pointKey(b)].sort().join('|');
const district = [];
for (const [start, end] of [[-20, -3.7], [3.7, 20]]) for (let step = 0; step < 100; step++) {
  const top = x => {
    const away = THREE.MathUtils.smoothstep(Math.abs(x), 3.7, 6);
    return [x, .111, -.6 - away * (.45 + 1.15 * noise(x * .19 + 13, 7.3)) - .02];
  };
  district.push({ start: top(THREE.MathUtils.lerp(start, end, step / 100)),
    end: top(THREE.MathUtils.lerp(start, end, (step + 1) / 100)) });
}
function parameters(point, segment) {
  const origin = new THREE.Vector3(...segment.start);
  const direction = new THREE.Vector3(...segment.end).sub(origin), delta = point.clone().sub(origin);
  const aa = direction.lengthSq(), ab = direction.dot(toe), bb = toe.lengthSq();
  const determinant = aa * bb - ab * ab;
  const u = (delta.dot(direction) * bb - delta.dot(toe) * ab) / determinant;
  const v = (delta.dot(toe) * aa - delta.dot(direction) * ab) / determinant;
  const projected = origin.addScaledVector(direction, u).addScaledVector(toe, v);
  close(projected.distanceTo(point), 0);
  return [u, v];
}
function reliefCoordinates(point, segment) {
  if (segment.end[0] === segment.start[0]) return [...parameters(point, segment), 0];
  const u = (point.x - segment.start[0]) / (segment.end[0] - segment.start[0]);
  const v = (point.y - segment.start[1] - u * (segment.end[1] - segment.start[1])) / toe.y;
  const inset = segment.start[2] * (1 - u) + segment.end[2] * u + toe.z * v - point.z;
  return [u, v, inset];
}
function segmentEdges(group, segmentIndex) {
  const edges = new Map();
  for (const part of group.userData.parts.filter(part => part.segmentIndex === segmentIndex)) {
    const mesh = group.getObjectByName(part.meshName);
    for (let offset = part.vertexStart; offset < part.vertexStart + part.vertexCount; offset += 3) {
      const vertices = [0, 1, 2].map(step => position(mesh, offset + step).toArray());
      for (const [a, b] of [[0, 1], [1, 2], [2, 0]]) {
        const key = edgeKey(vertices[a], vertices[b]);
        if (!edges.has(key)) edges.set(key, { points: [vertices[a], vertices[b]], count: 0 });
        edges.get(key).count++;
      }
    }
  }
  return edges;
}
function edgeIntervals(group, segmentIndex, axis, value, segment) {
  const result = [];
  for (const entry of segmentEdges(group, segmentIndex).values()) {
    assert.ok(entry.count === 1 || entry.count === 2, 'nonmanifold tessellation');
    if (entry.count !== 1) continue;
    const points = entry.points.map(point => parameters(new THREE.Vector3(...point), segment));
    if (points.every(point => Math.abs(point[axis] - value) < parameterTolerance))
      result.push(points.map(point => point[1 - axis]).sort((a, b) => a - b));
  }
  return result.sort((a, b) => a[0] - b[0]);
}
function assertContinuous(intervals) {
  assert.ok(intervals.length);
  close(intervals[0][0], 0, parameterTolerance); close(intervals.at(-1)[1], 1, parameterTolerance);
  for (let index = 1; index < intervals.length; index++)
    close(intervals[index - 1][1], intervals[index][0], parameterTolerance);
}

test('200 actual district strips have finite nondegenerate geometry, complete coverage and bounded draws', () => {
  for (const detail of [false, true]) {
    const group = coastalRevetment(THREE, district, { detail });
    assert.equal(group.children.length, 2); assert.ok(group.children.length <= 4);
    assert.equal(triangles(group), detail ? 8400 : 800); assert.ok(triangles(group) <= 12000);
    const areas = district.map(() => 0), projectedAreas = district.map(() => 0), actualBounds = new THREE.Box3();
    let changedNormals = 0, largestInset = 0;
    for (const mesh of group.children) {
      assert.equal(mesh.geometry.index, null); assert.equal(mesh.geometry.groups.length, 0);
      assert.equal(mesh.material.side, THREE.DoubleSide);
      assert.equal(mesh.material.vertexColors, true); assert.equal(mesh.material.map, null);
      assert.ok(mesh.castShadow && mesh.receiveShadow);
      for (const attribute of Object.values(mesh.geometry.attributes)) assert.ok(attribute.array.every(Number.isFinite));
      const normal = mesh.geometry.attributes.normal;
      for (let index = 0; index < normal.count; index++)
        close(Math.hypot(normal.getX(index), normal.getY(index), normal.getZ(index)), 1);
      for (const part of mesh.userData.parts) {
        const segment = district[part.segmentIndex];
        const originalNormal = new THREE.Vector3(...segment.end).sub(new THREE.Vector3(...segment.start)).cross(toe);
        const unitNormal = originalNormal.clone().normalize();
        const envelope = new THREE.Box3().setFromPoints([
          new THREE.Vector3(...segment.start), new THREE.Vector3(...segment.end),
          new THREE.Vector3(...segment.start).add(toe), new THREE.Vector3(...segment.end).add(toe),
        ]).expandByScalar(tolerance);
        for (let index = part.vertexStart; index < part.vertexStart + part.vertexCount; index += 3) {
          const [a, b, c] = [0, 1, 2].map(step => position(mesh, index + step));
          for (const point of [a, b, c]) {
            actualBounds.expandByPoint(point);
            const [u, v, inset] = reliefCoordinates(point, segment);
            assert.ok(envelope.containsPoint(point), 'vertex expands the original outer AABB');
            assert.ok(u >= -parameterTolerance && u <= 1 + parameterTolerance);
            assert.ok(v >= -parameterTolerance && v <= 1 + parameterTolerance);
            assert.ok(part.role === 'bedding' ? v <= .23 + parameterTolerance : v >= .23 - parameterTolerance);
            assert.ok(point.x <= -3.7 + tolerance || point.x >= 3.7 - tolerance, 'quay gap bridged');
            assert.ok(inset >= -tolerance && inset <= .018 + tolerance);
            if (!detail || part.role === 'bedding') close(inset, 0);
            largestInset = Math.max(largestInset, inset);
          }
          const cross = b.clone().sub(a).cross(c.clone().sub(a));
          assert.ok(cross.lengthSq() > 1e-16);
          assert.ok(cross.dot(originalNormal) > 0);
          areas[part.segmentIndex] += cross.length() / 2;
          projectedAreas[part.segmentIndex] += cross.dot(unitNormal) / 2;
          if (cross.clone().normalize().dot(unitNormal) < .98) changedNormals++;
        }
      }
    }
    district.forEach((segment, index) => {
      const area = new THREE.Vector3(...segment.end).sub(new THREE.Vector3(...segment.start)).cross(toe).length();
      close(projectedAreas[index], area);
      if (detail) assert.ok(areas[index] > area + .0001, 'armor is actually noncoplanar');
      else close(areas[index], area);
      for (const axis of [0, 1]) for (const value of [0, 1])
        assertContinuous(edgeIntervals(group, index, axis, value, segment));
      for (const entry of segmentEdges(group, index).values()) if (entry.count === 1) {
        const points = entry.points.map(point => parameters(new THREE.Vector3(...point), segment));
        assert.ok([0, 1].some(axis => [0, 1].some(value =>
          points.every(point => Math.abs(point[axis] - value) < parameterTolerance))), 'internal hole or unshared edge');
      }
    });
    if (detail) {
      assert.ok(largestInset > .0175 && largestInset <= .018 + tolerance);
      assert.ok(changedNormals > 1000, 'many armor faces change their actual normal by over 11 degrees');
    } else { close(largestInset, 0); assert.equal(changedNormals, 0); }
    assert.deepEqual(group.userData.bounds, { min: actualBounds.min.toArray(), max: actualBounds.max.toArray() });
    group.dispose();
  }
});

test('layer contacts and adjacent segment contacts refer to actual shared geometry; supplied gaps stay open', () => {
  const segments = [
    { start: [0, .2, -.6], end: [1, .3, -.9] },
    { start: [2, .1, -.5], end: [1, .3, -.9] },
    { start: [2.07, .1, -.5], end: [3, -.1, -.4] },
    { start: [10, .1, -.3], end: [11, .1, -.3] },
  ];
  for (const detail of [false, true]) {
    const group = coastalRevetment(THREE, segments, { detail });
    const verifyReference = edge => {
      const mesh = group.getObjectByName(edge.meshName);
      assert.deepEqual(edge.vertexIndices.map(index => position(mesh, index).toArray()), edge.points);
    };
    for (const attachment of group.userData.attachments) {
      verifyReference(attachment.topEdge); verifyReference(attachment.toeEdge);
      for (const name of ['beddingArmorEdge', 'startEdge', 'endEdge']) {
        verifyReference(attachment[name].bedding); verifyReference(attachment[name].armor);
      }
      assert.deepEqual(attachment.beddingArmorEdge.bedding.points, attachment.beddingArmorEdge.armor.points);
      const own = segmentEdges(group, attachment.segmentIndex);
      for (const name of ['startEdge', 'endEdge']) for (const contact of attachment[name].contacts) {
        const other = segmentEdges(group, contact.segmentIndex);
        const sameEdges = [...own].filter(([key, value]) => value.count === 1 && other.get(key)?.count === 1);
        assert.equal(sameEdges.length, detail ? 4 : 2, 'full side contact, not just an AABB intersection');
        const reciprocal = group.userData.attachments[contact.segmentIndex][contact.edge];
        assert.deepEqual(attachment[name].bedding.points, reciprocal.bedding.points);
        assert.deepEqual(attachment[name].armor.points, reciprocal.armor.points);
      }
    }
    assert.deepEqual(group.userData.attachments[0].endEdge.contacts, [{ segmentIndex: 1, edge: 'endEdge' }]);
    assert.deepEqual(group.userData.attachments[1].startEdge.contacts, []);
    assert.deepEqual(group.userData.attachments[2].startEdge.contacts, []);
    assert.deepEqual(group.userData.attachments[3].startEdge.contacts, []);
    for (let index = 0; index < segments.length; index++)
      for (const axis of [0, 1]) for (const value of [0, 1])
        assertContinuous(edgeIntervals(group, index, axis, value, segments[index]));
    group.dispose();
  }
});

test('coarse and detailed variants preserve all boundaries, named anchors, and geometry-derived extents', () => {
  const segments = [...district.slice(0, 3), { start: [30, -.3, 2], end: [30, .4, 1.2] }];
  const coarse = coastalRevetment(THREE, segments, { detail: false }), detailed = coastalRevetment(THREE, segments);
  const anchors = group => group.userData.attachments.map(attachment => JSON.parse(JSON.stringify(attachment,
    (key, value) => key === 'vertexIndices' ? undefined : value)));
  assert.deepEqual(anchors(coarse), anchors(detailed));
  assert.deepEqual(coarse.userData.bounds, detailed.userData.bounds);
  segments.forEach((segment, index) => {
    for (const group of [coarse, detailed]) for (const axis of [0, 1]) for (const value of [0, 1])
      assertContinuous(edgeIntervals(group, index, axis, value, segment));
  });
  const armor = detailed.getObjectByName('coastal-armor').geometry.attributes.color.array;
  assert.ok(new Set(armor).size > 20, 'detail contains angular course/facet variation');
  coarse.dispose(); detailed.dispose();
});

test('construction is deterministic without Math.random and clones input descriptors', () => {
  const input = structuredClone(district.slice(0, 5)), expected = structuredClone(input);
  const saved = Math.random;
  let first, second;
  try {
    // Three assigns UUIDs with Math.random; exempt that library bookkeeping.
    const stableThree = { ...THREE };
    for (const name of ['Group', 'BufferGeometry', 'MeshStandardMaterial', 'Mesh'])
      stableThree[name] = class extends THREE[name] {
        constructor(...args) {
          Math.random = saved;
          try { super(...args); } finally { Math.random = () => { throw new Error('random geometry'); }; }
        }
      };
    Math.random = () => { throw new Error('random geometry'); };
    first = coastalRevetment(stableThree, input); second = coastalRevetment(stableThree, input);
  } finally { Math.random = saved; }
  assert.deepEqual(first.userData, second.userData);
  first.children.forEach((mesh, index) => {
    for (const [name, attribute] of Object.entries(mesh.geometry.attributes))
      assert.deepEqual(attribute.array, second.children[index].geometry.attributes[name].array);
  });
  input[0].start[0] = 200; input[1].end[2] = 200;
  assert.deepEqual(first.userData.fixtures, expected);
  assert.notEqual(first.userData.fixtures, second.userData.fixtures);
  first.dispose(); second.dispose();
});

test('every allocation is returned, per-call owned, and disposed once without affecting other assemblies', () => {
  for (const detail of [false, true]) {
    const allocated = new Set(), tracked = { ...THREE };
    for (const name of ['BufferGeometry', 'MeshStandardMaterial'])
      tracked[name] = class extends THREE[name] { constructor(...args) { super(...args); allocated.add(this); } };
    const first = coastalRevetment(tracked, [unit], { detail }), second = coastalRevetment(THREE, [unit], { detail });
    assert.deepEqual(resources(first), allocated); assert.equal(allocated.size, 4);
    assert.ok([...resources(second)].every(resource => !allocated.has(resource)));
    const events = new Map([...allocated, ...resources(second)].map(resource => [resource, 0]));
    events.forEach((_, resource) => resource.addEventListener('dispose', () => events.set(resource, events.get(resource) + 1)));
    first.dispose(); first.dispose();
    for (const resource of allocated) assert.equal(events.get(resource), 1);
    for (const resource of resources(second)) assert.equal(events.get(resource), 0);
    second.dispose(); second.dispose();
    assert.ok([...events.values()].every(value => value === 1));
  }
});

test('invalid and Float32-collapsed inputs fail before any Three allocation', () => {
  const invalid = [undefined, null, {}, [], new Array(1), [null], [{}],
    [{ start: [0, 0, 0], end: [0, 0, 0] }],
    [{ start: [0, 0, 0], end: [0, -.186, .09] }],
    [unit, unit], [unit, { start: unit.end, end: unit.start }],
    [{ start: [1e9, 1e9, 1e9], end: [1e9 + 1, 1e9, 1e9] }],
    [{ start: [0, .1, 0], end: [1e-12, .1, 0] }],
    [unit, { start: [1 + 1e-10, .111, -.62], end: [2, .111, -.62] }],
  ];
  for (const key of ['start', 'end']) for (const value of [undefined, null, [], [0, 0], [0, 0, 0, 0],
    new Array(3), ['0', 0, 0], [NaN, 0, 0], [Infinity, 0, 0], [Number.MAX_VALUE, 0, 0]])
    invalid.push([{ ...unit, [key]: value }]);
  invalid.push([unit, { start: [3, .111, -.62], end: [3, .111, -.62] }]);
  let reads = 0;
  const noThree = new Proxy({}, { get() { reads++; throw new Error('Three accessed'); } });
  for (const input of invalid) assert.throws(() => coastalRevetment(noThree, input), /coastal revetment/i);
  for (const detail of [null, 0, 'true']) assert.throws(() => coastalRevetment(noThree, [unit], { detail }), /boolean/);
  assert.equal(reads, 0);
});
