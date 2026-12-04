import test from 'node:test';
import assert from 'node:assert/strict';
import {amplitudeAt, peakOf, referenceInterval, timeWindow, tracePath} from '../src/recorder.js';
import {makeNight} from '../src/cases.js';

test('a shared recording time maps to the original samples and the segments between them',()=>{
  const samples = [0,.8,.2,1,0];
  samples.forEach((value,i)=>assert.equal(amplitudeAt(samples,i / 4),value));
  assert.equal(amplitudeAt(samples,.125),.4);
  assert.equal(amplitudeAt([.3],.6),.3);
  assert.equal(amplitudeAt(samples,-1),0);
  assert.equal(amplitudeAt(samples,2),0);
});

test('fixed magnification stays within the capture at the first and last sample',()=>{
  assert.deepEqual(timeWindow(1,.28),{start:0,end:1});
  assert.deepEqual(timeWindow(4,0),{start:0,end:.25});
  assert.deepEqual(timeWindow(4,1),{start:.75,end:1});
  assert.deepEqual(timeWindow(2,.5),{start:.25,end:.75});
});

test('the strip retains exact recorded extrema, edge intersections and single-sample captures',()=>{
  const samples = [0,1,.25];
  assert.equal(tracePath(samples,timeWindow(1,0)),
    'M0.000,100.000 L500.000,0.000 L1000.000,75.000');
  assert.equal(tracePath(samples,{start:.25,end:.75}),
    'M0.000,50.000 L500.000,0.000 L1000.000,37.500');
  assert.equal(tracePath([.4],timeWindow(1,.3)),'M0.000,60.000 L1000.000,60.000');
  assert.equal(tracePath([],timeWindow(1,0)),'');
  assert.deepEqual(peakOf([.1,.9,.3,.9]),{value:.9,fraction:1/3});
});

test('every sample remains addressable in large and unequal channels',()=>{
  const a = Array.from({length:384},(_,i)=>(i%37)/37);
  const b = Array.from({length:192},(_,i)=>(i%21)/21);
  for(const samples of [a,b]) {
    samples.forEach((value,i)=>assert.ok(Math.abs(amplitudeAt(samples,i/(samples.length-1))-value)<1e-12));
    assert.equal(tracePath(samples,{start:0,end:1}).split(' ').length,samples.length);
  }
  assert.ok(Math.abs(amplitudeAt(b,1/383) - b[1]*191/383)<1e-12);
});

test('a reference interval uses signed raw sample distance on the actual strip clock',()=>{
  for (const slip of makeNight(41207)) {
    const last = slip.channels[0].samples.length - 1;
    const count = 32, step = slip.durationMs / last;
    const forward = referenceInterval(31,31+count,last,slip.durationMs,timeWindow(1,0));
    const reverse = referenceInterval(31+count,31,last,slip.durationMs,timeWindow(1,0));
    assert.ok(Math.abs(forward.timeMs - 31*step) < 1e-12);
    assert.ok(Math.abs(forward.deltaMs - count*step) < 1e-12);
    assert.equal(forward.deltaMs,-reverse.deltaMs);
    assert.equal(forward.location,'in window');
    assert.equal(referenceInterval(last,0,last,slip.durationMs,timeWindow(1,0)).deltaMs,-slip.durationMs);
    assert.equal(referenceInterval(0,0,last,slip.durationMs,timeWindow(4,0)).deltaMs,0);
  }
});

test('magnification clips only the pin marker; the original measure survives offscreen',()=>{
  const slip=makeNight(41207)[0], last=slip.channels[0].samples.length-1;
  const atStart=referenceInterval(0,last,last,slip.durationMs,timeWindow(4,1));
  assert.equal(atStart.location,'before window');
  assert.ok(atStart.across<0);
  assert.equal(atStart.deltaMs,slip.durationMs);
  const atEnd=referenceInterval(last,0,last,slip.durationMs,timeWindow(4,0));
  assert.equal(atEnd.location,'after window');
  assert.ok(atEnd.across>1);
  assert.equal(atEnd.deltaMs,-slip.durationMs);
  assert.equal(referenceInterval(last,last,last,slip.durationMs,timeWindow(4,1)).across,1);
  assert.equal(referenceInterval(0,0,last,slip.durationMs,timeWindow(4,0)).across,0);
});
