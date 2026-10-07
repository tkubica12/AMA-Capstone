const OVERHANG = .045;
const MATERIAL_OWNER = Symbol('landside-building-material-owner');
const PALETTE = {
  wall: { color: '#979b90', roughness: .86, metalness: 0 },
  roof: { color: '#586873', roughness: .69, metalness: .18 },
  trim: { color: '#536269', roughness: .77, metalness: .12 },
};

/**
 * Bottom-centred warehouses, +Y up / +Z loading facade / ridge parallel to Z.
 * Width/depth are the unchanged wall planes; roof overhang is .045 on every side.
 * Height is the original eave datum, not total height (height + roofRise).
 * No doors/windows are supplied: retain the consumer's external facadeFixtures.
 * Detail closes each gable above its existing headband with a roof-seated
 * spandrel; triangular outer eave brackets fund this at the original geometry cost.
 * Steep/narrow fixtures keep the original supports when the braces cannot fit.
 * Coarse geometry, roof surfaces, wall sockets and facade clearances stay unchanged.
 * Optional synchronous materialFactory({ color, roughness, metalness }) runs once
 * per palette entry (wall, roof, trim), returning a fresh, exclusively owned THREE.Material.
 * For existing weathering: ({ color, ...p }) => weatheredMaterial(color, { ...p, scale: 24, strength: .1 }).
 * Callback errors/invalid results dispose newly accepted materials, never another call's resources.
 * Each call owns its resources; dispose geometry/materials once via deduplicated traversal.
 */
