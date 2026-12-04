const ms=value=>value+' ms';
const signed=value=>(value>0?'+':'')+value;
const values=items=>items.length?items.join(', '):'None';
const marks=items=>items.length?items.map(ms).join(' / '):'No marks';
const pathName=route=>route==='input'?'Shared hut input':'Isolated test load';
const beatList=items=>items.length?(items.length===1?'Beat ':'Beats ')+items.join(', '):'No beats';
const receipt=(id,label,instrument,value,result,title,columns,rows,plot=null)=>({
  id,label,instrument,value,result,exhibit:{title,columns,rows,plot}
});
const dots=(name,times)=>({name,times});
const bands=(name,windows)=>({name,windows});
const edgeRows=(a,b)=>['Rise','Fall'].map((label,i)=>[label,ms(a[i]),ms(b[i]),ms(Math.abs(a[i]-b[i]))]);

function clockForm(r,reason) {
  const sourceName={local:'Juniper pickup',relay:'Hut replay',empty:'Paper absent'}[r.source];
  const corrected=r.source==='local'?r.raw.map(t=>t-r.offset):[];
  const bounds=corrected.map((t,i)=>Math.abs(t-r.hut[i])+r.error);
  const definitelyOutside=corrected.some((t,i)=>Math.abs(t-r.hut[i])-r.error>r.limit);
  const compared=corrected.length
    ? 'Largest possible differences are '+bounds.map(ms).join(' and ')+'. The limit is '+r.limit+' ms at each mark.'
    : 'The outpost has no independently timed field pair for this packet.';
  const facts={
    bench:'Both punch times fall within 4 ms of the hut arrivals, and the ticket routes the key into the shared hut input.',
    field:compared+' Juniper recorded the pair on its own field input.',
    open:r.source==='local'?compared+(definitelyOutside
      ? ' Even the closest allowed timing misses the limit on at least one mark.'
      : ' The clock uncertainty allows a match, but also allows a separation beyond the limit. The comparison remains open.')
      :compared+(r.source==='relay'?' The relay can agree perfectly while repeating the same source.':' The empty carrier supplies no second observation.')
  };
  const handoverObservation=reason==='bench'
    ? 'The key was on the hut input. Its punches at '+marks(r.punch)+' fit the 4 ms allowance.'
    :corrected.length
      ? 'On Juniper’s own reel, the two worst-case timing differences were '+marks(bounds)+' against a '+ms(r.limit)+' limit.'
      :r.source==='relay'
        ? 'Juniper’s screen copied the hut stamps at '+marks(r.raw)+'. Both came from the same recorder.'
        : 'Juniper had no paper for the hut marks at '+marks(r.hut)+'.';
  return {
    title:'Two clocks at the saddle',
    entry:'The hut recorded two arrivals. Check which source Juniper kept, then use the clock transfer to compare any local stamps.',
    handoverObservation,
    traceNote:'Each hut head records two peaks, first at '+ms(r.hut[0])+' and again at '+ms(r.hut[1])+' from strip start. The first peak is taller on both heads.',
    checks:[
      receipt('outpost','Outpost packet','Juniper return',sourceName,
        'The carrier and the original stamp travel together. A screen replay keeps the hut stamps.',
        'Carrier receipt',['Input','Mark 1','Mark 2'],[[sourceName,...(r.raw.length?r.raw.map(ms):['—','—'])]]),
      receipt('clock','Clock transfer','Time bench',signed(r.offset)+' ms clock offset',
        'Offset means Juniper minus hut. Subtract it from each local outpost stamp. Add the timing error to the absolute difference. Both worst-case differences must be at most '+r.limit+' ms.',
        'Transfer worksheet',['Mark','Hut','Corrected','Error'],r.hut.map((t,i)=>[String(i+1),ms(t),corrected.length?ms(corrected[i]):'—','±'+ms(r.error)]),
        [dots('Hut',r.hut),dots('Local reel',corrected)]),
      receipt('service','Punch ticket','Service desk',pathName(r.serviceRoute),
        'The key can account for both hut marks when its output reached the shared input and both punches fall within 4 ms. Negative times precede the strip.',
        'Punch times · '+pathName(r.serviceRoute),['Mark','Hut','Key'],r.hut.map((t,i)=>[String(i+1),ms(t),ms(r.punch[i])])),
      receipt('health','Route check','Patch bay','Possible connections',
        'The punch ticket names the key route selected during this event. The patch bay shows where each connection can lead.',
        'Patch bay · possible routes',['Source and route','Destination'],[['Key on shared hut input','Both hut heads'],['Key on isolated load','Test load only'],['Juniper pickup','Local Juniper reel'],['Replay link','Juniper screen']])
    ],
    finding:reason==='bench'?'The desk matched the punch ticket to both detector marks.':reason==='field'?'Both stations retained the pair within the clock allowance.':'The transfer sheet leaves one unexplained hut packet.',
    decisive:facts[reason]
  };
}

