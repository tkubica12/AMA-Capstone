import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { ANIMAL_SPECIES, createAnimal, poseAnimal, disposeAnimal, encodeAnimals, decodeAnimals } from '../src/animals.mjs';

const THREE = createRequire(new URL('../../../tools/ui-framework-tools/package.json', import.meta.url))('three');
const SPECIES = ['portuguese-water-dog', 'ginger-cat', 'barbary-macaque', 'brown-bear', 'dromedary'];
const PORTS = ['port-sines', 'port-odesa', 'port-tangier', 'port-barcelona', 'port-ain-sokhna'];
const animals = new Map();
const animal = species => { if (!animals.has(species)) animals.set(species, createAnimal(THREE, species)); return animals.get(species); };
const skin = group => group.children.find(child => child.isSkinnedMesh);
const boneNamed = (group, suffix) => skin(group).skeleton.bones.find(bone => bone.name.endsWith(`:${suffix}`));

function skinned(group) {
  const mesh = skin(group), count = mesh.geometry.attributes.position.count, out = new Float32Array(count * 3), v = new THREE.Vector3();
  group.updateMatrixWorld(true);
  for (let i = 0; i < count; i++) { mesh.getVertexPosition(i, v).applyMatrix4(mesh.matrixWorld); out.set([v.x, v.y, v.z], i * 3); }
  return out;
}
const minY = positions => { let m = Infinity; for (let i = 1; i < positions.length; i += 3) m = Math.min(m, positions[i]); return m; };
function dominant(group) {
  const mesh = skin(group), index = mesh.geometry.attributes.skinIndex, names = mesh.skeleton.bones.map(b => b.name.split(':')[1]);
  return Array.from({ length: index.count }, (_, v) => names[index.getX(v)]);
}
function toeWorld(group, foot) {
  const mesh = skin(group), bones = mesh.skeleton.bones, i = bones.findIndex(bone => bone.name === foot.bone);
  return new THREE.Vector3(...foot.toe).applyMatrix4(mesh.skeleton.boneInverses[i]).applyMatrix4(bones[i].matrixWorld);
}

test('species metadata is frozen, complete and port-unique', () => {
  assert.deepEqual(Object.keys(ANIMAL_SPECIES).sort(), [...SPECIES].sort());
  assert.ok(Object.isFrozen(ANIMAL_SPECIES));
  assert.deepEqual(SPECIES.map(id => ANIMAL_SPECIES[id].port).sort(), [...PORTS].sort());
  for (const id of SPECIES) {
    const meta = ANIMAL_SPECIES[id];
    assert.ok(Object.isFrozen(meta));
    assert.equal(typeof meta.label, 'string');
    for (const key of ['heightMetres', 'lengthMetres', 'strideMetres', 'walkSpeed']) assert.ok(Number.isFinite(meta[key]) && meta[key] > 0, `${id} ${key}`);
    assert.ok(['lateral-walk', 'pace'].includes(meta.gait));
    assert.equal(typeof meta.rest, 'string');
  }
  assert.equal(ANIMAL_SPECIES.dromedary.gait, 'pace');
  assert.throws(() => { ANIMAL_SPECIES['ginger-cat'].heightMetres = 1; }, TypeError);
});

