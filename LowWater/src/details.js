// Eight original relief-print close-ups. Artwork lives on a 560 x 250 plate;
// the wide composition can be cropped at its edges without losing its subject.
const colour = {
  ink:'#203a39', shade:'#384f49', moss:'#597667', water:'#427c78',
  jade:'#8bad98', darkBlue:'#315c65', blue:'#5c9cab', paleBlue:'#a4c5c0',
  sand:'#c6af83', limestone:'#d6c19a', paper:'#eee0bd', chalk:'#f7edcf',
  ochre:'#a5845d', rust:'#a75c40', copper:'#cd8959', grey:'#807e67',
};
const C=colour;

function fill(ctx, ink, data) {
  ctx.fillStyle=ink;
  ctx.fill(new Path2D(data));
}
function pen(ctx, ink, weight, data) {
  ctx.strokeStyle=ink;ctx.lineWidth=weight;ctx.lineCap='round';ctx.lineJoin='round';
  ctx.stroke(new Path2D(data));
}
function oval(ctx, ink, x,y,rx,ry,rotation=0) {
  ctx.beginPath();ctx.ellipse(x,y,rx,ry,rotation,0,Math.PI*2);
  ctx.fillStyle=ink;ctx.fill();
}
function ovalLine(ctx, ink, weight, x,y,rx,ry,rotation=0,start=0,end=2*Math.PI) {
  ctx.beginPath();ctx.ellipse(x,y,rx,ry,rotation,start,end);
  ctx.lineWidth=weight;ctx.strokeStyle=ink;ctx.stroke();
}
function clipped(ctx,data,draw) {
  ctx.save();ctx.clip(new Path2D(data));draw();ctx.restore();
}
function rand(seed) {
  let n=seed>>>0;
  return ()=>{ n=(Math.imul(n,1664525)+1013904223)>>>0; return n/4294967296; };
}
function hatch(ctx, ink, x,y,length,rise,weight) {
  ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x+length*.28,y+rise*.20-weight*.28);
  ctx.lineTo(x+length,y+rise);ctx.lineTo(x+length*.26,y+rise*.24+weight*.68);
  ctx.closePath();ctx.fillStyle=ink;ctx.fill();
}
function mineral(ctx,r,amount,tones=[C.ochre,C.paper,C.grey]) {
  for(let i=0;i<amount;i++) {
    const x=r()*622-31,y=r()*302-26,length=1+r()**2*19;
    hatch(ctx,tones[i%tones.length],x,y,length,-length*(.08+r()*.28),.45+r()*.9);
    if(i%12===0)oval(ctx,tones[1],x+1,y-2,.6+r()*1.4,.6);
  }
}
function chips(ctx,r,x,y,count) {
  for(let i=0;i<count;i++) {
    const gx=x+100*(r()-.5),gy=y+36*(r()-.5),s=1+r()*3;
    fill(ctx,i%4===0?C.grey:C.paper,`M${gx-s},${gy} l${s*.72},${-s*.88} l${s},${s*.12} l${s*.18},${s*.71} Z`);
  }
}
function shell(ctx,x,y,s,rotation=-.12) {
  ctx.save();ctx.translate(x,y);ctx.rotate(rotation);ctx.scale(s,s);
  fill(ctx,C.ink,'M-14,4 Q-13,-4 -2,-10 L2,-11 Q9,-8 15,2 L12,5 Q0,9 -14,4Z');
  fill(ctx,C.limestone,'M-13,3 Q-10,-5 -2,-9 L2,-10 Q8,-7 13,2 Q2,8 -13,3Z');
  for(let j=0;j<7;j++) {
    const px=-11+j*3.7, py=3+Math.sin(j/6*Math.PI)*2.6;
    pen(ctx,j%2?C.grey:C.paper,1,`M0,-8 Q${px*.45},-3 ${px},${py}`);
  }
  oval(ctx,C.chalk,1,-8,1.8,1);
  ctx.restore();
}

