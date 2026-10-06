import * as THREE from 'three';

export function berthDetail(group, berth, detail) {
  const hardware = new THREE.Group(); hardware.name = 'berth-contact-assembly';
  const rubber = new THREE.MeshStandardMaterial({ color: '#263333', roughness: .94 });
  const steel = new THREE.MeshStandardMaterial({ color: '#485553', metalness: .45, roughness: .58 });
  const paint = new THREE.MeshStandardMaterial({ color: '#b59b66', metalness: .2, roughness: .69 });
  const rope = new THREE.MeshStandardMaterial({ color: '#b6afa0', roughness: .93 });
  const fastener = new THREE.MeshStandardMaterial({ color: '#87908b', metalness: .7, roughness: .4 });
  const add = (geometry, position, material, name = '') => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(...position); mesh.name = name;
    mesh.castShadow = true; mesh.receiveShadow = true; hardware.add(mesh); return mesh;
  };
  const box = (size, position, mat, name) => add(new THREE.BoxGeometry(...size), position, mat, name);
  const cylinder = (radius, height, position, mat, name) => add(new THREE.CylinderGeometry(radius, radius, height, detail ? 16 : 8), position, mat, name);
  const posts = [-1.31, -.66, 0, .66, 1.31];
  for (const x of posts) {
    box([.105, .016, .10], [x, .148, 1.34], steel, 'bollard-base');
    cylinder(.021, .065, [x, .1885, 1.34], steel);
    box([.071, .024, .04], [x, .216, 1.34], paint);
    if (detail) for (const dx of [-.036, .036]) for (const dz of [-.034, .034]) cylinder(.005, .009, [x + dx, .1605, 1.34 + dz], fastener);
  }
  for (const x of [-.64, -.2, .26, .7]) {
    box([.105, .17, .02], [x, .014, 1.495], steel, 'fender-wall-base');
    const cone = add(new THREE.CylinderGeometry(.036, .05, .205, detail ? 20 : 10), [x, .012, 1.59], rubber);
    cone.rotation.x = Math.PI / 2;
    box([.15, .19, .028], [x, .012, 1.7065], rubber, 'fender-face');
    if (detail) {
      for (const dx of [-.052, .052]) for (const y of [-.05, .074]) cylinder(.0045, .008, [x + dx, y, 1.725], fastener).rotation.x = Math.PI / 2;
      box([.008, .17, .006], [x, .012, 1.724], steel);
    }
  }
  if (detail) {
    const ladder = new THREE.Group(); ladder.name = 'quay-access-ladder'; hardware.add(ladder);
    for (const x of [-1.2, -1.11]) {
      const rail = add(new THREE.CylinderGeometry(.006, .006, .39, 8), [x, -.015, 1.516], paint);
      ladder.attach(rail);
    }
    for (let step = 0; step < 9; step++) box([.09, .006, .02], [-1.155, -.18 + step * .041, 1.527], steel);
    berth.updateMatrix(); berth.children[0].updateMatrix();
    const facingSide = Math.sin(berth.rotation.y) >= 0 ? 1 : -1;
    for (const [z, postIndex] of [[.83, 4], [-.76, 1]]) {
      const ship = new THREE.Vector3(facingSide * .255, .35, z).applyMatrix4(berth.children[0].matrix).applyMatrix4(berth.matrix);
      const nearest = [...posts].sort((a, b) => Math.abs(a - ship.x) - Math.abs(b - ship.x))[0];
      const shore = new THREE.Vector3(nearest, .207, 1.34);
      const middle = ship.clone().lerp(shore, .5); middle.y -= .02;
      const line = new THREE.Mesh(new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(ship, middle, shore), 20, .006, 6, false), rope);
      line.name = `mooring-line-${postIndex}`; line.castShadow = true; hardware.add(line);
      line.userData.endpoints = { ship: ship.toArray(), shore: shore.toArray() };
    }
    for (const x of [-1.43, 1.43]) {
      box([.04, .006, .34], [x, .143, 1.22], paint);
      for (let step = 0; step < 5; step++) box([.065, .008, .017], [x, .145, 1.08 + step * .068], rubber);
    }
  }
  group.add(hardware);
}
