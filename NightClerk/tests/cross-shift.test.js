import assert from 'node:assert/strict';
import test from 'node:test';
import {blankShift,ORDERS} from '../src/core.js';
import {prepareDebrief} from '../src/filing/debrief.js';
import {codeOf} from '../src/roster/identity.js';
import {drawSlips,replyFor} from '../src/roster/dispatch.js';

const record=(seed,edition,calls,day)=>{
  const shift=blankShift(seed,edition);
  shift.calls=calls;
  return {shift,updated:'2026-12-'+String(day).padStart(2,'0')+'T12:04:00Z'};
};

test('comparison waits for the second complete local night and never reads a partial ruling',()=>{
  const one=record(72,'comparison',Array(5).fill('file'),4);
  const part=record(72,'changeover',Array(4).fill('wake'),5);
  const two=record(72,'relief',Array(5).fill('file'),6);
  let draws=0;
  const draw=shift=>{draws++;assert.notEqual(shift.edition,'changeover');return drawSlips(shift);};
  assert.equal(prepareDebrief([part,one],draw),null);
  assert.equal(prepareDebrief([],draw),null);
  const source=prepareDebrief([two,part,one],draw);
  assert.equal(draws,0);
  assert.equal(source.nightCount,2);
  const cells=source.readCells();
  assert.equal(draws,2);
  assert.equal(cells.file.file.length,2);
  assert.equal(cells.file.watch.length,8);
  assert.equal(cells.file.wake.length,0);
  assert.deepEqual(cells.file.watch.filter(e=>e.title==='The held contact').map(e=>[e.code,e.number,e.updated]),[
    [codeOf(two.shift),3,two.updated],[codeOf(one.shift),3,one.updated]
  ]);
  assert.ok(!JSON.stringify(cells).includes(codeOf(part.shift)));
});

test('every clerk/crew pair points to its own slot, dated shelf record and actual letter',()=>{
  const times={file:0,watch:0,wake:0};
  const records=['duty','extended','changeover','comparison','relief'].flatMap((edition,i)=>[0,1,2].map(seed=>{
    const r=record(seed,edition,[],i+1);
    r.shift.calls=drawSlips(r.shift).map(s=>ORDERS[(times[s.expected]++)%3].id);
    return r;
  }));
  const before=structuredClone(records);
  const cells=prepareDebrief(records,drawSlips).readCells();
  const seen=new Set();
  for(const clerk of ORDERS) for(const crew of ORDERS) {
    const bucket=cells[clerk.id][crew.id];
    assert.ok(bucket.length);
    for(const entry of bucket){
      const {shift,updated}=records.find(r=>codeOf(r.shift)===entry.code);
      const slip=drawSlips(shift)[entry.number-1];
      assert.equal(shift.calls[entry.number-1],clerk.id);assert.equal(slip.expected,crew.id);
      assert.equal(entry.updated,updated);assert.equal(entry.title,slip.title);assert.equal(entry.time,slip.time);
      assert.equal(entry.evidence,slip.decisive);assert.deepEqual(entry.reply,replyFor(slip,clerk.id));
      seen.add(entry.code+'/'+entry.number);
    }
  }
  assert.equal(seen.size,75);
  assert.deepEqual(records,before);
});
