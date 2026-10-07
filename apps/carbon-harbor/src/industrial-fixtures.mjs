export const industrialLightingAsset = {
  id: 'industrial-light-family', version: 1, kind: 'asset', dependencies: [],
  bounds: { min: [-.23, 0, -.12], max: [.23, 1, .38] },
  attachments: [{ name: 'ground', position: [0, 0, 0] }, { name: 'pole-top', position: [0, .896, 0] }],
  lods: [
    { id: 'coarse', minPixels: 0, maxPixels: 32, caps: { triangles: 500, drawCalls: 8 } },
    { id: 'detailed', minPixels: 32, maxPixels: 8192, caps: { triangles: 1800, drawCalls: 8 } },
  ],
};

export function industrialLights(THREE, fixtures, { detail = true } = {}) {
  if (!Array.isArray(fixtures) || !fixtures.length) throw new Error('Lighting assembly needs fixture placements');
  for (const fixture of fixtures) {
    if (!['road', 'apron'].includes(fixture.kind) || !Number.isFinite(fixture.height) || fixture.height <= 0 ||
        !Array.isArray(fixture.position) || fixture.position.length !== 3 || !fixture.position.every(Number.isFinite) ||
        (fixture.rotation !== undefined && !Number.isFinite(fixture.rotation))) throw new Error('Invalid industrial lighting fixture');
  }
  const group = new THREE.Group(); group.name = 'industrial-lighting';
  const materials = {
    steel: new THREE.MeshStandardMaterial({ color: '#71858c', metalness: .65, roughness: .46 }),
    paint: new THREE.MeshStandardMaterial({ color: '#465d67', metalness: .3, roughness: .58 }),
    dark: new THREE.MeshStandardMaterial({ color: '#26383d', metalness: .15, roughness: .72 }),
    lens: new THREE.MeshStandardMaterial({ color: '#c9d7ce', metalness: .1, roughness: .26 }),
  };
  const outline = new THREE.Shape();
  outline.moveTo(-.42, -.8); outline.lineTo(.42, -.8); outline.lineTo(.5, -.63);
  outline.lineTo(.5, .56); outline.lineTo(.34, .8); outline.lineTo(-.34, .8);
  outline.lineTo(-.5, .56); outline.lineTo(-.5, -.63); outline.closePath();
  const housing = new THREE.ExtrudeGeometry(outline, { depth: .14, bevelEnabled: detail, bevelSize: .025, bevelThickness: .015, bevelSegments: 1, steps: 1 });
  housing.rotateX(-Math.PI / 2); housing.translate(0, -.07, 0);
  const geometries = {
    box: new THREE.BoxGeometry(1, 1, 1),
    pole: new THREE.CylinderGeometry(.58, 1, 1, detail ? 12 : 6),
    rod: new THREE.CylinderGeometry(1, 1, 1, detail ? 10 : 5),
    housing,
  };
  const batches = new Map(), transform = new THREE.Object3D(), root = new THREE.Object3D(), up = new THREE.Vector3(0, 1, 0);
  const add = (geometry, material, position, scale, rotation = [0, 0, 0]) => {
    transform.position.fromArray(position); transform.rotation.set(...rotation); transform.scale.fromArray(scale); transform.updateMatrix();
    const key = `${geometry}:${material}`;
    if (!batches.has(key)) batches.set(key, []);
    batches.get(key).push(new THREE.Matrix4().multiplyMatrices(root.matrix, transform.matrix));
  };
  const beam = (from, to, radius) => {
    const a = new THREE.Vector3(...from), b = new THREE.Vector3(...to), direction = b.clone().sub(a);
    transform.position.copy(a).add(b).multiplyScalar(.5); transform.scale.set(radius, direction.length(), radius);
    transform.quaternion.setFromUnitVectors(up, direction.normalize()); transform.updateMatrix();
    const key = 'rod:steel';
    if (!batches.has(key)) batches.set(key, []);
    batches.get(key).push(new THREE.Matrix4().multiplyMatrices(root.matrix, transform.matrix));
  };
  const head = (x, z, width) => {
    add('housing', 'paint', [x, .955, z], [width, width, width]);
    add('housing', 'dark', [x, .955 - .09 * width, z], [.94 * width, .05 * width, .94 * width]);
    add('housing', 'lens', [x, .955 - .096 * width, z], [.82 * width, .02 * width, .82 * width]);
    if (detail) {
      for (const offset of [-.22, 0, .22])
        add('box', 'steel', [x + offset * width, .955 + .0975 * width, z], [.028 * width, .025 * width, width]);
    }
  };
  for (const fixture of fixtures) {
    root.position.fromArray(fixture.position); root.rotation.set(0, fixture.rotation ?? 0, 0);
    root.scale.setScalar(fixture.height); root.updateMatrix();
    add('box', 'dark', [0, .011, 0], [.105, .022, .105]);
    add('box', 'steel', [0, .032, 0], [.094, .02, .094]);
    add('pole', 'steel', [0, .468, 0], [.017, .856, .017]);
    add('rod', 'paint', [0, .105, 0], [.023, .126, .023]);
    if (detail) {
      for (const x of [-.032, .032]) for (const z of [-.032, .032]) add('rod', 'steel', [x, .048, z], [.008, .012, .008]);
      add('box', 'dark', [0, .148, .021], [.018, .061, .004]);
      add('box', 'steel', [0, .145, .024], [.012, .05, .003]);
      for (const y of [.17, .82]) add('rod', 'paint', [0, y, 0], [.019, .016, .019]);
    }
    if (fixture.kind === 'road') {
      beam([0, .86, 0], [0, .924, .037], .012);
      beam([0, .924, .037], [0, .955, .105], .012);
      beam([0, .955, .105], [0, .955, .175], .012);
      head(0, .235, .12);
    } else {
      beam([0, .89, 0], [0, .917, 0], .014);
      beam([-.09, .917, 0], [.09, .917, 0], .011);
      for (const x of [-.085, .085]) {
        add('box', 'steel', [x, .932, 0], [.022, .03, .048]);
        head(x, .045, .10);
      }
    }
  }
  const used = new Set();
  for (const [key, matrices] of batches) {
    const [geometry, material] = key.split(':');
    const batch = new THREE.InstancedMesh(geometries[geometry], materials[material], matrices.length);
    batch.name = `lighting-${key.replace(':', '-')}`; batch.castShadow = true; batch.receiveShadow = true;
    matrices.forEach((matrix, index) => batch.setMatrixAt(index, matrix));
    batch.computeBoundingBox(); batch.computeBoundingSphere(); group.add(batch); used.add(geometry);
  }
  for (const [key, geometry] of Object.entries(geometries)) if (!used.has(key)) geometry.dispose();
  group.userData.assetFamily = 'industrial-lighting-v1';
  group.userData.fixtures = structuredClone(fixtures);
  group.userData.attachments = fixtures.map(fixture => ({ ground: [...fixture.position], height: fixture.height }));
  return group;
}
