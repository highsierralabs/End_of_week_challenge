// The field plates share four print separations: sky, distant land, sea and
// foreground relief. Geometry stays in a 480-unit-high artist's coordinate space.
const P = {
  ink: '#152f31', dark: '#214648', pine: '#35605c', tide: '#407c76',
  jade: '#63988a', foam: '#a9bd9d', paper: '#efd9ac', cream: '#f5e5c3',
  dune: '#ccae78', honey: '#e6b569', terra: '#ba674d', rose: '#df9975',
  red: '#a9503e', plum: '#645e54', cloud: '#dfbd92'
};

const cache = new WeakMap();

function seeded(seed) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function shape(c, colour, pts) {
  c.beginPath();
  c.moveTo(pts[0], pts[1]);
  for (let i = 2; i < pts.length; i += 2) c.lineTo(pts[i], pts[i + 1]);
  c.closePath();
  c.fillStyle = colour;
  c.fill();
}

function line(c, colour, weight, pts) {
  c.beginPath();
  c.moveTo(pts[0], pts[1]);
  for (let i = 2; i < pts.length; i += 2) c.lineTo(pts[i], pts[i + 1]);
  c.strokeStyle = colour;
  c.lineWidth = weight;
  c.stroke();
}

function ellipse(c, colour, x, y, rx, ry = rx, angle = 0) {
  c.fillStyle = colour;
  c.beginPath();
  c.ellipse(x, y, rx, ry, angle, 0, Math.PI * 2);
  c.fill();
}

function rect(c, colour, x, y, w, h) {
  c.fillStyle = colour;
  c.fillRect(x, y, w, h);
}

function silhouette(c, colour, edge, bottom) {
  shape(c, colour, [...edge, edge[edge.length - 2], bottom, edge[0], bottom]);
}

// Each slice is a tiny tapered cut. At distance they become bands of
// registration colour; at the front they separate stones and patches of weed.
function cut(c, colour, x, y, length, weight, rise = 0) {
  shape(c, colour, [x,y, x + length*.28,y + weight*.2, x + length,y + rise,
    x + length*.82,y + rise + weight*.62, x + length*.22,y + weight]);
}

function withLocal(c, x, y, scale, fn) {
  c.save();
  c.translate(x,y);
  c.scale(scale,scale);
  fn();
  c.restore();
}

function grass(c, x, y, size, rnd, colour = P.ink) {
  const count = 4 + Math.floor(rnd()*6);
  for (let n = 0; n < count; n++) {
    const dx = (rnd()-.5)*size*1.5, h = (.3+rnd()*.7)*size;
    const base = x + (rnd()-.5)*size*.45;
    shape(c, colour, [base-1.5,y, base+dx*.38,y-h*.64, base+dx,y-h,
      base+dx*.65+1.8,y-h*.51, base+2,y+1]);
  }
}

function clouds(c, w, rnd, morning) {
  const rows = [[.13,56,115],[.28,117,95],[.57,68,115],[.85,99,158],[-.06,119,130]];
  for (const [u,y,l] of rows) {
    const x = u*w, d = l * (.9 + Math.min(w/1400,.55));
    shape(c,morning?'#f0e0ba':P.cream,[x-d*.6,y, x-d*.32,y-3,
      x-d*.18,y-9, x+d*.08,y-10, x+d*.16,y-15, x+d*.33,y-13,
      x+d*.39,y-7, x+d*.57,y-4, x+d*.79,y-1, x+d*.28,y+3]);
    for (let k=0;k<5;k++) {
      const start=x-d*.39+rnd()*d*.8;
      cut(c,morning?P.cloud:P.dune,start,y+5+k*3,d*(.12+.27*rnd()),.8);
    }
  }
}

function ridge(c,w,y,depth,colour,seed) {
  const rnd = seeded(seed), edge=[];
  const step = 10;
  for(let x=-step;x<=w+step;x+=step) {
    const t=x/w;
    edge.push(x,y + depth*(Math.sin(t*11+seed)*.46 + Math.sin(t*26+seed)*.18 +
      Math.sin(t*6+seed)*.42) + rnd()*1.5);
  }
  silhouette(c,colour,edge,y+depth*2+50);
}

function cottage(c,x,y,s,rnd,ink=P.dark) {
  withLocal(c,x,y,s,()=>{
    const body = rnd()>.3 ? P.paper : P.dune;
    shape(c,P.plum,[-17,0,-17,-15,-4,-22,14,-17,14,0]);
    shape(c,body,[-16,0,-16,-15,-6,-25,3,-15,3,0]);
    shape(c,P.dune,[3,-15,19,-17,19,-2,3,0]);
    rect(c,ink,0,-30,3,11);
    shape(c,rnd()>.5?P.red:ink,[-7,-27,10,-29,22,-17,3,-14]);
    line(c,ink,1.5,[-18,-14,-7,-27,4,-14]);
    rect(c,ink,-10,-10,4,10);
    rect(c,ink,-2,-11,2.5,3.8);
    rect(c,ink,9,-12,3,4);
    line(c,body,1,[-16,0,3,0]);
  });
}