export function landsideBuildings(THREE, fixtures, options = {}) {
  const constructors = ['Group', 'Mesh', 'BufferGeometry', 'Float32BufferAttribute', 'MeshStandardMaterial', 'Material', 'Box3'];
  if (!THREE || constructors.some(name => typeof THREE[name] !== 'function'))
    throw new TypeError('Landside buildings require THREE constructors');
  if (!options || typeof options !== 'object' || Array.isArray(options))
    throw new TypeError('Landside building options must be an object');
  const { detail = true, materialFactory } = options;
  if (typeof detail !== 'boolean') throw new TypeError('Landside building detail must be boolean');
  if (materialFactory !== undefined && typeof materialFactory !== 'function')
    throw new TypeError('Landside building materialFactory must be a function');
  if (!Array.isArray(fixtures) || fixtures.length === 0)
    throw new TypeError('Landside buildings require nonempty fixtures');
  const positive = value => Number.isFinite(value) && value > 0;
  for (let index = 0; index < fixtures.length; index++) {
    const fixture = fixtures[index];
    if (!fixture || typeof fixture !== 'object' || Array.isArray(fixture) ||
        !Array.isArray(fixture.position) || fixture.position.length !== 3 ||
        ![0, 1, 2].every(axis => Number.isFinite(fixture.position[axis])) ||
        !positive(fixture.width) || !positive(fixture.height) || !positive(fixture.depth) ||
        (fixture.roofRise !== undefined && !positive(fixture.roofRise)))
      throw new TypeError('Invalid landside fixture: finite position and positive width/height/depth/roofRise required');
    if (![...fixture.position, fixture.width, fixture.height, fixture.depth, fixture.roofRise ?? .2]
      .every(value => Number.isFinite(Math.fround(value))))
      throw new RangeError('Landside fixture exceeds renderable numeric range');
  }
  const cloned = fixtures.map(({ position, width, height, depth, roofRise = .2 }) =>
    ({ position: [...position], width, height, depth, roofRise }));
  const parts = [], contacts = [], attachments = [];

  // Compile and check all CPU geometry before allocating any Three resources.
  const buildings = cloned.map((fixture, fixtureIndex) => {
    const { width: w, height: h, depth: d, roofRise: rise, position } = fixture;
    const half = w / 2, roofHalf = half + OVERHANG, roofDepth = d / 2 + OVERHANG;
    const thickness = Math.min(.012, h * .04, rise * .08, w * .005);
    const roofTop = x => h + rise * (1 - Math.abs(x) / roofHalf);
    const underside = x => roofTop(x) - thickness;
    const batches = new Map(), prefix = `building-${fixtureIndex}`;
    const world = point => point.map((value, axis) => value + position[axis]);
    const contact = (a, b, kind, points) => contacts.push({ a, b, kind, points: points.map(world) });
    const prism = (suffix, role, material, profile, back, front) => {
      const id = `${prefix}-${suffix}`;
      if (!batches.has(material)) batches.set(material, { positions: [], parts: [] });
      const batch = batches.get(material), start = batch.positions.length / 3;
      const vertices = [back, front].flatMap(z => profile.map(([x, y]) => [x, y, z].map(Math.fround)));
      const center = vertices.reduce((sum, vertex) =>
        sum.map((value, axis) => value + vertex[axis] / vertices.length), [0, 0, 0]);
      const triangle = (a, b, c) => {
        const ab = b.map((value, axis) => value - a[axis]), ac = c.map((value, axis) => value - a[axis]);
        const normal = [ab[1] * ac[2] - ab[2] * ac[1], ab[2] * ac[0] - ab[0] * ac[2],
          ab[0] * ac[1] - ab[1] * ac[0]];
        const areaSquared = normal.reduce((sum, value) => sum + value * value, 0);
        const storedNormal = normal.map(Math.fround);
        if (!a.concat(b, c, storedNormal).every(Number.isFinite) || !Number.isFinite(areaSquared) || areaSquared <= 0 ||
            storedNormal.every(value => value === 0))
          throw new RangeError('Landside fixture produces non-renderable or degenerate faces');
        if (normal.reduce((sum, value, axis) => sum + value * (a[axis] - center[axis]), 0) < 0) [b, c] = [c, b];
        batch.positions.push(...a, ...b, ...c);
      };
      const n = profile.length;
      for (let i = 1; i < n - 1; i++) {
        triangle(vertices[0], vertices[i], vertices[i + 1]);
        triangle(vertices[n], vertices[n + i], vertices[n + i + 1]);
      }
      for (let i = 0; i < n; i++) {
        const next = (i + 1) % n;
        triangle(vertices[i], vertices[next], vertices[n + next]);
        triangle(vertices[i], vertices[n + next], vertices[n + i]);
      }
      const part = { id, fixtureIndex, role, material, vertexStart: start, vertexCount: batch.positions.length / 3 - start };
      parts.push(part); batch.parts.push(part);
      return id;
    };
    const box = (suffix, role, material, min, max) => prism(suffix, role, material,
      [[min[0], min[1]], [max[0], min[1]], [max[0], max[1]], [min[0], max[1]]], min[2], max[2]);

    // A closed structural shell includes both end gables and full eave-bearing side walls.
    // Hidden internal partitions add no silhouette or useful contact geometry.
    const shell = prism('shell', 'walls-and-gables', 'wall',
      [[-half, 0], [half, 0], [half, underside(half)], [0, underside(0)], [-half, underside(-half)]], -d / 2, d / 2);
    const roofs = [];
    for (const [side, a, b] of [['west', -roofHalf, 0], ['east', 0, roofHalf]]) {
      const roof = prism(`roof-${side}`, 'pitched-roof-slab', 'roof',
        [[a, underside(a)], [b, underside(b)], [b, roofTop(b)], [a, roofTop(a)]], -roofDepth, roofDepth);
      roofs.push(roof);
      const x = side === 'west' ? -half / 2 : half / 2;
      contact(shell, roof, 'gable-roof-bearing', [-d / 2, 0, d / 2].map(z => [x, underside(x), z]));
    }
    contact(roofs[0], roofs[1], 'closed-ridge-joint', [[0, h + rise - thickness / 2, 0]]);

    const bandHeight = Math.min(.024, h * .065), bandTop = h - Math.min(.025, h * .08);
    const bandBottom = bandTop - bandHeight, projection = Math.min(.012, w * .02, d * .02);
    const supportHeight = bandHeight * .65;
    const bracedEaves = detail && underside(half + projection) - underside(roofHalf - .006) < supportHeight * .8;
    for (const [side, sign] of [['front', 1], ['rear', -1]]) {
      const wallZ = sign * d / 2, outerZ = wallZ + sign * projection;
      const cornice = box(`cornice-${side}`, 'facade-headband', 'trim',
        [-half, bandBottom, Math.min(wallZ, outerZ)], [half, bandTop, Math.max(wallZ, outerZ)]);
      contact(shell, cornice, 'wall-cornice-bearing', [[0, (bandTop + bandBottom) / 2, wallZ]]);
      if (bracedEaves) {
        const spandrel = prism(`gable-spandrel-${side}`, 'roof-seated-gable-spandrel', 'trim',
          [[-half, bandTop], [half, bandTop], [half, underside(half)],
            [0, underside(0)], [-half, underside(-half)]], Math.min(wallZ, outerZ), Math.max(wallZ, outerZ));
        contact(shell, spandrel, 'wall-spandrel-bearing', [[0, (bandTop + underside(0)) / 2, wallZ]]);
        contact(cornice, spandrel, 'headband-spandrel-joint', [[0, bandTop, (wallZ + outerZ) / 2]]);
        for (const [index, x] of [-half / 2, half / 2].entries())
          contact(spandrel, roofs[index], 'spandrel-roof-bearing', [[x, underside(x), (wallZ + outerZ) / 2]]);
      }
      if (detail) for (let bay = 0; bay < 6; bay++) {
        const x = w * (-.4875 + bay * .195), pierWidth = Math.min(.026, w * .008);
        const pier = box(`bay-${side}-${bay}`, 'bay-pilaster', 'wall',
          [x - pierWidth / 2, 0, Math.min(wallZ, outerZ)], [x + pierWidth / 2, bandBottom, Math.max(wallZ, outerZ)]);
        contact(shell, pier, 'wall-pilaster-bearing', [[x, bandBottom / 2, wallZ]]);
        contact(pier, cornice, 'pilaster-headband-joint', [[x, bandBottom, (wallZ + outerZ) / 2]]);
      }
    }
    for (const [side, sign, roof] of [['west', -1, roofs[0]], ['east', 1, roofs[1]]]) {
      const innerX = sign * half, outerX = sign * (half + projection);
      const cornice = prism(`cornice-${side}`, 'eave-bearing-cornice', 'trim',
        [[innerX, underside(innerX) - bandHeight], [outerX, underside(outerX) - bandHeight],
          [outerX, underside(outerX)], [innerX, underside(innerX)]], -d / 2, d / 2);
      contact(shell, cornice, 'wall-eave-bearing', [[innerX, underside(innerX) - bandHeight / 2, 0]]);
      const middleX = (innerX + outerX) / 2;
      contact(cornice, roof, 'cornice-roof-bearing', [[middleX, underside(middleX), 0]]);
      if (detail) for (let panel = 1; panel < 8; panel++) {
        const z = d * (panel / 8 - .5), seamWidth = Math.min(.012, d * .012);
        const seamX = innerX + sign * Math.min(.005, projection / 2);
        const top = underside(innerX) - bandHeight;
        const seam = box(`panel-seam-${side}-${panel}`, 'side-cladding-seam', 'wall',
          [Math.min(innerX, seamX), 0, z - seamWidth / 2], [Math.max(innerX, seamX), top, z + seamWidth / 2]);
        contact(shell, seam, 'wall-cladding-bearing', [[innerX, top / 2, z]]);
        contact(seam, cornice, 'cladding-eave-joint', [[innerX, top, z]]);
      }
      if (detail) for (let bay = 0; bay < 5; bay++) {
        const z = d * (-.4 + bay * .2), depth = Math.min(.04, d * .075);
        const endX = sign * (roofHalf - .006);
        const profile = [[outerX, underside(outerX) - supportHeight],
          ...(!bracedEaves || bay === 2 ? [[endX, underside(endX) - supportHeight]] : []),
          [endX, underside(endX)], [outerX, underside(outerX)]];
        const support = prism(`eave-support-${side}-${bay}`, 'roof-edge-support', 'trim',
          profile, z - depth / 2, z + depth / 2);
        contact(cornice, support, 'cornice-rafter-joint', [[outerX, underside(outerX) - supportHeight / 2, z]]);
        const x = (outerX + endX) / 2;
        contact(support, roof, 'rafter-roof-bearing', [[x, underside(x), z]]);
      }
    }
    attachments.push({
      fixtureIndex, shell, ground: world([0, 0, 0]), ridge: world([0, h + rise, 0]),
      walls: [
        { name: 'front', point: world([0, 0, d / 2]), outward: [0, 0, 1] },
        { name: 'rear', point: world([0, 0, -d / 2]), outward: [0, 0, -1] },
        { name: 'west', point: world([-half, 0, 0]), outward: [-1, 0, 0] },
        { name: 'east', point: world([half, 0, 0]), outward: [1, 0, 0] },
      ],
      roofThickness: thickness, overhang: OVERHANG,
    });
    return { fixture, fixtureIndex, batches };
  });

  const materials = new Map(), fixtureBounds = [];
  const accepted = new Set();
  try {
    for (const [name, properties] of Object.entries(PALETTE)) {
      const material = materialFactory ? materialFactory({ ...properties }) : new THREE.MeshStandardMaterial({ ...properties });
      if (!(material instanceof THREE.Material) || material.isMaterial !== true || typeof material.dispose !== 'function')
        throw new TypeError('Landside materialFactory must return a fresh THREE.Material');
      if (material[MATERIAL_OWNER])
        throw new TypeError('Landside materialFactory must return distinct, independently owned materials');
      accepted.add(material);
      const validUnit = value => Number.isFinite(value) && value >= 0 && value <= 1;
      if (!validUnit(material.opacity) ||
          ['roughness', 'metalness'].some(key => material[key] !== undefined && !validUnit(material[key])) ||
          ['color', 'emissive'].some(key => material[key] !== undefined &&
            (!material[key].isColor || !['r', 'g', 'b'].every(axis => Number.isFinite(material[key][axis])))))
        throw new TypeError('Landside materialFactory returned invalid material properties');
      Object.defineProperty(material, MATERIAL_OWNER, { value: true });
      material.name = `landside-building-${name}`; materials.set(name, material);
    }
  } catch (error) {
    for (const material of accepted) material.dispose();
    throw error;
  }
  const group = new THREE.Group(); group.name = 'landside-buildings';
  let triangles = 0, drawObjects = 0;
  for (const { fixture, fixtureIndex, batches } of buildings) {
    const building = new THREE.Group(); building.name = `landside-building-${fixtureIndex}`;
    building.position.fromArray(fixture.position); building.userData.fixtureIndex = fixtureIndex;
    for (const [name, batch] of batches) {
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(batch.positions, 3));
      geometry.computeVertexNormals(); geometry.computeBoundingBox(); geometry.computeBoundingSphere();
      const mesh = new THREE.Mesh(geometry, materials.get(name));
      mesh.name = `landside-building-${fixtureIndex}-${name}`; mesh.userData.parts = batch.parts;
      mesh.castShadow = true; mesh.receiveShadow = true; building.add(mesh);
      triangles += batch.positions.length / 9; drawObjects++;
    }
    group.add(building);
  }
  group.updateMatrixWorld(true);
  const boundsOf = object => {
    const box = new THREE.Box3().setFromObject(object, true);
    return { min: box.min.toArray(), max: box.max.toArray() };
  };
  for (const building of group.children) fixtureBounds.push(boundsOf(building));
  group.userData = {
    assetFamily: 'landside-buildings-v1', detail, fixtures: cloned, parts, contacts, attachments,
    bounds: boundsOf(group), fixtureBounds, axes: { up: '+Y', front: '+Z', ridge: '+Z' },
    ownership: 'independent-per-call', budget: { drawObjectsPerFixture: 12, trianglesPerFixture: 5000 },
    materialPalette: structuredClone(PALETTE),
    actualBudget: { drawObjects, triangles, geometries: drawObjects, materials: materials.size },
  };
  return group;
}
