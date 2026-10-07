const DEFAULT_COLORS = ['#657c80', '#927465', '#748887', '#6b7885'];

function validatedColor(THREE, value) {
  const invalid = () => { throw new TypeError('Invalid cargo container color: use an opaque THREE color'); };
  if (value instanceof THREE.Color) {
    if (![value.r, value.g, value.b].every(channel => Number.isFinite(channel) && channel >= 0 && Number.isFinite(Math.fround(channel))))
      invalid();
    return value;
  }
  if (typeof value === 'number') {
    if (!Number.isInteger(value) || value < 0 || value > 0xffffff) invalid();
    return value;
  }
  if (typeof value !== 'string') invalid();
  const style = value.trim();
  if (/^#(?:[\da-f]{3}|[\da-f]{6})$/i.test(style) || Object.hasOwn(THREE.Color.NAMES, style.toLowerCase())) return style;
  const functional = /^(rgb|rgba|hsl|hsla)\(([^()]*)\)$/.exec(style);
  if (!functional) invalid();
  const [, model, components] = functional;
  let match;
  if (model.startsWith('rgb')) {
    match = /^\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*(?:,\s*(\d*\.?\d+)\s*)?$/.exec(components);
    if (match) {
      if (match.slice(1, 4).some(channel => Number(channel) > 255)) invalid();
    } else {
      match = /^\s*(\d+)%\s*,\s*(\d+)%\s*,\s*(\d+)%\s*(?:,\s*(\d*\.?\d+)\s*)?$/.exec(components);
      if (!match || match.slice(1, 4).some(channel => Number(channel) > 100)) invalid();
    }
  } else {
    match = /^\s*(\d*\.?\d+)\s*,\s*(\d*\.?\d+)%\s*,\s*(\d*\.?\d+)%\s*(?:,\s*(\d*\.?\d+)\s*)?$/.exec(components);
    if (!match || !Number.isFinite(Number(match[1])) || Number(match[2]) > 100 || Number(match[3]) > 100) invalid();
  }
  if (match[4] !== undefined && Number(match[4]) !== 1) invalid();
  return style;
}

// A single closed sheet, not ribs layered over duplicate wall faces. Its back is flat;
// the five shallow trapezoidal folds are part of the front/top/bottom surface.
function corrugatedSheet(THREE) {
  const outline = [[-.5, .1]];
  for (let fold = 0; fold < 5; fold++) for (const [offset, z] of [[.2, .5], [.6, .5], [.8, .1], [1, .1]])
    outline.push([-.5 + (fold + offset) / 5, z]);
  const positions = [], normals = [], indices = [];
  const quad = (a, b, c, d) => {
    const normal = new THREE.Vector3().subVectors(new THREE.Vector3(...b), new THREE.Vector3(...a))
      .cross(new THREE.Vector3().subVectors(new THREE.Vector3(...c), new THREE.Vector3(...a))).normalize();
    const start = positions.length / 3;
    for (const point of [a, b, c, d]) { positions.push(...point); normals.push(...normal.toArray()); }
    indices.push(start, start + 1, start + 2, start, start + 2, start + 3);
  };
  for (let index = 0; index < outline.length - 1; index++) {
    const [a, za] = outline[index], [b, zb] = outline[index + 1];
    quad([a, -.5, za], [b, -.5, zb], [b, .5, zb], [a, .5, za]);
    quad([a, .5, za], [b, .5, zb], [b, .5, -.5], [a, .5, -.5]);
    quad([a, -.5, -.5], [b, -.5, -.5], [b, -.5, zb], [a, -.5, za]);
  }
  quad([.5, -.5, -.5], [-.5, -.5, -.5], [-.5, .5, -.5], [.5, .5, -.5]);
  quad([-.5, -.5, -.5], [-.5, -.5, .1], [-.5, .5, .1], [-.5, .5, -.5]);
  quad([.5, -.5, .1], [.5, -.5, -.5], [.5, .5, -.5], [.5, .5, .1]);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setIndex(indices); geometry.computeBoundingBox(); geometry.computeBoundingSphere();
  return geometry;
}

/**
 * Original container assemblies, bottom-center positioned, +Y up, +Z paired doors.
 * Positive dimensions enclose every part; rotation is radians about Y. Both tiers
 * keep the same eight casting contacts. Colors accept opaque CSS/hex/THREE.Color.
 * Each returned group owns its used resources; dispose meshes and deduplicated
 * geometries/materials through the scene owner's traversal, never across calls.
 */
export function cargoContainers(THREE, fixtures, { detail = true } = {}) {
  if (!THREE || typeof THREE.Group !== 'function' || typeof THREE.Color !== 'function')
    throw new TypeError('Cargo containers require THREE');
  if (!Array.isArray(fixtures) || !fixtures.length) throw new TypeError('Cargo containers require nonempty fixtures');
  if (typeof detail !== 'boolean') throw new TypeError('Cargo container detail must be boolean');
  const colors = [];
  for (const [index, fixture] of fixtures.entries()) {
    if (!fixture || !['width', 'height', 'depth'].every(key => Number.isFinite(fixture[key]) && fixture[key] > 0) ||
        !Array.isArray(fixture.position) || fixture.position.length !== 3 ||
        ![0, 1, 2].every(axis => Number.isFinite(fixture.position[axis])) ||
        (fixture.rotation !== undefined && !Number.isFinite(fixture.rotation)))
      throw new TypeError('Invalid cargo container: positive dimensions, finite position and rotation required');
    colors.push(validatedColor(THREE, fixture.color === undefined ? DEFAULT_COLORS[index % DEFAULT_COLORS.length] : fixture.color));
  }
  const batches = new Map(), attachments = [], root = new THREE.Object3D(), part = new THREE.Object3D();
  for (const [fixtureIndex, fixture] of fixtures.entries()) {
    const { width: w, height: h, depth: d, position, rotation = 0 } = fixture;
    const s = Math.min(w, h, d), casting = s * .075, post = s * .043, wall = s * .027;
    const iw = w - casting - post, id = d - casting - post, ih = h - 2 * casting;
    const cx = (w - casting) / 2, cz = (d - casting) / 2, radius = s * .009;
    root.position.fromArray(position); root.rotation.set(0, rotation, 0); root.updateMatrix();
    const world = point => new THREE.Vector3(...point).applyMatrix4(root.matrix).toArray();
    const corners = y => [-1, 1].flatMap(x => [-1, 1].map(z => world([x * cx, y, z * cz])));
    attachments.push({
      fixtureIndex, ground: [...position], stackTop: world([0, h, 0]), rotation,
      bottomCorners: corners(0), topCorners: corners(h), cornerContactSize: casting,
      doorCenter: world([0, h / 2, cz]), outward: [Math.sin(rotation), 0, Math.cos(rotation)],
      localBounds: { min: [-w / 2, 0, -d / 2], max: [w / 2, h, d / 2] },
    });
    const add = (geometry, material, role, center, size, angles = [0, 0, 0]) => {
      part.position.fromArray(center); part.scale.fromArray(size); part.rotation.set(...angles); part.updateMatrix();
      const matrix = new THREE.Matrix4().multiplyMatrices(root.matrix, part.matrix);
      const smallest = Math.min(...size);
      if (!size.every(value => Math.fround(value) > 0 && Number.isFinite(Math.fround(value)) && Number.isFinite(Math.fround(1 / value))) ||
          !matrix.elements.every(value => Number.isFinite(Math.fround(value))) ||
          matrix.elements.slice(12, 15).some(value => Math.fround(value + smallest) === Math.fround(value)))
        throw new RangeError('Cargo container exceeds renderable numeric range');
      const key = `${geometry}:${material}`;
      if (!batches.has(key)) batches.set(key, []);
      batches.get(key).push({ matrix, fixtureIndex, role });
    };
    const box = (material, role, center, size) => add('box', material, role, center, size);
    for (const x of [-1, 1]) for (const z of [-1, 1]) {
      for (const y of [casting / 2, h - casting / 2])
        box('frame', 'corner-casting', [x * cx, y, z * cz], [casting, casting, casting]);
      box('frame', 'corner-post', [x * cx, h / 2, z * cz], [post, ih, post]);
    }
    for (const y of [casting * .65, h - casting * .65]) {
      for (const x of [-1, 1]) box('frame', 'side-rail', [x * cx, y, 0], [post, casting * .7, id]);
      for (const z of [-1, 1]) box('frame', 'end-rail', [0, y, z * cz], [iw, casting * .7, post]);
    }
    box('frame', 'floor', [0, casting * .825, 0], [iw, casting * .35, id]);
    const sheet = detail ? 'sheet' : 'box';
    for (const side of [-1, 1])
      add(sheet, 'paint', 'side-wall', [side * cx, h / 2, 0], [id, ih, wall], [0, side * Math.PI / 2, 0]);
    add(sheet, 'paint', 'rear-wall', [0, h / 2, -cz], [iw, ih, wall], [0, Math.PI, 0]);
    add(sheet, 'paint', 'roof', [0, h - casting / 2, 0], [iw, id, wall], [-Math.PI / 2, 0, 0]);
    const seam = s * .008, leafWidth = (iw - seam) / 2, face = cz;
    for (const side of [-1, 1]) {
      const leafX = side * (iw + seam) / 4, barZ = face + radius * 1.35;
      box('paint', 'door-leaf', [leafX, h / 2, face - wall / 2], [leafWidth, ih, wall]);
      if (detail) for (const offset of [-.24, .24])
        box('paint', 'door-fold', [leafX + offset * leafWidth, h / 2, face + wall * .175], [s * .013, ih * .85, wall * .35]);
      for (const y of [.25, .75]) {
        box('hardware', 'hinge-strap', [side * (iw / 2 - s * .09 * .18), casting + ih * y, face + radius * .25],
          [s * .09, ih * .055, radius * .5]);
        add(detail ? 'rod' : 'box', 'hardware', 'hinge-pin',
          [side * (iw / 2 + post * .32), casting + ih * y, face + radius * .6],
          [radius * (detail ? .8 : 1.6), ih * .1, radius * (detail ? .8 : 1.6)]);
      }
      add(detail ? 'rod' : 'box', 'hardware', 'locking-bar', [leafX, h / 2, barZ],
        [radius * (detail ? 1 : 2), ih + casting * .5, radius * (detail ? 1 : 2)]);
      for (const y of [.2, .8])
        box('hardware', 'bar-bracket', [leafX, casting + ih * y, face + radius * .7], [radius * 3.8, radius * 2.2, radius * 1.4]);
      const handleLength = Math.min(ih * .14, leafWidth * .45);
      box('hardware', 'locking-handle', [leafX + side * handleLength / 2, casting + ih * .4, barZ + radius * .4],
        [handleLength + radius * 2, radius * 1.3, radius * 1.3]);
    }
  }
  // All descriptors, colors and transforms are checked before allocating GPU resources.
  const group = new THREE.Group(); group.name = 'cargo-containers';
  group.userData = { assetFamily: 'cargo-containers-v1', detail, fixtures: structuredClone(fixtures), attachments };
  const geometries = { box: new THREE.BoxGeometry(1, 1, 1) };
  if (detail) { geometries.sheet = corrugatedSheet(THREE); geometries.rod = new THREE.CylinderGeometry(1, 1, 1, 6); }
  const materials = {
    paint: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .78, metalness: .18 }),
    frame: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .65, metalness: .34 }),
    hardware: new THREE.MeshStandardMaterial({ color: '#91a0a1', roughness: .52, metalness: .52 }),
  };
  const tints = colors.map(color => new THREE.Color(color));
  for (const [key, entries] of batches) {
    const [geometry, material] = key.split(':');
    const mesh = new THREE.InstancedMesh(geometries[geometry], materials[material], entries.length);
    mesh.name = `cargo-${geometry}-${material}`; materials[material].name = `cargo-${material}`;
    mesh.castShadow = true; mesh.receiveShadow = true;
    mesh.userData.parts = entries.map(({ fixtureIndex, role }) => ({ fixtureIndex, role }));
    entries.forEach(({ matrix, fixtureIndex }, index) => {
      mesh.setMatrixAt(index, matrix);
      if (material !== 'hardware') mesh.setColorAt(index, tints[fixtureIndex].clone().multiplyScalar(material === 'frame' ? .72 : 1));
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingBox(); mesh.computeBoundingSphere(); group.add(mesh);
  }
  return group;
}
