/**
 * Schematic ventilation, not an engineering model. Position is the roof-contact
 * bottom centre; width/depth are local X/Z dimensions before rotation about +Y.
 * Each call owns its resources. Dispose unique geometry/materials and each
 * InstancedMesh when removing it, just as for the other miniature assemblies.
 */
export function roofFixtures(THREE, fixtures, { detail = true } = {}) {
  if (!Array.isArray(fixtures) || !fixtures.length) throw new Error('Roof fixtures need placements');
  if (typeof detail !== 'boolean') throw new Error('Roof fixture detail must be boolean');
  for (const fixture of fixtures) {
    if (!fixture || !['vent', 'exhaust'].includes(fixture.kind) ||
        !['width', 'depth', 'height'].every(key => Number.isFinite(fixture[key]) && fixture[key] > 0) ||
        !Array.isArray(fixture.position) || fixture.position.length !== 3 ||
        !Array.from(fixture.position).every(Number.isFinite) ||
        (fixture.rotation !== undefined && !Number.isFinite(fixture.rotation)))
      throw new Error('Invalid roof fixture descriptor');
  }
  const metadata = structuredClone(fixtures);
  const group = new THREE.Group(); group.name = 'roof-fixtures';
  const materials = {
    paint: new THREE.MeshStandardMaterial({ color: '#87908c', metalness: .18, roughness: .78 }),
    steel: new THREE.MeshStandardMaterial({ color: '#748387', metalness: .48, roughness: .64 }),
    dark: new THREE.MeshStandardMaterial({ color: '#283237', metalness: .05, roughness: .94 }),
  };
  const outline = new THREE.Shape();
  outline.moveTo(-.45, -.45); outline.lineTo(.45, -.45);
  outline.lineTo(.45, .45); outline.lineTo(-.45, .45); outline.closePath();
  const bevel = new THREE.ExtrudeGeometry(outline, {
    depth: .9, bevelEnabled: detail, bevelSize: .05, bevelThickness: .05, bevelSegments: 1, steps: 1,
  });
  bevel.rotateX(-Math.PI / 2); bevel.computeBoundingBox();
  const centre = bevel.boundingBox.getCenter(new THREE.Vector3()), size = bevel.boundingBox.getSize(new THREE.Vector3());
  bevel.translate(-centre.x, -centre.y, -centre.z); bevel.scale(1 / size.x, 1 / size.y, 1 / size.z);
  const segments = detail ? 16 : 8;
  const profile = points => points.map(([radius, y]) => new THREE.Vector2(radius, y));
  const tube = new THREE.LatheGeometry(profile([[.82, 0], [1, 0], [1, 1], [.82, 1], [.82, 0]]), segments);
  const cap = new THREE.LatheGeometry(profile([
    [0, 0], [.94, 0], [1, .03], [1, .17], [.91, .22], [.40, .92], [.24, 1], [0, 1],
  ]), segments);
  // Lathe poles contain collapsed quads; retain only their nondegenerate fans.
  const indices = [], a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  for (let i = 0; i < cap.index.count; i += 3) {
    const face = [cap.index.getX(i), cap.index.getX(i + 1), cap.index.getX(i + 2)];
    a.fromBufferAttribute(cap.attributes.position, face[0]);
    b.fromBufferAttribute(cap.attributes.position, face[1]); c.fromBufferAttribute(cap.attributes.position, face[2]);
    if (b.sub(a).cross(c.sub(a)).lengthSq() > 1e-16) indices.push(...face);
  }
  cap.setIndex(indices);
  const geometries = { box: new THREE.BoxGeometry(1, 1, 1), bevel, tube, cap };
  Object.values(geometries).forEach(geometry => { geometry.clearGroups(); geometry.normalizeNormals(); });
  const batches = new Map(), root = new THREE.Object3D(), transform = new THREE.Object3D();
  let fixtureIndex = 0;
  const add = (part, geometry, material, position, scale, rotation = 0) => {
    transform.position.fromArray(position); transform.scale.fromArray(scale);
    transform.rotation.set(rotation, 0, 0); transform.updateMatrix();
    const key = `${geometry}:${material}`;
    if (!batches.has(key)) batches.set(key, []);
    batches.get(key).push({
      matrix: new THREE.Matrix4().multiplyMatrices(root.matrix, transform.matrix),
      metadata: { fixtureIndex, part, localMatrix: transform.matrix.toArray() },
    });
  };
  for (const fixture of fixtures) {
    root.position.fromArray(fixture.position); root.rotation.set(0, fixture.rotation ?? 0, 0);
    root.scale.set(fixture.width, fixture.height, fixture.depth); root.updateMatrix();
    add('roof-contact-pad', 'box', 'dark', [0, .02, 0], [1, .04, 1]);
    add('curb-flashing', 'bevel', 'steel', [0, .09, 0], [.94, .10, .94]);
    if (fixture.kind === 'vent') {
      add('curb', 'box', 'steel', [0, .21, 0], [.72, .17, .70]);
      add('isolation-gasket', 'box', 'dark', [0, .2875, 0], [.74, .045, .72]);
      add('housing-pan', 'box', 'paint', [0, .34, 0], [.86, .08, .84]);
      add('inlet-interior', 'box', 'dark', [0, .59, 0], [.72, .50, .68]);
      for (const sign of [-1, 1]) {
        add(`housing-side-${sign}`, 'box', 'paint', [sign * .39, .61, 0], [.08, .60, .80]);
        const heights = detail ? [.48, .625, .77] : [.50, .73];
        heights.forEach((y, index) => add(`inlet-louver-${sign}-${index}`, 'box', 'steel',
          [0, y, sign * .398], [.74, .034, .054], sign * .35));
      }
      add('housing-lid', 'bevel', 'paint', [0, .9225, 0], [.89, .105, .87]);
      add('upper-service-panel', 'bevel', 'steel', [0, .9825, 0], [.53, .035, .49]);
    } else {
      const diameter = Math.min(fixture.width, fixture.depth);
      const sx = diameter / fixture.width, sz = diameter / fixture.depth;
      add('curb', 'box', 'paint', [0, .21, 0], [.66, .17, .66]);
      add('neck', 'tube', 'steel', [0, .25, 0], [.21 * sx, .47, .21 * sz]);
      add('neck-flange', 'tube', 'steel', [0, .26, 0], [.25 * sx, .06, .25 * sz]);
      if (detail) add('neck-joint', 'tube', 'steel', [0, .63, 0], [.225 * sx, .045, .225 * sz]);
      for (const sign of [-1, 1]) add(`cap-support-${sign}`, 'box', 'steel',
        [sign * .185 * sx, .75, 0], [.035 * sx, .15, .05 * sz]);
      add('rain-cap', 'cap', 'steel', [0, .79, 0], [.43 * sx, .21, .43 * sz]);
    }
    fixtureIndex++;
  }
  const usedGeometry = new Set(), usedMaterial = new Set();
  for (const [key, entries] of batches) {
    const [geometry, material] = key.split(':');
    const batch = new THREE.InstancedMesh(geometries[geometry], materials[material], entries.length);
    batch.name = `roof-${key.replace(':', '-')}`; batch.castShadow = true; batch.receiveShadow = true;
    entries.forEach((entry, index) => batch.setMatrixAt(index, entry.matrix));
    batch.userData.parts = entries.map(entry => entry.metadata);
    batch.computeBoundingBox(); batch.computeBoundingSphere(); group.add(batch);
    usedGeometry.add(geometry); usedMaterial.add(material);
  }
  for (const [key, geometry] of Object.entries(geometries)) if (!usedGeometry.has(key)) geometry.dispose();
  for (const [key, material] of Object.entries(materials)) if (!usedMaterial.has(key)) material.dispose();
  group.userData.assetFamily = 'roof-fixtures-v1';
  group.userData.illustrative = true;
  group.userData.fixtures = metadata;
  group.userData.attachments = fixtures.map(fixture => ({
    roof: [...fixture.position], rotation: fixture.rotation ?? 0,
    bounds: { min: [-fixture.width / 2, 0, -fixture.depth / 2], max: [fixture.width / 2, fixture.height, fixture.depth / 2] },
  }));
  return group;
}
