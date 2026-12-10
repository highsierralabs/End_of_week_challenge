import test from 'node:test'
import assert from 'node:assert/strict'
import {neutral,pack,unpack,includesKey,strength} from '../src/editor/articulation.ts'
import {presets} from '../src/editor/model.ts'
import {type Show,type Clip} from '../src/contracts.ts'
import {encode,decode,serialize,parse} from '../src/io/index.ts'

test('every switch has a unique bit',()=>{
  for(let i=0;i<104;i++){
    const mask=pack([i])
    assert.equal(mask.length,26)
    assert.ok(includesKey(mask,i))
    assert.deepEqual([...unpack(mask)],[i])
  }
  assert.throws(()=>pack([104]))
  assert.throws(()=>pack([-1]))
})
test('an extended grid survives both storage formats',()=>{
  const full:Show={...presets[0],bars:16,clips:Array.from({length:192},(_,i):Clip=>({
    ...presets[0].clips[0],id:1e9-i,start:i%64,length:1,lane:Math.floor(i/64) as Clip['lane'],
    mask:pack([0,103,i%104]),motion:{fadeIn:16,fadeOut:2,reverse:true,react:i%101},
    color:'#'+(100000+i),endColor:'#'+(200000+i),intensity:i/193
  }))}
  const url=encode(full)
  assert.ok(url.length<16384)
  assert.deepEqual(decode(url),full)
  assert.deepEqual(parse(serialize(full)),full)
  for(const extra of [{mask:'A'},{mask:'0'.repeat(26)},{motion:{...neutral,fadeIn:-1}},{motion:{...neutral,reverse:1}},{motion:{...neutral,react:101}}]){
    assert.throws(()=>parse(JSON.stringify({...full,clips:[{...full.clips[0],...extra}]})))
  }
})
test('overlapping fades shorten proportionally and reaction respects silence',()=>{
  const c={...presets[0].clips[0],start:4,length:3,motion:{...neutral,fadeIn:8,fadeOut:4,react:100}}
  assert.deepEqual([3,4,5,6,6.5,7].map(v=>strength(c,v,1)),[0,0,0.5,1,0.5,0])
  assert.equal(strength(c,6,0),0)
  assert.equal(strength({...c,motion:neutral},4,0),0.88)
})
