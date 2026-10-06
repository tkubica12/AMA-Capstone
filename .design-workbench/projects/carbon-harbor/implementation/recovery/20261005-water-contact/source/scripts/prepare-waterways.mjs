import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const data = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'data');
const cache = process.env.FRAMEWORK_GEOGRAPHY_CACHE;
if (!cache || !path.isAbsolute(cache)) throw new Error('Supply the absolute retained geographic probe directory');
const commit = 'ca96624a56bd078437bca8184e78163e5039ad19', sources = [];
const load = async (filename, dataset) => {
  const bytes = await readFile(path.join(cache, filename));
  sources.push({ dataset, url: `https://raw.githubusercontent.com/nvkelso/natural-earth-vector/${commit}/geojson/${dataset}.geojson`,
    sha256: createHash('sha256').update(bytes).digest('hex') });
  const collection = JSON.parse(bytes);
  if (collection.type !== 'FeatureCollection') throw new Error('Invalid geographic source');
  return collection.features;
};
const rivers = (await load('natural-earth-10m-rivers-probe.geojson', 'ne_10m_rivers_lake_centerlines')).filter(feature => feature.properties.name === 'Suez Canal');
const lakes = (await load('natural-earth-10m-lakes-probe.geojson', 'ne_10m_lakes')).filter(feature => feature.properties.name === 'Great Bitter Lake');
if (rivers.length !== 2 || lakes.length !== 1) throw new Error('Expected pinned Suez source features are missing');
const segments = rivers.flatMap(feature => feature.geometry.coordinates).map(segment => segment.toSorted((a, b) => a[1] - b[1]));
const pathPoints = segments.flat().toSorted((a, b) => a[1] - b[1]);
const scene = JSON.parse(await readFile(path.resolve(data, '..', '..', '..', '.design-workbench', 'projects', 'carbon-harbor', 'scene', 'scene.json')));
const via = ['via-suez', 'via-port-said'], anchors = via.map(id => {
  const point = scene.routeWaypoints.find(point => point.id === id);
  if (!point) throw new Error(`Missing approved passage anchor ${id}`);
  return [point.position[0] / 2 + 15, -point.position[2] / 2 + 36];
});
const passage = [anchors[0], ...pathPoints.filter(point => point[1] > anchors[0][1] && point[1] < anchors[1][1]), anchors[1]];
await writeFile(path.join(data, 'waterways.json'), JSON.stringify({
  schemaVersion: 1, lakes: lakes.map(feature => feature.geometry.coordinates),
  passages: [{ id: 'suez', via, path: passage, displayHalfWidth: .012 }],
  qualification: 'Natural Earth schematic lake outlines and canal centerline. Canal display width is exaggerated for legibility, not surveyed width or bathymetry. End connections use the unchanged approved route anchors.',
}) + '\n');
await writeFile(path.join(data, 'waterways-source.json'), JSON.stringify({
  sources, commit, license: 'Public domain', licenseUrl: 'https://www.naturalearthdata.com/about/terms-of-use/',
  derivation: 'Only the named Suez Canal centerlines and Great Bitter Lake polygon are retained. Ordered centerline vertices connect the unchanged approved passage anchors. No port coordinates, AIS, elevations or production transport data are inferred.',
  consultedUnused: [{ dataset: 'ne_10m_land', reason: 'The canonical pinned 1:50m coastline remains unchanged.' }],
}, null, 2) + '\n');
