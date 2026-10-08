import { portSpatialProfile } from './port-profile-spatial.mjs';

const CLEARANCE = .2;
const CUT_PADDING = .00002;
const MAX_TRIANGLES = 12000;
const CONTACT_TOLERANCE = .00002;
const FACE_TOLERANCE = .004;
const MAX_RISE = .22;
const LIMITS = Object.freeze({ minX: -19, maxX: 19, minZ: -24, maxZ: -4.4 });

function designs(portId) {
  if (portId === 'port-ain-sokhna') return [];
  const bands = [
    { id: 'western-weathered-bench', patches: [
      { center: [-15.45, -18.35], radius: [2.35, 1.35], angle: .28, rise: .17 },
      { center: [-10.65, -18.75], radius: [1.55, 1.2], angle: -.38, rise: .19 },
      { center: [-6.35, -16.7], radius: [1.95, 1.3], angle: .54, rise: .15 },
    ] },
    { id: 'inland-mineral-seam', patches: [
      { center: [-.9, -22.1], radius: [1.5, 1.05], angle: .1, rise: .14 },
      { center: [4.9, -20.9], radius: [2.1, 1.3], angle: -.24, rise: .19 },
      { center: [11, -19.8], radius: [2.2, 1.4], angle: .62, rise: .17 },
      { center: [16.1, -18.2], radius: [1.5, 1.1], angle: -.4, rise: .16 },
    ] },
    { id: 'terminal-groundcover-shelf', patches: [
      { center: [-15, -11.4], radius: [1.7, 1.15], angle: -.35, rise: .145 },
      { center: [-8.6, -11.45], radius: [2.05, 1.2], angle: .21, rise: .185 },
      { center: [-2.1, -12.1], radius: [1.75, 1.1], angle: -.64, rise: .16 },
      { center: [4.1, -12.65], radius: [1.55, 1.2], angle: .38, rise: .14 },
      { center: [12.65, -12.9], radius: [2.25, 1.3], angle: -.22, rise: .18 },
    ] },
  ];
  if (!portId) return bands;
  if (portId === 'port-odesa') {
    bands[0].patches = [{ center: [-12, -8.8], radius: [3.4, .75], angle: -.08, rise: .05 }];
    bands[1].patches = [{ center: [10, -18], radius: [3.6, 1.05], angle: .12, rise: .045 }];
    bands[2].patches = [{ center: [-3, -12.5], radius: [3.6, 1.5], angle: -.05, rise: .035 }];
  } else if (portId === 'port-barcelona') {
    for (const band of bands) band.patches = band.patches.filter(patch => patch.center[0] < -4);
  } else if (portId === 'port-sines') {
    for (const band of bands) {
      band.patches = band.patches.filter(patch => patch.center[0] < 7);
      for (const patch of band.patches) patch.rise *= .65;
    }
  } else if (portId === 'port-tangier') {
    for (const band of bands) band.patches = band.patches.filter(patch => Math.abs(patch.center[0]) > 4);
  }
  return bands.filter(band => band.patches.length);
}

