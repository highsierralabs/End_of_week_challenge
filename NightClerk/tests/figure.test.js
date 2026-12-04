import test from 'node:test';
import assert from 'node:assert/strict';
import {figureSnapshot} from '../src/recorder.js';

const slip={
  title:'A measured strip',time:'23:18',durationMs:800,
  channels:[{label:'North head',samples:[0,1,0]},{label:'South head',samples:[1,0,.5,0,1]}],
  checks:[{result:'unopened return'}],entry:'hidden pencil',expected:'wake',finding:'private outcome',decisive:'crew reason'
};

test('figure uses each channel’s native grid and interpolates both window edges and the cursor',()=>{
  const fig=figureSnapshot(slip,'C2-0000000',{start:.25,end:.75},5,8,0,true,{channel:1,level:.375},null);
  assert.deepEqual(fig.channels,[
    {label:'North head',path:'M0.000,50.000 L500.000,0.000 L1000.000,50.000',reading:.75},
    {label:'South head',path:'M0.000,100.000 L500.000,50.000 L1000.000,100.000',reading:.25}
  ]);
  assert.equal(fig.edition,'relief');
  assert.equal(fig.cursor*fig.durationMs,500);
  assert.deepEqual(fig.pin,{timeMs:0,deltaMs:500,location:'before window',across:-.5});
  assert.deepEqual(fig.threshold,{channel:1,level:.375});
  assert.equal(fig.paper,null);
});

test('only whitelisted printed fields reach the figure; selected paper and view survive later edits',()=>{
  const view={start:0,end:.25};
  const paper={name:'Original',note:'10 ms divisions.',metadata:'private outcome',
    marks:[{lo:-5,hi:5,kind:'band',label:'0 ± 5 ms',answer:'wake'}]};
  const fig=figureSnapshot(slip,'0000000',view,1,8,8,false,null,paper);
  view.end=1;
  paper.marks[0].lo=0;
  assert.equal(fig.view.end,.25);
  assert.equal(fig.pin.deltaMs,-700);
  assert.equal(fig.pin.location,'after window');
  assert.equal(fig.threshold,null);
  assert.deepEqual(fig.paper.marks,[{lo:-5,hi:5,kind:'band',label:'0 ± 5 ms'}]);
  for(const s of ['unopened return','hidden pencil','wake','private outcome','crew reason','"samples"'])
    assert.ok(!JSON.stringify(fig).includes(s));
  const noPin=figureSnapshot(slip,'0000000',view,0,8,null,false,null,null);
  assert.equal(noPin.pin,null);
  assert.equal(noPin.channels[1].reading,1);
});
