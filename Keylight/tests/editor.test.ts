import {test} from 'node:test'
import assert from 'node:assert/strict'
import {add,empty,free,History,presets,remove,replace,resize} from '../src/editor/model.ts'
import type {Show} from '../src/contracts.ts'
function valid(s:Show){
  assert.equal(new Set(s.clips.map(c=>c.id)).size,s.clips.length)
  for(const c of s.clips)assert.ok(free(s,c))
}
test('every preset stays valid at all supported lengths',()=>{
  for(const s of presets)for(const n of [4,8,16] as const)valid(resize(s,n))
})
test('insert into a short gap and reject overlap',()=>{
  let s=add(empty(),3,0)
  s=add(s,0,0)
  assert.equal(s.clips[1].length,3)
  assert.equal(replace(s,{...s.clips[0],start:2}),s)
  assert.equal(add(s,1,0,undefined,true),s)
  valid(s)
})
test('a copy wraps and retains length',()=>{
  const s=add(empty(),28,0)
  const t=add(s,32,0,s.clips[0])
  assert.equal(t.clips[1].start,0)
  assert.equal(t.clips[1].length,4)
})
test('history restores selection and drops an abandoned future',()=>{
  const h=new History(presets[0])
  h.select(3)
  h.commit(remove(h.current.show,3))
  assert.equal(h.current.selection,null)
  h.undo()
  assert.equal(h.current.selection,3)
  h.redo()
  assert.equal(h.current.selection,null)
  h.undo()
  h.commit(empty())
  assert.equal(h.redo(),false)
  for(let i=0;i<100;i++)h.commit({...empty(),title:String(i)})
  assert.equal(h.past.length,80)
})
test('saturation, deletions and edits preserve all constraints',()=>{
  let s=empty()
  for(let i=0;i<100;i++)s=add(s,i*7,0)
  assert.equal(s.clips.reduce((n,c)=>n+c.length,0),96)
  for(let i=0;i<500;i++){
    const c=s.clips[(i*29)%s.clips.length]
    s=i%3===0?remove(s,c.id):replace(s,{...c,start:(i*7)%33,length:i%8})
    s=add(s,i%32,2)
    valid(s)
  }
})
