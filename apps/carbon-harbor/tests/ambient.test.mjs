import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { containerCranes, craneMotion, animateContainerCranes, CRANE_CYCLE, containerCraneLoads, animateCraneLoads } from '../src/container-cranes.mjs';
import { berthMotion, animatePort, berthVoyage, voyageHeading, voyageOverlaps, VOYAGE, animalVisit, animalVisitIndex, ANIMAL_VISITS, ANIMAL_ROUTES, sampleRoute, routeLength } from '../src/ambient.mjs';
import { ANIMAL_SPECIES } from '../src/animals.mjs';

const THREE = createRequire(new URL('../../../tools/ui-framework-tools/package.json', import.meta.url))('three');
const fixtures = [{ position: [-.95, .14, .49] }, { position: [.95, .14, .49], rotation: .4 }];
const matrices = group => group.children.flatMap(mesh => Array.from({ length: mesh.count }, (_, index) => {
  const matrix = new THREE.Matrix4(); mesh.getMatrixAt(index, matrix); return matrix.elements.map(value => +value.toFixed(9));
}));
const partWorld = (group, role, fixtureIndex, point) => {
  for (const mesh of group.children) {
    const index = mesh.userData.parts.findIndex(part => part.role === role && part.fixtureIndex === fixtureIndex);
    if (index < 0) continue;
    const matrix = new THREE.Matrix4(); mesh.getMatrixAt(index, matrix);
    return new THREE.Vector3(...point).applyMatrix4(matrix);
  }
  throw new Error(`No ${role}`);
};

test('ambient crane work is zero at rest, bounded, continuous and periodic, and only hoists at the travel ends', () => {
  assert.deepEqual(craneMotion(0, 0), { travel: 0, drop: 0, load: 'apron' });
  assert.deepEqual(craneMotion(-5, 1), { travel: 0, drop: 0, load: 'apron' });
  const loads = new Set();
  for (const index of [0, 1]) {
    let previous = craneMotion(0, index);
    for (let t = .05; t < 200; t += .05) {
      const now = craneMotion(t, index), { travel, drop, load } = now;
      assert.ok(travel <= 0 && travel >= CRANE_CYCLE.travel - 1e-9);
      assert.ok(drop >= 0 && drop <= CRANE_CYCLE.drop + 1e-9);
      // Hoisting happens only at the travel ends; the box never travels lowered.
      if (drop > 1e-6) assert.ok(Math.abs(travel) < 1e-6 || Math.abs(travel - CRANE_CYCLE.travel) < 1e-6, `travelling while lowered at ${t}`);
      assert.ok(Math.abs(travel - previous.travel) < .03 && Math.abs(drop - previous.drop) < .03, `smooth at ${t}`);
      if (load !== previous.load) {
        // The box changes hands only with the spreader fully lowered onto it, at the matching end.
        assert.ok(Math.abs(drop - CRANE_CYCLE.drop) < 1e-9, `${previous.load} -> ${load} at ${t}`);
        assert.equal(Math.abs(travel) < 1e-9 ? 'apron' : 'lane', load === 'spreader' ? previous.load : load);
      }
      if (load !== 'spreader') assert.ok(load === 'apron' || load === 'lane');
      loads.add(load);
      previous = now;
    }
  }
  assert.deepEqual([...loads].sort(), ['apron', 'lane', 'spreader']);
  const delay = CRANE_CYCLE.delays[0];
  assert.deepEqual(craneMotion(delay + 3, 0), craneMotion(delay + 3 + CRANE_CYCLE.period, 0));
  assert.ok(CRANE_CYCLE.half >= 25 && CRANE_CYCLE.half <= 35, 'a full move every 25-35 s');
  assert.ok(CRANE_CYCLE.drop >= .6, 'clear vertical moves at presentation size');
  assert.ok(craneMotion(delay + 14, 0).travel < -.3 && craneMotion(delay + 14, 0).load === 'spreader', 'the box visibly travels landside');
});

