const GALLERY_Z = 1.24;
const GALLERY_HALF_LENGTH = 1.5;
const CLEARANCE = .06;

function planCourt(fixture, detail) {
  const fail = () => { throw new TypeError('Invalid tank terminal court fixture, layout or available clearance'); };
  const vector = value => Array.isArray(value) && value.length === 3 &&
    [0, 1, 2].every(axis => Number.isFinite(value[axis]) && Math.abs(value[axis]) <= 100);
  if (!fixture || !vector(fixture.position) ||
      !Number.isFinite(fixture.width) || fixture.width <= 0 || fixture.width > 20 ||
      !Number.isFinite(fixture.depth) || fixture.depth <= 0 || fixture.depth > 20 ||
      !Array.isArray(fixture.tanks) || fixture.tanks.length !== 4) fail();
  const { width, depth } = fixture, [x, y, z] = fixture.position;
  const tanks = [], local = [];
  for (const tank of fixture.tanks) {
    if (!tank || !vector(tank.position) || Math.abs(tank.position[1] - y) > 1e-7 ||
        !Number.isFinite(tank.radius) || tank.radius < .08 || tank.radius > 10 ||
        !Number.isFinite(tank.height) || tank.height < .2 || tank.height > 20 ||
        (tank.rotation !== undefined && !Number.isFinite(tank.rotation))) fail();
    tanks.push({ position: [...tank.position], radius: tank.radius, height: tank.height, rotation: tank.rotation ?? 0 });
    // storageTanks' whole-asset radial envelope includes its footing and fittings.
    const radius = tank.radius + .03, tx = tank.position[0] - x, tz = tank.position[2] - z;
    if (Math.abs(tx) - radius < .12 || tz + radius >= GALLERY_Z - .08 ||
        Math.abs(tx) + radius >= width / 2 || Math.abs(tz) + radius >= depth / 2) fail();
    local.push({ x: tx, z: tz, radius });
  }
  const rows = [];
  for (const tank of [...local].sort((a, b) => a.z - b.z || a.x - b.x)) {
    let row = rows.find(row => Math.abs(row.z - tank.z) < 1e-7);
    if (!row) { row = { z: tank.z, tanks: [] }; rows.push(row); }
    row.tanks.push(tank);
  }
  if (rows.length !== 2 || rows.some(row => row.tanks.length !== 2 ||
      row.tanks[0].x >= 0 || row.tanks[1].x <= 0) ||
      rows[1].z - rows[0].z < Math.max(...rows[0].tanks.map(tank => tank.radius)) +
        Math.max(...rows[1].tanks.map(tank => tank.radius)) + .06) fail();

  const hw = width / 2, hd = depth / 2, parts = [];
  const rearEnd = Math.min(...local.map(tank => tank.z - tank.radius)) - CLEARANCE;
  const leftInner = Math.min(...local.map(tank => tank.x - tank.radius)) - CLEARANCE;
  const rightInner = Math.max(...local.map(tank => tank.x + tank.radius)) + CLEARANCE;
  const laneOuter = hw - .195, rearStart = -hd + .195;
  const sideEnd = GALLERY_Z - .05 - CLEARANCE;
  const entryInner = GALLERY_HALF_LENGTH + .11, entryOuter = hw - .27;
  const edgingEnd = GALLERY_Z - .16;
  if (rearEnd - rearStart < .12 || laneOuter + leftInner < .12 ||
      laneOuter - rightInner < .12 || entryOuter - entryInner < .12 ||
      hd - sideEnd < .12 || sideEnd - rearEnd < .12) fail();

  const add = (role, material, min, max, support = 'foundation', bevel = false) => {
    if (min.some((value, axis) => !Number.isFinite(value) || max[axis] - value < .0001)) fail();
    const part = { role, material, min, max, support, bevel };
    parts.push(part);
    return part;
  };
  const box = (role, material, x0, x1, z0, z1, bottom, top, support) =>
    add(role, material, [x0, bottom, z0], [x1, top, z1], support);
  box('rear-circulation', 'paving', -laneOuter, laneOuter, rearStart, rearEnd, 0, .012);
  box('west-circulation', 'paving', -laneOuter, leftInner, rearEnd, sideEnd, 0, .012);
  box('east-circulation', 'paving', rightInner, laneOuter, rearEnd, sideEnd, 0, .012);
  box('west-front-entry', 'paving', -entryOuter, -entryInner, sideEnd, hd, 0, .012);
  box('east-front-entry', 'paving', entryInner, entryOuter, sideEnd, hd, 0, .012);
  const circulation = ['rear-circulation', 'west-circulation', 'east-circulation',
    'west-front-entry', 'east-front-entry'];

  // Widen only the road-end mouths, inboard of the lights and beyond the gallery.
  const flareStart = Math.max(hd - .2, GALLERY_Z + .05 + CLEARANCE);
  if (hd - flareStart >= .12) for (const [name, side] of [['west', -1], ['east', 1]]) {
    const footprint = [
      [side * entryInner, flareStart], [side * entryInner, hd],
      [side * (entryInner - .18), hd], [side * (entryInner - .035), flareStart],
    ];
    if (side < 0) footprint.reverse();
    const xs = footprint.map(point => point[0]);
    const role = `${name}-front-entry-flare`;
    add(role, 'paving', [Math.min(...xs), 0, flareStart], [Math.max(...xs), .012, hd]).footprint = footprint;
    circulation.push(role);
  }

  // Three open returns, never a cross-pipe front berm or a closed spill enclosure.
  add('rear-edging', 'concrete', [-hw + .055, 0, -hd + .055], [hw - .055, .07, -hd + .125],
    'foundation', 'z');
  for (const [name, x0, x1] of [
    ['west', -hw + .055, -hw + .125], ['east', hw - .125, hw - .055],
  ]) {
    add(`${name}-edging`, 'concrete', [x0, 0, -hd + .125], [x1, .07, edgingEnd - .24],
      'foundation', 'x');
    add(`${name}-edging-end`, 'concrete', [x0, 0, edgingEnd - .24], [x1, .07, edgingEnd],
      'foundation', 'x').endHeight = .012;
  }

  const railWidth = .012;
  const channel = (name, axis, start, end, crossMin, crossMax) => {
    const runBox = (role, material, a, b, c, d, bottom, top, support) => {
      if (axis === 'x') box(role, material, a, b, c, d, bottom, top, support);
      else box(role, material, c, d, a, b, bottom, top, support);
    };
    const floor = `${name}-channel-bed`;
    runBox(floor, 'drain', start, end, crossMin, crossMax, 0, .004);
    for (const [side, a, b] of [['outer', crossMin, crossMin + railWidth], ['inner', crossMax - railWidth, crossMax]])
      runBox(`${name}-${side}-rail`, 'drain', start, end, a, b, .004, .014, floor);
    const count = Math.max(2, Math.min(detail ? 12 : 6, Math.floor((end - start) / (detail ? .38 : .7))));
    for (let index = 0; index < count; index++) {
      const at = start + (end - start) * (index + .5) / count;
      runBox(`${name}-grate-${index}`, 'grate', at - .024, at + .024, crossMin, crossMax,
        .014, .02, `${name}-outer-rail`);
    }
  };
  channel('rear', 'x', -laneOuter, laneOuter, -hd + .125, rearStart);
  channel('west', 'z', -hd + .195, edgingEnd, -hw + .125, -hw + .195);
  channel('east', 'z', -hd + .195, edgingEnd, hw - .195, hw - .125);

  // Open L-shaped banks join the beds without the old transverse rail dams.
  for (const [name, x0, x1, outer0, outer1] of [
    ['west', -hw + .125, -laneOuter, -hw + .125, -hw + .125 + railWidth],
    ['east', laneOuter, hw - .125, hw - .125 - railWidth, hw - .125],
  ]) {
    const floor = `${name}-corner-channel-bed`, z0 = -hd + .125;
    box(floor, 'drain', x0, x1, z0, rearStart, 0, .004);
    box(`${name}-corner-rear-rail`, 'drain', x0, x1, z0, z0 + railWidth, .004, .014, floor);
    box(`${name}-corner-side-rail`, 'drain', outer0, outer1, z0 + railWidth, rearStart,
      .004, .014, floor);
  }

  // Reserve projections, not just the pipe centerlines: side lanes stop before the
  // gallery saddles; their narrower entries pass around the gallery's two ends.
  const exclusions = [
    ...local.map((tank, index) => ({
      role: `tank-${index}`, min: [tank.x - tank.radius, tank.z - tank.radius],
      max: [tank.x + tank.radius, tank.z + tank.radius],
    })),
    { role: 'gallery', min: [-GALLERY_HALF_LENGTH, GALLERY_Z - .05],
      max: [GALLERY_HALF_LENGTH, GALLERY_Z + .05] },
    { role: 'manifold', min: [Math.min(...local.map(tank => tank.x)), rows[0].z - .05],
      max: [Math.max(...local.map(tank => tank.x)), GALLERY_Z + .05] },
  ];
  for (const part of parts) {
    if (part.min[0] < -hw || part.max[0] > hw || part.min[2] < -hd || part.max[2] > hd ||
        part.min[1] < 0 || part.max[1] > .12) fail();
    for (const exclusion of exclusions) {
      const dx = Math.max(exclusion.min[0] - part.max[0], part.min[0] - exclusion.max[0], 0);
      const dz = Math.max(exclusion.min[1] - part.max[2], part.min[2] - exclusion.max[1], 0);
      if (Math.hypot(dx, dz) < CLEARANCE - 1e-9) fail();
    }
  }
  return {
    fixture: { position: [x, y, z], width, depth, tanks }, parts, exclusions,
    circulation,
  };
}

