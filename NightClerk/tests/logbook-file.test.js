import assert from 'node:assert/strict';
import test from 'node:test';
import {blankShift} from '../src/core.js';
import {codeOf} from '../src/roster/identity.js';
import {FILE_LIMIT,parseTransfer,transferText} from '../src/transfer/file.js';
import {LOGBOOK_BYTES,logbookText,readTransferFile} from '../src/transfer/logbook.js';

const editions=['duty','extended','comparison','relief','changeover'];
const ids=['clock','outpost','service','health'];
function fixture(i) {
  const shift=blankShift(i<5?23:23+i,editions[i%5]);
  shift.calls=Array(5).fill(['watch','wake','file'][i%3]);
  shift.opened=Array.from({length:5},()=>[...ids]);
  shift.margins=shift.opened.map((cited,j)=>({note:(j===0?'記':'\u0001').repeat(280),cited:[...cited]}));
  return shift;
}
const records=shifts=>shifts.map(shift=>({shift,updated:'PRIVATE-TIMESTAMP'}));

test('twelve distinct frozen payloads survive independent Unicode/control notes and colliding numeric seeds',()=>{
  const source=Array.from({length:12},(_,i)=>fixture(i));
  source[0].margins[1].note='🌘'.repeat(140);
  const text=logbookText(source[0],records(source));
  assert.ok(Buffer.byteLength(text)>FILE_LIMIT && Buffer.byteLength(text)<=LOGBOOK_BYTES);
  assert.ok(!text.includes('PRIVATE-TIMESTAMP'));
  const {shifts}=readTransferFile(text);
  assert.deepEqual(shifts,source);
  assert.equal(new Set(shifts.map(codeOf)).size,12);
  source[0].margins[0].note='changed after download';
  assert.notEqual(shifts[0].margins[0].note,source[0].margins[0].note);
  assert.deepEqual(readTransferFile(transferText(source[0])),{shift:parseTransfer(transferText(source[0]))});
});

test('save gives the active draft its own place and protects signed branches',()=>{
  const source=Array.from({length:13},(_,i)=>fixture(i));
  const active=blankShift(source[0].seed);
  active.margins=Array.from({length:5},(_,i)=>({note:i?'':'New private draft',cited:[]}));
  const old=structuredClone(active);old.margins[0].note='Earlier';
  assert.deepEqual(readTransferFile(logbookText(active,records([old,source[1]]))).shifts[0],active);
  const crowded=readTransferFile(logbookText(active,records(source.slice(1)))).shifts;
  assert.deepEqual(crowded,[active,...source.slice(1,12)]);
  const extended=structuredClone(active);extended.calls=['watch'];
  assert.deepEqual(readTransferFile(logbookText(active,records([extended,source[1]]))).shifts[0],extended);
  extended.margins[0].note='Different signed note';
  assert.throws(()=>logbookText(active,records([extended,source[1]])),/different histories/);
  assert.throws(()=>logbookText(source[0],records([{...source[0],calls:Array(5).fill('wake')},source[1]])),/different histories/);
  assert.throws(()=>logbookText(active,records([source[1],source[1]])),/duplicate/);
  assert.throws(()=>logbookText(active,records([old])),/two local/);
});

test('a bad member, duplicate night, extra property, count or byte overflow rejects the entire collection',()=>{
  const [a,b]=[fixture(0),fixture(1)].map(s=>JSON.parse(transferText(s)));
  const envelope=shifts=>({format:'night-clerk-logbook-v1',shifts});
  for(const bad of [envelope([]),envelope([a]),envelope([a,{...a,night:a.night.toLowerCase()}]),
    envelope(Array(13).fill(a)),envelope([a,{...b,surprise:'no'}]),envelope([a,{...b,calls:['other']}]),
    envelope([a,{...b,opened:[]}]),{...envelope([a,b]),active:1},envelope([a,null])]) {
    assert.throws(()=>readTransferFile(JSON.stringify(bad)));
  }
  assert.throws(()=>readTransferFile('界'.repeat(Math.ceil(LOGBOOK_BYTES/3)+1)),/128 KiB/);
  assert.throws(()=>readTransferFile(' '.repeat(FILE_LIMIT)+JSON.stringify(a)),/16 KiB/);
});
