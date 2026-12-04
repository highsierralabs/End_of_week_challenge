import {reading} from './record.js';

export const clippedKeys=['lamp-envelope','borrowed-caps','range-stop'];

export function clippedPapers(key,{peaks}) {
  const lamp=key==='lamp-envelope', copy=key==='borrowed-caps';
  const [first,second]=peaks;
  const out=copy?reading('outpost','Two caps on screen','The screen printer marked both crests. Its header identifies the return wire. The local paper spool was lifted throughout this window.',
    'Juniper printer header',['Carrier','Feed','Centers (ms)'],[['Screen print','Hut return',peaks.join(', ')]])
    :reading('outpost','Quiet local paper','Juniper’s independent field head wrote through the full interval. Its clock marks bracket the hut pair and its paper has no corresponding peaks.',
    'Juniper field roll',['Feed','Window (ms)','Peaks'],[['Local field head','0–1200',0]]);
  const clock=reading('clock',copy?'Repeater clock':'Hut center stamps',
    copy?'The repeater prints the hut timestamp on the forwarded sample. Both screen marks therefore carry the hut time.':
      'This clock finds the midpoint of each flat interval. A lamp ticket accounts for a pair only when both centers match within 8 ms.',
    'Cap midpoint stamps',['Peak','Hut center (ms)','Source'],[[1,first,'Hut edge clock'],[2,second,'Hut edge clock']]);
  const service=lamp?reading('service','Lamp coupled to both heads','The technician lowered a two-flash lamp hood over both pickups. A monitor inside the hood stamped the center of each flash on the hut time base. The lamp card specifies a peak above both pen ranges.',
    'Lamp hood envelope',['Flash','Optical center (ms)','Optical route'],[[1,first,'Both hut pickups'],[2,second,'Both hut pickups']]):
    reading('service',copy?'Lamp on the spare':'Hood in its drawer',
      copy?'The same shutter program ran on a spare pickup in its light-tight box. The hood never covered the live heads.':
      'The seal on the lamp hood was intact before and after these marks. Neither pickup was connected to the bench source during the capture.',
      'Lamp route stub',['Item','Where the light went'],[['Lamp hood',copy?'Spare pickup only':'Sealed drawer']]);
  const failed=!lamp&&!copy;
  const health=reading('health',failed?'Two low marks reach the stops':'Low marks resolve',
    'After the strip, two known low pulses entered both live head inputs. Each returned height should be within 0.02 of the input. Failure on both pulses verifies a continuing range fault.',
    'Low-level challenge',['Input','North return','South return'],failed?[[.32,.82,.74],[.56,.82,.74]]:[[.32,.32,.32],[.56,.56,.56]]);
  const finding=lamp?'The two flash-center marks account for the clipped pair. The independent low-level check still distinguishes the two input heights.':
    copy?'The apparent second recording came down the hut return wire. The lamp on the spare cannot explain the caps on the live pair.':
    'Both low-level challenges struck the same stops as the event. The live range cannot distinguish these two known inputs.';
  const decisive=lamp?'The flash centers on both live pickups were '+first+' and '+second+' ms. Both cap midpoints agree with the lamp monitor.':
    copy?'The outpost print names the hut return as its source, and the lamp ticket names a spare. The fresh low marks pass, leaving the original heights unresolved.':
    'Inputs of 0.32 and 0.56 both came back as 0.82 North and 0.74 South. Both challenges exceeded the 0.02 allowance on each live path.';
  return {checks:[out,clock,service,health],finding,decisive};
}
