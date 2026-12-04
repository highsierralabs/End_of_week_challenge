// Tests for who owns the space bar in the editors (src/ui/editors/keys.ts): the editor only when
// focus came by keyboard (`:focus-visible`) and not from the editor's own pointer press, otherwise
// the page, whose shortcut plays or stops the song. A browser that does not know the selector
// counts as no keyboard focus.

import { describe, expect, it } from 'vitest';
import { isKeyboardFocus, spaceOwner } from '../../../src/ui/editors/keys';

describe('space bar owner', () => {
  it('belongs to the editor only for keyboard focus that its own pointer press did not cause', () => {
    expect(spaceOwner({ focusVisible: true, byOwnPointer: false })).toBe('editor');
    expect(spaceOwner({ focusVisible: false, byOwnPointer: false })).toBe('page');
    // Clicking into the grid from a control that had keyboard focus: the focus the grid gives
    // itself in script inherits :focus-visible, but it is still pointer focus.
    expect(spaceOwner({ focusVisible: true, byOwnPointer: true })).toBe('page');
    expect(spaceOwner({ focusVisible: false, byOwnPointer: true })).toBe('page');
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
    expect(spaceOwner({ focusVisible: isKeyboardFocus(oldBrowser), byOwnPointer: false })).toBe('page');
  });
});
