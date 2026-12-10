import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {boxFold,distance,hamilton,sphereGain,sphericalPower} from '../src/probe.js'
import {families,focal,generate,preset} from '../src/model.js'

const near=(a,b,e=1e-12)=>assert.ok(Math.abs(a-b)<=e,`${a} ≠ ${b} within ${e}`)
const vectorNear=(a,b,e=1e-12)=>a.forEach((x,i)=>near(x,b[i],e))
const defaults=k=>p=>distance(p,k,preset(k).params)

test('White spherical map raises radius and multiplies both angles around +Y',()=>{
  vectorNear(sphericalPower([1,0,0],2),[0,-1,0])
  vectorNear(sphericalPower([0,0,2],3),[0,0,8])
  vectorNear(sphericalPower([0,-1,0],8),[0,1,0])
  const x=Math.SQRT1_2
  vectorNear(sphericalPower([x,0,x],3),[x,0,-x])
  vectorNear(sphericalPower([1,0,0],5,Math.PI/2),[0,0,1])
  near(defaults(0)([0,0,0]),0)
  // The first update of (0,2,0) on the polar axis gives r=2^8+2, dr=8*2^7+1.
  near(defaults(0)([0,2,0]),129*Math.log(258)/1025)
})

test('Lowe reflections and ball inversion agree at both seams and in each region',()=>{
  assert.deepEqual(boxFold([-2.75,-1,0]),[0.75,-1,0])
  assert.deepEqual(boxFold([0.5,1,3.5]),[0.5,1,-1.5])
  for (const [r,gain] of [[0,4],[.25,4],[.5,4],[.75,16/9],[1,1],[2,1]]){
    near(sphereGain([r,0,0],.5),gain)
  }
  near(sphereGain([.3,.4,0],.5),4)
  for (const scale of [1.65,2,2.65]){
    const a=2*(scale+1)/(scale-1)
    near(boxFold([a])[0]*scale+a,-2)
    near(boxFold([-2])[0]*scale+a,a)
  }
  assert.ok(defaults(1)([0,0,0])<=0)
  assert.ok(defaults(1)([1.4,0,0])>0)
})

test('Hamilton product has ordered units, quadratic square and multiplicative norm',()=>{
  const i=[0,1,0,0], j=[0,0,1,0], k=[0,0,0,1]
  vectorNear(hamilton(i,j),k)
  vectorNear(hamilton(j,i),k.map(x=>-x))
  vectorNear(hamilton(i,i),[-1,0,0,0])
  const a=[3,-2,5,1],b=[-2,6,1,4]
  vectorNear(hamilton(a,a),[-21,-12,30,6])
  near(Math.hypot(...hamilton(a,b)),Math.hypot(...a)*Math.hypot(...b))
  for(const p of [[.21,-.13,1],[.7,.45,.6],[1.1,.56,-.42]]){
    near(defaults(2)(p),defaults(2)(p.map(x=>-x)))
  }
})

// Entire three-level construction against independent integer ternary digits.
for(const level of [1,2,3])test(`Menger level ${level} keeps exactly 20^${level} cell centres`,()=>{
  const n=3**level
  let retained=0
  for(let i=0;i<n**3;i++){
    const cell=[i%n,Math.floor(i/n)%n,Math.floor(i/(n*n))]
    let keep=true
    for(let place=1;place<n;place*=3){
      if(cell.filter(x=>Math.floor(x/place)%3===1).length>=2)keep=false
    }
    const point=cell.map(x=>.84*((2*x+1)/n-1))
    const inside=distance(point,3,[level,0,0])<0
    assert.equal(inside,keep)
    if(inside)retained++
  }
  assert.equal(retained,20**level)
})

test('Menger tunnel radii, rounded corners and twisted coordinates',()=>{
  near(defaults(3)([0,0,0]),.28)
  near(defaults(3)([.84,.84,.84]),0)
  near(distance([.84,.84,.84],3,[1,0,.04]),.04*(Math.sqrt(3)-1))
  const a=.5*.7
  near(distance([.7*Math.cos(a),.7,-.7*Math.sin(a)],3,[3,.5,0]),
       distance([.7,.7,0],3,[3,0,0])/1.65)
})

