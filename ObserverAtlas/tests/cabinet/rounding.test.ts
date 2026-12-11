import test from 'node:test';import assert from 'node:assert/strict';
import {diameterRatio,ratioText} from '../../src/cabinet/geometry.ts';
test('rounded Jupiter diameters remain consistent with the whole-disc count',()=>{
 const ratio=diameterRatio('Jupiter','Earth');assert.equal(Math.floor(ratio),10);assert.equal(ratioText(ratio),'10.97');assert.equal(ratioText(1), '1');assert.equal(ratioText(10.999999),'≈11');
});
