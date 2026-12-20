import assert from 'node:assert/strict';
import test from 'node:test';
import {parseRawSHFWBody} from '../scripts/m365-inspection/protocol';

test('raw SHFW read requests retain their byte count and terminator', () => {
  assert.deepEqual([...parseRawSHFWBody('20 31 8c 02 00')], [0x20,0x31,0x8c,2,0]);
});

test('raw SHFW writes put setting bytes immediately after the register', () => {
  assert.deepEqual([...parseRawSHFWBody('20 32 8c e2 00')], [0x20,0x32,0x8c,0xe2,0]);
  assert.throws(() => parseRawSHFWBody('20 32 8c 02'), /5 to 64/);
  assert.throws(() => parseRawSHFWBody('20 32 f4 37 00'), /Hall-effect offsets are blocked/);
  assert.throws(() => parseRawSHFWBody('20 32 f5 37 00'), /Hall-effect offsets are blocked/);
  assert.throws(() => parseRawSHFWBody('20 32 f3 01 00 02 00'), /Hall-effect offsets are blocked/);
});

test('raw SHFW rejects other targets and opcodes', () => {
  assert.throws(() => parseRawSHFWBody('20 33 8c 00 00'), /Only SHFW UART/);
  assert.throws(() => parseRawSHFWBody('21 32 8c e2 00'), /Only SHFW UART/);
});