function village(c,w,at,y,scale,rnd) {
  const half = Math.min(w*.3,225*scale);
  const edge = [];
  for(let i=0;i<=90;i++) {
    const f=i/90;
    const h=58*scale*Math.pow(Math.sin(f*Math.PI),.74) *
      (.72+.23*Math.sin(f*7-.8)+.05*Math.sin(f*35));
    edge.push(at-half+half*2*f,y-h+rnd()*1.7);
  }
  silhouette(c,P.pine,edge,y+8);
  for(let i=0;i<140;i++) {
    const k=2*Math.floor(rnd()*85)+4;
    const x=edge[k], top=edge[k+1], h=y-top;
    cut(c,i%4===0?P.jade:P.dark,x,top+rnd()*h,2+rnd()*12,1+rnd()*1.4,-1.4);
  }
  // Wind-shaped firs and roofs climb two terraces behind the harbour.
  for(let i=0;i<48;i++) {
    const k=Math.floor((.13+rnd()*.74)*90)*2;
    const x=edge[k]+rnd()*6, y=edge[k+1]+4+rnd()*8;
    const h=(3+rnd()*8)*scale;
    shape(c,P.dark,[x-h*.24,y,x-1,y-h*.7,x,y-h,x+h*.28,y-1]);
  }
  for(let j=0;j<13;j++) {
    const k=Math.floor((.17+j*.052)*90)*2;
    cottage(c,edge[k]+(rnd()-.5)*7,edge[k+1]+15+rnd()*11,(.36+rnd()*.19)*scale,rnd);
  }
  for(const [f,s] of [[.23,.6],[.32,.78],[.42,.67],[.51,.84],[.6,.7],[.69,.65],[.79,.48]]) {
    const k=Math.floor(f*90)*2;
    cottage(c,edge[k],edge[k+1]+3,s*scale,rnd);
  }
  const bx=at+half*.02, by=edge[90+1]-8;
  withLocal(c,bx,by,scale,()=>{
    shape(c,P.paper,[-9,-1,-9,-30,4,-33,4,-2]);
    shape(c,P.dune,[4,-33,12,-29,12,-2,4,-2]);
    shape(c,P.ink,[-13,-29,-2,-54,14,-29,4,-32]);
    rect(c,P.dark,-4,-26,3,7);
    line(c,P.ink,1.3,[-2,-51,-2,-60]);
  });
  for(let i=0;i<65;i++) {
    const f=rnd(), x=at-half+f*half*2, h=(2+Math.sin(f*Math.PI)*12)*rnd();
    cut(c,rnd()>.45?P.jade:P.plum,x,y+6,1+rnd()*5,.6,-h);
  }
  for(let j=0;j<16;j++) {
    const x=at-half+j*half*.118;
    cut(c,j%3===0?P.paper:P.foam,x,y+6+rnd()*2,3+rnd()*half*.10,1.2);
  }
  const jx=at+half*.60;
  shape(c,P.dark,[jx,y+4,jx+half*.43,y+4,jx+half*.47,y+1,jx+half*.48,y+4,jx+half*.45,y+6,jx,y+7]);
  cut(c,P.dune,jx,y+4,half*.43,.8);
}

function backdrop(c,w,scene,tidal) {
  const morning=scene.startsWith('return');
  const rnd=seeded(992);
  const horizon=scene==='cover'?230:222;
  const grad=c.createLinearGradient(0,0,0,horizon);
  grad.addColorStop(0,morning?'#a4b7a2':'#c2b195');
  grad.addColorStop(.64,morning?'#ebd3a8':'#e5b48b');
  grad.addColorStop(1,morning?'#f8e7be':'#f0c99a');
  rect(c,grad,0,0,w,480);
  const sx=w*(scene==='cover'?.29:scene==='return-slipway'?.75:.30);
  const sy=scene==='cover'?91:105;
  const sr=scene==='cover'?44:36;
  ellipse(c,morning?P.cream:'#f8d499',sx,sy,sr);
  for(let i=0;i<10;i++) {
    const h=sr*(.17+i*.076), len=Math.sqrt(sr*sr-h*h);
    cut(c,morning?'#e3cf9f':'#e8bd8f',sx-len,sy+h,len*2,.8);
  }
  clouds(c,w,rnd,morning);
  ridge(c,w,horizon-47,24,morning?'#8faaa0':'#9b9e8b',43);
  ridge(c,w,horizon-25,18,'#77958a',16);
  for(let k=0;k<140;k++) {
    const x=w*rnd(), t=x/w;
    const ly=horizon-25+18*(Math.sin(t*11+16)*.46+Math.sin(t*26+16)*.18+Math.sin(t*6+16)*.42);
    cut(c,'#8ea08d',x,ly+2+rnd()*8,2+rnd()*14,.6,-.7);
  }
  ridge(c,w,horizon-12,9,'#668a7e',24);
  const sea=c.createLinearGradient(0,horizon-4,0,480);
  sea.addColorStop(0,morning?'#8eb0a1':'#9bb39e');
  sea.addColorStop(.55,morning?'#509189':'#56968a');
  sea.addColorStop(1,P.tide);
  rect(c,sea,0,horizon-3,w,490-horizon);
  // Glints grow in length as the perspective opens towards the viewer.
  for(let i=0;i<Math.max(450,w*.78);i++) {
    const f=rnd(), y=horizon+f*248, x=rnd()*w;
    const lit=Math.abs(x-sx) < 15+f*55;
    cut(c,lit&&rnd()>.24?P.paper:rnd()>.53?'#b6c5a5':'#49877e',
      x,y+tidal*2,(3+rnd()*25)*(.48+f*1.5),(.35+f*1.7)*(.4+rnd()),rnd()-.5);
  }
  village(c,w,w*(scene==='cover'?.67:.75),horizon+4,
    scene==='cover'?1.13:.74,rnd);
}

function rock(c,x,y,s,rnd,moss=false) {
  const l=s*(1+rnd()*.7), h=s*(.35+rnd()*.38);
  ellipse(c,'#4a7d73',x+1,y+1,l*.96,h*.3);
  shape(c,P.dark,[x-l,y,x-l*.73,y-h*.67,x-l*.14,y-h,x+l*.54,y-h*.77,x+l,y-.4,x+l*.46,y+1]);
  shape(c,moss?P.pine:P.plum,[x-l*.91,y-.7,x-l*.73,y-h*.67,x-l*.14,y-h,x+l*.47,y-h*.74,x+l*.19,y-h*.25]);
  cut(c,moss?P.jade:P.dune,x-l*.52,y-h*.64,l*.64,Math.max(.55,h*.066),-h*.17);
}

