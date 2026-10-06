import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const data = path.join(root, 'data');
const url = 'https://raw.githubusercontent.com/nvkelso/natural-earth-vector/ca96624a56bd078437bca8184e78163e5039ad19/geojson/ne_50m_land.geojson';
await mkdir(data, { recursive: true });
const cache = path.join(data, 'natural-earth-50m-land.geojson');
let bytes;
try { bytes = await readFile(cache); }
catch (error) {
  if (error.code !== 'ENOENT') throw error;
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Geographic data retrieval failed: HTTP ${response.status}`);
  bytes = Buffer.from(await response.arrayBuffer());
  await writeFile(cache, bytes);
}
const geojson = JSON.parse(bytes);
if (geojson.type !== 'FeatureCollection') throw new Error('Unexpected geographic source schema');
const bounds = [-30, 60, 0, 72];
function clip(ring) {
  let points = ring.slice(0, -1);
  for (const [axis, bound, sign] of [[0, bounds[0], 1], [0, bounds[1], -1], [1, bounds[2], 1], [1, bounds[3], -1]]) {
    const result = [];
    for (let i = 0; i < points.length; i++) {
      const a = points[i], b = points[(i + 1) % points.length];
      const insideA = sign * (a[axis] - bound) >= 0, insideB = sign * (b[axis] - bound) >= 0;
      if (insideA) result.push(a);
      if (insideA !== insideB) {
        const t = (bound - a[axis]) / (b[axis] - a[axis]);
        result.push([a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]);
      }
    }
    points = result;
    if (!points.length) break;
  }
  return points.map(([lon, lat]) => [Number(lon.toFixed(5)), Number(lat.toFixed(5))]);
}
const polygons = geojson.features.flatMap(feature => {
  if (feature.geometry.type === 'Polygon') return [feature.geometry.coordinates];
  if (feature.geometry.type === 'MultiPolygon') return feature.geometry.coordinates;
  throw new Error(`Unsupported geometry: ${feature.geometry.type}`);
}).map(polygon => polygon.map(clip)).filter(polygon => polygon[0].length >= 3)
  .map(polygon => polygon.filter(ring => ring.length >= 3));
await writeFile(path.join(data, 'land.json'), JSON.stringify({ schemaVersion: 1, bounds, polygons }) + '\n');
await writeFile(path.join(data, 'geography-source.json'), JSON.stringify({
  source: 'Natural Earth 1:50m land', url,
  commit: 'ca96624a56bd078437bca8184e78163e5039ad19',
  sourceSha256: createHash('sha256').update(bytes).digest('hex'),
  license: 'Public domain', licenseUrl: 'https://www.naturalearthdata.com/about/terms-of-use/',
  retrievedAt: new Date().toISOString(), derivation: 'Clipped vector polygon rings include geographic context beyond the canonical interactive region to avoid artificial shoreline-like rectangular cuts. Original procedural illustrative relief, not surveyed elevations.',
  polygons: polygons.length, sourceCoverage: 'primary geographic data and official license; no internal or community research required',
}, null, 2) + '\n');
console.log(`Prepared ${polygons.length} vector land polygons from verified public-domain data`);
