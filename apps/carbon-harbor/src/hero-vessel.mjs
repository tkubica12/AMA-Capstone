import * as THREE from 'three';
import { vesselWorkingFrame, vesselProfile, vesselProfileContract } from './vessel-contract.mjs';

// Original lofted-hull / deck-equipment refinement for the cargo vessel.
// +z bow, -z stern, +y up. Called on the unscaled vessel-local group before batchDetails().

const FRAME = vesselWorkingFrame(true), RISE = FRAME.rise, ORIGINAL_DECK_Y = .298;
const DECK_Y = FRAME.deckY, GUNWALE_Y = .3 + RISE, BULWARK_TOP = .335 + RISE, BULWARK_THICKNESS = .012;
// Accommodation keeps its x/z plan but is compressed vertically above its deck base.
const ACCOMMODATION_HEIGHT = .72, ORIGINAL_ROOF_TOP = .7245;
const accY = y => DECK_Y + ACCOMMODATION_HEIGHT * (y - ORIGINAL_DECK_Y);
const ROOF_SHIFT = accY(ORIGINAL_ROOF_TOP) - ORIGINAL_ROOF_TOP;
const HALF_PLAN = [[0, -.955], [.14, -.955], [.23, -.95], [.29, -.93], [.325, -.89], [.352, -.82], [.372, -.7], [.384, -.5],
  [.39, -.2], [.39, .3], [.388, .5], [.378, .64], [.35, .77], [.31, .9], [.255, 1.02], [.185, 1.12], [.1, 1.21], [.03, 1.285], [0, 1.305]];
// sx: beam scale, bow/stern: aft/forward rake of the ends at that height.
const LEVELS = {
  keel: { y: -.045, sx: .5, bow: .13, stern: .09 }, bilge: { y: -.01, sx: .82, bow: .1, stern: .06 },
  low: { y: .06, sx: .945, bow: .085, stern: .04 }, water: { y: .125, sx: .975, bow: .068, stern: .026 },
  boot: { y: .168, sx: .982, bow: .054, stern: .018 }, mid: { y: .22, sx: .992, bow: .028, stern: .008 },
  upper: { y: .262, sx: .997, bow: .01, stern: 0 }, topside: { y: .346, sx: .9985, bow: .005, stern: 0 }, gunwale: { y: GUNWALE_Y, sx: 1, bow: 0, stern: 0 }
};

const scratch = new THREE.Object3D(), up = new THREE.Vector3(0, 1, 0);

const place = (position, scale, rotation = [0, 0, 0]) => {
  scratch.position.set(...position); scratch.rotation.set(...rotation); scratch.scale.set(...scale); scratch.updateMatrix();
  return scratch.matrix.clone();
};
const box = (x, y, z, w, h, d, ry = 0) => place([x, y, z], [w, h, d], [0, ry, 0]);
const rod = (from, to, diameter) => {
  const a = new THREE.Vector3(...from), b = new THREE.Vector3(...to), direction = b.clone().sub(a);
  scratch.position.copy(a).add(b).multiplyScalar(.5);
  scratch.quaternion.setFromUnitVectors(up, direction.clone().normalize());
  scratch.scale.set(diameter, direction.length(), diameter); scratch.updateMatrix();
  return scratch.matrix.clone();
};

function halfPlan(samples = 34) {
  const first = HALF_PLAN[1], last = HALF_PLAN[HALF_PLAN.length - 2];
  const control = [[-first[0], 0, first[1]], ...HALF_PLAN.map(([x, z]) => [x, 0, z]), [-last[0], 0, last[1]]]
    .map(point => new THREE.Vector3(...point));
  const curve = new THREE.CatmullRomCurve3(control, false, 'centripetal');
  const points = [];
  for (let step = 0; step < samples; step++) {
    const t = (1 + step / (samples - 1) * (HALF_PLAN.length - 1)) / (control.length - 1), p = curve.getPoint(t);
    points.push([step === 0 || step === samples - 1 ? 0 : Math.max(0, p.x), p.z]);
  }
  return points;
}
const HALF = halfPlan();

function planRing({ sx, bow, stern }) {
  const shape = ([x, z]) => {
    const bowWeight = z > .58 ? Math.pow((z - .58) / .725, 1.4) : 0, sternWeight = z < -.5 ? Math.pow((-.5 - z) / .455, 1.5) : 0;
    return [x * sx * (1 - .1 * bowWeight * (1 - sx)), z - bow * bowWeight + stern * sternWeight];
  };
  const right = HALF.map(shape), left = HALF.slice(1, -1).map(([x, z]) => shape([-x, z])).reverse();
  return [...right, ...left];
}

