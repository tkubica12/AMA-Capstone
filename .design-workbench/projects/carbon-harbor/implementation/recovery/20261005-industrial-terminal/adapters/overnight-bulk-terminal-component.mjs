function bulkTerminal(group, { pale, metal, copper, dark }, detail) {
  const rail = (from, to) => {
    beam(group, from, to, .008, metal);
    const a = vector(from), b = vector(to), length = a.distanceTo(b);
    for (let step = 0; step <= Math.ceil(length / .18); step++) {
      const p = a.clone().lerp(b, step / Math.ceil(length / .18));
      beam(group, [p.x, p.y - .12, p.z], p.toArray(), .005, metal);
    }
  };
  const conveyor = (from, to, width = .11) => {
    const start = vector(from), end = vector(to), forward = end.clone().sub(start).normalize();
    const side = new THREE.Vector3().crossVectors(forward, new THREE.Vector3(0, 1, 0)).normalize().multiplyScalar(width);
    beam(group, from, to, .036, dark);
    for (const sign of [-1, 1]) {
      const a = start.clone().addScaledVector(side, sign), b = end.clone().addScaledVector(side, sign);
      beam(group, a.toArray(), b.toArray(), .012, metal);
      a.y += .1; b.y += .1;
      beam(group, a.toArray(), b.toArray(), .009, copper);
      for (let step = 0; step < 10; step++) {
        const p = a.clone().lerp(b, step / 10), q = a.clone().lerp(b, (step + 1) / 10);
        q.y -= .1; beam(group, p.toArray(), q.toArray(), .005, metal);
      }
    }
  };
  for (const x of [-.92, -.39, .14, .67]) {
    const radius = .225, z = -.48, height = 1.19;
    for (const dx of [-.17, .17]) for (const dz of [-.17, .17]) {
      box(group, [.055, .32, .055], [x + dx, .31, z + dz], metal);
      if (detail) box(group, [.1, .022, .1], [x + dx, .164, z + dz], pale);
    }
    const hopper = new THREE.Mesh(new THREE.CylinderGeometry(radius, .07, .26, detail ? 48 : 16), pale);
    hopper.position.set(x, .45, z); hopper.castShadow = true; hopper.receiveShadow = true; group.add(hopper);
    const silo = cylinder(group, radius, height, [x, .58 + height / 2, z], pale, detail ? 64 : 20);
    silo.receiveShadow = true;
    const cap = new THREE.Mesh(new THREE.ConeGeometry(radius, .085, detail ? 48 : 16), pale);
    cap.position.set(x, .58 + height + .0425, z); cap.castShadow = true; cap.receiveShadow = true; group.add(cap);
    for (const y of [.61, .92, 1.25, .55 + height]) {
      const band = new THREE.Mesh(new THREE.TorusGeometry(radius + .0015, .004, 4, detail ? 48 : 16), metal);
      band.rotation.x = Math.PI / 2; band.position.set(x, y, z); group.add(band);
    }
    beam(group, [x, .34, z], [x, .34, -.02], .045, metal);
    if (detail) {
      cylinder(group, .035, .16, [x + .09, .72 + height, z], metal, 12);
      for (const dx of [-.047, .047]) box(group, [.009, height + .28, .01], [x + dx, .59 + height / 2, z + .231], metal);
      for (let step = 0; step < 24; step++) box(group, [.1, .007, .012], [x, .37 + step * .064, z + .231], metal);
      for (let seam = 0; seam < 12; seam++) {
        const theta = seam / 12 * Math.PI * 2;
        cylinder(group, .0018, height - .018, [x + Math.sin(theta) * (radius + .0008), .58 + height / 2, z + Math.cos(theta) * (radius + .0008)], metal, 4);
      }
    }
  }
  box(group, [2.34, .035, .22], [-.125, 1.87, -.48], metal);
  for (const z of [-.61, -.35]) rail([-1.3, 2.02, z], [1.05, 2.02, z]);
  for (const x of [-1.3, 1.05]) {
    rail([x, 2.02, -.61], [x, 2.02, -.35]);
    for (const z of [-.62, -.34]) box(group, [.018, 1.72, .018], [x, 1.01, z], metal);
  }
  beveledBox(group, [.68, .4, .52], [-1.3, .36, .26], pale);
  box(group, [.72, .045, .57], [-1.3, .582, .26], metal);
  for (let index = 0; index < 4; index++) box(group, [.095, .075, .006], [-1.54 + index * .16, .46, .524], dark);
  box(group, [.12, .25, .007], [-1.42, .29, .527], metal);
  beveledBox(group, [.52, .29, .61], [1.31, .305, -.38], pale);
  box(group, [.56, .035, .65], [1.31, .468, -.38], metal);
  for (let index = 0; index < 3; index++) box(group, [.074, .06, .006], [1.16 + index * .15, .38, -.071], dark);
  for (const x of [1.14, 1.31, 1.48]) {
    cylinder(group, .068, .64, [x, .81, -.38], metal, detail ? 24 : 12);
    cylinder(group, .074, .027, [x, 1.14, -.38], pale, detail ? 24 : 12);
    beam(group, [x, 1.16, -.38], [x, 1.16, -.04], .014, metal);
    beam(group, [x, 1.16, -.04], [.99, 1.16, -.04], .014, metal);
  }
  conveyor([-1.02, .36, -.02], [.8, .36, -.02], .075);
  conveyor([.8, .36, -.02], [.8, 1.44, .37], .085);
  for (const x of [.66, .94]) for (const z of [.17, .49]) {
    beam(group, [x, .15, z], [x, 1.49, z], .019, metal);
    beam(group, [.66, .24, z], [.94, 1.35, z], .008, copper);
  }
  cylinder(group, .17, .13, [.8, 1.49, .34], metal, detail ? 32 : 12);
  conveyor([.8, 1.56, .34], [.7, 1.14, 1.83], .085);
  beam(group, [.8, 1.56, .34], [.8, 1.96, .35], .014, metal);
  beam(group, [.8, 1.96, .35], [.7, 1.23, 1.83], .005, dark);
  cylinder(group, .045, .57, [.7, .865, 1.83], metal, detail ? 24 : 12);
  for (const y of [.62, .72, .82, .92, 1.02]) cylinder(group, .049, .012, [.7, y, 1.83], dark, 12);
  if (detail) {
    const roof = weatheredMaterial('#aaa998', { roughness: .72, strength: .09 });
    for (const x of [-1.39, -1.16]) box(group, [.11, .07, .13], [x, .635, .22], roof);
    for (const z of [.13, .65]) box(group, [2.1, .008, .017], [-.09, .154, z], copper);
    for (let i = 0; i < 9; i++) box(group, [.08, .007, .014], [-.94 + i * .23, .156, .4], pale);
    for (const x of [-1.63, 1.6]) {
      cylinder(group, .012, .72, [x, .51, .65], metal, 8);
      box(group, [.11, .02, .035], [x, .88, .65], pale);
    }
    for (const x of [-1.31, 1.04]) {
      for (let level = 0; level < 6; level++) {
        const y = .23 + level * .27;
        beam(group, [x, y, -.62], [x, y + .27, -.34], .006, metal);
        beam(group, [x, y, -.34], [x, y + .27, -.62], .006, metal);
      }
    }
    for (let tread = 0; tread < 45; tread++) box(group, [.008, .009, .22], [-1.27 + tread * .051, 1.892, -.48], pale);
  }
}
