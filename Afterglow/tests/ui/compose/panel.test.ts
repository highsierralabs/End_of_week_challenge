// Tests for two small rules of the "Write this part" panel, without the DOM: Space in the panel
// starts the sound the way the studio's play button does (src/ui/compose/play.ts), and the line
// under the style choice describes the part being written, not the style's whole-song blurb
// (styleHint in src/ui/compose/logic.ts).
//
// Before changing it: the fake host here only models what playFromPanel reads (state, start, error).

import { describe, expect, test } from 'vitest';
import { TRACK_ROLES, type TrackRole } from '../../../src/contracts';
import { STYLES, type StyleId } from '../../../src/composer';
import { STYLE_IDS, styleHint } from '../../../src/ui/compose/logic';
import { playFromPanel, type PlayApp } from '../../../src/ui/compose/play';

type HostState = PlayApp['host']['state'];

function fakeApp(state: HostState, after: HostState = 'running', error = '') {
  const calls: string[] = [];
  const host = {
    state,
    error,
    start() {
      calls.push('start');
      host.state = 'starting';
      return Promise.resolve().then(() => { host.state = after; });
    },
  };
  const app: PlayApp = { host, store: { togglePlay: () => { calls.push('toggle'); } } };
  return { app, host, calls };
}

describe('playFromPanel', () => {
  test('a running host is not started again; the transport toggles', () => {
    const { app, calls } = fakeApp('running');
    playFromPanel(app);
    expect(calls).toEqual(['toggle']);
  });

  test('a starting host is left to finish', () => {
    const { app, calls } = fakeApp('starting');
    playFromPanel(app);
    expect(calls).toEqual(['toggle']);
  });

  test.each(['idle', 'failed'] as const)('a host that is %s is started inside the key press, before the toggle', async (state) => {
    const { app, host, calls } = fakeApp(state);
    playFromPanel(app);
    // start() ran synchronously, so a browser sees it inside the visitor's gesture.
    expect(calls).toEqual(['start', 'toggle']);
    await Promise.resolve();
    await Promise.resolve();
    expect(host.state).toBe('running');
  });

  test('a start that fails reports the host error once', async () => {
    const { app } = fakeApp('failed', 'failed', 'The sound engine stopped.');
    const heard: string[] = [];
    playFromPanel(app, (m) => heard.push(m));
    await new Promise((r) => setTimeout(r, 0));
    expect(heard).toEqual(['The sound engine stopped.']);
  });

  test('a start that succeeds reports nothing', async () => {
    const { app } = fakeApp('idle');
    const heard: string[] = [];
    playFromPanel(app, (m) => heard.push(m));
    await new Promise((r) => setTimeout(r, 0));
    expect(heard).toEqual([]);
  });
});

describe('styleHint', () => {
  test('every role and style has a short sentence', () => {
    for (const role of TRACK_ROLES) {
      for (const id of STYLE_IDS) {
        const hint = styleHint(role, id);
        expect(hint).toMatch(/^[A-Z].*\.$/);
        expect(hint.length).toBeLessThanOrEqual(70);
      }
    }
  });

  test('only the bass role talks about bass, and only drums about the kick', () => {
    for (const role of TRACK_ROLES as readonly TrackRole[]) {
      for (const id of STYLE_IDS) {
        const hint = styleHint(role, id).toLowerCase();
        if (role !== 'bass') expect(hint).not.toContain('bass');
        if (role !== 'drums') expect(hint).not.toContain('kick');
      }
    }
  });

  test('drums name the style and its backbeat', () => {
    expect(styleHint('drums', 'outrun')).toBe('Kick, snare and hats in the outrun style.');
    const clap = STYLE_IDS.find((id: StyleId) => STYLES[id].backbeat === 'clap');
    if (clap) expect(styleHint('drums', clap)).toContain('claps');
  });

  test('bass reads the style\'s bass feel', () => {
    const hints = new Set(STYLE_IDS.map((id) => styleHint('bass', id)));
    expect(hints.size).toBe(new Set(STYLE_IDS.map((id) => STYLES[id].bass)).size);
  });
});