test('every species builds one shadowed skinned mesh within budget', () => {
  for (const id of SPECIES) {
    const group = animal(id), data = group.userData.animal, meta = ANIMAL_SPECIES[id], mesh = skin(group);
    assert.ok(group.isGroup);
    assert.equal(group.children.filter(child => child.isMesh).length, 1);
    assert.ok(mesh.isSkinnedMesh && mesh.skeleton instanceof THREE.Skeleton && mesh.castShadow && mesh.receiveShadow);
    assert.equal(data.species, id); assert.equal(data.assetFamily, 'animals-v1');
    for (const key of ['heightMetres', 'lengthMetres', 'strideMetres', 'walkSpeed', 'gait', 'rest']) assert.equal(data[key], meta[key]);
    const geometry = mesh.geometry, triangles = geometry.index.count / 3;
    assert.equal(data.triangles, triangles); assert.ok(triangles <= 12000, `${id} ${triangles} triangles`);
    assert.equal(data.drawCalls, geometry.groups.length); assert.ok(data.drawCalls <= 3);
    assert.equal(mesh.material.length, data.drawCalls);
    assert.equal(geometry.groups.reduce((sum, g) => sum + g.count, 0), geometry.index.count);
    const { position, normal, skinWeight, skinIndex } = geometry.attributes;
    assert.ok(position.array.every(Number.isFinite) && normal.array.every(Number.isFinite));
    for (let v = 0; v < normal.count; v++) assert.ok(Math.abs(Math.hypot(normal.getX(v), normal.getY(v), normal.getZ(v)) - 1) < 1e-3);
    for (let v = 0; v < skinWeight.count; v++) {
      assert.ok(Math.abs(skinWeight.getX(v) + skinWeight.getY(v) + skinWeight.getZ(v) + skinWeight.getW(v) - 1) < 1e-4);
      assert.ok(skinIndex.getX(v) < mesh.skeleton.bones.length);
    }
    for (let i = 0; i < geometry.index.count; i++) assert.ok(geometry.index.getX(i) < position.count);
    for (const key of ['min', 'max']) assert.equal(data.bounds[key].length, 3);
  }
});

test('skin closes into outward-facing, watertight fur', () => {
  for (const id of SPECIES) {
    const geometry = skin(animal(id)).geometry, fur = { start: 0, count: geometry.userData.sculptedTriangles * 3 }, index = geometry.index, p = geometry.attributes.position;
    const n = geometry.attributes.normal, edges = new Map(); let agree = 0;
    const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
    for (let i = fur.start; i < fur.start + fur.count; i += 3) {
      const [i0, i1, i2] = [index.getX(i), index.getX(i + 1), index.getX(i + 2)];
      for (const [u, w] of [[i0, i1], [i1, i2], [i2, i0]]) { const key = Math.min(u, w) + ':' + Math.max(u, w); edges.set(key, (edges.get(key) ?? 0) + 1); }
      a.fromBufferAttribute(p, i0); b.fromBufferAttribute(p, i1); c.fromBufferAttribute(p, i2);
      const face = b.sub(a).cross(c.sub(a));
      const avg = new THREE.Vector3().fromBufferAttribute(n, i0).add(new THREE.Vector3().fromBufferAttribute(n, i1)).add(new THREE.Vector3().fromBufferAttribute(n, i2));
      if (face.dot(avg) > 0) agree++;
    }
    const open = [...edges.values()].filter(count => count !== 2).length;
    assert.ok(open <= edges.size * .002, `${id} has ${open} non-manifold edges`);
    assert.ok(agree / (fur.count / 3) > .995, `${id} winding agreement ${agree / (fur.count / 3)}`);
  }
});

test('skinned stand bounds match the metadata proportions', () => {
  for (const id of SPECIES) {
    const group = animal(id), meta = ANIMAL_SPECIES[id];
    poseAnimal(group, {});
    const pos = skinned(group), names = dominant(group), chestZ = boneNamed(group, 'chest').getWorldPosition(new THREE.Vector3()).z;
    let top = -Infinity, front = -Infinity, back = Infinity;
    names.forEach((name, v) => {
      // Withers: the shoulder (chest bone) region; a dromedary's hump rises behind it.
      if (name === 'chest' && Math.abs(pos[v * 3 + 2] - chestZ) < .12 * meta.lengthMetres) top = Math.max(top, pos[v * 3 + 1]);
      if (!name.startsWith('tail')) { front = Math.max(front, pos[v * 3 + 2]); back = Math.min(back, pos[v * 3 + 2]); }
    });
    assert.ok(Math.abs(top / meta.heightMetres - 1) <= .15, `${id} withers ${top}`);
    assert.ok(Math.abs((front - back) / meta.lengthMetres - 1) <= .15, `${id} length ${front - back}`);
  }
});

