import {dailyPosting,codeOf} from './identity.js';
import {icon} from '../desk/icons.js';
export function datedPostings(date=new Date()) {
  return Array.from({length:7},(_,i)=>dailyPosting(new Date(date.getTime()-i*86400000)));
}
export function rosterMarkup() {
  const [daily,...previous]=datedPostings();
  return `<section class="roster" aria-label="Duty roster"><h3>Take a shift</h3>
  <button type="button" data-posting="daily" data-code="${codeOf(daily)}"><span>${icon('clock')}<strong>Daily duty</strong></span><small>Everyone gets the same five slips on ${daily.day} UTC.</small></button>
  <details class="dated-register"><summary>Previous six daily postings</summary>
    <label for="dated-posting">Duty date (UTC)</label>
    <select id="dated-posting">${previous.map(posting=>'<option value="'+codeOf(posting)+'">'+posting.day+'</option>').join('')}</select>
    <button type="button" data-posting="dated">Open selected night</button>
  </details>
  <button type="button" data-posting="comparison"><span>${icon('signal')}<strong>Comparison desk</strong></span><small>Work five new measurement problems with timing marks, gate records and bench returns.</small></button>
  <button type="button" data-posting="duty"><span>${icon('list')}<strong>Fresh duty night</strong></span><small>Draw another five incidents from the night ledger.</small></button>
  <button type="button" data-posting="changeover"><span>${icon('list')}<strong>Juniper changeover</strong></span><small>Follow one crew through five events as they change the recorder feed.</small></button>
  <details class="dated-register night-entry"><summary>Open a night by code</summary>
    <form><label for="posted-code">Night code</label>
      <input id="posted-code" type="text" spellcheck="false" autocomplete="off" autocapitalize="characters" aria-describedby="code-help code-error">
      <p id="code-help">Copy the code from a worksheet or handover, including its prefix.</p>
      <button type="submit">Open this night</button><p id="code-error" role="status"></p>
    </form></details></section>`;
}
