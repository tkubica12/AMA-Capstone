import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createRequire, registerHooks } from 'node:module';
import { pathToFileURL } from 'node:url';
import { readFile } from 'node:fs/promises';
import { portSpatialProfile } from '../src/port-profiles.mjs';
import {
  VESSEL_PROFILES, SHIPMENT_VESSEL_PROFILES, VESSEL_PREVIEW_ENVELOPE, VESSEL_BOUNDS,
  VESSEL_DRAFT, VESSEL_MODEL_SCALE, VESSEL_MODEL_LIFT, vesselWorkingFrame,
  vesselProfile, vesselProfileForShipment, vesselProfileForPort, PORT_VESSEL_PROFILES, vesselProfileContract, clearsQuays,
} from '../src/vessel-contract.mjs';

const require = createRequire(new URL('../../../tools/ui-framework-tools/package.json', import.meta.url));
const threeUrl = pathToFileURL(require.resolve('three')).href.replace('three.cjs', 'three.module.js');
registerHooks({
  resolve(specifier, context, next) {
    if (specifier === 'three') return { url: threeUrl, shortCircuit: true };
    if (specifier.startsWith('./vendor/')) {
      const path = specifier.endsWith('BufferGeometryUtils.js') ? 'utils/BufferGeometryUtils.js' :
        specifier.endsWith('Reflector.js') ? 'objects/Reflector.js' : specifier.slice(9);
      return { url: new URL(`../examples/jsm/${path}`, threeUrl).href, shortCircuit: true };
    }
    return next(specifier, context);
  },
});
const THREE = await import(threeUrl);
const { vessel, portModel, SpatialViewport } = await import('../src/world.mjs');
const { MiniatureViews } = await import('../src/miniatures.mjs');
const { applyVesselProfile } = await import('../src/hero-vessel.mjs');
const scene = JSON.parse(await readFile(new URL('../../../.design-workbench/projects/carbon-harbor/scene/scene.json', import.meta.url)));
const ids = Object.keys(VESSEL_PROFILES);
const near = (actual, expected, epsilon = 2e-7) => assert.ok(Math.abs(actual - expected) < epsilon, `${actual} != ${expected}`);
const create = (id, loading = false) => applyVesselProfile(vessel(undefined, { loading }), id);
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
const matrixAt = (mesh, index) => {
  const matrix = new THREE.Matrix4(); mesh.getMatrixAt(index, matrix); return matrix;
};
const localBounds = (mesh, index) => {
  mesh.geometry.computeBoundingBox();
  return mesh.geometry.boundingBox.clone().applyMatrix4(index === undefined ? mesh.matrix : matrixAt(mesh, index));
};
const fingerprint = model => {
  const hash = createHash('sha256');
  model.traverse(object => {
    object.updateMatrix();
    hash.update(JSON.stringify([object.type, object.name, object.matrix.elements]));
    if (object.isInstancedMesh) {
      hash.update(String(object.count));
      hash.update(Buffer.from(object.instanceMatrix.array.buffer));
    }
    if (object.geometry) {
      for (const attribute of Object.values(object.geometry.attributes)) hash.update(Buffer.from(attribute.array.buffer));
      if (object.geometry.index) hash.update(Buffer.from(object.geometry.index.array.buffer));
    }
  });
  return hash.digest('hex');
};
const census = model => {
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

test('named profiles and shipment mapping are deterministic, frozen, illustrative and independent of business tonnage', () => {
  assert.deepEqual(Object.keys(SHIPMENT_VESSEL_PROFILES), ['shipment-026', 'shipment-031', 'shipment-034']);
  assert.equal(new Set(Object.values(SHIPMENT_VESSEL_PROFILES)).size, 3);
  assert.deepEqual(Object.keys(VESSEL_PROFILES), ['geared-bulker', 'twin-crane-trader', 'short-sea-coaster']);
  assert.deepEqual(Object.values(VESSEL_PROFILES).map(profile => profile.iconAzimuth), [-.9, .95, -1.35]);
  for (const [shipment, id] of Object.entries(SHIPMENT_VESSEL_PROFILES)) {
    const profile = vesselProfileForShipment(shipment), contract = vesselProfileContract(id);
    assert.equal(profile, vesselProfile(id)); assert.equal(contract, vesselProfileContract(id));
    assert.equal(contract.illustrative, true);
    assert.match(contract.qualification, /not establish a surveyed vessel, cargo capacity or live position/);
    assert.equal(contract.placementDraft, VESSEL_DRAFT);
    assert.equal(profile.scale.every(value => value > 0 && value <= 1), true);
    assert.equal('massTonnes' in profile, false);
    assert.throws(() => { profile.hatches[0].length = 3; }, TypeError);
    assert.throws(() => { contract.attachments.receivingHatchModel[2] = 100; }, TypeError);
    assert.ok(contract.loading.receivingHatchIndex >= 0);
  }
  assert.throws(() => vesselProfile('toString'), /Unknown/);
  assert.throws(() => vesselProfileForShipment('unknown'), /Unmapped/);
});

test('all real port consumers preserve size, waterline and transformed loading contact at both detail tiers', () => {
  assert.deepEqual(Object.keys(PORT_VESSEL_PROFILES).sort(), scene.ports.map(port => port.id).sort());
  assert.throws(() => vesselProfileForPort('constructor'), /Unmapped/);
  for (const port of scene.ports) for (const detail of [false, true]) {
    const placement = { scale: 1.4, rotation: .3, boatRotation: Math.PI / 2, berth: [0, 2.08] };
    const before = structuredClone(placement);
    const model = portModel(port, placement, { detail, vesselDetail: detail });
    try {
      const berth = model.userData.berth, inner = berth.children[0], profile = vesselProfileForPort(port.id);
      model.updateMatrixWorld(true);
      assert.deepEqual(placement, before, 'Consumer must not change its canonical placement');
      near(model.scale.x, placement.scale * portSpatialProfile(port.id).localScale);
      assert.equal(berth.userData.vesselProfile.profileId, profile.id);
      assert.equal(Boolean(berth.getObjectByName('hero-hull-topsides')), detail);
      near(new THREE.Vector3(0, VESSEL_DRAFT, 0).applyMatrix4(inner.matrixWorld).y, 0);
      if (detail) assert.equal(model.getObjectByName('hero-crane-houses')?.count ?? 0, profile.cranes.length);
      if (model.userData.bulkTransfer) {
        const hatch = new THREE.Vector3(...vesselWorkingFrame(detail).receivingHatch)
          .applyMatrix4(inner.matrix).applyMatrix4(berth.matrix);
        hatch.toArray().forEach((value, axis) => near(value, model.userData.bulkTransfer.hatch[axis]));
        const outlet = new THREE.Vector3(...model.userData.bulkTransfer.outlet).applyMatrix4(model.matrixWorld);
        const hits = new THREE.Raycaster(outlet.clone().add(new THREE.Vector3(0, -.002, 0)), new THREE.Vector3(0, -1, 0))
          .intersectObject(berth, true);
        assert.equal(hits[0]?.object.name, 'receiving-cargo', `${port.id}: the real outlet discharges into the open receiving hold`);
      }
    } finally { release(model); }
  }
});

test('simulation profile switches preserve its outer marker and release only the replaced body once', () => {
  const outer = new THREE.Group(), halo = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial());
  outer.position.set(3, 4, 5); outer.rotation.y = .4; outer.scale.setScalar(1.25); outer.add(halo); outer.updateMatrix();
  const initialMatrix = outer.matrix.clone();
  const viewport = Object.assign(Object.create(SpatialViewport.prototype), {
    source: scene, ship: outer, shipBody: create('geared-bulker'), routes: new THREE.Group(),
    curves: new Map([['route-026', {}], ['route-031', {}]]),
    metrics: { geometryDisposed: 0, materialDisposed: 0 }, invalidate() {},
  });
  outer.add(viewport.shipBody);
  const disposed = new Map();
  for (const set of Object.values(resources(viewport.shipBody))) for (const resource of set) {
    disposed.set(resource, 0); resource.addEventListener('dispose', () => disposed.set(resource, disposed.get(resource) + 1));
  }
  let haloDisposals = 0;
  halo.geometry.addEventListener('dispose', () => haloDisposals++);
  halo.material.addEventListener('dispose', () => haloDisposals++);
  const select = (selectedId, timeline = 'simulation') =>
    viewport.setContext({ mode: 'work', timeline, paused: true, time: 0, layer: 'trade', selectedId });
  try {
    select('shipment-031');
    assert.equal(viewport.shipBody.userData.vesselProfile.profileId, 'twin-crane-trader');
    assert.ok([...disposed.values()].every(count => count === 1));
    assert.ok(viewport.metrics.geometryDisposed > 0 && viewport.metrics.materialDisposed > 0);
    assert.equal(viewport.ship, outer); assert.equal(halo.parent, outer); assert.equal(haloDisposals, 0);
    outer.updateMatrix(); assert.deepEqual(outer.matrix.elements, initialMatrix.elements);
    assert.equal(outer.visible, true); assert.equal(outer.userData.entityId, 'shipment-031');
    const body = viewport.shipBody;
    select(scene.syntheticFixtures.shipments.find(item => item.id === 'shipment-031').vesselId);
    assert.equal(viewport.shipBody, body, 'Aliases must not allocate another body');
    select('port-sines');
    assert.equal(outer.userData.entityId, null); assert.equal(outer.visible, false);
    assert.equal(viewport.shipBody, body, 'Ambiguous linked ports must not invent a shipment');
    select('shipment-034');
    assert.equal(viewport.shipBody.userData.vesselProfile.profileId, 'short-sea-coaster');
    assert.equal(viewport.canSimulate('shipment-034'), false); assert.equal(outer.visible, false);
    select('shipment-026', 'evidence');
    assert.equal(viewport.shipBody.userData.vesselProfile.profileId, 'geared-bulker'); assert.equal(outer.visible, false);
    assert.equal(haloDisposals, 0); assert.ok([...disposed.values()].every(count => count === 1));
  } finally { release(outer); }
});

