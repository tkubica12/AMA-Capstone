import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';
import { conveyorGalleries } from '../src/conveyor-gallery.mjs';
import { portPlacement } from '../src/spatial-geometry.mjs';
import { vesselWorkingFrame, VESSEL_MODEL_SCALE, VESSEL_MODEL_LIFT, VESSEL_DRAFT, WATER_LEVEL } from '../src/vessel-contract.mjs';
import { ConvexHull } from '../../../tools/ui-framework-tools/node_modules/three/examples/jsm/math/ConvexHull.js';

const THREE = createRequire(new URL('../../../tools/ui-framework-tools/package.json', import.meta.url))('three');
const near = (a, b, epsilon = 2e-6) => assert.ok(Math.abs(a - b) <= epsilon, `${a} != ${b}`);
const fixed = [
  { from: [-1.02, .36, -.02], to: [.8, .36, -.02], width: .075 },
  { from: [.8, .36, -.02], to: [.8, 1.44, .37], width: .085 },
];
const sample = [...fixed, { from: [.8, 1.56, .34], to: [-.03, .87, 2.08], width: .085 }];
const resources = group => new Set(group.children.flatMap(mesh => [mesh.geometry, mesh.material]));
const triangles = group => group.children.reduce((sum, mesh) => sum + mesh.geometry.index.count / 3, 0);
class Float32EnvelopeHull extends ConvexHull {
  _computeExtremes() {
    const extremes = super._computeExtremes();
    // Float32 cap rings are only approximately coplanar after transformation.
    // Double-epsilon QuickHull can otherwise create invalid sliver faces.
    this.tolerance = Math.max(this.tolerance, 1e-7);
    return extremes;
  }
}
const frameFor = fixture => {
  const from = new THREE.Vector3(...fixture.from), forward = new THREE.Vector3(...fixture.to).sub(from).normalize();
  const side = new THREE.Vector3().crossVectors(forward, new THREE.Vector3(0, 1, 0)).normalize();
  const normal = new THREE.Vector3().crossVectors(side, forward).normalize();
  return new THREE.Matrix4().makeBasis(forward, normal, side).setPosition(from);
};

// Exact production helper, including the diagonal cylinders and their rotated
// six-sided cap vertices. A circular-radius box would overstate this envelope.
function oldEnvelope(fixture) {
  const vertices = [], up = new THREE.Vector3(0, 1, 0);
  const beam = (from, to, radius) => {
    const start = new THREE.Vector3(...from), end = new THREE.Vector3(...to), direction = end.clone().sub(start);
    const geometry = new THREE.CylinderGeometry(radius, radius, direction.length(), 6);
    const matrix = new THREE.Matrix4().compose(start.add(end).multiplyScalar(.5),
      new THREE.Quaternion().setFromUnitVectors(up, direction.normalize()), new THREE.Vector3(1, 1, 1));
    for (let index = 0; index < geometry.attributes.position.count; index++)
      vertices.push(new THREE.Vector3().fromBufferAttribute(geometry.attributes.position, index).applyMatrix4(matrix));
    geometry.dispose();
  };
  const start = new THREE.Vector3(...fixture.from), end = new THREE.Vector3(...fixture.to);
  const side = new THREE.Vector3().crossVectors(end.clone().sub(start).normalize(), up).normalize().multiplyScalar(fixture.width);
  beam(fixture.from, fixture.to, .036);
  for (const sign of [-1, 1]) {
    const a = start.clone().addScaledVector(side, sign), b = end.clone().addScaledVector(side, sign);
    beam(a.toArray(), b.toArray(), .012);
    a.y += .1; b.y += .1; beam(a.toArray(), b.toArray(), .009);
    for (let step = 0; step < 10; step++) {
      const p = a.clone().lerp(b, step / 10), q = a.clone().lerp(b, (step + 1) / 10);
      q.y -= .1; beam(p.toArray(), q.toArray(), .005);
    }
  }
  const unique = new Map(vertices.map(vertex => [vertex.toArray().map(value => value.toFixed(8)).join(','), vertex]));
  const hull = new Float32EnvelopeHull().setFromPoints([...unique.values()]);
  assert.ok(vertices.every(vertex => hull.faces.every(face => face.distanceToPoint(vertex) <= 2e-6)),
    'baseline convex hull must contain its own complete source geometry');
  return { bounds: new THREE.Box3().setFromPoints(vertices), hull };
}

