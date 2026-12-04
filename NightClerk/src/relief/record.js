import {durationMs} from '../comparison/model.js';
export const integer=(random,low,high)=>low+Math.floor(random()*(high-low+1));
export const pick=(random,values)=>values[integer(random,0,values.length-1)];
export function reading(id,label,instrument,value,result,title,columns,rows) {
  return {id,label,instrument,value,result,exhibit:{title,columns,rows}};
}
export function channel(id,label,valueAt) {
  return {id,label,samples:Array.from({length:durationMs/4+1},(_,i)=>valueAt(i*4))};
}