function curlew(c,x,y,s,flip=false) {
  withLocal(c,x,y,s,()=>{
    if(flip)c.scale(-1,1);
    line(c,P.ink,1.2,[-4,-8,-6,0,-9,1]);
    line(c,P.ink,1.2,[1,-8,4,-1,1,0]);
    shape(c,P.ink,[-16,-13,-11,-15,-4,-17,3,-16,8,-19,10,-22,
      14,-22,16,-19,14,-17,11,-17,8,-13,3,-9,-4,-9,-11,-12,-18,-11]);
    line(c,P.ink,1,[14,-19,21,-18,24,-16,26,-12]);
    cut(c,P.dune,-11,-14,11,1.1,1);
  });
}

function pathPoint(w,f) {
  return {
    x:w*(.645-.44*f + .19*Math.sin(f*Math.PI*1.72)*Math.pow(f,.54)),
    y:235+262*f,
    half:1.6+Math.pow(f,1.3)*Math.min(w*.28,220)
  };
}

function shorePath(c,w,rnd) {
  const left=[],right=[],bottom=[];
  for(let n=0;n<=60;n++) {
    const f=n/60,p=pathPoint(w,f), wobble=(rnd()-.5)*(1+6*f);
    left.push(p.x-p.half+wobble,p.y);
    right.unshift(p.x+p.half+wobble,p.y);
    bottom.unshift(p.x+p.half+wobble+2+5*f,p.y+2+11*f);
  }
  shape(c,P.dark,[...left,...bottom]);
  shape(c,P.dune,[...left,...right]);
  for(let row=0;row<22;row++) {
    const f0=(row/22)**1.64, f1=((row+1)/22)**1.64;
    const a=pathPoint(w,f0), b=pathPoint(w,f1);
    const cols=4;
    for(let col=-1;col<cols;col++) {
      const low=Math.max(0,(col+(row%2)*.45)/cols);
      const hi=Math.min(1,(col+1+(row%2)*.45)/cols);
      if(hi<=low)continue;
      const pos=(p,u)=>p.x+(u-.5)*p.half*2;
      const dx0=pos(a,low), dx1=pos(a,hi), ex0=pos(b,low), ex1=pos(b,hi);
      shape(c,[P.dune,'#b59d78','#bba784','#d7b681','#99a18a'][Math.floor(rnd()*5)],
        [dx0,a.y+.3,dx1-.7,a.y+.5,ex1-1.4,b.y-.7,ex0,b.y-1.8]);
      line(c,'#6c796a',.4+f1*.8,[ex0,b.y-.7,ex1-1,b.y-.3]);
      if(f1>.25 && rnd()>.36)cut(c,P.paper,ex0+1,b.y-2.8,Math.max(1,(ex1-ex0)*rnd()),f1*1.3);
    }
  }
  for(let j=0;j<156;j++) {
    const f=rnd(), p=pathPoint(w,f), side=rnd()>.45?1:-1;
    rock(c,p.x+side*(p.half+(rnd()**2)*140*f),p.y+(side>0?8*f:0),.5+f*(2+rnd()*6),rnd,true);
  }
  for(const f of [.12,.18,.30,.48,.76]) {
    const p=pathPoint(w,f), x=p.x+p.half+5+f*3, y=p.y+f*4;
    shape(c,P.ink,[x-1-f*2,y,x-1-f*1.4,y-26*f-3,x+1+f,y-26*f-4,x+1+f*2,y]);
    cut(c,P.paper,x-1,y-23*f-4,1.2+f,6*f,0);
  }
}

function cover(c,w,rnd) {
  // Shoals mark the retreating water around the road.
  for(let band=0;band<7;band++) {
    const x=(band%2===0?-.12:.78)*w+(rnd()-.5)*.18*w, y=263+band*27;
    const l=w*(.14+.14*rnd()), h=2+band*.9;
    shape(c,band%3===0?'#85a798':'#739e8c',[x,y,x+l*.21,y-h*.27,x+l*.58,y-h,x+l*.72,y-h*.74,x+l,y+.4,x+l*.64,y+h*.2]);
    for(let i=0;i<9;i++)cut(c,P.foam,x+l*rnd(),y+2+rnd()*2,2+rnd()*17,.65);
  }
  shorePath(c,w,rnd);
  const bank=[w*.68,485,w*.69,467,w*.75,462,w*.775,447,w*.82,445,
    w*.83,438,w*.88,437,w*.90,423,w*.92,418,w*.94,396,w,391,w,485];
  shape(c,P.dark,bank);
  for(let i=0;i<65;i++) {
    const f=rnd(), x=w*(.66+.38*f),y=478-f*80+rnd()*30;
    rock(c,x,y,1+rnd()*6,rnd,true);
    if(rnd()>.6)grass(c,x,y-2,5+rnd()*18,rnd);
  }
  curlew(c,w*.82,399,1.17);
  curlew(c,w*.87,383,.70,true);
}

function bollard(c,x,y,s) {
  withLocal(c,x,y,s,()=>{
    ellipse(c,P.dark,7,1,37,7);
    shape(c,P.ink,[-25,-2,-27,-9,-21,-13,-14,-14,-12,-37,-17,-43,
      -16,-52,-9,-57,8,-59,19,-55,23,-48,21,-42,14,-38,14,-15,23,-12,27,-6,25,-2]);
    shape(c,P.plum,[-14,-49,-10,-53,6,-56,16,-53,19,-49,10,-47,-3,-46]);
    shape(c,P.terra,[-10,-40,-5,-42,-6,-16,-12,-12]);
    cut(c,P.dune,-10,-54,16,1.1,-1);
    for(let i=0;i<3;i++)line(c,P.dune,2.3,[-15,-28+i*4,-6,-25+i*4,7,-26+i*4,17,-30+i*4]);
  });
}