function inspect(group) {
  const totals = group.userData.fixtures.map(() => 0), actual = new THREE.Box3();
  const bounds = totals.map(() => new THREE.Box3()), localBounds = totals.map(() => new THREE.Box3());
  const inverses = group.userData.fixtures.map(fixture => frameFor(fixture).invert()), parts = new Map();
  group.updateMatrixWorld(true);
  for (const mesh of group.children) {
    assert.ok(mesh.isMesh && !mesh.isInstancedMesh); assert.ok(mesh.userData.parts.length > 0);
    assert.equal(mesh.geometry.groups.length, 0);
    assert.ok(mesh.geometry.boundingSphere.radius > 0 && Number.isFinite(mesh.geometry.boundingSphere.radius));
    const { position, normal } = mesh.geometry.attributes, index = mesh.geometry.index.array;
    assert.equal(position.count, mesh.userData.parts.length * 24);
    assert.equal(index.length, mesh.userData.parts.length * 36);
    assert.ok(position.array.every(Number.isFinite)); assert.ok(normal.array.every(Number.isFinite));
    assert.ok(index.every(value => Number.isInteger(value) && value >= 0 && value < position.count));
    for (let i = 0; i < normal.count; i++) near(new THREE.Vector3().fromBufferAttribute(normal, i).length(), 1);
    for (const [partIndex, record] of mesh.userData.parts.entries()) {
      const { fixtureIndex, id, vertexStart, vertexCount, indexStart, indexCount } = record;
      const matrix = new THREE.Matrix4().fromArray(record.matrix).premultiply(mesh.matrixWorld);
      assert.equal(record.meshName, mesh.name);
      assert.equal(vertexStart, partIndex * 24); assert.equal(indexStart, partIndex * 36);
      assert.ok(record.matrix.every(Number.isFinite));
      assert.ok(!parts.has(id), `duplicate ${id}`);
      assert.ok(matrix.determinant() > 0);
      const vertices = Array.from({ length: vertexCount }, (_, i) =>
        new THREE.Vector3().fromBufferAttribute(position, vertexStart + i).applyMatrix4(mesh.matrixWorld));
      const partBounds = new THREE.Box3(), normalMatrix = new THREE.Matrix3().getNormalMatrix(mesh.matrixWorld);
      for (const vertex of vertices) {
        actual.expandByPoint(vertex); bounds[fixtureIndex].expandByPoint(vertex); partBounds.expandByPoint(vertex);
        localBounds[fixtureIndex].expandByPoint(vertex.clone().applyMatrix4(inverses[fixtureIndex]));
      }
      const faces = [];
      for (let i = indexStart; i < indexStart + indexCount; i += 3) {
        assert.ok([...index.slice(i, i + 3)].every(vertex => vertex >= vertexStart && vertex < vertexStart + vertexCount));
        const triangle = new THREE.Triangle(...Array.from(index.slice(i, i + 3), vertex => vertices[vertex - vertexStart]));
        assert.ok(triangle.getArea() > 1e-12, `${id} collapsed triangle`);
        const expected = new THREE.Vector3().fromBufferAttribute(normal, index[i]).applyNormalMatrix(normalMatrix);
        assert.ok(triangle.getNormal(new THREE.Vector3()).dot(expected) > .999, `${id} winding`);
        faces.push(triangle);
      }
      const inverse = matrix.clone().invert();
      parts.set(id, {
        ...record, vertices, faces, matrix, bounds: partBounds,
        contains: (point, tolerance = .0008) => {
          const local = new THREE.Vector3(...point).applyMatrix4(inverse);
          return local.toArray().every(value => Math.abs(value) <= .5 + tolerance);
        },
        onSurface: point => faces.some(triangle =>
          triangle.closestPointToPoint(new THREE.Vector3(...point), new THREE.Vector3())
            .distanceTo(new THREE.Vector3(...point)) < 2e-6),
      });
      totals[fixtureIndex] += indexCount / 3;
    }
  }
  for (const end of ['min', 'max']) {
    assert.ok(actual[end].distanceTo(new THREE.Vector3(...group.userData.bounds[end])) < 1e-10);
    bounds.forEach((box, fixtureIndex) => {
      assert.ok(box[end].distanceTo(new THREE.Vector3(...group.userData.fixtureBounds[fixtureIndex].world[end])) < 1e-10);
      assert.ok(localBounds[fixtureIndex][end].distanceTo(new THREE.Vector3(...group.userData.fixtureBounds[fixtureIndex].local[end])) < 1e-10);
    });
  }
  return { totals, actual, bounds, localBounds, parts };
}

