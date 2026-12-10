import {test} from 'node:test'
import assert from 'node:assert/strict'
import {switches} from '../src/contracts.ts'
import {Stroke,spread,travel,switchDepth} from '../src/stage/motion.ts'

test('Each interpretation moves downward from rest to its own end stop',()=>{
  const depths=new Set<number>()
  for(const kind of switches){
    assert.equal(travel(kind,-1),0)
    assert.ok(Math.abs(travel(kind,2)-1)<1e-8)
    for(let i=0;i<200;i++)assert.ok(travel(kind,i/200)<travel(kind,(i+1)/200))
    depths.add(switchDepth[kind])
  }
  assert.equal(depths.size,3)
  const slope=(kind:typeof switches[number])=>travel(kind,.6)-travel(kind,.5)
  assert.ok(slope('Clicky')>slope('Linear')&&slope('Linear')>slope('Tactile'))
})

test('A quick press runs to completion, releases and stops requesting frames',()=>{
  const s=new Stroke()
  s.begin(24,200)
  s.end(225,false)
  assert.equal(s.key,24)
  assert.equal(s.needsFrame(245,false),true)
  assert.equal(s.sample('Linear',350,false),1)
  assert.ok(s.sample('Linear',360,false)<1)
  assert.equal(s.sample('Linear',511,false),0)
  assert.equal(s.key,-1)
  assert.equal(s.needsFrame(511,false),false)
})

test('A held press settles without an idle frame loop and reduced motion releases immediately',()=>{
  const s=new Stroke()
  s.begin(58,0)
  assert.equal(s.sample('Tactile',4000,false),1)
  assert.equal(s.needsFrame(4000,false),false)
  s.end(4020,true)
  assert.equal(s.sample('Tactile',4020,true),0)
  s.begin(37,5100)
  assert.equal(s.sample('Clicky',5100,true),1)
  assert.equal(s.needsFrame(5100,true),false)
  s.clear()
  assert.equal(s.key,-1)
})
test('Pinch distance handles coincident pointers',()=>{
  assert.equal(spread([{x:5,y:7},{x:5,y:7}]),1)
  assert.equal(spread([{x:5,y:7},{x:8,y:11}]),5)
})
