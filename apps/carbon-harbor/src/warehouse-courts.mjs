import { landsideBuildings } from './landside-buildings.mjs';
import { facadeFixtures } from './facade-fixtures.mjs';
import { utilitySkids } from './utility-skids.mjs';

const PALETTE = {
  paving: { color: '#696d63', roughness: .94, metalness: 0 },
  recess: { color: '#333e3c', roughness: .93, metalness: .05 },
  steel: { color: '#62716e', roughness: .77, metalness: .35 },
  paint: { color: '#b6b49b', roughness: .9, metalness: 0 },
};
const LIMITS = { drawObjectsPerCourt: 20, trianglesPerCourtExcludingFacades: 5000 };

function planCourt(fixture, detail) {
  const { width, depth, buildingWidth: w, buildingDepth: d, buildingHeight: h } = fixture;
  const front = -.35 + d / 2, facadeZ = front + .0005;
  const apronHalf = w / 2 + .04, apronEnd = depth / 2 - .18;
  const drainStart = apronEnd - .11, drainEnd = drainStart + .045;
  const skidX = width / 2 - .23, skidZ = .9;
  const batches = new Map(), parts = [], contacts = [];
  const addContact = (a, b, point, kind = 'bearing') => contacts.push({ a, b, point, kind });
  const prism = (id, role, material, x0, x1, profile) => {
    if (!batches.has(material)) batches.set(material, { positions: [], parts: [] });
    const batch = batches.get(material), start = batch.positions.length / 3;
    const vertices = [x0, x1].flatMap(x => profile.map(([z, y]) => [x, y, z].map(Math.fround)));
    const center = vertices.reduce((sum, vertex) => sum.map((value, axis) => value + vertex[axis] / vertices.length), [0, 0, 0]);
    const triangle = (a, b, c) => {
      const ab = b.map((v, i) => v - a[i]), ac = c.map((v, i) => v - a[i]);
      const normal = [ab[1] * ac[2] - ab[2] * ac[1], ab[2] * ac[0] - ab[0] * ac[2], ab[0] * ac[1] - ab[1] * ac[0]];
      if (!a.concat(b, c, normal).every(Number.isFinite) || Math.hypot(...normal) <= 1e-12)
        throw new RangeError('Warehouse court produces non-renderable geometry');
      if (normal.reduce((sum, v, i) => sum + v * (a[i] - center[i]), 0) < 0) [b, c] = [c, b];
      batch.positions.push(...a, ...b, ...c);
    };
    const n = profile.length;
    for (let i = 1; i < n - 1; i++) {
      triangle(vertices[0], vertices[i], vertices[i + 1]);
      triangle(vertices[n], vertices[n + i], vertices[n + i + 1]);
    }
    for (let i = 0; i < n; i++) {
      const next = (i + 1) % n;
      triangle(vertices[i], vertices[next], vertices[n + next]);
      triangle(vertices[i], vertices[n + next], vertices[n + i]);
    }
    const part = { id, role, material, vertexStart: start, vertexCount: batch.positions.length / 3 - start };
    parts.push(part); batch.parts.push(part);
    return id;
  };
  const box = (id, role, material, min, max) => prism(id, role, material, min[0], max[0],
    [[min[2], min[1]], [max[2], min[1]], [max[2], max[1]], [min[2], max[1]]]);
  const apron = prism('loading-apron', 'threshold-ramped-hardstanding', 'paving', -apronHalf, apronHalf,
    [[facadeZ, 0], [drainStart, 0], [drainStart, .005], [front + .075, .005]]);
  addContact(apron, 'foundation', [0, 0, (front + drainStart) / 2]);
  const entry = box('entry-lip', 'road-height-apron-entry', 'paving',
    [-apronHalf, 0, drainEnd], [apronHalf, .005, apronEnd]);
  addContact(entry, 'foundation', [0, 0, (drainEnd + apronEnd) / 2]);

  // The grate is seated in a real gap in the paving, not drawn over a solid slab.
  const floor = box('drain-invert', 'drain-channel-floor', 'recess',
    [-apronHalf, 0, drainStart], [apronHalf, .002, drainEnd]);
  addContact(floor, 'foundation', [0, 0, (drainStart + drainEnd) / 2]);
  for (const [side, z] of [['rear', drainStart], ['front', drainEnd - .006]]) {
    const rail = box(`drain-${side}-rail`, 'grate-bearing-rail', 'steel',
      [-apronHalf, .002, z], [apronHalf, .005, z + .006]);
    addContact(rail, floor, [0, .002, z + .003]);
    addContact(rail, side === 'rear' ? apron : entry, [0, .003, side === 'rear' ? drainStart : drainEnd]);
  }
  const grateCount = detail ? Math.ceil(w / .13) : Math.ceil(w / .26);
  for (let i = 0; i < grateCount; i++) {
    const x = -apronHalf + (i + .5) * apronHalf * 2 / grateCount;
    const grate = box(`drain-grate-${i}`, 'transverse-grate', 'steel',
      [x - .009, .003, drainStart], [x + .009, .005, drainEnd]);
    for (const [side, z] of [['rear', drainStart + .003], ['front', drainEnd - .003]])
      addContact(grate, `drain-${side}-rail`, [x, .004, z]);
  }
  const loadingBays = [];
  for (let bay = 0; bay < 5; bay++) {
    const x = w * (-.39 + bay * .195);
    const headerBottom = h - .064, revealFront = front + .044;
    const jambs = [];
    for (const [side, sign] of [['left', -1], ['right', 1]]) {
      const center = x + sign * .218;
      const jamb = box(`bay-${bay}-reveal-${side}`, 'loading-recess-jamb', 'paint',
        [center - .015, 0, front], [center + .015, headerBottom, revealFront]);
      addContact(jamb, 'foundation', [center, 0, front + .022]);
      addContact(jamb, 'building-front-wall', [center, headerBottom / 2, front], 'wall-bearing');
      jambs.push({ id: jamb, center });
    }
    const header = box(`bay-${bay}-hood`, 'loading-recess-header', 'steel',
      [x - .233, headerBottom, front], [x + .233, h - .032, revealFront]);
    for (const jamb of jambs) addContact(header, jamb.id, [jamb.center, headerBottom, front + .022]);
    addContact(header, 'building-front-wall', [x, headerBottom + .004, front], 'wall-bearing');
    // Meet the retained door's outer threshold face; the ramp remains below
    // the frozen .009-high working clearance, including at its near end.
    const threshold = prism(`bay-${bay}-threshold`, 'seated-loading-threshold', 'paving', x - .195, x + .195,
      [[facadeZ + .028, 0], [front + .08, 0], [front + .08, .005], [facadeZ + .028, .008]]);
    addContact(threshold, 'foundation', [x, 0, front + .05]);
    addContact(threshold, `facade-threshold-${bay * 2}`, [x, .004, facadeZ + .028], 'facade-bearing');
    addContact(threshold, apron, [x, .003, front + .08]);
    loadingBays.push({ bay, centerX: x, door: [x, 0, facadeZ],
      clear: { min: [x - .195, .009, front + .045], max: [x + .195, .28, front + .65] } });
    const stop = box(`bay-${bay}-headmark`, 'loading-bay-headmark', 'paint',
      [x - .17, .005, front + .108], [x + .17, .007, front + .122]);
    addContact(stop, apron, [x, .005, front + .115]);
  }
  for (let bay = 0; bay <= 5; bay++) {
    const x = w * (-.4875 + bay * .195);
    const line = box(`bay-boundary-${bay}`, 'loading-bay-separator', 'paint',
      [x - .007, .005, front + .115], [x + .007, .007, front + .65]);
    addContact(line, apron, [x, .005, front + .35]);
  }

  // An east-wall riser and a covered, grounded raceway physically feed the
  // retained cabinet. This side service route never crosses a loading bay.
  const riserZ = front - .12, racewayX = skidX - .16;
  const riser = box('service-riser', 'wall-service-riser', 'steel',
    [w / 2, 0, riserZ - .025], [w / 2 + .035, .16, riserZ + .025]);
  addContact(riser, 'building-east-wall', [w / 2, .08, riserZ], 'wall-bearing');
  addContact(riser, 'foundation', [w / 2 + .0175, 0, riserZ]);
  const lateral = box('service-raceway-lateral', 'covered-service-raceway', 'steel',
    [w / 2 + .035, 0, riserZ - .025], [racewayX + .05, .012, riserZ + .025]);
  addContact(lateral, riser, [w / 2 + .035, .006, riserZ]);
  addContact(lateral, 'foundation', [(w / 2 + .035 + racewayX + .05) / 2, 0, riserZ]);
  const longitudinal = box('service-raceway-longitudinal', 'covered-service-raceway', 'steel',
    [racewayX, 0, riserZ], [racewayX + .05, .012, skidZ - .14]);
  addContact(longitudinal, lateral, [racewayX + .025, .006, riserZ + Math.min(.012, (skidZ - .14 - riserZ) / 2)]);
  addContact(longitudinal, 'service-skid-plinth', [racewayX + .025, .006, skidZ - .14], 'service-feed');
  addContact(longitudinal, 'foundation', [racewayX + .025, 0, (riserZ + skidZ - .14) / 2]);
  const facades = loadingBays.flatMap(({ centerX }) => [
    { kind: 'loading-door', position: [centerX, 0, facadeZ], width: .39, height: .28 },
    { kind: 'window', position: [centerX, h - .1375, facadeZ], width: .34, height: .065 },
  ]);
  // Bridge the consumer's frozen .0005 mounting offset behind each threshold/
  // sill, without moving any external facade surface or copying its fittings.
  facades.forEach((fixture, index) => {
    const [x, y] = fixture.position, seatHeight = Math.min(fixture.width, fixture.height) * .035;
    const seat = box(`facade-seat-${index}`, 'facade-wall-seat', 'recess',
      [x - fixture.width / 2, y, front], [x + fixture.width / 2, y + seatHeight, facadeZ]);
    addContact(seat, 'building-front-wall', [x, y + seatHeight / 2, front], 'wall-bearing');
    addContact(seat, `facade-threshold-${index}`, [x, y + seatHeight / 2, facadeZ], 'facade-bearing');
  });
  const triangles = [...batches.values()].reduce((sum, batch) => sum + batch.positions.length / 9, 0) +
    (detail ? 520 + 312 : 88 + 240);
  if (triangles > LIMITS.trianglesPerCourtExcludingFacades)
    throw new RangeError('Warehouse court exceeds its composition budget');
  return {
    batches, parts, contacts, loadingBays, facades,
    building: { position: [0, 0, -.35], width: w, depth: d, height: h },
    skid: { position: [skidX, 0, skidZ], width: .32, height: .27, depth: .28 },
    attachments: {
      foundation: [0, 0, 0], facadePlane: [0, 0, facadeZ], buildingCenter: [0, 0, -.35],
      ridge: [0, h + .2, -.35], roadEntry: [0, .005, apronEnd],
      serviceFeed: [racewayX + .025, .006, skidZ - .14],
    },
    clearApproach: { min: [-.22, .009, front + .65], max: [.22, .28, depth / 2] },
  };
}