function optionsFor(THREE, options) {
  for (const name of ['Group', 'BufferGeometry', 'Float32BufferAttribute', 'MeshStandardMaterial', 'Mesh'])
    if (typeof THREE?.[name] !== 'function') throw new TypeError(`THREE.${name} is required`);
  if (!options || typeof options !== 'object' || Array.isArray(options) ||
      Reflect.ownKeys(options).some(key => !['detail', 'dry', 'heightAt', 'excludedRects', 'portId'].includes(key)))
    throw new TypeError('Invalid terminal landscape options');
  const { detail = true, dry = true, heightAt, excludedRects = [], portId } = options;
  if (portId !== undefined) portSpatialProfile(portId);
  if (typeof detail !== 'boolean' || typeof dry !== 'boolean' || typeof heightAt !== 'function' ||
      !Array.isArray(excludedRects))
    throw new TypeError('Landscape needs boolean detail/dry, heightAt and an excludedRects array');
  for (let index = 0; index < excludedRects.length; index++)
    if (!(index in excludedRects)) throw new TypeError('excludedRects cannot contain missing rectangles');
  const rects = excludedRects.map(rect => {
    if (!rect || typeof rect !== 'object' || Array.isArray(rect) ||
        Reflect.ownKeys(rect).some(key => !['min', 'max'].includes(key)) ||
        !['min', 'max'].every(key => Array.isArray(rect[key]) && rect[key].length === 2 &&
          [0, 1].every(index => Number.isFinite(rect[key][index]))) ||
        rect.min.some((value, index) => value >= rect.max[index]))
      throw new TypeError('excludedRects must contain finite, ordered {min:[x,z],max:[x,z]} rectangles');
    return { min: [...rect.min], max: [...rect.max] };
  });
  // Sorting makes overlapping input rectangles independent of caller array order.
  rects.sort((a, b) => a.min[0] - b.min[0] || a.min[1] - b.min[1] ||
    a.max[0] - b.max[0] || a.max[1] - b.max[1]);
  const cuts = rects.map(rect => ({
    min: rect.min.map((value, axis) => Math.fround(Math.max(axis ? LIMITS.minZ - 1 : LIMITS.minX - 1,
      value - CLEARANCE - CUT_PADDING))),
    max: rect.max.map((value, axis) => Math.fround(Math.min(axis ? LIMITS.maxZ + 1 : LIMITS.maxX + 1,
      value + CLEARANCE + CUT_PADDING))),
  })).filter(rect => rect.min[0] < LIMITS.maxX && rect.max[0] > LIMITS.minX &&
    rect.min[1] < LIMITS.maxZ && rect.max[1] > LIMITS.minZ);
  return { detail, dry, heightAt, rects, cuts, portId };
}

const interpolate = (a, b, fraction) => a.map((value, index) => value + (b[index] - value) * fraction);
const area = (a, b, c) => (b[1] - a[1]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[1] - a[1]);
const quantize = point => [Math.fround(point[0]), Math.fround(point[1]), point[2]];

function halfPlane(polygon, axis, bound, lower) {
  const result = [];
  for (let index = 0; index < polygon.length; index++) {
    const a = polygon[index], b = polygon[(index + 1) % polygon.length];
    const insideA = lower ? a[axis] <= bound : a[axis] >= bound;
    const insideB = lower ? b[axis] <= bound : b[axis] >= bound;
    if (insideA) result.push(a);
    if (insideA !== insideB) {
      const intersection = interpolate(a, b, (bound - a[axis]) / (b[axis] - a[axis]));
      intersection[axis] = bound;
      result.push(intersection);
    }
  }
  return result;
}

function subtractRectangle(polygon, rect) {
  // Continue each cut across the mesh so neighboring faces share every new edge
  // vertex. Merely subtracting the box leaves T-junctions on curved terrain.
  let pieces = [polygon];
  for (const [axis, bound] of [[0, rect.min[0]], [0, rect.max[0]], [1, rect.min[1]], [1, rect.max[1]]]) {
    pieces = pieces.flatMap(piece => {
      if (piece.every(point => point[axis] <= bound) || piece.every(point => point[axis] >= bound)) return [piece];
      return [halfPlane(piece, axis, bound, true), halfPlane(piece, axis, bound, false)]
        .filter(part => part.length >= 3);
    });
  }
  return pieces.filter(piece => {
    const x = piece.reduce((sum, point) => sum + point[0], 0) / piece.length;
    const z = piece.reduce((sum, point) => sum + point[1], 0) / piece.length;
    return x <= rect.min[0] || x >= rect.max[0] || z <= rect.min[1] || z >= rect.max[1];
  });
}

