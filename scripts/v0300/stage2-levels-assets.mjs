import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {chromium} from 'playwright-core';
import {boardFor} from './stage2-levels-common.mjs';

// Load the actual files in Chromium's image decoder and sample the resulting Canvas.
export async function loadBatchResources(animals){
  const browser=await chromium.launch({channel:'chrome'}),results=[];
  try{
    const page=await browser.newPage();
    for(const a of animals){
      const board=boardFor(a),directory=join('assets/zoo-stage2',a.animalId);
      const meta=JSON.parse(readFileSync(join(directory,'metadata.json'),'utf8'));
      assert.equal(meta.animalId,a.animalId);assert.equal(meta.categoryId,'zoo');
      assert.deepEqual(meta.palette,board.palette);assert(meta.minimumDeltaE00>=20);
      const png=name=>'data:image/png;base64,'+readFileSync(join(directory,name+'.png')).toString('base64');
      const comparison=await page.evaluate(async ({images,layout,palette,cells})=>{
        async function decode(src){
          const image=new Image();image.src=src;await image.decode();
          const canvas=document.createElement('canvas');canvas.width=image.naturalWidth;canvas.height=image.naturalHeight;
          const ctx=canvas.getContext('2d',{willReadFrequently:true});ctx.drawImage(image,0,0);
          return {width:canvas.width,height:canvas.height,rgba:ctx.getImageData(0,0,canvas.width,canvas.height).data};
        }
        const [pixel,standing,shadow]=await Promise.all(images.map(decode));
        if(pixel.width!==layout[0]||pixel.height!==layout[1]||standing.width!==512||standing.height!==512||
             shadow.width!==standing.width||shadow.height!==standing.height)throw Error('Decoded asset size mismatch');
        let alphaDifferences=0,pixelDifferences=0;
        const colors=palette.map(p=>Number.parseInt(p.slice(1),16));
        for(let i=0;i<cells.length;i++){
          const byte=4*i,index=cells[i],alpha=pixel.rgba[byte+3];
          if(index<0){if(alpha!==0)pixelDifferences++;continue;}
          const rgb=(pixel.rgba[byte]<<16)+(pixel.rgba[byte+1]<<8)+pixel.rgba[byte+2];
          if(alpha!==255||rgb!==colors[index])pixelDifferences++;
        }
        for(let i=3;i<standing.rgba.length;i+=4)if(standing.rgba[i]!==shadow.rgba[i])alphaDifferences++;
        return {decoded:3,layout,pixelDifferences,alphaDifferences};
      },{images:['level','collection','silhouette'].map(png),layout:[board.width,board.height],palette:board.palette,cells:board.cells});
      assert.equal(comparison.pixelDifferences,0,a.animalId+' rendered board mismatch');
      assert.equal(comparison.alphaDifferences,0,a.animalId+' silhouette mismatch');
      results.push({animalId:a.animalId,minimumDeltaE00:meta.minimumDeltaE00,...comparison});
    }
    return {runtime:'Chromium '+browser.version(),results};
  }finally{await browser.close();}
}
