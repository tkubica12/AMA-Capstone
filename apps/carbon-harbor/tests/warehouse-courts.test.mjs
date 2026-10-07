import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { warehouseCourts } from '../src/warehouse-courts.mjs';
import { landsideBuildings } from '../src/landside-buildings.mjs';
import { facadeFixtures } from '../src/facade-fixtures.mjs';
import { utilitySkids } from '../src/utility-skids.mjs';

const THREE = createRequire(new URL('../../../tools/ui-framework-tools/package.json', import.meta.url))('three');
const EPS = 3e-6;
const fixtures = [
  { position: [-7.1, .125, -6.35], width: 4.8, depth: 3.7, buildingWidth: 3.85, buildingDepth: 1.85, buildingHeight: .52 },
  { position: [12.3, .125, -8], width: 4.7, depth: 3.9, buildingWidth: 3.4, buildingDepth: 2.2, buildingHeight: .42 },
];
const close = (a, b, note = '') => assert.ok(Math.abs(a - b) <= EPS, `${note}: ${a} != ${b}`);
const closePoint = (a, b) => a.forEach((value, axis) => close(value, b[axis]));
const meshes = object => {
  const result = [];
  object.traverse(item => { if (item.isMesh) result.push(item); });
  return result;
};
const resources = object => new Set(meshes(object).flatMap(mesh =>
  [mesh.geometry, ...(Array.isArray(mesh.material) ? mesh.material : [mesh.material]), ...(mesh.isInstancedMesh ? [mesh] : [])]));
const disposeTraversal = object => resources(object).forEach(resource => resource.dispose());
const worldPoint = (court, point) => new THREE.Vector3(...point).applyMatrix4(court.matrixWorld).toArray();
const geometryTriangles = (mesh, part, instance) => {
  const geometry = mesh.geometry, positions = geometry.attributes.position, index = geometry.index;
  const matrix = mesh.matrixWorld.clone();
  if (instance !== undefined) {
    const local = new THREE.Matrix4(); mesh.getMatrixAt(instance, local); matrix.multiply(local);
  }
  const start = part?.vertexStart ?? 0, count = part?.vertexCount ?? index?.count ?? positions.count;
  const triangles = [];
  for (let offset = start; offset < start + count; offset += 3) {
    const points = [0, 1, 2].map(i => new THREE.Vector3().fromBufferAttribute(positions,
      index ? index.getX(offset + i) : offset + i).applyMatrix4(matrix));
    triangles.push(new THREE.Triangle(...points));
  }
  return triangles;
};
const solid = triangles => ({
  triangles, bounds: new THREE.Box3().setFromPoints(triangles.flatMap(t => [t.a, t.b, t.c])),
});
const allSolids = group => meshes(group).flatMap(mesh => mesh.isInstancedMesh
  ? Array.from({ length: mesh.count }, (_, instance) => ({ mesh, instance, ...solid(geometryTriangles(mesh, null, instance)) }))
  : (mesh.userData.parts ?? [undefined]).map(part => ({ mesh, part, ...solid(geometryTriangles(mesh, part)) })));
