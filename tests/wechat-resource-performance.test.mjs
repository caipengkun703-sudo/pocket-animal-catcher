import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {inflateSync} from 'node:zlib';
import {build} from 'esbuild';
import {openStage,packStage} from '../wechat-minigame/packed-level.mjs';
import {packPng} from '../wechat-minigame/pack-png.mjs';
import {readDiagonalEntries} from '../scripts/diagonal-bonds/release-entries.mjs';

const bundle=await build({entryPoints:['wechat-minigame/src/gallery-images.ts'],bundle:true,format:'esm',write:false});
const {GalleryImages}=await import('data:text/javascript;base64,'+Buffer.from(bundle.outputFiles[0].contents).toString('base64'));

test('100 packed boards materialize on first use and preserve the full verified published data',async()=>{
  const entries=await readDiagonalEntries();
  const packed=entries.map(({level})=>packStage({level}));
  assert(JSON.stringify(packed).length<.6*JSON.stringify(entries.map(({level})=>({level}))).length);
  for(const [i,entry] of entries.entries()){
    const {level}=openStage(packed[i]);
    assert.equal(typeof Object.getOwnPropertyDescriptor(level,'queue').get,'function');
    assert.equal(typeof Object.getOwnPropertyDescriptor(level.board,'cells').get,'function');
    assert.deepEqual(level,entry.level);
    assert.equal(Object.getOwnPropertyDescriptor(level,'queue').value,level.queue);
  }
});

test('lossless PNG repacking preserves all filtered scanline bytes and colour metadata',async()=>{
  function chunks(png){
    let at=8;const ancillary=[],idat=[];
    while(at<png.length){
      const n=png.readUInt32BE(at),type=png.toString('ascii',at+4,at+8);
      if(type==='IDAT')idat.push(png.subarray(at+8,at+8+n));
      else ancillary.push(png.subarray(at,at+12+n));at+=12+n;
    }
    return {filtered:inflateSync(Buffer.concat(idat)),ancillary};
  }
  for(const role of ['collection','silhouette']){
    const source=await readFile(new URL('../assets/cartoon-gallery/animal-domestic-001/'+role+'.png',import.meta.url));
    const packed=packPng(source);
    assert(packed.length<source.length);assert.deepEqual(chunks(packed),chunks(source));
  }
});

function fixture(){
  const loads=[],decoders=[];
  let renders=0;
  const host={createImage(){const image={};decoders.push(image);return image;},
    loadSubpackage({name,success,fail}){const job={name,success,fail};loads.push(job);return {onProgressUpdate(fn){job.progress=fn;}};}};
  const images=new GalleryImages(host,()=>renders++);
  const frame=(...paths)=>{images.beginFrame();const result=paths.map(p=>images.get(p));images.endFrame();return result;};
  return {loads,decoders,frame,images,renders:()=>renders};
}

test('gallery requests only visible assets, shares a package, reports progress, and retries failed downloads',()=>{
  const h=fixture(),p='gallery02/a.png',q='gallery02/b.png';
  h.frame(p,q);assert.equal(h.loads.length,1);assert.equal(h.decoders.length,0);
  h.loads[0].progress({progress:71});assert.equal(h.images.status(p),'70%');
  h.loads[0].fail();h.frame(p);assert.match(h.images.status(p),/重试/);assert.equal(h.loads.length,1);
  h.images.retryVisible();h.frame(p);assert.equal(h.loads.length,2);h.loads[1].success();h.frame(p);
  assert.deepEqual(h.decoders.map(im=>im.src),[p]);h.decoders[0].onload();assert.equal(h.frame(p)[0],h.decoders[0]);
  assert.equal(h.decoders[0].onload,null);h.images.hide();
});

test('gallery limits four live image decoders and evicts old art, including out-of-view or hidden completions',()=>{
  const h=fixture(),paths=Array.from({length:25},(_,i)=>'assets/'+i+'.png');
  for(let i=0;i<paths.length;i+=5){
    const first=h.decoders.length,page=paths.slice(i,i+5);
    h.frame(...page);assert.equal(h.decoders.length-first,4);
    h.decoders.slice(first).forEach(im=>im.onload());h.frame(...page);
    h.decoders.at(-1).onload();h.frame(...page);
  }
  assert.equal(h.decoders.length,25);assert.equal(h.frame(paths[0])[0],null);
  const previous=h.decoders.at(-1);h.images.hide();previous.onload();h.images.resume();
  assert.equal(h.frame(paths[0])[0],null);assert.notEqual(h.decoders.at(-1),previous);
  const stale=h.decoders.at(-1);h.images.trim();stale.onload();assert.equal(h.frame(paths[0])[0],null);
  h.images.hide();
});