async function consumers() {
  const scene = JSON.parse(await readFile(new URL('../../../.design-workbench/projects/carbon-harbor/scene/scene.json', import.meta.url)));
  const land = JSON.parse(await readFile(new URL('../data/land.json', import.meta.url)));
  return scene.ports.filter(port => ['port-ain-sokhna', 'port-sines', 'port-odesa'].includes(port.id))
    .flatMap(port => [false, true].map(vesselDetail => {
      const placement = portPlacement(port, land.polygons);
      const hatch = new THREE.Vector3(...vesselWorkingFrame(vesselDetail).receivingHatch)
        .multiply(new THREE.Vector3(...VESSEL_MODEL_SCALE));
      hatch.y += VESSEL_MODEL_LIFT;
      hatch.applyAxisAngle(new THREE.Vector3(0, 1, 0), placement.boatRotation);
      hatch.add(new THREE.Vector3(placement.berth[0],
        (WATER_LEVEL - VESSEL_DRAFT * placement.scale - .055) / placement.scale, placement.berth[1]));
      return { portId: port.id, vesselDetail, placement, fixtures: [
        ...structuredClone(fixed), { from: [.8, 1.56, .34], to: [hatch.x, .87, hatch.z], width: .085 },
      ] };
    }));
}

test('all current bulk placements and both receiving tiers fit each exact old helper envelope', async t => {
  const placements = await consumers();
  assert.equal(placements.length, 6);
  for (const consumer of placements) for (const detail of [true, false]) {
    const group = conveyorGalleries(THREE, consumer.fixtures, { detail });
    const actual = inspect(group);
    assert.equal(group.children.length, 3); assert.ok(triangles(group) <= 7000);
    for (const [fixtureIndex, fixture] of consumer.fixtures.entries()) {
      const baseline = oldEnvelope(fixture), measured = actual.bounds[fixtureIndex];
      for (let axis = 0; axis < 3; axis++) {
        assert.ok(measured.min.getComponent(axis) >= baseline.bounds.min.getComponent(axis) - 2e-6);
        assert.ok(measured.max.getComponent(axis) <= baseline.bounds.max.getComponent(axis) + 2e-6);
      }
      // Stronger than an AABB check: every real vertex is within the complete
      // old assembly's convex envelope, including steep and descending spans.
      for (const part of actual.parts.values()) if (part.fixtureIndex === fixtureIndex)
        for (const vertex of part.vertices)
          assert.ok(baseline.hull.faces.every(face => face.distanceToPoint(vertex) <= 2e-6),
            `${consumer.portId}/${fixtureIndex}/${part.id} outside original convex envelope at ${vertex.toArray()}: ${
              Math.max(...baseline.hull.faces.map(face => face.distanceToPoint(vertex)))}`);
      const socket = group.userData.attachments[fixtureIndex], belt = actual.parts.get(`${fixtureIndex}:belt-floor`);
      assert.deepEqual(socket.from, fixture.from); assert.deepEqual(socket.to, fixture.to);
      assert.deepEqual(socket.beltStart, fixture.from); assert.deepEqual(socket.beltEnd, fixture.to);
      assert.ok(belt.onSurface(fixture.from)); assert.ok(belt.onSurface(fixture.to));
      if (consumer.portId === 'port-sines' && !consumer.vesselDetail && detail)
        t.diagnostic(`fixture ${fixtureIndex}: ${actual.totals[fixtureIndex]} triangles; actual ${JSON.stringify(group.userData.fixtureBounds[fixtureIndex].world)}; old ${JSON.stringify({ min: baseline.bounds.min.toArray(), max: baseline.bounds.max.toArray() })}`);
    }
    assert.equal(group.userData.bulkTransfer, undefined, 'factory does not own transfer metadata');
    t.diagnostic(`${consumer.portId}, vesselDetail=${consumer.vesselDetail}, detail=${detail}: ${triangles(group)} triangles, ${group.children.length} material draws`);
    group.dispose();
  }
});