const combinedBounds = group => {
  const bounds = new THREE.Box3();
  allSolids(group).forEach(item => bounds.union(item.bounds));
  return bounds;
};
const onSurface = (item, point) => {
  const p = new THREE.Vector3(...point);
  return item.triangles.some(t => t.closestPointToPoint(p, new THREE.Vector3()).distanceTo(p) <= EPS);
};
const inside = (item, point) => {
  const p = new THREE.Vector3(...point);
  return item.triangles.every(t => t.getNormal(new THREE.Vector3()).dot(p.clone().sub(t.a)) <= EPS);
};
const budgetOf = court => {
  const facade = court.children.find(child => child.userData.assetFamily === 'facade-fixtures-v1');
  const result = { drawObjects: 0, triangles: 0, trianglesExcludingFacades: 0 };
  for (const mesh of meshes(court)) {
    const triangles = (mesh.geometry.index?.count ?? mesh.geometry.attributes.position.count) / 3 *
      (mesh.isInstancedMesh ? mesh.count : 1);
    result.drawObjects++; result.triangles += triangles;
    if (!facade.children.includes(mesh)) result.trianglesExcludingFacades += triangles;
  }
  return result;
};
function courtParts(court) {
  const parts = new Map();
  for (const mesh of court.children.filter(child => child.isMesh)) {
    for (const part of mesh.userData.parts) parts.set(part.id, { ...part, ...solid(geometryTriangles(mesh, part)) });
  }
  const building = court.children.find(child => child.userData.assetFamily === 'landside-buildings-v1');
  for (const mesh of meshes(building)) {
    for (const part of mesh.userData.parts) parts.set(part.id, { ...part, ...solid(geometryTriangles(mesh, part)) });
  }
  parts.set('building-east-wall', parts.get('building-0-shell'));
  parts.set('building-front-wall', parts.get('building-0-shell'));
  const skid = court.children.find(child => child.userData.assetFamily === 'utility-skids-v1');
  for (const part of skid.userData.parts) {
    const mesh = skid.getObjectByName(part.meshName);
    parts.set(`service-skid-${part.role}`, solid(geometryTriangles(mesh, null, part.instanceIndex)));
  }
  const facade = court.children.find(child => child.userData.assetFamily === 'facade-fixtures-v1');
  for (const mesh of meshes(facade)) mesh.userData.parts.forEach((part, instance) => {
    if (part.role === 'threshold' || part.role === 'sill')
      parts.set(`facade-threshold-${part.fixtureIndex}`, solid(geometryTriangles(mesh, null, instance)));
  });
  return { parts, building, skid, facade };
}
function fingerprint(group) {
  return meshes(group).map(mesh => ({
    name: mesh.name, position: [...mesh.geometry.attributes.position.array],
    normal: [...mesh.geometry.attributes.normal.array],
    index: mesh.geometry.index ? [...mesh.geometry.index.array] : null,
    instances: mesh.isInstancedMesh ? [...mesh.instanceMatrix.array] : null,
    positionTransform: mesh.position.toArray(), rotation: mesh.quaternion.toArray(), scale: mesh.scale.toArray(),
    material: { name: mesh.material.name, color: mesh.material.color.getHex(),
      roughness: mesh.material.roughness, metalness: mesh.material.metalness },
    parts: structuredClone(mesh.userData.parts),
  }));
}

test('both frozen courts contain real finite geometry inside the unchanged footprint and pitched-roof maximum', () => {
  for (const detail of [false, true]) {
    const group = warehouseCourts(THREE, fixtures, { detail });
    assert.equal(group.name, 'warehouse-courts');
    assert.equal(group.userData.illustrative, true);
    assert.equal(group.children.length, 2);
    const overall = new THREE.Box3();
    for (const [i, court] of group.children.entries()) {
      const fixture = fixtures[i], [x, y, z] = fixture.position;
      const actual = combinedBounds(court); overall.union(actual);
      assert.ok(actual.min.x >= x - fixture.width / 2 - EPS);
      assert.ok(actual.max.x <= x + fixture.width / 2 + EPS);
      assert.ok(actual.min.z >= z - fixture.depth / 2 - EPS);
      assert.ok(actual.max.z <= z + fixture.depth / 2 + EPS);
      close(actual.min.y, y); close(actual.max.y, y + fixture.buildingHeight + .2);
      closePoint(actual.min.toArray(), group.userData.fixtureBounds[i].min);
      closePoint(actual.max.toArray(), group.userData.fixtureBounds[i].max);
      for (const mesh of meshes(court)) {
        assert.ok(mesh.geometry.attributes.position.count > 0);
        assert.ok(mesh.geometry.boundingBox && mesh.geometry.boundingSphere);
        for (const attribute of Object.values(mesh.geometry.attributes)) assert.ok(attribute.array.every(Number.isFinite));
        const normals = mesh.geometry.attributes.normal;
        for (let vertex = 0; vertex < normals.count; vertex++)
          close(new THREE.Vector3().fromBufferAttribute(normals, vertex).length(), 1, 'unit normal');
        if (mesh.isInstancedMesh) {
          assert.ok(mesh.instanceMatrix.array.every(Number.isFinite)); assert.ok(mesh.count > 0);
        }
      }
      for (const item of allSolids(court)) {
        const edges = new Map(), center = item.bounds.getCenter(new THREE.Vector3());
        for (const triangle of item.triangles) {
          assert.ok(triangle.getArea() > 1e-13, `${item.mesh.name} has a degenerate transformed triangle`);
          assert.ok(triangle.getNormal(new THREE.Vector3()).dot(triangle.a.clone().sub(center)) > 0,
            `${item.mesh.name} has an inward face`);
          const vertices = [triangle.a, triangle.b, triangle.c].map(point =>
            point.toArray().map(value => value.toPrecision(12)).join(','));
          for (let edge = 0; edge < 3; edge++) {
            const key = [vertices[edge], vertices[(edge + 1) % 3]].sort().join('|');
            edges.set(key, (edges.get(key) ?? 0) + 1);
          }
        }
        assert.ok([...edges.values()].every(count => count === 2), `${item.mesh.name} is not a closed manifold solid`);
      }
      assert.ok(!meshes(court).some(mesh => /foundation|district-access-road/.test(mesh.name)));
    }
    closePoint(overall.min.toArray(), group.userData.bounds.min);
    closePoint(overall.max.toArray(), group.userData.bounds.max);
    group.dispose();
  }
});

