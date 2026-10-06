import { cp, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const scratch = path.dirname(fileURLToPath(import.meta.url));
await cp(path.join(scratch, 'overnight-13-stable-tiles-01'), path.join(scratch, 'overnight-14-stable-tiles-01'),
  { recursive: true, errorOnExist: true, force: false });
let checker = await readFile(path.join(scratch, 'overnight-preview-check-13-02.mjs'), 'utf8');
const anchor = 'backing: views.metrics.backingSize, calls,';
assert.equal(checker.split(anchor).length, 2);
checker = checker.replace(anchor, anchor + ' reportedCount: views.metrics.frames.at(-1).count,');
const counts = '          assert.equal(frames[index + 1].calls.filter(call => !call.target).length, 1);';
assert.equal(checker.split(counts).length, 2);
checker = checker.replace(counts, counts + '\n          assert.equal(frames[index].reportedCount, 4); assert.equal(frames[index + 1].reportedCount, 1);');
await writeFile(path.join(scratch, 'overnight-preview-check-14.mjs'), checker, { flag: 'wx' });
await writeFile(path.join(scratch, 'overnight-stable-tiles-count-correction.json'), JSON.stringify({
  previousArtifact: 'overnight-13-stable-tiles-01', previousChecker: 'overnight-preview-check-13-02.mjs',
  issue: 'Stable packing changed sizes from rendered entries to all visible entries. The existing frames[].count = sizes.length consequently overcounts partial repaint frames. Actual render calls and cumulative renders remain correct; the historical reports are retained.',
  repair: 'Record the cumulative-render counter delta for each frame; assert reportedCount equals measured main-scene render calls for all/inspector modes at both DPRs and both batching limits.',
  nextArtifact: 'overnight-14-stable-tiles-01', nextChecker: 'overnight-preview-check-14.mjs',
  status: 'REQUIRES_FRESH_FULL_INTEGRATION',
}, null, 2) + '\n', { flag: 'wx' });
