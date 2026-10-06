import { toCreasedNormals } from './vendor/BufferGeometryUtils.js';
import * as THREE from 'three';
import { Line2 } from './vendor/lines/Line2.js';
import { LineGeometry } from './vendor/lines/LineGeometry.js';
import { LineMaterial } from './vendor/lines/LineMaterial.js';
import { interpolatePose } from './motion.mjs';
import { portPlacement } from './spatial-geometry.mjs';
import { WATER_LEVEL, VESSEL_DRAFT, VESSEL_BEVEL, VESSEL_MODEL_SCALE, VESSEL_MODEL_LIFT, VESSEL_BOOTSTRIPE_Y, VESSEL_RECEIVING_HATCH, vesselOutline } from './vessel-contract.mjs';
import { entityContext } from './model.mjs';
import { berthDetail } from './berth-detail.mjs';

const vector = values => new THREE.Vector3(...values);
const pointToWorld = ([lon, lat], y = .25) => new THREE.Vector3(2 * (lon - 15), y, -2 * (lat - 36));
const material = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: .8, ...extra });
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
function warehouse(group, x, height, wall, roof, dark) {
  beveledBox(group, [.42, height, .67], [x, .14 + height / 2, -.48], wall);
  const profile = new THREE.Shape();
  profile.moveTo(-.23, 0); profile.lineTo(0, .12); profile.lineTo(.23, 0); profile.closePath();
  const geometry = new THREE.ExtrudeGeometry(profile, { depth: .71, bevelEnabled: false });
  geometry.translate(0, 0, -.355);
  const cover = new THREE.Mesh(geometry, roof); cover.position.set(x, .14 + height, -.48);
  cover.castShadow = true; cover.receiveShadow = true; group.add(cover);
  box(group, [.14, .23, .015], [x, .255, -.136], dark);
  for (const side of [-1, 1]) box(group, [.07, .065, .018], [x + side * .14, .41, -.136], dark);
  for (const side of [-1, 1]) for (let panel = 0; panel < 6; panel++) {
    box(group, [.012, height - .06, .018], [x + side * .213, .14 + height / 2, -.74 + panel * .1], roof);
  }
}
function receivingDeck(group, detail, { deck, copper }) {
  const shape = new THREE.Shape();
  shape.moveTo(-.27, -.745); shape.lineTo(.27, -.745); shape.lineTo(.27, .705); shape.lineTo(-.27, .705); shape.closePath();
  const opening = new THREE.Path(), z = VESSEL_RECEIVING_HATCH[2];
  opening.moveTo(-.19, z - .077); opening.lineTo(-.19, z + .077); opening.lineTo(.19, z + .077); opening.lineTo(.19, z - .077); opening.closePath();
  shape.holes.push(opening);
  const geometry = new THREE.ExtrudeGeometry(shape, { depth: .052, bevelEnabled: true, bevelSize: .004, bevelThickness: .004, bevelSegments: 2 });
  geometry.rotateX(-Math.PI / 2); geometry.rotateY(Math.PI); geometry.translate(0, .254, 0);
  const slab = new THREE.Mesh(geometry, deck); slab.name = 'working-deck';
  slab.castShadow = true; slab.receiveShadow = true; group.add(slab);
  const hold = new THREE.Group(); hold.position.z = z; hold.name = 'receiving-hold'; group.add(hold);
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

export function vessel(color = '#244452', { detail = true, loading = false } = {}) {
  const group = new THREE.Group(), silver = paleMetal();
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
    for (let rung = 0; rung < 7; rung++) box(group, [.08, .008, .018], [side * .25, .325 + rung * .034, -.79 + rung * .025], silver);
    const boat = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 6), copper);
    boat.scale.set(.045, .035, .115); boat.position.set(side * .27, .48, -.7); boat.castShadow = true; group.add(boat);
    for (const z of [-.8, -.6]) beam(group, [side * .24, .44, z], [side * .3, .55, z], .006, deck);
  }
  box(group, [.16, .012, .19], [0, .338, .94], dark);
  for (const x of [-.065, .065]) cylinder(group, .014, .045, [x, .367, .94], copper, 8);
  for (const y of [.395, .54]) box(group, [.45, .012, .018], [0, y, -.407], deck);
  cylinder(group, .043, .19, [.12, .69, -.68], copper, 12);
  cylinder(group, .047, .035, [.12, .79, -.68], dark, 12);
  box(group, [.16, .013, .013], [0, 1.08, -.65], silver);
  }
  batchDetails(group);
  group.scale.fromArray(VESSEL_MODEL_SCALE); group.position.y = VESSEL_MODEL_LIFT;
  const model = new THREE.Group(); model.add(group); return model;
}
const paleMetal = () => material('#b0c2c4', { roughness: .38, metalness: .55 });
function bulkTerminal(group, placement, { pale, metal, copper, dark }, detail) {
  const rail = (from, to) => {
    beam(group, from, to, .008, metal);
    const a = vector(from), b = vector(to), count = Math.ceil(a.distanceTo(b) / .18);
    for (let step = 0; step <= count; step++) {
      const p = a.clone().lerp(b, step / count);
      beam(group, [p.x, p.y - .12, p.z], p.toArray(), .005, metal);
    }
  };
  const conveyor = (from, to, width = .11) => {
    const start = vector(from), end = vector(to), forward = end.clone().sub(start).normalize();
    const side = new THREE.Vector3().crossVectors(forward, new THREE.Vector3(0, 1, 0)).normalize().multiplyScalar(width);
    beam(group, from, to, .036, dark);
    for (const sign of [-1, 1]) {
      const a = start.clone().addScaledVector(side, sign), b = end.clone().addScaledVector(side, sign);
      beam(group, a.toArray(), b.toArray(), .012, metal);
      a.y += .1; b.y += .1;
      beam(group, a.toArray(), b.toArray(), .009, copper);
      for (let step = 0; step < 10; step++) {
        const p = a.clone().lerp(b, step / 10), q = a.clone().lerp(b, (step + 1) / 10);
        q.y -= .1; beam(group, p.toArray(), q.toArray(), .005, metal);
      }
    }
  };
  for (const x of [-.92, -.39, .14, .67]) {
    const radius = .225, z = -.48, height = 1.19;
    for (const dx of [-.17, .17]) for (const dz of [-.17, .17]) {
      box(group, [.055, .32, .055], [x + dx, .31, z + dz], metal);
      if (detail) box(group, [.1, .022, .1], [x + dx, .164, z + dz], pale);
    }
    const hopper = new THREE.Mesh(new THREE.CylinderGeometry(radius, .07, .26, detail ? 48 : 16), pale);
    hopper.position.set(x, .45, z); hopper.castShadow = true; hopper.receiveShadow = true; group.add(hopper);
    cylinder(group, radius, height, [x, .58 + height / 2, z], pale, detail ? 64 : 20).receiveShadow = true;
    const cap = new THREE.Mesh(new THREE.ConeGeometry(radius, .085, detail ? 48 : 16), pale);
    cap.position.set(x, .58 + height + .0425, z); cap.castShadow = true; cap.receiveShadow = true; group.add(cap);
    for (const y of [.61, .92, 1.25, .55 + height]) {
      const band = new THREE.Mesh(new THREE.TorusGeometry(radius + .0015, .004, 4, detail ? 48 : 16), metal);
      band.rotation.x = Math.PI / 2; band.position.set(x, y, z); group.add(band);
    }
    beam(group, [x, .34, z], [x, .34, -.02], .045, metal);
    if (detail) {
      cylinder(group, .035, .16, [x + .09, .72 + height, z], metal, 12);
      for (const dx of [-.047, .047]) box(group, [.009, height + .28, .01], [x + dx, .59 + height / 2, z + .231], metal);
      for (let step = 0; step < 24; step++) box(group, [.1, .007, .012], [x, .37 + step * .064, z + .231], metal);
      for (let seam = 0; seam < 12; seam++) {
        const theta = seam / 12 * Math.PI * 2;
        cylinder(group, .0018, height - .018, [x + Math.sin(theta) * (radius + .0008), .58 + height / 2, z + Math.cos(theta) * (radius + .0008)], metal, 4);
      }
    }
  }
  box(group, [2.34, .035, .22], [-.125, 1.87, -.48], metal);
  for (const z of [-.61, -.35]) rail([-1.3, 2.02, z], [1.05, 2.02, z]);
  for (const x of [-1.3, 1.05]) {
    rail([x, 2.02, -.61], [x, 2.02, -.35]);
    for (const z of [-.62, -.34]) box(group, [.018, 1.72, .018], [x, 1.01, z], metal);
  }
  beveledBox(group, [.68, .4, .52], [-1.3, .36, .26], pale);
  box(group, [.72, .045, .57], [-1.3, .582, .26], metal);
  for (let index = 0; index < 4; index++) box(group, [.095, .075, .006], [-1.54 + index * .16, .46, .524], dark);
  box(group, [.12, .25, .007], [-1.42, .29, .527], metal);
  beveledBox(group, [.52, .29, .61], [1.31, .305, -.38], pale);
  box(group, [.56, .035, .65], [1.31, .468, -.38], metal);
  for (let index = 0; index < 3; index++) box(group, [.074, .06, .006], [1.16 + index * .15, .38, -.071], dark);
  for (const x of [1.14, 1.31, 1.48]) {
    cylinder(group, .068, .64, [x, .81, -.38], metal, detail ? 24 : 12);
    cylinder(group, .074, .027, [x, 1.14, -.38], pale, detail ? 24 : 12);
    beam(group, [x, 1.16, -.38], [x, 1.16, -.04], .014, metal);
    beam(group, [x, 1.16, -.04], [.99, 1.16, -.04], .014, metal);
  }
  conveyor([-1.02, .36, -.02], [.8, .36, -.02], .075);
  conveyor([.8, .36, -.02], [.8, 1.44, .37], .085);
  for (const x of [.66, .94]) for (const z of [.17, .49]) {
    beam(group, [x, .15, z], [x, 1.49, z], .019, metal);
    beam(group, [.66, .24, z], [.94, 1.35, z], .008, copper);
  }
  cylinder(group, .17, .13, [.8, 1.49, .34], metal, detail ? 32 : 12);
  const hatch = vector(VESSEL_RECEIVING_HATCH).multiply(vector(VESSEL_MODEL_SCALE));
  hatch.y += VESSEL_MODEL_LIFT;
  hatch.applyAxisAngle(new THREE.Vector3(0, 1, 0), placement.boatRotation);
  hatch.add(new THREE.Vector3(placement.berth[0], (WATER_LEVEL - VESSEL_DRAFT * placement.scale - .055) / placement.scale, placement.berth[1]));
  const outletBottom = hatch.y + .12, outletTop = .87, end = [hatch.x, outletTop, hatch.z];
  conveyor([.8, 1.56, .34], end, .085);
  beam(group, [.8, 1.56, .34], [.8, 1.96, .35], .014, metal);
  beam(group, [.8, 1.96, .35], [hatch.x, .96, hatch.z], .005, dark);
  const discharge = cylinder(group, .026, outletTop - outletBottom, [hatch.x, (outletBottom + outletTop) / 2, hatch.z], metal, detail ? 24 : 12);
  discharge.name = 'bulk-discharge';
  for (let section = 0; section <= 7; section++) {
    cylinder(group, .030, .008, [hatch.x, THREE.MathUtils.lerp(outletBottom, outletTop, section / 7), hatch.z], dark, 12);
  }
  group.userData.bulkTransfer = { hatch: hatch.toArray(), outlet: [hatch.x, outletBottom, hatch.z], boomEnd: end };
  if (detail) {
    const roof = weatheredMaterial('#aaa998', { roughness: .72, strength: .09 });
    for (const x of [-1.39, -1.16]) box(group, [.11, .07, .13], [x, .635, .22], roof);
    for (const z of [.13, .65]) box(group, [2.1, .008, .017], [-.09, .154, z], copper);
    for (let i = 0; i < 9; i++) box(group, [.08, .007, .014], [-.94 + i * .23, .156, .4], pale);
    for (const x of [-1.63, 1.6]) {
      cylinder(group, .012, .72, [x, .51, .65], metal, 8);
      box(group, [.11, .02, .035], [x, .88, .65], pale);
    }
    for (const x of [-1.31, 1.04]) for (let level = 0; level < 6; level++) {
      const y = .23 + level * .27;
      beam(group, [x, y, -.62], [x, y + .27, -.34], .006, metal);
      beam(group, [x, y, -.34], [x, y + .27, -.62], .006, metal);
    }
    for (let tread = 0; tread < 45; tread++) box(group, [.008, .009, .22], [-1.27 + tread * .051, 1.892, -.48], pale);
  }
}
export function portModel(port, placement, { detail = true } = {}) {
  const surface = detail ? weatheredMaterial : (color, { scale, strength, ...properties } = {}) => material(color, properties);
  const group = new THREE.Group(), stone = surface('#9b9686', { roughness: .9, scale: 35, strength: .12 }), pale = surface('#b6b8b1', { roughness: .62, strength: .1 }),
    metal = surface('#536b76', { roughness: .37, metalness: .6 }), copper = surface('#b18046', { roughness: .4, metalness: .45 }), dark = material('#263f4a', { roughness: .48 });
  group.position.set(...port.position); group.position.y = .055;
  group.rotation.y = placement.rotation;
  group.userData.entityId = port.id;
  const scale = placement.scale;
  group.scale.setScalar(scale);
  const top = .055 + .14 * scale, bottom = -.18;
  beveledBox(group, [3.6, (top - bottom) / scale, 1.85], [0, ((top + bottom) / 2 - .055) / scale, 0], stone).name = 'main-quay';
  beveledBox(group, [3.1, (top - bottom) / scale, .58], [0, ((top + bottom) / 2 - .055) / scale, 1.21], stone).name = 'working-quay';
  for (const x of [-1.52, 1.52]) box(group, [.045, .025, 1.3], [x, .22, -.06], pale);
  box(group, [3.2, .006, .15], [0, .145, -.11], dark);
  for (let lane = 0; lane < 10; lane++) box(group, [.14, .004, .014], [-1.42 + lane * .31, .151, -.11], pale);
  box(group, [3.35, .012, .035], [0, .153, .8], copper);
  const isBulk = ['port-ain-sokhna', 'port-sines', 'port-odesa'].includes(port.id);
  if (isBulk) bulkTerminal(group, placement, { pale, metal, copper, dark }, detail);
  else {
  for (let i = 0; i < 5; i++) {
    const x = -1.35 + i * .61;
    warehouse(group, x, .44 + i % 2 * .16, pale, metal, dark);
  }
  for (let i = 0; i < 3; i++) {
    const x = -.75 + i * .54;
    cylinder(group, .19, .92, [x, .6, -.93], pale);
    cylinder(group, .205, .05, [x, 1.08, -.93], metal);
    const cap = new THREE.Mesh(new THREE.ConeGeometry(.195, .12, 20), pale);
    cap.position.set(x, 1.165, -.93); cap.castShadow = true; group.add(cap);
    for (const y of [.4, .68, .95]) {
      const band = new THREE.Mesh(new THREE.TorusGeometry(.193, .007, 4, 20), metal);
      band.rotation.x = Math.PI / 2; band.position.set(x, y, -.93); group.add(band);
    }
  }
  for (let i = 0; i < 2; i++) {
    const x = -.95 + i * 1.9;
    for (const z of [.2, .5]) {
      for (const side of [-1, 1]) beam(group, [x + side * .28, .15, z], [x + side * .18, 1.46, z], .028, copper);
      beam(group, [x - .28, .15, z], [x + .18, 1.46, z], .012, metal);
      box(group, [.62, .08, .08], [x, 1.45, z], copper);
    }
    for (const y of [1.46, 1.7]) box(group, [.045, .035, 1.65], [x, y, .69], copper);
    for (let section = 0; section < 6; section++) {
      const z = -.13 + section * .275;
      beam(group, [x, 1.46, z], [x, 1.7, z + .275], .011, copper);
      beam(group, [x, 1.7, z], [x, 1.46, z + .275], .011, copper);
    }
    box(group, [.16, .18, .15], [x + .17, 1.36, .2], pale);
    box(group, [.035, .1, .1], [x + .255, 1.38, .2], dark);
    box(group, [.026, .46, .026], [x, 1.21, 1.35], metal);
    box(group, [.2, .08, .2], [x, .93, 1.35], metal);
  }
  const containerCount = ['port-tangier', 'port-barcelona'].includes(port.id) ? 18 : 6;
  for (let i = 0; i < containerCount; i++) {
    const x = -1.3 + i % 6 * .44, y = .25 + Math.floor(i / 6) * .16;
    box(group, [.23, .16, .36], [x, y, .05], i % 3 ? metal : copper);
    for (const dx of [-.07, 0, .07]) box(group, [.012, .13, .008], [x + dx, y, .234], dark);
  }
  }
  const berth = vessel(undefined, { detail, loading: isBulk });
  berth.position.set(placement.berth[0], (WATER_LEVEL - VESSEL_DRAFT * scale - group.position.y) / scale, placement.berth[1]);
  berth.rotation.y = placement.boatRotation; group.add(berth);
  if (port.id === 'port-sines' || port.id === 'port-barcelona') {
    box(group, [1.25, .13, .7], [1, .19, -1.65], stone);
    for (const z of [-1.95, -1.35]) {
      box(group, [1.25, .23, .1], [1, .36, z], pale);
      for (let i = 0; i < 7; i++) box(group, [.09, .08, .12], [.47 + i * .18, .51, z], pale);
    }
    for (const x of [.4, 1.6]) box(group, [.1, .23, .7], [x, .36, -1.65], pale);
  } else if (['port-tangier', 'port-odesa'].includes(port.id)) {
    cylinder(group, .12, 1.1, [1.45, .67, -.95], pale);
    cylinder(group, .18, .12, [1.45, 1.26, -.95], dark);
    cylinder(group, .08, .18, [1.45, 1.4, -.95], pale);
  }
  const ring = new THREE.Mesh(new THREE.TorusGeometry(.65, .033, 8, 48), new THREE.MeshBasicMaterial({ color: '#55b8f0' }));
  ring.rotation.x = -Math.PI / 2; ring.position.set(0, .21, 0); group.add(ring);
  group.userData.ring = ring;
  group.userData.berth = berth;
  batchDetails(berthDetail(group, berth, detail), { named: true });
  if (detail) {
  for (const x of [-1.52, -.55, .55, 1.52]) {
    cylinder(group, .016, .55, [x, .43, -.84], metal, 8);
    box(group, [.12, .025, .07], [x, .71, -.84], pale);
  }
  for (let joint = 0; joint < 14; joint++) box(group, [.007, .004, .44], [-1.48 + joint * .225, .142, 1.25], dark);
  for (const x of [-1.7, 1.7]) {
    for (let section = 0; section < 9; section++) cylinder(group, .006, .19, [x, .24, -.78 + section * .17], metal, 6);
    box(group, [.009, .009, 1.36], [x, .34, -.1], metal);
  }
  }
  batchDetails(group);
  return group;
}
function terrain(data) {
  const { positions, indices, coast: walls } = data;
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setIndex(new THREE.BufferAttribute(indices, 1)); geometry.computeVertexNormals();
  const mat = material('#ffffff', { roughness: .92, envMapIntensity: .18 });
  mat.onBeforeCompile = shader => {
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 atlasPosition;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\natlasPosition = (modelMatrix * vec4(position, 1.)).xyz;');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 atlasPosition;\n${SURFACE_NOISE}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec2 p = atlasPosition.xz;
        float macro = surfaceFbm(p * .21);
        float strata = 1. - abs(2. * surfaceFbm(p * 1.4 + vec2(macro * 3.)) - 1.);
        float vegetation = smoothstep(33., 47., -p.y * .5 + 36.);
        vec3 earth = mix(vec3(.29, .17, .073), vec3(.065, .10, .037), vegetation);
        vec3 sediment = mix(vec3(.45, .31, .155), vec3(.19, .25, .095), vegetation);
        diffuseColor.rgb = mix(earth, sediment, smoothstep(.15, .85, macro));
        diffuseColor.rgb *= .92 + .10 * strata;
        float rock = smoothstep(.3, 1.3, atlasPosition.y);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.30, .26, .185) * (.92 + .10 * strata), rock * .65);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        vec2 uv = atlasPosition.xz * 3.7;
        vec2 slope = surfaceGradient(uv);
        float detailFade = 1. - smoothstep(.1, .8, length(fwidth(uv)));
        normal = normalize(normal + mat3(viewMatrix) * vec3(-slope.x, 0., -slope.y) * .065 * detailFade);`);
  };
  mat.customProgramCacheKey = () => 'carbon-harbor-terrain-pigment-v7';
  const mesh = new THREE.Mesh(geometry, mat);
  mesh.receiveShadow = true;
  const coastGeometry = new THREE.BufferGeometry();
  coastGeometry.setAttribute('position', new THREE.BufferAttribute(walls, 3)); coastGeometry.computeVertexNormals();
  const coast = new THREE.Mesh(coastGeometry, material('#7c755f', { side: THREE.DoubleSide })); coast.receiveShadow = true;
  const group = new THREE.Group(); group.add(mesh, coast); return group;
}
const SURFACE_NOISE = `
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
export function ocean(surfaceScale = 1) {
  const geometry = new THREE.PlaneGeometry(420, 300); geometry.rotateX(-Math.PI / 2);
  const time = { value: 0 }, mat = new THREE.MeshPhysicalMaterial({ color: '#063b5c', roughness: surfaceScale > 1 ? .51 : .43, metalness: .03, ior: 1.333,
    specularIntensity: surfaceScale > 1 ? .18 : .32, envMapIntensity: .3, emissive: '#032538', emissiveIntensity: .12 });
  mat.onBeforeCompile = shader => {
    shader.uniforms.waterTime = time;
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 waterPosition;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nwaterPosition = (modelMatrix * vec4(position, 1.)).xyz;');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>\nuniform float waterTime; varying vec3 waterPosition;\n${SURFACE_NOISE}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float current = surfaceFbm(waterPosition.xz * .1);
        diffuseColor.rgb *= .8 + .35 * current;`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        vec2 uv = waterPosition.xz * vec2(2.8, 5.2) * ${surfaceScale.toFixed(1)} + vec2(waterTime * .065, waterTime * -.04);
        vec2 slope = surfaceGradient(uv);
        float detailFade = 1. - smoothstep(.3, 1.5, length(fwidth(uv)));
        vec2 broadUv = waterPosition.xz * vec2(1.3, 2.2) + vec2(waterTime * -.02, waterTime * .016);
        vec2 broadSlope = surfaceGradient(broadUv);
        vec2 combined = slope * ${surfaceScale > 1 ? '.20' : '.24'} * detailFade + broadSlope * ${surfaceScale > 1 ? '.065' : '0.'};
        normal = normalize(normal + mat3(viewMatrix) * vec3(-combined.x, 0., -combined.y));`);
  };
  mat.customProgramCacheKey = () => `carbon-harbor-water-v12-${surfaceScale}`;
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
  constructor(canvas, source, land, terrainData, { select, cameraChanged, labelsChanged, reducedMotion }, waterways) {
    this.canvas = canvas; this.source = source; this.callbacks = { select, cameraChanged, labelsChanged, reducedMotion };
    this.scene = new THREE.Scene(); this.scene.background = new THREE.Color('#0a2639');
    this.scene.fog = new THREE.Fog('#193d50', 120, 260);
    this.camera = new THREE.PerspectiveCamera(45, 1, .1, 420);
    this.target = new THREE.Vector3();
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.available = true;
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping; this.renderer.toneMappingExposure = 1;
    this.renderer.shadowMap.enabled = true; this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.environment = studioEnvironment(this.renderer); this.scene.environment = this.environment.texture; this.scene.environmentIntensity = .32;
    this.scene.add(new THREE.HemisphereLight('#d7e6ed', '#89947b', .55));
    const sun = new THREE.DirectionalLight('#fff0d8', 3.2); sun.position.set(-50, 38, -35);
    sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -70, right: 70, top: 40, bottom: -40, near: 1, far: 180 });
    sun.shadow.bias = -.00015; sun.shadow.normalBias = .012; sun.shadow.radius = 2.5; this.scene.add(sun, sun.target);
    this.sun = sun; this.sunDirection = sun.position.clone().normalize();
    const placements = source.ports.map(port => portPlacement(port, land.polygons));
    this.sea = ocean(3); this.land = terrain(terrainData); this.scene.add(this.sea, this.land);
    this.ports = source.ports.map((port, index) => portModel(port, placements[index], { detail: false })); this.scene.add(...this.ports);
    this.routes = new THREE.Group(); this.scene.add(this.routes); this.curves = new Map();
    this.scene.updateMatrixWorld(true);
    this.portBounds = this.ports.map(port => new THREE.Box3().setFromObject(port));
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
    this.ship = vessel('#3d5d66'); this.ship.scale.setScalar(1.25); this.ship.userData.entityId = 'shipment-026'; this.scene.add(this.ship);
    this.halo = new THREE.Mesh(new THREE.TorusGeometry(.72, .035, 8, 48), new THREE.MeshBasicMaterial({ color: '#d99858' }));
    this.halo.rotation.x = Math.PI / 2; this.halo.position.y = .36; this.ship.add(this.halo);
    this.ship.visible = false;
    this.metrics = { renderCount: 0, intervals: [], renders: [], raycasts: [], inputs: [], transitions: [], interruptions: [], listeners: 0,
      rendererDisposed: false, geometryDisposed: 0, materialDisposed: 0, rafActive: false, portModels: placements };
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
  }
  pose() { return { position: this.camera.position.toArray(), target: this.target.toArray(), zoom: this.camera.zoom }; }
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
    for (const port of this.ports) port.userData.ring.material.color.set(port.userData.entityId === id || id?.startsWith('installation-') && port.userData.entityId === route?.from ? '#d99858' : '#55b8f0');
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
  render(now) {
    this.raf = null; this.metrics.rafActive = false;
    if (this.disposed || !this.visible) return;
    if (this.lastRAF && !this.paused && !this.callbacks.reducedMotion()) this.time += Math.min((now - this.lastRAF) / 1000, .1);
    this.lastRAF = now;
    if (this.transition) {
      const elapsed = now - this.transition.started, pose = interpolatePose(this.transition.from, this.transition.to, elapsed / 900);
      this.camera.position.fromArray(pose.position); this.target.fromArray(pose.target); this.camera.zoom = pose.zoom;
      this.camera.lookAt(this.target); this.camera.updateProjectionMatrix(); this.callbacks.cameraChanged(pose);
      if (elapsed >= 900) {
        this.metrics.transitions.push({ duration: elapsed, frames: this.metrics.renderCount - this.transition.renders + 1 });
        this.transition = null;
      }
    }
    this.sea.userData.time.value = this.time;
    if (this.ship.visible) {
      const curve = this.simulationCurve, progress = this.time / 22 % 1;
      this.ship.position.copy(curve.getPoint(progress)).setY(WATER_LEVEL - VESSEL_DRAFT * this.ship.scale.y);
      this.ship.rotation.y = Math.atan2(curve.getTangent(progress).x, curve.getTangent(progress).z);
    }
    const shadowRange = THREE.MathUtils.clamp(this.camera.position.distanceTo(this.target) / this.camera.zoom * .7, 8, 80);
    this.sun.target.position.copy(this.target);
    this.sun.position.copy(this.target).addScaledVector(this.sunDirection, 110);
    Object.assign(this.sun.shadow.camera, { left: -shadowRange, right: shadowRange, top: shadowRange, bottom: -shadowRange, far: 230 });
    this.sun.shadow.camera.updateProjectionMatrix();
    const start = performance.now(); this.renderer.render(this.scene, this.camera);
    this.metrics.renderCount++; this.metrics.renders.push({ at: now, duration: performance.now() - start, triangles: this.renderer.info.render.triangles });
    if (this.lastRender) this.metrics.intervals.push(now - this.lastRender);
    this.lastRender = now;
    if (this.metrics.renders.length > 20000) this.metrics.renders.shift();
    if (this.metrics.intervals.length > 20000) this.metrics.intervals.shift();
    this.callbacks.labelsChanged(this.source.ports.map((port, index) => ({ ...this.project(this.portAnchor(port.id)), bounds: this.projectBounds(this.portBounds[index]), id: port.id, name: port.name })),
      this.ship.visible ? { progress: this.time / 22 % 1, elapsed: this.time % 22, loopIndex: Math.floor(this.time / 22), marker: { ...this.project(this.ship.position.toArray()), bounds: this.projectBounds(new THREE.Box3().setFromObject(this.ship)) } } : null);
    if (this.transition || (!this.paused && !this.callbacks.reducedMotion())) this.invalidate();
  }
  pause() { this.paused = true; this.transition = null; this.lastRAF = null; this.invalidate(); }
  dispose() {
    if (this.disposed) return;
    if (this.raf) cancelAnimationFrame(this.raf);
    this.raf = null; this.metrics.rafActive = false; this.resizeObserver.disconnect();
    for (const remove of this.listeners) { remove(); this.metrics.listeners--; }
    const geometries = new Set(), materials = new Set();
    this.scene.traverse(object => { if (object.isInstancedMesh) object.dispose(); if (object.geometry) geometries.add(object.geometry); if (object.material) for (const mat of Array.isArray(object.material) ? object.material : [object.material]) materials.add(mat); });
    for (const geometry of geometries) { geometry.dispose(); this.metrics.geometryDisposed++; }
    for (const mat of materials) { mat.dispose(); this.metrics.materialDisposed++; }
    this.sun.shadow.dispose();
    this.environment.dispose(); this.scene.environment = null;
    this.renderer.dispose(); this.metrics.rendererDisposed = true; this.disposed = true;
  }
}