function makePlan(detail, cuts, portId) {
  const bands = designs(portId), triangles = [];
  const outline = [.94, .78, 1.02, .9, .61, .98, .84, 1, .72, .94, .68, 1.03];
  bands.forEach((band, bandIndex) => {
    band.nodes = band.patches.map(patch => [...patch.center, patch.radius[1]]);
    band.triangles = 0;
    band.patches.forEach((patch, patchIndex) => {
      const phase = patchIndex + bandIndex * 3;
      const [x, z] = patch.center, [rx, rz] = patch.radius;
      const cos = Math.cos(patch.angle), sin = Math.sin(patch.angle);
      const center = quantize([x + rx * .08 * Math.sin(phase + 1), z - rz * .07, patch.rise]);
      const perimeter = outline.map((_, index) => {
        const angle = index * Math.PI * 2 / outline.length;
        const radius = outline[(index + phase * 5) % outline.length];
        const u = Math.cos(angle) * rx * radius, v = Math.sin(angle) * rz * radius;
        return quantize([x + u * cos - v * sin, z + u * sin + v * cos, 0]);
      });
      patch.footprint = perimeter.map(point => point.slice(0, 2));
      // Unequal shoulders and recessed sectors break both the silhouette and the
      // material seams. Shared rings still form one watertight, tapered outcrop.
      const rings = [
        perimeter.map((point, index) => {
          const inner = interpolate(center, point, .4 + .08 * Math.sin(index * 1.7 + phase));
          inner[2] = patch.rise * (.72 + .13 * Math.cos(index * 1.3 + phase));
          return quantize(inner);
        }),
        perimeter.map((point, index) => {
          const shoulder = interpolate(center, point, .76 + .07 * Math.cos(index * 1.9 - phase));
          shoulder[2] = patch.rise * (.12 + .065 * Math.sin(index * 1.4 + phase));
          return quantize(shoulder);
        }),
        perimeter,
      ];
      let seeds = [];
      for (let sector = 0; sector < outline.length; sector++) {
        const next = (sector + 1) % outline.length;
        seeds.push({ points: [center, rings[0][next], rings[0][sector]], bandIndex, role: 'rock' });
        for (let ring = 0; ring < rings.length - 1; ring++) {
          const role = ring === 0 ? ((sector + phase) % 5 < 2 ? 'rock' : 'soil') :
            ((sector + phase) % 4 === 0 ? 'soil' : 'groundcover');
          const [a, b, c, d] = [rings[ring][sector], rings[ring][next],
            rings[ring + 1][sector], rings[ring + 1][next]];
          seeds.push({ points: [a, b, c], bandIndex, role }, { points: [b, d, c], bandIndex, role });
        }
      }
      if (detail) {
        const splitEdges = new Map();
        for (const { points } of seeds) points.forEach((a, index) => {
          const b = points[(index + 1) % 3];
          splitEdges.set(edgeKey(a, b), quantize(interpolate(a, b, .5)));
        });
        seeds = refine(seeds, splitEdges);
      }
      for (const triangle of seeds) {
        let pieces = [triangle.points];
        for (const rect of cuts) {
          pieces = pieces.flatMap(piece => subtractRectangle(piece, rect));
          if (pieces.length > MAX_TRIANGLES)
            throw new RangeError('Landscape exclusion complexity exceeds the triangle budget');
        }
        for (const piece of pieces) {
          for (let index = 1; index < piece.length - 1; index++) {
            const points = [piece[0], piece[index], piece[index + 1]].map(quantize);
            const projectedArea = area(...points);
            if (projectedArea === 0) continue;
            if (projectedArea < 0) [points[1], points[2]] = [points[2], points[1]];
            triangles.push({ ...triangle, points });
            band.triangles++;
            if (triangles.length > MAX_TRIANGLES)
              throw new RangeError('Landscape exclusions exceed the 12000 triangle budget');
          }
        }
      }
    });
    const footprints = band.patches.flatMap(patch => patch.footprint);
    const minX = Math.min(...footprints.map(point => point[0])), maxX = Math.max(...footprints.map(point => point[0]));
    const minZ = Math.min(...footprints.map(point => point[1])), maxZ = Math.max(...footprints.map(point => point[1]));
    band.footprint = [[minX, minZ], [minX, maxZ], [maxX, maxZ], [maxX, minZ]];
  });
  return { bands, triangles };
}

