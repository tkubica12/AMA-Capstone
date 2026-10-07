import { facadeFixtures } from './facade-fixtures.mjs';

const GROUND = .14;
const ENVELOPE = { min: [-1.58, .14, -.69], max: [1.58, .92, -.125] };
const PALETTE = {
  wall: { color: '#b4b4a9', roughness: .89, metalness: 0 },
  service: { color: '#647680', roughness: .8, metalness: .12 },
  roof: { color: '#737f86', roughness: .77, metalness: .3 },
  frame: { color: '#354b56', roughness: .78, metalness: .25 },
  sheet: { color: '#485d68', roughness: .74, metalness: .3 },
};
const COLOR_ROLES = { wall: 'wall', roof: 'roof', frame: 'metal', sheet: 'metal', service: 'accent' };

// Convex closed prisms, with separate face vertices for manufactured, hard edges.
function prismGeometry(THREE, axis, profile) {
  const map = (u, y, depth) => axis === 'x' ? [depth, y, u] : [u, y, depth];
  const vertices = [-.5, .5].flatMap(depth => profile.map(([u, y]) => map(u, y, depth)));
  const center = vertices.reduce((sum, point) => sum.map((value, i) => value + point[i] / vertices.length), [0, 0, 0]);
  const positions = [], n = profile.length;
  const triangle = (a, b, c) => {
    const ab = b.map((value, i) => value - a[i]), ac = c.map((value, i) => value - a[i]);
    const normal = [ab[1] * ac[2] - ab[2] * ac[1], ab[2] * ac[0] - ab[0] * ac[2], ab[0] * ac[1] - ab[1] * ac[0]];
    if (normal.reduce((sum, value, i) => sum + value * (a[i] - center[i]), 0) < 0) [b, c] = [c, b];
    positions.push(...a, ...b, ...c);
  };
  for (let i = 1; i < n - 1; i++) {
    triangle(vertices[0], vertices[i], vertices[i + 1]);
    triangle(vertices[n], vertices[n + i], vertices[n + i + 1]);
  }
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    triangle(vertices[i], vertices[j], vertices[n + j]);
    triangle(vertices[i], vertices[n + j], vertices[n + i]);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.computeVertexNormals();
  return geometry;
}

/**
 * Original illustrative port-local building shells, not surveyed architecture.
 * +Y up, +Z front, ground .14. Each call owns all its resources; dispose using a
 * deduplicated scene traversal, including InstancedMesh.dispose(), like world.mjs.
 * Optional palette accepts partial wall/roof/metal/accent six-digit hex colors.
 * Metal colors structural frames/sheet cassettes and facade frames/hardware;
 * accent colors the service head/annex. Omitted roles keep exact defaults.
 */
