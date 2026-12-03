import assert from 'node:assert/strict';
import test from 'node:test';
import { registration } from '../src/overlay.js';
test('the tracing is exactly registered by either endpoint action',()=>{
  const end=registration(1);
  for(const value of Object.values(end)) assert.equal(Math.abs(value),0);
  assert.deepEqual(registration(5), end);
  assert.deepEqual(registration(-1),registration(0));
  assert.ok(registration(.5).x > registration(0).x);
  assert.ok(registration(.5).x < 0);
});
