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
import { portSpatialProfile } from './port-profile-spatial.mjs';

export function terminalGround(portId) {
  const spatial = portSpatialProfile(portId);
  const group = new THREE.Group(); group.name = 'representative-terminal-ground';
  const dry = portId === 'port-ain-sokhna';
  const easternCourt = portId === 'port-odesa';
  const ground = terminalGroundMaterial(THREE, SURFACE_NOISE, { dry });
  ground.color.set(spatial.groundColor);
  const concrete = weatheredMaterial('#a39e8d', { scale: 32, strength: .13, roughness: .9, waterline: true });
  const wall = weatheredMaterial('#8e948b', { scale: 24, strength: .14, roughness: .82 });
  const roof = weatheredMaterial('#536976', { scale: 20, strength: .15, metalness: .22, roughness: .54 });
  const pavement = weatheredMaterial('#424d50', { scale: 24, strength: .14, roughness: .9 });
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
  const geometry = terminalLandform(THREE, { dry, noise, districtShore, districtGrade, portId });
  const land = new THREE.Mesh(geometry, ground); land.name = 'terminal-inland';
  land.receiveShadow = true; group.add(land);
  if (!dry) {
    const shore = geometry.attributes.position, points = [], columns = geometry.parameters.widthSegments + 1;
    const first = shore.count - columns;
    for (let index = first; index < shore.count - 1; index++) {
      const x0 = shore.getX(index), x1 = shore.getX(index + 1);
      if (x0 > -3.8 && x1 < 3.8) continue;
      const a = [x0, shore.getY(index), shore.getZ(index)];
      const b = [x1, shore.getY(index + 1), shore.getZ(index + 1)];
      const c = [x0, -.18, a[2]], d = [x1, -.18, b[2]];
      points.push(...a, ...c, ...b, ...b, ...c, ...d);
    }
    const face = new THREE.BufferGeometry();
    face.setAttribute('position', new THREE.Float32BufferAttribute(points, 3)); face.computeVertexNormals();
    const coast = new THREE.Mesh(face, concrete); coast.name = 'terminal-coastal-face';
    coast.receiveShadow = true; group.add(coast);
  }
  const excludedRects = [
    { min: [-20, -4.115], max: [20, -3.165] },
    { min: [-3.8, -3.57], max: [3.8, -.47] },
    ...(dry ? districtLandscapeExclusions() : []),
  ];
  const landscape = terminalLandscapeBands(THREE, {
    dry, portId, heightAt: createTerminalGroundSampler(geometry), excludedRects,
  });
  landscape.name = 'terminal-landscape-bands'; group.add(landscape);
  group.userData.landscapeGrounding = { sampler: 'rendered-indexed-triangles', excludedRects };
  const apron = new THREE.PlaneGeometry(easternCourt ? 4.4 : 7.2, 2.7, 1, 12); apron.rotateX(-Math.PI / 2);
  for (let i = 0; i < apron.attributes.position.count; i++) {
    const z = apron.attributes.position.getZ(i) - 2.02;
    apron.attributes.position.setXYZ(i, apron.attributes.position.getX(i) + (easternCourt ? 1.4 : 0), apronHeight(z), z);
  }
  apron.computeVertexNormals();
  const apronMesh = new THREE.Mesh(apron, concrete); apronMesh.name = 'graded-terminal-apron';
  apronMesh.receiveShadow = true; group.add(apronMesh);
  if (easternCourt) {
    plane(1, 1.33, -1.3, .195, -1.335, concrete).name = 'odesa-apron-west-return';
    const edge = [];
    for (let row = 0; row < apron.attributes.position.count; row += 2) {
      const z = apron.attributes.position.getZ(row);
      if (z < -2) edge.push([apron.attributes.position.getX(row), apron.attributes.position.getY(row), z]);
    }
    edge.push([-.8, .195, -2], [-1.8, .195, -2], [-1.8, .195, -.67]);
    const points = [];
    for (let i = 0; i < edge.length - 1; i++) {
      const a = edge[i], b = edge[i + 1], c = [a[0], .11, a[2]], d = [b[0], .11, b[2]];
      points.push(...a, ...c, ...b, ...b, ...c, ...d);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3)); geometry.computeVertexNormals();
    const face = new THREE.Mesh(geometry, concrete); face.name = 'odesa-apron-retaining-face';
    face.receiveShadow = true; group.add(face);
  }
  for (const side of easternCourt ? [1] : [-1, 1]) {
    addBox([1.84, .4, .14], [side * 2.72, -.005, -.66], concrete);
    addBox([1.84, .06, .2], [side * 2.72, .165, -.66], concrete);
    for (let joint = 0; joint < 4; joint++) addBox([.008, .23, .005], [side * (1.94 + joint * .45), .065, -.587], joints);
    addBox([.16, .03, 2.62], [side * 3.54, .135, -2.06], concrete);
  }
  if (easternCourt) {
    const access = new THREE.PlaneGeometry(.95, 2.7, 1, 12); access.rotateX(-Math.PI / 2);
    for (let i = 0; i < access.attributes.position.count; i++) {
      const z = access.attributes.position.getZ(i) - 2.02;
      access.attributes.position.setXYZ(i, access.attributes.position.getX(i), apronHeight(z) + .003, z);
    }
    access.computeVertexNormals();
    const lane = new THREE.Mesh(access, pavement); lane.name = 'odesa-inland-access';
    lane.receiveShadow = true; group.add(lane);
    plane(.95, 5.64, 0, .123, -6.19, pavement).name = 'odesa-inland-road';
    for (let i = 0; i < 13; i++) plane(.018, .20, 0, .125, -3.61 - i * .42, paint);
  } else group.add(terminalServiceNetwork(THREE, { dry }));
  for (const side of easternCourt ? [1] : [-1, 1]) {
    plane(2.2, .016, side * 2.08, .199, -1.22, joints);
    plane(2.2, .016, side * 2.08, .199, -2.76, joints);
    for (let i = 0; i < 4; i++) plane(.012, 2.05, side * (1.15 + i * .59), .199, -1.75, joints);
  }
  const facades = [], rooftop = [];
  for (const { x, z, width, depth, height } of spatial.warehouses) {
    const top = .195 + height, front = z + depth / 2, pitch = (width - .36) / 2;
    addBox([width, height, depth], [x, .195 + height / 2, z], wall).name = 'landside-warehouse';
    addBox([width + .05, .04, depth + .06], [x, top + .02, z], roof);
    for (let door = 0; door < 3; door++) facades.push({
      kind: 'loading-door', position: [x - pitch + door * pitch, .195, front + .0005], width: .23, height: .21,
    });
    for (const dz of [-depth * .25, depth * .25]) rooftop.push({
      kind: dz < 0 ? 'vent' : 'exhaust', position: [x, top + .04, z + dz], width: .18, depth: .13, height: .065,
    });
    plane(width + .1, .45, x, .201, front + .28, pavement);
    for (let i = 0; i < 3; i++) plane(.018, .35, x - pitch + i * pitch, .203, front + .30, paint);
  }
  group.add(facadeFixtures(THREE, facades), roofFixtures(THREE, rooftop));
  group.add(industrialLights(THREE, (easternCourt ? [3.25] : [-3.25, 3.25]).map(x =>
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
  group.userData.spatialProfile = structuredClone(spatial);
  return group;
}
