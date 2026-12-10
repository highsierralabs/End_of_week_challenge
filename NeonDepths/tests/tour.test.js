import {test} from 'node:test'
import assert from 'node:assert/strict'
import {eye} from '../src/navigation.js'
import {distance} from '../src/probe.js'
import {tourAt,tourLength} from '../src/tour.js'
test('the tour loops, visits all four surfaces and keeps its eye outside the sampled surfaces',()=>{
  const kinds=new Set()
  for(let t=0;t<tourLength;t+=50) {
    const {scene,fade}=tourAt(t)
    kinds.add(scene.kind)
    assert.ok(scene.cam.range>.1&&scene.cam.range<5.2)
    assert.ok(distance(eye(scene.cam),scene.kind,scene.params)>.004,'clearance at '+t)
    assert.ok(fade>=0&&fade<=1)
  }
  assert.equal(kinds.size,4)
  assert.deepEqual(tourAt(tourLength),tourAt(0))
})
test('reduced motion keeps each composition still',()=>{
  for(let t=0;t<tourLength;t+=20000)
    assert.deepEqual(tourAt(t,true).scene,tourAt(t+19999,true).scene)
})
