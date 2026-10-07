function validate(THREE, options) {
  if (!options || typeof options !== 'object' || Array.isArray(options) ||
      ![Object.prototype, null].includes(Object.getPrototypeOf(options)))
    throw new TypeError('terminalServiceNetwork options must be a plain object');
  for (const key of Reflect.ownKeys(options)) {
    if (!['detail', 'dry'].includes(key)) throw new TypeError('Unknown terminalServiceNetwork option');
    const descriptor = Object.getOwnPropertyDescriptor(options, key);
    if (!('value' in descriptor) || (descriptor.value !== undefined && typeof descriptor.value !== 'boolean'))
      throw new TypeError(`terminalServiceNetwork ${key} must be boolean`);
  }
  for (const name of ['Group', 'BufferGeometry', 'Float32BufferAttribute', 'MeshStandardMaterial', 'Mesh'])
    if (typeof THREE?.[name] !== 'function') throw new TypeError(`terminalServiceNetwork requires THREE.${name}`);
}

function apronRows() {
  return Array.from({ length: 13 }, (_, index) => {
    // Match terminalGround's rotated Float32 PlaneGeometry BEFORE its final
    // world-Z write. Interpolate these facets, not the continuous smoothstep:
    // otherwise a finely sampled overlay can cut through the retained apron.
    const z = Math.fround(-1.35 + index * 2.7 / 12) - 2.02;
    const t = Math.min(1, Math.max(0, (-z - 3) / .37));
    return [Math.fround(z), Math.fround(.195 * (1 - t * t * (3 - 2 * t)) + .12 * t * t * (3 - 2 * t))];
  });
}

const cross2 = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);

function clip(polygon, triangle) {
  let result = polygon;
  for (let edge = 0; edge < 3 && result.length; edge++) {
    const a = triangle[edge], b = triangle[(edge + 1) % 3], output = [];
    for (let index = 0; index < result.length; index++) {
      const p = result[index], q = result[(index + 1) % result.length];
      const dp = cross2(a, b, p), dq = cross2(a, b, q);
      const insideP = dp <= 0, insideQ = dq <= 0;
      if (insideP) output.push(p);
      if (insideP !== insideQ) {
        const t = dp / (dp - dq);
        output.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]);
      }
    }
    result = output;
  }
  return result;
}

function subtract(start, end, gaps) {
  let intervals = [[start, end]];
  for (const [low, high] of gaps)
    intervals = intervals.flatMap(([a, b]) => high <= a || low >= b ? [[a, b]] :
      [[a, Math.min(b, low)], [Math.max(a, high), b]].filter(([x, y]) => y > x));
  return intervals;
}

/**
 * Group-local replacement for ONLY terminalGround's long service road,
 * apron-cloned central access and their paint. Keep the graded concrete apron,
 * all apron joints, warehouse parking and coastal district access roads.
 *
 * The access retains the old 12-facet apron + .003 surface lift. A shallow
 * stitch inside the existing service-road footprint removes its old .003
 * junction lip and follows the grade through the existing .005 overlap;
 * all road endpoints and the rest of its .12 datum stay fixed.
 * Aggregate edges are flush overlays, not curbs. Dashes are illustrative,
 * without stop/yield/priority, customs, safety or lane-direction claims.
 * Call group.dispose() once removed; it is idempotent and owns no shared assets.
 *
 * Consumer recipe (terminal-ground.mjs, owned separately):
 * - Import this factory and add terminalServiceNetwork(THREE, { dry }).
 * - Remove plane(40, .55, ...) and its 55 service-road dashes.
 * - Remove accessGeometry/apron.clone(), its access mesh and eight center dashes.
 * - In the following side loop remove ONLY plane(.02, 2.65, ...).
 *   Keep every joints plane, warehouse apron/parking mark and coastal lot road.
 * - Keep the concrete apron and shared pavement/paint materials: other retained
 *   consumers still use them. This group is already batched; do not batch again.
 * Dry branch gaps respect the existing district roads; their pre-existing .01
 * lot-road and .005 quay-access level differences remain outside this replacement.
 */