test('stand and rest poses keep the lowest support on the ground', () => {
  for (const id of SPECIES) {
    const group = animal(id), names = dominant(group);
    for (const state of [{}, { time: 1.3 }, { rest: 1 }, { rest: 1, time: .7 }, { rest: 1, time: 2.9 }, { rest: .5, time: .2 }]) {
      poseAnimal(group, state);
      const pos = skinned(group), low = minY(pos);
      assert.ok(low >= -.01, `${id} ${JSON.stringify(state)} sinks to ${low}`);
      if (state.rest !== .5) assert.ok(low <= .01, `${id} ${JSON.stringify(state)} floats at ${low}`);
      if (!state.rest) for (const leg of ['foreL', 'foreR', 'hindL', 'hindR']) {
        let paw = Infinity; names.forEach((name, v) => { if (name === `${leg}3`) paw = Math.min(paw, pos[v * 3 + 1]); });
        assert.ok(Math.abs(paw) <= .01, `${id} ${leg} paw at ${paw}`);
      }
    }
  }
});

test('rest poses plant every supporting contact, not just the lowest vertex', () => {
  // Sitting: both forefeet, both hind feet and the haunch carry weight; standing rest: all four feet.
  const CONTACTS = { sit: ['foreL', 'foreR', 'hindL', 'hindR', 'pelvis'], stand: ['foreL', 'foreR', 'hindL', 'hindR'] };
  for (const id of SPECIES) {
    const group = animal(id), names = dominant(group), contacts = CONTACTS[ANIMAL_SPECIES[id].rest];
    assert.ok(contacts, `${id} has a known rest beat`);
    const member = (name, contact) => contact === 'pelvis' ? name === 'pelvis' : name === `${contact}2` || name === `${contact}3`;
    for (const state of [{ rest: 1 }, { rest: 1, time: .7 }, { rest: 1, time: 2.9 }, { rest: 1, time: 5.3, look: new THREE.Vector3(1.5, 1, 2), lookWeight: 1 }]) {
      poseAnimal(group, state);
      const pos = skinned(group);
      for (const contact of contacts) {
        let low = Infinity; names.forEach((name, v) => { if (member(name, contact)) low = Math.min(low, pos[v * 3 + 1]); });
        assert.ok(Math.abs(low) <= .01, `${id} rest ${contact} at ${low.toFixed(4)} m (${JSON.stringify(state)})`);
      }
    }
  }
});

test('walk plants stance feet without sliding and lifts swing feet', () => {
  for (const id of SPECIES) {
    const group = animal(id), meta = ANIMAL_SPECIES[id], feet = group.userData.animalFeet, duty = id === 'dromedary' ? .6 : .62;
    const samples = feet.map(() => []);
    for (let k = 0; k <= 192; k++) {
      const cycle = k / 96;
      poseAnimal(group, { walk: 1, cycle, time: cycle });
      feet.forEach((foot, i) => {
        const toe = toeWorld(group, foot), u = ((cycle - foot.phase) % 1 + 1) % 1;
        samples[i].push({ cycle, u, x: toe.x, y: toe.y, z: toe.z + cycle * meta.strideMetres });
      });
    }
    feet.forEach((foot, i) => {
      const s = samples[i], stance = s.filter(p => p.u > .01 && p.u < duty - .01), swing = s.filter(p => p.u > duty + .1 && p.u < .9);
      const windows = new Map();
      for (const p of stance) { const key = Math.floor(p.cycle - foot.phase + 1e-9); if (!windows.has(key)) windows.set(key, []); windows.get(key).push(p); }
      for (const points of windows.values()) {
        const zs = points.map(p => p.z), xs = points.map(p => p.x);
        assert.ok(Math.max(...zs) - Math.min(...zs) <= .04 * meta.strideMetres, `${id} ${foot.id} slides ${Math.max(...zs) - Math.min(...zs)}`);
        assert.ok(Math.max(...xs) - Math.min(...xs) <= .04 * meta.strideMetres, `${id} ${foot.id} drifts ${Math.max(...xs) - Math.min(...xs)}`);
        for (const p of points) assert.ok(Math.abs(p.y) <= .01, `${id} ${foot.id} stance toe at ${p.y}`);
      }
      assert.ok(Math.max(...swing.map(p => p.y)) > .02 * meta.heightMetres, `${id} ${foot.id} swing does not lift`);
    });
    const phase = Object.fromEntries(feet.map(foot => [foot.id, foot.phase]));
    if (meta.gait === 'pace') {
      assert.ok(Math.abs(phase.LF - phase.LH) <= .08 && Math.abs(phase.RF - phase.RH) <= .08);
      assert.ok(Math.abs(phase.RH - phase.LH - .5) < 1e-9);
    } else assert.deepEqual([phase.LH, phase.LF, phase.RH, phase.RF], [0, .25, .5, .75]);
  }
});

