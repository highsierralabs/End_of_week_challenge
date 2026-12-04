import {html,number} from '../desk/format.js';

/** Collect only the new lines on each successive, cumulative signed copy. */
export function routeBook(slips,{portable=false}={}) {
  if(slips.length!==5 || !slips.every(s=>s.changeover)) return '';
  let priorCount=0;
  const steps=slips.map((slip,index)=>{
    const additions=slip.changeLog.slice(priorCount);
    priorCount=slip.changeLog.length;
    const entries=additions.map(record=>'<li><time>'+html(record.time)+'</time> '+html(record.entry)+'</li>').join('');
    const label='Slip '+number(index)+' · '+html(slip.title);
    const target=portable?'<a href="#event-'+number(index)+'">'+label+'</a>':
      '<button type="button" class="text-button" data-review="'+index+'">'+label+'</button>';
    return '<li class="switchboard-stop"><div class="switchboard-heading"><time>'+html(slip.time)+'</time> '+target+'</div>'+
      (entries?'<ul>'+entries+'</ul>':'<p>No new entry on this copy.</p>')+'</li>';
  }).join('');
  const contents='<p>Read down the five copies to see which entries had reached the desk when each event arrived. Times are station local.</p>'+
    '<ol class="switchboard-stops">'+steps+'</ol>';
  return portable?'<section class="switchboard"><h2>Juniper change log</h2>'+contents+'</section>':
    '<details class="switchboard"><summary>Juniper change log</summary>'+contents+'</details>';
}
