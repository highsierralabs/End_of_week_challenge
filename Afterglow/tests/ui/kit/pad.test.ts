// Tests for the Pad's props in src/ui/kit/Pad.tsx that a view relies on without a browser: the
// tab index a grid uses for a single roving tab stop (plan T10, revision 2, item 5).
//
// Before changing it: Pad is called as a function and its element description read, so these
// see props, not focus; focus order is checked in the gallery in the browser.

import { type VNode } from 'preact';
import { describe, expect, it } from 'vitest';
import { Pad, type PadProps } from '../../../src/ui/kit/Pad';

const pad = (p: Partial<PadProps> = {}) => Pad({ on: false, label: 'Step 1, kick', ...p }) as VNode<Record<string, unknown>>;

describe('Pad tabIndex', () => {
  it('passes a tab index to its button', () => {
    expect(pad({ tabIndex: -1 }).props.tabIndex).toBe(-1);
    expect(pad({ tabIndex: 0 }).props.tabIndex).toBe(0);
  });
  it('sets none by default, so the button keeps its natural place in the tab order', () => {
    expect(pad().type).toBe('button');
    expect(pad().props.tabIndex).toBeUndefined();
  });
});
