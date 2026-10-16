import test from 'node:test';
import assert from 'node:assert/strict';
import { sqlIdentitySid } from '../src/store.mjs';

test('Managed identity client ID maps to the SQL uniqueidentifier byte order', () => {
  assert.equal(sqlIdentitySid('8840e121-5f11-4e3b-acac-f45e0ee67c11'), '21e14088115f3b4eacacf45e0ee67c11');
  assert.equal(sqlIdentitySid('00112233-4455-6677-8899-AABBCCDDEEFF'), '33221100554477668899aabbccddeeff');
  assert.throws(() => sqlIdentitySid('invalid'), { code: 'DB_PRINCIPAL' });
});
