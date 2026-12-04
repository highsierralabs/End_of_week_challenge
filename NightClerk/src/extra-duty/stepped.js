import {reading} from './record.js';

export const steppedKeys=['zero-cam','lifted-level','second-stair'];

export function steppedPapers(key,{edges}) {
  const cam=key==='zero-cam', tilt=key==='lifted-level';
  const [first,second,down]=edges;
  const other=[first+4,second-4,down+4];
  const out=cam?reading('outpost','Field zero held','The Juniper field reel stayed on its opening level for this whole strip.',
    'Juniper DC reel',['Window (ms)','Source','Edges'],[['0–1200','Local field pickup',0]]):
    tilt?reading('outpost','Paper rack open','A spool change left the outpost without a local record through all three hut edges. The empty interval carries no observation of the outpost baseline.',
      'Outpost loading ticket',['Window (ms)','Pickup','Paper'],[['0–1200','Local field pickup','Spool removed']]):
    reading('outpost','Three edges on local paper','The DC-coupled field pickup at Juniper drew two rises and a return on its own roll. Its battery clock ran with the hut radio disconnected.',
      'Juniper edge stamps',['Edge','Local stamp (ms)','Direction'],other.map((t,i)=>[i+1,t,i===2?'Down':'Up']));
  const clock=reading('clock',cam?'Cam contact clock':tilt?'Level and edge clock':'Two bracket marks',
    cam?'The detent contacts and both hut pens share this clock. The checkout allows 8 ms between a contact and its corresponding change.':
      tilt?'The level gauge and the hut edges use this clock. See which edges have an actual level observation within 8 ms.':
      'The two clocks were compared on either side of the event. Allow 4 ms for their residual difference. For a field match, the edge separation plus that allowance must be at most 8 ms on all three changes.',
    'Hut edge ledger',['Edge','Hut stamp (ms)','Direction'],edges.map((t,i)=>[i+1,t,i===2?'Down':'Up']));
  const service=cam?reading('service','Zero cam engaged','A three-position reference cam drove both hut zero inputs. Its contacts record the two advances and the spring return.',
    'Reference cam contact card',['Contact','Time (ms)','Route','North / South'],[['First detent',first,'Both live zero inputs','0.36 / 0.28'],['Second detent',second,'Both live zero inputs','0.52 / 0.42'],['Return',down,'Both live zero inputs','0.18 / 0.14']]):
    tilt?reading('service','Level ticket ends early','A surveyor recorded a movement of the hut rack at the first rise. She then lifted the level to move her tripod. The later rise and return have no level readings.',
    'Surveyor’s level ticket',['Hut edge (ms)','Rack level'],[[first,'Moved one division'],[second,'Gauge lifted'],[down,'Gauge lifted']]):
    reading('service','Zero cams latched','Both station zero cams remained latched in their running positions. Neither input saw a service adjustment in the bracketed interval.',
    'Two seal tickets',['Station','During all three edges'],[['Hut','Cam latched'],['Juniper','Cam latched']]);
  const health=reading('health',cam?'Cam released':tilt?'Hut zero restored':'Separate zeros respond',
    'The follow-up shifted the reference by one division at one station at a time with the radio open. Only the selected station moved. Releasing the switch restored its opening level.',
    'Separate zero checks',['Input selected','Hut moved','Juniper moved'],[['Hut','Yes','No'],['Juniper','No','Yes']]);
  const finding=cam?'The detent ticket accounts for the two changes of level and their return on both live zero inputs.':
    tilt?'The surveyor saw the rack move at the first step. Her lifted level cannot account for the second step or the return.':
    'The two stations independently recorded the same three changes, with their local timing uncertainty included. The physical source remains open.';
  const decisive=cam?'The cam reached both live inputs at '+edges.join(', ')+' ms, matching every edge and direction.':
    tilt?'There is a rack reading at '+first+' ms, then no level reading at '+second+' or '+down+' ms. The empty outpost rack cannot complete the sequence.':
    'Juniper read '+other.join(', ')+' ms on an independent roll. Each separation is 4 ms; adding the 4 ms clock allowance reaches the inclusive 8 ms limit.';
  return {checks:[out,clock,service,health],finding,decisive};
}