test('crane animation moves only trolley, spreader and ropes, keeps ropes attached and restores exactly', () => {
  const group = containerCranes(THREE, fixtures, { detail: true }), rest = matrices(group);
  assert.equal(animateContainerCranes(THREE, group, 0), false, 'the built pose is time zero; no work');
  assert.deepEqual(matrices(group), rest, 'time zero is the built pose');
  const t = CRANE_CYCLE.delays[0] + CRANE_CYCLE.idle + CRANE_CYCLE.lower + CRANE_CYCLE.lock / 2, { travel, drop } = craneMotion(t, 0);
  assert.equal(drop, CRANE_CYCLE.drop);
  animateContainerCranes(THREE, group, t);
  const changed = matrices(group).filter((matrix, index) => JSON.stringify(matrix) !== JSON.stringify(rest[index])).length;
  assert.ok(changed > 0 && changed < rest.length / 4, `${changed} instances moved`);
  // Rope bottom meets the lowered spreader pickup; rope top stays under the trolley.
  const ropeBottom = partWorld(group, 'hoist-rope', 0, [0, -.5, 0]), ropeTop = partWorld(group, 'hoist-rope', 0, [0, .5, 0]);
  const pickup = partWorld(group, 'spreader-pickup', 0, [0, 0, 0]), trolley = partWorld(group, 'trolley', 0, [0, -.5, 0]);
  assert.ok(Math.abs(ropeBottom.y - (.14 + .83 - drop)) < 1e-6, `rope bottom ${ropeBottom.y}`);
  assert.ok(Math.abs(ropeTop.y - (.14 + 1.294)) < 1e-6);
  assert.ok(Math.abs(pickup.y - (.14 + .823 - drop)) < 1e-6);
  assert.ok(Math.abs(trolley.y - (.14 + 1.294)) < 1e-6);
  assert.ok(Math.abs(ropeTop.z - (.49 + .86 + travel - .055)) < .06);
  // The rotated second crane is still at rest before its delay.
  animateContainerCranes(THREE, group, CRANE_CYCLE.delays[1] - .5);
  const second = partWorld(group, 'trolley', 1, [0, 0, 0]), rested = containerCranes(THREE, fixtures).userData.attachments[1].trolley;
  assert.ok(Math.abs(second.x - rested[0]) < 1e-6 && Math.abs(second.z - rested[2]) < 1e-6);
  animateContainerCranes(THREE, group, 0);
  assert.deepEqual(matrices(group), rest, 'returning to zero restores every instance');
  assert.equal(animateContainerCranes(THREE, group, 0), false, 'unchanged time does no work');
});

test('each crane carries one container: on the apron, under the spreader, on the truck lane, never apart', () => {
  for (const detail of [false, true]) {
    const cranes = containerCranes(THREE, fixtures, { detail }), loads = containerCraneLoads(THREE, cranes, { detail }), rest = matrices(loads);
    const { width, height, depth } = CRANE_CYCLE.load;
    // Box bottom-centre of crane `index`, from the actual cargo-container side wall instances.
    const box = index => {
      const bounds = new THREE.Box3(), matrix = new THREE.Matrix4();
      for (const mesh of loads.children) mesh.userData.parts.forEach((part, slot) => {
        if (part.fixtureIndex !== index) return;
        mesh.getMatrixAt(slot, matrix);
        mesh.geometry.computeBoundingBox();
        bounds.union(mesh.geometry.boundingBox.clone().applyMatrix4(matrix));
      });
      return bounds;
    };
    const spreaderPlane = index => partWorld(cranes, 'twistlock', index, [0, -.5, 0]).y;
    for (const index of [0, 1]) {
      const bounds = box(index), size = bounds.getSize(new THREE.Vector3());
      assert.ok(Math.abs(bounds.min.y - .14) < 1e-6, 'rests on the quay');
      assert.ok(Math.abs(size.y - height) < 1e-6 && Math.max(size.x, size.z) <= Math.hypot(width, depth) + 1e-6);
    }
    for (let t = .5; t < CRANE_CYCLE.period + 25; t += .5) {
      animateContainerCranes(THREE, cranes, t); animateCraneLoads(THREE, loads, t);
      for (const index of [0, 1]) {
        const { load, travel } = craneMotion(t, index), bounds = box(index), centre = bounds.getCenter(new THREE.Vector3());
        const pickup = partWorld(cranes, 'trolley', index, [0, 0, 0]);
        if (load === 'spreader') {
          assert.ok(Math.abs(bounds.max.y - spreaderPlane(index)) < 1e-6, `box hangs from the twistlocks at ${t}`);
          assert.ok(Math.hypot(centre.x - pickup.x, centre.z - pickup.z) < 1e-6, `box centred under the spreader at ${t}`);
        } else {
          assert.ok(Math.abs(bounds.min.y - .14) < 1e-6, `${load} box stands on the quay at ${t}`);
          const along = load === 'lane' ? CRANE_CYCLE.travel : 0;
          if (Math.abs(travel - along) < 1e-9) assert.ok(Math.hypot(centre.x - pickup.x, centre.z - pickup.z) < 1e-6, `spreader above its box at ${t}`);
        }
      }
    }
    animateContainerCranes(THREE, cranes, 0); animateCraneLoads(THREE, loads, 0);
    assert.deepEqual(matrices(loads), rest, 'returning to zero restores the boxes');
    assert.equal(animateCraneLoads(THREE, loads, 0), false);
  }
});

