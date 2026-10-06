import * as THREE from 'three';
import { weatheredMaterial, batchDetails } from './world.mjs';
import { noise } from './motion.mjs';
import { districtShore, districtGrade, coastalDistrict } from './coastal-district.mjs';

export function terminalGround(portId) {
  const group = new THREE.Group(); group.name = 'representative-terminal-ground';
  const dry = portId === 'port-ain-sokhna';
  const ground = weatheredMaterial(dry ? '#8d795d' : '#747565', { scale: 9.4, strength: .12, roughness: .94 });
  ground.vertexColors = true;
  const concrete = weatheredMaterial('#aaa594', { scale: 32, strength: .07, roughness: .91 });
  const wall = weatheredMaterial('#8e948b', { scale: 24, strength: .1, roughness: .82 });
  const roof = weatheredMaterial('#536976', { scale: 20, strength: .12, metalness: .2, roughness: .56 });
  const pavement = weatheredMaterial('#444f51', { scale: 24, roughness: .9 });
  const paint = new THREE.MeshStandardMaterial({ color: '#b5b5a4', roughness: .9 });
  const dark = new THREE.MeshStandardMaterial({ color: '#213b48', roughness: .65 });
  const joints = new THREE.MeshStandardMaterial({ color: '#777970', roughness: .95 });
  const addBox = (size, position, mat) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size), mat);
    mesh.position.set(...position); mesh.castShadow = true; mesh.receiveShadow = true; group.add(mesh); return mesh;
  };
  const apronHeight = z => THREE.MathUtils.lerp(.195, .12, THREE.MathUtils.smoothstep(-z, 3, 3.37));
  const plane = (width, depth, x, y, z, mat, graded = false) => {
    const geometry = new THREE.PlaneGeometry(width, depth, 1, graded ? 12 : 1); geometry.rotateX(-Math.PI / 2);
    if (graded) {
      const position = geometry.attributes.position;
      for (let i = 0; i < position.count; i++) position.setY(i, apronHeight(position.getZ(i) + z));
      geometry.computeVertexNormals();
    }
    const mesh = new THREE.Mesh(geometry, mat); mesh.position.set(x, y, z);
    mesh.receiveShadow = true; group.add(mesh); return mesh;
  };
  const geometry = new THREE.PlaneGeometry(40, 30, 120, 90); geometry.rotateX(-Math.PI / 2);
  const positions = geometry.attributes.position, colors = [];
  for (let index = 0; index < positions.count; index++) {
    const x = positions.getX(index), originalZ = positions.getZ(index) - 15.6;
    const z = originalZ + (dry ? (districtShore(x) + .6) * THREE.MathUtils.smoothstep(originalZ, -3.1, -.6) : 0);
    const inland = THREE.MathUtils.smoothstep(-z, 4.3, 11);
    const ridge = Math.pow(Math.abs(noise(x * .29, z * .26)), 1.25);
    const elevation = .11 + inland * (.24 + ridge * 1.5);
    positions.setXYZ(index, x, dry ? districtGrade(x, z, elevation) : elevation, z);
    const tone = .88 + .19 * noise(x * .3, z * .3);
    colors.push(tone, tone, tone);
  }
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3)); geometry.computeVertexNormals();
  const land = new THREE.Mesh(geometry, ground); land.name = 'terminal-inland';
  land.receiveShadow = true; group.add(land);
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
  plane(40, .55, 0, .12, -3.64, pavement).name = 'terminal-service-road';
  for (let index = 0; index < 55; index++) plane(.28, .025, -19.8 + index * .73, .122, -3.64, paint);
  const accessGeometry = apron.clone(); accessGeometry.scale(1.2 / 7.2, 1, 1);
  const access = new THREE.Mesh(accessGeometry, pavement); access.position.y = .003;
  access.name = 'terminal-access-road'; access.receiveShadow = true; group.add(access);
  for (let i = 0; i < 8; i++) plane(.025, .16, 0, .005, -3.1 + i * .3, paint, true);
  for (const side of [-1, 1]) {
    plane(.02, 2.65, side * .54, .005, -2.04, paint, true);
    plane(2.2, .016, side * 2.08, .199, -1.22, joints);
    plane(2.2, .016, side * 2.08, .199, -2.76, joints);
    for (let i = 0; i < 4; i++) plane(.012, 2.05, side * (1.15 + i * .59), .199, -1.75, joints);
  }
  const warehouses = ['port-sines', 'port-barcelona'].includes(portId) ? [-1.75] : [-1.75, 1.6];
  for (const x of warehouses) {
    addBox([1.35, .36, .9], [x, .375, -2.35], wall).name = 'landside-warehouse';
    addBox([1.4, .04, .96], [x, .575, -2.35], roof);
    for (let door = 0; door < 3; door++) addBox([.23, .21, .008], [x - .44 + door * .44, .30, -1.895], dark);
    for (const dz of [-.24, .24]) addBox([.18, .04, .13], [x, .615, -2.35 + dz], wall);
    plane(1.45, .45, x, .201, -1.54, pavement);
    for (let i = 0; i < 3; i++) plane(.018, .35, x - .45 + i * .45, .203, -1.52, paint);
  }
  for (const x of [-3.25, 3.25]) {
    addBox([.028, .64, .028], [x, .515, -2.65], roof);
    addBox([.18, .025, .09], [x, .848, -2.65], wall);
  }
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