test('all existing facade planes, dimensions, roof and building centres remain exact and are reused, not copied', () => {
  for (const detail of [false, true]) {
    const group = warehouseCourts(THREE, fixtures, { detail });
    for (const [index, court] of group.children.entries()) {
      const fixture = fixtures[index], [x, y, z] = fixture.position;
      const { building, facade, skid, parts } = courtParts(court), shell = parts.get('building-0-shell');
      const d = fixture.buildingDepth, w = fixture.buildingWidth, h = fixture.buildingHeight;
      closePoint(worldPoint(court, building.userData.fixtures[0].position), [x, y, z - .35]);
      close(shell.bounds.min.x, x - w / 2); close(shell.bounds.max.x, x + w / 2);
      close(shell.bounds.min.z, z - .35 - d / 2); close(shell.bounds.max.z, z - .35 + d / 2);
      const expectedFacades = Array.from({ length: 5 }, (_, bay) => {
        const bx = w * (-.39 + bay * .195), fz = -.35 + d / 2 + .0005;
        return [{ kind: 'loading-door', position: [bx, 0, fz], width: .39, height: .28 },
          { kind: 'window', position: [bx, h - .1375, fz], width: .34, height: .065 }];
      }).flat();
      assert.equal(facade.userData.fixtures.length, 10, 'frozen reused facade fixture count');
      assert.equal(court.children.filter(child => child.userData.assetFamily === 'facade-fixtures-v1').length, 1);
      assert.deepEqual(facade.userData.fixtures, expectedFacades);
      for (const [i, placement] of expectedFacades.entries()) {
        const actual = new THREE.Box3();
        for (const mesh of meshes(facade)) mesh.userData.parts.forEach((part, instance) => {
          if (part.fixtureIndex === i) actual.union(solid(geometryTriangles(mesh, null, instance)).bounds);
        });
        const bottom = worldPoint(court, placement.position);
        close(actual.min.x, bottom[0] - placement.width / 2);
        close(actual.max.x, bottom[0] + placement.width / 2);
        close(actual.min.y, bottom[1]); close(actual.max.y, bottom[1] + placement.height);
        close(actual.min.z, z - .35 + d / 2 + .0005);
        close(actual.max.z, bottom[2] + Math.min(placement.width, placement.height) * .1);
      }
      const referenceBuilding = landsideBuildings(THREE, [{ position: [0, 0, -.35], width: w, height: h, depth: d }], { detail });
      const referenceFacade = facadeFixtures(THREE, expectedFacades, { detail });
      const referenceSkid = utilitySkids(THREE, [{ position: [fixture.width / 2 - .23, 0, .9], width: .32, height: .27, depth: .28 }], { detail });
      assert.deepEqual(fingerprint(building), fingerprint(referenceBuilding));
      assert.deepEqual(fingerprint(facade), fingerprint(referenceFacade));
      assert.deepEqual(facade.userData.attachments, referenceFacade.userData.attachments);
      assert.deepEqual(fingerprint(skid), fingerprint(referenceSkid));
      disposeTraversal(referenceBuilding); disposeTraversal(referenceFacade); referenceSkid.dispose();
    }
    group.dispose();
  }
});

