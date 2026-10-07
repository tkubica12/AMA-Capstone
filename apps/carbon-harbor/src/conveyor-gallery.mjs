/**
 * Supported bulk belt galleries in the caller's coordinate frame (+Y is up).
 * Fixtures: { from: [x,y,z], to: [x,y,z], width }; width is the old HALF-width.
 * Endpoints are the center of the belt's upper surface, never shortened sockets.
 * The old handrail rose .1 in world Y, not in the belt's perpendicular direction;
 * the side frame deliberately retains that offset on inclined conveyors. Floor
 * and chord thicknesses use the perpendicular belt normal; raised belt edges
 * follow the frame's oblique end cuts. Folded shoulder covers bear continuously
 * on the upper chords, leaving the central belt and collector feeds open.
 * Supported domain: length .2..100, half-width .04.. .2, coordinates ±100,
 * horizontal/total length >= .3. Vertical runs had no side frame in the old helper.
 * Each call owns three material/geometry batches. dispose() is
 * idempotent; ordinary deduplicated scene-resource disposal is also supported.
 */
export function conveyorGalleries(THREE, fixtures, { detail = true } = {}) {
  if (!THREE || !['Group', 'Mesh', 'BufferGeometry', 'Float32BufferAttribute', 'MeshStandardMaterial',
    'Matrix4', 'Matrix3', 'Vector3', 'Box3']
    .every(name => typeof THREE[name] === 'function'))
    throw new TypeError('Conveyor galleries require THREE');
  if (typeof detail !== 'boolean' || !Array.isArray(fixtures) || fixtures.length === 0)
    throw new TypeError('Conveyor galleries need nonempty fixtures and boolean detail');
  const placements = [];
  for (const fixture of fixtures) {
    if (!fixture || !['from', 'to'].every(key => Array.isArray(fixture[key]) && fixture[key].length === 3 &&
      [0, 1, 2].every(axis => Number.isFinite(fixture[key][axis]) && Math.abs(fixture[key][axis]) <= 100)) ||
      !Number.isFinite(fixture.width) || fixture.width < .04 || fixture.width > .2)
      throw new TypeError('Invalid conveyor fixture coordinates or half-width');
    const delta = fixture.to.map((value, axis) => value - fixture.from[axis]);
    const length = Math.hypot(...delta), horizontal = Math.hypot(delta[0], delta[2]);
    if (length < .2 - 1e-12 || length > 100 + 1e-12 || horizontal / length < .3 - 1e-12)
      throw new RangeError('Conveyor length or inclination is outside the supported envelope');
    placements.push({ from: [...fixture.from], to: [...fixture.to], width: fixture.width });
  }

  const batches = new Map(), contacts = [], attachments = [], frames = [];
  for (const [fixtureIndex, fixture] of placements.entries()) {
    const start = new THREE.Vector3(...fixture.from), end = new THREE.Vector3(...fixture.to);
    const forward = end.clone().sub(start), length = forward.length(); forward.normalize();
    const side = new THREE.Vector3().crossVectors(forward, new THREE.Vector3(0, 1, 0)).normalize();
    const normal = new THREE.Vector3().crossVectors(side, forward).normalize();
    const rise = Math.hypot(forward.x, forward.z), width = fixture.width;
    const frame = new THREE.Matrix4().makeBasis(forward, normal, side).setPosition(start);
    frames.push(frame);
    const world = point => new THREE.Vector3(...point).applyMatrix4(frame).toArray();
    const id = name => `${fixtureIndex}:${name}`;
    const join = (a, b, kind, point) => contacts.push({
      fixtureIndex, a: id(a), b: id(b), kind, localPoint: [...point], point: world(point),
    });
    const add = (name, role, finish, center, size, slopeX = 0, slopeZ = 0, slopeY = 0, slopeXZ = 0) => {
      const local = new THREE.Matrix4().set(
        size[0], slopeY, slopeXZ, center[0],
        slopeX, size[1], slopeZ, center[1],
        0, 0, size[2], center[2],
        0, 0, 0, 1,
      );
      const matrix = new THREE.Matrix4().multiplyMatrices(frame, local);
      if (!batches.has(finish)) batches.set(finish, []);
      batches.get(finish).push({ matrix, fixtureIndex, id: id(name), role });
    };
    const floorHalf = width * .4, edge = width * .82, wingRise = .022;
    const wingShift = forward.y * wingRise / rise;
    // Three touching rubber panels on a continuous, equally troughed steel bed.
    // A flat middle is intentionally wide enough to read as a belt, not a tube.
    for (const [layer, finish, bottom, top] of [
      ['bed', 'steel', -.006, -.003],
      ['belt', 'rubber', -.003, 0],
    ]) {
      add(`${layer}-floor`, `${layer}-floor`, finish, [length / 2, (bottom + top) / 2, 0],
        [length, top - bottom, floorHalf * 2]);
      for (const sign of [-1, 1]) {
        const name = `${layer}-wing-${sign}`;
        // Raised edges follow the original global-up side-frame offset. Their
        // oblique end cuts stay inside its cap envelope; the middle socket stays put.
        add(name, `${layer}-wing`, finish,
          [length / 2 + wingShift / 2, (bottom + top + wingRise) / 2, sign * (floorHalf + edge) / 2],
          [length, top - bottom, edge - floorHalf], 0, sign * wingRise, 0, sign * wingShift);
        join(name, `${layer}-floor`, 'trough-fold', [length / 2, (bottom + top) / 2, sign * floorHalf]);
      }
    }
    join('belt-floor', 'bed-floor', 'belt-bearing', [length / 2, -.003, 0]);
    for (const sign of [-1, 1])
      join(`belt-wing-${sign}`, `bed-wing-${sign}`, 'belt-bearing',
        [length / 2, -.003 + wingRise / 2, sign * (floorHalf + edge) / 2]);

    const bays = detail ? Math.max(3, Math.min(10, Math.ceil(length / .24))) :
      Math.max(2, Math.ceil(Math.min(10, Math.ceil(length / .24)) / 2));
    const inset = .012, stations = Array.from({ length: bays + 1 }, (_, index) =>
      inset + (length - 2 * inset) * index / bays);
    const upperShift = .1 * forward.y, upperHeight = .1 * rise;
    for (const sign of [-1, 1]) {
      const s = sign * width * .9;
      add(`lower-${sign}`, 'lower-chord', 'steel', [length / 2, .002, s], [length, .012, .016]);
      add(`upper-${sign}`, 'upper-chord', 'paint', [length / 2 + upperShift, upperHeight, s],
        [length, .012, .01]);
      for (const [index, t] of stations.entries()) {
        const post = `post-${sign}-${index}`;
        add(post, 'frame-post', 'steel', [t + upperShift / 2, (upperHeight + .003) / 2, s],
          [.012, upperHeight - .003, .009], 0, 0, upperShift);
        join(post, `lower-${sign}`, 'post-seat', [t, .003, s]);
        join(post, `upper-${sign}`, 'post-head', [t + upperShift, upperHeight, s]);
        if (index === bays) continue;
        const next = stations[index + 1];
        const a = index % 2 ? [t + upperShift, upperHeight, s] : [t, .003, s];
        const b = index % 2 ? [next, .003, s] : [next + upperShift, upperHeight, s];
        const dx = b[0] - a[0], dy = b[1] - a[1], span = Math.hypot(dx, dy);
        const brace = `brace-${sign}-${index}`;
        add(brace, 'side-diagonal', 'steel', [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, s],
          [dx, dx / span * .008, .008], dy, 0, -dy / span * .008);
        join(brace, index % 2 ? `upper-${sign}` : `lower-${sign}`, 'brace-end', a);
        join(brace, index % 2 ? `lower-${sign}` : `upper-${sign}`, 'brace-end', b);
      }
      // Broad, shallow-folded shoulders replace no load path. Their full solid
      // stays inside the existing upper chords' convex envelope, even at .3 rise.
      // The open center clears the retained vertical collector drops in both LODs.
      const cover = `cover-${sign}`;
      add(cover, 'shoulder-cover', 'steel', [length / 2 + upperShift, upperHeight, sign * width * .66],
        [length - 2 * inset, .004, width * .48], 0, -sign * .004);
      for (const t of [stations[0], length / 2, stations.at(-1)])
        join(cover, `upper-${sign}`, 'cover-bearing', [t + upperShift, upperHeight - .002, s]);
    }
    for (const [index, t] of stations.entries()) {
      const member = `cross-member-${index}`;
      add(member, 'transverse-support', 'steel', [t, -.0055, 0], [.018, .005, width * 1.8]);
      join(member, 'bed-floor', 'bed-bearing', [t, -.0045, 0]);
      for (const sign of [-1, 1])
        join(member, `lower-${sign}`, 'cross-member-seat', [t, -.0035, sign * width * .9]);
    }
    attachments.push({
      fixtureIndex, from: [...fixture.from], to: [...fixture.to], halfWidth: width,
      beltStart: [...fixture.from], beltEnd: [...fixture.to],
      side: side.toArray(), forward: forward.toArray(), normal: normal.toArray(), horizontalRatio: rise,
      supportStations: stations.map(t => world([t, -.0045, 0])),
    });
  }

  // Planning/validation precede allocation; every resource below is attached.
  const group = new THREE.Group(); group.name = 'conveyor-galleries';
  const palette = {
    steel: { color: '#71838a', roughness: .67, metalness: .42 },
    rubber: { color: '#1b292d', roughness: .93, metalness: .02 },
    paint: { color: '#b18046', roughness: .58, metalness: .4 },
  };
  const materials = [], geometries = [], parts = [], bounds = new THREE.Box3();
  const fixtureBounds = placements.map(() => ({ world: new THREE.Box3(), local: new THREE.Box3() }));
  const inverses = frames.map(frame => frame.clone().invert());
  const point = new THREE.Vector3(), normal = new THREE.Vector3(), normalMatrix = new THREE.Matrix3();
  const faces = [
    [[1, 0, 0], [[.5, -.5, -.5], [.5, .5, -.5], [.5, .5, .5], [.5, -.5, .5]]],
    [[-1, 0, 0], [[-.5, -.5, .5], [-.5, .5, .5], [-.5, .5, -.5], [-.5, -.5, -.5]]],
    [[0, 1, 0], [[-.5, .5, -.5], [-.5, .5, .5], [.5, .5, .5], [.5, .5, -.5]]],
    [[0, -1, 0], [[-.5, -.5, .5], [-.5, -.5, -.5], [.5, -.5, -.5], [.5, -.5, .5]]],
    [[0, 0, 1], [[-.5, -.5, .5], [.5, -.5, .5], [.5, .5, .5], [-.5, .5, .5]]],
    [[0, 0, -1], [[.5, -.5, -.5], [-.5, -.5, -.5], [-.5, .5, -.5], [.5, .5, -.5]]],
  ];
  for (const [finish, entries] of batches) {
    // Bake the affine sections into three local batches. Three's stock instanced
    // normal transform explicitly does not support shear; baking preserves the
    // real inverse-transpose normals without custom shaders or extra draws.
    const positions = [], normals = [], indices = [];
    const records = entries.map(({ matrix, fixtureIndex, id, role }) => {
      const vertexStart = positions.length / 3, indexStart = indices.length;
      normalMatrix.getNormalMatrix(matrix);
      for (const [direction, corners] of faces) {
        const base = positions.length / 3;
        normal.fromArray(direction).applyNormalMatrix(normalMatrix);
        for (const corner of corners) {
          point.fromArray(corner).applyMatrix4(matrix);
          positions.push(...point.toArray()); normals.push(...normal.toArray());
        }
        indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
      }
      return { fixtureIndex, id, role, meshName: `conveyor-${finish}`,
        vertexStart, vertexCount: 24, indexStart, indexCount: 36, matrix: matrix.toArray() };
    });
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    geometry.setIndex(indices); geometry.computeBoundingBox(); geometry.computeBoundingSphere();
    geometries.push(geometry);
    const material = new THREE.MeshStandardMaterial(palette[finish]); material.name = `conveyor-${finish}`;
    materials.push(material);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = `conveyor-${finish}`; mesh.castShadow = true; mesh.receiveShadow = true;
    mesh.userData.parts = records; parts.push(...records);
    const vertices = geometry.attributes.position;
    records.forEach(({ fixtureIndex, vertexStart, vertexCount }) => {
      const target = fixtureBounds[fixtureIndex];
      for (let vertex = vertexStart; vertex < vertexStart + vertexCount; vertex++) {
        point.fromBufferAttribute(vertices, vertex);
        bounds.expandByPoint(point); target.world.expandByPoint(point);
        target.local.expandByPoint(point.applyMatrix4(inverses[fixtureIndex]));
      }
    });
    group.add(mesh);
  }
  const serialize = box => ({ min: box.min.toArray(), max: box.max.toArray() });
  group.userData = {
    assetFamily: 'conveyor-gallery-v1', detail, fixtures: placements, attachments, contacts, parts,
    bounds: serialize(bounds),
    fixtureBounds: fixtureBounds.map(({ world, local }, fixtureIndex) =>
      ({ fixtureIndex, world: serialize(world), local: serialize(local) })),
    limits: { drawObjects: 4, detailedTrianglesForThreeFixtures: 7000 }, disposed: false,
  };
  group.dispose = () => {
    if (group.userData.disposed) return;
    group.userData.disposed = true;
    geometries.forEach(geometry => geometry.dispose()); materials.forEach(material => material.dispose());
  };
  return group;
}
