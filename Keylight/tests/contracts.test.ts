import test from 'node:test'
import assert from 'node:assert/strict'
import {atBeat, wrap, type Show} from '../src/contracts.ts'

test('clip edges and precedence are independent of insertion order',()=>{
  const show={clips:[{lane:2,start:2,length:2},{lane:0,start:0,length:4},{lane:2,start:0,length:2}]} as Show
  assert.deepEqual(atBeat(show,2),[show.clips[1],show.clips[0]])
  assert.equal(atBeat(show,4).length,0)
})
test('loop seeks wrap in both directions',()=>{
  assert.equal(wrap(-0.5,4),15.5)
  assert.equal(wrap(64,16),0)
})