test('berthed vessels swell, roll and sway gently from rest and ports animate cranes and berth together', () => {
  assert.deepEqual(berthMotion(0, 'port-sines'), { heave: 0, roll: 0, pitch: 0, sway: 0, surge: 0, yaw: 0 });
  let previous = berthMotion(0, 'port-odesa'), swayRange = [0, 0];
  for (let t = .05; t < 240; t += .05) {
    const motion = berthMotion(t, 'port-odesa');
    assert.ok(Math.abs(motion.heave) <= .014 && Math.abs(motion.roll) <= .03 && Math.abs(motion.pitch) <= .006, `${t}`);
    assert.ok(Math.abs(motion.sway) <= .04 && Math.abs(motion.surge) <= .014 && Math.abs(motion.yaw) <= .014, `${t}`);
    for (const key of Object.keys(motion)) assert.ok(Math.abs(motion[key] - previous[key]) < .002, `${key} continuous at ${t}`);
    swayRange = [Math.min(swayRange[0], motion.sway), Math.max(swayRange[1], motion.sway)];
    previous = motion;
  }
  assert.ok(swayRange[0] < -.025 && swayRange[1] > .025, 'a visible sideways sway both ways');
  // Fades in from rest with zero speed.
  assert.ok(Math.abs(berthMotion(.05, 'port-sines').roll) < 1e-4);
  assert.notDeepEqual(berthMotion(30, 'port-sines'), berthMotion(30, 'port-tangier'), 'ports do not bob in unison');
  const port = new THREE.Group(), berth = new THREE.Group();
  berth.position.set(.2, -.3, 1.4); berth.rotation.y = Math.PI / 2; berth.add(new THREE.Group()); port.add(berth, containerCranes(THREE, fixtures));
  port.userData = { entityId: 'port-barcelona', berth };
  animatePort(THREE, port, 40);
  assert.equal(berth.rotation.order, 'YXZ');
  const { sway, surge, yaw, heave } = berthMotion(40, 'port-barcelona');
  assert.ok(Math.abs(berth.rotation.y - (Math.PI / 2 + yaw)) < 1e-12);
  assert.ok(Math.abs(berth.position.y - (-.3 + heave)) < 1e-12);
  // Beam is the hull's local +x: with the bow along +x it points to -z (towards the quay).
  assert.ok(Math.abs(berth.position.z - (1.4 - Math.sin(Math.PI / 2 + yaw) * sway + Math.cos(Math.PI / 2 + yaw) * surge)) < 1e-12);
  animatePort(THREE, port, 0);
  assert.equal(berth.position.y, -.3); assert.equal(berth.position.x, .2); assert.equal(berth.position.z, 1.4);
  assert.equal(berth.rotation.x, 0); assert.equal(berth.rotation.z, 0); assert.equal(berth.rotation.y, Math.PI / 2);
});

test('voyage windows are known ahead, so harbour work never waits on a departed ship', () => {
  const start = VOYAGE.starts['port-odesa'];
  assert.equal(voyageOverlaps('port-odesa', 0, start - 10), false);
  assert.equal(voyageOverlaps('port-odesa', start - 3, start + 1), true, 'leaving');
  assert.equal(voyageOverlaps('port-odesa', start + 200, start + 220), true, 'away');
  assert.equal(voyageOverlaps('port-odesa', start + 320, start + 380), false, 'berthed again');
  assert.equal(voyageOverlaps('port-odesa', start + VOYAGE.period + 300, start + VOYAGE.period + 330), true, 'next voyage');
  assert.equal(voyageOverlaps('port-unknown', 0, 1e6), false);
});