/**
 * Connected, illustrative five-bay courts with grounded loading surrounds
 * and seated threshold ramps. Positions are lot bottom-centres;
 * +Y is up and +Z is the loading/road side. The caller keeps the foundation,
 * exterior access road, and existing perimeter lights. No world imports.
 *
 * Replace each coastal warehouse's landsideBuildings, utilitySkids, facade
 * entries and five parking marks with this factory, passing its frozen lot
 * fixture. Do not also add those facade entries to the district-wide batch.
 * materialFactory is forwarded unchanged ONLY to landsideBuildings, preserving
 * the existing owned weatheredMaterial callback and its shader hooks.
 * Import warehouseCourts from this module. In coastalDistrict's warehouse branch:
 *
 * const courts = warehouseCourts(THREE, [{
 *   position: [lot.x, .125, lot.z], width: lot.width, depth: lot.depth,
 *   buildingWidth: index === 0 ? 3.85 : 3.4,
 *   buildingDepth: index === 0 ? 1.85 : 2.2,
 *   buildingHeight: index === 0 ? .52 : .42,
 * }], {
 *   materialFactory: ({ color, ...p }) =>
 *     weatheredMaterial(color, { ...p, scale: 24, strength: .1 }),
 * });
 * courts.userData.lot = index;
 * courts.children[0].userData.lot = index;
 * group.add(courts);
 *
 * Remove the now-unused district facade accumulator/final facadeFixtures call
 * (it would otherwise receive []). Keep foundation/road creation before the
 * branch, storage branch, global industrialLights, shore, quay and paint batch.
 *
 * Native-size layout requires width >= buildingWidth + .88, enough rear roof
 * clearance, >= .85 of front apron, and height >= .4175 for the fixed facades.
 * The retained service location requires buildingDepth <= 2.44. Dimensions
 * above 100 or positions losing .0005 in Float32 are rejected, before allocation.
 * No input objects are retained. Metadata points are court-local unless named
 * bounds/fixtureBounds (returned-group coordinates); apply parent transforms.
 * Exactly ten original loading/window fixtures, their sockets and their reused
 * batches remain unchanged. Both LODs retain the bay-scale reveals and supported
 * threshold ramps. Headers stay below the eave and within its .045 overhang.
 * No new equipment, facade fixtures, footprint growth or apron obstruction.
 *
 * Remove the returned group, then call dispose() (idempotent). Ownership is
 * captured at construction, including reused factories; later foreign children
 * are not disposed. Alternatively use ONE deduplicated scene-owner traversal,
 * including InstancedMesh.dispose(), instead of also invoking this disposer.
 * CPU budgets are not GPU observations. Native visual quality remains unverified.
 */