function mooringRing(ctx,r) {
  fill(ctx,C.limestone,'M-20,-20 H580 V270 H-20Z');
  mineral(ctx,r,700);
  fill(ctx,C.ochre,'M-10,224 L38,210 89,209 138,194 176,195 214,185 262,181 235,189 169,202 125,204 63,217 -10,238Z');
  // Abrasion marks remain outside the iron and pick up the shape of its swing.
  for(let i=0;i<7;i++)ovalLine(ctx,[C.sand,C.ochre,C.paper][i%3],.85+i%2,
    267,135,148+i*3,48+i*2,-.17,.19+i*.12,2.76+i*.12);
  oval(ctx,C.grey,269,143,140,47,-.17);
  oval(ctx,C.ochre,269,136,134,44,-.17);
  oval(ctx,C.sand,270,130,125,42,-.17);
  ovalLine(ctx,C.shade,23,271,132,116,39,-.17);
  ovalLine(ctx,C.ink,18,268,123,117,39,-.17);
  ovalLine(ctx,C.rust,11,268,121,117,39,-.17,-2.98,-.38);
  ovalLine(ctx,C.copper,3.5,268,118,118,40,-.17,-2.8,-.64);
  ovalLine(ctx,C.grey,3.1,268,123,115,39,-.17,.23,2.2);
  for(let k=0;k<30;k++){
    const t=.72+k/30*3.2;
    const ex=116*Math.cos(t),ey=39*Math.sin(t);
    const x=268+ex*.986+ey*.169,y=122-ex*.169+ey*.986;
    hatch(ctx,k%4?C.grey:C.copper,x,y,2+r()*4,-1,1);
  }
  fill(ctx,C.ink,'M367,95 Q369,80 379,76 Q390,69 399,73 L405,80 393,86 385,83 380,97Z');
  pen(ctx,C.copper,3,'M373,85 Q379,71 397,75');
  shell(ctx,166,149,1.07,.24);
  chips(ctx,r,71,189,22);chips(ctx,r,473,60,18);
  for(const [x,y,s] of [[75,177,.45],[92,195,.43],[55,192,.6],[454,58,.47],[469,49,.32]])shell(ctx,x,y,s,-.3+r()*.5);
}

function stoneJoint(ctx,r) {
  fill(ctx,C.ink,'M-20,-20 H580 V270 H-20Z');
  const west='M-20,-10 L286,-10 283,31 288,53 278,75 280,106 272,132 275,154 263,194 267,228 259,270 -20,270Z';
  const east='M302,-10 L590,-10 590,270 274,270 281,229 277,199 290,156 288,132 295,107 292,78 303,55 297,31Z';
  fill(ctx,C.limestone,west);fill(ctx,C.sand,east);
  for(const block of [west,east])clipped(ctx,block,()=>{
    mineral(ctx,r,850);
    ovalLine(ctx,C.paper,7,279,126,83,60,-.23);
    ovalLine(ctx,C.ochre,6,278,124,83,60,-.23);
    ovalLine(ctx,C.shade,3,278,122,83,60,-.23);
    ovalLine(ctx,C.grey,1,278,120,85,62,-.23,.3,2.2);
  });
  pen(ctx,C.chalk,2,'M287,3 l-5,29 5,21 -9,22 2,31 -8,26 M274,155 l-11,38 4,35');
  pen(ctx,C.grey,2,'M301,61 l-7,18 2,29 -7,24 M285,175 l-7,23 4,30');
  for(let k=0;k<7;k++) {
    const x=157+k*9,y=200-k*1.9;
    hatch(ctx,C.grey,x,y,3,4,1);
  }
  fill(ctx,C.grey,'M2,58 l34,4 20,-4 22,3 12,-4 -4,4 -12,2 -21,-2 -15,5 -36,-5Z');
  chips(ctx,r,452,161,25);
}

