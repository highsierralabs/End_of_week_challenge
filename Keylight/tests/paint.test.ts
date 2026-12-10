import {test} from 'node:test'
import assert from 'node:assert/strict'
import {layout,field,keyIndex} from '../src/stage/field.ts'
import {presets} from '../src/editor/model.ts'
import {pack,neutral} from '../src/editor/articulation.ts'
import {layouts,type Clip} from '../src/contracts.ts'
test('the v2 key order stays stable',()=>{
  assert.equal(layout('Full').keys.map(k=>k.code).join(' '),
  'Escape F1 F2 F3 F4 F5 F6 F7 F8 F9 F10 F11 F12 PrintScreen ScrollLock Pause Insert Home PageUp Delete End PageDown ArrowUp ArrowLeft ArrowDown ArrowRight Backquote Digit1 Digit2 Digit3 Digit4 Digit5 Digit6 Digit7 Digit8 Digit9 Digit0 Minus Equal Backspace Tab KeyQ KeyW KeyE KeyR KeyT KeyY KeyU KeyI KeyO KeyP BracketLeft BracketRight Backslash CapsLock KeyA KeyS KeyD KeyF KeyG KeyH KeyJ KeyK KeyL Semicolon Quote Enter ShiftLeft KeyZ KeyX KeyC KeyV KeyB KeyN KeyM Comma Period Slash ShiftRight ControlLeft MetaLeft AltLeft Space AltRight MetaRight Fn ControlRight NumpadNum NumpadDivide NumpadMultiply NumpadSubtract Numpad7 Numpad8 Numpad9 NumpadAdd Numpad4 Numpad5 Numpad6 Numpad1 Numpad2 Numpad3 NumpadEnter Numpad0 NumpadDecimal')
})
test('a painted shape follows key identity and only lights targeted keys',()=>{
  const preset=presets[0],mask=pack(layout('Compact').keys.filter(k=>/^Key[WASD]$/.test(k.code)).map(keyIndex))
  const c:Clip={...preset.clips[0],pattern:'Solid',mask,zone:'Space'}
  for(const kind of layouts){
    const board=layout(kind)
    const result=field({...preset,clips:[c]},board,2,1)
    assert.deepEqual(board.keys.filter((_,i)=>result[i].some(x=>x>0)).map(k=>k.label),['W','A','S','D'])
  }
})
test('reverse wave mirrors time, reaction suppresses silence',()=>{
  const board=layout('Full'),preset=presets[0],c=preset.clips[0]
  const reverse={...c,motion:{...neutral,reverse:true}}
  const a=field({...preset,clips:[c]},board,7,1)
  const b=field({...preset,clips:[reverse]},board,1,1)
  a.forEach((rgb,i)=>rgb.forEach((v,j)=>assert.ok(Math.abs(v-b[i][j])<1e-8)))
  assert.ok(field({...preset,clips:[{...c,motion:{...neutral,react:100}}]},board,3,0).flat().every(x=>x===0))
})
