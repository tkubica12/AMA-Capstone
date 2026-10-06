import { readFile, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const scratch = path.dirname(fileURLToPath(import.meta.url));
let source = await readFile(path.join(scratch, 'overnight-preview-check-13.mjs'), 'utf8');
const original = 'canvasRect: [rect.x * 2, rect.y * 2, rect.width * 2, rect.height * 2]';
assert.equal(source.split(original).length, 2);
source = source.replace(original, 'canvasRect: [rect.x * devicePixelRatio, rect.y * devicePixelRatio, canvas.width, canvas.height]');
const anchor = "          const bytes = Buffer.from(result.image.split(',')[1], 'base64');";
assert.equal(source.split(anchor).length, 2);
source = source.replace(anchor, anchor + '\n          assert.equal(bytes.readUInt32BE(16), result.canvasRect[2]); assert.equal(bytes.readUInt32BE(20), result.canvasRect[3]);');
const file = path.join(scratch, 'overnight-preview-check-13-02.mjs');
await writeFile(file, source, { flag: 'wx' });
await writeFile(path.join(scratch, 'overnight-preview-13-metadata-correction.json'), JSON.stringify({
  originalChecker: 'overnight-preview-check-13.mjs', originalOutput: 'overnight-13-preview',
  issue: 'First checker reused DPR2-only diagnostic canvasRect multiplication in the addedDPR1fixture; PNGs and render conditions were actualDPR1, but canvasRect metadata was incorrectly doubled. Original checker/output retained unchanged.',
  correction: 'Read actual devicePixelRatio for screenorigin and canvas.width/height for physicaldimensions, then assert against actualPNG IHDR dimensions. Re-execute fullpreview with unchangedartifact into a newdirectory; no historical metadata rewrite.',
}, null, 2) + '\n', { flag: 'wx' });
execFileSync(process.execPath, [file], { stdio: 'inherit', env: { ...process.env,
  FRAMEWORK_ARTIFACT_ROOT: path.join(scratch, 'overnight-13-stable-tiles-01'),
  FRAMEWORK_OUTPUT: path.join(scratch, 'overnight-13-preview-02') } });
