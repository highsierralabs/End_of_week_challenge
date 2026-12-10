import {test} from 'node:test'
import assert from 'node:assert/strict'
import {atBeat,layouts,tracks} from '../src/contracts.ts'
import {renderSong} from '../src/audio/score.ts'
import {meter} from '../src/audio/analysis.ts'
import {showcase} from '../src/editor/showcase.ts'
import {unpack} from '../src/editor/articulation.ts'
import {encode,decode} from '../src/io/link.ts'
import {parse,serialize} from '../src/io/project.ts'
import {field,layout,targeted,type RGB} from '../src/stage/field.ts'

function distance(a:RGB[],b:RGB[]){
  return a.reduce((sum,rgb,i)=>sum+rgb.reduce((s,v,j)=>s+Math.abs(v-b[i][j]),0),0)/a.length
}

test('the three performances cover each track, keyboard and show length',()=>{
  assert.deepEqual(new Set(showcase.map(x=>x.show.track)),new Set(tracks))
  assert.deepEqual(new Set(showcase.map(x=>x.show.hardware.layout)),new Set(layouts))
  assert.deepEqual(showcase.map(x=>x.show.bars),[4,8,16])
})

for(const {show} of showcase){
  const board=layout(show.hardware.layout)
  const duration=show.bars*4
  test(show.title+' preserves every edit in project and link formats',()=>{
    const link=encode(show)
    assert.ok(link.length<1000)
    assert.deepEqual(parse(serialize(show)),show)
    assert.deepEqual(decode(link),show)
  })
  test(show.title+' has active, visible masks and intentional fades',()=>{
    const masks=new Set<string>()
    for(const c of show.clips){
      if(!c.mask)continue
      masks.add(c.mask)
      const actual=board.keys.filter(k=>targeted(c,k))
      assert.equal(actual.length,unpack(c.mask).size)
      assert.ok(layout('Compact').keys.some(k=>targeted(c,k)))
    }
    assert.ok(masks.size>=3)
    assert.ok(show.clips.some(c=>c.motion?.reverse))
    assert.ok(show.clips.some(c=>c.motion?.fadeIn))
    assert.ok(show.clips.some(c=>c.motion?.fadeOut))
    for(let t=0;t<duration;t++){
      const active=atBeat(show,t)
      assert.equal(active[0].lane,0)
      assert.equal(active.length,new Set(active.map(c=>c.lane)).size)
    }
  })
  test(show.title+' keeps a visible field through the real soundtrack',()=>{
    const {left,right,rate}=renderSong(show)
    const l=meter(left,rate),r=meter(right,rate)
    const frames=duration*8
    for(let i=0;i<frames;i++){
      const index=Math.floor(l.length*i/frames)
      const energy=Math.max(l[index],r[index])
      const colors=field(show,board,i/8,energy)
      assert.ok(colors.filter(rgb=>Math.max(...rgb)>0.06).length>0.35*board.keys.length,
        'Lighting fell away at beat '+i/8)
    }
  })
  test(show.title+' stays lit, changes through the phrase and loops at fixed energy',()=>{
    const sample=(t:number)=>field(show,board,t,0.6)
    assert.ok(distance(sample(0),sample(duration-1e-6))<0.00001)
    let changed=0
    for(let i=0;i<4*duration;i++){
      const rgb=sample(i/4)
      assert.ok(rgb.every(ch=>ch.every(v=>Number.isFinite(v)&&v>=0&&v<=1)))
      assert.ok(rgb.filter(c=>Math.max(...c)>0.06).length>0.35*board.keys.length)
      if(distance(rgb,sample((i+1)/4%duration))>0.05)changed++
    }
    assert.ok(changed>duration*0.8)
  })
}

test('the two painted banks exchange sides, and the runway cools at the breakdown',()=>{
  const [split,,runway]=showcase
  const compact=layout('Compact'),full=layout('Full')
  const section=(beat:number)=>compact.keys.filter(k=>targeted(atBeat(split.show,beat)[1],k))
  assert.ok(section(0).every(k=>k.x<0))
  assert.ok(section(4).every(k=>k.x>0))
  const warmth=(t:number)=>field(runway.show,full,t,0.6).reduce((sum,[r,,b])=>sum+r-b,0)
  assert.ok(warmth(0)>0 && warmth(36)<0 && warmth(48)>0)
})
