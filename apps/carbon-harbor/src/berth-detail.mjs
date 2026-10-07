import * as THREE from 'three';
import { vesselWorkingFrame } from './vessel-contract.mjs';
import { quayHardware } from './quay-hardware.mjs';

export function berthDetail(group, berth, detail) {
  const hardware = new THREE.Group(); hardware.name = 'berth-contact-assembly';
  const add = (geometry, position, material, name = '') => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(...position); mesh.name = name;
    mesh.castShadow = true; mesh.receiveShadow = true; hardware.add(mesh); return mesh;
  };
  const box = (size, position, mat, name) => add(new THREE.BoxGeometry(...size), position, mat, name);
  const posts = [-1.31, -.66, 0, .66, 1.31];
  hardware.add(quayHardware(THREE, { detail }));
  if (detail) {
    const rubber = new THREE.MeshStandardMaterial({ color: '#263333', roughness: .94 });
    const paint = new THREE.MeshStandardMaterial({ color: '#b59b66', metalness: .2, roughness: .69 });
    const rope = new THREE.MeshStandardMaterial({ color: '#b6afa0', roughness: .93 });
    berth.updateMatrix(); berth.children[0].updateMatrix();
    const facingSide = Math.sin(berth.rotation.y) >= 0 ? 1 : -1;
    for (const [end, z] of [['forward', .83], ['aft', -.76]]) {
      const local = new THREE.Vector3(facingSide * .255, vesselWorkingFrame(detail).mooringY, z);
      const ship = local.clone().applyMatrix4(berth.children[0].matrix).applyMatrix4(berth.matrix);
      const nearest = [...posts].sort((a, b) => Math.abs(a - ship.x) - Math.abs(b - ship.x))[0];
      const shore = new THREE.Vector3(nearest, .207, 1.34);
      const middle = ship.clone().lerp(shore, .5); middle.y -= .02;
      const line = new THREE.Mesh(new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(ship, middle, shore), 20, .006, 6, false), rope);
      line.name = `mooring-line-${end}`; line.castShadow = true; hardware.add(line);
      line.userData.endpoints = { local: local.toArray(), ship: ship.toArray(), shore: shore.toArray() };
    }
    for (const x of [-1.43, 1.43]) {
      box([.04, .006, .34], [x, .143, 1.22], paint);
      for (let step = 0; step < 5; step++) box([.065, .008, .017], [x, .145, 1.08 + step * .068], rubber);
    }
  }
  group.add(hardware);
  return hardware;
}
