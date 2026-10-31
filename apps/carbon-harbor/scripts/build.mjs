import { cp, mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { portPlacement } from '../src/spatial-geometry.mjs';
import { buildTerrainData, encodeTerrain } from '../src/terrain-data.mjs';
import { waterwayMasks, subtractWaterways, waterwayShoreFactor } from '../src/waterway-geometry.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const project = path.join(root, '.design-workbench', 'projects', 'carbon-harbor');
const artifact = process.env.FRAMEWORK_BUILD_ROOT ?? path.join(project, 'implementation', 'artifact');
if (!path.isAbsolute(artifact)) throw new Error('The optional staging build root must be absolute');
const approval = JSON.parse(await readFile(path.join(project, 'implementation', 'framework-acceptance.json'), 'utf8'));
if (approval.status !== 'APPROVED' || approval.contract.approval.actor !== 'human') {
  throw new Error('The real framework contract must be approved before building');
}
const sourceRoot = path.join(root, 'apps', 'carbon-harbor', 'src');
for (const file of await readdir(sourceRoot)) {
  if (file.endsWith('.mjs')) execFileSync(process.execPath, ['--check', path.join(sourceRoot, file)], { stdio: 'inherit' });
}
if (process.env.FRAMEWORK_BUILD_ROOT) {
  await mkdir(path.dirname(artifact), { recursive: true });
  await mkdir(artifact, { recursive: false });
}
await mkdir(path.join(artifact, 'vendor'), { recursive: true });
await mkdir(path.join(artifact, 'data'), { recursive: true });
await cp(path.join(root, 'apps', 'carbon-harbor', 'src'), artifact, { recursive: true });
for (const file of ['three.module.js', 'three.core.js']) {
  await cp(path.join(root, 'tools', 'ui-framework-tools', 'node_modules', 'three', 'build', file), path.join(artifact, 'vendor', file));
}
await cp(path.join(root, 'tools', 'ui-framework-tools', 'node_modules', 'three', 'LICENSE'), path.join(artifact, 'vendor', 'THREE-LICENSE.txt'));
await cp(path.join(root, 'tools', 'ui-framework-tools', 'node_modules', 'three', 'examples', 'jsm', 'objects', 'Reflector.js'), path.join(artifact, 'vendor', 'Reflector.js'));
await cp(path.join(root, 'tools', 'ui-framework-tools', 'node_modules', 'three', 'examples', 'jsm', 'utils', 'BufferGeometryUtils.js'), path.join(artifact, 'vendor', 'BufferGeometryUtils.js'));
await mkdir(path.join(artifact, 'vendor', 'lines'), { recursive: true });
for (const file of ['Line2.js', 'LineGeometry.js', 'LineMaterial.js', 'LineSegments2.js', 'LineSegmentsGeometry.js']) {
  await cp(path.join(root, 'tools', 'ui-framework-tools', 'node_modules', 'three', 'examples', 'jsm', 'lines', file), path.join(artifact, 'vendor', 'lines', file));
}
// Cinematic render pipeline: three r185 post-processing addons, keeping their relative layout.
for (const file of ['postprocessing/Pass.js', 'postprocessing/GTAOPass.js',
  'shaders/GTAOShader.js', 'shaders/PoissonDenoiseShader.js', 'shaders/CopyShader.js',
  'math/SimplexNoise.js']) {
  await mkdir(path.join(artifact, 'vendor', path.dirname(file)), { recursive: true });
  await cp(path.join(root, 'tools', 'ui-framework-tools', 'node_modules', 'three', 'examples', 'jsm', ...file.split('/')), path.join(artifact, 'vendor', ...file.split('/')));
}
await cp(path.join(root, 'tools', 'ui-framework-tools', 'src', 'labels.mjs'), path.join(artifact, 'vendor', 'labels.mjs'));
for (const file of ['scene.json', 'scenarios.json']) {
  await cp(path.join(project, 'scene', file), path.join(artifact, 'data', file));
}
await cp(path.join(root, 'apps', 'carbon-harbor', 'data', 'land.json'), path.join(artifact, 'data', 'land.json'));
await cp(path.join(root, 'apps', 'carbon-harbor', 'data', 'geography-source.json'), path.join(artifact, 'data', 'geography-source.json'));
await cp(path.join(root, 'apps', 'carbon-harbor', 'data', 'elevation-source.json'), path.join(artifact, 'data', 'elevation-source.json'));
await cp(path.join(root, 'apps', 'carbon-harbor', 'data', 'elevation-regional-source.json'), path.join(artifact, 'data', 'elevation-regional-source.json'));
for (const file of ['waterways.json', 'waterways-source.json']) await cp(path.join(root, 'apps', 'carbon-harbor', 'data', file), path.join(artifact, 'data', file));
const source = await readFile(path.join(artifact, 'data', 'scene.json'));
const scene = JSON.parse(source), land = JSON.parse(await readFile(path.join(artifact, 'data', 'land.json')));
const require = createRequire(path.join(root, 'tools', 'ui-framework-tools', 'package.json')), THREE = require('three');
const triangulate = polygon => {
  const shape = new THREE.Shape(polygon[0].map(([lon, lat]) => new THREE.Vector2(2 * (lon - 15), 2 * (lat - 36))));
  for (const hole of polygon.slice(1)) shape.holes.push(new THREE.Path(hole.map(([lon, lat]) => new THREE.Vector2(2 * (lon - 15), 2 * (lat - 36)))));
  const geometry = new THREE.ShapeGeometry(shape), positions = geometry.attributes.position;
  const result = { points: Array.from({ length: positions.count }, (_, index) => [positions.getX(index), positions.getY(index)]), indices: geometry.index.array.slice() };
  geometry.dispose(); return result;
};
const waterways = JSON.parse(await readFile(path.join(artifact, 'data', 'waterways.json')));
const masks = waterwayMasks(waterways, triangulate);
const terrain = buildTerrainData(land.polygons, scene.ports.map(port => portPlacement(port, land.polygons)), triangulate, waterwayShoreFactor(masks));
await writeFile(path.join(artifact, 'data', 'terrain.bin'), new Uint8Array(encodeTerrain(subtractWaterways(terrain, masks))));
// Ambient animals: the same procedural code, baked once so the browser only assembles skinned meshes.
const { encodeAnimals } = await import('../src/animals.mjs');
await writeFile(path.join(artifact, 'data', 'animals.bin'), encodeAnimals(THREE));
await writeFile(path.join(artifact, 'build.json'), JSON.stringify({
  application: 'Carbon Harbor', schemaVersion: 1, builtAt: new Date().toISOString(),
  sceneHash: createHash('sha256').update(source).digest('hex'),
  proposalId: approval.proposalId, status: 'development-snapshot-not-human-accepted',
  geometry: 'Natural Earth coastlines; modified Mapzen/NOAA ETOPO1 base and Mapzen/USGS/NOAA regional relief; original illustrative ports and ships',
}, null, 2) + '\n');
console.log(`Built complete Carbon Harbor deployment: ${artifact}`);