test('poseAnimal is deterministic and independent of call history', () => {
  for (const id of SPECIES) {
    const group = animal(id), mesh = skin(group), look = new THREE.Vector3(1, 1, 2), state = { walk: .7, cycle: .37, rest: .2, look, lookWeight: .8, time: 3.21 };
    const snapshot = () => mesh.skeleton.bones.flatMap(bone => bone.matrixWorld.elements);
    poseAnimal(group, state); const first = snapshot();
    poseAnimal(group, { rest: 1, time: 9 }); poseAnimal(group, state);
    assert.deepEqual(snapshot(), first);
  }
});

test('look-at turns the head toward a world target within clamps, under parent transforms', () => {
  for (const id of SPECIES) {
    const group = animal(id), head = boneNamed(group, 'head'), parent = new THREE.Group();
    parent.add(group); parent.position.set(30, 2, -4); parent.rotation.y = .9; parent.scale.setScalar(8);
    const forward = () => new THREE.Vector3(0, 0, 1).applyQuaternion(head.getWorldQuaternion(new THREE.Quaternion()));
    poseAnimal(group, {});
    const headPos = head.getWorldPosition(new THREE.Vector3()), base = forward();
    const target = headPos.clone().add(base.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), .7).multiplyScalar(20)).add(new THREE.Vector3(0, 6, 0));
    const angle = () => forward().angleTo(target.clone().sub(head.getWorldPosition(new THREE.Vector3())));
    const before = angle();
    poseAnimal(group, { look: target, lookWeight: 1 });
    const after = angle();
    assert.ok(after < before * .45, `${id} look ${before} -> ${after}`);
    const behind = headPos.clone().sub(base.clone().multiplyScalar(30));
    poseAnimal(group, { look: behind, lookWeight: 1 });
    assert.ok(forward().angleTo(base) <= 100 * Math.PI / 180, `${id} exceeds yaw clamp`);
    poseAnimal(group, { look: target, lookWeight: 0 });
    assert.ok(forward().angleTo(base) < 1e-6);
    let low = Infinity; const pos = skinned(group); for (let i = 1; i < pos.length; i += 3) low = Math.min(low, pos[i]);
    assert.ok(Math.abs(low - 2) <= .01 * 8, `${id} scaled ground contact ${low}`);
    parent.remove(group); group.position.set(0, 0, 0); group.updateMatrixWorld(true);
  }
});

