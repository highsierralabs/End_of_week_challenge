import {machinePlate} from './plates.js';
import {instruments,measure} from './bench.js';

function paperPlot(result) {
  const lanes=result.lanes.map((lane,i)=>
    `<div class="cb-lane"><span class="cb-channel cb-ch-${i}"><b>${i?'B':'A'}</b>${lane.name}</span>
      <div class="cb-grid">${lane.path?
        '<svg aria-hidden="true" viewBox="0 0 1000 100" preserveAspectRatio="none" style="width:'+(100*lane.span/result.maxMs)+'%"><path class="cb-line-'+i+'" d="'+lane.path+'"></path></svg>':
        '<span class="cb-missing">No reel received</span>'}</div></div>`).join('');
  return '<div class="cb-plot">'+lanes+'<div class="cb-ticks"><span>0 ms</span><span>'+result.maxMs/2+' ms</span><span>'+result.maxMs+' ms</span></div></div>';
}

function settingPaper(instrument,setting,i) {
  const result=measure(instrument.id,setting);
  const missed=result.rows.filter(row=>!row.match).length;
  const outcome=missed ? missed+' of '+result.rows.length+' checks outside reference' : 'All '+result.rows.length+' checks within limits';
  return `<div class="cb-result" data-condition="${setting}" ${i?'hidden':''} data-outcome="${outcome}">
    ${'machine' in result?machinePlate(result):paperPlot(result)}
    <div class="cb-results"><div class="cb-checks">
    <table><caption>Commissioning sheet</caption><thead><tr><th scope="col">Quantity</th><th scope="col">Reference</th><th scope="col">Readback</th></tr></thead>
      <tbody>${result.rows.map(row=>`<tr class="${row.match?'cb-ok':'cb-off'}"><th scope="row">${row.label}</th><td>${row.target}</td>
        <td><span class="cb-symbol" aria-hidden="true">${row.match?'✓':'×'}</span><span class="cb-sr">${row.match?'Within reference: ':'Outside reference: '}</span>${row.observed}</td></tr>`).join('')}</tbody>
    </table></div><div class="cb-reading"><h3>What the bench shows</h3><p>${result.explanation}</p></div></div>
  </div>`;
}

function panel(instrument,i) {
  return `<section role="tabpanel" tabindex="0" aria-labelledby="cb-tab-${instrument.id}" id="cb-panel-${instrument.id}" class="cb-panel" ${i?'hidden':''}>
    <h2>${instrument.title}</h2><div class="cb-fixture"><p>${instrument.fixture}</p></div>
    <div class="cb-controls"><label>Test condition <select>${instrument.settings.map(([value,name])=>'<option value="'+value+'">'+name+'</option>').join('')}</select></label>
      <output role="status" aria-live="polite" class="cb-verdict"></output></div>
    ${instrument.settings.map(([key],idx)=>settingPaper(instrument,key,idx)).join('')}
  </section>`;
}

// Keep this controller self-contained. The standalone download embeds this
// function and the commissioning results already calculated by the live code.
function wireBench(root) {
  const tabs=[...root.querySelectorAll('[role=tab]')];
  const sections=[...root.querySelectorAll('[role=tabpanel]')];
  const activate=(index,focus=false)=>{
    tabs.forEach((tab,i)=>{
      tab.tabIndex=i===index ? 0 : -1;
      tab.setAttribute('aria-selected',String(i===index));
      sections[i].hidden=i!==index;
    });
    if(focus) tabs[index].focus();
  };
  tabs.forEach((tab,i)=>{
    tab.addEventListener('click',()=>activate(i));
    tab.addEventListener('keydown',event=>{
      const indexes={Home:0,End:tabs.length-1,ArrowLeft:(i+tabs.length-1)%tabs.length,ArrowRight:(i+1)%tabs.length};
      if(!Object.hasOwn(indexes,event.key)) return;
      event.preventDefault();
      activate(indexes[event.key],true);
    });
  });
  for(const section of sections) {
    const select=section.querySelector('select');
    const display=section.querySelector('.cb-verdict');
    const conditions=[...section.querySelectorAll('[data-condition]')];
    function setCondition() {
      for(const condition of conditions) {
        const active=condition.dataset.condition===select.value;
        condition.hidden=!active;
        if(active) {
          display.textContent=condition.dataset.outcome;
          display.classList.toggle('cb-flag',Boolean(condition.querySelector('.cb-off')));
        }
      }
    }
    select.addEventListener('change',setCondition);
    setCondition();
  }
  activate(Math.max(0,tabs.findIndex(tab=>tab.getAttribute('aria-selected')==='true')));
}

const root=document.querySelector('#cb-bench');
document.querySelector('#cb-panels').innerHTML=`
  <div class="cb-tabs" role="tablist" aria-label="Instruments">${instruments.map((item,i)=>`<button type="button" role="tab" id="cb-tab-${item.id}" aria-controls="cb-panel-${item.id}" aria-selected="${i===0}">${item.name}</button>`).join('')}</div>
  ${instruments.map(panel).join('')}`;
wireBench(root);

function saveOffline() {
  const copy=document.documentElement.cloneNode(true);
  const documentCopy=/** @type {HTMLElement} */(copy);
  const head=documentCopy.querySelector('head');
  documentCopy.querySelectorAll('link,script,noscript,#cb-back,#cb-save').forEach(el=>el.remove());
  const style=document.createElement('style');
  style.textContent=[...document.styleSheets].flatMap(sheet=>[...sheet.cssRules].map(rule=>rule.cssText)).join('\n');
  head.append(style);
  const footer=documentCopy.querySelector('footer');
  footer.textContent='Offline bench · All '+documentCopy.querySelectorAll('[data-condition]').length+' readbacks were calculated from the synthetic reference fixtures when this copy was prepared.';
  // Form values are DOM properties. Preserve the current setting in the HTML.
  const originalSelects=root.querySelectorAll('select');
  documentCopy.querySelectorAll('select').forEach((select,i)=>{
    [...select.options].forEach(option=>option.toggleAttribute('selected',option.value===originalSelects[i].value));
  });
  const controller=document.createElement('script');
  controller.textContent='('+wireBench.toString()+')(document.getElementById("cb-bench"));';
  documentCopy.querySelector('body').append(controller);
  const data=new Blob(['<!doctype html>\n'+documentCopy.outerHTML],{type:'text/html;charset=utf-8'});
  const url=URL.createObjectURL(data);
  const a=document.createElement('a');
  a.href=url;a.download='night-clerk-commissioning-bench.html';
  document.body.append(a);a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(url),30000);
}
const save=/** @type {HTMLButtonElement} */(document.querySelector('#cb-save'));
save.hidden=false;
save.addEventListener('click',saveOffline);
