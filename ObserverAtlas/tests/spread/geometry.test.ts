import test from 'node:test'; import assert from 'node:assert/strict';
import { shortestTurn, dialTime, point } from '../../src/spread/geometry.ts';
import {MAX_TIME,MIN_TIME,OPENING_TIME,DAY} from '../../src/contracts.ts';
test('dial unwraps forward and backward at the seam',()=>{assert.equal(shortestTurn(359,1),2);assert.equal(shortestTurn(1,359),-2);assert.equal(shortestTurn(-179,179),-2)});
test('one full turn advances one mean tropical year within bounds',()=>{assert.ok(Math.abs((dialTime(OPENING_TIME,360)-OPENING_TIME)/DAY-365.2422)<1e-8);assert.equal(dialTime(MAX_TIME,1),MAX_TIME);assert.equal(dialTime(MIN_TIME,-1),MIN_TIME)});
test('the face measures longitude anticlockwise from its right edge',()=>{assert.deepEqual(point(100,0),[420,320]);assert.deepEqual(point(100,90),[320,220])});
