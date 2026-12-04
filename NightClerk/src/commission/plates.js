function paperRuler(result) {
  const {record,card}=result;
  const x=mm=>16+8*(mm-10);
  const ticks=Array.from({length:36},(_,i)=>{
    const mm=10+i,major=mm%5===0;
    return '<path d="M'+x(mm)+' 78v'+(major?7:3)+'"/>'+(major?'<text x="'+x(mm)+'" y="99">'+mm+'</text>':'');
  }).join('');
  const punches=(values,y,kind)=>values.map(mm=>{
    const cx=x(mm);
    return kind==='card'?'<path class="cb-card-punch" d="M'+(cx-4)+' '+(y-6)+'h8l-4 8z"/>':
      '<circle class="cb-wheel-punch" cx="'+cx+'" cy="'+y+'" r="3.5"/>';
  }).join('');
  return '<figure class="cb-machine cb-paper"><figcaption>Capstan ruler <small>Position in mm</small></figcaption>'+
    '<svg viewBox="0 0 312 106" aria-hidden="true"><rect class="cb-reel" x="5" y="4" width="302" height="97" rx="4"/>'+
    '<text class="cb-rail-name" x="16" y="18">DRIVE CARD</text><path class="cb-guide" d="M16 28H296"/>'+punches(card,28,'card')+
    '<text class="cb-rail-name" x="16" y="53">WHEEL PUNCH</text><path class="cb-guide" d="M16 63H296"/>'+punches(record.positions,63,'wheel')+
    '<g class="cb-scale"><path d="M16 78H296"/>'+ticks+'</g></svg>'+
    '<p>Start, gear change, stop <b>'+record.times.join(' / ')+' ms</b></p>'+
    '<p>Card <b>'+card.join(' / ')+' mm</b> · Wheel <b>'+record.positions.join(' / ')+' mm</b></p></figure>';
}

function frameDrawer(result) {
  const {record,slots}=result;
  const next=(record.newest+1)%record.capacity;
  const request=record.requests[0],address=request%record.capacity,returned=record.returns[0];
  const layout=[[150,27],[248,81],[150,135],[52,81]];
  const cells=slots.map((frame,i)=>{
    const [x,y]=layout[i];
    const mark=i===next?' cb-next-bay':i===address?' cb-pulled-bay':frame===returned?' cb-stray-bay':'';
    return '<g class="cb-bay'+mark+'"><rect x="'+(x-38)+'" y="'+(y-22)+'" width="76" height="44" rx="5"/>'+
      '<text x="'+x+'" y="'+(y-6)+'">SLOT '+i+'</text><text class="cb-serial" x="'+x+'" y="'+(y+13)+'">'+frame+'</text></g>';
  }).join('');
  const ordered=Array.from({length:record.capacity},(_,i)=>record.newest-record.capacity+1+i);
  const arrows=[-45,45,135,225].map(degrees=>{
    const angle=degrees*Math.PI/180;
    const x=150+99*Math.cos(angle),y=81+55*Math.sin(angle);
    const heading=Math.atan2(55*Math.cos(angle),-99*Math.sin(angle))*180/Math.PI;
    return '<path class="cb-direction" transform="translate('+x+' '+y+') rotate('+heading+')" d="m5 0-9-3v6z"/>';
  }).join('');
  return '<figure class="cb-machine cb-ring"><figcaption>Frozen drawer <small>Clockwise writes</small></figcaption>'+
    '<svg viewBox="0 0 300 162" aria-hidden="true"><ellipse class="cb-guide" cx="150" cy="81" rx="99" ry="55"/>'+
    arrows+cells+
    '<text class="cb-hub" x="150" y="76">NEXT WRITE</text><text class="cb-head" x="150" y="95">'+(record.newest+1)+' → S'+next+'</text></svg>'+
    '<p>Last lap <b>'+ordered.map(frame=>frame+' → S'+frame%record.capacity).join(' · ')+'</b></p>'+
    '<p>First pull <b>'+request+' → S'+address+'</b> · Resident <b>'+slots[address]+'</b> · Returned <b>'+returned+'</b></p>'+
    '<p>Next write after release <b>frame '+(record.newest+1)+' → slot '+next+'</b></p></figure>';
}

export function machinePlate(result) {
  return result.machine==='paper'?paperRuler(result):frameDrawer(result);
}
