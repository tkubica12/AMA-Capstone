import test from 'node:test';
import assert from 'node:assert/strict';
import { validatePortProfile } from '../src/port-profile-contract.mjs';

function freeze(value) {
  if (value && typeof value === 'object') {
    Object.values(value).forEach(freeze);
    Object.freeze(value);
  }
  return value;
}
const base = kind => ({
  schemaVersion: 1, portId: kind === 'bulk' ? 'port-sines' : 'port-tangier', kind, identity: 'Illustrative test composition',
  palette: { wall: '#b4b4a9', roof: '#536976', metal: '#536b76', accent: '#b18046' },
  ...(kind === 'bulk' ? { bulk: { siloHeights: [.9, 1.1, 1.19, .8], galleryY: 1.87, westOfficeHeight: .4, eastOfficeHeight: .29 } }
    : { container: { siloHeights: [.7, .9, 1.085], stackHeights: [1, 2, 3, 2, 3, 1],
      stackColors: Array(6).fill('#536b76'), buildingId: 'port-tangier' } }),
});
test('valid immutable profiles retain exact data and maximum original dimensions', () => {
  for (const kind of ['bulk', 'container']) {
    const profile = freeze(base(kind)), before = JSON.stringify(profile);
    assert.equal(validatePortProfile(profile), profile);
    assert.equal(JSON.stringify(profile), before);
  }
});
test('unknown identities, mutable data, extra settings and invalid palette fail explicitly', () => {
  assert.throws(() => validatePortProfile(base('bulk')), /immutable/);
  for (const change of [
    p => { p.portId = 'invented'; }, p => { p.kind = 'container'; }, p => { p.schemaVersion = 2; },
    p => { p.extra = true; }, p => { p.palette.wall = 'red'; }, p => { p.identity = ' '; },
  ]) {
    const profile = base('bulk'); change(profile);
    assert.throws(() => validatePortProfile(freeze(profile)));
  }
  const profile = base('bulk'); Object.freeze(profile);
  assert.throws(() => validatePortProfile(profile), /immutable/);
});
test('bulk profile rejects unsupported heights and gallery intersections', () => {
  for (const change of [
    p => { p.bulk.siloHeights[0] = NaN; }, p => { p.bulk.siloHeights[0] = 1.191; },
    p => { p.bulk.galleryY = 1.6; }, p => { p.bulk.westOfficeHeight = .27; },
    p => { p.bulk.eastOfficeHeight = .3; }, p => { delete p.bulk.siloHeights[2]; },
  ]) {
    const profile = base('bulk'); change(profile);
    assert.throws(() => validatePortProfile(freeze(profile)));
  }
});
test('container profile rejects fractional stacks, sparse arrays and borrowed building identity', () => {
  for (const change of [
    p => { p.container.stackHeights[0] = 1.5; }, p => { p.container.stackHeights[0] = 4; },
    p => { delete p.container.stackColors[0]; }, p => { p.container.buildingId = 'port-barcelona'; },
    p => { p.container.siloHeights.pop(); },
  ]) {
    const profile = base('container'); change(profile);
    assert.throws(() => validatePortProfile(freeze(profile)));
  }
});
test('frozen profiles cannot hide executable accessors or extra non-JSON properties', () => {
  let reads = 0;
  for (const change of [
    p => Object.defineProperty(p, 'portId', { enumerable: true, get() { reads++; return 'port-sines'; } }),
    p => Object.defineProperty(p.palette, 'wall', { enumerable: true, get() { reads++; return '#b4b4a9'; } }),
    p => Object.defineProperty(p.bulk.siloHeights, '0', { enumerable: true, get() { reads++; return .9; } }),
    p => Object.defineProperty(p.bulk, 'hidden', { value: true }),
    p => { p[Symbol('hidden')] = true; },
    p => { p.bulk.siloHeights.extra = true; },
  ]) {
    const profile = base('bulk');
    change(profile);
    Object.freeze(profile.bulk.siloHeights); Object.freeze(profile.bulk);
    Object.freeze(profile.palette); Object.freeze(profile);
    assert.throws(() => validatePortProfile(profile));
  }
  assert.equal(reads, 0);
});