function quay(c,w,rnd) {
  const left=331,right=247;
  const edgeY=x=>left+(right-left)*x/w;
  for(let k=0;k<55;k++) {
    const x=rnd()*w,y=edgeY(x)+14+rnd()*50;
    rock(c,x,y,1+rnd()*9,rnd,true);
  }
  shape(c,P.dark,[-8,left,w+8,right,w+8,480,-8,480]);
  // Courses follow the sea wall up to its vanishing point on the right.
  for(let row=0;row<5;row++) {
    const span=82+row*11;
    for(let x=-span+(row%2)*span*.55;x<w;x+=span) {
      const top=edgeY(x)+38+row*31, other=edgeY(x+span)+38+row*31;
      shape(c,[P.plum,'#5f7162','#718074','#7d816e'][Math.floor(rnd()*4)],
        [x+1,top+1,x+span-2,other+2,x+span-3,other+29,x+3,top+30]);
      cut(c,P.dune,x+3,top+3,span*(.25+.55*rnd()),1.6,-3);
    }
  }
  shape(c,P.dune,[-3,left,w+3,right,w+3,right+33,-3,left+65]);
  for(let i=0;i<95;i++) {
    const x=w*rnd(),y=edgeY(x)+2+rnd()*(59-27*x/w);
    cut(c,rnd()>.5?P.plum:P.paper,x,y,3+rnd()*15,.7+rnd(),-1.3);
  }
  for(let i=0;i<10;i++){
    const x=w*(i/9);
    line(c,P.plum,1.3,[x,edgeY(x)+1,x+13,edgeY(x)+24,x+25,edgeY(x)+61-28*x/w]);
  }
  line(c,P.ink,2,[-5,left+63,w,right+33]);
  bollard(c,w*.72,edgeY(w*.72)+14,.72);
  const rx=w*.29, ry=edgeY(rx)+33;
  ellipse(c,P.plum,rx,ry+3,30,13,-.15);
  c.beginPath();c.ellipse(rx,ry,24,9,-.18,0,Math.PI*2);
  c.strokeStyle=P.ink;c.lineWidth=6;c.stroke();
  c.beginPath();c.ellipse(rx,ry-1,24,9,-.18,3.4,5.6);
  c.strokeStyle=P.terra;c.lineWidth=2;c.stroke();
  ellipse(c,P.paper,rx+17,ry-7,2.8,2.3);
  for(let i=0;i<28;i++) {
    const dx=(rnd()-.5)*96,dy=(rnd()-.5)*26;
    if(Math.abs(dx)>25 || Math.abs(dy)>9)ellipse(c,P.cream,rx+dx,ry+dy,1.6+rnd()*2.0,1+rnd());
  }
  c.strokeStyle=P.ink;c.lineWidth=5;
  c.beginPath();c.moveTo(w*.29+19,edgeY(w*.29)+31);
  c.bezierCurveTo(w*.37,edgeY(w*.28)+51,w*.58,edgeY(w*.72)+48,w*.72,edgeY(w*.72)-2);c.stroke();
  const x=w*.65,y=edgeY(x)+29;
  for(const [offset,a,b] of [[-1,.53*Math.PI,1.49*Math.PI],[1,1.52*Math.PI,2.49*Math.PI]]) {
    c.beginPath();c.ellipse(x+offset,y,11,6,-.11,a,b);
    c.strokeStyle=P.dark;c.lineWidth=2.2;c.stroke();
  }
  line(c,P.plum,1.2,[x-1,y-13,x+1,y-2,x,y+10]);
  for(let i=0;i<42;i++) {
    const x=w*rnd();
    grass(c,x,edgeY(x)+75+rnd()*100,3+rnd()*15,rnd,P.pine);
  }
}

function pearMark(c,x,y,s,colour) {
  withLocal(c,x,y,s,()=>{
    c.fillStyle=colour;c.beginPath();c.moveTo(0,-7);
    c.bezierCurveTo(4,-8,3,-1,6,1);c.quadraticCurveTo(2,4,7,6);c.bezierCurveTo(10,12,-10,13,-6,4);
    c.bezierCurveTo(-3,-1,-3,-7,0,-7);c.fill();
    line(c,colour,1.8,[0,-7,1,-11,4,-14]);
    shape(c,colour,[1,-9,-2,-14,-8,-14,-5,-10]);
  });
}

function orchardTree(c,x,y,s,rnd,bloom=false) {
  withLocal(c,x,y,s,()=>{
    const bark=bloom?P.dark:P.ink;
    const limbs=[
      [0,0,-8,-50,-12,-91,3,-132,-1,-177],
      [-9,-73,-38,-95,-58,-119,-91,-136,-108,-160],
      [-47,-109,-64,-145,-61,-166,-77,-188],
      [-58,-118,-99,-120,-127,-139,-153,-149],
      [-5,-103,23,-137,38,-149,47,-189,49,-203],
      [14,-128,59,-126,88,-146,113,-153,133,-177],
      [65,-131,80,-162,94,-178,96,-194],
      [2,-136,-20,-157,-29,-186,-44,-206],
      [-17,-155,-44,-158,-67,-180]
    ];
    for(let k=0;k<limbs.length;k++) {
      const pts=limbs[k], base=k===0?10:k<3?5.5:3.6;
      const hull=[];
      for(let j=0;j<pts.length;j+=2)hull.push(pts[j]-base*(1-j/pts.length),pts[j+1]);
      for(let j=pts.length-2;j>=0;j-=2)hull.push(pts[j]+base*(1-j/pts.length),pts[j+1]);
      shape(c,bark,hull);
      for(let j=4;j<pts.length;j+=2) {
        const a=pts[j], b=pts[j+1], dx=(rnd()-.5)*27, dy=7+rnd()*17;
        line(c,bark,1.1,[a,b,a+dx*.4,b-dy*.7,a+dx,b-dy]);
        if(bloom)for(let q=0;q<7;q++)
          ellipse(c,rnd()>.38?P.jade:P.pine,a+dx+(rnd()-.5)*22,b-dy+rnd()*10,2+rnd()*6,1.6+rnd()*3);
      }
    }
    shape(c,bark,[-4,-58,1,-42,10,-8,41,0,45,3,9,1,-4,0,-36,7,-47,5,-17,-4,-9,-17]);
    line(c,P.dune,1.5,[-5,-5,-4,-27,-9,-54,-10,-78]);
    for(let i=0;i<12;i++)cut(c,P.pine,-10+rnd()*8,-3-rnd()*76,3,1,-6);
  });
}

