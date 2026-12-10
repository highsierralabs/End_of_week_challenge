import fields from './fields.glsl'
import sky from './sky.glsl'
import shade from './shade.glsl'
import {focal,palettes,clamp} from './model.js'

const vertex=`#version 300 es
out vec2 uv;
void main(){
  uv=vec2((gl_VertexID<<1)&2,gl_VertexID&2);
  gl_Position=vec4(uv*2.-1.,0.,1.);
}`
const finish=`#version 300 es
precision highp float;
in vec2 uv;
uniform sampler2D frame;
uniform vec2 texel;
out vec4 color;
void main(){
  vec2 q=texel*.32;
  vec3 c=.25*(textureLod(frame,uv+q,0.).rgb+textureLod(frame,uv-q,0.).rgb+
     textureLod(frame,uv+vec2(q.x,-q.y),0.).rgb+textureLod(frame,uv-vec2(q.x,-q.y),0.).rgb);
  vec3 haze=textureLod(frame,uv,3.45).rgb*.36+textureLod(frame,uv,5.14).rgb*.39+textureLod(frame,uv,6.45).rgb*.25;
  c+=max(vec3(0.),haze-.115)*.33;
  c*=1.05-.2*dot(uv-.5,uv-.5);
  float noise=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.005837))));
  color=vec4(c+(noise-.5)/255.,1.);
}`
const rgb=hex=>[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255)
function basis(cam){
  const a=Math.cos(cam.yaw),b=Math.sin(cam.yaw),c=Math.cos(cam.pitch),s=Math.sin(cam.pitch)
  const back=[b*c,s,a*c],right=[a,0,-b],up=[-b*s,c,-a*s]
  const eye=cam.target.map((v,i)=>v+back[i]*cam.range)
  return {back,right,up,eye}
}
export function createRenderer(canvas,view) {
  /** @type {WebGL2RenderingContext} */
  const gl=canvas.getContext('webgl2',{antialias:false,alpha:false,depth:false,preserveDrawingBuffer:true,powerPreference:'high-performance'})
  if(!gl)throw Error('WebGL 2 is unavailable. Enable hardware acceleration or try another browser.')
  const program=(fragment)=>{
    const p=gl.createProgram()
    for(const [type,src] of [[gl.VERTEX_SHADER,vertex],[gl.FRAGMENT_SHADER,fragment]]){
      const s=gl.createShader(type)
      gl.shaderSource(s,src)
      gl.compileShader(s)
      if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s))
      gl.attachShader(p,s)
      gl.deleteShader(s)
    }
    gl.linkProgram(p)
    if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(p))
    const uniforms={}
    for(let i=0;i<gl.getProgramParameter(p,gl.ACTIVE_UNIFORMS);i++){
      const name=gl.getActiveUniform(p,i).name
      uniforms[name]=gl.getUniformLocation(p,name)
    }
    return {p,u:uniforms}
  }
  let render,post,fb,texture,tw=0,th=0
  function restore(){
    render=program(shade.replace('/*FIELDS*/',()=>fields).replace('/*SKY*/',()=>sky))
    post=program(finish)
    fb=gl.createFramebuffer()
    texture=gl.createTexture()
    gl.bindTexture(gl.TEXTURE_2D,texture)
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR)
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE)
    gl.disable(gl.DITHER)
    tw=th=0
  }
  restore()
  function bindTarget(w,h){
    gl.bindFramebuffer(gl.FRAMEBUFFER,fb)
    if(tw!==w||th!==h){
      gl.bindTexture(gl.TEXTURE_2D,texture)
      gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA8,w,h,0,gl.RGBA,gl.UNSIGNED_BYTE,null)
      gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,texture,0)
      if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE)throw Error('The render target is unavailable.')
      tw=w;th=h
    }
    gl.viewport(0,0,w,h)
  }
  function pass(scene,mode,cx,cy,half,pickX=0,pickY=0){
    const {p,u}=render
    const {eye,back,right,up}=basis(scene.cam)
    gl.useProgram(p)
    gl.uniform1i(u.uMode,mode)
    gl.uniform3fv(u.uEye,eye);gl.uniform3fv(u.uRight,right)
    gl.uniform3fv(u.uUp,up);gl.uniform3fv(u.uBack,back)
    gl.uniform1i(u.uKind,scene.kind)
    gl.uniform3fv(u.uParams,scene.params)
    const colors=palettes[scene.palette]
    gl.uniform3fv(u.uIce,rgb(colors[1]));gl.uniform3fv(u.uMid,rgb(colors[2]));gl.uniform3fv(u.uFire,rgb(colors[3]))
    gl.uniform2f(u.uCentre,cx,cy);gl.uniform1f(u.uHalf,half)
    gl.uniform2f(u.uSky,Math.sin(scene.cam.yaw),scene.cam.pitch)
    gl.uniform1f(u.uFocal,focal);gl.uniform2f(u.uPickXY,pickX,pickY)
    gl.drawArrays(gl.TRIANGLES,0,3)
  }
  function compose(w,h){
    gl.bindFramebuffer(gl.FRAMEBUFFER,null)
    gl.viewport(0,0,w,h)
    gl.bindTexture(gl.TEXTURE_2D,texture)
    gl.generateMipmap(gl.TEXTURE_2D)
    gl.useProgram(post.p)
    gl.uniform2f(post.u.texel,1/tw,1/th)
    gl.drawArrays(gl.TRIANGLES,0,3)
  }
  function samples(rect){
    const area=Math.max(rect.width*rect.height,1)
    const display=Math.min(devicePixelRatio||1,2,Math.sqrt(3800000/area))
    const still=Math.min(Math.max(1.4,display),Math.sqrt(4700000/area))
    return {display,still,ceiling:Math.min(display,1.6,Math.sqrt(1100000/area))}
  }
  let last=0,scale=.70,avg=23,frames=0
  function draw(scene,moving=false){
    if(gl.isContextLost())return
    const rect=canvas.getBoundingClientRect(),v=view.getBoundingClientRect()
    const now=performance.now(),dt=now-last
    const {display,still,ceiling}=samples(rect)
    if(moving&&last){
      avg=avg*.83+Math.min(130,dt)*.17
      frames++
      if(frames>5 && avg>36){scale*=.82;avg=26;frames=0}
      else if(frames>12 && avg<21){scale*=1.12;avg=24;frames=0}
    }
    scale=clamp(scale,Math.min(.32,ceiling),ceiling)
    last=moving?now:0
    const ratio=moving?scale:still
    const w=Math.max(2,Math.round(rect.width*display)),h=Math.max(2,Math.round(rect.height*display))
    if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h}
    bindTarget(Math.max(2,Math.round(rect.width*ratio)),Math.max(2,Math.round(rect.height*ratio)))
    pass(scene,moving?1:0,(v.left-rect.left+v.width/2)*ratio,(rect.bottom-v.bottom+v.height/2)*ratio,Math.min(v.width,v.height)*.5*ratio)
    compose(w,h)
  }
  function pick(scene,x,y){
    if(gl.isContextLost())return null
    const r=view.getBoundingClientRect(),half=Math.min(r.width,r.height)/2
    const px=(x-r.left-r.width*.5)/half,py=(r.top+r.height*.5-y)/half
    if(!tw)bindTarget(2,2)
    gl.bindFramebuffer(gl.FRAMEBUFFER,fb)
    gl.viewport(0,0,1,1)
    pass(scene,2,0,0,half*samples(canvas.getBoundingClientRect()).still,px,py)
    const buf=new Uint8Array(4)
    gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,buf)
    gl.bindFramebuffer(gl.FRAMEBUFFER,null)
    const d=(buf[0]+256*buf[1]+65536*buf[2])*1e-6
    if(!d)return null
    const {eye,back,right,up}=basis(scene.cam)
    const length=Math.hypot(focal,px,py)
    return eye.map((v,i)=>v+d*(right[i]*px+up[i]*py-back[i]*focal)/length)
  }
  function preview(scene){
    canvas.width=256;canvas.height=144
    bindTarget(320,180)
    pass(scene,3,160,90,98)
    compose(256,144)
    return canvas.toDataURL('image/webp',.92)
  }
  // Snapshot a centred camera with the same angular field on the short edge.
  // Canvas encoders take their own copy before returning from toBlob.
  function capture(scene,width,height,live){
    if(gl.isContextLost())throw Error('Graphics unavailable')
    const limit=gl.getParameter(gl.MAX_TEXTURE_SIZE)
    if(Math.max(width,height)>limit)throw Error('Choose a smaller image')
    try{
      canvas.width=width;canvas.height=height
      const q=Math.min(1.5,Math.sqrt(8500000/(width*height)),limit/Math.max(width,height))
      bindTarget(Math.round(width*q),Math.round(height*q))
      pass(scene,0,tw/2,th/2,Math.min(tw,th)/2)
      compose(width,height)
      if(gl.isContextLost()||gl.getError()!==gl.NO_ERROR)throw Error('Try a smaller image')
      return new Promise((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(Error('Image encoding failed')),'image/png'))
    }finally{draw(live)}
  }
  function section(scene,z,width,extent){
    if(gl.isContextLost())return null
    bindTarget(width,width)
    pass(scene,4,width/2,width/2,width/2,z,extent)
    const pixels=new Uint8ClampedArray(width*width*4)
    gl.readPixels(0,0,width,width,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array(pixels.buffer))
    gl.bindFramebuffer(gl.FRAMEBUFFER,null)
    let count=0
    for(let i=3;i<pixels.length;i+=4){
      count+=pixels[i]>127?1:0
      pixels[i]=255
    }
    return {image:new ImageData(pixels,width,width),count}
  }
  return {draw,pick,preview,restore,capture,section}
}
