import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import { bulkTerminalSite } from '../src/bulk-terminal-site.mjs';
import { conveyorGalleries } from '../src/conveyor-gallery.mjs';
import { industrialLights } from '../src/industrial-fixtures.mjs';
import { PORT_PROFILE as deliveredSines } from '../src/port-profile-sines.mjs';
import { PORT_PROFILE as deliveredOdesa } from '../src/port-profile-odesa.mjs';
import { PORT_PROFILE as deliveredAinSokhna } from '../src/port-profile-ain-sokhna.mjs';
import { PORT_PROFILE as barcelona } from '../src/port-profile-barcelona.mjs';
const THREE = createRequire(new URL('../../../tools/ui-framework-tools/package.json', import.meta.url))('three');
const close = (a, b, epsilon = 2e-6) => assert.ok(Math.abs(a - b) <= epsilon, `${a} != ${b}`);
const meshes = group => {
  const result = []; group.traverse(object => { if (object.isMesh) result.push(object); }); return result;
};
const resources = group => new Set(meshes(group).flatMap(mesh =>
  [mesh.geometry, mesh.material, ...(mesh.isInstancedMesh ? [mesh] : [])]));
const freeze = object => {
  if (object && typeof object === 'object') { Object.values(object).forEach(freeze); Object.freeze(object); }
  return object;
};
const legacy = (portId, siloHeights, galleryY, westOfficeHeight, eastOfficeHeight) => freeze({
  schemaVersion: 1, portId, kind: 'bulk', identity: 'Independent legacy consumer fixture',
  palette: { wall: '#b6b8b1', roof: '#263f4a', metal: '#536b76', accent: '#b18046' },
  bulk: { siloHeights, galleryY, westOfficeHeight, eastOfficeHeight },
});
const sines = legacy('port-sines', [1.04, .96, .88, .80], 1.75, .34, .25);
const odesa = legacy('port-odesa', [1.10, 1.18, 1.18, 1.10], 1.87, .38, .28);
const ainSokhna = legacy('port-ain-sokhna', [.72, .82, .76, .68], 1.52, .30, .23);
const profiles = [sines, odesa, ainSokhna];
const expanded = (profile, silos, officeZ, siloHeights = profile.bulk.siloHeights) => freeze({
  ...structuredClone(profile), schemaVersion: 2,
  bulk: { ...structuredClone(profile.bulk), siloHeights, layout: { silos, officeZ } },
});
const layoutProfiles = [
  expanded(sines, [[-.92, -.59], [-.39, -.50], [.14, -.40], [.67, -.30]], [.38, -.30]),
  expanded(odesa, [[-.92, -.65], [-.39, -.65], [-.39, -.12], [-.92, -.12]], [.46, -.30]),
  expanded(ainSokhna, [[-.92, -.57], [-.18, -.44], [.56, -.32]], [.38, -.30], [.80, .82, .76]),
];
const lightClearPairedFixture = expanded(odesa,
  [[-.92, -.12], [-.92, -.65], [-.18, -.65], [-.18, -.12]], [.44, -.38]);
function inspectParts(group) {
  group.updateMatrixWorld(true);
  const result = new Map();
  const append = (id, mesh, indices, matrix) => {
    if (!result.has(id)) result.set(id, { id, vertices: [], bounds: new THREE.Box3() });
    const part = result.get(id);
    for (const index of indices) {
      const vertex = new THREE.Vector3().fromBufferAttribute(mesh.geometry.attributes.position, index).applyMatrix4(matrix);
      part.vertices.push(vertex); part.bounds.expandByPoint(vertex);
    }
  };
  for (const mesh of meshes(group)) {
    const indices = mesh.geometry.index?.array ?? Array.from({ length: mesh.geometry.attributes.position.count }, (_, i) => i);
    if (mesh.isInstancedMesh) {
      if (mesh.parent.name === 'industrial-lighting') {
        for (let instance = 0; instance < mesh.count; instance++) {
          const local = new THREE.Matrix4(); mesh.getMatrixAt(instance, local);
          append(`${mesh.name}-${instance}`, mesh, indices, mesh.matrixWorld.clone().multiply(local));
        }
        continue;
      }
      mesh.userData.parts.forEach((part, instance) => {
        const local = new THREE.Matrix4(); mesh.getMatrixAt(instance, local);
        const matrix = mesh.matrixWorld.clone().multiply(local);
        const prefix = mesh.parent.name === 'facade-fixtures' ? 'facade' : 'roof-fixture';
        append(`${prefix}-${part.fixtureIndex}`, mesh, indices, matrix);
        append(`${prefix}-${part.fixtureIndex}:${part.role ?? part.part}`, mesh, indices, matrix);
      });
    } else for (const part of mesh.userData.parts) {
      const partIndices = part.indexStart !== undefined ? indices.slice(part.indexStart, part.indexStart + part.indexCount) :
        indices.slice(part.vertexStart, part.vertexStart + part.vertexCount);
      append(part.id, mesh, partIndices, mesh.matrixWorld);
    }
  }
  return result;
}
function contains(part, point, epsilon = 2e-6) {
  if (!part.bounds.clone().expandByScalar(epsilon).containsPoint(point)) return false;
  const triangle = new THREE.Triangle(), closest = new THREE.Vector3();
  const ray = new THREE.Ray(point, new THREE.Vector3(1, .371, .613).normalize()), hit = new THREE.Vector3(), distances = [];
  for (let index = 0; index < part.vertices.length; index += 3) {
    const [a, b, c] = part.vertices.slice(index, index + 3);
    triangle.set(a, b, c).closestPointToPoint(point, closest);
    if (closest.distanceTo(point) <= epsilon) return true;
    if (ray.intersectTriangle(a, b, c, false, hit)) distances.push(hit.distanceTo(point));
  }
  distances.sort((a, b) => a - b);
  return distances.filter((value, index) => index === 0 || value - distances[index - 1] > epsilon).length % 2 === 1;
}
function fingerprint(group) {
  const hash = createHash('sha256');
  for (const mesh of meshes(group)) {
    hash.update(mesh.name);
    for (const attribute of Object.values(mesh.geometry.attributes))
      hash.update(Buffer.from(attribute.array.buffer, attribute.array.byteOffset, attribute.array.byteLength));
    if (mesh.geometry.index) hash.update(Buffer.from(mesh.geometry.index.array.buffer));
    if (mesh.isInstancedMesh) hash.update(Buffer.from(mesh.instanceMatrix.array.buffer));
    hash.update(JSON.stringify([mesh.material.color.toArray(), mesh.material.roughness, mesh.material.metalness,
      mesh.material.opacity, mesh.material.transparent, mesh.material.depthWrite]));
  }
  hash.update(JSON.stringify(group.userData));
  return hash.digest('hex');
}
function costs(group) {
  const items = meshes(group);
  return { drawObjects: items.length,
    triangles: items.reduce((sum, mesh) => sum +
      (mesh.geometry.index?.count ?? mesh.geometry.attributes.position.count) / 3 * (mesh.count ?? 1), 0),
    materials: new Set(items.map(mesh => mesh.material)).size };
}

