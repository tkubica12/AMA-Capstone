const AXIS_Y = .0675;
const PIPE_RADIUS = .026;
const FLANGE_RADIUS = .0325;
const BRANCH_RADIUS = .018;
const BRANCH_Y = .105;

function connectionInput(fixture) {
  const connections = fixture.tankConnections;
  const fail = () => { throw new TypeError('Invalid pipe gallery tankConnections layout or footprint'); };
  if (!connections || !Array.isArray(connections.tanks) || connections.tanks.length !== 4) fail();
  const footprint = connections.footprint;
  if (!footprint || !['min', 'max'].every(key => Array.isArray(footprint[key]) && footprint[key].length === 2 &&
      [0, 1].every(axis => Number.isFinite(footprint[key][axis]) && Math.abs(footprint[key][axis]) <= 1000)) ||
      ![0, 1].every(axis => footprint.min[axis] < footprint.max[axis])) fail();
  const c = Math.cos(fixture.rotation ?? 0), s = Math.sin(fixture.rotation ?? 0);
  const tanks = [], local = [];
  for (const tank of connections.tanks) {
    if (!tank || !Number.isFinite(tank.radius) || tank.radius < .08 || tank.radius > 10 ||
        !Number.isFinite(tank.height) || tank.height < .2 || tank.height > 20 ||
        !Array.isArray(tank.position) || tank.position.length !== 3 ||
        ![0, 1, 2].every(axis => Number.isFinite(tank.position[axis]) &&
          Math.abs(tank.position[axis]) + tank.radius + tank.height <= 1000) ||
        Math.abs(tank.position[1] - fixture.position[1]) > 1e-7 ||
        (tank.rotation !== undefined && !Number.isFinite(tank.rotation))) fail();
    const x = tank.position[0] - fixture.position[0], z = tank.position[2] - fixture.position[2];
    const center = [x * c - z * s, 0, x * s + z * c];
    const footRadius = tank.radius + Math.min(.025, tank.radius * .06) * 1.2;
    if (Math.abs(center[0]) - footRadius < .12 || center[2] + footRadius >= -.08 ||
        [0, 2].some((axis, index) => center[axis] - footRadius < footprint.min[index] ||
          center[axis] + footRadius > footprint.max[index])) fail();
    tanks.push({ position: [...tank.position], radius: tank.radius, height: tank.height, rotation: tank.rotation ?? 0 });
    local.push({ center, footRadius, tankIndex: tanks.length - 1 });
  }
  const rows = [];
  for (const tank of local.sort((a, b) => b.center[2] - a.center[2] || a.center[0] - b.center[0])) {
    let row = rows.find(row => Math.abs(row.z - tank.center[2]) < 1e-7);
    if (!row) { row = { z: tank.center[2], tanks: [] }; rows.push(row); }
    row.tanks.push(tank);
  }
  rows.forEach(row => row.tanks.sort((a, b) => a.center[0] - b.center[0]));
  if (rows.length !== 2 || rows.some(row => row.tanks.length !== 2 ||
      row.tanks[0].center[0] >= 0 || row.tanks[1].center[0] <= 0) ||
      rows[0].z - rows[1].z < Math.max(...rows[0].tanks.map(tank => tank.footRadius)) +
        Math.max(...rows[1].tanks.map(tank => tank.footRadius)) + .06) fail();
  return { tanks, footprint: { min: [...footprint.min], max: [...footprint.max] } };
}

