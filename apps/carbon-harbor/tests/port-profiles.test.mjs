import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PORT_PROFILES, portProfile } from '../src/port-profiles.mjs';
import { validatePortProfile } from '../src/port-profile-contract.mjs';

const scene = JSON.parse(await readFile(new URL('../../../.design-workbench/projects/carbon-harbor/scene/scene.json', import.meta.url)));

test('the profile registry covers every canonical port exactly once', () => {
  assert.deepEqual(Object.keys(PORT_PROFILES).sort(), scene.ports.map(port => port.id).sort());
  assert.equal(Object.isFrozen(PORT_PROFILES), true);
  for (const { id } of scene.ports) {
    const profile = portProfile(id);
    assert.equal(profile.portId, id);
    assert.equal(validatePortProfile(profile), profile);
    assert.equal(portProfile(id), profile);
  }
});

test('bulk massing and footprints differentiate dense, stepped and open compositions', () => {
  const sines = portProfile('port-sines'), odesa = portProfile('port-odesa'), sokhna = portProfile('port-ain-sokhna');
  const mean = profile => profile.bulk.siloHeights.reduce((sum, height) => sum + height, 0) / profile.bulk.siloHeights.length;
  assert.ok(mean(odesa) > mean(sines) && mean(odesa) > mean(sokhna));
  assert.ok(odesa.bulk.galleryY > sines.bulk.galleryY && odesa.bulk.galleryY > sokhna.bulk.galleryY);
  assert.equal(sokhna.bulk.siloHeights.length, 3);
  assert.equal(new Set([sines, odesa, sokhna].map(profile => JSON.stringify(profile.bulk.layout.silos))).size, 3);
  assert.equal(new Set([sines, odesa, sokhna].map(profile => JSON.stringify(profile.bulk))).size, 3);
  assert.equal(new Set([sines, odesa, sokhna].map(profile => JSON.stringify(profile.palette))).size, 3);
});

test('container sites have distinct real stacking rhythms and retain their own architectural family', () => {
  const barcelona = portProfile('port-barcelona'), tangier = portProfile('port-tangier');
  assert.notDeepEqual(barcelona.container.stackHeights, tangier.container.stackHeights);
  assert.notDeepEqual(barcelona.container.siloHeights, tangier.container.siloHeights);
  assert.notDeepEqual(barcelona.container.layout.stacks, tangier.container.layout.stacks);
  assert.notDeepEqual(barcelona.container.layout.craneXs, tangier.container.layout.craneXs);
  for (const profile of [barcelona, tangier]) {
    assert.equal(profile.container.buildingId, profile.portId);
    const containers = profile.container.stackHeights.reduce((sum, count) => sum + count, 0);
    assert.equal(containers, profile.portId === 'port-tangier' ? 10 : 15);
  }
  assert.equal(tangier.container.layout.craneXs.length, 1);
  assert.equal(barcelona.container.layout.craneXs.length, 2);
  assert.equal(tangier.container.siloHeights.length, 2);
  assert.equal(barcelona.container.siloHeights.length, 3);
});

test('unknown identities and prototype properties never borrow another port', () => {
  for (const id of ['port-unknown', '__proto__', 'constructor', null, undefined, 0])
    assert.throws(() => portProfile(id), /Unknown port profile/);
});