test('all bulk profiles produce bounded finite geometry, real profile massing and both-tier costs', () => {
  for (const profile of profiles) for (const detail of [false, true]) {
    const group = bulkTerminalSite(THREE, profile, { detail }), parts = inspectParts(group);
    assert.equal(group.name, 'bulk-terminal-site'); assert.equal(group.isGroup, true);
    assert.equal(group.userData.assetFamily, 'bulk-terminal-site-v1');
    assert.deepEqual(group.userData.profile, profile); assert.notEqual(group.userData.profile, profile);
    assert.deepEqual(group.userData.dependencies, ['facade-fixtures-v1', 'roof-fixtures-v1']);
    assert.equal(group.userData.detail, detail);
    const bounds = new THREE.Box3().setFromObject(group, true);
    assert.ok(bounds.min.x >= -1.66 - 1e-6 && bounds.max.x <= 1.59 + 1e-6);
    close(bounds.min.y, .14); assert.ok(bounds.max.y <= 2.028 + 1e-6);
    assert.ok(bounds.min.z >= -.7105 - 1e-6 && bounds.max.z <= .545 + 1e-6);
    const budget = costs(group);
    assert.deepEqual(group.userData.actualBudget, budget);
    assert.ok(budget.drawObjects <= 20); assert.ok(budget.triangles <= (detail ? 20000 : 8000));
    for (const mesh of meshes(group)) {
      assert.equal(mesh.geometry.groups.length, 0);
      for (const attribute of Object.values(mesh.geometry.attributes)) assert.ok(attribute.array.every(Number.isFinite));
      const normals = mesh.geometry.attributes.normal;
      for (let i = 0; i < normals.count; i++)
        close(Math.hypot(normals.getX(i), normals.getY(i), normals.getZ(i)), 1, 2e-5);
      if (mesh.isInstancedMesh) assert.ok(mesh.instanceMatrix.array.every(Number.isFinite));
      const positions = mesh.geometry.attributes.position, index = mesh.geometry.index;
      for (let i = 0; i < (index?.count ?? positions.count); i += 3) {
        const [a, b, c] = [i, i + 1, i + 2].map(j => new THREE.Vector3().fromBufferAttribute(positions, index ? index.getX(j) : j));
        assert.ok(b.sub(a).cross(c.sub(a)).lengthSq() > 1e-24, `${profile.portId} ${mesh.name} face ${i / 3}`);
      }
    }
    for (const part of group.userData.parts) for (const end of ['min', 'max'])
      parts.get(part.id).bounds[end].toArray().forEach((value, axis) => close(value, part.bounds[end][axis]));
    profile.bulk.siloHeights.forEach((height, index) => {
      const shell = parts.get(`silo-${index}-shell`).bounds, cap = parts.get(`silo-${index}-cap`).bounds;
      close(shell.min.y, .58); close(shell.max.y, .58 + height);
      close(shell.min.x, [-.92, -.39, .14, .67][index] - .225); close(shell.max.x - shell.min.x, .45);
      close(shell.min.z, -.705); close(shell.max.z, -.255);
      close(cap.min.y, shell.max.y); close(cap.max.y, .58 + height + .085);
      for (let band = 0; band < 4; band++) {
        const ring = parts.get(`silo-${index}-band-${band}`).bounds;
        assert.ok(ring.min.y >= shell.min.y && ring.max.y <= shell.max.y);
      }
      assert.ok(cap.max.y < parts.get('gallery-deck').bounds.min.y);
    });
    for (const [name, x, z, width, depth, height] of [
      ['west', -1.3, .26, .68, .52, profile.bulk.westOfficeHeight],
      ['east', 1.31, -.38, .52, .61, profile.bulk.eastOfficeHeight],
    ]) {
      const shell = parts.get(`${name}-office-shell`).bounds;
      close(shell.min.x, x - width / 2); close(shell.max.x, x + width / 2);
      close(shell.min.z, z - depth / 2); close(shell.max.z, z + depth / 2);
      close(shell.min.y, .16); close(shell.max.y, .16 + height);
      close(parts.get(`${name}-office-roof`).bounds.min.y, shell.max.y);
    }
    close(parts.get('gallery-deck').bounds.getCenter(new THREE.Vector3()).y, profile.bulk.galleryY);
    group.dispose();
  }
});

test('every declared structural joint is inside actual triangles/solid volumes, with a path to the quay', () => {
  for (const profile of profiles) for (const detail of [false, true]) {
    const group = bulkTerminalSite(THREE, profile, { detail }), parts = inspectParts(group);
    const linked = new Map(), connect = (a, b) => {
      if (!linked.has(a)) linked.set(a, new Set()); linked.get(a).add(b);
    };
    for (const contact of group.userData.contacts) {
      const point = new THREE.Vector3(...contact.point);
      for (const id of [contact.a, contact.b]) {
        if (id === 'quay') { close(point.y, .14); continue; }
        if (id === 'retained-collector') { close(point.y, .36); close(point.z, -.02); continue; }
        assert.ok(parts.has(id), `Missing ${id}`);
        assert.ok(contains(parts.get(id), point), `${profile.portId} detail=${detail} ${contact.a}/${contact.b}: ${id} misses ${point.toArray()}`);
      }
      connect(contact.a, contact.b); connect(contact.b, contact.a);
    }
    const reached = new Set(['quay']), queue = ['quay'];
    while (queue.length) for (const next of linked.get(queue.shift()) ?? []) {
      if (!reached.has(next)) { reached.add(next); queue.push(next); }
    }
    for (const part of group.userData.parts) assert.ok(reached.has(part.id), `No grounded contact path: ${part.id}`);
    for (let index = 0; index < 8; index++) assert.ok(reached.has(`facade-${index}`));
    for (let index = 0; index < 2; index++) assert.ok(reached.has(`roof-fixture-${index}`));
    group.dispose();
  }
});

