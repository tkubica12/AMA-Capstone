import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { normalizeScene } from './scene-schema.mjs';
import { buildHarborlight } from './harborlight.mjs';
import { curveForRoute } from './routes.mjs';
import { placeBadge } from './labels.mjs';

const host = document.querySelector('#world');
const deterministic = new URLSearchParams(location.search).get('capture') === '1';
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, preserveDrawingBuffer: true });
renderer.setPixelRatio(window.devicePixelRatio);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.shadowMap.autoUpdate = false;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1;
host.appendChild(renderer.domElement);
renderer.domElement.tabIndex = 0;
renderer.domElement.setAttribute('aria-label', 'Rendered Three.js scene');
const world = new THREE.Scene();
world.background = new THREE.Color('#234943');
world.fog = new THREE.FogExp2('#234943', 0.0018);
const camera = new THREE.OrthographicCamera(-65, 65, 40, -40, 0.1, 400);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = false;
controls.minZoom = 0.65;
controls.maxZoom = 4;
controls.maxPolarAngle = Math.PI / 2.2;
controls.minPolarAngle = 0.18;
controls.screenSpacePanning = true;
controls.target.set(0, 0, -2);
const fill = new THREE.HemisphereLight('#e6f8d7', '#325254', 2);
world.add(fill);
const sun = new THREE.DirectionalLight('#ffe2b4', 2.6);
sun.position.set(-33, 70, 35);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -70, right: 70, top: 60, bottom: -60, near: 1, far: 150 });
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.12;
world.add(sun);
const rim = new THREE.DirectionalLight('#96e3d0', 1);
rim.position.set(30, 35, -50);
world.add(rim);
let sceneGroup = new THREE.Group();
world.add(sceneGroup);
let data, time = 0, running = !deterministic, selectedId = null, pickables = [], entities = new Map(), markers = [], events = [], frameCount = 0;
let last = performance.now(), random;
let routeGroup, markerGroup, sceneStats = {}, layers = { routes: true, markers: true, labels: true };
let entityBounds = new Map(), labelAnchors = new Map(), labelElements = [], labelsDirty = true, labelLayoutPasses = 0, boundsProjectionPasses = 0;
let viewportRect = { left: 0, top: 0, width: innerWidth, height: innerHeight };
const labelRaycaster = new THREE.Raycaster();
let animationSamples = [], animationFrameCount = 0;
let animationRequest = null, animationCallbacks = 0, disposed = false;
const inputEvents = new AbortController();
let navigationEvents = new AbortController();
const colors = { midnight: ['#65738a'], harbor: ['#ead4b0', '#d97e61', '#f1a581', '#9fb5a1'], garden: ['#d5ddaa', '#f2cb91', '#b2ceaa', '#ebad8c'], civic: ['#afd1b7', '#f0d2a0', '#dca174', '#a4b6a2'], works: ['#d79270', '#e6b080', '#b4bd9e', '#e2c397'] };
const materials = new Map();
function mat(color, roughness = .83) {
  const key = `${color}/${roughness}`;
  if (!materials.has(key)) materials.set(key, new THREE.MeshStandardMaterial({ color, roughness }));
  return materials.get(key);
}
function emit(type, detail) {
  const record = { type, detail: structuredClone(detail), time };
  events.push(record);
  if (events.length > 500) events.shift();
  host.dispatchEvent(new CustomEvent(type, { detail: record.detail, bubbles: true }));
}
function seeded(seed) {
  let state = seed >>> 0;
  return () => { state = (Math.imul(1664525, state) + 1013904223) >>> 0; return state / 4294967296; };
}
function mesh(geometry, color, x, y, z, parent = sceneGroup, entityId = null) {
  const item = new THREE.Mesh(geometry, mat(color));
  item.position.set(x, y, z);
  item.castShadow = true; item.receiveShadow = true;
  parent.add(item);
  if (entityId) { item.userData.entityId = entityId; pickables.push(item); }
  return item;
}
function box(w, h, d, color, x, y, z, parent = sceneGroup, id = null) { return mesh(new THREE.BoxGeometry(w, h, d), color, x, y, z, parent, id); }
function cylinder(rt, rb, h, color, x, y, z, id = null, segments = 12) { return mesh(new THREE.CylinderGeometry(rt, rb, h, segments), color, x, y, z, sceneGroup, id); }
function tree(x, z, scale = 1) {
  cylinder(.12, .18, 1.1 * scale, '#76654b', x, 1.1 * scale, z);
  mesh(new THREE.IcosahedronGeometry(1.05 * scale, 1), ['#658e63', '#8fad6d', '#b8c982'][Math.floor(random() * 3)], x, 2.1 * scale, z);
}
function street(x, z, width, depth) {
  box(width + .7, .12, depth + .7, '#d9d9b8', x, .95, z);
  box(width, .13, depth, '#74837c', x, 1.03, z);
  const horizontal = width > depth;
  const length = horizontal ? width : depth;
  for (let s = -length / 2 + 1.3; s < length / 2 - .7; s += 2.1) {
    box(horizontal ? .8 : .08, .02, horizontal ? .08 : .8, '#d8d5af', x + (horizontal ? s : 0), 1.105, z + (horizontal ? 0 : s));
  }
}
function building(x, z, height, width, depth, color, id, roof = false) {
  box(width + .3, .25, depth + .3, '#b5b698', x, .82, z, sceneGroup, id);
  box(width, height, depth, color, x, .95 + height / 2, z, sceneGroup, id);
  box(width + .15, .25, depth + .15, '#eee2b9', x, height + 1.1, z, sceneGroup, id);
  if (roof) {
    const shape = cylinder(width * .58, width * .7, 1.1, '#527970', x, height + 1.7, z, id, 4);
    shape.rotation.y = Math.PI / 4;
  } else {
    box(width * .5, .35, depth * .5, '#77998a', x, height + 1.35, z, sceneGroup, id);
  }
  for (let y = 1.7; y < height + .5; y += 1.2) {
    for (let offset = -width / 2 + .45; offset < width / 2 - .2; offset += .8) {
      box(.27, .46, .03, '#54776e', x + offset, y, z + depth / 2 + .025, sceneGroup, id);
      box(.27, .46, .03, '#728d7b', x + offset, y, z - depth / 2 - .025, sceneGroup, id);
    }
    for (let offset = -depth / 2 + .5; offset < depth / 2 - .2; offset += .8) box(.03, .46, .28, '#719480', x + width / 2 + .025, y, z + offset, sceneGroup, id);
  }
}
function landmark(item) {
  const [x, z] = item.position;
  const id = item.id;
  let height = 7;
  cylinder(3.2, 3.3, .22, '#e8dfb4', x, .78, z, id, 32);
  if (item.type === 'lighthouse') {
    height = 10;
    for (let i = 0; i < 5; i++) cylinder(1 - i * .08, 1.08 - i * .08, 1.5, i % 2 ? '#ce785d' : '#eddfbb', x, 1.5 + i * 1.5, z, id, 16);
    cylinder(1.32, 1.32, .35, '#496f63', x, 8.6, z, id, 16);
    cylinder(.85, .85, 1.25, '#f4c276', x, 9.35, z, id, 16);
    cylinder(0, 1.4, .9, '#446d62', x, 10.25, z, id, 16);
  } else if (item.type === 'observatory') {
    height = 9;
    building(x, z, 4.5, 4.6, 4.6, '#e0b084', id);
    cylinder(2.3, 2.3, .5, '#e9d7b0', x, 5.85, z, id, 24);
    const dome = mesh(new THREE.SphereGeometry(2.15, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), '#799d8d', x, 6.1, z, sceneGroup, id);
    dome.castShadow = true;
    cylinder(.1, .1, 1.2, '#ecdb9d', x, 8.6, z, id);
  } else if (item.type === 'glasshouse') {
    height = 5;
    building(x, z, 2.2, 5.2, 3.8, '#8bbbab', id);
    const roof = mesh(new THREE.CylinderGeometry(1.85, 1.85, 5.3, 16, 1, false, 0, Math.PI), '#c0dacf', x, 3.4, z, sceneGroup, id);
    roof.rotation.z = Math.PI / 2;
    for (let offset = -2.2; offset < 2.6; offset += .75) box(.08, 2.7, 3.95, '#e3dbb6', x + offset, 2.25, z, sceneGroup, id);
  } else if (item.type === 'tower') {
    height = 13;
    building(x, z, 5, 4.6, 4.2, '#bbceb1', id);
    building(x, z, 9, 3.4, 3.2, '#cfe0bd', id);
    building(x, z, 12, 2.2, 2.2, '#e6dabb', id);
    for (const dx of [-1.7, 1.7]) mesh(new THREE.IcosahedronGeometry(.6, 1), '#8aaa6e', x + dx, 6.4, z, sceneGroup, id);
  } else {
    height = item.type === 'market' ? 8 : 6;
    building(x, z, 3.8, 5.5, 3.8, item.type === 'market' ? '#c98769' : '#edc198', id, true);
    building(x - 1.8, z, height, 1.3, 1.6, '#e5bf89', id, true);
    for (let i = -2; i <= 2; i++) box(.7, .15, 1, i % 2 ? '#fcdda4' : '#d78264', x + i, 2.5, z + 2.2, sceneGroup, id);
  }
  entities.get(id).anchor = [x, Math.max(1.7, height * .7), z];
}
function bridge(x, z, length, horizontal) {
  const group = new THREE.Group();
  group.position.set(x, 0, z);
  if (!horizontal) group.rotation.y = Math.PI / 2;
  sceneGroup.add(group);
  box(length, .5, 2.3, '#d1c9a3', 0, .8, 0, group);
  box(length, .06, 1.8, '#7c8880', 0, 1.08, 0, group);
  for (const side of [-1.18, 1.18]) {
    box(length, .15, .12, '#e5d9b3', 0, 1.65, side, group);
    for (let i = -length / 2 + .3; i < length / 2; i += 1.5) box(.1, .7, .1, '#b8bea0', i, 1.35, side, group);
  }
  for (const dx of [-length * .3, length * .3]) box(1.1, 3, 1.7, '#7e9982', dx, -.3, 0, group);
}
function validateScene(input) {
  if (input.schemaVersion !== 1 || !input.id || !Number.isInteger(input.seed) || !Array.isArray(input.cities) || !Array.isArray(input.landmarks) || !Array.isArray(input.routes)) throw new Error('Invalid scene schema');
  if (!input.cities.length || input.cities.length > 12 || input.landmarks.length > 60 || input.routes.length > 30) throw new Error('Scene bounds exceeded');
  const ids = new Set();
  for (const entity of [...input.cities, ...input.landmarks]) {
    if (!/^[a-z0-9-]{1,64}$/.test(entity.id) || ids.has(entity.id) || typeof entity.name !== 'string' ||
      entity.position?.length !== 2 || !entity.position.every(n => Number.isFinite(n) && Math.abs(n) <= 60)) throw new Error('Invalid/duplicate entity');
    ids.add(entity.id);
  }
  for (const city of input.cities) if (!colors[city.palette] || city.size?.length !== 2 || !city.size.every(n => n >= 5 && n <= 35)) throw new Error('Invalid city');
  for (const item of input.landmarks) if (!input.cities.some(c => c.id === item.cityId) || !['lighthouse', 'hall', 'glasshouse', 'observatory', 'tower', 'market', 'bridge', 'dome'].includes(item.type)) throw new Error('Invalid landmark');
  for (const route of input.routes) if (!ids.has(route.from) || !ids.has(route.to) || route.points?.length < 2 ||
    !route.points.every(p => p.length === 2 && p.every(n => Number.isFinite(n) && Math.abs(n) <= 100)) || !(route.duration >= 1 && route.duration <= 120)) throw new Error('Invalid route');
  for (const preset of ['overview', 'angle', 'detail']) validateCamera(input.cameraPresets?.[preset]);
}
function validateCamera(preset) {
  if (!preset || preset.position?.length !== 3 || preset.target?.length !== 3 ||
    ![...preset.position, ...preset.target, preset.zoom].every(Number.isFinite) || preset.zoom < .65 || preset.zoom > 4) throw new Error('Invalid camera');
}
function requireActive() {
  if (disposed) throw new Error('Scene framework has been disposed');
}
function releaseScene(keepSharedMaterials) {
  const shared = keepSharedMaterials ? new Set(materials.values()) : new Set();
  const geometries = new Set(), sceneMaterials = new Set(), textures = new Set();
  sceneGroup.traverse(object => {
    if (object.isInstancedMesh) object.dispose();
    if (object.geometry) geometries.add(object.geometry);
    for (const material of object.material ? [].concat(object.material) : []) if (!shared.has(material)) sceneMaterials.add(material);
  });
  if (!keepSharedMaterials) for (const material of materials.values()) sceneMaterials.add(material);
  for (const material of sceneMaterials) for (const value of Object.values(material)) if (value?.isTexture) textures.add(value);
  for (const geometry of geometries) geometry.dispose();
  for (const texture of textures) texture.dispose();
  for (const material of sceneMaterials) material.dispose();
  sceneGroup.clear();
}
function loadScene(input) {
  requireActive();
  const next = normalizeScene(input);
  validateScene(next);
  releaseScene(true);
  world.remove(sceneGroup);
  sceneGroup = new THREE.Group(); world.add(sceneGroup);
  data = next; random = seeded(data.seed);
  pickables = []; markers = []; entities = new Map(); selectedId = null;
  layers = { routes: true, markers: true, labels: true };
  for (const city of data.cities) entities.set(city.id, { ...city, kind: 'city', anchor: [city.position[0], 1, city.position[1]] });
  for (const item of data.landmarks) entities.set(item.id, { ...item, kind: 'landmark' });
  if (data.presentation === 'midnight-model') {
    world.background.set('#08162a'); world.fog.color.set('#08162a'); world.fog.density = .004;
    fill.color.set('#becbdc'); fill.groundColor.set('#43464b'); fill.intensity = 1.25;
    sun.color.set('#e4e9f2'); sun.intensity = 2.1; sun.position.set(-18, 30, 16);
    rim.color.set('#739ab5'); rim.intensity = .65;
    Object.assign(sun.shadow.camera, { left: -22, right: 22, top: 20, bottom: -20, near: 1, far: 90 });
    sun.shadow.bias = -.0001; sun.shadow.normalBias = .018;
    sun.shadow.intensity = .65;
    const result = buildHarborlight(data, sceneGroup, { mesh, box, cylinder, mat, random });
    sceneStats = result.stats;
    for (const [id, anchor] of result.anchors) entities.get(id).anchor = anchor;
  } else {
  Object.assign(sun.shadow.camera, { left: -70, right: 70, top: 60, bottom: -60, near: 1, far: 150 });
  sun.shadow.intensity = 1;
  sceneStats = {};
  box(83, 2.5, 67, '#193c39', 0, -3.6, -2);
  box(82.7, .35, 66.7, '#486e60', 0, -2.1, -2);
  const water = box(82, .55, 66, '#397a73', 0, -1.65, -2);
  water.material = mat('#397a73', .32);
  const floor = mesh(new THREE.PlaneGeometry(2000, 2000), '#234943', 0, -5.5, 0);
  floor.rotation.x = -Math.PI / 2;
  floor.castShadow = false;
  for (let i = 0; i < 140; i++) {
    const x = random() * 80 - 40, z = random() * 63 - 33;
    box(.3 + random() * 1.2, .012, .05, i % 4 ? '#539287' : '#76b1a1', x, -1.345, z);
  }
  for (const city of data.cities) {
    const [x, z] = city.position, [w, d] = city.size;
    box(w + .8, 1.8, d + .8, '#7b9680', x, -.45, z, sceneGroup, city.id);
    box(w + .3, .25, d + .3, '#d2cb9e', x, .57, z, sceneGroup, city.id);
    box(w, .22, d, '#a8b87d', x, .76, z, sceneGroup, city.id);
    street(x, z, w - .6, 1.5);
    street(x, z, 1.5, d - .6);
    for (let dx = -w / 2 + 3; dx < w / 2 - 1; dx += 4.2) {
      for (let dz = -d / 2 + 3; dz < d / 2 - 1; dz += 4) {
        if (Math.abs(dx) < 2.2 || Math.abs(dz) < 2.2) continue;
        if (data.landmarks.some(item => Math.hypot(item.position[0] - x - dx, item.position[1] - z - dz) < 4.8)) continue;
        const palette = colors[city.palette];
        if (random() < .2) { tree(x + dx, z + dz, 1.2); continue; }
        building(x + dx, z + dz, 1.8 + random() * (city.palette === 'civic' ? 6 : 3.5), 1.8 + random() * .9, 1.9 + random(), palette[Math.floor(random() * palette.length)], city.id, random() < .3);
      }
    }
    for (let i = -w / 2 + 1; i < w / 2; i += 2.4) { tree(x + i, z - d / 2 + 1, .7); tree(x + i, z + d / 2 - .8, .8); }
    for (let i = -d / 2 + 3; i < d / 2 - 1; i += 3) tree(x - w / 2 + 1, z + i, .8);
  }
  bridge(-4.4, 9, 10, true); bridge(-4.4, -17, 11, true); bridge(11, -2, 11, false); bridge(-22, -5, 12, false);
  for (let i = 0; i < 4; i++) {
    box(1, .35, 6.4, '#ab9b70', -33.3 + i * 2.5, -.2, 19);
    box(1.7, .6, 3.4, ['#cf8264', '#d5d4af', '#86b0a3', '#dcb17e'][i], -32.2 + i * 2.5, -.8, 19.8);
  }
  data.landmarks.forEach(landmark);
  }
  routeGroup = new THREE.Group(); markerGroup = new THREE.Group();
  sceneGroup.add(routeGroup, markerGroup);
  data.routes.forEach((route, index) => {
    const curve = curveForRoute(route);
    const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(curve.getSpacedPoints(160)), new THREE.LineDashedMaterial({ color: route.color, toneMapped: false, dashSize: data.presentation ? .12 : .35, gapSize: data.presentation ? .15 : .45, transparent: true, opacity: .9 }));
    line.computeLineDistances(); routeGroup.add(line);
    for (let i = 0; i < 2; i++) {
      const group = new THREE.Group();
      const markerColor = route.markerColor ?? route.color;
      const markerMaterial = new THREE.MeshStandardMaterial({ color: markerColor, emissive: markerColor, emissiveIntensity: 1.5, roughness: .4 });
      group.add(new THREE.Mesh(new THREE.BoxGeometry(.75, .55, 1.15), markerMaterial));
      const cap = new THREE.Mesh(new THREE.BoxGeometry(.53, .2, .55), mat(data.presentation ? '#ffc778' : '#f7f0c6')); cap.position.y = .35; group.add(cap);
      const ring = new THREE.Mesh(new THREE.RingGeometry(.64, .71, 24), new THREE.MeshBasicMaterial({ color: markerColor, side: THREE.DoubleSide, transparent: true, opacity: .85 }));
      ring.rotation.x = -Math.PI / 2; ring.position.y = -.26; group.add(ring);
      if (data.presentation) group.scale.setScalar(.32);
      markerGroup.add(group);
      markers.push({ id: `${route.id}-${i}`, group, curve, duration: route.duration, phase: i * .5 + index * .09 });
    }
  });
  const selectionRing = new THREE.Mesh(new THREE.RingGeometry(3.5, 3.62, 64), new THREE.MeshBasicMaterial({ color: data.presentation ? '#62d6ff' : '#e7ff9e', side: THREE.DoubleSide }));
  selectionRing.name = 'selection-ring'; selectionRing.rotation.x = -Math.PI / 2; selectionRing.visible = false; sceneGroup.add(selectionRing);
  const bridgeSelection = new THREE.Group(); bridgeSelection.name = 'bridge-selection'; bridgeSelection.visible = false;
  const cueMaterial = new THREE.MeshBasicMaterial({ color: '#62d6ff', toneMapped: false });
  for (const z of [-.78, .78]) {
    const strip = new THREE.Mesh(new THREE.BoxGeometry(9.7, .025, .035), cueMaterial); strip.position.z = z; bridgeSelection.add(strip);
  }
  for (const x of [-4.85, 4.85]) {
    const strip = new THREE.Mesh(new THREE.BoxGeometry(.035, .025, 1.595), cueMaterial); strip.position.x = x; bridgeSelection.add(strip);
  }
  sceneGroup.add(bridgeSelection);
  sceneGroup.updateMatrixWorld(true);
  entityBounds = new Map([...entities.keys()].map(id => [id, new THREE.Box3()]));
  for (const item of pickables) entityBounds.get(item.userData.entityId).expandByObject(item);
  labelAnchors = new Map(data.cities.map(city => {
    const rooftops = pickables.filter(item => item.userData.building && item.userData.entityId === city.id)
      .sort((a, b) => a.position.distanceToSquared(new THREE.Vector3(city.position[0], 0, city.position[1])) - b.position.distanceToSquared(new THREE.Vector3(city.position[0], 0, city.position[1])))
      .map(item => { const bounds = new THREE.Box3().setFromObject(item); return [(bounds.min.x + bounds.max.x) / 2, bounds.max.y + .04, (bounds.min.z + bounds.max.z) / 2]; });
    return [city.id, rooftops.length ? rooftops : [entities.get(city.id).anchor]];
  }));
  labelsDirty = true;
  sun.shadow.camera.updateProjectionMatrix(); renderer.shadowMap.needsUpdate = true;
  buildNavigation();
  document.title = `${data.title} - miniature scene framework`;
  document.querySelector('#wordmark').textContent = data.title.toUpperCase();
  resize();
  setCameraPreset('overview'); setTime(0); select(null, 'scene-load');
  emit('scene-ready', { sceneId: data.id, schemaVersion: data.schemaVersion, entityIds: [...entities.keys()], seed: data.seed });
  return { sceneId: data.id, entityCount: entities.size };
}
function setCamera(preset) {
  requireActive();
  validateCamera(preset);
  labelsDirty = true;
  camera.position.fromArray(preset.position); controls.target.fromArray(preset.target); camera.zoom = preset.zoom;
  camera.updateProjectionMatrix(); controls.update(); render();
  document.querySelector('.stage').classList.toggle('closeup', camera.zoom > 1.6);
  document.querySelectorAll('[data-preset]').forEach(button => {
    const expected = data?.cameraPresets[button.dataset.preset];
    const matches = expected && Math.abs(expected.zoom - preset.zoom) < .001 &&
      expected.position.every((n, i) => Math.abs(n - preset.position[i]) < .001) &&
      expected.target.every((n, i) => Math.abs(n - preset.target[i]) < .001);
    button.classList.toggle('chosen', Boolean(matches));
    if (button.classList.contains('rail-button')) button.classList.toggle('active', Boolean(matches));
  });
}
function setCameraPreset(id) {
  if (!data.cameraPresets[id]) throw new Error(`Unknown camera preset: ${id}`);
  setCamera(data.cameraPresets[id]);
  document.querySelectorAll('[data-preset]').forEach(button => {
    button.classList.toggle('chosen', button.dataset.preset === id);
    if (button.classList.contains('rail-button')) button.classList.toggle('active', button.dataset.preset === id);
  });
  emit('camera-preset', { presetId: id, camera: cameraState() });
}
function setTime(seconds) {
  requireActive();
  if (!Number.isFinite(seconds) || seconds < 0) throw new Error('Time must be finite and nonnegative');
  time = seconds;
  for (const marker of markers) {
    const progress = (seconds / marker.duration + marker.phase) % 1;
    marker.group.position.copy(marker.curve.getPointAt(progress));
    const tangent = marker.curve.getTangentAt(progress);
    marker.group.rotation.y = Math.atan2(tangent.x, tangent.z);
    marker.group.position.y += data.presentation ? .18 + Math.sin(seconds * 2 + marker.phase) * .018 : Math.sin(seconds * 2 + marker.phase) * .09;
  }
  if (deterministic && !running) document.querySelector('#motion-label').textContent = `Frame ${seconds.toFixed(1)} s`;
  render();
}
function render() {
  if (disposed) return;
  renderer.render(world, camera); frameCount++;
  if (!labelsDirty) return;
  labelsDirty = false; labelLayoutPasses++;
  const geometry = projectSceneBounds();
  const overlays = [...document.querySelectorAll('.navigation,.selection,.bottom-bar,.topbar')].map(item => item.getBoundingClientRect());
  const occupied = [...geometry, ...overlays];
  for (const { label, leader, dot } of labelElements) { label.hidden = !layers.labels; leader.style.display = 'none'; dot.style.display = 'none'; }
  if (!layers.labels) return;
  const sizes = labelElements.map(({ label }) => ({ width: label.offsetWidth, height: label.offsetHeight }));
  labelElements.forEach(({ label, leader, dot }, index) => {
    const anchors = (labelAnchors.get(label.dataset.worldLabel) ?? []).map(point => projectPoint(point)).filter(point => {
      if (!point.visible) return false;
      labelRaycaster.setFromCamera(new THREE.Vector2((point.x - viewportRect.left) / viewportRect.width * 2 - 1, -(point.y - viewportRect.top) / viewportRect.height * 2 + 1), camera);
      return labelRaycaster.intersectObjects(pickables, false)[0]?.object.userData.entityId === label.dataset.worldLabel;
    });
    const position = placeBadge(anchors, sizes[index], occupied, viewportRect);
    label.hidden = !position;
    if (position) {
      label.style.transform = `translate(${position.left}px,${position.top}px)`; occupied.push(position);
      for (const [name, value] of Object.entries({ x1: position.anchor.x, y1: position.anchor.y, x2: position.end.x, y2: position.end.y })) leader.setAttribute(name, String(value));
      leader.dataset.length = String(position.length);
      dot.setAttribute('cx', String(position.anchor.x)); dot.setAttribute('cy', String(position.anchor.y));
      leader.style.display = ''; dot.style.display = '';
    }
  });
}
function select(id, origin = 'api') {
  requireActive();
  if (id !== null && !entities.has(id)) throw new Error(`Unknown entity: ${id}`);
  selectedId = id;
  labelsDirty = true;
  const entity = entities.get(id);
  const ring = sceneGroup.getObjectByName('selection-ring');
  if (ring) {
    ring.visible = Boolean(entity) && entity.type !== 'bridge';
    if (entity) {
      ring.position.set(entity.position[0], (data.platform?.landHeight ?? .86) + .15, entity.position[1]);
      ring.scale.setScalar(data.presentation ? (entity.kind === 'city' ? .48 : entity.type === 'dome' ? .6 : .31) : entity.kind === 'city' ? 2 : 1);
    }
    const bridgeCue = sceneGroup.getObjectByName('bridge-selection');
    if (bridgeCue) {
      bridgeCue.visible = entity?.type === 'bridge';
      if (bridgeCue.visible) bridgeCue.position.set(entity.position[0], entity.elevation + 1.31, entity.position[1]);
    }
  }
  document.querySelector('#entity-name').textContent = entity?.name ?? data.title;
  document.querySelector('#entity-kind').textContent = entity?.kind.toUpperCase() ?? 'WORLD';
  document.querySelector('#entity-description').textContent = entity ? (entity.kind === 'city' ? 'City' : entity.description) : 'Select a city or landmark';
  document.querySelector('#entity-icon').textContent = entity?.kind === 'landmark' ? '◇' : '◈';
  document.querySelector('#entity-parent').textContent = entity?.cityId ? entities.get(entity.cityId)?.name ?? '' : '';
  document.querySelectorAll('[data-entity-id]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.entityId === id)));
  render();
  emit('entity-select', { entityId: id, entityType: entity?.kind ?? null, sceneId: data.id, origin });
}
const raycaster = new THREE.Raycaster();
let down = null;
renderer.domElement.addEventListener('pointerdown', event => { down = { x: event.clientX, y: event.clientY, button: event.button }; }, { signal: inputEvents.signal });
renderer.domElement.addEventListener('pointerup', event => {
  if (!down || down.button !== 0 || Math.hypot(event.clientX - down.x, event.clientY - down.y) > 5) { down = null; return; }
  const rect = renderer.domElement.getBoundingClientRect();
  raycaster.setFromCamera(new THREE.Vector2((event.clientX - rect.left) / rect.width * 2 - 1, -(event.clientY - rect.top) / rect.height * 2 + 1), camera);
  const hit = raycaster.intersectObjects(pickables, false)[0];
  select(hit?.object.userData.entityId ?? null, 'pointer-raycast');
  emit('pick-result', { entityId: hit?.object.userData.entityId ?? null, ray: { origin: raycaster.ray.origin.toArray(), direction: raycaster.ray.direction.toArray() }, triangle: hit?.faceIndex ?? null, pointer: [event.clientX, event.clientY] });
  down = null;
}, { signal: inputEvents.signal });
function cameraState() { return { position: camera.position.toArray(), target: controls.target.toArray(), zoom: camera.zoom }; }
function cameraChanged() { labelsDirty = true; render(); emit('camera-change', { camera: cameraState() }); }
controls.addEventListener('change', cameraChanged);
function resize() {
  if (disposed) return;
  const width = host.clientWidth, height = host.clientHeight;
  renderer.setSize(width, height);
  const rect = renderer.domElement.getBoundingClientRect();
  viewportRect = { left: rect.left, top: rect.top, width: rect.width, height: rect.height };
  labelsDirty = true;
  const halfHeight = data?.presentation === 'midnight-model' ? 14 : 40;
  camera.left = -halfHeight * width / height; camera.right = halfHeight * width / height;
  camera.top = halfHeight; camera.bottom = -halfHeight; camera.updateProjectionMatrix(); render();
}
const resizeObserver = new ResizeObserver(resize);
resizeObserver.observe(host);
document.querySelectorAll('[data-preset]').forEach(button => button.addEventListener('click', () => setCameraPreset(button.dataset.preset), { signal: inputEvents.signal }));
document.querySelector('#reset-selection').addEventListener('click', () => select(null, 'control'), { signal: inputEvents.signal });
function stopAnimationRequest() {
  if (animationRequest !== null) cancelAnimationFrame(animationRequest);
  animationRequest = null;
}
function scheduleAnimation() {
  if (!disposed && running && !document.hidden && animationRequest === null) animationRequest = requestAnimationFrame(tick);
}
function setRunning(value) {
  requireActive();
  if (value && !running) { animationSamples = []; animationFrameCount = 0; last = performance.now(); }
  running = value;
  if (running) scheduleAnimation(); else stopAnimationRequest();
  document.querySelector('#toggle-motion').textContent = running ? 'Ⅱ' : '▶';
  document.querySelector('#toggle-motion').setAttribute('aria-label', running ? 'Pause animation' : 'Play animation');
  document.querySelector('#motion-label').textContent = running ? 'Routes in motion' : 'Timeline paused';
  emit('animation-state', { running, time });
}
document.querySelector('#toggle-motion').addEventListener('click', () => setRunning(!running), { signal: inputEvents.signal });
document.addEventListener('visibilitychange', () => {
  if (document.hidden) stopAnimationRequest();
  else { last = performance.now(); scheduleAnimation(); }
}, { signal: inputEvents.signal });
function projectPoint(point) {
  const p = new THREE.Vector3(...point).project(camera);
  const rect = viewportRect;
  return { x: rect.left + (p.x + 1) * rect.width / 2, y: rect.top + (1 - p.y) * rect.height / 2, visible: Math.abs(p.x) < 1 && Math.abs(p.y) < 1 && p.z > -1 && p.z < 1 };
}
function projectSceneBounds() {
  boundsProjectionPasses++;
  return [...entityBounds].filter(([, bounds]) => !bounds.isEmpty()).map(([id, bounds]) => {
    const points = [];
    for (const x of [bounds.min.x, bounds.max.x]) for (const y of [bounds.min.y, bounds.max.y]) for (const z of [bounds.min.z, bounds.max.z]) points.push(projectPoint([x, y, z]));
    return { id, left: Math.min(...points.map(p => p.x)), right: Math.max(...points.map(p => p.x)), top: Math.min(...points.map(p => p.y)), bottom: Math.max(...points.map(p => p.y)) };
  });
}
function projectEntity(id) {
  requireActive();
  const entity = entities.get(id);
  if (!entity) throw new Error('Unknown entity');
  const candidates = [entity.anchor, ...pickables.filter(item => item.userData.entityId === id).map(item => item.getWorldPosition(new THREE.Vector3()).toArray())];
  for (const candidate of candidates) {
    const point = projectPoint(candidate);
    if (!point.visible || document.elementFromPoint(point.x, point.y) !== renderer.domElement) continue;
    const projected = new THREE.Vector3(...candidate).project(camera);
    raycaster.setFromCamera(new THREE.Vector2(projected.x, projected.y), camera);
    if (raycaster.intersectObjects(pickables, false)[0]?.object.userData.entityId === id) return point;
  }
  return { ...projectPoint(entity.anchor), visible: false };
}
function buildNavigation() {
  navigationEvents.abort(); navigationEvents = new AbortController();
  const nav = document.querySelector('#city-list'), labels = document.querySelector('#entity-labels');
  nav.replaceChildren(); labels.replaceChildren();
  labelsDirty = true; labelElements = [];
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); svg.classList.add('world-leaders');
  svg.setAttribute('aria-hidden', 'true'); labels.appendChild(svg);
  for (const city of data.cities) {
    const group = document.createElement('div'); group.className = 'city-entry';
    for (const entity of [city, ...data.landmarks.filter(item => item.cityId === city.id)]) {
      const button = document.createElement('button');
      button.dataset.entityId = entity.id; button.textContent = entity.name;
      button.className = entity.id === city.id ? 'city-button' : 'landmark-button';
      button.setAttribute('aria-pressed', 'false');
      button.addEventListener('click', () => select(entity.id, 'control'), { signal: navigationEvents.signal });
      group.appendChild(button);
    }
    nav.appendChild(group);
    const label = document.createElement('span'); label.dataset.worldLabel = city.id; label.textContent = city.name;
    labels.appendChild(label);
    const leader = document.createElementNS('http://www.w3.org/2000/svg', 'line'), dot = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    leader.dataset.worldLeader = city.id; dot.setAttribute('r', '2.5'); svg.append(leader, dot);
    labelElements.push({ label, leader, dot });
  }
  document.querySelectorAll('[data-layer]').forEach(control => { control.checked = true; });
}
function setLayer(id, visible) {
  requireActive();
  if (!Object.hasOwn(layers, id) || typeof visible !== 'boolean') throw new Error('Unknown layer or invalid visibility');
  layers[id] = visible;
  if (id === 'labels') labelsDirty = true;
  if (id === 'routes') routeGroup.visible = visible;
  if (id === 'markers') markerGroup.visible = visible;
  document.querySelectorAll(`[data-layer="${id}"]`).forEach(control => { control.checked = visible; });
  render(); emit('layer-change', { layerId: id, visible });
}
document.querySelectorAll('[data-layer]').forEach(control => control.addEventListener('change', () => setLayer(control.dataset.layer, control.checked), { signal: inputEvents.signal }));
function lifecycle() {
  return { disposed, animationScheduled: animationRequest !== null, animationCallbacks, contextLost: renderer.getContext().isContextLost(), rendererBookkeeping: { ...renderer.info.memory } };
}
function dispose() {
  if (disposed) return lifecycle();
  disposed = true; running = false; stopAnimationRequest();
  inputEvents.abort(); navigationEvents.abort(); resizeObserver.disconnect();
  controls.removeEventListener('change', cameraChanged); controls.dispose();
  releaseScene(false); materials.clear();
  sun.shadow.map?.dispose(); sun.shadow.mapPass?.dispose();
  renderer.dispose(); renderer.forceContextLoss(); renderer.domElement.remove();
  world.clear(); pickables = []; markers = []; entityBounds.clear(); labelAnchors.clear(); labelElements = [];
  document.querySelector('#entity-labels').replaceChildren();
  return lifecycle();
}
window.addEventListener('pagehide', dispose, { signal: inputEvents.signal });
window.cityFramework = {
  loadScene, setCameraPreset, setCamera, setTime, select, setLayer, dispose,
  pause() { setRunning(false); }, play() { setRunning(true); },
  getState() { return { schemaVersion: 1, sceneId: data?.id, seed: data?.seed, selectedId, camera: cameraState(), time, running, frameCount, lifecycle: lifecycle(), layers: { ...layers }, sceneStats, render: { calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, labelLayoutPasses, boundsProjectionPasses, animationFrameCount, animationSamples: structuredClone(animationSamples) }, entities: [...entities.values()], events: structuredClone(events) }; },
  projectEntity, projectSceneBounds,
  markerPositions() { return markers.map(marker => ({ id: marker.id, world: marker.group.position.toArray(), ...projectPoint(marker.group.position.toArray()) })); },
  clearEvents() { requireActive(); events = []; },
};
try {
  const response = await fetch('/data/scene.json');
  if (!response.ok) throw new Error(`Scene HTTP ${response.status}`);
  loadScene(await response.json()); resize();
  setRunning(running);
  document.documentElement.dataset.ready = 'true';
} catch (error) {
  document.querySelector('#scene-error').hidden = false; document.querySelector('#scene-error').textContent = error.message; throw error;
}
function tick(now) {
  animationRequest = null; animationCallbacks++;
  // A queued RAF timestamp can precede the play-button event's performance.now().
  const intervalMs = Math.max(0, now - last), delta = Math.min(intervalMs / 1000, .1); last = Math.max(last, now);
  if (running && intervalMs > 0) {
    const started = performance.now();
    setTime(time + delta);
    const completedAtMs = performance.now(); animationFrameCount++;
    animationSamples.push({ atMs: now, completedAtMs, intervalMs, renderMs: completedAtMs - started, drawCalls: renderer.info.render.calls });
    if (animationSamples.length > 600) animationSamples.shift();
  }
  scheduleAnimation();
}
scheduleAnimation();
