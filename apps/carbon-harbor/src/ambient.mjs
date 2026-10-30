// Ambient life for the harbour diorama: pure functions of the ambient clock (seconds).
// Every offset is exactly zero at t = 0, so deterministic captures keep the built scene.
import { animateContainerCranes, animateCraneLoads } from './container-cranes.mjs';
import { animateHarbourCrane, animateRadar } from './harbour-machines.mjs';

const PORT_SEEDS = { 'port-sines': .13, 'port-barcelona': .41, 'port-tangier': .67, 'port-odesa': .29, 'port-ain-sokhna': .83 };
const settle = time => { const u = Math.min(1, Math.max(0, time) / 6); return u * u * (3 - 2 * u); };

/**
 * Berthed-vessel swell in port-local units/radians, faded in over 6 s from rest: heave, roll and pitch, plus a
 * sideways sway along the beam, a little surge along the keel and yaw. Zero-mean, so the hull keeps its berth.
 */
export function berthMotion(time, portId) {
  const seed = (PORT_SEEDS[portId] ?? .5) * Math.PI * 2, fade = settle(time);
  const wave = (period, phase, second = period * 1.618, share = .3) =>
    (1 - share) * Math.sin(time * Math.PI * 2 / period + phase) + share * Math.sin(time * Math.PI * 2 / second + phase * 1.9);
  return {
    heave: .014 * fade * wave(6.4, seed),
    roll: .03 * fade * wave(7.9, seed * 1.7),
    pitch: .006 * fade * wave(11.2, seed * 2.3),
    sway: .04 * fade * wave(9.7, seed * 2.9),
    surge: .014 * fade * wave(13.3, seed * 3.1),
    yaw: .014 * fade * wave(15.1, seed * 1.3),
  };
}

function ambientParts(THREE, port) {
  if (port.userData.ambientParts) return port.userData.ambientParts;
  const cranes = [], loads = [], machines = [], radars = [], lines = [];
  port.traverse(object => {
    if (object.name === 'container-cranes') cranes.push(object);
    else if (object.userData.ambient === 'crane-loads') loads.push(object);
    else if (object.userData.ambient === 'harbour-crane') machines.push(object);
    else if (object.userData.ambient === 'radar') radars.push(object);
    if (object.name?.startsWith('mooring-line-')) lines.push(object);
  });
  const berth = port.userData.berth, materials = new Set();
  berth?.traverse(object => { if (object.material) for (const item of [object.material].flat()) materials.add(item); });
  // Mooring lines stay made fast ashore and follow the ship's fairlead: a shear that fixes the shore end.
  const fast = berth ? lines.filter(line => line.userData.endpoints).map(line => {
    const { local, ship, shore } = line.userData.endpoints;
    line.updateMatrix(); line.matrixAutoUpdate = false;
    const axis = new THREE.Vector3(...ship).sub(new THREE.Vector3(...shore));
    return { line, base: line.matrix.clone(), local: new THREE.Vector3(...local), ship: new THREE.Vector3(...ship), shore: new THREE.Vector3(...shore),
      axis, scale: 1 / axis.lengthSq(), along: axis.dot(new THREE.Vector3(...shore)) };
  }) : [];
  port.userData.ambientParts = { cranes, loads, machines, radars, berth, lines, fast, materials: [...materials], opacity: 1,
    base: berth ? { x: berth.position.x, y: berth.position.y, z: berth.position.z, pitch: berth.rotation.x, yaw: berth.rotation.y, roll: berth.rotation.z } : null, time: 0,
    scratch: { point: new THREE.Vector3(), shear: new THREE.Matrix4() } };
  // Yaw outermost, so pitch and roll act about the vessel's own axes.
  if (berth) berth.rotation.order = 'YXZ';
  return port.userData.ambientParts;
}