function orchard(c,w,rnd) {
  const skyline=[-5,380,w*.10,367,w*.18,338,w*.23,334,w*.3,320,
    w*.33,318,w*.36,312,w*.46,318,w*.51,331,w*.56,333,w*.63,345,w*.7,348,w*.77,365,w*.81,369,w*.9,394,w,396];
  silhouette(c,P.pine,skyline,480);
  silhouette(c,P.dark,[-5,395,w*.14,385,w*.29,344,w*.39,338,w*.53,351,w*.65,363,w*.80,387,w+4,410],485);
  for(let i=0;i<190;i++) {
    const x=w*rnd(), y=395+Math.abs(.38-x/w)*15+rnd()*100;
    cut(c,rnd()>.45?P.pine:P.jade,x,y,3+rnd()*21,.8+rnd()*1.6,-1.2);
  }
  orchardTree(c,w*.32,326,.92,rnd);
  const wallX=w*.27,wallY=323;
  shape(c,P.plum,[wallX-67,wallY,wallX+55,wallY-13,wallX+62,wallY+4,wallX-66,wallY+18]);
  for(let j=0;j<10;j++) {
    const dx=-67+j*12.3,dy=wallY-(dx+67)*.10;
    shape(c,j%3?P.dune:P.plum,[wallX+dx,dy+1,wallX+dx+10,dy-2,wallX+dx+14,dy+3,wallX+dx+2,dy+8]);
  }
  shape(c,P.ink,[wallX-5,wallY-6,wallX+3,wallY-13,wallX+13,wallY-9,wallX+8,wallY-3]);
  shape(c,'#70afbc',[wallX-3,wallY-6,wallX+3,wallY-11,wallX+11,wallY-9,wallX+7,wallY-5]);
  cut(c,P.cream,wallX,wallY-7,9,1.5,-1);
  for(let i=0;i<4;i++) {
    const f=i/3, x=w*(.40+.12*f), y=330+104*f, a=18+70*f;
    shape(c,P.plum,[x-a,y,x+a*.8,y-9,x+a*.88,y+4+f*6,x-a*.98,y+9+f*7]);
    shape(c,i%2?P.dune:'#a49c7e',[x-a,y,x-a*.85,y-4-f*12,x+a*.69,y-14-f*10,x+a*.8,y-9]);
    cut(c,P.paper,x-a*.89,y-2,a*1.34,1.3,-8);
  }
  const x=w*.61,y=373;
  shape(c,P.plum,[x-20,y,x-21,y-53,x-14,y-62,x+10,y-67,x+22,y-57,x+24,y-2]);
  shape(c,P.dune,[x-18,y-1,x-19,y-49,x-11,y-59,x+6,y-62,x+14,y-54,x+14,y-2]);
  pearMark(c,x-2,y-34,1,P.dark);
  for(let i=0;i<48;i++){
    const x=rnd()*w;
    grass(c,x,411+rnd()*85,4+rnd()*20,rnd);
  }
}

function swallowMark(c,x,y,s,colour) {
  withLocal(c,x,y,s,()=>shape(c,colour,[-18,-8,-5,-5,2,-2,14,-15,11,-6,7,0,
    13,-1,17,-4,16,-1,21,-1,15,2,9,4,0,5,-12,13,-6,4,-19,6,-8,0]));
}

function slipway(c,w,rnd) {
  const top=w*.57;
  shape(c,P.jade,[-10,480,top-15,264,top+31,267,w*.95,480]);
  const tracks=[[-.1,-14],[.90,27]];
  for(const [front,end] of tracks) {
    const x=w*front, finish=top+end;
    shape(c,P.dark,[x-13,482,finish-3,261,finish+2,260,x+15,482]);
    line(c,P.dune,2,[x+4,482,finish+1,261]);
  }
  for(let i=0;i<16;i++) {
    const f=(i/15)**1.55, y=267+240*f;
    const xl=(top-14)*(1-f)-w*.1*f, xr=(top+29)*(1-f)+w*.9*f;
    shape(c,i%3===0?P.pine:P.plum,[xl,y,xr,y-2,xr+f*4,y+1+9*f,xl-f*5,y+4+7*f]);
    cut(c,P.dune,xl,y,xr-xl,1+f,-2);
  }
  for(let j=0;j<50;j++) {
    const x=rnd()*w,y=348+rnd()*140;
    if(x/w>.72 || x/w<.10)rock(c,x,y,2+rnd()*11,rnd,true);
  }
  const x=w*.52,y=358;
  withLocal(c,x,y,1,()=>{
    // Remains of the winding winch: timber cheeks, axle, iron ratchet.
    shape(c,P.ink,[-58,4,-46,-7,50,-12,66,-4,56,1,-40,10]);
    shape(c,P.plum,[-42,2,-39,-55,-24,-57,-23,1]);
    shape(c,P.dune,[-39,-55,-34,-59,-21,-57,-24,-53]);
    shape(c,P.plum,[29,-5,30,-63,44,-65,44,-5]);
    shape(c,P.dark,[-36,-44,39,-50,39,-25,-36,-21]);
    for(let i=0;i<12;i++)line(c,i%3===0?P.paper:P.dune,2.7,[-24+i*4.5,-43-i*.31,-20+i*4.5,-29-i*.34]);
    ellipse(c,P.ink,34,-39,21,28,0);
    ellipse(c,P.plum,34,-39,17,24);
    for(let i=0;i<8;i++) {
      const a=i*Math.PI/4;
      line(c,P.ink,3.4,[34,-39,34+Math.cos(a)*17,-39+Math.sin(a)*22]);
    }
    ellipse(c,P.dune,34,-39,4);
    line(c,P.ink,3.6,[34,-39,54,-50,60,-65,72,-67]);
    c.beginPath();c.moveTo(-12,-31);c.bezierCurveTo(-72,-1,-111,60,-159,74);
    c.strokeStyle=P.dune;c.lineWidth=2.5;c.stroke();
    swallowMark(c,-32,-13,.37,P.paper);
  });
  withLocal(c,w*.72,307,.84,()=>{
    for(let j=0;j<4;j++) {
      const dx=10*j,dy=-3.5*j;
      c.beginPath();c.moveTo(-50+dx,-15+dy);
      c.bezierCurveTo(-45+dx,3+dy,-21+dx,13+dy,-5+dx,14+dy);
      c.bezierCurveTo(24+dx,9+dy,39+dx,-7+dy,45+dx,-32+dy);
      c.strokeStyle=j%2?P.plum:P.dark;c.lineWidth=4.6;c.stroke();
    }
    line(c,P.dune,1.5,[-44,-10,-37,-2,-23,6,-8,10]);
    for(let k=0;k<3;k++)line(c,P.ink,.8,[27+k*2,-3-k*2,28+k*2,k*-2]);
  });
  const tx=w*.64,ty=379;
  shape(c,P.dark,[tx-42,ty-7,tx+41,ty-18,tx+44,ty-11,tx-38,ty+3]);
  swallowMark(c,tx,ty-7,.42,P.paper);
  for(let i=0;i<5;i++) {
    const f=i/4;
    const x=w*(.9-.19*f), y=398-100*f;
    const s=1-.55*f;
    withLocal(c,x,y,s,()=>{
      shape(c,P.dark,[-8,0,-7,-53,-3,-58,5,-56,6,0]);
      line(c,P.dune,1.3,[-5,-5,-4,-40,-1,-55]);
    });
  }
}