function offsetRing(ring, distance) {
  let area = 0;
  for (let i = 0; i < ring.length; i++) { const [x, z] = ring[i], [nx, nz] = ring[(i + 1) % ring.length]; area += x * nz - nx * z; }
  const sign = area > 0 ? 1 : -1;
  return ring.map((point, i) => {
    const previous = ring[(i + ring.length - 1) % ring.length], next = ring[(i + 1) % ring.length];
    let tx = next[0] - previous[0], tz = next[1] - previous[1]; const length = Math.hypot(tx, tz) || 1; tx /= length; tz /= length;
    return [point[0] + sign * tz * distance, point[1] - sign * tx * distance];
  });
}

const ringAt = (level, offset = 0, y = level.y) => offsetRing(planRing(level), offset).map(([x, z]) => [x, y, z]);

// Rings are listed bottom-to-top (or outer-to-inner); triangles face away from the ring-order cross product.
function loft(rings) {
  const count = rings[0].length, positions = [], indices = [];
  rings.forEach(ring => ring.forEach(point => positions.push(...point)));
  for (let k = 0; k < rings.length - 1; k++) for (let i = 0; i < count; i++) {
    const j = (i + 1) % count, a = k * count + i, b = k * count + j, c = (k + 1) * count + j, d = (k + 1) * count + i;
    indices.push(a, c, b, a, d, c);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices); geometry.computeVertexNormals();
  return geometry;
}

function keelCap(ring) {
  const positions = [], indices = [], center = ring.reduce((sum, p) => [sum[0] + p[0] / ring.length, p[1], sum[2] + p[2] / ring.length], [0, 0, 0]);
  positions.push(...center); ring.forEach(point => positions.push(...point));
  for (let i = 0; i < ring.length; i++) indices.push(0, 1 + i, 1 + (i + 1) % ring.length);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices); geometry.computeVertexNormals();
  return geometry;
}

function chamferBox(width, height, depth) {
  const bevel = Math.min(.03, height / 6, width / 10, depth / 10), shape = new THREE.Shape();
  shape.moveTo(-width / 2 + bevel, -depth / 2 + bevel); shape.lineTo(width / 2 - bevel, -depth / 2 + bevel);
  shape.lineTo(width / 2 - bevel, depth / 2 - bevel); shape.lineTo(-width / 2 + bevel, depth / 2 - bevel); shape.closePath();
  const geometry = new THREE.ExtrudeGeometry(shape, { depth: height - 2 * bevel, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 2, steps: 1 });
  geometry.rotateX(-Math.PI / 2); geometry.translate(0, -height / 2 + bevel, 0);
  return geometry;
}

function deckPlateGeometry() {
  const outline = ringAt(LEVELS.gunwale, -BULWARK_THICKNESS - .004), shape = new THREE.Shape(outline.map(p => new THREE.Vector2(p[0], -p[2])));
  const hole = new THREE.Path(), x = .262, z0 = -.735, z1 = .695;
  hole.moveTo(-x, -z0); hole.lineTo(x, -z0); hole.lineTo(x, -z1); hole.lineTo(-x, -z1); hole.closePath();
  shape.holes.push(hole);
  const geometry = new THREE.ShapeGeometry(shape);
  geometry.rotateX(-Math.PI / 2); geometry.translate(0, DECK_Y, 0);
  return geometry;
}

