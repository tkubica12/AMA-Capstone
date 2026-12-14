import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire, registerHooks } from 'node:module';
import { pathToFileURL } from 'node:url';
import { readFileSync } from 'node:fs';
import { portPlacement } from '../src/spatial-geometry.mjs';
import { portPreviewEnvelope } from '../src/preview-envelope.mjs';
import { vesselProfileForPort } from '../src/vessel-contract.mjs';
import { ANIMAL_VISITS, ANIMAL_ROUTES, sampleRoute } from '../src/ambient.mjs';
import { ANIMAL_SPECIES } from '../src/animals.mjs';
import {
  HARBOUR_CRANE, PORT_MACHINES, RADAR, harbourCraneMotion, harbourCranePlan, mobileHarbourCrane, animateHarbourCrane,
  radarAngle, animateRadar, portRadar, vesselRadarMount,
} from '../src/harbour-machines.mjs';

// Same vendor modules as the browser build, without an artifact, a browser or WebGL.
const require = createRequire(new URL('../../../tools/ui-framework-tools/package.json', import.meta.url));
const moduleURL = pathToFileURL(require.resolve('three').replace('three.cjs', 'three.module.js')).href;
const hooks = registerHooks({
  resolve(specifier, context, nextResolve) {
    let url;
    if (specifier === 'three') url = moduleURL;
    else if (specifier === './vendor/Reflector.js') url = pathToFileURL(require.resolve('three/addons/objects/Reflector.js')).href;
    else if (specifier === './vendor/BufferGeometryUtils.js') url = pathToFileURL(require.resolve('three/addons/utils/BufferGeometryUtils.js')).href;
    else if (specifier.startsWith('./vendor/lines/')) url = pathToFileURL(require.resolve(`three/addons/lines/${specifier.split('/').at(-1)}`)).href;
    else if (/^\.\/vendor\/(postprocessing|shaders|math)\//.test(specifier)) url = pathToFileURL(require.resolve(`three/addons/${specifier.slice(9)}`)).href;
    return url ? { url, shortCircuit: true } : nextResolve(specifier, context);
  },
});
const THREE = await import(moduleURL);
const { portModel } = await import('../src/world.mjs');
const { animatePort } = await import('../src/ambient.mjs');
hooks.deregister();

const scene = JSON.parse(readFileSync(new URL('../../../.design-workbench/projects/carbon-harbor/scene/scene.json', import.meta.url)));
const land = JSON.parse(readFileSync(new URL('../data/land.json', import.meta.url)));
const build = (portId, detail) => {
  const port = scene.ports.find(item => item.id === portId);
  const model = portModel({ ...port, position: [0, 0, 0] }, { ...portPlacement(port, land.polygons), rotation: 0, scale: 1 }, { detail });
  return model;
};
// Port-local frame (the model's own scale/lift removed) for geometric checks.
const local = model => { model.scale.setScalar(1); model.position.set(0, 0, 0); model.updateMatrixWorld(true); return model; };
const release = model => {
  const all = new Set();
  model.traverse(object => { if (object.isInstancedMesh) object.dispose(); if (object.geometry) all.add(object.geometry); for (const m of [object.material].flat().filter(Boolean)) all.add(m); });
  for (const resource of all) resource.dispose();
};
const matrices = group => {
  const out = [];
  group.traverse(object => {
    if (object.isInstancedMesh) for (let index = 0; index < object.count; index++) {
      const matrix = new THREE.Matrix4(); object.getMatrixAt(index, matrix); out.push(matrix.elements.map(value => +value.toFixed(12)));
    } else if (object.isMesh || object.isGroup) { if (object.matrixAutoUpdate) object.updateMatrix(); out.push(object.matrix.elements.map(value => +value.toFixed(12))); }
  });
  return out;
};
const costs = object => {
  let draws = 0, triangles = 0;
  object.traverse(child => { if (child.isMesh) { draws++; triangles += (child.geometry.index?.count ?? child.geometry.attributes.position.count) / 3 * (child.count ?? 1); } });
  return { draws, triangles };
};

test('harbour crane duty: rests at zero, bag changes hands only when lowered, continuous, periodic and vetoable', () => {
  assert.deepEqual(harbourCraneMotion(0), { slew: 0, lower: 0, bag: 'land' });
  assert.deepEqual(harbourCraneMotion(-3, { delay: 2 }), { slew: 0, lower: 0, bag: 'land' });
  assert.deepEqual(harbourCraneMotion(1.5, { delay: 2 }), { slew: 0, lower: 0, bag: 'land' });
  const seen = new Set();
  let previous = harbourCraneMotion(0, { delay: 3 });
  for (let t = .05; t < 3 * HARBOUR_CRANE.period; t += .05) {
    const now = harbourCraneMotion(t, { delay: 3 });
    assert.ok(now.slew >= 0 && now.slew <= 1 && now.lower >= 0 && now.lower <= 1);
    assert.ok(Math.abs(now.slew - previous.slew) < .02 && Math.abs(now.lower - previous.lower) < .04, `smooth at ${t}`);
    // Never slews with the hook down; lowers only at the two ends.
    if (now.lower > 0) assert.ok(now.slew === 0 || now.slew === 1, `lowered while slewing at ${t}`);
    if (now.bag !== previous.bag) {
      assert.equal(now.lower, 1, `${previous.bag} -> ${now.bag} at ${t}`);
      assert.equal(now.slew === 0 ? 'ship' : 'land', now.bag === 'hook' ? previous.bag : now.bag);
    }
    seen.add(now.bag); previous = now;
  }
  assert.deepEqual([...seen].sort(), ['hook', 'land', 'ship']);
  assert.deepEqual(harbourCraneMotion(3 + 20, { delay: 3 }), harbourCraneMotion(3 + 20 + HARBOUR_CRANE.period, { delay: 3 }));
  // A pair of moves ends where it started: bag back on the stack, boom over the ship.
  const closing = harbourCraneMotion(3 + HARBOUR_CRANE.period - .01, { delay: 3 });
  assert.ok(closing.slew < 1e-6 && closing.lower === 0 && closing.bag === 'land');
  assert.deepEqual(harbourCraneMotion(3 + HARBOUR_CRANE.period, { delay: 3 }), { slew: 0, lower: 0, bag: 'land' });
  // A slow slew between ship and land: several seconds each way, every half cycle.
  assert.ok(HARBOUR_CRANE.slew >= 6 && HARBOUR_CRANE.half <= 36);
  const vetoed = harbourCraneMotion(3 + 20, { delay: 3, available: () => false });
  assert.deepEqual(vetoed, { slew: 0, lower: 0, bag: 'land' });
});

test('harbour crane kinematics reach both targets and keep a hoisted bag above the tallest animal', () => {
  const plan = harbourCranePlan({ base: [0, .14, 1.3], ship: [.3, .25, 2.08], land: [0, .14, .7] });
  assert.ok(plan.luffShip < plan.luffLand, 'a longer reach over the ship, steeper over the stack');
  assert.ok(Math.abs(Math.abs(plan.slew) - (Math.PI - Math.atan2(.3, .78))) < 1e-9);
  const tallest = .14 + Math.max(...Object.values(ANIMAL_VISITS.display)) * 1.4;
  assert.ok(plan.travel - HARBOUR_CRANE.sling - HARBOUR_CRANE.bag[1] > tallest, 'slewing bag clears a camel head');
  assert.throws(() => harbourCranePlan({ base: [0, .14, 1.3], ship: [0, .25, 3.5], land: [0, .14, .7] }), RangeError);
  assert.throws(() => harbourCranePlan({ base: [0, .14, 1.3], ship: [0, .25, 2.08], land: [0, .14, 1.25] }), RangeError);
  const forced = harbourCranePlan({ base: [0, .14, 1.3], ship: [.3, .25, 2.08], land: [0, .14, .7], turn: Math.sign(-plan.slew) });
  assert.ok(Math.abs(forced.slew - plan.slew + Math.sign(plan.slew) * 2 * Math.PI) < 1e-9, 'the long way round when asked');
});

test('a harbour crane sets its bag exactly on the stack and the hatch, rides the swell there and restores exactly', () => {
  for (const detail of [false, true]) {
    const berth = new THREE.Group(); berth.position.set(0, -.2, 2.08); berth.rotation.y = Math.PI / 2; berth.updateMatrix();
    const ship = [.3, .25, 2.08], shipLocal = new THREE.Vector3(...ship).applyMatrix4(berth.matrix.clone().invert()).toArray();
    const crane = mobileHarbourCrane(THREE, { base: [0, .14, 1.3], ship, shipLocal, land: [0, .14, .7], stack: [[.105, 0]], delay: 2 }, { detail });
    const rest = matrices(crane), { draws, triangles } = costs(crane);
    assert.ok(draws <= 8 && triangles <= (detail ? 1600 : 700), `${draws} draws, ${triangles} triangles`);
    assert.equal(animateHarbourCrane(THREE, crane, 0, { berth }), false, 'time zero is the built pose');
    const bag = () => {
      const mesh = crane.children.find(child => child.name === 'harbour-crane-box-bag'), matrix = new THREE.Matrix4();
      const index = mesh.userData.parts.findIndex(part => part.frame === 'bag');
      mesh.getMatrixAt(index, matrix);
      return new THREE.Vector3(0, -.5, 0).applyMatrix4(matrix);
    };
    const find = (predicate, from = 0) => { for (let t = from; t < from + 80; t += .01) if (predicate(harbourCraneMotion(t, { delay: 2 }))) return t; return null; };
    const atLand = find(state => state.slew === 1 && state.lower === 1);
    animateHarbourCrane(THREE, crane, atLand, { berth });
    assert.ok(bag().distanceTo(new THREE.Vector3(0, .14, .7)) < 1e-6, 'bag sits on the landside stack');
    const atShip = find(state => state.slew === 0 && state.lower === 1 && state.bag === 'hook', atLand);
    // The vessel swells: the hook follows the hatch as it touches down.
    berth.position.set(.03, -.19, 2.06); berth.rotation.y = Math.PI / 2 + .01; berth.updateMatrix();
    animateHarbourCrane(THREE, crane, atShip, { berth });
    const swelled = new THREE.Vector3(...shipLocal).applyMatrix4(berth.matrix);
    assert.ok(bag().distanceTo(swelled) < 1e-6, 'bag lands on the moving hatch');
    const onShip = find(state => state.bag === 'ship' && state.lower < .5, atShip);
    animateHarbourCrane(THREE, crane, onShip, { berth });
    assert.ok(bag().distanceTo(swelled) < 1e-6, 'bag rides the ship once released');
    berth.position.set(0, -.2, 2.08); berth.rotation.y = Math.PI / 2;
    animateHarbourCrane(THREE, crane, 0, { berth });
    assert.deepEqual(matrices(crane), rest, 'returning to zero restores every instance');
    release(crane);
  }
});

test('radar scanners turn continuously from rest, ship scanners faster than VTS towers', () => {
  assert.equal(radarAngle(0, RADAR.shipPeriod), 0); assert.equal(radarAngle(-1, RADAR.shipPeriod), 0);
  assert.ok(RADAR.shipPeriod >= 3 && RADAR.shipPeriod <= 4 && RADAR.towerPeriod > RADAR.shipPeriod);
  let previous = 0;
  for (let t = .02; t < 30; t += .02) {
    const angle = radarAngle(t, RADAR.shipPeriod), step = Math.atan2(Math.sin(angle - previous), Math.cos(angle - previous));
    assert.ok(step > 0 && step < .05, `turns steadily at ${t}`);
    previous = angle;
  }
  const radar = portRadar(THREE, { position: [0, .5, 0] });
  assert.equal(animateRadar(radar, 0), false);
  animateRadar(radar, RADAR.towerPeriod / 4);
  assert.ok(Math.abs(radar.getObjectByName('radar-rotor').rotation.y - Math.PI / 2) < 1e-9);
  animateRadar(radar, 0); assert.equal(radar.getObjectByName('radar-rotor').rotation.y, 0);
  release(radar);
});

// Conservative occupancy (2 cm cells) of every static part of a port model, port-local.
const CELL = .02, MIN = [-1.9, 0, -2.1], DIM = [190, 112, 230];
function voxelize(model, skip) {
  const cells = new Uint16Array(DIM[0] * DIM[1] * DIM[2]), names = ['empty'], berth = new Set();
  model.userData.berth.traverse(object => berth.add(object));
  const matrix = new THREE.Matrix4(), inverse = new THREE.Matrix4(), point = new THREE.Vector3(), box = new THREE.Box3();
  const mark = (x, y, z, label) => {
    const i = Math.floor((x - MIN[0]) / CELL), j = Math.floor((y - MIN[1]) / CELL), k = Math.floor((z - MIN[2]) / CELL);
    if (i >= 0 && j >= 0 && k >= 0 && i < DIM[0] && j < DIM[1] && k < DIM[2]) cells[(k * DIM[1] + j) * DIM[0] + i] = label;
  };
  model.traverse(object => {
    if (!object.isMesh || ['main-quay', 'working-quay'].includes(object.name) || skip.some(item => item === object || item?.getObjectById(object.id))) return;
    const label = names.push(`${berth.has(object) ? 'berth:' : ''}${object.name || object.parent?.name}`) - 1;
    const geometry = object.geometry; if (!geometry.boundingBox) geometry.computeBoundingBox();
    const bounds = geometry.boundingBox.clone().expandByScalar(.004), size = bounds.getSize(new THREE.Vector3());
    if (!object.isInstancedMesh && size.x * size.y * size.z > .01) {
      // Merged assemblies: the cells their surfaces pass through.
      const position = geometry.getAttribute('position'), index = geometry.index, a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
      for (let t = 0; t < (index ? index.count : position.count) / 3; t++) {
        const [ia, ib, ic] = [0, 1, 2].map(v => index ? index.getX(t * 3 + v) : t * 3 + v);
        a.fromBufferAttribute(position, ia).applyMatrix4(object.matrixWorld); b.fromBufferAttribute(position, ib).applyMatrix4(object.matrixWorld);
        c.fromBufferAttribute(position, ic).applyMatrix4(object.matrixWorld);
        const steps = Math.max(1, Math.ceil(Math.max(a.distanceTo(b), a.distanceTo(c), b.distanceTo(c)) / (CELL / 2)));
        for (let u = 0; u <= steps; u++) for (let v = 0; v <= steps - u; v++) {
          const w = steps - u - v;
          mark((a.x * u + b.x * v + c.x * w) / steps, (a.y * u + b.y * v + c.y * w) / steps, (a.z * u + b.z * v + c.z * w) / steps, label);
        }
      }
      return;
    }
    for (let n = 0; n < (object.isInstancedMesh ? object.count : 1); n++) {
      if (object.isInstancedMesh) { object.getMatrixAt(n, matrix); matrix.premultiply(object.matrixWorld); } else matrix.copy(object.matrixWorld);
      inverse.copy(matrix).invert(); box.copy(bounds).applyMatrix4(matrix);
      const grow = CELL / 2 / Math.max(1e-6, Math.min(...[0, 1, 2].map(axis => point.setFromMatrixColumn(matrix, axis).length())));
      const lo = [0, 1, 2].map(axis => Math.max(0, Math.floor((box.min.getComponent(axis) - MIN[axis]) / CELL)));
      const hi = [0, 1, 2].map(axis => Math.min(DIM[axis] - 1, Math.floor((box.max.getComponent(axis) - MIN[axis]) / CELL)));
      for (let k = lo[2]; k <= hi[2]; k++) for (let j = lo[1]; j <= hi[1]; j++) for (let i = lo[0]; i <= hi[0]; i++) {
        point.set(MIN[0] + (i + .5) * CELL, MIN[1] + (j + .5) * CELL, MIN[2] + (k + .5) * CELL).applyMatrix4(inverse);
        if (point.x >= bounds.min.x - grow && point.x <= bounds.max.x + grow && point.y >= bounds.min.y - grow && point.y <= bounds.max.y + grow &&
            point.z >= bounds.min.z - grow && point.z <= bounds.max.z + grow) cells[(k * DIM[1] + j) * DIM[0] + i] = label;
      }
    }
  });
  const at = (x, y, z) => {
    const i = Math.floor((x - MIN[0]) / CELL), j = Math.floor((y - MIN[1]) / CELL), k = Math.floor((z - MIN[2]) / CELL);
    return i < 0 || j < 0 || k < 0 || i >= DIM[0] || j >= DIM[1] || k >= DIM[2] ? 0 : cells[(k * DIM[1] + j) * DIM[0] + i];
  };
  return { at, names };
}

test('every sited harbour crane sweeps its whole duty pair clear of the actual port, ship and animal walk in both tiers', () => {
  const walk = ANIMAL_ROUTES.find(route => route.id === 'quay').points;
  const distanceToWalk = (x, z) => Math.min(...walk.slice(1).map(([bx, bz], index) => {
    const [ax, az] = walk[index], dx = bx - ax, dz = bz - az, u = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
    return Math.hypot(x - ax - dx * u, z - az - dz * u);
  }));
  const sited = Object.entries(PORT_MACHINES).filter(([, site]) => site.crane);
  assert.ok(sited.length >= 4, 'all bulk ports and one container port');
  for (const [portId] of sited) for (const detail of [false, true]) {
    const model = local(build(portId, detail)), crane = model.getObjectByName('harbour-crane'), berth = model.userData.berth;
    assert.ok(crane, `${portId} has its crane`);
    const grid = voxelize(model, [crane]), matrix = new THREE.Matrix4(), point = new THREE.Vector3(), scale = new THREE.Vector3();
    const { plan } = crane.userData;
    // The port's own animal: head height when looking up, with a small margin.
    const species = Object.keys(ANIMAL_SPECIES).find(id => ANIMAL_SPECIES[id].port === portId), head = .14 + ANIMAL_VISITS.display[species] * 1.4 + .03;
    assert.ok(Math.abs(plan.slew) > 2.5, `${portId} slews between ship and land (${plan.slew.toFixed(2)} rad)`);
    for (let t = .1; t < HARBOUR_CRANE.period + crane.userData.delay + .1; t += .5) {
      animateHarbourCrane(THREE, crane, t, { berth });
      const state = crane.userData.state, contact = state.slew === 0 && state.lower > .4, ground = state.slew === 1 && state.lower > .4;
      for (const mesh of crane.children) for (let n = 0; n < mesh.count; n++) {
        const frame = mesh.userData.parts[n].frame;
        if (frame === 'fixed') continue;
        mesh.getMatrixAt(n, matrix); scale.setFromMatrixScale(matrix);
        const steps = [0, 1, 2].map(axis => Math.max(1, Math.ceil(scale.getComponent(axis) / .012)));
        const lifting = ['hook', 'bag', 'link'].includes(frame), onShip = frame === 'bag' && state.bag === 'ship', onLand = frame === 'bag' && state.bag === 'land';
        for (let a = 0; a <= steps[0]; a++) for (let b = 0; b <= steps[1]; b++) for (let c = 0; c <= steps[2]; c++) {
          point.set(-.45 + .9 * a / steps[0], -.45 + .9 * b / steps[1], -.45 + .9 * c / steps[2]).applyMatrix4(matrix);
          if (point.y < .18 && (onLand || (lifting && ground))) continue;
          assert.ok(point.y >= .145 || onShip || (lifting && contact), `${portId} ${frame} below the quay at ${t}`);
          // Below the local animal's head, nothing swings over the animals' quay walk (its half-width .12).
          if (point.y < head) assert.ok(distanceToWalk(point.x, point.z) > .125, `${portId} ${mesh.name} ${frame} over the animal walk at t=${t.toFixed(1)}`);
          const label = grid.at(point.x, point.y, point.z);
          if (!label || ((contact && lifting) || onShip) && grid.names[label].startsWith('berth:')) continue;
          assert.fail(`${portId} (${detail ? 'detail' : 'coarse'}) ${mesh.name} ${frame} meets ${grid.names[label]} at t=${t.toFixed(1)}`);
        }
      }
      // While slewing, the hoisted bag passes above the animals' quay walk.
      if (state.bag === 'hook' && state.lower === 0) {
        const mesh = crane.children.find(child => child.name === 'harbour-crane-box-bag'), index = mesh.userData.parts.findIndex(part => part.frame === 'bag');
        mesh.getMatrixAt(index, matrix);
        assert.ok(new THREE.Vector3(0, -.5, 0).applyMatrix4(matrix).y > .14 + .62 * 1.4, `${portId} bag clears animals at ${t}`);
      }
    }
    // Plinth and stack stay off the animals' quay walk (with the walk's sweep half-width).
    const quay = ANIMAL_ROUTES.find(route => route.id === 'quay');
    for (const { point: [x, z] } of sampleRoute(quay.points, .05)) {
      assert.ok(Math.hypot(Math.max(0, Math.abs(x - plan.base[0]) - .1), Math.max(0, Math.abs(z - plan.base[2]) - .1)) > .12, `${portId} plinth clear of the walk`);
      assert.ok(Math.hypot(x - plan.land[0], z - plan.land[2]) > .12 + .07, `${portId} stack clear of the walk`);
    }
    release(model);
  }
});

test('every port carries ship and VTS radars, crane loads where cranes stand, within budget, at rest at time zero', () => {
  for (const port of scene.ports) for (const detail of [false, true]) {
    const model = local(build(port.id, detail));
    const rest = matrices(model);
    try {
      const shipRadar = model.userData.berth.getObjectByName('radar-ship'), vts = model.getObjectByName('radar-vts');
      assert.ok(shipRadar && vts, `${port.id} radars`);
      assert.ok(costs(shipRadar).draws <= 2 && costs(shipRadar).triangles <= 60);
      assert.ok(costs(vts).draws <= 3 && costs(vts).triangles <= 300);
      const loads = model.getObjectByName('container-crane-loads'), cranes = model.getObjectByName('container-cranes');
      assert.equal(Boolean(loads), Boolean(cranes), `${port.id} carried boxes follow its gantry cranes`);
      if (loads) assert.ok(costs(loads).triangles <= 2400);
      const harbourCrane = model.getObjectByName('harbour-crane');
      assert.equal(Boolean(harbourCrane), Boolean(PORT_MACHINES[port.id].crane));
      // The VTS mast stands on a real roof: something directly beneath its foot, above the quay.
      const foot = vts.position.clone(), ray = new THREE.Raycaster(new THREE.Vector3(foot.x, 5, foot.z), new THREE.Vector3(0, -1, 0));
      const hit = ray.intersectObject(model, true).find(item => !vts.getObjectById(item.object.id));
      assert.ok(hit && Math.abs(hit.point.y - foot.y) < 1e-6 && foot.y > .3, `${port.id} VTS on a roof (${foot.y.toFixed(3)})`);
      // The ship radar sits on the aft mast top, above the bridge roof.
      assert.ok(shipRadar.position.z < 0, 'aft');
      // Built bounds stay inside the frozen preview envelope.
      const placed = build(port.id, detail);
      placed.updateMatrixWorld(true);
      assert.doesNotThrow(() => portPreviewEnvelope(THREE, port.id, new THREE.Box3().setFromObject(placed)));
      release(placed);
      // Animate through a minute and back: time zero restores every instance and transform.
      for (const t of [3.7, 17.2, 41.9, 0]) animatePort(THREE, model, t);
      assert.deepEqual(matrices(model), rest, `${port.id} time zero is the built diorama`);
    } finally { release(model); }
  }
});

test('mooring lines stay made fast ashore and follow the swaying hull', () => {
  const model = local(build('port-barcelona', true)), berth = model.userData.berth, inner = berth.children[0];
  const lines = ['mooring-line-forward', 'mooring-line-aft'].map(name => model.getObjectByName(name));
  animatePort(THREE, model, 31.4);
  berth.updateMatrix(); inner.updateMatrix();
  for (const line of lines) {
    const { local: fairlead, ship, shore } = line.userData.endpoints;
    const now = new THREE.Vector3(...fairlead).applyMatrix4(inner.matrix).applyMatrix4(berth.matrix);
    assert.ok(now.distanceTo(new THREE.Vector3(...ship)) > .005, 'the hull has moved');
    assert.ok(new THREE.Vector3(...ship).applyMatrix4(line.matrix).distanceTo(now) < 1e-9, 'ship end follows the fairlead');
    assert.ok(new THREE.Vector3(...shore).applyMatrix4(line.matrix).distanceTo(new THREE.Vector3(...shore)) < 1e-12, 'shore end fixed');
  }
  animatePort(THREE, model, 0);
  for (const line of lines) assert.deepEqual(line.matrix.elements, new THREE.Matrix4().elements);
  release(model);
});

test('ship radar mounts find the aft mast top on detailed and coarse vessels', () => {
  for (const portId of ['port-sines', 'port-barcelona', 'port-odesa']) for (const detail of [false, true]) {
    const model = build(portId, detail), berth = model.userData.berth, radar = berth.getObjectByName('radar-ship');
    radar.removeFromParent();
    const mount = vesselRadarMount(THREE, berth);
    berth.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(berth).applyMatrix4(berth.matrixWorld.clone().invert());
    assert.ok(mount[1] > box.max.y - .2 && mount[2] < 0, `${portId} ${detail}: ${mount.map(v => v.toFixed(3))}`);
    assert.ok(radar.position.distanceTo(new THREE.Vector3(...mount)) < 1e-12);
    release(model); release(radar);
  }
  assert.ok(vesselProfileForPort('port-odesa'));
});
