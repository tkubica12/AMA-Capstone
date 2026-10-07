function skidPlan(detail) {
  const parts = [];
  const contact = (supportRole, point) => ({ supportRole, point });
  const box = (role, material, position, scale, contacts, tilt = 0) =>
    parts.push({ role, material, position, scale, contacts, tilt });

  box('plinth', 'concrete', [0, .04, 0], [1, .08, 1], [contact('ground', [0, 0, 0])]);
  for (const [side, x] of [['left', -.31], ['right', .31]])
    box(`skid-${side}`, 'steel', [x, .13, 0], [.10, .12, .80], [contact('plinth', [x, .075, 0])]);
  box('enclosure-pan', 'steel', [0, .205, 0], [.86, .07, .78],
    [-.31, .31].map((x, index) => contact(`skid-${index ? 'right' : 'left'}`, [x, .18, 0])));
  box('back-wall', 'paint', [0, .59, -.365], [.86, .74, .05],
    [contact('enclosure-pan', [0, .23, -.365])]);
  for (const [side, x] of [['left', -.4075], ['right', .4075]])
    box(`side-${side}`, 'paint', [x, .59, 0], [.045, .74, .78],
      [contact('enclosure-pan', [x, .23, 0])]);
  box('enclosure-lid', 'paint', [0, .9375, 0], [.86, .045, .78],
    [contact('back-wall', [0, .935, -.365])]);
  box('rain-canopy', 'paint', [0, .975, .025], [.94, .05, .91],
    [contact('enclosure-lid', [0, .955, 0])]);
  box('canopy-drip-edge', 'steel', [0, .9435, .466], [.94, .037, .028],
    [contact('rain-canopy', [0, .956, .466])]);

  for (const [side, x] of [['left', -.3875], ['right', .3875]])
    box(`front-jamb-${side}`, 'paint', [x, .59, .365], [.085, .74, .07],
      [contact(`side-${side}`, [Math.sign(x) * .405, .59, .36])]);
  box('front-sill', 'paint', [0, .255, .365], [.78, .07, .07],
    [contact('enclosure-pan', [0, .23, .365])]);
  box('front-header', 'paint', [0, .8975, .365], [.78, .125, .07],
    [contact('enclosure-lid', [0, .935, .365])]);
  box('front-mullion', 'paint', [.10, .5625, .365], [.055, .585, .07],
    [contact('front-sill', [.10, .28, .365]), contact('front-header', [.10, .845, .365])]);
  // Separate closure panels sit behind the frame; no coplanar decal or open box.
  box('service-panel', 'paint', [-.13625, .5625, .346], [.4375, .575, .036],
    [contact('front-jamb-left', [-.35, .56, .35]), contact('front-mullion', [.08, .56, .35]),
      contact('front-sill', [-.14, .28, .35]), contact('front-header', [-.14, .845, .35])]);
  box('vent-backing', 'recess', [.24125, .5625, .3125], [.2575, .575, .055],
    [contact('front-jamb-right', [.35, .56, .335]), contact('front-mullion', [.12, .56, .335]),
      contact('front-sill', [.24, .28, .335]), contact('front-header', [.24, .845, .335])]);
  const levels = detail ? [.355, .443, .531, .619, .707, .795] : [.41, .57, .73];
  levels.forEach((y, index) =>
    box(`vent-louver-${index}`, 'steel', [.2425, y, .367], [.245, .022, .072],
      [contact('front-mullion', [.124, y, .367]), contact('front-jamb-right', [.355, y, .367])], .35));
  if (detail) {
    for (const [index, y] of [.40, .725].entries())
      box(`panel-hinge-${index}`, 'steel', [-.341, y, .375], [.045, .06, .045],
        [contact('service-panel', [-.34, y, .359]), contact('front-jamb-left', [-.35, y, .36])]);
    box('panel-handle', 'steel', [.025, .55, .378], [.025, .11, .035],
      [contact('service-panel', [.025, .55, .362])]);
  }
  return parts;
}

