// Tests of the catalog's cards against the data (plan T18, Checks): every known hole has a card
// whose numbers are the data's formatted values, every source link is a DOI or arXiv address,
// and a hole with no measured spin says so in the data's words and shows no number.
import { describe, expect, it } from 'vitest';
import { KNOWN_HOLES } from '../../../src/data/blackholes';
import { notes as dataNotes } from '../../../src/data/notes';
import { HOLE_KINDS, type KnownHole, type Measured } from '../../../src/data/types';
import { absentHeadline, companionTitle, groupHoles, holeCard, matchesNames, nameInSentence, searchWords } from '../../../src/ui/catalog/cards';
import { formatMeasured } from '../../../src/ui/catalog/measured';

/** Every measured value anywhere in a hole's record, found by shape, as src/data/audit.ts does. */
function measuredIn(hole: KnownHole): Measured[] {
  const out: Measured[] = [];
  const walk = (x: unknown): void => {
    if (x === null || typeof x !== 'object') return;
    const r = x as Record<string, unknown>;
    if (typeof r.value === 'number' && typeof r.unit === 'string' && typeof r.source === 'string' && typeof r.status === 'string') {
      out.push(x as Measured);
      return;
    }
    for (const child of Object.values(r)) walk(child);
  };
  walk(hole);
  return out;
}

const same = (a: Measured, b: Measured): boolean =>
  a.value === b.value && a.plus === b.plus && a.minus === b.minus && a.unit === b.unit && a.source === b.source && a.status === b.status;

// Counts and lists come from the data, never from this file: T09 adds holes, and a card test
// that hardcodes the table fails for the wrong reason (it did, at 11 holes, on 2026-12-05).
const byId = (id: string): KnownHole => {
  const hole = KNOWN_HOLES.find((h) => h.id === id);
  if (!hole) throw new Error(`no hole ${id} in the data`);
  return hole;
};

