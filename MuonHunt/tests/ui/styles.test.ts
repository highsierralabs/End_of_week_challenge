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

describe('what QA3 asked the style sheet for', () => {
  const tour = readFileSync(new URL('../../src/tour/tour.css', import.meta.url), 'utf8');

  it("gives the tour's stops a 24 px target (WCAG 2.2) with the 8 px dot drawn inside it", () => {
    expect(/\.tour-dots button\s*\{[^}]*width:\s*24px;[^}]*height:\s*24px/.test(tour)).toBe(true);
    expect(/\.tour-dots button::before\s*\{[^}]*width:\s*8px;[^}]*height:\s*8px/.test(tour)).toBe(true);
  });

  it('cues that the right panel scrolls: a glow at the foot that stays while there is more below', () => {
    const body = rule('.side.right > .panel-scroll');
    // two covers that scroll with the content, and two glows that stay (the classic scroll shadows)
    expect((body.match(/\blocal\b/g) ?? []).length).toBe(2);
    expect((body.match(/\bscroll\b/g) ?? []).length).toBe(2);
  });

  it('shows the whole-briefing button whenever the text overflows, at any size', () => {
    expect(css).toMatch(/\.briefing-card\.has-more \.briefing-more[^{]*\{\s*display:\s*inline-flex/);
  });

  it('keeps the pointer on the time slider from scrolling it away: a finger scrolls the page vertically', () => {
    expect(rule('.time-slider')).toMatch(/touch-action:\s*pan-y/);
  });
});
