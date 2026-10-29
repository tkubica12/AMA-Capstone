// Deterministic component captures of the ambient animal kit in a real browser (installed Edge,
// WebGL). Usage: node apps/carbon-harbor/scripts/animal-capture.mjs <outDir> [species...]
// Writes per species: -side, -quarter-look, -rest, -front (1024x1024), -gait (4096x512, eight
// 512x512 side frames at cycle k/8), -small (640x360, ~90 px tall) and index.json with hashes.
import { createRequire } from 'node:module';
import { copyFile, mkdir, rm, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startServer } from '../../../tools/ui-framework-tools/scripts/server.mjs';
import { ANIMAL_SPECIES, encodeAnimals } from '../src/animals.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const tools = path.join(root, 'tools', 'ui-framework-tools');
const { chromium } = createRequire(path.join(tools, 'package.json'))('@playwright/test');

// Optional --views=a,b limits the shots (private iteration; extra diagnostic views: rest-side, rest-front, face, walk-mid).
const args = process.argv.slice(2), outArg = args.find(arg => !arg.startsWith('--'));
const requested = args.filter(arg => !arg.startsWith('--') && arg !== outArg);
const DEFAULT_VIEWS = ['side', 'quarter-look', 'rest', 'front', 'gait', 'small'];
const views = args.find(arg => arg.startsWith('--views='))?.slice(8).split(',') ?? DEFAULT_VIEWS;
if (!outArg) throw new Error('Usage: node animal-capture.mjs <outDir> [species...] [--views=side,rest,...]');
const species = requested.length ? requested : Object.keys(ANIMAL_SPECIES);
for (const id of species) if (!Object.hasOwn(ANIMAL_SPECIES, id)) throw new Error(`Unknown species ${id}`);
const outDir = path.resolve(outArg), site = path.join(outDir, 'capture-root');

// Signature beat per species for the rest frame (seconds of micro-motion clock).
const REST_TIME = { 'portuguese-water-dog': .35, 'ginger-cat': 2.1, 'barbary-macaque': .07, 'brown-bear': 1.25, 'dromedary': .2 };