test('actual miniature scenes use common vessel framing and matching port/ground scales', () => {
  const previews = Object.assign(Object.create(MiniatureViews.prototype), {
    source: scene, placements: scene.ports.map(() => ({ scale: 1, rotation: 0, boatRotation: Math.PI / 2, berth: [0, 2.08] })),
    scenes: new Map(), environment: { texture: null },
  });
  try {
    const vessels = scene.syntheticFixtures.shipments.map(ship => previews.sceneFor('vessel', ship.id));
    for (const [index, entry] of vessels.entries()) {
      near(entry.radius, vessels[0].radius);
      assert.deepEqual(entry.target.toArray(), vessels[0].target.toArray());
      assert.equal(entry.model.userData.vesselProfile.profileId, vesselProfileForShipment(scene.syntheticFixtures.shipments[index].id).id);
    }
    for (const port of scene.ports) {
      const entry = previews.sceneFor('port', port.id);
      const ground = entry.scene.children.find(child => child.userData.spatialProfile);
      const scale = portSpatialProfile(port.id).localScale;
      near(entry.model.scale.x, scale); near(ground.scale.x, scale); near(ground.position.y, .055 * (1 - scale));
      near(ground.position.y + .195 * scale, entry.model.position.y + .14 * scale, 1e-10);
    }
  } finally {
    for (const entry of previews.scenes.values()) {
      entry.reflection.dispose(); entry.sun.shadow.dispose(); release(entry.scene);
    }
  }
});

