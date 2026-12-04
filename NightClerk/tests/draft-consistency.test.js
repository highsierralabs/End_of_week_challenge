import assert from 'node:assert/strict';
import test from 'node:test';
import {blankShift} from '../src/core.js';
import {logbookText,readTransferFile} from '../src/transfer/logbook.js';

function draft(seed,note) {
  const shift=blankShift(seed,'relief');
  shift.margins=shift.opened.map((_,i)=>({note:i?'':note,cited:[]}));
  return shift;
}
test('an unchanged desk exports a sibling’s intentional clearing and refuses independent drafts',()=>{
  const base=draft(41,'Original pencil entry');
  const shared=draft(41,'');
  const records=[{shift:base},{shift:blankShift(41)}];
  const exported=readTransferFile(logbookText(base,records,{base,shared})).shifts;
  assert.deepEqual(exported,[shared,records[1].shift]);
  assert.throws(()=>logbookText(draft(41,'Private'),records,{base,shared}),/different histories/);
});
test('an inactive journal exports its queued signature and leaves both the shelf and journal untouched',()=>{
  const active=blankShift(90);
  const archived=draft(41,'Earlier entry');
  const desired=draft(41,'Later entry');
  const pending={shift:desired,call:'watch',base:JSON.stringify(archived)};
  const records=[{shift:active},{shift:archived}];
  const options={pendingFor:()=>pending};
  const exported=readTransferFile(logbookText(active,records,options)).shifts;
  assert.deepEqual(exported,[active,{...desired,calls:['watch']}]);
  assert.deepEqual(desired.calls,[]);
  assert.equal(archived.margins[0].note,'Earlier entry');
  assert.throws(()=>logbookText(active,[{shift:draft(41,'Other writer')}],options),/Open night.*pending work/);
});
