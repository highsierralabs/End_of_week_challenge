import test from 'node:test'
import assert from 'node:assert/strict'
import {empty,free,presets,resize} from '../src/editor/model.ts'
import {phrase,split,repeat} from '../src/editor/phrases.ts'
import {encode,decode} from '../src/io/index.ts'

test('split respects half-open ranges and preserves all settings',()=>{
  const s={...empty(),clips:[{...presets[0].clips[0],mask:'f'.repeat(26),motion:{reverse:true,react:13,fadeIn:1,fadeOut:0}}]}
  for(const b of [-1,0,16,17,1.5])assert.equal(split(s,1,b).ok,false)
  const edit=split(s,1,10)
  assert.ok(edit.ok)
  assert.deepEqual(edit.clip,{...s.clips[0],id:2,start:10,length:6})
  assert.equal(edit.show.clips[0].length,10)
  assert.equal(s.clips[0].length,16)
  assert.deepEqual(decode(encode(edit.show)),edit.show)
})
test('gap repeat uses only consecutive full copies and never skips a collision',()=>{
  const s=presets[0]
  const r=repeat(s,7)
  assert.ok(r.ok)
  assert.equal(r.count,1)
  assert.equal(r.clip.start,4)
  assert.equal(repeat(s,1).ok,false)
  const single={...empty(),clips:[{...s.clips[0],length:1}]}
  const filled=repeat(single,1)
  assert.ok(filled.ok)
  assert.equal(filled.count,31)
  assert.equal(new Set(filled.show.clips.map(c=>c.id)).size,32)
})
test('copying all lanes is atomic and bounded',()=>{
  const s=resize(presets[0],16)
  const edit=phrase(s,0,8,8,-1)
  assert.ok(edit.ok)
  assert.equal(edit.count,11)
  for(const c of edit.show.clips)assert.ok(free(edit.show,c))
  for(const args of [[0,8,9,-1],[0,8,7,-1],[0,1,12,0],[0,0,14,-1],[1,1,12,2],[0,1,11,3]]){
    const [a,b,c,d]=args
    assert.equal(phrase(s,a,b,c,d).ok,false)
  }
  assert.equal(phrase(s,0,1,1,2).ok,true)
  assert.equal(s.clips.length,11)
})
