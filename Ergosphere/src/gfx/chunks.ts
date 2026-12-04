// Shader text handling with no GL in it: named chunks, `#include <name>` expansion with `#line`
// directives, and turning a driver's error log back into "chunk name, line, source around it".
// Pure, so the Node tests cover all of it (tests/gfx/chunks.test.ts).
//
// The one thing to know before changing anything: GLSL ES 3.00 has no file names. A `#line`
// directive carries a line number and a "source string number", an integer. The expansion
// numbers the shader's own text 0 and each included chunk 1, 2, ... in order of first inclusion,
// and `Expansion.sources` is the table that turns the integer in an error back into a name. In
// ES 3.00 `#line N` gives the number N to the line that follows the directive.
import { type DefineValue } from './types';

/** A problem with shader text found before any GPU sees it. */
export class ChunkError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ChunkError';
  }
}

export interface ExpansionSource {
  /** The shader's own name for index 0, a chunk's name after that. */
  readonly name: string;
  /** The source's lines as written, so `lines[n - 1]` is line n. */
  readonly lines: readonly string[];
}

export interface Expansion {
  /** The text handed to the compiler. */
  readonly text: string;
  /** Indexed by the source string number of the `#line` directives. */
  readonly sources: readonly ExpansionSource[];
}

export interface ExpandOptions {
  /** Name of the shader in error messages. */
  readonly name?: string;
  readonly defines?: Readonly<Record<string, DefineValue>>;
}

const NAME = /^[A-Za-z_][\w.-]*$/;
const INCLUDE = /^[ \t]*#[ \t]*include[ \t]+<([A-Za-z_][\w.-]*)>[ \t]*(?:\/\/.*)?$/;
const INCLUDE_LIKE = /^[ \t]*#[ \t]*include\b/;
const VERSION = /^[ \t]*#[ \t]*version\b/;
const VERSION_300 = /^[ \t]*#version 300 es[ \t]*$/;
const DEFINE_NAME = /^[A-Za-z_]\w*$/;

const toLines = (source: string): string[] => source.replace(/\r\n?/g, '\n').split('\n');

/** The named chunks of one kit. */
export class ChunkRegistry {
  private readonly chunks = new Map<string, string>();

  /** Add a chunk. Registering the same text twice is harmless; other text under a used name throws. */
  register(name: string, source: string): void {
    if (!NAME.test(name)) throw new ChunkError(`"${name}" is not a chunk name: use letters, digits, "_", "." and "-", starting with a letter.`);
    if (toLines(source).some((line) => VERSION.test(line))) throw new ChunkError(`chunk <${name}> has a #version line: only a whole shader may have one.`);
    const old = this.chunks.get(name);
    if (old !== undefined && old !== source) throw new ChunkError(`chunk <${name}> is already registered with different text: one name, one implementation.`);
    this.chunks.set(name, source);
  }

  has(name: string): boolean {
    return this.chunks.has(name);
  }

  get(name: string): string | undefined {
    return this.chunks.get(name);
  }
}

function defineLine(name: string, value: DefineValue): string | null {
  if (!DEFINE_NAME.test(name)) throw new ChunkError(`"${name}" is not a name a #define can have.`);
  if (value === false) return null;
  if (value === true) return `#define ${name}`;
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new ChunkError(`#define ${name} was given ${String(value)}, which GLSL cannot spell.`);
    return `#define ${name} ${String(value)}`;
  }
  if (/[\r\n]/.test(value)) throw new ChunkError(`#define ${name} has a line break in its value.`);
  return `#define ${name} ${value}`;
}

/**
 * Turn shader text with `#include <name>` lines into what the compiler gets.
 *
 * - The first line with anything on it must be `#version 300 es`; blank lines before it are
 *   dropped, since a template string usually starts with one and GLSL forbids them.
 * - `defines` become `#define` lines straight after it.
 * - Each chunk is put in where it is first included, recursively; a later include of the same
 *   chunk in the same shader becomes a comment. Two chunks that include each other therefore
 *   end, instead of looping.
 * - `#line` directives keep every line's number as it is in the text it came from.
 */
