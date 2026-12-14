import * as THREE from 'three';
import { vesselWorkingFrame } from './vessel-contract.mjs';
import { quayHardware } from './quay-hardware.mjs';

// Two batches for the working edge: coping, pile guards and apron paint, then stone
// shoulders in the recess between the wider main quay and the narrower berth.
function quayEdge(hardware, waterY) {
  const transform = new THREE.Object3D(), color = new THREE.Color();
  const stones = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(1), new THREE.MeshStandardMaterial({ roughness: .94 }), 48);
  const trim = new THREE.InstancedMesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial({ roughness: .72 }), 90);
  stones.name = 'quay-armor'; trim.name = 'quay-coping';
  for (const mesh of [stones, trim]) {
    mesh.count = 0; mesh.castShadow = mesh.receiveShadow = true; hardware.add(mesh);
  }
  function place(mesh, tint, position, size, yaw = 0, tilt = 0) {
    transform.position.fromArray(position); transform.scale.fromArray(size);
    transform.rotation.set(tilt, yaw, 0); transform.updateMatrix();
    mesh.setMatrixAt(mesh.count, transform.matrix);
    mesh.setColorAt(mesh.count++, color.set(tint));
  }
  const paint = i => i % 2 ? '#344143' : '#efad4c';
  for (let i = 0; i < 30; i++) place(trim, paint(i), [(i - 14.5) * .102, .117, 1.496], [.101, .041, .022]);
  for (let i = 0; i < 14; i++) {
    const x = (i - 6.5) * .224;
    place(trim, '#515753', [x, .01, 1.506], [.021, .179, .017]);
    if (Math.abs(x) > .95 && Math.abs(x + 1.155) > .1) {
      place(trim, '#242f33', [x, .019, 1.522], [.081, .15, .035]);
      place(trim, '#3a4345', [x, .026, 1.545], [.058, .11, .014]);
    }
  }
  const rock = ['#67665c', '#898479', '#827768', '#444c4b'];
  for (const side of [-1, 1]) {
    for (let i = 0; i < 14; i++) place(trim, paint(i), [side * 1.546, .117, .949 + i * .039], [.022, .041, .038]);
    for (let i = 0; i < 4; i++) place(trim, '#ebdfb8', [side * (1.05 + i * .108), .148, .66], [.07, .005, .012], -.7);
    for (let i = 0; i < 24; i++) {
      const row = i % 3, radius = .058 + .012 * Math.sin(i * 31.4 + row * 5 + side);
      place(stones, rock[(i + row) % rock.length], [side * (1.56 + row * .075), waterY + .082 - row * .04,
        .966 + Math.floor(i / 3) * .066 + .012 * Math.sin(i)], [radius, radius * 1.22, radius], i * 2.4, i * .68);
    }
  }
}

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
    quayEdge(hardware, -group.position.y / group.scale.y);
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