test('ladder rungs, landing exits, cap vents, railings and treads are height-aware and supported', () => {
  for (const profile of profiles) for (const detail of [false, true]) {
    const group = bulkTerminalSite(THREE, profile, { detail }), parts = inspectParts(group);
    const deck = parts.get('gallery-deck').bounds;
    for (const silo of group.userData.silos) {
      const prefix = `silo-${silo.index}`, stub = parts.get(`${prefix}-collector-stub`).bounds;
      close(stub.max.z, -.02);
      const landing = parts.get(`${prefix}-landing`).bounds;
      close(landing.min.z, deck.max.z); close(landing.max.y, deck.max.y);
      const boot = parts.get(`${prefix}-vent-boot`).bounds, vent = parts.get(`${prefix}-vent`).bounds;
      close(boot.min.y, silo.shellTop - .006);
      assert.ok(vent.max.z < deck.min.z - .025, 'cap vent must not pierce the gallery');
      assert.ok(boot.intersectsBox(parts.get(`${prefix}-cap`).bounds));
      const rungs = group.userData.parts.filter(part => part.id.startsWith(`${prefix}-rung-`))
        .map(part => parts.get(part.id).bounds);
      assert.equal(rungs.length, silo.rungCount);
      close(rungs[0].getCenter(new THREE.Vector3()).y, .19);
      close(rungs.at(-1).getCenter(new THREE.Vector3()).y, deck.max.y - .025);
      assert.ok(rungs.every(rung => !rung.intersectsBox(stub)), 'ladder must not block the collector stub');
      for (let i = 1; i < rungs.length; i++) {
        assert.ok(rungs[i].min.y > rungs[i - 1].max.y);
        assert.ok(rungs[i].min.y - rungs[i - 1].min.y <= (detail ? .064 : .105) + 1e-6);
      }
      for (const side of [-1, 1]) {
        const rail = parts.get(`${prefix}-ladder-rail-${side}`).bounds;
        close(rail.min.y, .15); close(rail.max.y, profile.bulk.galleryY + .15);
        assert.ok(rungs.every(rung => rail.intersectsBox(rung)));
        assert.ok(rail.intersectsBox(landing)); assert.ok(!rail.intersectsBox(stub));
      }
    }
    const treads = group.userData.parts.filter(part => part.role === 'gallery-tread');
    assert.equal(treads.length, detail ? 45 : 23);
    treads.forEach(part => close(parts.get(part.id).bounds.min.y, deck.max.y));
    const columns = group.userData.parts.filter(part => part.role === 'gallery-column');
    assert.equal(columns.length, 4);
    columns.forEach(part => { close(parts.get(part.id).bounds.min.y, .16); close(parts.get(part.id).bounds.max.y, deck.min.y); });
    for (const side of [0, 1]) {
      const girder = parts.get(`gallery-girder-${side}`).bounds;
      close(girder.max.y, deck.min.y);
      for (const silo of group.userData.silos) {
        const nearestZ = Math.min(Math.abs(girder.min.z + .48), Math.abs(girder.max.z + .48));
        const coneUpperBound = silo.shellTop + .085 * (1 - nearestZ / silo.radius);
        assert.ok(girder.min.y > coneUpperBound + .004, 'girder clearance must also hold between cap vertices');
      }
    }
    group.dispose();
  }
});

test('legal extreme heights retain clearance, attachment contacts, both-tier limits and profile validation semantics', () => {
  for (const bulk of [
    { siloHeights: [.65, .65, .65, .65], galleryY: 1.5, westOfficeHeight: .28, eastOfficeHeight: .22 },
    { siloHeights: [.65, .7, .76, .82], galleryY: 1.5, westOfficeHeight: .4, eastOfficeHeight: .29 },
    { siloHeights: [1.19, 1.19, 1.19, 1.19], galleryY: 1.87, westOfficeHeight: .4, eastOfficeHeight: .29 },
  ]) for (const detail of [false, true]) {
    const profile = freeze({ ...structuredClone(sines), bulk }), group = bulkTerminalSite(THREE, profile, { detail });
    const parts = inspectParts(group), deck = parts.get('gallery-deck').bounds;
    assert.ok(costs(group).triangles <= (detail ? 20000 : 8000));
    assert.ok(new THREE.Box3().setFromObject(group, true).max.y < 2.028);
    for (const silo of group.userData.silos) {
      assert.ok(parts.get(silo.cap).bounds.max.y < deck.min.y);
      for (const side of [0, 1]) {
        const girder = parts.get(`gallery-girder-${side}`).bounds;
        const radius = Math.min(Math.abs(girder.min.z + .48), Math.abs(girder.max.z + .48));
        assert.ok(girder.min.y > silo.shellTop + .085 * (1 - radius / .225) + .004);
      }
    }
    for (const contact of group.userData.contacts) for (const id of [contact.a, contact.b]) {
      if (!parts.has(id)) continue;
      assert.ok(contains(parts.get(id), new THREE.Vector3(...contact.point)), `${id} extreme profile contact`);
    }
    group.dispose();
  }
});

