import { readFile, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const scratch = path.dirname(fileURLToPath(import.meta.url));
const original = await readFile(path.join(scratch, 'overnight-stable-tile-generated-02.mjs'), 'utf8');
const reports = [];
for (const revision of [13, 14]) {
  let source = original.replaceAll('overnight-preview-tile-phase-02', `overnight-stable-count-${revision}`)
    .replaceAll('overnight-13-', `overnight-${revision}-`)
    .replace('backing: views.metrics.backingSize, calls,', 'backing: views.metrics.backingSize, calls, reportedCount: views.metrics.frames.at(-1).count,')
    .replace('Stable-tile candidate13, frozen route/time/camera; change only dirty subset. All-visible packing must retain inspector origin without rendering clean thumbnails.',
      `Stable-tile candidate${revision} negative/positive frame-count control, frozen route/time/camera; record actual calls and reported frame count.`);
  assert.ok(source.includes('reportedCount'));
  const file = path.join(scratch, `overnight-stable-count-${revision}-generated.mjs`);
  await writeFile(file, source, { flag: 'wx' });
  execFileSync(process.execPath, [file], { stdio: 'inherit' });
  const report = JSON.parse(await readFile(path.join(scratch, `overnight-stable-count-${revision}`, 'report.json')));
  assert.equal(report.status, 'MEASURED');
  const frames = report.frames.map(frame => ({ mode: frame.mode, sha256: frame.sha256, reportedCount: frame.reportedCount,
    mainRenderCalls: frame.calls.filter(call => !call.target).length }));
  for (const frame of frames) {
    assert.equal(frame.mainRenderCalls, frame.mode === 'all' ? 4 : 1);
    assert.equal(frame.reportedCount, revision === 13 || frame.mode === 'all' ? 4 : 1);
  }
  reports.push({ revision, frames });
}
assert.deepEqual(reports[0].frames.map(frame => frame.sha256), reports[1].frames.map(frame => frame.sha256));
await writeFile(path.join(scratch, 'overnight-stable-count-proof.json'), JSON.stringify({
  status: 'MEASURED', sameRawPixels: true, reports,
  conclusion: 'Candidate13 reports4for actual1-main-render partial frames. Candidate14 reports the actual4/1counts; identical frozen raw pixels in this five-frame control.',
}, null, 2) + '\n', { flag: 'wx' });
