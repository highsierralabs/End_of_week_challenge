import {glideAt} from './camera.ts'
import * as T from 'three'
import {RoundedBoxGeometry} from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import {caps, type Show, type Stage, type Hardware} from '../contracts.ts'
import {field,layout,type Board,type RGB} from './field.ts'
import {landscape} from './sky.ts'
import {keyGeometry,keyMaterial,legends,auraMaterial} from './caps.ts'
import {flat} from './simple.ts'
import {exhibit} from './exhibit.ts'
import {switchColors,switchDepth,Stroke,spread} from './motion.ts'

const finishColors={Graphite:0x302841,Chrome:0xbac4e7,Violet:0x7532ae,Rose:0xe36399}
const clamp=(x:number,lo:number,hi:number)=>Math.min(hi,Math.max(lo,x))
type View=Parameters<Stage['view']>[0]
const limitDpr=()=>Math.min(2,window.devicePixelRatio||1)
function release(root:T.Object3D){
  root.traverse(obj=>{
    if(obj instanceof T.Mesh){
      obj.geometry.dispose()
      const m=obj.material as T.Material
      if(m instanceof T.ShaderMaterial)m.uniforms.atlas?.value.dispose()
      m.dispose()
      if(obj instanceof T.InstancedMesh)obj.dispose()
    }
  })
  root.clear()
}

