const TOE = [0, -.186, .09];
const BEDDING = .23;
const names = { bedding: 'coastal-upper-bedding', armor: 'coastal-armor' };

/**
 * Explicit top edges, not a shoreline generator. Coarse is the original slope;
 * detail recesses armor joints/cell centers along -Z within its original AABB.
 * All strip boundaries remain start/end plus [0, -.186, .09], with no new coast.
 * Coordinates are group-local; each call owns two meshes and their resources.
 * Use group.dispose() on removal. Duplicate, degenerate and Float32-collapsed
 * edges fail before allocation; supplied endpoints are never welded by tolerance.
 * In coastalDistrict, collect { start: a, end: b } instead of triangle vertices
 * and add this group in place of the old geometry/rock mesh (and rock material).
 */
export function coastalRevetment(THREE, segments, { detail = true } = {}) {
  if (typeof detail !== 'boolean') throw new Error('Coastal revetment detail must be boolean');
  if (!Array.isArray(segments) || !segments.length) throw new Error('Coastal revetment needs segments');
  const sourceKeys = new Map(), encodedKeys = new Map(), edges = new Set();
  for (const [index, segment] of segments.entries()) {
    if (!segment || !['start', 'end'].every(edge => Array.isArray(segment[edge]) &&
        segment[edge].length === 3 && Array.from(segment[edge]).every(value =>
          Number.isFinite(value) && Number.isFinite(Math.fround(value)))))
      throw new Error('Invalid coastal revetment segment');
    const keys = ['start', 'end'].map(edge => {
      const point = segment[edge], key = JSON.stringify(point), encoded = JSON.stringify(point.map(Math.fround));
      if (encodedKeys.has(encoded) && encodedKeys.get(encoded) !== key)
        throw new Error('Coastal revetment endpoints collapse at Float32 precision');
      encodedKeys.set(encoded, key);
      if (!sourceKeys.has(key)) sourceKeys.set(key, []);
      sourceKeys.get(key).push({ segmentIndex: index, edge: `${edge}Edge` });
      return key;
    });
    const vector = segment.end.map((value, axis) => value - segment.start[axis]);
    const area = Math.hypot(vector[1] * TOE[2] - vector[2] * TOE[1],
      -vector[0] * TOE[2], vector[0] * TOE[1]);
    if (!Number.isFinite(area) || area <= 1e-10)
      throw new Error('Coastal revetment segment must span a nondegenerate strip');
    const key = keys.sort().join('|');
    if (edges.has(key)) throw new Error('Duplicate coastal revetment segment');
    edges.add(key);
  }
  const fixtures = structuredClone(segments);
  const buffers = Object.fromEntries(Object.keys(names).map(role => [role, { positions: [], colors: [] }]));
  const parts = [], attachments = [];
  // Integer hashing avoids random state and keeps neighboring cell facets reproducible.
  const variation = (segment, row, column, salt = 0) => {
    let value = Math.imul(segment + 1, 73856093) ^ Math.imul(row + 1, 19349663) ^
      Math.imul(column + 1, 83492791) ^ Math.imul(salt + 1, 2654435761);
    value = Math.imul(value ^ value >>> 16, 2246822507);
    return (value >>> 0) / 4294967296;
  };
  for (const [segmentIndex, segment] of fixtures.entries()) {
    const columns = detail ? 3 : 1;
    const levels = detail ? [0, BEDDING, .49, .76, 1] : [0, BEDDING, 1];
    // X/Y remain unchanged, so district patches are single-valued connected
    // surfaces with exactly the old X footprint. A zero-X-width patch cannot
    // have nonplanar relief inside its AABB and deliberately stays planar.
    const canRecess = segment.start[0] !== segment.end[0];
    const point = ([u, v, inset = 0]) => segment.start.map((start, axis) =>
      Math.fround(start * (1 - u) + segment.end[axis] * u + TOE[axis] * v -
        (axis === 2 && canRecess ? Math.min(inset, TOE[2] * v * .5) : 0)));
    const grid = levels.map((v, row) => Array.from({ length: columns + 1 }, (_, column) => {
      const interior = column > 0 && column < columns;
      const u = column / columns + (interior && row > 0 && row < levels.length - 1
        ? (variation(segmentIndex, row, column) - .5) * .06 : 0);
      const joint = interior && row > 1 && row < levels.length - 1;
      return [u, v + (joint ? (variation(segmentIndex, row, column, 1) - .5) * .04 : 0),
        joint ? .014 + variation(segmentIndex, row, column, 5) * .004 : 0];
    }));
    const add = (role, a, b, c, shade) => {
      const vertices = [point(a), point(b), point(c)];
      const ab = vertices[1].map((value, axis) => value - vertices[0][axis]);
      const ac = vertices[2].map((value, axis) => value - vertices[0][axis]);
      const area = Math.hypot(ab[1] * ac[2] - ab[2] * ac[1], ab[2] * ac[0] - ab[0] * ac[2],
        ab[0] * ac[1] - ab[1] * ac[0]);
      if (!vertices.flat().every(Number.isFinite) || !Number.isFinite(area) || area <= 1e-12)
        throw new Error('Coastal revetment geometry collapses at Float32 precision');
      buffers[role].positions.push(...vertices.flat());
      for (let vertex = 0; vertex < 3; vertex++) buffers[role].colors.push(shade, shade, shade);
    };
    for (const role of ['bedding', 'armor']) {
      const vertexStart = buffers[role].positions.length / 3;
      const firstRow = role === 'bedding' ? 0 : 1;
      const lastRow = role === 'bedding' ? 1 : levels.length - 1;
      for (let row = firstRow; row < lastRow; row++) for (let column = 0; column < columns; column++) {
        const a = grid[row][column], b = grid[row][column + 1];
        const c = grid[row + 1][column + 1], d = grid[row + 1][column];
        const shade = .92 + variation(segmentIndex, row, column, 2) * .12;
        if (detail && role === 'armor') {
          const u = .4 + variation(segmentIndex, row, column, 3) * .2;
          const v = .4 + variation(segmentIndex, row, column, 4) * .2;
          const center = [0, 1].map(axis => (a[axis] * (1 - u) + b[axis] * u) * (1 - v) +
            (d[axis] * (1 - u) + c[axis] * u) * v);
          // Shallower cell crowns meet recessed course joints through real
          // triangular faces; there are no overlapping shells or loose stones.
          center.push(.003 + variation(segmentIndex, row, column, 6) * .003);
          add(role, a, b, center, shade * 1.09);
          add(role, b, c, center, shade * .97);
          add(role, c, d, center, shade * .86);
          add(role, d, a, center, shade * 1.025);
        } else {
          add(role, a, b, c, shade);
          add(role, a, c, d, shade * .96);
        }
      }
      parts.push({ segmentIndex, role, meshName: names[role], vertexStart,
        vertexCount: buffers[role].positions.length / 3 - vertexStart });
    }
    const edge = (role, coordinates) => {
      const part = parts.findLast(entry => entry.segmentIndex === segmentIndex && entry.role === role);
      const positions = buffers[role].positions;
      const vertexIndices = coordinates.map(coordinate => {
        const target = point(coordinate);
        for (let index = part.vertexStart; index < part.vertexStart + part.vertexCount; index++)
          if (target.every((value, axis) => value === positions[index * 3 + axis])) return index;
        throw new Error('Missing coastal revetment edge vertex');
      });
      return { meshName: names[role], vertexIndices,
        points: vertexIndices.map(index => positions.slice(index * 3, index * 3 + 3)) };
    };
    const side = (name, u) => ({
      bedding: edge('bedding', [[u, 0], [u, BEDDING]]),
      armor: edge('armor', [[u, BEDDING], [u, 1]]),
      contacts: sourceKeys.get(JSON.stringify(segment[name])).filter(entry => entry.segmentIndex !== segmentIndex)
        .map(entry => ({ ...entry })),
    });
    attachments.push({
      segmentIndex,
      topEdge: edge('bedding', [[0, 0], [1, 0]]),
      toeEdge: edge('armor', [[0, 1], [1, 1]]),
      beddingArmorEdge: {
        bedding: edge('bedding', [[0, BEDDING], [1, BEDDING]]),
        armor: edge('armor', [[0, BEDDING], [1, BEDDING]]),
      },
      startEdge: side('start', 0), endEdge: side('end', 1),
    });
  }
  // Validate even late/precision-invalid descriptors before allocating Three resources.
  const group = new THREE.Group(); group.name = 'coastal-revetment';
  const resources = [];
  for (const role of ['bedding', 'armor']) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(buffers[role].positions, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(buffers[role].colors, 3));
    geometry.computeVertexNormals(); geometry.computeBoundingBox(); geometry.computeBoundingSphere();
    const material = new THREE.MeshStandardMaterial({
      color: role === 'bedding' ? '#8c897b' : '#787568',
      roughness: .95, vertexColors: true, side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(geometry, material); mesh.name = names[role];
    mesh.castShadow = true; mesh.receiveShadow = true;
    mesh.userData.parts = parts.filter(part => part.role === role);
    resources.push(geometry, material); group.add(mesh);
  }
  const bounds = new THREE.Box3().setFromObject(group);
  Object.assign(group.userData, {
    assetFamily: 'coastal-revetment-v1', illustrative: true, detail, fixtures, parts, attachments,
    toeOffset: [...TOE], bounds: { min: bounds.min.toArray(), max: bounds.max.toArray() },
  });
  let disposed = false;
  group.dispose = () => {
    if (disposed) return;
    disposed = true;
    resources.forEach(resource => resource.dispose());
  };
  return group;
}
