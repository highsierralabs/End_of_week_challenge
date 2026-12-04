import test from 'node:test';
import assert from 'node:assert/strict';
import {makeNight} from '../src/cases.js';
import {amplitudeAt} from '../src/recorder.js';
import {captureTime, channelWeights, pitches, renderVoices, voiceLevel} from '../src/listen/signal.js';

const strip = (a,b,durationMs=1000) => ({durationMs, channels:[{samples:a},{samples:b}]});

test('channel isolation selects two independent envelopes at their original pitches and duration',()=>{
  const rate=8000, sample=strip([0,.8,0],[.9,.1,.9]);
  const [a,b]=renderVoices(sample,rate);
  assert.equal(a.length,rate);
  assert.equal(b.length,rate);
  for(let i=100;i<rate-100;i+=137) {
    const time=i/rate, fraction=i/(rate-1);
    const targetA=voiceLevel*amplitudeAt(sample.channels[0].samples,fraction)*Math.sin(2*Math.PI*pitches[0]*time);
    const targetB=voiceLevel*amplitudeAt(sample.channels[1].samples,fraction)*Math.sin(2*Math.PI*pitches[1]*time);
    assert.ok(Math.abs(a[i]-targetA)<1e-7 && Math.abs(b[i]-targetB)<1e-7);
  }
  assert.deepEqual(channelWeights('both'),[1,1]);
  assert.deepEqual(channelWeights('a'),[1,0]);
  assert.deepEqual(channelWeights('b'),[0,1]);
  assert.throws(()=>channelWeights('other'),RangeError);
});

test('dips reduce loudness and low nonzero samples remain measurable',()=>{
  const sample=strip([.8,.8,.05,.8,.8],[0,0,0,0,0]);
  const [a,b]=renderVoices(sample,8000);
  const rms=(buffer,at)=>Math.sqrt(buffer.slice(at,at+80).reduce((sum,x)=>sum+x*x,0)/80);
  const high=rms(a,1000), low=rms(a,3970);
  assert.ok(high>low*9 && low>.005);
  assert.ok(b.every(s=>s===0));
  assert.equal(Math.abs(a[0]),0); assert.equal(Math.abs(a.at(-1)),0);
});

test('real strips render deterministically with headroom for both channels',()=>{
  for(const slip of makeNight(41207)) {
    const rate=8000;
    const voices=renderVoices(slip,rate);
    assert.deepEqual(voices,renderVoices(slip,rate));
    assert.equal(voices[0].length,Math.round(slip.durationMs*rate/1000));
    assert.ok(voices[0].every((sample,i)=>Math.abs(sample+voices[1][i])<.401));
  }
});

test('wall and audio clocks advance from the chosen sample at real or quarter speed',()=>{
  assert.equal(captureTime(0,100,100,1,1200),0);
  assert.equal(captureTime(200,1000,1300,1,1200),500);
  assert.equal(captureTime(200,1000,1300,.25,1200),275);
  assert.equal(captureTime(800,1000,900,.25,1200),800);
  assert.equal(captureTime(1150,1000,1300,.25,1200),1200);
});

test('quarter speed keeps tone identity while the actual strip envelopes take four times longer',()=>{
  const slip=makeNight(41207)[0], sampleRate=8000;
  const slow=renderVoices(slip,sampleRate,.25), real=renderVoices(slip,sampleRate,1);
  assert.equal(slow[0].length,real[0].length*4);
  for(const [index,channel] of slip.channels.entries()) {
    for(let i=411;i<slow[index].length-411;i+=1573) {
      const envelope=amplitudeAt(channel.samples,i/(slow[index].length-1));
      const expected=envelope*voiceLevel*Math.sin(2*Math.PI*pitches[index]*i/sampleRate);
      assert.ok(Math.abs(slow[index][i]-expected)<1e-7);
    }
  }
  assert.throws(()=>renderVoices(slip,sampleRate,0),RangeError);
});
