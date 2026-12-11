import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { gunzipSync } from 'node:zlib';
import { measure, render } from '../../references/long-ephemeris/measure.ts';
import manifest from '../../references/long-ephemeris/manifest.json' with { type: 'json' };
import plate from '../sky/horizons.json' with { type: 'json' };

const archive = new URL('../../references/long-ephemeris/', import.meta.url);
test('14,190 external vectors reproduce the published long-sample report within the original comparison budgets', () => {
  assert.equal(manifest.epochs, 946);
  assert.equal(manifest.cadenceDays, 97);
  assert.equal(manifest.first, '1800-01-02');
  assert.equal(manifest.last, '2050-12-22');
  const rows = measure();
  for (const r of rows) {
    assert.equal(r.angle.length, 946);
    assert.equal(r.distance.length, 946);
    for (const { error, date } of r.angle)
      assert.ok(
        error < (r.view === 'orbit' ? 60 : 90),
        r.planet + ' ' + r.view + ' angle ' + error + ' arcseconds on ' + date,
      );
    for (const { error, date } of r.distance)
      assert.ok(error < 0.1, r.planet + ' ' + r.view + ' range ' + error + ' percent on ' + date);
  }
  assert.equal(
    render(rows).trimEnd(),
    readFileSync(new URL('RESULTS.md', archive), 'utf8').replaceAll('\r\n', '\n').trimEnd(),
  );
});

test('the single epoch shared with the thirteen-date reference plate preserves every vector component', () => {
  const bytes = gunzipSync(readFileSync(new URL('vectors.f64.gz', archive)));
  const shared = plate.dates
    .map((date, i) => ({ i, n: (Date.parse(date) - Date.parse(manifest.first)) / (86400000 * 97) }))
    .filter((x) => Number.isInteger(x.n) && x.n >= 0 && x.n < manifest.epochs);
  assert.deepEqual(shared, [{ i: 0, n: 0 }]);
  for (const { i, n } of shared)
    for (const [index, series] of manifest.series.entries()) {
      const offset = 24 * (index * manifest.epochs + n);
      const row = plate.bodies[series.planet as keyof typeof plate.bodies];
      const ref = series.view === 'orbit' ? row.orbit[i] : 'sight' in row ? row.sight[i] : null;
      assert.deepEqual(
        [0, 8, 16].map((o) => bytes.readDoubleLE(offset + o)),
        ref,
      );
    }
});
