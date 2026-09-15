import * as fs from 'node:fs';
import path from 'node:path';
import { randomUUID, createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { build, fixtureRoot } from './build.mjs';
import { observeDefaultGraphics } from './default-graphics.mjs';
import { projectPath, safePath, startRun, beginCycle, recordEvidence } from '../../../.agents/skills/ui-framework-loop/scripts/run.mjs';

const args = process.argv.slice(2);
const options = { workspaceRoot: path.resolve(fixtureRoot, '..', '..') };
for (let i = 0; i < args.length; i += 2) {
  if (!['--project', '--workspace'].includes(args[i]) || !args[i + 1]) throw new Error('Use --project id [--workspace root]');
  options[args[i] === '--project' ? 'projectId' : 'workspaceRoot'] = args[i + 1];
}
const root = projectPath(options.workspaceRoot, options.projectId);
const run = startRun(options);
if (run.status !== 'RUNNING' || run.cycles.at(-1)?.status === 'OPEN') throw new Error('Run is not ready for a new build cycle. Status/evaluate the existing cycle first.');
const artifact = safePath(root, 'implementation/artifact');
const scenariosFile = safePath(root, run.scenariosHash === undefined ? 'scene/scenarios.json' : 'implementation/frozen-scenarios.json');
build(artifact, safePath(root, 'scene/scene.json'), scenariosFile);
const current = beginCycle(options);
if (current.status !== 'RUNNING') throw new Error(`Cannot capture a ${current.status} run`);
const cycle = current.cycles.at(-1);
const prefix = `implementation/incoming/${String(cycle.number).padStart(4, '0')}-${randomUUID()}`;
const output = safePath(root, prefix);
fs.mkdirSync(output, { recursive: true });
const browserOutput = path.join(output, 'playwright'), browserReport = path.join(output, 'playwright-results.json');
const result = spawnSync(process.execPath, [path.join(fixtureRoot, 'node_modules', '@playwright', 'test', 'cli.js'), 'test', '--config', path.join(fixtureRoot, 'playwright.config.mjs')], {
  cwd: fixtureRoot, stdio: 'inherit', shell: false,
  env: {
    ...process.env, PILOT_BUILD_ROOT: artifact, PILOT_ACCEPTANCE: safePath(root, 'implementation/frozen-acceptance.json'),
    PILOT_SCENARIOS: scenariosFile, PILOT_EVIDENCE_ROOT: output,
    PILOT_EVIDENCE_PREFIX: prefix, PILOT_BINDING: JSON.stringify(cycle.binding),
    PILOT_TEST_OUTPUT: browserOutput, PILOT_TEST_REPORT: browserReport,
  },
});
if (result.status !== 0) {
  console.error(`Browser evidence failed; open cycle intentionally preserved. Inspect ${browserReport}; do not invent PASS evidence.`);
  process.exitCode = result.status ?? 1;
} else {
  const functionalFile = path.join(output, 'functional.json');
  const functional = JSON.parse(fs.readFileSync(functionalFile, 'utf8'));
  functional.evidenceFiles.push(`${prefix}/playwright-results.json`);
  function findVideos(directory) {
    return fs.readdirSync(directory, { withFileTypes: true }).flatMap(entry => entry.isDirectory()
      ? findVideos(path.join(directory, entry.name)) : entry.name.endsWith('.webm') ? [path.join(directory, entry.name)] : []);
  }
  const videos = findVideos(browserOutput);
  if (videos.length !== 1) throw new Error('Exactly one completed interaction video is required');
  fs.copyFileSync(videos[0], path.join(output, 'interaction.webm'), fs.constants.COPYFILE_EXCL);
  functional.evidenceFiles.push(`${prefix}/interaction.webm`);
  const supplementary = await observeDefaultGraphics({ ...options, binding: cycle.binding, evidencePrefix: prefix });
  functional.evidenceFiles.push(...supplementary.evidenceFiles);
  functional.verifierFiles = ['tests/browser.spec.mjs', 'playwright.config.mjs', 'scripts/server.mjs', 'scripts/build.mjs', 'scripts/pilot.mjs', 'scripts/default-graphics.mjs', 'scripts/graphics-metrics.mjs', 'scripts/browser-lifecycle.mjs', 'package-lock.json'].map(relative => ({
    path: relative, sha256: createHash('sha256').update(fs.readFileSync(path.join(fixtureRoot, relative))).digest('hex'),
  }));
  functional.verifierFiles.push({
    path: '.agents/skills/ui-framework-loop/scripts/capture-plan.mjs',
    sha256: createHash('sha256').update(fs.readFileSync(path.resolve(fixtureRoot, '..', '..', '.agents', 'skills', 'ui-framework-loop', 'scripts', 'capture-plan.mjs'))).digest('hex'),
  });
  fs.writeFileSync(functionalFile, JSON.stringify(functional, null, 2));
  recordEvidence({ ...options, type: 'captures', file: `${prefix}/captures.json` });
  const final = recordEvidence({ ...options, type: 'functional', file: `${prefix}/functional.json` });
  console.log(JSON.stringify({ status: final.status, blindJudgePacket: final.cycles.at(-1).judgePacket, next: 'Run an independent blind visual judge on ONLY the packet and referenced files. Record its report, then evaluate. This command makes no model calls and cannot approve.' }, null, 2));
}
