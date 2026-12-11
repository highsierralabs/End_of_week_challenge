import assert from 'node:assert/strict';
import test from 'node:test';
import type {Astronomy,Planet} from '../../src/contracts.ts';
import {MAX_TIME,MIN_TIME,OPENING_TIME} from '../../src/contracts.ts';
import {astro} from '../../src/sky/index.ts';
import {BookError,compare,decode,emptyBook,encode,entry,erase,makeEntry,merge,revise} from '../../src/notebook/model.ts';
import {recordDocument} from '../../src/notebook/plate.ts';

test('A portable book round-trips exact UTC milliseconds, notes and valid endpoint worlds',()=>{
  const m=makeEntry('Earth',MIN_TIME,'Reader','A\nsecond line.'),n=makeEntry('Neptune',MAX_TIME,'','');
  assert.equal(m.utc,'1800-01-01T00:00:00.000Z');assert.equal(n.utc,'2050-12-31T00:00:00.000Z');
  const precise=makeEntry('Mars',OPENING_TIME+12345,'Reader','<b>literal</b>');
  const book=merge(emptyBook(),[m,n,precise]).book;assert.deepEqual(decode(encode(book)),book);assert.equal(precise.utc,'2022-12-08T00:00:12.345Z');
  for(const bad of [{...m,utc:'2022-02-31'},{...m,utc:'1799-12-31T23:59:59.999Z'},{...m,world:'Sun'},{...m,note:null},{...m,note:'x'.repeat(4001)},{...m,id:'bad id'}])assert.throws(()=>entry(bad),BookError);
  assert.throws(()=>decode('{"some":"data"}'),BookError);assert.throws(()=>decode('{} broken'),BookError);
  assert.throws(()=>decode(JSON.stringify({...book,entries:[m,m]})),BookError);
});
test('Repeated imports and same-ID differing writing survive independently, including cross-tab edits and undo',()=>{
  const a=makeEntry('Mars',OPENING_TIME,'Reader','Original'),b={...a,note:'Changed elsewhere'};
  const first=merge(emptyBook(),[a]).book,second=merge(first,[b]);
  assert.equal(second.book.entries.length,2);assert.notEqual(second.ids[0],a.id);
  assert.equal(merge(second.book,[a,b]).inserted,0);
  const deliberate=makeEntry('Mars',OPENING_TIME,'Reader','Original');assert.equal(merge(first,[deliberate]).inserted,1);
  const latest=revise(first,a,'Reader','One tab wrote this').book;
  const conflict=revise(latest,a,'Reader','Second tab wrote this');
  assert.equal(conflict.fork,true);assert.equal(conflict.book.entries.length,2);assert.equal(conflict.book.entries[0].note,'One tab wrote this');
  assert.throws(()=>erase(latest,a),BookError);
  const removed=erase(first,a);assert.deepEqual(merge(removed,[a]).book,first);
  const afterRemoval=revise(removed,a,'Reader','Still on the original date');assert.equal(afterRemoval.book.entries[0].utc,a.utc);
});
test('The two-date measurement sorts dates, wraps signed longitude, and separates sky directions at the poles',()=>{
  const a=makeEntry('Mars',OPENING_TIME,'',''),b=makeEntry('Mars',OPENING_TIME+86400000,'','');
  const custom:Astronomy={...astro,sight(_p:Planet,t:number){const first=t===OPENING_TIME;return {ra:first?359:1,dec:0,lon:first?359:1,lat:0,distance:1,illuminated:1}}};
  const p=compare(custom,b,a)!;assert.equal(p.a.id,a.id);assert.equal(p.days,1);assert.equal(p.longitude,2);assert.ok(Math.abs(p.angle-2)<1e-8);
  const reversed:Astronomy={...custom,sight(p,t){const s=custom.sight(p,t)!;return {...s,dec:89.9,lon:t===OPENING_TIME?1:359}}};
  const polar=compare(reversed,a,b)!;assert.equal(polar.longitude,-2);assert.ok(polar.angle<.01);
  assert.equal(compare(astro,a,{...b,world:'Venus'}),null);assert.equal(compare(astro,a,a),null);
  assert.equal(compare(astro,{...a,world:'Earth'},{...b,world:'Earth'}),null);
});
test('Standalone reading contains calibrated coordinates, inert free text and Earth observer treatment',()=>{
  const a=makeEntry('Mars',OPENING_TIME,'<reader>','Line <b>one</b>\nLine & two'),b=makeEntry('Mars',OPENING_TIME+86400000,'','');
  const html=recordDocument(astro,a,compare(astro,a,b));assert.match(html,/&lt;reader&gt;/);assert.match(html,/&lt;b&gt;one&lt;\/b&gt;/);assert.ok(!html.includes('<b>one</b>'));
  for(const label of ['J2000','Longitude B − A','Sky separation','AU','Earlier','Later','at centre','Content-Security-Policy'])assert.ok(html.includes(label),label);
  const earth=recordDocument(astro,{...a,world:'Earth'},null);assert.ok(earth.includes('Earth is the observing station'));assert.ok(!earth.includes('<dt>Right ascension'));
});
