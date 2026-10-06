import { createRequire } from 'node:module';
import { mkdir, readFile, writeFile, cp } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { startServer } from '../../../tools/ui-framework-tools/scripts/server.mjs';
import { getArtifactIdentity } from '../../../.agents/skills/ui-framework-loop/scripts/run.mjs';

const workspaceRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const projectId = 'carbon-harbor', project = path.join(workspaceRoot, '.design-workbench', 'projects', projectId);
const options = { workspaceRoot, projectId }, identity = getArtifactIdentity(options);
const run = JSON.parse(await readFile(path.join(project, 'implementation', 'run.json'), 'utf8'));
if (run.cycles.length) throw new Error('This one-time pre-cycle archive must precede evaluated cycles');
const relative = `implementation/history/pre-cycle-${new Date().toISOString().replace(/[:.]/g, '-')}`;
const directory = path.join(project, relative);
await mkdir(path.dirname(directory), { recursive: true });
await mkdir(directory, { recursive: false });
await cp(path.join(project, 'implementation', 'artifact'), path.join(directory, 'artifact'), { recursive: true, errorOnExist: true });
assert.deepEqual(getArtifactIdentity(options), identity, 'Live artifact changed while archiving');
await writeFile(path.join(directory, 'artifact-identity.json'), JSON.stringify(identity, null, 2) + '\n', { flag: 'wx' });
const require = createRequire(path.join(workspaceRoot, 'tools', 'ui-framework-tools', 'package.json'));
const { chromium } = require('@playwright/test');
const server = await startServer({ root: path.join(directory, 'artifact'), port: 0 });
const browser = await chromium.launch({ channel: 'msedge', headless: true });
const manifest = { schemaVersion: 1, stage: 'pre-cycle-unvalidated', createdAt: new Date().toISOString(),
  runId: run.id, artifactHash: identity.artifactHash, inputHash: run.inputHash, acceptanceHash: run.acceptanceHash,
  viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1,
  browser: 'Installed Edge', headless: true, launchFlags: [], videoRecording: false,
  humanFeedback: { actor: 'human', provenance: 'user-directed feedback forwarded by Framework iteration study',
    fromProjectSessionId: '07e1e055-2850-453c-8f0a-4bd239ab2ffd',
    statement: 'The user considers the first visible version poor.', numericScore: null },
  limitation: 'Current surviving rough deployment archived before further replacement. Earlier unbound smoke screenshots are not retroactively attributed to this artifact.',
  captures: [], runtimeErrors: [] };
try {
  const page = await browser.newPage({ viewport: manifest.viewport, deviceScaleFactor: 1 });
  page.on('pageerror', error => manifest.runtimeErrors.push(error.message));
  await page.goto(`http://127.0.0.1:${server.address().port}`);
  await page.waitForFunction(() => window.cityFramework?.ready, { timeout: 60000 });
  for (const frame of run.contract.captures.frames) {
    await page.evaluate(frame => window.cityFramework.capture(frame), frame);
    const file = `${frame.id}.png`, bytes = await page.screenshot({ path: path.join(directory, file) });
    const state = await page.evaluate(() => window.cityFramework.getState());
    manifest.renderer = state.renderer;
    manifest.captures.push({ ...frame, file, sha256: createHash('sha256').update(bytes).digest('hex'),
      actualViewId: state.viewId, actualCamera: state.camera, actualTime: state.time,
      renderedTriangles: state.triangles, rendererPixelRatio: state.rendererPixelRatio });
  }
  assert.deepEqual(getArtifactIdentity(options), identity, 'Live artifact changed while capturing archived baseline');
  await writeFile(path.join(directory, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n', { flag: 'wx' });
  console.log(JSON.stringify({ stage: manifest.stage, directory: relative, artifactHash: identity.artifactHash,
    captures: manifest.captures.length, manifest: `${relative}/manifest.json` }, null, 2));
} finally {
  await browser.close(); await new Promise(resolve => server.close(resolve));
}
