import test from 'node:test'
import assert from 'node:assert/strict'
import {Library,shelf} from '../src/ui/library.ts'
import {presets} from '../src/editor/model.ts'
function database(){
  const data=new Map<string,string>()
  return {
    get length(){return data.size},key(i:number){return [...data.keys()][i]??null},
    getItem(k:string){return data.get(k)??null},clear(){data.clear()},
    setItem(k:string,v:string){data.set(k,v)},removeItem(k:string){data.delete(k)}
  } as Storage
}
test('draft and incoming show coexist, and stale tabs fork on edit',()=>{
  const db=database(),a=new Library(db),b=new Library(db)
  assert.equal(a.write(presets[0]),'saved')
  assert.deepEqual(b.open(),presets[0])
  assert.equal(a.write(presets[1]),'saved')
  assert.equal(b.write(presets[2]),'fork')
  assert.deepEqual(a.list().map(e=>e.show.title),[presets[2].title,presets[1].title])
  b.preview()
  b.write(presets[0])
  assert.equal(a.list().length,3)
  const entry=a.list()[0]
  assert.equal(a.remove(entry.id,entry.updated-1),false)
  assert.equal(a.remove(entry.id,entry.updated),true)
  assert.equal(a.list().length,2)
})
test('handle corrupt, denied, exhausted and legacy storage',()=>{
  const db=database()
  db.setItem('keylight.library.v1.legacy','bad')
  const lib=new Library(db)
  assert.deepEqual(lib.list(),[])
  db.clear()
  db.setItem('keylight.studio.v1',JSON.stringify(presets[2]))
  const moved=new Library(db)
  assert.deepEqual(moved.open(),presets[2])
  assert.equal(db.getItem('keylight.studio.v1'),null)
  for(let i=1;i<24;i++){moved.preview();assert.equal(moved.write(presets[0]),'saved')}
  moved.preview()
  assert.equal(moved.write(presets[1]),'full')
  assert.equal(moved.list().length,24)
  assert.equal(moved.list().at(-1)?.show.title,presets[2].title)
  const a=new Library(null)
  assert.equal(a.write(presets[0]),'session')
  assert.equal(a.write(presets[1]),'session')
  assert.equal(a.list().length,1)
  assert.deepEqual(a.open(),presets[1])
  assert.ok(shelf)
})
test('quota failure preserves the older copy and makes a temporary one',()=>{
  const db=database(),lib=new Library(db)
  lib.write(presets[0])
  db.setItem=()=>{throw Error()}
  assert.equal(lib.write(presets[1]),'session')
  assert.equal(lib.list().length,2)
  assert.deepEqual(new Library(db).open(),presets[0])
})
