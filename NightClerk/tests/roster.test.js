import test from 'node:test';
import assert from 'node:assert/strict';
import {blankShift,validShift} from '../src/core.js';
import {dailyPosting,identify,sameNight,codeOf} from '../src/roster/identity.js';
test('postings and their legacy identities round trip independently',()=>{
  for(const seed of [0,41207,0xffffffff])for(const edition of ['duty','extended','comparison','relief']){
    const shift=blankShift(seed,edition);
    assert.deepEqual(identify(codeOf(shift)),{seed,edition});
    assert.deepEqual(identify(codeOf(shift).toLowerCase()),{seed,edition}); assert.ok(validShift(shift));
  }
  for(const code of ['C-', 'C-ZZZZZZZ','C--0000001','D-0000001','000VSN',null])assert.equal(identify(code),null);
  assert.ok(sameNight({seed:15},blankShift(15)));
  assert.ok(!sameNight(blankShift(15),blankShift(15,'comparison')));
  assert.ok(!sameNight(blankShift(15,'comparison'),blankShift(15,'relief')));
});
test('the common duty roster changes at UTC midnight',()=>{
  const same=dailyPosting(new Date('2026-12-04T04:00:00Z'));
  assert.deepEqual(same,dailyPosting(new Date('2026-12-04T23:59:59.999Z')));
  assert.notEqual(same.seed,dailyPosting(new Date('2026-12-05T00:00:00Z')).seed);
});