test('a berthed vessel occasionally departs along an open-water lane and returns continuously', () => {
  const lane = { heading: 0, outTurn: -Math.PI / 2, inTurn: -Math.PI / 2 }, base = Math.PI / 2, start = VOYAGE.starts['port-sines'];
  const rest = berthVoyage(0, 'port-sines', lane, base);
  assert.deepEqual(rest, { lateral: 0, travel: 0, yaw: base, opacity: 1, moored: true, along: 0 });
  assert.deepEqual(berthVoyage(start - .1, 'port-sines', lane, base), rest, 'no departure before the staggered start');
  assert.deepEqual(berthVoyage(start + 90, 'port-sines', null, base), rest, 'no lane, no voyage');
  assert.equal(berthVoyage(start + 150, 'port-sines', lane, base).opacity, 0, 'away between voyages');
  assert.equal(berthVoyage(start + 30, 'port-sines', lane, base).moored, false, 'lines are cast off');
  assert.deepEqual(berthVoyage(start + 400, 'port-sines', lane, base), rest, 'berthed again');
  assert.deepEqual(berthVoyage(start + 400 + VOYAGE.period, 'port-sines', lane, base), rest);
  let previous = berthVoyage(start, 'port-sines', lane, base);
  for (let t = start; t < start + VOYAGE.period; t += .25) {
    const now = berthVoyage(t, 'port-sines', lane, base), x = s => Math.sin(s.along) * s.travel, z = s => s.lateral + Math.cos(s.along) * s.travel;
    assert.ok(Math.hypot(x(now) - x(previous), z(now) - z(previous)) < .05, `position jump at ${t - start}`);
    const hidden = now.opacity === 0 && previous.opacity === 0;
    assert.ok(hidden || Math.abs(Math.atan2(Math.sin(now.yaw - previous.yaw), Math.cos(now.yaw - previous.yaw))) < .05, `heading jump at ${t - start}`);
    assert.ok(Math.abs(now.opacity - previous.opacity) < .05, `fade jump at ${t - start}`);
    if (now.opacity > .99) assert.ok(z(now) <= VOYAGE.drift + VOYAGE.turnDrift + VOYAGE.fadeFrom + .15, 'fully visible only near the port');
    previous = now;
  }
});

test('voyage lanes avoid land, including the hull swept while turning', () => {
  const open = voyageHeading(() => false, point => point);
  assert.deepEqual(open, { heading: 0, outTurn: -Math.PI / 2, inTurn: -Math.PI / 2 });
  assert.equal(voyageHeading(() => true, point => point), null, 'no water, no voyage');
  // Land directly ahead pushes the lane sideways.
  const ahead = voyageHeading(([x, z]) => z > 4.2 && Math.abs(x) < 1.6, point => point);
  assert.ok(ahead && ahead.heading !== 0, JSON.stringify(ahead));
  // An islet beside the turning circle blocks every lane, because the hull would sweep it while turning.
  assert.equal(voyageHeading(([x, z]) => x > .35 && x < 1.2 && z > 3.3 && z < 3.9, point => point), null);
});

test('animal visits stroll the quay, stop to look and rest, leave, and never slide their feet', () => {
  const cat = { heightMetres: .25, strideMetres: .3, walkSpeed: .6 }, start = ANIMAL_VISITS.starts['port-odesa'];
  assert.equal(animalVisit(start - .01, 'port-odesa', 'ginger-cat', cat), null);
  assert.equal(animalVisit(1000, 'port-unknown', 'ginger-cat', cat), null);
  const first = animalVisit(start + .5, 'port-odesa', 'ginger-cat', cat);
  assert.ok(first.opacity > .4 && first.opacity < .6, 'fades in');
  assert.ok(first.position[0] < -1.25, 'enters at the left corner on even visits');
  assert.ok(animalVisit(start + ANIMAL_VISITS.period + .5, 'port-odesa', 'ginger-cat', cat).position[0] > 1.3, 'odd visits enter from the right');
  let previous = null, rested = false, looked = false, end = null;
  for (let t = start; t < start + ANIMAL_VISITS.period; t += .05) {
    const state = animalVisit(t, 'port-odesa', 'ginger-cat', cat);
    if (!state) { end ??= t; continue; }
    assert.equal(end, null, 'one continuous visit per period');
    assert.ok(state.position[0] >= -1.621 && state.position[0] <= 1.621 && state.position[1] >= .699 && state.position[1] <= 1.021, 'stays on the quay route');
    assert.equal(state.scale, ANIMAL_VISITS.display['ginger-cat'] / cat.heightMetres);
    if (state.rest > .99) { rested = true; assert.equal(state.walk, 0); assert.ok(state.lookWeight > .99); }
    if (state.lookWeight > .99) looked = true;
    if (previous) {
      assert.ok(state.cycle >= previous.cycle - 1e-9, 'gait phase only advances');
      const moved = Math.abs(state.along - previous.along);
      // Travel along the route equals stride count times scaled stride: planted feet stay planted.
      assert.ok(Math.abs(moved - (state.cycle - previous.cycle) * cat.strideMetres * state.scale) < 1e-9);
      assert.ok(Math.abs(state.rest - previous.rest) < .1 && Math.abs(state.lookWeight - previous.lookWeight) < .1, 'smooth beats');
    }
    previous = state;
  }
  assert.ok(rested && looked && end != null && end - start < ANIMAL_VISITS.period, `rest ${rested}, look ${looked}, leaves at ${end}`);
  assert.deepEqual(animalVisit(start + 9.3, 'port-odesa', 'ginger-cat', cat), animalVisit(start + 9.3, 'port-odesa', 'ginger-cat', cat));
});