function gardenWall(ctx,r) {
  fill(ctx,C.jade,'M-10,-10 H580 V270 H-10Z');
  fill(ctx,C.moss,'M-20,80 Q38,73 83,81 L140,62 188,74 249,57 308,67 372,52 429,68 498,56 581,65 V270 H-20Z');
  const blocks=[
    ['M-10,132 L39,69 108,56 150,75 155,110 124,142 37,160Z',C.limestone],
    ['M123,133 L148,82 193,71 216,90 213,131 167,154Z',C.grey],
    ['M164,178 L194,107 247,90 312,105 340,149 303,177 224,195Z',C.sand],
    ['M304,155 L305,100 333,78 389,82 429,125 406,162 351,176Z',C.limestone],
    ['M397,140 L417,93 475,75 520,91 521,138 467,155Z',C.ochre],
    ['M493,147 L513,113 578,106 587,174 530,186Z',C.sand],
    ['M-10,158 L108,127 169,153 150,211 44,239 -10,221Z',C.ochre],
    ['M146,221 L170,163 213,161 262,182 259,232 178,266 130,247Z',C.limestone],
    ['M260,232 L255,187 307,155 374,173 399,206 368,254 306,264Z',C.ochre],
    ['M375,255 L389,182 454,143 497,153 505,195 479,252Z',C.limestone],
    ['M482,252 L514,176 568,158 589,201 582,271Z',C.grey]
  ];
  fill(ctx,C.shade,'M-10,120 L62,106 145,110 203,102 313,108 386,112 464,106 581,120 V270 H-10Z');
  for(const [path,ink] of blocks) {
    fill(ctx,ink,path);
    clipped(ctx,path,()=>{mineral(ctx,r,100);});
  }
  // The broken edge disappears in the mortar. A curved blue motif follows the glaze.
  const shard='M201,105 Q197,88 209,74 Q229,58 277,53 L306,56 Q325,61 334,74 L327,97 Q277,99 239,121 L221,125Z';
  pen(ctx,C.ink,6,shard);fill(ctx,C.blue,shard);
  clipped(ctx,shard,()=>{
    fill(ctx,C.paleBlue,'M186,103 Q230,56 319,61 L325,47 228,44Z');
    for(let i=0;i<4;i++) {
      pen(ctx,i%2?C.paleBlue:C.darkBlue,2+i%2,`M187,${119+i*5} Q245,${62+i*4} 345,${68+i*3}`);
    }
    pen(ctx,C.darkBlue,2.5,'M223,110 Q246,84 263,81 T311,70');
    for(const [x,y] of [[240,96],[252,87],[270,81],[287,77]]) {
      fill(ctx,C.darkBlue,`M${x},${y} q-4,-9 5,-13 q4,8 -5,13Z`);
    }
    pen(ctx,C.chalk,1.8,'M211,77 Q243,57 293,57');
  });
  // Overlap the buried edge with warm mortar so the blue reads as a glaze in stone.
  fill(ctx,C.grey,'M195,99 L204,105 210,108 215,117 224,120 245,111 281,104 307,95 329,94 333,86 335,99 305,104 273,113 240,122 218,129 209,123Z');
  pen(ctx,C.paper,1.6,'M217,122 L225,123 245,115 M286,106 L301,100 323,96');
  for(let i=0;i<31;i++) {
    const x=31+r()*490,y=133+r()*102;
    hatch(ctx,C.chalk,x,y,2+r()*6,-2,1);
  }
}

