import test from 'node:test'
import assert from 'node:assert/strict'
import {layouts,patterns,zones,type Show,type Clip} from '../src/contracts.ts'
import {field,layout,matches} from '../src/stage/field.ts'

const clip:Clip={id:1,lane:0,start:0,length:16,pattern:'Wave',zone:'All',color:'#00eaff',endColor:'#ff249d',speed:1,intensity:1}
const show:Show={version:1,title:'Stage fixture',track:'Mirage',bars:4,bpm:112,
  hardware:{layout:'Compact',caps:'Glass',finish:'Chrome',switches:'Clicky',glow:.87},clips:[clip]}

for(const name of layouts){
  const board=layout(name)
  test(name+' has distinct switches, no overlapping key footprints and only one space bar',()=>{
    const {keys,width,depth}=board
    assert.equal(keys.length,{Compact:61,Tenkeyless:87,Full:104}[name])
    assert.equal(new Set(keys.map(k=>k.code)).size,keys.length)
    for(const [i,k] of keys.entries()){
      assert.ok(Math.abs(k.x)+k.w/2<=width/2+.001)
      assert.ok(Math.abs(k.z)+k.h/2<=depth/2+.001)
      for(const p of keys.slice(0,i)){
        const dx=Math.abs(p.x-k.x)-(p.w+k.w)/2,dz=Math.abs(p.z-k.z)-(p.h+k.h)/2
        assert.ok(dx>=-.001||dz>=-.001,k.code+' collides with '+p.code)
      }
    }
    for(const zone of zones)assert.ok(keys.some(k=>matches(k,zone)))
    assert.equal(keys.filter(k=>matches(k,'Space')).length,1)
    assert.equal(keys.filter(k=>matches(k,'Letters')).length,26)
    assert.equal(keys.filter(k=>matches(k,'Numbers')).length,name==='Full'?20:10)
  })
  test(name+' patterns seek deterministically and stay inside the colour gamut',()=>{
    for(const pattern of patterns){
      const s={...show,clips:[{...clip,pattern}]}
      const before=field(s,board,7.2,.8)
      for(const t of [0,1.25,9,10.99,15.999]){
        const frame=field(s,board,t,1)
        assert.equal(frame.length,board.keys.length)
        for(const v of frame.flat())assert.ok(v>=0&&v<=1)
        if(pattern!=='Solid')assert.notDeepEqual(frame,before)
      }
      assert.deepEqual(field(s,board,7.2,.8),before)
      assert.ok(field(s,board,16,.8).flat().every(v=>v===0))
    }
  })
}

test('Solid remains faithful to input colour, masking and clip strength',()=>{
  const board=layout('Compact')
  for(const hex of ['#ffffff','#000000','#00ffff','#ff8800','#200101','#ff00ff','#ffff00','#0000ff']){
    const s={...show,clips:[{...clip,color:hex,pattern:'Solid' as const,zone:'Space' as const}]}
    const values=field(s,board,0,1)
    for(const [i,rgb] of values.entries()){
      const got='#'+rgb.map(v=>Math.round(v*255).toString(16).padStart(2,'0')).join('')
      assert.equal(got,board.keys[i].code==='Space'?hex:'#000000')
    }
  }
})

test('Upper lanes paint only their own key zones',()=>{
  const board=layout('Full')
  const s={...show,clips:[clip,{...clip,id:2,lane:1 as const,pattern:'Solid' as const,zone:'Numbers' as const,color:'#ffffff'}]}
  const a=field(show,board,2,1),b=field(s,board,2,1)
  for(const [i,key] of board.keys.entries())assert.deepEqual(b[i],matches(key,'Numbers')?[1,1,1]:a[i])
})