function samples(kind){
  const f=families[kind]
  return [f.defaults,generate(kind,2026).params,...Array.from({length:8},(_,mask)=>
    f.controls.map(({min,max},j)=>(mask>>j)&1?max:min))]
}
const sites=[[0,0,0],[0,-.7,0],[1.2,0,0],[0,0,.48],[0,1,0],
  [.23,.16,-.72],[.67,.58,.85],[.02,.1,.04],[-.17,.37,.92],
  [1.5,.3,.47],[-1.8,.15,.4],[0,2,0],[-.2,1.57,.57],[.1,-.2,1.9],[0,0,-2.35]]

test('finite double precision fields at origins, poles and parameter corners',()=>{
  for(const kind of families.keys())for(const params of samples(kind))for(const p of sites){
    assert.ok(Number.isFinite(distance(p,kind,params)))
  }
})

// These regression rays pin this viewer's finite estimator, not a theoretical surface.
function firstHit(scene,u,v) {
  const {yaw,pitch,range}=scene.cam
  const ca=Math.cos(yaw),sa=Math.sin(yaw),ce=Math.cos(pitch),se=Math.sin(pitch)
  const back=[sa*ce,se,ca*ce],right=[ca,0,-sa],up=[-sa*se,ce,-ca*se]
  const ray=back.map((x,i)=>-focal*x+u*right[i]+v*up[i])
  const len=Math.hypot(...ray)
  let t=range-2
  for(let i=0;i<150&&t<range+2;i++){
    const d=distance(back.map((x,j)=>x*range+t*ray[j]/len),scene.kind,scene.params)
    if(d<.0001)return t
    t+=d*.8
  }
  return null
}

test('fixed reference rays hit near the expected depth with empty corners',()=>{
  const views=[[.31,.38,4.15],[.54,.38,4.5],[.45,.32,4.05],[.62,.45,4.8]]
  const hits=[3.19453451,3.44510235,3.76148888,3.72695950]
  for(const k of families.keys()){
    const [yaw,pitch,range]=views[k]
    const scene={...preset(k),cam:{yaw,pitch,range}}
    near(firstHit(scene,0,0),hits[k],.00002)
    assert.equal(firstHit(scene,.95,.95),null)
  }
})

test('a sparse ray grid sees both silhouette and sky across seeded views',()=>{
  for(const k of families.keys())for(let seed=1;seed<=20;seed++){
    let seen=0
    for(let i=0;i<11;i++)for(let j=0;j<11;j++){
      if(firstHit(generate(k,seed),.2*i-1,.2*j-1)!==null)seen++
    }
    assert.ok(seen>10&&seen<90,`family ${k}, seed ${seed}: ${seen}/121`)
  }
})

