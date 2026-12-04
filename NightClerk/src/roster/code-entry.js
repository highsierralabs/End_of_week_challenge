import {identify} from './identity.js';

/** Wire the printed code field to the same selection used by roster postings. */
export function bindCodeEntry(root,openNight) {
  const form=root.querySelector('.night-entry form');
  const input=form.querySelector('input');
  const feedback=form.querySelector('[role=status]');
  input.addEventListener('input',()=>{
    input.removeAttribute('aria-invalid');
    feedback.textContent='';
  });
  form.addEventListener('submit',event=>{
    event.preventDefault();
    const target=identify(input.value.trim());
    if(target) {
      openNight(target.seed,target.edition);
      return;
    }
    input.setAttribute('aria-invalid','true');
    feedback.textContent='Check the seven letters or digits and any prefix (D2-, C-, C2- or J-).';
    input.focus();
  });
}
