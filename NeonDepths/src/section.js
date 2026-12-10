// The diagram uses the current field, independently of orbit and camera pose.
function formula({kind,params:[a,b,c]}){
  if(kind===0)return 'r → r<sup>'+a+'</sup> &nbsp; θ → '+a+'θ &nbsp; φ → '+a+'φ'+(c?' '+(c<0?'−':'+')+' '+Math.abs(c):'')+'<br>'+b+' iterations'
  if(kind===1)return 'v′ = '+a+' · ballFold(boxFold(v)) + p<br>Minimum radius '+c+' · '+b+' iterations'
  if(kind===2)return 'q′ = q² + c<br>c = ('+[a,c,0.18,0.14].join(', ')+') · '+b+' iterations'
  if(b||c)return 'Level '+a+' · twist '+b+' · bevel '+c+'<br>Modified sponge'
  return '20<sup>'+a+'</sup> = '+(20**a).toLocaleString('en-US')+' cubes<br>'+((20/27)**a*100).toFixed(2)+'% of the starting volume'
}
export function installSection(root,scene,renderer){
  const text=document.createElement('div')
  while(root.firstChild)text.append(root.firstChild)
  const diagram=document.createElement('div')
  diagram.className='slice'
  diagram.innerHTML=`<div class="line"><h3>XY section</h3><span id="depth"></span></div>
    <canvas width="480" height="480" id="cut" role="img" aria-label="A cross-section through the current distance field"></canvas>
    <input type="range" aria-label="Section depth" id="depthRange" min="-120" max="120" step="1" value="0">
    <p id="sliceKey">Purple marks samples at or below the half-pixel threshold. The gap between contour levels doubles in estimated distance.</p>`
  const math=document.createElement('div')
  math.className='formula'
  math.innerHTML=formula(scene)
  text.insertBefore(math,text.children[1])
  root.append(text,diagram)
  const canvas=diagram.querySelector('canvas'),ctx=canvas.getContext('2d')
  const input=diagram.querySelector('input')
  const extent=scene.kind===3?(scene.params[1]?1.22:1):1.32
  let waiting=false
  function draw(){
    waiting=false
    if(!canvas.isConnected)return
    const z=Number(input.value)*.01
    const result=renderer.section(scene,z,canvas.width,extent)
    if(!result)return
    ctx.putImageData(result.image,0,0)
    const percent=(100*result.count/(canvas.width**2)).toFixed(1)
    const caption='z = '+z.toFixed(2)
    diagram.querySelector('#depth').textContent=caption
    input.setAttribute('aria-valuetext',caption)
    input.style.setProperty('--fill',((z+1.2)/2.4)*100+'%')
    canvas.setAttribute('aria-label','XY section at '+caption+'. '+percent+' percent of grid samples at or below the rendering threshold.')
  }
  input.oninput=()=>{if(!waiting){waiting=true;requestAnimationFrame(draw)}}
  draw()
}