// Optional direct shader comparison outside the package's GPU-free check.
// Packing each float's bits into RGBA8 avoids float framebuffer extensions.
if(process.env.NEON_GPU_FIELDS==='1')test('WebGL fields track the double-precision probe',async t=>{
  const {chromium}=await import('playwright')
  const browser=await chromium.launch({channel:'chromium',args:['--enable-gpu','--ignore-gpu-blocklist']})
  try {
    const page=await browser.newPage()
    const fields=readFileSync(new URL('../src/fields.glsl',import.meta.url),'utf8')
    const scenes=families.flatMap((_,kind)=>samples(kind).map(params=>({kind,params})))
    const frames=families.map((_,kind)=>preset(kind))
    const {pixels,gpu,masks}=await page.evaluate(({fields,sites,scenes,frames,focal})=>{
      const canvas=document.createElement('canvas')
      canvas.width=sites.length
      canvas.height=4
      const gl=canvas.getContext('webgl2',{antialias:false})
      if(!gl)throw Error('Need WebGL 2 for shader checks')
      gl.disable(gl.DITHER)
      const debug=gl.getExtension('WEBGL_debug_renderer_info')
      const gpu=debug?gl.getParameter(debug.UNMASKED_RENDERER_WEBGL):gl.getParameter(gl.RENDERER)
      const program=gl.createProgram()
      function compile(type,text){
        const s=gl.createShader(type)
        gl.shaderSource(s,text)
        gl.compileShader(s)
        if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s))
        gl.attachShader(program,s)
      }
      compile(gl.VERTEX_SHADER,`#version 300 es
      void main(){
        gl_Position=vec4(gl_VertexID==1?3.0:-1.0,gl_VertexID==2?3.0:-1.0,0.0,1.0);
      }`)
      compile(gl.FRAGMENT_SHADER,`#version 300 es
      precision highp float;
      precision highp int;
      uniform int uKind;
      uniform vec3 uParams;
      uniform vec3 site[${sites.length}];
      uniform bool silhouette;
      uniform vec3 view;
      uniform float focal;
      out vec4 rgba;
      ${fields}
      void main(){
        if(silhouette) {
          vec2 uv=gl_FragCoord.xy/15.5-1.0;
          vec3 b=vec3(sin(view.x)*cos(view.y),sin(view.y),cos(view.x)*cos(view.y));
          vec3 right=vec3(cos(view.x),0.0,-sin(view.x));
          vec3 ray=normalize(uv.x*right+uv.y*cross(b,right)-focal*b);
          float t=view.z-2.0;
          rgba=vec4(0,0,0,1);
          for(int i=0;i<150 && t<view.z+2.0;++i){
            float d=field(b*view.z+t*ray).x;
            if(d<0.0001){rgba.r=1.0; break;}
            t+=0.8*d;
          }
          return;
        }
        vec4 f=field(site[int(gl_FragCoord.x)]);
        uint u=floatBitsToUint(f[int(gl_FragCoord.y)]);
        rgba=vec4((uvec4(u)>>uvec4(0u,8u,16u,24u))&255u)/255.0;
      }`)
      gl.linkProgram(program)
      if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program))
      gl.useProgram(program)
      const location=name=>gl.getUniformLocation(program,name)
      gl.uniform3fv(location('site[0]'),sites.flat())
      const buffer=new Uint8Array(sites.length*16)
      const pixels=scenes.map(({kind,params})=>{
        gl.uniform1i(location('uKind'),kind)
        gl.uniform3fv(location('uParams'),params)
        gl.drawArrays(gl.TRIANGLES,0,3)
        gl.readPixels(0,0,sites.length,4,gl.RGBA,gl.UNSIGNED_BYTE,buffer)
        if(gl.getError()!==gl.NO_ERROR)throw Error('GL error when sampling field')
        const bytes=new DataView(buffer.buffer)
        return Array.from({length:4*sites.length},(_,i)=>bytes.getFloat32(4*i,true))
      })
      canvas.width=canvas.height=31
      gl.viewport(0,0,31,31)
      gl.uniform1i(location('silhouette'),1)
      gl.uniform1f(location('focal'),focal)
      const mask=new Uint8Array(31*31*4)
      const masks=frames.map(({kind,params,cam})=>{
        gl.uniform1i(location('uKind'),kind)
        gl.uniform3fv(location('uParams'),params)
        gl.uniform3f(location('view'),cam.yaw,cam.pitch,cam.range)
        gl.drawArrays(gl.TRIANGLES,0,3)
        gl.readPixels(0,0,31,31,gl.RGBA,gl.UNSIGNED_BYTE,mask)
        if(gl.getError()!==gl.NO_ERROR)throw Error('GL error when sampling silhouettes')
        return Array.from({length:31*31},(_,i)=>mask[i*4]>127)
      })
      return {pixels,gpu,masks}
    },{fields,sites,scenes,frames,focal})
    t.diagnostic(/SwiftShader|llvmpipe/.test(gpu)?'Software WebGL':'WebGL shader checks')
    let worst=0,compared=0
    scenes.forEach(({kind,params},i)=>{
      pixels[i].forEach((x,j)=>{
        assert.ok(Number.isFinite(x),`non-finite ${kind} ${params} index ${j}`)
        if(j>=sites.length)assert.ok(x>=0 && x<=1)
        else if(j>=9 || kind===3){
          const d=distance(sites[j],kind,params)
          const error=Math.abs(d-x)
          worst=Math.max(worst,error)
          compared++
          near(x,d,0.0005)
        }
      })
    })
    t.diagnostic(`${compared} stable comparisons, maximum absolute difference ${worst}`)
    masks.forEach((mask,kind)=>{
      let differences=0
      for(let i=0;i<mask.length;i++){
        const hit=firstHit(frames[kind],(i%31-15)/15.5,(Math.floor(i/31)-15)/15.5)
        if(mask[i] !== (hit!==null))differences++
      }
      t.diagnostic(`${families[kind].name} · ${differences}/961 silhouette differences`)
      assert.ok(differences<=20)
    })
  } finally {
    await browser.close()
  }
})