test('candidate animal routes: the quay plus land strips, sampled evenly, and visits follow any route', () => {
  assert.equal(ANIMAL_ROUTES[0].id, 'quay');
  assert.ok(ANIMAL_ROUTES.length >= 5 && new Set(ANIMAL_ROUTES.map(route => route.id)).size === ANIMAL_ROUTES.length);
  for (const route of ANIMAL_ROUTES) {
    const samples = sampleRoute(route.points, .1), total = routeLength(route.points);
    assert.equal(samples[0].s, 0); assert.ok(Math.abs(samples.at(-1).s - total) < 1e-9);
    assert.deepEqual(samples[0].point, [...route.points[0]]);
    assert.ok(samples.every((sample, index) => !index || sample.s - samples[index - 1].s <= .1 + 1e-9));
    // Land routes stay clear of the 3.6 x 1.85 main quay; the world validates coastline and structures.
    if (!route.deck) assert.ok(route.points.every(([x, z]) => Math.abs(x) > 1.9 || z < -1.0), route.id);
  }
  const bear = { heightMetres: .75, strideMetres: 1, walkSpeed: 1.05 }, back = ANIMAL_ROUTES.find(route => route.id === 'land-back-1.25');
  const start = ANIMAL_VISITS.starts['port-barcelona'];
  assert.equal(animalVisitIndex(start - 1, 'port-barcelona'), null);
  assert.equal(animalVisitIndex(start + ANIMAL_VISITS.period * 2 + 3, 'port-barcelona'), 2);
  const even = animalVisit(start + 6, 'port-barcelona', 'brown-bear', bear, back.points);
  assert.equal(even.position[1], -1.25);
  assert.ok(Math.abs(even.along - (even.position[0] + 2.3)) < 1e-9, 'distance is measured along the authored route');
  const odd = animalVisit(start + ANIMAL_VISITS.period + 2, 'port-barcelona', 'brown-bear', bear, back.points);
  assert.ok(odd.position[0] > 0 && Math.abs(odd.along - (odd.position[0] + 2.3)) < 1e-9, 'odd visits walk the other way');
});

test('a chosen stop is honoured in both walking directions', () => {
  const dog = { heightMetres: .52, strideMetres: .66, walkSpeed: 1.1 }, start = ANIMAL_VISITS.starts['port-sines'], points = ANIMAL_VISITS.path;
  for (const visit of [0, 1]) {
    let resting = null;
    for (let t = 0; t < ANIMAL_VISITS.period; t += .05) {
      const state = animalVisit(start + visit * ANIMAL_VISITS.period + t, 'port-sines', 'portuguese-water-dog', dog, points, .35);
      if (state?.rest > .99) { resting = state; break; }
    }
    assert.ok(resting, `visit ${visit} rests`);
    assert.ok(Math.abs(resting.along / routeLength(points) - .35) < 1e-9, `visit ${visit} rests at the chosen place along the authored route`);
  }
});

test('a voyage lane also clears the turn back to the berth', () => {
  // An islet beside the inbound turn only (berth yaw 90 degrees, turning circle centre at z 2.83).
  const islet = ([x, z]) => Math.hypot(x + .62, z - 3.45) < .12;
  const lane = voyageHeading(islet, point => point);
  const hull = (yaw, along) => [Math.sin(yaw) * along, 2.83 + Math.cos(yaw) * along];
  if (lane) for (let step = 0; step <= 24; step++) {
    const outYaw = Math.PI / 2 + lane.outTurn * step / 24, inYaw = Math.PI / 2 - lane.inTurn * (1 - step / 24);
    for (const along of [-.95, 0, .95]) for (const yaw of [outYaw, inYaw]) {
      const [x, z] = hull(yaw, along);
      for (const across of [-.3, .3]) assert.equal(islet([x + Math.cos(yaw) * across, z - Math.sin(yaw) * across]), false, `turn crosses the islet at step ${step}`);
    }
  }
  assert.notDeepEqual(lane, { heading: 0, outTurn: -Math.PI / 2, inTurn: -Math.PI / 2 }, 'the default lane would cross it on the way back');
});