function layoutProfile(kind) {
  const profile = base(kind);
  profile.schemaVersion = 2;
  if (kind === 'bulk') profile.bulk.layout = {
    silos: [[-.92, -.65], [-.39, -.65], [-.39, -.12], [-.92, -.12]],
    officeZ: [.46, -.38],
  };
  else profile.container.layout = {
    stacks: [[-1.2, -.30], [-.6, -.30], [0, -.30], [-1.2, .12], [-.6, .12], [0, .12]],
    craneXs: [-1.1, 1.1],
  };
  return profile;
}
test('v2 validates real grouped coordinates while v1 stays explicit and unchanged', () => {
  for (const kind of ['bulk', 'container']) {
    const profile = freeze(layoutProfile(kind)), before = JSON.stringify(profile);
    assert.equal(validatePortProfile(profile), profile);
    assert.equal(JSON.stringify(profile), before);
    const legacy = freeze(base(kind));
    assert.equal(validatePortProfile(legacy), legacy);
  }
  const three = layoutProfile('bulk');
  three.bulk.siloHeights = [.95, 1.05, .85];
  three.bulk.layout.silos = [[-.92, -.5], [-.15, -.5], [.62, -.5]];
  assert.equal(validatePortProfile(freeze(three)), three);
});
test('v2 bulk count, layout boundaries, spacing and office shifts reject explicitly', () => {
  for (const change of [
    p => { delete p.bulk.layout; },
    p => { p.bulk.layout.silos.pop(); },
    p => { p.bulk.siloHeights = [.9, .9]; p.bulk.layout.silos.length = 2; },
    p => { p.bulk.layout.silos[0][0] = -.951; },
    p => { p.bulk.layout.silos[0][1] = -.651; },
    p => { p.bulk.layout.silos[2][1] = -.119; },
    p => { p.bulk.layout.silos[0] = [...p.bulk.layout.silos[1]]; },
    p => { p.bulk.layout.silos[0][0] = -.88; },
    p => { p.bulk.layout.officeZ[0] = .461; },
    p => { p.bulk.layout.officeZ[1] = -.249; },
    p => { p.bulk.layout.officeZ.push(0); },
    p => { p.bulk.layout.silos[0][0] = Infinity; },
  ]) {
    const profile = layoutProfile('bulk'); change(profile);
    assert.throws(() => validatePortProfile(freeze(profile)));
  }
});
test('v2 container rejects overlapping footprints, invalid crane order and limits', () => {
  for (const change of [
    p => { delete p.container.layout; },
    p => { p.container.layout.stacks[3][1] = .119; },
    p => { p.container.layout.stacks[0][0] = -1.301; },
    p => { p.container.layout.stacks[0][1] = -.321; },
    p => { p.container.layout.stacks[5][0] = 1.101; },
    p => { p.container.layout.stacks[5][1] = .161; },
    p => { p.container.layout.craneXs.reverse(); },
    p => { p.container.layout.craneXs = [-.67, .67]; },
    p => { p.container.layout.craneXs[1] = 1.101; },
    p => { p.container.layout.stacks.push([.9, 0]); },
    p => { delete p.container.layout.stacks[1]; },
  ]) {
    const profile = layoutProfile('container'); change(profile);
    assert.throws(() => validatePortProfile(freeze(profile)));
  }
});
test('nested v2 layout data cannot contain accessors, holes or unapproved settings', () => {
  let reads = 0;
  for (const change of [
    p => { p.bulk.layout.extra = 1; },
    p => { p.bulk.layout.silos[0].extra = 1; },
    p => { delete p.bulk.layout.silos[0][0]; },
    p => Object.defineProperty(p.bulk.layout.silos[0], '0', { enumerable: true, get() { reads++; return -.92; } }),
    p => Object.defineProperty(p.bulk.layout, 'officeZ', { enumerable: true, get() { reads++; return [.46, -.38]; } }),
  ]) {
    const profile = layoutProfile('bulk');
    change(profile);
    const freezeDescriptors = value => {
      if (value && typeof value === 'object') {
        for (const descriptor of Object.values(Object.getOwnPropertyDescriptors(value)))
          if (Object.hasOwn(descriptor, 'value')) freezeDescriptors(descriptor.value);
        Object.freeze(value);
      }
    };
    freezeDescriptors(profile);
    assert.throws(() => validatePortProfile(profile));
  }
  assert.equal(reads, 0);
});

function compactProfile() {
  const profile = layoutProfile('container');
  profile.schemaVersion = 3;
  profile.container.siloHeights = [.84, .66];
  profile.container.stackHeights = [2, 3, 2, 3];
  profile.container.stackColors = ['#426f7c', '#b07a49', '#426f7c', '#c3bba4'];
  profile.container.layout = { stacks: [[-1.30, .14], [-.80, .16], [-.35, .14], [.65, .14]], craneXs: [-.80] };
  return profile;
}
test('explicit v3 supports fewer real equipment instances without relaxing footprint/contact ranges', () => {
  const profile = freeze(compactProfile());
  assert.equal(validatePortProfile(profile), profile);
  const full = layoutProfile('container'); full.schemaVersion = 3;
  assert.equal(validatePortProfile(freeze(full)), full);
  for (const change of [
    p => { p.container.siloHeights = []; },
    p => { p.container.siloHeights = [.7, .7, .7, .7]; },
    p => { p.container.stackHeights.pop(); p.container.stackColors.pop(); p.container.layout.stacks.pop(); },
    p => { p.container.stackHeights.push(2); },
    p => { p.container.stackColors.pop(); },
    p => { p.container.layout.craneXs = []; },
    p => { p.container.layout.craneXs = [-1, 0, 1]; },
    p => { p.container.layout.craneXs = [-.80, .40]; },
    p => { p.container.layout.stacks[0][0] = -1.301; },
    p => { p.container.layout.stacks[0][1] = .161; },
    p => { p.container.layout.stacks[0] = [-.79, .16]; },
    p => { p.container.siloHeights[0] = 1.086; },
    p => { p.container.stackHeights[0] = 4; },
    p => { p.container.stackHeights[0] = 2.5; },
    p => { p.container.buildingId = 'port-barcelona'; },
  ]) {
    const invalid = compactProfile(); change(invalid);
    assert.throws(() => validatePortProfile(freeze(invalid)));
  }
  const bulk = layoutProfile('bulk'); bulk.schemaVersion = 3;
  assert.throws(() => validatePortProfile(freeze(bulk)), /version/);
  const old = compactProfile(); old.schemaVersion = 2;
  assert.throws(() => validatePortProfile(freeze(old)), /array/);
});
