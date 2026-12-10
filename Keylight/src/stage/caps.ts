import * as T from 'three'
import type {Board} from './field.ts'

/** Stacked rounded contours, including a shoulder bevel and a shallow dish. */
export function keyGeometry(){
  const vertices:number[]=[],indices:number[]=[], coords:number[]=[]
  const steps=5, count=4*(steps+1)
  const rings=[
    [.425,.0,.065],[.466,.032,.08],[.462,.089,.076],[.404,.345,.075],
    [.391,.383,.073],[.357,.406,.067],[.335,.41,.062],[.27,.397,.051],
    [.17,.387,.035],[.055,.382,.015],[0,.382,0]
  ]
  rings.forEach(([d,y,r],level)=>{
    for(let corner=0;corner<4;corner++){
      const dx=(corner===0||corner===3?1:-1)*(d-r),dz=(corner<2?1:-1)*(d-r)
      for(let j=0;j<=steps;j++){
        const angle=(corner+j/steps)*Math.PI/2
        const x=dx+Math.cos(angle)*r,z=dz+Math.sin(angle)*r
        vertices.push(x,y,z);coords.push(x,z)
        if(level){
          const a=vertices.length/3-1,b=a+1-(corner===3&&j===steps?count:0)
          indices.push(a-count,a,b,b,b-count,a-count)
        }
      }
    }
  })
  const geo=new T.InstancedBufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute(vertices,3))
  geo.setAttribute('uv',new T.Float32BufferAttribute(coords,2))
  geo.setIndex(indices);geo.computeVertexNormals()
  return geo
}
export function legends(board:Board){
  const image=document.createElement('canvas')
  image.width=2048;image.height=1024
  const ctx=image.getContext('2d')!
  ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillStyle='#fff'
  board.keys.forEach(({label,w,h},i)=>{
    ctx.save();ctx.translate((i%16+.5)*128,(Math.floor(i/16)+.5)*128)
    ctx.scale(1/w,1/h)
    if(label===' '){
      for(let n=0;n<3;n++){
        ctx.beginPath();ctx.moveTo(n*17-26,13);ctx.lineTo(n*17-13,-13)
        ctx.lineWidth=8;ctx.strokeStyle='#fff';ctx.stroke()
      }
      ctx.fillRect(-223,-2,155,4);ctx.fillRect(68,-2,155,4)
    }else{
      const size=label.length===1?49:label.length===2?39:label.length===3?32:28
      ctx.font='bold '+size+'px Arial, sans-serif'
      ctx.fillText(label,0,4,w*90)
      if(['F','J'].includes(label))ctx.fillRect(-12,36,24,3)
    }
    ctx.restore()
  })
  const texture=new T.CanvasTexture(image)
  texture.anisotropy=4
  return texture
}
export function keyMaterial(letters:T.Texture){
  return new T.ShaderMaterial({
    uniforms:{atlas:{value:letters},capType:{value:0},glow:{value:1}},
    vertexShader:`
      varying vec3 normalV;
      varying vec3 lightRgb;
      varying vec2 uvK;
      varying vec2 origin;
      varying float heightK;
      varying vec3 eye;
      varying float keyId;
      void main(){
        float i=float(gl_InstanceID);
        origin=vec2(mod(i,16.),floor(i/16.));
        // Preserve the shoulder radius and bevel width on Shift, Enter and Space.
        vec2 extent=vec2(instanceMatrix[0].x,instanceMatrix[2].z);
        vec3 local=position;
        vec2 excess=max(vec2(0.),extent-vec2(1.));
        local.xz=(position.xz+clamp(position.xz*5.,-1.,1.)*.5*excess)/max(extent,vec2(1.));
        vec4 world=modelMatrix*instanceMatrix*vec4(local,1.);
        eye=cameraPosition-world.xyz;
        normalV=mat3(modelMatrix)*normal;
        lightRgb=instanceColor;
        heightK=position.y;
        keyId=i;
        uvK=local.xz;
        gl_Position=projectionMatrix*viewMatrix*world;
      }`,
    fragmentShader:`
      uniform sampler2D atlas;
      uniform float capType;
      uniform float glow;
      varying vec3 normalV;
      varying vec3 lightRgb;
      varying vec2 uvK;
      varying vec2 origin;
      varying float heightK;
      varying vec3 eye;
      varying float keyId;
      void main(){
        vec3 N=normalize(normalV), V=normalize(eye);
        vec3 rgb=lightRgb;
        float phase=clamp(dot(N,normalize(vec3(-.32,.7,.4))),0.,1.);
        float sky=clamp(N.y,0.,1.);
        float spec=pow(max(0.,dot(reflect(-V,N),normalize(vec3(-.22,.78,-.54)))),12.);
        float edge=pow(1.-max(dot(N,V),0.),2.);
        float contour=smoothstep(.348,.371,heightK)*(1.-smoothstep(.38,.412,heightK));
        float side=1.-smoothstep(.24,.392,heightK);
        float floorLight=1.-smoothstep(.0,.12,heightK);
        vec3 base=vec3(.049,.043,.105);
        float pigment=.29;
        if(capType>.5 && capType<1.5){base=vec3(.78,.75,.73);pigment=.065;}
        if(capType>1.5 && capType<2.5){
          base=mix(vec3(.56,.14,.44),vec3(.16,.28,.6),step(.5,fract(keyId*.3101)));
          pigment=.23;
        }
        if(capType>2.5){base=vec3(.08,.065,.19);pigment=.57;}
        vec3 shell=base*(.34+.53*sky+.17*phase)+vec3(.035,.017,.063)*phase;
        shell+=mix(vec3(.034,.004,.04),vec3(.012,.029,.054),.5+N.x*.5)*(1.-sky);
        shell+=spec*.076+edge*.079;
        float bleach=capType>.5&&capType<1.5?.45:1.;
        shell*=1.-.27*side;
        shell+=.013*fract(sin(dot(floor(gl_FragCoord.xy),vec2(.341,13.2)))*45555.);
        float recess=.5+.5*sin(uvK.y*5.);
        shell-=recess*(.025+base*.08);
        shell=clamp(shell,0.,1.);
        float halo=pow(min(1.,length(uvK)*1.74),4.);
        shell+=rgb*(pigment*(.32+.55*sky)+bleach*(.24*halo+.165*side+.30*contour+.48*floorLight))*(.42+.58*glow);
        shell+=contour*(.08+spec*.12)+rgb*edge*.22;
        if(capType>2.5) shell+=vec3(.19,.21,.30)*(spec+.17*edge+contour*.63);
        vec2 st=clamp(uvK+.5,.01,.99);
        vec2 lookup=(origin+st)/vec2(16.,8.);
        float ink=texture2D(atlas,vec2(lookup.x,1.-lookup.y)).a*smoothstep(.349,.37,heightK);
        vec3 lit=vec3(.58,.57,.70)+rgb*.92;
        if(capType>.5&&capType<1.5)lit=vec3(.08,.05,.14)+rgb*.19;
        gl_FragColor=vec4(mix(shell,lit,ink),1.);
      }`
  })
}

/** Soft footprints on the deck, drawn in a single instanced call. */
export function auraMaterial(){
  return new T.ShaderMaterial({
    transparent:true,depthWrite:false,blending:T.AdditiveBlending,
    uniforms:{glow:{value:1}},
    vertexShader:`
      varying vec3 rgb;
      varying vec2 p;
      void main(){
        rgb=instanceColor;
        p=2.*uv-1.;
        gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      varying vec3 rgb;
      varying vec2 p;
      uniform float glow;
      void main(){
        float d=length(p);
        float fog=pow(max(0.,1.-d),2.);
        gl_FragColor=vec4(rgb,fog*glow*.56);
      }`
  })
}
