import {codeOf,identify} from '../roster/identity.js';

/** Each channel retains its own native time grid, including a single sample at zero. */
export function sampleCsv({channels,durationMs}) {
  if(!Number.isFinite(durationMs) || durationMs<0) throw new RangeError('Invalid capture duration');
  const lines=['channel,sample_index,sample_count,capture_duration_ms,relative_time_ms,normalized_amplitude'];
  channels.forEach(({samples},lane)=>{
    const channel=lane===0?'A':'B';
    const count=samples.length;
    samples.forEach((amplitude,index)=>{
      if(!Number.isFinite(amplitude)) throw new RangeError('Invalid recorder sample');
      const time=index/Math.max(1,count-1)*durationMs;
      lines.push([channel,index,count,durationMs,time,Object.is(amplitude,-0)?'-0':amplitude].join(','));
    });
  });
  return lines.join('\n')+'\n';
}

/** The public filename identifies the artificial capture while keeping the CSV rectangular. */
export function sampleLink(slip,nightCode='',{tabStop=false}={}) {
  const night=identify(nightCode);
  const localTime=/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(slip.time)?slip.time.replace(':',''):'capture';
  const filename=['sable-ridge','synthetic',night?codeOf(night):'',localTime].filter(Boolean).join('-')+'.csv';
  // The fixed header, lane letters and finite numbers need only LF escaping in a data URL.
  const data=sampleCsv(slip).replaceAll('\n','%0A');
  return '<a'+(tabStop?' tabindex="0"':'')+' style="color:inherit;display:inline-block;padding:.65rem 0" download="'+filename+'" href="data:text/csv;charset=utf-8,'+data+'">Download trace samples (CSV)</a>';
}
