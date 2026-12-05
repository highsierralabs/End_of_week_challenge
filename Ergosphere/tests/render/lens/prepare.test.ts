// The lens's "preparing" flag (plan T04 Rev 8, backlog D4): the shell is told when it goes up and
// down, once each, and a listener can be taken off.
import { describe, expect, it } from 'vitest';
import { lensPreparing, onLensPreparing, setLensPreparing } from '../../../src/render/lens/prepare';

describe('lens preparing flag', () => {
  it('tells each listener of every change, and only of changes', () => {
    const heard: boolean[] = [];
    const off = onLensPreparing((on) => heard.push(on));
    expect(lensPreparing()).toBe(false);
    setLensPreparing(true);
    setLensPreparing(true);
    expect(lensPreparing()).toBe(true);
    setLensPreparing(false);
    off();
    setLensPreparing(true);
    setLensPreparing(false);
    expect(heard).toEqual([true, false]);
  });
});
