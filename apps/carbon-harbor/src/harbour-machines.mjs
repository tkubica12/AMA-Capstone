// Ambient harbour machinery for the port dioramas: a slewing pedestal harbour crane moving big bags between a
// landside stack and a ship hatch, and rotating radar scanners (berthed-ship masts and port VTS towers).
// Pure procedural, instanced geometry. Every motion is a pure function of the ambient clock (seconds) and equals
// the built pose at t <= 0, so deterministic captures keep the resting diorama.
import { containerCraneLoads } from './container-cranes.mjs';

const smoother = value => value <= 0 ? 0 : value >= 1 ? 1 : Math.min(1, value * value * value * (value * (value * 6 - 15) + 10));
const wrap = angle => Math.atan2(Math.sin(angle), Math.cos(angle));

const PALETTE = Object.freeze({
  paint: { color: '#ad8057', roughness: .72, metalness: .38 },
  steel: { color: '#53636a', roughness: .61, metalness: .55 },
  pale: { color: '#b9c6c4', roughness: .73, metalness: .2 },
  dark: { color: '#2c3a40', roughness: .6, metalness: .4 },
  glass: { color: '#294851', roughness: .3, metalness: .24 },
  bag: { color: '#ddd8c9', roughness: .93, metalness: 0 },
  radar: { color: '#e3e6e1', roughness: .5, metalness: .2 },
});

/** Slewing pedestal crane proportions in port-local units (quay top at the base). */
export const HARBOUR_CRANE = Object.freeze({
  pedestal: .5, pivot: Object.freeze([0, .07, .075]), boom: 1.1, tip: -.022,
  bag: Object.freeze([.094, .09, .094]), sling: .032, block: .03, minRope: .1,
  // Duty cycle: an even half carries a bag landside -> ship, an odd half carries it back. Seconds.
  half: 34, period: 68, slew: 8, hoist: 3.5, hold: 1, idle: 2,
});

/**
 * Normalised duty state at ambient time `time`: slew 0 (ship) .. 1 (land), lower 0 (travel height) .. 1 (at the
 * target), and where the bag is ('land' | 'hook' | 'ship'). `available(from, to)` may veto a whole pair of halves
 * (for instance while the berthed ship is away); the crane then rests in its built pose.
 */
export function harbourCraneMotion(time, { delay = 0, available = () => true } = {}) {
  const rest = { slew: 0, lower: 0, bag: 'land' };
  const local = time - delay, { half, period, slew, hoist, hold, idle } = HARBOUR_CRANE;
  if (!(local > 0)) return rest;
  const pair = Math.floor(local / period);
  if (!available(delay + pair * period, delay + (pair + 1) * period)) return rest;
  const t = local - pair * period, u = t % half, even = t < half;
  const span = (from, duration) => smoother((u - from) / duration);
  // Phase boundaries shared by both halves.
  const a = idle, b = a + slew, c = b + hoist, d = c + hold, e = d + hoist, f = e + slew, g = f + hoist, h = g + hold;
  if (even) {
    if (u < a) return rest;
    if (u < b) return { slew: span(a, slew), lower: 0, bag: 'land' };
    if (u < c) return { slew: 1, lower: span(b, hoist), bag: 'land' };
    if (u < d) return { slew: 1, lower: 1, bag: u < c + hold / 2 ? 'land' : 'hook' };
    if (u < e) return { slew: 1, lower: 1 - span(d, hoist), bag: 'hook' };
    if (u < f) return { slew: 1 - span(e, slew), lower: 0, bag: 'hook' };
    if (u < g) return { slew: 0, lower: span(f, hoist), bag: 'hook' };
    if (u < h) return { slew: 0, lower: 1, bag: u < g + hold / 2 ? 'hook' : 'ship' };
    return { slew: 0, lower: 1 - span(h, hoist), bag: 'ship' };
  }
  // Odd half: pick the bag from the hatch and return it to the stack.
  const p = a + hoist, q = p + hold, r = q + hoist, s = r + slew, v = s + hoist, w = v + hold, x = w + hoist;
  if (u < a) return { slew: 0, lower: 0, bag: 'ship' };
  if (u < p) return { slew: 0, lower: span(a, hoist), bag: 'ship' };
  if (u < q) return { slew: 0, lower: 1, bag: u < p + hold / 2 ? 'ship' : 'hook' };
  if (u < r) return { slew: 0, lower: 1 - span(q, hoist), bag: 'hook' };
  if (u < s) return { slew: span(r, slew), lower: 0, bag: 'hook' };
  if (u < v) return { slew: 1, lower: span(s, hoist), bag: 'hook' };
  if (u < w) return { slew: 1, lower: 1, bag: u < v + hold / 2 ? 'hook' : 'land' };
  if (u < x) return { slew: 1, lower: 1 - span(w, hoist), bag: 'land' };
  return { slew: 1 - span(x, slew), lower: 0, bag: 'land' };
}

