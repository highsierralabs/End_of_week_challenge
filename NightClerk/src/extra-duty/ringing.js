import {reading} from './record.js';

export const ringingKeys=['tap-hammer','late-bell','loose-damper'];

export function ringingPapers(key,{crest,period}) {
  const hammer=key==='tap-hammer',late=key==='late-bell';
  const out=late?reading('outpost','A later bell','Juniper’s original local reel also carries a fading swing. The first crest is marked separately from the interval between crests.',
    'Juniper ring ticket',['Pickup','First crest (ms)','Period (ms)'],[['Local field pickup',crest+2*period,period]]):
    reading('outpost','Quiet pier reel','The battery pen on the separate Juniper pier ran through the captured interval. Its paper has no swinging train.',
      'Juniper pier ticket',['Pickup','Coverage (ms)','Swing trains'],[['Local field pickup','0–1200',0]]);
  const clock=reading('clock',late?'Clock tie within 4 ms':hammer?'Hammer contact marked':'Hut crest marks',
    late?'The two clocks were checked on both sides of the train. Their residual error is at most 4 ms. Compare first crests within 12 ms including that error; matching periods alone cannot align the starts.':
      'The crest picker stamped the initial high point and the next two positive crests. The bench contact uses the same clock as the hut picker.',
    'Hut crest stamps',['Positive crest','Time (ms)'],[[1,crest],[2,crest+period],[3,crest+2*period]]);
  const service=hammer?reading('service','Tap shoe against the hut rack','The rack checkout used a spring hammer. Its shoe stayed against the shared mounting plate. The contact recorder marked first loading. A pickup on the shoe stamped its first crest and measured the rebound period.',
    'Rack tap ticket',['Shoe position','Contact (ms)','First crest (ms)','Period (ms)'],[['Against shared mounting plate',crest-period/4,crest,period]]):
    reading('service',late?'Shoes parked at both huts':'Tap shoe uncoupled',
      late?'Each station signed its tap shoe back into its felt rest. Neither crew ran a rack checkout during the two trains.':
      'The checkout shoe was in its felt rest throughout the captured train. The two live pickups stayed on the ordinary signal path.',
      'Tap shoe return',['Station','Shoe at event'],late?[['Hut','Felt rest'],['Juniper','Felt rest']]:[['Hut','Felt rest']]);
  const failed=!hammer&&!late;
  const health=reading('health',failed?'Two pulses still swinging':'Both pulses settle',
    'The bench disconnected the field heads and applied two fresh impulses through the live damping stage. At 160 ms after each impulse, departure from the resting level must be at most 0.05 of full scale. Two misses verify a continuing fault.',
    'Settling slips',['Impulse','Delay (ms)','Departure','Limit'],[[1,160,failed ? .13 : .02,.05],[2,160,failed ? .11 : .03,.05]]);
  const finding=hammer?'The loaded tap shoe recorded the same start and rebound interval as the hut strip. Both bench impulses settled in time.':
    late?'Juniper’s reel has the same cadence, but its first crest arrives two full cycles later. There is no independent match for the start of the hut train.':
    'The live damping stage rang beyond its allowance twice with the field heads disconnected. The current readout needs attention.';
  const decisive=hammer?'The spring hammer contacted the shared hut plate at '+(crest-period/4)+' ms. Its shoe reached its first crest at '+crest+' ms and rebounded every '+period+' ms.':
    late?'The hut first crest is '+crest+' ms; Juniper’s is '+(crest+2*period)+' ms. Even allowing 4 ms of clock error, the starts lie outside the 12 ms window.':
    'After two fresh test impulses the live stage was still 0.13 and 0.11 away from rest at 160 ms. The allowed departure is 0.05 on each test.';
  return {checks:[out,clock,service,health],finding,decisive};
}
