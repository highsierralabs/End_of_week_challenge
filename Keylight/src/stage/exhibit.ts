import * as T from 'three'
import {RoundedBoxGeometry} from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import {caps,type Hardware} from '../contracts.ts'
import {keyGeometry,keyMaterial,legends} from './caps.ts'
import {switchColors,switchDepth,limit,travel} from './motion.ts'
import type {RGB} from './field.ts'

const pitch=.285,partY=[2.14,.87,-.24,-1.39,-2.39]
const kindHex={Linear:'#ff568a',Tactile:'#ffbc63',Clicky:'#53e7ff'}

/** The orthographic view and the printed leaders share five datums. */
function plate(w:number,h:number,span:number,center:number,kind:Hardware['switches'],density:number){
  const image=document.createElement('canvas')
  image.width=w;image.height=h
  const ctx=image.getContext('2d')!,x=w*.5,y=h*center,unit=h/span
  const grad=ctx.createRadialGradient(x,y,0,x,y,Math.max(w*.58,h*.66))
  grad.addColorStop(0,'#281639');grad.addColorStop(.55,'#100d22');grad.addColorStop(1,'#080717')
  ctx.fillStyle=grad;ctx.fillRect(0,0,w,h)
  const dot=limit(unit*.46,14*density,44*density)
  for(let u=x%dot;u<w;u+=dot)for(let v=y%dot;v<h;v+=dot){
    ctx.fillStyle='#9f83cd41';ctx.fillRect(u,v,1.3*density,1.3*density)
  }
  const fog=ctx.createRadialGradient(x,y,0,x,y,unit*3.35)
  fog.addColorStop(0,kindHex[kind]+'36');fog.addColorStop(1,'transparent')
  ctx.fillStyle=fog;ctx.fillRect(0,0,w,h)
  ctx.lineWidth=density;ctx.strokeStyle='#dfbfff40'
  ctx.setLineDash([3*density,6*density]);ctx.beginPath()
  ctx.moveTo(x,y-3*unit);ctx.lineTo(x,y+3*unit);ctx.stroke();ctx.setLineDash([])
  const size=Math.min(w*.036,limit(h*.037,11*density,17*density))
  ctx.font='600 '+size+'px "Segoe UI", Arial, sans-serif'
  ctx.textBaseline='middle'
  partY.forEach((part,i)=>{
    const side=i%2===0?-1:1
    const v=y-part*Math.cos(pitch)*unit
    const title=['Keycap',kind+' stem','Spring','Housing','LED board'][i]
    const color=i===1?kindHex[kind]:'#e1ddff'
    const start=x+side*unit*[1.14,.84,.46,1.04,1.24][i]
    const delta=Math.max(1.36*unit,Math.min(2.34*unit,x-ctx.measureText(title).width-13*density))
    const end=x+side*delta
    ctx.lineWidth=density
    ctx.strokeStyle=i===1?kindHex[kind]+'b0':'#b2a3dc94'
    ctx.beginPath();ctx.moveTo(start,v);ctx.lineTo(end,v);ctx.stroke()
    ctx.fillStyle=color
    ctx.beginPath();ctx.arc(start,v,2.05*density,0,Math.PI*2);ctx.fill()
    ctx.textAlign=side<0?'right':'left'
    ctx.fillText(title,end+side*7*density,v,Math.max(1,x-delta-12*density))
  })
  // This extra room exists on a wide stage. Keep the centre clear for all five leaders.
  const sideSpace=x-2.34*unit-ctx.measureText('Tactile stem').width-30*density
  if(sideSpace>222*density && h>237*density){
    const label=kindHex[kind]
    const titles={
      Linear:['An even descent','The stem moves at a steady','pace until the key bottoms out.'],
      Tactile:['A gentle bump','The stem briefly slows near','the middle of the press.'],
      Clicky:['A quick snap','The stem jumps through','the middle of its stroke.']
    }
    const [title,line1,line2]=titles[kind]
    const margin=Math.min(w*.082,(sideSpace-183*density)*.5)
    const right=w-margin-175*density
    const top=y-48*density
    ctx.textAlign='left';ctx.fillStyle=label
    ctx.font='bold '+11*density+'px Consolas, monospace'
    ctx.fillText(kind.toUpperCase()+'   /   SWITCH',margin,top)
    ctx.fillText('TRAVEL SKETCH',right,top)
    ctx.font='600 '+19*density+'px "Segoe UI", Arial, sans-serif'
    ctx.fillStyle='#f3f0ff'
    ctx.fillText(title,margin,top+30*density)
    ctx.font=13*density+'px "Segoe UI", Arial, sans-serif'
    ctx.fillStyle='#c3bcd8'
    ctx.fillText(line1,margin,top+58*density)
    ctx.fillText(line2,margin,top+77*density)
    const start=top+23*density
    ctx.strokeStyle='#7368916b'
    ctx.beginPath()
    for(let i=0;i<=4;i++){
      const step=i/4
      ctx.moveTo(right+step*170*density,start);ctx.lineTo(right+step*170*density,start+59*density)
      ctx.moveTo(right,start+step*59*density);ctx.lineTo(right+170*density,start+step*59*density)
    }
    ctx.stroke()
    ctx.lineWidth=2.5*density;ctx.strokeStyle=label
    ctx.beginPath()
    for(let i=0;i<=80;i++){
      const t=i/80
      ctx.lineTo(right+t*170*density,start+travel(kind,t)*59*density)
    }
    ctx.stroke()
    ctx.font=11*density+'px "Segoe UI", Arial, sans-serif'
    ctx.fillText('Rest',right,start+75*density)
    ctx.textAlign='right';ctx.fillText('Pressed',right+170*density,start+75*density)
  }
  const texture=new T.CanvasTexture(image)
  texture.colorSpace=T.SRGBColorSpace
  return texture
}

