function residualBands(result) {
  const x=n=>84+(n+result.max)*208/(2*result.max);
  const height=30+24*result.spans.length;
  const lines=result.spans.map((s,i)=>{
    const y=30+i*24;
    return '<g class="cb-band-row"><text x="0" y="'+(y+4)+'">'+s.label+'</text>'+
      '<path class="cb-guide" d="M84 '+y+'H292"/><rect class="cb-band-limit" x="'+x(-s.limit)+'" y="'+(y-7)+'" width="'+(x(s.limit)-x(-s.limit))+'" height="14"/>'+
      '<path class="cb-band-zero" d="M'+x(0)+' '+(y-9)+'v18"/>'+
      (s.error?'<path class="cb-band-error" d="M'+x(s.delta-s.error)+' '+(y-4)+'v8m0-4H'+x(s.delta+s.error)+'m0-4v8"/>':'')+
      '<circle class="cb-band-point" cx="'+x(s.delta)+'" cy="'+y+'" r="3"/></g>';
  }).join('');
  const legend=result.spans[0].error?'Shaded band = limit · Dot = measured difference · Whisker = clock error':'Shaded band = route limit · Dot = measured difference';
  return '<svg class="cb-bands" aria-hidden="true" viewBox="0 0 312 '+height+'"><text x="84" y="12">−'+result.max+'</text>'+
    '<text x="'+x(0)+'" y="12" text-anchor="middle">0</text><text x="305" y="12" text-anchor="end">+'+result.max+' ms</text>'+lines+'</svg><p>'+legend+'</p>';
}

function beatsGrid(record) {
  const tracks=[{name:'Beat',mark:n=>n},{name:'Input',mark:()=> '●'},
    {name:'Archive',mark:n=>record.missing.includes(n)?'—':'●'},{name:'Permit',mark:n=>record.permit.includes(n)?'×':'·'}];
  const grid=tracks.map(({name,mark})=>'<div class="cb-beat-row"><b>'+name+'</b>'+
    record.beats.map((_,i)=>'<span>'+mark(i+1)+'</span>').join('')+'</div>').join('');
  return '<div class="cb-beat-grid" aria-hidden="true">'+grid+'</div><p>● received · — missing · × permitted blank</p>';
}

export function comparisonPlate(result) {
  return '<figure class="cb-machine"><figcaption>'+result.heading+'</figcaption>'+
    (result.plate==='beats'?beatsGrid(result.record):residualBands(result))+
    result.details.map(line=>'<p>'+line+'</p>').join('')+'</figure>';
}
