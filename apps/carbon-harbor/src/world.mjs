import { refineHeroVessel, applyVesselProfile } from './hero-vessel.mjs';
import { toCreasedNormals } from './vendor/BufferGeometryUtils.js';
import * as THREE from 'three';
import { Line2 } from './vendor/lines/Line2.js';
import { LineGeometry } from './vendor/lines/LineGeometry.js';
import { LineMaterial } from './vendor/lines/LineMaterial.js';
import { interpolatePose, presentationSettlePose, PRESENTATION_SETTLE_SECONDS } from './motion.mjs';
import { portPlacement } from './spatial-geometry.mjs';
import { WATER_LEVEL, VESSEL_DRAFT, VESSEL_BEVEL, VESSEL_MODEL_SCALE, VESSEL_MODEL_LIFT, VESSEL_BOOTSTRIPE_Y, vesselWorkingFrame, vesselOutline, vesselProfileForShipment, vesselProfileForPort, vesselProfileContract } from './vessel-contract.mjs';
import { entityContext } from './model.mjs';
import { berthDetail } from './berth-detail.mjs';
import { industrialLights } from './industrial-fixtures.mjs';
import { projectedBoundsPixels, screenDetailTier } from './screen-detail.mjs';
import { atlasTerrainMaterial } from './atlas-terrain-material.mjs';
import regionalElevation from './elevation-regional-grid.json' with { type: 'json' };
import { portLandmarks } from './port-landmarks.mjs';
import { conveyorGalleries } from './conveyor-gallery.mjs';
import { portProfile, portSpatialProfile } from './port-profiles.mjs';
import { bulkTerminalSite } from './bulk-terminal-site.mjs';
import { containerTerminalSite } from './container-terminal-site.mjs';
import { waterSurfaceMaterial } from './water-surface.mjs';
import { atmosphereClouds } from './atmosphere.mjs';

