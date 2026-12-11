import test from 'node:test';
import assert from 'node:assert/strict';
import { DAY, MIN_TIME, MAX_TIME } from '../../src/contracts.ts';
import { astro } from '../../src/sky/index.ts';
import { AU_KM, FIRST_VENUS, LAST_VENUS, measuringSpan, exposure, windowFor, parsePins, publishedPair, matchText } from '../../src/eyepiece/model.ts';
import { contactField, angularPixels, wireWidthAtPoint } from '../../src/eyepiece/optics.ts';

test('Venus reproduces five independent Horizons disc diameters and illuminated fractions',t=>{
  const fixtures=[
    ['2024-10-01',84.91801,12.24465],['2025-01-01',55.48396,22.22453],['2025-02-01',37.98469,31.93289],
    ['2025-03-01',14.62840,48.74481],['2025-03-17',2.43708,58.49174],
  ] as const;
  let previousWidth=0,previousLit=1,maxWidthError=0,maxLitError=0;
  for(const [date,lit,width] of fixtures){
    const sample=exposure(astro,'Venus',Date.parse(date+'T00:00:00Z'));
    maxWidthError=Math.max(maxWidthError,Math.abs(width-sample.width));
    maxLitError=Math.max(maxLitError,Math.abs(lit-sample.lit*100));
    assert.ok(sample.width>previousWidth&&sample.lit<previousLit);
    previousWidth=sample.width;previousLit=sample.lit;
  }
  t.diagnostic(`Maximum diameter residual ${maxWidthError.toFixed(4)} arcsec; illumination ${maxLitError.toFixed(5)} percentage points.`);
  assert.ok(maxWidthError<.02);assert.ok(maxLitError<.02);
});

test('micrometer takes the angle between the two tangent lines to a sphere',()=>{
  const distance=1;
  assert.ok(Math.abs(measuringSpan(AU_KM*.5,distance)-60*3600)<1e-9);
  assert.match(matchText(15,20),/narrower/);
  assert.match(matchText(21,20),/wider/);
});
test('a pair of wires and a pinboard field have the same angular calibration',()=>{
  for(const field of [10,20,40,80]){
    for(const opening of [0,1.125,field/2,field]){
      const rightEdge=218+angularPixels(opening,field,196)/2;
      assert.ok(Math.abs(wireWidthAtPoint(rightEdge,field)-opening)<1e-10);
    }
  }
  assert.equal(angularPixels(10,contactField,100),12.5);
});
test('local observations restore dates, preserve a deliberately empty drawer and reject unusable values',()=>{
  assert.deepEqual(parsePins(null),publishedPair());assert.deepEqual(parsePins('[]'),[]);
  const pin=publishedPair()[0];
  const incoming=[null,{...pin,body:'Earth'},{...pin,time:1},pin,pin,{...pin,time:pin.time+DAY,reading:20.125}];
  assert.equal(parsePins(JSON.stringify(incoming)).length,2);
  assert.equal(parsePins(JSON.stringify(incoming))[1].reading,20.1);
  assert.ok(parsePins(JSON.stringify(Array.from({length:10},(_,i)=>({...pin,time:pin.time+i*DAY})))).length===5);
});
test('date window always includes the selected UTC day and respects both limits',()=>{
  for(const t of [MIN_TIME,Date.UTC(1950,0,1),FIRST_VENUS,LAST_VENUS,MAX_TIME]){
    const {start,end}=windowFor(t);
    assert.ok(start<=t&&end>=t&&start>=MIN_TIME&&end<=MAX_TIME&&end>start);
  }
});
