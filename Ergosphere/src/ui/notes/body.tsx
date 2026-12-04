// Draws the body of a physics note and a list of sources as elements (plan T18).
//
// The one thing to know before changing anything: note text and source text come from files
// written by many plans, and a link's address comes from data. So nothing here builds markup
// from a string: every piece of text is a text child, which the browser shows exactly as
// written, and an address becomes a link only after `safeHref` has passed it. Do not add
// `dangerouslySetInnerHTML` or `innerHTML` here; tests/ui/notes walks what these functions
// return and fails if one appears. The functions use no hooks, so the tests can call them.
import { type Source } from '../../contracts/notes';
import { safeHref } from '../kit/util';
import { type SourceLink, linksOf } from '../catalog/measured';
import { type Inline, parseNoteBody } from './markup';

function Inlines({ inlines }: { inlines: readonly Inline[] }) {
  return <>{inlines.map((i) => (i.kind === 'em' ? <em>{i.text}</em> : i.text))}</>;
}

/** The paragraphs, lists and emphasis of a note's body. */
export function NoteBody({ text }: { text: string }) {
  return (
    <div class="nt-body">
      {parseNoteBody(text).map((block) =>
        block.kind === 'paragraph'
          ? <p>{Inlines({ inlines: block.inlines })}</p>
          : <ul>{block.items.map((item) => <li>{Inlines({ inlines: item })}</li>)}</ul>,
      )}
    </div>
  );
}

export interface CitationItem {
  /** Authors and year. */
  readonly who: string;
  /** Title and where it appeared. */
  readonly what: string;
  readonly links: readonly SourceLink[];
}

/** A note's source in the shape the list shows. */
export function citationOf(source: Source): CitationItem {
  return { who: source.cite, what: source.where, links: linksOf(source) };
}

/** A list of sources, each with the addresses it gives. An address that is not a web address is left out. */
export function Citations({ items, label }: { items: readonly CitationItem[]; label: string }) {
  return (
    <ul class="nt-sources" aria-label={label}>
      {items.map((item) => (
        <li class="nt-source">
          <span class="nt-source__who">{item.who}.</span>{' '}
          <span class="nt-source__what">{item.what}</span>{' '}
          <span class="nt-source__links">
            {item.links.map((link) => {
              const href = safeHref(link.href);
              return href
                ? <a class="nt-link" href={href} target="_blank" rel="noopener noreferrer">{link.label}<span class="ek-sr"> of {item.who} (opens in a new tab)</span></a>
                : null;
            })}
          </span>
        </li>
      ))}
    </ul>
  );
}
