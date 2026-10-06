import { readFile, writeFile, access } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { createElevationSampler } from '../src/elevation.mjs';

const input = process.argv[2];
if (!input || !path.isAbsolute(input)) throw new Error('Supply the absolute directory containing retained elevation-grid.json, provenance.json and tiles');
const app = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const output = path.join(app, 'src', 'elevation-grid.json'), metadataOutput = path.join(app, 'data', 'elevation-source.json');
for (const file of [output, metadataOutput]) {
  try { await access(file); } catch (error) { if (error.code === 'ENOENT') continue; throw error; }
  throw new Error(`Refusing to overwrite retained elevation data: ${file}`);
}
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const bytes = await readFile(path.join(input, 'elevation-grid.json'));
assert.equal(hash(bytes), '3c4d3d9c050c4155a792ab2fb8a877cde1005064bc743953411df32c4527bed4', 'Unexpected source elevation grid');
const grid = JSON.parse(bytes), provenance = JSON.parse(await readFile(path.join(input, 'provenance.json')));
createElevationSampler(grid);
assert.equal(provenance.status, 'DECODED_DIAGNOSTIC');
assert.equal(provenance.tiles.length, 99);
for (const tile of provenance.tiles) {
  assert.match(tile.file, /^tiles\/5-\d+-\d+\.png$/);
  assert.equal(tile.sourceHeader, 'etopo1/ETOPO1_Bed_g.tif', 'Unreviewed elevation source');
  assert.equal(hash(await readFile(path.join(input, ...tile.file.split('/')))), tile.sha256);
}
const sigma = .75, radius = 3;
const weights = Array.from({ length: radius * 2 + 1 }, (_, index) => Math.exp(-.5 * ((index - radius) / sigma) ** 2));
const total = weights.reduce((sum, value) => sum + value, 0);
const temporary = new Float64Array(grid.values.length), values = new Array(grid.values.length);
for (let row = 0; row < grid.height; row++) for (let column = 0; column < grid.width; column++) {
  let sum = 0;
  for (let dx = -radius; dx <= radius; dx++) {
    const x = Math.max(0, Math.min(grid.width - 1, column + dx));
    sum += Math.max(0, grid.values[row * grid.width + x]) * weights[dx + radius];
  }
  temporary[row * grid.width + column] = sum / total;
}
for (let row = 0; row < grid.height; row++) for (let column = 0; column < grid.width; column++) {
  let sum = 0;
  for (let dy = -radius; dy <= radius; dy++) {
    const y = Math.max(0, Math.min(grid.height - 1, row + dy));
    sum += temporary[y * grid.width + column] * weights[dy + radius];
  }
  values[row * grid.width + column] = Math.round(sum / total);
}
grid.values = values;
grid.attribution = [
  'Mapzen Terrain Tiles; all 99 retained tile source headers identify ETOPO1.',
  'Global ETOPO1 terrain data: DOC/NOAA/NESDIS/NCEI > National Centers for Environmental Information, NESDIS, NOAA, U.S. Department of Commerce.',
  'U.S. Government data is not subject to copyright protection within the United States.',
];
grid.qualification = 'Coarse ETOPO1-derived regional illustration. Terrarium decoded and sampled to a 0.15-degree grid, negative samples clamped to zero, Gaussian-smoothed (sigma 0.1125 degrees, radius 0.45 degrees, edge extension), rounded to integer metres. Rendering exaggerates height, caps it at two world units, tapers shores and flattens port foundations. Not for navigation, surveyed sites, engineering, water-depth or compliance analysis. Modifications are not endorsed by NOAA or Mapzen.';
createElevationSampler(grid);
const derived = JSON.stringify(grid);
const metadata = {
  schemaVersion: 1, sourceGridSha256: hash(bytes), derivedGridSha256: hash(derived),
  derivedValuesSha256: hash(JSON.stringify(values)), attribution: grid.attribution, qualification: grid.qualification,
  sourceScope: 'Public Terrain Tiles documentation and data only',
  sourceDocuments: provenance.sources, blockedRetrievals: provenance.blockedRetrievals,
  tileManifest: provenance.tiles.map(({ url, file, sha256, sourceHeader, headers }) => ({
    url, file, sha256, sourceHeader,
    lastModified: Object.entries(headers).find(([key]) => key.toLowerCase() === 'last-modified')?.[1] ?? null,
  })),
};
await writeFile(output, derived, { flag: 'wx' });
await writeFile(metadataOutput, JSON.stringify(metadata, null, 2) + '\n', { flag: 'wx' });
console.log(JSON.stringify({ output, metadataOutput, derivedGridSha256: metadata.derivedGridSha256, derivedValuesSha256: metadata.derivedValuesSha256 }));
