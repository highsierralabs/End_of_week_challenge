// Double-precision reference for tests and near-surface camera checks.
// The reference uses polar angle via atan2, explicit fold branches, the Hamilton
// product and three separate tunnel cuts rather than GLSL's median shortcut.
const norm = v => Math.hypot(...v)
const plus = (a,b) => a.map((x,i) => x+b[i])
const logDistance = (r,dr) => r === 0 ? 0 : 0.5*r*Math.log(Math.max(1e-12,r))/dr

/** @param {number[]} p @param {number} n */
export function sphericalPower(p, n, twist = 0) {
  const [x,y,z]=p
  const radius = Math.hypot(x,y,z)**n
  const polar = n*Math.atan2(Math.hypot(x,z),y)
  const azimuth = n*Math.atan2(z,x)+twist
  return [radius*Math.sin(polar)*Math.cos(azimuth), radius*Math.cos(polar),
          radius*Math.sin(polar)*Math.sin(azimuth)]
}

/** @param {number[]} p @param {number[]} params */
function bulb(p,params) {
  const [n,steps,twist]=params
  let v = p, dr = 1
  for(let i=0;i<steps && norm(v)<=4;i++){
    dr = Math.min(1e25,dr*n*norm(v)**(n-1)+1)
    v = plus(sphericalPower(v,n,twist),p)
  }
  return logDistance(norm(v),dr)
}

export function boxFold(p) {
  return p.map(x => x>1 ? 2-x : x< -1 ? -2-x : x)
}

export function sphereGain(p,minimum) {
  const r = norm(p)
  return r<minimum ? 1/(minimum*minimum) : r<1 ? 1/(r*r) : 1
}

/** @param {number[]} p @param {number[]} params */
function box(p,params) {
  const [s,steps,minimum]=params
  const unit = (2 + 4/(s-1))/0.84
  const c = p.map(x => x*unit)
  let v=c, dr=1
  for(let i=0;i<steps && norm(v)<=64;i++){
    const reflected = boxFold(v)
    const k = s*sphereGain(reflected,minimum)
    v = plus(reflected.map(x=>x*k),c)
    dr = Math.min(1e30,k*dr+1)
  }
  return (norm(v)-8)/dr/unit
}

/** @param {number[]} left @param {number[]} right */
export function hamilton(left,right) {
  const [a,b,c,d]=left, [x,y,z,w]=right
  return [a*x-b*y-c*z-d*w, a*y+b*x+c*w-d*z,
          a*z-b*w+c*x+d*y, a*w+b*z-c*y+d*x]
}

/** @param {number[]} p @param {number[]} params */
function julia(p,params) {
  const [real,steps,imag]=params
  const c = [real,imag,0.18,0.14]
  let q=[...p,0], dr=1
  for(let i=0;i<steps && norm(q)<=4;i++){
    dr = Math.max(1,2*norm(q)*dr)
    q = plus(hamilton(q,q),c)
  }
  return logDistance(norm(q),dr)
}

function roundedCube(p,half,radius) {
  const d = p.map(x=>Math.abs(x)-half+radius)
  const out = d.filter(x=>x>0)
  return (out.length ? norm(out) : Math.max(...d))-radius
}

/** @param {number[]} p @param {number[]} params */
function sponge(p,params) {
  const [levels,twist,bevel]=params
  const [x,y,z]=p
  const angle=y*twist
  const v=[x*Math.cos(angle)-z*Math.sin(angle), y, z*Math.cos(angle)+x*Math.sin(angle)]
  let half=0.84, d=roundedCube(v,half,bevel)
  for(let i=0;i<levels;i++){
    const period=2*half
    const coords=v.map(x=>x-period*Math.round(x/period))
    half/=3
    for(let axis=0;axis<3;axis++){
      const pair=coords.filter((_,j)=>j!==axis)
      d=Math.max(d,-roundedCube(pair,half,Math.min(bevel,0.75*half)))
    }
  }
  return d/(1+1.3*Math.abs(twist))
}

/** @param {number[]} point @param {number} kind @param {number[]} params @returns {number} */
export function distance(point,kind,params) {
  return [bulb,box,julia,sponge][kind](point,params)
}