export function refineHeroVessel(group, { detail, loading } = {}) {
  if (detail === false) return;
  const children = [...group.children];
  const isExtrude = mesh => mesh.isMesh && mesh.geometry.type === 'ExtrudeGeometry';
  const hullMesh = children.find(mesh => isExtrude(mesh) && mesh.geometry.parameters.options.depth === .22 && mesh.scale.y === 1);
  const waterlineMesh = children.find(mesh => isExtrude(mesh) && mesh.geometry.parameters.options.depth === .22 && mesh.scale.y < 1);
  const forecastle = children.find(mesh => isExtrude(mesh) && mesh.geometry.parameters.options.depth === .055);
  const bridge = children.find(mesh => isExtrude(mesh) && Math.abs(mesh.position.y - .65) < 1e-6);
  const roof = children.find(mesh => mesh.isMesh && mesh.geometry.type === 'BoxGeometry' && mesh.geometry.parameters.width === .51 && mesh.geometry.parameters.height === .025);
  if (!hullMesh || !waterlineMesh || !forecastle || !bridge || !roof)
    throw new Error('Hero vessel refinement requires the complete baseline hull and accommodation');
  const keep = new Set([forecastle, bridge, roof]);
  const glazing = group.getObjectByName('navigation-glazing');
  const hullMaterial = hullMesh.material, deckMaterial = forecastle.material, cabinMaterial = bridge.material;
  if (!glazing?.getObjectByName('bridge-window-gasket'))
    throw new Error('Hero vessel refinement requires the navigation glazing assembly');
  const bootMaterial = waterlineMesh.material;
  // Retained bridge block, roof and glazing share one vertical compression about the new accommodation base.
  bridge.position.y = accY(bridge.position.y); bridge.scale.y *= ACCOMMODATION_HEIGHT;
  roof.position.y = accY(roof.position.y); roof.scale.y *= ACCOMMODATION_HEIGHT;
  glazing.scale.y *= ACCOMMODATION_HEIGHT; glazing.position.y += accY(0);
  const unitBox = new THREE.BoxGeometry(1, 1, 1);
  const unitCylinder = new THREE.CylinderGeometry(.5, .5, 1, 14);
  const taperedCylinder = new THREE.CylinderGeometry(.3, .5, 1, 12);
  const unitSphere = new THREE.SphereGeometry(.5, 14, 8);

  const removedGeometries = new Set(), removedMaterials = new Set();
  for (const mesh of children) {
    if (!mesh.isMesh || mesh.name || keep.has(mesh)) continue;
    group.remove(mesh); removedGeometries.add(mesh.geometry); removedMaterials.add(mesh.material);
  }

  const standard = (color, roughness, metalness = 0) => new THREE.MeshStandardMaterial({ color, roughness, metalness });
  const owned = [];
  const own = material => { owned.push(material); return material; };
  const antifouling = own(standard('#5c2b27', .72, .1)), rubStrake = own(standard('#1c282c', .55, .35));
  const bulwarkInside = own(standard('#586867', .78, .12)), coaming = own(standard('#4b6066', .7, .28));
  const hatchCover = own(standard('#8b4c3b', .62, .14)), crane = own(standard('#d0a43a', .5, .22));
  const windowGlass = own(standard('#1b2d35', .22, .3)), steel = own(standard('#9fb0b2', .4, .5));
  const darkSteel = own(standard('#2a373c', .6, .4));

  const mesh = (name, geometry, material, parent = group) => {
    const result = new THREE.Mesh(geometry, material); result.name = name;
    result.castShadow = true; result.receiveShadow = true; parent.add(result); return result;
  };
  const instanced = (name, geometry, material, matrices) => {
    if (!matrices.length) return null;
    const result = new THREE.InstancedMesh(geometry, material, matrices.length); result.name = name;
    result.castShadow = true; result.receiveShadow = true;
    matrices.forEach((matrix, index) => result.setMatrixAt(index, matrix));
    result.instanceMatrix.needsUpdate = true; result.computeBoundingBox(); result.computeBoundingSphere();
    group.add(result); return result;
  };

  // Hull: antifouling, boot-topping, painted topsides, rub strake, bulwark and deck plating.
  const L = LEVELS;
  mesh('hero-hull-underwater', (() => {
    const rings = [L.keel, L.bilge, L.low, L.water].map(level => ringAt(level));
    const sides = loft(rings), cap = keelCap(rings[0]);
    return mergeGeometries([sides, cap]);
  })(), antifouling);
  mesh('hero-hull-boot-topping', loft([ringAt(L.water), ringAt(L.boot)]), bootMaterial);
  mesh('hero-hull-topsides', loft([ringAt(L.boot), ringAt(L.mid), ringAt(L.upper), ringAt(L.topside), ringAt(L.gunwale)]), hullMaterial);
  mesh('hero-hull-rub-strake', loft([ringAt(L.mid, 0, .2), ringAt(L.mid, .009, .207), ringAt(L.mid, .009, .234), ringAt(L.mid, 0, .241)]), rubStrake);
  const top = (offset, y = BULWARK_TOP) => ringAt(L.gunwale, offset, y);
  mesh('hero-bulwark-outer', loft([ringAt(L.gunwale), top(.004), top(-BULWARK_THICKNESS)]), hullMaterial);
  mesh('hero-bulwark-inner', loft([top(-BULWARK_THICKNESS, GUNWALE_Y), top(-BULWARK_THICKNESS)].reverse().map(ring => ring)), bulwarkInside);
  mesh('hero-main-deck-plating', deckPlateGeometry(), deckMaterial).receiveShadow = true;

  // Hatch coamings, folding covers and stiffeners; the receiving hold keeps its own assembly.
  const coamings = [], lids = [], ribs = [], cleats = [];
  [-.27, -.03, .21, .45].forEach((z, index) => {
    if (loading && index === 1) return;
    for (const side of [-1, 1]) {
      coamings.push(box(side * .208, .3275 + RISE, z, .016, .055, .2), box(0, .3275 + RISE, z + side * .092, .4, .055, .016));
      lids.push(box(0, .361 + RISE, z + side * .047, .4, .02, .086));
      for (const x of [-.15, -.075, 0, .075, .15]) ribs.push(box(x, .3755 + RISE, z + side * .047, .01, .008, .074));
      for (const x of [-.18, .18]) cleats.push(box(x, .372 + RISE, z + side * .09, .02, .014, .01));
    }
  });
  instanced('hero-hatch-coamings', unitBox, coaming, coamings);
  instanced('hero-hatch-covers', unitBox, hatchCover, lids);
  instanced('hero-hatch-stiffeners', unitBox, hatchCover, ribs);
  instanced('hero-hatch-cleats', unitBox, darkSteel, cleats);

  // Accommodation: chamfered tiers under the retained bridge block and its glazing.
  const lower = mesh('hero-cabin-lower', chamferBox(.48, .172 * ACCOMMODATION_HEIGHT, .41), cabinMaterial); lower.position.set(0, accY(.386), -.59);
  const middle = mesh('hero-cabin-middle', chamferBox(.4, .125 * ACCOMMODATION_HEIGHT, .33), cabinMaterial); middle.position.set(0, accY(.5325), -.6);
  const abox = (x, y, z, w, h, d) => box(x, accY(y), z, w, h * ACCOMMODATION_HEIGHT, d);
  const decks = [abox(0, .472, -.59, .5, .012, .43), abox(0, .603, -.6, .44, .012, .35)];
  const paleDetails = [...decks];
  for (const side of [-1, 1]) {
    paleDetails.push(abox(side * .265, .6, -.6, .08, .014, .32), abox(side * .303, .64, -.6, .006, .006, .27));
    for (const z of [-.73, -.6, -.47]) paleDetails.push(abox(side * .303, .622, z, .006, .036, .006));
    // Reuse the isolated aft posts as bearing struts from the lower deck to each bridge wing.
    paleDetails.push(rod([side * .229, accY(.478), -.6], [side * .294, accY(.593), -.6], .024));
  }
  instanced('hero-cabin-decks-and-rails', unitBox, cabinMaterial, paleDetails);
  const windows = [];
  for (let step = -3; step <= 3; step++) windows.push(abox(step * .06, .41, -.383, .036, .042, .008));
  for (let step = -2.5; step <= 2.5; step++) windows.push(abox(step * .06, .53, -.433, .036, .04, .008));
  for (const side of [-1, 1]) {
    for (const z of [-.73, -.665, -.6, -.535, -.47]) windows.push(abox(side * .24, .41, z, .008, .042, .034));
    for (const z of [-.7, -.64, -.58, -.52]) windows.push(abox(side * .2, .53, z, .008, .04, .034));
  }
  instanced('hero-cabin-windows', unitBox, windowGlass, windows);

  // Funnel and mast above the retained roof.
  const funnel = mesh('hero-funnel', new THREE.CylinderGeometry(.034, .044, .15, 24), hullMaterial);
  funnel.scale.set(1.35, 1, 1); funnel.position.set(0, .8 + ROOF_SHIFT, -.7); funnel.rotation.x = -.05;
  const band = mesh('hero-funnel-band', new THREE.CylinderGeometry(.0415, .0425, .026, 24), cabinMaterial);
  band.scale.set(1.35, 1, 1); band.position.set(0, .795 + ROOF_SHIFT, -.7); band.rotation.x = -.05;
  const funnelCap = mesh('hero-funnel-cap', new THREE.CylinderGeometry(.036, .036, .008, 24), darkSteel);
  funnelCap.scale.set(1.35, 1, 1); funnelCap.position.set(0, .878 + ROOF_SHIFT, -.7098); funnelCap.rotation.x = -.05;
  instanced('hero-mast', taperedCylinder, steel, [rod([0, ORIGINAL_ROOF_TOP + ROOF_SHIFT, -.52], [0, 1.06 + ROOF_SHIFT, -.52], .02)]);
  instanced('hero-mast-fittings', unitBox, steel, [box(0, .97 + ROOF_SHIFT, -.52, .15, .009, .009), box(0, 1.075 + ROOF_SHIFT, -.52, .11, .01, .014), box(0, .85 + ROOF_SHIFT, -.52, .06, .008, .008)]);

  // Deck cranes beside the hatches; hooks stay clear of the receiving hold ray.
  const pedestals = [], booms = [], houses = [], wires = [], blocks = [];
  for (const [side, z] of [[1, -.15], [-1, -.15], [1, .33], [-1, .33]]) {
    const x = side * .3, pivot = [x, .445 + RISE, z], tip = [x - side * .235, .6 + RISE, z];
    pedestals.push(rod([x, DECK_Y, z], [x, .4 + RISE, z], .072));
    houses.push(box(x, .423 + RISE, z, .055, .046, .073, 0));
    booms.push(rod(pivot, tip, .02));
    wires.push(rod(tip, [tip[0], .395 + RISE, z], .0035), rod(tip, [x + side * .03, .49 + RISE, z], .004));
    blocks.push(box(tip[0], .385 + RISE, z, .022, .02, .018));
  }
  const housing = new THREE.BoxGeometry(1, 1, 1), housingPositions = housing.attributes.position;
  for (let i = 0; i < housingPositions.count; i++) if (housingPositions.getY(i) > 0) {
    housingPositions.setX(i, housingPositions.getX(i) * .7);
    housingPositions.setZ(i, housingPositions.getZ(i) * .8);
  }
  housing.computeVertexNormals();
  instanced('hero-crane-pedestals', taperedCylinder, crane, pedestals);
  instanced('hero-crane-houses', housing, crane, houses);
  instanced('hero-crane-booms', taperedCylinder, crane, booms);
  instanced('hero-crane-wires', unitCylinder, darkSteel, wires);
  instanced('hero-crane-blocks', unitBox, darkSteel, blocks);

  // Mooring bitts at the fixed line attachment points, plus windlass and bow fittings.
  const bittBases = [], bittPosts = [], bittBars = [];
  for (const side of [-1, 1]) for (const z of [.83, -.76]) {
    const x = side * .255;
    bittBases.push(box(x, DECK_Y + .006, z, .07, .016, .08));
    for (const dz of [-.022, .022]) bittPosts.push(rod([x, DECK_Y, z + dz], [x, .357 + RISE, z + dz], .024));
    bittBars.push(box(x, FRAME.mooringY, z, .016, .014, .07));
  }
  instanced('hero-mooring-bitt-bases', unitBox, darkSteel, bittBases);
  instanced('hero-mooring-bitt-posts', unitCylinder, darkSteel, bittPosts);
  instanced('hero-mooring-bitt-bars', unitBox, darkSteel, bittBars);
  const windlass = [box(0, .352 + RISE, .94, .17, .02, .11)];
  const drums = [rod([-.1, .375 + RISE, .94], [.1, .375 + RISE, .94], .034), rod([-.052, .352 + RISE, 1.06], [-.052, .39 + RISE, 1.06], .02), rod([.052, .352 + RISE, 1.06], [.052, .39 + RISE, 1.06], .02)];
  instanced('hero-windlass-base', unitBox, darkSteel, windlass);
  instanced('hero-windlass-drums', unitCylinder, crane, drums);
  forecastle.geometry.computeBoundingBox();
  forecastle.position.y += RISE;
  const foredeckY = forecastle.geometry.boundingBox.max.y + RISE, rails = [];
  const edge = forecastle.geometry.parameters.shapes.getPoints(12)
    .map(point => [-point.x * .95, .67 + (point.y - .67) * .97]);
  for (let i = 0; i < edge.length - 1; i++) {
    const [x, z] = edge[i], [nx, nz] = edge[i + 1];
    if (z < .671 && nz < .671) continue;
    for (const height of [.032, .061])
      rails.push(rod([x, foredeckY + height, z], [nx, foredeckY + height, nz], .004));
    if (i % 3 === 0 || z < .671)
      rails.push(rod([x, foredeckY, z], [x, foredeckY + .061, z], .005));
  }
  const [lastX, lastZ] = edge.at(-1);
  rails.push(rod([lastX, foredeckY, lastZ], [lastX, foredeckY + .061, lastZ], .005));
  instanced('hero-forecastle-rails', unitCylinder, steel, rails);
  const hawse = [-1, 1].map(side => {
    const point = new THREE.Vector3(side * .289, .235 + RISE, .95), outward = new THREE.Vector3(side * .88, 0, .47).normalize();
    return rod(point.toArray(), point.clone().addScaledVector(outward, .02).toArray(), .036);
  });
  instanced('hero-hawse-pipes', unitCylinder, darkSteel, hawse);

  // Lifeboats on cradles beside the accommodation.
  const boats = [], cradles = [];
  for (const side of [-1, 1]) {
    boats.push(place([side * .293, .382 + RISE, -.64], [.062, .048, .2]));
    const cradleTop = .366 + RISE;
    for (const z of [-.7, -.58]) cradles.push(box(side * .293, (DECK_Y + cradleTop) / 2, z, .05, cradleTop - DECK_Y, .016));
  }
  instanced('hero-lifeboats', unitSphere, crane, boats);
  instanced('hero-lifeboat-cradles', unitBox, darkSteel, cradles);

  for (const geometry of removedGeometries) geometry.dispose();
  const used = new Set();
  group.traverse(object => { if (object.material) used.add(object.material); });
  for (const material of removedMaterials) if (!used.has(material)) material.dispose();
  group.userData.heroVessel = { ownedMaterials: owned };
}

