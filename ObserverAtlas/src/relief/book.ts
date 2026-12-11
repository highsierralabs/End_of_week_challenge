import * as THREE from 'three';
import type { Astronomy, AtlasState, Planet } from '../contracts.ts';
import { PLANETS } from '../contracts.ts';
import { BASE_Y,HUB_X,HUB_Z,LEAF_TOP,PAPER,PLATES,heightFor,toRadians,wheelPose } from './mechanism.ts';
import { basePrint,discPrint,figure,foreEdge,frontPage,leatherPrint,surface } from './prints.ts';
import type { Art } from './prints.ts';
import { HINGE_X, LEAF_D, LEAF_W,datePrint,endpaperPrint,observationPrint,pixelOnLeaf } from './leaf-print.ts';
import type { SkySheet } from './leaf-print.ts';
import { annulus,rod,Stock } from './parts.ts';

const LEFT_W=7.10,LEFT_D=7.60;
function badgePrint(art:Art,name:string){
  const {canvas,ctx}=surface(256,256);
  ctx.fillStyle='#ebd9b0';ctx.fillRect(0,0,256,256);
  ctx.beginPath();ctx.arc(128,128,123,0,Math.PI*2);ctx.lineWidth=4;ctx.strokeStyle='#897146';ctx.stroke();
  figure(ctx,art,name.toLowerCase(),9,9,238,238);return canvas;
}

