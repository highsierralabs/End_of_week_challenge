import {test} from 'node:test'
import assert from 'node:assert/strict'
import {generate,preset,families} from '../src/model.js'
for(const [i,f] of families.entries())test(f.name+' samples are reproducible and on the controls',()=>{
  const samples=new Set()
  for(let seed=0;seed<501;seed++){
    const view=seed?generate(i,seed):preset(i)
    assert.deepEqual(view,seed?generate(i,seed):preset(i))
    f.controls.forEach(({min,max,step},k)=>{
      const val=view.params[k]
      assert.ok(val>=min&&val<=max)
      const idx=(val-min)/step
      assert.ok(Math.abs(idx-Math.round(idx))<1e-6)
    })
    samples.add(view.params.join())
  }
  assert.ok(samples.size>460)
})