test('every added solid has real contacts and a grounded support path, including the exact facade mounting gap', () => {
  for (const detail of [false, true]) {
    const group = warehouseCourts(THREE, fixtures, { detail });
    for (const court of group.children) {
      const { parts } = courtParts(court);
      const contacts = court.userData.contacts;
      const graph = new Map(court.userData.parts.map(part => [part.id, new Set()]));
      for (const contact of contacts) {
        const point = worldPoint(court, contact.point);
        assert.ok(inside(parts.get(contact.a), point), `${contact.a}: missing own contact`);
        if (contact.b === 'foundation') {
          close(point[1], court.position.y);
          assert.ok(onSurface(parts.get(contact.a), point));
        } else {
          assert.ok(parts.has(contact.b), `${contact.b}: unknown contact target`);
          assert.ok(inside(parts.get(contact.b), point), `${contact.b}: misses ${contact.a}`);
          if (['wall-bearing', 'facade-bearing', 'service-feed'].includes(contact.kind)) {
            assert.ok(onSurface(parts.get(contact.a), point));
            assert.ok(onSurface(parts.get(contact.b), point));
          }
        }
        graph.get(contact.a).add(contact.b);
      }
      const supported = new Set(['foundation', 'building-east-wall', 'building-front-wall', 'service-skid-plinth']);
      for (let pass = 0; pass < graph.size; pass++)
        for (const [id, neighbours] of graph) if ([...neighbours].some(next => supported.has(next))) supported.add(id);
      for (const id of graph.keys()) assert.ok(supported.has(id), `${id}: disconnected/floating part`);
      assert.equal(court.userData.parts.filter(part => part.role === 'facade-wall-seat').length, 10);
      for (let index = 0; index < 10; index++) {
        const seat = parts.get(`facade-seat-${index}`);
        close(seat.bounds.max.z - seat.bounds.min.z, .0005);
        assert.ok(contacts.some(contact => contact.a === `facade-seat-${index}` && contact.b === `facade-threshold-${index}`));
      }
    }
    group.dispose();
  }
});

test('reused building ground, eave, roof, ridge and wall contacts survive composition and parent transforms', () => {
  const group = warehouseCourts(THREE, fixtures), parent = new THREE.Group();
  parent.position.set(3, 2, -4); parent.rotation.y = .63; parent.add(group); parent.updateMatrixWorld(true);
  for (const court of group.children) {
    const { parts, building, skid } = courtParts(court);
    const shell = parts.get('building-0-shell');
    assert.ok(onSurface(shell, worldPoint(court, building.userData.attachments[0].ground)));
    for (const contact of building.userData.contacts) for (const point of contact.points) {
      const transformed = worldPoint(court, point);
      assert.ok(onSurface(parts.get(contact.a), transformed), `${contact.a} lost its roof/wall contact`);
      assert.ok(onSurface(parts.get(contact.b), transformed), `${contact.b} lost its roof/wall contact`);
    }
    for (const part of skid.userData.parts) for (const contact of part.contacts) {
      const transformed = worldPoint(court, contact.worldPoint);
      assert.ok(inside(parts.get(`service-skid-${part.role}`), transformed));
      if (contact.supportRole !== 'ground') assert.ok(inside(parts.get(`service-skid-${contact.supportRole}`), transformed));
    }
    const localRidge = court.userData.attachments.ridge;
    for (const id of ['building-0-roof-west', 'building-0-roof-east'])
      assert.ok(onSurface(parts.get(id), worldPoint(court, localRidge)));
  }
  group.dispose();
});

test('five working bays and shared approach are clear; grate recess and external road junction are real geometry', () => {
  for (const detail of [false, true]) {
    const group = warehouseCourts(THREE, fixtures, { detail });
    for (const [index, court] of group.children.entries()) {
      const fixture = fixtures[index], { parts } = courtParts(court);
      const top = fixture.position[1], front = fixture.position[2] - .35 + fixture.buildingDepth / 2;
      const ray = new THREE.Raycaster(), courtMeshes = meshes(court);
      assert.equal(court.userData.loadingBays.length, 5);
      for (const bay of court.userData.loadingBays) {
        const clear = new THREE.Box3(new THREE.Vector3(...worldPoint(court, bay.clear.min)),
          new THREE.Vector3(...worldPoint(court, bay.clear.max)));
        for (const item of allSolids(court))
          assert.ok(!item.bounds.intersectsBox(clear), `${item.mesh.name} obstructs a working bay`);
        for (const offset of [-.16, 0, .16]) for (const dz of [.16, .35, .61]) {
          ray.set(new THREE.Vector3(fixture.position[0] + bay.centerX + offset, top + .28, front + dz), new THREE.Vector3(0, -1, 0));
          const hit = ray.intersectObjects(courtMeshes, false)[0];
          assert.ok(hit, 'working apron must be continuous actual paving');
          assert.ok(hit.point.y >= top + .005 - EPS && hit.point.y <= top + .007 + EPS);
        }
      }
      const approach = new THREE.Box3(new THREE.Vector3(...worldPoint(court, court.userData.clearApproach.min)),
        new THREE.Vector3(...worldPoint(court, court.userData.clearApproach.max)));
      for (const item of allSolids(court)) assert.ok(!item.bounds.intersectsBox(approach), 'no obstacle in .44-wide entry');
      const entry = worldPoint(court, court.userData.attachments.roadEntry);
      close(entry[2], fixture.position[2] + fixture.depth / 2 - .18);
      close(entry[1], top + .005); close(entry[1], .13, 'frozen exterior road top');
      assert.ok(onSurface(parts.get('entry-lip'), entry));
      const invert = parts.get('drain-invert').bounds;
      const grateParts = court.userData.parts.filter(part => part.role === 'transverse-grate');
      const first = parts.get(grateParts[0].id).bounds, second = parts.get(grateParts[1].id).bounds;
      const between = (first.max.x + second.min.x) / 2, z = (invert.min.z + invert.max.z) / 2;
      ray.set(new THREE.Vector3(between, top + .1, z), new THREE.Vector3(0, -1, 0));
      close(ray.intersectObjects(courtMeshes, false)[0].point.y, top + .002, 'open grate reveals actual channel floor');
      ray.set(new THREE.Vector3((first.min.x + first.max.x) / 2, top + .1, z), new THREE.Vector3(0, -1, 0));
      close(ray.intersectObjects(courtMeshes, false)[0].point.y, top + .005, 'grate top is flush with paving');
      close(parts.get('service-raceway-longitudinal').bounds.max.z, parts.get('service-skid-plinth').bounds.min.z);
    }
    group.dispose();
  }
});