describe('a card for every known hole', () => {
  it('covers the whole table', () => {
    expect(KNOWN_HOLES.length).toBeGreaterThan(0);
    expect(new Set(KNOWN_HOLES.map((h) => h.id)).size).toBe(KNOWN_HOLES.length);
    expect(KNOWN_HOLES.map((h) => holeCard(h).id)).toEqual(KNOWN_HOLES.map((h) => h.id));
  });

  it.each(KNOWN_HOLES.map((h) => [h.name, h] as const))('%s: the face shows the data’s mass, distance and spin', (_name, hole) => {
    const card = holeCard(hole);
    const [mass, distance, spin] = card.headline;
    expect(mass!.value).toBe(formatMeasured(hole.mass));
    expect(mass!.measured).toBe(hole.mass);
    expect(distance!.value).toBe(formatMeasured(hole.distance));
    expect(distance!.measured).toBe(hole.distance);
    if (hole.spin) {
      expect(spin!.value).toBe(formatMeasured(hole.spin));
      expect(spin!.status).toBe(hole.spin.status);
    } else {
      expect(spin!.measured).toBeNull();
      expect(spin!.value).toMatch(/^Not (measured|recorded here)$/);
      expect(spin!.value).not.toMatch(/\d/);
      expect(spin!.note).toBe(hole.spinNote);
      expect(spin!.cite).toBeNull();
    }
  });

  it.each(KNOWN_HOLES.map((h) => [h.name, h] as const))('%s: every measured value of the record is behind the expander, formatted by the data’s rule', (_name, hole) => {
    const rows = holeCard(hole).groups.flatMap((g) => g.rows);
    const all = measuredIn(hole);
    expect(all.length).toBeGreaterThanOrEqual(2);
    for (const value of all) {
      const row = rows.find((r) => r.measured !== null && same(r.measured, value));
      expect(row, `${hole.id}: ${formatMeasured(value)} is not on the card`).toBeDefined();
      expect(row!.value).toBe(formatMeasured(value));
    }
    // And nothing on the card that the record does not hold.
    for (const row of rows) {
      if (row.measured) expect(all.some((v) => same(v, row.measured!))).toBe(true);
    }
    expect(new Set(rows.map((r) => r.key)).size).toBe(rows.length);
  });

  it('gives every value a citation that links to a DOI or an arXiv address', () => {
    let links = 0;
    for (const hole of KNOWN_HOLES) {
      const card = holeCard(hole);
      for (const row of [...card.headline, ...card.groups.flatMap((g) => g.rows)]) {
        if (!row.measured) continue;
        expect(row.cite, `${hole.id} ${row.key}`).toMatch(/\b(19|20)\d\d$/);
        expect(row.href, `${hole.id} ${row.key}`).toMatch(/^https:\/\/(doi\.org\/10\.|arxiv\.org\/abs\/)\S+$/);
        expect(row.statusLabel).not.toBeNull();
        links++;
      }
      expect(card.citations.length).toBeGreaterThan(0);
      for (const c of card.citations) {
        expect(c.links.length).toBeGreaterThan(0);
        for (const l of c.links.filter((x) => x.label !== 'Web page')) expect(l.href).toMatch(/^https:\/\/(doi\.org\/10\.|arxiv\.org\/abs\/)\S+$/);
      }
    }
    expect(links).toBeGreaterThan(80);
  });

  it('shows no spin where the data has none', () => {
    const without = KNOWN_HOLES.filter((h) => h.spin === null);
    expect(without.length).toBeGreaterThan(0);
    for (const hole of without) {
      const card = holeCard(hole);
      const spinRows = card.groups[0]!.rows.filter((r) => r.key === 'spin');
      expect(spinRows).toHaveLength(1);
      expect(spinRows[0]!.measured).toBeNull();
      expect(spinRows[0]!.value).not.toMatch(/\d/);
    }
  });

  it('says a merger’s unmeasured component spins are not measured', () => {
    const gw = holeCard(byId('gw150914'));
    const rows = gw.groups.find((g) => g.title === 'The merger')!.rows;
    const first = rows.find((r) => r.key === 'merger.primary.spin')!;
    expect(first.measured).toBeNull();
    expect(first.value).toBe('Not measured on its own');
    // The remnant's mass is shown once, above, not a second time in the merger's rows.
    expect(rows.some((r) => r.key === 'merger.remnant.mass')).toBe(false);
    expect(gw.groups[0]!.rows[0]!.label).toBe('Final mass');
  });

  it('shows a tidal disruption’s star: its description and every fitted value with its source', () => {
    const torn = KNOWN_HOLES.filter((h) => h.disruption);
    expect(torn.length).toBeGreaterThan(0);
    for (const hole of torn) {
      const d = hole.disruption!;
      const group = holeCard(hole).groups.find((g) => g.rows.some((r) => r.key.startsWith('disruption.')));
      expect(group, hole.id).toBeDefined();
      expect(group!.about).toBe(d.description);
      const shown = (m: Measured | undefined, key: string): void => {
        if (!m) return;
        const row = group!.rows.find((r) => r.key === key)!;
        expect(row.measured, `${hole.id} ${key}`).toBe(m);
        expect(row.value).toBe(formatMeasured(m));
        expect(row.statusLabel).not.toBeNull();
        expect(row.href).toMatch(/^https:\/\/(doi\.org\/10\.|arxiv\.org\/abs\/)\S+$/);
      };
      shown(d.starMass, 'disruption.starMass');
      shown(d.beta, 'disruption.beta');
      shown(d.impactParameter, 'disruption.impactParameter');
      shown(d.starRadius, 'disruption.starRadius');
      shown(d.starTeff, 'disruption.starTeff');
      // The star's assumed radius and temperature say so on the card.
      expect(group!.rows.find((r) => r.key === 'disruption.starRadius')!.status).toBe(d.starRadius.status);
    }
  });

  it('calls a companion black hole a black hole, and an observed period observed', () => {
    for (const hole of KNOWN_HOLES.filter((h) => h.companion)) {
      const c = hole.companion!;
      const card = holeCard(hole);
      const group = card.groups.find((g) => g.about === c.description)!;
      expect(group.title).toBe(companionTitle(c));
      expect(group.title).toMatch(c.kind === 'blackhole' ? /black hole$/ : /star$/);
      const period = group.rows.find((r) => r.key === 'companion.period');
      if (period) expect(/seen from the Earth/.test(period.label)).toBe(c.periodIsObserved === true);
    }
    expect(companionTitle({ name: 'x', kind: 'blackhole', description: 'y' })).toBe('Its companion black hole');
    expect(companionTitle({ name: 'x', description: 'y' })).toBe('Its companion star');
  });

  it('takes the line under the name from the data’s blurb, whole', () => {
    for (const hole of KNOWN_HOLES) {
      const card = holeCard(hole);
      expect(hole.blurb.startsWith(card.line)).toBe(true);
      expect(card.line).toMatch(/\.$/);
      expect(card.more === null ? card.line : `${card.line} ${card.more}`).toBe(hole.blurb);
    }
  });

  it('points at a note that exists for how each mass was found', () => {
    const ids = new Set(dataNotes.map((n) => n.id));
    for (const hole of KNOWN_HOLES) expect(ids.has(holeCard(hole).methodNote), hole.id).toBe(true);
  });
});