function riseAt(point, cuts) {
  let taper = 1;
  for (const rect of cuts) {
    const dx = Math.max(rect.min[0] - point[0], 0, point[0] - rect.max[0]);
    const dz = Math.max(rect.min[1] - point[1], 0, point[1] - rect.max[1]);
    taper = Math.min(taper, Math.hypot(dx, dz) / .32);
  }
  return Math.max(0, point[2] * taper);
}

const pointKey = point => `${point[0]},${point[1]}`;
const edgeKey = (a, b) => {
  const first = pointKey(a), second = pointKey(b);
  return first < second ? `${first}:${second}` : `${second}:${first}`;
};

function refine(triangles, splitEdges) {
  const result = [];
  for (const triangle of triangles) {
    const p = triangle.points;
    const mid = p.map((a, index) => splitEdges.get(edgeKey(a, p[(index + 1) % 3])));
    const count = mid.filter(Boolean).length;
    let pieces;
    if (!count) pieces = [p];
    else if (count === 1) {
      const index = mid.findIndex(Boolean);
      const [a, b, c] = [p[index], p[(index + 1) % 3], p[(index + 2) % 3]];
      pieces = [[a, mid[index], c], [mid[index], b, c]];
    } else if (count === 2) {
      const index = mid.findIndex(value => !value);
      const [a, b, c] = [p[index], p[(index + 1) % 3], p[(index + 2) % 3]];
      const [bc, ca] = [mid[(index + 1) % 3], mid[(index + 2) % 3]];
      pieces = [[c, ca, bc], [a, b, bc], [a, bc, ca]];
    } else pieces = [
      [p[0], mid[0], mid[2]], [mid[0], p[1], mid[1]],
      [mid[2], mid[1], p[2]], [mid[0], mid[1], mid[2]],
    ];
    for (const points of pieces) {
      if (area(...points) <= 0)
        throw new RangeError('heightAt refinement exceeds landscape coordinate precision');
      result.push({ ...triangle, points });
    }
    if (result.length > MAX_TRIANGLES)
      throw new RangeError('heightAt refinement exceeds the 12000 triangle budget');
  }
  return result;
}