test('reused roof/facade geometry sits on actual office surfaces without floating or overlapping windows/doors', () => {
  for (const profile of profiles) for (const detail of [false, true]) {
    const group = bulkTerminalSite(THREE, profile, { detail }), parts = inspectParts(group);
    assert.equal(group.getObjectByName('facade-fixtures').userData.assetFamily, 'facade-fixtures-v1');
    assert.equal(group.getObjectByName('roof-fixtures').userData.assetFamily, 'roof-fixtures-v1');
    for (const [index, fixture] of group.userData.facadeFixtures.entries()) {
      const name = fixture.position[0] < 0 ? 'west' : 'east', office = parts.get(`${name}-office-shell`).bounds;
      const mounted = parts.get(`facade-${index}`).bounds;
      close(mounted.min.z, office.max.z);
      assert.ok(mounted.min.x >= office.min.x && mounted.max.x <= office.max.x);
      assert.ok(mounted.min.y >= office.min.y - 1e-6 && mounted.max.y < office.max.y - .01);
      close(mounted.min.y, fixture.position[1]); close(mounted.max.y, fixture.position[1] + fixture.height);
      const threshold = parts.get(`facade-${index}:${fixture.kind === 'window' ? 'sill' : 'threshold'}`);
      assert.ok(contains(parts.get(`${name}-office-shell`), new THREE.Vector3(
        threshold.bounds.getCenter(new THREE.Vector3()).x, threshold.bounds.getCenter(new THREE.Vector3()).y, office.max.z)));
    }
    const door = parts.get('facade-4').bounds;
    for (let i = 0; i < 4; i++) assert.ok(!door.intersectsBox(parts.get(`facade-${i}`).bounds));
    const roof = parts.get('west-office-roof');
    for (let i = 0; i < 2; i++) {
      const fixture = parts.get(`roof-fixture-${i}`).bounds, pad = parts.get(`roof-fixture-${i}:roof-contact-pad`).bounds;
      close(fixture.min.y, roof.bounds.max.y); close(fixture.max.y, roof.bounds.max.y + .07);
      for (const x of [pad.min.x, pad.max.x]) for (const z of [pad.min.z, pad.max.z])
        assert.ok(contains(roof, new THREE.Vector3(x, pad.min.y, z)));
    }
    for (let i = 0; i < 3; i++) {
      close(parts.get(`office-flue-${i}-foot`).bounds.min.y, parts.get('east-office-roof').bounds.max.y);
      close(parts.get(`office-flue-${i}`).bounds.max.y, parts.get('east-office-roof').bounds.max.y + .64);
    }
    group.dispose();
  }
});

test('collector interfaces stay fixed and actual collector/ascending loader volumes remain clear', () => {
  for (const profile of profiles) for (const detail of [false, true]) {
    const site = bulkTerminalSite(THREE, profile, { detail }), siteParts = inspectParts(site);
    const loader = conveyorGalleries(THREE, [
      { from: [-1.02, .36, -.02], to: [.8, .36, -.02], width: .075 },
      { from: [.8, .36, -.02], to: [.8, 1.44, .37], width: .085 },
    ], { detail }), loaderParts = inspectParts(loader);
    assert.deepEqual(site.userData.collectorInterfaces, [-.92, -.39, .14, .67].map(x => [x, .36, -.02]));
    const allCollector = { vertices: [], bounds: new THREE.Box3() }, allIncline = { vertices: [], bounds: new THREE.Box3() };
    for (const [id, part] of loaderParts) {
      const target = id.startsWith('0:') ? allCollector : allIncline;
      target.vertices.push(...part.vertices); target.bounds.union(part.bounds);
    }
    site.userData.collectorInterfaces.forEach(point => assert.ok(contains(allCollector, new THREE.Vector3(...point))));
    const tower = new THREE.Box3(new THREE.Vector3(.63, .14, .15), new THREE.Vector3(.97, 1.57, .52));
    for (const part of site.userData.parts) {
      const actual = siteParts.get(part.id);
      assert.ok(!actual.bounds.intersectsBox(tower), `${part.id} blocks loader tower`);
      assert.ok(!actual.bounds.intersectsBox(allIncline.bounds), `${part.id} blocks ascending gallery`);
      if (part.role === 'collector-stub') continue;
      if (!actual.bounds.intersectsBox(allCollector.bounds)) continue;
      // The west shell/eave is concave: test real triangles, not its misleading AABB.
      for (const vertex of allCollector.vertices)
        assert.ok(!contains(actual, vertex, 1e-7), `${part.id} intersects the fixed collector`);
      for (const vertex of actual.vertices)
        assert.ok(!contains(allCollector, vertex, 1e-7), `collector intersects ${part.id}`);
    }
    for (const id of ['west-office-shell', 'west-office-roof']) {
      const part = siteParts.get(id), y = part.bounds.getCenter(new THREE.Vector3()).y;
      assert.ok(!contains(part, new THREE.Vector3(-.99, y, .03)), `${id} needs a real collector recess`);
      assert.ok(contains(part, new THREE.Vector3(-1.12, y, .03)), `${id} loses the rest of its footprint`);
    }
    loader.dispose(); site.dispose();
  }
});

