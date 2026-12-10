import test from 'node:test'
import assert from 'node:assert/strict'
import {tracks, type Track} from '../src/contracts.ts'
import {analyse,meter} from '../src/audio/analysis.ts'
import {renderSong} from '../src/audio/score.ts'

function pulseTrack(bpm:number,rate:number,seconds:number,offset:number){
  const x=new Float32Array(rate*seconds)
  for(let beat=0;beat<bpm*seconds/60;beat++){
    const at=Math.round(rate*(offset+beat*60/bpm))
    for(let j=0;j<rate*0.07 && j+at<x.length;j++){
      x[j+at]=Math.sin(2*Math.PI*128*j/rate)*Math.exp(-55*j/rate)
    }
  }
  return x
}

test('onsets recover tempo and first attack across the supported range',()=>{
  for(const bpm of [60,73,89,100,112,117,120,136,153,170,180]){
    const rate=bpm%2 ? 44100 : 22050
    const a=pulseTrack(bpm,rate,12,0.17)
    const result=analyse([a,a.map(x=>-x)],rate)
    assert.equal(result.bpm,bpm)
    assert.ok(Math.abs(result.offset-0.17)<0.01)
    assert.ok(result.confidence>0.65 && result.confidence<=1)
  }
})

test('weak, sparse and silent inputs do not assert a beat',()=>{
  const rate=8000
  for(const seconds of [1,5,20]){
    const a=new Float32Array(seconds*rate)
    assert.equal(analyse([a],rate).confidence,0)
    a[50]=0.6
    a[1100]=0.2
    assert.equal(analyse([a],rate).confidence,0)
  }
})

test('limit onset search to the first 48 seconds and retain full duration',()=>{
  const x=pulseTrack(83,8000,48,0.135), longer=new Float32Array(8000*75)
  longer.set(x)
  longer.set(pulseTrack(165,8000,27,0),x.length)
  assert.deepEqual(analyse([longer],8000),{...analyse([x],8000),duration:75})
})

test('meter decays across the seam and never emits a false pulse on silence',()=>{
  const x=new Float32Array(8000)
  assert.ok(meter(x,8000).every(v=>v===0))
  x[x.length-1]=1
  const values=meter(x,8000)
  assert.equal(values.at(-1),1)
  assert.ok(values[0]>values[10] && values[10]>values[60])
  assert.ok(values.every(v=>v>=0 && v<=1))
})

function verifyScore(track:Track,bpm:number,bars:4|8|16){
  const {left,right,rate}=renderSong({track,bpm,bars})
  assert.equal(left.length,Math.round(rate*bars*240/bpm))
  assert.equal(left.length,right.length)
  let peak=0,power=0,side=0,dc=0,variation=0
  for(let i=0;i<left.length;i++){
    peak=Math.max(peak,Math.abs(left[i]),Math.abs(right[i]))
    power+=left[i]**2+right[i]**2
    side+=(left[i]-right[i])**2
    dc+=left[i]+right[i]
    if(i>=left.length/2)variation+=Math.abs(left[i]-left[i-Math.floor(left.length/2)])
  }
  assert.ok(peak>0.5 && peak<0.9)
  assert.ok(Math.abs(dc/(2*left.length))<0.005)
  assert.ok(power/left.length>0.02 && power/left.length<0.13)
  assert.ok(side/left.length>0.0005)
  assert.ok(variation/left.length>0.03)
  assert.ok(Math.abs(left[0]-left.at(-1)!)<0.22)
  assert.ok(Math.abs(right[0]-right.at(-1)!)<0.22)
}

for(const track of tracks){
  test(track+' has stereo motion, headroom and the selected length',()=>{
    verifyScore(track,60,4)
    verifyScore(track,113,8)
    verifyScore(track,180,16)
  })
  test(track+' is deterministic and has a measurable musical pulse',()=>{
    const settings={track,bars:8,bpm:112} as const
    const song=renderSong(settings)
    const copy=renderSong(settings)
    assert.deepEqual(song.left,copy.left)
    assert.deepEqual(song.right,copy.right)
    assert.equal(analyse([song.left,song.right],song.rate).bpm,112)
  })
}