test('profiles change physical length, beam and meaningful equipment counts, not just color or tessellation', t => {
  const expected = [
    { scale: [1, 1, 1], holds: 4, cranes: 4 },
    { scale: [.86, .94, .79], holds: 3, cranes: 2 },
    { scale: [.7, .83, .6], holds: 2, cranes: 0 },
  ], dimensions = [];
  for (const [index, id] of ids.entries()) {
    const model = create(id), second = create(id), group = model.children[0], recipe = expected[index];
    try {
      assert.equal(fingerprint(model), fingerprint(second));
      assert.equal(applyVesselProfile(model, id), model, 'Repeated decoration is idempotent');
      assert.equal(fingerprint(model), fingerprint(second));
      model.updateMatrixWorld(true);
      const size = new THREE.Box3().setFromObject(model).getSize(new THREE.Vector3());
      dimensions.push(size);
      assert.equal(model.userData.vesselProfile.hatchCount, recipe.holds);
      assert.equal(model.getObjectByName('hero-hatch-covers').count, recipe.holds * 2);
      assert.equal(model.getObjectByName('hero-hatch-coamings').count, recipe.holds * 4);
      assert.equal(model.getObjectByName('hero-crane-pedestals')?.count ?? 0, recipe.cranes);
      assert.equal(model.getObjectByName('hero-crane-booms')?.count ?? 0, recipe.cranes);
      group.scale.toArray().forEach((value, axis) => near(value, VESSEL_MODEL_SCALE[axis] * recipe.scale[axis]));
      const declared = vesselProfileContract(id).modelBounds;
      assert.ok(new THREE.Box3(new THREE.Vector3(...declared.min), new THREE.Vector3(...declared.max))
        .expandByScalar(2e-7).containsBox(new THREE.Box3().setFromObject(model)));
      t.diagnostic(`${id}: length ${size.z.toFixed(4)}, beam ${size.x.toFixed(4)}, height ${size.y.toFixed(4)}; ${recipe.holds} hatch bays / ${recipe.cranes} cranes`);
    } finally { release(model); release(second); }
  }
  for (let index = 1; index < dimensions.length; index++) {
    assert.ok(dimensions[index].z <= dimensions[index - 1].z * .8);
    assert.ok(dimensions[index].x <= dimensions[index - 1].x * .87);
  }
});

