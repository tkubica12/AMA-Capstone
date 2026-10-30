import { cargoContainers } from './cargo-containers.mjs';

const FOOT_Z = [-.29, .01];
// Original six-sided diagonal ends project beyond the 1.65-unit boom chords.
// Connected end plates retain that production footprint without lengthening rails.
const BOOM_ENDS = [-.62723288, 1.03723288];

/**
 * Bottom-centered, +Y-up container gantries; +Z is the waterside boom.
 * Positions and Y rotations are illustrative scene units/radians. Both tiers keep
 * the original .2-square spreader at local [0, .79, .86] and its .75 load plane.
 * Running strips are flush embedded rail-head surfaces, supported by the caller's
 * ground plane at position.y, not raised rails or modeled underground rail bodies.
 * Detail spends four box instances on load-bearing header shoes rather than
 * subpixel machinery slits; the coarse tier and every structural socket stay fixed.
 * Resources belong to this call: dispose instanced meshes and deduplicated
 * geometries/materials through the scene owner's normal disposal traversal.
 */
export function containerCranes(THREE, fixtures, { detail = true } = {}) {
  if (!THREE || typeof THREE.Group !== 'function' || typeof THREE.InstancedMesh !== 'function')
    throw new TypeError('Container cranes require THREE');
  if (!Array.isArray(fixtures) || fixtures.length === 0)
    throw new TypeError('Container cranes require nonempty fixtures');
  if (typeof detail !== 'boolean') throw new TypeError('Container crane detail must be boolean');
  for (const fixture of fixtures) {
    if (!fixture || !Array.isArray(fixture.position) || fixture.position.length !== 3 ||
        ![0, 1, 2].every(axis => Number.isFinite(fixture.position[axis])) ||
        (fixture.rotation !== undefined && !Number.isFinite(fixture.rotation)))
      throw new TypeError('Container crane fixtures require finite position and rotation');
  }
  const clonedFixtures = structuredClone(fixtures);

  const batches = new Map(), attachments = [], frames = [];
  const pose = new THREE.Object3D(), up = new THREE.Vector3(0, 1, 0);
  for (const [fixtureIndex, fixture] of fixtures.entries()) {
    const frame = new THREE.Matrix4().makeRotationY(fixture.rotation ?? 0).setPosition(...fixture.position);
    frames.push(frame);
    const world = point => new THREE.Vector3(...point).applyMatrix4(frame).toArray();
    const contacts = [], feet = [];
    const contact = (name, a, b, point) => contacts.push({ name, parts: [a, b], point: world(point) });
    const add = (id, role, material, position, size, quaternion, geometry = 'box') => {
      pose.position.fromArray(position); pose.scale.fromArray(size);
      pose.quaternion.copy(quaternion ?? new THREE.Quaternion()); pose.updateMatrix();
      const matrix = new THREE.Matrix4().multiplyMatrices(frame, pose.matrix);
      const smallest = Math.min(...size);
      if (!matrix.elements.every(value => Number.isFinite(Math.fround(value))) ||
          matrix.elements.slice(12, 15).some(value => Math.fround(value + smallest) === Math.fround(value)))
        throw new RangeError('Container crane position exceeds renderable numeric range');
      const key = `${geometry}:${material}`;
      if (!batches.has(key)) batches.set(key, []);
      batches.get(key).push({ matrix, fixtureIndex, id, role });
    };
    const box = (id, role, material, position, size) => add(id, role, material, position, size);
    const beam = (id, role, material, from, to, thickness) => {
      const a = new THREE.Vector3(...from), b = new THREE.Vector3(...to), direction = b.clone().sub(a);
      add(id, role, material, a.clone().add(b).multiplyScalar(.5).toArray(),
        [thickness, direction.length(), thickness], new THREE.Quaternion().setFromUnitVectors(up, direction.normalize()));
    };
    const legX = (side, y) => side * (.268 - .088 * (y - .07) / 1.22);

    // Wheels already touch the quay. A flush head preserves that contact without
    // burying their treads in an added solid or moving any wheel/fixture socket.
    for (const side of [-1, 1]) {
      const x = side * .268, head = `running-head-${side}`;
      add(head, 'running-head', 'rail', [x, 0, -.08], [.02, .64, 1],
        new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2), 'rail');
      for (const edge of [-1, 1]) {
        const bed = `running-bed-${side}-${edge}`;
        box(bed, 'running-bed', 'pale', [x + edge * .014, .0015, -.08], [.008, .003, .64]);
        contact(`${bed}-head`, bed, head, [x + edge * .01, 0, -.08]);
      }
    }

    // A bogie is reused at each frame foot; wheels, sill and inclined leg share
    // real intersections rather than hanging individually from a scenegraph.
    const bogie = (side, z, index) => {
      const id = `foot-${side}-${index}`, x = side * .268;
      box(id, 'bogie', 'steel', [x, .0615, z], [.084, .033, .14]);
      for (const end of [-1, 1]) {
        const wheel = `${id}-wheel-${end}`, wz = z + end * .04;
        add(wheel, 'travel-wheel', 'steel', [x, .026, wz], [.026, .02, .026],
          new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI / 2), 'wheel');
        feet.push({ name: wheel, point: world([x, 0, wz]) });
        contact(`${wheel}-axle`, wheel, id, [x, .049, wz]);
        contact(`${wheel}-running-head`, wheel, `running-head-${side}`, [x, 0, wz]);
      }
      return id;
    };
    for (const [index, z] of FOOT_Z.entries()) {
      const header = `header-${index}`;
      box(header, 'portal-header', 'paint', [0, 1.29, z], [.62, .07, .08]);
      for (const side of [-1, 1]) {
        const foot = bogie(side, z, index), leg = `leg-${side}-${index}`, knee = `knee-${side}-${index}`;
        beam(leg, 'portal-leg', 'paint', [side * .268, .07, z], [side * .18, 1.29, z], .045);
        contact(`${leg}-foot`, leg, foot, [side * .268, .072, z]);
        contact(`${leg}-head`, leg, header, [side * .18, 1.29, z]);
        beam(knee, 'portal-knee', 'paint', [legX(side, .44), .44, z], [side * .085, 1.29, z], .018);
        contact(`${knee}-leg`, knee, leg, [legX(side, .44), .44, z]);
        contact(`${knee}-head`, knee, header, [side * .085, 1.29, z]);
      }
    }
    for (const side of [-1, 1]) {
      const sill = `sill-${side}`;
      box(sill, 'longitudinal-sill', 'paint', [side * .268, .098, -.14], [.038, .04, .3]);
      for (const [index, z] of FOOT_Z.entries())
        contact(`${sill}-${index}`, sill, `foot-${side}-${index}`, [side * .268, .078, z]);
      for (const [index, reverse] of (detail ? [false, true] : [false]).entries()) {
        const from = [legX(side, .18), .18, FOOT_Z[reverse ? 1 : 0]];
        const to = [legX(side, 1.18), 1.18, FOOT_Z[reverse ? 0 : 1]];
        const id = `side-brace-${side}-${index}`;
        beam(id, 'longitudinal-brace', 'steel', from, to, .012);
        contact(`${id}-low`, id, `leg-${side}-${reverse ? 1 : 0}`, from);
        contact(`${id}-high`, id, `leg-${side}-${reverse ? 0 : 1}`, to);
      }
    }

    const bays = detail ? 8 : 4;
    for (const side of [-1, 1]) {
      const x = side * .064, lower = `lower-chord-${side}`, upper = `upper-chord-${side}`;
      box(lower, 'boom-lower-chord', 'paint', [x, 1.334, .2], [.024, .032, 1.65]);
      box(upper, 'boom-upper-chord', 'paint', [x, 1.5595, .2], [.024, .036, 1.65]);
      for (const [index, z] of FOOT_Z.entries())
        contact(`${lower}-portal-${index}`, lower, `header-${index}`, [x, 1.322, z]);
      for (let node = 0; node <= bays; node++) {
        const z = -.607 + 1.614 * node / bays, post = `boom-post-${side}-${node}`;
        beam(post, 'boom-vertical', 'paint', [x, 1.334, z], [x, 1.5595, z], .012);
        contact(`${post}-lower`, post, lower, [x, 1.334, z]);
        contact(`${post}-upper`, post, upper, [x, 1.5595, z]);
        if (node === bays) continue;
        const next = -.607 + 1.614 * (node + 1) / bays;
        const from = [x, node % 2 ? 1.5595 : 1.334, z], to = [x, node % 2 ? 1.334 : 1.5595, next];
        const diagonal = `boom-web-${side}-${node}`;
        beam(diagonal, 'boom-diagonal', 'paint', from, to, .012);
        contact(`${diagonal}-a`, diagonal, node % 2 ? upper : lower, from);
        contact(`${diagonal}-b`, diagonal, node % 2 ? lower : upper, to);
      }
    }
    for (let node = 0; node <= bays; node++) {
      const end = node === 0 || node === bays;
      const z = node === 0 ? BOOM_ENDS[0] + .013 : node === bays ? BOOM_ENDS[1] - .013 : -.607 + 1.614 * node / bays;
      for (const [tier, y] of [['lower', 1.334], ['upper', 1.5595]]) {
        const id = `boom-tie-${tier}-${node}`;
        box(id, 'boom-cross-tie', 'paint', [0, y, z], [.128, .012, end ? .026 : .012]);
        for (const side of [-1, 1])
          contact(`${id}-${side}`, id, `${tier}-chord-${side}`, [side * .064, y, z]);
      }
    }

    box('machinery-bed', 'machinery-bed', 'steel', [0, 1.357, -.42], [.18, .02, .24]);
    box('machinery-house', 'machinery-house', 'pale', [0, 1.4095, -.42], [.11, .085, .18]);
    contact('machinery-mount', 'machinery-house', 'machinery-bed', [0, 1.367, -.42]);
    for (const side of [-1, 1])
      contact(`machinery-chord-${side}`, 'machinery-bed', `lower-chord-${side}`, [side * .064, 1.349, -.42]);

    box('cab', 'operator-cab', 'pale', [.195, 1.19, -.29], [.15, .15, .17]);
    box('cab-floor', 'cab-platform', 'steel', [.195, 1.108, -.29], [.18, .018, .19]);
    box('cab-window-front', 'cab-glazing', 'glass', [.195, 1.208, -.203], [.106, .062, .006]);
    box('cab-window-side', 'cab-glazing', 'glass', [.271, 1.208, -.29], [.004, .062, .108]);
    contact('cab-hanger', 'cab', 'header-0', [.18, 1.26, -.29]);
    contact('cab-floor-contact', 'cab', 'cab-floor', [.195, 1.116, -.29]);
    contact('cab-front-glazing', 'cab', 'cab-window-front', [.195, 1.208, -.205]);
    contact('cab-side-glazing', 'cab', 'cab-window-side', [.27, 1.208, -.29]);

    box('trolley', 'trolley', 'steel', [0, 1.312, .86], [.164, .036, .152]);
    for (const side of [-1, 1])
      contact(`trolley-track-${side}`, 'trolley', `lower-chord-${side}`, [side * .064, 1.325, .86]);
    for (const end of [-1, 1]) {
      const z = .86 + end * .089, id = `spreader-end-${end}`;
      box(id, 'spreader-end', 'steel', [0, .8, z], [.2, .06, .022]);
      for (const side of [-1, 1]) {
        const lock = `twistlock-${side}-${end}`, lz = .86 + end * .084;
        box(lock, 'twistlock', 'steel', [side * .085, .7625, lz], [.018, .025, .018]);
        contact(`${lock}-end`, lock, id, [side * .085, .772, lz]);
      }
    }
    for (const side of [-1, 1]) {
      const id = `spreader-side-${side}`;
      box(id, 'spreader-side', 'steel', [side * .086, .798, .86], [.028, .04, .156]);
      for (const end of [-1, 1])
        contact(`${id}-${end}`, id, `spreader-end-${end}`, [side * .086, .8, .86 + end * .078]);
    }
    for (const end of [-1, 1]) {
      const z = .86 + end * .055, pickup = `spreader-pickup-${end}`;
      box(pickup, 'spreader-pickup', 'steel', [0, .823, z], [.172, .014, .018]);
      for (const side of [-1, 1]) {
        contact(`${pickup}-${side}`, pickup, `spreader-side-${side}`, [side * .086, .817, z]);
        const rope = `hoist-${side}-${end}`;
        beam(rope, 'hoist-rope', 'steel', [side * .061, .83, z], [side * .061, 1.294, z], .0038);
        contact(`${rope}-spreader`, rope, pickup, [side * .061, .83, z]);
        contact(`${rope}-trolley`, rope, 'trolley', [side * .061, 1.294, z]);
      }
    }

    if (detail) {
      for (const z of [-.32, -.26]) {
        const id = `ladder-rail-${z}`;
        beam(id, 'ladder-stringer', 'steel', [.287, .19, z], [.287, 1.11, z], .006);
        for (const y of [.2, .65, 1.1]) {
          const bracket = `${id}-bracket-${y}`;
          beam(bracket, 'ladder-bracket', 'steel', [legX(1, y), y, z], [.287, y, z], .008);
          contact(`${bracket}-ladder`, bracket, id, [.287, y, z]);
          // The bracket reaches the leg's center plane, not just its bounding box.
          beam(`${bracket}-seat`, 'ladder-seat', 'steel', [legX(1, y), y, z], [legX(1, y), y, -.29], .008);
          contact(`${bracket}-seat`, bracket, `${bracket}-seat`, [legX(1, y), y, z]);
          contact(`${bracket}-leg`, `${bracket}-seat`, 'leg-1-0', [legX(1, y), y, -.29]);
        }
        contact(`${id}-platform`, id, 'cab-floor', [.285, 1.107, z]);
      }
      for (let step = 0; step <= 10; step++) {
        const y = .2 + step * .09, id = `ladder-rung-${step}`;
        box(id, 'ladder-rung', 'steel', [.287, y, -.29], [.009, .006, .06]);
        for (const z of [-.32, -.26]) contact(`${id}-${z}`, id, `ladder-rail-${z}`, [.287, y, z]);
      }
      for (const [index, z] of FOOT_Z.entries()) for (const side of [-1, 1]) {
        const id = `header-shoe-${side}-${index}`;
        box(id, 'header-shoe', 'steel', [legX(side, 1.26), 1.26, z], [.068, .12, .096]);
        contact(`${id}-leg`, id, `leg-${side}-${index}`, [legX(side, 1.22), 1.22, z]);
        contact(`${id}-header`, id, `header-${index}`, [side * .18, 1.29, z]);
      }
    }
    attachments.push({
      fixtureIndex, ground: [...fixture.position], rotation: fixture.rotation ?? 0, feet, contacts,
      boomRear: world([0, 1.334, BOOM_ENDS[0]]), boomTip: world([0, 1.334, BOOM_ENDS[1]]),
      trolley: world([0, 1.294, .86]), spreader: world([0, .79, .86]), loadPlane: world([0, .75, .86]),
      loadFootprint: [[-.1, .75, .76], [.1, .75, .76], [.1, .75, .96], [-.1, .75, .96]].map(world),
    });
  }

  // Allocate only resources actually referenced by a batch, after all validation.
  const group = new THREE.Group(); group.name = 'container-cranes';
  const geometries = new Map(), materials = new Map();
  const palette = {
    paint: { color: '#ad8057', roughness: .72, metalness: .38 },
    steel: { color: '#53636a', roughness: .61, metalness: .55 },
    pale: { color: '#b9c6c4', roughness: .73, metalness: .2 },
    glass: { color: '#294851', roughness: .3, metalness: .24 },
  };
  // Depth bias resolves a deliberately coplanar inlay; geometry remains on ground.
  palette.rail = { ...palette.steel, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 };
  const localBounds = fixtures.map(() => new THREE.Box3()), bounds = new THREE.Box3();
  const inverses = frames.map(frame => frame.clone().invert()), point = new THREE.Vector3(), instance = new THREE.Matrix4();
  for (const [key, entries] of batches) {
    const [shape, finish] = key.split(':');
    if (!geometries.has(shape)) geometries.set(shape, shape === 'box' ?
      new THREE.BoxGeometry(1, 1, 1) : shape === 'rail' ? new THREE.PlaneGeometry(1, 1) : new THREE.CylinderGeometry(1, 1, 1, 8));
    if (!materials.has(finish)) {
      const material = new THREE.MeshStandardMaterial(palette[finish]); material.name = `crane-${finish}`;
      materials.set(finish, material);
    }
    const mesh = new THREE.InstancedMesh(geometries.get(shape), materials.get(finish), entries.length);
    mesh.name = `crane-${shape}-${finish}`; mesh.castShadow = true; mesh.receiveShadow = true;
    mesh.userData.parts = entries.map(({ fixtureIndex, id, role }) => ({ fixtureIndex, id, role }));
    const vertices = mesh.geometry.getAttribute('position');
    entries.forEach(({ matrix, fixtureIndex }, index) => {
      mesh.setMatrixAt(index, matrix); mesh.getMatrixAt(index, instance);
      for (let vertex = 0; vertex < vertices.count; vertex++) {
        point.fromBufferAttribute(vertices, vertex).applyMatrix4(instance); bounds.expandByPoint(point);
        localBounds[fixtureIndex].expandByPoint(point.applyMatrix4(inverses[fixtureIndex]));
      }
    });
    mesh.instanceMatrix.needsUpdate = true; mesh.computeBoundingBox(); mesh.computeBoundingSphere(); group.add(mesh);
  }
  const serialize = box => ({ min: box.min.toArray(), max: box.max.toArray() });
  attachments.forEach((attachment, index) => { attachment.localBounds = serialize(localBounds[index]); });
  group.userData = {
    assetFamily: 'container-cranes-v1', detail, fixtures: clonedFixtures, attachments, bounds: serialize(bounds),
  };
  return group;
}

