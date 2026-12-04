import assert from 'node:assert/strict';
import test from 'node:test';
import {apparentRate, highExample, lowExample, maximumInput} from '../src/history/counter.js';

test('the flight correction reproduces both of Ludwig’s approximate examples',()=>{
  for (const rate of [lowExample,highExample]) assert.ok(Math.abs(apparentRate(rate)-1500)<6);
  assert.equal(apparentRate(0),0);
  const peak=1/0.000164;
  assert.ok(apparentRate(peak)>apparentRate(peak-100));
  assert.ok(apparentRate(peak)>apparentRate(peak+100));
  assert.ok(apparentRate(maximumInput)<apparentRate(highExample));
});
