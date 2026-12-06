import { describe, expect, it } from 'vitest';
import { loadSave, SAVE_KEY, writeSave } from '../../src/game/save';

const storageOf = (value: string | null) => ({ getItem: () => value, setItem: () => undefined });
const empty = { stars: {}, wrong: {}, muted: false };

describe('save', () => {
  it('survives a missing store', () => {
    expect(loadSave(null)).toEqual(empty);
    expect(() => writeSave(null, empty)).not.toThrow();
  });

  it('survives a store that throws on every call', () => {
    const angry = {
      getItem: () => { throw new Error('blocked'); },
      setItem: () => { throw new Error('full'); },
    };
    expect(loadSave(angry)).toEqual(empty);
    expect(() => writeSave(angry, empty)).not.toThrow();
  });

  it('round trips', () => {
    const data = { stars: { a: 3, b: 1 }, wrong: { b: 2 }, muted: true };
    let text: string | null = null;
    writeSave({ getItem: () => text, setItem: (_k, v) => { text = v; } }, data);
    expect(loadSave(storageOf(text))).toEqual(data);
  });

  it('writes under one stable key', () => {
    let key = '';
    writeSave({ getItem: () => null, setItem: (k) => { key = k; } }, empty);
    expect(key).toBe(SAVE_KEY);
  });

  it('ignores garbage and clamps what it reads', () => {
    expect(loadSave(storageOf('not json'))).toEqual(empty);
    expect(loadSave(storageOf('null'))).toEqual(empty);
    expect(loadSave(storageOf('[1,2]'))).toEqual(empty);
    const read = loadSave(storageOf(JSON.stringify({
      stars: { ok: 2, big: 99, neg: -1, frac: 1.5, str: '3', ['x'.repeat(100)]: 3 },
      wrong: { w: 4 },
      muted: 'yes',
    })));
    expect(read.stars).toEqual({ ok: 2, big: 3 });
    expect(read.wrong).toEqual({ w: 4 });
    expect(read.muted).toBe(false);
  });

  it('does not let a stored __proto__ key through', () => {
    const read = loadSave(storageOf('{"stars":{"__proto__":3,"a":1},"wrong":{}}'));
    expect(Object.keys(read.stars)).toEqual(['a']);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });
});
