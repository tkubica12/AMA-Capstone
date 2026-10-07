import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateAssetContract } from '../src/asset-contract.mjs';

const node = (id, kind = 'asset', dependencies = []) => ({
  id, version: 1, kind, dependencies,
  bounds: { min: [-1, 0, -1], max: [1, 4, 1] },
  attachments: [{ name: 'base', position: [0, 0, 0] }],
  lods: [
    { id: 'far', minPixels: 0, maxPixels: 16, caps: { triangles: 0, drawCalls: 0 } },
    { id: 'near', minPixels: 16, maxPixels: 4096, caps: { triangles: 200, drawCalls: 2 } },
  ],
});
const contract = () => ({ schemaVersion: 1, nodes: [
  node('port', 'site', ['pier', 'ship']),
  node('pier', 'assembly', ['lamp']),
  node('ship', 'assembly', ['lamp']),
  node('lamp'),
] });

test('shared dependencies return dependency-first order without changing declarations', () => {
  const input = contract(), before = structuredClone(input);
  assert.deepEqual(validateAssetContract(input), ['lamp', 'pier', 'ship', 'port']);
  assert.deepEqual(input, before);
  assert.deepEqual(validateAssetContract(input), validateAssetContract(input));
});

test('boundary attachments, empty attachments and fractional pixel bands are valid', () => {
  const input = contract();
  input.nodes[0].attachments[0].position = [-1, 4, 1];
  input.nodes[1].attachments = [];
  input.nodes[0].lods[0].maxPixels = 16.5;
  input.nodes[0].lods[1].minPixels = 16.5;
  assert.equal(validateAssetContract(input).length, 4);
});

const invalidNodes = [
  ['missing ID', n => { delete n.id; }, /expected fields/],
  ['invalid ID', n => { n.id = 'Lamp One'; }, /\.id/],
  ['invalid kind', n => { n.kind = 'scene'; }, /\.kind/],
  ['invalid version', n => { n.version = 0; }, /\.version/],
  ['unknown field', n => { n.approved = true; }, /expected fields/],
  ['non-array dependencies', n => { n.dependencies = 'lamp'; }, /dependencies/],
  ['invalid dependency ID', n => { n.dependencies = [null]; }, /expected IDs/],
  ['duplicate dependencies', n => { n.dependencies = ['lamp', 'lamp']; }, /duplicate dependency/],
  ['reversed bounds', n => { n.bounds.min[0] = 2; }, /bounds/],
  ['zero extent', n => { n.bounds.max[1] = 0; }, /bounds/],
  ['nonfinite bounds', n => { n.bounds.max[0] = Infinity; }, /bounds/],
  ['short vector', n => { n.bounds.min.pop(); }, /bounds/],
  ['sparse vector', n => { delete n.bounds.min[0]; }, /bounds/],
  ['non-array attachments', n => { n.attachments = {}; }, /attachments/],
  ['duplicate attachments', n => { n.attachments.push(n.attachments[0]); }, /unique attachment/],
  ['invalid attachment name', n => { n.attachments[0].name = ''; }, /unique attachment/],
  ['outside attachment', n => { n.attachments[0].position[1] = -0.01; }, /within inclusive/],
  ['nonfinite attachment', n => { n.attachments[0].position[0] = NaN; }, /finite xyz position/],
  ['empty LODs', n => { n.lods = []; }, /nonempty array/],
  ['non-array LODs', n => { n.lods = {}; }, /nonempty array/],
  ['duplicate LOD IDs', n => { n.lods[1].id = 'far'; }, /unique LOD/],
  ['invalid LOD ID', n => { n.lods[1].id = 1; }, /unique LOD/],
  ['negative band', n => { n.lods[0].minPixels = -1; }, /bands/],
  ['missing zero band', n => { n.lods[0].minPixels = 1; }, /bands/],
  ['empty band', n => { n.lods[0].maxPixels = 0; }, /bands/],
  ['reversed band', n => { n.lods[1].maxPixels = 15; }, /bands/],
  ['overlapping bands', n => { n.lods[1].minPixels = 15; }, /bands/],
  ['gap between bands', n => { n.lods[1].minPixels = 17; }, /bands/],
  ['unordered bands', n => { n.lods.reverse(); }, /bands/],
  ['nonfinite band', n => { n.lods[1].maxPixels = Infinity; }, /bands/],
  ['missing caps', n => { delete n.lods[0].caps; }, /expected fields/],
];
for (const field of ['triangles', 'drawCalls']) {
  for (const value of [-1, 0.5, Infinity, NaN, '2', Number.MAX_SAFE_INTEGER + 1]) {
    invalidNodes.push([`${field} cap ${value}`, n => { n.lods[0].caps[field] = value; }, /integer caps/]);
  }
}
for (const [description, mutate, expected] of invalidNodes) {
  test(`rejects ${description}`, () => {
    const input = contract();
    mutate(input.nodes[0]);
    assert.throws(() => validateAssetContract(input), expected);
  });
}

test('rejects malformed roots and missing or duplicate graph nodes', () => {
  for (const input of [null, [], {}, { schemaVersion: 2, nodes: [] }, { schemaVersion: 1, nodes: [] }]) {
    assert.throws(() => validateAssetContract(input));
  }
  const input = contract();
  input.nodes.push(node('lamp'));
  assert.throws(() => validateAssetContract(input), /duplicate ID lamp/);
  input.nodes.splice(3);
  assert.throws(() => validateAssetContract(input), /missing ID lamp/);
});

test('rejects self cycles and disconnected cycles', () => {
  const input = contract();
  input.nodes[3].dependencies = ['lamp'];
  assert.throws(() => validateAssetContract(input), /cycle detected/);
  input.nodes[3].dependencies = [];
  input.nodes.push(node('a', 'assembly', ['b']), node('b', 'assembly', ['a']));
  assert.throws(() => validateAssetContract(input), /cycle detected/);
});
