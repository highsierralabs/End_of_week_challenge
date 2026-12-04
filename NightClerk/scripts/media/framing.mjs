import {writeFile} from 'node:fs/promises';

export async function bounds(page,selector) {
  return page.locator(selector).first().evaluate(el=>{
    const rect=el.getBoundingClientRect();
    return {x:rect.left+scrollX,y:rect.top+scrollY,width:rect.width,height:rect.height};
  });
}
export const wide=(x,y,width)=>({x,y,width,height:width*9/16});
export const inset=(rect,pad=12)=>wide(rect.x-pad,rect.y-pad,rect.width+2*pad);

// All frames are crops of actual browser screenshots. A separate blank page
// performs resampling without changing the application or drawing new UI.
export async function framer(browser) {
  const page=await browser.newPage();
  const handle=await page.evaluateHandle(()=>({
    images:new Map(),canvas:document.createElement('canvas')
  }));
  return {
    async read(name,bytes) {
      await page.evaluate(async({state,name,data})=>{
        const blob=await (await fetch('data:image/png;base64,'+data)).blob();
        state.images.set(name,await createImageBitmap(blob));
      },{state:handle,name,data:bytes.toString('base64')});
    },
    async render(path,width,height,layers,format='png') {
      const result=await page.evaluate(({state,width,height,layers,format})=>{
        const canvas=state.canvas;
        canvas.width=width;canvas.height=height;
        const g=canvas.getContext('2d');
        g.fillStyle='#f5f3eb';g.fillRect(0,0,width,height);
        g.imageSmoothingEnabled=true;g.imageSmoothingQuality='high';
        for(const layer of layers) {
          const im=state.images.get(layer.name);
          const src=layer.rect || {x:0,y:0,width:im.width,height:im.height};
          const dst=layer.dest || {x:0,y:0,width,height};
          const x=Math.max(0,Math.min(src.x,im.width-src.width));
          const y=Math.max(0,Math.min(src.y,im.height-src.height));
          g.drawImage(im,x,y,src.width,src.height,dst.x,dst.y,dst.width,dst.height);
        }
        return canvas.toDataURL('image/'+format,.91).split(',')[1];
      },{state:handle,width,height,layers,format});
      await writeFile(path,Buffer.from(result,'base64'));
    },
    async close(){await page.close();}
  };
}