// The berthed vessel occasionally leaves and later returns: unberth, turn, sail out (fading), stay away,
// sail in, turn and berth. Port-local units; `lane.heading` is the open-water course (0 = away from the quay, +z)
// and `lane.outTurn` / `lane.inTurn` the signed turns, so a vessel can swing away from nearby land.
export const VOYAGE = Object.freeze({ period: 600, starts: { 'port-sines': 150, 'port-barcelona': 270, 'port-tangier': 390, 'port-odesa': 510, 'port-ain-sokhna': 630 },
  drift: .5, turnDrift: .25, distance: 3.2, fadeFrom: 1.6 });
const smooth = value => value <= 0 ? 0 : value >= 1 ? 1 : value * value * (3 - 2 * value);
const wrap = angle => Math.atan2(Math.sin(angle), Math.cos(angle));
export function berthVoyage(time, portId, lane, baseYaw) {
  const rest = { lateral: 0, travel: 0, yaw: baseYaw, opacity: 1, moored: true, along: lane?.heading ?? 0 };
  const start = VOYAGE.starts[portId];
  if (!lane || start == null || time < start) return rest;
  const t = (time - start) % VOYAGE.period, outYaw = baseYaw + lane.outTurn, inYaw = baseYaw - lane.inTurn;
  const span = (from, to) => smooth((t - from) / (to - from));
  const fade = travel => 1 - smooth((travel - VOYAGE.fadeFrom) / (VOYAGE.distance - VOYAGE.fadeFrom));
  if (t < 25) return { ...rest, lateral: VOYAGE.drift * span(0, 25), moored: t < 2 };
  if (t < 55) return { ...rest, lateral: VOYAGE.drift + VOYAGE.turnDrift * span(25, 55), yaw: baseYaw + lane.outTurn * span(25, 55), moored: false };
  if (t < 125) {
    const u = (t - 55) / 70, travel = VOYAGE.distance * u * u;
    return { ...rest, lateral: VOYAGE.drift + VOYAGE.turnDrift, travel, yaw: outYaw, opacity: fade(travel), moored: false };
  }
  if (t < 185) return { ...rest, lateral: VOYAGE.drift + VOYAGE.turnDrift, travel: VOYAGE.distance, yaw: outYaw, opacity: 0, moored: false };
  if (t < 255) {
    const u = 1 - (t - 185) / 70, travel = VOYAGE.distance * u * u;
    return { ...rest, lateral: VOYAGE.drift + VOYAGE.turnDrift, travel, yaw: inYaw, opacity: fade(travel), moored: false };
  }
  if (t < 285) return { ...rest, lateral: VOYAGE.drift + VOYAGE.turnDrift * (1 - span(255, 285)), yaw: baseYaw - lane.inTurn * (1 - span(255, 285)), moored: false };
  if (t < 310) return { ...rest, lateral: VOYAGE.drift * (1 - span(285, 310)), moored: t > 308 };
  return rest;
}

/** Chooses an open-water lane for the voyage, or null. `toGeo` maps port-local [x, z] to lon/lat; `isLand` tests it. */
export function voyageHeading(isLand, toGeo, berth = [0, 2.08], { baseYaw = Math.PI / 2, halfLength = .95, halfBeam = .3 } = {}) {
  const outside = VOYAGE.drift + VOYAGE.turnDrift, centre = [berth[0], berth[1] + outside];
  const wet = ([x, z]) => !isLand(toGeo([x, z]));
  const hull = (x, z, yaw, points) => {
    const ahead = [Math.sin(yaw), Math.cos(yaw)], side = [ahead[1], -ahead[0]];
    for (const along of [-halfLength, 0, halfLength]) for (const across of [-halfBeam, 0, halfBeam])
      points.push([x + ahead[0] * along + side[0] * across, z + ahead[1] * along + side[1] * across]);
    return points;
  };
  // Drift corridor away from the quay with the berthed orientation.
  const drift = [];
  for (let step = 0; step <= 4; step++) hull(berth[0], berth[1] + outside * step / 4, baseYaw, drift);
  if (!drift.every(wet)) return null;
  for (const heading of [0, .45, -.45, .9, -.9, 1.35, -1.35]) {
    const lane = [];
    for (let travel = 0; travel <= VOYAGE.distance + 1e-9; travel += .2)
      hull(centre[0] + Math.sin(heading) * travel, centre[1] + Math.cos(heading) * travel, heading, lane);
    if (!lane.every(wet)) continue;
    // A berth-aligned hull turning out and turning back sweeps different orientations (the footprint repeats
    // every half turn), so both turns are checked.
    const sweep = (from, turn) => {
      const points = [];
      for (let step = 0; step <= 12; step++) hull(centre[0], centre[1], from + turn * step / 12, points);
      return points.every(wet);
    };
    const outTurn = wrap(heading - baseYaw), inTurn = wrap(baseYaw - heading - Math.PI);
    if (sweep(baseYaw, outTurn) && sweep(baseYaw - inTurn, inTurn)) return { heading, outTurn, inTurn };
  }
  return null;
}

