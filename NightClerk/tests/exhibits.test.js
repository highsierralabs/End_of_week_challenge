import test from 'node:test';
import assert from 'node:assert/strict';
import {makeNight} from '../src/cases.js';
import {ledger} from '../src/library/ledger.js';
import {records} from '../src/exhibits/records.js';
import {getExhibit} from '../src/exhibits/exhibit.js';

const samples = new Map();
for(let seed=0; seed<400; seed++) {
  for(const slip of makeNight(seed)) {
    if(!samples.has(slip.storyKey)) samples.set(slip.storyKey,slip);
  }
  if(samples.size===18) break;
}

test('clock, service and health exhibits cover all authored cases and use existing returns',()=>{
  assert.equal(samples.size,18);
  const keys=Object.values(ledger).flat().map(r=>r.key).sort();
  assert.deepEqual(Object.keys(records).sort(),keys);
  for(const slip of samples.values()) {
    for(const id of ['clock','service','health']) {
      const card=getExhibit(slip,id);
      assert.ok(card);
      assert.ok(card.period.length>0 && card.rows.length>=2);
      for(const row of card.rows) assert.ok(row.every(cell=>typeof cell==='string'&&cell.length>0));
      assert.doesNotMatch(JSON.stringify(card),/\b\d\d:\d\d\b/);
      if(id==='health'){
        assert.equal(card.period,'Follow-up test');
        const reading=slip.checks.find(r=>r.id===id);
        const original=Object.values(ledger).flat().find(r=>r.key===slip.storyKey).checks.find(r=>r.id===id);
        assert.equal(reading.result,original.result+' '+card.handoff);
        const event=Number(slip.id.split('-')[1]);
        assert.ok(card.handoffLabel.includes((event%2?'Drawer A':'Drawer B')));
        assert.ok(card.handoffLabel.endsWith('before event '+String(event).padStart(2,'0')));
        assert.equal(card.handoffScope,null);
        assert.match(card.handoff,/at acceptance/);
        assert.match(card.handoff,/no further readback/);
      }else{
        assert.equal(card.handoff,null);
      }
      const blindSlip={...slip,expected:'',finding:'',decisive:''};
      assert.deepEqual(getExhibit(blindSlip,id),card);
    }
    assert.equal(getExhibit(slip,'outpost'),null);
    assert.equal(getExhibit({...slip,checks:[]},'health'),null);
  }
});

test('different return settings come from the actual clock read, with no invented fallback',()=>{
  const slip=samples.get('delay-line');
  for(const gap of [11,27,102]) {
    const checks=slip.checks.map(r=>r.id==='clock'?{...r,value:gap+' ms return'}:r);
    assert.deepEqual(getExhibit({...slip,checks},'clock').rows[1],['Return setting',gap+' ms']);
  }
  const checks=slip.checks.map(r=>r.id==='clock'?{...r,value:'unknown'}:r);
  assert.equal(getExhibit({...slip,checks},'clock'),null);
});

test('replay, timing gaps, clock resolution and continuing faults retain their evidence limits',()=>{
  assert.equal(getExhibit(samples.get('carbon-copy'),'clock').diagram,'relay');
  assert.match(JSON.stringify(getExhibit(samples.get('unlogged-gap'),'service')),/No movement record/);
  assert.match(JSON.stringify(getExhibit(samples.get('blind-saddle'),'clock')),/Position within minute unknown/);
  assert.match(JSON.stringify(getExhibit(samples.get('stalled-spool'),'health')),/old frame/);
  assert.match(JSON.stringify(getExhibit(samples.get('blind-gaps'),'health')),/Whole groups still missing/);
  assert.match(JSON.stringify(getExhibit(samples.get('live-ground'),'health')),/Noise obscures/);
  assert.match(JSON.stringify(getExhibit(samples.get('offset-pair'),'clock')),/Unresolved/);
});

test('old slips and missing handoff receipts leave the relevant section absent',()=>{
  const slip=samples.get('brass-key');
  assert.equal(getExhibit({...slip,storyKey:undefined},'clock'),null);
  assert.equal(getExhibit({...slip,storyKey:'__proto__'},'clock'),null);
  assert.equal(getExhibit(slip,'constructor'),null);
  const checks=slip.checks.map(r=>r.id==='health'?{...r,result:'Both heads respond.'}:r);
  assert.equal(getExhibit({...slip,checks},'health').handoff,null);
});

test('legacy sign-on and changeover receipts keep their exact text and earlier scope',()=>{
  for(const slip of samples.values()) {
    const original=slip.checks.find(c=>c.id==='health').result.split(/ (?=Before event |Between events )/)[0];
    for(const [drawer,receipt] of [
      ['A','At start of duty, drawer A stored and replayed three fresh test marks.'],
      ['B','Before this slip the standby covered the scheduled changeover. Drawer B took duty with a tested module and replayed three fresh input marks.'],
      ['A','Before this slip the standby covered the scheduled changeover. Drawer A took duty with a tested module and replayed three fresh input marks.']
    ]) {
      const checks=slip.checks.map(c=>c.id==='health'?{...c,result:original+' '+receipt}:c);
      const card=getExhibit({...slip,checks},'health');
      assert.equal(card.handoff,receipt);
      assert.equal(card.handoffLabel,'Earlier drawer '+drawer+' acceptance');
      assert.match(card.handoffScope,/earlier path test/);
      assert.equal(checks.find(c=>c.id==='health').result.slice(0,-card.handoff.length).trimEnd(),original);
    }
  }
});