test('every actual solid has a verified contact path to the exact belt sockets, in both tiers', () => {
  for (const detail of [true, false]) {
    const group = conveyorGalleries(THREE, sample, { detail }), { parts } = inspect(group);
    const graph = new Map([...parts.keys()].map(id => [id, new Set()]));
    for (const contact of group.userData.contacts) {
      const a = parts.get(contact.a), b = parts.get(contact.b);
      assert.ok(a && b); assert.equal(a.fixtureIndex, b.fixtureIndex);
      assert.ok(a.contains(contact.point), `${contact.a} misses ${contact.kind} ${contact.point}`);
      assert.ok(b.contains(contact.point), `${contact.b} misses ${contact.kind} ${contact.point}`);
      graph.get(a.id).add(b.id); graph.get(b.id).add(a.id);
      const expected = new THREE.Vector3(...contact.localPoint).applyMatrix4(frameFor(sample[contact.fixtureIndex]));
      assert.ok(expected.distanceTo(new THREE.Vector3(...contact.point)) < 1e-12);
      if (['belt-bearing', 'trough-fold'].includes(contact.kind)) {
        assert.ok(a.onSurface(contact.point)); assert.ok(b.onSurface(contact.point));
      }
    }
    for (let fixtureIndex = 0; fixtureIndex < sample.length; fixtureIndex++) {
      const seen = new Set(), pending = [`${fixtureIndex}:belt-floor`];
      while (pending.length) {
        const id = pending.pop(); if (seen.has(id)) continue;
        seen.add(id); pending.push(...graph.get(id));
      }
      const expected = [...parts.values()].filter(part => part.fixtureIndex === fixtureIndex).map(part => part.id);
      assert.deepEqual([...seen].sort(), expected.sort(), 'no unsupported or disconnected geometry');
    }
    group.dispose();
  }
});

test('independent cross-section probes find a wide trough, supporting bed, transverse ties and connected side frames', () => {
  for (const detail of [true, false]) {
    const group = conveyorGalleries(THREE, sample, { detail }), { parts } = inspect(group);
    for (const [fixtureIndex, fixture] of sample.entries()) {
      const frame = frameFor(fixture), length = new THREE.Vector3(...fixture.from).distanceTo(new THREE.Vector3(...fixture.to));
      const forward = new THREE.Vector3(...fixture.to).sub(new THREE.Vector3(...fixture.from)).normalize();
      const shift = forward.y * .011 / Math.hypot(forward.x, forward.z);
      const world = point => new THREE.Vector3(...point).applyMatrix4(frame).toArray();
      const get = name => parts.get(`${fixtureIndex}:${name}`);
      for (const t of [0, .2, .5, .8, 1].map(fraction => fraction * length)) {
        for (const s of [-.39, 0, .39].map(fraction => fraction * fixture.width)) {
          assert.ok(get('belt-floor').onSurface(world([t, 0, s])));
          assert.ok(get('bed-floor').onSurface(world([t, -.003, s])));
        }
        for (const sign of [-1, 1]) {
          const s = sign * .61 * fixture.width, top = .011;
          assert.ok(get(`belt-wing-${sign}`).onSurface(world([t + shift, top, s])));
          assert.ok(get(`bed-wing-${sign}`).onSurface(world([t + shift, top - .003, s])));
        }
      }
      const members = [...parts.values()].filter(part => part.fixtureIndex === fixtureIndex && part.role === 'transverse-support');
      assert.ok(members.length >= 3 && members.length <= 11);
      for (const member of members) {
        const center = new THREE.Vector3().setFromMatrixPosition(member.matrix).applyMatrix4(frame.clone().invert());
        for (const sign of [-1, 1]) {
          const point = world([center.x, -.0035, sign * .9 * fixture.width]);
          assert.ok(member.contains(point)); assert.ok(get(`lower-${sign}`).contains(point));
        }
        assert.ok(get('bed-floor').contains(world([center.x, -.0045, 0])));
      }
    }
    // The two existing transport legs meet at the original common belt socket.
    assert.ok(parts.get('0:belt-floor').onSurface(fixed[0].to));
    assert.ok(parts.get('1:belt-floor').onSurface(fixed[0].to));
    group.dispose();
  }
});

