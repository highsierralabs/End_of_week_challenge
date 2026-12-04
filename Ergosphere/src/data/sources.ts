// The bibliography of the data, parsed from data-src/SOURCES.md.
//
// The one thing to know before changing anything: the Markdown file is the single copy of the
// bibliography. It is bundled as text (Vite's `?raw` import) and parsed once when this module
// loads, so a source cannot be added here: add it to the file, in the format its first lines
// describe. A malformed entry throws at load, naming the entry, which is what the tests want.

import { type Source } from '../contracts/notes';
import raw from '../../data-src/SOURCES.md?raw';

export const SOURCE_KINDS = ['paper', 'catalogue', 'web'] as const;
export type SourceKind = (typeof SOURCE_KINDS)[number];

export interface DataSource {
  readonly key: string;
  readonly kind: SourceKind;
  readonly authors: string;
  readonly year: number;
  readonly title: string;
  /** Journal, volume and page, or the site that serves it. */
  readonly where: string;
  readonly doi?: string;
  readonly arxiv?: string;
  readonly url?: string;
  /** What was read, and on which day. */
  readonly read: string;
  /** The terms the data comes under, as far as they were seen. */
  readonly terms: string;
}

const FIELDS = ['kind', 'authors', 'year', 'title', 'where', 'doi', 'arxiv', 'url', 'read', 'terms'] as const;
type Field = (typeof FIELDS)[number];

/** Parses the "Bibliography" section of a SOURCES.md text. Exported for the tests. */
export function parseBibliography(text: string): Record<string, DataSource> {
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  const start = lines.findIndex((l) => l.trim() === '## Bibliography');
  if (start < 0) throw new Error('SOURCES.md has no "## Bibliography" section');
  const out: Record<string, DataSource> = {};
  let key: string | null = null;
  let fields: Partial<Record<Field, string>> = {};

  const finish = (): void => {
    if (key === null) return;
    const need = (f: Field): string => {
      const v = fields[f];
      if (v === undefined || v === '') throw new Error(`source "${key}" has no ${f}`);
      return v;
    };
    const kind = need('kind');
    if (!(SOURCE_KINDS as readonly string[]).includes(kind)) throw new Error(`source "${key}" has unknown kind "${kind}"`);
    const year = Number(need('year'));
    if (!Number.isInteger(year)) throw new Error(`source "${key}" has a year that is not a whole number`);
    if (out[key] !== undefined) throw new Error(`source "${key}" appears twice`);
    out[key] = {
      key,
      kind: kind as SourceKind,
      authors: need('authors'),
      year,
      title: need('title'),
      where: need('where'),
      ...(fields.doi ? { doi: fields.doi } : {}),
      ...(fields.arxiv ? { arxiv: fields.arxiv } : {}),
      ...(fields.url ? { url: fields.url } : {}),
      read: need('read'),
      terms: need('terms'),
    };
  };

  for (let i = start + 1; i < lines.length; i++) {
    const line = lines[i]!;
    if (line.startsWith('## ')) break;
    const head = /^### (\S+)\s*$/.exec(line);
    if (head) {
      finish();
      key = head[1]!;
      fields = {};
      continue;
    }
    const field = /^- ([a-z]+): (.*)$/.exec(line);
    if (!field) continue;
    if (key === null) throw new Error(`SOURCES.md: a field before the first entry: "${line}"`);
    const name = field[1] as Field;
    if (!(FIELDS as readonly string[]).includes(name)) throw new Error(`source "${key}" has unknown field "${name}"`);
    if (fields[name] !== undefined) throw new Error(`source "${key}" gives ${name} twice`);
    fields[name] = field[2]!.trim();
  }
  finish();
  return out;
}

/** Every source a value in this folder may name, by key. */
export const SOURCES: Readonly<Record<string, DataSource>> = parseBibliography(raw);

/** The source with this key. Throws on an unknown key: a citation is never free text. */
export function source(key: string): DataSource {
  const s = SOURCES[key];
  if (!s) throw new Error(`unknown source "${key}"`);
  return s;
}

/** A data source in the shape the notes panel shows (src/contracts/notes.ts). */
export function asNoteSource(key: string): Source {
  const s = source(key);
  return {
    cite: `${s.authors} ${s.year}`,
    where: `${s.title}. ${s.where}`,
    ...(s.doi ? { doi: s.doi } : {}),
    ...(s.arxiv ? { arxiv: s.arxiv } : {}),
    ...(s.url ? { url: s.url } : {}),
  };
}