function setOpacity(parts, opacity) {
  if (parts.opacity === opacity) return;
  for (const material of parts.materials) {
    const transparent = opacity < 1;
    if (material.transparent !== transparent) { material.transparent = transparent; material.needsUpdate = true; }
    material.opacity = opacity;
  }
  parts.berth.visible = opacity > .001;
  parts.opacity = opacity;
}

/** Applies crane, vessel swell and voyage motion to one port model (coarse or detail tier); idempotent per time. */
export function animatePort(THREE, port, time, { lane = null } = {}) {
  const parts = ambientParts(THREE, port);
  if (parts.time === time) return false;
  const portId = port.userData.entityId;
  if (parts.berth) {
    const { heave, roll, pitch, sway, surge, yaw } = berthMotion(time, portId), base = parts.base;
    const voyage = berthVoyage(time, portId, lane, base.yaw), heading = voyage.yaw + yaw;
    // Lateral drift moves away from the quay (+z); travel follows the open-water lane. Sway acts along the
    // hull's beam (local +x) and surge along its keel (local +z).
    const x = Math.sin(voyage.along) * voyage.travel + Math.cos(heading) * sway + Math.sin(heading) * surge;
    const z = voyage.lateral + Math.cos(voyage.along) * voyage.travel - Math.sin(heading) * sway + Math.cos(heading) * surge;
    parts.berth.position.set(base.x + x, base.y + heave, base.z + z);
    parts.berth.rotation.set(base.pitch + pitch, heading, base.roll + roll);
    if (time <= 0) { parts.berth.position.set(base.x, base.y, base.z); parts.berth.rotation.set(base.pitch, base.yaw, base.roll); }
    setOpacity(parts, voyage.opacity);
    for (const line of parts.lines) line.visible = voyage.moored;
    parts.berth.updateMatrix();
    const inner = parts.berth.children[0], { point, shear } = parts.scratch;
    inner?.updateMatrix();
    for (const fast of parts.fast) {
      // Displacement of the ship end, applied in proportion along the shore -> ship axis (shore end fixed).
      point.copy(fast.local).applyMatrix4(inner.matrix).applyMatrix4(parts.berth.matrix).sub(fast.ship);
      const { axis, scale, along } = fast, dx = point.x * scale, dy = point.y * scale, dz = point.z * scale;
      shear.set(
        1 + dx * axis.x, dx * axis.y, dx * axis.z, -dx * along,
        dy * axis.x, 1 + dy * axis.y, dy * axis.z, -dy * along,
        dz * axis.x, dz * axis.y, 1 + dz * axis.z, -dz * along,
        0, 0, 0, 1);
      fast.line.matrix.multiplyMatrices(shear, fast.base);
      if (time <= 0) fast.line.matrix.copy(fast.base);
      fast.line.matrixWorldNeedsUpdate = true;
    }
  }
  for (const cranes of parts.cranes) animateContainerCranes(THREE, cranes, time);
  for (const loads of parts.loads) animateCraneLoads(THREE, loads, time);
  const available = lane ? (from, to) => !voyageOverlaps(portId, from, to) : () => true;
  for (const crane of parts.machines) animateHarbourCrane(THREE, crane, time, { berth: parts.berth, available });
  for (const radar of parts.radars) animateRadar(radar, time);
  parts.time = time;
  return true;
}

