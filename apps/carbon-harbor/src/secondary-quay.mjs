import { utilitySkids } from './utility-skids.mjs';

/**
 * Original illustrative service quay, in coastal-district coordinates (+Z water).
 * Replace the old pier, front paint bar and access box with this untransformed
 * group; retain the surrounding foundation, shore and road. No world imports.
 * The named pier retains its original transform and envelope. Its recessed face
 * shelters rubbing pads inside that envelope; the full-width coping is unchanged.
 * Access retains its original transform/envelope with a continuous .12/.125/.12
 * surface meeting the existing road and deck, rather than the old .005 steps.
 * Its road overlap slopes above the road; a coping seat receives its deck end,
 * so neither join has coincident visible surfaces.
 * Dispose via group.dispose() OR the scene owner's unique-resource traversal.
 * Geometry budgets are CPU measurements, not observed renderer/visual approval.
 */
export function secondaryQuay(THREE, options = {}) {
  if (!options || typeof options !== 'object' || Array.isArray(options))
    throw new TypeError('Secondary quay options must be an object');
  const { detail = true } = options;
  if (typeof detail !== 'boolean') throw new TypeError('Secondary quay detail must be boolean');
  const required = ['Group', 'Object3D', 'BufferGeometry', 'Float32BufferAttribute', 'Mesh',
    'InstancedMesh', 'MeshStandardMaterial', 'BoxGeometry', 'CylinderGeometry', 'Matrix4', 'Vector3', 'Box3'];
  if (!THREE || required.some(name => typeof THREE[name] !== 'function'))
    throw new TypeError('Secondary quay requires an injected THREE namespace');

  const group = new THREE.Group(); group.name = 'secondary-quay';
  const parts = [], contacts = [], ownedMeshes = [], ownedGeometries = new Set(), ownedMaterials = new Set();
  const palette = {
    concrete: { color: '#938f80', roughness: .92 },
    paving: { color: '#555c57', roughness: .94 },
    paint: { color: '#adad98', roughness: .9 },
    steel: { color: '#485553', metalness: .4, roughness: .67 },
    rubber: { color: '#293332', roughness: .96 },
  };
  const materials = new Map(), geometries = new Map(), batches = new Map(), transform = new THREE.Object3D();
  const material = finish => {
    if (!materials.has(finish)) {
      const value = new THREE.MeshStandardMaterial(palette[finish]); value.name = `secondary-quay-${finish}`;
      materials.set(finish, value); ownedMaterials.add(value);
    }
    return materials.get(finish);
  };
  const contact = (a, b, position) => contacts.push({ a, b, position: [...position] });
  const attach = mesh => {
    mesh.castShadow = true; mesh.receiveShadow = true; ownedMeshes.push(mesh); group.add(mesh);
  };
  // Each independent convex solid keeps an index range for triangle-backed
  // contact testing; combining them does not turn their AABB into a solid.
  const solidMesh = (name, origin, finish, solids) => {
    const vertices = [], indices = [], records = [];
    const face = (a, b, c, d) => {
      const start = vertices.length / 3;
      for (const point of [a, b, c, d]) vertices.push(...point.map((v, axis) => v - origin[axis]));
      indices.push(start, start + 1, start + 2, start, start + 2, start + 3);
    };
    for (const { id, min, max, topStart = max[1], topEnd = max[1] } of solids) {
      const [x0, y0, z0] = min, [x1, , z1] = max, start = indices.length;
      const a = [x0, y0, z0], b = [x1, y0, z0], c = [x1, y0, z1], d = [x0, y0, z1];
      const e = [x0, topStart, z0], f = [x1, topStart, z0], g = [x1, topEnd, z1], h = [x0, topEnd, z1];
      face(a, b, c, d); face(e, h, g, f);
      face(a, e, f, b); face(d, c, g, h); face(a, d, h, e); face(b, f, g, c);
      const record = { id, meshName: name, indexStart: start, indexCount: indices.length - start };
      records.push(record); parts.push(record);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
    geometry.setIndex(indices); geometry.computeVertexNormals(); geometry.computeBoundingBox(); geometry.computeBoundingSphere();
    ownedGeometries.add(geometry);
    const mesh = new THREE.Mesh(geometry, material(finish)); mesh.name = name; mesh.position.fromArray(origin);
    mesh.userData.parts = records; mesh.userData.illustrative = true; attach(mesh);
    return mesh;
  };
  const pier = solidMesh('district-secondary-quay', [-10.6, -.005, -1.59], 'concrete', [
    { id: 'pier-toe', min: [-11.125, -.13, -2.415], max: [-10.075, -.105, -.765] },
    { id: 'pier-wall', min: [-11.125, -.105, -2.415], max: [-10.075, .085, -.84] },
    { id: 'pier-landing-seat', min: [-11.125, .085, -2.415], max: [-10.075, .113, -2.325] },
    { id: 'pier-coping', min: [-11.125, .085, -2.325], max: [-10.075, .12, -.765] },
  ]);
  contact('pier-toe', 'pier-wall', [-10.6, -.105, -1.6]);
  contact('pier-wall', 'pier-coping', [-10.6, .085, -1.6]);
  contact('pier-wall', 'pier-landing-seat', [-10.6, .085, -2.37]);
  const stations = [[-3.475, .12], [-3.365, .125], [-2.515, .125], [-2.415, .12], [-2.325, .12]];
  solidMesh('district-secondary-quay-access', [-10.6, .119, -2.9], 'paving', stations.slice(1).map(([z, y], index) => ({
    id: `access-${index}`, min: [-11.125, .113, stations[index][0]], max: [-10.075, .125, z],
    topStart: stations[index][1], topEnd: y,
  })));
  for (let index = 1; index < stations.length - 1; index++)
    contact(`access-${index - 1}`, `access-${index}`, [-10.6, .116, stations[index][0]]);
  contact('access-3', 'pier-landing-seat', [-10.6, .113, -2.37]);

  const add = (id, shape, finish, position, size) => {
    const key = `${shape}:${finish}`;
    if (!batches.has(key)) batches.set(key, []);
    transform.position.fromArray(position); transform.scale.fromArray(size); transform.updateMatrix();
    const entries = batches.get(key), record = {
      id, meshName: `secondary-quay-${shape}-${finish}`, instanceIndex: entries.length,
    };
    entries.push({ matrix: transform.matrix.clone(), record }); parts.push(record);
  };
  add('edge-front', 'box', 'paint', [-10.6, .128, -.81], [1.05, .016, .085]);
  contact('edge-front', 'pier-coping', [-10.6, .12, -.81]);
  for (const [side, x] of [['west', -11.1115], ['east', -10.0885]]) {
    add(`edge-${side}`, 'box', 'paint', [x, .128, -1.55], [.025, .016, 1.42]);
    contact(`edge-${side}`, 'pier-coping', [x, .12, -1.55]);
    contact(`edge-${side}`, 'edge-front', [x, .128, -.846]);
  }
  for (const [index, x] of [-10.94, -10.26].entries()) {
    add(`fender-mount-${index}`, 'box', 'steel', [x, -.018, -.84], [.17, .17, .014]);
    add(`fender-pad-${index}`, 'box', 'rubber', [x, -.018, -.804], [.15, .16, .06]);
    contact(`fender-mount-${index}`, 'pier-wall', [x, -.018, -.843]);
    contact(`fender-pad-${index}`, `fender-mount-${index}`, [x, -.018, -.8335]);
  }
  for (const [index, x] of [-10.97, -10.23].entries()) {
    add(`bollard-foot-${index}`, 'box', 'steel', [x, .1275, -1.005], [.11, .015, .085]);
    add(`bollard-post-${index}`, 'cylinder', 'steel', [x, .166, -1.005], [.022, .075, .022]);
    add(`bollard-head-${index}`, 'box', 'steel', [x, .2025, -1.005], [.095, .025, .053]);
    contact(`bollard-foot-${index}`, 'pier-coping', [x, .12, -1.005]);
    contact(`bollard-post-${index}`, `bollard-foot-${index}`, [x, .132, -1.005]);
    contact(`bollard-head-${index}`, `bollard-post-${index}`, [x, .198, -1.005]);
  }
  for (const [key, entries] of batches) {
    const [shape, finish] = key.split(':');
    if (!geometries.has(shape)) {
      const geometry = shape === 'box' ? new THREE.BoxGeometry(1, 1, 1) :
        new THREE.CylinderGeometry(1, 1, 1, detail ? 12 : 8);
      geometry.clearGroups(); geometries.set(shape, geometry); ownedGeometries.add(geometry);
    }
    const mesh = new THREE.InstancedMesh(geometries.get(shape), material(finish), entries.length);
    mesh.name = entries[0].record.meshName; mesh.userData.parts = entries.map(entry => entry.record);
    entries.forEach(({ matrix }, index) => mesh.setMatrixAt(index, matrix));
    mesh.instanceMatrix.needsUpdate = true; mesh.computeBoundingBox(); mesh.computeBoundingSphere(); attach(mesh);
  }
  const fixtures = [{ position: [-11.005, .12, -2.07], width: .22, height: .24, depth: .18, rotation: Math.PI / 2 }];
  const cabinet = utilitySkids(THREE, fixtures, { detail }); group.add(cabinet);
  for (const part of cabinet.userData.parts) {
    const id = `cabinet-${part.role}`;
    parts.push({ id, meshName: part.meshName, instanceIndex: part.instanceIndex });
    for (const item of part.contacts) contact(id,
      item.supportRole === 'ground' ? 'pier-coping' : `cabinet-${item.supportRole}`, item.worldPoint);
  }

  group.updateMatrixWorld(true);
  const bounds = new THREE.Box3(), vertex = new THREE.Vector3(), matrix = new THREE.Matrix4();
  let triangles = 0, drawObjects = 0, instances = 0;
  const allGeometries = new Set(), allMaterials = new Set();
  group.traverse(mesh => {
    if (!mesh.isMesh) return;
    drawObjects++; allGeometries.add(mesh.geometry); allMaterials.add(mesh.material);
    const count = mesh.isInstancedMesh ? mesh.count : 1;
    instances += count; triangles += (mesh.geometry.index?.count ?? mesh.geometry.attributes.position.count) / 3 * count;
    for (let i = 0; i < count; i++) {
      if (mesh.isInstancedMesh) { mesh.getMatrixAt(i, matrix); matrix.premultiply(mesh.matrixWorld); }
      else matrix.copy(mesh.matrixWorld);
      for (let j = 0; j < mesh.geometry.attributes.position.count; j++)
        bounds.expandByPoint(vertex.fromBufferAttribute(mesh.geometry.attributes.position, j).applyMatrix4(matrix));
    }
  });
  group.userData = {
    assetFamily: 'secondary-quay-v1', illustrative: true, detail, parts, contacts, fixtures: structuredClone(fixtures),
    bounds: { min: bounds.min.toArray(), max: bounds.max.toArray() },
    clearance: { min: [-10.9, .136, -3.475], max: [-10.3, .8, -.853] },
    attachments: [
      { name: 'road', partId: 'access-0', position: [-10.6, .12, -3.475], normal: [0, 1, 0] },
      { name: 'deck', partId: 'pier-coping', position: [-10.6, .12, -2.325], normal: [0, 1, 0] },
      { name: 'landing', partId: 'pier-coping', position: [-10.6, .12, -1], normal: [0, 1, 0] },
      { name: 'cabinet-ground', partId: 'cabinet-plinth', position: [...fixtures[0].position], normal: [0, -1, 0] },
    ],
    accessProfile: stations.map(station => [...station]),
    budgets: { drawObjects, triangles, instances, geometries: allGeometries.size, materials: allMaterials.size },
    disposed: false,
  };
  pier.userData.illustrative = true;
  let disposed = false;
  group.dispose = () => {
    if (disposed) return;
    disposed = true; group.userData.disposed = true;
    cabinet.dispose();
    ownedMeshes.forEach(mesh => { if (mesh.isInstancedMesh) mesh.dispose(); });
    ownedGeometries.forEach(geometry => geometry.dispose()); ownedMaterials.forEach(value => value.dispose());
  };
  return group;
}
