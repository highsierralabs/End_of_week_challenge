import {findSigned,signedEntries} from './slips.js';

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