/**
 * Crane kinematics for one site: slew and luff angles reaching the ship and land targets, and hook heights.
 * `base` is the quay point under the slewing axis; `ship` and `land` are bag bottom centres. `turn` (+1/-1)
 * forces the slewing direction (0 = shortest).
 */
export function harbourCranePlan({ base, ship, land, turn = 0, pedestal = HARBOUR_CRANE.pedestal }) {
  const { pivot, boom, tip, bag, sling, block, minRope } = HARBOUR_CRANE;
  if (!(pedestal >= .3 && pedestal <= .9)) throw new RangeError('Harbour crane pedestal height out of range');
  const reach = point => ({ theta: Math.atan2(point[0] - base[0], point[2] - base[2]), radius: Math.hypot(point[0] - base[0], point[2] - base[2]) });
  const toShip = reach(ship), toLand = reach(land);
  // The rope leaves the tip sheave `tip` below the boom axis: pivot + boom cos(phi) - tip sin(phi) = radius.
  const length = Math.hypot(boom, tip), offset = Math.atan2(tip, boom);
  const luff = radius => {
    const phi = Math.acos(Math.max(-1, Math.min(1, (radius - pivot[2]) / length))) - offset;
    if (!(phi > .35 && phi < 1.25)) throw new RangeError(`Harbour crane target at reach ${radius.toFixed(3)} is outside the luffing range`);
    return phi;
  };
  const luffShip = luff(toShip.radius), luffLand = luff(toLand.radius), pivotY = base[1] + pedestal + pivot[1];
  let delta = wrap(toLand.theta - toShip.theta);
  if (turn > 0 && delta < 0) delta += Math.PI * 2;
  if (turn < 0 && delta > 0) delta -= Math.PI * 2;
  const tipY = phi => pivotY + boom * Math.sin(phi) + tip * Math.cos(phi);
  const travel = Math.min(tipY(luffShip), tipY(luffLand)) - minRope - block;
  const shipHook = ship[1] + bag[1] + sling, landHook = land[1] + bag[1] + sling;
  if (!(travel > Math.max(shipHook, landHook) + .1)) throw new RangeError('Harbour crane travel height must clear both targets');
  return Object.freeze({ base: Object.freeze([...base]), pedestal, thetaShip: toShip.theta, slew: delta, luffShip, luffLand, pivotY, travel,
    shipHook, landHook, ship: Object.freeze([...ship]), land: Object.freeze([...land]) });
}

// Reusable scratch objects (one module instance per page; animation is single-threaded).
let scratch;
const tools = THREE => scratch?.THREE === THREE ? scratch : (scratch = {
  THREE, up: new THREE.Vector3(0, 1, 0), a: new THREE.Vector3(), b: new THREE.Vector3(), c: new THREE.Vector3(),
  d: new THREE.Vector3(), e: new THREE.Vector3(), q: new THREE.Quaternion(), s: new THREE.Vector3(), m: new THREE.Matrix4(), n: new THREE.Matrix4(), r: new THREE.Matrix4(),
  slew: new THREE.Matrix4(), boom: new THREE.Matrix4(), hook: new THREE.Matrix4(), bag: new THREE.Matrix4(),
});
function beamInto(t, target, from, to, thickness) {
  t.c.subVectors(to, from); const length = Math.max(t.c.length(), 1e-6);
  t.q.setFromUnitVectors(t.up, t.c.multiplyScalar(1 / length));
  t.a.addVectors(from, to).multiplyScalar(.5);
  return target.compose(t.a, t.q, t.s.set(thickness, length, thickness));
}