test('coaming feet, hatch lids, ribs, cabin and retained supports meet real deck or bearing geometry', () => {
  for (const id of ids) {
    const model = create(id), group = model.children[0];
    try {
      model.updateMatrixWorld(true);
      const coamings = model.getObjectByName('hero-hatch-coamings'), lids = model.getObjectByName('hero-hatch-covers');
      const ribs = model.getObjectByName('hero-hatch-stiffeners'), plate = model.getObjectByName('hero-profile-working-deck');
      const cabin = model.getObjectByName('hero-cabin-lower'), deckY = vesselWorkingFrame(true).deckY;
      assert.equal(plate.geometry, coamings.geometry, 'The working plate reuses the unit box without a new resource');
      near(localBounds(plate).max.y, deckY); near(localBounds(cabin).min.y, deckY);
      for (let index = 0; index < coamings.count; index++) {
        const bounds = localBounds(coamings, index), center = bounds.getCenter(new THREE.Vector3());
        near(bounds.min.y, deckY);
        const origin = new THREE.Vector3(center.x, deckY + .001, center.z).applyMatrix4(group.matrixWorld);
        const ray = new THREE.Raycaster(origin, new THREE.Vector3(0, -1, 0));
        const hit = ray.intersectObject(plate)[0];
        assert.ok(hit, 'Each coaming bears on an actual deck triangle');
        near(group.worldToLocal(hit.point.clone()).y, deckY);
        const lid = localBounds(lids, Math.floor(index / 4) * 2);
        assert.ok(lid.min.y <= bounds.max.y && lid.max.y > bounds.max.y);
      }
      for (let index = 0; index < ribs.count; index++)
        near(localBounds(ribs, index).min.y, localBounds(lids, Math.floor(index / 2)).max.y);
      const pedestals = model.getObjectByName('hero-crane-pedestals'), houses = model.getObjectByName('hero-crane-houses');
      for (let index = 0; index < (pedestals?.count ?? 0); index++) {
        const matrix = matrixAt(pedestals, index), foot = new THREE.Vector3(0, -.5, 0).applyMatrix4(matrix);
        const head = new THREE.Vector3(0, .5, 0).applyMatrix4(matrix);
        near(foot.y, deckY); near(head.y, localBounds(houses, index).min.y);
        const origin = foot.clone().add(new THREE.Vector3(0, .01, 0)).applyMatrix4(group.matrixWorld);
        const hit = new THREE.Raycaster(origin, new THREE.Vector3(0, -1, 0)).intersectObject(model.getObjectByName('hero-main-deck-plating'))[0];
        assert.ok(hit, 'Every staggered crane pedestal bears on the actual side-deck plate');
        near(group.worldToLocal(hit.point.clone()).y, foot.y);
      }
      const bridges = model.getObjectByName('hero-cabin-decks-and-rails');
      for (const [strut, wing] of [[7, 2], [13, 8]]) {
        const matrix = matrixAt(bridges, strut);
        const foot = new THREE.Vector3(0, -.5, 0).applyMatrix4(matrix), head = new THREE.Vector3(0, .5, 0).applyMatrix4(matrix);
        near(foot.y, localBounds(bridges, 0).max.y); near(head.y, localBounds(bridges, wing).min.y);
      }
      const boats = model.getObjectByName('hero-lifeboats'), cradles = model.getObjectByName('hero-lifeboat-cradles');
      for (let index = 0; index < cradles.count; index++) {
        const bounds = localBounds(cradles, index), center = bounds.getCenter(new THREE.Vector3());
        near(bounds.min.y, deckY);
        const origin = new THREE.Vector3(center.x, .6, center.z).applyMatrix4(group.matrixWorld), original = boats.material.side;
        boats.material.side = THREE.DoubleSide;
        const hits = new THREE.Raycaster(origin, new THREE.Vector3(0, -1, 0)).intersectObject(boats)
          .filter(hit => hit.instanceId === Math.floor(index / 2));
        boats.material.side = original;
        assert.ok(hits.length >= 2);
        const bottom = Math.min(...hits.map(hit => group.worldToLocal(hit.point.clone()).y));
        assert.ok(bottom <= bounds.max.y && bottom > bounds.max.y - .008);
      }
    } finally { release(model); }
  }
});

