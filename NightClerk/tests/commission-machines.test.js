import test from 'node:test';
import assert from 'node:assert/strict';
import {measure} from '../src/commission/bench.js';
import {issuePaper} from '../src/relief/paper.js';
import {issueRing} from '../src/relief/ring.js';

test('two half-second advances add to 30 mm even when each recorded span falls outside tolerance',()=>{
  for(const [key,change,first,second,ruling] of [
    ['nominal',22,10,20,'file'],['edge',23,11,19,'file'],['slip',24,12,18,'watch'],['drift',22,10,20,'wake']
  ]) {
    const bench=measure('paper',key),issued=issuePaper(bench.record);
    assert.deepEqual(bench.card,[12,22,42]);
    assert.deepEqual(bench.record.positions,[12,change,42]);
    assert.deepEqual(bench.rows.map(r=>r.observed),[first,second,...(key==='drift'?[8,14]:[10,16])].map(mm=>mm+' mm'));
    assert.deepEqual(bench.rows.map(r=>r.match),[key!=='slip',key!=='slip',key!=='drift',key!=='drift']);
    assert.equal(bench.decision,ruling);
    assert.equal(issued.expected,ruling);
    assert.deepEqual(issued.checks[0].exhibit.rows.map(row=>row[1]),bench.record.positions);
    assert.deepEqual(issued.checks[1].exhibit.rows.map(row=>row.slice(1)),[[100,600],[600,1100]]);
    // The relief wheel is normalized to 64 mm. At the exact ruler punches its
    // within-span oscillation vanishes, giving the same physical distances.
    for(const [i,mark] of bench.record.times.entries()) {
      const travel=issued.channels[1].samples[mark/4]*64;
      assert.equal(travel,bench.record.positions[i]-12);
    }
  }
});

test('four-slot simulation separates overwrite, oldest retained frame and two subsequent writes',()=>{
  for(const [key,returned,fresh,ruling] of [
    ['nominal',[110,107,108],[111,112],'file'],['wrong',[109,107,108],[111,112],'watch'],
    ['mixed',[110,107,108],[111,108],'watch'],['stale',[110,107,108],[107,108],'wake']
  ]) {
    const bench=measure('ring',key),issued=issueRing(bench.record);
    assert.deepEqual(bench.slots,[108,109,110,107]);
    assert.deepEqual(bench.rows.map(r=>r.target),[110,107,108,111,112].map(f=>'Frame '+f));
    assert.deepEqual(bench.rows.map(r=>r.observed),[...returned,...fresh].map(f=>'Frame '+f));
    assert.deepEqual(issued.checks[2].exhibit.rows,returned.map((f,i)=>[i+1,[2,3,0][i],f]));
    assert.deepEqual(issued.checks[3].exhibit.rows,[[1,111,3,fresh[0]],[2,112,0,fresh[1]]]);
    assert.equal(bench.decision,ruling);
    assert.equal(issued.expected,ruling);
    assert.deepEqual(bench.rows.map(r=>r.match),[key!=='wrong',true,true,key!=='stale',key==='nominal'||key==='wrong']);
  }
});
