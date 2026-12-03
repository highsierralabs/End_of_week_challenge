import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { paintDetail } from '../src/details.js';

function recordingContext() {
  const commands=[];
  const ctx=new Proxy({},{
    get(_,name) { return (...args)=>commands.push([name,...args]); },
    set(target,name,value) {commands.push([name,value]);target[name]=value;return true;}
  });
  return {ctx,commands};
}

test('each field observation draws its own repeatable close-up at two aspect ratios', t=>{
  const nativePath=globalThis.Path2D;
  globalThis.Path2D=class {constructor(data) {this.data=data;}};
  t.after(()=>{if(nativePath)globalThis.Path2D=nativePath;else delete globalThis.Path2D;});
  for(const [width,height] of [[428,190],[286,163]]) {
    const fingerprints=new Set();
    for(const scene of ['quay','orchard','slipway','school']){
      for(const index of [0,1]){
        const draw=()=>{
          const {ctx,commands}=recordingContext();
          paintDetail(ctx,width,height,scene,index);
          assert.equal(commands.filter(([op])=>op==='save').length,commands.filter(([op])=>op==='restore').length);
          assert.ok(commands.length>80);
          const art=JSON.stringify(commands);
          assert.doesNotMatch(art,/NaN|Infinity/);
          return createHash('sha256').update(art).digest('hex');
        };
        const result=draw();
        assert.equal(draw(),result);
        assert.ok(!fingerprints.has(result));
        fingerprints.add(result);
      }
    }
  }
});

test('invalid and zero-size field notes leave their surface untouched',()=>{
  const {ctx,commands}=recordingContext();
  for(const args of [[200,90,'quay',2],[0,90,'quay',0],[200,90,'cover',0],[200,90,'__proto__',0]]) {
    paintDetail(ctx,...args);
  }
  assert.equal(commands.length,0);
});