/**
 * Original illustrative closed service cabinets, front toward local +Z.
 * position is bottom-center; width/height/depth include plinth and canopy.
 * Dimensions: 1e-4..1e3 local units, largest/smallest <= 8. Positions must
 * retain small fittings in Float32 instance matrices. rotation is radians about +Y.
 * Returns four material-batched InstancedMeshes in a Group, with 240 triangles
 * per coarse fixture or 312 detailed. No resources are shared between calls.
 * userData carries cloned fixtures, actual geometry-derived bounds, per-instance
 * parts/contact points, and matching local/world attachment sockets in both LODs.
 * World bounds/points use the returned group's coordinates; apply any later
 * parent transform when comparing them with coordinates elsewhere in a scene.
 * Remove from the scene, then call group.dispose() once (idempotent).
 */
export function utilitySkids(THREE, fixtures, { detail = true } = {}) {
  if (!THREE || !['Group', 'Object3D', 'BoxGeometry', 'MeshStandardMaterial',
    'InstancedMesh', 'Matrix4', 'Vector3', 'Box3'].every(name => typeof THREE[name] === 'function'))
    throw new TypeError('Utility skids require an injected THREE namespace');
  if (!Array.isArray(fixtures) || fixtures.length === 0 || typeof detail !== 'boolean')
    throw new TypeError('Utility skids need fixtures and a boolean detail option');
  for (const fixture of fixtures) {
    if (!fixture || !['width', 'height', 'depth'].every(key =>
      Number.isFinite(fixture[key]) && fixture[key] >= 1e-4 && fixture[key] <= 1e3) ||
      !Array.isArray(fixture.position) || fixture.position.length !== 3 ||
      ![0, 1, 2].every(index => Number.isFinite(fixture.position[index])) ||
      (fixture.rotation !== undefined && !Number.isFinite(fixture.rotation)))
      throw new TypeError('Invalid utility skid fixture');
    const smallest = Math.min(fixture.width, fixture.height, fixture.depth);
    const largest = Math.max(fixture.width, fixture.height, fixture.depth);
    if (largest / smallest > 8 || fixture.position.some(value =>
      !Number.isFinite(Math.fround(Math.abs(value) + largest)) ||
      Math.fround(value + smallest * .001) === Math.fround(value)))
      throw new TypeError('Utility skid proportions or position exceed supported geometry precision');
  }
  const clonedFixtures = structuredClone(fixtures);
  const geometry = new THREE.BoxGeometry(1, 1, 1);
  geometry.clearGroups();
  const materials = {
    concrete: new THREE.MeshStandardMaterial({ color: '#85877d', roughness: .95, metalness: 0 }),
    steel: new THREE.MeshStandardMaterial({ color: '#53656a', roughness: .71, metalness: .38 }),
    paint: new THREE.MeshStandardMaterial({ color: '#acb0a2', roughness: .81, metalness: .14 }),
    recess: new THREE.MeshStandardMaterial({ color: '#303d40', roughness: .93, metalness: .05 }),
  };
  const group = new THREE.Group(); group.name = 'utility-skids';
  const plan = skidPlan(detail), root = new THREE.Object3D(), transform = new THREE.Object3D();
  const batches = new Map(), parts = [], attachments = [], fixtureBounds = [];
  const normalizedSockets = {
    ground: [0, 0, 0], mountLeft: [-.31, .08, 0], mountRight: [.31, .08, 0],
    enclosureBase: [0, .17, 0], servicePanel: [-.13625, .5625, .364],
    ventilation: [.24125, .5625, .34], canopyTop: [0, 1, .025],
  };
  fixtures.forEach((fixture, fixtureIndex) => {
    root.position.fromArray(fixture.position); root.rotation.set(0, fixture.rotation ?? 0, 0);
    root.scale.set(fixture.width, fixture.height, fixture.depth); root.updateMatrix();
    const scaledPoint = point => point.map((value, axis) =>
      value * [fixture.width, fixture.height, fixture.depth][axis]);
    const worldPoint = point => new THREE.Vector3(...point).applyMatrix4(root.matrix).toArray();
    attachments.push({
      fixtureIndex,
      local: Object.fromEntries(Object.entries(normalizedSockets).map(([name, point]) => [name, scaledPoint(point)])),
      ...Object.fromEntries(Object.entries(normalizedSockets).map(([name, point]) => [name, worldPoint(point)])),
    });
    fixtureBounds.push({ local: new THREE.Box3(), world: new THREE.Box3() });
    for (const part of plan) {
      if (!batches.has(part.material)) batches.set(part.material, []);
      const batch = batches.get(part.material);
      transform.position.fromArray(part.position); transform.scale.fromArray(part.scale);
      transform.rotation.set(part.tilt, 0, 0); transform.updateMatrix();
      const record = {
        fixtureIndex, role: part.role, meshName: `utility-skids-${part.material}`, instanceIndex: batch.length,
        localMatrix: new THREE.Matrix4().makeScale(fixture.width, fixture.height, fixture.depth)
          .multiply(transform.matrix).toArray(),
        contacts: part.contacts.map(contact => ({
          supportRole: contact.supportRole, point: scaledPoint(contact.point), worldPoint: worldPoint(contact.point),
        })),
      };
      batch.push({ matrix: new THREE.Matrix4().multiplyMatrices(root.matrix, transform.matrix), record });
      parts.push(record);
    }
  });
  const bounds = new THREE.Box3(), vertex = new THREE.Vector3(), matrix = new THREE.Matrix4();
  const localMatrix = new THREE.Matrix4(), meshes = [];
  for (const [material, entries] of batches) {
    const mesh = new THREE.InstancedMesh(geometry, materials[material], entries.length);
    mesh.name = `utility-skids-${material}`; mesh.castShadow = true; mesh.receiveShadow = true;
    mesh.userData.parts = entries.map(entry => entry.record);
    entries.forEach(({ matrix: placement, record }, index) => {
      mesh.setMatrixAt(index, placement);
      // Read back the actual Float32 instance transform used by the renderer.
      mesh.getMatrixAt(index, matrix); localMatrix.fromArray(record.localMatrix);
      for (let i = 0; i < geometry.attributes.position.count; i++) {
        vertex.fromBufferAttribute(geometry.attributes.position, i).applyMatrix4(matrix);
        fixtureBounds[record.fixtureIndex].world.expandByPoint(vertex); bounds.expandByPoint(vertex);
        vertex.fromBufferAttribute(geometry.attributes.position, i).applyMatrix4(localMatrix);
        fixtureBounds[record.fixtureIndex].local.expandByPoint(vertex);
      }
    });
    mesh.instanceMatrix.needsUpdate = true; mesh.computeBoundingBox(); mesh.computeBoundingSphere();
    group.add(mesh); meshes.push(mesh);
  }
  const boundsRecord = box => ({ min: box.min.toArray(), max: box.max.toArray() });
  group.userData = {
    assetFamily: 'utility-skids-v1', illustrative: true, detail, fixtures: clonedFixtures, parts, attachments,
    bounds: boundsRecord(bounds),
    fixtureBounds: fixtureBounds.map(({ local, world }) => ({ local: boundsRecord(local), world: boundsRecord(world) })),
    limits: { drawObjects: 4, trianglesPerFixture: detail ? 312 : 240 }, disposed: false,
  };
  let disposed = false;
  group.dispose = () => {
    if (disposed) return;
    disposed = true; group.userData.disposed = true;
    meshes.forEach(mesh => mesh.dispose());
    geometry.dispose(); Object.values(materials).forEach(material => material.dispose());
  };
  return group;
}