function build(board:Board){
  const {width:w,depth:d,keys}=board
  const root=new T.Group()
  const deck=new T.MeshStandardMaterial({roughness:.3,metalness:.46})
  function slab(width:number,height:number,depth:number,y:number,r:number,material:T.Material){
    const box=new T.Mesh(new RoundedBoxGeometry(width,height,depth,3,r),material)
    box.position.y=y;root.add(box)
    return box
  }
  slab(w+.79,.46,d+.77,-.33,.18,deck)
  slab(w+.795,.042,d+.775,-.405,.019,new T.MeshBasicMaterial({color:0x48205b}))
  slab(w+.74,.13,d+.72,-.095,.062,deck)
  slab(w+.59,.053,d+.57,-.018,.025,new T.MeshBasicMaterial({color:0x10091f}))
  // Floating cases expose a few status lights above the arrow or number cluster.
  if(w>16){
    const full=w>20
    const lightZ=full?-d*.5+.55:d*.5-2.48
    const cx=full?w*.5-2:w*.5-1.5
    const inset=new T.Mesh(new RoundedBoxGeometry(2.32,.066,.47,3,.03),new T.MeshBasicMaterial({color:0x281d38}))
    inset.position.set(cx,.043,lightZ)
    root.add(inset)
    for(let i=0;i<3;i++){
      const led=new T.Mesh(new RoundedBoxGeometry(.429,.029,.086,2,.014),new T.MeshBasicMaterial({color:[0x42eaf9,0x9b6aff,0xff44b0][i]}))
      led.position.set(cx+(i-1)*.65,.09,lightZ)
      root.add(led)
    }
  }
  const trim=new T.MeshStandardMaterial({color:0x605975,metalness:.7,roughness:.28})
  const head=new T.MeshBasicMaterial({color:0x100a1f})
  for(const x of [-1,1])for(const z of [-1,1]){
    const bolt=new T.Mesh(new T.CylinderGeometry(.075,.075,.045,16),trim)
    bolt.position.set(x*(w/2+.165),.015,z*(d/2+.165));root.add(bolt)
    const socket=new T.Mesh(new T.CylinderGeometry(.034,.034,.048,6),head)
    socket.position.copy(bolt.position);root.add(socket)
  }
  const strip=new T.InstancedMesh(new T.BoxGeometry(1,.035,.032),new T.MeshBasicMaterial(),Math.ceil(w))
  for(let i=0;i<strip.count;i++){
    strip.setMatrixAt(i,new T.Matrix4().makeScale((w-.25)/strip.count*.985,1,1).setPosition(
      ((i+.5)/strip.count-.5)*(w-.25),-.183,d/2+.387))
  }
  root.add(strip)
  const stripKeys=Array.from({length:strip.count},(_,i)=>{
    const x=((i+.5)/strip.count-.5)*w
    return keys.map((k,index)=>({index,d:Math.abs(k.x-x)+Math.abs(k.z-d*.5)*.6})).sort((a,b)=>a.d-b.d).slice(0,4)
  })
  const shadow=new T.Mesh(new T.PlaneGeometry(w*1.4,d*1.7).rotateX(-Math.PI/2),new T.ShaderMaterial({
    transparent:true,depthWrite:false,uniforms:{tint:{value:new T.Color()}},
    vertexShader:`varying vec2 p;void main(){
      p=(uv-.5)*vec2(1.4,1.7);
      gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
    }`,
    fragmentShader:`varying vec2 p;uniform vec3 tint;void main(){
      vec2 v=max(abs(p)-vec2(.481,.49),vec2(0.));
      float d=length(v*vec2(1.6,1.));
      float a=1.-smoothstep(.03,.28,d);
      gl_FragColor=vec4(tint*(.5+.5*p.y)*(.4+smoothstep(.03,.14,d)),a*.92);
    }`
  }))
  shadow.position.y=-.591
  shadow.renderOrder=-1
  root.add(shadow)
  const cap=keyMaterial(legends(board)), lamps=auraMaterial()
  const switches=new T.MeshStandardMaterial({roughness:.48})
  const group=new T.InstancedMesh(keyGeometry(),cap,keys.length)
  const light=new T.InstancedMesh(new T.PlaneGeometry(1,1).rotateX(-Math.PI/2),lamps,keys.length)
  const stems=new T.InstancedMesh(new T.BoxGeometry(.64,.22,.64),switches,keys.length)
  const sockets=new T.InstancedMesh(new RoundedBoxGeometry(1,.038,1,1,.018),new T.MeshBasicMaterial(),keys.length)
  const m=new T.Matrix4()
  keys.forEach(({x,z,w,h},i)=>{
    light.setMatrixAt(i,m.makeScale(w+2.1,1,h+2.1).setPosition(x,.069,z))
    sockets.setMatrixAt(i,m.makeScale(w-.11,1,h-.11).setPosition(x,.031,z))
    stems.setMatrixAt(i,m.makeTranslation(x,.141,z))
    group.setMatrixAt(i,m.makeScale(w,1,h).setPosition(x,.192,z))
  })
  root.add(stems,sockets,group,light)
  const color=new T.Color()
  let lastPress=-1,lastAmount=0,priorSwitch:Hardware['switches']|undefined
  function update(rgb:RGB[],hw:Hardware,press:number,amount:number){
    deck.color.setHex(finishColors[hw.finish])
    switches.color.setHex(switchColors[hw.switches])
    cap.uniforms.capType.value=caps.indexOf(hw.caps)
    cap.uniforms.glow.value=lamps.uniforms.glow.value=hw.glow
    if(lastAmount!==amount||lastPress!==press||priorSwitch!==hw.switches){
      for(const i of [lastPress,press]){
        if(i<0||!keys[i])continue
        const {w,h,x,z}=keys[i]
        const depth=press===i?switchDepth[hw.switches]*amount:0
        group.setMatrixAt(i,m.makeScale(w,1,h).setPosition(x,.192-depth,z))
        stems.setMatrixAt(i,m.makeScale(1,1-depth/.22,1).setPosition(x,.141-depth/2,z))
      }
      group.instanceMatrix.needsUpdate=true
      stems.instanceMatrix.needsUpdate=true
      lastAmount=amount;lastPress=press;priorSwitch=hw.switches
    }
    for(let i=0;i<rgb.length;i++){
      color.setRGB(...rgb[i])
      if(i===press)color.lerp(new T.Color(1,1,1),.21+.59*amount)
      group.setColorAt(i,color)
      light.setColorAt(i,color)
      sockets.setColorAt(i,color.multiplyScalar(.052+hw.glow*.21))
    }
    const avg=shadow.material.uniforms.tint.value as T.Color
    avg.setRGB(0,0,0)
    for(const [i,near] of stripKeys.entries()){
      let r=0,g=0,b=0
      for(const {index} of near){r+=rgb[index][0];g+=rgb[index][1];b+=rgb[index][2]}
      color.setRGB(r/4,g/4,b/4).multiplyScalar(hw.glow)
      strip.setColorAt(i,color)
      avg.add(color)
    }
    avg.multiplyScalar(.55/strip.count)
    for(const mesh of [group,light,sockets,strip])mesh.instanceColor!.needsUpdate=true
  }
  return {root,group,update}
}