test('all profile waterlines stay immersed, hull normals stay outward and geometry remains finite', () => {
  for (const id of ids) for (const loading of [false, true]) {
    const model = create(id, loading), group = model.children[0], contract = vesselProfileContract(id);
    try {
      model.position.y = -contract.placementDraft; model.updateMatrixWorld(true);
      const stripe = new THREE.Box3().setFromObject(model.getObjectByName('hero-hull-boot-topping'));
      assert.ok(stripe.min.y < 0 && stripe.max.y > 0, 'Boot topping must actually straddle the rendered sea');
      near(group.localToWorld(new THREE.Vector3(0, contract.waterlineLocalY, 0)).y, 0);
      near(new THREE.Box3().setFromObject(model).min.y, -contract.submergedDepth);
      model.traverse(object => {
        if (!object.isMesh) return;
        assert.ok(object.matrixWorld.determinant() > 0, 'No reflected or singular transforms');
        const { position, normal } = object.geometry.attributes;
        assert.ok(position.array.every(Number.isFinite)); assert.ok(normal.array.every(Number.isFinite));
        for (let vertex = 0; vertex < normal.count; vertex++) {
          const length = Math.hypot(normal.getX(vertex), normal.getY(vertex), normal.getZ(vertex));
          assert.ok(length > .99 && length < 1.01);
        }
      });
      const hull = model.getObjectByName('hero-hull-topsides').geometry;
      for (let vertex = 0; vertex < hull.attributes.normal.count; vertex++) {
        const p = new THREE.Vector3().fromBufferAttribute(hull.attributes.position, vertex);
        const n = new THREE.Vector3().fromBufferAttribute(hull.attributes.normal, vertex);
        assert.ok(n.x * p.x + n.z * (p.z - .175) > 0, 'Hull side normals face away from the centerline');
      }
    } finally { release(model); }
  }
});

test('loading omits exactly the receiving hatch cover and preserves a clear discharge ray to real cargo', () => {
  for (const id of ids) {
    const model = create(id, true), group = model.children[0], contract = vesselProfileContract(id);
    try {
      model.updateMatrixWorld(true);
      assert.equal(model.getObjectByName('hero-profile-working-deck'), undefined);
      assert.ok(model.getObjectByName('working-deck'));
      assert.equal(model.getObjectByName('hero-hatch-covers').count, contract.loading.closedHatchCount * 2);
      const local = new THREE.Vector3(...contract.attachments.receivingHatchLocal);
      const position = local.clone().applyMatrix4(group.matrixWorld);
      position.toArray().forEach((value, axis) => near(value, contract.attachments.receivingHatchModel[axis]));
      const ray = new THREE.Raycaster(position.clone().add(new THREE.Vector3(0, .5, 0)), new THREE.Vector3(0, -1, 0));
      const hits = ray.intersectObject(model, true);
      assert.ok(hits.length > 0);
      assert.equal(hits[0].object.name, 'receiving-cargo', 'No hatch, jib, deck slab or support may block the loading axis');
      near(model.getObjectByName('receiving-hold').scale.z, contract.loading.receivingLengthScale);
      for (const x of [-.16, .16]) for (const z of [-.065, .065]) {
        const probe = new THREE.Vector3(x, .9, local.z + z * contract.loading.receivingLengthScale).applyMatrix4(group.matrixWorld);
        const hits = new THREE.Raycaster(probe, new THREE.Vector3(0, -1, 0)).intersectObject(model, true);
        assert.equal(hits[0]?.object.name, 'receiving-cargo', 'The real deck opening spans the entire extended receiving bay');
      }
      const coamings = model.getObjectByName('hero-hatch-coamings');
      const receivingZ = local.z, opening = contract.loading.clearApertureLocal;
      for (let index = 0; index < coamings.count; index++) {
        const bounds = localBounds(coamings, index);
        assert.ok(bounds.max.z <= opening.z[0] || bounds.min.z >= opening.z[1] ||
          bounds.max.x <= opening.x[0] || bounds.min.x >= opening.x[1], `Coaming intrudes into receiving hatch ${receivingZ}`);
      }
    } finally { release(model); }
  }
});

