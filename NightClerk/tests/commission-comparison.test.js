import assert from 'node:assert/strict';
import test from 'node:test';
import {measure} from '../src/commission/bench.js';
import {formFor} from '../src/comparison/forms.js';

test('clock correction handles either sign and includes the entire uncertainty interval at both marks',()=>{
  for(const [setting,raw,corrected,error,bounds,reason] of [
    ['nominal',[260,660],[300,700],4,[4,4],'field'],['ahead',[340,740],[300,700],4,[4,4],'field'],
    ['edge',[260,672],[300,712],4,[4,16],'field'],['uncertain',[260,672],[300,712],8,[8,20],'open']
  ]) {
    const result=measure('offset',setting),issued=formFor(result.record,reason);
    assert.deepEqual(result.record.raw,raw);
    assert.deepEqual(issued.checks[1].exhibit.rows.map(r=>r[2]),corrected.map(n=>n+' ms'));
    assert.deepEqual(result.rows.map(r=>r.observed),bounds.map(n=>n+' ms'));
    assert.deepEqual(result.spans.map(s=>[s.delta-s.error,s.delta+s.error]),corrected.map((t,i)=>[t-[300,700][i]-error,t-[300,700][i]+error]));
    assert.deepEqual(result.rows.map(r=>r.match),bounds.map(n=>n<=16));
    assert.equal(result.reason,reason);
  }
});

test('an eligible edge pair needs the right source and both inclusive ends',()=>{
  for(const [setting,deltas,reason] of [
    ['nominal',[0,0,40,40],'bench'],['edge',[8,-8,40,40],'bench'],['isolated',[0,0,40,40],'open'],
    ['field',[8,-24,12,-12],'field'],['short',[8,-24,12,-16],'open']
  ]) {
    const result=measure('gate',setting),issued=formFor(result.record,reason);
    assert.deepEqual(result.spans.map(s=>s.delta),deltas);
    assert.deepEqual(result.rows.map(r=>r.match),deltas.map((d,i)=>Math.abs(d)<=(i<2?8:12)));
    assert.deepEqual(issued.checks[1].exhibit.rows.map(r=>r[3]),deltas.slice(0,2).map(d=>Math.abs(d)+' ms'));
    assert.deepEqual(issued.checks[0].exhibit.rows.map(r=>r[2]),deltas.slice(2).map((d,i)=>[300,740][i]+d+' ms'));
    assert.equal(result.reason,reason);
  }
});

test('matching beat counts alone cannot explain the omissions or locate a fresh loss',()=>{
  for(const [setting,permit,first,second,reason] of [
    ['nominal',[3,6],[8,8,8],[8,8,8],'bench'],['permit',[3,5],[8,8,8],[8,8,8],'open'],
    ['short',[3,6],[8,7,7],[8,8,8],'open'],['one',[3,6],[8,8,7],[8,8,8],'open'],
    ['fault',[3,6],[8,8,7],[8,8,6],'fault']
  ]) {
    const result=measure('counter',setting),issued=formFor(result.record,reason);
    assert.deepEqual(result.record.beats,[140,240,340,440,540,640,740,840]);
    assert.deepEqual(issued.checks[0].exhibit.rows[1],['Archive','1, 2, 4, 5, 7, 8']);
    assert.deepEqual(issued.checks[2].exhibit.rows,[['3, 6',permit.join(', ')]]);
    assert.deepEqual(issued.checks[3].exhibit.rows,[['1',...first],['2',...second]]);
    assert.deepEqual(result.rows.map(r=>r.match),[setting!=='permit',first.every(v=>v===8),second.every(v=>v===8)]);
    assert.equal(result.reason,reason);
  }
});
