// Tests of how note text becomes elements (plan T18, Checks): the renderer never produces HTML
// from note text. A note that contains markup is shown literally, and only the contract's three
// marks (paragraphs, "- " lists, *emphasis*) make elements.
import { describe, expect, it } from 'vitest';
import { notes as dataNotes } from '../../../src/data/notes';
import { Citations, NoteBody, citationOf } from '../../../src/ui/notes/body';
import { parseInline, parseNoteBody, plainText } from '../../../src/ui/notes/markup';
import { notes as generalNotes } from '../../../src/ui/notes/notes';
import { walk } from './vnode';

const HOSTILE = '<b>bold</b> <img src=x onerror="alert(1)"> &amp; <script>alert(2)</script>';

describe('reading a note', () => {
  it('splits paragraphs at blank lines and joins the lines of one', () => {
    expect(parseNoteBody('One line\nand its second.\n\nTwo.')).toEqual([
      { kind: 'paragraph', inlines: [{ kind: 'text', text: 'One line and its second.' }] },
      { kind: 'paragraph', inlines: [{ kind: 'text', text: 'Two.' }] },
    ]);
  });

  it('reads lines that start with a dash as a list, also straight after a paragraph line', () => {
    expect(parseNoteBody('These:\n- first\n- second\nAnd after.')).toEqual([
      { kind: 'paragraph', inlines: [{ kind: 'text', text: 'These:' }] },
      { kind: 'list', items: [[{ kind: 'text', text: 'first' }], [{ kind: 'text', text: 'second' }]] },
      { kind: 'paragraph', inlines: [{ kind: 'text', text: 'And after.' }] },
    ]);
  });

  it('reads *emphasis* around whole words', () => {
    expect(parseInline('the *shadow* is dark')).toEqual([
      { kind: 'text', text: 'the ' },
      { kind: 'em', text: 'shadow' },
      { kind: 'text', text: ' is dark' },
    ]);
    expect(parseInline('*Magnetic fields.* They stir.')).toEqual([
      { kind: 'em', text: 'Magnetic fields.' },
      { kind: 'text', text: ' They stir.' },
    ]);
    expect(parseInline('(*measured*): read off')).toEqual([
      { kind: 'text', text: '(' },
      { kind: 'em', text: 'measured' },
      { kind: 'text', text: '): read off' },
    ]);
  });

  it('leaves the asterisks of Sagittarius A* and M87* alone', () => {
    const text = 'For Sagittarius A* and M87* the images rule some spins out.';
    expect(parseInline(text)).toEqual([{ kind: 'text', text }]);
    expect(parseInline('2 * 3 * 4 and a*b*c')).toEqual([{ kind: 'text', text: '2 * 3 * 4 and a*b*c' }]);
    // In the notes the build really ships: no emphasis may start at one of those names.
    for (const note of [...dataNotes, ...generalNotes]) {
      for (const block of parseNoteBody(note.body)) {
        const runs = block.kind === 'paragraph' ? [block.inlines] : block.items;
        for (const run of runs) for (const inline of run) if (inline.kind === 'em') expect(inline.text.length, `${note.id}: "${inline.text}"`).toBeLessThan(40);
      }
    }
  });

  it('keeps anything that looks like HTML as text', () => {
    expect(parseNoteBody(HOSTILE)).toEqual([{ kind: 'paragraph', inlines: [{ kind: 'text', text: HOSTILE }] }]);
  });
});

describe('drawing a note', () => {
  it('shows markup in a note literally, as text', () => {
    const out = walk(NoteBody({ text: `${HOSTILE}\n\n- <i>item</i>\n- *<u>stressed</u>*` }));
    expect(out.tags).toEqual(['div', 'p', 'ul', 'li', 'li', 'em']);
    expect(out.texts).toEqual([HOSTILE, '<i>item</i>', '<u>stressed</u>']);
    expect(out.props.filter((p) => p !== 'class')).toEqual([]);
  });

  it('never sets inner HTML, whatever the note', () => {
    const allowed = new Set(['div', 'p', 'ul', 'li', 'em']);
    for (const note of [...dataNotes, ...generalNotes]) {
      const out = walk(NoteBody({ text: note.body }));
      for (const tag of out.tags) expect(allowed.has(tag), `${note.id}: <${tag}>`).toBe(true);
      expect(out.props).not.toContain('dangerouslySetInnerHTML');
      expect(out.props).not.toContain('innerHTML');
      // Nothing is lost: the text drawn is the text of the note, less its marks.
      expect(out.texts.join('').replace(/\s+/g, '')).toBe(plainText(note.body).replace(/\s+/g, ''));
    }
  });

  it('links a source only to a web address', () => {
    const out = walk(Citations({
      label: 'Sources',
      items: [
        citationOf({ cite: 'Kerr 1963', where: '<b>Physical Review Letters</b> 11, 237', doi: '10.1103/PhysRevLett.11.237', arxiv: '0706.0622' }),
        citationOf({ cite: 'Mallory 2026', where: 'Nowhere', url: 'javascript:alert(1)' }),
      ],
    }));
    expect(out.hrefs).toEqual(['https://doi.org/10.1103/PhysRevLett.11.237', 'https://arxiv.org/abs/0706.0622']);
    expect(out.texts).toContain('<b>Physical Review Letters</b> 11, 237');
    expect(out.props).not.toContain('dangerouslySetInnerHTML');
  });
});
