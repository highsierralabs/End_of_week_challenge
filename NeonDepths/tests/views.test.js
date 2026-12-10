import {test} from 'node:test'
import assert from 'node:assert/strict'
import {generate,preset} from '../src/model.js'
import {encode,decode,linkFor,readViews,updateViews} from '../src/views.js'
test('views round trip with exact controls, targets, angles and magnification',()=>{
  for(let i=0;i<4;i++){
    for(let k=1;k<=250;k++){
      const s=generate(i,k,k%5)
      s.cam.target=[-.123456789,1e-8,-.2]
      assert.deepEqual(decode(encode(s)),s)
    }
  }
})
test('malformed states are rejected as a unit, without evaluating content',()=>{
  const valid=encode(preset())
  for(const s of [null,'',valid+',0',valid.slice(0,-1),'#nd1='.padEnd(500,'1'),'#nd2=0','<script>',valid.replace('8,12','8.4,12'),valid.replace('8,12','8,25'),valid.replace('3.94','NaN'),valid.replace('3.94','1e800'),valid.replace('3.94','0.004'),valid.replace('3.94','-3')])
    assert.equal(decode(s),null)
})
test('share links exclude local file names, queries and credentials',()=>{
  const code=encode(preset())
  assert.equal(linkFor('https://localhost:8890/example/?demo=1#foo',code),'https://localhost:8890/example/'+code)
  const link=linkFor('file:///temp/example.html',code)
  assert.ok(!link.includes('example')&&link.startsWith('https://'))
  assert.equal(new URL(link).hash,code)
})
test('bookmarks handle disabled, malformed, duplicate and excessive storage',()=>{
  const broken={getItem(){throw Error()},setItem(){throw Error()}}
  assert.deepEqual(readViews(broken),[]);assert.equal(updateViews(broken,[]),false)
  const valid=encode(preset())
  const store={getItem:()=>JSON.stringify([valid,valid,{},'junk'])}
  assert.deepEqual(readViews(store),[valid])
  assert.deepEqual(readViews({getItem:()=>'{'}),[])
  assert.equal(readViews({getItem:()=>JSON.stringify(Array.from({length:15},(_,i)=>encode(generate(0,i+1))))}).length,12)
})
