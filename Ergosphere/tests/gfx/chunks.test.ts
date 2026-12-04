// Chunk expansion: the part of the kit every shader of the build goes through, checked without
// a GPU. The `#line` test reads the expanded text the way a GLSL ES 3.00 preprocessor numbers
// lines and requires every line to land on the text it was written as.
import { describe, expect, it } from 'vitest';
import { ChunkError, ChunkRegistry, excerpt, expandShader, formatShaderLog, locateLine } from '../../src/gfx/chunks';

const MAIN = `#version 300 es
precision highp float;
#include <outer>
out vec4 o_color;
void main() {
  o_color = vec4(outer(1.0));
}`;

function registry(): ChunkRegistry {
  const chunks = new ChunkRegistry();
  chunks.register('inner', 'float inner(float x) {\n  return x * 2.0;\n}');
  chunks.register('outer', '// outer needs inner\n#include <inner>\nfloat outer(float x) {\n  return inner(x) + 1.0;\n}');
  return chunks;
}

describe('expandShader', () => {
  it('puts a nested chunk in before the text that needs it', () => {
    const { text, sources } = expandShader(MAIN, registry(), { name: 'demo' });
    expect(sources.map((s) => s.name)).toEqual(['demo', 'outer', 'inner']);
    const inner = text.indexOf('float inner(float x)');
    const outer = text.indexOf('float outer(float x)');
    const main = text.indexOf('void main()');
    expect(inner).toBeGreaterThan(0);
    expect(outer).toBeGreaterThan(inner);
    expect(main).toBeGreaterThan(outer);
    expect(text.split('\n').some((line) => /^[ \t]*#include/.test(line))).toBe(false);
    expect(text.split('\n')[0]).toBe('#version 300 es');
  });

  it('includes a chunk once per shader, however often it is asked for', () => {
    const chunks = registry();
    const source = '#version 300 es\n#include <inner>\n#include <outer>\n#include <inner>\nvoid main() {}';
    const { text, sources } = expandShader(source, chunks);
    expect(text.match(/float inner\(float x\)/g)).toHaveLength(1);
    expect(text.match(/float outer\(float x\)/g)).toHaveLength(1);
    expect(sources).toHaveLength(3);
    expect(text).toContain('// #include <inner> (already included above)');
  });

  it('ends when two chunks include each other', () => {
    const chunks = new ChunkRegistry();
    chunks.register('a', '#include <b>\nfloat a() { return 1.0; }');
    chunks.register('b', '#include <a>\nfloat b() { return 2.0; }');
    const { text } = expandShader('#version 300 es\n#include <a>\nvoid main() {}', chunks);
    expect(text.match(/float a\(\)/g)).toHaveLength(1);
    expect(text.match(/float b\(\)/g)).toHaveLength(1);
  });

  it('refuses an unknown chunk and says where it was asked for', () => {
    expect(() => expandShader('#version 300 es\n\n#include <nowhere>\n', new ChunkRegistry(), { name: 'lens' })).toThrow(ChunkError);
    expect(() => expandShader('#version 300 es\n\n#include <nowhere>\n', new ChunkRegistry(), { name: 'lens' })).toThrow(/lens:3: unknown chunk <nowhere>/);
    const chunks = new ChunkRegistry();
    chunks.register('a', 'float a() { return 1.0; }\n#include <missing>');
    expect(() => expandShader('#version 300 es\n#include <a>\n', chunks, { name: 'lens' })).toThrow(/a:2: unknown chunk <missing>.*included from lens:2/);
  });

  it('writes #line directives that give every line the number it has in its own source', () => {
    const chunks = registry();
    const expansion = expandShader(MAIN, chunks, { name: 'demo', defines: { STEPS: 300, FAST: true } });
    const out = expansion.text.split('\n');
    let checked = 0;
    for (let i = 0; i < out.length; i++) {
      const where = locateLine(expansion, i + 1);
      if (!where) continue;
      // An include line is replaced by its chunk, so it never appears itself.
      const original = expansion.sources[where.source]!.lines[where.line - 1];
      if (out[i]!.startsWith('// #include <')) continue;
      expect(out[i], `output line ${i + 1} claims ${where.name}:${where.line}`).toBe(original);
      checked++;
    }
    // Every line of the three sources except the two include lines and the #version line.
    const total = expansion.sources.reduce((n, s) => n + s.lines.length, 0);
    expect(checked).toBe(total - 3);
    // The directives themselves, spelt as GLSL ES 3.00 wants them: line, then source number.
    expect(out).toContain('#line 2 0');
    expect(out).toContain('#line 1 1');
    expect(out).toContain('#line 1 2');
    expect(out).toContain('#line 3 1');
    expect(out).toContain('#line 4 0');
  });

  it('puts defines straight after #version and leaves false ones out', () => {
    const { text } = expandShader(MAIN, registry(), { defines: { MAX_STEPS: 300, USE_DISK: true, DEBUG: false, SCALE: '0.5' } });
    expect(text.split('\n').slice(0, 5)).toEqual(['#version 300 es', '#define MAX_STEPS 300', '#define USE_DISK', '#define SCALE 0.5', '#line 2 0']);
    expect(text).not.toContain('DEBUG');
    expect(() => expandShader(MAIN, registry(), { defines: { 'BAD NAME': 1 } })).toThrow(ChunkError);
    expect(() => expandShader(MAIN, registry(), { defines: { X: Number.NaN } })).toThrow(ChunkError);
  });

  it('drops blank lines before #version and keeps the numbering of the text as written', () => {
    const source = '\n\n#version 300 es\nprecision highp float;\nvoid main() {}';
    const expansion = expandShader(source, new ChunkRegistry());
    const out = expansion.text.split('\n');
    expect(out[0]).toBe('#version 300 es');
    expect(out[1]).toBe('#line 4 0');
    expect(locateLine(expansion, 3)).toEqual({ source: 0, name: 'shader', line: 4 });
    expect(expansion.sources[0]!.lines[3]).toBe('precision highp float;');
  });

  it('needs "#version 300 es" first, and only there', () => {
    expect(() => expandShader('precision highp float;\nvoid main() {}', new ChunkRegistry())).toThrow(/first line must be exactly "#version 300 es"/);
    expect(() => expandShader('#version 100\nvoid main() {}', new ChunkRegistry())).toThrow(ChunkError);
    expect(() => expandShader('#version 300 es\n#version 300 es\nvoid main() {}', new ChunkRegistry())).toThrow(/second #version/);
  });

  it('refuses an include it cannot read instead of handing it to the compiler', () => {
    expect(() => expandShader('#version 300 es\n#include "kerr"\n', new ChunkRegistry())).toThrow(/#include <name>/);
    expect(() => expandShader('#version 300 es\n#include <kerr> float x;\n', new ChunkRegistry())).toThrow(ChunkError);
  });

  it('accepts a trailing comment and Windows line ends on an include line', () => {
    const chunks = registry();
    const { text } = expandShader('#version 300 es\r\n  #include <inner> // doubling\r\nvoid main() {}\r\n', chunks);
    expect(text).toContain('float inner(float x)');
    expect(text).not.toContain('\r');
  });
});

describe('ChunkRegistry', () => {
  it('takes the same text twice and refuses other text under a used name', () => {
    const chunks = new ChunkRegistry();
    chunks.register('kerr', 'float f() { return 1.0; }');
    expect(() => chunks.register('kerr', 'float f() { return 1.0; }')).not.toThrow();
    expect(() => chunks.register('kerr', 'float f() { return 2.0; }')).toThrow(/already registered/);
    expect(chunks.has('kerr')).toBe(true);
    expect(chunks.has('disk')).toBe(false);
  });

  it('refuses a chunk with a #version line and a name that is not a name', () => {
    const chunks = new ChunkRegistry();
    expect(() => chunks.register('whole', '#version 300 es\nvoid main() {}')).toThrow(/#version/);
    expect(() => chunks.register('two words', 'float x;')).toThrow(ChunkError);
    expect(() => chunks.register('', 'float x;')).toThrow(ChunkError);
  });
});

describe('formatShaderLog', () => {
  const expansion = expandShader(MAIN, registry(), { name: 'demo' });

  it('names the chunk and the line, and shows the source around it', () => {
    // ANGLE's wording: "ERROR: <source string number>:<line>: message".
    const log = "ERROR: 2:2: 'y' : undeclared identifier\nERROR: 0:6: 'outer' : no matching overloaded function found\n";
    const text = formatShaderLog(log, expansion);
    expect(text).toContain("inner:2: 'y' : undeclared identifier");
    expect(text).toContain('> 2 |   return x * 2.0;');
    expect(text).toContain("demo:6: 'outer' : no matching overloaded function found");
    expect(text).toContain('> 6 |   o_color = vec4(outer(1.0));');
    expect(text).toContain('  5 | void main() {');
  });

  it('keeps what it cannot read', () => {
    expect(formatShaderLog('Something the driver said.\n\0', expansion)).toBe('Something the driver said.');
    expect(formatShaderLog('ERROR: 9:1: no such source', expansion)).toBe('ERROR: 9:1: no such source');
    expect(formatShaderLog('WARNING: 1:3: unused', expansion)).toContain('warning outer:3: unused');
  });

  it('numbers an excerpt at the edges of a source without running off them', () => {
    const source = { name: 's', lines: ['a', 'b', 'c'] };
    expect(excerpt(source, 1, 2)).toBe('> 1 | a\n  2 | b\n  3 | c');
    expect(excerpt(source, 3, 1)).toBe('  2 | b\n> 3 | c');
  });
});