// Ambient duty cycle in seconds. An even half lowers to a container on the waterside apron, locks it, hoists,
// trolleys landside, sets it down on the truck lane under the portal, releases and trolleys back; an odd half
// brings it back. Offsets are zero at t <= 0, so a resting capture keeps the built pose.
export const CRANE_CYCLE = Object.freeze({
  period: 64, half: 32, travel: -.975, drop: .64, idle: 1.5, lower: 4, lock: 1, trolley: 6.5, delays: Object.freeze([2, 21]),
  // Carried box (a stylised 20-foot container under the .2-square spreader), bottom-centred in crane space.
  load: Object.freeze({ width: .16, height: .11, depth: .2, position: Object.freeze([0, 0, .86]) }),
});
const ease = value => value <= 0 ? 0 : value >= 1 ? 1 : Math.min(1, value * value * value * (value * (value * 6 - 15) + 10));
/** Trolley travel (crane +Z), spreader drop and where the box is: 'apron' | 'spreader' | 'lane'. */
export function craneMotion(time, fixtureIndex = 0) {
  const local = time - CRANE_CYCLE.delays[fixtureIndex % CRANE_CYCLE.delays.length];
  if (!(local > 0)) return { travel: 0, drop: 0, load: 'apron' };
  const { period, half, travel: T, drop: D, idle, lower, lock, trolley } = CRANE_CYCLE;
  const t = local % period, u = t % half, span = (from, duration) => ease((u - from) / duration);
  const a = idle, b = a + lower, c = b + lock, d = c + lower, e = d + trolley, f = e + lower, g = f + lock, h = g + lower;
  if (t < half) {
    if (u < a) return { travel: 0, drop: 0, load: 'apron' };
    if (u < b) return { travel: 0, drop: D * span(a, lower), load: 'apron' };
    if (u < c) return { travel: 0, drop: D, load: u < b + lock / 2 ? 'apron' : 'spreader' };
    if (u < d) return { travel: 0, drop: D * (1 - span(c, lower)), load: 'spreader' };
    if (u < e) return { travel: T * span(d, trolley), drop: 0, load: 'spreader' };
    if (u < f) return { travel: T, drop: D * span(e, lower), load: 'spreader' };
    if (u < g) return { travel: T, drop: D, load: u < f + lock / 2 ? 'spreader' : 'lane' };
    if (u < h) return { travel: T, drop: D * (1 - span(g, lower)), load: 'lane' };
    return { travel: T * (1 - span(h, half - h)), drop: 0, load: 'lane' };
  }
  const p = a + trolley, q = p + lower, r = q + lock, s = r + lower, v = s + trolley, w = v + lower, x = w + lock;
  if (u < a) return { travel: 0, drop: 0, load: 'lane' };
  if (u < p) return { travel: T * span(a, trolley), drop: 0, load: 'lane' };
  if (u < q) return { travel: T, drop: D * span(p, lower), load: 'lane' };
  if (u < r) return { travel: T, drop: D, load: u < q + lock / 2 ? 'lane' : 'spreader' };
  if (u < s) return { travel: T, drop: D * (1 - span(r, lower)), load: 'spreader' };
  if (u < v) return { travel: T * (1 - span(s, trolley)), drop: 0, load: 'spreader' };
  if (u < w) return { travel: 0, drop: D * span(v, lower), load: 'spreader' };
  if (u < x) return { travel: 0, drop: D, load: u < w + lock / 2 ? 'spreader' : 'apron' };
  return { travel: 0, drop: D * (1 - span(x, half - x)), load: 'apron' };
}
const MOVING_ROLES = new Set(['trolley', 'spreader-end', 'twistlock', 'spreader-side', 'spreader-pickup', 'hoist-rope']);
const ROPE_LENGTH = 1.294 - .83;
/** Moves trolleys, spreaders and hoist ropes of a containerCranes group in place; idempotent for a given time. */
export function animateContainerCranes(THREE, group, time) {
  const data = group.userData;
  if (!data.motion) {
    data.motion = group.children.filter(mesh => mesh.isInstancedMesh && mesh.userData.parts).map(mesh => ({
      mesh, parts: mesh.userData.parts.flatMap((part, index) => MOVING_ROLES.has(part.role)
        ? [{ index, role: part.role, fixtureIndex: part.fixtureIndex, base: (() => { const m = new THREE.Matrix4(); mesh.getMatrixAt(index, m); return m; })() }] : []),
    })).filter(entry => entry.parts.length);
    data.scratch = { offset: new THREE.Vector3(), matrix: new THREE.Matrix4(), stretch: new THREE.Matrix4(), up: new THREE.Vector3(0, 1, 0) };
    data.motionTime = 0;
  }
  if (data.motionTime === time) return false;
  const { offset, matrix, stretch, up } = data.scratch;
  const motions = data.fixtures.map((fixture, index) => ({ ...craneMotion(time, index), rotation: fixture.rotation ?? 0 }));
  for (const { mesh, parts } of data.motion) {
    for (const part of parts) {
      const { travel, drop, rotation } = motions[part.fixtureIndex];
      const rope = part.role === 'hoist-rope', lowered = part.role === 'trolley' ? 0 : rope ? drop / 2 : drop;
      offset.set(0, -lowered, travel).applyAxisAngle(up, rotation);
      matrix.makeTranslation(offset.x, offset.y, offset.z).multiply(part.base);
      if (rope) matrix.multiply(stretch.makeScale(1, (ROPE_LENGTH + drop) / ROPE_LENGTH, 1));
      mesh.setMatrixAt(part.index, matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  }
  data.motionTime = time;
  return true;
}

/** The box each crane carries, resting on the waterside apron below its spreader (port-local, like the cranes). */
export function containerCraneLoads(THREE, cranes, { detail = true, colors = ['#3d6f8e', '#b4643c'] } = {}) {
  const fixtures = cranes.userData.fixtures, { width, height, depth, position } = CRANE_CYCLE.load;
  const group = cargoContainers(THREE, fixtures.map((fixture, index) => {
    const rotation = fixture.rotation ?? 0, [x, , z] = position;
    return { position: [fixture.position[0] + Math.cos(rotation) * x + Math.sin(rotation) * z, fixture.position[1],
      fixture.position[2] - Math.sin(rotation) * x + Math.cos(rotation) * z], rotation, width, height, depth, color: colors[index % colors.length] };
  }), { detail });
  group.name = 'container-crane-loads';
  group.userData.ambient = 'crane-loads';
  group.userData.craneFixtures = structuredClone(fixtures);
  for (const mesh of group.children) {
    // Carried boxes travel the boom and the hoist height: widen culling bounds once.
    mesh.computeBoundingSphere(); mesh.boundingSphere.radius += 1.1;
  }
  return group;
}

/** Places each crane's box (apron, spreader or truck lane) at ambient time `time`; idempotent. */
export function animateCraneLoads(THREE, group, time) {
  const data = group.userData;
  if (!data.motion) {
    data.motion = group.children.filter(mesh => mesh.isInstancedMesh).map(mesh => ({ mesh, parts: mesh.userData.parts.map((part, index) => {
      const base = new THREE.Matrix4(); mesh.getMatrixAt(index, base); return { index, fixtureIndex: part.fixtureIndex, base };
    }) }));
    data.scratch = { offset: new THREE.Vector3(), matrix: new THREE.Matrix4(), up: new THREE.Vector3(0, 1, 0),
      offsets: data.craneFixtures.map(() => new THREE.Vector3()) };
    data.motionTime = 0;
  }
  if (data.motionTime === time) return false;
  const { offset, matrix, up, offsets } = data.scratch, rise = CRANE_CYCLE.drop;
  data.craneFixtures.forEach((fixture, index) => {
    const { travel, drop, load } = craneMotion(time, index), target = offsets[index];
    if (load === 'apron') target.set(0, 0, 0);
    else if (load === 'lane') target.set(0, 0, CRANE_CYCLE.travel);
    else target.set(0, rise - drop, travel);
    target.applyAxisAngle(up, fixture.rotation ?? 0);
  });
  for (const { mesh, parts } of data.motion) {
    for (const part of parts) {
      offset.copy(offsets[part.fixtureIndex]);
      mesh.setMatrixAt(part.index, matrix.makeTranslation(offset.x, offset.y, offset.z).multiply(part.base));
    }
    mesh.instanceMatrix.needsUpdate = true;
  }
  data.motionTime = time;
  return true;
}
