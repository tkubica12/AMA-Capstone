import { cp, mkdir, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { generate } from '../../tests/fixtures/cbam/generate.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const run = path.join(root, 'artifacts', 'cbam-runs', process.env.CBAM_RUN_ID ?? 'local');
const stage = path.join(run, `ui-${Date.now()}`);
execFileSync(process.execPath, [path.join(root, 'apps', 'carbon-harbor', 'scripts', 'build.mjs')], {
  cwd: root, env: { ...process.env, FRAMEWORK_BUILD_ROOT: stage }, stdio: 'inherit',
});
const target = path.join(root, 'apps', 'cbam-backend', 'public');
await cp(stage, target, { recursive: true });
const fixtureRoot = path.join(run, 'fixtures'), manifest = await generate(fixtureRoot);
const demo = path.join(target, 'demo'); await mkdir(demo, { recursive: true });
for (const item of manifest.demo) for (const name of [item.source, item.clean, item.customs]) await cp(path.join(fixtureRoot, name), path.join(demo, name));
await writeFile(path.join(demo, 'manifest.json'), JSON.stringify({ seed: manifest.seed, qualification: 'SYNTHETIC_ONLY',
  demo: manifest.demo.map(({ shipment, source, clean, customs }) => ({ shipment, source, clean, customs })) }, null, 2) + '\n');
console.log(JSON.stringify({ event: 'pilot_ui_built', target, fixtureRoot, holdoutPublished: false }));
