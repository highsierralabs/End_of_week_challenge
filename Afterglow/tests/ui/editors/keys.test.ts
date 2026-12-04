// Tests for who owns the space bar in the editors (src/ui/editors/keys.ts): the editor only when
// its focus came by keyboard (`:focus-visible`), otherwise the page, whose shortcut plays or stops
// the song. A browser that does not know the selector counts as no keyboard focus.

import { describe, expect, it } from 'vitest';
import { isKeyboardFocus, spaceOwner } from '../../../src/ui/editors/keys';

describe('space bar owner', () => {
  it('belongs to the editor with keyboard focus and to the page otherwise', () => {
    expect(spaceOwner(true)).toBe('editor');
    expect(spaceOwner(false)).toBe('page');
  });

  it('reads keyboard focus from :focus-visible and never throws', () => {
    const asked: string[] = [];
    const focusVisible = { matches: (s: string) => (asked.push(s), true) };
    const clicked = { matches: () => false };
    const oldBrowser = { matches: (_s: string): boolean => { throw new SyntaxError('unknown selector'); } };
    expect(isKeyboardFocus(focusVisible)).toBe(true);
    expect(asked).toEqual([':focus-visible']);
    expect(isKeyboardFocus(clicked)).toBe(false);
    expect(isKeyboardFocus(oldBrowser)).toBe(false);
    expect(isKeyboardFocus(null)).toBe(false);
    expect(spaceOwner(isKeyboardFocus(oldBrowser))).toBe('page');
  });
});
