/**
 * Closed, connected intervals on the native sample time grid at or above level.
 * A single recorded point has no measured duration beyond t=0.
 * @param {number[]} samples
 * @param {number} durationMs
 * @param {number} level
 * @returns {{entry:number,exit:number}[]}
 */
export function thresholdSpans(samples,durationMs,level) {
  if (!Number.isFinite(durationMs) || durationMs<0) throw new RangeError('Invalid capture duration');
  if (!Number.isFinite(level) || level<0 || level>1) throw new RangeError('Level must be between 0 and 1');
  if (!samples.every(Number.isFinite)) throw new RangeError('Invalid recorder sample');
  const last=samples.length-1;
  if (last<1 || durationMs===0) return samples.some(a=>a>=level) ? [{entry:0,exit:0}] : [];
  const spans=[];
  let entry=samples[0]>=level ? 0 : null;
  for (let i=1;i<=last;i++) {
    const left=samples[i-1], right=samples[i];
    if ((left>=level)===(right>=level)) continue;
    const crossing=(i-1+(level-left)/(right-left))/last*durationMs;
    if (right>=level) entry=crossing;
    else {
      spans.push({entry,exit:crossing});
      entry=null;
    }
  }
  if (entry!==null) spans.push({entry,exit:durationMs});
  return spans;
}
