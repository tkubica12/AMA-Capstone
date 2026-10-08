import { facadeFixtures } from './facade-fixtures.mjs';

const PORTS = ['port-sines', 'port-barcelona', 'port-tangier', 'port-odesa'];

/**
 * Port-local illustrative heritage context; +Y up, coordinates already include
 * the old landmark placement. Add directly to the port group, without an offset.
 * Calls own all resources. Dispose with a deduplicated scene traversal, including
 * InstancedMesh.dispose() for facade fittings. No surveyed-site accuracy is implied.
 */
export function portLandmarks(THREE, portId, options = {}) {
  const constructors = ['Group', 'Object3D', 'Matrix4', 'Mesh', 'BufferGeometry',
    'Float32BufferAttribute', 'MeshStandardMaterial', 'InstancedMesh', 'BoxGeometry', 'Box3', 'Vector3'];
  if (!THREE || constructors.some(key => typeof THREE[key] !== 'function'))
    throw new TypeError('Port landmarks require THREE constructors');
  if (!PORTS.includes(portId)) throw new TypeError('Unsupported port landmark');
  if (!options || typeof options !== 'object' || Array.isArray(options))
    throw new TypeError('Port landmark options must be an object');
  const { detail = true } = options;
  if (typeof detail !== 'boolean') throw new TypeError('Port landmark detail must be boolean');

  const group = new THREE.Group(); group.name = `port-landmarks-${portId}`;
  const parts = [], contacts = [], fixtures = [], fixtureContacts = [], batches = new Map();
  const palette = {
    rock: { color: '#858371', roughness: .97 },
    stone: { color: portId === 'port-barcelona' ? '#998d73' : '#a7a395', roughness: .94 },
    wall: { color: portId === 'port-tangier' ? '#e4e4d8' : '#d0cfc1', roughness: .88 },
    metal: { color: '#45585d', roughness: .68, metalness: .25 },
    glass: { color: '#9bb9be', roughness: .34, metalness: .12 },
  };
  const add = (id, role, material, bottom, top, lower, upper = lower, tier = 'major') => {
    // Convex footprint rings form closed, outward-facing solids. CPU-only part
    // arrays are batched by material; no throwaway THREE geometries are allocated.
    const vertices = [...lower.map(([x, z]) => [x, bottom, z]), ...upper.map(([x, z]) => [x, top, z])];
    const center = vertices.reduce((sum, point) => sum.map((value, i) => value + point[i] / vertices.length), [0, 0, 0]);
    const positions = [], n = lower.length;
    const triangle = (a, b, c) => {
      const ab = b.map((v, i) => v - a[i]), ac = c.map((v, i) => v - a[i]);
      const normal = [ab[1] * ac[2] - ab[2] * ac[1], ab[2] * ac[0] - ab[0] * ac[2], ab[0] * ac[1] - ab[1] * ac[0]];
      if (normal.reduce((sum, v, i) => sum + v * (a[i] - center[i]), 0) < 0) [b, c] = [c, b];
      positions.push(...a, ...b, ...c);
    };
    for (let i = 1; i < n - 1; i++) {
      triangle(vertices[0], vertices[i], vertices[i + 1]);
      triangle(vertices[n], vertices[n + i], vertices[n + i + 1]);
    }
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      triangle(vertices[i], vertices[j], vertices[n + j]);
      triangle(vertices[i], vertices[n + j], vertices[n + i]);
    }
    if (!batches.has(material)) batches.set(material, { positions: [], parts: [] });
    const batch = batches.get(material);
    batch.parts.push({ id, role, tier, vertexStart: batch.positions.length / 3, vertexCount: positions.length / 3 });
    batch.positions.push(...positions);
    parts.push({ id, role, tier, material, bottom, top, lower: structuredClone(lower), upper: structuredClone(upper) });
    return id;
  };
  const rectangle = (x, z, width, depth) => [
    [x - width / 2, z - depth / 2], [x + width / 2, z - depth / 2],
    [x + width / 2, z + depth / 2], [x - width / 2, z + depth / 2],
  ];
  const box = (id, role, material, x, z, width, depth, bottom, top, tier) =>
    add(id, role, material, bottom, top, rectangle(x, z, width, depth), undefined, tier);
  const ring = (x, z, radius, count) => Array.from({ length: count }, (_, i) =>
    [x + radius * Math.cos(i * 2 * Math.PI / count), z + radius * Math.sin(i * 2 * Math.PI / count)]);
  const drum = (id, role, material, x, z, radius, bottom, top, count = 16, topRadius = radius) =>
    add(id, role, material, bottom, top, ring(x, z, radius, count), ring(x, z, topRadius, count));
  const contact = (a, b, point, kind = 'bearing') => contacts.push({ a, b, kind, point: [...point] });
  const edge = (id, role, material, a, b, width, bottom, top, tier) => {
    const dx = b[0] - a[0], dz = b[1] - a[1], length = Math.hypot(dx, dz);
    const nx = -dz / length * width / 2, nz = dx / length * width / 2;
    return add(id, role, material, bottom, top,
      [[a[0] - nx, a[1] - nz], [b[0] - nx, b[1] - nz], [b[0] + nx, b[1] + nz], [a[0] + nx, a[1] + nz]], undefined, tier);
  };
  const door = (support, x, y, z, width, height) => {
    const index = fixtures.length;
    fixtures.push({ kind: 'personnel-door', position: [x, y, z], width, height, rotation: 0 });
    fixtureContacts.push({ fixtureIndex: index, support, point: [x, y, z], role: 'threshold' });
  };

  let siteProfile, groundY;
  if (portId === 'port-sines') {
    groundY = .125;
    siteProfile = { form: 'low-courtyard-on-coastal-terrace', illustrative: true,
      description: 'Subordinate Sines castle context on a sloping coastal rock terrace: low courtyard walls, squat shoulders and restrained crenellations; not a tall keep or surveyed placement.' };
    const rise = .40;
    add('coastal-rock-terrace', 'connected-coastal-rock', 'rock', groundY, groundY + rise,
      rectangle(1, -1.55, 1.5, .9), rectangle(1, -1.65, 1.3, .7));
    box('terrace', 'grounded-terrace', 'stone', 1, -1.65, 1.3, .7, groundY + rise, .235 + rise);
    contact('coastal-rock-terrace', 'terrace', [1, groundY + rise, -1.65]);
    for (const [id, x, z, width, depth] of [
      ['front-curtain', 1, -1.36, 1.04, .08], ['rear-curtain', 1, -1.94, 1.04, .08],
      ['west-curtain', .40, -1.65, .10, .42], ['east-curtain', 1.60, -1.65, .10, .42],
    ]) {
      box(id, 'curtain-wall', 'wall', x, z, width, depth, .235 + rise, .475 + rise);
      contact('terrace', id, [x, .235 + rise, z]);
      if (id.includes('curtain') && width > 1) for (let i = 0; i < 5; i++) {
        const px = .64 + i * .18, merlon = `${id}-merlon-${i}`;
        box(merlon, 'low-crenellation', 'wall', px, z, .075, depth, .475 + rise, .55 + rise);
        contact(id, merlon, [px, .475 + rise, z]);
      }
    }
    for (const x of [.44, 1.56]) for (const z of [-1.91, -1.39]) {
      const id = `corner-${x}-${z}`;
      box(id, 'squat-corner-shoulder', 'stone', x, z, .18, .18, .235 + rise, .50 + rise);
      contact('terrace', id, [x, .235 + rise, z]);
      box(`${id}-coping`, 'corner-coping', 'wall', x, z, .18, .18, .50 + rise, .53 + rise);
      contact(id, `${id}-coping`, [x, .50 + rise, z]);
    }
    door('front-curtain', 1, .235 + rise, -1.32, .14, .19);
    if (detail) for (const x of [.69, 1.31]) {
      const id = `front-buttress-${x}`;
      box(id, 'buttress', 'stone', x, -1.32, .055, .035, .235 + rise, .43 + rise, 'detail');
      contact('terrace', id, [x, .235 + rise, -1.33]);
      contact('front-curtain', id, [x, .43 + rise, -1.32], 'wall-mount');
    }
  } else if (portId === 'port-barcelona') {
    groundY = .125;
    siteProfile = { form: 'battered-chamfered-fortress-terraces', illustrative: true,
      description: 'Low Montjuic-inspired fortified terrace and elevated parade ground with chamfered bastion shoulders and notched masonry parapets; illustrative hillside context, no fantasy skyline.' };
    const outline = [[.35, -1.85], [.50, -2], [1.50, -2], [1.65, -1.85],
      [1.65, -1.45], [1.50, -1.30], [.50, -1.30], [.35, -1.45]];
    const inset = factor => outline.map(([x, z]) => [1 + (x - 1) * factor, -1.65 + (z + 1.65) * factor]);
    add('terrace', 'grounded-battered-terrace', 'stone', groundY, .25, outline, inset(.94));
    add('terreplein', 'upper-battered-terrace', 'wall', .25, .44, inset(.83), inset(.77));
    contact('terrace', 'terreplein', [1, .25, -1.65]);
    const walk = inset(.72);
    for (let i = 0; i < walk.length; i++) {
      const a = walk[i], b = walk[(i + 1) % walk.length], id = `parapet-${i}`;
      edge(id, 'low-continuous-parapet', 'stone', a, b, .030, .44, .48);
      contact('terreplein', id, [(a[0] + b[0]) / 2, .44, (a[1] + b[1]) / 2]);
      // Restore the readable battlement cue below the existing .55 ceiling.
      // Unnotched diagonal shoulders retain Barcelona's bastioned plan.
      if (i % 2 === 0) {
        const shoulder = `${id}-shoulder`;
        edge(shoulder, 'bastion-shoulder-coping', 'stone', a, b, .030, .48, .55);
        contact(id, shoulder, [(a[0] + b[0]) / 2, .48, (a[1] + b[1]) / 2]);
      } else {
        const length = Math.hypot(b[0] - a[0], b[1] - a[1]), count = length > .5 ? 4 : 2;
        const halfSpan = Math.min(.11, length / count * .60) / length / 2;
        const point = t => a.map((value, axis) => value + (b[axis] - value) * t);
        for (let merlon = 0; merlon < count; merlon++) {
          const t = (merlon + .5) / count, name = `${id}-merlon-${merlon}`, center = point(t);
          edge(name, 'bastion-merlon', 'stone', point(t - halfSpan), point(t + halfSpan), .030, .48, .55);
          contact(id, name, [center[0], .48, center[1]]);
        }
      }
    }
    // A modest inset service portal has a true flat wall for the shared door kit.
    box('gate', 'service-portal', 'stone', 1, -1.355, .20, .065, .145, .335);
    contact('terrace', 'gate', [1, .25, -1.355], 'embedded-foundation');
    door('gate', 1, .145, -1.3225, .125, .17);
    if (detail) for (let i = 0; i < 3; i++) {
      const top = .175 + i * .025, back = -1.325 - i * .016, id = `access-tread-${i}`;
      box(id, 'access-tread', 'stone', 1.36, back, .15, .035, .125, top, 'detail');
      contact('terrace', id, [1.36, .125, back], 'embedded-foundation');
    }
  } else {
    const tangier = portId === 'port-tangier', x = tangier ? 1.45 : 1.38, z = tangier ? -.95 : .30;
    groundY = .12;
    siteProfile = { form: tangier ? 'square-masonry-lighthouse' : 'tapered-round-lighthouse', illustrative: true,
      description: tangier
        ? 'Cape Spartel-inspired square masonry lighthouse as separate regional context, not a claim that Cape Spartel sits on the working quay.'
        : 'Restrained Vorontsov-inspired Odesa lighthouse as illustrative port context, not a surveyed reconstruction.' };
    if (tangier) {
      box('foundation', 'grounded-base', 'stone', x, z, .29, .29, groundY, .28);
      box('shaft', 'square-masonry-shaft', 'wall', x, z, .20, .20, .28, 1.14);
      box('gallery', 'supported-gallery', 'stone', x, z, .36, .36, 1.14, 1.20);
      door('shaft', x, .28, z + .10, .075, .16);
    } else {
      drum('foundation', 'grounded-base', 'stone', x, z, .145, groundY, .25);
      drum('shaft', 'tapered-round-shaft', 'wall', x, z, .12, .25, 1.14, 16, .085);
      drum('gallery', 'supported-gallery', 'stone', x, z, .18, 1.14, 1.20);
      box('portal', 'flat-entry-portal', 'wall', x, z + .102, .10, .03, .25, .45);
      contact('foundation', 'portal', [x, .25, z + .102]);
      door('portal', x, .25, z + .117, .073, .16);
    }
    contact('foundation', 'shaft', [x, tangier ? .28 : .25, z]);
    contact('shaft', 'gallery', [x, 1.14, z]);
    drum('lantern-sill', 'lantern-sill', 'stone', x, z, .10, 1.20, 1.22, 8);
    drum('lantern', 'lantern-glazing', 'glass', x, z, .078, 1.22, 1.42, 8);
    drum('lantern-roof', 'shallow-lantern-roof', 'metal', x, z, tangier ? .125 : .11, 1.42, 1.49, tangier ? 4 : 16, tangier ? .045 : .025);
    contact('gallery', 'lantern-sill', [x, 1.20, z]);
    contact('lantern-sill', 'lantern', [x, 1.22, z]);
    contact('lantern', 'lantern-roof', [x, 1.42, z]);
    const rail = tangier ? rectangle(x, z, .31, .31) : ring(x, z, .157, 8);
    for (let i = 0; i < rail.length; i++) {
      const a = rail[i], b = rail[(i + 1) % rail.length], post = `gallery-post-${i}`, bar = `gallery-rail-${i}`;
      box(post, 'gallery-post', 'metal', a[0], a[1], .012, .012, 1.20, 1.295);
      edge(bar, 'gallery-rail', 'metal', a, b, .012, 1.285, 1.30);
      contact('gallery', post, [a[0], 1.20, a[1]]);
      contact(post, bar, [a[0], 1.295, a[1]], 'rail-joint');
      if (detail) {
        const mid = `gallery-midrail-${i}`;
        edge(mid, 'gallery-midrail', 'metal', a, b, .008, 1.247, 1.255, 'detail');
        contact(post, mid, [a[0], 1.251, a[1]], 'rail-joint');
      }
    }
    for (const [i, [px, pz]] of ring(x, z, .078, 8).entries()) {
      const id = `lantern-mullion-${i}`;
      box(id, 'lantern-mullion', 'metal', px, pz, .012, .012, 1.22, 1.42);
      contact('lantern-sill', id, [px, 1.22, pz]);
      contact(id, 'lantern-roof', [px, 1.42, pz]);
    }
  }

  for (const [name, batch] of batches) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(batch.positions, 3));
    geometry.computeVertexNormals(); geometry.computeBoundingBox(); geometry.computeBoundingSphere();
    const material = new THREE.MeshStandardMaterial(palette[name]); material.name = `landmark-${name}`;
    const mesh = new THREE.Mesh(geometry, material); mesh.name = `landmark-${name}`;
    mesh.userData.parts = batch.parts; mesh.castShadow = true; mesh.receiveShadow = true; group.add(mesh);
  }
  group.add(facadeFixtures(THREE, fixtures, { detail }));
  group.updateMatrixWorld(true);
  const bounds = new THREE.Box3().setFromObject(group);
  group.userData = {
    assetFamily: 'port-landmarks-v1', portId, detail, siteProfile, groundY,
    axes: { up: '+Y', front: '+Z' }, bounds: { min: bounds.min.toArray(), max: bounds.max.toArray() },
    fixtures: structuredClone(fixtures), parts, contacts, fixtureContacts,
    budget: { drawObjects: 12, triangles: 4000 }, ownership: 'independent-per-call',
  };
  return group;
}
