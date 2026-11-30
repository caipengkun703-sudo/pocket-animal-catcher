// Regenerate delivery derivatives from the eight approved-for-review original PNGs.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile,writeFile} from 'node:fs/promises';
import {spawnSync} from 'node:child_process';
import {chromium} from 'playwright-core';
import {fileURLToPath} from 'node:url';

const root=new URL('../../assets/cartoon-gallery/',import.meta.url);
const json=async url=>JSON.parse(await readFile(url,'utf8'));
const {animals,categories}= (await json(new URL('../../public/expert100-v2/release.json',import.meta.url))).payload;
const production=await json(new URL('production.json',root));
const records=[];
const browser=await chromium.launch({channel:'chrome'});
try {
  const page=await browser.newPage();
  for(const {id,name,caption} of production.animals){
    const animal=animals.find(a=>a.animalId===id);
    assert.equal(animal?.name,name);
    const source=await readFile(new URL(id+'/original.png',root));
    const result=await page.evaluate(async encoded=>{
      const img=new Image();img.src='data:image/png;base64,'+encoded;await img.decode();
      function canvas(w,h){
        const c=document.createElement('canvas');c.width=w;c.height=h;return c.getContext('2d',{willReadFrequently:true});
      }
      const src=canvas(img.width,img.height);src.drawImage(img,0,0);
      const {data}=src.getImageData(0,0,img.width,img.height);
      let left=img.width,right=-1,top=img.height,bottom=-1;
      for(let y=0;y<img.height;y++)for(let x=0;x<img.width;x++){
        if(!data[(y*img.width+x)*4+3])continue;
        left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y);
      }
      const w=right-left+1,h=bottom-top+1;
      if(w<=0||h<=0)throw Error('Empty source');
      const scale=456/Math.max(w,h),dw=Math.round(w*scale),dh=Math.round(h*scale);
      const dst=canvas(512,512);dst.imageSmoothingEnabled=true;dst.imageSmoothingQuality='high';
      dst.drawImage(img,left,top,w,h,Math.round((512-dw)/2),Math.round((512-dh)/2),dw,dh);
      return {collection:dst.canvas.toDataURL().split(',')[1],sourceSize:[img.width,img.height],sourceBounds:[left,top,right,bottom]};
    },source.toString('base64'));
    const record={animalId:id,name,caption,displayNumber:animal.displayNumber,categoryId:animal.categoryId,category:categories.find(c=>c.categoryId===animal.categoryId).name,
      sourceSize:result.sourceSize,sourceBounds:result.sourceBounds,originalSha256:createHash('sha256').update(source).digest('hex'),assets:{}};
    for(const role of ['collection','silhouette']){
      const png=new URL(id+'/'+role+'.png',root),webp=new URL(id+'/'+role+'.webp',root);
      if(role==='collection')await writeFile(png,Buffer.from(result.collection,'base64'));
      else {
        const input=fileURLToPath(new URL(id+'/collection.png',root));
        const mask=spawnSync('ffmpeg',['-loglevel','error','-y','-i',input,'-vf','format=rgba,lutrgb=r=48:g=65:b=66','-frames:v','1',fileURLToPath(png)],{encoding:'utf8'});
        assert.equal(mask.status,0,mask.stderr);
      }
      const encode=spawnSync('ffmpeg',['-loglevel','error','-y','-i',fileURLToPath(png),'-pix_fmt','bgra','-c:v','libwebp','-lossless','1','-compression_level','6',fileURLToPath(webp)],{encoding:'utf8'});
      assert.equal(encode.status,0,encode.stderr);
      const bytes=await readFile(webp);
      record.assets[role]={path:id+'/'+role+'.webp',sha256:createHash('sha256').update(bytes).digest('hex'),bytes:bytes.length,width:512,height:512,mime:'image/webp'};
    }
    records.push(record);
  }
}finally{await browser.close();}
await writeFile(new URL('manifest.json',root),JSON.stringify({version:'cartoon-v1',animals:records},null,2)+'\n');