test('bay-scale surrounds frame rather than cover retained doors/windows and remain within the roof overhang', () => {
  for (const detail of [false, true]) {
    const group = warehouseCourts(THREE, fixtures, { detail });
    for (const [index, court] of group.children.entries()) {
      const fixture = fixtures[index], { parts, facade } = courtParts(court);
      const [cx, cy, cz] = fixture.position, front = cz - .35 + fixture.buildingDepth / 2;
      const roofs = parts.get('building-0-roof-west').bounds.clone().union(parts.get('building-0-roof-east').bounds);
      const ray = new THREE.Raycaster(), courtMeshes = meshes(court);
      const addedRoles = new Set(['loading-recess-jamb', 'loading-recess-header', 'seated-loading-threshold']);
      const originalBounds = new THREE.Box3();
      allSolids(court).filter(item => !addedRoles.has(item.part?.role)).forEach(item => originalBounds.union(item.bounds));
      const actualBounds = combinedBounds(court);
      closePoint(actualBounds.min.toArray(), originalBounds.min.toArray());
      closePoint(actualBounds.max.toArray(), originalBounds.max.toArray());
      assert.equal(court.userData.parts.filter(part => part.role === 'loading-recess-jamb').length, 10);
      assert.equal(court.userData.parts.filter(part => part.role === 'loading-recess-header').length, 5);
      for (const bay of court.userData.loadingBays) {
        const header = parts.get(`bay-${bay.bay}-hood`).bounds;
        const threshold = parts.get(`bay-${bay.bay}-threshold`).bounds;
        close(header.min.x, cx + bay.centerX - .233);
        close(header.max.x, cx + bay.centerX + .233);
        close(header.max.z, front + .044);
        assert.ok(header.min.y > cy + fixture.buildingHeight - .0725, 'header clears the entire clerestory');
        assert.ok(header.max.y < cy + fixture.buildingHeight, 'no raised roof silhouette');
        for (const id of [`bay-${bay.bay}-hood`, `bay-${bay.bay}-reveal-left`, `bay-${bay.bay}-reveal-right`]) {
          const bounds = parts.get(id).bounds;
          assert.ok(bounds.min.x >= roofs.min.x && bounds.max.x <= roofs.max.x);
          assert.ok(bounds.min.z >= roofs.min.z && bounds.max.z <= roofs.max.z);
        }
        const left = parts.get(`bay-${bay.bay}-reveal-left`).bounds;
        const right = parts.get(`bay-${bay.bay}-reveal-right`).bounds;
        assert.ok(left.max.x < cx + bay.centerX - .195);
        assert.ok(right.min.x > cx + bay.centerX + .195);
        close(left.min.y, cy); close(right.min.y, cy);
        close(threshold.min.y, cy); close(threshold.max.y, cy + .008);
        for (const [height, offsets] of [[.14, [-.18, 0, .18]], [fixture.buildingHeight - .105, [-.16, 0, .16]]])
          for (const offset of offsets) {
            ray.set(new THREE.Vector3(cx + bay.centerX + offset, cy + height, front + .2), new THREE.Vector3(0, 0, -1));
            assert.equal(ray.intersectObjects(courtMeshes, false)[0]?.object.parent, facade,
              'the actual door/window must remain the first visible surface inside its opening');
          }
        for (const dz of [.03, .055, .079]) {
          ray.set(new THREE.Vector3(cx + bay.centerX, cy + .05, front + dz), new THREE.Vector3(0, -1, 0));
          const hit = ray.intersectObjects(courtMeshes, false)[0];
          const expected = .008 + (.005 - .008) * (dz - .0285) / (.08 - .0285);
          close(hit.point.y, cy + expected, 'actual seated threshold slope');
        }
      }
    }
    group.dispose();
  }
});

