import {html} from '../desk/format.js';

// Gecko without page margin boxes repeats a table header on each paper leaf.
// Reuse the event's printed stamp, including the original number and local time.
export function printEventIdentity(title,code) {
  return `.paper-lead {display:contents}
  @media print {
    @supports (-moz-appearance:none) and (not at-rule(@top-left)) {
      /* The repeating event header provides the page identity in this branch.
         Named pages can force the final footer onto a sheet of its own. */
      main > article:nth-of-type(n),main > .switchboard,body > footer {page:auto}
      article {display:table;table-layout:fixed;width:100%}
      article > header {display:contents}
      article > small:first-child,article > header > .stamp {
        display:table-header-group;color:#374c47;text-align:left;font:8pt/1.7 monospace
      }
      article > small:first-child::before,article > header > .stamp::before {
        content:"${html(title)} · ${html(code)} · "
      }
      .paper-lead {display:block;break-inside:avoid}
      /* Let a long worksheet ledger fragment between rows while its heading
         and instrument line travel together. Keep the rule with that heading. */
      .paper {display:contents}
      .paper > .paper-lead {border-top:1px solid #b2bcb1;padding-top:1mm;margin-top:1mm}
      .paper p {margin-bottom:1mm;break-after:avoid}
    }
  }`;
}