function appendPrism(batch, part) {
  const [x0, y0, z0] = part.min, [x1, y1, z1] = part.max;
  const crossZ = part.bevel === 'z', low = crossZ ? z0 : x0, high = crossZ ? z1 : x1;
  const section = part.bevel
    ? [[low, y0], [high, y0], [high, y1 - .014], [high - .014, y1], [low + .014, y1], [low, y1 - .014]]
    : [[low, y0], [high, y0], [high, y1], [low, y1]];
  const point = (index, end) => crossZ
    ? [end ? x1 : x0, section[index][1], section[index][0]]
    : [section[index][0], y0 + (section[index][1] - y0) *
      (end && part.endHeight !== undefined ? (part.endHeight - y0) / (y1 - y0) : 1), end ? z1 : z0];
  const triangle = (a, b, c) => {
    if (crossZ) [b, c] = [c, b];
    const start = batch.positions.length / 3;
    batch.positions.push(...a, ...b, ...c); batch.indices.push(start, start + 1, start + 2);
  };
  if (part.footprint) {
    const vertex = (index, top) => [part.footprint[index][0], top ? y1 : y0, part.footprint[index][1]];
    for (let index = 1; index < part.footprint.length - 1; index++) {
      triangle(vertex(0, 0), vertex(index, 0), vertex(index + 1, 0));
      triangle(vertex(0, 1), vertex(index + 1, 1), vertex(index, 1));
    }
    for (let index = 0; index < part.footprint.length; index++) {
      const next = (index + 1) % part.footprint.length;
      triangle(vertex(index, 0), vertex(index, 1), vertex(next, 1));
      triangle(vertex(index, 0), vertex(next, 1), vertex(next, 0));
    }
    return;
  }
  for (let index = 1; index < section.length - 1; index++) {
    triangle(point(0, 0), point(index + 1, 0), point(index, 0));
    triangle(point(0, 1), point(index, 1), point(index + 1, 1));
  }
  for (let index = 0; index < section.length; index++) {
    const next = (index + 1) % section.length;
    triangle(point(index, 0), point(next, 0), point(next, 1));
    triangle(point(index, 0), point(next, 1), point(index, 1));
  }
}

