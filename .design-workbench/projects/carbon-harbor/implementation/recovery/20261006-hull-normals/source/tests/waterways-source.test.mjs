import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('retained waterways preserve the approved anchors and distinguish display width from surveyed data', async () => {
  const waterways = JSON.parse(await readFile(new URL('../data/waterways.json', import.meta.url)));
  const provenance = JSON.parse(await readFile(new URL('../data/waterways-source.json', import.meta.url)));
  const scene = JSON.parse(await readFile(new URL('../../../.design-workbench/projects/carbon-harbor/scene/scene.json', import.meta.url)));
  assert.equal(waterways.schemaVersion, 1);
  assert.equal(waterways.lakes.length, 1);
  assert.equal(waterways.passages.length, 1);
  const passage = waterways.passages[0];
  assert.deepEqual(passage.via, ['via-suez', 'via-port-said']);
  const anchors = passage.via.map(id => {
    const point = scene.routeWaypoints.find(point => point.id === id);
    assert.ok(point);
    return [point.position[0] / 2 + 15, -point.position[2] / 2 + 36];
  });
  assert.deepEqual(passage.path[0], anchors[0]);
  assert.deepEqual(passage.path.at(-1), anchors[1]);
  assert.ok(passage.displayHalfWidth > 0 && passage.displayHalfWidth <= .05);
  assert.match(waterways.qualification, /not surveyed width or bathymetry/);
  assert.ok(passage.path.length > 20);
  for (const [index, point] of passage.path.entries()) {
    assert.ok(point.every(Number.isFinite));
    assert.ok(point[0] >= 32 && point[0] <= 33 && point[1] >= 29 && point[1] <= 32);
    if (index) assert.ok(point[1] >= passage.path[index - 1][1]);
  }
  assert.equal(provenance.license, 'Public domain');
  assert.equal(provenance.sources.length, 2);
  for (const source of provenance.sources) {
    assert.match(source.sha256, /^[a-f0-9]{64}$/);
    assert.ok(source.url.includes(`/${provenance.commit}/geojson/${source.dataset}.geojson`));
  }
});