test('all four palette roles change actual owned materials, and callback adoption covers reused fixtures', () => {
  for (const detail of [false, true]) {
    const changed = freeze({ ...structuredClone(sines), palette: { wall: '#786f65', roof: '#35434a', metal: '#697b7c', accent: '#96826a' } });
    const calls = [], returned = [];
    const group = bulkTerminalSite(THREE, changed, { detail, materialFactory: properties => {
      calls.push(properties);
      const material = new THREE.MeshStandardMaterial(properties); material.onBeforeCompile = () => {};
      returned.push(material); return material;
    } });
    assert.equal(calls.length, group.userData.actualBudget.materials);
    assert.equal(new Set(returned).size, returned.length);
    const used = new Set(meshes(group).map(mesh => mesh.material));
    assert.deepEqual(used, new Set(returned));
    for (const [role, color] of Object.entries(changed.palette))
      assert.equal(group.getObjectByName(`bulk-site-${role}`).material.color.getHexString(), color.slice(1));
    assert.equal(group.getObjectByName('facade-leaf').material.color.getHexString(), changed.palette.accent.slice(1));
    calls.forEach(properties => {
      assert.match(properties.color, /^#[0-9a-f]{6}$/i);
      assert.ok(Number.isFinite(properties.roughness)); assert.ok(Number.isFinite(properties.metalness));
    });
    const glass = group.getObjectByName('facade-glass').material;
    assert.equal(glass.transparent, true); assert.equal(glass.depthWrite, false); close(glass.opacity, .72);
    const original = bulkTerminalSite(THREE, sines, { detail });
    for (const role of Object.keys(changed.palette)) {
      assert.deepEqual(group.getObjectByName(`bulk-site-${role}`).geometry.attributes.position.array,
        original.getObjectByName(`bulk-site-${role}`).geometry.attributes.position.array);
      assert.notEqual(group.getObjectByName(`bulk-site-${role}`).material.color.getHex(),
        original.getObjectByName(`bulk-site-${role}`).material.color.getHex());
    }
    group.dispose(); original.dispose();
  }
});

test('both tiers are deterministic and independently disposable, including reused fixtures and foreign children', () => {
  for (const profile of [...profiles, ...layoutProfiles]) for (const detail of [false, true]) {
    const first = bulkTerminalSite(THREE, profile, { detail }), second = bulkTerminalSite(THREE, profile, { detail });
    assert.equal(fingerprint(first), fingerprint(second));
    const left = resources(first), right = resources(second);
    assert.ok([...left].every(resource => !right.has(resource)));
    const events = new Map(), foreign = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial());
    let foreignDisposals = 0;
    foreign.geometry.addEventListener('dispose', () => foreignDisposals++);
    foreign.material.addEventListener('dispose', () => foreignDisposals++);
    for (const resource of [...left, ...right]) resource.addEventListener('dispose', () => events.set(resource, (events.get(resource) ?? 0) + 1));
    first.add(foreign); first.dispose(); first.dispose();
    assert.ok([...left].every(resource => events.get(resource) === 1));
    assert.ok([...right].every(resource => !events.has(resource)));
    assert.equal(foreignDisposals, 0); assert.equal(first.userData.disposed, true);
    assert.equal(second.userData.disposed, false);
    assert.ok(new THREE.Box3().setFromObject(second, true).max.y > 1);
    second.dispose(); second.dispose();
    assert.ok([...right].every(resource => events.get(resource) === 1));
    foreign.geometry.dispose(); foreign.material.dispose();
  }
  const implicit = bulkTerminalSite(THREE, sines), explicit = bulkTerminalSite(THREE, sines, { detail: true });
  assert.equal(fingerprint(implicit), fingerprint(explicit)); implicit.dispose(); explicit.dispose();
});

test('nested terminal families remain discoverable and their local contacts transform correctly without parent-only tags', () => {
  for (const profile of [sines, layoutProfiles[1]]) for (const tagged of [false, true]) for (const detail of [false, true]) {
    const port = new THREE.Group(), family = new THREE.Group(), site = bulkTerminalSite(THREE, profile, { detail });
    port.position.set(4, .055, -3); port.rotation.y = .71; port.scale.setScalar(.8);
    family.position.set(.03, .02, -.04); family.rotation.y = -.18;
    if (tagged) {
      family.userData.sitePortId = profile.portId;
      port.userData.siteComposition = { portId: profile.portId };
    }
    family.add(site); port.add(family); port.updateMatrixWorld(true);
    assert.equal(port.children.some(child => child.name === 'bulk-terminal-site'), false);
    assert.equal(port.getObjectByName('bulk-terminal-site'), site);
    assert.equal(port.getObjectByName('facade-fixtures').userData.assetFamily, 'facade-fixtures-v1');
    assert.equal(port.getObjectByName('roof-fixtures').userData.assetFamily, 'roof-fixtures-v1');
    const parts = inspectParts(port);
    assert.deepEqual(costs(port), site.userData.actualBudget);
    for (const contact of site.userData.contacts) {
      const worldPoint = new THREE.Vector3(...contact.point).applyMatrix4(site.matrixWorld);
      for (const id of [contact.a, contact.b]) {
        if (id === 'quay' || id === 'retained-collector') continue;
        assert.ok(parts.has(id), `nested ${id} was silently skipped`);
        assert.ok(contains(parts.get(id), worldPoint), `nested contact ${id} did not transform with the site`);
      }
    }
    site.dispose();
  }
});

test('invalid inputs fail before construction, including non-bulk, mutable, sparse and incompatible profiles', () => {
  const fail = class { constructor() { assert.fail('resources allocated before validation'); } };
  const guarded = { ...THREE, Group: fail, BufferGeometry: fail, BoxGeometry: fail, MeshStandardMaterial: fail };
  const invalid = [null, {}, barcelona, structuredClone(sines),
    ...[
      { bulk: { ...sines.bulk, siloHeights: [.7, , .8, .9] } },
      { bulk: { ...sines.bulk, siloHeights: [.7, .8, .9] } },
      { bulk: { ...sines.bulk, siloHeights: [.7, .8, Infinity, .9] } },
      { bulk: { ...sines.bulk, siloHeights: [.7, .8, .9, 1.2] } },
      { bulk: { ...sines.bulk, galleryY: 1.5 } },
      { bulk: { ...sines.bulk, westOfficeHeight: .41 } },
      { bulk: { ...sines.bulk, eastOfficeHeight: .21 } },
      { palette: { ...sines.palette, accent: 'red' } },
      { extra: true }, { kind: 'container' }, { portId: 'invented' },
    ].map(changes => freeze({ ...structuredClone(sines), ...changes }))];
  invalid.forEach(profile => assert.throws(() => bulkTerminalSite(guarded, profile), /[Pp]rofile|[Bb]ulk|[Pp]alette|[Ss]ilo|[Gg]allery|[Oo]ffice|accent|immutable|[Uu]nknown/));
  for (const options of [null, [], false, { detail: 'yes' }, { detail: 0 }, { materialFactory: 'bad' }])
    assert.throws(() => bulkTerminalSite(guarded, sines, options), /options|detail|materialFactory/);
  assert.throws(() => bulkTerminalSite(null, sines), /THREE/);
});