function mergeGeometries(list) {
  const positions = [], indices = [];
  let offset = 0;
  for (const geometry of list) {
    const array = geometry.attributes.position.array;
    for (let i = 0; i < array.length; i++) positions.push(array[i]);
    for (const index of geometry.index.array) indices.push(index + offset);
    offset += array.length / 3; geometry.dispose();
  }
  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  merged.setIndex(indices); merged.computeVertexNormals();
  return merged;
}

/**
 * Opt-in profiles decorate a completed, detailed world.vessel() model, before scene placement.
 * Unprofiled/coarse factory behavior is untouched. The inner group remains the attachment frame.
 */
export function applyVesselProfile(model, profileId) {
  const profile = vesselProfile(profileId), contract = vesselProfileContract(profile.id);
  if (model.userData.vesselProfile) {
    if (model.userData.vesselProfile.profileId !== profile.id) throw new Error('A vessel profile cannot be replaced in place');
    return model;
  }
  const group = model.children[0];
  if (!group?.userData.heroVessel)
    throw new Error('Vessel illustration profiles require a complete detailed vessel; omit profile for the coarse factory');
  const required = [
    'hero-hatch-coamings', 'hero-hatch-covers', 'hero-hatch-stiffeners', 'hero-hatch-cleats',
    'hero-crane-pedestals', 'hero-crane-houses', 'hero-crane-booms', 'hero-crane-wires', 'hero-crane-blocks',
    'hero-main-deck-plating', 'hero-cabin-lower',
  ];
  const parts = new Map(required.map(name => [name, group.getObjectByName(name)]));
  if ([...parts.values()].some(part => !part)) throw new Error('Vessel profile requires the complete unprofiled deck equipment');
  const hold = group.getObjectByName('receiving-hold'), loading = Boolean(hold);
  const workingDeck = group.getObjectByName('working-deck');
  if (loading && !workingDeck) throw new Error('Loading vessel profile requires the working deck aperture');
  const coamings = [], lids = [], ribs = [], cleats = [];
  for (const { z, length, coamingHeight = .055 } of profile.hatches) {
    if (loading && z === FRAME.receivingHatch[2]) continue;
    const end = length / 2 - .008, lidOffset = length / 4 - .003, lidLength = length / 2 - .014;
    for (const side of [-1, 1]) {
      coamings.push(box(side * .208, DECK_Y + coamingHeight / 2, z, .016, coamingHeight, length),
        box(0, DECK_Y + coamingHeight / 2, z + side * end, .4, coamingHeight, .016));
      lids.push(box(0, DECK_Y + coamingHeight + .008, z + side * lidOffset, .4, .02, lidLength));
      for (const x of [-.11, .11])
        ribs.push(box(x, DECK_Y + coamingHeight + .022, z + side * lidOffset, .018, .008, lidLength - .012));
      for (const x of [-.18, .18]) cleats.push(box(x, DECK_Y + coamingHeight + .019, z + side * (length / 2 - .01), .02, .014, .01));
    }
  }
  const pedestals = [], houses = [], booms = [], wires = [], blocks = [];
  for (const [side, z] of profile.cranes) {
    const x = side * .3, pivot = [x, .445 + RISE, z], tip = [x - side * .235, .6 + RISE, z];
    const beneath = profile.hatches.filter(hatch => Math.abs(z - hatch.z) <= hatch.length / 2);
    const hookY = Math.max(.385 + RISE, ...beneath.map(hatch => DECK_Y + (hatch.coamingHeight ?? .055) + .018 + .025));
    pedestals.push(rod([x, DECK_Y, z], [x, .4 + RISE, z], .072));
    houses.push(box(x, .423 + RISE, z, .055, .046, .073));
    booms.push(rod(pivot, tip, .02));
    wires.push(rod(tip, [tip[0], hookY + .01, z], .0035), rod(tip, [x + side * .03, .49 + RISE, z], .004));
    blocks.push(box(tip[0], hookY, z, .022, .02, .018));
  }
  const replacements = [
    ['hero-hatch-coamings', coamings], ['hero-hatch-covers', lids], ['hero-hatch-stiffeners', ribs], ['hero-hatch-cleats', cleats],
    ['hero-crane-pedestals', pedestals], ['hero-crane-houses', houses], ['hero-crane-booms', booms],
    ['hero-crane-wires', wires], ['hero-crane-blocks', blocks],
  ];
  for (const [name, matrices] of replacements) {
    const part = parts.get(name);
    if (!part.isInstancedMesh || matrices.length > part.instanceMatrix.count)
      throw new Error(`Vessel profile exceeds the retained instance allocation: ${name}`);
  }
  const removedGeometries = new Set();
  for (const [name, matrices] of replacements) {
    let part = parts.get(name);
    if (!matrices.length) {
      part.removeFromParent(); part.dispose(); removedGeometries.add(part.geometry);
      continue;
    }
    if (matrices.length < part.instanceMatrix.count) {
      const smaller = new THREE.InstancedMesh(part.geometry, part.material, matrices.length);
      smaller.name = name; smaller.castShadow = part.castShadow; smaller.receiveShadow = part.receiveShadow;
      part.removeFromParent(); part.dispose(); group.add(smaller); part = smaller; parts.set(name, part);
    }
    part.count = matrices.length;
    matrices.forEach((matrix, index) => part.setMatrixAt(index, matrix));
    part.instanceMatrix.needsUpdate = true; part.computeBoundingBox(); part.computeBoundingSphere();
  }
  // The legacy closed model has a central deck cutout. Named profiles close it under the
  // coamings with a bearing plate; loading models already own a deck with a true hold aperture.
  if (!loading) {
    const plate = new THREE.Mesh(parts.get('hero-hatch-coamings').geometry, parts.get('hero-main-deck-plating').material);
    plate.name = 'hero-profile-working-deck'; plate.scale.set(.528, .016, 1.438); plate.position.set(0, DECK_Y - .008, -.02);
    plate.castShadow = true; plate.receiveShadow = true; group.add(plate);
  } else if (contract.loading.receivingLengthScale !== 1) {
    const shape = new THREE.Shape(), opening = new THREE.Path(), aperture = contract.loading.clearApertureLocal;
    shape.moveTo(-.27, -.745); shape.lineTo(.27, -.745); shape.lineTo(.27, .705); shape.lineTo(-.27, .705); shape.closePath();
    opening.moveTo(aperture.x[0], aperture.z[0]); opening.lineTo(aperture.x[0], aperture.z[1]);
    opening.lineTo(aperture.x[1], aperture.z[1]); opening.lineTo(aperture.x[1], aperture.z[0]); opening.closePath();
    shape.holes.push(opening);
    const geometry = new THREE.ExtrudeGeometry(shape, { depth: .052, bevelEnabled: true, bevelSize: .004, bevelThickness: .004, bevelSegments: 2 });
    geometry.rotateX(-Math.PI / 2); geometry.rotateY(Math.PI); geometry.translate(0, .254 + RISE, 0);
    removedGeometries.add(workingDeck.geometry); workingDeck.geometry = geometry;
    hold.scale.z = contract.loading.receivingLengthScale;
  }
  const cabin = parts.get('hero-cabin-lower');
  cabin.geometry.computeBoundingBox();
  cabin.position.y -= cabin.position.y + cabin.geometry.boundingBox.min.y - DECK_Y;
  refineProfileStructure(group, profile, removedGeometries);
  const retainedGeometries = new Set();
  group.traverse(object => { if (object.geometry) retainedGeometries.add(object.geometry); });
  for (const geometry of removedGeometries) if (!retainedGeometries.has(geometry)) geometry.dispose();
  group.scale.fromArray(contract.modelScale); group.position.y = contract.modelLift;
  model.userData.vesselProfile = {
    profileId: profile.id, illustrative: true, qualification: contract.qualification,
    hatchCount: profile.hatches.length, closedHatchCount: profile.hatches.length - Number(loading),
    craneCount: profile.cranes.length, loading,
    accommodationTiers: profile.structure.accommodationTiers, funnels: profile.structure.funnels, mast: profile.structure.mast,
  };
  return model;
}

