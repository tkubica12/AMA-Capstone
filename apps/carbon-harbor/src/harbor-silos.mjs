const RADIUS = .205, HEIGHT = 1.085, SEGMENTS = 32;
const PALETTE = {
  concrete: { color: '#999b91', roughness: .94, metalness: 0 },
  shell: { color: '#bcc9c8', roughness: .48, metalness: .42 },
  steel: { color: '#71858a', roughness: .57, metalness: .58 },
};

/**
 * Bottom-centred, +Y-up illustrative silos; rotation is about +Y in radians.
 * Radius is the maximum envelope, height includes the cap and its closed hatch.
 * At radius .205 / height 1.085, the cap starts at .965 and occupies .12.
 * Dimensions must be in [.001, 1000], positions within +/-10000 scene units.
 * Every call owns its three geometry/material batches and InstancedMeshes.
 * Dispose unique geometries/materials and each InstancedMesh on removal.
 */
export function harborSilos(THREE, fixtures, options = {}) {
  const constructors = ['Group', 'Object3D', 'Vector3', 'Box3', 'BufferGeometry',
    'Float32BufferAttribute', 'MeshStandardMaterial', 'InstancedMesh'];
  if (!THREE || constructors.some(name => typeof THREE[name] !== 'function'))
    throw new TypeError('Harbor silos require THREE constructors');
  if (!options || typeof options !== 'object' || Array.isArray(options))
    throw new TypeError('Harbor silos options must be an object');
  const { detail = true } = options;
  if (typeof detail !== 'boolean') throw new TypeError('Harbor silos detail must be boolean');
  if (!Array.isArray(fixtures) || !fixtures.length)
    throw new TypeError('Harbor silos require nonempty fixtures');
  for (const fixture of fixtures) {
    if (!fixture || typeof fixture !== 'object' || Array.isArray(fixture) ||
        !['radius', 'height'].every(key => Number.isFinite(fixture[key]) && fixture[key] >= .001 && fixture[key] <= 1000) ||
        !Array.isArray(fixture.position) || fixture.position.length !== 3 ||
        !Array.from(fixture.position).every(value => Number.isFinite(value) && Math.abs(value) <= 10000) ||
        (fixture.rotation !== undefined && !Number.isFinite(fixture.rotation)))
      throw new TypeError('Invalid harbor silo fixture');
  }
  const clonedFixtures = structuredClone(fixtures);
  const batches = new Map(), contacts = [];
  const add = (id, role, material, build, detailOnly = false) => {
    if (!batches.has(material)) batches.set(material, { positions: [], normals: [], parts: [] });
    const batch = batches.get(material), start = batch.positions.length / 3;
    const triangle = (points, normals) => {
      batch.positions.push(...points.flat()); batch.normals.push(...normals.flat());
    };
    build(triangle);
    batch.parts.push({ id, role, start, count: batch.positions.length / 3 - start, detailOnly });
  };
  const contact = (a, b, point, detailOnly = false) => contacts.push({ a, b, point, detailOnly });

  // Separate profile edges keep hard seams; angular normals smooth the round shell.
  // A pole emits one fan triangle, never a collapsed quad.
  const revolve = (profile, segments = SEGMENTS, map = value => value, normalMap = value => value) => triangle => {
    for (let edge = 0; edge < profile.length; edge++) {
      const [r0, y0] = profile[edge], [r1, y1] = profile[(edge + 1) % profile.length];
      if (r0 === 0 && r1 === 0) continue;
      const dr = r1 - r0, dy = y1 - y0, length = Math.hypot(dr, dy);
      for (let i = 0; i < segments; i++) {
        const a = i * 2 * Math.PI / segments, b = ((i + 1) % segments) * 2 * Math.PI / segments;
        const point = (r, y, angle) => map([r * Math.sin(angle), y, r * Math.cos(angle)]);
        const normal = angle => normalMap([dy * Math.sin(angle) / length, -dr / length, dy * Math.cos(angle) / length]);
        const p = point(r0, y0, a), q = point(r0, y0, b), s = point(r1, y1, a), t = point(r1, y1, b);
        if (r0 !== 0) triangle([p, q, t], [normal(a), normal(b), normal(b)]);
        if (r1 !== 0) triangle([p, t, s], [normal(a), normal(b), normal(a)]);
      }
    }
  };
  const cylinder = (radius, bottom, top, segments, map, normalMap) =>
    revolve([[0, bottom], [radius, bottom], [radius, top], [0, top]], segments, map, normalMap);

  add('base', 'grounded-bevelled-plinth', 'concrete',
    revolve([[0, 0], [.197, 0], [.197, .042], [.19, .06], [0, .06]]));
  add('body', 'manufactured-cylinder', 'shell', cylinder(.19, .06, .915));
  contact('base', 'body', [.1, .06, 0]);
  add('top-collar', 'cap-support-collar', 'steel', cylinder(.205, .915, .965));
  contact('body', 'top-collar', [.1, .915, 0]);
  add('cap', 'closed-truncated-cap', 'shell', revolve([[0, .965], [.195, .965], [.025, 1.065], [0, 1.065]]));
  contact('top-collar', 'cap', [.1, .965, 0]);
  add('hatch', 'closed-apex-hatch', 'steel', cylinder(.03, 1.065, HEIGHT));
  contact('cap', 'hatch', [0, 1.065, 0]);
  for (const [i, y] of [.26, .54, .81].entries()) {
    const id = `seam-${i + 1}`;
    add(id, 'circumferential-seam', 'steel', revolve([
      [.19, y - .006], [.197, y - .006], [.2, y - .003],
      [.2, y + .003], [.197, y + .006], [.19, y + .006],
    ]));
    contact('body', id, [0, y, .19]);
  }

  // A closed curved saddle follows the same two shell facets, rather than
  // floating a flat fitting against a nominal cylindrical tangent.
  const serviceY = .18, step = 2 * Math.PI / SEGMENTS;
  add('service-fitting', 'curved-service-cover', 'steel', triangle => {
    const point = (radius, y, angle) => [radius * Math.sin(angle), y, radius * Math.cos(angle)];
    const face = (a, b, c, d) => {
      const ab = b.map((value, i) => value - a[i]), ac = c.map((value, i) => value - a[i]);
      const n = [ab[1] * ac[2] - ab[2] * ac[1], ab[2] * ac[0] - ab[0] * ac[2], ab[0] * ac[1] - ab[1] * ac[0]];
      const length = Math.hypot(...n), normal = n.map(value => value / length);
      triangle([a, b, c], [normal, normal, normal]); triangle([a, c, d], [normal, normal, normal]);
    };
    const low = serviceY - .019, high = serviceY + .019;
    for (let i = -1; i < 1; i++) {
      const a = i * step, b = (i + 1) * step;
      face(point(.202, low, a), point(.202, low, b), point(.202, high, b), point(.202, high, a));
      face(point(.19, low, b), point(.19, low, a), point(.19, high, a), point(.19, high, b));
      face(point(.19, high, a), point(.202, high, a), point(.202, high, b), point(.19, high, b));
      face(point(.19, low, b), point(.202, low, b), point(.202, low, a), point(.19, low, a));
    }
    face(point(.19, low, -step), point(.202, low, -step), point(.202, high, -step), point(.19, high, -step));
    face(point(.202, low, step), point(.19, low, step), point(.19, high, step), point(.202, high, step));
  });
  contact('body', 'service-fitting', [0, serviceY, .19]);

  if (detail) for (const side of [-1, 1]) for (const row of [-1, 1]) {
    const angle = side * step / 2, radial = .202 * Math.cos(step / 2);
    const center = [radial * Math.sin(angle), serviceY + row * .01, radial * Math.cos(angle)];
    const normalMap = ([x, y, z]) => [x * Math.cos(angle) + y * Math.sin(angle), -z, -x * Math.sin(angle) + y * Math.cos(angle)];
    const map = point => normalMap(point).map((value, i) => value + center[i]);
    const id = `service-fastener-${side}-${row}`;
    add(id, 'service-cover-fastener', 'steel', cylinder(.003, 0, .002, 8, map, normalMap), true);
    contact('service-fitting', id, center, true);
  }

  const group = new THREE.Group(); group.name = 'harbor-silos';
  const transform = new THREE.Object3D(), vector = new THREE.Vector3(), bounds = new THREE.Box3();
  const fixtureBounds = fixtures.map(() => new THREE.Box3()), localBounds = new THREE.Box3();
  const jsonBounds = box => ({ min: box.min.toArray(), max: box.max.toArray() });
  let trianglesPerFixture = 0;
  for (const [material, batch] of batches) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(batch.positions, 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(batch.normals, 3));
    geometry.computeBoundingBox(); geometry.computeBoundingSphere();
    localBounds.union(geometry.boundingBox);
    const finish = new THREE.MeshStandardMaterial(PALETTE[material]); finish.name = `silo-${material}`;
    const mesh = new THREE.InstancedMesh(geometry, finish, fixtures.length);
    const batchBounds = new THREE.Box3();
    mesh.name = `silo-${material}`; mesh.castShadow = true; mesh.receiveShadow = true;
    mesh.userData.parts = batch.parts;
    mesh.userData.fixtureIndices = fixtures.map((_, index) => index);
    fixtures.forEach((fixture, index) => {
      transform.position.fromArray(fixture.position); transform.rotation.set(0, fixture.rotation ?? 0, 0);
      transform.scale.set(fixture.radius / RADIUS, fixture.height / HEIGHT, fixture.radius / RADIUS);
      transform.updateMatrix(); mesh.setMatrixAt(index, transform.matrix);
      // Read back Float32 instance transforms so metadata measures rendered data,
      // not an idealised rotated AABB or a double-precision placement descriptor.
      mesh.getMatrixAt(index, transform.matrix);
      for (let vertex = 0; vertex < geometry.attributes.position.count; vertex++) {
        vector.fromBufferAttribute(geometry.attributes.position, vertex).applyMatrix4(transform.matrix);
        bounds.expandByPoint(vector); fixtureBounds[index].expandByPoint(vector); batchBounds.expandByPoint(vector);
      }
    });
    mesh.instanceMatrix.needsUpdate = true; mesh.boundingBox = batchBounds; mesh.computeBoundingSphere();
    trianglesPerFixture += geometry.attributes.position.count / 3; group.add(mesh);
  }
  const actualContacts = [], attachments = fixtures.map((fixture, fixtureIndex) => {
    group.children[0].getMatrixAt(fixtureIndex, transform.matrix);
    const point = values => vector.fromArray(values).applyMatrix4(transform.matrix).toArray();
    for (const joint of contacts) actualContacts.push({
      ...joint, fixtureIndex, point: point(joint.point),
    });
    return {
      fixtureIndex, ground: point([0, 0, 0]), capBase: point([0, .965, 0]),
      hatchTop: point([0, HEIGHT, 0]), service: point([0, serviceY, .19]),
      capHeight: .12 * fixture.height / HEIGHT, bounds: jsonBounds(fixtureBounds[fixtureIndex]),
    };
  });
  group.userData = {
    assetFamily: 'harbor-silos-v1', illustrative: true, detail, fixtures: clonedFixtures,
    axes: { up: '+Y', front: '+Z', origin: 'bottom-center' },
    templateBounds: jsonBounds(localBounds), bounds: jsonBounds(bounds), attachments, contacts: actualContacts,
    budget: { drawObjects: group.children.length, trianglesPerFixture, triangles: trianglesPerFixture * fixtures.length },
    ownership: 'independent-per-call',
  };
  return group;
}