test('callback failures dispose accepted resources, reject reuse, and do not dispose another site', () => {
  const allocated = [], instrumented = { ...THREE };
  for (const name of ['BufferGeometry', 'BoxGeometry', 'CylinderGeometry', 'ConeGeometry', 'TorusGeometry',
    'ExtrudeGeometry', 'LatheGeometry', 'MeshStandardMaterial', 'InstancedMesh']) {
    instrumented[name] = class extends THREE[name] {
      constructor(...args) {
        super(...args);
        const record = { object: this, disposals: 0 }; allocated.push(record);
        this.addEventListener('dispose', () => record.disposals++);
      }
    };
  }
  let calls = 0;
  assert.throws(() => bulkTerminalSite(instrumented, sines, { materialFactory: properties => {
    if (++calls === 10) throw new Error('callback failure');
    return new instrumented.MeshStandardMaterial(properties);
  } }), /callback failure/);
  assert.ok(allocated.length > 20);
  assert.ok(allocated.every(record => record.disposals === 1), 'failure must release both scratch and retained resources exactly once');
  const first = bulkTerminalSite(THREE, sines), borrowed = first.getObjectByName('bulk-site-wall').material;
  let borrowedDisposals = 0; borrowed.addEventListener('dispose', () => borrowedDisposals++);
  assert.throws(() => bulkTerminalSite(THREE, odesa, { materialFactory: () => borrowed }), /independently owned/);
  assert.equal(borrowedDisposals, 0); first.dispose(); assert.equal(borrowedDisposals, 1);
  for (const value of [null, {}, false]) assert.throws(() => bulkTerminalSite(THREE, sines, { materialFactory: () => value }), /THREE.Material/);
  let duplicateDisposals = 0;
  const duplicate = new THREE.MeshStandardMaterial();
  duplicate.addEventListener('dispose', () => duplicateDisposals++);
  assert.throws(() => bulkTerminalSite(THREE, sines, { materialFactory: () => duplicate }), /independently owned/);
  assert.equal(duplicateDisposals, 1);
  assert.throws(() => bulkTerminalSite(THREE, sines, { materialFactory: properties => {
    const material = new THREE.MeshStandardMaterial(properties); material.roughness = NaN; return material;
  } }), /invalid material/);
});

function intersectsSolid(a, b, epsilon = 1e-7) {
  const overlap = a.bounds.clone().intersect(b.bounds);
  if (overlap.isEmpty() || overlap.getSize(new THREE.Vector3()).toArray().some(size => size <= epsilon)) return false;
  for (const [left, right] of [[a, b], [b, a]]) {
    if (left.vertices.some(vertex => contains(right, vertex, epsilon))) return true;
    const hit = new THREE.Vector3();
    for (let index = 0; index < left.vertices.length; index += 3) {
      const vertices = left.vertices.slice(index, index + 3);
      for (let edge = 0; edge < 3; edge++) {
        const start = vertices[edge], end = vertices[(edge + 1) % 3], direction = end.clone().sub(start);
        const length = direction.length(), ray = new THREE.Ray(start, direction.normalize());
        if (!ray.intersectsBox(right.bounds)) continue;
        for (let face = 0; face < right.vertices.length; face += 3) {
          if (ray.intersectTriangle(...right.vertices.slice(face, face + 3), false, hit) &&
              hit.distanceTo(start) > epsilon && hit.distanceTo(start) < length - epsilon) return true;
        }
      }
    }
  }
  return false;
}

