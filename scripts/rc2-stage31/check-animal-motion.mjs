// Render the production actor against decoded package textures and measure painted pixels.
import {readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {chromium} from 'playwright-core';
const [out]=process.argv.slice(2);
const read=async path=>JSON.parse(await readFile(path,'utf8'));
const root='wechat-minigame/',r=await read(root+'art/rc2/visuals.json'),aliases=await read(root+'art/rc2/gallery-paths.json');
const entries=await read(root+'generated/runtime-campaign.json');
const code=await build({stdin:{contents:"export {NativeActor} from './wechat-minigame/src/rc2-actor.mjs';export {homeLayout} from './wechat-minigame/src/home-scene';export {fitPage} from './wechat-minigame/src/layout';",resolveDir:process.cwd()},bundle:true,globalName:'native',write:false,format:'iife'});
const browser=await chromium.launch({channel:'chrome'});
const page=await browser.newPage(),samples=[];
try{
 await page.addScriptTag({content:code.outputFiles[0].text});
 for(const entry of entries){
  const id=entry.animalId,brand=r.brands[id],paths=brand?[brand.image,brand.atlas]:[entry.collection];
  const sources=await Promise.all(paths.map(async k=>{
    const name=aliases[k]??k,webp=name.endsWith('.webp');
    const b=await readFile(join(root,'dist',name+(webp?'.bin':'')));
    return [k,'data:image/'+(webp?'webp':'png')+';base64,'+b.toString('base64')];
  }));
  const result=await page.evaluate(async ({id,categoryId,portrait,sources})=>{
    const images=new Map();
    for(const [key,data] of sources){const im=new Image();im.src=data;await im.decode();images.set(key,im);}
    const card={animalId:id,categoryId,portrait},other={...card,animalId:id+'-next'};
    const c=document.createElement('canvas');c.width=300;c.height=300;
    const ctx=c.getContext('2d',{willReadFrequently:true}),side=180,box={x:60,y:68,w:side,h:side};
    const actor=new native.NativeActor((w,h)=>new OffscreenCanvas(w,h));
    let at=0;const result={};
    function draw(name,subject=card){
      ctx.clearRect(0,0,300,300);
      actor.render(ctx,subject,box,at,k=>images.get(k));at+=65;
      const d=ctx.getImageData(0,0,300,300).data;
      let top=300,bottom=-1;
      for(let y=0;y<300;y++){
        for(let i=4*300*y+3;i<4*300*(y+1);i+=4)if(d[i]>1){top=Math.min(top,y);bottom=y;break;}
      }
      if(bottom<0||bottom===299||top===0)throw Error(id+' cropped or absent '+name);
      const limits=result[name]??[Infinity,-Infinity];
      limits[0]=Math.min(limits[0],(top-box.y)/side);limits[1]=Math.max(limits[1],(bottom+1-box.y)/side);result[name]=limits;
    }
    for(let i=0;i<15;i++)draw('arrival');
    draw('idle');actor.action('JUMP');for(let i=0;i<13;i++)draw('jump');
    if(sources.length===2){actor.action('PIXEL_STEAL');for(let i=0;i<47;i++)draw('special');}
    for(let i=0;i<5;i++)draw('switch',other);
    actor.release();
    const sizes=[[360,640,68,16],[375,667,72,20],[390,844,92,34],[393,852,99,34],[430,932,104,34]];
    const layout=sizes.map(([width,height,top,bottom])=>{
      const f=native.fitPage({width,height,top,bottom,left:0,right:0});
      const g=native.homeLayout(f.scale*360,f.h*f.scale,id,categoryId);
      return {y:g.animal.y,side:g.animal.h,textTop:g.caption-g.nameSize*.65,islandBottom:g.islandInk.y+g.islandInk.h};
    });
    return {id,result,layout};
  },{id,categoryId:entry.categoryId,portrait:entry.collection,sources});
  samples.push(result);
 }
 const gaps={island:Infinity,animal:Infinity,switch:Infinity};
 for(const sample of samples)for(const g of sample.layout){
  gaps.island=Math.min(gaps.island,g.textTop-g.islandBottom);
  for(const bounds of Object.values(sample.result))gaps.animal=Math.min(gaps.animal,g.textTop-g.y-g.side*bounds[1]);
  // MORPH draws the departing animal in the newly selected animal's layout box.
  for(const other of samples)gaps.switch=Math.min(gaps.switch,g.textTop-g.y-g.side*other.result.switch[1]);
 }
 assert.ok(gaps.island>=11.999);assert.ok(gaps.animal>=12&&gaps.switch>=12);
 await writeFile(out,JSON.stringify({method:'Chrome offscreen native actor renders, alpha > 1. Arrival, idle, jump, switch and five distinctive actions. Switch envelope projected across every species pair.',animals:samples.length,gaps,samples},null,2));
 console.log(samples.length,gaps);
}finally{await browser.close();}
