import * as fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
export const fixtureRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export function build(destination = path.join(fixtureRoot, 'output', 'build'), sceneFile, scenariosFile) {
  const root = path.resolve(destination);
  fs.mkdirSync(root, { recursive: true });
  for (const filename of ['index.html', 'styles.css']) fs.copyFileSync(path.join(fixtureRoot, filename), path.join(root, filename));
  for (const directory of ['src', 'data', 'assets']) fs.cpSync(path.join(fixtureRoot, directory), path.join(root, directory), { recursive: true });
  const vendor = path.join(root, 'vendor'); fs.mkdirSync(vendor, { recursive: true });
  for (const filename of ['three.module.js', 'three.core.js']) fs.copyFileSync(path.join(fixtureRoot, 'node_modules', 'three', 'build', filename), path.join(vendor, filename));
  fs.copyFileSync(path.join(fixtureRoot, 'node_modules', 'three', 'examples', 'jsm', 'controls', 'OrbitControls.js'), path.join(vendor, 'OrbitControls.js'));
  fs.copyFileSync(path.join(fixtureRoot, 'node_modules', 'three', 'LICENSE'), path.join(vendor, 'THREE-LICENSE.txt'));
  if (sceneFile) fs.copyFileSync(sceneFile, path.join(root, 'data', 'scene.json'));
  if (scenariosFile) fs.copyFileSync(scenariosFile, path.join(root, 'data', 'scenarios.json'));
  return root;
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) console.log(`Built ${build()}`);