/** Pose of one harbour crane at a duty state; writes frame matrices (port-local) into `out`. */
function cranePose(THREE, plan, state, shipNow, out) {
  const t = tools(THREE), { pivot, boom, tip, bag, sling } = HARBOUR_CRANE, { pedestal } = plan;
  const theta = plan.thetaShip + plan.slew * state.slew, phi = plan.luffShip + (plan.luffLand - plan.luffShip) * state.slew;
  out.slew.makeRotationY(theta).setPosition(plan.base[0], plan.base[1] + pedestal, plan.base[2]);
  out.boom.copy(out.slew).multiply(t.m.makeTranslation(0, pivot[1], pivot[2])).multiply(t.n.makeRotationX(-phi));
  out.tip.set(0, tip, boom).applyMatrix4(out.boom);
  // The hook hangs under the boom tip; near the ship it follows the hatch as the vessel swells.
  const atShip = state.slew === 0, target = atShip ? plan.shipHook + (shipNow[1] - plan.ship[1]) : plan.landHook;
  const hookY = plan.travel + (target - plan.travel) * state.lower, follow = atShip ? state.lower : 0;
  out.hookPoint.set(out.tip.x + (shipNow[0] - plan.ship[0]) * follow, hookY, out.tip.z + (shipNow[2] - plan.ship[2]) * follow);
  out.hook.makeRotationY(theta).setPosition(out.hookPoint);
  const yaw = plan.thetaShip + plan.slew;
  if (state.bag === 'hook') out.bag.makeRotationY(theta).setPosition(out.hookPoint.x, out.hookPoint.y - sling - bag[1], out.hookPoint.z);
  else if (state.bag === 'ship') out.bag.makeRotationY(plan.thetaShip).setPosition(shipNow[0], shipNow[1], shipNow[2]);
  else out.bag.makeRotationY(yaw).setPosition(plan.land[0], plan.land[1], plan.land[2]);
  return out;
}

function standard(THREE, finish) {
  const material = new THREE.MeshStandardMaterial(PALETTE[finish]); material.name = `machine-${finish}`; return material;
}

/**
 * A slewing pedestal harbour crane (plinth, pedestal, slewing house with cab and counterweight, A-frame, lattice
 * luffing boom, hoist rope, hook with slings) plus a small landside stack of big bags. Port-local units; add the
 * returned group directly to the port group. `ship` is the bag bottom centre on a hatch at rest and `shipLocal`
 * the same point in the berth's local frame (the bag rides the swell there).
 */
