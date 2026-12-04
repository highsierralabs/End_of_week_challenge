import test from 'node:test';
import assert from 'node:assert/strict';
import {practiceFor,practiceFragment,readPractice,signedPracticeIndex} from '../src/desk/practice.js';
import {drawSlips} from '../src/roster/dispatch.js';
import {blankShift,nightCode} from '../src/core.js';
import {instruments} from '../src/commission/bench.js';

test('only directly matched issued papers link to existing known-input fixtures',()=>{
  const found=new Map();
  for(const edition of ['duty','extended','comparison','relief','changeover']) {
    for(let seed=0;seed<12;seed++) for(const slip of drawSlips({seed,edition})) {
      const match=practiceFor(slip);
      if(match) {
        assert.ok(slip.checks.some(c=>c.exhibit?.title===match.paper));
        assert.equal(instruments.find(i=>i.id===match.id)?.name,match.title);
        found.set(slip.family,match.id);
        assert.equal(practiceFor({...slip,checks:[]}),null);
      } else assert.ok(!['clock','gate','counter','coverage','gain','paper','ring'].includes(slip.family) || !slip.comparison && !slip.relief);
    }
  }
  assert.deepEqual(Object.fromEntries(found),{clock:'offset',gate:'gate',counter:'counter',gain:'gain',coverage:'source',paper:'paper',ring:'ring'});
});

test('practice fragment admits one recognized identity, fixture and one-based slot',()=>{
  for(const edition of ['duty','extended','comparison','relief','changeover']) {
    const code=nightCode(0xffffffff,edition);
    for(let index=0;index<5;index++)
      assert.deepEqual(readPractice(practiceFragment(code,index,'paper')),{code,index,fixture:'paper'});
  }
  const valid='#night=C2-0000000&slip=1&fixture=ring';
  for(const s of ['','#work',valid+'&slip=4',valid+'&note=secret',valid.replace('slip=1','slot=1'),
    valid.replace('slip=1','slip=0'),valid.replace('slip=1','slip=01'),valid.replace('slip=1','slip=6'),
    valid.replace('slip=1','slip=-1'),valid.replace('C2-','Q-'),valid.replace('0000000','ZZZZZZZ'),
    valid.replace('ring','https://example.invalid'),valid.replace('ring','constructor')]) assert.equal(readPractice(s),null,s);
});

test('a return requires the same completed local night and the fixture issued for that slip',()=>{
  const shift=blankShift(0,'relief'),slips=drawSlips(shift);
  const index=slips.findIndex(s=>s.family==='ring');
  const context=readPractice(practiceFragment(nightCode(0,'relief'),index,'ring'));
  for(let i=0;i<5;i++) {
    assert.equal(signedPracticeIndex(context,shift,slips),null);
    shift.calls.push('file');
  }
  assert.equal(signedPracticeIndex(context,shift,slips),index);
  assert.equal(signedPracticeIndex({...context,fixture:'paper'},shift,slips),null);
  assert.equal(signedPracticeIndex(context,{...shift,edition:'comparison'},slips),null);
  assert.equal(signedPracticeIndex(context,{...shift,seed:1},slips),null);
  assert.equal(signedPracticeIndex({...context,index:99},shift,slips),null);
});
