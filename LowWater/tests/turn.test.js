import test from 'node:test';
import assert from 'node:assert/strict';
import { createPlateTurn } from '../src/turn.js';

function fixture() {
  class Events {
    listeners = new Map();
    addEventListener(name,fn) {this.listeners.set(name,fn);}
    removeEventListener(name) {this.listeners.delete(name);}
    send(name,props={}) {this.listeners.get(name)?.(props);}
  }
  const doc=new Events(), motion=new Events(), win={};
  let now=10,next=1,dialog=false;
  const frames=new Map(),layers=new Set(),copies=[];
  win.performance={now:()=>now};
  win.requestAnimationFrame=fn=>{frames.set(next,fn);return next++;};
  win.cancelAnimationFrame=id=>frames.delete(id);
  win.matchMedia=()=>motion;
  doc.defaultView=win;
  doc.querySelector=()=>dialog;
  doc.createElement=()=>{
    const ctx={
      drawImage(...args){copies.push(args);},
      createImageData(w,h){return {data:new Uint8ClampedArray(w*h*4)};},
      putImageData(){},createPattern(){return {};},fillRect(){}
    };
    const el={style:{},setAttribute(name,val){this[name]=val;},getContext:()=>ctx,remove(){layers.delete(el);}};
    return el;
  };
  const source={isConnected:true,ownerDocument:doc,width:720,height:574,
    clientWidth:360,clientHeight:287,offsetLeft:0,offsetTop:0,after(el){layers.add(el);}};
  const tick=ms=>{
    now+=ms;
    const pending=[...frames.values()];
    frames.clear();
    for(const fn of pending)fn(now);
  };
  return {doc,motion,source,frames,layers,copies,tick,showDialog:()=>{dialog=true;}};
}

test('a turn freezes the outgoing plate, matches its CSS box, then disappears',()=>{
  const f=fixture(),turn=createPlateTurn(f.source);
  turn.begin();
  const [layer]=f.layers;
  assert.equal(f.copies[0][0],f.source);
  assert.equal(layer.width,720);
  assert.equal(layer.style.width,'360px');
  assert.equal(layer.style.height,'287px');
  assert.equal(layer.inert,true);
  assert.equal(layer['aria-hidden'],'true');
  f.tick(200);
  assert.ok(Number(layer.style.opacity)>0 && Number(layer.style.opacity)<1);
  f.tick(300);
  assert.equal(f.layers.size,0);
  assert.equal(f.frames.size,0);
  turn.destroy();
});

test('interrupting a dissolve reuses its visible composite and leaves a single layer',()=>{
  const f=fixture(),turn=createPlateTurn(f.source);
  turn.begin();f.tick(180);
  const [old]=f.layers;
  turn.begin();
  assert.equal(f.layers.size,1);
  assert.equal(f.frames.size,1);
  assert.ok(!f.layers.has(old));
  assert.equal(f.copies.at(-1)[0],old);
  turn.cancel();
  assert.equal(f.layers.size,0);
  assert.equal(f.frames.size,0);
  turn.destroy();turn.begin();
  assert.equal(f.layers.size,0);
  assert.equal(f.doc.listeners.size,0);
  assert.equal(f.motion.listeners.size,0);
});

test('motion preferences, visibility and open dialogs prevent or stop a turn',()=>{
  const f=fixture(),turn=createPlateTurn(f.source);
  f.motion.matches=true;turn.begin();assert.equal(f.layers.size,0);
  f.motion.matches=false;turn.begin();assert.equal(f.layers.size,1);
  f.motion.send('change');assert.equal(f.layers.size,0);
  f.doc.hidden=true;turn.begin();assert.equal(f.layers.size,0);
  f.doc.hidden=false;turn.begin();f.doc.hidden=true;f.doc.send('visibilitychange');assert.equal(f.layers.size,0);
  f.doc.hidden=false;turn.begin();f.doc.send('beforetoggle',{target:{localName:'dialog'},newState:'open'});
  assert.equal(f.layers.size,0);
  turn.begin();f.showDialog();f.tick(10);assert.equal(f.layers.size,0);
  turn.begin();assert.equal(f.layers.size,0);
  turn.destroy();
});

test('a resized source drops the old framing immediately on the next frame',()=>{
  const f=fixture(),turn=createPlateTurn(f.source);
  turn.begin();f.source.clientWidth=320;f.tick(16);
  assert.equal(f.layers.size,0);
  turn.begin();f.source.width=640;f.tick(16);
  assert.equal(f.layers.size,0);
  turn.destroy();
});
