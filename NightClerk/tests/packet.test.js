import test from 'node:test';
import assert from 'node:assert/strict';
import {makeNight} from '../src/cases.js';
import {makeComparisonNight} from '../src/comparison/comparison.js';
import {blankShift} from '../src/core.js';
import {html} from '../src/desk/format.js';
import {handoverDocument} from '../src/logbook/report.js';

test('portable comparison receipts carry every source cell, signature and citation',()=>{
  const shift=blankShift(41207,'comparison');
  const slips=makeComparisonNight(shift.seed);
  shift.calls=slips.map(s=>s.expected);
  shift.opened[0].push('clock');
  shift.margins=slips.map((_,i)=>({note:i?'':'<desk> & paper',cited:i?[]:['clock']}));
  const report=handoverDocument(shift,slips);
  for(const s of slips) for(const reading of s.checks) {
    assert.ok(report.includes(html(reading.exhibit.title)));
    for(const row of reading.exhibit.rows) for(const cell of row) assert.ok(report.includes('>'+html(cell)+'<'));
  }
  assert.match(report,/&lt;desk&gt; &amp; paper/);
  assert.equal(report.match(/ · Read before signing/g).length,1);
  assert.equal(report.match(/ · Unread at signing/g).length,19);
});

test('ordinary packet preserves the difference between Juniper’s relay and an original reel',()=>{
  const slips=makeNight(41207);
  const shift=blankShift(41207);
  shift.calls=slips.map(s=>s.expected);
  const report=handoverDocument(shift,slips);
  assert.match(report,/Display inherits the hut clock/);
  assert.match(report,/Hut and replay positions rounded to 1 ms/);
  assert.equal(report.match(/<th scope="col">Carrier<\/th>/g)?.length??0,0);
  assert.equal(report.match(/<th scope="row">Carrier<\/th>/g).length,5);
  assert.match(report,/Drawer A sign-on/);
});