function addTankConnections(fixture, fixtureIndex, detail, parts, contacts, localAttachments) {
  const { tanks, footprint } = fixture.tankConnections, tankContacts = [];
  const c = Math.cos(fixture.rotation), s = Math.sin(fixture.rotation);
  const local = tanks.map((tank, tankIndex) => {
    const dx = tank.position[0] - fixture.position[0], dz = tank.position[2] - fixture.position[2];
    return { ...tank, tankIndex, x: dx * c - dz * s, z: dx * s + dz * c };
  }).sort((a, b) => b.z - a.z || a.x - b.x);
  const rows = [];
  for (const tank of local) {
    let row = rows.find(row => Math.abs(row.z - tank.z) < 1e-7);
    if (!row) { row = { z: tank.z, tanks: [] }; rows.push(row); }
    row.tanks.push(tank);
  }
  rows.forEach(row => row.tanks.sort((a, b) => a.x - b.x));
  const ratio = BRANCH_RADIUS / PIPE_RADIUS, saddleOffset = BRANCH_Y - AXIS_Y * ratio;
  const pedestalHeight = saddleOffset + .01 * ratio;
  const id = role => `${fixtureIndex}:${role}`;
  const add = (role, geometry, material, position, scale, rotation = [0, 0, 0]) =>
    parts.push({ id: id(role), fixtureIndex, role, geometry, material, position, scale, rotation });
  const join = (a, b, kind, points) => contacts.push({
    fixtureIndex, a: id(a), b: b === 'ground' ? 'ground' : id(b), kind, localPoints: points,
  });
  const support = (role, x, z, yaw, pipe) => {
    const rotate = (dx, y, dz) => [x + dx * Math.cos(yaw) + dz * Math.sin(yaw), y,
      z - dx * Math.sin(yaw) + dz * Math.cos(yaw)];
    add(`${role}-footing`, 'box', 'concrete', [x, pedestalHeight / 2, z],
      [.065, pedestalHeight, .07], [0, yaw, 0]);
    add(`${role}-saddle`, 'saddle', 'steel', [x, saddleOffset, z], [.04, ratio, ratio], [0, yaw, 0]);
    join(`${role}-footing`, 'ground', 'manifold-foundation',
      [-1, 1].flatMap(a => [-1, 1].map(b => rotate(a * .0325, 0, b * .035))));
    join(`${role}-saddle`, `${role}-footing`, 'manifold-saddle-foot',
      [-1, 1].flatMap(a => [-1, 1].map(b => rotate(a * .02, pedestalHeight, b * .036 * ratio))));
    join(`${role}-saddle`, pipe, 'manifold-pipe-seat', [-1, 1].flatMap(side =>
      Array.from({ length: 5 }, (_, step) => {
        const angle = Math.PI * (2 / 3 + step / 6);
        return rotate(side * .02, BRANCH_Y + BRANCH_RADIUS * Math.cos(angle), BRANCH_RADIUS * Math.sin(angle));
      })));
  };
  add('manifold-riser', 'pipe', 'paint', [0, (AXIS_Y + BRANCH_Y) / 2, 0],
    [BRANCH_Y - AXIS_Y, ratio, ratio], [0, 0, Math.PI / 2]);
  join('manifold-riser', 'pipe-middle', 'header-takeoff', [-1, 1].map(side => [side * BRANCH_RADIUS, AXIS_Y + PIPE_RADIUS, 0]));
  let previousZ = 0;
  rows.forEach((row, rowIndex) => {
    const header = `manifold-header-${rowIndex}`;
    add(header, 'pipe', 'paint', [0, BRANCH_Y, (previousZ + row.z) / 2],
      [previousZ - row.z, ratio, ratio], [0, Math.PI / 2, 0]);
    join(header, rowIndex ? 'manifold-header-0' : 'manifold-riser', 'header-joint',
      rowIndex ? [[0, BRANCH_Y + BRANCH_RADIUS, previousZ]] : [[BRANCH_RADIUS, BRANCH_Y, 0], [-BRANCH_RADIUS, BRANCH_Y, 0]]);
    support(`${header}-support`, 0, (previousZ + row.z) / 2, Math.PI / 2, header);
    for (const tank of row.tanks) {
      const side = Math.sign(tank.x), count = detail ? 32 : 12;
      const shellRadius = tank.radius - Math.min(.025, tank.radius * .06) / 2;
      const relativeRotation = Math.atan2(Math.sin(tank.rotation), Math.cos(tank.rotation)) -
        Math.atan2(Math.sin(fixture.rotation), Math.cos(fixture.rotation));
      let wallRadius = Infinity;
      // Intersect the inward radial ray with storageTanks' actual polygon, including tank yaw.
      for (let facet = 0; facet < count; facet++) {
        const angle = (facet + .5) * Math.PI * 2 / count + relativeRotation;
        const facing = -side * Math.sin(angle);
        if (facing > 0) wallRadius = Math.min(wallRadius, shellRadius * Math.cos(Math.PI / count) / facing);
      }
      const wallX = tank.x - side * wallRadius, endX = wallX + side * .008;
      const branch = `tank-${tank.tankIndex}-branch`, collar = `tank-${tank.tankIndex}-collar`;
      add(branch, 'pipe', 'paint', [endX / 2, BRANCH_Y, row.z], [Math.abs(endX), ratio, ratio]);
      join(branch, header, 'branch-tee', [[0, BRANCH_Y + BRANCH_RADIUS, row.z], [0, BRANCH_Y - BRANCH_RADIUS, row.z]]);
      const collarX = wallX - side * .012;
      add(collar, 'flange', 'steel', [collarX, BRANCH_Y, row.z], [.012, ratio, ratio]);
      join(collar, branch, 'branch-collar', [[collarX, BRANCH_Y + BRANCH_RADIUS, row.z]]);
      support(`tank-${tank.tankIndex}-support`, endX / 2, row.z, 0, branch);
      localAttachments[`tank${tank.tankIndex}`] = [wallX, BRANCH_Y, row.z];
      tankContacts.push({
        fixtureIndex, tankIndex: tank.tankIndex, pipePart: id(branch), tankRole: 'shell',
        localPoints: [-1, 1].map(sign => [wallX, BRANCH_Y + sign * BRANCH_RADIUS, row.z]),
        localEndpoint: [endX, BRANCH_Y, row.z],
      });
    }
    previousZ = row.z;
  });
  // Reject unsafe footprints before allocating resources. These are conservative
  // transformed primitive corners, including the original straight gallery.
  const extents = {
    pipe: [[-.5, -PIPE_RADIUS, -PIPE_RADIUS], [.5, PIPE_RADIUS, PIPE_RADIUS]],
    flange: [[-.5, -FLANGE_RADIUS, -FLANGE_RADIUS], [.5, FLANGE_RADIUS, FLANGE_RADIUS]],
    saddle: [[-.5, .01, -.036], [.5, AXIS_Y - PIPE_RADIUS / 2, .036]],
    box: [[-.5, -.5, -.5], [.5, .5, .5]], bolt: [[-1, -.5, -1], [1, .5, 1]],
  };
  for (const part of parts) for (const ix of [0, 1]) for (const iy of [0, 1]) for (const iz of [0, 1]) {
    let x = extents[part.geometry][ix][0] * part.scale[0];
    let y = extents[part.geometry][iy][1] * part.scale[1];
    let z = extents[part.geometry][iz][2] * part.scale[2];
    const yaw = part.rotation[1], roll = part.rotation[2];
    [x, z] = [x * Math.cos(yaw) + z * Math.sin(yaw), -x * Math.sin(yaw) + z * Math.cos(yaw)];
    [x, y] = [x * Math.cos(roll) - y * Math.sin(roll), x * Math.sin(roll) + y * Math.cos(roll)];
    x += part.position[0]; z += part.position[2];
    if (x < footprint.min[0] || x > footprint.max[0] || z < footprint.min[1] || z > footprint.max[1])
      throw new TypeError('Invalid pipe gallery tankConnections footprint: geometry leaves foundation');
  }
  return tankContacts;
}

