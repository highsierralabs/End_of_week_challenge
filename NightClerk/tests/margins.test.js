import test from 'node:test';
import assert from 'node:assert/strict';
import {appendProbe, boundedNote, isValidMargins, marginSummary, NOTE_LIMIT} from '../src/margins/margin.js';
import {blankShift, readShift, writeShift} from '../src/core.js';
import {makeNight} from '../src/cases.js';
import {linkForNight, openShelf} from '../src/logbook/shelf.js';

const empty=()=>Array.from({length:5},()=>({note:'',cited:[]}));

test('older saves work; validation limits draft lengths, count and citations',()=>{
  const opened=[['health'],[],[],[],[]];
  assert.ok(isValidMargins(undefined,opened));
  assert.ok(isValidMargins(empty(),opened));
  for(const malformed of [null,[],Array(5),...[
    {note:'a'.repeat(NOTE_LIMIT+1),cited:[]},
    {note:'',cited:['clock']}, {note:'',cited:['health','health']},
    {note:'',cited:['constructor']}, {note:'',cited:[,]}, {note:9,cited:[]}
  ].map(row=>[row,...empty().slice(1)])]) assert.equal(isValidMargins(malformed,opened),false);
  const ok=empty();
  ok[0]={note:'x'.repeat(NOTE_LIMIT),cited:['health']};
  assert.ok(isValidMargins(ok,opened));
});

test('UTF-16 bound preserves whole supplementary characters at the boundary',()=>{
  assert.equal(boundedNote('a'.repeat(279)+'🖋'),'a'.repeat(279));
  assert.equal(boundedNote('a'.repeat(278)+'🖋x'),'a'.repeat(278)+'🖋');
  assert.equal(boundedNote('x'.repeat(300)).length,280);
});

test('a complete recorder transcription appends within the margin limit and preserves existing text',()=>{
  const reading='Probe 0 ms · A 0.850 · B 0.211 · Pin 1200 ms · after window · Interval −1200 ms';
  assert.equal(appendProbe('',reading),reading);
  const existing='  Clerk’s observation 🖋  ';
  assert.equal(appendProbe(existing,reading),existing+'\n'+reading);
  assert.equal(appendProbe(existing+'\n',reading),existing+'\n'+reading);
  const exact='x'.repeat(NOTE_LIMIT-reading.length-1);
  assert.equal(appendProbe(exact,reading),exact+'\n'+reading);
  assert.equal(appendProbe(exact+'x',reading),null);
  assert.equal(appendProbe('x'.repeat(NOTE_LIMIT),reading),null);
});

test('signed notes escape user text and reading metadata, and leave drafts out',()=>{
  const shift=blankShift(15);
  shift.margins=empty();
  shift.opened[0].push('clock');
  shift.margins[0]={note:'<img src=x onerror=alert(1)>\n"Recorder" & reel',cited:['clock']};
  const slip=makeNight(15)[0];
  slip.checks.find(r=>r.id==='clock').value='<bad />';
  assert.equal(marginSummary(shift,0,slip),'');
  shift.calls.push('watch');
  const signed=marginSummary(shift,0,slip);
  assert.match(signed,/&lt;img src=x/);
  assert.match(signed,/&quot;Recorder&quot; &amp; reel/);
  assert.match(signed,/Clock ledger/);
  assert.match(signed,/&lt;bad \/&gt;/);
  assert.doesNotMatch(signed,/<img|<bad|Outpost strip/);
  assert.equal(marginSummary({...shift,margins:undefined},0,slip),'');
  assert.equal(marginSummary({...shift,opened:empty().map(()=>[])},0,slip),'');
  const share=linkForNight('https://example.org/game/?note=private#fragment',shift.seed);
  assert.deepEqual([...new URL(share).searchParams.keys()],['night']);
  assert.equal(new URL(share).hash,'');
});

test('signed margin survives durable reload and a shelf switch as a separate copy',()=>{
  const backing=new Map();
  const storage={
    get length(){ return backing.size; },
    key(index){ return [...backing.keys()][index] ?? null; },
    getItem(key){ return backing.get(key) ?? null; },
    setItem(key,value){ backing.set(key,value); },
    removeItem(key){ backing.delete(key); }
  };
  const shift=blankShift(77);
  shift.calls.push('watch');
  shift.opened[0]=['service'];
  shift.margins=empty();
  shift.margins[0]={note:'Stamped before the run',cited:['service']};
  assert.ok(writeShift(storage,shift));
  const shelf=openShelf(storage);
  assert.ok(shelf.keep(readShift(storage)));
  writeShift(storage,blankShift(78));
  const restored=openShelf(storage).find(77);
  assert.equal(readShift(storage).seed,78);
  assert.deepEqual(restored.margins[0],shift.margins[0]);
  const summary=marginSummary(restored,0,makeNight(77)[0]);
  assert.match(summary,/Stamped before the run/);
  assert.match(summary,/Service log/);
});
