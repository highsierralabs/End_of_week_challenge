import {test} from 'node:test'
import assert from 'node:assert/strict'
import {preset} from '../src/model.js'
import {canBookmark,encode} from '../src/views.js'
test('refreshing the bookmark list never admits an invalid camera',()=>{
  const s=preset(),good=encode(s)
  s.cam.target[0]=40
  const invalid=encode(s)
  assert.equal(canBookmark(invalid,[good]),false)
  assert.equal(canBookmark(invalid,[]),false)
  assert.equal(canBookmark(good,[]),true)
  assert.equal(canBookmark(good,[good]),false)
})
