import * as THREE from 'three';
import { weatheredMaterial, batchDetails } from './world.mjs';
import { noise } from './motion.mjs';
import { industrialLights } from './industrial-fixtures.mjs';
import { storageTanks } from './storage-tanks.mjs';
import { pipeGallery } from './pipe-gallery.mjs';
import { warehouseCourts } from './warehouse-courts.mjs';
import { coastalRevetment } from './coastal-revetment.mjs';
import { tankTerminalCourt } from './tank-terminal-court.mjs';
import { secondaryQuay } from './secondary-quay.mjs';

const lots = [
  { x: -7.1, z: -6.35, width: 4.8, depth: 3.7, kind: 'warehouse' },
  { x: 6.7, z: -5.9, width: 4.2, depth: 3.3, kind: 'storage' },
  { x: 12.3, z: -8, width: 4.7, depth: 3.9, kind: 'warehouse' },
];
export function districtLandscapeExclusions() {
  const clearance = .4;
  return lots.flatMap(lot => [
    { min: [lot.x - lot.width / 2 - clearance, lot.z - lot.depth / 2 - clearance],
      max: [lot.x + lot.width / 2 + clearance, lot.z + lot.depth / 2 + clearance] },
    { min: [lot.x - .22 - clearance, lot.z + lot.depth / 2 - .18 - clearance],
      max: [lot.x + .22 + clearance, -3.5 + clearance] },
  ]).concat([
    { min: [-11.125 - clearance, -2.415 - clearance], max: [-10.075 + clearance, -.765 + clearance] },
    { min: [-11.125 - clearance, -3.475 - clearance], max: [-10.075 + clearance, -2.325 + clearance] },
  ]);
}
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
  const paving = weatheredMaterial('#555c57', { scale: 23, strength: .1, roughness: .94 });
  const paint = new THREE.MeshStandardMaterial({ color: '#adad98', roughness: .9 });
  const add = (geometry, position, material, name = '') => {
    const mesh = new THREE.Mesh(geometry, material); mesh.position.set(...position); mesh.name = name;
    mesh.castShadow = true; mesh.receiveShadow = true; group.add(mesh); return mesh;
  };
  const box = (size, position, mat, name) => add(new THREE.BoxGeometry(...size), position, mat, name);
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
      const court = warehouseCourts(THREE, [{
        position: [lot.x, .125, lot.z], width: lot.width, depth: lot.depth,
        buildingWidth: index === 0 ? 3.85 : 3.4,
        buildingDepth: index === 0 ? 1.85 : 2.2,
        buildingHeight: index === 0 ? .52 : .42,
      }], {
        materialFactory: ({ color, ...properties }) => weatheredMaterial(color, { ...properties, scale: 24, strength: .1 }),
      });
      court.userData.lot = index; group.add(court);
    } else {
      const tanks = storageTanks(THREE, [-.72, .72].flatMap(x => [-.57, .57].map(z => ({
        position: [lot.x + x, .125, lot.z + z - .18], radius: .43, height: x < 0 ? .64 : .79,
      }))));
      tanks.userData.lot = index; group.add(tanks);
      const pipes = pipeGallery(THREE, [{
        position: [lot.x, .125, lot.z + 1.24], length: 3,
        tankConnections: {
          tanks: tanks.userData.fixtures,
          footprint: {
            min: [-lot.width / 2, -lot.depth / 2 - 1.24],
            max: [lot.width / 2, lot.depth / 2 - 1.24],
          },
        },
      }]);
      pipes.userData.lot = index; group.add(pipes);
      const court = tankTerminalCourt(THREE, {
        position: [lot.x, .125, lot.z], width: lot.width, depth: lot.depth, tanks: tanks.userData.fixtures,
      });
      court.userData.lot = index; group.add(court);
    }
  }
  group.add(industrialLights(THREE, lots.flatMap(lot => [-1, 1].map(side => ({
    kind: lot.kind === 'storage' ? 'apron' : 'road',
    position: [lot.x + side * (lot.width / 2 - .18), .125, lot.z + lot.depth / 2 - .2],
    height: .585, rotation: side < 0 ? Math.PI / 2 : -Math.PI / 2,
  })))));
  const shore = [];
  for (const [start, end] of [[-20, -3.7], [3.7, 20]]) for (let step = 0; step < 100; step++) {
    const x0 = THREE.MathUtils.lerp(start, end, step / 100), x1 = THREE.MathUtils.lerp(start, end, (step + 1) / 100);
    const z0 = districtShore(x0), z1 = districtShore(x1);
    const a = [x0, .111, z0 - .02], b = [x1, .111, z1 - .02];
    shore.push({ start: a, end: b });
  }
  group.add(coastalRevetment(THREE, shore));
  group.add(secondaryQuay(THREE));
  const markings = new THREE.Group(); markings.name = 'district-surface-markings';
  for (const mesh of [...group.children]) if (mesh.material === paint) markings.add(mesh);
  group.add(markings); batchDetails(markings);
  return group;
}
