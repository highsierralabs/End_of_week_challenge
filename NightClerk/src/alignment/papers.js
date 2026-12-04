// Inputs are the issued ticket or the opened reading. These adapters never
// receive judgment fields, another reading, or the underlying instrument model.
export function witnessPaper(ticket) {
  if(!ticket?.marks.length) return null;
  if(ticket.form==='timed') {
    const half=ticket.divisionMs/2;
    return {
      name:'Juniper original reel',
      note:'Separate local paper, read to the nearest '+ticket.divisionMs+' ms. Each shaded band spans ±'+half+' ms.',
      marks:ticket.marks.map(({paperMs},i)=>({
        label:'Mark '+(i+1)+' · '+paperMs+' ± '+half+' ms',lo:paperMs-half,hi:paperMs+half,kind:'band'
      }))
    };
  }
  if(ticket.form==='relay') return {
    name:'Juniper relay copy',
    note:'The screen repeats the hut feed on the hut clock. Lines follow the copied samples. Listed times are rounded to 1 ms.',
    marks:ticket.marks.map(({displayMs},i)=>({
      label:'Copy '+(i+1)+' · '+Math.round(displayMs)+' ms',lo:displayMs,hi:displayMs,kind:'point'
    }))
  };
  return null;
}

function ms(cell) {
  return typeof cell==='string' && /^-?\d+(?:\.\d+)? ms$/.test(cell) ? Number(cell.slice(0,-3)) : NaN;
}

export function registerPaper(reading) {
  const paper=reading?.exhibit;
  if(!paper) return null;
  // Match known issued forms; millisecond columns on an unrelated form
  // may be durations, offsets, or stamps from an untransferred clock.
  if(reading.id==='outpost' && paper.title==='Carrier receipt' && reading.value==='Hut replay') {
    const marks=paper.rows[0].slice(1).map((cell,i)=>({label:'Copy '+(i+1)+' · '+cell,lo:ms(cell),hi:ms(cell),kind:'point'}));
    if(marks.length && marks.every(m=>Number.isFinite(m.lo))) return {
      name:'Juniper relay copy',note:'The outpost screen repeats the hut stamps. Lines show the recorded millisecond positions from the carrier receipt.',marks
    };
  }
  if(reading.id==='clock' && paper.title==='Transfer worksheet') {
    const marks=paper.rows.map(([label,,corrected,error])=>{
      const t=ms(corrected),e=ms(String(error).replace(/^±/,''));
      return {label:'Mark '+label+' · '+corrected+' '+error,lo:t-e,hi:t+e,kind:'band'};
    });
    if(marks.length && marks.every(m=>Number.isFinite(m.lo) && Number.isFinite(m.hi) && m.lo<=m.hi))
      return {name:'Transferred Juniper reel',note:'Separate local reel, corrected to hut time. Each band includes the worksheet’s timing error.',marks};
  }
  if(reading.id==='outpost' && paper.title==='Outpost edges' && reading.value==='Field input') {
    const [lo,hi]=paper.rows.map(row=>ms(row[2]));
    if(Number.isFinite(lo) && Number.isFinite(hi) && lo<=hi) return {
      name:'Juniper field shelf',note:'Separate field input. The outpost clock has been transferred to hut time. The bar joins the two reported edges.',
      marks:[{label:'Field shelf · '+lo+'–'+hi+' ms',lo,hi,kind:'window'}]
    };
  }
  if(reading.id==='clock' && paper.title==='Coverage register') {
    const marks=[];
    for(const lane of paper.plot) {
      if(lane.name!=='Open' && lane.name!=='Needed') return null;
      const needed=lane.name==='Needed';
      for(const [lo,hi] of lane.windows) {
        if(!Number.isFinite(lo) || !Number.isFinite(hi) || lo>hi) return null;
        marks.push({label:(needed?'Required interval':'Open aperture')+' · '+lo+'–'+hi+' ms',lo,hi,kind:needed?'required':'window'});
      }
    }
    if(marks.length) return {
      name:'Exposure clock register',note:'Both rows use hut time. Solid upper bars show open apertures. Dashed lower bars show the required timing intervals.',marks
    };
  }
  if(reading.id==='service' && paper.title.startsWith('Punch times · ')) {
    const marks=paper.rows.map(([label,,cell])=>({label:'Punch '+label+' · '+cell,lo:ms(cell),hi:ms(cell),kind:'point'}));
    if(marks.length && marks.every(m=>Number.isFinite(m.lo))) return {
      name:'Key punch ticket',note:reading.value+'. Lines show the ticket’s punch stamps in hut time. Negative stamps precede the strip.',marks
    };
  }
  return null;
}

/** Visible interval as fractions of the current plot, retaining true off-strip positions. */
export function placeMark(mark,start,end) {
  if(mark.hi<start) return {location:'before window'};
  if(mark.lo>end) return {location:'after window'};
  return {location:(mark.lo<start || mark.hi>end)?'partly in window':'in window',
    left:(Math.max(start,mark.lo)-start)/(end-start),right:(Math.min(end,mark.hi)-start)/(end-start)};
}