/** Whether the berthed vessel of `portId` is away (or leaving/arriving) at any time in [from, to]. */
export function voyageOverlaps(portId, from, to, margin = 5) {
  const start = VOYAGE.starts[portId];
  if (start == null) return false;
  const first = Math.floor((from - start - 310 - margin) / VOYAGE.period), last = Math.floor((to - start + margin) / VOYAGE.period);
  for (let k = Math.max(0, first); k <= last; k++) {
    const leave = start + k * VOYAGE.period - margin, back = start + k * VOYAGE.period + 310 + margin;
    if (from < back && to > leave) return true;
  }
  return false;
}

// Animal visits: a port's local animal strolls along a route, stops to look at the audience, rests, gets up
// and leaves by the other end. Port-local units; the direction alternates per visit. The world picks, per
// visit, the candidate route best seen from the current camera among those valid for that port.
export const ANIMAL_VISITS = Object.freeze({
  period: 40, deck: .14, pace: .6, fade: 1, lookFor: 1.6, restFor: 5.5, settle: 1.2,
  // Every port is visited every 40 s; staggered so the harbours take turns.
  starts: Object.freeze({ 'port-sines': 6, 'port-odesa': 14, 'port-tangier': 22, 'port-barcelona': 30, 'port-ain-sokhna': 38 }),
  // Withers height: playful diorama giants, about 35-60 px tall at 1080p presentation framing.
  display: Object.freeze({ 'portuguese-water-dog': .41, 'ginger-cat': .35, 'barbary-macaque': .38, 'brown-bear': .5, dromedary: .62 }),
  path: Object.freeze([[-1.62, .7], [-1.3, 1.02], [1.3, 1.02], [1.62, .7]]),
});
// Waterside working quay (clear of crane legs and lowered spreaders), and land strips behind and beside the
// quay. Land routes are validated against the coastline, terrain slope and port structures before use.
export const ANIMAL_ROUTES = Object.freeze([
  Object.freeze({ id: 'quay', deck: true, points: ANIMAL_VISITS.path }),
  ...[-1.25, -1.55, -1.9].map(z => Object.freeze({ id: `land-back-${-z}`, deck: false, points: Object.freeze([[-2.3, z], [2.3, z]]) })),
  ...[-1.25, -1.55, -1.9].flatMap(z => [['west', -2.4, -.2], ['east', .2, 2.4]].map(([half, from, to]) =>
    Object.freeze({ id: `land-back-${half}-${-z}`, deck: false, points: Object.freeze([[from, z], [to, z]]) }))),
  ...[2.1, 2.45].flatMap(x => [1, -1].map(side => Object.freeze({ id: `land-${side > 0 ? 'east' : 'west'}-${x}`, deck: false,
    points: Object.freeze([[side * x, -1.4], [side * x, 1.1]]) }))),
]);
export const routeLength = points => segments(points).reduce((sum, segment) => sum + segment.length, 0);
/** Points every `step` along a route, with their distance from the start. */
export function sampleRoute(points, step = .1) {
  const total = routeLength(points), count = Math.max(1, Math.ceil(total / step));
  return Array.from({ length: count + 1 }, (_, index) => { const s = total * index / count; return { s, point: along(points, s) }; });
}
export const animalVisitIndex = (time, portId) => {
  const start = ANIMAL_VISITS.starts[portId];
  return start == null || time < start ? null : Math.floor((time - start) / ANIMAL_VISITS.period);
};
const segments = points => points.slice(1).map((point, index) => {
  const from = points[index], length = Math.hypot(point[0] - from[0], point[1] - from[1]);
  return { from, to: point, length };
});
function along(points, distance) {
  let rest = distance;
  const parts = segments(points);
  for (const segment of parts) {
    if (rest <= segment.length || segment === parts.at(-1)) {
      const u = Math.min(1, Math.max(0, rest / segment.length));
      return [segment.from[0] + (segment.to[0] - segment.from[0]) * u, segment.from[1] + (segment.to[1] - segment.from[1]) * u];
    }
    rest -= segment.length;
  }
  return [...points.at(-1)];
}
// Speed ramps up and down linearly; returns the travelled distance and the speed share at time t.
function trapezoid(distance, speed, up, down) {
  const cruise = Math.max(0, distance - speed * (up + down) / 2), duration = up + down + cruise / speed;
  return { duration, at: t => {
    if (t <= 0) return { s: 0, share: 0 };
    if (t < up) return { s: speed * t * t / (2 * up), share: t / up };
    if (t < up + cruise / speed) return { s: speed * up / 2 + speed * (t - up), share: 1 };
    if (t < duration) { const left = duration - t; return { s: distance - speed * left * left / (2 * down), share: left / down }; }
    return { s: distance, share: 0 };
  } };
}
/**
 * Pure visit state at ambient time `time`, or null when no animal is out. `species` is the kit metadata.
 * Returns port-local position/heading and the poseAnimal inputs (cycle from travelled metres: no foot sliding).
 */