function arch(c,x,y,w,h,colour) {
  c.beginPath();c.moveTo(x,y);c.lineTo(x,y-h*.74);
  c.quadraticCurveTo(x+w*.50,y-h*1.18,x+w,y-h*.74);
  c.lineTo(x+w,y);c.closePath();c.fillStyle=colour;c.fill();
}

function school(c,w,rnd) {
  silhouette(c,P.pine,[-4,390,w*.15,376,w*.28,369,w*.37,345,w*.63,339,w*.76,362,w*.88,367,w+4,374],490);
  for(let n=0;n<120;n++){
    const x=rnd()*w,y=383+rnd()*100;
    rock(c,x,y,1+rnd()*6,rnd,true);
  }
  const x=w*.47,y=357, s=Math.max(.78,Math.min(1.12,w/620));
  withLocal(c,x,y,s,()=>{
    // The sea and ridge remain visible through the empty openings.
    const roof=[-126,-3,-126,-97,-117,-96,-117,-109,-109,-108,-110,-115,-100,-115,-100,-122,-93,-121,
      -93,-132,-83,-133,-84,-139,-71,-141,-72,-148,-63,-151,-56,-143,-57,-139,-49,-139,
      -50,-127,-39,-128,-39,-122,-30,-123,-30,-112,-18,-111,-19,-105,-5,-104,-5,-96,
      11,-96,12,-84,22,-83,22,-60,32,-60,32,-68,44,-67,44,-55,57,-56,58,-69,
      72,-68,74,-77,85,-75,86,-91,99,-88,100,-72,111,-70,113,-51,126,-52,128,-6];
    c.save();c.beginPath();
    c.moveTo(roof[0],roof[1]);
    for(let j=2;j<roof.length;j+=2)c.lineTo(roof[j],roof[j+1]);
    c.closePath();
    // Add countershapes using the even-odd clipping rule.
    for(const [wx,wy,ww,wh] of [[-103,-32,33,62],[-47,-30,30,60],[34,-6,31,42],[88,-22,17,29]]) {
      c.moveTo(wx,wy);c.lineTo(wx,wy-wh*.75);
      c.quadraticCurveTo(wx+ww*.5,wy-wh*1.18,wx+ww,wy-wh*.75);c.lineTo(wx+ww,wy);c.closePath();
    }
    c.clip('evenodd');rect(c,P.plum,-140,-160,290,172);
    for(let r=0;r<15;r++) {
      for(let col=-6;col<=7;col++){
        const sx=col*24+r%2*12,sy=-r*11;
        const colour=[P.dune,'#b19d76','#a39172','#b8a985','#90967e'][Math.floor(rnd()*5)];
        shape(c,colour,[sx,sy,sx+1,sy-8-rnd()*1.5,sx+22,sy-10,sx+23,sy-.5]);
        if(rnd()>.5)cut(c,P.paper,sx+2,sy-8,11+rnd()*9,.7);
      }
    }
    c.restore();
    // A surviving jamb retains the short cuts and divided mason's mark.
    shape(c,P.dune,[8,-7,7,-80,19,-84,23,-79,23,-7]);
    for(let k=0;k<6;k++)line(c,P.dark,1,[8,-12-k*(6+k*.19),13+(k%3),-12-k*(6+k*.19)-(k%2)]);
    c.beginPath();c.arc(15,-71,3.2,0,Math.PI*2);c.strokeStyle=P.dark;c.lineWidth=.8;c.stroke();
    line(c,P.dark,.8,[15,-76,15,-66]);
    rect(c,P.dark,-55,-27,65,9);
    rect(c,P.dune,-53,-29,63,6);
    for(let k=0;k<6;k++)line(c,P.dark,.9,[-48+k*6,-27,-48+k*6,-23]);
    for(let i=0;i<43;i++) {
      rock(c,-147+rnd()*298,-4+rnd()*23,1.3+rnd()*10,rnd);
    }
    shape(c,P.plum,[20,-2,73,-7,83,5,82,10,26,16]);
    shape(c,P.dune,[20,-2,73,-7,83,5,26,11]);
    for(const [sx,sy] of [[31,2],[58,-.5]]) {
      shape(c,P.dark,[sx,sy,sx+9,sy-1,sx+13,sy+4,sx+3,sy+5]);
      shape(c,P.jade,[sx+2,sy+2,sx+9,sy+1,sx+11,sy+3,sx+4,sy+4]);
      cut(c,P.cream,sx+2,sy+4,8,.85,-.8);
    }
  });
  for(let k=0;k<40;k++)grass(c,w*rnd(),424+rnd()*72,5+rnd()*15,rnd);
}

