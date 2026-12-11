import test from 'node:test';
import assert from 'node:assert/strict';
import {astro} from '../../src/sky/index.ts';
import {DAY,OPENING_TIME} from '../../src/contracts.ts';
import {BOARD,FORMATS,HUB_RADIUS,PAGE,PUNCH_RADIUS,RULE_HUB,RULE_LENGTH,SUN_CAP,TIP_RADIUS,WASHERS,atMidnight,builtOrder,formatInstant,handPath,longitudeOf,longitudeText,partBounds,partLocation,pieces,radial,rulePath,setting,shortError,wholeMark} from '../../src/paperkit/geometry.ts';
import fixture from '../sky/horizons.json' with {type:'json'};

test('one dimensioned hand per planet reaches the exact labelled radius from the shared pin',()=>{
  assert.equal(pieces.length,8);assert.equal(builtOrder[0].planet,'Neptune');
  const bounds=pieces.map(partBounds);
  for(const piece of pieces){
    const p=partLocation(7-piece.idx),b=bounds[piece.idx],q=radial(p,piece.radius,0);
    assert.ok(b.left<p.x-PUNCH_RADIUS && p.x+PUNCH_RADIUS<b.right);
    assert.ok(b.top<p.y-PUNCH_RADIUS && p.y+PUNCH_RADIUS<b.bottom);
    assert.equal(q.x-p.x,piece.radius);assert.equal(q.y,p.y);
    assert.ok(b.left>=8&&b.right<=PAGE.width-8&&b.top>=30&&b.bottom<=PAGE.height-8);
    assert.ok(handPath(piece.radius).endsWith('Z'));
    if(piece.idx){const next=bounds[piece.idx-1];assert.ok(b.bottom<next.top);assert.ok(piece.radius-pieces[piece.idx-1].radius>2*TIP_RADIUS)}
  }
  assert.ok(HUB_RADIUS-PUNCH_RADIUS>4.5);
  assert.ok(pieces.at(-1)!.radius+TIP_RADIUS<76);
  assert.ok(builtOrder[0].radius>builtOrder.at(-1)!.radius);
  assert.ok(rulePath().includes('H79'));assert.ok(RULE_HUB.x+RULE_LENGTH<SUN_CAP.x-8);
  assert.ok(SUN_CAP.x+8<WASHERS[0].x-4.5);
  assert.equal(new Set(builtOrder.map(p=>p.radius)).size,8);
});
test('one true-mm artwork rectangle fits common sheet sizes with printer margins',()=>{
  for(const paper of Object.values(FORMATS)){
    assert.ok((paper.width-PAGE.width)/2>=10);
    assert.ok((paper.height-PAGE.height)/2>12);
    assert.ok(BOARD.x-BOARD.r>0&&BOARD.y+BOARD.r<PAGE.height);
  }
});
test('8 December 2022 setting card agrees with eight independent heliocentric JPL vectors',()=>{
  const idx=fixture.dates.indexOf('2022-12-08');
  const angles=setting(astro,OPENING_TIME);
  for(const [i,p] of pieces.entries()){
    const [x,y]=fixture.bodies[p.planet].orbit[idx];
    const reference=Math.atan2(y,x)*180/Math.PI;
    assert.ok(Math.abs(shortError(angles[i],reference))<.02);
    assert.ok(Math.abs(shortError(longitudeOf(BOARD,radial(BOARD,p.radius,angles[i])),reference))<.02);
  }
  assert.equal(longitudeText(angles[3]),'75.7°');assert.equal(wholeMark(angles[3]),76);
  assert.equal(longitudeText(359.97),'0.0°');assert.equal(wholeMark(359.97),0);
  assert.equal(wholeMark(359.4),359);
});
test('UTC linked times keep fractional seconds and manually chosen dates use midnight',()=>{
  assert.match(formatInstant(OPENING_TIME+13*3600000+125),/13:00:00\.125 UTC/);
  assert.equal(atMidnight('2022-12-08'),OPENING_TIME);assert.equal(atMidnight('1800-01-01'),Date.UTC(1800,0,1));
  assert.equal(atMidnight('2051-01-01'),null);assert.equal(atMidnight('1900-02-29'),null);
  assert.equal(atMidnight('2024-02-29')!+DAY,Date.UTC(2024,2,1));
});