test('loading contact probes follow a rotated, scaled consumer parent', () => {
  const group = warehouseCourts(THREE, fixtures), parent = new THREE.Group();
  parent.position.set(8, 2, -5); parent.rotation.set(.07, -.53, .03); parent.scale.set(1.2, .8, .9);
  parent.add(group); parent.updateMatrixWorld(true);
  for (const court of group.children) {
    const { parts } = courtParts(court);
    for (const contact of court.userData.contacts) {
      const point = worldPoint(court, contact.point);
      assert.ok(inside(parts.get(contact.a), point), contact.a);
      if (contact.b !== 'foundation') assert.ok(inside(parts.get(contact.b), point), contact.b);
      if (['wall-bearing', 'facade-bearing', 'service-feed'].includes(contact.kind)) {
        assert.ok(onSurface(parts.get(contact.a), point), `${contact.a} transformed contact surface`);
        assert.ok(onSurface(parts.get(contact.b), point), `${contact.b} transformed contact surface`);
      }
    }
  }
  group.dispose();
});

test('geometry-derived budgets include instance multiplicity and all draws, excluding only reused facade triangles', () => {
  for (const detail of [false, true]) {
    const group = warehouseCourts(THREE, fixtures, { detail });
    const measured = group.children.map(budgetOf);
    assert.deepEqual(measured, group.children.map(court => court.userData.actualBudget));
    for (const budget of measured) {
      assert.equal(budget.drawObjects, 16); assert.ok(budget.drawObjects <= 20);
      assert.ok(budget.trianglesExcludingFacades <= 5000);
      assert.equal(budget.triangles - budget.trianglesExcludingFacades, detail ? 2280 : 1140,
        'unchanged geometry count for the ten frozen facade fixtures');
    }
    assert.deepEqual(measured.map(budget => budget.trianglesExcludingFacades), detail ? [1780, 1744] : [1096, 1084]);
    assert.deepEqual(group.userData.actualBudget, Object.fromEntries(Object.keys(measured[0])
      .map(key => [key, measured.reduce((sum, value) => sum + value[key], 0)])));
    group.dispose();
  }
});

test('construction is deterministic, cloned, independently owned, and all allocations are attached and disposed once', () => {
  for (const detail of [false, true]) {
    const allocated = new Set(), events = new Map(), tracked = { ...THREE };
    for (const name of ['BufferGeometry', 'BoxGeometry', 'MeshStandardMaterial', 'InstancedMesh'])
      tracked[name] = class extends THREE[name] {
        constructor(...args) {
          super(...args); allocated.add(this);
          this.addEventListener('dispose', () => events.set(this, (events.get(this) ?? 0) + 1));
        }
      };
    const input = structuredClone(fixtures), original = structuredClone(input);
    const first = warehouseCourts(tracked, input, { detail }), second = warehouseCourts(THREE, input, { detail });
    assert.deepEqual(input, original); assert.deepEqual(first.userData, second.userData);
    assert.deepEqual(fingerprint(first), fingerprint(second));
    const owned = resources(first), others = resources(second);
    assert.deepEqual(allocated, owned, 'no unused or orphaned GPU allocation');
    assert.equal(events.size, 0); assert.ok([...owned].every(resource => !others.has(resource)));
    assert.equal(owned.size, 68);
    input[0].position[0] = 999; input[0].buildingWidth = 999;
    first.userData.fixtures[0].position[0] = 888;
    first.children[0].userData.fixture.position[0] = 777;
    assert.deepEqual(second.userData.fixtures, fixtures);
    assert.notEqual(first.children[0].userData.fixture.position[0], first.userData.fixtures[0].position[0]);
    let foreignDisposals = 0;
    others.forEach(resource => resource.addEventListener('dispose', () => foreignDisposals++));
    const before = fingerprint(second);
    first.remove(first.children[0]);
    first.children[0].remove(first.children[0].children[0]);
    first.add(second);
    first.dispose(); first.dispose();
    assert.equal(first.userData.disposed, true);
    assert.equal(events.size, allocated.size);
    assert.ok([...events.values()].every(value => value === 1));
    assert.equal(foreignDisposals, 0); assert.deepEqual(fingerprint(second), before);
    second.dispose(); assert.equal(foreignDisposals, others.size);
  }
});