function gateForm(r,reason) {
  const source={field:'Field input',reference:'Test reference',empty:'No paper'}[r.outpost];
  const localDiff=r.edges.map((t,i)=>Math.abs(t-r.hut[i]));
  const farDiff=r.returnEdges.map((t,i)=>Math.abs(t-r.hut[i]));
  const facts={
    bench:'The shared switch contact differs from the hut rise and fall by '+marks(localDiff)+'. Both are inside the '+r.limit+' ms edge limit.',
    field:'The distinct field strip differs by '+marks(farDiff)+' at its edges, within the '+r.fieldLimit+' ms field allowance. The service contact cannot account for the whole shelf.',
    open:'The contact is routed to '+pathName(r.serviceRoute).toLowerCase()+' with edge differences of '+marks(localDiff)+'. '+(farDiff.length?'Juniper’s field differences are '+marks(farDiff)+'.':'Juniper supplies no timed field shelf.')+' Neither record accounts for the full interval.'
  };
  return {
    title:'The held contact',
    handoverObservation:reason==='field'
      ? 'Juniper’s field edges landed '+marks(farDiff)+' from the hut edges, within '+ms(r.fieldLimit)+' at both ends.'
      : 'The switch went to the '+pathName(r.serviceRoute).toLowerCase()+'. Its edge differences were '+marks(localDiff)+' against an '+ms(r.limit)+' allowance.'+
        (reason==='open'?(farDiff.length?' Juniper’s edge differences were '+marks(farDiff)+' against '+ms(r.fieldLimit)+'.':' Juniper supplied no timed field record.'):''),
    entry:'A common latch rose, held and released. A bench contact and a field input can each hold it high. Compare the release as carefully as the rise.',
    traceNote:'The hut latch rises at '+ms(r.hut[0])+' and returns low at '+ms(r.hut[1])+'. Both heads read the same latch.',
    checks:[
      receipt('outpost','Outpost strip','Juniper return',source,
        'Juniper’s local clock has already been transferred to hut time. Only its field input can corroborate a shelf. The acceptance band, including readout and transfer error, is '+r.fieldLimit+' ms at each edge.',
        'Outpost edges',['Edge','Hut','Outpost'],['Rise','Fall'].map((n,i)=>[n,ms(r.hut[i]),r.returnEdges.length?ms(r.returnEdges[i]):'—']),
        [bands('Hut',[r.hut]),bands('Juniper',r.returnEdges.length?[r.returnEdges]:[])]),
      receipt('clock','Contact clock','Edge counter','4 ms samples',
        'The contact and hut loggers were compared on the same clock. The service allowance is '+r.limit+' ms inclusive at each edge. One edge can line up by chance.',
        'Edge ledger',['Edge','Hut','Switch','Diff.'],edgeRows(r.hut,r.edges)),
      receipt('service','Switch route','Service desk',pathName(r.serviceRoute),
        'A contact on the shared hut input can raise the latch. The isolated test load is outside that path. These are measured contact times, relative to strip start.',
        'Switch receipt',['Contact','Route','Time'],[['Closed',pathName(r.serviceRoute),ms(r.edges[0])],['Opened',pathName(r.serviceRoute),ms(r.edges[1])]]),
      receipt('health','Latch check','Bench return','Release verified',
        'Either connected input can hold the latch. A contact that starts more than '+r.limit+' ms after the hut rise or releases more than '+r.limit+' ms before the hut fall leaves part of the shelf unexplained. Both pens now return low.',
        'Post-event readback',['Check','Hut latch'],[['Drive applied','High'],['Last drive released','Low']])
    ],
    finding:reason==='bench'?'The day crew filed both edges with the switch card.':reason==='field'?'Juniper’s field strip retained the complete shelf.':'The crew kept the shelf for another comparison.',
    decisive:facts[reason]
  };
}