test('folded shoulders have broad actual surfaces, continuous chord bearing and an unobstructed central feed slot', () => {
  for (const detail of [true, false]) {
    const group = conveyorGalleries(THREE, sample, { detail }), { parts, actual } = inspect(group);
    const retainedBounds = new THREE.Box3();
    for (const part of parts.values()) if (part.role !== 'shoulder-cover')
      part.vertices.forEach(vertex => retainedBounds.expandByPoint(vertex));
    assert.deepEqual(actual, retainedBounds, 'cover must not enlarge even the pre-cover measured bounds');
    for (const [fixtureIndex, fixture] of sample.entries()) {
      const frame = frameFor(fixture), inverse = frame.clone().invert();
      const length = new THREE.Vector3(...fixture.to).distanceTo(new THREE.Vector3(...fixture.from));
      const forward = new THREE.Vector3(...fixture.to).sub(new THREE.Vector3(...fixture.from)).normalize();
      const height = .1 * Math.hypot(forward.x, forward.z), shift = .1 * forward.y;
      const world = point => new THREE.Vector3(...point).applyMatrix4(frame).toArray();
      const covers = [-1, 1].map(sign => parts.get(`${fixtureIndex}:cover-${sign}`));
      assert.equal([...parts.values()].filter(part => part.fixtureIndex === fixtureIndex &&
        part.role === 'shoulder-cover').length, 2);
      for (const [index, sign] of [-1, 1].entries()) {
        const cover = covers[index], chord = parts.get(`${fixtureIndex}:upper-${sign}`);
        assert.equal(cover.meshName, 'conveyor-steel');
        for (const vertex of cover.vertices.map(vertex => vertex.clone().applyMatrix4(inverse))) {
          assert.ok(sign * vertex.z >= .42 * fixture.width - 2e-6, 'central slot must remain open');
          assert.ok(sign * vertex.z <= .9 * fixture.width + 2e-6);
          assert.ok(vertex.x >= .012 + shift - 2e-6 && vertex.x <= length - .012 + shift + 2e-6);
          assert.ok(vertex.y >= height - .004 - 2e-6 && vertex.y <= height + .004 + 2e-6);
        }
        for (const fraction of [0, .25, .5, .75, 1]) {
          const x = .012 + (length - .024) * fraction + shift;
          const bearing = world([x, height - .002, sign * .9 * fixture.width]);
          assert.ok(cover.onSurface(bearing)); assert.ok(chord.contains(bearing));
          for (const [widthRatio, top] of [[.42, .004], [.66, .002], [.9, 0]])
            assert.ok(cover.onSurface(world([x, height + top, sign * widthRatio * fixture.width])));
          for (const z of [-.4, 0, .4].map(ratio => ratio * fixture.width))
            for (const y of [height - .005, height, height + .005])
              assert.ok(!cover.contains(world([x, y, z])), 'retain a wide view of the rubber belt');
        }
        const local = new THREE.Matrix4().multiplyMatrices(inverse, cover.matrix);
        const sectionWidth = new THREE.Vector3().setFromMatrixColumn(local, 2).length();
        near(sectionWidth, Math.hypot(.48 * fixture.width, .004));
        assert.ok(sectionWidth > .01 * 3.5, 'cover is a broad shoulder, not another narrow rail');
      }
      // Existing grouped-site drop radius is .018, not the old lateral feed's .045.
      if (fixtureIndex === 0) assert.ok(.42 * fixture.width - .018 >= .013);
    }
    assert.equal(triangles(group), detail ? 1860 : 1260);
    assert.equal(group.children.length, 3);
    assert.deepEqual(group.userData.limits, { drawObjects: 4, detailedTrianglesForThreeFixtures: 7000 });
    group.dispose();
  }
});

