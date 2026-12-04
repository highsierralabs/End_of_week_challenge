import assert from 'node:assert/strict';
import test from 'node:test';
import {ORDERS} from '../src/core.js';
import {drawSlips} from '../src/roster/dispatch.js';
import {codeOf} from '../src/roster/identity.js';
import {html} from '../src/desk/format.js';
import {sampleCsv} from '../src/samples/csv.js';
import {worksheetDocument} from '../src/second-reader/worksheet.js';

const publicFields=new Set(['title','time','entry','checks','channels','durationMs','traceNote','storyKey','family']);
const editions=['duty','extended','comparison','relief','changeover'];
test('worksheet serialization reads only issued public fields across the five editions',()=>{
  for(const edition of editions) {
    const night={seed:7021,edition},slips=drawSlips(night);
    const guarded=slips.map(s=>new Proxy(s,{get(target,key){
      assert.ok(publicFields.has(key),'Attempted to use unreleased field '+String(key));
      return target[key];
    }}));
    const file=worksheetDocument(codeOf(night),guarded);
    assert.equal(file,worksheetDocument(codeOf(night),slips.map(s=>({...s,expected:'PRIVATE',
      decisive:'PRIVATE',finding:'PRIVATE',changeLog:'PRIVATE',calls:'PRIVATE',margins:'PRIVATE',opened:'PRIVATE'}))));
    assert.ok(!file.includes('PRIVATE'));
    assert.equal((file.match(/<section class="paper">/g)||[]).length,20);
    for(const slip of slips) {
      assert.ok(file.includes(html(slip.entry)));
      assert.ok(file.includes(html(slip.traceNote)));
      assert.ok(file.includes(sampleCsv(slip).replaceAll('\n','%0A')));
      assert.ok(!file.includes(html(slip.finding)));
      assert.ok(!file.includes(html(slip.decisive)));
    }
    for(const order of ORDERS) assert.ok(file.includes(html(order.rule)));
  }
});

test('a changeover courier book contains exactly the lines already issued at its bell',()=>{
  const night={seed:209,edition:'changeover'},slips=drawSlips(night);
  const file=worksheetDocument(codeOf(night),slips);
  const articles=file.match(/<article\b[\s\S]*?<\/article>/g);
  assert.equal(articles.length,5);
  for(const [i,s] of slips.entries()) {
    const log=s.changeLog.map(x=>[x.time,x.entry]);
    const book=articles[i].match(/<table><caption>Blue courier book<\/caption>[\s\S]*?<\/table>/)[0];
    const rows=[...book.matchAll(/<th scope="row">Log · ([^<]+)<\/th><td>([^<]*)<\/td>/g)].map(m=>m.slice(1));
    assert.deepEqual(rows,log.map(([time,entry])=>[time,html(entry)]));
  }
});

test('public paper text stays inert and malformed identities cannot become file markup',()=>{
  const night={seed:23,edition:'comparison'},slips=drawSlips(night);
  const marker='</script><img src=x onerror=alert(1)>';
  slips[0].title=marker;
  slips[0].checks[0].exhibit.rows[0][0]=marker;
  const file=worksheetDocument(codeOf(night),slips);
  assert.ok(file.includes(html(marker)) && !file.includes(marker));
  assert.equal((file.match(/<script>/g)||[]).length,1);
  assert.throws(()=>worksheetDocument(marker,slips));
  assert.throws(()=>worksheetDocument(codeOf(night),slips.slice(1)));
});