function verifyExpanded(profile, detail) {
  const site = bulkTerminalSite(THREE, profile, { detail }), parts = inspectParts(site);
  const loader = conveyorGalleries(THREE, [
    { from: [-1.02, .36, -.02], to: [.8, .36, -.02], width: .075 },
    { from: [.8, .36, -.02], to: [.8, 1.44, .37], width: .085 },
  ], { detail }), loaderParts = inspectParts(loader);
  const label = `${profile.portId} detail=${detail}`;
  try {
    assert.equal(site.userData.assetFamily, 'bulk-terminal-site-v1');
    assert.deepEqual(site.userData.profile, profile);
    assert.equal(site.userData.silos.length, profile.bulk.siloHeights.length);
    assert.deepEqual(site.userData.gallery.path, profile.bulk.layout.silos);
    assert.deepEqual(site.userData.actualBudget, costs(site));
    assert.ok(costs(site).drawObjects <= 20);
    assert.ok(costs(site).triangles <= (detail ? 20000 : 8000));
    const bounds = new THREE.Box3().setFromObject(site, true);
    assert.ok(bounds.min.x >= -1.66 && bounds.max.x <= 1.59 + 1e-6);
    assert.ok(bounds.min.z >= -.925 && bounds.max.z <= .925, `${label}: outside retained quay`);
    close(bounds.min.y, .14); assert.ok(bounds.max.y <= 2.028);
    for (const mesh of meshes(site)) {
      assert.equal(mesh.geometry.groups.length, 0);
      for (const attribute of Object.values(mesh.geometry.attributes)) assert.ok(attribute.array.every(Number.isFinite));
      const positions = mesh.geometry.attributes.position, normals = mesh.geometry.attributes.normal, index = mesh.geometry.index;
      for (let vertex = 0; vertex < normals.count; vertex++)
        close(Math.hypot(normals.getX(vertex), normals.getY(vertex), normals.getZ(vertex)), 1, 2e-5);
      for (let face = 0; face < (index?.count ?? positions.count); face += 3) {
        const [a, b, c] = [face, face + 1, face + 2].map(vertex =>
          new THREE.Vector3().fromBufferAttribute(positions, index ? index.getX(vertex) : vertex));
        assert.ok(b.sub(a).cross(c.sub(a)).lengthSq() > 1e-24, `${label}: degenerate ${mesh.name} face ${face / 3}`);
      }
    }
    const graph = new Map();
    for (const { a, b, point } of site.userData.contacts) {
      if (b === 'quay') {
        // world.mjs's 3.6 x 1.85 quay has a .035 bevel. The whole bearing
        // pad must sit on its flat top, not merely share the nominal Y=.14.
        const pad = parts.get(a).bounds;
        assert.ok(pad.min.x >= -1.765 && pad.max.x <= 1.765 &&
          pad.min.z >= -.89 && pad.max.z <= .89, `${label}: ${a} overhangs flat quay bearing surface`);
      }
      for (const id of [a, b]) {
        if (id === 'quay') { close(point[1], .14); continue; }
        if (id === 'retained-collector') {
          assert.ok([...loaderParts].some(([name, part]) => name.startsWith('0:') && contains(part, new THREE.Vector3(...point))));
          continue;
        }
        assert.ok(parts.has(id), `${label}: missing ${id}`);
        assert.ok(contains(parts.get(id), new THREE.Vector3(...point)), `${label}: ${a}/${b} misses ${id} at ${point}`);
      }
      for (const [from, to] of [[a, b], [b, a]]) {
        if (!graph.has(from)) graph.set(from, new Set()); graph.get(from).add(to);
      }
    }
    const grounded = new Set(['quay']), queue = ['quay'];
    while (queue.length) for (const next of graph.get(queue.shift()) ?? []) {
      if (!grounded.has(next)) { grounded.add(next); queue.push(next); }
    }
    for (const part of site.userData.parts) assert.ok(grounded.has(part.id), `${label}: ungrounded ${part.id}`);
    const towerLegs = [.66, .94].flatMap(x => [.17, .49].map(z =>
      new THREE.Box3(new THREE.Vector3(x - .019, .15, z - .019), new THREE.Vector3(x + .019, 1.49, z + .019))));
    const towerEnvelope = new THREE.Box3(new THREE.Vector3(.63, .14, .15), new THREE.Vector3(.97, 1.57, .52));
    for (const record of site.userData.parts) {
      const actual = parts.get(record.id);
      for (const tower of towerLegs) assert.ok(!actual.bounds.intersectsBox(tower), `${label}: ${record.id} hits tower`);
      assert.ok(!actual.bounds.intersectsBox(towerEnvelope), `${label}: ${record.id} obstructs tower bracing or pivot`);
      for (const [name, retained] of loaderParts) {
        // The vertical spigot touches only the central belt/bed at its outlet,
        // never the side frame. No exemption for the rest of a feeder.
        if (record.role === 'collector-drop' && /^0:(belt|bed)-floor$/.test(name)) continue;
        assert.ok(!intersectsSolid(actual, retained), `${label}: ${record.id} intersects retained ${name}`);
      }
    }
    for (const [index, [x, z]] of profile.bulk.layout.silos.entries()) {
      const prefix = `silo-${index}`, shell = parts.get(`${prefix}-shell`).bounds;
      close(shell.min.x, x - .225); close(shell.max.x, x + .225);
      close(shell.min.z, z - .225); close(shell.max.z, z + .225);
      close(shell.min.y, .58); close(shell.max.y, .58 + profile.bulk.siloHeights[index]);
      const deck = parts.get(`gallery-node-${index}`);
      close(deck.bounds.min.y, profile.bulk.galleryY - .0125);
      assert.ok(parts.get(`${prefix}-cap`).bounds.max.y < deck.bounds.min.y);
      for (const office of ['west-office-shell', 'west-office-roof', 'east-office-shell', 'east-office-roof']) {
        for (const record of site.userData.parts.filter(part => part.id.startsWith(`${prefix}-`)))
          assert.ok(!intersectsSolid(parts.get(record.id), parts.get(office)), `${label}: ${record.id} clashes with ${office}`);
      }
      for (const other of site.userData.silos.filter(silo => silo.index !== index)) {
        for (const record of site.userData.parts.filter(part => part.id.startsWith(`${prefix}-`) &&
          ['outlet-feeder', 'feeder-support', 'ladder-rail', 'ladder-rung', 'ladder-landing'].includes(part.role))) {
          for (const obstacle of site.userData.parts.filter(part => part.id.startsWith(`silo-${other.index}-`) &&
            ['hopper', 'silo-shell', 'silo-leg', 'hopper-support-crosshead', 'ladder-rail'].includes(part.role)))
            assert.ok(!intersectsSolid(parts.get(record.id), parts.get(obstacle.id)), `${label}: ${record.id} hits ${obstacle.id}`);
        }
      }
      for (const record of site.userData.parts.filter(part => ['maintenance-deck', 'gallery-edge-girder'].includes(part.role))) {
        assert.ok(!intersectsSolid(parts.get(`${prefix}-vent-cap`), parts.get(record.id)), `${label}: vent pierces ${record.id}`);
        assert.ok(!intersectsSolid(parts.get(`${prefix}-cap`), parts.get(record.id)), `${label}: cap pierces ${record.id}`);
        for (const rung of site.userData.parts.filter(part => part.id.startsWith(`${prefix}-rung-`)))
          assert.ok(!intersectsSolid(parts.get(rung.id), parts.get(record.id)), `${label}: ladder exit ${rung.id} blocked by ${record.id}`);
      }
      for (const rail of site.userData.parts.filter(part => part.id.startsWith(`${prefix}-ladder-return-`))) {
        for (const obstacle of site.userData.parts.filter(part => part.id.startsWith('gallery-link-rail-') ||
          part.id.startsWith('gallery-link-post-')))
          assert.ok(!intersectsSolid(parts.get(rail.id), parts.get(obstacle.id)), `${label}: ladder guardrail blocks ${obstacle.id}`);
      }
    }
    const barriers = site.userData.parts.filter(part => ['gallery-handrail', 'gallery-rail-post',
      'landing-handrail', 'landing-handrail-post'].includes(part.role));
    for (let index = 1; index < profile.bulk.layout.silos.length; index++) {
      const a = profile.bulk.layout.silos[index - 1], b = profile.bulk.layout.silos[index];
      for (let sample = 0; sample <= 24; sample++) {
        const x = a[0] + (b[0] - a[0]) * sample / 24, z = a[1] + (b[1] - a[1]) * sample / 24;
        assert.ok(contains(parts.get(`gallery-link-${index}`), new THREE.Vector3(x, profile.bulk.galleryY, z)));
        for (const barrier of barriers) for (const y of [site.userData.gallery.deckTop + .05, site.userData.gallery.handrailY])
          assert.ok(!contains(parts.get(barrier.id), new THREE.Vector3(x, y, z)), `${label}: ${barrier.id} blocks ordered walkway`);
      }
    }
    for (const [index, name] of ['west', 'east'].entries()) {
      close(parts.get(`${name}-office-shell`).bounds.getCenter(new THREE.Vector3()).z, profile.bulk.layout.officeZ[index]);
    }
    for (const [index, fixture] of site.userData.facadeFixtures.entries()) {
      const office = parts.get(`${fixture.position[0] < 0 ? 'west' : 'east'}-office-shell`);
      close(parts.get(`facade-${index}`).bounds.min.z, office.bounds.max.z);
    }
    for (let index = 0; index < 2; index++) {
      const pad = parts.get(`roof-fixture-${index}:roof-contact-pad`).bounds;
      for (const x of [pad.min.x, pad.max.x]) for (const z of [pad.min.z, pad.max.z])
        assert.ok(contains(parts.get('west-office-roof'), new THREE.Vector3(x, pad.min.y, z)));
    }
    return { ...costs(site), contacts: site.userData.contacts.length, bounds: site.userData.bounds };
  } finally { site.dispose(); loader.dispose(); }
}

