import test from 'node:test';
import assert from 'node:assert/strict';
import {makeNight} from '../src/cases.js';
import {ORDERS} from '../src/core.js';
import {crewReply} from '../src/day-crew/reply.js';
import {ledger} from '../src/library/ledger.js';

test('every generated story has a distinct human reply for each signed call',()=>{
  const calls=ORDERS.map(order=>order.id);
  const stories=new Map();
  for(const seed of [41207,0xffffffff,...Array.from({length:64},(_,i)=>i)]) {
    for(const slip of makeNight(seed)) stories.set(slip.storyKey,slip);
  }
  const authored=Object.values(ledger).flat().map(record=>record.key);
  assert.deepEqual(new Set(stories.keys()),new Set(authored));
  const notes=new Set();
  for(const [key,slip] of stories) {
    for(const call of calls) {
      const reply=crewReply(slip,call);
      assert.ok(reply.author.includes(' · '),key);
      assert.ok(reply.note.length>65 && reply.note.length<=240,key+' '+call+' readable note');
      assert.notEqual(reply.note,crewReply({...slip,storyKey:undefined},call).note,key+' has authored copy');
      assert.ok(!notes.has(reply.note),'unique response to '+key+' '+call);
      notes.add(reply.note);
      assert.deepEqual(crewReply({...slip},call),reply);
    }
  }
  assert.equal(notes.size,authored.length*calls.length);
});

test('the on-call scientist writes back to a page and the day crew handles both queues',()=>{
  for(const slip of makeNight(41207)) {
    assert.match(crewReply(slip,'wake').author,/Duty scientist/);
    for(const call of ['watch','file']) assert.doesNotMatch(crewReply(slip,call).author,/Duty scientist/);
  }
});

test('unsupported or older incident keys retain a bounded reply about the actual signed call',()=>{
  const slip=makeNight(41207)[0];
  for(const call of ['watch','file','wake']) {
    const unknown=crewReply({...slip,storyKey:'future-work-order'},call);
    assert.deepEqual(crewReply({...slip,storyKey:'constructor'},call),unknown);
    assert.deepEqual(crewReply({...slip,storyKey:undefined},call),unknown);
  }
  assert.throws(()=>crewReply(slip,'lost'),RangeError);
});
