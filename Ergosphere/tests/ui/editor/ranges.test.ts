// Every number field of the editor carries the range of what it edits (T15 Rev 5), so the kit
// refuses a sign, zero or text the same way in every field (T12 Rev 4-5, `checkQuantityText`).
// Read from the source: a field added without `min` fails here, naming its label. Angles round a
// circle are the exception: any number of degrees is wrapped onto the circle.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/** Labels of the fields that may go without a `min`: wrapped angles. */
const WRAPPED = new Set(['Turn about z', '{label}']);

function fields(file: string): { label: string; body: string }[] {
  const text = readFileSync(new URL(`../../../src/ui/editor/${file}`, import.meta.url), 'utf8');
  const out: { label: string; body: string }[] = [];
  for (const m of text.matchAll(/<Quantity\b([\s\S]*?)\/>/g)) {
    const body = m[1]!;
    const label = /label=(?:"([^"]*)"|(\{[^}]*\}))/.exec(body);
    out.push({ label: label?.[1] ?? label?.[2] ?? '?', body });
  }
  return out;
}

describe('the editor number fields', () => {
  const all = [...fields('Inspector.tsx'), ...fields('Motion.tsx')];

  it('are found in the source', () => {
    expect(all.length).toBeGreaterThanOrEqual(15);
  });

  it('each give the smallest value of what they edit', () => {
    const missing = all.filter((f) => !WRAPPED.has(f.label) && !/\bmin=\{/.test(f.body)).map((f) => f.label);
    expect(missing).toEqual([]);
  });

  it('give a largest value wherever the model has one', () => {
    const byLabel = (label: string) => all.filter((f) => f.label === label);
    for (const f of byLabel('Spin')) expect(f.body).toMatch(/max=\{SPIN_MAX\}/);
    for (const f of byLabel('Mass')) expect(f.body).toMatch(/max=\{/);
    for (const f of byLabel('Eccentricity')) expect(f.body).toMatch(/max=\{ECCENTRICITY_MAX\}/);
  });
});
