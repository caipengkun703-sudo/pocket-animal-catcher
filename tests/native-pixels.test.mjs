import test from 'node:test';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import ts from 'typescript';
import {png,excessColors} from './fixtures/native-png.mjs';
async function moduleFrom(name){
 const source=await readFile(new URL('../editor/src/'+name+'.ts',import.meta.url),'utf8');
 const {outputText}=ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ES2022}});
 return import('data:text/javascript;base64,'+Buffer.from(outputText).toString('base64'));
}
const {decodeNativePng}=await moduleFrom('native-png');
const {inspectRaster,nativeBoard,comparePixels,restorePixels}=await moduleFrom('native-pixels');
const {minimumDistance,deltaE00}=await moduleFrom('palette-distance');
const board=(r,n=r.width)=>nativeBoard(r,[],n);
const image=async(params)=>decodeNativePng(png(params));
const root=new URL('../assets/animal-library/',import.meta.url);
const {animals}=JSON.parse(await readFile(new URL('manifest.json',root)));
const reference=JSON.parse(await readFile(new URL('../docs/acceptance-v0237.2/library-rgba-sha256.json',import.meta.url)));
for(const variant of ['small','medium','large']){
 test('native PNG: all 100 library animals '+variant+' match measured art metadata and round trip',async()=>{
  assert.equal(animals.length,100);
  for(const a of animals){
   const meta=JSON.parse(await readFile(new URL(a.files.metadata,root))).variants[variant];
   const r=await decodeNativePng(await readFile(new URL(a.files[variant],root)));
   const b=board(r),s=inspectRaster(r);
   assert.deepEqual([r.width,r.height,b.count,s.transparent,s.semi,s.colors],[meta.width,meta.height,meta.effectivePixels,meta.transparentPixels,0,6],a.name);
   assert.deepEqual(Object.fromEntries(b.palette.map((c,i)=>[c,b.counts[i]])),Object.fromEntries(meta.palette.map(p=>[p.hex.toLowerCase(),p.count])),a.name);
   assert.ok(Math.abs(minimumDistance(b.palette)-meta.minDeltaE00)<1e-6,a.name);
   const restored=restorePixels(b);
   assert.equal(comparePixels(r,restored).difference,0,a.name);
   assert.equal(createHash('sha256').update(restored.rgba).digest('hex'),reference[a.files[variant]],a.name);
  }
 });
}
test('native PNG: protocol custom sizes and 32 pixel preset',async()=>{
 for(const n of [1,7,32,64]){
  const r=await image({width:n,height:n,type:0,raw:Array(n).fill([0,...Array(n).fill(255)]).flat()});
  assert.equal(board(r).count,n*n);assert.equal(board(r).size,n);
 }
});
test('native PNG: white edge body remains opaque, unused palette slots have no painted cells',async()=>{
 const b=board(await image({}));assert.equal(b.palette[0],'#ffffff');assert.deepEqual(b.cells,[0]);assert.deepEqual(b.counts,[1,0,0,0,0,0]);assert.equal(new Set(b.palette).size,6);
});
test('native PNG: transparent RGB ignored, opaque color/unit count and mask errors detected',()=>{
 const a={width:2,height:1,rgba:Uint8Array.from([123,42,176,0,1,2,3,255])},b={...a,rgba:Uint8Array.from([1,1,1,0,1,2,3,255])};
 assert.equal(comparePixels(a,b).difference,0);b.rgba[4]=55;assert.deepEqual(comparePixels(a,b),{difference:1,total:2,pixelRate:.5,visibleRate:1,colorRate:0,transparentRate:1});
 b.rgba[7]=0;assert.equal(comparePixels(a,b).transparentRate,.5);assert.equal(comparePixels(a,b).visibleRate,0);
});
test('native PNG: blank PNG produces blank draft',async()=>{
 const b=board(await image({raw:[0,200,0,255,0]}));assert.deepEqual(b.cells,[-1]);assert.equal(b.count,0);
});
test('native PNG: half-alpha or excess colors cannot build a board',async()=>{
 const a=await image({raw:[0,1,2,3,254]});assert.equal(inspectRaster(a).semi,1);assert.throws(()=>board(a),/半透明/);
 const b=await decodeNativePng(excessColors());assert.equal(inspectRaster(b).colors,9);assert.throws(()=>board(b),/超过六种/);
});
test('native PNG: packed palettes and tRNS with padded rows',async()=>{
 const r=await image({width:3,height:3,depth:2,type:3,extra:[['PLTE',[0,0,0,255,255,255,62,12,8]],['tRNS',[0,255]]],raw:[0,0x18,0,0x94,0,0x80]});
 assert.deepEqual(board(r).cells,[-1,0,1,1,0,0,1,-1,-1]);
});
test('native PNG: grayscale and truecolor transparency keys retain non-key whites',async()=>{
 let r=await image({width:2,height:2,type:0,depth:1,extra:[['tRNS',[0,0]]],raw:[0,128,0,64]});
 assert.deepEqual(board(r).cells,[0,-1,-1,0]);
 r=await image({width:2,height:2,type:2,extra:[['tRNS',[0,255,0,0,0,255]]],raw:[0,255,255,255,255,0,255,0,255,0,255,255,255,255]});
 assert.deepEqual(board(r).cells,[0,-1,-1,0]);
});
test('native PNG: 16-bit exact channel values, nonrepresentable RGB, and near-opaque alpha',async()=>{
 const r=await image({depth:16,raw:[0,1,1,2,2,3,3,255,255]});assert.equal(board(r).palette[0],'#010203');
 await assert.rejects(image({depth:16,raw:[0,1,2,0,0,0,0,255,255]}),/16 位/);
 const partial=await image({depth:16,type:4,raw:[0,255,255,255,254]});assert.equal(inspectRaster(partial).semi,1);
});
test('native PNG: packed 1-bit Adam7 with empty passes and scanline padding',async()=>{
 // 3x3 checker, Adam7 pixels in pass order: (0,0); (2,0); (0,2)(2,2); (1,0)(1,2); whole middle row.
 const r=await image({width:3,height:3,type:0,depth:1,interlace:1,raw:[0,128,0,128,0,192,0,0,0,0,0,64]});
 assert.deepEqual(board(r).cells,[0,1,0,1,0,1,0,1,0]);
});
test('native PNG: Sub, Up, Average, Paeth defilter persist exact RGB',async()=>{
 const r=await image({width:3,height:4,type:0,raw:[1,10,10,10,2,5,5,5,3,13,8,8,4,0,0,0]});
 assert.deepEqual([...r.rgba].filter((_,i)=>i%4===0),[10,20,30,15,25,35,20,30,40,20,30,40]);
});
test('native PNG: malformed CRC, unexpected inflate length, animation, rectangular image, invalid size',async()=>{
 const damaged=png();damaged[damaged.length-1]^=1;await assert.rejects(decodeNativePng(damaged),/校验/);
 await assert.rejects(image({raw:Array(40).fill(0)}),/长度/);
 await assert.rejects(image({extra:[['acTL',[0,0,0,1,0,0,0,0]]]}),/静态/);
 const r=await image({width:2,height:1,type:0,raw:[0,3,4]});assert.deepEqual(restorePixels(board(r)).rgba,r.rgba);
 assert.throws(()=>board({width:1,height:1,rgba:new Uint8Array(4)},65),/边长/);
});
test('native PNG: explicit nearest-neighbour resize preserves source, changes coordinates only on request',async()=>{
 const r=await image({width:2,height:2,type:0,raw:[0,0,255,0,255,0]});
 const b=board(r,4);assert.deepEqual(b.cells,[0,0,1,1,0,0,1,1,1,1,0,0,1,1,0,0]);assert.equal(board(r).cells.length,4);
 assert.ok(comparePixels(r,restorePixels(b)).difference>0);
});
test('native PNG: CIEDE2000 neutral and hue wrap reference, low contrast warns without recoloring',async()=>{
 assert.ok(Math.abs(deltaE00([50,2.6772,-79.7751],[50,0,-82.7485])-2.0425)<.00005);
 assert.ok(Math.abs(deltaE00([50,0,0],[50,-1,2])-2.3669)<.00005);
 const b=board(await image({width:2,height:2,type:0,raw:[0,1,2,0,2,1]}));
 assert.ok(minimumDistance(b.palette)<20);assert.deepEqual(b.palette.slice(0,2),['#010101','#020202']);
});