export function portBuildings(THREE, portId, options = {}) {
  const constructors = ['Group', 'Object3D', 'Matrix4', 'BufferGeometry', 'Float32BufferAttribute',
    'BoxGeometry', 'MeshStandardMaterial', 'InstancedMesh'];
  if (!THREE || constructors.some(name => typeof THREE[name] !== 'function'))
    throw new TypeError('Port buildings require THREE constructors');
  if (!['port-tangier', 'port-barcelona'].includes(portId))
    throw new TypeError('Port buildings support only port-tangier and port-barcelona');
  if (!options || typeof options !== 'object' || Array.isArray(options))
    throw new TypeError('Port buildings options must be an object');
  const { detail = true, palette } = options;
  if (typeof detail !== 'boolean') throw new TypeError('Port buildings detail must be boolean');
  if (palette !== undefined && (!palette || Object.getPrototypeOf(palette) !== Object.prototype ||
      Reflect.ownKeys(palette).some(role => !['wall', 'roof', 'metal', 'accent'].includes(role) ||
        typeof palette[role] !== 'string' || !/^#[0-9a-f]{6}$/i.test(palette[role]))))
    throw new TypeError('Port buildings palette requires wall/roof/metal/accent six-digit hex colors');

  const parts = [], contacts = [], roofSockets = [], wallSockets = [], fixtures = [];
  const add = (id, building, role, material, shape, position, scale) => {
    parts.push({ id, building, role, material, shape, position, scale });
    return id;
  };
  const box = (id, building, role, material, min, max) => add(id, building, role, material, { kind: 'box' },
    min.map((value, i) => (value + max[i]) / 2), min.map((value, i) => max[i] - value));
  const prism = (id, building, role, material, axis, profile, position, depth) =>
    add(id, building, role, material, { kind: 'prism', axis, profile }, position, axis === 'x' ? [depth, 1, 1] : [1, 1, depth]);
  const contact = (a, b, kind, points) => contacts.push({ a, b, kind, points });
  const roofContact = (wall, roof, points) => {
    roofSockets.push({ wall, roof, points });
    contact(wall, roof, 'wall-roof', points);
  };
  const fixture = (wall, kind, width, height, point, rotation = 0) => {
    const outward = [Math.sin(rotation), 0, Math.cos(rotation)];
    const position = point.map((value, i) => value + outward[i] * .0005);
    wallSockets.push({ fixtureIndex: fixtures.length, wall, point, outward, offset: .0005, position, width, height });
    fixtures.push({ kind, width, height, position, rotation });
  };
  const flatShell = (id, minX, maxX, back, front, top) => {
    const t = .025, roof = `${id}-roof`;
    const walls = [
      [`${id}-front`, [minX, GROUND, front - t], [maxX, top, front], [(minX + maxX) / 2, top, front]],
      [`${id}-rear`, [minX, GROUND, back], [maxX, top, back + t], [(minX + maxX) / 2, top, back]],
      [`${id}-west`, [minX, GROUND, back], [minX + t, top, front], [minX, top, (back + front) / 2]],
      [`${id}-east`, [maxX - t, GROUND, back], [maxX, top, front], [maxX, top, (back + front) / 2]],
    ];
    for (const [wall, min, max, point] of walls) {
      box(wall, id, 'service-wall', 'service', min, max);
      roofContact(wall, roof, [point]);
    }
    box(roof, id, 'flat-roof', 'roof', [minX - .014, top, back - .014], [maxX + .014, top + .022, front + .014]);
    return { front: `${id}-front`, west: `${id}-west`, east: `${id}-east` };
  };

  let siteProfile;
  if (portId === 'port-tangier') {
    siteProfile = { id: 'tangier-stepped-loading-sheds', illustrative: true,
      description: 'Two elongated low mono-pitch loading sheds joined by a taller recessed service head.',
      articulation: 'Two broad sheet-metal cassettes per shed align with loading bays between three expressed frame lines; continuous eave fascias tie the frames together.',
      roofForm: 'paired-mono-pitch-with-stepped-service-head', connectedBuildings: 3 };
    const back = -.65, front = -.215, t = .025, rise = .065;
    for (const [id, minX, maxX, frontTop] of [['west-shed', -1.5, -.2, .47], ['east-shed', .2, 1.5, .53]]) {
      const top = z => frontTop + rise * (front - z) / (front - back);
      const profile = (a, b, bottom = GROUND) => [[a, bottom], [b, bottom], [b, top(b)], [a, top(a)]];
      const centerX = (minX + maxX) / 2, roof = `${id}-roof`;
      for (const [side, a, b] of [['front', front - t, front], ['rear', back, back + t]])
        prism(`${id}-${side}`, id, 'load-bearing-wall', 'wall', 'x', profile(a, b), [centerX, 0, 0], maxX - minX);
      for (const [side, x] of [['west', minX + t / 2], ['east', maxX - t / 2]])
        prism(`${id}-${side}`, id, 'load-bearing-wall', 'wall', 'x', profile(back, front), [x, 0, 0], t);
      const a = back - .018, b = front + .018;
      prism(roof, id, 'mono-pitch-roof', 'roof', 'x',
        [[a, top(a) - frontTop], [b, top(b) - frontTop], [b, top(b) - frontTop + .022], [a, top(a) - frontTop + .022]],
        [centerX, frontTop, 0], maxX - minX + .036);
      for (const [side, z] of [['front', front], ['rear', back]])
        roofContact(`${id}-${side}`, roof, [[minX, top(z), z], [maxX, top(z), z]]);
      for (const [side, x] of [['west', minX], ['east', maxX]])
        roofContact(`${id}-${side}`, roof, [[x, top(back), back], [x, top(front), front]]);
      for (const [side, z, outer] of [['front', front, front + .01], ['rear', back, back - .01]]) {
        const postTop = Math.min(top(z), top(outer));
        for (const [index, x] of [minX + .05, centerX, maxX - .05].entries()) {
          const post = `${id}-${side}-frame-${index + 1}`;
          box(post, id, 'expressed-frame-post', 'frame',
            [x - .024, GROUND, Math.min(z, outer)], [x + .024, postTop, Math.max(z, outer)]);
          contact(`${id}-${side}`, post, 'wall-frame', [[x, GROUND + .1, z]]);
          contact(post, roof, 'frame-roof', [[x, postTop, side === 'front' ? outer : z]]);
        }
        const fascia = `${id}-${side}-fascia`;
        box(fascia, id, 'eave-fascia', 'frame',
          [minX, top(z) - .035, Math.min(z, outer)], [maxX, top(z) + .006, Math.max(z, outer)]);
        contact(`${id}-${side}`, fascia, 'wall-fascia', [[centerX, top(z) - .02, z]]);
      }
      const sheetBottom = z => rise * (front - z) / (front - back) + .022;
      for (const [index, x] of [centerX - .32, centerX + .32].entries()) {
        const sheet = `${id}-sheet-bay-${index + 1}`;
        prism(sheet, id, 'raised-sheet-cassette', 'sheet', 'x',
          [[a, sheetBottom(a)], [b, sheetBottom(b)], [b, sheetBottom(b) + .006], [a, sheetBottom(a) + .006]],
          [x, frontTop, 0], .56);
        contact(roof, sheet, 'roof-sheet', [[x, top((back + front) / 2) + .022, (back + front) / 2]]);
      }
      for (const x of [centerX - .32, centerX + .32])
        fixture(`${id}-front`, 'loading-door', .32, .255, [x, GROUND, front]);
    }
    const service = flatShell('service-head', -.2, .2, -.61, -.275, .67);
    contact('west-shed-east', service.west, 'building-joint', [[-.2, .3, -.5]]);
    contact('east-shed-west', service.east, 'building-joint', [[.2, .3, -.5]]);
    fixture(service.front, 'personnel-door', .12, .25, [-.07, GROUND, -.275]);
    fixture(service.front, 'window', .12, .12, [.07, .49, -.275]);
  } else {
    siteProfile = { id: 'barcelona-sawtooth-transit-hall', illustrative: true,
      description: 'One three-bay sawtooth transit hall with supported clerestory risers and an attached low dispatch annex.',
      roofForm: 'three-sawtooth-bays-with-dispatch-annex', connectedBuildings: 2 };
    const minX = -1.48, bayWidth = .86, maxX = 1.1, back = -.65, front = -.2;
    const valley = .56, rise = .23, t = .025, top = x => valley + rise * x / bayWidth;
    const frontWall = box('hall-front', 'transit-hall', 'load-bearing-wall', 'wall',
      [minX, GROUND, front - t], [maxX, valley, front]);
    box('hall-rear', 'transit-hall', 'load-bearing-wall', 'wall', [minX, GROUND, back], [maxX, valley, back + t]);
    box('hall-west', 'transit-hall', 'load-bearing-wall', 'wall', [minX, GROUND, back], [minX + t, valley, front]);
    for (let bay = 0; bay < 3; bay++) {
      const x = minX + bay * bayWidth, end = x + bayWidth, id = `bay-${bay + 1}`, roof = `${id}-roof`;
      const support = `${id}-cross-wall`, riser = `${id}-clerestory`;
      box(support, 'transit-hall', 'cross-wall', 'wall', [end - t, GROUND, back], [end, valley, front]);
      for (const [side, z] of [['front', front - t / 2], ['rear', back + t / 2]]) {
        const infill = `${id}-${side}-infill`, plane = side === 'front' ? front : back;
        prism(infill, 'transit-hall', 'roof-infill-wall', 'wall', 'z',
          [[0, valley], [bayWidth, valley], [bayWidth, valley + rise]], [x, 0, z], t);
        contact(`hall-${side}`, infill, 'wall-infill', [[x + bayWidth / 2, valley, plane]]);
        roofContact(infill, roof, [[x, valley, plane], [end, valley + rise, plane]]);
      }
      prism(riser, 'transit-hall', 'clerestory-wall', 'wall', 'z',
        [[bayWidth - t, valley], [bayWidth, valley], [bayWidth, valley + rise], [bayWidth - t, top(bayWidth - t)]],
        [x, 0, (back + front) / 2], front - back);
      contact(support, riser, 'wall-infill', [[end, valley, (back + front) / 2]]);
      prism(roof, 'transit-hall', 'sawtooth-roof', 'roof', 'z',
        [[0, valley], [bayWidth, valley + rise], [bayWidth, valley + rise + .022], [0, valley + .022]],
        [x, 0, (back + front) / 2], front - back + .036);
      roofContact(riser, roof, [[end, valley + rise, back], [end, valley + rise, front]]);
      if (bay === 0) roofContact('hall-west', roof, [[minX, valley, back], [minX, valley, front]]);
      else contact(`bay-${bay}-clerestory`, roof, 'roof-valley-joint', [[x, valley, (back + front) / 2]]);
      fixture(frontWall, 'loading-door', .42, .30, [x + bayWidth / 2, GROUND, front]);
      for (const z of [-.535, -.325]) fixture(riser, 'window', .16, .145, [end, .605, z], Math.PI / 2);
    }
    const annex = flatShell('dispatch-annex', maxX, 1.49, -.61, -.24, .455);
    contact('bay-3-cross-wall', annex.west, 'building-joint', [[maxX, .3, -.5]]);
    fixture(annex.front, 'personnel-door', .13, .235, [1.285, GROUND, -.24]);
  }

  const group = new THREE.Group(); group.name = `port-buildings-${portId}`;
  group.userData = {
    assetFamily: 'port-buildings-v1', portId, detail, siteProfile, bounds: structuredClone(ENVELOPE),
    groundY: GROUND, axes: { up: '+Y', front: '+Z' }, parts, contacts, roofSockets, wallSockets,
    budget: { drawObjects: 20, triangles: 5000 }, ownership: 'independent-per-call',
  };
  const batches = new Map(), geometries = new Map(), materials = new Map(), transform = new THREE.Object3D();
  for (const part of parts) {
    const shapeKey = JSON.stringify(part.shape), key = `${part.material}:${shapeKey}`;
    if (!batches.has(key)) batches.set(key, { shapeKey, shape: part.shape, material: part.material, parts: [] });
    batches.get(key).parts.push(part);
  }
  for (const batch of batches.values()) {
    if (!geometries.has(batch.shapeKey)) geometries.set(batch.shapeKey, batch.shape.kind === 'box'
      ? new THREE.BoxGeometry(1, 1, 1) : prismGeometry(THREE, batch.shape.axis, batch.shape.profile));
    if (!materials.has(batch.material)) {
      const color = palette?.[COLOR_ROLES[batch.material]];
      const material = new THREE.MeshStandardMaterial(color === undefined ? PALETTE[batch.material] :
        { ...PALETTE[batch.material], color });
      material.name = `port-building-${batch.material}`; materials.set(batch.material, material);
    }
    const mesh = new THREE.InstancedMesh(geometries.get(batch.shapeKey), materials.get(batch.material), batch.parts.length);
    mesh.name = `port-building-${batch.material}-${group.children.length}`;
    mesh.castShadow = true; mesh.receiveShadow = true;
    mesh.userData.parts = batch.parts.map(({ id, building, role }) => ({ id, building, role }));
    batch.parts.forEach((part, index) => {
      transform.position.fromArray(part.position); transform.scale.fromArray(part.scale); transform.updateMatrix();
      mesh.setMatrixAt(index, transform.matrix);
    });
    mesh.instanceMatrix.needsUpdate = true; mesh.computeBoundingBox(); mesh.computeBoundingSphere(); group.add(mesh);
  }
  const facade = facadeFixtures(THREE, fixtures, { detail });
  if (palette?.metal !== undefined) for (const mesh of facade.children)
    if (['facade-frame', 'facade-steel'].includes(mesh.material.name)) mesh.material.color.set(palette.metal);
  group.add(facade);
  return group;
}
