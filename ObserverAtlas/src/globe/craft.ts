import {field} from '../register-map/geometry.ts';
import {figures} from '../register/figures.ts';
import {frame,vector} from './geometry.ts';
import type {Frame,Vec} from './geometry.ts';

type Ctx=CanvasRenderingContext2D;
const tau=2*Math.PI;
export interface Engraving {symbol:string;centre:Vec;east:Vec;north:Vec;width:number;gilt:HTMLCanvasElement;colour:HTMLImageElement}
export async function loadEngravings(signal:AbortSignal,accept:(v:Engraving)=>void){
  await Promise.allSettled(figures.map(async ([symbol])=>{
    const source=new Image();source.src='./figures/'+symbol+'.webp';await source.decode();
    if(signal.aborted)return;
    const tile=document.createElement('canvas');tile.width=tile.height=220;
    const ctx=tile.getContext('2d')!;ctx.drawImage(source,0,0,220,220);
    const ink=ctx.getImageData(0,0,220,220),p=ink.data;
    for(let i=0;i<p.length;i+=4){
      const value=.23*p[i]+.62*p[i+1]+.15*p[i+2];
      const wash=Math.min(1,Math.max(0,(245-value)/210));
      const red=Math.max(0,(p[i]-p[i+1])/155);
      p[i]=221+26*red;p[i+1]=192-46*red;p[i+2]=142-40*red;p[i+3]=Math.round(255*Math.pow(wash,.77));
    }
    ctx.putImageData(ink,0,0);
    const f=field(symbol)!,basis=frame(f.centre,'outside');
    const width=Math.min(.78,Math.max(.38,f.radius*1.44));
    if(!signal.aborted)accept({symbol,centre:vector(f.centre),east:basis.east,north:basis.north,width,gilt:tile,colour:source});
  }));
}
export function drawEngravings(c:Ctx,all:readonly Engraving[],f:Frame,cx:number,cy:number,r:number,symbol:string){
  for(const art of all){
    const p=f.project(art.centre);if(p.z<=.035)continue;
    const e=f.project(art.east),n=f.project(art.north),scale=r*art.width;
    // A small engraved vignette has a local east/north tangent plane. Its foreshortening follows that plane.
    const outside=f.hand===1;
    c.save();c.globalAlpha=Math.min(1,(p.z-.035)*4)*(outside?(art.symbol===symbol?.85:.68):(art.symbol===symbol?.50:.30));
    if(outside)c.globalCompositeOperation='multiply';
    c.transform(e.x*scale,e.y*scale,-n.x*scale,-n.y*scale,cx+r*p.x,cy+r*p.y);
    c.drawImage(outside?art.colour:art.gilt,-.5,-.5,1,1);c.restore();
  }
}
function gradient(c:Ctx,x0:number,x1:number,colors:readonly (readonly [number,string])[]){
  const g=c.createLinearGradient(x0,0,x1,0);for(const [s,color] of colors)g.addColorStop(s,color);return g;
}
const brass=[[0,'#5b492b'],[.12,'#8e703c'],[.26,'#e2c780'],[.37,'#fcdfa2'],[.49,'#b49a60'],[.70,'#806037'],[.89,'#b49356'],[1,'#59482e']] as const;
const wood=[[0,'#30291f'],[.13,'#56412b'],[.32,'#967750'],[.50,'#6a5035'],[.80,'#3d3427'],[.94,'#5d4930'],[1,'#332a20']] as const;
function line(c:Ctx,x0:number,y0:number,x1:number,y1:number,ink:string,w:number){
  c.strokeStyle=ink;c.lineWidth=w;c.beginPath();c.moveTo(x0,y0);c.lineTo(x1,y1);c.stroke();
}
export function board(c:Ctx,w:number,h:number){
  const paper=c.createRadialGradient(w*.42,h*.26,0,w*.5,h*.5,Math.max(w,h)*.72);
  paper.addColorStop(0,'#f7ecd3');paper.addColorStop(.67,'#e9dabb');paper.addColorStop(1,'#c9b48d');
  c.fillStyle=paper;c.fillRect(0,0,w,h);
  // Engraver's ruled corners sit clear of the mounted sphere.
  const m=Math.min(w,h)*.028,length=Math.min(w*.11,42);
  c.strokeStyle='#a18b63';c.lineWidth=.7;c.strokeRect(m,m,w-2*m,h-2*m);
  for(const [x,y,sx,sy] of [[m,m,1,1],[w-m,m,-1,1],[m,h-m,1,-1],[w-m,h-m,-1,-1]]){
    c.save();c.translate(x,y);c.scale(sx,sy);c.strokeStyle='#8a7046';c.lineWidth=.8;
    c.beginPath();c.moveTo(0,length);c.lineTo(0,0);c.lineTo(length,0);
    c.moveTo(4,length*.75);c.lineTo(4,4);c.lineTo(length*.75,4);
    c.moveTo(7,17);c.bezierCurveTo(17,15,18,9,21,7);c.bezierCurveTo(15,7,9,10,7,17);
    c.moveTo(7,7);c.lineTo(24,24);c.stroke();c.beginPath();c.arc(24,24,1.8,0,tau);c.fillStyle='#92754a';c.fill();c.restore();
  }
}
function turned(c:Ctx,ys:readonly (readonly [number,number])[],g:CanvasGradient){
  c.beginPath();for(const [i,[y,r]] of ys.entries()){if(!i)c.moveTo(-r,y);else c.lineTo(-r,y);}
  for(const [y,r] of [...ys].reverse())c.lineTo(r,y);c.closePath();c.fillStyle=g;c.fill();c.strokeStyle='#5a4832';c.lineWidth=.005;c.stroke();
  for(const [i,[y,r]] of ys.entries())if(i%2===0){line(c,-r,y,r,y,'#d5b780aa',.006);}
}
export function cradle(c:Ctx,cx:number,cy:number,r:number){
  c.save();c.translate(cx,cy);c.scale(r,r);
  // Elliptical foot, turned walnut baluster and two gilt cheeks support the graduated circle.
  const shadow=c.createRadialGradient(0,0,.03,0,0,.68);shadow.addColorStop(0,'#53422b7a');shadow.addColorStop(1,'#53422b00');
  c.save();c.translate(.08,1.305);c.scale(1,.10);c.fillStyle=shadow;c.fillRect(-.7,-.7,1.4,1.4);c.restore();
  const br=gradient(c,-.26,.26,brass),walnut=gradient(c,-.21,.21,wood);
  for(const sign of [-1,1]){
    c.save();c.scale(sign,1);
    c.beginPath();c.moveTo(.89,.465);c.bezierCurveTo(.93,.66,.85,.75,.74,.79);
    c.bezierCurveTo(.56,.86,.44,1.009,.425,1.178);c.lineTo(.405,1.254);
    c.lineTo(.456,1.268);c.bezierCurveTo(.488,1.018,.57,.937,.767,.835);
    c.bezierCurveTo(.928,.76,.985,.64,.953,.46);c.closePath();
    const cheek=gradient(c,.40,.97,brass);c.fillStyle=cheek;c.fill();c.strokeStyle='#715b36';c.lineWidth=.009;c.stroke();
    c.beginPath();c.moveTo(.449,1.194);c.bezierCurveTo(.51,.938,.64,.88,.757,.812);
    c.strokeStyle='#e2c792';c.lineWidth=.009;c.stroke();
    c.fillStyle=walnut;c.beginPath();c.ellipse(.427,1.262,.070,.022,0,0,tau);c.fill();
    c.strokeStyle='#92724a';c.lineWidth=.009;c.stroke();c.restore();
  }
  turned(c,[[.93,.035],[.985,.050],[1.025,.053],[1.044,.079],[1.060,.078],[1.073,.058],[1.095,.052],[1.11,.062]],br);
  turned(c,[[1.095,.055],[1.113,.095],[1.13,.103],[1.16,.079],[1.174,.060],[1.19,.074],[1.20,.110],[1.215,.114]],walnut);
  turned(c,[[1.213,.108],[1.231,.143],[1.25,.219],[1.265,.248],[1.28,.266],[1.296,.260]],br);
  c.fillStyle=walnut;c.beginPath();c.ellipse(0,1.296,.271,.026,0,0,tau);c.fill();c.stroke();
  c.fillStyle=br;c.beginPath();c.ellipse(0,1.299,.263,.010,0,0,tau);c.fill();
  for(const s of [-1,1]){
    c.save();c.scale(s,1);c.beginPath();c.moveTo(.028,1.065);
    c.bezierCurveTo(.12,1.035,.245,1.025,.31,.936);c.lineTo(.275,.921);
    c.bezierCurveTo(.203,.994,.129,1.001,.024,1.018);c.closePath();
    c.fillStyle=br;c.fill();c.strokeStyle='#725a34';c.lineWidth=.009;c.stroke();c.restore();
  }
  c.restore();
}
export function horizonRing(c:Ctx,cx:number,cy:number,r:number,front:boolean){
  const width=1.13*r,height=.175*r,y=cy+.38*r,a=front?0:Math.PI,b=front?Math.PI:tau;
  const shades=gradient(c,cx-width,cx+width,brass);
  for(const [amount,stroke] of [[.040,'#675139'],[.030,shades],[.006,'#ddc592']] as const){
    c.beginPath();c.ellipse(cx,y,width,height,0,a,b);c.strokeStyle=stroke;c.lineWidth=r*amount;c.stroke();
  }
  c.strokeStyle='#78613e';c.lineWidth=Math.max(.55,r*.0032);c.beginPath();
  for(let k=front?0:180;k<=(front?180:360);k+=2){
    const t=k*Math.PI/180,X=cx+width*Math.cos(t),Y=y+height*Math.sin(t);
    c.moveTo(X,Y-.012*r);c.lineTo(X,Y+(k%10===0?.011:.001)*r);
  }
  c.stroke();
}
export function stud(c:Ctx,x:number,y:number,r:number){
  const g=c.createRadialGradient(x-r*.3,y-r*.38,.1,x,y,r);
  g.addColorStop(0,'#fff0bf');g.addColorStop(.35,'#e3c680');g.addColorStop(.73,'#af8b4e');g.addColorStop(1,'#665134');
  c.fillStyle=g;c.strokeStyle='#645132';c.lineWidth=.7;c.beginPath();c.arc(x,y,r,0,tau);c.fill();c.stroke();
  line(c,x-r*.45,y+r*.24,x+r*.4,y-r*.23,'#75613dcc',Math.max(.6,r*.14));
}