function child(c,x,y,s,coat) {
  withLocal(c,x,y,s,()=>{
    line(c,P.ink,2.2,[-2,-9,-4,-1,-6,0]);
    line(c,P.ink,2.2,[1,-9,3,-1,1,0]);
    shape(c,coat,[-4,-20,3,-21,5,-9,-5,-8]);
    ellipse(c,P.dune,0,-24,3.5,4);
    shape(c,P.dark,[-4,-24,-4,-27,0,-29,3,-27,4,-25]);
    line(c,coat,2,[-4,-18,-7,-13,-10,-14]);
  });
}

function returnOrchard(c,w,rnd) {
  silhouette(c,P.jade,[-4,346,w*.15,333,w*.30,309,w*.5,306,w*.72,330,w,349],490);
  silhouette(c,P.pine,[-4,397,w*.25,350,w*.44,336,w*.7,363,w,374],490);
  const road=[w*.01,480,w*.41,364,w*.52,351,w*.61,349,w*.66,354,w*.57,363,w*.55,374,w*.30,480];
  shape(c,P.dune,road);
  const x=w*.55,y=348;
  withLocal(c,x,y,.99,()=>{
    shape(c,P.dune,[-115,0,-115,-100,-45,-159,19,-98,19,-3]);
    shape(c,'#cbaf79',[19,-98,114,-114,114,-14,19,-3]);
    shape(c,P.terra,[-47,-163,46,-179,123,-115,17,-96]);
    shape(c,P.red,[-46,-163,-42,-160,-117,-96,-126,-97]);
    line(c,P.dark,4,[-124,-96,-46,-163,20,-97,119,-115]);
    for(let k=0;k<7;k++)cut(c,P.rose,-35+k*12,-157-k*1.8,54,1.3,48);
    shape(c,P.plum,[75,-151,75,-184,84,-186,88,-182,88,-137]);
    rect(c,P.dark,-68,-70,37,66);
    rect(c,P.red,-64,-66,30,62);
    line(c,P.dune,1.3,[-49,-65,-49,-7]);
    ellipse(c,P.paper,-46,-34,1.3);
    rect(c,P.paper,-72,-76,45,7);
    rect(c,P.dune,-67,-95,34,19);
    pearMark(c,-50,-86,.7,P.dark);
    arch(c,-100,-31,19,34,P.ink);
    arch(c,-13,-31,19,34,P.ink);
    for(const wx of [34,62,91]) {
      shape(c,P.ink,[wx,-33,wx,-71,wx+13,-74,wx+13,-36]);
      line(c,P.paper,1.1,[wx+7,-72,wx+7,-35]);
      line(c,P.dune,1.2,[wx,-54,wx+13,-56]);
    }
    line(c,P.dark,3,[-118,0,19,-3,115,-14]);
    for(let i=0;i<25;i++) {
      const sx=-107+rnd()*214, sy=-13-rnd()*10;
      cut(c,P.plum,sx,sy,2+rnd()*7,.7);
    }
    child(c,-33,7,1.13,P.terra);child(c,-18,0,.91,P.dark);
  });
  orchardTree(c,w*.24,367,.60,rnd,true);
  for(let n=0;n<95;n++){
    const x=rnd()*w,y=379+rnd()*100;
    if(x>w*(.57-(y-379)/480) || x<w*(.36-(y-379)/280))
      grass(c,x,y,3+rnd()*13,rnd,rnd()>.5?P.dark:P.jade);
  }
  const left=w*.43,right=w*.8;
  c.beginPath();c.moveTo(left,226);c.quadraticCurveTo((left+right)/2,264,right,225);
  c.strokeStyle=P.ink;c.lineWidth=1;c.stroke();
  for(let i=1;i<14;i++) {
    const f=i/14,x=left+(right-left)*f,y=226+74*f*(1-f);
    shape(c,i%3===0?P.terra:i%3===1?P.honey:P.foam,[x-2,y,x+3,y,x+2,y+7]);
  }
}

function returnSlipway(c,w,rnd) {
  const x=w*.53,y=348, scale=Math.min(1.2,Math.max(.78,w/720));
  withLocal(c,x,y,scale,()=>{
    // Near hull faces the reader, with the name-board carving on the stern.
    ellipse(c,P.tide,9,7,185,15);
    line(c,P.dark,4,[-20,-20,-17,-200]);
    line(c,P.ink,1.2,[-166,-28,-17,-199,153,-48]);
    line(c,P.dune,1.2,[-155,-39,-17,-195,134,-50]);
    shape(c,P.terra,[-14,-192,64,-152,110,-60,-14,-51]);
    shape(c,P.rose,[-12,-190,-3,-181,3,-52,-12,-51]);
    for(let j=0;j<5;j++) {
      const sy=-166+j*20;
      cut(c,P.red,-8,sy,24+j*12,1.05,9);
    }
    shape(c,P.paper,[-25,-169,-41,-68,-144,-49]);
    line(c,P.dune,2,[-25,-169,-41,-68,-144,-49]);
    child(c,29,-37,1.16,P.dark);
    child(c,48,-36,.92,P.honey);
    shape(c,P.dark,[-177,-40,-139,-34,-82,-37,-14,-39,54,-45,119,-55,160,-66,151,-28,
      125,-1,51,5,-64,3,-108,0,-143,-11]);
    shape(c,P.red,[-153,-31,-79,-28,-10,-31,67,-39,141,-55,132,-29,113,-10,42,-4,-66,-5,-114,-11]);
    shape(c,P.terra,[62,-39,140,-55,131,-29,114,-11,64,-10]);
    line(c,P.paper,2.8,[-177,-40,-140,-33,-76,-34,0,-39,78,-47,158,-64]);
    for(let j=0;j<3;j++)line(c,P.plum,1,[-142+j*4,-26+j*5,-81,-22+j*6,1,-25+j*7,63,-33+j*7]);
    swallowMark(c,101,-31,.79,P.cream);
    for(let k=0;k<20;k++)
      cut(c,k%4===0?P.dune:P.jade,-145+rnd()*269,10+rnd()*21,4+rnd()*25,1+rnd()*1.5);
  });
  const pierY=428;
  shape(c,P.dark,[-2,pierY,w*.13,413,w*.39,441,w*.46,457,w*.46,467,-2,490]);
  shape(c,P.dune,[-2,pierY,w*.13,413,w*.39,441,w*.46,457,-3,480]);
  for(let k=0;k<10;k++)line(c,P.plum,1.5,[w*(-.04+k*.045),432+k*2.3,w*(-.11+k*.051),480-k*2.1]);
  bollard(c,w*.14,438,.60);
}