test('opaque material separation uses the same three owned batches, without textures or emissive accents', () => {
  for (const detail of [true, false]) {
    const group = conveyorGalleries(THREE, sample, { detail });
    const steel = group.getObjectByName('conveyor-steel').material;
    const rubber = group.getObjectByName('conveyor-rubber').material;
    const paint = group.getObjectByName('conveyor-paint').material;
    const luminance = material =>
      material.color.r * .2126 + material.color.g * .7152 + material.color.b * .0722;
    assert.ok(luminance(steel) > luminance(rubber) * 5);
    assert.ok(rubber.roughness > steel.roughness && steel.metalness > rubber.metalness);
    assert.ok(paint.color.r > paint.color.g && paint.color.g > paint.color.b);
    for (const material of [steel, rubber, paint]) {
      assert.equal(material.transparent, false); assert.equal(material.opacity, 1);
      assert.equal(material.emissive.getHex(), 0);
      assert.ok(Object.values(material).every(value => !value?.isTexture));
    }
    group.dispose();
  }
});

test('coarse retains belts, beds, chords, covers, exact sockets and envelope while reducing frame bays', () => {
  const detailed = conveyorGalleries(THREE, sample), coarse = conveyorGalleries(THREE, sample, { detail: false });
  const a = inspect(detailed), b = inspect(coarse);
  assert.ok(triangles(coarse) < triangles(detailed) * .7);
  for (const [id, part] of a.parts) if (/:(belt|bed|lower|upper|cover)-/.test(id))
    assert.deepEqual(part.matrix.elements, b.parts.get(id).matrix.elements, id);
  for (let index = 0; index < sample.length; index++) {
    for (const end of ['min', 'max']) for (let axis = 0; axis < 3; axis++)
      near(a.bounds[index][end].getComponent(axis), b.bounds[index][end].getComponent(axis), 1e-10);
    for (const name of ['from', 'to', 'beltStart', 'beltEnd', 'side', 'forward'])
      assert.deepEqual(detailed.userData.attachments[index][name], coarse.userData.attachments[index][name]);
  }
  detailed.dispose(); coarse.dispose();
});

test('existing silo feeds and pivot bear on actual conveyor solids without relocating sockets', async () => {
  const insideCylinder = (point, from, to, radius, segments) => {
    const a = new THREE.Vector3(...from), b = new THREE.Vector3(...to), delta = b.clone().sub(a);
    const geometry = new THREE.CylinderGeometry(radius, radius, delta.length(), segments);
    const matrix = new THREE.Matrix4().compose(a.add(b).multiplyScalar(.5),
      new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), delta.normalize()),
      new THREE.Vector3(1, 1, 1));
    const vertices = Array.from({ length: geometry.attributes.position.count }, (_, index) =>
      new THREE.Vector3().fromBufferAttribute(geometry.attributes.position, index).applyMatrix4(matrix));
    const hull = new ConvexHull().setFromPoints(vertices); geometry.dispose();
    return hull.faces.every(face => face.distanceToPoint(new THREE.Vector3(...point)) <= 2e-6);
  };
  for (const consumer of await consumers()) for (const detail of [true, false]) {
    const group = conveyorGalleries(THREE, consumer.fixtures, { detail }), { parts } = inspect(group);
    for (const x of [-.92, -.39, .14, .67]) {
      const contact = [x, .3555, -.02];
      assert.ok(parts.get('0:bed-floor').contains(contact));
      assert.ok(insideCylinder(contact, [x, .34, -.48], [x, .34, -.02], .045, 6));
    }
    const pivotBottom = [.8, 1.425, .34], pivotTop = [.8, 1.555, .34];
    assert.ok(parts.get('1:belt-floor').onSurface(fixed[1].to));
    assert.ok(insideCylinder(fixed[1].to, pivotBottom, pivotTop, .17, detail ? 32 : 12));
    const boomSeat = group.userData.attachments[2].supportStations[0];
    assert.ok(parts.get('2:cross-member-0').contains(boomSeat));
    assert.ok(parts.get('2:bed-floor').contains(boomSeat));
    assert.ok(insideCylinder(boomSeat, pivotBottom, pivotTop, .17, detail ? 32 : 12));
    group.dispose();
  }
});