export function terminalServiceNetwork(THREE, options = {}) {
  validate(THREE, options);
  const { detail = true, dry = true } = options;
  const rows = apronRows(), roadRear = Math.fround(-3.915), roadFront = Math.fround(-3.365);
  const halfAccess = Math.fround(.6), roadY = Math.fround(.12);
  const apronAt = z => {
    const index = Math.max(0, Math.min(rows.length - 2, rows.findIndex(row => row[0] >= z) - 1));
    const a = rows[index], b = rows[index + 1], t = (z - a[0]) / (b[0] - a[0]);
    return a[1] * (1 - t) + b[1] * t;
  };
  const accessRows = [rows[0], [roadFront, apronAt(roadFront)], ...rows.slice(1)];
  const service = [], access = [], edges = [], paint = [], surfaces = [], parts = [];
  const names = {
    service: 'terminal-service-road', access: 'terminal-access-road',
    edges: 'terminal-road-aggregate-edges', paint: 'terminal-road-guidance',
  };
  const buffers = { service, access, edges, paint };
  function triangle(buffer, a, b, c) {
    const vertices = [a, b, c].map(point => point.map(Math.fround));
    const flat = vertices.flat();
    if (!flat.every(Number.isFinite)) throw new Error('Nonfinite terminal road geometry');
    const area = cross2(...vertices.map(point => [point[0], point[2]]));
    if (Math.abs(area) < 1e-12) return;
    if (area > 0) throw new Error('Inverted terminal road geometry');
    buffer.push(...flat);
    if (buffer === service || buffer === access) surfaces.push(vertices);
  }
  function quad(buffer, a, b, c, d) {
    triangle(buffer, a, b, c); triangle(buffer, a, c, d);
  }
  function part(role, kind, build) {
    const vertexStart = buffers[role].length / 3;
    build();
    const vertexCount = buffers[role].length / 3 - vertexStart;
    if (vertexCount) parts.push({ meshName: names[role], role: kind, vertexStart, vertexCount });
  }
  const xs = [-20, -.82, -halfAccess, halfAccess, .82, 20].map(Math.fround);
  const zs = [roadRear, Math.fround(-3.64), rows[0][0], roadFront];
  const roadPoint = (column, row) => [
    xs[column], row >= 2 && (column === 2 || column === 3) ? apronAt(zs[row]) + .003 : roadY, zs[row],
  ];
  part('service', 'service-surface', () => {
    for (let column = 0; column < xs.length - 1; column++) for (let row = 0; row < zs.length - 1; row++) {
      // The old .005 road/apron overlap belongs to the access, not two skins.
      if (column === 2 && row === 2) continue;
      quad(service, roadPoint(column, row), roadPoint(column, row + 1),
        roadPoint(column + 1, row + 1), roadPoint(column + 1, row));
    }
  });
  const accessPoint = (x, index) => [x, accessRows[index][1] + .003, accessRows[index][0]];
  part('access', 'access-surface', () => {
    for (let row = 0; row < accessRows.length - 1; row++)
      quad(access, accessPoint(-halfAccess, row), accessPoint(-halfAccess, row + 1),
        accessPoint(halfAccess, row + 1), accessPoint(halfAccess, row));
  });

  function overlay(role, polygon, offset) {
    const minX = Math.min(...polygon.map(p => p[0])), maxX = Math.max(...polygon.map(p => p[0]));
    const minZ = Math.min(...polygon.map(p => p[1])), maxZ = Math.max(...polygon.map(p => p[1]));
    for (const surface of surfaces) {
      const projected = surface.map(point => [point[0], point[2]]);
      if (Math.max(...projected.map(p => p[0])) < minX || Math.min(...projected.map(p => p[0])) > maxX ||
          Math.max(...projected.map(p => p[1])) < minZ || Math.min(...projected.map(p => p[1])) > maxZ) continue;
      const clipped = clip(polygon, projected);
      const area = cross2(...projected);
      const lift = p => {
        const a = cross2(projected[1], projected[2], p) / area;
        const b = cross2(projected[2], projected[0], p) / area;
        return [p[0], a * surface[0][1] + b * surface[1][1] + (1 - a - b) * surface[2][1] + offset, p[1]];
      };
      for (let index = 1; index < clipped.length - 1; index++)
        triangle(buffers[role], lift(clipped[0]), lift(clipped[index]), lift(clipped[index + 1]));
    }
  }
  const rectangle = (role, x0, x1, z0, z1, offset) =>
    overlay(role, [[x0, z0], [x0, z1], [x1, z1], [x1, z0]], offset);
  const lotGaps = dry ? [-7.1, 6.7, 12.3].map(x => [x - .29, x + .29]) : [];
  const quayGaps = dry ? [[-11.195, -10.005]] : [];
  part('edges', 'inland-edge', () => {
    for (const [a, b] of subtract(-19.92, 19.92, lotGaps))
      rectangle('edges', a, b, -3.895, -3.835, .001);
  });
  part('edges', 'apron-edge', () => {
    for (const [a, b] of subtract(-19.92, 19.92, [[-.69, .69], ...quayGaps]))
      rectangle('edges', a, b, -3.4625, -3.4075, .001);
  });
  for (const side of [-1, 1]) {
    part('edges', side < 0 ? 'west-junction-return' : 'east-junction-return', () => {
      const point = (radius, angle) => [
        side * (.69 - radius * Math.cos(angle)), -3.275 - radius * Math.sin(angle),
      ];
      const segments = detail ? 8 : 4;
      for (let index = 0; index < segments; index++) {
        const a = index / segments * Math.PI / 2, b = (index + 1) / segments * Math.PI / 2;
        const polygon = [point(.1325, a), point(.1875, a), point(.1875, b), point(.1325, b)];
        if (side > 0) polygon.reverse();
        overlay('edges', polygon, .001);
      }
    });
    part('edges', side < 0 ? 'west-access-edge' : 'east-access-edge', () =>
      rectangle('edges', side * .53 - .0275, side * .53 + .0275, -3.275, -.715, .001));
  }
  if (detail) {
    const dashGaps = [[-.95, .95], ...lotGaps, ...quayGaps];
    for (let index = 0; index < 40; index++) {
      const center = (index - 19.5) * .99;
      if (dashGaps.some(([a, b]) => center + .18 > a && center - .18 < b)) continue;
      part('paint', 'service-guidance', () =>
        rectangle('paint', center - .18, center + .18, -3.652, -3.628, .002));
    }
    for (let index = 0; index < 5; index++) {
      const z = -3.045 + index * .46;
      part('paint', 'access-guidance', () => rectangle('paint', -.012, .012, z, z + .22, .002));
    }
  }

  const resources = [];
  try {
    const group = new THREE.Group(); group.name = 'terminal-service-network';
    const asphalt = new THREE.MeshStandardMaterial({
      color: dry ? '#4c514d' : '#444f51', roughness: .94, metalness: 0,
    });
    resources.push(asphalt);
    const aggregate = new THREE.MeshStandardMaterial({
      color: dry ? '#817d6e' : '#777e77', roughness: .98, metalness: 0,
    });
    resources.push(aggregate);
    let guidance;
    if (paint.length) {
      guidance = new THREE.MeshStandardMaterial({ color: '#b5b5a4', roughness: .95, metalness: 0 });
      resources.push(guidance);
    }
    const bounds = { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] };
    for (const [role, positions] of Object.entries(buffers)) {
      if (!positions.length) continue;
      const geometry = new THREE.BufferGeometry(); resources.push(geometry);
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      geometry.computeVertexNormals(); geometry.computeBoundingBox(); geometry.computeBoundingSphere();
      const mesh = new THREE.Mesh(geometry, role === 'edges' ? aggregate : role === 'paint' ? guidance : asphalt);
      mesh.name = names[role]; mesh.receiveShadow = true;
      mesh.userData.parts = parts.filter(part => part.meshName === mesh.name);
      group.add(mesh);
      for (let index = 0; index < positions.length; index++)
        [bounds.min[index % 3], bounds.max[index % 3]] = [
          Math.min(bounds.min[index % 3], positions[index]), Math.max(bounds.max[index % 3], positions[index]),
        ];
    }
    Object.assign(group.userData, {
      assetFamily: 'terminal-service-network-v1', illustrative: true, detail, dry, parts, bounds,
      apronRows: rows.map(([z, y]) => ({ z, y })),
      offsets: { access: .003, aggregate: .001, guidance: .002 },
      junction: {
        min: [-.82, roadY, -3.64], max: [.82, apronAt(roadFront) + .003, roadFront],
        accessContact: [[-halfAccess, Math.fround(rows[0][1] + .003), rows[0][0]],
          [halfAccess, Math.fround(rows[0][1] + .003), rows[0][0]]],
      },
      openings: { inland: lotGaps.map(gap => [...gap]), quay: quayGaps.map(gap => [...gap]) },
      budget: {
        drawCalls: group.children.length,
        triangles: Object.values(buffers).reduce((sum, positions) => sum + positions.length / 9, 0),
        geometries: group.children.length, materials: paint.length ? 3 : 2, textures: 0,
      },
    });
    let disposed = false;
    group.dispose = () => {
      if (disposed) return;
      disposed = true;
      for (const resource of resources) resource.dispose();
    };
    return group;
  } catch (error) {
    for (const resource of resources) resource.dispose();
    throw error;
  }
}