const vector = values => new THREE.Vector3(...values);
const pointToWorld = ([lon, lat], y = .25) => new THREE.Vector3(2 * (lon - 15), y, -2 * (lat - 36));
const material = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: .8, ...extra });
function disposeModelResources(model) {
  const geometries = new Set(), materials = new Set();
  model.traverse(object => {
    if (object.isInstancedMesh) object.dispose();
    if (object.geometry) geometries.add(object.geometry);
    if (object.material) for (const mat of Array.isArray(object.material) ? object.material : [object.material]) materials.add(mat);
  });
  for (const geometry of geometries) geometry.dispose();
  for (const mat of materials) mat.dispose();
  return { geometryDisposed: geometries.size, materialDisposed: materials.size };
}
export function weatheredMaterial(color, { scale = 18, strength = .18, ...properties } = {}) {
  const mat = material(color, properties);
  mat.onBeforeCompile = shader => {
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 surfacePosition;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nsurfacePosition = position;');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 surfacePosition;\n${SURFACE_NOISE}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float wear = surfaceFbm(surfacePosition.xz * ${scale.toFixed(2)} + surfacePosition.y * vec2(4.7, 11.3));
        diffuseColor.rgb *= ${ (1 - strength).toFixed(3) } + ${ (strength * 1.6).toFixed(3) } * wear;`);
  };
  mat.customProgramCacheKey = () => `weathered-v1-${scale}-${strength}`;
  return mat;
}
function box(group, size, position, mat, rotation = 0) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size), mat);
  mesh.position.set(...position); mesh.rotation.y = rotation;
  mesh.castShadow = true; mesh.receiveShadow = true; group.add(mesh);
  return mesh;
}
function beveledBox(group, size, position, mat) {
  const [width, height, depth] = size, bevel = Math.min(.035, height / 5, width / 8, depth / 8);
  const shape = new THREE.Shape();
  shape.moveTo(-width / 2 + bevel, -depth / 2 + bevel);
  shape.lineTo(width / 2 - bevel, -depth / 2 + bevel);
  shape.lineTo(width / 2 - bevel, depth / 2 - bevel);
  shape.lineTo(-width / 2 + bevel, depth / 2 - bevel); shape.closePath();
  const geometry = new THREE.ExtrudeGeometry(shape, { depth: height - 2 * bevel, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 2, steps: 1 });
  geometry.rotateX(-Math.PI / 2); geometry.translate(0, -height / 2 + bevel, 0);
  const mesh = new THREE.Mesh(geometry, mat); mesh.position.set(...position);
  mesh.castShadow = true; mesh.receiveShadow = true; group.add(mesh); return mesh;
}
function cylinder(group, radius, height, position, mat, segments = 16) {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, height, segments), mat);
  mesh.position.set(...position); mesh.castShadow = true; group.add(mesh);
  return mesh;
}
function beam(group, from, to, radius, mat) {
  const start = vector(from), end = vector(to), direction = end.clone().sub(start);
  const mesh = cylinder(group, radius, direction.length(), start.add(end).multiplyScalar(.5).toArray(), mat, 6);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.normalize());
  return mesh;
}
export function batchDetails(group, { named = false, geometryTypes = ['BoxGeometry', 'CylinderGeometry'] } = {}) {
  const batches = new Map();
  for (const child of group.children) {
    if (!child.isMesh || (child.name && !named) || !geometryTypes.includes(child.geometry.type)) continue;
    const key = JSON.stringify([child.name, child.geometry.type, child.geometry.parameters, child.material.uuid, child.castShadow, child.receiveShadow]);
    if (!batches.has(key)) batches.set(key, []);
    batches.get(key).push(child);
  }
  for (const meshes of batches.values()) {
    if (meshes.length < 2) continue;
    const first = meshes[0];
    if (first.geometry.type === 'PlaneGeometry') {
      for (const mesh of meshes) {
        const attributes = geometry => ({ ...geometry.attributes, index: geometry.index });
        const expected = attributes(first.geometry), actual = attributes(mesh.geometry);
        if (JSON.stringify(Object.keys(expected).sort()) !== JSON.stringify(Object.keys(actual).sort())) throw new Error('Surface attributes differ');
        for (const name of Object.keys(expected)) {
          const a = expected[name], b = actual[name];
          if (!a || !b) { if (a !== b) throw new Error('Surface indices differ'); continue; }
          if (a.itemSize !== b.itemSize || a.normalized !== b.normalized || a.array.constructor !== b.array.constructor ||
              a.array.length !== b.array.length || !a.array.every((value, index) => Object.is(value, b.array[index])))
            throw new Error('Modified surface geometry cannot share an instance batch');
        }
      }
    }
    const batch = new THREE.InstancedMesh(first.geometry, first.material, meshes.length);
    batch.name = first.name;
    batch.castShadow = first.castShadow; batch.receiveShadow = first.receiveShadow;
    meshes.forEach((mesh, index) => {
      mesh.updateMatrix(); batch.setMatrixAt(index, mesh.matrix); group.remove(mesh);
      if (mesh.geometry !== first.geometry) mesh.geometry.dispose();
    });
    batch.computeBoundingBox(); batch.computeBoundingSphere(); group.add(batch);
  }
}
function receivingDeck(group, detail, { deck, copper }) {
  const shape = new THREE.Shape();
  shape.moveTo(-.27, -.745); shape.lineTo(.27, -.745); shape.lineTo(.27, .705); shape.lineTo(-.27, .705); shape.closePath();
  const frame = vesselWorkingFrame(detail), opening = new THREE.Path(), z = frame.receivingHatch[2];
  opening.moveTo(-.19, z - .077); opening.lineTo(-.19, z + .077); opening.lineTo(.19, z + .077); opening.lineTo(.19, z - .077); opening.closePath();
  shape.holes.push(opening);
  const geometry = new THREE.ExtrudeGeometry(shape, { depth: .052, bevelEnabled: true, bevelSize: .004, bevelThickness: .004, bevelSegments: 2 });
  geometry.rotateX(-Math.PI / 2); geometry.rotateY(Math.PI); geometry.translate(0, .254 + frame.rise, 0);
  const slab = new THREE.Mesh(geometry, deck); slab.name = 'working-deck';
  slab.castShadow = true; slab.receiveShadow = true; group.add(slab);
  const hold = new THREE.Group(); hold.position.set(0, frame.rise, z); hold.name = 'receiving-hold'; group.add(hold);
  const coaming = material('#4b6066', { roughness: .7, metalness: .28 });
  for (const side of [-1, 1]) {
    box(hold, [.02, .06, .19], [side * .2, .334, 0], coaming);
    box(hold, [.38, .06, .018], [0, .334, side * .086], coaming);
    box(hold, [.026, .008, .19], [side * .2, .36, 0], deck);
    if (detail) for (const rib of [-.064, 0, .064]) box(hold, [.011, .038, .013], [side * .216, .327, rib], deck);
  }
  const cargoMaterial = weatheredMaterial('#61574b', { scale: 95, strength: .2, roughness: .96 });
  const cargoGeometry = new THREE.PlaneGeometry(.38, .155, detail ? 16 : 4, detail ? 8 : 2);
  cargoGeometry.rotateX(-Math.PI / 2);
  const positions = cargoGeometry.attributes.position;
  for (let vertex = 0; vertex < positions.count; vertex++) {
    const x = positions.getX(vertex), z = positions.getZ(vertex);
    positions.setY(vertex, .278 + .003 * Math.sin(x * 147 + z * 93) * Math.sin(x * 51 - z * 197));
  }
  cargoGeometry.computeVertexNormals();
  const cargo = new THREE.Mesh(cargoGeometry, cargoMaterial); cargo.name = 'receiving-cargo';
  cargo.receiveShadow = true; hold.add(cargo);
  for (const end of [-1, 1]) for (const fold of [-1, 1]) {
    const panel = beveledBox(hold, [.38, .081, .009], [0, .404, end * (.105 + fold * .008)], copper);
    panel.rotation.x = end * fold * .1;
    if (detail) for (const x of [-.135, -.045, .045, .135]) box(hold, [.011, .067, .008], [x, .404, end * (.123 + fold * .006)], deck);
  }
  batchDetails(hold);
}

function smoothVesselNormals(geometry) {
  // The library's fixed 0.01-unit weld grid is too coarse for this model.
  // Scale only a disposable normal source; rendered positions stay untouched.
  const source = geometry.clone();
  source.scale(1000, 1000, 1000);
  toCreasedNormals(source, Math.PI / 3);
  geometry.setAttribute('normal', source.getAttribute('normal').clone());
  source.dispose();
}


function vesselBridgeWindows(group, { cabin, glass, dark }, detail) {
  const shapes = [[.048, .066, .04, .058, .005], [.04, .058, .035, .052, .002]];
  const geometries = shapes.map(([width, height, insideWidth, insideHeight, depth]) => {
    const shape = new THREE.Shape();
    shape.moveTo(-width / 2, -height / 2); shape.lineTo(width / 2, -height / 2);
    shape.lineTo(width / 2, height / 2); shape.lineTo(-width / 2, height / 2); shape.closePath();
    const aperture = new THREE.Path();
    aperture.moveTo(-insideWidth / 2, -insideHeight / 2); aperture.lineTo(-insideWidth / 2, insideHeight / 2);
    aperture.lineTo(insideWidth / 2, insideHeight / 2); aperture.lineTo(insideWidth / 2, -insideHeight / 2); aperture.closePath();
    shape.holes.push(aperture);
    return new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, steps: 1 });
  });
  geometries.push(new THREE.PlaneGeometry(.035, .052));
  const poses = [-.18, -.12, -.06, 0, .06, .12, .18].map(x => ({ position: [x, .65, -.4545], rotation: 0 }));
  if (detail) for (const side of [-1, 1]) for (const z of [-.677, -.619, -.561, -.503])
    poses.push({ position: [side * .2355, .65, z], rotation: side * Math.PI / 2 });
  const assembly = new THREE.Group(); assembly.name = 'navigation-glazing'; group.add(assembly);
  [cabin, dark, glass].forEach((material, layer) => {
    const mesh = new THREE.InstancedMesh(geometries[layer], material, poses.length);
    mesh.name = ['bridge-window-frame', 'bridge-window-gasket', 'bridge-window-glass'][layer];
    mesh.castShadow = true; mesh.receiveShadow = true;
    poses.forEach((pose, index) => {
      const transform = new THREE.Object3D();
      transform.position.fromArray(pose.position); transform.rotation.y = pose.rotation;
      if (layer === 2) transform.translateZ(.001);
      transform.updateMatrix(); mesh.setMatrixAt(index, transform.matrix);
    });
    mesh.computeBoundingBox(); mesh.computeBoundingSphere(); assembly.add(mesh);
  });
}

export function vessel(color = '#244452', { detail = true, loading = false, profile } = {}) {
  if (profile !== undefined && !detail) throw new Error('Profiled vessels require detailed geometry.');
  const group = new THREE.Group();
  const surface = detail ? weatheredMaterial : material;
  const hull = surface(color, { roughness: .42, metalness: .35 }), deck = surface('#728181', { roughness: .78 }), cabin = surface('#d6d8cf', { roughness: .55 }),
    dark = material('#283941'), copper = surface('#97683e', { metalness: .4, roughness: .45 }),
    glass = material('#8ab4bd', { roughness: .25, metalness: .25 });
  const outline = new THREE.Shape(vesselOutline().map(([x, z]) => new THREE.Vector2(x, z)));
  const geometry = new THREE.ExtrudeGeometry(outline, { depth: .22, bevelEnabled: true, bevelSize: VESSEL_BEVEL, bevelThickness: .045, bevelSegments: detail ? 4 : 2, steps: 1 });
  geometry.rotateX(-Math.PI / 2);
  geometry.rotateY(Math.PI);
  smoothVesselNormals(geometry);
  const mesh = new THREE.Mesh(geometry, hull); mesh.castShadow = true; group.add(mesh);
  if (loading) receivingDeck(group, detail, { deck, copper });
  else beveledBox(group, [.54, .06, 1.45], [0, .28, -.02], deck);
  beveledBox(group, [.48, .16, .41], [0, .39, -.59], cabin);
  beveledBox(group, [.4, .13, .33], [0, .53, -.6], cabin);
  beveledBox(group, [.47, .11, .27], [0, .65, -.59], cabin);
  box(group, [.51, .025, .33], [0, .712, -.58], cabin);
  vesselBridgeWindows(group, { cabin, glass, dark }, detail);
  for (const x of [-.18, -.12, -.06, 0, .06, .12, .18]) {

    box(group, [.033, .025, .008], [x, .46, -.402], dark);
  }
  for (let i = 0; i < 4; i++) {
    if (loading && i === 1) continue;
    box(group, [.44, .06, .19], [0, .32, -.27 + i * .24], dark);
    beveledBox(group, [.4, .025, .165], [0, .364, -.27 + i * .24], copper);
  }
  for (const side of [-1, 1]) {
    box(group, [.012, .012, 1.36], [side * .255, .34, -.01], deck);
    for (let section = 0; section < 8; section++) box(group, [.014, .06, .014], [side * .255, .315, -.6 + section * .16], deck);
  }
  cylinder(group, .025, .8, [0, .72, -.65], dark, 8);
  if (detail) {
  const waterline = new THREE.Mesh(geometry.clone(), material('#713c31', { roughness: .67 }));
  waterline.scale.set(1.008, .22, 1.008); waterline.position.y = VESSEL_BOOTSTRIPE_Y; group.add(waterline);
  const foredeck = new THREE.Shape();
  foredeck.moveTo(-.29, .67); foredeck.lineTo(.29, .67);
  foredeck.quadraticCurveTo(.22, 1.02, 0, 1.16);
  foredeck.quadraticCurveTo(-.22, 1.02, -.29, .67);
  const foreGeometry = new THREE.ExtrudeGeometry(foredeck, { depth: .055, bevelEnabled: true, bevelSize: .012, bevelThickness: .012, bevelSegments: 2, steps: 1 });
  foreGeometry.rotateX(-Math.PI / 2); foreGeometry.rotateY(Math.PI); foreGeometry.translate(0, .275, 0);
  const forecastle = new THREE.Mesh(foreGeometry, deck); forecastle.castShadow = true; forecastle.receiveShadow = true; group.add(forecastle);
  for (const z of [-.2, .28, .7]) {
    cylinder(group, .05, .11, [0, .395, z], deck, 12);
    cylinder(group, .025, .43, [0, .66, z], copper, 10);
    const tip = [.23, .69, z + .17];
    beam(group, [0, .82, z], tip, .011, copper);
    beam(group, [0, .89, z], tip, .008, copper);
    for (let section = 0; section < 4; section++) {
      const t = section / 4, u = (section + 1) / 4;
      beam(group, [.23 * t, .89 - .2 * t, z + .17 * t], [.23 * u, .82 - .13 * u, z + .17 * u], .004, dark);
    }
    beam(group, [0, .9, z], tip, .003, dark);
    beam(group, tip, [.23, .4, z + .17], .003, dark);
  }
  for (const side of [-1, 1]) {

    for (let hold = 0; hold < 4; hold++) if (!loading || hold !== 1) box(group, [.024, .07, .19], [side * .22, .345, -.27 + hold * .24], deck);
    for (let porthole = 0; porthole < 4; porthole++) box(group, [.01, .027, .029], [side * .225, .44, -.7 + porthole * .073], dark);
    for (let panel = 0; panel < 10; panel++) box(group, [.008, .075, .003], [side * .326, .155, -.13 + panel * .067], dark);
    cylinder(group, .036, .045, [side * .16, .32, .84], dark, 12);
    box(group, [.085, .018, .07], [side * .16, .351, .84], deck);
    box(group, [.08, .018, .32], [side * .265, .598, -.6], deck);
    for (const z of [-.73, -.6, -.47]) beam(group, [side * .3, .6, z], [side * .3, .65, z], .004, deck);
    beam(group, [side * .3, .65, -.73], [side * .3, .65, -.47], .004, deck);
    box(group, [.009, .008, 1.37], [side * .255, .375, -.015], deck);
    for (let rung = 0; rung < 7; rung++) box(group, [.08, .008, .018], [side * .25, .325 + rung * .034, -.79 + rung * .025], paleMetal());
    const boat = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 6), copper);
    boat.scale.set(.045, .035, .115); boat.position.set(side * .27, .48, -.7); boat.castShadow = true; group.add(boat);
    for (const z of [-.8, -.6]) beam(group, [side * .24, .44, z], [side * .3, .55, z], .006, deck);
  }
  box(group, [.16, .012, .19], [0, .338, .94], dark);
  for (const x of [-.065, .065]) cylinder(group, .014, .045, [x, .367, .94], copper, 8);
  for (const y of [.395, .54]) box(group, [.45, .012, .018], [0, y, -.407], deck);
  cylinder(group, .043, .19, [.12, .69, -.68], copper, 12);
  cylinder(group, .047, .035, [.12, .79, -.68], dark, 12);
  box(group, [.16, .013, .013], [0, 1.08, -.65], paleMetal());
  }
  refineHeroVessel(group, { detail, loading });
  batchDetails(group);
  group.scale.fromArray(VESSEL_MODEL_SCALE); group.position.y = VESSEL_MODEL_LIFT;
  const model = new THREE.Group(); model.add(group);
  return profile === undefined ? model : applyVesselProfile(model, profile);
}
const paleMetal = () => material('#b0c2c4', { roughness: .38, metalness: .55 });
function bulkLoader(group, berth, { pale, metal, copper, dark }, detail, vesselDetail = detail) {
  for (const x of [.66, .94]) for (const z of [.17, .49]) {
    beam(group, [x, .15, z], [x, 1.49, z], .019, metal);
    beam(group, [.66, .24, z], [.94, 1.35, z], .008, copper);
  }
  cylinder(group, .17, .13, [.8, 1.49, .34], metal, detail ? 32 : 12);
  berth.updateMatrix(); berth.children[0].updateMatrix();
  const hatch = vector(vesselWorkingFrame(vesselDetail).receivingHatch)
    .applyMatrix4(berth.children[0].matrix).applyMatrix4(berth.matrix);
  const outletBottom = hatch.y + .12, outletTop = .87, end = [hatch.x, outletTop, hatch.z];
  group.add(conveyorGalleries(THREE, [
    { from: [-1.02, .36, -.02], to: [.8, .36, -.02], width: .075 },
    { from: [.8, .36, -.02], to: [.8, 1.44, .37], width: .085 },
    { from: [.8, 1.56, .34], to: end, width: .085 },
  ], { detail }));
  beam(group, [.8, 1.56, .34], [.8, 1.96, .35], .014, metal);
  beam(group, [.8, 1.96, .35], [hatch.x, .96, hatch.z], .005, dark);
  const discharge = cylinder(group, .026, outletTop - outletBottom, [hatch.x, (outletBottom + outletTop) / 2, hatch.z], metal, detail ? 24 : 12);
  discharge.name = 'bulk-discharge';
  for (let section = 0; section <= 7; section++) {
    cylinder(group, .030, .008, [hatch.x, THREE.MathUtils.lerp(outletBottom, outletTop, section / 7), hatch.z], dark, 12);
  }
  group.userData.bulkTransfer = { hatch: hatch.toArray(), outlet: [hatch.x, outletBottom, hatch.z], boomEnd: end };
  if (detail) {
    for (const z of [.13, .65]) box(group, [2.1, .008, .017], [-.09, .154, z], copper);
    for (let i = 0; i < 9; i++) box(group, [.08, .007, .014], [-.94 + i * .23, .156, .4], pale);
  }
}
export function portModel(port, placement, { detail = true, vesselDetail = detail } = {}) {
  placement = { ...placement, scale: placement.scale * portSpatialProfile(port.id).localScale };
  const profile = portProfile(port.id), isBulk = profile.kind === 'bulk';
  const surface = detail ? weatheredMaterial : (color, { scale, strength, ...properties } = {}) => material(color, properties);
  const group = new THREE.Group(), stone = surface('#9b9686', { roughness: .9, scale: 35, strength: .12 }), pale = surface('#b6b8b1', { roughness: .62, strength: .1 }),
    metal = isBulk || detail ? surface('#536b76', { roughness: .37, metalness: .6 }) : null,
    copper = surface('#b18046', { roughness: .4, metalness: .45 }), dark = material('#263f4a', { roughness: .48 });
  group.position.set(...port.position); group.position.y = .055;
  group.rotation.y = placement.rotation;
  group.userData.entityId = port.id;
  group.userData.siteComposition = { portId: profile.portId, kind: profile.kind, identity: profile.identity, illustrative: true };
  const scale = placement.scale;
  group.scale.setScalar(scale);
  const top = .055 + .14 * scale, bottom = -.18;
  beveledBox(group, [3.6, (top - bottom) / scale, 1.85], [0, ((top + bottom) / 2 - .055) / scale, 0], stone).name = 'main-quay';
  beveledBox(group, [3.1, (top - bottom) / scale, .58], [0, ((top + bottom) / 2 - .055) / scale, 1.21], stone).name = 'working-quay';
  for (const x of [-1.52, 1.52]) box(group, [.045, .025, 1.3], [x, .22, -.06], pale);
  box(group, [3.2, .006, .15], [0, .145, -.11], dark);
  for (let lane = 0; lane < 10; lane++) box(group, [.14, .004, .014], [-1.42 + lane * .31, .151, -.11], pale);
  box(group, [3.35, .012, .035], [0, .153, .8], copper);
  const site = isBulk ? bulkTerminalSite(THREE, profile, {
    detail, materialFactory: ({ color, ...properties }) => surface(color, properties),
  }) : containerTerminalSite(THREE, profile, { detail });
  site.userData.sitePortId = port.id; group.add(site);
  const berthProfile = vesselProfileForPort(port.id).id;
  const berth = vessel(undefined, { detail: vesselDetail, loading: isBulk, profile: vesselDetail ? berthProfile : undefined });
  if (!vesselDetail) {
    const contract = vesselProfileContract(berthProfile);
    berth.children[0].scale.fromArray(contract.modelScale);
    berth.children[0].position.y = contract.modelLift;
    berth.userData.vesselProfile = {
      profileId: contract.profileId, illustrative: true, qualification: contract.qualification, detail: false,
      modelScale: contract.modelScale, modelLift: contract.modelLift,
    };
  }
  berth.position.set(placement.berth[0], (WATER_LEVEL - VESSEL_DRAFT * scale - group.position.y) / scale, placement.berth[1]);
  berth.rotation.y = placement.boatRotation; group.add(berth);
  if (isBulk) bulkLoader(group, berth, { pale, metal, copper, dark }, detail, vesselDetail);
  if (['port-sines', 'port-barcelona', 'port-tangier', 'port-odesa'].includes(port.id))
    group.add(portLandmarks(THREE, port.id, { detail }));
  const ring = new THREE.Mesh(new THREE.TorusGeometry(.65, .033, 8, 48), new THREE.MeshBasicMaterial({ color: '#55b8f0' }));
  ring.rotation.x = -Math.PI / 2; ring.position.set(0, .21, 0); group.add(ring);
  group.userData.ring = ring;
  group.userData.berth = berth;
  batchDetails(berthDetail(group, berth, vesselDetail), { named: true });
  if (detail) {
  const lighting = [-1.52, -.55, .55, 1.52].map(x => ({
    kind: 'road', position: [x, .14, -.84], height: .5825, rotation: isBulk ? (x < 0 ? Math.PI / 2 : -Math.PI / 2) : 0,
  }));
  if (isBulk) for (const x of [-1.63, 1.6]) lighting.push({ kind: 'apron', position: [x, .14, .65], height: .75, rotation: Math.PI });
  group.add(industrialLights(THREE, lighting));
  for (let joint = 0; joint < 14; joint++) box(group, [.007, .004, .44], [-1.48 + joint * .225, .142, 1.25], dark);
  for (const x of [-1.7, 1.7]) {
    for (let section = 0; section < 9; section++) cylinder(group, .006, .19, [x, .24, -.78 + section * .17], metal, 6);
    box(group, [.009, .009, 1.36], [x, .34, -.1], metal);
  }
  }
  batchDetails(group);
  return group;
}
function terrain(data, detail) {
  const { positions, indices, coast: walls } = data;
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setIndex(new THREE.BufferAttribute(indices, 1)); geometry.computeVertexNormals();
  const mat = detail ? atlasTerrainMaterial(THREE, SURFACE_NOISE, undefined, detail) : atlasTerrainMaterial(THREE, SURFACE_NOISE, regionalElevation);
  const mesh = new THREE.Mesh(geometry, mat);
  // The regional shadow atlas cannot resolve these exaggerated slopes without
  // broad self-shadow blobs. Keep geometric lighting and real port contact shadows.
  mesh.receiveShadow = true; mesh.castShadow = false;
  const coastGeometry = new THREE.BufferGeometry();
  coastGeometry.setAttribute('position', new THREE.BufferAttribute(walls, 3)); coastGeometry.computeVertexNormals();
  const coast = new THREE.Mesh(coastGeometry, material('#7c755f', { side: THREE.DoubleSide })); coast.receiveShadow = true;
  const group = new THREE.Group(); group.add(mesh, coast); return group;
}
export const SURFACE_NOISE = `
float surfaceHash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * .1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
float surfaceNoise(vec2 p) {
  vec2 cell = floor(p), f = fract(p);
  f = f * f * f * (f * (f * 6. - 15.) + 10.);
  return mix(mix(surfaceHash(cell), surfaceHash(cell + vec2(1., 0.)), f.x),
    mix(surfaceHash(cell + vec2(0., 1.)), surfaceHash(cell + vec2(1.)), f.x), f.y);
}
float surfaceFbm(vec2 p) {
  mat2 turn = mat2(.8, -.6, .6, .8);
  float value = 0., amplitude = .56;
  for (int i = 0; i < 2; i++) {
    value += amplitude * surfaceNoise(p);
    p = turn * p * 2.03 + vec2(13.1, 7.7); amplitude *= .48;
  }
  return value;
}
vec2 surfaceGradient(vec2 p) {
  mat2 turn = mat2(.8, -.6, .6, .8), transform = mat2(1.);
  vec2 gradient = vec2(0.);
  float amplitude = .56;
  for (int i = 0; i < 1; i++) {
    vec2 cell = floor(p), f = fract(p);
    vec2 u = f * f * f * (f * (f * 6. - 15.) + 10.);
    vec2 du = 30. * f * f * (f - 1.) * (f - 1.);
    float a = surfaceHash(cell), b = surfaceHash(cell + vec2(1., 0.));
    float c = surfaceHash(cell + vec2(0., 1.)), d = surfaceHash(cell + vec2(1.));
    vec2 slope = du * vec2(mix(b - a, d - c, u.y), mix(c - a, d - b, u.x));
    float filterWeight = 1. - smoothstep(.4, 1.2, length(fwidth(p)));
    gradient += amplitude * transpose(transform) * slope * filterWeight;
    p = turn * p * 2.03 + vec2(13.1, 7.7); transform = turn * transform * 2.03; amplitude *= .48;
  }
  return gradient;
}`;
export function ocean(surfaceScale = 1, { regional = false, detail } = {}) {
  const geometry = new THREE.PlaneGeometry(420, 300); geometry.rotateX(-Math.PI / 2);
  const time = { value: 0 };
  const mat = waterSurfaceMaterial(THREE, SURFACE_NOISE, { surfaceScale, time, regional, ...(detail ? { detail } : {}) });
  const mesh = new THREE.Mesh(geometry, mat);
  mesh.position.y = WATER_LEVEL; mesh.receiveShadow = true; mesh.userData.time = time; return mesh;
}
export function studioEnvironment(renderer) {
  const width = 128, height = 64, pixels = new Float32Array(width * height * 4);
  const sky = new THREE.Color('#7da6b5'), horizon = new THREE.Color('#bdd1d4'), ground = new THREE.Color('#768c91');
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const elevation = Math.cos(Math.PI * (y + .5) / height);
    const color = horizon.clone().lerp(elevation > 0 ? sky : ground, Math.abs(elevation));
    const light = 1 + .75 * Math.exp(-(((x / width - .18) / .11) ** 2 + ((y / height - .3) / .16) ** 2));
    const index = (y * width + x) * 4;
    pixels[index] = color.r * light; pixels[index + 1] = color.g * light; pixels[index + 2] = color.b * light; pixels[index + 3] = 1;
  }
  const texture = new THREE.DataTexture(pixels, width, height, THREE.RGBAFormat, THREE.FloatType);
  texture.mapping = THREE.EquirectangularReflectionMapping; texture.needsUpdate = true;
  const generator = new THREE.PMREMGenerator(renderer), target = generator.fromEquirectangular(texture);
  texture.dispose(); generator.dispose(); return target;
}

export class SpatialViewport {
  constructor(canvas, source, land, terrainData, { select, cameraChanged, labelsChanged, reducedMotion, presentationPaused = () => false }, waterways, terrainDetail = null) {
    this.canvas = canvas; this.source = source; this.callbacks = { select, cameraChanged, labelsChanged, reducedMotion, presentationPaused };
    this.scene = new THREE.Scene(); this.scene.background = new THREE.Color('#0a2639');
    // Restrained maritime aerial perspective: distant relief softens toward a pale haze.
    this.scene.fog = new THREE.Fog('#3c5262', 95, 255);
    this.camera = new THREE.PerspectiveCamera(45, 1, .1, 420);
    this.target = new THREE.Vector3();
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.available = true;
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping; this.renderer.toneMappingExposure = 1;
    this.renderer.shadowMap.enabled = true; this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.environment = studioEnvironment(this.renderer); this.scene.environment = this.environment.texture; this.scene.environmentIntensity = .32;
    this.scene.add(new THREE.HemisphereLight('#cfe1ee', '#8a8f78', .55));
    const sun = new THREE.DirectionalLight('#ffe6c2', 3.3); sun.position.set(-50, 38, -35);
    sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -70, right: 70, top: 40, bottom: -40, near: 1, far: 180 });
    sun.shadow.bias = -.00015; sun.shadow.normalBias = .012; sun.shadow.radius = 2.5; this.scene.add(sun, sun.target);
    this.sun = sun; this.sunDirection = sun.position.clone().normalize();
    const placements = source.ports.map(port => portPlacement(port, land.polygons));
    let detail;
    if (terrainDetail) {
      const texture = new THREE.Texture(terrainDetail.image);
      Object.assign(texture, { flipY: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter,
        magFilter: THREE.LinearFilter, colorSpace: THREE.NoColorSpace,
        anisotropy: Math.min(8, this.renderer.capabilities.getMaxAnisotropy()) });
      texture.needsUpdate = true; this.terrainDetail = texture;
      detail = { texture, bounds: terrainDetail.bounds };
    }
    this.sea = ocean(3, { regional: true, detail }); this.land = terrain(terrainData, detail); this.scene.add(this.sea, this.land);
    this.clouds = atmosphereClouds(THREE, SURFACE_NOISE, { time: this.sea.userData.time }); this.scene.add(this.clouds);
    this.ports = source.ports.map((port, index) => portModel(port, placements[index], { detail: false })); this.scene.add(...this.ports);
    this.routes = new THREE.Group(); this.scene.add(this.routes); this.curves = new Map();
    this.scene.updateMatrixWorld(true);
    this.portBounds = this.ports.map(port => new THREE.Box3().setFromObject(port));
    this.portLevels = this.ports.map(coarse => ({ coarse, detail: null, tier: 'coarse' }));
    const lookup = id => {
      const port = this.ports.find(port => port.userData.entityId === id);
      return port ? port.userData.berth.getWorldPosition(new THREE.Vector3()).toArray() : source.routeWaypoints.find(point => point.id === id)?.position;
    };
    for (const route of source.routes) {
      if (route.id === 'route-034') continue;
      const passage = waterways.passages.find(passage => passage.via.every(id => (route.via ?? []).includes(id)));
      const routeHeight = WATER_LEVEL + .012;
      const via = passage ? passage.path.map(point => pointToWorld(point, routeHeight)) : (route.via ?? []).map(id => vector(lookup(id)).setY(routeHeight));
      const points = route.id === 'route-026'
        ? [vector(lookup(route.from)).setY(routeHeight), ...via,
          ...[[12, 36.6], [8, 37.7], [5, 39]].map(point => pointToWorld(point, routeHeight)), vector(lookup(route.to)).setY(routeHeight)]
        : [vector(lookup(route.from)).setY(routeHeight), ...[[-6.5, 35.8], [-9, 36.5], [-9.15, 37.3]].map(point => pointToWorld(point, routeHeight)), vector(lookup(route.to)).setY(routeHeight)];
      const curve = new THREE.CurvePath();
      for (let i = 0; i < points.length - 1; i++) curve.add(new THREE.LineCurve3(points[i], points[i + 1]));
      this.curves.set(route.id, curve);
      const line = new Line2(new LineGeometry().setFromPoints(curve.getPoints(120)),
        new LineMaterial({ color: route.id === 'route-026' ? '#d99858' : '#55b8f0', linewidth: 3.5,
          dashed: true, dashSize: .55, gapSize: .32, alphaToCoverage: true, depthWrite: false }));
      const directions = new THREE.Group();
      const arrow = new THREE.BufferGeometry();
      arrow.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, .45, -.27, 0, -.35, 0, 0, -.14, .27, 0, -.35], 3));
      arrow.setIndex([0, 1, 2, 0, 2, 3]);
      const arrowMaterial = new THREE.MeshBasicMaterial({ color: '#d99858', side: THREE.DoubleSide, depthWrite: false });
      for (const t of [.22, .47, .72]) {
        const marker = new THREE.Mesh(arrow, arrowMaterial), tangent = curve.getTangent(t);
        marker.position.copy(curve.getPoint(t)); marker.position.y += .003;
        marker.rotation.y = Math.atan2(tangent.x, tangent.z); directions.add(marker);
      }
      directions.visible = false; line.add(directions); line.userData.directionMarkers = directions;
      line.computeLineDistances(); line.userData.routeId = route.id; this.routes.add(line);
    }
    this.ship = new THREE.Group(); this.ship.scale.setScalar(1.25); this.ship.userData.entityId = 'shipment-026'; this.scene.add(this.ship);
    this.shipBody = vessel('#3d5d66', { profile: vesselProfileForShipment('shipment-026').id }); this.ship.add(this.shipBody);
    this.halo = new THREE.Mesh(new THREE.TorusGeometry(.72, .035, 8, 48), new THREE.MeshBasicMaterial({ color: '#d99858' }));
    this.halo.rotation.x = Math.PI / 2; this.halo.position.y = .36; this.ship.add(this.halo);
    this.ship.visible = false;
    this.metrics = { renderCount: 0, intervals: [], renders: [], raycasts: [], inputs: [], transitions: [], interruptions: [], listeners: 0,
      rendererDisposed: false, geometryDisposed: 0, materialDisposed: 0, rafActive: false, portModels: placements,
      portDetail: { allocations: 0, switches: 0, ports: [] } };
    const gl = this.renderer.getContext(), info = gl.getExtension('WEBGL_debug_renderer_info');
    this.backend = info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
    this.listeners = []; this.paused = true; this.visible = true; this.disposed = false; this.time = 0;
    this.setPose(source.cameraConventions.presets.overview);
    this.listen(canvas, 'contextmenu', event => event.preventDefault());
    this.listen(canvas, 'pointerdown', event => {
      if (event.button !== 0 && event.button !== 2) return;
      this.interrupt(event); this.drag = { x: event.clientX, y: event.clientY, distance: 0, button: event.button };
      canvas.setPointerCapture(event.pointerId); this.metrics.inputs.push({ type: 'pointerdown', button: event.button, x: event.clientX, y: event.clientY, at: performance.now() });
    });
    this.listen(canvas, 'pointermove', event => {
      if (!this.drag) return;
      const dx = event.clientX - this.drag.x, dy = event.clientY - this.drag.y;
      this.drag.distance += Math.hypot(dx, dy); this.drag.x = event.clientX; this.drag.y = event.clientY;
      if (this.drag.button === 2) {
        const right = new THREE.Vector3().setFromMatrixColumn(this.camera.matrix, 0);
        const forward = new THREE.Vector3().setFromMatrixColumn(this.camera.matrix, 1); forward.y = 0; forward.normalize();
        const offset = right.multiplyScalar(-dx * .035 / this.camera.zoom).add(forward.multiplyScalar(dy * .035 / this.camera.zoom));
        this.target.add(offset); this.camera.position.add(offset);
      } else {
        const spherical = new THREE.Spherical().setFromVector3(this.camera.position.clone().sub(this.target));
        spherical.theta -= dx * .005; spherical.phi = THREE.MathUtils.clamp(spherical.phi + dy * .004, 25 * Math.PI / 180, 70 * Math.PI / 180);
        this.camera.position.copy(this.target).add(new THREE.Vector3().setFromSpherical(spherical));
      }
      this.camera.lookAt(this.target); this.callbacks.cameraChanged(this.pose()); this.invalidate();
    });
    this.listen(canvas, 'pointerup', event => {
      if (this.drag?.distance < 5 && event.button === 0) this.pick(event.clientX, event.clientY);
      this.drag = null;
      if (canvas.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId);
    });
    this.listen(canvas, 'pointercancel', () => { this.drag = null; });
    this.listen(canvas, 'wheel', event => {
      event.preventDefault(); this.interrupt(event);
      this.camera.zoom = THREE.MathUtils.clamp(this.camera.zoom * Math.exp(-event.deltaY * .001), .7, 3);
      this.camera.updateProjectionMatrix(); this.callbacks.cameraChanged(this.pose());
      this.metrics.inputs.push({ type: 'wheel', delta: event.deltaY, at: performance.now() }); this.invalidate();
    }, { passive: false });
    this.resizeObserver = new ResizeObserver(() => this.resize()); this.resizeObserver.observe(canvas.parentElement);
    this.listen(document, 'visibilitychange', () => { this.lastRAF = null; this.invalidate(); });
    this.resize(); this.invalidate();
  }
  listen(target, name, callback, options) {
    target.addEventListener(name, callback, options); this.listeners.push(() => target.removeEventListener(name, callback, options)); this.metrics.listeners++;
  }
  resize() {
    const { width, height } = this.canvas.parentElement.getBoundingClientRect();
    if (width < 1 || height < 1 || this.disposed) return;
    if (this.viewportSize?.width === width && this.viewportSize.height === height) return;
    this.viewportSize = { width, height };
    this.renderer.setSize(width, height, false); this.camera.aspect = width / height; this.camera.updateProjectionMatrix(); this.invalidate();
    this.presentationFraming();
  }
  presentationFraming() {
    if (this.flight && this.viewportSize) {
      const { width, height } = this.viewportSize;
      this.camera.setViewOffset(width, height, width > 700 ? -width * .23 : 0, 0, width, height);
    } else this.camera.clearViewOffset();
  }
  setPresentationFlight(profile) {
    if (profile?.id === this.flight?.id) return;
    // Each scene starts moving from the current view and settles into its resting shot; ambient time carries over.
    this.flight = profile ? { ...profile, from: this.pose(), elapsed: 0, ambient: this.flight?.ambient ?? 0, settled: false } : null;
    this.metrics.presentationShadow = null;
    // Separate near-sea-level land from water without changing either geometry.
    this.land.traverse(object => {
      if (!object.isMesh) return;
      object.material.polygonOffset = Boolean(profile);
      object.material.polygonOffsetFactor = profile ? -1 : 0;
      object.material.polygonOffsetUnits = profile ? -1 : 0;
    });
    this.transition = null; this.lastRAF = null; this.lastFlightRender = null; this.presentationFraming();
    if (profile && this.callbacks.reducedMotion()) { this.setPose(profile.pose, false); this.flight.settled = true; }
    else this.invalidate();
  }
  pose() { return { position: this.camera.position.toArray(), target: this.target.toArray(), zoom: this.camera.zoom }; }
  // Illustrative demand beacons (customer sites) and supply arcs for the opportunity radar.
  setGrowthOverlay(data) {
    const key = data ? JSON.stringify(data) : '';
    if (key === this.growthKey) return;
    this.growthKey = key;
    if (this.growthOverlay) {
      this.scene.remove(this.growthOverlay);
      const released = disposeModelResources(this.growthOverlay);
      this.metrics.geometryDisposed += released.geometryDisposed; this.metrics.materialDisposed += released.materialDisposed;
      this.growthOverlay = null;
    }
    if (!data) { this.invalidate(); return; }
    const group = new THREE.Group(); group.name = 'growth-overlay';
    const colors = { signal: '#55b8f0', active: '#f2a04a', opportunity: '#70c8ae', declined: '#6f7f88', needs: '#f2a04a' };
    const ground = (lon, lat) => {
      const point = pointToWorld([lon, lat], 60), ray = new THREE.Raycaster(point, new THREE.Vector3(0, -1, 0), 0, 120);
      const hit = ray.intersectObject(this.land, true)[0];
      return new THREE.Vector3(point.x, Math.max(hit?.point.y ?? WATER_LEVEL, WATER_LEVEL) + .02, point.z);
    };
    for (const marker of data.markers) {
      const base = ground(marker.lon, marker.lat), color = colors[marker.status] ?? colors.signal;
      const height = .9 + Math.min(2.2, Math.sqrt(marker.tonnes / 1000) * .55), dim = marker.status === 'declined';
      const beam = new THREE.Mesh(new THREE.CylinderGeometry(.07, .11, height, 12, 1, true),
        new THREE.MeshBasicMaterial({ color, transparent: true, opacity: dim ? .35 : .82, depthWrite: false }));
      beam.position.copy(base).setY(base.y + height / 2);
      const cap = new THREE.Mesh(new THREE.SphereGeometry(dim ? .13 : .2, 16, 12), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: dim ? .5 : 1 }));
      cap.position.copy(base).setY(base.y + height);
      const ring = new THREE.Mesh(new THREE.RingGeometry(.28, .42, 40), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: dim ? .25 : .7, side: THREE.DoubleSide, depthWrite: false }));
      ring.rotation.x = -Math.PI / 2; ring.position.copy(base).setY(base.y + .03);
      ring.userData.pulse = ['active', 'opportunity'].includes(marker.status);
      const beacon = new THREE.Group(); beacon.add(beam, cap, ring); beacon.userData.signalId = marker.id; group.add(beacon);
    }
    for (const arc of data.arcs) {
      const from = ground(...arc.from), to = ground(...arc.to), distance = from.distanceTo(to);
      const middle = from.clone().lerp(to, .5).setY(Math.max(from.y, to.y) + 1.2 + distance * .22);
      const curve = new THREE.QuadraticBezierCurve3(from, middle, to);
      const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 64, .06, 8, false),
        new THREE.MeshBasicMaterial({ color: '#d99858', transparent: true, opacity: .85, depthWrite: false }));
      tube.userData.arcId = arc.id; group.add(tube);
    }
    this.growthOverlay = group; this.scene.add(group); this.invalidate();
  }
  interrupt(event) {
    if (!this.transition) return;
    const before = this.pose(), { started, to } = this.transition;
    this.transition = null;
    this.metrics.interruptions.push({ input: event.type, inputAt: event.timeStamp, started, cancelledAt: performance.now(), before, cancelledTarget: to });
  }
  portAnchor(id, local = [0, .17, 0]) {
    const port = this.ports.find(item => item.userData.entityId === id);
    if (!port) throw new Error(`Unknown spatial port ${id}`);
    return port.localToWorld(new THREE.Vector3(...local)).toArray();
  }
  portViewAnchor(id) {
    const index = this.source.ports.findIndex(port => port.id === id);
    if (index < 0) throw new Error(`Unknown spatial port ${id}`);
    const sphere = this.portBounds[index].getBoundingSphere(new THREE.Sphere());
    return { target: sphere.center.toArray(), radius: sphere.radius };
  }
  projectBounds(bounds) {
    const points = [];
    for (const x of [bounds.min.x, bounds.max.x]) for (const y of [bounds.min.y, bounds.max.y]) for (const z of [bounds.min.z, bounds.max.z]) {
      points.push(new THREE.Vector3(x, y, z).project(this.camera));
    }
    if (points.some(point => point.z < -1 || point.z > 1)) return null;
    const rect = this.canvas.getBoundingClientRect();
    const xs = points.map(point => rect.left + (point.x + 1) * rect.width / 2);
    const ys = points.map(point => rect.top + (1 - point.y) * rect.height / 2);
    return { left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys) };
  }
  setPose(pose, animated = false) {
    if (animated && !this.callbacks.reducedMotion()) {
      this.transition = { from: this.pose(), to: structuredClone(pose), started: performance.now(), renders: this.metrics.renderCount };
      this.invalidate(); return;
    }
    this.transition = null; this.camera.position.fromArray(pose.position); this.target.fromArray(pose.target);
    this.camera.zoom = pose.zoom; this.camera.lookAt(this.target); this.camera.updateProjectionMatrix();
    this.callbacks.cameraChanged(this.pose()); this.invalidate();
  }
  pick(x, y) {
    const rect = this.canvas.getBoundingClientRect(), ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2((x - rect.left) / rect.width * 2 - 1, -(y - rect.top) / rect.height * 2 + 1), this.camera);
    const hit = ray.intersectObjects([...this.ports, ...(this.ship.visible ? [this.ship] : []), this.sea, this.land], true)[0];
    if (!hit) return;
    let entity = hit.object;
    while (!entity.userData.entityId && entity.parent) entity = entity.parent;
    const entityId = entity.userData.entityId;
    if (!entityId) return;
    this.metrics.raycasts.push({ entityId, triangle: hit.faceIndex, point: hit.point.toArray(), distance: hit.distance, input: { x, y }, at: performance.now() });
    this.callbacks.select(entityId, 'raycast');
  }
  project(position) {
    const p = vector(position).project(this.camera), rect = this.canvas.getBoundingClientRect();
    return { x: (p.x + 1) / 2 * rect.width + rect.left, y: (1 - p.y) / 2 * rect.height + rect.top, visible: p.z > -1 && p.z < 1 };
  }
  setSelection(id) {
    const { shipment } = entityContext(this.source, id), route = this.source.routes.find(item => item.id === shipment?.routeId);
    for (const levels of this.portLevels) for (const port of [levels.coarse, levels.detail].filter(Boolean))
      port.userData.ring.material.color.set(port.userData.entityId === id || id?.startsWith('installation-') && port.userData.entityId === route?.from ? '#d99858' : '#55b8f0');
    for (const route of this.routes.children) {
      const selected = !shipment || route.userData.routeId === shipment.routeId;
      route.material.color.set(selected ? '#d99858' : '#55b8f0');
      route.material.linewidth = selected ? 3.5 : 1.5;
      route.userData.directionMarkers.visible = Boolean(shipment) && selected;
    }
    this.invalidate();
  }
  canSimulate(id) {
    const context = entityContext(this.source, id), ship = context.shipment ?? (context.linkedShipments.length === 1 ? context.linkedShipments[0] : null);
    return Boolean(ship && this.curves.has(ship.routeId));
  }
  setContext({ mode, timeline, paused, time, layer, selectedId }) {
    const context = entityContext(this.source, selectedId), ship = context.shipment ?? (context.linkedShipments.length === 1 ? context.linkedShipments[0] : null);
    if (ship && this.shipBody.userData.vesselProfile.profileId !== vesselProfileForShipment(ship.id).id) {
      const body = vessel('#3d5d66', { profile: vesselProfileForShipment(ship.id).id });
      this.ship.remove(this.shipBody);
      const released = disposeModelResources(this.shipBody);
      this.metrics.geometryDisposed += released.geometryDisposed; this.metrics.materialDisposed += released.materialDisposed;
      this.shipBody = body; this.ship.add(body);
    }
    this.simulationCurve = ship ? this.curves.get(ship.routeId) : null;
    this.ship.userData.entityId = ship?.id ?? null;
    this.time = time; this.paused = paused;
    const rehearsal = timeline === 'simulation' && Boolean(this.simulationCurve);
    this.routes.visible = mode === 'work' && (layer === 'trade' || rehearsal);
    for (const route of this.routes.children) route.visible = layer === 'trade' || rehearsal && route.userData.routeId === ship.routeId;
    this.ship.visible = mode === 'work' && timeline === 'simulation' && Boolean(this.simulationCurve); this.invalidate();
  }
  setVisible(visible) { this.visible = visible; if (!visible && this.raf) { cancelAnimationFrame(this.raf); this.raf = null; this.metrics.rafActive = false; } else if (visible) this.invalidate(); }
  invalidate() {
    if (this.disposed || !this.visible || this.raf) return;
    this.raf = requestAnimationFrame(now => this.render(now)); this.metrics.rafActive = true;
  }
  updatePortDetail(reset = false) {
    if (!this.visible) return;
    this.camera.updateMatrixWorld();
    const width = this.canvas.width, height = this.canvas.height;
    if (!width || !height) return;
    this.metrics.portDetail.ports = this.portLevels.map((levels, index) => {
      const pixels = projectedBoundsPixels(THREE, this.portBounds[index], this.camera, width, height);
      const tier = screenDetailTier(pixels, reset ? 'coarse' : levels.tier);
      if (tier !== levels.tier) {
        if (tier === 'detail' && !levels.detail) {
          levels.detail = portModel(this.source.ports[index], this.metrics.portModels[index], { detail: true, vesselDetail: true });
          levels.detail.userData.ring.material.color.copy(levels.coarse.userData.ring.material.color);
          this.scene.add(levels.detail); this.metrics.portDetail.allocations++;
        }
        levels.coarse.visible = tier === 'coarse';
        if (levels.detail) levels.detail.visible = tier === 'detail';
        this.ports[index] = levels[tier]; levels.tier = tier; this.metrics.portDetail.switches++;
      }
      return { id: this.source.ports[index].id, pixels, tier };
    });
  }
  render(now) {
    this.raf = null; this.metrics.rafActive = false;
    if (this.disposed || !this.visible || document.hidden) { this.lastRAF = null; return; }
    const still = this.flight && (this.callbacks.presentationPaused() || this.callbacks.reducedMotion());
    const ambient = Boolean(this.flight) && !still, settling = ambient && !this.flight.settled;
    // A settled scene only animates water and clouds; 30 fps is enough for that.
    if (ambient && !settling && this.lastFlightRender != null && now - this.lastFlightRender < 1000 / 30 - 1) { this.invalidate(); return; }
    const delta = this.lastRAF ? Math.min((now - this.lastRAF) / 1000, this.flight ? .25 : .1) : 0;
    if (!this.flight && !this.paused && !this.callbacks.reducedMotion()) this.time += delta;
    this.lastRAF = now;
    if (this.flight) this.lastFlightRender = now;
    if (this.transition) {
      const elapsed = now - this.transition.started, pose = interpolatePose(this.transition.from, this.transition.to, elapsed / 900);
      this.camera.position.fromArray(pose.position); this.target.fromArray(pose.target); this.camera.zoom = pose.zoom;
      this.camera.lookAt(this.target); this.camera.updateProjectionMatrix(); this.callbacks.cameraChanged(pose);
      if (elapsed >= 900) {
        this.metrics.transitions.push({ duration: elapsed, frames: this.metrics.renderCount - this.transition.renders + 1 });
        this.transition = null;
      }
    } else if (settling) {
      this.flight.elapsed += delta;
      const pose = presentationSettlePose(this.flight.from, this.flight.pose, this.flight.elapsed);
      this.camera.position.fromArray(pose.position); this.target.fromArray(pose.target); this.camera.zoom = pose.zoom;
      this.camera.lookAt(this.target); this.camera.updateProjectionMatrix(); this.callbacks.cameraChanged(pose);
      if (this.flight.elapsed >= PRESENTATION_SETTLE_SECONDS) this.flight.settled = true;
    }
    if (ambient) this.flight.ambient += delta;
    this.updatePortDetail();
    this.sea.userData.time.value = this.time + (this.flight?.ambient ?? 0);
    if (this.growthOverlay) {
      const phase = this.sea.userData.time.value * .7 % 1;
      for (const beacon of this.growthOverlay.children) {
        const ring = beacon.children?.[2];
        if (ring?.userData.pulse) { ring.scale.setScalar(1 + phase * .6); ring.material.opacity = .75 * (1 - phase); }
      }
    }
    if (this.ship.visible) {
      const curve = this.simulationCurve, progress = this.time / 22 % 1;
      this.ship.position.copy(curve.getPoint(progress)).setY(WATER_LEVEL - VESSEL_DRAFT * this.ship.scale.y);
      this.ship.rotation.y = Math.atan2(curve.getTangent(progress).x, curve.getTangent(progress).z);
    }
    // Camera travel must not move shadow texels over an otherwise static scene.
    const shadowPose = this.flight?.pose ?? this.pose();
    const shadowDistance = this.flight
      ? vector(shadowPose.position).distanceTo(vector(shadowPose.target)) / shadowPose.zoom
      : this.camera.position.distanceTo(this.target) / this.camera.zoom;
    const shadowRange = THREE.MathUtils.clamp(shadowDistance * .7, 8, 80);
    this.sun.target.position.fromArray(shadowPose.target);
    this.sun.position.copy(this.sun.target.position).addScaledVector(this.sunDirection, 110);
    Object.assign(this.sun.shadow.camera, { left: -shadowRange, right: shadowRange, top: shadowRange, bottom: -shadowRange, far: 230 });
    this.sun.shadow.camera.updateProjectionMatrix();
    this.metrics.presentationShadow = this.flight ? { frame: {
      projection: this.sun.shadow.camera.projectionMatrix.toArray(), target: this.sun.target.position.toArray(),
      light: this.sun.position.toArray(),
    }, terrainDepthBias: this.land.children[0].material.polygonOffset } : null;
    const start = performance.now(); this.renderer.render(this.scene, this.camera);
    this.metrics.renderCount++; this.metrics.renders.push({ at: now, duration: performance.now() - start, triangles: this.renderer.info.render.triangles });
    if (this.lastRender) this.metrics.intervals.push(now - this.lastRender);
    this.lastRender = now;
    if (this.metrics.renders.length > 20000) this.metrics.renders.shift();
    if (this.metrics.intervals.length > 20000) this.metrics.intervals.shift();
    this.callbacks.labelsChanged(this.source.ports.map((port, index) => ({ ...this.project(this.portAnchor(port.id)), bounds: this.projectBounds(this.portBounds[index]), id: port.id, name: port.name })),
      this.ship.visible ? { progress: this.time / 22 % 1, elapsed: this.time % 22, loopIndex: Math.floor(this.time / 22), marker: { ...this.project(this.ship.position.toArray()), bounds: this.projectBounds(new THREE.Box3().setFromObject(this.ship)) } } : null);
    if (this.transition || ambient || (!this.flight && !this.paused && !this.callbacks.reducedMotion())) this.invalidate();
  }
  pause() { this.paused = true; this.transition = null; this.lastRAF = null; this.invalidate(); }
  dispose() {
    if (this.disposed) return;
    if (this.raf) cancelAnimationFrame(this.raf);
    this.raf = null; this.metrics.rafActive = false; this.resizeObserver.disconnect();
    for (const remove of this.listeners) { remove(); this.metrics.listeners--; }
    const released = disposeModelResources(this.scene);
    this.metrics.geometryDisposed += released.geometryDisposed; this.metrics.materialDisposed += released.materialDisposed;
    this.sun.shadow.dispose();
    this.terrainDetail?.dispose(); this.terrainDetail = null;
    this.environment.dispose(); this.scene.environment = null;
    this.renderer.dispose(); this.metrics.rendererDisposed = true; this.disposed = true;
  }
}