export function makeBook(stock:Stock,scene:THREE.Scene,art:Art,astro:Astronomy) {
  const paper=stock.material({color:0xe4d5af,roughness:.91});
  const edge=stock.material({color:0xb6a17c,roughness:.97});
  const back=stock.material({color:0xc8bb99,roughness:.96});
  const brass=stock.material({color:0xbb9055,metalness:.76,roughness:.28});
  const bright=stock.material({color:0xe4bf77,metalness:.67,roughness:.25});
  const patina=stock.material({color:0x695c43,metalness:.63,roughness:.53});
  const crimson=stock.material({color:0x7c2b26,roughness:.92});
  const leather=stock.material({color:0x30423e,roughness:.76});
  const leatherFace=stock.material({map:stock.texture(leatherPrint()),roughness:.72});
  const edges=stock.material({map:stock.texture(foreEdge()),roughness:.96});
  const book=new THREE.Group();scene.add(book);
  const wood=stock.texture(art.get('walnut')!);wood.wrapS=wood.wrapT=THREE.MirroredRepeatWrapping;wood.repeat.set(22,22);
  const desk=stock.plate(scene,340,300,stock.material({map:wood,roughness:.77,color:0xd4c5ab}),0,-.115,0);
  desk.name='Walnut worktable';
  const mat=stock.rounded(book,15.3,.060,10.5,.028,stock.material({color:'#1e3530',roughness:.89}),-.13,-.071,.12);
  mat.name='Leather desk pad';
  stock.plate(book,15.22,10.43,leatherFace,-.13,-.039,.12);

  function board(cx:number,w:number,d:number) {
    stock.rounded(book,w+.16,.145,d+.18,.052,leather,cx,.012,0);
    stock.plate(book,w+.09,d+.10,leatherFace,cx,.089,0);
    const goldEdge=stock.material({color:0xa68a51,metalness:.42,roughness:.46});
    for(const x of [cx-w/2-.015,cx+w/2+.015])for(const z of [-d/2-.02,d/2+.02]){
      const sx=x>cx?-1:1,sz=z>0?-1:1;
      stock.rounded(book,.32,.035,.065,.012,goldEdge,x+sx*.116,.098,z);
      stock.rounded(book,.065,.036,.32,.012,goldEdge,x,.098,z+sz*.11);
    }
  }
  board(HUB_X,LEFT_W,LEFT_D);board(HINGE_X+LEAF_W/2+.05,LEAF_W+.09,LEAF_D+.08);
  function signatures(cx:number,w:number,d:number,top:number,count:number){
    const height=(top-.11)/count;
    for(let i=0;i<count;i++){
      const jitter=Math.sin(i*2.7)*.012;
      stock.box(book,w-.09+jitter,height-.004,d-.11-jitter,[edges,edges,paper,paper,edges,edges],cx+jitter*.4,.11+height*(i+.5),jitter);
    }
  }
  signatures(HUB_X,LEFT_W,LEFT_D,LEAF_TOP,6);
  signatures(HINGE_X+LEAF_W/2,LEAF_W,LEAF_D,.31,4);
  stock.plate(book,LEFT_W-.08,LEFT_D-.1,stock.material({map:stock.texture(frontPage(art)),roughness:.96}),HUB_X,LEAF_TOP+.002,0);
  stock.plate(book,LEAF_W-.06,LEAF_D-.07,stock.material({map:stock.texture(endpaperPrint()),roughness:.93}),HINGE_X+LEAF_W/2,.312,0);

  // The binding, headbands and ribbon remain visible between the two piles of stock.
  stock.rounded(book,.25,.28,LEFT_D+.10,.095,leather,HINGE_X-.02,.129,0);
  for(const z of [-3.36,-1.68,0,1.68,3.36])stock.rounded(book,.29,.06,.11,.022,brass,HINGE_X-.03,.277,z);
  const ribbon=stock.box(book,.21,.017,1.18,crimson,HINGE_X-.17,.095,3.63);
  ribbon.rotation.y=-.19;
  const ribbonEnd=stock.box(book,.21,.018,.29,crimson,HINGE_X-.02,.012,4.21);ribbonEnd.rotation.x=-.42;ribbonEnd.rotation.y=-.16;
  for(let i=-2;i<=2;i++)rod(new THREE.Vector3(HINGE_X-.10+i*.03,.006,4.33),new THREE.Vector3(HINGE_X-.11+i*.036,-.056,4.42+Math.abs(i)*.017),.007,crimson,stock,book);

  // The fixed engraved zodiac is fastened to the underlying page, independent of the moving stack.
  const bezel=stock.mesh(annulus(3.23,2.88,.047),[stock.material({map:stock.texture(basePrint()),roughness:.8}),brass,back],book,HUB_X,.511,HUB_Z);
  bezel.name='Fixed zodiac and graduated brass rim';
  const gutter=stock.cylinder(book,2.94,2.97,.070,back,HUB_X,.535,HUB_Z,96);
  gutter.name='Backing beneath the pierced card wheels';
  for(let i=0;i<4;i++){
    const a=toRadians(45+90*i),x=HUB_X+3.12*Math.cos(a),z=HUB_Z-3.12*Math.sin(a);
    stock.cylinder(book,.045,.054,.024,brass,x,.575,z,24);
    const slot=stock.box(book,.052,.005,.009,patina,x,.589,z);slot.rotation.y=a+.5;
  }

  const wheels=PLATES.map(layer=>{
    const holder=new THREE.Group();holder.name=layer.body+' paper disc';holder.userData.planet=layer.body;book.add(holder);
    const face=stock.material({map:stock.texture(discPrint(layer)),roughness:.92});
    const rim=stock.material({color:new THREE.Color(layer.ink).lerp(new THREE.Color('#9c784c'),.28),roughness:.94});
    const disc=stock.mesh(annulus(layer.rim,.095,PAPER,layer.index<1?0:3),[face,rim,back],holder);
    disc.userData.planet=layer.body;
    // Each openwork card still carries an uncut radial arm from its hub to the stamped medallion.
    const arm=stock.box(holder,layer.radius-.25,.012,.068,stock.material({color:layer.ink,roughness:.82}),layer.radius*.5+.066,PAPER+.008,0);
    const armLine=stock.box(holder,layer.radius-.29,.008,.014,bright,layer.radius*.5+.067,PAPER+.017,0);
    arm.castShadow=false;armLine.castShadow=false;
    const hub=stock.mesh(annulus(.195,.094,.025),[bright,brass,patina],holder,0,PAPER+.006,0);hub.name='Stamped brass eyelet';
    const sleeve=stock.mesh(annulus(.132,.094,.075),[brass,patina,patina],holder,0,-.064,0);sleeve.name='Brass spacing sleeve';
    const r=layer.medal;
    const pedestal=stock.cylinder(holder,.057,.067,.068+layer.index*.012,brass,layer.radius,PAPER+.034+layer.index*.006,0,20);
    const lifted=PAPER+.07+layer.index*.012;
    const medalTop=stock.material({map:stock.texture(badgePrint(art,layer.body)),roughness:.81});
    const medal=stock.mesh(annulus(r,0,.037),[medalTop,bright,back],holder,layer.radius,lifted,0);
    medal.userData.planet=layer.body;pedestal.userData.planet=layer.body;
    const selection=stock.mesh(annulus(r+.045,r+.021,.010),[bright,brass,brass],holder,layer.radius,lifted+.004,0);selection.visible=false;
    // Three eyelets retain the thin stock around the openwork.
    for(let k=0;k<3;k++){
      const a=toRadians(k*120+120),rr=layer.rim-.13;
      stock.cylinder(holder,.025,.032,.019,brass,rr*Math.cos(a),PAPER+.011,-rr*Math.sin(a),12);
    }
    return {holder,selection,body:layer.body,radius:layer.radius};
  });

  const cap=new THREE.Group();book.add(cap);
  const sunLeaf=stock.material({map:stock.texture(badgePrint(art,'Sun')),roughness:.76});
  stock.mesh(annulus(.325,0,.043),[sunLeaf,bright,brass],cap);
  for(const x of [-.27,.27])stock.cylinder(cap,.016,.019,.009,bright,x,.052,0,12);
  // A split paper fastener opens into two tapered prongs under its domed head.
  for(const dx of [-1,1])rod(new THREE.Vector3(dx*.021,-.015,0),new THREE.Vector3(dx*.081,-.195,0),.015,brass,stock,cap);
  const shaft=stock.cylinder(book,.080,.082,.76,patina,HUB_X,BASE_Y+.26,HUB_Z,32);

  const leaf=new THREE.Group();leaf.position.set(HINGE_X,.46,0);book.add(leaf);
  stock.rounded(leaf,LEAF_W,.052,LEAF_D,.020,edge,LEAF_W/2,0,0);
  const leafBack=stock.material({map:stock.texture(endpaperPrint()),roughness:.94});
  const under=stock.plate(leaf,LEAF_W-.014,LEAF_D-.016,leafBack,LEAF_W/2,-.030,0);under.rotation.z=Math.PI;
  const initial=observationPrint(astro,art,'Mars',Date.UTC(2022,11,8));
  const skyMap=stock.texture(initial.canvas),skyMat=stock.material({map:skyMap,roughness:.92});
  const face=stock.plate(leaf,LEAF_W,LEAF_D,skyMat,LEAF_W/2,.031,0);face.name='Hinged equatorial plate';
  const date=datePrint(),dateMap=stock.texture(date.canvas);
  const dp=pixelOnLeaf(432,1035);
  stock.plate(leaf,3.19,.397,stock.material({map:dateMap,transparent:true,depthWrite:false,roughness:.9}),dp.x,.034,dp.z);
  const pin=stock.cylinder(leaf,.026,.046,.037,bright,0,.060,0,24);
  const core=stock.cylinder(leaf,.021,.020,.012,crimson,0,.082,0,20);
  let currentLeaf:SkySheet=initial,printedPlanet:Planet='Mars',printedDay=NaN;
  // Knuckle hinges run along the stationary gutter; moving leaves have their own rivet plates.
  for(const z of [-2.17,2.17]){
    stock.rounded(book,.257,.028,.38,.025,brass,HINGE_X-.13,.477,z);
    stock.rounded(leaf,.301,.022,.38,.019,brass,.16,.046,z);
    for(let j=0;j<5;j++){
      const barrel=stock.cylinder(book,.071,.071,.103,j%2===0?bright:brass,HINGE_X,.49,z+(j-2)*.106,24);barrel.rotation.x=Math.PI/2;
    }
    for(const zz of [z-.105,z+.105]){
      stock.cylinder(book,.027,.029,.015,bright,HINGE_X-.205,.496,zz,16);
      stock.cylinder(leaf,.029,.031,.014,bright,.225,.065,zz,16);
    }
  }

  // A pair of real brass dividers lies beside the folio.
  const divider=new THREE.Group();divider.position.set(5.53,-.012,4.26);divider.rotation.y=-.22;book.add(divider);
  const steel=stock.material({color:'#939491',metalness:.76,roughness:.34});
  const joint=new THREE.Vector3(0,.025,0);
  for(const k of [-1,1]){
    const shoulder=new THREE.Vector3(k*.14,.065,.41),knee=new THREE.Vector3(k*.44,.033,1.22),tip=new THREE.Vector3(k*.61,-.053,1.65);
    rod(joint,shoulder,.074,brass,stock,divider);rod(shoulder,knee,.047,brass,stock,divider);rod(knee,tip,.020,steel,stock,divider);
  }
  stock.cylinder(divider,.14,.13,.073,bright,0,.062,0,32);stock.cylinder(divider,.055,.057,.026,patina,0,.11,0,22);

  return {
    book,
    update(s:Readonly<AtlasState>,lift:number,angle:number){
      for(const w of wheels){
        const pose=wheelPose(w.body,astro.orbit(w.body,s.time).lon,lift);
        w.holder.position.set(HUB_X,pose.height,HUB_Z);
        w.holder.rotation.y=pose.rotation;
        w.selection.visible=w.body===s.planet;
      }
      cap.position.set(HUB_X,heightFor(0,lift)+PAPER+.10+.24*lift,HUB_Z);
      shaft.scale.y=1+.16*lift;
      leaf.rotation.z=toRadians(angle);
      if(printedPlanet!==s.planet || s.time<currentLeaf.frame.start || s.time>currentLeaf.frame.end){
        currentLeaf=observationPrint(astro,art,s.planet,s.time,currentLeaf.frame);skyMap.image=currentLeaf.canvas;skyMap.needsUpdate=true;printedPlanet=s.planet;
      }
      if(printedDay!==Math.floor(s.time/86400000)){date.set(s.time);dateMap.needsUpdate=true;printedDay=Math.floor(s.time/86400000);}
      const sight=astro.sight(s.planet,s.time);
      pin.visible=core.visible=Boolean(sight && currentLeaf.project);
      if(sight && currentLeaf.project){const p=currentLeaf.project.project(sight.ra,sight.dec),q=pixelOnLeaf(p.x,p.y);pin.position.set(q.x,.065,q.z);core.position.set(q.x,.087,q.z);}
    },
    worldPosition(body:Planet){
      const i=PLANETS.indexOf(body),w=wheels[i];
      w.holder.updateMatrixWorld(true);
      return w.holder.localToWorld(new THREE.Vector3(w.radius,PAPER+.12+i*.012,0));
    }
  };
}