export function mobileHarbourCrane(THREE, { base, ship, shipLocal = null, land, stack = [], turn = 0, delay = 0, pedestal = HARBOUR_CRANE.pedestal }, { detail = true } = {}) {
  if (!THREE || typeof THREE.InstancedMesh !== 'function') throw new TypeError('Harbour crane requires THREE');
  for (const point of [base, ship, land]) if (!Array.isArray(point) || point.length !== 3 || !point.every(Number.isFinite))
    throw new TypeError('Harbour crane points must be finite [x, y, z]');
  const plan = harbourCranePlan({ base, ship, land, turn, pedestal });
  const { pivot, boom, bag, sling, block } = HARBOUR_CRANE, L = boom;
  const parts = [], v = (x, y, z) => new THREE.Vector3(x, y, z);
  const matrix = (position, size, rotationY = 0) => new THREE.Matrix4().compose(v(...position),
    new THREE.Quaternion().setFromAxisAngle(v(0, 1, 0), rotationY), v(...size));
  const box = (frame, finish, position, size, rotationY) => parts.push({ key: `box:${finish === 'glass' && !detail ? 'dark' : finish}`, frame, local: matrix(position, size, rotationY) });
  const cylinder = (frame, finish, position, diameter, height, shape = 'cylinder') =>
    parts.push({ key: `${shape}:${finish}`, frame, local: matrix(position, [diameter, height, diameter]) });
  const rod = (frame, finish, from, to, thickness) => {
    const t = tools(THREE);
    parts.push({ key: `box:${finish}`, frame, local: beamInto(t, new THREE.Matrix4(), v(...from), v(...to), thickness) });
  };
  const link = (finish, from, to, thickness) => parts.push({ key: `box:${finish}`, frame: 'link', from, to, thickness });
  const [bx, by, bz] = base;
  // Fixed: plinth, tapered pedestal, flange and access ladder.
  box('fixed', 'pale', [bx, by + .015, bz], [.2, .03, .2]);
  cylinder('fixed', 'paint', [bx, by + .03 + (pedestal - .045) / 2, bz], .088, pedestal - .045, 'taper');
  cylinder('fixed', 'dark', [bx, by + pedestal - .008, bz], .125, .016);
  if (detail) {
    const away = Math.atan2(bx - plan.ship[0], bz - plan.ship[2]), side = [Math.sin(away), Math.cos(away)], across = [side[1], -side[0]];
    for (const offset of [-.014, .014]) {
      const x = bx + side[0] * .052 + across[0] * offset, z = bz + side[1] * .052 + across[1] * offset;
      rod('fixed', 'steel', [x, by + .03, z], [x, by + pedestal - .02, z], .004);
    }
    for (let rung = 1; rung <= 6; rung++) {
      const y = by + .03 + rung * (pedestal - .06) / 7;
      box('fixed', 'steel', [bx + side[0] * .052, y, bz + side[1] * .052], [.03, .003, .003], away + Math.PI / 2);
    }
  }
  // Bags: the moving bag (frame 'bag') and the static stack share one composition.
  const bagParts = (frame, origin, yaw) => {
    const at = (x, y, z) => {
      if (frame !== 'fixed') return [x, y, z];
      return [origin[0] + Math.cos(yaw) * x + Math.sin(yaw) * z, origin[1] + y, origin[2] - Math.sin(yaw) * x + Math.cos(yaw) * z];
    };
    const r = frame === 'fixed' ? yaw : 0;
    box(frame, 'bag', at(0, bag[1] / 2, 0), [bag[0], bag[1], bag[2]], r);
    box(frame, 'paint', at(0, bag[1] * .56, 0), [bag[0] + .003, .012, bag[2] + .003], r);
    if (detail) {
      box(frame, 'bag', at(0, bag[1] + .005, 0), [bag[0] * .7, .01, bag[2] * .7], r);
      for (const x of [-1, 1]) for (const z of [-1, 1]) box(frame, 'dark', at(x * bag[0] * .4, bag[1] + .007, z * bag[2] * .4), [.007, .016, .007], r);
    }
  };
  const landYaw = plan.thetaShip + plan.slew;
  for (const [dx, dz] of stack) bagParts('fixed', [land[0] + dx, land[1], land[2] + dz], landYaw);
  bagParts('bag', null, 0);
  // Slewing frame: origin on the slewing ring, +Z towards the boom. A compact superstructure (within .12 of the
  // slewing axis) keeps the swinging house and counterweight off the animals' quay walk.
  cylinder('slew', 'dark', [0, .006, 0], .112, .012);
  box('slew', 'steel', [0, .021, -.015], [.11, .018, .17]);
  box('slew', 'pale', [0, .077, -.04], [.12, .094, .1]);
  box('slew', 'paint', [0, .13, -.04], [.12, .012, .106]);
  box('slew', 'dark', [0, .064, -.09], [.11, .07, .028]);
  box('slew', 'pale', [.068, .066, .042], [.05, .062, .058]);
  box('slew', 'glass', [.068, .079, .0715], [.042, .03, .004]);
  for (const x of [-.042, .042]) box('slew', 'steel', [x, .056, pivot[2]], [.014, .048, .044]);
  const apex = [0, .345, -.045];
  for (const x of [-.05, .05]) {
    rod('slew', 'paint', [x, .13, 0], apex, .017);
    rod('slew', 'paint', [x, .13, -.09], apex, .017);
  }
  box('slew', 'steel', [apex[0], apex[1] + .006, apex[2]], [.032, .026, .032]);
  if (detail) {
    box('slew', 'glass', [.0935, .079, .042], [.004, .028, .044]);
    for (const x of [-.0615, .0615]) for (let row = 0; row < 3; row++) box('slew', 'dark', [x, .055 + row * .022, -.04], [.003, .007, .08]);
    rod('slew', 'steel', [-.06, .03, .07], [.06, .03, .07], .004);
  }
  // Lattice boom in its own frame: origin at the foot pin, +Z along the boom.
  const chord = .016;
  for (const x of [-1, 1]) rod('boom', 'paint', [x * .036, 0, 0], [x * .013, 0, L - .028], chord);
  rod('boom', 'paint', [0, .048, .02], [0, .014, L - .05], chord);
  const bays = detail ? 8 : 3;
  for (let bay = 0; bay < bays; bay++) {
    const z0 = .02 + bay * (L - .09) / bays, z1 = .02 + (bay + 1) * (L - .09) / bays;
    const width = z => .036 - .023 * z / L, height = z => .048 - .034 * z / L;
    if (detail) for (const x of [-1, 1]) {
      const low = bay % 2 ? z1 : z0, high = bay % 2 ? z0 : z1;
      rod('boom', 'paint', [x * width(low), 0, low], [0, height(high), high], .006);
    } else rod('boom', 'paint', [-width(z1), 0, z1], [width(z1), 0, z1], .008);
  }
  box('boom', 'dark', [0, -.004, L - .012], [.044, .042, .05]);
  box('boom', 'steel', [0, .004, .004], [.09, .02, .026]);
  // Hook block, hook and slings (frame 'hook': origin at the sling eye).
  box('hook', 'paint', [0, block / 2 + .004, 0], [.03, block, .02]);
  box('hook', 'steel', [0, .001, 0], [.009, .01, .009]);
  if (detail) for (const x of [-1, 1]) for (const z of [-1, 1])
    rod('hook', 'dark', [0, 0, 0], [x * bag[0] * .4, -sling + .006, z * bag[2] * .4], .0028);
  // Luffing stays (A-frame apex to the boom) and the hoist rope (boom tip to the hook block).
  for (const x of [-.009, .009]) link('dark', { frame: 'slew', point: [x, apex[1], apex[2]] }, { frame: 'boom', point: [x, .05, L * .62] }, .0035);
  link('dark', { frame: 'boom', point: [0, -.022, L - .012] }, { frame: 'hook', point: [0, block + .004, 0] }, .0045);

  const group = new THREE.Group(); group.name = 'harbour-crane';
  const geometries = new Map(), materials = new Map(), batches = new Map();
  for (const [index, part] of parts.entries()) {
    if (!batches.has(part.key)) batches.set(part.key, []);
    batches.get(part.key).push(index);
  }
  const meshes = [];
  for (const [key, indices] of batches) {
    const [shape, finish] = key.split(':');
    if (!geometries.has(shape)) geometries.set(shape, shape === 'box' ? new THREE.BoxGeometry(1, 1, 1)
      : new THREE.CylinderGeometry(shape === 'taper' ? .4 : .5, .5, 1, detail ? 14 : 8));
    if (!materials.has(finish)) materials.set(finish, standard(THREE, finish === 'glass' && !detail ? 'dark' : finish));
    const mesh = new THREE.InstancedMesh(geometries.get(shape), materials.get(finish), indices.length);
    mesh.name = `harbour-crane-${shape}-${finish}`; mesh.castShadow = true; mesh.receiveShadow = true;
    mesh.userData.parts = indices.map(index => ({ frame: parts[index].frame }));
    for (const index of indices) parts[index].slot = { mesh, index: indices.indexOf(index) };
    meshes.push(mesh); group.add(mesh);
  }
  const fixed = parts.filter(part => part.frame === 'fixed'), moving = parts.filter(part => part.frame !== 'fixed');
  for (const part of fixed) part.slot.mesh.setMatrixAt(part.slot.index, part.local);
  group.userData = {
    ambient: 'harbour-crane', assetFamily: 'harbour-crane-v1', detail, plan, delay, shipLocal: shipLocal ? [...shipLocal] : null,
    moving, meshes, frames: { slew: new THREE.Matrix4(), boom: new THREE.Matrix4(), hook: new THREE.Matrix4(), bag: new THREE.Matrix4(),
      tip: new THREE.Vector3(), hookPoint: new THREE.Vector3() }, shipNow: [...ship], time: null,
  };
  poseHarbourCrane(THREE, group, harbourCraneMotion(0), plan.ship);
  for (const mesh of meshes) {
    mesh.computeBoundingBox();
    // Culling must cover every pose of the slewing boom, not only the built one.
    mesh.boundingSphere = new THREE.Sphere(v(bx, by + .8, bz), L + .75);
  }
  group.userData.time = 0;
  return group;
}