const plates = {
  cover, quay, orchard, slipway, school,
  'return-orchard': returnOrchard,
  'return-slipway': returnSlipway
};

function printGrain(c,w,rnd) {
  // Broad impressions pick up sparse fibres and pinholes in the paper.
  c.save();
  c.globalAlpha=.19;
  for(let i=0;i<w*1.9;i++) {
    const x=rnd()*w,y=rnd()*480,len=.45+rnd()*2;
    cut(c,i%4?P.cream:P.ink,x,y,len,.34+rnd()*.62,-rnd()*.32);
  }
  c.restore();
}

function printPlate(c,w,scene,tide) {
  const rnd=seeded(1316);
  backdrop(c,w,scene,tide);
  plates[scene](c,w,rnd);
  printGrain(c,w,rnd);
}

function passingGulls(c,w,time) {
  for(let i=0;i<4;i++) {
    const drift = ((time*1.45 + i*17) % (w+100));
    const x=(w*.43+drift)%(w+100)-30;
    const y=94+i%3*11+Math.sin(time*.35+i)*1.8;
    const wing=2.1+Math.sin(time*1.47+i)*1.25;
    const size=1-i*.12;
    withLocal(c,x,y,size,()=>{
      line(c,P.dark,1.45,[-8,-wing,-4,-wing-.9,0,0,3,-wing-.4,8,-wing+1]);
    });
  }
}

function tideRipples(c,w,scene,time,tide) {
  // These bands sit in open water above the shore and below its horizon.
  const y0 = scene==='cover'?254:238;
  for(let i=0;i<14;i++) {
    const x=w*((.09+i*.1743)%1)+3*Math.sin(time*.37+i*3.1);
    const y=y0+Math.sin(i*9.3)*9 + (1-tide)*3;
    if(scene==='cover' && x>w*.53 && x<w*.75)continue;
    if(scene==='orchard' && x>w*.15 && x<w*.48)continue;
    if(scene==='school' && x>w*.30 && x<w*.64)continue;
    if(scene.startsWith('return'))continue;
    cut(c,i%3===0?P.paper:P.foam,x,y,7+6*Math.sin(time*.43+i),.8);
  }
}

function framing(width,height) {
  const worldW=Math.max(480,Math.min(1750,width/height*480));
  const scale=Math.max(width/worldW,height/480);
  return {worldW,scale,ox:(width-worldW*scale)/2,oy:(height-480*scale)/2};
}

function landmarkPoints(scene,w) {
  switch(scene) {
    case 'quay':
      return [[w*.29,331-84*.29+33],[w*.65,331-84*.65+29]];
    case 'orchard':
      return [[w*.27+5,316],[w*.40,324]];
    case 'slipway': {
      const f=(345-261)/(482-261);
      return [[(w*.57-14)*(1-f)-w*.1*f,345],[w*.72+19,300]];
    }
    case 'school': {
      const s=Math.max(.78,Math.min(1.12,w/620));
      return [[w*.47+12*s,357-42*s],[w*.47+49*s,357+2*s]];
    }
    default: return [];
  }
}

/** Position the observation in the same cropped view as its printed object. */
export function hotspotPosition(scene,index,width,height) {
  if (!(width>0 && height>0)) return null;
  const {worldW,scale,ox,oy}=framing(width,height);
  const point=landmarkPoints(scene,worldW)[index];
  if(!point) return null;
  return {x:(ox+point[0]*scale)/width, y:(oy+point[1]*scale)/height};
}

/** Paint in the logical CSS dimensions, preserving the caller's transform. */
export function paintLandscape(ctx,width,height,view) {
  if (!(width>0 && height>0)) return;
  const scene=Object.hasOwn(plates,view.scene)?view.scene:'cover';
  const tide=Number.isFinite(view.tide)?Math.min(1,Math.max(0,view.tide)):0.5;
  const time=view.reducedMotion?0:(Number.isFinite(view.time)?view.time:0);
  const { worldW, scale, ox, oy } = framing(width,height);
  ctx.save();
  try {
    const transform=ctx.getTransform();
    const ratio=Math.min(2,Math.max(1,Math.abs(transform.a)),Math.sqrt(2600000/(width*height)));
    const pw=Math.max(1,Math.round(width*ratio)),ph=Math.max(1,Math.round(height*ratio));
    const key=[scene,width,height,pw,ph,Math.round(tide*4)].join('|');
    let plate=cache.get(ctx);
    if(plate?.key!==key) {
      const buffer=typeof OffscreenCanvas==='function'?new OffscreenCanvas(pw,ph):ctx.canvas.ownerDocument.createElement('canvas');
      buffer.width=pw;buffer.height=ph;
      const ink=buffer.getContext('2d',{alpha:false});
      ink.setTransform(pw/width*scale,0,0,ph/height*scale,ox*pw/width,oy*ph/height);
      printPlate(ink,worldW,scene,Math.round(tide*4)/4);
      plate={key,buffer};
      cache.set(ctx,plate);
    }
    ctx.drawImage(plate.buffer,0,0,width,height);
    ctx.translate(ox,oy);ctx.scale(scale,scale);
    passingGulls(ctx,worldW,time);
    tideRipples(ctx,worldW,scene,time,tide);
  } finally {
    ctx.restore();
  }
}
