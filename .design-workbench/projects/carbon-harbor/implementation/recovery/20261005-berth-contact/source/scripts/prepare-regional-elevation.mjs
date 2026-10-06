import { readFile, writeFile, access } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { createElevationSampler } from '../src/elevation.mjs';

const input = process.argv[2];
if (!input || !path.isAbsolute(input)) throw new Error('Supply the absolute retained regional grid, provenance and tiles directory');
const app = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const output = path.join(app, 'src', 'elevation-regional-grid.json');
const metadataOutput = path.join(app, 'data', 'elevation-regional-source.json');
for (const file of [output, metadataOutput]) {
  try { await access(file); } catch (error) { if (error.code === 'ENOENT') continue; throw error; }
  throw new Error(`Refusing to overwrite retained elevation data: ${file}`);
}
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const bytes = await readFile(path.join(input, 'elevation-grid.json'));
assert.equal(hash(bytes), '10cec72006b5defb1acf75437bc51cd8474d193785a657cf5880215ac6a771c2', 'Unexpected reviewed regional grid');
const grid = JSON.parse(bytes), provenance = JSON.parse(await readFile(path.join(input, 'provenance.json')));
createElevationSampler(grid);
assert.deepEqual(grid.bounds, [-12, 25, 46, 53]);
assert.equal(grid.stepDegrees, .05);
assert.equal(provenance.status, 'DECODED_DIAGNOSTIC');
assert.equal(provenance.tiles.length, 308);
for (const tile of provenance.tiles) {
  assert.match(tile.file, /^tiles\/7-\d+-\d+\.png$/);
  assert.ok(tile.sourceHeader.split(',').every(source => /^(srtm|gmted|etopo1)\//.test(source.trim())), 'Unreviewed elevation source');
  assert.equal(hash(await readFile(path.join(input, ...tile.file.split('/')))), tile.sha256);
}
const base = JSON.parse(await readFile(path.join(app, 'data', 'elevation-source.json')));
const derived = JSON.stringify(grid);
const metadata = {
  schemaVersion: 1, sourceGridSha256: hash(bytes), derivedGridSha256: hash(derived),
  derivedValuesSha256: hash(JSON.stringify(grid.values)),
  base: { metadata: 'elevation-source.json', derivedGridSha256: base.derivedGridSha256,
    scope: 'The retained 0.15-degree ETOPO1 grid supplies the remainder of the atlas.' },
  attribution: grid.attribution,
  qualification: grid.qualification + ' Rendering blends into the base grid over one degree at the regional boundary, compresses exaggerated heights smoothly below two world units, tapers shores and flattens port foundations.',
  rendering: { blendDegrees: 1, heightFloor: .035, heightCeiling: 2, metresToWorld: .00065, response: 'heightFloor + (heightCeiling - heightFloor) * tanh(metres * metresToWorld / (heightCeiling - heightFloor))' },
  sourceScope: provenance.sourceScope, sourceDocuments: provenance.documentation,
  tileManifest: provenance.tiles.map(({ url, file, sha256, sourceHeader, headers }) => ({
    url, file, sha256, sourceHeader,
    lastModified: Object.entries(headers).find(([key]) => key.toLowerCase() === 'last-modified')?.[1] ?? null,
  })),
};
await writeFile(output, derived, { flag: 'wx' });
await writeFile(metadataOutput, JSON.stringify(metadata, null, 2) + '\n', { flag: 'wx' });
console.log(JSON.stringify({ output, metadataOutput, derivedGridSha256: metadata.derivedGridSha256 }));
