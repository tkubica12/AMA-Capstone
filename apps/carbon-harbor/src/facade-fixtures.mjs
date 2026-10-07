/**
 * Wall-mounted fixtures: position is bottom-center, +Y up, +Z outward; rotation is around Y.
 * Owns its geometry/materials (shared only within this group). Dispose via the scene owner's traversal.
 */
export function facadeFixtures(THREE, fixtures, { detail = true } = {}) {
  if (!THREE || typeof THREE.Group !== 'function') throw new TypeError('Facade fixtures require THREE');
  if (!Array.isArray(fixtures) || !fixtures.length) throw new TypeError('Facade fixtures require nonempty placements');
  if (typeof detail !== 'boolean') throw new TypeError('Facade fixture detail must be boolean');
  for (const fixture of fixtures) {
    if (!fixture || !['window', 'personnel-door', 'loading-door'].includes(fixture.kind) ||
        !Number.isFinite(fixture.width) || fixture.width <= 0 || !Number.isFinite(fixture.height) || fixture.height <= 0 ||
        !Array.isArray(fixture.position) || fixture.position.length !== 3 ||
        ![0, 1, 2].every(index => Number.isFinite(fixture.position[index])) ||
        (fixture.rotation !== undefined && !Number.isFinite(fixture.rotation)))
      throw new TypeError('Invalid facade fixture: kind, positive width/height, finite position and rotation required');
  }
  const group = new THREE.Group(); group.name = 'facade-fixtures';
  group.userData.assetFamily = 'facade-fixtures-v1'; group.userData.fixtures = structuredClone(fixtures);
  group.userData.attachments = [];
  const palette = {
    frame: { color: '#40545e', roughness: .72, metalness: .25 },
    leaf: { color: '#74868c', roughness: .76, metalness: .2 },
    steel: { color: '#9ba9a9', roughness: .65, metalness: .5 },
    seal: { color: '#34444b', roughness: .94, metalness: 0 },
    glass: { color: '#b3cad0', roughness: .5, metalness: .05, transparent: true, opacity: .72, depthWrite: false },
  };
  const batches = new Map(), root = new THREE.Object3D(), part = new THREE.Object3D();
  for (const [fixtureIndex, fixture] of fixtures.entries()) {
    const { kind, width: w, height: h, position, rotation = 0 } = fixture;
    const s = Math.min(w, h), d = Math.min(s * .1, .035), f = s * .035, iw = w - 2 * f, ih = h - 2 * f;
    root.position.fromArray(position); root.rotation.set(0, rotation, 0); root.updateMatrix();
    group.userData.attachments.push({
      wall: [...position], outward: [Math.sin(rotation), 0, Math.cos(rotation)], rotation,
      localBounds: { min: [-w / 2, 0, 0], max: [w / 2, h, d] },
    });
    const box = (material, role, x, y, z, width, height, depth) => {
      const scale = [width, height, depth];
      part.position.set(x, y, z); part.scale.fromArray(scale); part.updateMatrix();
      const matrix = new THREE.Matrix4().multiplyMatrices(root.matrix, part.matrix);
      if (!scale.every(value => Math.fround(value) > 0 && Number.isFinite(Math.fround(value))) ||
          !matrix.elements.every(value => Number.isFinite(Math.fround(value))))
        throw new RangeError('Facade fixture exceeds renderable numeric range');
      if (!batches.has(material)) batches.set(material, []);
      batches.get(material).push({ matrix, fixtureIndex, role });
    };
    for (const side of [-1, 1]) box('frame', 'jamb', side * (w - f) / 2, h / 2, d * .5, f, ih, d * .8);
    box('frame', 'head', 0, h - f / 2, d * .5, w, f, d * .8);
    box('steel', kind === 'window' ? 'sill' : 'threshold', 0, f / 2, d / 2, w, f, d);
    if (detail) {
      const gasket = s * .012;
      for (const side of [-1, 1]) {
        box('seal', 'gasket', side * (iw - gasket) / 2, h / 2, d * .44, gasket, ih, d * .12);
        box('seal', 'gasket', 0, f + (side + 1) / 2 * (ih - gasket) + gasket / 2, d * .44, iw, gasket, d * .12);
      }
    }
    if (kind === 'window') {
      const mullion = f * .65, cross = f * .55, split = h * .6;
      box('frame', 'mullion', 0, h / 2, d * .5, mullion, ih, d * .6);
      if (detail) box('frame', 'transom', 0, split, d * .5, iw, cross, d * .6);
      const rows = detail ? [[f, split - cross / 2], [split + cross / 2, h - f]] : [[f, h - f]];
      for (const side of [-1, 1]) for (const [bottom, top] of rows)
        box('glass', 'pane', side * (iw + mullion) / 4, (bottom + top) / 2, d * .3, (iw - mullion) / 2, top - bottom, d * .18);
    } else if (kind === 'personnel-door') {
      box('leaf', 'door-leaf', 0, h / 2, d * .28, iw, ih, d * .32);
      const hx = iw * .33, hy = h * .48;
      box('steel', 'handle-plate', hx, hy, d * .5, s * .025, s * .07, d * .14);
      box('steel', 'handle-spindle', hx, hy, d * .635, s * .012, s * .012, d * .15);
      box('steel', 'handle-lever', hx - s * .033, hy, d * .7, s * .09, s * .014, d * .12);
      if (detail) {
        for (const y of [.23, .77]) box('steel', 'hinge', -iw / 2 + f * .2, h * y, d * .46, s * .012, s * .065, d * .15);
        box('steel', 'kickplate', 0, f + ih * .1, d * .455, iw * .86, ih * .16, d * .03);
      }
    } else {
      const count = detail ? 6 : 4, pitch = ih / count;
      box('seal', 'panel-backing', 0, h / 2, d * .24, iw, ih, d * .24);
      for (let index = 0; index < count; index++) {
        const y = f + pitch * (index + .5);
        box('leaf', 'sectional-panel', 0, y, d * .35, iw, pitch - s * .007, d * .18);
        if (detail) box('leaf', 'panel-fold', 0, y + pitch * .22, d * .46, iw * .94, s * .009, d * .04);
      }
      const y = f + ih * .13;
      for (const side of [-1, 1]) box('steel', 'pull-bracket', side * s * .055, y, d * .56, s * .014, s * .027, d * .24);
      box('steel', 'pull', 0, y, d * .67, s * .15, s * .014, d * .12);
    }
  }
  // Allocate only used resources, after validating every instance; there are no unused GPU owners.
  const geometry = new THREE.BoxGeometry(1, 1, 1);
  for (const [name, entries] of batches) {
    const material = new THREE.MeshStandardMaterial(palette[name]); material.name = `facade-${name}`;
    const batch = new THREE.InstancedMesh(geometry, material, entries.length);
    batch.name = `facade-${name}`; batch.castShadow = name !== 'glass'; batch.receiveShadow = true;
    batch.userData.parts = entries.map(({ fixtureIndex, role }) => ({ fixtureIndex, role }));
    entries.forEach(({ matrix }, index) => batch.setMatrixAt(index, matrix));
    batch.instanceMatrix.needsUpdate = true; batch.computeBoundingBox(); batch.computeBoundingSphere(); group.add(batch);
  }
  return group;
}
