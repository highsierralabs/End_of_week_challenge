import test from 'node:test';
import assert from 'node:assert/strict';
import { RubbingCoverage } from '../src/rubbing.js';

function horizontalRelief() {
  const cells = new Uint8Array(64 * 44);
  for (let col = 8; col < 56; col++) cells[20 * 64 + col] = 1;
  return new RubbingCoverage(cells);
}
const point = (x, y = 102) => ({ x, y });

test('only fresh wax over the relief increases coverage', () => {
  const wax = horizontalRelief();
  assert.equal(wax.stroke(point(20, 25), point(300, 25)), 0);
  const first = wax.stroke(point(100), point(100));
  assert.ok(first > 0 && first < 1);
  for (let i = 0; i < 10; i++) assert.equal(wax.stroke(point(100), point(100)), first);
  assert.ok(wax.stroke(point(100), point(175)) > first);
});

test('sparse pointer samples fill the path continuously in either direction', () => {
  const fast = horizontalRelief();
  const stepped = horizontalRelief();
  const reversed = horizontalRelief();
  const fraction = fast.stroke(point(53), point(155));
  for (let x = 53; x < 155; x++) stepped.stroke(point(x), point(x + 1));
  assert.equal(stepped.count, fast.count);
  assert.equal(reversed.stroke(point(155), point(53)), fraction);
});

test('enough new coverage reaches exactly one, including strokes beyond the edges', () => {
  const wax = horizontalRelief();
  assert.equal(wax.stroke(point(-370), point(900)), 1);
  assert.equal(wax.count, wax.total);
  assert.equal(wax.stroke(point(550), point(600)), 1);
});
