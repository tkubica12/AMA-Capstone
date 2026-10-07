/**
 * Fixed berth-local hardware; +Y is up and +Z faces the water.
 * Keep this group untransformed beside the existing mooring-line assembly.
 * Resources are scoped to this call; the scene owner disposes each unique
 * geometry/material and each InstancedMesh through its normal traversal.
 */
export function quayHardware(THREE, options = {}) {
  if (!options || typeof options !== 'object' || Array.isArray(options))
    throw new TypeError('Quay hardware options must be an object');
  const { detail = true } = options;
  const required = ['Group', 'Object3D', 'Vector3', 'Box3', 'BufferGeometry', 'Float32BufferAttribute',
    'BoxGeometry', 'CylinderGeometry', 'MeshStandardMaterial', 'InstancedMesh'];
  if (!THREE || required.some(name => typeof THREE[name] !== 'function'))
    throw new TypeError('Quay hardware requires THREE');
  if (typeof detail !== 'boolean') throw new TypeError('Quay hardware detail must be boolean');

  const group = new THREE.Group(); group.name = 'quay-hardware';
  const fixtures = [
    ...[-1.31, -.66, 0, .66, 1.31].map(x => ({ kind: 'bollard', position: [x, .14, 1.34], rotation: 0 })),
    ...[-.64, -.2, .26, .7].map(x => ({ kind: 'fender', position: [x, -.083, 1.607], rotation: 0 })),
    { kind: 'ladder', position: [-1.155, -.21, 1.511], rotation: 0 },
  ];
  group.userData = {
    assetFamily: 'quay-hardware-v1', detail, fixtures: structuredClone(fixtures),
    attachments: [], contacts: [], bounds: null,
  };
  const palette = {
    steel: { color: '#485553', metalness: .45, roughness: .58 },
    paint: { color: '#b59b66', metalness: .2, roughness: .69 },
    rubber: { color: '#263333', roughness: .94 },
  };
  const batches = new Map(), transform = new THREE.Object3D();
  const add = (fixtureIndex, role, shape, material, position, scale, rotationX = 0) => {
    const id = `${fixtures[fixtureIndex].kind}-${fixtureIndex}-${role}`, key = `${shape}:${material}`;
    transform.position.fromArray(position); transform.scale.fromArray(scale);
    transform.rotation.set(rotationX, 0, 0); transform.updateMatrix();
    if (!batches.has(key)) batches.set(key, []);
    batches.get(key).push({ matrix: transform.matrix.clone(), part: { id, fixtureIndex, role } });
    return id;
  };
  const contact = (a, b, position) => group.userData.contacts.push({ a, b, position: [...position] });
  const socket = (name, fixtureIndex, partId, position, normal, kind) =>
    group.userData.attachments.push({ name, fixtureIndex, partId, position: [...position], normal: [...normal], kind });
  const box = (index, role, material, position, size) => add(index, role, 'box', material, position, size);

  for (let index = 0; index < 5; index++) {
    const [x, , z] = fixtures[index].position;
    const base = box(index, 'base', 'steel', [x, .148, z], [.105, .016, .1]);
    const foot = add(index, 'cast-foot', 'foot', 'steel', [x, .162, z], [.031, .014, .031]);
    const stem = add(index, 'stem', 'cylinder', 'steel', [x, .1885, z], [.021, .065, .021]);
    const head = add(index, 'cast-head', 'head', 'paint', [x, .216, z], [.071, .024, .04]);
    contact(base, foot, [x, .1555, z]); contact(foot, stem, [x, .165, z]);
    contact(stem, head, [x, .21, z]);
    socket(`bollard-${index}-deck`, index, base, [x, .14, z], [0, -1, 0], 'substrate');
    socket(`bollard-${index}-mooring`, index, stem, [x, .207, z], [0, 1, 0], 'mooring');
    if (detail) for (const side of [-1, 1]) {
      const shoe = box(index, `anchor-shoe-${side}`, 'steel', [x + side * .037, .1585, z], [.016, .006, .064]);
      contact(base, shoe, [x + side * .037, .15575, z]);
    }
  }
  for (let index = 5; index < 9; index++) {
    const [x] = fixtures[index].position;
    const mount = box(index, 'wall-mount', 'steel', [x, .014, 1.495], [.105, .17, .02]);
    const spring = add(index, 'rubber-spring', 'spring', 'rubber', [x, .012, 1.5945], [.05, .183, .05], Math.PI / 2);
    const backing = box(index, 'face-backing', 'steel', [x, .012, 1.6885], [.136, .176, .01]);
    const face = box(index, 'rubber-face', 'rubber', [x, .012, 1.7065], [.15, .19, .028]);
    contact(mount, spring, [x, .012, 1.504]);
    contact(spring, backing, [x, .012, 1.685]);
    contact(backing, face, [x, .012, 1.693]);
    // Broad retained edge strips replace the old projecting bolt heads, keeping
    // the original 1.729 extremum without a forest of subpixel fasteners.
    for (const side of [-1, 1]) {
      const strip = box(index, `face-retainer-${side}`, 'steel', [x + side * .052, .012, 1.7235], [.012, .14, .011]);
      contact(face, strip, [x + side * .052, .012, 1.719]);
    }
    socket(`fender-${index - 5}-wall`, index, mount, [x, .014, 1.485], [0, 0, -1], 'substrate');
    socket(`fender-${index - 5}-face`, index, face, [x, .012, 1.7205], [0, 0, 1], 'bearing');
  }
  const rails = [];
  for (const [side, x] of [-1.2, -1.11].entries()) {
    const rail = add(9, `rail-${side}`, 'cylinder', 'paint', [x, -.015, 1.516], [.006, .39, .006]);
    rails.push(rail);
    for (const [level, y] of [-.14, .102].entries()) {
      const plate = box(9, `wall-plate-${side}-${level}`, 'steel', [x, y, 1.488], [.021, .035, .006]);
      const arm = box(9, `standoff-${side}-${level}`, 'steel', [x, y, 1.502], [.016, .013, .026]);
      contact(plate, arm, [x, y, 1.49]); contact(arm, rail, [x, y, 1.512]);
      socket(`ladder-wall-${side}-${level}`, 9, plate, [x, y, 1.485], [0, 0, -1], 'substrate');
    }
  }
  for (let step = 0; step < 9; step++) {
    const y = -.18 + step * .041;
    const rung = box(9, `rung-${step}`, 'steel', [-1.155, y, 1.527], [.09, .006, .02]);
    for (const [side, x] of [-1.2, -1.11].entries()) contact(rails[side], rung, [x, y, 1.519]);
  }
  socket('ladder-access', 9, 'ladder-9-rung-8', [-1.155, .151, 1.527], [0, 1, 0], 'access');

  // Closed ring solids have explicit cap centers: no zero-radius pole rings
  // and therefore no collapsed triangles, even in the coarse tier.
  const ringSolid = rings => {
    const vertices = [], indices = [], count = rings[0].length;
    rings.forEach(ring => ring.forEach(point => vertices.push(...point)));
    for (let ring = 0; ring < rings.length - 1; ring++) for (let edge = 0; edge < count; edge++) {
      const a = ring * count + edge, b = ring * count + (edge + 1) % count, c = b + count, d = a + count;
      indices.push(a, d, b, b, d, c);
    }
    for (const [ring, top] of [[0, false], [rings.length - 1, true]]) {
      const center = vertices.length / 3;
      vertices.push(0, rings[ring][0][1], 0);
      for (let edge = 0; edge < count; edge++) {
        const a = ring * count + edge, b = ring * count + (edge + 1) % count;
        indices.push(...(top ? [center, b, a] : [center, a, b]));
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
    geometry.setIndex(indices); geometry.computeVertexNormals();
    return geometry;
  };
  const segments = detail ? 16 : 8;
  const factories = {
    box: () => new THREE.BoxGeometry(1, 1, 1),
    cylinder: () => new THREE.CylinderGeometry(1, 1, 1, segments),
    foot: () => new THREE.CylinderGeometry(.021 / .031, 1, 1, segments),
    head: () => {
      const outline = [[-.5, -.32], [-.32, -.5], [.32, -.5], [.5, -.32],
        [.5, .32], [.32, .5], [-.32, .5], [-.5, .32]];
      return ringSolid([[-.5, .82], [-.24, 1], [.24, 1], [.5, .82]]
        .map(([y, size]) => outline.map(([x, z]) => [x * size, y, z * size])));
    },
    spring: () => ringSolid([[-.5, 1], [-.44, 1], [-.36, .78], [.33, .56], [.43, .72], [.5, .72]]
      .map(([y, radius]) => Array.from({ length: segments }, (_, index) => {
        const angle = index / segments * Math.PI * 2;
        return [Math.cos(angle) * radius, y, Math.sin(angle) * radius];
      }))),
  };
  const geometries = new Map(), materials = new Map(), bounds = new THREE.Box3();
  const fixtureBounds = fixtures.map(() => new THREE.Box3()), vertex = new THREE.Vector3();
  let triangles = 0, instances = 0;
  for (const [key, entries] of batches) {
    const [shape, finish] = key.split(':');
    if (!geometries.has(shape)) geometries.set(shape, factories[shape]());
    if (!materials.has(finish)) {
      const material = new THREE.MeshStandardMaterial(palette[finish]); material.name = `quay-${finish}`;
      materials.set(finish, material);
    }
    const geometry = geometries.get(shape), mesh = new THREE.InstancedMesh(geometry, materials.get(finish), entries.length);
    mesh.name = `quay-${shape}-${finish}`; mesh.castShadow = true; mesh.receiveShadow = true;
    mesh.userData.parts = entries.map(({ part }) => ({ ...part }));
    entries.forEach(({ matrix }, index) => mesh.setMatrixAt(index, matrix));
    mesh.instanceMatrix.needsUpdate = true;
    // Read stored float32 matrices, not idealized placement declarations.
    const matrix = transform.matrix;
    entries.forEach(({ part }, index) => {
      mesh.getMatrixAt(index, matrix);
      for (let index = 0; index < geometry.attributes.position.count; index++) {
        vertex.fromBufferAttribute(geometry.attributes.position, index).applyMatrix4(matrix);
        bounds.expandByPoint(vertex); fixtureBounds[part.fixtureIndex].expandByPoint(vertex);
      }
    });
    mesh.computeBoundingBox(); mesh.computeBoundingSphere(); group.add(mesh);
    triangles += geometry.index.count / 3 * entries.length; instances += entries.length;
  }
  const describe = box => ({ min: box.min.toArray(), max: box.max.toArray() });
  group.userData.bounds = describe(bounds);
  group.userData.fixtureBounds = fixtureBounds.map(describe);
  group.userData.budgets = { drawObjects: group.children.length, triangles, instances, geometries: geometries.size, materials: materials.size };
  return group;
}
