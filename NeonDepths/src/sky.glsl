// A band of dust, with pinpoint stars at several apparent magnitudes.
float hash21(vec2 p) {
  vec3 q=fract(p.xyx*vec3(.1031,.1030,.0973));
  q+=dot(q,q.yzx+33.33);
  return fract((q.x+q.y)*q.z);
}
float grain(vec2 p) {
  vec2 i=floor(p), f=fract(p);
  f=f*f*(3.-2.*f);
  return mix(mix(hash21(i),hash21(i+vec2(1,0)),f.x),
             mix(hash21(i+vec2(0,1)),hash21(i+1.),f.x),f.y);
}
float cloud(vec2 p){
  float sum=0.,w=.52;
  for(int i=0;i<6;i++){
    sum+=w*grain(p);
    p=mat2(1.67,1.28,-1.28,1.67)*p+2.8;
    w*=.5;
  }
  return sum;
}
vec3 stars(vec2 p,float scale,float density,float radius){
  vec2 grid=p*scale;
  vec2 cell=floor(grid);
  float h=hash21(cell+67.);
  if(h>density) return vec3(0.);
  vec2 offset=(vec2(hash21(cell+152.43),hash21(cell-48.17))-.5)*.82;
  vec2 delta=(fract(grid)-.5-offset)/(scale*radius);
  float d=length(delta);
  float strength=hash21(cell+11.8);
  vec3 hue=mix(vec3(.46,.64,1.),vec3(1.,.67,.86),hash21(cell-1.7));
  float flare=0.;
  if(strength>.935 && scale<55.){
    vec2 a=abs(delta);
    flare=.55*exp(-min(a.x,a.y)*6.-d*.78);
  }
  // Convolve very small star cores with an approximate pixel footprint.
  float pixel=.5/(uHalf*radius);
  float widen=1.+.4*pixel*pixel;
  float lum=exp(-d*d*2.4/widen)/widen+.08*exp(-d*.54)+flare;
  return mix(hue,vec3(1.),.36)*lum*(.28+1.4*strength*strength);
}
vec3 sky(vec2 xy) {
  vec2 p=xy*.5;
  vec2 s=p+vec2(uSky.x,uSky.y)*.019;
  float n=cloud(2.8*s+vec2(6.3,11.9));
  float m=cloud(s*5.+2.3*n+39.);
  float band=abs(s.y-.27*s.x+.15*sin(3.*s.x)+.27*(n-.5));
  float dust=exp(-band*band*13.)*pow(m*1.46,3.);
  float r=length(p*vec2(.88,1.0));
  vec3 col=vec3(.018,.012,.053);
  col+=mix(vec3(.145,.014,.19),vec3(.025,.055,.20),smoothstep(-.52,.55,s.x))
       *(.16+.84*exp(-3.6*r*r))*(.45+1.1*n);
  col+=mix(vec3(.135,.012,.174),vec3(.042,.028,.21),smoothstep(-.48,.4,s.x)) * dust*.66;
  col+=vec3(.098,.03,.16)*exp(-abs(r-.32)*6.)*(.3+m);
  col+=stars(s,94.,.117,.00094)+stars(s+.42,51.,.13,.00128)+stars(s+5.,21.,.15,.0023);
  return col;
}
