import test from 'node:test';
import assert from 'node:assert/strict';
import { sha256, randomToken, safeEqual, signState } from '../security.js';

test('sha256 returns a stable 64-character hex digest', () => {
  assert.equal(sha256('ddzppk'), sha256('ddzppk'));
  assert.match(sha256('ddzppk'), /^[a-f0-9]{64}$/);
});

test('randomToken creates distinct URL-safe tokens', () => {
  const a = randomToken();
  const b = randomToken();
  assert.notEqual(a, b);
  assert.match(a, /^[A-Za-z0-9_-]+$/);
});

test('safeEqual checks equal and unequal values safely', () => {
  assert.equal(safeEqual('same', 'same'), true);
  assert.equal(safeEqual('same', 'different'), false);
  assert.equal(safeEqual('short', 'longer'), false);
});

test('signState is stable for the same state and secret', () => {
  process.env.SESSION_SECRET = 'test-secret-with-more-than-32-characters';
  assert.equal(signState('state-value'), signState('state-value'));
  assert.notEqual(signState('state-value'), signState('other-state'));
});