function samplePlan(plan, heightAt, cuts) {
  const samples = new Map(), verticesByPoint = new Map(), batches = new Map();
  let originY, minHeight = Infinity, maxHeight = -Infinity, maxRise = 0;
  let maxFaceError = 0, contacts = 0, refinementPasses = 0;
  const terrainAt = (x, z) => {
    const key = `${x},${z}`;
    if (samples.has(key)) return samples.get(key);
    const height = heightAt(x, z);
    if (!Number.isFinite(height) ||
        Math.abs((height + .16) - height - .16) > CONTACT_TOLERANCE / 2)
      throw new RangeError('heightAt must return finite synchronous heights with sufficient local precision');
    samples.set(key, height);
    minHeight = Math.min(minHeight, height); maxHeight = Math.max(maxHeight, height);
    originY ??= height;
    return height;
  };
  const getVertex = point => {
    const key = pointKey(point);
    if (verticesByPoint.has(key)) return verticesByPoint.get(key);
    const [x, z] = point, terrain = terrainAt(x, z), rise = riseAt(point, cuts);
    const y = Math.fround(terrain - originY + rise), worldY = originY + y;
    if (!Number.isFinite(y) || Math.abs(worldY - terrain - rise) > CONTACT_TOLERANCE)
      throw new RangeError('heightAt range exceeds Float32 local geometry precision');
    const actualRise = worldY - terrain;
    if (actualRise < -CONTACT_TOLERANCE || actualRise > MAX_RISE)
      throw new RangeError('Landscape vertex exceeds the terrain relief envelope');
    const vertex = { position: [x, y, z], terrain, rise: actualRise, contact: rise < 1e-10 };
    verticesByPoint.set(key, vertex);
    return vertex;
  };
  // Shared-edge refinement avoids cracks and keeps LOD footprint/perimeter fixed.
  // It can certify these samples only, not arbitrary unsampled callback behavior.
  while (true) {
    const splitEdges = new Map();
    maxFaceError = 0;
    for (const triangle of plan.triangles) {
      const vertices = triangle.points.map(getVertex);
      let needsRefinement = false;
      for (const weights of [[.5, .5, 0], [0, .5, .5], [.5, 0, .5], [1 / 3, 1 / 3, 1 / 3]]) {
        const point = [0, 1, 2].map(axis =>
          vertices.reduce((sum, vertex, index) => sum + vertex.position[axis] * weights[index], 0));
        const terrain = terrainAt(point[0], point[2]), gap = originY + point[1] - terrain;
        const base = vertices.reduce((sum, vertex, index) => sum + vertex.terrain * weights[index], 0);
        const error = Math.abs(base - terrain);
        maxFaceError = Math.max(maxFaceError, error);
        needsRefinement ||= error > FACE_TOLERANCE || gap < -FACE_TOLERANCE || gap > MAX_RISE;
      }
      if (needsRefinement) for (let index = 0; index < 3; index++) {
        const a = triangle.points[index], b = triangle.points[(index + 1) % 3];
        const key = edgeKey(a, b);
        if (!splitEdges.has(key)) splitEdges.set(key, quantize(interpolate(a, b, .5)));
      }
    }
    if (!splitEdges.size) break;
    if (refinementPasses++ >= 8)
      throw new RangeError('heightAt curvature exceeds the bounded landscape refinement limit');
    plan.triangles = refine(plan.triangles, splitEdges);
  }
  plan.bands.forEach(band => { band.triangles = 0; });
  for (const triangle of plan.triangles) {
    plan.bands[triangle.bandIndex].triangles++;
    const vertices = triangle.points.map(getVertex);
    if (!batches.has(triangle.role)) batches.set(triangle.role, { positions: [], rises: [], colors: [], bands: [] });
    const batch = batches.get(triangle.role);
    for (const vertex of vertices) {
      maxRise = Math.max(maxRise, vertex.rise);
      if (vertex.contact) contacts++;
      batch.positions.push(...vertex.position); batch.rises.push(vertex.rise); batch.bands.push(triangle.bandIndex);
      const tone = .91 + .035 * Math.sin(vertex.position[0] * .7 + triangle.bandIndex * 1.3) +
        .018 * Math.sin(vertex.position[2] * 1.7 + vertex.position[0] * .49);
      batch.colors.push(tone, tone, tone);
    }
  }
  return {
    batches, originY: originY ?? 0, stats: {
      triangles: plan.triangles.length, vertices: plan.triangles.length * 3, drawObjects: batches.size,
      terrainSamples: samples.size, terrainHeightRange: samples.size ? [minHeight, maxHeight] : null,
      maximumVertexRise: maxRise, maximumSampledFaceError: maxFaceError, contactVertices: contacts,
      refinementPasses,
    },
  };
}

