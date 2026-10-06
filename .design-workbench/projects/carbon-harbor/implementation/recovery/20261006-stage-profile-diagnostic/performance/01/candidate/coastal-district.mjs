import * as THREE from 'three';
import { weatheredMaterial, batchDetails } from './world.mjs';
import { noise } from './motion.mjs';

const lots = [
  { x: -7.1, z: -6.35, width: 4.8, depth: 3.7, kind: 'warehouse' },
  { x: 6.7, z: -5.9, width: 4.2, depth: 3.3, kind: 'storage' },
  { x: 12.3, z: -8, width: 4.7, depth: 3.9, kind: 'warehouse' },
];
export function districtShore(x) {
  const away = THREE.MathUtils.smoothstep(Math.abs(x), 3.7, 6);
  return -.6 - away * (.45 + 1.15 * noise(x * .19 + 13, 7.3));
}
export function districtGrade(x, z, elevation) {
  let flat = 0;
  for (const lot of lots) {
    const yard = Math.max(Math.abs(x - lot.x) - lot.width / 2, Math.abs(z - lot.z) - lot.depth / 2);
    const road = Math.max(Math.abs(x - lot.x) - .22, z + 3.5, lot.z - z);
    flat = Math.max(flat, 1 - THREE.MathUtils.smoothstep(yard, .4, 1),
      1 - THREE.MathUtils.smoothstep(road, .4, 1));
  }
  return THREE.MathUtils.lerp(elevation, .11, flat);
}
export function coastalDistrict() {
  const group = new THREE.Group(); group.name = 'representative-coastal-district';
  group.userData.illustrative = true;
  const concrete = weatheredMaterial('#938f80', { scale: 25, strength: .08, roughness: .92 });
  const wall = weatheredMaterial('#979b90', { scale: 24, strength: .1, roughness: .82 });
  const roof = weatheredMaterial('#586873', { scale: 22, strength: .1, roughness: .66, metalness: .18 });
  const paving = weatheredMaterial('#555c57', { scale: 23, strength: .1, roughness: .94 });
  const dark = new THREE.MeshStandardMaterial({ color: '#3c484b', roughness: .8 });
  const paint = new THREE.MeshStandardMaterial({ color: '#adad98', roughness: .9 });
  const rock = weatheredMaterial('#787568', { scale: 28, strength: .15, roughness: .95, side: THREE.DoubleSide });
  const add = (geometry, position, material, name = '') => {
    const mesh = new THREE.Mesh(geometry, material); mesh.position.set(...position); mesh.name = name;
    mesh.castShadow = true; mesh.receiveShadow = true; group.add(mesh); return mesh;
  };
  const box = (size, position, mat, name) => add(new THREE.BoxGeometry(...size), position, mat, name);
  const slopeRoof = (x, z, width, depth, wallTop) => {
    const profile = new THREE.Shape();
    profile.moveTo(-width / 2, 0); profile.lineTo(0, .2); profile.lineTo(width / 2, 0); profile.closePath();
    const geometry = new THREE.ExtrudeGeometry(profile, { depth, bevelEnabled: false });
    geometry.translate(0, 0, -depth / 2);
    add(geometry, [x, wallTop, z], roof, 'district-roof');
  };
  for (const [index, lot] of lots.entries()) {
    const foundation = box([lot.width, .045, lot.depth], [lot.x, .1025, lot.z], concrete, 'district-foundation');
    foundation.userData.lot = index;
    const roadEnd = lot.z + lot.depth / 2 - .18, roadLength = -3.5 - roadEnd;
    const road = box([.44, .02, roadLength], [lot.x, .12, (roadEnd - 3.5) / 2], paving, 'district-access-road');
    road.userData.lot = index;
    for (let step = 0; step < Math.floor(roadLength / .4); step++) {
      box([.017, .003, .17], [lot.x, .1315, -3.6 - step * .4], paint);
    }
    if (lot.kind === 'warehouse') {
      const width = index === 0 ? 3.85 : 3.4, depth = index === 0 ? 1.85 : 2.2;
      const x = lot.x, z = lot.z - .35, height = index === 0 ? .52 : .42;
      const building = box([width, height, depth], [x, .125 + height / 2, z], wall, 'district-building');
      building.userData.lot = index;
      slopeRoof(x, z, width + .09, depth + .09, .125 + height);
      for (let bay = 0; bay < 5; bay++) {
        const bx = x - width * .39 + bay * width * .195;
        box([.39, .28, .008], [bx, .265, z + depth / 2 + .005], dark);
        box([.018, .005, .43], [bx - .23, .128, z + depth / 2 + .35], paint);
        box([.34, .065, .01], [bx, .125 + height - .105, z + depth / 2 + .006], roof);
      }
      for (const side of [-1, 1]) box([.025, .025, depth + .12], [x + side * width / 2, .125 + height, z], dark);
    } else {
      for (const x of [-.72, .72]) for (const z of [-.57, .57]) {
        const height = x < 0 ? .64 : .79;
        const tank = add(new THREE.CylinderGeometry(.43, .43, height, 28), [lot.x + x, .125 + height / 2, lot.z + z - .18], wall, 'district-tank');
        tank.userData.lot = index;
        add(new THREE.ConeGeometry(.43, .09, 28), [lot.x + x, .125 + height + .045, lot.z + z - .18], roof);
        add(new THREE.CylinderGeometry(.018, .13, .15, 8), [lot.x + x, .125 + height + .135, lot.z + z - .18], dark);
      }
      box([3.0, .055, .10], [lot.x, .195, lot.z + 1.24], roof);
      for (const x of [-1.35, 0, 1.35]) box([.04, .06, .07], [lot.x + x, .155, lot.z + 1.24], concrete);
    }
    for (const side of [-1, 1]) {
      box([.025, .56, .025], [lot.x + side * (lot.width / 2 - .18), .405, lot.z + lot.depth / 2 - .2], roof);
      box([.18, .025, .07], [lot.x + side * (lot.width / 2 - .18), .6975, lot.z + lot.depth / 2 - .2], wall);
    }
  }
  const shore = [];
  for (const [start, end] of [[-20, -3.7], [3.7, 20]]) for (let step = 0; step < 100; step++) {
    const x0 = THREE.MathUtils.lerp(start, end, step / 100), x1 = THREE.MathUtils.lerp(start, end, (step + 1) / 100);
    const z0 = districtShore(x0), z1 = districtShore(x1);
    const a = [x0, .111, z0 - .02], b = [x1, .111, z1 - .02];
    const c = [x1, -.075, z1 + .07], d = [x0, -.075, z0 + .07];
    shore.push(...a, ...b, ...c, ...a, ...c, ...d);
  }
  const geometry = new THREE.BufferGeometry(); geometry.setAttribute('position', new THREE.Float32BufferAttribute(shore, 3)); geometry.computeVertexNormals();
  add(geometry, [0, 0, 0], rock, 'district-revetment');
  const pier = box([1.05, .25, 1.65], [-10.6, -.005, -1.59], concrete, 'district-secondary-quay');
  pier.userData.illustrative = true;
  box([1.05, .016, .085], [-10.6, .128, -.81], paint);
  box([1.05, .012, 1.15], [-10.6, .119, -2.9], paving);
  const markings = new THREE.Group(); markings.name = 'district-surface-markings';
  for (const mesh of [...group.children]) if (mesh.material === paint) markings.add(mesh);
  group.add(markings); batchDetails(markings);
  return group;
}