function refineProfileStructure(group, profile, removedGeometries) {
  const structure = profile.structure;
  const batch = (name, matrices) => {
    const original = group.getObjectByName(name);
    let result = original;
    if (!original.isInstancedMesh || original.instanceMatrix.count !== matrices.length) {
      result = new THREE.InstancedMesh(original.geometry, original.material, matrices.length);
      result.name = name; result.castShadow = original.castShadow; result.receiveShadow = original.receiveShadow;
      original.removeFromParent(); if (original.isInstancedMesh) original.dispose(); group.add(result);
    }
    result.count = matrices.length;
    matrices.forEach((matrix, index) => result.setMatrixAt(index, matrix));
    result.instanceMatrix.needsUpdate = true; result.computeBoundingBox(); result.computeBoundingSphere();
    return result;
  };
  const deform = point => {
    const result = point.clone();
    if (point.z > .95) {
      const t = Math.min(1, (point.z - .95) / .36);
      result.x *= 1 + (structure.bowBeam - 1) * t;
      result.z = .95 + (point.z - .95) * structure.bowRun;
    } else if (point.z < -.82) result.z = -.82 + (point.z + .82) * structure.sternRun;
    return result;
  };
  const forecastle = group.children.find(object => object.isMesh && !object.name &&
    object.geometry.type === 'ExtrudeGeometry' && object.geometry.parameters.options.depth === .055);
  const bridge = group.children.find(object => object.isMesh && !object.name &&
    object.geometry.type === 'ExtrudeGeometry' && object.position.y > DECK_Y + .2);
  const roof = group.children.find(object => object.isMesh && !object.name &&
    object.geometry.type === 'BoxGeometry' && object.geometry.parameters.width === .51);
  if (!forecastle || !bridge || !roof) throw new Error('Profile structure requires the retained forecastle, bridge and roof');
  if (structure.bowRun !== 1 || structure.sternRun !== 1) {
    const shell = group.children.filter(object => object.isMesh &&
      (object.name.startsWith('hero-hull-') || object.name.startsWith('hero-bulwark-') || object.name === 'hero-main-deck-plating'));
    for (const object of [...shell, forecastle]) {
      const geometry = object.geometry, positions = geometry.attributes.position;
      for (let vertex = 0; vertex < positions.count; vertex++) {
        const point = deform(new THREE.Vector3().fromBufferAttribute(positions, vertex));
        positions.setXYZ(vertex, point.x, point.y, point.z);
      }
      positions.needsUpdate = true; geometry.computeVertexNormals(); geometry.computeBoundingBox(); geometry.computeBoundingSphere();
    }
    for (const name of ['hero-forecastle-rails', 'hero-windlass-drums', 'hero-hawse-pipes']) {
      const object = group.getObjectByName(name), matrices = [];
      for (let index = 0; index < object.count; index++) {
        const matrix = new THREE.Matrix4(); object.getMatrixAt(index, matrix);
        const start = deform(new THREE.Vector3(0, -.5, 0).applyMatrix4(matrix));
        const end = deform(new THREE.Vector3(0, .5, 0).applyMatrix4(matrix));
        const diameter = new THREE.Vector3().setFromMatrixScale(matrix).x;
        matrices.push(rod(start.toArray(), end.toArray(), diameter));
      }
      batch(name, matrices);
    }
  }
  const roofY = ORIGINAL_ROOF_TOP + ROOF_SHIFT;
  if (structure.funnels === 'twin-oval') {
    const height = .23, base = roofY - .002, xs = [-.105, .105], z = -.678;
    batch('hero-funnel', xs.map(x => place([x, base + height / 2, z], [1.05, height / .15, 1.2])));
    batch('hero-funnel-band', xs.map(x => place([x, base + height * .72, z], [1.05, 1, 1.2])));
    batch('hero-funnel-cap', xs.map(x => place([x, base + height + .004, z], [1.05, 1, 1.2])));
  } else if (structure.funnels === 'offset-box') {
    const unitBox = group.getObjectByName('hero-hatch-coamings').geometry, base = roofY - .002, height = .3;
    const shapes = [
      ['hero-funnel', [.105, height, .12], [.11, base + height / 2, -.67]],
      ['hero-funnel-band', [.109, .032, .124], [.11, base + height * .72, -.67]],
      ['hero-funnel-cap', [.116, .014, .13], [.11, base + height + .007, -.67]],
    ];
    for (const [name, size, position] of shapes) {
      const object = group.getObjectByName(name);
      removedGeometries.add(object.geometry); object.geometry = unitBox;
      object.rotation.set(0, 0, 0); object.scale.fromArray(size); object.position.fromArray(position);
    }
    const middle = group.getObjectByName('hero-cabin-middle');
    middle.removeFromParent(); removedGeometries.add(middle.geometry);
    const lower = group.getObjectByName('hero-cabin-lower');
    lower.geometry.computeBoundingBox();
    const heightToBridge = accY(.595) - DECK_Y;
    lower.scale.y = heightToBridge / (lower.geometry.boundingBox.max.y - lower.geometry.boundingBox.min.y);
    lower.position.y = DECK_Y - lower.geometry.boundingBox.min.y * lower.scale.y;
    batch('hero-cabin-windows', [
      box(0, .54, -.383, .38, .045, .008),
      box(-.24, .54, -.59, .008, .045, .3), box(.24, .54, -.59, .008, .045, .3),
    ]);
  }
  if (structure.mast === 'fore-and-aft') {
    forecastle.geometry.computeBoundingBox();
    const foreY = forecastle.geometry.boundingBox.max.y + forecastle.position.y;
    batch('hero-mast', [rod([0, roofY, -.52], [0, 1.07, -.52], .036), rod([0, foreY, .8], [0, .91, .82], .045)]);
    batch('hero-mast-fittings', [
      box(0, .97, -.52, .16, .012, .012), box(0, 1.07, -.52, .14, .014, .02),
      box(0, .83, .816, .2, .012, .014), box(0, .91, .82, .13, .014, .02),
    ]);
  } else if (structure.mast === 'portal') {
    batch('hero-mast', [-1, 1].map(side => rod([side * .14, roofY, -.49], [side * .045, 1.065, -.49], .045)));
    batch('hero-mast-fittings', [
      box(0, roofY + .03, -.49, .285, .02, .022),
      box(0, 1.065, -.49, .21, .02, .03), box(0, 1.092, -.49, .13, .035, .055),
    ]);
  } else {
    batch('hero-mast', [rod([-.075, roofY, -.49], [-.075, roofY + .21, -.49], .055)]);
    batch('hero-mast-fittings', [box(-.075, roofY + .21, -.49, .22, .035, .055)]);
  }
  const accommodation = new THREE.Group(); accommodation.name = 'hero-profile-accommodation';
  const names = ['hero-cabin-lower', 'hero-cabin-middle', 'hero-cabin-decks-and-rails', 'hero-cabin-windows',
    'navigation-glazing', 'hero-funnel', 'hero-funnel-band', 'hero-funnel-cap', 'hero-mast', 'hero-mast-fittings'];
  accommodation.add(bridge, roof, ...names.map(name => group.getObjectByName(name)).filter(Boolean));
  const [sx, sy, sz] = structure.accommodationScale;
  accommodation.scale.set(sx, sy, sz); accommodation.position.set(0, DECK_Y * (1 - sy), -.59 * (1 - sz));
  group.add(accommodation);
}