function poseHarbourCrane(THREE, crane, state, shipNow) {
  const data = crane.userData, frames = cranePose(THREE, data.plan, state, shipNow, data.frames), t = tools(THREE);
  const frameOf = name => frames[name];
  for (const part of data.moving) {
    if (part.frame === 'link') {
      t.d.fromArray(part.from.point).applyMatrix4(frameOf(part.from.frame));
      t.e.fromArray(part.to.point).applyMatrix4(frameOf(part.to.frame));
      beamInto(t, t.r, t.d, t.e, part.thickness);
      part.slot.mesh.setMatrixAt(part.slot.index, t.r);
    } else part.slot.mesh.setMatrixAt(part.slot.index, t.r.multiplyMatrices(frameOf(part.frame), part.local));
  }
  for (const mesh of data.meshes) mesh.instanceMatrix.needsUpdate = true;
  data.state = state;
}

/**
 * Moves one harbour crane to ambient time `time`; idempotent per time. `berth` (the berthed vessel, sharing the
 * crane's parent) lets a bag on the hatch ride the swell; `available` vetoes work while the vessel is away.
 */
export function animateHarbourCrane(THREE, crane, time, { berth = null, available = () => true } = {}) {
  const data = crane.userData;
  if (data.time === time) return false;
  const state = harbourCraneMotion(time, { delay: data.delay, available });
  let shipNow = data.plan.ship;
  if (berth && data.shipLocal) {
    berth.updateMatrix();
    const point = tools(THREE).c.fromArray(data.shipLocal).applyMatrix4(berth.matrix);
    shipNow = data.shipNow; shipNow[0] = point.x; shipNow[1] = point.y; shipNow[2] = point.z;
    // At rest the berth matrix reproduces the built point; keep the exact built value.
    if (time <= 0) shipNow = data.plan.ship;
  }
  poseHarbourCrane(THREE, crane, state, shipNow);
  data.time = time;
  return true;
}