function planFixture(fixture, fixtureIndex, detail) {
  const { length } = fixture;
  const parts = [], contacts = [];
  const id = role => `${fixtureIndex}:${role}`;
  const add = (role, geometry, material, position, scale, rotation = [0, 0, 0]) =>
    parts.push({ id: id(role), fixtureIndex, role, geometry, material, position, scale, rotation });
  const join = (a, b, kind, points) => contacts.push({
    fixtureIndex, a: id(a), b: b === 'ground' ? 'ground' : id(b), kind, localPoints: points,
  });
  const sections = [
    ['pipe-left', -length * .375, length * .25],
    ['pipe-middle', 0, length * .5],
    ['pipe-right', length * .375, length * .25],
  ];
  for (const [role, x, span] of sections)
    add(role, 'pipe', 'paint', [x, AXIS_Y, 0], [span, 1, 1]);

  const baseWidth = Math.min(.085, length * .08), saddleWidth = Math.min(.05, length * .05);
  const supports = [-length * .45, 0, length * .45];
  supports.forEach((x, index) => {
    const base = `footing-${index}`, saddle = `saddle-${index}`;
    add(base, 'box', 'concrete', [x, .005, 0], [baseWidth, .01, .1]);
    add(saddle, 'saddle', 'steel', [x, 0, 0], [saddleWidth, 1, 1]);
    join(base, 'ground', 'foundation', [-1, 1].flatMap(a => [-1, 1].map(b =>
      [x + a * baseWidth / 2, 0, b * .05])));
    join(saddle, base, 'saddle-foot', [-1, 1].flatMap(a => [-1, 1].map(b =>
      [x + a * saddleWidth / 2, .01, b * .036])));
    // These five arc vertices exist in both tessellation tiers.
    join(saddle, sections[index][0], 'pipe-seat', [-1, 1].flatMap(side =>
      Array.from({ length: 5 }, (_, step) => {
        const angle = Math.PI * (2 / 3 + step / 6);
        return [x + side * saddleWidth / 2, AXIS_Y + PIPE_RADIUS * Math.cos(angle), PIPE_RADIUS * Math.sin(angle)];
      })));
  });

  const flangeWidth = Math.min(.012, length * .015);
  const gasketWidth = Math.min(.003, length * .004);
  const boltHeight = Math.min(.0032, length * .004);
  for (const [jointIndex, x] of [-length * .25, length * .25].entries()) {
    const gasket = `joint-${jointIndex}-gasket`;
    join(sections[jointIndex][0], sections[jointIndex + 1][0], 'pipe-joint', [[x, AXIS_Y + PIPE_RADIUS, 0]]);
    add(gasket, 'flange', 'gasket', [x, AXIS_Y, 0], [gasketWidth, 1, 1]);
    join(gasket, sections[jointIndex][0], 'gasket-bore', [[x, AXIS_Y + PIPE_RADIUS, 0]]);
    for (const side of [-1, 1]) {
      const flange = `joint-${jointIndex}-flange-${side < 0 ? 'left' : 'right'}`;
      const centerX = x + side * (gasketWidth + flangeWidth) / 2;
      const outerX = x + side * (gasketWidth / 2 + flangeWidth);
      add(flange, 'flange', 'steel', [centerX, AXIS_Y, 0], [flangeWidth, 1, 1]);
      join(flange, sections[jointIndex + (side > 0 ? 1 : 0)][0], 'flange-bore',
        [[centerX, AXIS_Y + PIPE_RADIUS, 0]]);
      join(flange, gasket, 'flange-face', [[x + side * gasketWidth / 2, AXIS_Y + .029, 0]]);
      if (detail) for (let bolt = 0; bolt < 6; bolt++) {
        const angle = (bolt + .5) * Math.PI / 3;
        const y = AXIS_Y + .029 * Math.cos(angle), z = .029 * Math.sin(angle);
        const role = `${flange}-bolt-${bolt}`;
        add(role, 'bolt', 'fastener', [outerX + side * boltHeight / 2, y, z],
          [.0021, boltHeight, .0021], [0, 0, Math.PI / 2]);
        join(role, flange, 'bolt-seat', [[outerX, y, z]]);
      }
    }
  }
  const localAttachments = {
      ground: [0, 0, 0],
      pipeStart: [-length / 2, AXIS_Y, 0], pipeEnd: [length / 2, AXIS_Y, 0],
      jointLeft: [-length / 4, AXIS_Y, 0], jointRight: [length / 4, AXIS_Y, 0],
      ...Object.fromEntries(supports.map((x, index) => [`support${index}`, [x, AXIS_Y - PIPE_RADIUS, 0]])),
  };
  return {
    parts, contacts, localAttachments,
    ...(fixture.tankConnections ? {
      tankContacts: addTankConnections(fixture, fixtureIndex, detail, parts, contacts, localAttachments),
    } : {}),
  };
}