export function createStage(canvas:HTMLCanvasElement):Stage & {inspect(on:boolean):void}{
  // Windows WebKit loses the composited WebGL layer after a backing resize,
  // although the framebuffer remains readable. Present it through a 2D canvas
  // on that port only. Other browsers retain the direct WebGL path.
  const bridge=navigator.platform==='Win32'&&/Version\/.* Safari\//.test(navigator.userAgent)
  const surface=bridge?document.createElement('canvas'):canvas
  const gl=surface.getContext('webgl2',{antialias:true,alpha:false,preserveDrawingBuffer:true})
  if(!gl)return {...flat(canvas),inspect(){}}
  const presenter=bridge?canvas.getContext('2d',{alpha:false}):null
  const renderer=new T.WebGLRenderer({canvas:surface,context:gl,alpha:false,antialias:true,preserveDrawingBuffer:true})
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(29,1,.1,180)
  const fill=new T.HemisphereLight(0xb9d4ff,0x944bbc,2.2)
  const rim=new T.DirectionalLight(0xff48c0,4)
  rim.position.set(-5,4,-9)
  const front=new T.DirectionalLight(0x9bdcff,3)
  front.position.set(7,4,6)
  scene.add(fill,rim,front)
  let sky:T.CanvasTexture|undefined
  let w=0,h=0,current:Show|undefined,beat=0,energy=0
  let board:Board,assembly:ReturnType<typeof build>,kind:Hardware['layout']|undefined
  let angle=0,tilt=.922,zoom=1,mode:View='Hero',dirty=true
  let output:readonly [number,number]|null=null,glide=false
  let inspecting=false,sample:ReturnType<typeof exhibit>|undefined,yaw=-.54
  const stroke=new Stroke(),reduced=matchMedia('(prefers-reduced-motion: reduce)')
  let request=0
  let disposed=false
  const ray=new T.Raycaster(),cursor=new T.Vector2()
  function frame(){
    const a=w/h, full=mode==='Top', detail=mode==='Detail'
    const centerY=full?.55:detail?.574:.607
    const movement=glide?glideAt(beat,current!.bars,a<.8):{yaw:0,tilt:0,push:1}
    const yaw=angle+movement.yaw
    const normalPitch=mode==='Hero'?clamp(tilt-clamp((a-2.65)*.19,0,.48),.22,1.57):tilt
    const pitch=clamp(normalPitch+movement.tilt,.24,1.5707)
    const dir=new T.Vector3(Math.sin(yaw)*Math.cos(pitch),Math.sin(pitch),Math.cos(yaw)*Math.cos(pitch))
    camera.aspect=a
    camera.position.copy(dir);camera.lookAt(0,0,0)
    const right=new T.Vector3(1,0,0).applyQuaternion(camera.quaternion)
    const up=new T.Vector3(0,1,0).applyQuaternion(camera.quaternion)
    const f=Math.tan(camera.fov*Math.PI/360)
    const targetWidth=.933-.116*clamp((a-1.9)/.65,0,1)
    const targetHeight=full?.82:.65
    let minY=Infinity,maxY=-Infinity,distance=0
    const points=[]
    for(const x of [-1,1])for(const y of [-.56,.62])for(const z of [-1,1]){
      const v=new T.Vector3(x*(board.width+.8)/2,y,z*(board.depth+.8)/2)
      const X=v.dot(right),Y=v.dot(up),D=v.dot(dir)
      points.push({Y,D})
      distance=Math.max(distance,D+Math.abs(X)/(a*f*targetWidth),D+Math.abs(Y)/(f*targetHeight))
    }
    // Never put the camera inside the case during a steep rotated close-up.
    distance=Math.max(Math.max(...points.map(p=>p.D))+2,distance/(zoom*movement.push*(detail?1.69:1)))
    for(const {Y,D} of points){
      minY=Math.min(minY,Y/(distance-D)/f/2)
      maxY=Math.max(maxY,Y/(distance-D)/f/2)
    }
    camera.far=Math.max(180,distance+60)
    camera.position.copy(dir).multiplyScalar(distance)
    camera.setViewOffset(w,h,0,(.5-centerY-(minY+maxY)/2)*h,w,h)
    camera.updateProjectionMatrix();camera.updateMatrixWorld()
    dirty=false
  }
  function draw(show:Show,t:number,e:number){
    if(disposed)return
    current=show;beat=t;energy=e
    const bounds=canvas.getBoundingClientRect()
    const ratio=output?1:Math.min(limitDpr(),Math.sqrt(3600000/Math.max(1,bounds.width*bounds.height)))
    const width=output?.[0]??Math.round(bounds.width*ratio),height=output?.[1]??Math.round(bounds.height*ratio)
    if(!width||!height)return
    if(w!==width||h!==height){
      w=width;h=height;renderer.setSize(w,h,false)
      if(presenter){canvas.width=w;canvas.height=h}
      sky?.dispose()
      sky=new T.CanvasTexture(landscape(w/h));sky.colorSpace=T.SRGBColorSpace
      scene.background=sky;dirty=true
    }
    if(kind!==show.hardware.layout){
      if(assembly){scene.remove(assembly.root);release(assembly.root)}
      kind=show.hardware.layout;board=layout(kind)
      assembly=build(board)
      scene.add(assembly.root);stroke.clear();dirty=true
    }
    if(dirty||glide)frame()
    const colors=field(show,board,t,e)
    const now=performance.now(),amount=stroke.sample(show.hardware.switches,now,reduced.matches)
    if(inspecting){
      sample??=exhibit()
      const k=board.keys.findIndex(key=>key.code==='KeyK')
      sample.draw(renderer,w,h,ratio,show.hardware,colors[k],amount,yaw+(glide?glideAt(t,show.bars,false).yaw:0),canvas.parentElement?.classList.contains('expanded')??false)
    }else{
      assembly.update(colors,show.hardware,stroke.key,amount)
      renderer.render(scene,camera)
    }
    presenter?.drawImage(surface,0,0)
    if(!request&&stroke.needsFrame(now,reduced.matches)){
      request=requestAnimationFrame(()=>{request=0;redraw()})
    }
  }
  function redraw(){if(current)draw(current,beat,energy)}
  const observer=new ResizeObserver(redraw)
  observer.observe(canvas)
  const pointers=new Map<number,{x:number,y:number}>()
  let x0=0,y0=0,a0=0,t0=0,span0=1,zoom0=1,moved=false,downAt=0
  let lastTap=-Infinity,lastX=0,lastY=0
  const events=new AbortController()
  const opt={signal:events.signal}
  function reset(){
    stroke.clear();lastTap=-Infinity
    if(inspecting)yaw=-.54
    else{
      angle=mode==='Detail'?-.30:0
      tilt=mode==='Hero'?.922:mode==='Top'?1.5707:.58
      zoom=1
    }
    dirty=true;redraw()
  }
  function anchor(x:number,y:number){
    x0=x;y0=y;a0=inspecting?yaw:angle;t0=tilt
  }
  canvas.addEventListener('pointerdown',ev=>{
    if(!assembly||ev.button!==0||pointers.size>=2)return
    canvas.setPointerCapture(ev.pointerId)
    pointers.set(ev.pointerId,{x:ev.clientX,y:ev.clientY})
    if(pointers.size===2){
      moved=true;lastTap=-Infinity;stroke.clear();zoom0=zoom;span0=spread(pointers.values())
      redraw();return
    }
    anchor(ev.clientX,ev.clientY);moved=false;downAt=performance.now()
    const rect=canvas.getBoundingClientRect()
    cursor.set(2*(x0-rect.left)/rect.width-1,1-2*(y0-rect.top)/rect.height)
    ray.setFromCamera(cursor,camera)
    const id=inspecting?0:ray.intersectObject(assembly.group,false)[0]?.instanceId??-1
    stroke.begin(id,downAt)
    redraw()
  },opt)
  canvas.addEventListener('pointermove',ev=>{
    if(!pointers.has(ev.pointerId))return
    pointers.set(ev.pointerId,{x:ev.clientX,y:ev.clientY})
    if(pointers.size===2){
      if(inspecting)return
      zoom=clamp(zoom0*spread(pointers.values())/span0,.7,1.92)
    }else{
      const dx=ev.clientX-x0,dy=ev.clientY-y0
      if(!moved&&Math.hypot(dx,dy)<5)return
      moved=true;stroke.clear()
      if(inspecting)yaw=a0+dx*.009
      else{angle=a0-dx*.006;tilt=clamp(t0+dy*.005,.22,1.57)}
    }
    dirty=true;redraw()
  },opt)
  function end(ev:PointerEvent){
    if(!pointers.delete(ev.pointerId))return
    if(pointers.size){
      const [p]=pointers.values()
      anchor(p.x,p.y)
      return
    }
    const now=performance.now()
    if(moved||ev.type!=='pointerup'){lastTap=-Infinity;stroke.clear()}
    else{
      stroke.end(now,reduced.matches)
      if(ev.pointerType==='touch'&&now-downAt<285){
        if(now-lastTap<300&&Math.hypot(lastX-x0,lastY-y0)<22){reset();return}
        lastTap=now;lastX=x0;lastY=y0
      }else lastTap=-Infinity
    }
    redraw()
  }
  canvas.addEventListener('lostpointercapture',end,opt)
  canvas.addEventListener('pointerup',end,opt)
  canvas.addEventListener('pointercancel',end,opt)
  canvas.addEventListener('wheel',ev=>{
    if(ev.ctrlKey||ev.metaKey||inspecting)return
    ev.preventDefault();zoom=clamp(zoom*Math.exp(-clamp(ev.deltaY,-130,130)*.0013),.7,1.92)
    dirty=true;redraw()
  },{...opt,passive:false})
  canvas.addEventListener('webglcontextrestored',()=>{dirty=true;redraw()},opt)
  return {backend:'webgl',draw,frameOutput(size,move){
    output=size;glide=move;dirty=true;redraw()
  },view(next){
    inspecting=false;mode=next;reset()
  },inspect(on){
    inspecting=on;stroke.clear();lastTap=-Infinity
    if(on)yaw=-.54
    redraw()
  },dispose(){
    disposed=true;events.abort();observer.disconnect();cancelAnimationFrame(request)
    if(sample){release(sample.root);sample.dispose()}
    release(scene);sky?.dispose();renderer.dispose()
  }}
}
