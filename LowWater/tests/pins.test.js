import test from 'node:test';
import assert from 'node:assert/strict';
import { hotspotPosition } from '../src/landscape.js';

const landmarks = ['quay','orchard','slipway','school'];
for (const {width,height,centers} of [
  {width:1238,height:378,centers:[[359,267],[805,241],[338,249],[495,255],[384,272],[906,236],[592,244],[625,283]]},
  {width:360,height:287,centers:[[104,203],[234,183],[100,189],[144,194],[108,206],[271,179],[176,189],[198,215]]},
]) {
  test('field-note anchors meet measured landmark centers at '+width+' by '+height, () => {
    for (const [i,scene] of landmarks.entries()) {
      for (const index of [0,1]) {
        const {x,y} = hotspotPosition(scene,index,width,height);
        const [px,py] = centers[i*2+index];
        assert.ok(Math.hypot(x*width-px,y*height-py)<1.5,scene+' '+index);
      }
    }
  });
}
test('notes follow the crop in tall and wide views', () => {
  for (const [w,h] of [[320,510],[1700,344]]) {
    for(const name of landmarks) {
      for(const i of [0,1]) {
        const {x,y}=hotspotPosition(name,i,w,h);
        assert.ok(x>0 && x<1 && y>0 && y<1);
      }
    }
  }
});
test('scenes without observations yield no anchor',()=>{
  assert.equal(hotspotPosition('cover',0,600,300),null);
  assert.equal(hotspotPosition('school',2,600,300),null);
  assert.equal(hotspotPosition('slipway',0,0,0),null);
});