test('v2 independent staggered, paired and three-silo fixtures have actual grounded and clear geometry in both tiers', () => {
  for (const profile of layoutProfiles) for (const detail of [false, true]) verifyExpanded(profile, detail);
});

test('delivered actual bulk profiles satisfy the same geometry/contact/clearance budgets in both tiers', t => {
  for (const profile of [deliveredSines, deliveredOdesa, deliveredAinSokhna]) for (const detail of [false, true]) {
    assert.equal(profile.schemaVersion, 2, `${profile.portId} has not delivered v2`);
    t.diagnostic(`${profile.portId} ${detail ? 'detailed' : 'coarse'} ${JSON.stringify(verifyExpanded(profile, detail))}`);
  }
});

test('v2 height/position boundary fixtures preserve real clearance and attachment budgets', () => {
  for (const [height, galleryY] of [[.65, 1.5], [1.19, 1.87]]) {
    const profile = expanded(legacy('port-sines', [height, height, height, height], galleryY, .4, .29),
      [[-.95, -.65], [-.4, -.65], [.15, -.65], [.7, -.65]], [.26, -.25]);
    for (const detail of [false, true]) verifyExpanded(profile, detail);
  }
});

test('malformed v2 and overlapping ordered paths fail explicitly before allocating resources', () => {
  const fail = class { constructor() { assert.fail('resources allocated before validation'); } };
  const guarded = { ...THREE, Group: fail, BufferGeometry: fail, BoxGeometry: fail };
  const base = layoutProfiles[1];
  for (const changes of [
    { layout: undefined },
    { siloHeights: [.9, .9, .9] },
    { layout: { ...base.bulk.layout, silos: [[-.96, -.65], [-.39, -.65], [-.39, -.12], [-.92, -.12]] } },
    { layout: { ...base.bulk.layout, officeZ: [.47, -.30] } },
    { layout: { ...base.bulk.layout, silos: [[-.92, -.65], [-.39, -.12], [-.39, -.65], [-.92, -.12]] } },
    { layout: { ...base.bulk.layout, silos: [[-.92, -.65], [.14, -.65], [-.39, -.65], [.67, -.65]] } },
  ]) {
    const profile = freeze({ ...structuredClone(base), bulk: { ...structuredClone(base.bulk), ...changes } });
    assert.throws(() => bulkTerminalSite(guarded, profile), /layout|Silo|Office|Gallery/i);
  }
  const mutablePair = { ...structuredClone(base), bulk: { ...structuredClone(base.bulk),
    layout: { silos: base.bulk.layout.silos.map(pair => [...pair]), officeZ: base.bulk.layout.officeZ } } };
  Object.freeze(mutablePair.bulk.layout.silos); Object.freeze(mutablePair.bulk.layout);
  Object.freeze(mutablePair.bulk); Object.freeze(mutablePair);
  assert.throws(() => bulkTerminalSite(guarded, mutablePair), /immutable/);
});

function roadLightCollisions(profiles) {
  const collisions = [];
  for (const detail of [false, true]) for (const lampX of [-1.52, -.55, .55, 1.52]) {
    const lamp = industrialLights(THREE, [{
      kind: 'road', position: [lampX, .14, -.84], height: .5825,
      rotation: lampX < 0 ? Math.PI / 2 : -Math.PI / 2,
    }], { detail }), lampParts = inspectParts(lamp);
    try {
      for (const profile of profiles) {
        const site = bulkTerminalSite(THREE, profile, { detail }), siteParts = inspectParts(site);
        try {
          for (const [id, part] of siteParts) for (const [lampPartId, lampPart] of lampParts) {
            if (!intersectsSolid(part, lampPart)) continue;
            const siloIndex = Number(id.match(/^silo-(\d+)-/)?.[1]);
            collisions.push({ portId: profile.portId, detail, sitePart: id,
              silo: Number.isFinite(siloIndex) ? profile.bulk.layout.silos[siloIndex] : undefined,
              lamp: [lampX, .14, -.84], lampPart: lampPartId });
          }
        } finally { site.dispose(); }
      }
    } finally {
      for (const resource of resources(lamp)) resource.dispose();
    }
  }
  return collisions;
}

test('independent light-clear paired fixture retains actual contacts, access and both-tier costs', t => {
  for (const detail of [false, true])
    t.diagnostic(`Paired fixture ${detail ? 'detailed' : 'coarse'} ${JSON.stringify(verifyExpanded(lightClearPairedFixture, detail))}`);
  assert.deepEqual(roadLightCollisions([lightClearPairedFixture]), []);
});

test('delivered layouts clear the actual unchanged road-light pole, arm and head volumes in both tiers', () => {
  const collisions = roadLightCollisions([deliveredSines, deliveredOdesa, deliveredAinSokhna]);
  assert.equal(collisions.length, 0, `Real fixed road-light collisions:\n${JSON.stringify(collisions, null, 2)}`);
});