export function exhibit(){
  const scene=new T.Scene()
  const root=new T.Group(),camera=new T.OrthographicCamera(-1,1,1,-1,.1,100)
  camera.position.set(0,12*Math.sin(pitch),12*Math.cos(pitch))
  camera.lookAt(0,0,0)
  scene.add(root)
  function shine(color:number,strength:number,x:number,y:number,z:number){
    const lamp=new T.DirectionalLight(color,strength)
    lamp.position.set(x,y,z);scene.add(lamp)
  }
  shine(0xf9f6ff,2.4,-3,6,5);shine(0xff70ce,3.1,-3,2,-4);shine(0x67e9ff,2.9,4,1,-1)
  scene.add(new T.HemisphereLight(0xe3dfff,0x624875,1.38))
  const mat=(color:number,metalness=0)=>new T.MeshStandardMaterial({color,metalness,roughness:.32})
  const silver=mat(0xcad7fa,.45),gold=mat(0xffbe58,.35),body=mat(0x403652),black=mat(0x110d25)
  const circuit=mat(0x12485c),plastic=mat(0xffffff)
  const glow=new T.MeshBasicMaterial()
  const windowMat=new T.MeshStandardMaterial({color:0x8774aa,transparent:true,opacity:.59,depthWrite:false,roughness:.18})
  const groups=partY.map(y=>{const group=new T.Group();group.position.y=y;root.add(group);return group})
  const [top,stem,coil,box,pcb]=groups
  function add(part:T.Group,shape:T.BufferGeometry,m:T.Material,x:number,y:number,z:number){
    const mesh=new T.Mesh(shape,m)
    mesh.position.set(x,y,z);part.add(mesh);return mesh
  }
  function block(part:T.Group,m:T.Material,w:number,h:number,d:number,x=0,y=0,z=0,r=.039){
    return add(part,new RoundedBoxGeometry(w,h,d,2,r),m,x,y,z)
  }
  function pin(part:T.Group,m:T.Material,r:number,h:number,x:number,y:number,z:number){
    return add(part,new T.CylinderGeometry(r,r,h,28),m,x,y,z)
  }
  const cap=keyMaterial(legends({width:1,depth:1,keys:[{x:0,z:0,w:1,h:1,label:'K',code:'KeyK',edge:false}]}))
  const key=new T.InstancedMesh(keyGeometry(),cap,1)
  key.setMatrixAt(0,new T.Matrix4().makeScale(1.9,1.72,1.9).setPosition(0,-.335,0))
  key.frustumCulled=false;top.add(key)
  block(top,black,1.57,.061,1.57,0,-.335)
  block(top,glow,1.53,.036,1.53,0,-.37)
  block(stem,plastic,.83,.27,.82,0,-.102)
  block(stem,plastic,.66,.46,.19,0,.19)
  block(stem,plastic,.19,.46,.66,0,.19)
  pin(stem,plastic,.146,.23,0,-.305,0)
  for(const sign of [-1,1]){
    block(stem,plastic,.107,.39,.45,.443*sign,-.12)
    block(stem,plastic,.16,.14,.47,.42*sign,-.24)
  }
  const jacket=block(stem,silver,.981,.13,1.005,0,-.15)
  const bump=block(stem,gold,.33,.16,.14,0,-.165,.446)
  bump.rotation.x=.52
  class Spring extends T.Curve<T.Vector3>{
    constructor(){super()}
    getPoint(t:number,target=new T.Vector3()){
      const a=t*Math.PI*2*6.5
      return target.set(.237*Math.cos(a),t*.89-.445,.237*Math.sin(a))
    }
  }
  add(coil,new T.TubeGeometry(new Spring(),208,.035,9,false),silver,0,0,0)
  for(const sign of [-1,1]){
    const ring=add(coil,new T.TorusGeometry(.237,.035,9,36),silver,0,sign*.445,0)
    ring.rotation.x=Math.PI/2
  }
  block(box,body,1.43,.19,1.43,0,-.21)
  block(box,black,1.09,.065,1.09,0,-.109)
  pin(box,silver,.15,.21,0,-.005,0)
  pin(box,black,.086,.225,0,.004,0)
  for(const sign of [-1,1]){
    block(box,body,.19,.39,1.32,.598*sign,.04)
    block(box,windowMat,1.23,.34,.17,0,.04,.588*sign)
    block(box,silver,.125,.26,.63,.48*sign,.122)
    block(box,body,.146,.268,.27,.73*sign,-.101)
    block(box,gold,.105,.38,.073,.422*sign,-.398,.32*sign)
    block(box,gold,.105,.28,.062,.422*sign,.026,.32*sign)
    block(box,windowMat,.174,.079,1.28,.588*sign,.263)
    block(box,windowMat,1.29,.079,.174,0,.263,.588*sign)
  }
  block(box,glow,.53,.072,.057,0,-.178,.709)
  block(pcb,circuit,1.95,.096,1.95,0,0,0,.054)
  block(pcb,black,1.91,.094,1.91,0,-.082)
  block(pcb,glow,1.86,.032,1.86,0,-.132)
  for(const sign of [-1,1]){
    for(const corner of [-1,1]){
      pin(pcb,gold,.105,.027,sign*.795,.058,corner*.795)
      pin(pcb,black,.063,.03,sign*.795,.06,corner*.795)
    }
    pin(pcb,gold,.129,.02,.422*sign,.059,.32*sign)
    pin(pcb,black,.077,.023,.422*sign,.061,.32*sign)
    for(let i=0;i<3;i++){
      block(pcb,gold,.023,.012,.55,sign*(.51+.074*i),.053,sign*.41)
      block(pcb,gold,.56,.012,.023,sign*(.51+.074*i-.272),.053,sign*(.68+.074*i))
    }
  }
  block(pcb,silver,.55,.071,.38,0,.088)
  block(pcb,glow,.46,.106,.31,0,.136)
  const tint=new T.Color(),white=new T.Color(1,1,1)
  let texture:T.CanvasTexture|undefined,stamp=''
  function draw(renderer:T.WebGLRenderer,w:number,h:number,density:number,hw:Hardware,rgb:RGB,depth:number,yaw:number,expanded:boolean){
    const name=hw.switches
    const signature=[w,h,density,name,expanded].join('/')
    if(signature!==stamp){
      stamp=signature
      // A presentation overlays the Play button at the bottom centre.
      const pad=expanded?Math.min(.29,64*density/h):0
      const span=Math.max(6.62,6.52*h/w,5.8/(1-Math.min(.37,51*density/h)-pad))
      const center=.5+limit(24*density/h,.033,.105)-pad/2
      camera.top=span*center;camera.bottom=span*(center-1)
      camera.left=-span*w/h*.5;camera.right=-camera.left
      camera.updateProjectionMatrix()
      texture?.dispose();texture=plate(w,h,span,center,name,density)
      scene.background=texture
      plastic.color.setHex(switchColors[name])
      jacket.visible=name==='Clicky';bump.visible=name==='Tactile'
      coil.scale.x=coil.scale.z=name==='Linear'?.85:name==='Clicky'?1.08:1
    }
    root.rotation.y=yaw
    const travel=depth*switchDepth[name]*2.6
    top.position.y=partY[0]-travel;stem.position.y=partY[1]-travel
    coil.scale.y=1-travel*.97;coil.position.y=partY[2]-travel*.5
    tint.setRGB(...rgb)
    glow.color.copy(tint).multiplyScalar(.35+hw.glow*.59)
    cap.uniforms.glow.value=hw.glow;cap.uniforms.capType.value=caps.indexOf(hw.caps)
    key.setColorAt(0,tint.lerp(white,depth*.52))
    key.instanceColor!.needsUpdate=true
    renderer.render(scene,camera)
  }
  return {root,draw,dispose(){texture?.dispose()}}
}
