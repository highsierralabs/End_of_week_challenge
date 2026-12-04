import {placeMark} from './papers.js';

function element(tag,cls,text='') {
  const node=document.createElement(tag);
  node.className=cls;
  node.textContent=text;
  return node;
}

/** Each desk or review recorder owns its own selected paper and source buttons. */
export function mountAlignment(plot,plots,durationMs) {
  let view={start:0,end:1};
  let active=null;
  const layers=plots.map(()=>element('div','nc-paper-layer'));
  const panel=element('section','nc-paper-panel');
  panel.setAttribute('aria-label','Paper on recorder');
  const heading=element('strong','');
  const description=element('p','');
  const positions=element('details','');
  const summary=element('summary','');
  const list=element('ul','');
  const clear=element('button','nc-paper-clear','Clear paper');
  clear.type='button';
  positions.append(summary,list);
  panel.append(heading,description,positions,clear);

  function clearPaper() {
    active?.button.setAttribute('aria-pressed','false');
    active=null;
    for(const layer of layers) layer.remove();
    panel.remove();
    positions.open=false;
  }
  clear.addEventListener('click',()=>{clearPaper();plot.focus();});

  function draw() {
    if(!active) return;
    list.replaceChildren();
    for(const layer of layers) layer.replaceChildren();
    let visible=0;
    for(const mark of active.paper.marks) {
      const place=placeMark(mark,view.start*durationMs,view.end*durationMs);
      list.append(element('li','',mark.label+' · '+place.location));
      if(place.left===undefined) continue;
      visible++;
      for(const layer of layers) {
        const glyph=element('i','nc-paper-'+mark.kind);
        glyph.style.left=(100*place.left)+'%';
        glyph.style.width=(100*(place.right-place.left))+'%';
        if(place.left===1) glyph.style.transform='translateX(-100%)';
        layer.append(glyph);
      }
    }
    summary.textContent='Read paper positions · '+visible+' of '+active.paper.marks.length+' in view';
  }

  return {
    selectedPaper() {return active?.paper ?? null;},
    setView(next) {view=next;draw();},
    offerPaper(slot,paper) {
      const button=element('button','nc-paper-offer','Lay '+paper.name+' on recorder');
      button.type='button';
      button.setAttribute('aria-pressed','false');
      button.addEventListener('click',()=>{
        const wasActive=active?.button===button;
        clearPaper();
        if(!wasActive) {
          active={paper,button};
          button.setAttribute('aria-pressed','true');
          heading.textContent=paper.name;
          description.textContent=paper.note;
          plot.closest('.nc-rec-glass').after(panel);
          layers.forEach((layer,i)=>{
            layer.setAttribute('aria-hidden','true');
            plots[i].prepend(layer);
          });
          draw();
          // Focus the selected paper, beside the plot and its zoom controls.
          heading.tabIndex=-1;
          heading.focus();
        }
      });
      slot.append(button);
    }
  };
}