test('reversed, rotated, short, wide and steep supported inputs stay inside the original convex envelope', () => {
  const fixtures = Array.from({ length: 24 }, (_, index) => {
    const angle = index * 1.731, horizontalRatio = [.3, .34, .7, 1][index % 4];
    const length = [.2, .8, 2, 5][Math.floor(index / 4) % 4];
    const from = [0, .36, 0], to = [
      length * Math.cos(angle) * horizontalRatio,
      .36 + length * Math.sqrt(1 - horizontalRatio ** 2) * (index % 2 ? 1 : -1),
      length * Math.sin(angle) * horizontalRatio,
    ];
    return { from, to, width: [.04, .075, .085, .2][Math.floor(index / 6)] };
  });
  for (const detail of [true, false]) {
    const group = conveyorGalleries(THREE, fixtures, { detail }), { parts } = inspect(group);
    fixtures.forEach((fixture, fixtureIndex) => {
      const baseline = oldEnvelope(fixture);
      for (const part of parts.values()) if (part.fixtureIndex === fixtureIndex)
        for (const vertex of part.vertices)
          assert.ok(baseline.hull.faces.every(face => face.distanceToPoint(vertex) <= 2e-6),
            `${part.id} escaped original envelope at ${vertex.toArray()}: ${
              Math.max(...baseline.hull.faces.map(face => face.distanceToPoint(vertex)))}`);
    });
    for (const contact of group.userData.contacts) {
      assert.ok(parts.get(contact.a).contains(contact.point), `${contact.a} loses ${contact.kind}`);
      assert.ok(parts.get(contact.b).contains(contact.point), `${contact.b} loses ${contact.kind}`);
      if (contact.kind === 'cover-bearing') assert.ok(parts.get(contact.a).onSurface(contact.point));
    }
    group.dispose();
  }
});

test('deterministic batches scale fixtures without extra draws and never alias input arrays', () => {
  const input = structuredClone(sample), before = structuredClone(input);
  const a = conveyorGalleries(THREE, input), b = conveyorGalleries(THREE, before);
  assert.deepEqual(a.userData, b.userData); assert.deepEqual(input, before);
  for (const [index, mesh] of a.children.entries()) {
    assert.deepEqual(mesh.geometry.attributes.position.array, b.children[index].geometry.attributes.position.array);
    assert.deepEqual(mesh.geometry.attributes.normal.array, b.children[index].geometry.attributes.normal.array);
    assert.deepEqual(mesh.geometry.index.array, b.children[index].geometry.index.array);
  }
  input[0].from[0] = 99; input[0].to[2] = 99; input[0].width = .2;
  assert.deepEqual(a.userData.fixtures, before);
  a.userData.fixtures[0].from[0] = 20; assert.deepEqual(b.userData.fixtures, before);
  const repeated = conveyorGalleries(THREE, Array.from({ length: 8 }, () => before).flat());
  assert.equal(repeated.children.length, 3); assert.equal(triangles(repeated), triangles(b) * 8);
  a.dispose(); b.dispose(); repeated.dispose();
});

test('all allocated resources are used, calls are independent, and disposal is complete and idempotent', () => {
  for (const detail of [true, false]) for (let cycle = 0; cycle < 3; cycle++) {
    const allocated = new Set(), tracked = { ...THREE };
    for (const name of ['BufferGeometry', 'BoxGeometry', 'CylinderGeometry', 'MeshStandardMaterial'])
      tracked[name] = class extends THREE[name] { constructor(...args) { super(...args); allocated.add(this); } };
    const a = conveyorGalleries(tracked, sample, { detail }), b = conveyorGalleries(THREE, sample, { detail });
    assert.deepEqual(allocated, resources(a)); assert.equal(allocated.size, 6);
    assert.ok([...allocated].every(resource => !resources(b).has(resource)));
    const events = [new Map(), new Map()];
    for (const [index, group] of [a, b].entries())
      for (const resource of resources(group))
        resource.addEventListener('dispose', () => events[index].set(resource, (events[index].get(resource) ?? 0) + 1));
    a.dispose(); a.dispose();
    assert.equal(events[0].size, 6); assert.ok([...events[0].values()].every(count => count === 1));
    assert.equal(events[1].size, 0); inspect(b); b.dispose(); b.dispose();
    assert.equal(events[1].size, 6); assert.ok([...events[1].values()].every(count => count === 1));
  }
});

