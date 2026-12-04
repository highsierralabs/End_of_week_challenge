import assert from 'node:assert/strict';
import test from 'node:test';
import {blankShift,nightCode,validShift} from '../src/core.js';
import {codeOf,identify} from '../src/roster/identity.js';
import {drawSlips,replyFor} from '../src/roster/dispatch.js';
import {parseTransfer,transferText} from '../src/transfer/file.js';
import {compareReceipt,receiptFor} from '../src/second-reader/second-reader.js';
import {routeBook} from '../src/switchboard/book.js';

test('the changeover round trips without colliding with any historic edition',()=>{
  for(const seed of [0,72,0xffffffff]) {
    const oldCodes=new Set(['duty','extended','comparison','relief'].map(edition=>nightCode(seed,edition)));
    const current=blankShift(seed,'changeover'), code=codeOf(current);
    assert.ok(validShift(current));
    assert.ok(!oldCodes.has(code));
    assert.deepEqual(identify(code.toLowerCase()),{seed,edition:'changeover'});
    assert.deepEqual(parseTransfer(transferText(current)),current);
    current.calls.push('file','watch','wake','watch','file');
    assert.equal(compareReceipt(current,receiptFor(current)).agreements,5);
    for(const other of oldCodes) assert.ok(compareReceipt(current,receiptFor(current).replace(code,other)).error);
  }
  assert.equal(identify('J-1ZZZZZZ'),null);
  assert.equal(identify('J2-0000000'),null);
});

test('the dawn log orders each new signed entry once and links to all five actual slips',()=>{
  const shift=blankShift(72,'changeover'),slips=drawSlips(shift);
  const book=routeBook(slips,{portable:true});
  const entries=[...book.matchAll(/<li><time>([^<]+)<\/time>/g)].map(match=>match[1]);
  assert.deepEqual(entries,slips.at(-1).changeLog.map(event=>event.time));
  assert.equal((book.match(/href="#event-0[1-5]"/g)??[]).length,5);
  for(const slip of slips) for(const call of ['file','watch','wake']) {
    const reply=replyFor(slip,call);
    assert.ok(reply.author && reply.note);
  }
  assert.equal(routeBook(drawSlips(blankShift(72))), '');
  assert.equal(routeBook(slips.slice(0,4)), '');
});