function lastStep(ctx,r) {
  fill(ctx,C.jade,'M-10,-10 H580 V270 H-10Z');
  fill(ctx,C.water,'M-10,75 Q75,60 159,72 T310,62 Q421,80 580,57 V190 H-10Z');
  // The path out at low water is much straighter when seen from this height.
  fill(ctx,C.sand,'M386,46 L378,69 Q348,86 347,94 L316,115 293,121 337,93 Q349,81 370,68Z');
  for(let k=0;k<135;k++)hatch(ctx,k%3?C.jade:C.paper,r()*560,71+r()*65,2+r()*16,0,.8);
  fill(ctx,C.moss,'M-8,97 L37,95 78,101 142,90 171,101 228,98 268,115 302,129 369,115 429,112 462,99 537,105 581,94 V265 H-8Z');
  for(let i=0;i<4;i++) {
    const x=270-i*31,y=111+i*28,side=27+i*28;
    const front=`M${x-side},${y+9} L${x+side},${y-3} ${x+side+5},${y+13} ${x-side-1},${y+27}Z`;
    const top=`M${x-side},${y+10} L${x-side+14},${y-9} ${x+side-11},${y-18} ${x+side},${y-3}Z`;
    fill(ctx,C.grey,front);fill(ctx,[C.limestone,C.sand,C.limestone,C.sand][i],top);
    clipped(ctx,front,()=>mineral(ctx,r,145));
    pen(ctx,C.paper,1.4,`M${x-side+3},${y+9} L${x+side-1},${y-4}`);
  }
  // Two weather stains suggest small soles; no person is drawn on the empty path.
  for(const [x,y,a] of [[260,103,-.25],[275,102,.12]]) {
    ctx.save();ctx.translate(x,y);ctx.rotate(a);
    fill(ctx,C.ochre,'M-4,-3 Q-5,-8 -2,-9 Q3,-11 4,-5 L3,1 Q0,3 -3,1Z');
    fill(ctx,C.ochre,'M-2,3 L2,2 3,5 1,8 -1,8 -3,6Z');ctx.restore();
  }
  for(let j=0;j<90;j++) {
    const x=r()*580-10,y=137+r()*120;
    if(x<95 || x>345)hatch(ctx,j%2?C.jade:C.shade,x,y,2+r()*11,-4-r()*6,1.3);
  }
}

function launchRails(ctx,r) {
  fill(ctx,C.jade,'M-10,-10 H580 V270 H-10Z');
  fill(ctx,C.water,'M-10,28 Q72,40 165,31 T321,33 Q438,41 580,20 V140 H-10Z');
  for(let k=0;k<165;k++)hatch(ctx,k%4?C.jade:C.paper,r()*560,25+r()*77,4+r()*19,-.2,1.2);
  fill(ctx,C.grey,'M-10,133 L32,118 71,119 124,102 153,103 207,85 254,81 292,70 330,73 360,68 416,71 452,60 501,68 553,60 582,64 V270 H-10Z');
  mineral(ctx,r,260,[C.shade,C.jade,C.sand]);
  // Each sleeper is partly buried in wet shingle. Polished rail crowns catch
  // the light all the way down their length to the deep-green water.
  for(let i=0;i<9;i++){
    const f=(i/8)**1.5,xl=300-309*f,xr=347+102*f,y=70+188*f,h=1.5+11*f;
    fill(ctx,C.shade,`M${xl-5},${y} L${xr+7},${y-5-10*f} ${xr+10},${y+h-4-10*f} ${xl-4},${y+h+2}Z`);
    pen(ctx,C.ochre,.8+f*1.5,`M${xl+7},${y+2} L${xr-3},${y-4-8*f}`);
  }
  for(const a of [
    {bed:'M-50,270 L301,65 306,67 7,270Z',top:'M-49,265 L301,62 305,63 -12,268Z',shine:'M-20,248 L303,64'},
    {bed:'M423,270 L341,63 345,62 461,270Z',top:'M419,270 L340,61 344,60 446,267Z',shine:'M432,255 L342,63'},
  ]){
    fill(ctx,C.ink,a.bed);fill(ctx,C.limestone,a.top);pen(ctx,C.chalk,1.5,a.shine);
  }
  for(let k=0;k<7;k++){
    const f=k/6,x=299-229*f,y=67+146*f;
    hatch(ctx,C.grey,x-3,y+3,3+2.8*f,-2,1.2);
  }
  for(let i=0;i<5;i++) {
    const x=285+r()*69,y=63+r()*8;
    hatch(ctx,C.paper,x,y,5+r()*11,-.3,1.1);
  }
  chips(ctx,r,94,184,22);chips(ctx,r,495,143,21);
}

