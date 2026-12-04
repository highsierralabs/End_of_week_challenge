import assert from 'node:assert/strict';
import test from 'node:test';
import {elapsedTicks,traceFigure} from '../src/logbook/trace-figure.js';

test('elapsed ticks retain exact endpoints, round interior steps and drop an unreadably close final guide',()=>{
  assert.deepEqual(elapsedTicks(1600),[0,400,800,1200,1600]);
  assert.deepEqual(elapsedTicks(725.5),[0,200,400,600,725.5]);
  assert.deepEqual(elapsedTicks(612),[0,200,400,612]);
  assert.deepEqual(elapsedTicks(2.375),[0,0.6,1.2,1.8,2.375]);
  assert.deepEqual(elapsedTicks(0),[0]);
  for(const invalid of [-1,Infinity,NaN]) assert.throws(()=>elapsedTicks(invalid),RangeError);
});

test('both unequal native grids retain every time and amplitude, including endpoints and a single sample at zero',()=>{
  const slip={durationMs:725.5,traceNote:'Test record',channels:[
    {label:'First pen',samples:[0,0.123456789,1]},{label:'Second pen',samples:[1,0.5,0.25,0.75,0]}]};
  const original=structuredClone(slip);
  function coords(figure) {
    return [...figure.matchAll(/<polyline [^>]*points="([^"]*)"/g)].map(m=>m[1].split(' ').map(p=>p.split(',').map(Number)));
  }
  const figure=traceFigure(slip),points=coords(figure);
  const guides=[...figure.matchAll(/<path class="trace-grid" d="([^"]+)"/g)];
  assert.equal(guides.length,2);
  for(const [,path] of guides) {
    const x=[...path.matchAll(/M([\d.e+-]+) 0v48/g)].map(m=>Number(m[1]));
    assert.deepEqual(x.map(px=>Math.round(px/600*725.5*100)/100),[0,200,400,600,725.5]);
  }
  assert.deepEqual(points[0].map(p=>p[0]),[0,300,600]);
  assert.deepEqual(points[1].map(p=>p[0]),[0,150,300,450,600]);
  assert.equal(points[0][1][0]/600*slip.durationMs,362.75);
  assert.equal(points[1][3][0]/600*slip.durationMs,544.125);
  assert.ok(Math.abs((1-points[0][1][1]/48)-0.123456789)<1e-12);
  assert.deepEqual(points[1].map(p=>p[1]),[0,24,36,12,48]);
  assert.deepEqual(slip,original);
  const singleton=traceFigure({...slip,channels:[{label:'Lone sample',samples:[0.75]},slip.channels[1]]});
  assert.deepEqual(coords(singleton)[0],[[0,12]]);
  assert.match(singleton,/d="M0,12l0 0"/);
  assert.ok(coords(traceFigure({...slip,durationMs:0})).flat().every(([x])=>x===0));
});
