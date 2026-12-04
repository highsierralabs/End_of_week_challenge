import {codeOf,identify} from '../roster/identity.js';
import {drawSlips} from '../roster/dispatch.js';
import {formatReceipt} from './format.js';
import {wireWorksheet,worksheetDocument} from './worksheet.js';

/** Open a public posting without initializing a clerk, shelf or save journal. */
export function openPublicWorksheet() {
  const identity=identify(new URL(location.href).searchParams.get('night'));
  if(!identity) {
    document.querySelector('#reader-state').textContent='This worksheet needs a valid night code. Ask the sender to share the worksheet link again.';
    return;
  }
  const html=worksheetDocument(codeOf(identity),drawSlips(identity));
  const sheet=new DOMParser().parseFromString(html,'text/html');
  sheet.body.querySelector('script').remove();
  document.title=sheet.title;
  document.head.querySelector('style').replaceWith(sheet.head.querySelector('style'));
  document.body.replaceWith(sheet.body);
  wireWorksheet(formatReceipt);
  const desk=document.createElement('a');
  desk.tabIndex=0;
  desk.href='./?night='+codeOf(identity);
  desk.textContent='Work this night at the duty desk (opens in a new tab)';
  desk.target='_blank';
  desk.rel='noopener';
  document.querySelector('#receipt').append(desk);
}