// ---------------------------------------------------------------------------------------------------------------
// Radar scanners
// ---------------------------------------------------------------------------------------------------------------
export const RADAR = Object.freeze({ shipPeriod: 3.6, towerPeriod: 8.5 });
/** Scanner bearing in radians at ambient time `time` (exactly 0 at rest); continuous modulo one turn. */
export const radarAngle = (time, period) => time > 0 ? (time / period % 1) * Math.PI * 2 : 0;

function radarRotor(THREE, { length, detail, materials }) {
  const rotor = new THREE.Group(); rotor.name = 'radar-rotor';
  const geometry = new THREE.BoxGeometry(1, 1, 1);
  const add = (material, items) => {
    const mesh = new THREE.InstancedMesh(geometry, material, items.length);
    mesh.name = `radar-rotor-${material.name}`; mesh.castShadow = true; mesh.receiveShadow = true;
    items.forEach(([position, size], index) => mesh.setMatrixAt(index, new THREE.Matrix4().compose(
      new THREE.Vector3(...position), new THREE.Quaternion(), new THREE.Vector3(...size))));
    mesh.computeBoundingBox(); mesh.computeBoundingSphere(); rotor.add(mesh);
  };
  const h = length * .1;
  add(materials.dark, [[[0, h * .45, 0], [length * .2, h * .9, length * .18]], [[0, -h * .6, 0], [length * .09, h * 1.2, length * .09]]]);
  add(materials.radar, [
    [[0, h * 1.25, length * .03], [length, h * .9, length * .075]],
    ...(detail ? [[[0, h * 1.25, -length * .025], [length * .96, h * .45, length * .03]]] : []),
  ]);
  return rotor;
}

/** Finds the top of the aft mast fitting (or mast) of a vessel model, in the berth's local frame. */
export function vesselRadarMount(THREE, berth) {
  berth.updateMatrixWorld(true);
  const inverse = berth.matrixWorld.clone().invert(), point = new THREE.Vector3(), matrix = new THREE.Matrix4();
  let best = null;
  const consider = (candidate, aft) => { if (aft && (!best || candidate.y > best.y)) best = candidate.clone(); };
  const fittings = berth.getObjectByName('hero-mast-fittings');
  if (fittings?.isInstancedMesh) {
    for (let index = 0; index < fittings.count; index++) {
      fittings.getMatrixAt(index, matrix);
      point.set(0, .5, 0).applyMatrix4(matrix).applyMatrix4(fittings.matrixWorld).applyMatrix4(inverse);
      consider(point, point.z < 0);
    }
  }
  if (!best) berth.traverse(object => {
    if (!object.isMesh || object.isInstancedMesh || object.isSkinnedMesh) return;
    const box = new THREE.Box3().setFromObject(object).applyMatrix4(inverse), size = box.getSize(new THREE.Vector3());
    if (size.x < .07 && size.z < .07 && size.y > .2) consider(point.set((box.min.x + box.max.x) / 2, box.max.y, (box.min.z + box.max.z) / 2), box.max.z < 0);
  });
  if (!best) {
    const box = new THREE.Box3().setFromObject(berth).applyMatrix4(inverse);
    best = new THREE.Vector3(0, box.max.y, box.min.z * .55);
  }
  return best.toArray();
}

