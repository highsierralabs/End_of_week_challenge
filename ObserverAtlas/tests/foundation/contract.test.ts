import test from 'node:test';
import assert from 'node:assert/strict';
import {DAY,MAX_TIME,MIN_TIME,OPENING_TIME,PLANETS} from '../../src/contracts.ts';
test('instrument bounds contain the opening plate and all eight worlds',()=>{assert.equal(PLANETS.length,8);assert.ok(MIN_TIME<OPENING_TIME&&OPENING_TIME<MAX_TIME);assert.equal(OPENING_TIME%DAY,0)});
