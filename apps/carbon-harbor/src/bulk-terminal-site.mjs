import { validatePortProfile } from './port-profile-contract.mjs';
import { facadeFixtures } from './facade-fixtures.mjs';
import { roofFixtures } from './roof-fixtures.mjs';

const MATERIAL_OWNER = Symbol('bulk-terminal-site-material-owner');
const SILO_X = [-.92, -.39, .14, .67];
const GROUND = .14;

/**
 * Port-local landside assembly; +Y up, +Z toward the retained loader.
 * Replaces world.bulkTerminal's silos, overhead maintenance gallery/ladders,
 * offices, office facades/roof fittings/flues, gallery braces and deck treads.
 * Keep the loader tower/pivot/cable, all three conveyorGalleries, discharge,
 * receiving-hatch math, transfer metadata and apron markings in world.mjs.
 *
 * materialFactory({color, roughness, metalness, ...}) must return a fresh owned
 * THREE.Material on every call, including the reused fixture materials.
 * No input objects or other calls' resources are retained. Remove this Group
 * and call dispose() once (idempotent), OR use one deduplicated owner traversal,
 * including InstancedMesh.dispose(). Do not use both disposal strategies.
 * Part/contact/bounds metadata is returned-group-local. Scene probes must
 * traverse descendants and apply this group's matrixWorld to contact points;
 * parent-owned sitePortId/siteComposition tags are not factory prerequisites.
 * Explicit schemaVersion 1 retains the original four-silo assembly. Version 2
 * consumes three/four ordered [x,z] stations and moves office fittings with
 * officeZ. Shell-bearing gallery nodes overlap their ordered links; intersecting
 * paths fail rather than being reordered. V2 collectorInterfaces describe the
 * actual routed drops on the unchanged collector, not necessarily the silo X.
 * CPU budgets/contacts are not visual approval or observed GPU performance.
 */