/** A small open-array scanner on the berthed vessel's mast; add to the berth (it rides the swell). */
export function vesselRadar(THREE, berth, { detail = true } = {}) {
  const mount = vesselRadarMount(THREE, berth);
  const materials = { dark: standard(THREE, 'dark'), radar: standard(THREE, 'radar') };
  const group = new THREE.Group(); group.name = 'radar-ship'; group.position.fromArray(mount);
  const rotor = radarRotor(THREE, { length: .125, detail, materials }); rotor.position.y = .0155; group.add(rotor);
  group.userData = { ambient: 'radar', assetFamily: 'radar-v1', period: RADAR.shipPeriod, mount, time: 0 };
  return group;
}

/** A slim VTS lattice mast with a slower scanner, standing on a roof or quay at `position` (port-local). */
export function portRadar(THREE, { position, height = .3, phase = 0 }, { detail = true } = {}) {
  if (!Array.isArray(position) || position.length !== 3 || !position.every(Number.isFinite)) throw new TypeError('Port radar needs a finite position');
  const materials = { dark: standard(THREE, 'dark'), radar: standard(THREE, 'radar'), steel: standard(THREE, 'steel') };
  const group = new THREE.Group(); group.name = 'radar-vts'; group.position.fromArray(position);
  const geometry = new THREE.BoxGeometry(1, 1, 1), items = [], t = tools(THREE), v = (x, y, z) => new THREE.Vector3(x, y, z);
  const legs = detail ? 4 : 3, foot = .048, head = .018;
  const corner = (index, r, y) => { const a = phase + index * Math.PI * 2 / legs + Math.PI / legs; return v(Math.cos(a) * r, y, Math.sin(a) * r); };
  for (let leg = 0; leg < legs; leg++) {
    items.push(beamInto(t, new THREE.Matrix4(), corner(leg, foot, 0), corner(leg, head, height), .008));
    for (const level of detail ? [.3, .62] : [.45]) {
      const r = foot + (head - foot) * level;
      items.push(beamInto(t, new THREE.Matrix4(), corner(leg, r, height * level), corner(leg + 1, r, height * level), .004));
    }
    if (detail) items.push(beamInto(t, new THREE.Matrix4(), corner(leg, foot, 0), corner(leg + 1, foot + (head - foot) * .3, height * .3), .0035));
  }
  items.push(new THREE.Matrix4().compose(v(0, height + .005, 0), new THREE.Quaternion(), v(.06, .01, .06)));
  items.push(new THREE.Matrix4().compose(v(0, .004, 0), new THREE.Quaternion(), v(foot * 2.5, .008, foot * 2.5)));
  const mast = new THREE.InstancedMesh(geometry, materials.steel, items.length);
  mast.name = 'radar-vts-mast'; mast.castShadow = true; mast.receiveShadow = true;
  items.forEach((matrix, index) => mast.setMatrixAt(index, matrix));
  mast.computeBoundingBox(); mast.computeBoundingSphere(); group.add(mast);
  const rotor = radarRotor(THREE, { length: .17, detail, materials }); rotor.position.y = height + .02; group.add(rotor);
  group.userData = { ambient: 'radar', assetFamily: 'radar-v1', period: RADAR.towerPeriod, time: 0 };
  return group;
}

/** Turns a radar group's scanner to ambient time `time`; idempotent. */
export function animateRadar(radar, time) {
  const data = radar.userData;
  if (data.time === time) return false;
  // Looked up by name (userData stays plain data, so clones of a ship keep their own scanner).
  radar.getObjectByName('radar-rotor').rotation.y = radarAngle(time, data.period);
  data.time = time;
  return true;
}

// ---------------------------------------------------------------------------------------------------------------
// Per-port composition. Port-local [x, z]; heights come from the actual models (roofs, quay, hatch covers).
// Crane sites were chosen by a swept-collision search over each port's actual coarse and detailed models
// (see tests/harbour-machines.test.mjs): clear of buildings, conveyors, lamps, bollards, the berthed ship's
// superstructure and the animals' quay walk, with the bag hoisted above the tallest animal while slewing.
// ---------------------------------------------------------------------------------------------------------------
export const PORT_MACHINES = Object.freeze({
  'port-sines': Object.freeze({ vts: Object.freeze([-1.3, .5]),
    crane: Object.freeze({ base: Object.freeze([-.35, 1.27]), land: Object.freeze([-.45, .71]), hatch: 0, stack: Object.freeze([[.105, 0], [-.105, 0]]), delay: 4 }) }),
  'port-barcelona': Object.freeze({ vts: Object.freeze([1.3, -.42]) }),
  // A multipurpose crane beside the gantry crane, working the forward hatch of the general-cargo ship.
  'port-tangier': Object.freeze({ vts: Object.freeze([0, -.44]),
    crane: Object.freeze({ base: Object.freeze([.5, 1.27]), land: Object.freeze([.5, .71]), hatch: 2, stack: Object.freeze([[.105, 0], [-.105, 0]]), delay: 15 }) }),
  'port-odesa': Object.freeze({ vts: Object.freeze([-1.3, .6]),
    crane: Object.freeze({ base: Object.freeze([.8, 1.27]), land: Object.freeze([1.2, .71]), hatch: 1, stack: Object.freeze([[.105, 0], [-.105, 0]]), delay: 11 }) }),
  'port-ain-sokhna': Object.freeze({ vts: Object.freeze([-1.3, .5]),
    crane: Object.freeze({ base: Object.freeze([-.45, 1.27]), land: Object.freeze([-.45, .71]), hatch: 3, stack: Object.freeze([[.105, 0], [-.105, 0]]), turn: -1, delay: 7,
      // A taller pedestal: the boom swings clear above the dromedary's head.
      pedestal: .84 }) }),
});

