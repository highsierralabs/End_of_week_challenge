import {makeNight} from '../cases.js';
import {makeComparisonNight,comparisonReply} from '../comparison/comparison.js';
import {crewReply} from '../day-crew/reply.js';
import {makeReliefNight,reliefReply} from '../relief/relief.js';

export function drawSlips(shift) {
  if(shift.edition==='relief') return makeReliefNight(shift.seed);
  if(shift.edition==='comparison') return makeComparisonNight(shift.seed);
  return makeNight(shift.seed);
}

export function replyFor(slip,call) {
  if(slip.relief) return reliefReply(slip,call);
  return slip.comparison?comparisonReply(slip,call):crewReply(slip,call);
}