test('mooring sockets remain on actual bitts, with scaled model sockets matching rotated berth placement', () => {
  for (const id of ids) {
    const model = create(id), group = model.children[0], contract = vesselProfileContract(id);
    try {
      model.position.set(.12, -.14, 2.08); model.rotation.y = Math.PI * 1.5; model.updateMatrixWorld(true);
      const bitts = model.getObjectByName('hero-mooring-bitt-bars');
      for (const socket of contract.attachments.moorings) {
        const local = new THREE.Vector3(...socket.local);
        assert.ok(Array.from({ length: bitts.count }, (_, index) => localBounds(bitts, index))
          .some(bounds => bounds.expandByScalar(2e-7).containsPoint(local)));
        const actual = local.clone().applyMatrix4(group.matrixWorld);
        const expected = new THREE.Vector3(...socket.model).applyMatrix4(model.matrixWorld);
        near(actual.distanceTo(expected), 0);
      }
      assert.ok(clearsQuays(model.rotation.y, [model.position.x, model.position.z]));
      const { left, right, stern, bow } = contract.bounds;
      assert.ok(left >= VESSEL_BOUNDS.left && right <= VESSEL_BOUNDS.right && stern >= VESSEL_BOUNDS.stern && bow <= VESSEL_BOUNDS.bow);
      const hull = new THREE.Box3().setFromObject(model.getObjectByName('hero-hull-topsides'));
      assert.ok(hull.max.z < model.position.z + .4 && hull.min.z > 1.5, 'Profile remains outside the working quay');
    } finally { release(model); }
  }
});

test('one common native preview fit preserves silhouette size and meaningful hatch area', t => {
  const envelope = new THREE.Box3(new THREE.Vector3(...VESSEL_PREVIEW_ENVELOPE.min), new THREE.Vector3(...VESSEL_PREVIEW_ENVELOPE.max));
  const sphere = envelope.getBoundingSphere(new THREE.Sphere()), theta = -.9;
  // Native CSS canvas dimensions: 72px register card minus borders, and the 287px inspector.
  // Camera math matches miniatures.mjs; DPR 2 doubles these projected pixel footprints.
  for (const [name, width, height] of [['register', 70, 78], ['inspector', 287, 180]]) {
    const camera = new THREE.PerspectiveCamera(34, width / height, .05, 500);
    const halfAngle = Math.atan(Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2) * Math.min(1, camera.aspect));
    const distance = sphere.radius / Math.sin(halfAngle) * 1.04;
    camera.position.set(sphere.center.x + Math.sin(theta) * distance * .84, sphere.center.y + distance * .54,
      sphere.center.z + Math.cos(theta) * distance * .84);
    camera.lookAt(sphere.center); camera.updateMatrixWorld();
    const corners = [];
    for (const x of [envelope.min.x, envelope.max.x]) for (const y of [envelope.min.y, envelope.max.y]) for (const z of [envelope.min.z, envelope.max.z])
      corners.push(new THREE.Vector3(x, y, z).project(camera));
    camera.zoom = Math.min(2, .87 / Math.max(...corners.flatMap(point => [Math.abs(point.x), Math.abs(point.y)])));
    camera.updateProjectionMatrix();
    const projected = points => {
      const pixels = points.map(point => point.project(camera));
      return [Math.max(...pixels.map(p => p.x)) - Math.min(...pixels.map(p => p.x)),
        Math.max(...pixels.map(p => p.y)) - Math.min(...pixels.map(p => p.y))].map((value, axis) => value * [width, height][axis] / 2);
    };
    let previousLength = Infinity;
    for (const id of ids) {
      const model = create(id), group = model.children[0];
      try {
        model.position.y = -VESSEL_DRAFT; model.updateMatrixWorld(true);
        assert.ok(envelope.containsBox(new THREE.Box3().setFromObject(model)));
        const hull = model.getObjectByName('hero-hull-topsides').geometry;
        hull.computeBoundingBox();
        const length = projected([new THREE.Vector3(0, .2, hull.boundingBox.min.z), new THREE.Vector3(0, .2, hull.boundingBox.max.z)]
          .map(point => point.applyMatrix4(group.matrixWorld)))[0];
        assert.ok(length < previousLength * .81); previousLength = length;
        const covers = model.getObjectByName('hero-hatch-covers');
        for (let index = 0; index < covers.count; index += 2) {
          const bounds = localBounds(covers, index).union(localBounds(covers, index + 1)), corners = [];
          for (const x of [bounds.min.x, bounds.max.x]) for (const z of [bounds.min.z, bounds.max.z])
            corners.push(new THREE.Vector3(x, bounds.max.y, z).applyMatrix4(group.matrixWorld));
          const pixels = projected(corners);
          assert.ok(pixels[0] >= 4 && pixels[1] >= 3, `${name} ${id} bay ${index / 2}: meaningful hatch structure, not a subpixel fitting`);
        }
        t.diagnostic(`${name} ${id}: projected centerline span ${length.toFixed(2)} CSS px; common fit, CPU projection only (not visibility or visual approval)`);
      } finally { release(model); }
    }
  }
});

