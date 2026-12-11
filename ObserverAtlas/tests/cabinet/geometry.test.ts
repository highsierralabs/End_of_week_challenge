import test from 'node:test';
import assert from 'node:assert/strict';
import { PLANETS } from '../../src/contracts.ts';
import { angleFromFraction, argumentFromLongitude, diameterRatio, fractionAt, latitudeAt, radians, shadowPath, specimens } from '../../src/cabinet/geometry.ts';

test('a spherical disc follows the phase law and its inverse at both limits and quadrature', () => {
  for (const [alpha, lit] of [[0,1], [60,.75], [90,.5], [120,.25], [180,0]]) {
    assert.ok(Math.abs(fractionAt(alpha) - lit) < 1e-12);
    assert.ok(Math.abs(angleFromFraction(lit) - alpha) < 1e-10);
  }
  assert.equal(shadowPath(0), '');
  assert.match(shadowPath(90), /L 0 -1 Z$/);
  assert.match(shadowPath(60), /0\.50000000 1 0 0 1/);
  assert.match(shadowPath(120), /0\.50000000 1 0 0 0/);
});

test('the nodes are opposite and the ascending node crosses from south to north', () => {
  for (const planet of PLANETS) {
    const { tilt, node } = specimens[planet];
    assert.ok(Math.abs(latitudeAt(180, tilt)) < 1e-10);
    if (planet !== 'Earth') {
      assert.ok(latitudeAt(-0.01, tilt) < 0);
      assert.ok(latitudeAt(0.01, tilt) > 0);
    }
    for (let u = 0; u < 360; u += 13) {
      const longitude = node + Math.atan2(Math.sin(u * radians) * Math.cos(tilt * radians), Math.cos(u * radians)) / radians;
      assert.ok(Math.abs(Math.sin((argumentFromLongitude(longitude,node,tilt) - u) * radians / 2)) < 1e-12);
    }
    assert.ok(Math.abs(latitudeAt(90, tilt) - tilt) < 1e-10);
  }
});

test('all diameters share a linear scale from Mercury to Jupiter', () => {
  assert.equal(diameterRatio('Earth','Earth'), 1);
  assert.ok(Math.abs(diameterRatio('Jupiter','Earth') - 10.9733) < .001);
  assert.ok(diameterRatio('Jupiter','Mercury') > 28);
  for (const a of PLANETS) for (const b of PLANETS) {
    assert.ok(Math.abs(diameterRatio(a,b) * diameterRatio(b,a) - 1) < 1e-12);
  }
});
