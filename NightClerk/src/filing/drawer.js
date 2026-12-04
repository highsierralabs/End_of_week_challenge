import {findSigned,signedEntries} from './slips.js';
import {prepareDebrief} from './debrief.js';
import {ORDERS,SHIFT_SIZE} from '../core.js';

function element(tag,text) {
  const el=document.createElement(tag);
  el.textContent=text;
  return el;
}

function signedRow(entry) {
  const row=document.createElement('li');
  const detail=document.createElement('details');
  const summary=document.createElement('summary');
  summary.append(element('strong',entry.title),element('small',entry.code+' · Slip '+entry.number+' · '+entry.time));
  detail.append(summary,element('p','Signed call · '+entry.call));
  if(entry.note) {
    const note=element('blockquote',entry.note);
    detail.append(note);
  }
  for(const cited of [true,false]) {
    const names=entry.opened.filter(item=>item.cited===cited).map(item=>item.name);
    if(names.length) detail.append(element('p',(cited?'Cited · ':'Read · ')+names.join(', ')));
  }
  row.append(detail);
  return row;
}

function crewRow(entry,savedDate) {
  const row=document.createElement('li');
  row.append(element('h4',entry.title),
    element('p',entry.code+' · Slip '+entry.number+' · '+entry.time+' station time'),
    element('small','Saved '+savedDate.format(new Date(entry.updated))),
    element('p',entry.evidence),element('blockquote',entry.reply.note),
    element('cite',entry.reply.author));
  return row;
}

function mountDebrief(root,source) {
  if(!source) return;
  const detail=document.createElement('details');
  detail.className='filing-debrief';
  detail.append(element('summary','Compare calls across nights'));
  root.append(detail);
  detail.addEventListener('toggle',()=>{
    if(!detail.open || detail.querySelector('table')) return;
    const cells=source.readCells();
    const savedDate=new Intl.DateTimeFormat(undefined,{year:'numeric',month:'short',day:'numeric'});
    const table=document.createElement('table');
    table.createCaption().textContent=source.nightCount+' completed nights · '+source.nightCount*SHIFT_SIZE+' slips';
    const crewColumns=document.createElement('colgroup');
    crewColumns.span=ORDERS.length;
    table.append(document.createElement('colgroup'),crewColumns);
    const head=table.createTHead();
    const axes=head.insertRow();
    const clerk=element('th','Your call');
    clerk.rowSpan=2;clerk.scope='col';
    const crew=element('th','Day crew');
    crew.colSpan=ORDERS.length;crew.scope='colgroup';
    axes.append(clerk,crew);
    const columns=head.insertRow();
    for(const order of ORDERS) {
      const label=element('th',order.short);
      label.scope='col';columns.append(label);
    }
    const body=table.createTBody();
    const status=element('p','Choose a count to read its slips.');
    status.setAttribute('role','status');
    const list=document.createElement('ul');
    list.id='filing-call-results';
    const buttons=[];
    for(const from of ORDERS) {
      const row=body.insertRow();
      const label=element('th',from.short);
      label.scope='row';row.append(label);
      for(const to of ORDERS) {
        const entries=cells[from.id][to.id];
        const cell=row.insertCell();
        if(!entries.length) {cell.textContent='0';continue;}
        const button=element('button',String(entries.length));
        button.type='button';
        const pair='Your call '+from.short+' · Day crew '+to.short;
        const summary=entries.length+(entries.length===1?' slip':' slips')+' · '+pair;
        button.setAttribute('aria-label',summary);
        button.setAttribute('aria-pressed','false');
        button.setAttribute('aria-controls',list.id);
        button.addEventListener('click',()=>{
          buttons.forEach(other=>other.setAttribute('aria-pressed',String(other===button)));
          status.textContent=summary;
          list.setAttribute('aria-label',summary);
          list.replaceChildren(...entries.map(entry=>crewRow(entry,savedDate)));
        });
        buttons.push(button);cell.append(button);
      }
    }
    detail.append(table,status,list);
  });
}

export function mountFiling(root,records,drawSlips) {
  if(!root) return;
  let initialized=false;
  root.addEventListener('toggle',()=>{
    if(!root.open || initialized) return;
    initialized=true;
    const entries=signedEntries(records,drawSlips);
    const body=document.createElement('div');
    body.innerHTML='<label for="filing-search">Title, night code, signed call, instrument or note</label>'+
      '<input id="filing-search" type="search" autocomplete="off" spellcheck="false">'+
      '<p role="status"></p><ul aria-label="Signed slips"></ul>';
    mountDebrief(root,prepareDebrief(records,drawSlips));
    root.append(body);
    const input=body.querySelector('input');
    const status=body.querySelector('p');
    const results=body.querySelector('ul');
    function update() {
      const matches=findSigned(entries,input.value);
      status.textContent=matches.length+' signed '+(matches.length===1?'slip':'slips')+
        (input.value.trim()?' found.':' on this shelf.');
      results.replaceChildren(...matches.map(signedRow));
    }
    input.addEventListener('input',update);
    update();
  });
}