function annularTube(THREE, outer, inner, segments) {
  const positions = [], normals = [], indices = [];
  const vertex = (x, radius, angle, normal) => {
    const index = positions.length / 3;
    positions.push(x, radius * Math.cos(angle), radius * Math.sin(angle));
    normals.push(...normal);
    return index;
  };
  const quad = (a, b, c, d) => indices.push(a, b, c, a, c, d);
  for (let segment = 0; segment < segments; segment++) {
    const a = segment * Math.PI * 2 / segments, b = (segment + 1) * Math.PI * 2 / segments;
    for (const [radius, sign] of [[outer, 1], [inner, -1]]) {
      const na = [0, sign * Math.cos(a), sign * Math.sin(a)];
      const nb = [0, sign * Math.cos(b), sign * Math.sin(b)];
      const v = [vertex(-.5, radius, a, na), vertex(-.5, radius, b, nb),
        vertex(.5, radius, b, nb), vertex(.5, radius, a, na)];
      if (sign === 1) quad(...v); else quad(v[3], v[2], v[1], v[0]);
    }
    for (const side of [-1, 1]) {
      const normal = [side, 0, 0];
      const v = [vertex(side / 2, outer, a, normal), vertex(side / 2, outer, b, normal),
        vertex(side / 2, inner, b, normal), vertex(side / 2, inner, a, normal)];
      if (side === 1) quad(...v); else quad(v[3], v[2], v[1], v[0]);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setIndex(indices);
  return geometry;
}

function saddleGeometry(THREE, segments) {
  const shape = new THREE.Shape();
  shape.moveTo(-.036, .01); shape.lineTo(.036, .01);
  shape.lineTo(.036, AXIS_Y - PIPE_RADIUS / 2);
  for (let step = 0; step <= segments / 3; step++) {
    const angle = Math.PI * 2 / 3 + step * Math.PI * 2 / segments;
    shape.lineTo(PIPE_RADIUS * Math.sin(angle), AXIS_Y + PIPE_RADIUS * Math.cos(angle));
  }
  shape.lineTo(-.036, AXIS_Y - PIPE_RADIUS / 2); shape.closePath();
  const geometry = new THREE.ExtrudeGeometry(shape, { depth: 1, steps: 1, bevelEnabled: false });
  geometry.rotateY(Math.PI / 2); geometry.translate(-.5, 0, 0);
  return geometry;
}

/**
 * Bottom-centered, +X straight pipe; rotation is about +Y in radians.
 * Fixtures: { position: [x,y,z], length, rotation? }; detail defaults to true.
 * Length is .2..1000 and abs(position[axis]) + length <= 1000, keeping these
 * small fittings representable in Float32 instance matrices. Inputs are cloned.
 * Both tiers occupy X ±length/2, Y 0.. .1, Z ±.05. End sockets are hollow-bore
 * centers, not invented process links. Bounds come from actual transformed vertices.
 * A call owns every geometry/material/instance buffer; dispose() is idempotent.
 * Optional fixture.tankConnections = { tanks, footprint: { min:[x,z], max:[x,z] } }:
 * tanks are the same WORLD/returned-group-coordinate fixtures passed to storageTanks
 * (position, radius, height, optional yaw). Exactly two rearward rows, one tank on
 * either side of the gallery centerline, equal foundation Y; height .2..20, radius
 * .08..10. Footprint is gallery-FIXTURE-LOCAL at Y=0, not world coordinates.
 * Connections add a raised supported header and four shell-seated branches; the
 * original straight envelope applies only without this option. This is illustrative
 * construction, not simulated fluid connectivity. Match storageTanks' detail tier.
 */
export function pipeGallery(THREE, fixtures, { detail = true } = {}) {
  if (typeof detail !== 'boolean' || !Array.isArray(fixtures) || !fixtures.length)
    throw new TypeError('Pipe gallery needs nonempty fixtures and a boolean detail option');
  const placements = [];
  for (const fixture of fixtures) {
    if (!fixture || !Number.isFinite(fixture.length) || fixture.length < .2 || fixture.length > 1000 ||
        !Array.isArray(fixture.position) || fixture.position.length !== 3 ||
        ![0, 1, 2].every(index => Number.isFinite(fixture.position[index]) &&
          Math.abs(fixture.position[index]) + fixture.length <= 1000) ||
        (fixture.rotation !== undefined && !Number.isFinite(fixture.rotation)))
      throw new TypeError('Invalid pipe gallery fixture or unrepresentable dimensions');
    placements.push({
      position: [...fixture.position], length: fixture.length, rotation: fixture.rotation ?? 0,
      ...(fixture.tankConnections !== undefined ? { tankConnections: connectionInput(fixture) } : {}),
    });
  }
  const plans = placements.map((fixture, index) => planFixture(fixture, index, detail));
  const segments = detail ? 24 : 12;
  const geometries = {
    pipe: annularTube(THREE, PIPE_RADIUS, .0215, segments),
    flange: annularTube(THREE, FLANGE_RADIUS, PIPE_RADIUS, segments),
    saddle: saddleGeometry(THREE, segments),
    box: new THREE.BoxGeometry(1, 1, 1),
    ...(detail ? { bolt: new THREE.CylinderGeometry(1, 1, 1, 6) } : {}),
  };
  Object.values(geometries).forEach(geometry => geometry.clearGroups());
  const materialOptions = {
    paint: { color: '#82928e', roughness: .72, metalness: .3 },
    steel: { color: '#5f7075', roughness: .64, metalness: .48 },
    gasket: { color: '#333e3b', roughness: .91 },
    concrete: { color: '#898b7e', roughness: .94 },
    ...(detail ? { fastener: { color: '#bac0b7', roughness: .44, metalness: .72 } } : {}),
  };
  const materials = Object.fromEntries(Object.entries(materialOptions).map(([name, options]) =>
    [name, new THREE.MeshStandardMaterial(options)]));
  const group = new THREE.Group(); group.name = 'coastal-pipe-gallery';
  const batches = new Map(), parts = [], contacts = [], attachments = [], roots = [], tankContacts = [];
  const transform = new THREE.Object3D();
  placements.forEach((fixture, fixtureIndex) => {
    const root = new THREE.Matrix4().makeRotationY(fixture.rotation);
    root.setPosition(...fixture.position); roots.push(root);
    const worldPoint = point => new THREE.Vector3(...point).applyMatrix4(root).toArray();
    const plan = plans[fixtureIndex];
    attachments.push({
      fixtureIndex, local: plan.localAttachments, boreRadius: .0215,
      ...Object.fromEntries(Object.entries(plan.localAttachments).map(([name, point]) => [name, worldPoint(point)])),
    });
    contacts.push(...plan.contacts.map(contact => ({ ...contact, points: contact.localPoints.map(worldPoint) })));
    tankContacts.push(...(plan.tankContacts ?? []).map(contact => ({
      ...contact, points: contact.localPoints.map(worldPoint), endpoint: worldPoint(contact.localEndpoint),
    })));
    for (const part of plan.parts) {
      const key = `${part.geometry}-${part.material}`;
      if (!batches.has(key)) batches.set(key, []);
      const instances = batches.get(key);
      const record = { ...part, meshName: `pipe-gallery-${key}`, instanceIndex: instances.length };
      transform.position.fromArray(part.position); transform.scale.fromArray(part.scale);
      transform.rotation.set(...part.rotation); transform.updateMatrix();
      instances.push({ record, matrix: new THREE.Matrix4().multiplyMatrices(root, transform.matrix) });
      parts.push(record);
    }
  });
  const bounds = new THREE.Box3();
  const fixtureBounds = placements.map((_, fixtureIndex) => ({
    fixtureIndex, local: new THREE.Box3(), world: new THREE.Box3(),
  }));
  const inverses = roots.map(root => root.clone().invert());
  const point = new THREE.Vector3(), actualMatrix = new THREE.Matrix4();
  for (const instances of batches.values()) {
    const first = instances[0].record;
    const mesh = new THREE.InstancedMesh(geometries[first.geometry], materials[first.material], instances.length);
    mesh.name = first.meshName; mesh.castShadow = true; mesh.receiveShadow = true;
    mesh.userData.parts = instances.map(({ record }) => record);
    instances.forEach(({ matrix, record }, index) => {
      mesh.setMatrixAt(index, matrix);
      mesh.getMatrixAt(index, actualMatrix);
      const position = mesh.geometry.attributes.position, fb = fixtureBounds[record.fixtureIndex];
      for (let vertex = 0; vertex < position.count; vertex++) {
        point.fromBufferAttribute(position, vertex).applyMatrix4(actualMatrix);
        bounds.expandByPoint(point); fb.world.expandByPoint(point);
        fb.local.expandByPoint(point.applyMatrix4(inverses[record.fixtureIndex]));
      }
    });
    mesh.instanceMatrix.needsUpdate = true; mesh.computeBoundingBox(); mesh.computeBoundingSphere();
    group.add(mesh);
  }
  const serialize = box => ({ min: box.min.toArray(), max: box.max.toArray() });
  group.userData = {
    assetFamily: 'pipe-gallery-v1', detail, fixtures: placements, parts, contacts, attachments,
    bounds: serialize(bounds),
    fixtureBounds: fixtureBounds.map(({ fixtureIndex, local, world }) =>
      ({ fixtureIndex, local: serialize(local), world: serialize(world) })),
    limits: { drawObjects: 8, trianglesPerFixture: tankContacts.length ? 5000 : 2500 }, disposed: false,
    ...(tankContacts.length ? { tankContacts } : {}),
  };
  group.dispose = () => {
    if (group.userData.disposed) return;
    group.userData.disposed = true;
    group.children.forEach(mesh => mesh.dispose());
    Object.values(geometries).forEach(geometry => geometry.dispose());
    Object.values(materials).forEach(material => material.dispose());
  };
  return group;
}