/** First surface under port-local [x, z] (port-local y), ignoring `skip` objects; null over open water. */
export function surfaceBelow(THREE, port, [x, z], skip = []) {
  port.updateMatrixWorld(true);
  const origin = port.localToWorld(new THREE.Vector3(x, 8, z)), ray = new THREE.Raycaster(origin, new THREE.Vector3(0, -1, 0));
  const ignored = new Set();
  for (const object of skip) object?.traverse(child => ignored.add(child));
  const hit = ray.intersectObject(port, true).find(item => !ignored.has(item.object) && item.object.visible !== false);
  return hit ? port.worldToLocal(hit.point.clone()).y : null;
}

/** The bag set-down point on a closed hatch of the berthed vessel: port-local and berth-local. */
export function hatchTarget(THREE, port, berth, hatchZ) {
  berth.updateMatrix(); const inner = berth.children[0]; inner.updateMatrix();
  const point = new THREE.Vector3(0, 0, hatchZ).applyMatrix4(inner.matrix).applyMatrix4(berth.matrix);
  port.updateMatrixWorld(true);
  const ray = new THREE.Raycaster(port.localToWorld(new THREE.Vector3(point.x, 8, point.z)), new THREE.Vector3(0, -1, 0));
  const hit = ray.intersectObject(berth, true)[0];
  if (!hit) throw new RangeError('Harbour crane hatch target misses the vessel');
  const ship = port.worldToLocal(hit.point.clone());
  const local = ship.clone().applyMatrix4(berth.matrix.clone().invert());
  return { ship: ship.toArray(), local: local.toArray() };
}

/**
 * Adds a port's ambient machinery to a port model (port-local group): a radar on the berthed ship, a VTS radar,
 * the boxes carried by container cranes and, where sited, a slewing harbour crane. Returns what was added.
 */
export function addPortMachines(THREE, port, { portId, berth = null, hatches = [], detail = true, sites = PORT_MACHINES } = {}) {
  const site = sites[portId] ?? {}, added = {};
  if (berth) { added.shipRadar = vesselRadar(THREE, berth, { detail }); berth.add(added.shipRadar); }
  const cranes = port.getObjectByName('container-cranes');
  if (cranes) { added.loads = containerCraneLoads(THREE, cranes, { detail }); port.add(added.loads); }
  if (site.vts) {
    const y = surfaceBelow(THREE, port, site.vts, [berth, added.loads]);
    if (y == null) throw new Error(`No roof under the ${portId} VTS radar`);
    added.vts = portRadar(THREE, { position: [site.vts[0], y, site.vts[1]], phase: .4 }, { detail }); port.add(added.vts);
  }
  if (site.crane && berth) {
    const { base, land, hatch, stack = [], turn = 0, delay = 0, pedestal } = site.crane;
    const skip = [berth, added.loads, added.vts];
    const quay = surfaceBelow(THREE, port, base, skip), ground = surfaceBelow(THREE, port, land, skip);
    try {
      const target = hatchTarget(THREE, port, berth, hatches[hatch].z);
      added.crane = mobileHarbourCrane(THREE, { base: [base[0], quay, base[1]], land: [land[0], ground, land[1]], ship: target.ship,
        shipLocal: target.local, stack, turn, delay, pedestal }, { detail });
      port.add(added.crane);
    } catch (error) {
      // A berth arranged differently from the site's own (diagnostic placements) leaves the hatch out of reach.
      if (!(error instanceof RangeError)) throw error;
    }
  }
  return added;
}