function counterForm(r,reason) {
  const all=r.beats.map((_,i)=>i+1);
  const retained=all.filter(i=>!r.missing.includes(i));
  const rounds=r.rounds.map((v,i)=>[String(i+1),v.sent,v.input,v.stored]);
  const fact='The strip lacks '+beatList(r.missing).toLowerCase()+'. The maintenance gate blanked '+beatList(r.permit).toLowerCase()+'.';
  const testNote=reason==='fault'?' Both complete inputs lost beats in storage.'
    :reason==='bench'?' The permitted beats account for every gap and both unmasked trials passed.'
    :r.rounds.some(v=>v.input<v.sent)?' At least one test batch arrived short at the independent tap. Two clean full-path trials are still missing.'
    :r.rounds.some(v=>v.stored<v.input)?' A live loss occurred without two successive failing batches.'
    :' Both live trials passed, but the gate ticket leaves at least one earlier gap unexplained.';
  return {
    title:'The absent beats',
    handoverObservation:'The archive missed '+beatList(r.missing).toLowerCase()+'. The gate ticket lists '+beatList(r.permit).toLowerCase()+'. The two live trials stored '+r.rounds.map(v=>v.stored+' of '+v.input+' received ('+v.sent+' sent)').join(' and ')+'.',
    entry:'A reference wheel drove a short train through the hut. The input tap and archive stored different counts. Find which losses have a gate ticket and whether the path is still dropping marks.',
    traceNote:'The input tap sees '+r.beats.length+' beats. The archive sees '+retained.length+'. Count beats from one at the left edge.',
    checks:[
      receipt('outpost','Input counter','Isolated input tap',r.beats.length+' input marks',
        'An independent counter sits ahead of the maintenance gate. The stored lane comes from the archive readback.',
        'Beat ledger',['Lane','Beat numbers'],[['Input',values(all)],['Archive',values(retained)]],
        [dots('Tap',r.beats),dots('Archive',retained.map(i=>r.beats[i-1]))]),
      receipt('clock','Beat clock','Wheel timing','100 ms separation',
        'The same clock numbers the two lanes. Beat one begins at '+ms(r.beats[0])+'. A gate blank removes its mark but keeps its numbered time slot.',
        'Time register',['Beat','First','Last'],[['Input train',ms(r.beats[0]),ms(r.beats.at(-1))]]),
      receipt('service','Gate ticket','Maintenance return',beatList(r.permit),
        'The contact logger records each beat actually blanked by the scheduled gate. A routine filing requires the whole missing set to match this list and both live trials to pass.',
        'Contact receipt',['Missing from archive','Blanked by gate'],[[values(r.missing),values(r.permit)]]),
      receipt('health','Live batches','Independent test jack','Two unmasked batches',
        'Each batch bypasses the maintenance gate. Two successive complete inputs with fewer beats in storage confirm a continuing archive fault. A short input batch cannot verify the full path.',
        'Live test receipt',['Trial','Sent','Tap','Stored'],rounds)
    ],
    finding:reason==='bench'?'The gate receipt accounts for the missing beats and the live path passes.':reason==='fault'?'Fresh input batches keep losing beats between the tap and storage.':'The bench kept the gap open for daylight tracing.',
    decisive:fact+' Live tap/stored counts were '+r.rounds.map(v=>v.input+'/'+v.stored+' of '+v.sent+' sent').join(' and ')+'.'+testNote
  };
}

function gainForm(r,reason) {
  const expect=r.signal*r.south;
  const residuals=r.checks.map(row=>row.stored-row.meter*r.south);
  return {
    title:'The range card',
    entry:'A known two-level reference was applied to both heads. Use each pen’s range setting to convert the full input voltage into recorder divisions, then compare it with the second mark.',
    handoverObservation:'At '+r.signal+' mV, South should read '+expect+' div, within ±'+r.limit+' div. It recorded '+r.peak+' div on the slip and '+r.checks.map(v=>v.stored+' div').join(' and ')+' on the repeats.',
    traceNote:'The first mark is the half-height reference. The second is full height. One recorder division is 1% of full scale. Read the second peak against the range card.',
    checks:[
      receipt('outpost','Tap meter','Independent meter',r.signal+' mV full input',
        'The isolated meter reads the input at the head connector. The first pulse has half the voltage of the second. Use the second mark for the range check.',
        'Input certificate',['Pulse','At connector'],[['First',r.signal/2+' mV'],['Second',r.signal+' mV']]),
      receipt('clock','Range card','Bench calibration',r.south+' div/mV on South',
        'Multiply the metered voltage by the range setting to get the expected height. The station accepts a difference of at most '+r.limit+' recorder divisions, inclusive.',
        'Range card',['Head','Divisions per mV','Allowance'],[['North',r.north,'±'+r.limit+' div'],['South',r.south,'±'+r.limit+' div']]),
      receipt('service','Reference ticket','Injection desk','Two-level test packet',
        'The key recorded both reference inputs and their pulse times. If the full-height mark and both repeats fall inside the range allowance, this is the expected test packet.',
        'Full mark readback',['Head','Input','Stored height'],[['North',r.signal+' mV',r.signal*r.north+' div'],['South',r.signal+' mV',r.peak+' div']]),
      receipt('health','Range repeats','Test bench','Two fresh full inputs',
        'The meter checked the input independently on both repeat shots. Two consecutive South readings outside its range allowance confirm a current fault. A single miss goes to daylight review.',
        'Return slip',['Shot','Measured input','South stored'],r.checks.map((row,i)=>[String(i+1),row.meter+' mV',row.stored+' div']))
    ],
    finding:reason==='bench'?'The pulse heights fit the signed range card.':reason==='fault'?'The South readback misses its calibration on two fresh measured inputs.':'The South range check has an intermittent or unconfirmed discrepancy.',
    decisive:'At '+r.signal+' mV the South range predicts '+expect+' div. Its slip error was '+signed(r.peak-expect)+' div, followed by repeat errors of '+residuals.map(signed).join(' and ')+' div. The permissible difference is ±'+r.limit+' div.'
  };
}

