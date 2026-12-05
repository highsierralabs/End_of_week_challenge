// The app's shortcuts: what each key does, and that none fires where a control would use it.
import { describe, expect, it } from 'vitest';
import { APP_KEYS, focusKindOf, shortcutFor, type KeyLike } from '../../src/app/keys';

const key = (k: string, code: string, more: Partial<KeyLike> = {}): KeyLike => ({ key: k, code, ...more });
const SPACE = key(' ', 'Space');

describe('shortcutFor', () => {
  it('maps the keys of the plan with nothing focused', () => {
    expect(shortcutFor(SPACE, 'none')).toBe('toggle-play');
    expect(shortcutFor(key(',', 'Comma'), 'none')).toBe('warp-down');
    expect(shortcutFor(key('.', 'Period'), 'none')).toBe('warp-up');
    expect(shortcutFor(key('f', 'KeyF'), 'none')).toBe('focus-selection');
    expect(shortcutFor(key('n', 'KeyN'), 'none')).toBe('step');
    expect(shortcutFor(key('Escape', 'Escape'), 'none')).toBe('close-top');
    expect(shortcutFor(key('?', 'Slash', { shift: true }), 'none')).toBe('help');
  });

  it('fires nothing at all inside a text field', () => {
    const keys = [SPACE, key(',', 'Comma'), key('.', 'Period'), key('f', 'KeyF'), key('n', 'KeyN'), key('?', 'Slash', { shift: true }), key('Escape', 'Escape'), key('z', 'KeyZ', { ctrl: true }), key('y', 'KeyY', { ctrl: true })];
    for (const k of keys) expect(shortcutFor(k, 'text')).toBeNull();
  });

  it('leaves the space bar to a focused button, but not the other keys', () => {
    expect(shortcutFor(SPACE, 'control')).toBeNull();
    expect(shortcutFor(key('.', 'Period'), 'control')).toBe('warp-up');
    expect(shortcutFor(key('f', 'KeyF'), 'control')).toBe('focus-selection');
    expect(shortcutFor(key('Escape', 'Escape'), 'control')).toBe('close-top');
  });

  it('does not flicker play and pause while the space bar is held', () => {
    expect(shortcutFor({ ...SPACE, repeat: true }, 'none')).toBeNull();
  });

  it('lets a held comma or period keep changing the warp', () => {
    expect(shortcutFor(key(',', 'Comma', { repeat: true }), 'none')).toBe('warp-down');
    expect(shortcutFor(key('.', 'Period', { repeat: true }), 'none')).toBe('warp-up');
  });

  it('undoes and redoes with Ctrl or the command key', () => {
    expect(shortcutFor(key('z', 'KeyZ', { ctrl: true }), 'none')).toBe('undo');
    expect(shortcutFor(key('z', 'KeyZ', { meta: true }), 'control')).toBe('undo');
    expect(shortcutFor(key('Z', 'KeyZ', { ctrl: true, shift: true }), 'none')).toBe('redo');
    expect(shortcutFor(key('y', 'KeyY', { ctrl: true }), 'none')).toBe('redo');
  });

  it('leaves the browser its own combinations', () => {
    expect(shortcutFor(key('f', 'KeyF', { ctrl: true }), 'none')).toBeNull();
    expect(shortcutFor(key('n', 'KeyN', { meta: true }), 'none')).toBeNull();
    expect(shortcutFor(key('.', 'Period', { alt: true }), 'none')).toBeNull();
    expect(shortcutFor({ ...SPACE, ctrl: true }, 'none')).toBeNull();
  });

  it('ignores keys that are the camera\'s or nobody\'s', () => {
    for (const k of [key('w', 'KeyW'), key('ArrowLeft', 'ArrowLeft'), key('Tab', 'Tab'), key('Enter', 'Enter')]) {
      expect(shortcutFor(k, 'none')).toBeNull();
    }
  });

  it('takes V and I from the camera (Rev 2), once per press and never in a text field', () => {
    expect(shortcutFor(key('v', 'KeyV'), 'none')).toBe('next-rig');
    expect(shortcutFor(key('V', 'KeyV', { shift: true }), 'control')).toBe('next-rig');
    expect(shortcutFor(key('i', 'KeyI'), 'none')).toBe('toggle-inside');
    expect(shortcutFor(key('v', 'KeyV', { repeat: true }), 'none')).toBeNull();
    expect(shortcutFor(key('i', 'KeyI', { repeat: true }), 'none')).toBeNull();
    expect(shortcutFor(key('v', 'KeyV'), 'text')).toBeNull();
    expect(shortcutFor(key('i', 'KeyI'), 'text')).toBeNull();
    expect(shortcutFor(key('v', 'KeyV', { ctrl: true }), 'none')).toBeNull();
  });
});