const PAGE = /* js */`
import * as THREE from 'three';
import { ANIMAL_SPECIES, createAnimal, poseAnimal, disposeAnimal, decodeAnimals } from './animals.mjs';

const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(1);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;

// Same studio environment as world.mjs studioEnvironment.
function studioEnvironment() {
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

const scene = new THREE.Scene(); scene.background = new THREE.Color('#8fa6b0');
const environment = studioEnvironment(); scene.environment = environment.texture; scene.environmentIntensity = .32;
scene.add(new THREE.HemisphereLight('#cfe1ee', '#8a8f78', .55));
const sunDirection = new THREE.Vector3(-50, 38, -35).normalize();
const sun = new THREE.DirectionalLight('#ffe6c2', 3.3);
sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -.00015; sun.shadow.radius = 2.5;
scene.add(sun, sun.target);
const ground = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshStandardMaterial({ color: '#9b9686', roughness: .9 }));
ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);
const camera = new THREE.PerspectiveCamera(28, 1, .01, 400);
const gl = renderer.getContext(), info = gl.getExtension('WEBGL_debug_renderer_info');
const backend = info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);

function skinPoints(animal) {
  const mesh = animal.children.find(child => child.isSkinnedMesh), points = [];
  animal.updateMatrixWorld(true);
  for (let i = 0; i < mesh.geometry.attributes.position.count; i += 3) points.push(mesh.getVertexPosition(i, new THREE.Vector3()).applyMatrix4(mesh.matrixWorld));
  return points;
}
function aim(points, azimuth, elevation, width, height, fraction) {
  camera.aspect = width / height; camera.updateProjectionMatrix();
  const box = new THREE.Box3().setFromPoints(points);
  const center = box.getCenter(new THREE.Vector3()), a = azimuth * Math.PI / 180, e = elevation * Math.PI / 180;
  const dir = new THREE.Vector3(Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e));
  let dist = box.getSize(new THREE.Vector3()).length() * 3, target = center.clone();
  const p = new THREE.Vector3();
  for (let i = 0; i < 6; i++) {
    camera.position.copy(target).addScaledVector(dir, dist); camera.lookAt(target); camera.updateMatrixWorld();
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const c of points) { p.copy(c).project(camera); x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y); }
    const k = Math.max((y1 - y0) / (2 * fraction), (x1 - x0) / (2 * Math.min(.9, fraction * 1.6 / camera.aspect)));
    const zt = target.clone().project(camera).z;
    const shift = new THREE.Vector3((x0 + x1) / 2, (y0 + y1) / 2, zt).unproject(camera).sub(new THREE.Vector3(0, 0, zt).unproject(camera));
    target.add(shift); dist *= k;
  }
  camera.position.copy(target).addScaledVector(dir, dist); camera.lookAt(target);
  camera.near = dist * .2; camera.far = dist * 6; camera.updateProjectionMatrix(); camera.updateMatrixWorld();
}
// Stationary floor marks for the gait strip: a patch of cross lines every quarter stride along the
// walking direction (a darker line every full stride) and a centre line, fixed in world space.
function floorMarks(spacing, length, width) {
  const canvas = document.createElement('canvas'); canvas.width = 64; canvas.height = 256;
  const c = canvas.getContext('2d'); c.clearRect(0, 0, 64, 256);
  for (let i = 0; i < 4; i++) { c.fillStyle = i ? 'rgba(70,64,54,.55)' : 'rgba(55,50,42,.9)'; c.fillRect(0, i * 64, 64, i ? 3 : 5); }
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping; texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = renderer.capabilities.getMaxAnisotropy();
  const tiles = Math.ceil(length / (spacing * 4)); texture.repeat.set(1, tiles);
  const geometry = new THREE.PlaneGeometry(width, tiles * spacing * 4); geometry.rotateX(-Math.PI / 2);
  const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ map: texture, transparent: true, roughness: .9,
    color: '#ffffff', polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, depthWrite: false }));
  mesh.position.y = length * .0015; mesh.receiveShadow = true; mesh.renderOrder = 1;
  return mesh;
}
function stage(size) {
  ground.scale.setScalar(size * 60);
  sun.position.copy(sunDirection).multiplyScalar(size * 8); sun.target.position.set(0, 0, 0);
  const s = size * 1.4;
  Object.assign(sun.shadow.camera, { left: -s, right: s, top: s, bottom: -s, near: size * .5, far: size * 20 });
  sun.shadow.camera.updateProjectionMatrix(); sun.shadow.normalBias = .004 * size;
}
function shot(width, height) {
  renderer.setSize(width, height, false); renderer.render(scene, camera);
  return renderer.domElement.toDataURL('image/png');
}

const baked = decodeAnimals(await (await fetch('./animals.bin')).arrayBuffer());
function headPoints(animal) {
  const mesh = animal.children.find(child => child.isSkinnedMesh), names = mesh.skeleton.bones.map(bone => bone.name.split(':')[1]);
  const index = mesh.geometry.attributes.skinIndex, points = [];
  animal.updateMatrixWorld(true);
  for (let i = 0; i < index.count; i++) if (['head', 'jaw', 'earL', 'earR'].includes(names[index.getX(i)]))
    points.push(mesh.getVertexPosition(i, new THREE.Vector3()).applyMatrix4(mesh.matrixWorld));
  return points;
}

window.animalCapture = {
  ready: true, backend,
  captureSpecies(id, restTime, views) {
    const started = performance.now(), animal = createAnimal(THREE, id, { baked }), createMs = performance.now() - started;
    if (!baked.species[id]) throw new Error('species missing from bake: ' + id);
    scene.add(animal);
    const want = name => views.includes(name);
    const meta = animal.userData.animal, size = Math.max(meta.heightMetres * 1.4, meta.lengthMetres);
    stage(size);
    const shots = [], looked = (state, azimuth, elevation, width, height, fraction) => {
      poseAnimal(animal, { ...state, lookWeight: 0 });
      aim(skinPoints(animal), azimuth, elevation, width, height, fraction);
      for (let i = 0; i < 2; i++) { poseAnimal(animal, { ...state, look: camera.position.clone(), lookWeight: 1 }); aim(skinPoints(animal), azimuth, elevation, width, height, fraction); }
      poseAnimal(animal, { ...state, look: camera.position.clone(), lookWeight: 1 });
    };
    if (want('side')) {
      poseAnimal(animal, { time: .5 }); aim(skinPoints(animal), -90, 32, 1024, 1024, .55);
      shots.push({ name: 'side', width: 1024, height: 1024, data: shot(1024, 1024) });
    }
    if (want('quarter-look')) {
      looked({ time: .5 }, -40, 32, 1024, 1024, .55);
      shots.push({ name: 'quarter-look', width: 1024, height: 1024, data: shot(1024, 1024) });
    }
    if (want('rest')) {
      looked({ rest: 1, time: restTime }, -40, 32, 1024, 1024, .55);
      shots.push({ name: 'rest', width: 1024, height: 1024, data: shot(1024, 1024) });
    }
    if (want('front')) {
      poseAnimal(animal, { time: .5 }); aim(skinPoints(animal), 0, 20, 1024, 1024, .55);
      shots.push({ name: 'front', width: 1024, height: 1024, data: shot(1024, 1024) });
    }
    // Private diagnostic views (not part of the default set).
    if (want('rest-side')) {
      poseAnimal(animal, { rest: 1, time: restTime }); aim(skinPoints(animal), -90, 12, 1024, 1024, .55);
      shots.push({ name: 'rest-side', width: 1024, height: 1024, data: shot(1024, 1024) });
    }
    if (want('rest-front')) {
      looked({ rest: 1, time: restTime }, 0, 20, 1024, 1024, .55);
      shots.push({ name: 'rest-front', width: 1024, height: 1024, data: shot(1024, 1024) });
    }
    if (want('face')) {
      looked({ time: .5 }, -30, 15, 1024, 1024, .55); aim(headPoints(animal), -30, 15, 1024, 1024, .6);
      shots.push({ name: 'face', width: 1024, height: 1024, data: shot(1024, 1024) });
    }
    if (want('walk-mid')) {
      poseAnimal(animal, { walk: 1, cycle: .3, time: .5 }); aim(skinPoints(animal), -60, 25, 1024, 1024, .55);
      shots.push({ name: 'walk-mid', width: 1024, height: 1024, data: shot(1024, 1024) });
    }
    if (want('gait')) {
      // Fixed world camera over a marked floor: the body travels cycle * stride along +Z (left to right),
      // so a planted foot stays on the same floor mark from frame to frame.
      const travel = k => k / 8 * meta.strideMetres, gaitPoints = [];
      for (let k = 0; k < 8; k++) {
        animal.position.set(0, 0, travel(k)); poseAnimal(animal, { walk: 1, cycle: k / 8 }); gaitPoints.push(...skinPoints(animal));
      }
      aim(gaitPoints, -90, 32, 512, 512, .5);
      const marks = floorMarks(meta.strideMetres / 4, meta.lengthMetres * 1.6 + meta.strideMetres, meta.lengthMetres * 1.2);
      marks.position.z = travel(3.5); scene.add(marks);
      const strip = document.createElement('canvas'); strip.width = 4096; strip.height = 512;
      const context = strip.getContext('2d');
      for (let k = 0; k < 8; k++) {
        animal.position.set(0, 0, travel(k));
        poseAnimal(animal, { walk: 1, cycle: k / 8, time: k / 8 * meta.strideMetres / meta.walkSpeed });
        renderer.setSize(512, 512, false); renderer.render(scene, camera); context.drawImage(renderer.domElement, k * 512, 0);
      }
      shots.push({ name: 'gait', width: 4096, height: 512, data: strip.toDataURL('image/png') });
      scene.remove(marks); marks.geometry.dispose(); marks.material.map?.dispose(); marks.material.dispose(); animal.position.set(0, 0, 0);
    }
    if (want('small')) {
      poseAnimal(animal, { time: .5 }); aim(skinPoints(animal), -90, 32, 640, 360, 90 / 360);
      shots.push({ name: 'small', width: 640, height: 360, data: shot(640, 360) });
    }
    scene.remove(animal); disposeAnimal(animal);
    return { shots, triangles: meta.triangles, drawCalls: meta.drawCalls, createMs };
  },
};
`;