/**
 * Additive court for coastalDistrict's four existing storageTanks fixtures.
 * Positions/tanks use the same parent coordinates as storageTanks and pipeGallery.
 * The existing, unrotated gallery remains at [x, foundationTop, z + 1.24],
 * length 3, with its supported two-row manifold; this factory never recreates it.
 * Only layouts with enough exterior circulation clearance are accepted. A changed
 * gallery placement/shape requires a revised consumer contract, not a guessed fit.
 * Positions are limited to +/-100 and lot dimensions to 20, keeping small drainage
 * features representable. Tank radius/height follow the connected-gallery limits.
 * Tapered open curb ends, connected drainage turns and flared service mouths stay
 * outside the existing equipment. Both detail tiers retain that access hierarchy;
 * detail changes only the spacing of the broad grate bars. Shallow lots keep
 * straight entry mouths when a flare cannot clear the gallery.
 * Open edging and shallow grating are illustrative, not engineered containment,
 * drainage flow, accessible-route dimensions or operational/safety certification.
 * Four fresh material/geometry batches; dispose() releases only this call's assets.
 */
export function tankTerminalCourt(THREE, fixture, options = {}) {
  if (!options || typeof options !== 'object' || Array.isArray(options) ||
      (options.detail !== undefined && typeof options.detail !== 'boolean'))
    throw new TypeError('Tank terminal court requires a boolean detail option');
  const detail = options.detail ?? true, plan = planCourt(fixture, detail);
  const batches = new Map();
  for (const part of plan.parts) {
    if (!batches.has(part.material)) batches.set(part.material, { positions: [], indices: [], parts: [] });
    const batch = batches.get(part.material), vertexStart = batch.positions.length / 3;
    appendPrism(batch, part);
    batch.parts.push({ ...part, vertexStart, vertexCount: batch.positions.length / 3 - vertexStart });
  }
  const triangles = [...batches.values()].reduce((count, batch) => count + batch.indices.length / 3, 0);
  if (triangles > 2000 || [...batches.values()].some(batch =>
    batch.positions.some(value => !Number.isFinite(Math.fround(value)))))
    throw new TypeError('Tank terminal court exceeds its geometry budget');

  const palette = {
    paving: { color: '#777e75', roughness: .94 },
    concrete: { color: '#aaa693', roughness: .91 },
    drain: { color: '#424d48', roughness: .9 },
    grate: { color: '#6b7a78', roughness: .69, metalness: .35 },
  };
  const group = new THREE.Group(); group.name = 'tank-terminal-court';
  group.position.fromArray(plan.fixture.position);
  const geometries = [], materials = [];
  for (const [name, batch] of batches) {
    const geometry = new THREE.BufferGeometry(); geometries.push(geometry);
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(batch.positions, 3));
    geometry.setIndex(batch.indices); geometry.computeVertexNormals();
    geometry.computeBoundingBox(); geometry.computeBoundingSphere();
    const material = new THREE.MeshStandardMaterial(palette[name]); materials.push(material);
    const mesh = new THREE.Mesh(geometry, material); mesh.name = `tank-court-${name}`;
    mesh.castShadow = true; mesh.receiveShadow = true; mesh.userData.parts = batch.parts;
    group.add(mesh);
  }
  group.userData = {
    assetFamily: 'tank-terminal-court-v1', illustrative: true, detail, fixture: plan.fixture,
    parts: [...batches.values()].flatMap(batch => batch.parts), exclusions: plan.exclusions,
    circulation: plan.circulation,
    limits: { drawObjects: 4, triangles: 2000, height: .12, minimumPlanClearance: CLEARANCE },
    geometryCounts: { drawObjects: group.children.length, triangles }, disposed: false,
  };
  let disposed = false;
  group.dispose = () => {
    if (disposed) return;
    disposed = true; group.userData.disposed = true;
    geometries.forEach(geometry => geometry.dispose());
    materials.forEach(material => material.dispose());
  };
  return group;
}
