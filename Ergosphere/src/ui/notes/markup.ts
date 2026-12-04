// Reads the body of a physics note into paragraphs, lists and emphasis (plan T18). The only
// markup a note may use is the contract's: a blank line between paragraphs, lines that start
// with "- " for a list, and *emphasis* (src/contracts/notes.ts). Pure data out; body.tsx turns
// it into elements.
//
// The one thing to know before changing anything: an asterisk is emphasis only when it opens a
// word and a later one closes a word. Sagittarius A* and M87* end in an asterisk, and a note
// that names both in one sentence must not come out with the words between them slanted.
// Everything that is not one of the three marks is text, exactly as written: angle brackets,
// ampersands and anything that looks like HTML included.

export interface Inline {
  readonly kind: 'text' | 'em';
  readonly text: string;
}

export type Block =
  | { readonly kind: 'paragraph'; readonly inlines: readonly Inline[] }
  | { readonly kind: 'list'; readonly items: readonly (readonly Inline[])[] };

// An opening asterisk follows the start, a space or an opening bracket or quote and is followed
// by a letter or digit; a closing one follows a letter, digit or closing mark and is followed
// by the end, a space or punctuation.
const EMPHASIS = /(^|[\s(["'“‘])\*([^\s*](?:[^*\n]*[^\s*])?)\*(?=$|[\s.,;:!?)\]"'”’])/g;

/** A line of text as runs of plain and emphasised text. */
export function parseInline(text: string): Inline[] {
  const out: Inline[] = [];
  let at = 0;
  EMPHASIS.lastIndex = 0;
  for (let m = EMPHASIS.exec(text); m; m = EMPHASIS.exec(text)) {
    const start = m.index + m[1]!.length;
    if (start > at) out.push({ kind: 'text', text: text.slice(at, start) });
    out.push({ kind: 'em', text: m[2]! });
    at = start + m[2]!.length + 2;
  }
  if (at < text.length) out.push({ kind: 'text', text: text.slice(at) });
  return out;
}

const LIST_ITEM = /^\s*-\s+(.*)$/;

/** The body of a note as blocks. Lines of a paragraph are joined by a space; a list ends at the first line that is not an item. */
export function parseNoteBody(body: string): Block[] {
  const out: Block[] = [];
  for (const chunk of body.replace(/\r\n/g, '\n').split(/\n[ \t]*\n/)) {
    let lines: string[] = [];
    let items: Inline[][] = [];
    const flushLines = (): void => {
      const text = lines.join(' ').trim();
      if (text) out.push({ kind: 'paragraph', inlines: parseInline(text) });
      lines = [];
    };
    const flushItems = (): void => {
      if (items.length) out.push({ kind: 'list', items });
      items = [];
    };
    for (const line of chunk.split('\n')) {
      const item = LIST_ITEM.exec(line);
      if (item) {
        flushLines();
        items.push(parseInline(item[1]!.trim()));
      } else {
        flushItems();
        lines.push(line.trim());
      }
    }
    flushLines();
    flushItems();
  }
  return out;
}

/** The text of a body with its marks taken out, for searching. */
export function plainText(body: string): string {
  return parseNoteBody(body)
    .map((b) => (b.kind === 'paragraph' ? b.inlines.map((i) => i.text).join('') : b.items.map((it) => it.map((i) => i.text).join('')).join(' ')))
    .join(' ');
}