export function animalVisit(time, portId, speciesId, species, route = ANIMAL_VISITS.path, stopShare = null, reverse = null) {
  const start = ANIMAL_VISITS.starts[portId], display = ANIMAL_VISITS.display[speciesId];
  if (start == null || display == null || !species || time < start) return null;
  const visit = Math.floor((time - start) / ANIMAL_VISITS.period), t = (time - start) % ANIMAL_VISITS.period;
  const reversed = reverse ?? visit % 2 === 1, points = reversed ? [...route].reverse() : route;
  const total = segments(points).reduce((sum, segment) => sum + segment.length, 0), scale = display / species.heightMetres;
  // The stop is given along the authored route; odd visits walk it in reverse.
  const stopAt = stopShare ?? (visit % 3 === 1 ? .42 : .5);
  const speed = species.walkSpeed * ANIMAL_VISITS.pace * scale, stop = total * (reversed ? 1 - stopAt : stopAt);
  const first = trapezoid(stop, speed, .7, 1), second = trapezoid(total - stop, speed, 1, .7);
  const pause = ANIMAL_VISITS.lookFor + ANIMAL_VISITS.restFor + 2 * ANIMAL_VISITS.settle;
  const duration = first.duration + pause + second.duration;
  if (t >= duration) return null;
  let s, share, rest = 0, look = 0;
  if (t < first.duration) ({ s, share } = first.at(t));
  else if (t < first.duration + pause) {
    const p = t - first.duration, rise = ANIMAL_VISITS.lookFor + ANIMAL_VISITS.settle + ANIMAL_VISITS.restFor;
    s = stop; share = 0;
    look = smooth(p / .9) * (1 - smooth((p - pause + .9) / .9));
    rest = smooth((p - ANIMAL_VISITS.lookFor) / ANIMAL_VISITS.settle) * (1 - smooth((p - rise) / ANIMAL_VISITS.settle));
  } else { const next = second.at(t - first.duration - pause); s = stop + next.s; share = next.share; }
  const position = along(points, s), ahead = along(points, Math.min(total, s + .12)), behind = along(points, Math.max(0, s - .12));
  const heading = Math.atan2(ahead[0] - behind[0], ahead[1] - behind[1]);
  const opacity = Math.min(1, t / ANIMAL_VISITS.fade, (duration - t) / ANIMAL_VISITS.fade);
  return { visit, position, heading, scale, deck: ANIMAL_VISITS.deck, opacity: Math.max(0, opacity),
    walk: share, cycle: s / scale / species.strideMetres, rest, lookWeight: look, elapsed: t, duration,
    // Distance along the route as authored (not reversed), for height lookup.
    along: reversed ? total - s : s };
}