test('coarse/detail preserve contacts, facade planes, court envelope and road sockets without new equipment', () => {
  const coarse = warehouseCourts(THREE, fixtures, { detail: false }), detailed = warehouseCourts(THREE, fixtures);
  assert.deepEqual(coarse.userData.bounds, detailed.userData.bounds);
  assert.deepEqual(coarse.userData.fixtureBounds, detailed.userData.fixtureBounds);
  for (let i = 0; i < fixtures.length; i++) {
    assert.deepEqual(coarse.children[i].userData.attachments, detailed.children[i].userData.attachments);
    assert.deepEqual(coarse.children[i].userData.loadingBays, detailed.children[i].userData.loadingBays);
    assert.deepEqual(coarse.children[i].userData.clearApproach, detailed.children[i].userData.clearApproach);
    const a = courtParts(coarse.children[i]), b = courtParts(detailed.children[i]);
    for (const part of coarse.children[i].userData.parts.filter(part => part.role !== 'transverse-grate')) {
      assert.deepEqual(a.parts.get(part.id).triangles, b.parts.get(part.id).triangles);
    }
    assert.equal(a.skid.userData.fixtures.length, 1); assert.equal(b.skid.userData.fixtures.length, 1);
  }
  coarse.dispose(); detailed.dispose();
});

test('owned weathered material injection is forwarded unchanged only to reused building materials', () => {
  const calls = [], made = [], hook = () => {}, cacheKey = () => 'owned-test-weathering';
  const materialFactory = properties => {
    calls.push({ ...properties });
    const material = new THREE.MeshStandardMaterial(properties);
    material.onBeforeCompile = hook; material.customProgramCacheKey = cacheKey; made.push(material);
    properties.color = '#000000';
    return material;
  };
  const group = warehouseCourts(THREE, fixtures, { materialFactory });
  const palette = [
    { color: '#979b90', roughness: .86, metalness: 0 },
    { color: '#586873', roughness: .69, metalness: .18 },
    { color: '#536269', roughness: .77, metalness: .12 },
  ];
  assert.deepEqual(calls, [...palette, ...palette]); assert.equal(new Set(made).size, 6);
  for (const court of group.children) {
    const { building } = courtParts(court);
    for (const mesh of meshes(building)) {
      assert.ok(made.includes(mesh.material)); assert.equal(mesh.material.onBeforeCompile, hook);
      assert.equal(mesh.material.customProgramCacheKey, cacheKey);
    }
  }
  let disposals = 0; made.forEach(material => material.addEventListener('dispose', () => disposals++));
  group.dispose(); group.dispose(); assert.equal(disposals, 6);
  const source = readFileSync(new URL('../src/warehouse-courts.mjs', import.meta.url), 'utf8');
  const imports = [...source.matchAll(/^import .* from '([^']+)'/gm)].map(match => match[1]);
  assert.deepEqual(imports, ['./landside-buildings.mjs', './facade-fixtures.mjs', './utility-skids.mjs']);
});

test('callback failure cleans completed courts and newly accepted materials, never another owner', () => {
  const allocated = new Set(), events = new Map(), tracked = { ...THREE };
  for (const name of ['BufferGeometry', 'BoxGeometry', 'MeshStandardMaterial', 'InstancedMesh'])
    tracked[name] = class extends THREE[name] {
      constructor(...args) {
        super(...args); allocated.add(this);
        this.addEventListener('dispose', () => events.set(this, (events.get(this) ?? 0) + 1));
      }
    };
  let calls = 0;
  assert.throws(() => warehouseCourts(tracked, fixtures, {
    materialFactory: properties => {
      if (++calls === 5) throw new Error('injected callback failure');
      return new tracked.MeshStandardMaterial(properties);
    },
  }), /injected callback failure/);
  assert.deepEqual(new Set(events.keys()), allocated);
  assert.ok([...events.values()].every(value => value === 1));
  const other = warehouseCourts(THREE, fixtures);
  const material = meshes(other.children[0].children[0])[0].material;
  let foreignDisposals = 0; resources(other).forEach(resource => resource.addEventListener('dispose', () => foreignDisposals++));
  assert.throws(() => warehouseCourts(THREE, fixtures, { materialFactory: () => material }), /owned materials/);
  assert.equal(foreignDisposals, 0); other.dispose();
});