test('profile resource costs remain bounded and disposal never releases live shared geometry', t => {
  for (const loading of [false, true]) {
    const baseline = vessel(undefined, { loading }), base = census(baseline); release(baseline);
    for (const id of ids) {
      const model = vessel(undefined, { loading }), original = resources(model), events = new Map();
      for (const resource of Object.values(original).flatMap(set => [...set])) {
        events.set(resource, 0); resource.addEventListener('dispose', () => events.set(resource, events.get(resource) + 1));
      }
      applyVesselProfile(model, id);
      const live = resources(model), actual = census(model);
      for (const resource of Object.values(live).flatMap(set => [...set])) {
        if (!events.has(resource)) {
          events.set(resource, 0); resource.addEventListener('dispose', () => events.set(resource, events.get(resource) + 1));
        }
        assert.equal(events.get(resource), 0);
      }
      assert.ok(actual.meshes <= base.meshes + Number(!loading));
      assert.ok(actual.triangles <= base.triangles + (loading ? 0 : 12));
      assert.ok(actual.geometries <= base.geometries && actual.materials <= base.materials);
      assert.ok(actual.geometryBytes <= base.geometryBytes && actual.instanceBytes <= base.instanceBytes);
      const other = create(id, loading), otherEvents = new Map();
      for (const resource of Object.values(resources(other)).flatMap(set => [...set])) {
        otherEvents.set(resource, 0); resource.addEventListener('dispose', () => otherEvents.set(resource, otherEvents.get(resource) + 1));
      }
      release(model);
      assert.ok([...events.values()].every(count => count === 1));
      assert.ok([...otherEvents.values()].every(count => count === 0));
      release(other);
      assert.ok([...otherEvents.values()].every(count => count === 1));
      t.diagnostic(`${id} loading=${loading}: ${JSON.stringify(actual)}; delta ${JSON.stringify(Object.fromEntries(Object.keys(actual).map(key => [key, actual[key] - base[key]])))}`);
    }
  }
});

test('coarse opt-in and invalid re-profiling fail explicitly without changing the original model', () => {
  const coarse = vessel(undefined, { detail: false }), model = create(ids[0]);
  try {
    const before = fingerprint(coarse);
    assert.throws(() => applyVesselProfile(coarse, ids[1]), /complete detailed vessel/);
    assert.equal(fingerprint(coarse), before);
    assert.deepEqual(coarse.children[0].scale.toArray(), VESSEL_MODEL_SCALE);
    assert.equal(coarse.children[0].position.y, VESSEL_MODEL_LIFT);
    const detailed = fingerprint(model);
    assert.throws(() => applyVesselProfile(model, ids[1]), /cannot be replaced/);
    assert.equal(fingerprint(model), detailed);
  } finally { release(coarse); release(model); }
});