export function warehouseCourts(THREE, fixtures, options = {}) {
  const constructors = ['Group', 'Object3D', 'Mesh', 'BufferGeometry', 'Float32BufferAttribute',
    'BoxGeometry', 'MeshStandardMaterial', 'Material', 'InstancedMesh', 'Matrix4', 'Vector3', 'Box3'];
  if (!THREE || constructors.some(name => typeof THREE[name] !== 'function'))
    throw new TypeError('Warehouse courts require an injected THREE namespace');
  if (!options || typeof options !== 'object' || Array.isArray(options))
    throw new TypeError('Warehouse court options must be an object');
  const { detail = true, materialFactory } = options;
  if (typeof detail !== 'boolean' || (materialFactory !== undefined && typeof materialFactory !== 'function'))
    throw new TypeError('Warehouse court detail must be boolean and materialFactory must be a function');
  if (!Array.isArray(fixtures) || !fixtures.length) throw new TypeError('Warehouse courts require nonempty fixtures');
  const cloned = [];
  for (const fixture of fixtures) {
    const keys = ['width', 'depth', 'buildingWidth', 'buildingDepth', 'buildingHeight'];
    if (!fixture || typeof fixture !== 'object' || Array.isArray(fixture) ||
        !Array.isArray(fixture.position) || fixture.position.length !== 3 ||
        ![0, 1, 2].every(axis => Number.isFinite(fixture.position[axis])) ||
        !keys.every(key => Number.isFinite(fixture[key]) && fixture[key] > 0))
      throw new TypeError('Invalid warehouse court fixture: finite position and positive dimensions required');
    if (keys.some(key => fixture[key] > 100) || fixture.position.some(value =>
      !Number.isFinite(Math.fround(value)) || Math.fround(value + .0005) === Math.fround(value)))
      throw new RangeError('Warehouse court exceeds supported renderable precision');
    const { width, depth, buildingWidth: w, buildingDepth: d, buildingHeight: h } = fixture;
    if (w < 2.5 || d < .5 || d > 2.44 || h < .4175 ||
        width < w + .88 || depth < d + .79 || depth < 2.12 ||
        (depth - d) / 2 + .17 < .85)
      throw new RangeError('Warehouse court cannot fit fixed facades, roof, service route and clear working apron');
    cloned.push({ position: [...fixture.position], ...Object.fromEntries(keys.map(key => [key, fixture[key]])) });
  }
  const plans = cloned.map(fixture => planCourt(fixture, detail));
  const group = new THREE.Group(); group.name = 'warehouse-courts';
  const owned = new Set(), skidOwners = [], courts = [], budgets = [];
  const capture = object => object.traverse(item => {
    if (item.isMesh) {
      owned.add(item.geometry);
      for (const material of Array.isArray(item.material) ? item.material : [item.material]) owned.add(material);
      if (item.isInstancedMesh) owned.add(item);
    }
  });
  let disposed = false;
  group.dispose = () => {
    if (disposed) return;
    disposed = true; group.userData.disposed = true;
    for (const skid of skidOwners) skid.dispose();
    for (const resource of owned) resource.dispose();
  };
  try {
    for (let fixtureIndex = 0; fixtureIndex < plans.length; fixtureIndex++) {
      const plan = plans[fixtureIndex], fixture = cloned[fixtureIndex];
      const court = new THREE.Group(); court.name = `warehouse-court-${fixtureIndex}`;
      court.position.fromArray(fixture.position); group.add(court);
      const building = landsideBuildings(THREE, [plan.building], { detail, materialFactory });
      building.name = 'district-building'; court.add(building); capture(building);
      const facade = facadeFixtures(THREE, plan.facades, { detail });
      court.add(facade); capture(facade);
      const skid = utilitySkids(THREE, [plan.skid], { detail });
      court.add(skid); skidOwners.push(skid);
      for (const [name, batch] of plan.batches) {
        const geometry = new THREE.BufferGeometry(); owned.add(geometry);
        geometry.setAttribute('position', new THREE.Float32BufferAttribute(batch.positions, 3));
        geometry.computeVertexNormals(); geometry.computeBoundingBox(); geometry.computeBoundingSphere();
        const material = new THREE.MeshStandardMaterial({ ...PALETTE[name] }); owned.add(material);
        material.name = `warehouse-court-${name}`;
        const mesh = new THREE.Mesh(geometry, material); mesh.name = `warehouse-court-${name}`;
        mesh.userData.parts = batch.parts; mesh.receiveShadow = true; mesh.castShadow = name === 'steel';
        court.add(mesh);
      }
      const budget = { drawObjects: 0, triangles: 0, trianglesExcludingFacades: 0 };
      court.traverse(object => {
        if (!object.isMesh) return;
        const triangles = (object.geometry.index?.count ?? object.geometry.attributes.position.count) / 3 *
          (object.isInstancedMesh ? object.count : 1);
        budget.drawObjects++; budget.triangles += triangles;
        if (object.parent !== facade) budget.trianglesExcludingFacades += triangles;
      });
      if (budget.drawObjects > LIMITS.drawObjectsPerCourt ||
          budget.trianglesExcludingFacades > LIMITS.trianglesPerCourtExcludingFacades)
        throw new RangeError('Warehouse court exceeds its composition budget');
      court.userData = {
        fixtureIndex, fixture: structuredClone(fixture), assetFamily: 'warehouse-court-v1',
        parts: plan.parts, contacts: plan.contacts, loadingBays: plan.loadingBays,
        attachments: plan.attachments, clearApproach: plan.clearApproach,
        facadeMountingClearance: .0005, actualBudget: budget,
      };
      courts.push(court); budgets.push(budget);
    }
    group.updateMatrixWorld(true);
    const boundsOf = object => {
      const bounds = new THREE.Box3().setFromObject(object, true);
      return { min: bounds.min.toArray(), max: bounds.max.toArray() };
    };
    group.userData = {
      assetFamily: 'warehouse-courts-v1', illustrative: true, detail, fixtures: cloned,
      ownership: 'independent-per-call', disposed: false, budget: { ...LIMITS },
      dependencies: ['landside-buildings-v1', 'facade-fixtures-v1', 'utility-skids-v1'],
      fixtureBounds: courts.map(boundsOf), bounds: boundsOf(group),
      actualBudget: Object.fromEntries(Object.keys(budgets[0]).map(key => [key, budgets.reduce((sum, budget) => sum + budget[key], 0)])),
    };
    return group;
  } catch (error) {
    group.dispose();
    throw error;
  }
}