export function expandShader(source: string, chunks: ChunkRegistry, options: ExpandOptions = {}): Expansion {
  const name = options.name ?? 'shader';
  const lines = toLines(source);
  let first = 0;
  while (first < lines.length && lines[first]!.trim() === '') first++;
  if (first >= lines.length || !VERSION_300.test(lines[first]!)) {
    throw new ChunkError(`${name}: the first line must be exactly "#version 300 es".`);
  }

  const sources: { name: string; lines: readonly string[] }[] = [{ name, lines }];
  const index = new Map<string, number>();
  const out: string[] = ['#version 300 es'];
  for (const [key, value] of Object.entries(options.defines ?? {})) {
    const line = defineLine(key, value);
    if (line !== null) out.push(line);
  }
  // Line `first + 2` of the shader's own text comes next (1-based, after the #version line).
  out.push(`#line ${first + 2} 0`);

  const emit = (text: readonly string[], from: number, self: number, trail: string): void => {
    for (let i = from; i < text.length; i++) {
      const line = text[i]!;
      const match = INCLUDE.exec(line);
      const here = `${sources[self]!.name}:${i + 1}`;
      if (!match) {
        if (INCLUDE_LIKE.test(line)) throw new ChunkError(`${here}: write an include as "#include <name>" alone on its line.${trail}`);
        if (self !== 0 || i > first) {
          if (VERSION.test(line)) throw new ChunkError(`${here}: a second #version line.${trail}`);
        }
        out.push(line);
        continue;
      }
      const chunk = match[1]!;
      const body = chunks.get(chunk);
      if (body === undefined) throw new ChunkError(`${here}: unknown chunk <${chunk}>. Register it with registerChunk before building the program.${trail}`);
      if (index.has(chunk)) {
        // One line for one line, so the numbering after it needs no correction.
        out.push(`// #include <${chunk}> (already included above)`);
        continue;
      }
      const number = sources.length;
      index.set(chunk, number);
      const chunkLines = toLines(body);
      sources.push({ name: chunk, lines: chunkLines });
      out.push(`#line 1 ${number}`);
      emit(chunkLines, 0, number, `${trail} (included from ${here})`);
      out.push(`#line ${i + 2} ${self}`);
    }
  };
  emit(lines, first + 1, 0, '');

  return { text: out.join('\n'), sources };
}

export interface SourceLocation {
  /** Index into `Expansion.sources`. */
  readonly source: number;
  readonly name: string;
  /** 1-based line in that source. */
  readonly line: number;
}

/**
 * Where a line of the expanded text came from, found the way a GLSL ES 3.00 preprocessor
 * numbers lines: by reading the `#line` directives above it. `outputLine` is 1-based. Returns
 * null for a line the expansion added (a directive, a define).
 */
export function locateLine(expansion: Expansion, outputLine: number): SourceLocation | null {
  const lines = expansion.text.split('\n');
  if (outputLine < 1 || outputLine > lines.length) return null;
  let source = 0;
  let line = 1;
  let seenLine = false;
  for (let i = 0; i < outputLine; i++) {
    const text = lines[i]!;
    const directive = /^#line (\d+) (\d+)$/.exec(text);
    if (directive) {
      line = Number(directive[1]);
      source = Number(directive[2]);
      seenLine = true;
      if (i === outputLine - 1) return null;
      continue;
    }
    if (i === outputLine - 1) {
      // Before the first directive come only #version and the defines the expansion wrote.
      if (!seenLine) return null;
      const entry = expansion.sources[source];
      return entry ? { source, name: entry.name, line } : null;
    }
    line++;
  }
  return null;
}

/** A few lines of one source around `line`, numbered, with a mark on the line itself. */
export function excerpt(source: ExpansionSource, line: number, context = 2): string {
  const from = Math.max(1, line - context);
  const to = Math.min(source.lines.length, line + context);
  const width = String(to).length;
  const rows: string[] = [];
  for (let n = from; n <= to; n++) {
    rows.push(`${n === line ? '>' : ' '} ${String(n).padStart(width)} | ${source.lines[n - 1] ?? ''}`);
  }
  return rows.join('\n');
}

const LOG_LINE = /^\s*(ERROR|WARNING):\s*(\d+):(\d+):\s*(.*)$/;

/**
 * Rewrite a shader info log so that each message names the chunk and the line in that chunk,
 * followed by the source around it. Lines that are not of the form "ERROR: s:l: text" are kept
 * as they are, so nothing a driver says is lost.
 */
export function formatShaderLog(log: string, expansion: Expansion, context = 2): string {
  const out: string[] = [];
  for (const raw of log.replace(/\r\n?/g, '\n').replace(/\0/g, '').split('\n')) {
    if (raw.trim() === '') continue;
    const match = LOG_LINE.exec(raw);
    const source = match ? expansion.sources[Number(match[2])] : undefined;
    if (!match || !source) {
      out.push(raw.trim());
      continue;
    }
    const line = Number(match[3]);
    out.push(`${match[1] === 'WARNING' ? 'warning ' : ''}${source.name}:${line}: ${match[4]!.trim()}`);
    if (line >= 1 && line <= source.lines.length) out.push(excerpt(source, line, context));
  }
  return out.join('\n');
}