/**
 * Original ILLUSTRATIVE terminal context, not geographic terrain or a DEM.
 * terminalLandscapeBands(THREE, {detail=true, dry=true, heightAt, excludedRects=[]})
 * returns an independently owned Group in the caller's terminal coordinate frame.
 * heightAt(x,z) is a pure, synchronous, finite local-terrain sampler. Every emitted
 * X/Z vertex is sampled, including clipped contacts. No terrain is modified.
 * Rectangles are {min:[x,z],max:[x,z]}; an additional .2 clearance is always applied.
 *
 * Three mineral/soil/groundcover families contain twelve separate, irregular
 * outcrops with shared material boundaries and grounded tapered edges, with <=.19
 * nominal relief, X[-19,19], Z[-24,-4.4], <=3 draws and <=12000 triangles.
 * Compact, broken footprints leave exposed terrain between the relief patches.
 * detail subdivides the same authored facets; dry selects palette, not placement.
 * Adaptive fitting can consequently give coarse more triangles than detail.
 * Contact precision is .00002; midpoint/centroid terrain-fit tolerance is .004.
 * Bounded shared-edge refinement fits curved terrain without changing footprints.
 * Unsupported curvature/precision or a clipping-budget overflow fails BEFORE any
 * Three allocation. These sampled checks are not a bound on an arbitrary function.
 *
 * The Group may rebase Y for precision; retain its position when adding to a parent.
 * userData.bands retains ids, nodes, aggregate footprint envelopes and triangle
 * counts; bands[].patches[].footprint gives exact authored pre-exclusion outlines.
 * stats gives measured CPU counts;
 * geometry terrainRise/bandIndex attributes identify actual emitted vertices.
 * dispose() releases only this invocation's resources once, including detached meshes.
 * No GPU/native-resolution/temporal quality is established by this factory.
 */
export function terminalLandscapeBands(THREE, options = {}) {
  const { detail, dry, heightAt, rects, cuts, portId } = optionsFor(THREE, options);
  const plan = makePlan(detail, cuts, portId);
  const sampled = samplePlan(plan, heightAt, cuts);
  const resources = [], palette = dry ?
    { rock: '#918064', soil: '#8c795e', groundcover: '#88775c' } :
    { rock: '#787b6b', soil: '#777564', groundcover: '#717561' };
  let group, disposed = false;
  const dispose = () => {
    if (disposed) return;
    disposed = true;
    if (group) group.userData.disposed = true;
    const failures = [];
    for (const resource of resources) {
      try { resource.dispose(); } catch (error) { failures.push(error); }
    }
    if (failures.length) throw new AggregateError(failures, 'Landscape resource disposal failed');
  };
  try {
    group = new THREE.Group(); group.name = 'terminal-landscape-bands';
    group.position.y = sampled.originY;
    for (const [role, batch] of sampled.batches) {
      const geometry = new THREE.BufferGeometry(); resources.push(geometry);
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(batch.positions, 3));
      geometry.setAttribute('color', new THREE.Float32BufferAttribute(batch.colors, 3));
      geometry.setAttribute('terrainRise', new THREE.Float32BufferAttribute(batch.rises, 1));
      geometry.setAttribute('bandIndex', new THREE.Float32BufferAttribute(batch.bands, 1));
      geometry.computeVertexNormals(); geometry.computeBoundingBox(); geometry.computeBoundingSphere();
      const material = new THREE.MeshStandardMaterial({
        color: palette[role], vertexColors: true, roughness: role === 'rock' ? .9 : .98,
        metalness: 0, flatShading: true, polygonOffset: true, polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      });
      resources.push(material);
      const mesh = new THREE.Mesh(geometry, material); mesh.name = `terminal-landscape-${role}`;
      mesh.receiveShadow = true; mesh.castShadow = false;
      mesh.userData.role = role; group.add(mesh);
    }
    group.userData = {
      assetFamily: 'terminal-landscape-bands-v1', illustrative: true, detail, dry,
      bands: plan.bands, excludedRects: rects, clearance: CLEARANCE, stats: sampled.stats,
      bounds: { ...LIMITS }, limits: {
        drawObjects: 8, triangles: MAX_TRIANGLES, heightAboveTerrain: MAX_RISE,
        contactTolerance: CONTACT_TOLERANCE, sampledFaceTolerance: FACE_TOLERANCE,
      },
      disposed: false,
    };
    group.dispose = dispose;
    return group;
  } catch (error) {
    try { dispose(); } catch {
      // Cleanup attempts every resource; the original construction error remains primary.
    }
    throw error;
  }
}
