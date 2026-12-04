import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const run = path.join(root, 'artifacts', 'cbam-runs', process.env.CBAM_RUN_ID ?? 'local');
const stage = path.join(run, `ui-${Date.now()}`);
execFileSync(process.execPath, [path.join(root, 'apps', 'carbon-harbor', 'scripts', 'build.mjs')], {
  cwd: root, env: { ...process.env, FRAMEWORK_BUILD_ROOT: stage }, stdio: 'inherit',
});
const target = path.join(root, 'apps', 'cbam-backend', 'public');
await rm(target, { recursive: true, force: true });
await cp(stage, target, { recursive: true });
const fixtureRoot = path.join(run, 'fixtures');
execFileSync('uv', ['run', '--directory', path.join(root, 'apps', 'cbam-backend'),
  'python', '-m', 'carbon_harbor.fixtures', fixtureRoot], { cwd: root, stdio: 'inherit' });
const manifest = JSON.parse(await readFile(path.join(fixtureRoot, 'manifest.json'), 'utf8'));
const demo = path.join(target, 'demo'); await mkdir(demo, { recursive: true });
for (const item of manifest.demo) for (const name of [item.source, item.clean, item.customs]) await cp(path.join(fixtureRoot, name), path.join(demo, name));
await writeFile(path.join(demo, 'manifest.json'), JSON.stringify({ seed: manifest.seed, qualification: 'SYNTHETIC_ONLY',
  demo: manifest.demo.map(({ shipment, source, clean, customs }) => ({ shipment, source, clean, customs })) }, null, 2) + '\n');
const videoSource = path.join(root, 'docs', 'cbam', 'video');
try {
  await cp(videoSource, path.join(target, 'video'), { recursive: true });
} catch (error) {
  if (error?.code !== 'ENOENT') throw error;
}
const proofSource = path.join(root, 'docs', 'cbam', 'screenshots', 'azure-proof');
try {
  await cp(proofSource, path.join(target, 'azure-proof'), { recursive: true });
} catch (error) {
  if (error?.code !== 'ENOENT') throw error;
}
console.log(JSON.stringify({ event: 'pilot_ui_built', target, fixtureRoot, holdoutPublished: false }));
