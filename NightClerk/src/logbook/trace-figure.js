import {html} from '../desk/format.js';

const width=600,height=48;
export function elapsedTicks(durationMs) {
  if(!Number.isFinite(durationMs) || durationMs<0) throw new RangeError('Invalid capture duration');
  if(durationMs===0) return [0];
  // Round the quarter-span up to one significant digit. Leave enough room
  // for the exact ending time when the last interval is shorter than a step.
  const quarter=durationMs/4,unit=10**Math.floor(Math.log10(quarter));
  const step=Math.ceil(quarter/unit)*unit;
  const ticks=[0];
  for(let i=1;i<=3;i++) {
    const time=Number((i*step).toPrecision(12));
    if(durationMs-time>=durationMs/6) ticks.push(time);
  }
  return [...ticks,durationMs];
}

export const portableTraceStyle=`
.portable-trace .trace-chart{font:12px/1.3 ui-monospace,monospace;color:#263b3b;margin-bottom:.45rem}
.trace-chart .axis-heading{font-weight:650}
.trace-chart .strip-name{margin:.4rem 0 .28rem 2rem;font-weight:650;overflow-wrap:anywhere}
.trace-chart .strip-row,.trace-chart .time-row{display:grid;grid-template-columns:2rem minmax(0,1fr) 1.35rem}
.trace-chart .level-marks{position:relative}
.level-marks span{position:absolute;right:.38rem;transform:translateY(-50%)}
.trace-chart svg{display:block;width:100%;height:48px;background:#f5f7f3;overflow:visible}
.trace-chart .trace-grid{stroke:#76847d;stroke-width:.8;fill:none;vector-effect:non-scaling-stroke}
.trace-chart .signal{stroke-width:1.6;fill:none;stroke-linejoin:round;stroke-linecap:round;vector-effect:non-scaling-stroke}
.trace-chart .lane-a{stroke:#195654}.trace-chart .lane-b{stroke:#78451c}
.trace-chart .time-marks{position:relative;grid-column:2;height:1.55em}
.time-marks span{position:absolute;top:.18em;transform:translateX(-50%)}
.trace-chart .time-heading{margin-left:2rem}
@media screen and (forced-colors:active){
  .portable-trace .trace-chart{color:CanvasText}
  .trace-chart svg{forced-color-adjust:none;background:Canvas}
  .trace-chart .signal,.trace-chart .trace-grid{stroke:CanvasText}
  .trace-chart .trace-grid{opacity:.55}
}
@media print{
  .portable-trace .trace-chart{font-size:8.5pt;color:black}
  .trace-chart .strip-name{margin-top:2pt;margin-bottom:2pt}
  .trace-chart svg{height:9mm;background:white}
  .portable-trace .trace-chart .signal{stroke:#182522}
}
`;

export function traceFigure(slip) {
  const times=elapsedTicks(slip.durationMs);
  const fraction=time=>slip.durationMs ? time/slip.durationMs : 0;
  const vertical=times.map(t=>'M'+width*fraction(t)+' 0v'+height).join(' ');
  const levelMarks='<div class="level-marks"><span style="top:0">1</span><span style="top:50%">0.5</span><span style="top:100%">0</span></div>';
  const strips=slip.channels.map((channel,i)=>{
    const count=channel.samples.length;
    const points=channel.samples.map((sample,j)=>{
      const x=slip.durationMs ? j/Math.max(1,count-1)*width : 0;
      return x+','+(1-sample)*height;
    }).join(' ');
    const lane=i?'b':'a';
    const signal='class="signal lane-'+lane+'"';
    // A one-point polyline has no painted segment. Its round cap marks t=0.
    const singleton=count===1?'<path '+signal+' d="M'+points+'l0 0"/>':'';
    return '<div class="strip-name">'+(i?'B':'A')+' · '+html(channel.label)+'</div><div class="strip-row">'+levelMarks+
      '<svg viewBox="0 0 '+width+' '+height+'" preserveAspectRatio="none" aria-hidden="true">'+
      '<path class="trace-grid" d="'+vertical+' M0 0h'+width+' M0 '+height+'h'+width+'"/>'+
      '<path class="trace-grid" stroke-dasharray="3 3" d="M0 '+height/2+'h'+width+'"/>'+
      '<polyline '+signal+' points="'+points+'"/>'+singleton+'</svg></div>';
  }).join('');
  const tickLabels=times.map(t=>'<span style="left:'+fraction(t)*100+'%">'+t+'</span>').join('');
  const channels=slip.channels.map((c,i)=>(i?'Lower B, ':'Upper A, ')+c.label+', '+c.samples.length+' samples').join('. ');
  const interior=times.slice(1,-1);
  const description=channels+'. Shared elapsed time from 0 to '+slip.durationMs+' milliseconds.'+
    (interior.length?' Intermediate guides at '+interior.join(', ')+' milliseconds.':'')+
    ' Relative amplitude from 0 to 1 on each strip, with a dashed line at 0.5.';
  return '<figure class="portable-trace"><div class="trace-chart" role="img" aria-label="'+html(description)+'">'+
    '<div class="axis-heading">Relative amplitude</div>'+strips+
    '<div class="time-row"><div class="time-marks">'+tickLabels+'</div></div><div class="axis-heading time-heading">Elapsed time (ms)</div></div>'+
    '<figcaption>'+html(slip.traceNote)+'</figcaption></figure>';
}
