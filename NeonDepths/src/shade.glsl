#version 300 es
precision highp float;
precision highp int;
uniform int uKind;
uniform vec3 uParams;
uniform vec3 uEye, uRight, uUp, uBack;
uniform vec3 uIce, uMid, uFire;
uniform vec2 uCentre, uSky, uPickXY;
uniform float uHalf, uFocal;
uniform int uMode;
out vec4 outColor;
/*FIELDS*/
/*SKY*/
float mapDE(vec3 p){return field(p).x;}
vec3 normalAt(vec3 point,float h) {
  vec2 e=vec2(h,-h);
  vec3 n=e.xyy*mapDE(point+e.xyy)+e.yyx*mapDE(point+e.yyx)
        +e.yxy*mapDE(point+e.yxy)+e.xxx*mapDE(point+e.xxx);
  return n*inversesqrt(max(1.e-30,dot(n,n)));
}
float shadow(vec3 p,vec3 light,float eps){
  float d=eps*4.,k=1.;
  for(int i=0;i<24;i++){
    if(uMode==1 && i>=9)break;
    float h=mapDE(p+light*d);
    k=min(k,10.*h/d);
    if(k<.015 || d>.85)break;
    d+=clamp(h,eps*1.6,.14);
  }
  return clamp(k,0.,1.);
}
float occlusion(vec3 p,vec3 n,float eps){
  float d=max(eps*3.,.00015), sum=0., w=.34;
  for(int i=0;i<6;i++){
    float h=mapDE(p+n*d);
    sum+=w*clamp(1.-h/d,0.,1.);
    w*=.86;
    d*=2.75;
  }
  return exp(-2.05*sum);
}
float saturate(float x){return clamp(x,0.,1.);}
float spec(vec3 n,vec3 l,vec3 v,float power){
  return pow(saturate(dot(n,normalize(v+l))),power);
}
vec3 surface(vec3 p,vec3 v,float eps, vec3 trap,float steps){
  vec3 n=normalAt(p,eps*.9);
  if(dot(n,v)<0.) n=-n;
  vec3 key=normalize(-.9*uRight+.85*uUp+.36*uBack);
  vec3 fill=normalize(1.2*uRight+.14*uUp+.07*uBack);
  vec3 rim=normalize(.32*uRight-.95*uUp-.62*uBack);
  float nv=saturate(dot(n,v)), fres=pow(1.-nv,2.6);
  float a=occlusion(p,n,eps);
  float amb=a*exp(-.009*max(0.,steps-17.));
  float ld=saturate(dot(n,key)),rd=saturate(dot(n,fill)),bd=saturate(dot(n,rim));
  float sk=1.,sf=1.;
  if(ld>.0) sk=shadow(p+n*eps*2.,key,eps);
  if(rd>.0) sf=shadow(p+n*eps*2.,fill,eps);
  float pattern=saturate(.22+.55*trap.x+.22*trap.z);
  float x=dot(normalize(p+vec3(.0001)),uRight);
  float y=dot(normalize(p+vec3(.0001)),uUp);
  // Bring the two coloured lights closer together for a macro composition.
  // Blend world and view coordinates smoothly as the surface fills the frame.
  float nearWeight=1.-smoothstep(.45,2.65,length(p-uEye));
  x=mix(x,-2.9*dot(v,uRight),nearWeight*.9);
  y=mix(y,-2.9*dot(v,uUp),nearWeight*.9);
  float side=smoothstep(-.5,.65,x-.38*y+.28*(trap.y-.5));
  vec3 pigment=mix(uFire,uIce,side);
  vec3 mid=mix(uMid,pigment,.22+.42*pattern);
  vec3 col=mid*(.11+.22*pattern)*amb+vec3(.016,.009,.036);
  col+=uFire*(1.11*ld*mix(.14,1.,sk)*(.38+.62*(1.-side)))*(a*.89+.11);
  col+=uIce*(1.15*rd*mix(.14,1.,sf)*(.27+.73*side))*(a*.9+.1);
  col+=mix(uMid,uIce,side)*bd*(.42+.7*fres)*amb;
  col+=uMid*(.21+.27*pattern)*saturate(dot(n,normalize(uBack-.45*uUp)))*amb;
  col+=mix(uFire,vec3(1.,.83,.96),.62)*sk*a*(.29*spec(n,key,v,12.)+.75*spec(n,key,v,48.));
  col+=mix(uIce,vec3(.9,1.,1.),.53)*sf*a*(.29*spec(n,fill,v,15.)+.89*spec(n,fill,v,64.));
  col+=pigment*fres*(.38+1.25*a)+vec3(.26,.21,.34)*fres*fres*a;
  if(uKind!=3){
    vec3 sheen=mix(uFire,uIce,smoothstep(-.16,.25,x-.34*y+.25*(trap.y-.5)));
    float planes=.5+.5*cos(16.*trap.x+7.*trap.y+9.*trap.z);
    col+=sheen*(.10+.21*planes)*a*(.42+.58*abs(dot(n,uUp)));
    col+=mix(uMid,vec3(.97,.64,1.),.38)*pow(saturate(dot(n,normalize(uBack+.45*uUp-.28*uRight))),10.)*.38*a;
    col*=vec3(1.25,1.21,1.31);
    col+=nearWeight*(pigment*.22+uMid*.12)*(.2+.8*nv)*sqrt(a);
    if(uKind==1)col+=.27*mid*nv*nv*(.35+.65*a);
    col+=.25*col*col;
  } else col*=.80;
  return col;
}
void main(){
  vec2 xy=uMode==2?uPickXY:(gl_FragCoord.xy-uCentre)/uHalf;
  if(uMode==4){
    // Offscreen diagram rows are read directly into a top-down ImageData.
    vec2 plane=vec2(xy.x,-xy.y)*uPickXY.y;
    vec4 sampleInfo=field(vec3(plane,uPickXY.x));
    float pixel=uPickXY.y/uHalf;
    float exterior=max(sampleInfo.x,0.);
    float inside=1.-smoothstep(.45*pixel,.55*pixel,exterior);
    float rings=pow(.5+.5*cos(6.2831853*log2(1.+exterior/pixel)),8.);
    vec2 grid=abs(fract(plane*4.+.5)-.5);
    vec3 dark=vec3(.036,.024,.087)+.035*(1.-smoothstep(.0,.014,min(grid.x,grid.y)));
    vec3 cue=mix(uMid,uIce,.45+.45*sampleInfo.z);
    vec3 body=mix(vec3(.78,.24,.66),vec3(.45,.26,.96),sampleInfo.y);
    vec3 outside=dark+cue*(.15+.56*rings)*exp(-9.*exterior);
    outColor=vec4(mix(outside,body,inside),inside);
    return;
  }
  vec3 ray=normalize(-uBack*uFocal+xy.x*uRight+xy.y*uUp);
  float proj=dot(ray,uEye);
  float disc=proj*proj-dot(uEye,uEye)+6.25;
  float extent=sqrt(max(0.,disc));
  float t=max(.000005,-proj-extent),farT=-proj+extent;
  bool hit=false;
  float steps=0.,eps=.00001, nearest=10000.;
  vec4 info=vec4(0.);
  int budget=uMode==1?(uKind==2?208:144):320;
  float pixelScale=(uMode==1?.43:.36)/(uHalf*uFocal);
  if(disc>0.){
    for(int i=0;i<320;i++){
      if(i>=budget || t>farT) break;
      vec3 pos=uEye+ray*t;
      eps=max(0.00000065,t*pixelScale);
      info=field(pos);
      if(info.x<eps){hit=true;break;}
      nearest=min(nearest,info.x/max(.001,t));
      t+=max(eps*.5,info.x*(uKind==0?.74:uKind==2?.72:.88));
      steps+=1.;
    }
  }
  if(uMode==2){
    uint d=hit?uint(round(t*1000000.)):0u;
    outColor=vec4(uvec4(d&255u,(d>>8u)&255u,(d>>16u)&255u,255u))/255.;
    return;
  }
  vec3 color;
  if(hit) color=surface(uEye+ray*t,-ray,eps,info.yzw,steps);
  else {
    color=sky(xy);
    color+=mix(uFire,uIce,smoothstep(-.75,.75,xy.x-.52*xy.y))*.23*exp(-nearest*155.);
  }
  outColor=vec4(color,1.);
}
