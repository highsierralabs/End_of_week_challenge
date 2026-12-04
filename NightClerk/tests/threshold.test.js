import test from 'node:test';
import assert from 'node:assert/strict';
import {thresholdSpans} from '../src/threshold/spans.js';
import {sampleCsv} from '../src/samples/csv.js';
import {tracePath} from '../src/recorder.js';
import {makeNight} from '../src/cases.js';
import {makeReliefNight} from '../src/relief/relief.js';

const pairs=(samples,ms,level)=>thresholdSpans(samples,ms,level).map(s=>[s.entry,s.exit]);

test('closed excursions include clipped ends, equality plateaus and isolated point contacts',()=>{
  assert.deepEqual(pairs([0,1,0,0,1],40,.5),[[5,15],[35,40]]);
  assert.deepEqual(pairs([.5,.5,0,.5,0,.5,.5],60,.5),[[0,10],[30,30],[50,60]]);
  assert.deepEqual(pairs([1,.5,1],8,.5),[[0,8]]);
  assert.deepEqual(pairs([.5,0,.5],2,.5),[[0,0],[2,2]]);
  assert.deepEqual(pairs([0,.5,1],6,0),[[0,6]]);
  assert.deepEqual(pairs([0,.5,1],6,1),[[6,6]]);
  assert.deepEqual(pairs([1,1,1],6,1),[[0,6]]);
  assert.deepEqual(pairs([.1,.1,.1],5,.5),[]);
  assert.deepEqual(pairs([],5,0),[]);
  assert.deepEqual(pairs([.6],5,.5),[[0,0]]);
  assert.deepEqual(pairs([.3],5,.5),[]);
  assert.deepEqual(pairs([1,0,1],0,1),[[0,0]]);
  assert.deepEqual(pairs([0,.25,1],12,.5),[[8,12]]);
  assert.throws(()=>pairs([NaN],5,0),RangeError);
  assert.throws(()=>pairs([0,1],5,1.01),RangeError);
  assert.throws(()=>pairs([0,1],-1,.5),RangeError);
});

// Independent oracle: clip every adjacent line segment separately, then form
// the union. It reads explicit time-and-height coordinates, including SVG's
// rounded coordinates, instead of using the inspector's implicit index grid.
function clipped(points,level) {
  const spans=[];
  for (let i=1;i<points.length;i++) {
    const [t0,a]=points[i-1], [t1,b]=points[i];
    if (Math.max(a,b)<level) continue;
    const x=a===b?t0:t0+(t1-t0)*(level-a)/(b-a);
    const left=a>=level?t0:x, right=b>=level?t1:x;
    if (spans.length && Math.abs(spans.at(-1)[1]-left)<1e-9) spans.at(-1)[1]=right;
    else spans.push([left,right]);
  }
  return spans;
}
function close(actual,reference,tolerance) {
  assert.equal(actual.length,reference.length);
  for (let i=0;i<actual.length;i++) {
    for (let j=0;j<2;j++) assert.ok(Math.abs(actual[i][j]-reference[i][j])<=tolerance,
      'Edge '+i+'/'+j+' differs: '+actual[i][j]+' vs '+reference[i][j]);
  }
}
function verifySlips(slips) {
  for (const slip of slips) {
    const rows=sampleCsv(slip).trim().split('\n').slice(1).map(line=>line.split(','));
    for (const [lane,channel] of slip.channels.entries()) {
      const csv=rows.filter(r=>r[0]===(lane?'B':'A')).map(r=>[Number(r[4]),Number(r[5])]);
      const path=tracePath(channel.samples,{start:0,end:1});
      const plotted=[...path.matchAll(/[ML]([\d.]+),([\d.]+)/g)].map(m=>
        [Number(m[1])/1000*slip.durationMs,1-Number(m[2])/100]);
      for (const level of [.315678,.578901]) {
        const measured=pairs(channel.samples,slip.durationMs,level);
        close(measured,clipped(csv,level),1e-9);
        // tracePath rounds x and y to three decimal places in its SVG units.
        close(measured,clipped(plotted,level),.015);
      }
    }
  }
}

test('each native time grid agrees with the exported observations and rounded drawing',()=>{
  verifySlips([{durationMs:61,channels:[{samples:[0,.8,.2,1,0]},{samples:[1,.1,0]}]}]);
  for (let seed=0;seed<12;seed++) verifySlips([...makeNight(seed),...makeReliefNight(seed)]);
});

test('reversal mirrors every span, including exact equalities in jagged sample trains',()=>{
  const levels=[0,.5,1];
  for (let code=0;code<3**5;code++) {
    const samples=Array.from({length:5},(_,i)=>levels[Math.floor(code/3**i)%3]);
    for (const level of levels) {
      const measured=pairs(samples,40,level);
      const mirrored=pairs(samples.toReversed(),40,level).reverse().map(([a,b])=>[40-b,40-a]);
      assert.deepEqual(measured,mirrored);
    }
  }
});
