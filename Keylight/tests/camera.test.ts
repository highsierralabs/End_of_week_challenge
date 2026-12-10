import assert from 'node:assert/strict'
import test from 'node:test'
import {formatSizes,glideAt} from '../src/stage/camera.ts'
test('recorded dimensions are even and bounded',()=>{
  for(const [w,h] of Object.values(formatSizes)){
    assert.equal(w%2+h%2,0)
    assert.ok(w*h<=1200000)
  }
})
test('the camera path and its velocity join across loops',()=>{
  for(const bars of [4,8,16])for(const portrait of [true,false]){
    const sample=(beat:number)=>Object.values(glideAt(beat,bars,portrait))
    const start=sample(0),last=sample(4*bars),before=sample(4*bars-.0001),after=sample(.0001)
    for(let i=0;i<start.length;i++){
      assert.ok(Math.abs(start[i]-last[i])<1e-12)
      assert.ok(Math.abs(after[i]+before[i]-2*start[i])<1e-7)
    }
  }
})
