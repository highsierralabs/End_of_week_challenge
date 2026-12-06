// The big panels appear on a first click, and a blur behind them or a shadow under them cost the
// first frame 90 and 50 ms (measured in a cold real session, plan T05 revision 3). Nothing here may
// bring them back: a plain read of the style sheet.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const css = readFileSync(new URL('../../src/ui/styles.css', import.meta.url), 'utf8');

/** the declarations of the first rule whose selector is exactly `selector` */
function rule(selector: string): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = new RegExp(`(?:^|\\n)${escaped}\\s*\\{([^}]*)\\}`).exec(css);
  expect(match, `rule ${selector}`).not.toBeNull();
  return match![1]!;
}

describe('the big panels', () => {
  it.each(['.panel', '.claim, .result'])('%s has no backdrop blur and no shadow', (selector) => {
    const body = rule(selector);
    expect(body).not.toMatch(/backdrop-filter/);
    expect(body).not.toMatch(/box-shadow/);
  });

  it('are opaque enough to stand without a blur', () => {
    const alpha = /--glass:\s*rgba\(\s*\d+,\s*\d+,\s*\d+,\s*([\d.]+)\)/.exec(css);
    expect(Number(alpha![1])).toBeGreaterThanOrEqual(0.9);
  });

  it('keep no blur on the pill, the menu cards, the phone bar or the dialog scrim', () => {
    for (const selector of ['.guide', '.menu-card', '.phone-bar', '.modal-wrap']) {
      expect(rule(selector), selector).not.toMatch(/backdrop-filter:\s*blur/);
    }
  });
});