const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Animal capture</title><link rel="icon" href="data:,">
<script type="importmap">{"imports":{"three":"./vendor/three.module.js"}}</script>
<script type="module" src="./capture-page.mjs"></script></head><body></body></html>
`;

const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
await mkdir(outDir, { recursive: true });
await rm(site, { recursive: true, force: true });
await mkdir(path.join(site, 'vendor'), { recursive: true });
for (const file of ['three.module.js', 'three.core.js'])
  await copyFile(path.join(tools, 'node_modules', 'three', 'build', file), path.join(site, 'vendor', file));
await copyFile(path.join(root, 'apps', 'carbon-harbor', 'src', 'animals.mjs'), path.join(site, 'animals.mjs'));
await writeFile(path.join(site, 'capture-page.mjs'), PAGE);
// The page assembles animals from the same build-time bake the app ships (data/animals.bin).
const THREE = createRequire(path.join(tools, 'package.json'))('three');
const bake = encodeAnimals(THREE, { species: species.length === Object.keys(ANIMAL_SPECIES).length ? undefined : species });
await writeFile(path.join(site, 'animals.bin'), bake);
await writeFile(path.join(site, 'index.html'), html);

const report = { status: 'RUNNING', scope: 'Component captures of the animals-v1 kit (not in-world)', startedAt: new Date().toISOString(),
  bakeBytes: bake.length, bakeSha256: sha256(bake), species: [], errors: [] };
let server, browser;
try {
  server = await startServer({ root: site, port: 0 });
  browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=d3d11'] });
  report.browserVersion = browser.version();
  const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
  page.on('pageerror', error => report.errors.push(error.message));
  page.on('console', message => { if (['error', 'warning'].includes(message.type()) && !/warning X4122|favicon/.test(message.text())) report.errors.push(message.text()); });
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.waitForFunction(() => window.animalCapture?.ready === true, null, { timeout: 60000 });
  report.renderer = await page.evaluate(() => window.animalCapture.backend);
  for (const id of species) {
    const result = await page.evaluate(([id, time, views]) => window.animalCapture.captureSpecies(id, time, views), [id, REST_TIME[id] ?? 0, views]);
    const files = [];
    for (const item of result.shots) {
      const bytes = Buffer.from(item.data.split(',')[1], 'base64'), file = `${id}-${item.name}.png`;
      await writeFile(path.join(outDir, file), bytes);
      files.push({ file, width: item.width, height: item.height, sha256: sha256(bytes) });
    }
    report.species.push({ species: id, files, triangles: result.triangles, drawCalls: result.drawCalls, bakedCreateMs: +result.createMs.toFixed(2) });
    console.log(`${id}: ${files.length} captures, ${result.triangles} triangles, ${result.drawCalls} draw calls, baked create ${result.createMs.toFixed(1)} ms`);
  }
  report.status = report.errors.length ? 'CAPTURED_WITH_CONSOLE_ERRORS' : 'CAPTURED';
} catch (error) {
  report.status = 'FAIL'; report.failure = error.stack; process.exitCode = 1; console.error(error);
} finally {
  report.completedAt = new Date().toISOString(); report.timestamp = report.completedAt;
  await writeFile(path.join(outDir, 'index.json'), JSON.stringify(report, null, 2) + '\n');
  await browser?.close();
  if (server) await new Promise(resolve => server.close(resolve));
  await rm(site, { recursive: true, force: true });
}
