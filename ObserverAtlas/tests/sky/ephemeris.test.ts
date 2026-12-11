import assert from 'node:assert/strict';
import test from 'node:test';
import { DAY, MAX_TIME, MIN_TIME, OPENING_TIME, PLANETS } from '../../src/contracts.ts';
import { astro } from '../../src/sky/index.ts';
import { asterisms } from '../../src/sky/asterisms.ts';
import reference from './horizons.json' with { type: 'json' };

const rad = Math.PI / 180;
function residual(lon: number, lat: number, distance: number, vector: number[]) {
  const unit = [Math.cos(lat*rad)*Math.cos(lon*rad), Math.cos(lat*rad)*Math.sin(lon*rad), Math.sin(lat*rad)];
  const range = Math.hypot(...vector);
  const cross = [unit[1]*vector[2]-unit[2]*vector[1], unit[2]*vector[0]-unit[0]*vector[2], unit[0]*vector[1]-unit[1]*vector[0]];
  const dot = unit.reduce((sum, value, i) => sum + value*vector[i], 0);
  return [Math.atan2(Math.hypot(...cross), dot) / rad * 60, Math.abs(distance / range - 1)];
}

for (const planet of PLANETS) {
  test(`${planet} agrees with independent Horizons samples`, (t) => {
    const fixture = reference.bodies[planet];
    let maxSolarAngle = 0, maxSolarRange = 0, maxEarthAngle = 0, maxEarthRange = 0, maxPhase = 0;
    for (let index = 0; index < reference.dates.length; index++) {
      const date = reference.dates[index];
      const time = Date.parse(date+'T00:00:00Z');
      const orbit = astro.orbit(planet,time);
      const [angle, fraction] = residual(orbit.lon, orbit.lat, orbit.radius, fixture.orbit[index]);
      maxSolarAngle = Math.max(maxSolarAngle, angle*60);
      maxSolarRange = Math.max(maxSolarRange, fraction*100);
      assert.ok(angle < 1, `${planet} on ${date} heliocentric residual ${angle} arcmin`);
      assert.ok(fraction < 0.001, `${planet} on ${date} heliocentric range difference ${fraction}`);
      const sight = astro.sight(planet,time);
      if ('sight' in fixture) {
        assert.ok(sight);
        const [error, range] = residual(sight.ra, sight.dec, sight.distance, fixture.sight[index]);
        maxEarthAngle = Math.max(maxEarthAngle, error*60);
        maxEarthRange = Math.max(maxEarthRange, range*100);
        maxPhase = Math.max(maxPhase, 100*Math.abs(sight.illuminated-fixture.illuminated[index]));
        // An independent equatorial-to-ecliptic rotation checks both angles
        // used by the orrery's geocentric longitude and latitude readouts.
        const obliquity = (23 + 26/60 + 21.448/3600) * rad;
        const [x,y,z] = fixture.sight[index];
        const ecliptic = [x, Math.cos(obliquity)*y + Math.sin(obliquity)*z,
          -Math.sin(obliquity)*y + Math.cos(obliquity)*z];
        assert.ok(residual(sight.lon,sight.lat,sight.distance,ecliptic)[0] < 1.5);
        assert.ok(error < 1.5, `${planet} on ${date} geocentric residual ${error} arcmin`);
        assert.ok(range < 0.001, `${planet} on ${date} geocentric range difference ${range}`);
        assert.ok(Math.abs(sight.illuminated - fixture.illuminated[index]) < 0.001, `${planet} phase on ${date}`);
      } else {
        assert.equal(sight,null);
      }
    }
    t.diagnostic(`largest solar angle and range residuals: ${maxSolarAngle.toFixed(2)} arcsec, ${maxSolarRange.toFixed(5)}%`);
    if ('sight' in fixture) {
      t.diagnostic(`largest Earth angle, range and phase residuals: ${maxEarthAngle.toFixed(2)} arcsec, ${maxEarthRange.toFixed(5)}%, ${maxPhase.toFixed(5)} percentage points`);
    }
  });
}

test('calendar endpoints and zero-degree longitude crossing stay finite', () => {
  for (const time of [MIN_TIME,OPENING_TIME,MAX_TIME]) {
    for (const body of PLANETS) {
      const orbit = astro.orbit(body,time);
      assert.equal(orbit.body,body);
      assert.ok(orbit.lon>=0 && orbit.lon<360 && orbit.radius>0);
      assert.ok(Math.abs(orbit.lat)<8);
    }
  }
  let previous = astro.orbit('Mercury',OPENING_TIME).lon;
  let wraps = 0;
  for (let day = 1; day <= 100; day++) {
    const current = astro.orbit('Mercury',OPENING_TIME+day*DAY).lon;
    if (previous > 350 && current < 10) wraps += 1;
    const advance = (current-previous+360)%360;
    assert.ok(advance>1 && advance<8);
    previous = current;
  }
  assert.ok(wraps >= 1);
});

test('Mars moves west against the stars around the 2022 opposition while both worlds orbit east', () => {
  const longitudeChange = (a:number,b:number) => (b-a+540)%360-180;
  for (const [date, sign] of [['2022-09-01',1],['2022-12-08',-1],['2023-03-01',1]] as const) {
    const time = Date.parse(date+'T00:00:00Z');
    const start = astro.sight('Mars',time)!;
    const end = astro.sight('Mars',time+DAY)!;
    assert.equal(Math.sign(longitudeChange(start.lon,end.lon)),sign);
    for (const body of ['Earth','Mars'] as const) {
      assert.ok(longitudeChange(astro.orbit(body,time).lon,astro.orbit(body,time+DAY).lon)>0);
    }
  }
});

test('catalog has finite J2000 coordinates, bright named anchors and genuine pattern endpoints', () => {
  assert.equal(astro.stars.length,3783);
  assert.ok(astro.stars.every(star=>star.ra>=0 && star.ra<360 && Math.abs(star.dec)<=90 && Number.isFinite(star.mag)));
  const anchor = astro.stars.find(star=>star.name==='Aldebaran');
  assert.equal(anchor?.group,'Tau');
  assert.ok(Math.abs(anchor!.ra-68.98)<0.02 && Math.abs(anchor!.dec-16.51)<0.02);
  assert.ok(asterisms.length>80 && asterisms.every(([from,to])=>from!==to));
});