test('build-time bake round-trips the generated animals exactly', t => {
  const bytes = encodeAnimals(THREE);
  t.diagnostic(`animals.bin ${bytes.length} bytes`);
  assert.ok(bytes instanceof Uint8Array && bytes.length <= 2.5 * 1024 * 1024, `bake is ${bytes.length} bytes`);
  assert.equal(String.fromCharCode(...bytes.subarray(0, 4)), 'ANML');
  assert.ok(Buffer.from(encodeAnimals(THREE)).equals(Buffer.from(bytes)), 'encoding is deterministic');
  const baked = decodeAnimals(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
  assert.ok(Object.isFrozen(baked) && Object.isFrozen(baked.species) && Object.isFrozen(baked.species['ginger-cat'].rest));
  assert.deepEqual(Object.keys(decodeAnimals(bytes).species).sort(), [...SPECIES].sort());
  const states = [{}, { walk: 1, cycle: .37, time: 1.2 }, { walk: .5, cycle: .81, rest: .3, time: 4 }, { rest: 1, time: 2.3 },
    { look: new THREE.Vector3(.8, .9, 2), lookWeight: 1, time: .3 }, { rest: 1, look: new THREE.Vector3(-1, .4, 1.5), lookWeight: .6, time: 7.1 }];
  for (const id of SPECIES) {
    const generated = animal(id), fromBake = createAnimal(THREE, id, { baked }), a = skin(generated).geometry, b = skin(fromBake).geometry;
    for (const name of ['position', 'normal', 'color', 'furData', 'skinIndex', 'skinWeight'])
      assert.ok(Buffer.from(b.attributes[name].array.buffer).equals(Buffer.from(a.attributes[name].array.buffer)), `${id} ${name}`);
    assert.deepEqual(Array.from(b.index.array), Array.from(a.index.array));
    assert.deepEqual(b.groups, a.groups);
    assert.deepEqual(fromBake.userData.animal, generated.userData.animal);
    assert.deepEqual(fromBake.userData.animalFeet, generated.userData.animalFeet);
    for (const state of states) {
      poseAnimal(generated, state); poseAnimal(fromBake, state);
      const pa = skinned(generated), pb = skinned(fromBake);
      let max = 0; for (let i = 0; i < pa.length; i++) max = Math.max(max, Math.abs(pa[i] - pb[i]));
      assert.ok(max <= 1e-5, `${id} ${JSON.stringify(state)} differs by ${max}`);
    }
    disposeAnimal(fromBake);
  }
  assert.throws(() => decodeAnimals(new Uint8Array(16)), RangeError);
  const wrongVersion = bytes.slice(); new DataView(wrongVersion.buffer).setUint32(4, 99, true);
  assert.throws(() => decodeAnimals(wrongVersion), RangeError);
  assert.throws(() => decodeAnimals('animals'), TypeError);
});

test('baked assembly and per-frame posing are cheap', t => {
  const baked = decodeAnimals(encodeAnimals(THREE)), camera = new THREE.Vector3(2, 3, 5);
  const median = values => values.sort((a, b) => a - b)[values.length >> 1];
  for (const id of SPECIES) {
    const create = [];
    let group;
    for (let i = 0; i < 9; i++) {
      const start = performance.now(); group = createAnimal(THREE, id, { baked }); create.push(performance.now() - start);
      if (i < 8) disposeAnimal(group);
    }
    const pose = [];
    for (let i = 0; i < 300; i++) {
      const start = performance.now();
      poseAnimal(group, { walk: (i % 40) / 40, cycle: i / 37, rest: (i % 90) / 90, look: camera, lookWeight: .8, time: i / 30 });
      pose.push(performance.now() - start);
    }
    t.diagnostic(`${id}: baked createAnimal median ${median(create).toFixed(2)} ms, poseAnimal median ${(median(pose) * 1000).toFixed(1)} µs`);
    assert.ok(median(create) < 60, `${id} baked create ${median(create)} ms`);
    assert.ok(median(pose) < 1, `${id} pose ${median(pose)} ms`);
    for (const material of skin(group).material) {
      assert.ok(material.isMeshStandardMaterial, 'fade-compatible lit material');
      material.transparent = true; material.opacity = .4; assert.equal(material.opacity, .4);
    }
    disposeAnimal(group);
  }
});

test('disposeAnimal releases geometry, materials and skeleton', () => {
  const group = createAnimal(THREE, 'ginger-cat', { detail: false }), mesh = skin(group), released = [];
  assert.ok(group.userData.animal.triangles < animal('ginger-cat').userData.animal.triangles);
  mesh.geometry.addEventListener('dispose', () => released.push('geometry'));
  mesh.material.forEach(material => material.addEventListener('dispose', () => released.push(material.name)));
  const skeletonDispose = mesh.skeleton.dispose.bind(mesh.skeleton);
  mesh.skeleton.dispose = () => { released.push('skeleton'); skeletonDispose(); };
  disposeAnimal(group);
  assert.deepEqual(released.sort(), ['animal-fur', 'animal-gloss', 'geometry', 'skeleton']);
  assert.throws(() => poseAnimal(group, {}), TypeError);
  assert.throws(() => createAnimal(THREE, 'unicorn'), RangeError);
});