test('concurrent detailed and coarse galleries own separate resources and leave caller children untouched', () => {
  const detailed = conveyorGalleries(THREE, sample), coarse = conveyorGalleries(THREE, sample, { detail: false });
  const detailedResources = resources(detailed), coarseResources = resources(coarse), disposed = new Map();
  assert.equal(new Set([...detailedResources, ...coarseResources]).size, 12);
  const foreign = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshStandardMaterial());
  for (const resource of [...detailedResources, ...coarseResources, foreign.geometry, foreign.material])
    resource.addEventListener('dispose', () => disposed.set(resource, (disposed.get(resource) ?? 0) + 1));
  detailed.add(foreign); detailed.dispose(); detailed.dispose();
  assert.ok([...detailedResources].every(resource => disposed.get(resource) === 1));
  assert.ok([...coarseResources, foreign.geometry, foreign.material].every(resource => !disposed.has(resource)));
  inspect(coarse); coarse.dispose(); coarse.dispose();
  assert.ok([...coarseResources].every(resource => disposed.get(resource) === 1));
  assert.ok(!disposed.has(foreign.geometry) && !disposed.has(foreign.material));
  foreign.geometry.dispose(); foreign.material.dispose();
});

test('malformed, sparse, unrepresentable and degenerate fixtures reject before resource allocation', () => {
  const fixture = fixed[0], allocation = class { constructor() { assert.fail('allocated before validation'); } };
  const guarded = { ...THREE, Group: allocation, InstancedMesh: allocation, BoxGeometry: allocation,
    BufferGeometry: allocation, CylinderGeometry: allocation, MeshStandardMaterial: allocation };
  const invalid = [null, {}, [], [null], Array(1), [{}],
    ...[null, [0, 0], [0, , 0], [0, NaN, 0], [Infinity, 0, 0], [1e30, 0, 0], ['0', 0, 0]]
      .flatMap(point => ['from', 'to'].map(key => [{ ...fixture, [key]: point }])),
    ...[0, -.1, .039, .201, NaN, Infinity, '0.075'].map(width => [{ ...fixture, width }]),
    [{ ...fixture, to: fixture.from }], [{ from: [0, 0, 0], to: [0, 1, 0], width: .075 }],
    [{ from: [0, 0, 0], to: [.01, 1, 0], width: .075 }],
    [fixture, { ...fixture, to: [NaN, 0, 0] }]];
  for (const fixtures of invalid) assert.throws(() => conveyorGalleries(guarded, fixtures), /[Cc]onveyor/);
  for (const detail of [null, 0, 'true', {}]) assert.throws(() => conveyorGalleries(guarded, [fixture], { detail }), /boolean/);
  assert.throws(() => conveyorGalleries(null, [fixture]), /THREE/);
});

test('accepted dimensional and inclined boundaries keep finite nondegenerate geometry and exact endpoints', () => {
  const fixtures = [
    { from: [99.8, 99.8, 99.8], to: [100, 99.8, 99.8], width: .04 },
    { from: [-100, -100, -100], to: [-70, -100 + Math.sqrt(100 ** 2 - 30 ** 2), -100], width: .2 },
  ];
  for (const detail of [true, false]) {
    const group = conveyorGalleries(THREE, fixtures, { detail }), { parts } = inspect(group);
    fixtures.forEach((fixture, index) => {
      const belt = parts.get(`${index}:belt-floor`);
      // At the documented ±100 coordinate boundary, Float32 translation costs
      // several microunits; production sockets above use the stricter 2e-6 probe.
      assert.ok(belt.contains(fixture.from, .004)); assert.ok(belt.contains(fixture.to, .004));
    });
    group.dispose();
  }
});