test('invalid fixtures, options, unsupported layouts and render ranges reject before any Three allocation', () => {
  const guarded = { ...THREE };
  for (const name of ['Group', 'Object3D', 'Mesh', 'BufferGeometry', 'Float32BufferAttribute',
    'BoxGeometry', 'MeshStandardMaterial', 'InstancedMesh', 'Matrix4', 'Vector3', 'Box3'])
    guarded[name] = class { constructor() { assert.fail(`allocated ${name} before validation`); } };
  for (const input of [undefined, null, [], {}, new Array(1), [null], [false], [[1]], [{ ...fixtures[0], position: new Array(3) }]])
    assert.throws(() => warehouseCourts(guarded, input), /fixture/);
  for (const key of ['width', 'depth', 'buildingWidth', 'buildingDepth', 'buildingHeight'])
    for (const value of [0, -1, NaN, Infinity, '1', null, 1e100])
      assert.throws(() => warehouseCourts(guarded, [{ ...fixtures[0], [key]: value }]), /fixture|precision/);
  for (const position of [[0, 1], [0, 1, 2, 3], [NaN, 0, 0], ['0', 0, 0], new Float32Array(3), [1e100, 0, 0], [1e6, 0, 0]])
    assert.throws(() => warehouseCourts(guarded, [{ ...fixtures[0], position }]), /fixture|precision/);
  for (const options of [null, [], false, 5, { detail: 0 }, { detail: null }, { materialFactory: 1 }, { materialFactory: null }])
    assert.throws(() => warehouseCourts(guarded, fixtures, options), /options|detail|materialFactory/);
  for (const bad of [
    { width: 4 }, { depth: 2 }, { buildingWidth: 1 }, { buildingDepth: .1 },
    { buildingDepth: 2.5 }, { buildingHeight: .4 }, { width: 100, buildingWidth: 99 },
  ]) assert.throws(() => warehouseCourts(guarded, [{ ...fixtures[0], ...bad }]), /fit|budget/);
  assert.throws(() => warehouseCourts(guarded, [fixtures[0], { ...fixtures[1], buildingHeight: .1 }]), /fit/);
  assert.throws(() => warehouseCourts(guarded, [fixtures[0], { ...fixtures[1], width: 100, buildingWidth: 99 }]), /budget/);
  for (const namespace of [null, {}, { ...THREE, BufferGeometry: null }])
    assert.throws(() => warehouseCourts(namespace, fixtures), /THREE/);
});

test('non-fixture placements and supported dimension changes retain connected geometry, not hidden world coordinates', () => {
  const variants = [
    { position: [0, 0, 0], width: 3.55, depth: 3.3, buildingWidth: 2.6, buildingDepth: 1.2, buildingHeight: .46 },
    { position: [25, -2, 18], width: 6.3, depth: 4.4, buildingWidth: 5.2, buildingDepth: 2.4, buildingHeight: .65 },
    { position: [-25, .3, 1], width: 3.38, depth: 3.8, buildingWidth: 2.5, buildingDepth: 2.44, buildingHeight: .4175 },
    { position: [25, .3, -1], width: 3.38, depth: 2.12, buildingWidth: 2.5, buildingDepth: .5, buildingHeight: .4175 },
  ];
  for (const detail of [false, true]) {
    const group = warehouseCourts(THREE, variants, { detail });
    for (const [index, court] of group.children.entries()) {
      const fixture = variants[index], actual = combinedBounds(court), { parts } = courtParts(court);
      close(actual.min.y, fixture.position[1]); close(actual.max.y, fixture.position[1] + fixture.buildingHeight + .2);
      for (const contact of court.userData.contacts) {
        const point = worldPoint(court, contact.point);
        assert.ok(inside(parts.get(contact.a), point), contact.a);
        if (contact.b !== 'foundation') assert.ok(inside(parts.get(contact.b), point), contact.b);
      }
      assert.ok(budgetOf(court).trianglesExcludingFacades <= 5000);
      assert.ok(actual.min.x >= fixture.position[0] - fixture.width / 2 - EPS);
      assert.ok(actual.max.x <= fixture.position[0] + fixture.width / 2 + EPS);
    }
    group.dispose();
  }
});
