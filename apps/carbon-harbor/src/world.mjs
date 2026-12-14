import { refineHeroVessel, applyVesselProfile } from './hero-vessel.mjs';
import { toCreasedNormals } from './vendor/BufferGeometryUtils.js';
import * as THREE from 'three';
import { Line2 } from './vendor/lines/Line2.js';
import { LineGeometry } from './vendor/lines/LineGeometry.js';
import { LineMaterial } from './vendor/lines/LineMaterial.js';
import { interpolatePose, portArrival, PORT_ARRIVAL_SECONDS, presentationSettlePose, PRESENTATION_SETTLE_SECONDS } from './motion.mjs';
import { portPlacement, portPoint, containsLand } from './spatial-geometry.mjs';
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
import { waterReflection } from './water-reflection.mjs';
import { atmosphereClouds } from './atmosphere.mjs';
import { studioEnvironment } from './maritime-light.mjs';
export { studioEnvironment };
import { animatePort, voyageHeading, animalVisit, animalVisitIndex, ANIMAL_VISITS, ANIMAL_ROUTES, sampleRoute } from './ambient.mjs';
import { addPortMachines } from './harbour-machines.mjs';
import { createAnimal, poseAnimal, disposeAnimal, ANIMAL_SPECIES } from './animals.mjs';
import { dressAnimal, contactShadow as animalContactShadow, contactShadowTexture } from './animal-dress.mjs';
import { CinematicPipeline, GpuFrameTimer } from './render-pipeline.mjs';
import { FX_LEVELS, fxRequest, nextLowerLevel, closeUpFocus, createFrameGovernor } from './render-quality.mjs';
import { EvidenceLayer, PLACEMENTS } from './evidence-volumes.mjs';
import { RadarLayer } from './radar-choreography.mjs';
import { coveredShare } from './story-data.mjs';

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
export function weatheredMaterial(color, { scale = 18, strength = .18, waterline = false, ...properties } = {}) {
  const mat = material(color, properties);
  mat.onBeforeCompile = shader => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 surfacePosition;\nvarying vec3 surfaceWorldPos;\nvarying vec3 surfaceWorldNorm;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nsurfacePosition = position;')
      .replace('#include <worldpos_vertex>', `#include <worldpos_vertex>
        vec4 weatheredWorld = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          weatheredWorld = instanceMatrix * weatheredWorld;
        #endif
        weatheredWorld = modelMatrix * weatheredWorld;
        surfaceWorldPos = weatheredWorld.xyz;
        surfaceWorldNorm = normalize(transformNormalByInverseViewMatrix(transformedNormal, viewMatrix));`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 surfacePosition;\nvarying vec3 surfaceWorldPos;\nvarying vec3 surfaceWorldNorm;\n${SURFACE_NOISE}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec2 wearCoord = surfacePosition.xz * ${scale.toFixed(2)} + surfacePosition.y * vec2(4.7, 11.3);
        vec2 wearBroadCoord = surfacePosition.xz * ${(scale * .22).toFixed(2)} + surfacePosition.y * vec2(1.1, 2.3);
        float wearFineFilter = 1. - smoothstep(.35, 1.15, length(fwidth(wearCoord)) * 2.03);
        float wearBroadFilter = 1. - smoothstep(.35, 1.15, length(fwidth(wearBroadCoord)) * 2.03);
        float wearFine = surfaceFbm(wearCoord) / .8288;
        float wearBroad = surfaceFbm(wearBroadCoord + vec2(17.3, 9.1)) / .8288;
        float wear = mix(.5, clamp(wearFine, 0., 1.), wearFineFilter) * .68 + mix(.5, clamp(wearBroad, 0., 1.), wearBroadFilter) * .32;
        float wearVertical = 1. - abs(normalize(surfaceWorldNorm).y);
        float wearStreak = mix(.5, clamp(surfaceFbm(vec2(surfacePosition.x * ${(scale * .85).toFixed(2)} + surfacePosition.z * ${(scale * .85).toFixed(2)}, surfacePosition.y * ${(scale * .14).toFixed(2)})) / .8288, 0., 1.), wearBroadFilter);
        float wearCombined = mix(wear, wear * .72 + wearStreak * .28, wearVertical * .65);
        diffuseColor.rgb *= ${(1 - strength * .95).toFixed(3)} + ${(strength * 1.9).toFixed(3)} * wearCombined;${waterline ? `
        float wlWave = (surfaceNoise(surfaceWorldPos.xz * 3.2) - .5) * .016;
        float wlAbove = surfaceWorldPos.y - (${Number(WATER_LEVEL).toFixed(4)} + wlWave);
        float wlWet = 1. - smoothstep(.003, .052, wlAbove);
        float wlSalt = smoothstep(.024, .052, wlAbove) * (1. - smoothstep(.052, .088, wlAbove)) * wearVertical;
        diffuseColor.rgb *= mix(1., .56, wlWet);
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 1.07 + vec3(.01), wlSalt * .42);` : ''}`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = clamp(roughnessFactor + (.5 - wearCombined) * ${(strength * .85).toFixed(3)}, .12, .99);${waterline ? `
        roughnessFactor = mix(roughnessFactor, .16, wlWet * .88);` : ''}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        float wearH = wearFine * .0016;
        vec2 wearDh = vec2(dFdx(wearH), dFdy(wearH)) * wearFineFilter;
        vec3 wearDx = dFdx(-vViewPosition), wearDy = dFdy(-vViewPosition);
        vec3 wearR1 = cross(wearDy, normal), wearR2 = cross(normal, wearDx);
        float wearDet = dot(wearDx, wearR1);
        vec3 wearGrad = sign(wearDet) * (wearDh.x * wearR1 + wearDh.y * wearR2);
        wearGrad *= min(1., abs(wearDet) * .055 / max(length(wearGrad), 1e-10));
        if (abs(wearDet) > 1e-10) normal = normalize(abs(wearDet) * normal - wearGrad);`);
  };
  mat.customProgramCacheKey = () => waterline ? `weathered-v1-${scale}-${strength}-wl` : `weathered-v1-${scale}-${strength}`;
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
  const surface = detail ? weatheredMaterial : (color, { scale, strength, waterline, ...properties } = {}) => material(color, properties);
  const group = new THREE.Group(), stone = surface('#9b9686', { roughness: .9, scale: 35, strength: .14, waterline: true }), pale = surface('#b6b8b1', { roughness: .62, strength: .11 }),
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
  const ring = new THREE.Mesh(new THREE.TorusGeometry(.65, .018, 8, 48), new THREE.MeshBasicMaterial({ color: '#55b8f0', transparent: true, opacity: .62, depthWrite: false }));
  ring.rotation.x = -Math.PI / 2; ring.position.set(0, .152, 0); ring.renderOrder = 2; group.add(ring);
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
  // Ambient machinery (ship and VTS radars, carried containers, slewing harbour crane): see ambient.mjs.
  addPortMachines(THREE, group, { portId: port.id, berth, hatches: vesselProfileForPort(port.id).hatches, detail });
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
  const coast = new THREE.Mesh(coastGeometry, weatheredMaterial('#7c755f', { scale: 14, strength: .18, roughness: .92, waterline: true, side: THREE.DoubleSide })); coast.receiveShadow = true;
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
export class SpatialViewport {
  constructor(canvas, source, land, terrainData, { select, cameraChanged, labelsChanged, reducedMotion, presentationPaused = () => false, slideReveal, coverRects = () => [], storyTagsChanged = () => {} }, waterways, terrainDetail = null,
    { fx = fxRequest(globalThis.location?.search ?? '') } = {}) {
    this.canvas = canvas; this.source = source; this.callbacks = { select, cameraChanged, labelsChanged, reducedMotion, presentationPaused, slideReveal, coverRects, storyTagsChanged };
    this.scene = new THREE.Scene(); this.scene.background = new THREE.Color('#0a2639');
    // Restrained maritime aerial perspective: distant relief softens toward a pale haze.
    this.scene.fog = new THREE.Fog('#3c5262', 95, 255);
    this.harborHaze = new THREE.Color('#99bbcc');
    this.camera = new THREE.PerspectiveCamera(45, 1, .1, 420);
    this.target = new THREE.Vector3();
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.available = true;
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping; this.renderer.toneMappingExposure = 1;
    this.renderer.shadowMap.enabled = true; this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.scene.add(new THREE.HemisphereLight('#cfe4f4', '#7e8470', .52));
    const fill = new THREE.DirectionalLight('#8ec3e6', .38); fill.position.set(45, 22, 42); this.scene.add(fill);
    const sun = new THREE.DirectionalLight('#ffe3bb', 3.65); sun.position.set(-50, 32, -23);
    this.environment = studioEnvironment(this.renderer, sun.position, fill.position); this.scene.environment = this.environment.texture; this.scene.environmentIntensity = .54;
    sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -70, right: 70, top: 40, bottom: -40, near: 1, far: 180 });
    sun.shadow.bias = -.00012; sun.shadow.normalBias = .012; sun.shadow.radius = 2; this.scene.add(sun, sun.target);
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
    // Open-water lanes for occasional departures; a port without a clear lane keeps its vessel berthed.
    this.voyageHeadings = new Map(source.ports.map((port, index) => {
      const placement = { ...placements[index], scale: placements[index].scale * portSpatialProfile(port.id).localScale };
      return [port.id, voyageHeading(point => containsLand(land.polygons, point), point => portPoint(port, placement, point), placements[index].berth,
        { baseYaw: placements[index].boatRotation })];
    }));
    this.routes = new THREE.Group(); this.scene.add(this.routes); this.curves = new Map();
    // Local animals arrive later from build-baked data (setAnimals), so they never delay start-up.
    this.animals = new THREE.Group(); this.animals.name = 'ambient-animals'; this.scene.add(this.animals);
    this.animalHolders = [];
    this.scene.updateMatrixWorld(true);
    this.portBounds = this.ports.map(port => new THREE.Box3().setFromObject(port));
    // Anchor the shot to the original berth, not to a vessel that may be sailing away in Work.
    this.berthAnchors = this.ports.map(port => port.userData.berth.getWorldPosition(new THREE.Vector3()).toArray());
    this.portLevels = this.ports.map(coarse => ({ coarse, detail: null, tier: 'coarse' }));
    // Data storytelling layers (evidence-volumes.mjs, radar-choreography.mjs): driven only by persisted read-backs.
    this.evidence = new EvidenceLayer(THREE); this.evidence.group.visible = false; this.scene.add(this.evidence.group);
    this.evidence.setAnchors(Object.fromEntries(source.ports.map((port, index) => {
      const bounds = this.portBounds[index], center = bounds.getCenter(new THREE.Vector3());
      return [port.id, { name: port.name, position: [center.x, bounds.max.y, center.z] }];
    })));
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
      voyageHeadings: Object.fromEntries(this.voyageHeadings),
      portDetail: { allocations: 0, switches: 0, ports: [] } };
    const gl = this.renderer.getContext(), info = gl.getExtension('WEBGL_debug_renderer_info');
    this.backend = info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
    // Cinematic pipeline (`?fx=off|low|high`, otherwise auto from high). `off` keeps the direct render path.
    this.gpuTimer = new GpuFrameTimer(gl);
    this.fx = { requested: fx.requested, pinned: fx.pinned, level: fx.level, downgrades: [] };
    this.governor = createFrameGovernor({ pinned: fx.pinned });
    this.portSpheres = this.portBounds.map(bounds => bounds.getBoundingSphere(new THREE.Sphere()));
    this.focusStrength = 0;
    this.metrics.fx = { requested: fx.requested, level: fx.level, pinned: fx.pinned, downgrades: this.fx.downgrades, gpu: [], gpuTimer: this.gpuTimer.supported, frame: null };
    this.setFxLevel(fx.level);
    this.listeners = []; this.paused = true; this.visible = true; this.disposed = false; this.time = 0; this.ambient = 0; this.ambientHeld = false;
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
    this.listen(canvas, 'keydown', event => {
      if (this.flight || event.altKey || event.ctrlKey || event.metaKey) return;
      if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) {
        event.preventDefault(); this.interrupt(event);
        const dx = event.key === 'ArrowLeft' ? -1 : event.key === 'ArrowRight' ? 1 : 0;
        const dy = event.key === 'ArrowUp' ? -1 : event.key === 'ArrowDown' ? 1 : 0;
        if (event.shiftKey) {
          const right = new THREE.Vector3().setFromMatrixColumn(this.camera.matrix, 0);
          const forward = new THREE.Vector3().setFromMatrixColumn(this.camera.matrix, 1); forward.y = 0; forward.normalize();
          const offset = right.multiplyScalar(dx * 1.4 / this.camera.zoom).add(forward.multiplyScalar(-dy * 1.4 / this.camera.zoom));
          this.target.add(offset); this.camera.position.add(offset);
        } else {
          const spherical = new THREE.Spherical().setFromVector3(this.camera.position.clone().sub(this.target));
          spherical.theta -= dx * .1; spherical.phi = THREE.MathUtils.clamp(spherical.phi + dy * .08, 25 * Math.PI / 180, 70 * Math.PI / 180);
          this.camera.position.copy(this.target).add(new THREE.Vector3().setFromSpherical(spherical));
        }
        this.camera.lookAt(this.target); this.callbacks.cameraChanged(this.pose()); this.invalidate();
      } else if (event.key === '+' || event.key === '=' || event.key === '-' || event.key === '_') {
        event.preventDefault(); this.interrupt(event);
        const factor = event.key === '-' || event.key === '_' ? 1 / 1.15 : 1.15;
        this.camera.zoom = THREE.MathUtils.clamp(this.camera.zoom * factor, .7, 3);
        this.camera.updateProjectionMatrix(); this.callbacks.cameraChanged(this.pose()); this.invalidate();
      }
    });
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
    this.renderer.setSize(width, height, false); this.camera.aspect = width / height; this.camera.updateProjectionMatrix();
    this.sizePipeline(); this.invalidate();
    this.presentationFraming();
  }
  sizePipeline() {
    if (!this.pipeline) return;
    const size = this.renderer.getDrawingBufferSize(new THREE.Vector2());
    this.pipeline.setSize(size.x, size.y);
  }
  requestFx(choice) {
    if (choice !== 'auto' && !FX_LEVELS.includes(choice)) throw new RangeError(`Unknown fx request ${choice}`);
    if (choice === this.fx.requested) return;
    const pinned = choice !== 'auto', level = pinned ? choice : 'high';
    Object.assign(this.fx, { requested: choice, pinned });
    Object.assign(this.metrics.fx, { requested: choice, pinned });
    this.governor = createFrameGovernor({ pinned });
    if (level !== this.fx.level) this.setFxLevel(level);
    else this.governor.reset();
  }
  /** Switches the render path; `off` disposes the pipeline and renders directly. */
  setFxLevel(level) {
    this.pipeline?.dispose(); this.pipeline = null;
    this.fx.level = level; this.metrics.fx.level = level;
    if (level !== 'off') { this.pipeline = new CinematicPipeline(this.renderer, this.scene, this.camera, { level }); this.sizePipeline(); }
    this.governor.reset(); this.invalidate();
  }
  // Depth of field only for a port close-up (never the regional atlas, never behind a slide), focused on the camera target.
  closeUpFocus() {
    if (!this.pipeline?.profile.dof) return null;
    const forward = this.camera.getWorldDirection(new THREE.Vector3()), toTarget = this.target.clone().sub(this.camera.position);
    let nearest = null;
    for (const sphere of this.portSpheres) {
      const gap = sphere.center.distanceTo(this.target);
      if (!nearest || gap / sphere.radius < nearest.gap / nearest.sphere.radius) nearest = { sphere, gap };
    }
    return nearest ? closeUpFocus({ distance: toTarget.dot(forward), zoom: this.camera.zoom, targetToPort: nearest.gap,
      portRadius: nearest.sphere.radius, slide: (this.flight?.offset ?? 0) > .3 }) : null;
  }
  // Frame times feed the auto governor; one step down per decision, never back up.
  measureFrame(intervalMs) {
    const gpu = this.gpuTimer.poll();
    for (const ms of gpu) { this.metrics.fx.gpu.push(+ms.toFixed(3)); if (this.metrics.fx.gpu.length > 600) this.metrics.fx.gpu.shift(); }
    const samples = this.gpuTimer.supported ? gpu.map(gpuMs => ({ gpuMs })) : intervalMs == null ? [] : [{ intervalMs }];
    for (const sample of samples) if (this.fx.level !== 'off' && this.governor.sample(sample)) {
      const from = this.fx.level, to = nextLowerLevel(from);
      this.fx.downgrades.push({ at: performance.now(), from, to, ...sample });
      this.setFxLevel(to); return;
    }
  }
  presentationFraming() {
    if (this.flight && this.viewportSize) {
      const { width, height } = this.viewportSize;
      const offset = (this.flight.offset ?? .23) * (this.flight.reveal ?? 1);
      // Keep the whole quay in the right half of a narrower projector frame.
      const fit = this.flight.arrival && width > 700 ? Math.max(1, 1.87 * height / width) : 1;
      this.camera.setViewOffset(width, height, width * ((1 - fit) / 2 - (width > 700 ? fit * offset : 0)),
        height * (1 - fit) / 2, width * fit, height * fit);
    } else this.camera.clearViewOffset();
  }
  setPresentationFlight(profile) {
    if (profile?.id === this.flight?.id) {
      if (this.flight?.arrival && !this.flight.settled) {
        if (this.callbacks.reducedMotion()) this.finishArrival();
        else if (this.callbacks.presentationPaused()) {
          this.flight.textShown = true;
          this.callbacks.slideReveal?.(1);
        }
      }
      return;
    }
    this.flight = profile ? { ...profile, from: profile.arrival ?? this.pose(), elapsed: 0, ambient: this.ambient,
      reveal: profile.arrival ? 0 : 1, settled: false } : null;
    this.callbacks.slideReveal?.(this.flight?.reveal ?? 1);
    this.evidence.covered = new Set(); this.evidence.placement = new Map(); this.coverageKey = null; this.coverageResult = null;
    if (this.radar) this.radar.hidden = new Set(); this.radarCoverageKey = null;
    this.metrics.presentationShadow = null;
    // Separate near-sea-level land from water without changing either geometry.
    this.land.traverse(object => {
      if (!object.isMesh) return;
      object.material.polygonOffset = Boolean(profile);
      object.material.polygonOffsetFactor = profile ? -1 : 0;
      object.material.polygonOffsetUnits = profile ? -1 : 0;
    });
    this.transition = null; this.lastRAF = null; this.lastFlightRender = null; this.presentationFraming();
    if (profile?.arrival && (this.callbacks.reducedMotion() || this.callbacks.presentationPaused())) this.finishArrival();
    else if (profile && this.callbacks.reducedMotion()) { this.setPose(profile.pose, false); this.flight.settled = true; this.warmSettledShot(); }
    else this.invalidate();
  }
  finishArrival() {
    Object.assign(this.flight, { elapsed: PORT_ARRIVAL_SECONDS, reveal: 1, settled: true });
    this.presentationFraming(); this.callbacks.slideReveal?.(1);
    this.setPose(this.flight.pose); this.warmSettledShot();
  }
  pose() { return { position: this.camera.position.toArray(), target: this.target.toArray(), zoom: this.camera.zoom }; }
  // Opportunity radar: demand beacons whose state follows the agent's recorded tool calls (radar-choreography.mjs).
  setGrowthOverlay(data) {
    const key = data ? JSON.stringify(data) : '';
    if (key === this.growthKey) return;
    this.growthKey = key;
    if (!data) { if (this.radar) this.radar.group.visible = false; this.storyChanged = true; this.invalidate(); return; }
    if (!this.radar) {
      this.radar = new RadarLayer(THREE, (lon, lat) => {
        const point = pointToWorld([lon, lat], 60), ray = new THREE.Raycaster(point, new THREE.Vector3(0, -1, 0), 0, 120);
        const hit = ray.intersectObject(this.land, true)[0];
        return new THREE.Vector3(point.x, Math.max(hit?.point.y ?? WATER_LEVEL, WATER_LEVEL) + .02, point.z);
      });
      this.growthOverlay = this.radar.group; this.scene.add(this.radar.group);
    }
    this.radar.setData(data); this.radar.group.visible = true; this.storyChanged = true; this.invalidate();
  }
  // "Carbon made visible": CBAM exposure stacks per import at its destination port (evidence-volumes.mjs).
  // `replay` names a scene that re-plays the default-to-verified change once per entry, after the camera settles.
  setEvidenceStacks(stacks, { replay = null } = {}) {
    const key = stacks ? JSON.stringify(stacks) : '';
    const replaying = Boolean(stacks?.length && replay && replay !== this.evidenceReplay);
    this.evidenceReplay = stacks?.length ? replay : null;
    if (key === this.evidenceKey && !replaying) return;
    this.evidenceKey = key;
    if (stacks) this.evidence.setStacks(stacks);
    if (replaying) this.evidence.replay(PRESENTATION_SETTLE_SECONDS - 1.5);
    this.evidence.group.visible = Boolean(stacks?.length); this.storyChanged = true; this.invalidate();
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
    return { target: sphere.center.toArray(), radius: sphere.radius, berth: this.berthAnchors[index] };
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
  invalidate() { this.dirty = true; this.schedule(); }
  schedule() {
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
          this.precompileFade(levels.detail.userData.berth).catch(error => console.warn(`Fade precompile failed: ${error.message}`));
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
    const reduced = this.callbacks.reducedMotion(), simulating = !this.flight && !this.paused && !reduced;
    // Ambient life (water, clouds, cranes, berthed vessels, animals) runs in work and presentation modes;
    // Pause, Reduce motion and a deterministic capture hold it.
    const held = this.flight ? this.callbacks.presentationPaused() || (this.flight.arrival && this.flight.settled) : this.ambientHeld;
    const ambient = !reduced && !held;
    const settling = Boolean(this.flight) && ambient && !this.flight.settled;
    // Ambient-only frames need no more than 30 fps; camera work and simulation keep the full rate.
    if (ambient && !settling && !simulating && !this.transition && !this.drag && !this.dirty &&
        this.lastAmbientRender != null && now - this.lastAmbientRender < 1000 / 30 - 1) { this.schedule(); return; }
    const delta = this.lastRAF ? Math.min((now - this.lastRAF) / 1000, this.flight ? .25 : .1) : 0;
    // The route simulation and ambient life keep separate clocks: resetting the simulation never rewinds the harbour.
    if (simulating) this.time += delta;
    if (ambient) this.ambient += delta;
    this.lastRAF = now; this.lastAmbientRender = now;
    if (this.flight) { this.lastFlightRender = now; this.flight.ambient = this.ambient; }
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
      const arrival = this.flight.arrival && portArrival(this.flight.from, this.flight.pose, this.flight.elapsed);
      const pose = arrival ? arrival.pose : presentationSettlePose(this.flight.from, this.flight.pose, this.flight.elapsed);
      if (arrival) {
        this.flight.reveal = arrival.reveal;
        this.presentationFraming();
        if (!this.flight.textShown) this.callbacks.slideReveal?.(arrival.reveal);
      }
      this.camera.position.fromArray(pose.position); this.target.fromArray(pose.target); this.camera.zoom = pose.zoom;
      this.camera.lookAt(this.target); this.camera.updateProjectionMatrix(); this.callbacks.cameraChanged(pose);
      if (arrival ? arrival.settled : this.flight.elapsed >= PRESENTATION_SETTLE_SECONDS) { this.flight.settled = true; this.warmSettledShot(); }
    }
    this.updatePortDetail();
    // At berth scale, let distant mountains recede without washing out the quay or the regional map.
    const distance = this.camera.position.distanceTo(this.target), camDist = distance / Math.max(.1, this.camera.zoom);
    const near = 1 - THREE.MathUtils.smoothstep(camDist, 7, 24);
    this.scene.fog.near = THREE.MathUtils.lerp(95, Math.max(2, distance - 1.4), near);
    this.scene.fog.far = THREE.MathUtils.lerp(255, distance + 12, near);
    this.scene.fog.color.set('#3c5262').lerp(this.harborHaze, near);
    this.scene.background.set('#0a2639').lerp(this.harborHaze, near);
    this.clouds.material.uniforms.cloudOpacity.value = .56 - .38 * near;
    // Fade port indicator rings out before they cut through the cargo and cranes.
    for (const [index, levels] of this.portLevels.entries()) {
      const portDist = this.camera.position.distanceTo(this.portSpheres[index].center) / Math.max(.1, this.camera.zoom);
      const fade = THREE.MathUtils.smoothstep(Math.min(camDist, portDist), 10, 22);
      for (const port of [levels.coarse, levels.detail].filter(Boolean)) {
        const ring = port.userData.ring;
        const selected = ring.material.color.getHex() === 0xd99858;
        ring.visible = fade > .01;
        ring.material.opacity = fade * (selected ? .82 : .52);
      }
    }
    // The two staged port shots always open on a moored vessel, independent of the Work voyage clock.
    const clock = this.flight?.arrival ? Math.min(this.flight.elapsed, PORT_ARRIVAL_SECONDS) : this.ambient;
    for (const levels of this.portLevels) animatePort(THREE, levels[levels.tier], clock, { lane: this.voyageHeadings.get(levels.coarse.userData.entityId) });
    this.animateAnimals(clock);
    this.sea.userData.time.value = this.time + clock;
    let storyMoving = false;
    if (this.radar?.group.visible) { storyMoving = this.radar.update({ dt: delta, animate: ambient, clock, camera: this.camera, target: this.target }); this.radar.face(this.camera); }
    if (this.evidence.group.visible) storyMoving = this.evidence.update({ camera: this.camera, target: this.target, dt: delta, animate: ambient, clock }) || storyMoving;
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
    const shadowRange = THREE.MathUtils.clamp(shadowDistance * .6, 2.2, 80);
    this.sun.target.position.fromArray(shadowPose.target);
    this.sun.position.copy(this.sun.target.position).addScaledVector(this.sunDirection, 110);
    this.sun.shadow.normalBias = THREE.MathUtils.clamp(shadowRange * .00045, .0025, .014);
    Object.assign(this.sun.shadow.camera, { left: -shadowRange, right: shadowRange, top: shadowRange, bottom: -shadowRange, far: 230 });
    this.sun.shadow.camera.updateProjectionMatrix();
    this.metrics.presentationShadow = this.flight ? { frame: {
      projection: this.sun.shadow.camera.projectionMatrix.toArray(), target: this.sun.target.position.toArray(),
      light: this.sun.position.toArray(),
    }, terrainDepthBias: this.land.children[0].material.polygonOffset } : null;
    const focus = this.closeUpFocus(), focusTarget = focus?.strength ?? 0;
    // Depth of field eases in and out while things move; held, paused or reduced frames take the exact value.
    this.focusStrength = ambient || settling || this.transition ? this.focusStrength + (focusTarget - this.focusStrength) * Math.min(1, delta * 2.5) : focusTarget;
    if (Math.abs(this.focusStrength - focusTarget) < .002) this.focusStrength = focusTarget;
    if (this.focusStrength !== focusTarget) this.schedule();
    const interval = this.lastRender != null ? now - this.lastRender : null;
    this.gpuTimer.begin();
    const start = performance.now();
    let triangles;
    const reflection = this.pipeline && this.portLevels.some(levels => levels.tier === 'detail')
      ? 1 - THREE.MathUtils.smoothstep(camDist, 8, 16) : 0;
    if (reflection > 0) this.reflection ??= waterReflection(this.sea);
    if (this.reflection) this.reflectHarbor(reflection);
    if (this.pipeline) {
      triangles = this.pipeline.render({ focus: focus && this.focusStrength > .001 ? { ...focus, strength: this.focusStrength } : null,
        distance: camDist });
      this.metrics.fx.frame = this.pipeline.lastFrame;
    } else { this.renderer.render(this.scene, this.camera); triangles = this.renderer.info.render.triangles; this.metrics.fx.frame = null; }
    this.gpuTimer.end();
    this.metrics.renderCount++; this.metrics.renders.push({ at: now, duration: performance.now() - start, triangles });
    // Interval samples (without a GPU timer) only from frames rendered back to back.
    this.measureFrame(this.continuous && interval != null ? interval : null);
    if (this.lastRender) this.metrics.intervals.push(now - this.lastRender);
    this.lastRender = now;
    if (this.metrics.renders.length > 20000) this.metrics.renders.shift();
    if (this.metrics.intervals.length > 20000) this.metrics.intervals.shift();
    // Port labels follow the camera; ambient-only frames with an unchanged camera skip the DOM work.
    const cameraKey = `${this.camera.matrixWorld.elements.join()}|${this.camera.projectionMatrix.elements.join()}`;
    if (this.dirty || this.ship.visible || cameraKey !== this.labelCameraKey)
      this.callbacks.labelsChanged(this.source.ports.map((port, index) => ({ ...this.project(this.portAnchor(port.id)), bounds: this.projectBounds(this.portBounds[index]), id: port.id, name: port.name })),
        this.ship.visible ? { progress: this.time / 22 % 1, elapsed: this.time % 22, loopIndex: Math.floor(this.time / 22), marker: { ...this.project(this.ship.position.toArray()), bounds: this.projectBounds(new THREE.Box3().setFromObject(this.ship)) } } : null);
    // Short data tags for the storytelling layers, placed in the DOM by the app (screen positions).
    if (this.dirty || storyMoving || this.storyChanged || cameraKey !== this.labelCameraKey) {
      // Evidence clusters mostly hidden behind product panels move to a free side of their port, else are skipped
      // (checked once the camera rests).
      if (this.evidence.group.visible && (!this.flight || this.flight.settled) && (cameraKey !== this.coverageKey || this.storyChanged)) {
        const covers = this.callbacks.coverRects(), viewport = this.canvas.getBoundingClientRect(), covered = new Set(), placement = new Map();
        const shares = PLACEMENTS.map((_, index) => new Map(this.evidence.clusterBounds(index).map(({ port, box }) => [port, coveredShare(this.projectBounds(box), covers, viewport)])));
        for (const port of shares[0].keys()) {
          const index = shares.findIndex(share => share.get(port) <= .04);
          if (index < 0) covered.add(port); else placement.set(port, index);
        }
        const key = JSON.stringify([[...covered], [...placement]]);
        if (key !== this.coverageResult) { this.evidence.covered = covered; this.evidence.placement = placement; this.coverageResult = key; this.invalidate(); }
        this.coverageKey = cameraKey;
      }
      if (this.radar?.group.visible && (!this.flight || this.flight.settled) && (cameraKey !== this.radarCoverageKey || this.storyChanged)) {
        const covers = this.callbacks.coverRects(), viewport = this.canvas.getBoundingClientRect();
        const hidden = new Set(this.radar.beaconBounds().filter(({ box }) => coveredShare(this.projectBounds(box), covers, viewport) > .12).map(({ id }) => id));
        if ([...hidden].join() !== [...this.radar.hidden].join()) { this.radar.hidden = hidden; this.invalidate(); }
        this.radarCoverageKey = cameraKey;
      }
      const tags = [...this.evidence.group.visible ? this.evidence.tags() : [], ...this.radar?.group.visible ? this.radar.tags() : []];
      this.callbacks.storyTagsChanged?.(tags.map(tag => ({ ...tag, ...this.project(tag.position) })));
      this.metrics.story = { evidenceStacks: this.evidence.group.visible ? this.evidence.stacks.size : 0, radarBeacons: this.radar?.group.visible ? this.radar.beacons.size : 0,
        probe: Boolean(this.radar?.probe.visible), moving: storyMoving, tags: tags.filter(tag => tag.text).map(tag => tag.text) };
      this.storyChanged = false;
    }
    this.labelCameraKey = cameraKey; this.dirty = false;
    this.continuous = Boolean(this.transition || simulating || (ambient && !(this.flight?.arrival && this.flight.settled)));
    if (this.continuous) this.schedule();
  }
  reflectHarbor(strength) {
    // Only reflect physical harbor geometry. Skip the regional terrain, clouds and illustrative overlays.
    const hidden = strength ? [this.land, this.clouds, this.routes, this.evidence.group, this.radar?.group].filter(o => o?.visible) : [];
    try {
      for (const object of hidden) object.visible = false;
      this.reflection.update(this.renderer, this.scene, this.camera, this.canvas.width, this.canvas.height, strength);
    } finally {
      for (const object of hidden) object.visible = true;
    }
  }
  holdAmbient(held, reset = false) {
    this.ambientHeld = held; if (reset) this.ambient = 0;
    this.lastRAF = null; this.invalidate();
  }
  /** Adds one local animal per port from decoded build-time data; shaders compile asynchronously before first use. */
  async setAnimals(baked) {
    if (this.disposed || this.animalHolders.length) return this.animalHolders.length;
    const holders = this.source.ports.flatMap((port, index) => {
      const speciesId = Object.keys(ANIMAL_SPECIES).find(id => ANIMAL_SPECIES[id].port === port.id);
      if (!speciesId) return [];
      const holder = new THREE.Group(), coarse = this.portLevels[index].coarse, animal = createAnimal(THREE, speciesId, { baked });
      holder.position.copy(coarse.position); holder.quaternion.copy(coarse.quaternion); holder.scale.copy(coarse.scale);
      // A soft character fill: animals often face the camera from their shaded side; terrain does not need it.
      // Fading uses an ordered dither on opaque materials: no see-through limbs and no program switch.
      const { materials, fade } = dressAnimal(animal, speciesId);
      holder.userData = { portId: port.id, speciesId, animal, materials, fade, opacity: 1, choice: null };
      // Soft contact shadow: keeps thin legs grounded when the sun shadow falls away from the camera.
      const blob = animalContactShadow(THREE, this.contactShadowTexture()); holder.userData.blob = blob;
      holder.add(animal, blob); return [holder];
    });
    const staging = new THREE.Group(); staging.add(...holders);
    const started = performance.now();
    await this.compileQuietly(staging);
    // Berthed vessels fade in and out on a voyage: prepare that program variant too.
    for (const levels of this.portLevels) await this.precompileFade(levels.coarse.userData.berth);
    if (this.disposed) { for (const holder of holders) disposeAnimal(holder.userData.animal); return 0; }
    for (const holder of holders) { holder.userData.animal.visible = false; holder.userData.routes = []; }
    this.animals.add(...holders); this.animalHolders = holders;
    this.metrics.animalSpecies = holders.map(holder => holder.userData.speciesId);
    this.metrics.animalTiming = { compileMs: Math.round(performance.now() - started), longestRouteSliceMs: 0 };
    // Route probing raycasts the port models; one candidate per task keeps every slice short.
    const yieldToFrames = () => new Promise(resolve => setTimeout(resolve, 0));
    for (const holder of holders) {
      for (const route of this.animalRoutes(holder)) {
        const slice = performance.now(), valid = route();
        this.metrics.animalTiming.longestRouteSliceMs = Math.max(this.metrics.animalTiming.longestRouteSliceMs, Math.round(performance.now() - slice));
        if (valid) holder.userData.routes.push(valid);
        await yieldToFrames();
        if (this.disposed) return 0;
      }
    }
    this.metrics.animalRoutes = Object.fromEntries(holders.map(holder => [holder.userData.portId, holder.userData.routes.map(route => route.id)]));
    if (this.flight?.settled) this.warmSettledShot();
    this.invalidate();
    return holders.length;
  }
  // Compiles the transparent program variant an object uses while it fades, on a proxy, so the first fade
  // never compiles a shader synchronously mid-presentation. Proxy materials are kept: disposing them would
  // release the cached programs.
  async precompileFade(object) {
    if (!object || this.disposed) return;
    const proxy = object.clone(true), copies = [];
    proxy.traverse(child => {
      if (!child.material) return;
      const fade = source => {
        const copy = source.clone();
        copy.onBeforeCompile = source.onBeforeCompile; copy.customProgramCacheKey = source.customProgramCacheKey;
        copy.transparent = true; copies.push(copy); return copy;
      };
      child.material = Array.isArray(child.material) ? child.material.map(fade) : fade(child.material);
    });
    proxy.traverse(child => { child.visible = true; });
    (this.fadePrograms ??= []).push(...copies);
    await this.compileQuietly(proxy);
  }
  // compileAsync that stops waiting (rather than throwing from its polling timer) once the viewport is disposed.
  async compileQuietly(object) {
    if (this.disposed) return;
    const materials = this.renderer.compile(object, this.camera, this.scene);
    await new Promise(resolve => {
      const check = () => {
        if (this.disposed) { resolve(); return; }
        for (const material of materials) if (this.renderer.properties.get(material).currentProgram?.isReady() === false) { setTimeout(check, 10); return; }
        resolve();
      };
      check();
    });
  }
  contactShadowTexture() {
    return this.contactShadow ??= contactShadowTexture(THREE);
  }
  // Valid candidate routes for one port, with ground heights in the port's local units.
  animalRoutes(holder) {
    const { portId, speciesId } = holder.userData, display = ANIMAL_VISITS.display[speciesId];
    const port = this.portLevels.find(levels => levels.coarse.userData.entityId === portId).coarse;
    const ray = new THREE.Raycaster(), down = new THREE.Vector3(0, -1, 0), local = new THREE.Vector3();
    holder.updateMatrixWorld(true); port.updateMatrixWorld(true);
    const ground = this.groundPatch(port.position, 3.4 * holder.scale.x + 1);
    const toWorld = (x, y, z) => holder.localToWorld(local.set(x, y, z)).clone();
    const blocked = (from, to) => {
      // Horizontal sweeps along the step at foot, body and head height, across the body width.
      const direction = to.clone().sub(from), length = direction.length(); direction.normalize();
      const side = new THREE.Vector3(direction.z, 0, -direction.x).multiplyScalar(.12 * holder.scale.x);
      for (const lift of [.05, display * .55, display * 1.05, display * 1.35]) for (const offset of [-1, 0, 1]) {
        const origin = from.clone().addScaledVector(side, offset); origin.y += lift * holder.scale.y;
        ray.set(origin, direction); ray.far = length;
        if (ray.intersectObject(port, true).length) return true;
      }
      return false;
    };
    // Room overhead for the look-and-rest beat (head up, nothing hanging into the animal).
    const up = new THREE.Vector3(0, 1, 0);
    const roomy = (x, y, z) => { ray.set(toWorld(x, y + .02, z), up); ray.far = display * 1.7 * holder.scale.y; return !ray.intersectObject(port, true).length; };
    holder.userData.ground = ground;
    // One deferred probe per candidate; each returns the validated route or null.
    return ANIMAL_ROUTES.map(route => () => {
      const samples = sampleRoute(route.points, .1), heights = [];
      for (const { point: [x, z] } of samples) {
        if (route.deck) { heights.push(ANIMAL_VISITS.deck); continue; }
        ray.set(toWorld(x, 6, z), down); ray.far = Infinity;
        const hit = ray.intersectObject(ground, false)[0];
        if (!hit || hit.point.y < WATER_LEVEL + .008) return null;
        heights.push(holder.worldToLocal(hit.point.clone()).y);
      }
      for (let index = 1; index < samples.length; index++) {
        const run = samples[index].s - samples[index - 1].s;
        if (Math.abs(heights[index] - heights[index - 1]) > run * .35) return null;
        if (blocked(toWorld(...[samples[index - 1].point[0], heights[index - 1], samples[index - 1].point[1]]),
          toWorld(...[samples[index].point[0], heights[index], samples[index].point[1]]))) return null;
      }
      return { id: route.id, deck: route.deck, points: route.points, samples, heights,
        roomy: samples.map(({ point: [x, z] }, index) => roomy(x, heights[index], z)) };
    });
  }
  // The terrain triangles near one port, so route probes need not test the whole coastline mesh.
  groundPatch(center, radius) {
    const geometry = this.land.children[0].geometry, position = geometry.getAttribute('position'), index = geometry.index.array;
    const inside = vertex => Math.hypot(position.getX(vertex) - center.x, position.getZ(vertex) - center.z) < radius;
    const kept = [];
    for (let face = 0; face < index.length; face += 3) {
      const a = index[face], b = index[face + 1], c = index[face + 2];
      if (inside(a) || inside(b) || inside(c)) for (const vertex of [a, b, c]) kept.push(position.getX(vertex), position.getY(vertex), position.getZ(vertex));
    }
    const patch = new THREE.BufferGeometry(); patch.setAttribute('position', new THREE.Float32BufferAttribute(kept, 3));
    const mesh = new THREE.Mesh(patch, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
    mesh.updateMatrixWorld(true); return mesh;
  }
  // Which samples of a route the resting camera sees: feet, body and head on screen, outside slides and
  // product panels, not hidden by ports or relief. Returns per-sample flags for every third sample.
  routeVisibility(holder, route, camera) {
    const display = ANIMAL_VISITS.display[holder.userData.speciesId], ray = new THREE.Raycaster(), point = new THREE.Vector3();
    // Only the animal's own port and its relief can hide it; other ports are far away.
    const ownPort = this.portLevels.find(levels => levels.coarse.userData.entityId === holder.userData.portId);
    const occluders = [ownPort[ownPort.tier], holder.userData.ground];
    const minimumX = this.flight ? (this.flight.offset > .3 ? -.15 : -.55) : -1, rect = this.canvas.getBoundingClientRect(), covers = this.callbacks.coverRects();
    const visible = (x, y, z) => {
      holder.localToWorld(point.set(x, y, z));
      const ndc = point.clone().project(camera);
      if (ndc.z < -1 || ndc.z > 1 || ndc.x < minimumX || ndc.x > .97 || Math.abs(ndc.y) > .9) return false;
      const px = rect.left + (ndc.x + 1) / 2 * rect.width, py = rect.top + (1 - ndc.y) / 2 * rect.height;
      if (covers.some(cover => px >= cover.left - 8 && px <= cover.right + 8 && py >= cover.top - 8 && py <= cover.bottom + 8)) return false;
      const toPoint = point.clone().sub(camera.position), distance = toPoint.length();
      ray.set(camera.position, toPoint.normalize()); ray.far = distance - .02;
      return !ray.intersectObjects(occluders, true).length;
    };
    const tested = [];
    for (let index = 0; index < route.samples.length; index += 3) {
      const { point: [x, z], s } = route.samples[index], ground = route.heights[index];
      tested.push({ index, share: s / route.samples.at(-1).s,
        seen: [.08, .6, 1.15].every(lift => visible(x, ground + display * lift, z)) });
    }
    // A stop also needs a clean silhouette: nothing in front of the body's length and width (lamps, rails, masts).
    const species = ANIMAL_SPECIES[holder.userData.speciesId], scale = display / species.heightMetres;
    const half = species.lengthMetres * scale * .45, side = species.heightMetres * scale * .3;
    const portIndex = this.source.ports.findIndex(port => port.id === holder.userData.portId), portBox = { left: Infinity, right: -Infinity, top: Infinity, bottom: -Infinity };
    for (const bx of ['min', 'max']) for (const by of ['min', 'max']) for (const bz of ['min', 'max']) {
      const bounds = this.portBounds[portIndex], ndc = point.set(bounds[bx].x, bounds[by].y, bounds[bz].z).project(camera);
      portBox.left = Math.min(portBox.left, ndc.x); portBox.right = Math.max(portBox.right, ndc.x);
      portBox.top = Math.min(portBox.top, ndc.y); portBox.bottom = Math.max(portBox.bottom, ndc.y);
    }
    for (const item of tested) {
      if (!item.seen || item.share < .3 || item.share > .7) continue;
      const next = route.samples[Math.min(route.samples.length - 1, item.index + 1)].point, previous = route.samples[Math.max(0, item.index - 1)].point;
      const length = Math.hypot(next[0] - previous[0], next[1] - previous[1]) || 1, along = [(next[0] - previous[0]) / length, (next[1] - previous[1]) / length];
      const [x, z] = route.samples[item.index].point, ground = route.heights[item.index];
      // Clean: nothing in front of the body, and no port structure (lamps, silos, rails) just behind it.
      const behind = (px, py, pz) => {
        holder.localToWorld(point.set(px, py, pz));
        const direction = point.clone().sub(camera.position).normalize();
        ray.set(point.clone().addScaledVector(direction, .01), direction); ray.far = display * 2.5 * holder.scale.y;
        return ray.intersectObject(ownPort[ownPort.tier], true).length > 0;
      };
      item.clean = [-1, 1].every(a => [-1, 1].every(b => [.3, .95].every(lift => {
        const px = x + along[0] * half * a + along[1] * side * b, py = ground + display * lift, pz = z + along[1] * half * a - along[0] * side * b;
        return visible(px, py, pz) && !behind(px, py, pz);
      })));
      // Share of the animal's screen box that overlaps the port's screen box: seen against open ground, not the port.
      const box = { left: Infinity, right: -Infinity, top: Infinity, bottom: -Infinity };
      for (const a of [-1, 1]) for (const b of [-1, 1]) for (const lift of [0, 1.2]) {
        holder.localToWorld(point.set(x + along[0] * half * a + along[1] * side * b, ground + display * lift, z + along[1] * half * a - along[0] * side * b));
        const ndc = point.project(camera);
        box.left = Math.min(box.left, ndc.x); box.right = Math.max(box.right, ndc.x); box.top = Math.min(box.top, ndc.y); box.bottom = Math.max(box.bottom, ndc.y);
      }
      const width = Math.max(0, Math.min(box.right, portBox.right) - Math.max(box.left, portBox.left));
      const height = Math.max(0, Math.min(box.bottom, portBox.bottom) - Math.max(box.top, portBox.top));
      item.overlap = width * height / Math.max(1e-6, (box.right - box.left) * (box.bottom - box.top));
    }
    return tested;
  }
  // The camera a choice is judged from: where a presentation shot will rest, or the current Work camera.
  restingCamera() {
    if (!this.flight) return this.camera;
    const camera = this.camera.clone(); camera.position.fromArray(this.flight.pose.position); camera.zoom = this.flight.pose.zoom;
    camera.lookAt(...this.flight.pose.target); camera.updateProjectionMatrix(); camera.updateMatrixWorld(true);
    return camera;
  }
  // A port out of shot (or too small to matter) gets no visit, and no raycasting at all.
  portInShot(holder, camera) {
    const portIndex = this.source.ports.findIndex(port => port.id === holder.userData.portId), corner = new THREE.Vector3(), bounds = this.portBounds[portIndex];
    let left = Infinity, right = -Infinity, bottom = Infinity, top = -Infinity;
    for (const bx of ['min', 'max']) for (const by of ['min', 'max']) for (const bz of ['min', 'max']) {
      const ndc = corner.set(bounds[bx].x, bounds[by].y, bounds[bz].z).project(camera);
      if (ndc.z > 1) return false;
      left = Math.min(left, ndc.x); right = Math.max(right, ndc.x); bottom = Math.min(bottom, ndc.y); top = Math.max(top, ndc.y);
    }
    return !(right < -1 || left > 1 || top < -1 || bottom > 1 || right - left < .08);
  }
  evaluateRoute(holder, route, camera, preferred) {
    // Open ground around a stop on land: distance from the port's quay footprint (port-local units).
    const clearance = ([x, z]) => Math.min(.8, Math.hypot(Math.max(0, Math.abs(x) - 1.85), Math.max(0, -.95 - z, z - 1.5)));
    const tested = this.routeVisibility(holder, route, camera), seen = tested.filter(item => item.seen).length / tested.length;
    // Stop where the whole body is seen with its neighbours, with room overhead, in the middle of the route.
    // A clean silhouette (nothing in front or just behind) comes first, then open ground, then the preferred place.
    const stops = tested.filter((item, index) => item.seen && tested[index - 1]?.seen && tested[index + 1]?.seen &&
      item.share >= .3 && item.share <= .7 && route.roomy[item.index]);
    for (const item of stops) item.open = route.deck ? 0 : clearance(route.samples[item.index].point);
    // On land, being seen against open ground beats the preferred place; on the quay the port is the stage.
    const best = stops.sort((a, b) => (b.clean ? 1 : 0) - (a.clean ? 1 : 0) ||
      (route.deck ? 0 : Math.round((a.overlap - b.overlap) * 5)) || Math.round((b.open - a.open) * 10) ||
      Math.abs(a.share - preferred) - Math.abs(b.share - preferred))[0];
    // Arrive and leave out of sight where possible: walk towards the less visible end.
    const ends = share => tested.filter(item => share ? item.share > .82 : item.share < .18);
    const hidden = items => items.length ? items.filter(item => !item.seen).length / items.length : 0;
    const [start, end] = [hidden(ends(0)), hidden(ends(1))];
    return { route, stop: best?.share ?? null, reverse: Math.abs(start - end) < .2 ? null : start > end, seen,
      score: seen + (route.id === 'quay' ? .15 : 0) + .15 * Math.max(start, end) + (best?.clean ? .2 : 0) +
        .4 * (best?.open ?? 0) - (route.deck ? 0 : .6 * (best?.overlap ?? 0)) };
  }
  // Nothing worth watching (covered by panels or structures) means no visit for this shot.
  bestPlan(evaluated, holder = null, key = '') {
    if (holder) (this.metrics.animalPlans ??= {})[holder.userData.portId] = { key, routes: evaluated.map(item => [item.route.id, +item.seen.toFixed(2), item.stop, +item.score.toFixed(2)]) };
    const best = evaluated.filter(item => item.stop != null && item.seen >= .3).sort((a, b) => b.score - a.score)[0];
    return { route: best?.route ?? null, stop: best?.stop ?? null, reverse: best?.reverse ?? null, score: best ? +best.score.toFixed(3) : 0 };
  }
  plans(holder) {
    holder.userData.plans ??= new Map();
    if (holder.userData.plans.size > 64) holder.userData.plans.clear();
    return holder.userData.plans;
  }
  // Route choices depend only on the shot, so they are prepared in short slices after a scene change and cached.
  async warmAnimalPlans(flight) {
    for (const holder of this.animalHolders) for (const preferred of [.5, .42]) {
      if (this.disposed || (this.flight?.id ?? null) !== flight) return;
      const key = `${flight}|${preferred}`, plans = this.plans(holder);
      if (plans.has(key) || !holder.userData.routes.length) continue;
      const camera = this.restingCamera();
      if (!this.portInShot(holder, camera)) { plans.set(key, this.bestPlan([], holder, `${key}|out-of-shot`)); continue; }
      const evaluated = [];
      for (const route of holder.userData.routes) {
        const slice = performance.now();
        evaluated.push(this.evaluateRoute(holder, route, camera, preferred));
        if (this.metrics.animalTiming) this.metrics.animalTiming.longestWarmSliceMs = Math.max(this.metrics.animalTiming.longestWarmSliceMs ?? 0, Math.round(performance.now() - slice));
        await new Promise(resolve => setTimeout(resolve, 0));
        if (this.disposed || (this.flight?.id ?? null) !== flight) return;
      }
      plans.set(key, this.bestPlan(evaluated, holder, key));
    }
  }
  // A jump in ambient time (automation) starts every visit afresh; cached plans per shot stay valid.
  resetAnimalChoices() { for (const holder of this.animalHolders) holder.userData.choice = null; this.ambientJumped = true; }
  // Prepare where this shot's animals will walk once the camera rests (never during camera travel).
  warmSettledShot() {
    const id = this.flight?.id;
    if (!id || this.flight.arrival || !this.animalHolders.length) return;
    setTimeout(() => this.warmAnimalPlans(id).catch(error => console.warn(`Animal plans: ${error.message}`)), 60);
  }
  chooseAnimalRoute(holder, visit, flight) {
    if (!holder.userData.routes.length) return null;
    const preferred = visit % 3 === 1 ? .42 : .5, key = `${flight}|${preferred}`, plans = this.plans(holder);
    let plan = plans.get(key);
    if (!plan) {
      const started = performance.now(), camera = this.restingCamera();
      plan = this.portInShot(holder, camera) ? this.bestPlan(holder.userData.routes.map(route => this.evaluateRoute(holder, route, camera, preferred)), holder, key) : this.bestPlan([], holder, `${key}|out-of-shot`);
      plans.set(key, plan);
      if (this.metrics.animalTiming) this.metrics.animalTiming.longestChoiceMs = Math.max(this.metrics.animalTiming.longestChoiceMs ?? 0, Math.round(performance.now() - started));
    }
    holder.userData.choice = { visit, flight, ...plan };
    return plan.route;
  }
  animateAnimals(clock) {
    const cameraLocal = new THREE.Vector3();
    this.metrics.animals = [];
    for (const holder of this.animalHolders) {
      const { portId, speciesId, animal } = holder.userData, visit = animalVisitIndex(clock, portId);
      // The view a choice was made for: a presentation shot, or (on the Work map) the rounded camera position.
      const flight = this.flight?.id ?? `work:${this.camera.position.toArray().map(value => value.toFixed(1)).join()}`;
      const visitState = route => route ? animalVisit(clock, portId, speciesId, ANIMAL_SPECIES[speciesId], route.points,
        holder.userData.choice?.stop, holder.userData.choice?.reverse) : null;
      // A visit keeps the route chosen when it began; while the animal is away, a new scene re-chooses for its shot.
      const current = holder.userData.choice?.visit === visit ? holder.userData.choice : null;
      let route = current?.route ?? null, state = visitState(route);
      if (visit != null && (!current || current.flight !== flight && !(state?.opacity > 0))) {
        // Never start mid-walk: a choice made after the entrance fade skips the rest of this visit
        // (an explicit jump in ambient time is automation, which may start anywhere).
        const late = !this.ambientJumped && (clock - ANIMAL_VISITS.starts[portId]) % ANIMAL_VISITS.period > ANIMAL_VISITS.fade;
        // While the camera travels, only a prepared plan may start a visit (no raycasting during motion).
        const cached = this.plans(holder).has(`${flight}|${visit % 3 === 1 ? .42 : .5}`);
        if (late) holder.userData.choice = { visit, flight, route: null, stop: null, reverse: null, score: 0 };
        route = late || (this.flight && !this.flight.settled && !cached) ? null : this.chooseAnimalRoute(holder, visit, flight);
        state = visitState(route);
      }
      animal.visible = Boolean(state && state.opacity > .001);
      holder.userData.blob.visible = animal.visible;
      if (!animal.visible) continue;
      const step = route.samples.length > 1 ? route.samples[1].s : 1, index = Math.min(route.samples.length - 2, Math.floor(state.along / step));
      const u = Math.max(0, Math.min(1, (state.along - route.samples[index].s) / step));
      const ground = route.heights[index] + (route.heights[index + 1] - route.heights[index]) * u;
      animal.position.set(state.position[0], ground, state.position[1]); animal.scale.setScalar(state.scale);
      holder.updateMatrixWorld(); cameraLocal.copy(this.camera.position); holder.worldToLocal(cameraLocal);
      const toCamera = Math.atan2(cameraLocal.x - state.position[0], cameraLocal.z - state.position[1]);
      // A clear greeting: when it stops, the animal turns half way to face the audience (the head does the rest).
      animal.rotation.y = state.heading + Math.atan2(Math.sin(toCamera - state.heading), Math.cos(toCamera - state.heading)) * .5 * state.lookWeight;
      animal.updateMatrixWorld(true);
      poseAnimal(animal, { walk: state.walk, cycle: state.cycle, rest: state.rest, look: this.camera.position, lookWeight: state.lookWeight, time: clock });
      const opacity = Math.min(1, state.opacity), species = ANIMAL_SPECIES[speciesId], blob = holder.userData.blob;
      // The footprint shortens as the animal sits.
      blob.position.set(state.position[0], ground + .004, state.position[1]); blob.rotation.y = animal.rotation.y;
      blob.scale.set(species.heightMetres * .62 * state.scale, 1, species.lengthMetres * (1.05 - .3 * state.rest) * state.scale);
      blob.material.opacity = .42 * opacity;
      if (holder.userData.opacity !== opacity) {
        holder.userData.fade.value = opacity;
        animal.traverse(object => { if (object.isMesh) object.castShadow = opacity > .5; });
        holder.userData.opacity = opacity;
      }
      const worldFeet = animal.getWorldPosition(new THREE.Vector3()), head = worldFeet.clone();
      head.y += ANIMAL_SPECIES[speciesId].heightMetres * state.scale * holder.scale.y * 1.4;
      const feet = this.project(worldFeet.toArray()), top = this.project(head.toArray());
      this.metrics.animals.push({ portId, speciesId, visit: state.visit, route: route.id, routeScore: holder.userData.choice.score, stop: holder.userData.choice.stop, reverse: holder.userData.choice.reverse, elapsed: +state.elapsed.toFixed(2), opacity: +opacity.toFixed(3),
        rest: +state.rest.toFixed(3), lookWeight: +state.lookWeight.toFixed(3), walk: +state.walk.toFixed(3),
        screen: { x: Math.round(feet.x), y: Math.round(feet.y), top: Math.round(top.y), height: Math.round(feet.y - top.y), visible: feet.visible } });
    }
    this.ambientJumped = false;
  }
  pause() { this.paused = true; this.transition = null; this.lastRAF = null; this.invalidate(); }
  dispose() {
    if (this.disposed) return;
    if (this.raf) cancelAnimationFrame(this.raf);
    this.raf = null; this.metrics.rafActive = false; this.resizeObserver.disconnect();
    for (const remove of this.listeners) { remove(); this.metrics.listeners--; }
    for (const holder of this.animalHolders) {
      disposeAnimal(holder.userData.animal); holder.userData.ground?.geometry.dispose(); holder.userData.ground?.material.dispose();
    }
    this.contactShadow?.dispose();
    this.reflection?.dispose();
    for (const copy of this.fadePrograms ?? []) copy.dispose();
    for (const layer of [this.evidence, this.radar].filter(Boolean)) { this.scene.remove(layer.group); layer.dispose(); }
    const released = disposeModelResources(this.scene);
    this.metrics.geometryDisposed += released.geometryDisposed; this.metrics.materialDisposed += released.materialDisposed;
    this.sun.shadow.dispose();
    this.terrainDetail?.dispose(); this.terrainDetail = null;
    this.environment.dispose(); this.scene.environment = null;
    this.pipeline?.dispose(); this.pipeline = null; this.gpuTimer.dispose();
    this.renderer.dispose(); this.metrics.rendererDisposed = true; this.disposed = true;
  }
}
