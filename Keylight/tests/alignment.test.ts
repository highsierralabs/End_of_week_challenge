import test from 'node:test'
import assert from 'node:assert/strict'
import {createWaveform,nearbyHit,clampStart,lastStart,detailWindow} from '../src/audio/waveform.ts'
import {createTapTempo} from '../src/audio/tap.ts'

function buffer(channels:Float32Array[],rate:number){
  return {
    length:channels[0].length,
    duration:channels[0].length/rate,
    numberOfChannels:channels.length,
    getChannelData:(ch:number)=>channels[ch]
  } as AudioBuffer
}

test('overview captures isolated transients on either channel without retaining samples',()=>{
  const left=new Float32Array(44101),right=new Float32Array(44101)
  left[0]=-1;right[22050]=1;left[44100]=1
  const wave=createWaveform(buffer([left,right],44100))
  left.fill(0);right.fill(0)
  assert.equal(wave.peaks[0],255)
  assert.equal(wave.peaks[Math.floor(wave.peaks.length/2)],255)
  assert.equal(wave.peaks.at(-1),255)
  assert.equal(wave.peaks.filter(x=>x!==0).length,3)
  assert.deepEqual(Object.keys(wave).sort(),['body','duration','peaks'])
})

test('storage bounded and silence never snaps',()=>{
  const wave=createWaveform(buffer([new Float32Array(8000*601)],8000))
  assert.equal(wave.peaks.byteLength+wave.body.byteLength,300000)
  assert.equal(nearbyHit(wave,0.2),null)
})

test('a quarter-second file and a loud anti-phase attack stay visible',()=>{
  const left=new Float32Array(2000)
  left.fill(1,900,1130)
  const wave=createWaveform(buffer([left,left.map(x=>-x)],8000))
  assert.equal(wave.duration,0.25)
  assert.equal(Math.max(...wave.body),255)
  assert.ok(Math.abs(nearbyHit(wave,0.15)!-0.1125)<0.004)
  assert.equal(nearbyHit(wave,0.3),null)
})

test('nearby strong transients snap locally and favor the closest attack',()=>{
  const pcm=new Float32Array(44100)
  pcm.fill(-0.8,4410,5350)
  pcm.fill(0.8,13230,14100)
  const wave=createWaveform(buffer([pcm],44100))
  assert.equal(nearbyHit(wave,0.18),0.1)
  assert.equal(nearbyHit(wave,0.22),0.3)
  assert.equal(nearbyHit(wave,0.56),null)
})

test('time controls preserve millisecond precision and avoid the file seam',()=>{
  assert.equal(lastStart(1.23456),1.233)
  assert.equal(lastStart(0.25),0.249)
  assert.equal(clampStart(1.0056,10),1.006)
  assert.equal(clampStart(-0.55,1),0)
  assert.equal(clampStart(Infinity,1),0)
  assert.equal(clampStart(10,10),9.999)
  for(const duration of [0.25,0.33,1,7.564,600]){
    for(const span of [0.125,0.25,1,4,16]){
      for(const t of [0,duration/2,duration-0.001]){
        const {left,width}=detailWindow(duration,t,span)
        assert.ok(left>=0 && left<=t)
        assert.ok(left+width>=t && left+width<=duration+1e-7)
      }
    }
  }
})

test('tap tempo handles a late beat, a double trigger, a pause and a reset',()=>{
  const clock=createTapTempo()
  assert.equal(clock.tap(0).count,1)
  assert.equal(clock.tap(500).bpm,null)
  assert.equal(clock.tap(1000).bpm,120)
  assert.equal(clock.tap(1020).ignored,true)
  assert.equal(clock.tap(1510).bpm,120)
  assert.equal(clock.tap(2510).bpm,119)
  assert.equal(clock.tap(3010).bpm,120)
  assert.equal(clock.tap(5500).count,1)
  clock.reset()
  assert.equal(clock.tap(6000).count,1)
})

test('tap tempo accepts both boundaries and rejects unsupported values',()=>{
  for(const bpm of [55,60,117,158,180,212]){
    const clock=createTapTempo()
    clock.tap(0)
    clock.tap(60000/bpm)
    assert.equal(clock.tap(120000/bpm).bpm,bpm>=60 && bpm<=180?bpm:null)
  }
})