function hullRib(ctx,r) {
  fill(ctx,C.jade,'M-20,-20 H580 V270 H-20Z');
  fill(ctx,C.water,'M-10,78 Q80,74 162,83 T313,80 Q452,93 578,69 V270 H-10Z');
  for(let i=0;i<230;i++)hatch(ctx,i%3?C.jade:C.paper,r()*570,89+r()*166,3+r()*23,-.3,1.2);
  // Two older frames give perspective behind the timber the visitor inspects.
  for(const [x,y] of [[49,-13],[25,-6]]) {
    ctx.save();ctx.translate(x,y);
    pen(ctx,C.moss,12,'M89,43 Q141,165 256,165 Q357,163 421,30');
    pen(ctx,C.sand,2,'M89,43 Q141,162 256,162 Q357,160 420,30');
    ctx.restore();
  }
  const rib='M42,-10 Q66,75 128,122 Q198,179 276,166 Q364,151 401,69 Q421,27 426,-10 L450,-10 Q451,67 416,122 Q377,197 286,217 Q194,240 112,184 Q27,122 8,-10Z';
  fill(ctx,C.shade,rib);
  fill(ctx,C.ochre,'M42,-10 Q68,75 127,119 Q195,173 274,162 Q357,148 397,68 Q417,25 423,-10 L434,-10 Q428,59 403,108 Q361,183 278,199 Q199,216 126,166 Q52,118 19,-10Z');
  pen(ctx,C.sand,4,'M40,11 Q73,97 151,143 Q217,180 280,165 Q374,146 413,49');
  // The measured face: three surviving graphite strokes, two lost to weather.
  for(const [i,x,y] of [[0,233,176],[1,245,176],[2,258,175],[3,272,173],[4,285,170]]) {
    pen(ctx,i<3?C.ink:C.grey,i<3?2:1,`M${x},${y} q3,6 4,${11-i*.72}`);
  }
  for(const [dy,end] of [[9,384],[16,366],[22,353]]) {
    pen(ctx,C.grey,1,`M68,${94+dy} Q177,${225+dy} 284,${185+dy} Q343,${174+dy} ${end},${133+dy}`);
  }
  clipped(ctx,rib,()=>{
    for(let i=0;i<210;i++)hatch(ctx,i%3?C.sand:C.ink,r()*560,r()*250,2+r()*8,-1+r()*6,.85);
  });
  oval(ctx,C.ink,126,149,4.2,5.4,-.6);
  oval(ctx,C.copper,125,148,2.5,3.3,-.6);
}

function heightMarks(ctx,r) {
  fill(ctx,C.limestone,'M-10,-10 H580 V270 H-10Z');
  mineral(ctx,r,320);
  fill(ctx,C.moss,'M342,-10 H590 V270 H345Z');
  fill(ctx,C.jade,'M340,15 Q392,19 429,27 T583,31 V150 H338Z');
  fill(ctx,C.water,'M339,82 Q392,75 462,84 T581,78 V220 H337Z');
  for(let i=0;i<95;i++)hatch(ctx,i%3?C.jade:C.paper,340+r()*230,91+r()*95,3+r()*17,-1,.9);
  fill(ctx,C.shade,'M351,192 L381,176 415,185 453,160 491,169 531,152 582,167 V270 H346Z');
  fill(ctx,C.grey,'M140,-9 L322,-10 349,4 343,72 350,113 342,174 348,209 338,270 116,270Z');
  const face='M141,-10 L312,-10 314,57 310,98 317,119 310,168 316,209 308,270 118,270Z';
  fill(ctx,C.sand,face);
  clipped(ctx,face,()=>{
    mineral(ctx,r,1250,[C.ochre,C.paper,C.grey]);
    for(let i=0;i<12;i++) {
      const x=135+r()*165,y=r()*250;
      pen(ctx,C.ochre,.7,`M${x},${y} l-4,9 2,8 -5,5`);
    }
  });
  ovalLine(ctx,C.chalk,3,237,41,19,15,-.2);
  ovalLine(ctx,C.shade,2.4,237,39,19,15,-.2);
  pen(ctx,C.ochre,1.6,'M236,8 L237,22 235,36 239,48 237,61');
  // Their low-to-high irregular spacing and differing slopes are the subject.
  for(const [x,y,length,rise] of [[225,217,38,1],[224,197,49,-2],[222,181,41,0],
    [221,158,63,-3],[221,150,35,-5],[220,125,57,0],[223,107,52,-4],[219,80,62,-2]]) {
    hatch(ctx,C.chalk,x,y+1.6,length,rise,2.2);
    hatch(ctx,C.shade,x,y,length,rise,2.5);
    hatch(ctx,C.ochre,x+4,y-.65,length*.7,rise*.72,.7);
  }
  for(const y of [29,75,119,164,212])pen(ctx,C.ochre,2.5,`M-10,${y} l52,3 29,-6 20,2 38,-4`);
  fill(ctx,C.grey,'M-10,234 L24,221 52,226 71,221 109,227 145,220 163,230 201,232 222,251 257,255 296,247 322,255 340,250 V270 H-10Z');
}

