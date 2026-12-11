import './access.css';
/** Preserve the public hash for dated observations when using a skip link. */
export function bindAccess(){
 const main=document.querySelector<HTMLElement>('.desk')!;main.setAttribute('role','main');main.setAttribute('aria-label','The celestial atlas');
 const skip=document.createElement('nav');skip.className='atlas-skip';skip.setAttribute('aria-label','Skip to atlas controls');document.body.prepend(skip);
 for(const [title,target] of [['Skip to the orrery','instrument'],['Skip to the clock','play'],['Skip to the star chart','expandChart']]){
  const a=document.createElement('button');a.type='button';a.textContent=title;a.onclick=e=>{e.preventDefault();const t=document.getElementById(target)!;t.focus({preventScroll:true});t.scrollIntoView({block:'center',behavior:'instant'})};skip.append(a)
 }
 const label=(d:HTMLDialogElement)=>{const h=d.querySelector<HTMLElement>('header h2');if(!h||d.hasAttribute('aria-label')||d.hasAttribute('aria-labelledby'))return;h.id||=d.id+'-heading';d.setAttribute('aria-labelledby',h.id)};
 document.querySelectorAll('dialog').forEach(label);
 document.addEventListener('beforetoggle',e=>{if(e.target instanceof HTMLDialogElement)label(e.target)},true);
}
