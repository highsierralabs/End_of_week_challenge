import assert from 'node:assert/strict';
import test from 'node:test';
import {blankShift} from '../src/core.js';
import {receiptFor,compareReceipt} from '../src/second-reader/second-reader.js';

function sealed(seed=0,edition='duty') {
  const shift=blankShift(seed,edition);
  shift.calls=['file','watch','wake','file','watch'];
  return shift;
}

test('receipts contain just the edition-aware identity and the five signed decisions',()=>{
  const shift=sealed(parseInt('00SABLE',36),'comparison');
  shift.opened[1]=['service'];
  shift.margins=Array.from({length:5},()=>({note:'Private wording',cited:[]}));
  shift.margins[1].cited=['service'];
  const snapshot=structuredClone(shift);
  const value=receiptFor(shift);
  assert.equal(value,'C-00SABLE / FILE WATCH WAKE FILE WATCH');
  assert.equal(compareReceipt(shift,value).agreements,5);
  assert.deepEqual(shift,snapshot);
  assert.equal(receiptFor(sealed()),'0000000 / FILE WATCH WAKE FILE WATCH');
  assert.equal(receiptFor(sealed(0xffffffff)).split(' / ')[0],(0xffffffff).toString(36).toUpperCase());
});

test('only complete validated shifts issue or compare a receipt',()=>{
  for(const invalid of [null,{},blankShift(12),{...sealed(),calls:['file']},{...sealed(),edition:'unknown'},
    {...sealed(),calls:['file','wake','watch','file','nope']},{...sealed(),calls:Array(5)}]) {
    assert.equal(receiptFor(invalid),null);
    assert.match(compareReceipt(invalid,receiptFor(sealed())).error,/Finish all five/);
  }
});

test('compares exactly five calls in order; case and pasted line breaks are harmless',()=>{
  const shift=sealed(17);
  const result=compareReceipt(shift,' 000000H / file WATCH\nWake wake watch ');
  assert.equal(result.agreements,4);
  assert.equal(result.rows.length,5);
  assert.deepEqual(result.rows[3],{yours:'File event',theirs:'Wake scientist',agree:false});
  assert.deepEqual(result.rows.filter(row=>row.agree).map(row=>row.yours),['File event','Dawn watchlist','Wake scientist','Dawn watchlist']);
});

test('a different seed or edition cannot compare; malformed input never yields partial rows',()=>{
  const shift=sealed(17);
  for(const other of [sealed(18),sealed(17,'comparison')]) {
    const result=compareReceipt(shift,receiptFor(other));
    assert.match(result.error,/Your desk worked 000000H/);
    assert.equal(result.rows,undefined);
  }
  for(const bad of [null,'','000000H', '000000H / file watch wake file',
    '000000H / file watch wake file watch watch','000000H / file watch wake file watch / private',
    '000000H / file watch wake file <script>', '000000H / file watch wake file constructor',
    'ZZZZZZZ / file watch wake file watch','C-00000H / file watch wake file watch',
    'x'.repeat(200),'https://example.com/?night=000000H']) {
    const result=compareReceipt(shift,bad);
    assert.match(result.error,/Enter the night code/);
    assert.equal(result.rows,undefined);
  }
});
