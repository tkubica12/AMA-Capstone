import { validatePortProfile } from './port-profile-contract.mjs';
import { portBuildings } from './port-buildings.mjs';
import { harborSilos } from './harbor-silos.mjs';
import { containerCranes } from './container-cranes.mjs';
import { cargoContainers } from './cargo-containers.mjs';

const GROUND = .14, CONTAINER_WIDTH = .23, CONTAINER_HEIGHT = .16, CONTAINER_DEPTH = .36;

/**
 * Port-local landside composition, +Y up / +Z waterside, on the caller's .14 quay.
 * Version 1 retains world.portModel's exact crane/column positions. Version 2
 * consumes authored stack centers and crane X positions without adjustment;
 * crane rails, feet and sockets follow the same reused fixture transform.
 * Version 3 permits four/six columns, one/two cranes and one/three auxiliary silos
 * within the same physical safety envelope. No normalization restores removed
 * equipment. Auxiliary silo anchors/radii and building geometry stay unchanged. Quays,
 * berths, loading, landmarks, geography and whole-port metadata remain caller-owned.
 * Each call owns its child resources; dispose all InstancedMeshes plus deduplicated
 * geometries/materials through the scene owner's traversal.
 */
export function containerTerminalSite(THREE, profile, options = {}) {
  validatePortProfile(profile);
  if (profile.kind !== 'container') throw new TypeError('Container terminal site requires a container port profile');
  if (!options || typeof options !== 'object' || Array.isArray(options))
    throw new TypeError('Container terminal site options must be an object');
  const { detail = true } = options;
  if (typeof detail !== 'boolean') throw new TypeError('Container terminal site detail must be boolean');
  const constructors = ['Group', 'Object3D', 'Matrix4', 'Matrix3', 'Quaternion', 'Vector3', 'Box3', 'Color',
    'BufferGeometry', 'Float32BufferAttribute', 'BoxGeometry', 'PlaneGeometry', 'CylinderGeometry',
    'MeshStandardMaterial', 'InstancedMesh'];
  if (!THREE || constructors.some(name => typeof THREE[name] !== 'function'))
    throw new TypeError('Container terminal site requires THREE constructors');

  const { container, palette } = profile;
  const layout = profile.schemaVersion >= 2 ? container.layout : null;
  const silos = container.siloHeights.map((height, index) => ({
    position: [-.75 + index * .54, GROUND, -.93], radius: .205, height,
  }));
  const cranes = (layout ? layout.craneXs : [-.95, .95]).map(x => ({ position: [x, GROUND, .49] }));
  const columns = container.stackHeights.map((stackHeight, columnIndex) => ({
    columnIndex, position: [
      layout ? layout.stacks[columnIndex][0] : -1.3 + columnIndex * .44,
      GROUND, layout ? layout.stacks[columnIndex][1] : .05,
    ],
    width: CONTAINER_WIDTH, height: CONTAINER_HEIGHT, depth: CONTAINER_DEPTH,
    stackHeight, color: container.stackColors[columnIndex], fixtureIndices: [],
  }));
  const containers = [];
  // Keep the original level-major fixture order while allowing uneven columns.
  for (let level = 0; level < Math.max(...container.stackHeights); level++) for (const column of columns) {
    if (level >= column.stackHeight) continue;
    column.fixtureIndices.push(containers.length);
    containers.push({
      position: [column.position[0], GROUND + level * CONTAINER_HEIGHT, column.position[2]],
      width: column.width, height: column.height, depth: column.depth, color: column.color,
    });
  }

  const group = new THREE.Group(); group.name = `container-terminal-site-${profile.portId}`;
  group.add(portBuildings(THREE, container.buildingId, { detail, palette }));
  group.add(harborSilos(THREE, silos, { detail }));
  group.add(containerCranes(THREE, cranes, { detail }));
  group.add(cargoContainers(THREE, containers, { detail }));
  const bounds = new THREE.Box3().setFromObject(group);
  let drawObjects = 0, triangles = 0;
  group.traverse(object => {
    if (!object.isMesh) return;
    drawObjects++;
    triangles += (object.geometry.index?.count ?? object.geometry.attributes.position.count) / 3 * object.count;
  });
  group.userData = {
    assetFamily: 'container-terminal-site-v1', illustrative: true, detail, portId: profile.portId,
    profile: { schemaVersion: profile.schemaVersion, portId: profile.portId, kind: profile.kind, identity: profile.identity },
    buildingId: container.buildingId, palette: { ...palette },
    groundY: GROUND, axes: { up: '+Y', front: '+Z' },
    fixtures: { silos: structuredClone(silos), cranes: structuredClone(cranes) }, columns,
    bounds: { min: bounds.min.toArray(), max: bounds.max.toArray() },
    budget: { drawObjects, triangles }, ownership: 'independent-per-call',
  };
  return group;
}