describe('focusKindOf', () => {
  it('counts the page and the picture as nothing', () => {
    expect(focusKindOf(null)).toBe('none');
    expect(focusKindOf({ tag: 'BODY' })).toBe('none');
    expect(focusKindOf({ tag: 'CANVAS', isCanvas: true })).toBe('none');
  });

  it('knows everything that takes typing', () => {
    expect(focusKindOf({ tag: 'INPUT' })).toBe('text');
    expect(focusKindOf({ tag: 'INPUT', type: 'search' })).toBe('text');
    expect(focusKindOf({ tag: 'INPUT', type: 'number' })).toBe('text');
    expect(focusKindOf({ tag: 'TEXTAREA' })).toBe('text');
    expect(focusKindOf({ tag: 'SELECT' })).toBe('text');
    expect(focusKindOf({ tag: 'DIV', editable: true })).toBe('text');
    expect(focusKindOf({ tag: 'DIV', role: 'combobox' })).toBe('text');
    expect(focusKindOf({ tag: 'DIV', role: 'spinbutton' })).toBe('text');
  });

  it('knows what the space bar presses', () => {
    expect(focusKindOf({ tag: 'BUTTON' })).toBe('control');
    expect(focusKindOf({ tag: 'A' })).toBe('control');
    expect(focusKindOf({ tag: 'INPUT', type: 'checkbox' })).toBe('control');
    expect(focusKindOf({ tag: 'INPUT', type: 'range' })).toBe('control');
    expect(focusKindOf({ tag: 'DIV', role: 'slider' })).toBe('control');
    expect(focusKindOf({ tag: 'BUTTON', role: 'switch' })).toBe('control');
  });

  it('lets space through from a focused region that uses no keys', () => {
    expect(focusKindOf({ tag: 'DIV', role: 'tabpanel' })).toBe('none');
    expect(focusKindOf({ tag: 'SECTION' })).toBe('none');
  });
});

describe('the shortcut sheet', () => {
  it('lists every action once', () => {
    expect(new Set(APP_KEYS.map((k) => k.keys)).size).toBe(APP_KEYS.length);
    // Eight of the first version, plus V (Rev 2) and F6 (Rev 7). I stays in the camera's own list (plan T11), whose text still fits.
    expect(APP_KEYS.length).toBe(10);
  });

  it('says what Escape does on a wide window, where the side panels stay (Rev 7)', () => {
    const esc = APP_KEYS.find((k) => k.keys === 'Esc')!;
    expect(esc.does).toMatch(/sheet on a narrow window/);
    expect(APP_KEYS.some((k) => k.keys === 'F6')).toBe(true);
  });
});

describe('F6 (Rev 7, accessibility audit)', () => {
  it('moves between the parts of the page from anywhere, a text field too', () => {
    for (const focus of ['none', 'control', 'text'] as const) {
      expect(shortcutFor(key('F6', 'F6'), focus)).toBe('next-region');
      expect(shortcutFor(key('F6', 'F6', { shift: true }), focus)).toBe('prev-region');
    }
  });

  it('leaves Ctrl, Alt and the command key with F6 to the browser', () => {
    expect(shortcutFor(key('F6', 'F6', { ctrl: true }), 'none')).toBeNull();
    expect(shortcutFor(key('F6', 'F6', { alt: true }), 'none')).toBeNull();
    expect(shortcutFor(key('F6', 'F6', { meta: true }), 'none')).toBeNull();
  });
});