describe('words for a missing value', () => {
  it('uses the data’s first clause and never invents one', () => {
    expect(absentHeadline('Not measured. The hole is dormant.')).toBe('Not measured');
    expect(absentHeadline('Not recorded here: no spin measurement was read for this build.')).toBe('Not recorded here');
    expect(absentHeadline('Probably about 0.5, judging by the jet.')).toBe('No value');
    expect(absentHeadline(undefined)).toBe('No value');
  });
});

describe('a name inside a sentence', () => {
  it('drops the capital of a name written as a phrase, and only that', () => {
    expect(nameInSentence('The black hole in Omega Centauri')).toBe('the black hole in Omega Centauri');
    expect(nameInSentence('TON 618')).toBe('TON 618');
    expect(nameInSentence('Theia')).toBe('Theia');
    for (const hole of KNOWN_HOLES) expect(nameInSentence(hole.name)).not.toMatch(/^The\s/);
  });
});

describe('grouping and search', () => {
  it('groups the holes by kind in a fixed order', () => {
    const groups = groupHoles(KNOWN_HOLES);
    // The order of the data's kinds, smallest to largest then mergers, each kind the data has once.
    const expected = HOLE_KINDS.map((k) => [k, KNOWN_HOLES.filter((h) => h.kind === k).length] as const).filter(([, n]) => n > 0);
    expect(groups.map((g) => [g.kind, g.holes.length])).toEqual(expected);
    expect(groups.flatMap((g) => g.holes)).toHaveLength(KNOWN_HOLES.length);
    for (const g of groups) expect(g.title.length).toBeGreaterThan(0);
  });

  it('finds a hole by its name or another name it goes by, whatever the punctuation', () => {
    const names = (q: string): string[] => groupHoles(KNOWN_HOLES, q).flatMap((g) => g.holes.map((h) => h.id));
    expect(names('cygnus x1')).toEqual(['cygnus-x-1']);
    expect(names('Cyg X-1')).toEqual(['cygnus-x-1']);
    expect(names('sgr a*')).toEqual(['sgr-a-star']);
    expect(names('m87')).toEqual(['m87-star']);
    expect(names('gaia')).toEqual(['gaia-bh1', 'gaia-bh2', 'gaia-bh3']);
    expect(names('gw 150914')).toEqual(['gw150914']);
    expect(names('no such hole')).toEqual([]);
    expect(names('   ')).toHaveLength(KNOWN_HOLES.length);
  });

  it('reduces a search to letters and digits', () => {
    expect(searchWords('  Sgr  A* ')).toEqual(['sgr', 'a']);
    expect(searchWords('***')).toEqual([]);
    expect(matchesNames(['TON 618'], 'ton618')).toBe(true);
  });
});