function sill(ctx,r) {
  fill(ctx,C.moss,'M-10,-10 H580 V270 H-10Z');
  for(let i=0;i<260;i++) {
    const x=r()*570,y=r()*260;
    hatch(ctx,i%2?C.jade:C.shade,x,y,3+r()*14,-3-r()*8,1.6);
  }
  // A single intact sill, with both mortises cut on the same axis.
  const slab='M42,119 L105,75 427,48 512,80 524,139 469,178 97,215 32,175Z';
  fill(ctx,C.shade,slab);
  const top='M42,115 L105,72 424,44 512,76 468,137 96,176 32,149Z';
  fill(ctx,C.limestone,top);
  clipped(ctx,top,()=>mineral(ctx,r,760,[C.ochre,C.chalk,C.grey]));
  fill(ctx,C.ochre,'M33,149 L96,177 468,138 512,77 521,132 466,174 98,211 33,175Z');
  for(let i=0;i<40;i++) {
    const x=102+i*9,y=197-i*.93;
    hatch(ctx,i%3===0?C.paper:C.grey,x,y,3+r()*8,-3-r()*8,.8+r());
  }
  for(const [x,y] of [[167,123],[334,105]]) {
    const lip=`M${x-32},${y-5} l41,-17 22,14 -41,18Z`;
    fill(ctx,C.ink,lip);
    fill(ctx,C.darkBlue,`M${x-26},${y-3} l34,-14 16,10 -35,15Z`);
    fill(ctx,C.water,`M${x-21},${y-1} l35,-14 10,8 -35,15Z`);
    fill(ctx,C.jade,`M${x-18},${y} l21,-9 16,-3 -12,7 -21,6Z`);
    pen(ctx,C.chalk,1.8,`M${x-31},${y-2} l20,14 38,-16`);
    hatch(ctx,C.paper,x-8,y+2,20,-6,.85);
  }
  chips(ctx,r,55,188,19);shell(ctx,444,189,.48,-.3);
}

const sketches = {
  quay:[mooringRing,stoneJoint],
  orchard:[gardenWall,lastStep],
  slipway:[launchRails,hullRib],
  school:[heightMarks,sill],
};

/** Draw a still close-up into an existing CSS-pixel canvas transform. */
export function paintDetail(ctx,width,height,stop,index) {
  const draw=Object.hasOwn(sketches,stop)?sketches[stop][index]:null;
  if(!draw || !(width>0 && height>0)) return;
  ctx.save();
  try {
    const scale=Math.max(width/560,height/250);
    ctx.translate((width-560*scale)/2,(height-250*scale)/2);
    ctx.scale(scale,scale);
    const r=rand(239+stop.charCodeAt(0)*11+index*37);
    draw(ctx,r);
    ctx.globalAlpha=.16;
    for(let k=0;k<600;k++) {
      const x=r()*570-5,y=r()*260-5;
      hatch(ctx,k%3===0?C.ink:C.chalk,x,y,.5+r()*2,-.2,.5+r()*.5);
    }
  } finally {ctx.restore();}
}
