import * as THREE from 'three';
import { weatheredMaterial, batchDetails, SURFACE_NOISE } from './world.mjs';
import { noise } from './motion.mjs';
import { districtShore, districtGrade, coastalDistrict, districtLandscapeExclusions } from './coastal-district.mjs';
import { industrialLights } from './industrial-fixtures.mjs';
import { facadeFixtures } from './facade-fixtures.mjs';
import { roofFixtures } from './roof-fixtures.mjs';
import { terminalGroundMaterial } from './terminal-ground-material.mjs';
import { terminalServiceNetwork } from './terminal-service-network.mjs';
import { createTerminalGroundSampler } from './terminal-ground-sampler.mjs';
import { terminalLandscapeBands } from './terminal-landscape-bands.mjs';
import { terminalLandform } from './terminal-landform.mjs';

export function terminalGround(portId) {
  const group = new THREE.Group(); group.name = 'representative-terminal-ground';
  const dry = portId === 'port-ain-sokhna';
  const ground = terminalGroundMaterial(THREE, SURFACE_NOISE, { dry });
  const concrete = weatheredMaterial('#aaa594', { scale: 32, strength: .07, roughness: .91 });
  const wall = weatheredMaterial('#8e948b', { scale: 24, strength: .1, roughness: .82 });
  const roof = weatheredMaterial('#536976', { scale: 20, strength: .12, metalness: .2, roughness: .56 });
  const pavement = weatheredMaterial('#444f51', { scale: 24, roughness: .9 });
  const paint = new THREE.MeshStandardMaterial({ color: '#b5b5a4', roughness: .9 });
  const joints = new THREE.MeshStandardMaterial({ color: '#777970', roughness: .95 });
  const addBox = (size, position, mat) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size), mat);
    mesh.position.set(...position); mesh.castShadow = true; mesh.receiveShadow = true; group.add(mesh); return mesh;
  };
  const apronHeight = z => THREE.MathUtils.lerp(.195, .12, THREE.MathUtils.smoothstep(-z, 3, 3.37));
  const plane = (width, depth, x, y, z, mat) => {
    const geometry = new THREE.PlaneGeometry(width, depth); geometry.rotateX(-Math.PI / 2);
    const mesh = new THREE.Mesh(geometry, mat); mesh.position.set(x, y, z);
    mesh.receiveShadow = true; group.add(mesh); return mesh;
  };
  const geometry = terminalLandform(THREE, { dry, noise, districtShore, districtGrade });
  const land = new THREE.Mesh(geometry, ground); land.name = 'terminal-inland';
  land.receiveShadow = true; group.add(land);
  const excludedRects = [
    { min: [-20, -4.115], max: [20, -3.165] },
    { min: [-3.8, -3.57], max: [3.8, -.47] },
    ...(dry ? districtLandscapeExclusions() : []),
  ];
  const landscape = terminalLandscapeBands(THREE, {
    dry, heightAt: createTerminalGroundSampler(geometry), excludedRects,
  });
  landscape.name = 'terminal-landscape-bands'; group.add(landscape);
  group.userData.landscapeGrounding = { sampler: 'rendered-indexed-triangles', excludedRects };
  const apron = new THREE.PlaneGeometry(7.2, 2.7, 1, 12); apron.rotateX(-Math.PI / 2);
  for (let i = 0; i < apron.attributes.position.count; i++) {
    const z = apron.attributes.position.getZ(i) - 2.02;
    apron.attributes.position.setXYZ(i, apron.attributes.position.getX(i), apronHeight(z), z);
  }
  apron.computeVertexNormals();
  const apronMesh = new THREE.Mesh(apron, concrete); apronMesh.name = 'graded-terminal-apron';
  apronMesh.receiveShadow = true; group.add(apronMesh);
  for (const side of [-1, 1]) {
    addBox([1.84, .4, .14], [side * 2.72, -.005, -.66], concrete);
    addBox([1.84, .06, .2], [side * 2.72, .165, -.66], concrete);
    for (let joint = 0; joint < 4; joint++) addBox([.008, .23, .005], [side * (1.94 + joint * .45), .065, -.587], joints);
    addBox([.16, .03, 2.62], [side * 3.54, .135, -2.06], concrete);
  }
  group.add(terminalServiceNetwork(THREE, { dry }));
  for (const side of [-1, 1]) {
    plane(2.2, .016, side * 2.08, .199, -1.22, joints);
    plane(2.2, .016, side * 2.08, .199, -2.76, joints);
    for (let i = 0; i < 4; i++) plane(.012, 2.05, side * (1.15 + i * .59), .199, -1.75, joints);
  }
  const warehouses = ['port-sines', 'port-barcelona'].includes(portId) ? [-1.75] : [-1.75, 1.6];
  const facades = [], rooftop = [];
  for (const x of warehouses) {
    addBox([1.35, .36, .9], [x, .375, -2.35], wall).name = 'landside-warehouse';
    addBox([1.4, .04, .96], [x, .575, -2.35], roof);
    for (let door = 0; door < 3; door++) facades.push({ kind: 'loading-door', position: [x - .44 + door * .44, .195, -1.8995], width: .23, height: .21 });
    for (const dz of [-.24, .24]) rooftop.push({ kind: dz < 0 ? 'vent' : 'exhaust', position: [x, .595, -2.35 + dz], width: .18, depth: .13, height: .065 });
    plane(1.45, .45, x, .201, -1.54, pavement);
    for (let i = 0; i < 3; i++) plane(.018, .35, x - .45 + i * .45, .203, -1.52, paint);
  }
  group.add(facadeFixtures(THREE, facades), roofFixtures(THREE, rooftop));
  group.add(industrialLights(THREE, [-3.25, 3.25].map(x =>
    ({ kind: 'apron', position: [x, .195, -2.65], height: .665, rotation: x < 0 ? Math.PI / 2 : -Math.PI / 2 }))));
  if (dry) group.add(coastalDistrict());
  const markings = new THREE.Group(); markings.name = 'terminal-surface-markings';
  for (const mesh of [...group.children]) {
    if (mesh.isMesh && !mesh.name && mesh.geometry.type === 'PlaneGeometry' &&
        mesh.geometry.parameters.widthSegments === 1 && mesh.geometry.parameters.heightSegments === 1 &&
        (mesh.material === paint || mesh.material === joints)) markings.add(mesh);
  }
  group.add(markings); batchDetails(markings, { geometryTypes: ['PlaneGeometry'] });
  group.userData.illustrative = true;
  return group;
}