export function bulkTerminalSite(THREE, profile, options = {}) {
  const constructors = ['Group', 'Mesh', 'Material', 'MeshStandardMaterial', 'BufferGeometry',
    'Float32BufferAttribute', 'BoxGeometry', 'CylinderGeometry', 'ConeGeometry', 'TorusGeometry',
    'Vector3', 'Matrix3', 'Matrix4', 'Quaternion', 'Box3', 'InstancedMesh', 'Object3D',
    'Shape', 'ExtrudeGeometry', 'LatheGeometry', 'Vector2'];
  if (!THREE || constructors.some(name => typeof THREE[name] !== 'function'))
    throw new TypeError('Bulk terminal site requires an injected THREE namespace');
  validatePortProfile(profile);
  if (profile.kind !== 'bulk') throw new TypeError('Bulk terminal site requires a bulk port profile');
  if (!options || typeof options !== 'object' || Array.isArray(options))
    throw new TypeError('Bulk terminal site options must be an object');
  const { detail = true, materialFactory } = options;
  if (typeof detail !== 'boolean' || (materialFactory !== undefined && typeof materialFactory !== 'function'))
    throw new TypeError('Bulk terminal site needs boolean detail and a materialFactory function');

  const { bulk, palette } = profile, expanded = profile.schemaVersion === 2;
  if (expanded) {
    const path = bulk.layout.silos;
    const distance = (point, a, b) => {
      const dx = b[0] - a[0], dz = b[1] - a[1];
      const t = Math.max(0, Math.min(1, ((point[0] - a[0]) * dx + (point[1] - a[1]) * dz) / (dx * dx + dz * dz)));
      return Math.hypot(point[0] - a[0] - t * dx, point[1] - a[1] - t * dz);
    };
    const cross = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    for (let index = 1; index < path.length; index++) {
      const a = path[index - 1], b = path[index];
      for (let other = 0; other < path.length; other++) {
        if (other === index || other === index - 1) continue;
        if (distance(path[other], a, b) < .245)
          throw new RangeError(`Gallery link [${a}]-[${b}] crosses silo ${other} at [${path[other]}]`);
      }
      for (let other = 1; other < index - 1; other++) {
        const c = path[other - 1], d = path[other];
        const crossing = cross(a, b, c) * cross(a, b, d) < 0 && cross(c, d, a) * cross(c, d, b) < 0;
        if (crossing || Math.min(distance(a, c, d), distance(b, c, d), distance(c, a, b), distance(d, a, b)) < .2)
          throw new RangeError(`Gallery links [${a}]-[${b}] and [${c}]-[${d}] overlap`);
      }
    }
  }
  const group = new THREE.Group(); group.name = 'bulk-terminal-site';
  const owned = new Set(), scratch = new Map(), batches = new Map(), parts = [], contacts = [];
  const boundsOf = box => ({ min: box.min.toArray(), max: box.max.toArray() });
  const join = (a, b, point, kind = 'bearing') => contacts.push({ a, b, point, kind });
  let disposed = false;
  group.dispose = () => {
    if (disposed) return;
    disposed = true; group.userData.disposed = true;
    for (const resource of owned) resource.dispose();
  };
  const makeMaterial = (name, properties) => {
    const result = materialFactory ? materialFactory({ ...properties }) : new THREE.MeshStandardMaterial(properties);
    if (!(result instanceof THREE.Material) || result.isMaterial !== true || typeof result.dispose !== 'function')
      throw new TypeError('Bulk terminal materialFactory must return a fresh THREE.Material');
    if (result[MATERIAL_OWNER])
      throw new TypeError('Bulk terminal materialFactory must return distinct independently owned materials');
    owned.add(result);
    const unit = value => Number.isFinite(value) && value >= 0 && value <= 1;
    if (!unit(result.opacity) || ['roughness', 'metalness'].some(key => result[key] !== undefined && !unit(result[key])) ||
        ['color', 'emissive'].some(key => result[key] !== undefined &&
          (!result[key].isColor || !['r', 'g', 'b'].every(axis => Number.isFinite(result[key][axis])))))
      throw new TypeError('Bulk terminal materialFactory returned invalid material properties');
    Object.defineProperty(result, MATERIAL_OWNER, { value: true });
    result.name = name;
    return result;
  };
  const primitive = (key, create) => {
    if (!scratch.has(key)) scratch.set(key, create());
    return scratch.get(key);
  };
  const transform = new THREE.Matrix4(), normalMatrix = new THREE.Matrix3(), point = new THREE.Vector3();
  const normal = new THREE.Vector3(), rotation = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
  const add = (id, role, finish, geometry, position, scale = [1, 1, 1], quaternion = rotation.identity()) => {
    if (!batches.has(finish)) batches.set(finish, { positions: [], normals: [], uvs: [], parts: [] });
    const batch = batches.get(finish), start = batch.positions.length / 3;
    transform.compose(new THREE.Vector3(...position), quaternion, new THREE.Vector3(...scale));
    normalMatrix.getNormalMatrix(transform);
    const positions = geometry.attributes.position, normals = geometry.attributes.normal, uv = geometry.attributes.uv;
    const count = geometry.index?.count ?? positions.count;
    const bounds = new THREE.Box3();
    for (let i = 0; i < count; i++) {
      const vertex = geometry.index ? geometry.index.getX(i) : i;
      point.fromBufferAttribute(positions, vertex).applyMatrix4(transform);
      normal.fromBufferAttribute(normals, vertex).applyNormalMatrix(normalMatrix);
      batch.positions.push(...point.toArray()); batch.normals.push(...normal.toArray());
      batch.uvs.push(uv ? uv.getX(vertex) : 0, uv ? uv.getY(vertex) : 0);
      bounds.expandByPoint(point);
    }
    const record = { id, role, finish, meshName: `bulk-site-${finish}`, vertexStart: start,
      vertexCount: count, bounds: boundsOf(bounds) };
    batch.parts.push(record); parts.push(record);
    return id;
  };
  const box = (id, role, finish, size, position) =>
    add(id, role, finish, primitive('box', () => new THREE.BoxGeometry(1, 1, 1)), position, size);
  const officeSlab = (id, role, finish, width, depth, height, position, recess) => {
    if (!recess) return box(id, role, finish, [width, height, depth], position);
    const geometry = primitive(`office-${id}`, () => {
      const shape = new THREE.Shape();
      const outline = [[-width / 2, -depth / 2], [recess.x, -depth / 2], [recess.x, recess.z],
        [width / 2, recess.z], [width / 2, depth / 2], [-width / 2, depth / 2]];
      outline.forEach(([x, z], index) => index ? shape.lineTo(x, -z) : shape.moveTo(x, -z));
      shape.closePath();
      const result = new THREE.ExtrudeGeometry(shape, { depth: 1, bevelEnabled: false, steps: 1 });
      result.rotateX(-Math.PI / 2); result.translate(0, -.5, 0);
      return result;
    });
    return add(id, role, finish, geometry, position, [1, height, 1]);
  };
  const cylinder = (id, role, finish, radius, bottom, top, x, z, segments = detail ? 24 : 8) =>
    add(id, role, finish, primitive(`cylinder-${segments}`, () => new THREE.CylinderGeometry(1, 1, 1, segments)),
      [x, (bottom + top) / 2, z], [radius, top - bottom, radius]);
  const beam = (id, role, finish, from, to, radius = .006) => {
    const a = new THREE.Vector3(...from), b = new THREE.Vector3(...to), direction = b.clone().sub(a);
    const segments = expanded && !detail ? 4 : 6;
    const rectangular = expanded && ['gallery-handrail', 'gallery-rail-post', 'landing-handrail', 'landing-handrail-post'].includes(role);
    const geometry = rectangular ? primitive('box', () => new THREE.BoxGeometry(1, 1, 1)) :
      primitive(`beam-${segments}`, () => new THREE.CylinderGeometry(1, 1, 1, segments));
    const width = rectangular ? radius * 2 : radius;
    const length = direction.length(); direction.normalize();
    const quaternion = rectangular && Math.abs(direction.y) < 1e-12 ?
      new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(
        new THREE.Vector3(-direction.z, 0, direction.x), direction, up)) :
      new THREE.Quaternion().setFromUnitVectors(up, direction);
    return add(id, role, finish, geometry, a.add(b).multiplyScalar(.5).toArray(), [width, length, width], quaternion);
  };
  const capture = object => object.traverse(mesh => {
    if (!mesh.isMesh) return;
    owned.add(mesh.geometry);
    for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) owned.add(material);
    if (mesh.isInstancedMesh) owned.add(mesh);
  });
  const adoptFixtures = (child, colors) => {
    group.add(child); capture(child);
    const replacements = new Map();
    child.traverse(mesh => {
      if (!mesh.isMesh) return;
      mesh.geometry.clearGroups();
      const previous = mesh.material;
      if (!replacements.has(previous)) {
        const properties = {
          color: colors[mesh.name] ?? `#${previous.color.getHexString()}`,
          roughness: previous.roughness, metalness: previous.metalness,
          transparent: previous.transparent, opacity: previous.opacity, depthWrite: previous.depthWrite,
        };
        replacements.set(previous, makeMaterial(previous.name || mesh.name, properties));
      }
      mesh.material = replacements.get(previous);
    });
    for (const previous of replacements.keys()) { owned.delete(previous); previous.dispose(); }
    return child;
  };

  try {
    const galleryY = bulk.galleryY, deckBottom = galleryY - .0125, deckTop = galleryY + .0125;
    const handrailY = galleryY + .15, ladderCenters = [], silos = [], offices = [];
    let treadCount;
    if (!expanded) {
    const gallery = box('gallery-deck', 'maintenance-deck', 'metal', [2.34, .025, .22], [-.125, galleryY, -.48]);
    for (const [index, x] of SILO_X.entries()) {
      const prefix = `silo-${index}`, z = -.48, radius = .225, height = bulk.siloHeights[index];
      const shellTop = .58 + height, capTop = shellTop + .085;
      const hopper = add(`${prefix}-hopper`, 'hopper', 'wall',
        primitive('hopper', () => new THREE.CylinderGeometry(.225, .07, .26, detail ? 40 : 16)), [x, .45, z]);
      const shell = cylinder(`${prefix}-shell`, 'silo-shell', 'wall', radius, .58, shellTop, x, z, detail ? 48 : 20);
      const cap = add(`${prefix}-cap`, 'silo-cap', 'wall',
        primitive('cap', () => new THREE.ConeGeometry(radius, .085, detail ? 40 : 16)), [x, shellTop + .0425, z]);
      join(hopper, shell, [x + radius, .58, z]); join(shell, cap, [x + radius, shellTop, z]);
      for (const dx of [-.17, .17]) for (const dz of [-.17, .17]) {
        const foot = box(`${prefix}-foot-${dx}-${dz}`, 'ground-foot', 'wall', [.1, .02, .1], [x + dx, .15, z + dz]);
        const leg = box(`${prefix}-leg-${dx}-${dz}`, 'silo-leg', 'metal', [.055, .42, .055], [x + dx, .37, z + dz]);
        join(foot, 'quay', [x + dx, GROUND, z + dz], 'ground');
        join(leg, foot, [x + dx, .16, z + dz]);
      }
      // Crossheads actually reach the cylindrical shell; the former short
      // corner legs terminated outside the narrowing hopper without contact.
      for (const dz of [-.17, .17]) {
        const crosshead = box(`${prefix}-crosshead-${dz}`, 'hopper-support-crosshead', 'metal',
          [.395, .035, .055], [x, .58, z + dz]);
        for (const dx of [-.17, .17]) join(crosshead, `${prefix}-leg-${dx}-${dz}`, [x + dx, .5725, z + dz]);
        join(crosshead, shell, [x, .5875, z + dz]);
      }
      const stub = beam(`${prefix}-collector-stub`, 'collector-stub', 'metal', [x, .34, z], [x, .34, -.02], .045);
      join(hopper, stub, [x, .34, z], 'outlet');
      join(stub, 'retained-collector', [x, .36, -.02], 'transfer-interface');
      for (const [bandIndex, fraction] of [.025 / height, 1 / 3, 2 / 3, 1 - .03 / height].entries()) {
        const bandY = .58 + height * fraction;
        const band = add(`${prefix}-band-${bandIndex}`, 'shell-band', 'metal',
          primitive('band', () => new THREE.TorusGeometry(.2265, .004, detail ? 4 : 3, detail ? 40 : 12)),
          [x, bandY, z], [1, 1, 1], new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2));
        join(band, shell, [x + radius, bandY, z], 'shell-attachment');
      }
      const ventX = x + .07, ventZ = -.645;
      const boot = cylinder(`${prefix}-vent-boot`, 'cap-vent-flashing', 'metal', .032, shellTop - .006, shellTop + .018, ventX, ventZ);
      const vent = cylinder(`${prefix}-vent`, 'cap-vent', 'metal', .022, shellTop + .012, shellTop + .105, ventX, ventZ);
      const hood = cylinder(`${prefix}-vent-cap`, 'cap-vent-hood', 'roof', .03, shellTop + .101, shellTop + .113, ventX, ventZ);
      join(boot, cap, [ventX, shellTop + .01, ventZ], 'cap-penetration');
      join(vent, boot, [ventX, shellTop + .015, ventZ]); join(hood, vent, [ventX, shellTop + .103, ventZ]);

      // Offset the ladder from the central outlet, and bridge its landing to
      // the gallery. Side standoffs use the actual cylindrical wall surface.
      const ladderX = x - .115, ladderZ = -.249;
      ladderCenters.push(ladderX);
      const landing = box(`${prefix}-landing`, 'ladder-landing', 'metal', [.12, .018, .14],
        [ladderX, deckTop - .009, -.30]);
      join(landing, gallery, [ladderX, deckTop - .009, -.37]);
      for (const side of [-1, 1]) {
        const railX = ladderX + side * .047;
        const foot = box(`${prefix}-ladder-foot-${side}`, 'ladder-foot', 'metal', [.025, .01, .025], [railX, .145, ladderZ]);
        const rail = box(`${prefix}-ladder-rail-${side}`, 'ladder-rail', 'metal',
          [.009, handrailY - .15, .01], [railX, (handrailY + .15) / 2, ladderZ]);
        join(foot, 'quay', [railX, GROUND, ladderZ], 'ground'); join(rail, foot, [railX, .15, ladderZ]);
        join(rail, landing, [railX, deckTop - .004, ladderZ]);
        const returnRail = beam(`${prefix}-ladder-return-${side}`, 'landing-handrail', 'metal',
          [railX, handrailY, ladderZ], [railX, handrailY, -.375]);
        join(returnRail, rail, [railX, handrailY, ladderZ]);
        for (const [level, fraction] of (detail ? [.12, .5, .88] : [.15, .85]).entries()) {
          const y = .58 + height * fraction, dx = railX - x, step = 2 * Math.PI / (detail ? 48 : 20);
          const angle = Math.floor(Math.asin(dx / radius) / step) * step;
          const ax = radius * Math.sin(angle), bx = radius * Math.sin(angle + step);
          const az = radius * Math.cos(angle), bz = radius * Math.cos(angle + step);
          const wallZ = z + az + (dx - ax) * (bz - az) / (bx - ax);
          const tie = beam(`${prefix}-ladder-tie-${side}-${level}`, 'ladder-standoff', 'metal',
            [railX, y, wallZ - .002], [railX, y, ladderZ], .005);
          join(tie, shell, [railX, y, wallZ - .001], 'wall-bearing'); join(tie, rail, [railX, y, ladderZ]);
        }
      }
      const rungCount = Math.ceil((deckTop - .20) / (detail ? .064 : .105));
      for (let rung = 0; rung <= rungCount; rung++) {
        const y = .19 + (deckTop - .025 - .19) * rung / rungCount;
        const step = box(`${prefix}-rung-${rung}`, 'ladder-rung', 'metal', [.103, .007, .012], [ladderX, y, ladderZ]);
        for (const side of [-1, 1]) join(step, `${prefix}-ladder-rail-${side}`, [ladderX + side * .047, y, ladderZ]);
      }
      if (detail) for (let seam = 0; seam < 8; seam++) {
        const theta = seam / 8 * Math.PI * 2;
        const rib = cylinder(`${prefix}-seam-${seam}`, 'shell-seam', 'metal', .0018, .589, shellTop - .009,
          x + Math.sin(theta) * .2258, z + Math.cos(theta) * .2258, 4);
        join(rib, shell, [x + Math.sin(theta) * radius, .58 + height / 2, z + Math.cos(theta) * radius], 'shell-attachment');
      }
      silos.push({ index, shell, hopper, cap, height, center: [x, z], radius, shellBottom: .58,
        shellTop, capTop, collector: [x, .36, -.02], ladderCenter: [ladderX, ladderZ], rungCount: rungCount + 1 });
    }

    for (const [end, x] of [[0, -1.265], [1, 1.015]]) {
      for (const [side, z] of [[0, -.565], [1, -.395]]) {
        const foot = box(`gallery-foot-${end}-${side}`, 'gallery-foot', 'wall', [.06, .02, .06], [x, .15, z]);
        const column = box(`gallery-column-${end}-${side}`, 'gallery-column', 'metal',
          [.024, deckBottom - .16, .024], [x, (deckBottom + .16) / 2, z]);
        join(foot, 'quay', [x, GROUND, z], 'ground'); join(column, foot, [x, .16, z]);
        join(column, gallery, [x, deckBottom, z]);
      }
      const levels = detail ? 6 : 3, low = .20, high = deckBottom - .02;
      for (let level = 0; level < levels; level++) for (const side of [0, 1]) {
        const a = [x, low + (high - low) * level / levels, side ? -.395 : -.565];
        const b = [x, low + (high - low) * (level + 1) / levels, side ? -.565 : -.395];
        const brace = beam(`gallery-brace-${end}-${level}-${side}`, 'gallery-crossbrace', 'metal', a, b);
        join(brace, `gallery-column-${end}-${side}`, a); join(brace, `gallery-column-${end}-${1 - side}`, b);
      }
    }
    for (const [side, z] of [[0, -.565], [1, -.395]]) {
      const girder = box(`gallery-girder-${side}`, 'gallery-edge-girder', 'metal',
        [2.304, .025, .02], [-.125, deckBottom - .0125, z]);
      join(girder, gallery, [-.125, deckBottom, z]);
      for (const [end, x] of [[0, -1.265], [1, 1.015]])
        join(girder, `gallery-column-${end}-${side}`, [x, deckBottom - .0125, z]);
    }
    const railing = (id, a, b) => {
      const rail = beam(id, 'gallery-handrail', 'metal', [a[0], handrailY, a[1]], [b[0], handrailY, b[1]]);
      const count = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / .18));
      for (let index = 0; index <= count; index++) {
        const x = a[0] + (b[0] - a[0]) * index / count, z = a[1] + (b[1] - a[1]) * index / count;
        const post = beam(`${id}-post-${index}`, 'gallery-rail-post', 'metal', [x, deckTop, z], [x, handrailY, z], .0045);
        join(post, gallery, [x, deckTop, z]); join(post, rail, [x, handrailY, z]);
      }
    };
    railing('gallery-back-rail', [-1.285, -.585], [1.035, -.585]);
    railing('gallery-west-rail', [-1.285, -.585], [-1.285, -.375]);
    railing('gallery-east-rail', [1.035, -.585], [1.035, -.375]);
    let start = -1.285;
    for (const [index, x] of ladderCenters.entries()) {
      railing(`gallery-front-rail-${index}`, [start, -.375], [x - .047, -.375]);
      start = x + .047;
    }
    railing('gallery-front-rail-4', [start, -.375], [1.035, -.375]);
    treadCount = detail ? 45 : 23;
    for (let index = 0; index < treadCount; index++) {
      const x = -1.275 + index * 2.30 / (treadCount - 1);
      const tread = box(`gallery-tread-${index}`, 'gallery-tread', 'wall', [.008, .007, .22], [x, deckTop + .0035, -.48]);
      join(tread, gallery, [x, deckTop, -.48]);
    }
    }
    if (expanded) {
      const centers = bulk.layout.silos, nodeRadius = .145, railRadius = .135, feedY = .51;
      const angleDistance = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
      const nodes = centers.map(([x, z], index) => cylinder(`gallery-node-${index}`, 'maintenance-deck', 'metal',
        nodeRadius, deckBottom, deckTop, x, z, detail ? 32 : 16));
      const spanBox = (id, role, size, from, to, y, finish = 'metal') => {
        const dx = to[0] - from[0], dz = to[1] - from[1];
        return add(id, role, finish, primitive('box', () => new THREE.BoxGeometry(1, 1, 1)),
          [(from[0] + to[0]) / 2, y, (from[1] + to[1]) / 2], [Math.hypot(dx, dz), size[0], size[1]],
          new THREE.Quaternion().setFromAxisAngle(up, -Math.atan2(dz, dx)));
      };
      treadCount = 0;
      centers.forEach(([x, z], index) => {
        const prefix = `silo-${index}`, radius = .225, height = bulk.siloHeights[index];
        const shellTop = .58 + height, capTop = shellTop + .085;
        // A high outlet clears the retained belt's .466-high side frame even
        // for the front row. Only the narrow drop enters its open central trough.
        const hopper = add(`${prefix}-hopper`, 'hopper', 'wall',
          primitive('layout-hopper', () => new THREE.CylinderGeometry(.225, .04, .09, detail ? 40 : 16)), [x, .535, z]);
        const shell = cylinder(`${prefix}-shell`, 'silo-shell', 'wall', radius, .58, shellTop, x, z, detail ? 48 : 20);
        const cap = add(`${prefix}-cap`, 'silo-cap', 'wall',
          primitive('cap', () => new THREE.ConeGeometry(radius, .085, detail ? 40 : 16)), [x, shellTop + .0425, z]);
        join(hopper, shell, [x, .58, z]); join(shell, cap, [x, shellTop, z]);
        // Rear and centerline bents leave the fixed collector lane clear even
        // at the front-row limit; their feet still bracket the shell's center.
        for (const dx of [-.17, .17]) for (const dz of [-.20, 0]) {
          const foot = box(`${prefix}-foot-${dx}-${dz}`, 'ground-foot', 'wall', [.07, .02, .07], [x + dx, .15, z + dz]);
          const leg = box(`${prefix}-leg-${dx}-${dz}`, 'silo-leg', 'metal', [.04, .42, .04], [x + dx, .37, z + dz]);
          join(foot, 'quay', [x + dx, GROUND, z + dz], 'ground');
          join(leg, foot, [x + dx, .16, z + dz]);
        }
        for (const dz of [-.20, 0]) {
          const head = box(`${prefix}-crosshead-${dz}`, 'hopper-support-crosshead', 'metal',
            [.38, .035, .04], [x, .58, z + dz]);
          for (const dx of [-.17, .17]) join(head, `${prefix}-leg-${dx}-${dz}`, [x + dx, .5725, z + dz]);
          join(head, shell, [x, .5875, z + dz]);
        }
        for (const dx of [-.08, .08]) for (const dz of [-.08, .08]) {
          const support = box(`${prefix}-gallery-seat-${dx}-${dz}`, 'gallery-shell-bearing', 'metal',
            [.016, deckBottom - shellTop, .016], [x + dx, (shellTop + deckBottom) / 2, z + dz]);
          join(support, shell, [x + dx, shellTop, z + dz], 'shell-bearing');
          join(support, nodes[index], [x + dx, deckBottom, z + dz]);
        }
        for (const [bandIndex, fraction] of [.025 / height, 1 / 3, 2 / 3, 1 - .03 / height].entries()) {
          const y = .58 + height * fraction;
          const band = add(`${prefix}-band-${bandIndex}`, 'shell-band', 'metal',
            primitive('band', () => new THREE.TorusGeometry(.2265, .004, detail ? 4 : 3, detail ? 40 : 12)),
            [x, y, z], [1, 1, 1], new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2));
          join(band, shell, [x + radius, y, z], 'shell-attachment');
        }
        const directions = [index - 1, index + 1].filter(other => centers[other])
          .map(other => Math.atan2(centers[other][1] - z, centers[other][0] - x));
        const ladderPortal = [Math.asin(-.127 / railRadius), Math.asin(-.033 / railRadius)];
        const portalCenter = (ladderPortal[0] + ladderPortal[1]) / 2;
        const portalHalf = (ladderPortal[1] - ladderPortal[0]) / 2;
        const ladderAngle = [Math.PI / 2, 0, Math.PI, -Math.PI / 2,
          ...Array.from({ length: 16 }, (_, step) => step * Math.PI / 8)].find(angle => {
          if (directions.some(direction => angleDistance(angle + portalCenter, direction) <
            portalHalf + Math.asin(.09 / railRadius) + .02)) return false;
          const rungZs = [.225, .237].flatMap(radial => [-.132, -.028]
            .map(tangent => z + Math.sin(angle) * radial + Math.cos(angle) * tangent));
          if (!(Math.max(...rungZs) < -.108 || Math.min(...rungZs) > .068)) return false;
          const footZs = [.2185, .2435].flatMap(radial => [-.1395, -.0205]
            .map(tangent => z + Math.sin(angle) * radial + Math.cos(angle) * tangent));
          if (Math.min(...footZs) < -.89 || Math.max(...footZs) > .89) return false;
          return [.06, .25].every(radial => [-.14, -.02].every(tangent =>
            z + Math.sin(angle) * radial + Math.cos(angle) * tangent >= -.925));
        });
        if (ladderAngle === undefined) throw new RangeError(`No clear ladder access for ${prefix} at [${x},${z}]`);
        const localPoint = (radial, tangent, y) => [
          x + Math.cos(ladderAngle) * radial - Math.sin(ladderAngle) * tangent, y,
          z + Math.sin(ladderAngle) * radial + Math.cos(ladderAngle) * tangent,
        ];
        const ladderBox = (id, role, size, radial, tangent, y) => add(id, role, 'metal',
          primitive('box', () => new THREE.BoxGeometry(1, 1, 1)), localPoint(radial, tangent, y), size,
          new THREE.Quaternion().setFromAxisAngle(up, -ladderAngle));
        const ventAngle = [Math.PI * .75, -Math.PI * .75, Math.PI * .25, -Math.PI * .25, Math.PI, 0, Math.PI / 2, -Math.PI / 2]
          .find(angle => directions.every(direction => angleDistance(angle, direction) > .75) &&
            angleDistance(angle, ladderAngle + portalCenter) > .9);
        if (ventAngle === undefined) throw new RangeError(`No clear cap vent for ${prefix} at [${x},${z}]`);
        const ventX = x + Math.cos(ventAngle) * .19, ventZ = z + Math.sin(ventAngle) * .19;
        const boot = cylinder(`${prefix}-vent-boot`, 'cap-vent-flashing', 'metal', .026, shellTop - .006, shellTop + .018, ventX, ventZ);
        const vent = cylinder(`${prefix}-vent`, 'cap-vent', 'metal', .019, shellTop + .012, shellTop + .105, ventX, ventZ);
        const hood = cylinder(`${prefix}-vent-cap`, 'cap-vent-hood', 'roof', .026, shellTop + .101, shellTop + .113, ventX, ventZ);
        join(boot, cap, [ventX, shellTop + .006, ventZ], 'cap-penetration');
        join(vent, boot, [ventX, shellTop + .015, ventZ]); join(hood, vent, [ventX, shellTop + .103, ventZ]);

        const [ladderX, , ladderZ] = localPoint(.231, -.08, 0);
        ladderCenters.push(ladderX);
        const landing = ladderBox(`${prefix}-landing`, 'ladder-landing', [.19, .018, .12], .155, -.08, deckTop - .009);
        join(landing, nodes[index], localPoint(.075, -.08, deckTop - .009));
        for (const side of [-1, 1]) {
          const tangent = -.08 + side * .047;
          const returnRadius = Math.sqrt(railRadius ** 2 - tangent ** 2);
          const foot = ladderBox(`${prefix}-ladder-foot-${side}`, 'ladder-foot', [.025, .01, .025], .231, tangent, .145);
          const rail = ladderBox(`${prefix}-ladder-rail-${side}`, 'ladder-rail',
            [.01, handrailY - .15, .009], .231, tangent, (handrailY + .15) / 2);
          join(foot, 'quay', localPoint(.231, tangent, GROUND), 'ground'); join(rail, foot, localPoint(.231, tangent, .15));
          join(rail, landing, localPoint(.231, tangent, deckTop - .004));
          const returnRail = beam(`${prefix}-ladder-return-${side}`, 'landing-handrail', 'metal',
            localPoint(.231, tangent, handrailY), localPoint(returnRadius, tangent, handrailY));
          join(returnRail, rail, localPoint(.231, tangent, handrailY));
          const post = beam(`${prefix}-landing-post-${side}`, 'landing-handrail-post', 'metal',
            localPoint(returnRadius, tangent, deckTop), localPoint(returnRadius, tangent, handrailY), .0045);
          join(post, nodes[index], localPoint(returnRadius, tangent, deckTop));
          join(post, returnRail, localPoint(returnRadius, tangent, handrailY));
          for (const [level, fraction] of (detail ? [.12, .5, .88] : [.15, .85]).entries()) {
            const y = .58 + height * fraction, segments = detail ? 48 : 20, intersections = [];
            for (let edge = 0; edge < segments; edge++) {
              const projected = [edge, edge + 1].map(vertex => {
                const angle = vertex * Math.PI * 2 / segments;
                const dx = Math.sin(angle) * radius, dz = Math.cos(angle) * radius;
                return [dx * Math.cos(ladderAngle) + dz * Math.sin(ladderAngle),
                  -dx * Math.sin(ladderAngle) + dz * Math.cos(ladderAngle)];
              });
              const [[ar, at], [br, bt]] = projected;
              if (Math.abs(bt - at) > 1e-12 && tangent >= Math.min(at, bt) && tangent <= Math.max(at, bt))
                intersections.push(ar + (tangent - at) * (br - ar) / (bt - at));
            }
            const wallRadius = Math.max(...intersections);
            const tie = beam(`${prefix}-ladder-tie-${side}-${level}`, 'ladder-standoff', 'metal',
              localPoint(wallRadius - .002, tangent, y), localPoint(.231, tangent, y), .005);
            join(tie, shell, localPoint(wallRadius - .001, tangent, y), 'wall-bearing');
            join(tie, rail, localPoint(.231, tangent, y));
          }
        }
        const rungCount = Math.ceil((deckTop - .20) / (detail ? .064 : .105));
        for (let rung = 0; rung <= rungCount; rung++) {
          const y = .19 + (deckTop - .025 - .19) * rung / rungCount;
          const step = ladderBox(`${prefix}-rung-${rung}`, 'ladder-rung', [.012, .007, .103], .231, -.08, y);
          for (const side of [-1, 1]) join(step, `${prefix}-ladder-rail-${side}`, localPoint(.231, -.08 + side * .047, y));
        }
        const blocked = feedX => centers.some(([otherX, otherZ], other) => other !== index &&
          otherZ > z && otherZ < .06 && Math.abs(otherX - feedX) < .25);
        // Reserve the ascending loader's left side frame, not just its .8 X
        // centerline. A .70 station therefore needs a real offset drop.
        const feedX = [x, x + .255, x - .255].find(value => value >= -1.0 && value <= .69 && !blocked(value));
        if (feedX === undefined) throw new RangeError(`No clear collector feeder for ${prefix} at [${x},${z}]`);
        const route = [[x, feedY, z]];
        if (feedX !== x) route.push([x, feedY, z + .1], [feedX, feedY, z + .1]);
        route.push([feedX, feedY, -.02]);
        let previous = hopper;
        for (let segment = 1; segment < route.length; segment++) {
          const from = route[segment - 1], to = route[segment];
          const feeder = beam(`${prefix}-feeder-${segment}`, 'outlet-feeder', 'metal', from, to, .018);
          join(feeder, previous, from, segment === 1 ? 'outlet' : 'feeder-elbow');
          previous = feeder;
          if (Math.hypot(to[0] - from[0], to[2] - from[2]) <= .2) continue;
          const midpoint = from.map((value, axis) => (value + to[axis]) / 2);
          const foot = box(`${prefix}-feeder-foot-${segment}`, 'feeder-foot', 'wall', [.05, .02, .05],
            [midpoint[0], .15, midpoint[2]]);
          const support = cylinder(`${prefix}-feeder-support-${segment}`, 'feeder-support', 'metal',
            .011, .16, feedY, midpoint[0], midpoint[2], 6);
          join(foot, 'quay', [midpoint[0], GROUND, midpoint[2]], 'ground');
          join(support, foot, [midpoint[0], .16, midpoint[2]]); join(support, feeder, midpoint);
        }
        const drop = cylinder(`${prefix}-collector-drop`, 'collector-drop', 'metal', .018, .36, feedY, feedX, -.02, 8);
        join(drop, previous, [feedX, feedY, -.02]); join(drop, 'retained-collector', [feedX, .36, -.02], 'transfer-interface');
        silos.push({ index, shell, hopper, cap, height, center: [x, z], radius, shellBottom: .58, shellTop, capTop,
          collector: [feedX, .36, -.02], feederRoute: route, ladderCenter: [ladderX, ladderZ], ladderAngle, rungCount: rungCount + 1 });

        const tau = Math.PI * 2, intervals = [], portal = Math.asin(.09 / railRadius);
        const openings = [...directions.map(angle => [angle - portal, angle + portal]),
          [ladderAngle + Math.asin(-.127 / railRadius), ladderAngle + Math.asin(-.033 / railRadius)]];
        for (const [start, end] of openings) {
          const a = (start % tau + tau) % tau, b = a + end - start;
          intervals.push([a, Math.min(b, tau)]);
          if (b > tau) intervals.push([0, b - tau]);
        }
        intervals.sort((a, b) => a[0] - b[0]);
        const gaps = [];
        let cursor = 0;
        for (const [start, end] of intervals) {
          if (start > cursor + 1e-8) gaps.push([cursor, start]);
          cursor = Math.max(cursor, end);
        }
        if (cursor < tau - 1e-8) gaps.push([cursor, tau]);
        for (const [arc, [start, end]] of gaps.entries()) {
          const count = Math.ceil((end - start) / (detail ? Math.PI / 8 : Math.PI / 3));
          let previousRail;
          for (let station = 0; station <= count; station++) {
            const angle = start + (end - start) * station / count;
            const point = [x + Math.cos(angle) * railRadius, handrailY, z + Math.sin(angle) * railRadius];
            const bottom = [point[0], deckTop, point[2]];
            const post = beam(`gallery-node-post-${index}-${arc}-${station}`, 'gallery-rail-post', 'metal', bottom, point, .0045);
            join(post, nodes[index], bottom);
            if (previousRail) join(post, previousRail, point);
            if (station === count) continue;
            const next = start + (end - start) * (station + 1) / count;
            previousRail = beam(`gallery-node-rail-${index}-${arc}-${station}`, 'gallery-handrail', 'metal', point,
              [x + Math.cos(next) * railRadius, handrailY, z + Math.sin(next) * railRadius]);
            join(post, previousRail, point);
          }
        }
      });
      for (let index = 1; index < centers.length; index++) {
        const from = centers[index - 1], to = centers[index], dx = to[0] - from[0], dz = to[1] - from[1];
        const length = Math.hypot(dx, dz), unit = [dx / length, dz / length], side = [-unit[1], unit[0]];
        const deck = spanBox(`gallery-link-${index}`, 'maintenance-deck', [.025, .20], from, to, galleryY);
        join(deck, nodes[index - 1], [from[0], galleryY, from[1]]);
        join(deck, nodes[index], [to[0], galleryY, to[1]]);
        for (const sign of [-1, 1]) {
          const inset = Math.sqrt(railRadius ** 2 - .09 ** 2);
          const a = from.map((value, axis) => value + unit[axis] * inset + side[axis] * sign * .09);
          const b = to.map((value, axis) => value - unit[axis] * inset + side[axis] * sign * .09);
          const girder = spanBox(`gallery-link-girder-${index}-${sign}`, 'gallery-edge-girder', [.025, .012], a, b, deckBottom - .0125);
          join(girder, deck, [(a[0] + b[0]) / 2, deckBottom, (a[1] + b[1]) / 2]);
          const rail = beam(`gallery-link-rail-${index}-${sign}`, 'gallery-handrail', 'metal',
            [a[0], handrailY, a[1]], [b[0], handrailY, b[1]]);
          const count = Math.ceil((length - .21) / .18);
          for (let station = 0; station <= count; station++) {
            const x = a[0] + (b[0] - a[0]) * station / count, z = a[1] + (b[1] - a[1]) * station / count;
            const post = beam(`gallery-link-post-${index}-${sign}-${station}`, 'gallery-rail-post', 'metal',
              [x, deckTop, z], [x, handrailY, z], .0045);
            join(post, deck, [x, deckTop, z]); join(post, rail, [x, handrailY, z]);
          }
        }
        const count = Math.ceil((length - .24) / (detail ? .055 : .11));
        for (let station = 0; station <= count; station++) {
          const t = .12 + (length - .24) * station / count;
          const center = from.map((value, axis) => value + unit[axis] * t);
          const a = center.map((value, axis) => value - side[axis] * .098);
          const b = center.map((value, axis) => value + side[axis] * .098);
          const tread = spanBox(`gallery-tread-${treadCount++}`, 'gallery-tread', [.007, .008], a, b, deckTop + .0035, 'wall');
          join(tread, deck, [center[0], deckTop, center[1]]);
        }
      }
    }

    const facades = [], roofPlacements = [];
    for (const [name, x, z, width, depth, height, roofWidth, roofDepth, thickness] of [
      ['west', -1.3, expanded ? bulk.layout.officeZ[0] : .26, .68, .52, bulk.westOfficeHeight, .72, .57, .0445],
      ['east', 1.31, expanded ? bulk.layout.officeZ[1] : -.38, .52, .61, bulk.eastOfficeHeight, .56, .65, .035],
    ]) {
      const prefix = `${name}-office`, top = .16 + height, front = z + depth / 2, roofTop = top + thickness;
      const plinth = box(`${prefix}-plinth`, 'office-plinth', 'metal', [width, .02, depth], [x, .15, z]);
      // The retained collector crosses the old west office's rear-east corner.
      // Recess that corner, including its eave, without moving its foundation,
      // facade or overall X/Z bounds. A solid low office would intersect it.
      const shell = officeSlab(`${prefix}-shell`, 'office-shell', 'wall', width, depth, height,
        [x, .16 + height / 2, z], name === 'west' ? { x: .25, z: -.17 } : null);
      const roof = officeSlab(`${prefix}-roof`, 'office-roof', 'roof', roofWidth, roofDepth, thickness,
        [x, top + thickness / 2, z], name === 'west' ? { x: .255, z: -.18 } : null);
      join(plinth, 'quay', [x, GROUND, z], 'ground'); join(shell, plinth, [x, .16, z]); join(roof, shell, [x, top, z]);
      const trim = box(`${prefix}-trim`, 'office-accent-band', 'accent', [width, .012, .006], [x, top - .015, front + .003]);
      join(trim, shell, [x, top - .015, front], 'wall-bearing');
      const count = name === 'west' ? 4 : 3;
      for (let index = 0; index < count; index++) facades.push({
        kind: 'window', position: [name === 'west' ? -1.54 + index * .16 : 1.16 + index * .15,
          .16 + height * (name === 'west' ? .70 : .65), front],
        width: name === 'west' ? .095 : .074, height: Math.min(name === 'west' ? .075 : .06, height * .22),
      });
      if (name === 'west') {
        facades.push({ kind: 'personnel-door', position: [-1.42, .16, front], width: .12, height: height * .66 });
        for (const [index, fixtureX] of [-1.39, -1.16].entries()) roofPlacements.push({
          kind: index ? 'exhaust' : 'vent', position: [fixtureX, roofTop, expanded ? z - .04 : .22], width: .11, depth: .13, height: .07,
        });
      } else {
        const bodyTop = roofTop + .64, headerY = bodyTop + .027, headerZ = expanded ? z + .34 : -.04;
        for (const [index, flueX] of [1.14, 1.31, 1.48].entries()) {
          const foot = cylinder(`office-flue-${index}-foot`, 'flue-roof-flashing', 'metal', .08, roofTop, roofTop + .016, flueX, z);
          const flue = cylinder(`office-flue-${index}`, 'office-flue', 'metal', .068, roofTop + .008, bodyTop, flueX, z);
          const cap = cylinder(`office-flue-${index}-cap`, 'flue-cap', 'wall', .074, bodyTop, headerY, flueX, z);
          const branch = beam(`office-flue-${index}-branch`, 'flue-header-branch', 'metal',
            [flueX, headerY, z], [flueX, headerY, headerZ], .014);
          join(foot, roof, [flueX, roofTop, z]); join(flue, foot, [flueX, roofTop + .012, z]);
          join(cap, flue, [flueX, bodyTop, z]); join(branch, cap, [flueX, headerY, z]);
          join(branch, 'office-flue-header', [flueX, headerY, headerZ]);
        }
        beam('office-flue-header', 'flue-header', 'metal', [.99, headerY, headerZ], [1.48, headerY, headerZ], .014);
      }
      offices.push({ name, shell, roof, position: [x, .16, z], width, depth, height, wallTop: top, roofTop, facadeZ: front,
        collectorRecess: name === 'west' ? { wall: { minX: -1.05, maxZ: expanded ? z - .17 : .09 },
          roof: { minX: -1.045, maxZ: expanded ? z - .18 : .08 } } : null });
    }

    const specifications = {
      wall: { color: palette.wall, roughness: .72, metalness: .08 },
      roof: { color: palette.roof, roughness: .67, metalness: .28 },
      metal: { color: palette.metal, roughness: .49, metalness: .55 },
      accent: { color: palette.accent, roughness: .64, metalness: .22 },
    };
    for (const [finish, batch] of batches) {
      const geometry = new THREE.BufferGeometry(); owned.add(geometry);
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(batch.positions, 3));
      geometry.setAttribute('normal', new THREE.Float32BufferAttribute(batch.normals, 3));
      geometry.setAttribute('uv', new THREE.Float32BufferAttribute(batch.uvs, 2));
      geometry.computeBoundingBox(); geometry.computeBoundingSphere();
      const mesh = new THREE.Mesh(geometry, makeMaterial(`bulk-site-${finish}`, specifications[finish]));
      mesh.name = `bulk-site-${finish}`; mesh.castShadow = true; mesh.receiveShadow = true;
      mesh.userData.parts = batch.parts; group.add(mesh);
    }
    const facade = adoptFixtures(facadeFixtures(THREE, facades, { detail }), {
      'facade-leaf': palette.accent, 'facade-frame': palette.metal, 'facade-steel': palette.metal,
    });
    const rooftop = adoptFixtures(roofFixtures(THREE, roofPlacements, { detail }), {
      'roof-box-paint': palette.roof, 'roof-bevel-paint': palette.roof,
      'roof-box-steel': palette.metal, 'roof-bevel-steel': palette.metal,
      'roof-tube-steel': palette.metal, 'roof-cap-steel': palette.metal,
    });
    facades.forEach((fixture, index) => join(`facade-${index}`, fixture.position[0] < 0 ? 'west-office-shell' : 'east-office-shell',
      [...fixture.position], 'facade-plane'));
    roofPlacements.forEach((fixture, index) => join(`roof-fixture-${index}`, 'west-office-roof', [...fixture.position], 'roof-bearing'));
    group.updateMatrixWorld(true);
    const actualBudget = { drawObjects: 0, triangles: 0, materials: 0 };
    const materials = new Set();
    group.traverse(mesh => {
      if (!mesh.isMesh) return;
      actualBudget.drawObjects++;
      actualBudget.triangles += (mesh.geometry.index?.count ?? mesh.geometry.attributes.position.count) / 3 *
        (mesh.isInstancedMesh ? mesh.count : 1);
      materials.add(mesh.material);
    });
    actualBudget.materials = materials.size;
    if (actualBudget.drawObjects > 20 || actualBudget.triangles > (detail ? 20000 : 8000))
      throw new RangeError(`Bulk terminal site exceeds its geometry budget: ${actualBudget.drawObjects} draws, ${actualBudget.triangles} triangles`);
    group.userData = {
      assetFamily: 'bulk-terminal-site-v1', illustrative: true, detail, profile: structuredClone(profile),
      ownership: 'independent-per-call', disposed: false, parts, contacts, silos, offices,
      gallery: { centerY: galleryY, deckBottom, deckTop, handrailY, treadCount, ladderCenters,
        ...(expanded ? { path: bulk.layout.silos.map(center => [...center]), support: 'silo-shell-bearings' } : {}) },
      facadeFixtures: structuredClone(facade.userData.fixtures), roofFixtures: structuredClone(rooftop.userData.fixtures),
      collectorInterfaces: silos.map(silo => [...silo.collector]),
      dependencies: ['facade-fixtures-v1', 'roof-fixtures-v1'],
      bounds: boundsOf(new THREE.Box3().setFromObject(group, true)),
      budget: { drawObjects: 20, triangles: detail ? 20000 : 8000 }, actualBudget,
    };
    return group;
  } catch (error) {
    group.dispose();
    throw error;
  } finally {
    for (const geometry of scratch.values()) geometry.dispose();
  }
}