function coverageForm(r,reason) {
  const source=r.wire==='field'?'Juniper field sampler':'Hut replay link';
  const covered=r.hut.map(t=>r.windows.some(([lo,hi])=>lo<=t-r.error && hi>=t+r.error));
  const bound=r.retained.length===2?r.retained.map((t,i)=>Math.abs(r.hut[i]-t)+r.error):[];
  const missingWitness=r.wire==='relay'?' The replay can copy a packet even while Juniper’s field gate is closed.'
    :!covered.every(Boolean)?' The uncovered part of the timing bracket has no field exposure.'
    :r.retained.length!==2?' The sampler did not retain a complete field pair.'
    :' At least one mark could lie beyond the accepted timing limit.';
  return {
    title:'Between the apertures',
    handoverObservation:reason==='bench'
      ? 'The key was on the shared hut input. Its punches at '+marks(r.punch)+' matched both recorded peaks within 4 ms.'
      :source+' retained '+r.retained.length+(r.retained.length===1?' mark. ':' marks. ')+covered.filter(Boolean).length+' of the two timing intervals had full field exposure.'+
        (r.wire==='relay'?' The copied stamps came from the hut.':bound.length?' Worst-case differences were '+marks(bound)+' against '+ms(r.limit)+'.':''),
    entry:'The outpost sampled the field through two short time windows. Check whether it could see the entire timing interval around each of the hut’s two marks.',
    traceNote:'The hut peaks are at '+marks(r.hut)+'. Each needs its own comparison window.',
    checks:[
      receipt('outpost','Sampler return','Juniper aperture',source,
        'These are the marks the selected source retained. A field mark can be acquired only while its aperture is open. The replay link copies the hut marks directly.',
        'Retained marks',['Source','Stamp positions'],[[source,marks(r.retained)]],
        [bands('Open',r.windows),dots('Marks',r.retained)]),
      receipt('clock','Exposure clock','Timing rack','±'+r.error+' ms alignment',
        'The stamps are in hut time. For full coverage, each interval from hut time minus error to hut time plus error must fit inside one open aperture, edges included. Each absolute mark difference plus error must be at most '+r.limit+' ms.',
        'Coverage register',['Hut mark','Required interval','Open aperture'],r.hut.map((t,i)=>[ms(t),(t-r.error)+'–'+(t+r.error)+' ms',r.windows[i].join('–')+' ms']),
        [bands('Open',r.windows),bands('Needed',r.hut.map(t=>[t-r.error,t+r.error]))]),
      receipt('service','Key sheet','Service desk',pathName(r.serviceRoute),
        'The key can account for a packet if it reached the shared hut input and both punches match within 4 ms. A test on the isolated load stays outside that input.',
        'Key ticket',['Mark','Hut','Key'],r.hut.map((t,i)=>[String(i+1),ms(t),ms(r.punch[i])])),
      receipt('health','Field path','Local sampler','Aperture cycle checked',
        'The aperture times show when the field sampler could record. If an aperture overlaps only part of a required interval, that part had exposure and the rest went unobserved. Both gates have resumed their normal cycle.',
        'Readback',['Gate','Opened at','Closed at'],r.windows.map(([lo,hi],i)=>[String(i+1),ms(lo),ms(hi)]))
    ],
    finding:reason==='bench'?'The local key sheet accounts for both hut peaks.':reason==='field'?'The local field sampler held both comparison windows and retained the pair.':'The aperture register leaves the hut packet open.',
    decisive:reason==='bench'?'Both key punches match the hut peaks on the shared input.':source+'. '+covered.filter(Boolean).length+' of 2 required intervals fit fully inside the apertures. '+r.retained.length+' marks were retained.'+(bound.length && r.wire==='field'?' Worst-case differences are '+marks(bound)+' against the '+r.limit+' ms limit.':'')+(reason==='open'?missingWitness:'')
  };
}

export const formFor=(r,reason)=>({clock:clockForm,gate:gateForm,counter:counterForm,gain:gainForm,coverage:coverageForm})[r.kind](r,reason);
