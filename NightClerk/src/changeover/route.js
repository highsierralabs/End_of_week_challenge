import {randomSource,validSeed} from '../core.js';

export const stageNames=['Taking the keys','A space for Len’s signature','The splice','A stamp on fresh paper','Relief at the window'];
const integer=(r,min,max)=>min+Math.floor(r()*(max-min+1));
const pick=(r,items)=>items[integer(r,0,items.length-1)];
const other=source=>source==='Juniper pickup'?'Hut replay':'Juniper pickup';
const pad=value=>String(value).padStart(2,'0');
const rollName=n=>'J-'+n;
export function stationTime(minute) {
  const within=(minute+1440)%1440;
  return pad(Math.floor(within/60))+':'+pad(within%60);
}

function initialState(r) {
  return {
    source:pick(r,['Juniper pickup','Hut replay']),
    roll:integer(r,12,34),mounted:true,log:[],staleArchive:false,
    archiveDrawer:pick(r,['west','east']),offset:pick(r,[-44,-28,-20,24,32,48])
  };
}
function add(state,at,entry) {state.log.push({time:stationTime(at),entry});}
function transfer(state,at,to,action,actor) {
  add(state,at,actor+' entered a request for '+to+' on the patch card.');
  if(action==='signed') {
    state.source=to;
    add(state,at+5,'Selector sealed on '+to+'. '+actor+' moved the plug and Len countersigned at the hut.');
  } else {
    const status=action==='held'?'Held for a second signature.':'Request withdrawn.';
    add(state,at+5,status+' The seal on the running selector stayed intact.');
  }
}
function prepareStage(state,slot,stamp,r) {
  if(state.staleArchive) {
    state.archiveDrawer=state.archiveDrawer==='west'?'east':'west';
    add(state,stamp-31,'At the scheduled bench round Len replaced the continuous archive with the '+state.archiveDrawer+' drawer. Four new lamp marks reached it from the independent tap.');
    state.staleArchive=false;
  }
  switch(slot) {
    case 0:
      add(state,stamp-22,'Selector sealed on '+state.source+'. Inez took over the Juniper keys and read the plug tag back to Len.');
      add(state,stamp-16,'Roll '+rollName(state.roll)+' mounted. Inez clipped its starting edge into the blue courier book.');
      break;
    case 1:
      transfer(state,stamp-15,other(state.source),pick(r,['signed','signed','held','withdrawn']),'Inez');
      break;
    case 2:
      add(state,stamp-14,'Roll '+rollName(state.roll)+' lifted. Inez set the used roll in its tin. The pickup selector remained sealed.');
      state.roll++;
      state.mounted=r()<0.53;
      if(state.mounted) add(state,stamp-5,'Roll '+rollName(state.roll)+' mounted. Len saw the spool turning on the local drive contact.');
      else add(state,stamp-4,'Paper bed empty. Inez tagged the loose replacement leader and clipped the empty-bed carbon into the blue book.');
      break;
    case 3:
      if(!state.mounted) {
        state.mounted=true;
        add(state,stamp-24,'Roll '+rollName(state.roll)+' mounted. Inez tied the new leader to the drum and retained the first local drive tick.');
      }
      if(state.source==='Hut replay') transfer(state,stamp-14,'Juniper pickup',pick(r,['signed','signed','held']),'Inez');
      else add(state,stamp-12,'Inez compared the existing plug seal with the blue book. Len signed the paper drive acceptance without moving the selector.');
      add(state,stamp-3,'Acceptance slip for '+rollName(state.roll)+' stamped. It certifies paper travel on the drive only.');
      break;
    case 4:
      add(state,stamp-19,'Sol took the blue book from Inez at the east window. They counted the retained rolls together.');
      if(r()<0.48) transfer(state,stamp-13,other(state.source),pick(r,['signed','held','withdrawn']),'Sol');
      else add(state,stamp-7,'Sol retained the existing selector seal and the running roll. Only the name on the duty line changed.');
      break;
  }
}

const markCounts=[2,3,2,4,3];
function measure(state,slot,r) {
  const count=markCounts[slot];
  const marks=[4*integer(r,35,70)];
  while(marks.length<count) marks.push(marks.at(-1)+4*integer(r,50,82));
  const servicePath=pick(r,['Both hut heads','Both hut heads','Isolated spare','Socket sealed']);
  const keyShift=pick(r,[0,0,-1800]);
  const key=servicePath==='Socket sealed'?[]:marks.map(t=>t+keyShift);
  const inputMatched=servicePath==='Both hut heads' && keyShift===0;
  const guards=state.mounted?pick(r,['Both','Both','Both','Both','Opening only']):'No paper';
  let paper=null;
  if(state.mounted) {
    if(state.source==='Hut replay') paper=[...marks];
    else {
      // A common test enters only the hut. The field reel can still contain
      // unrelated background marks or an uninterrupted quiet interval.
      const response=inputMatched?pick(r,['quiet','stray']):pick(r,['near','near','near','quiet','stray','partial']);
      const displacement=response==='stray'?pick(r,[-72,12,48,84]):pick(r,[-8,-4,0,4,8]);
      const observations=response==='quiet'?[]:response==='partial'?marks.slice(0,-1):marks;
      paper=observations.map(t=>t+state.offset+displacement);
    }
  }
  const auditFault=r()<0.12;
  const tests=[0,1].map(()=>({sent:4,tap:4,archive:auditFault?pick(r,[1,2,3]):4}));
  state.staleArchive=auditFault;
  return {
    marks,servicePath,key,source:state.source,paper,guards,offset:state.offset,
    uncertainty:4,limit:12,tests,roll:state.mounted?rollName(state.roll):null,
    archiveDrawer:state.archiveDrawer,polarity:slot===2?'Down':'Up'
  };
}

export function buildChangeoverRecords(seed) {
  if(!validSeed(seed)) throw new RangeError('Juniper changeover requires an unsigned 32-bit seed.');
  const random=randomSource((seed^0x81b39e6d)>>>0);
  const state=initialState(random);
  return stageNames.map((_,slot)=>{
    const minute=1200+slot*120+integer(random,18,52);
    prepareStage(state,slot,minute,random);
    const data=measure(state,slot,random);
    return {...data,slot,time:stationTime(minute),log:state.log.map(event=>({...event}))};
  });
}

export function infer(record) {
  if(record.tests.every(test=>test.tap===test.sent && test.archive<test.tap)) return 'fault';
  if(record.servicePath==='Both hut heads' && record.key.length===record.marks.length
    && record.key.every((t,i)=>Math.abs(t-record.marks[i])<=4)) return 'test';
  if(record.source==='Juniper pickup' && record.paper && record.guards==='Both'
    && record.paper.length===record.marks.length && record.paper.every((raw,i)=>
      Math.abs(raw-record.offset-record.marks[i])+record.uncertainty<=record.limit)) return 'field';
  return 'open';
}
