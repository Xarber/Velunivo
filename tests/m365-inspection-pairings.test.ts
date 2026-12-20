import assert from 'node:assert/strict';
import test from 'node:test';
import {pairingStorageKey, parseSavedPairings, savedPairingsJSON} from '../scripts/m365-inspection/pairings';

test('pairing storage round-trips valid device tokens without changing them', () => {
  const credentials = new Map([['origin-device-id', {miToken: '0123456789abcdef01234567'}]]);
  assert.equal(pairingStorageKey(), 'velunivo.pro2.local-pairings.v1');
  assert.deepEqual(parseSavedPairings(savedPairingsJSON(credentials)), credentials);
});

test('pairing storage rejects malformed, corrupt and unsupported records', () => {
  assert.equal(parseSavedPairings('{').size, 0);
  assert.equal(parseSavedPairings('[]').size, 0);
  const saved = parseSavedPairings(JSON.stringify({
    valid: {miToken: '0123456789abcdef01234567'},
    invalid: {miToken: 'not-a-token'},
    extra: {miToken: '0123456789abcdef01234567', password: 'discarded'},
  }));
  assert.deepEqual([...saved], [
    ['valid', {miToken: '0123456789abcdef01234567'}],
    ['extra', {miToken: '0123456789abcdef01234567'}],
  ]);
});
