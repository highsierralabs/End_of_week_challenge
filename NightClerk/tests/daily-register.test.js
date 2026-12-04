import test from 'node:test';
import assert from 'node:assert/strict';
import {datedPostings} from '../src/roster/roster.js';
import {codeOf,dailyPosting} from '../src/roster/identity.js';

test('the printed week follows consecutive UTC dates including leap day and year rollover',()=>{
  const cases=[
    ['2024-03-01T00:01:00Z','2024-03-01','2024-02-29','2024-02-24'],
    ['2027-01-01T13:59:00+14:00','2026-12-31','2026-12-30','2026-12-25'],
    ['2026-12-31T15:01:00-09:00','2027-01-01','2026-12-31','2026-12-26']
  ];
  for(const [time,today,yesterday,first] of cases){
    const week=datedPostings(new Date(time));
    assert.deepEqual([week[0].day,week[1].day,week.at(-1).day],[today,yesterday,first]);
    assert.equal(new Set(week.map(codeOf)).size,7);
    for(const posted of week) assert.deepEqual(posted,dailyPosting(new Date(posted.day+'T12:00:00Z')));
  }
});
