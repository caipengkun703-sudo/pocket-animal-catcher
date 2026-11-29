import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createServer} from 'vite';
const vite=await createServer({configFile:false,logLevel:'silent',server:{middlewareMode:true,watch:null,ws:false},appType:'custom'});
after(()=>vite.close());
const {analyseSource,extractPalette,gridExtent}=await vite.ssrLoadModule('/editor/src/hd-analysis.ts');
const {classify,makeSampler,exactReconstruction}=await vite.ssrLoadModule('/editor/src/hd-sampling.ts');
const {decodeNativePng}=await vite.ssrLoadModule('/editor/src/native-png.ts');
const {restorePixels}=await vite.ssrLoadModule('/editor/src/native-pixels.ts');
const {minimumDistance}=await vite.ssrLoadModule('/editor/src/palette-distance.ts');
const file=p=>readFile(new URL('../'+p,import.meta.url));
const inks=[[255,250,237],[11,18,40],[245,54,89],[240,126,20],[134,110,210],[28,186,155]];
function fixture(n=22,sx=7,sy=7,left=0,top=0){
 const width=n*sx+left,height=n*sy+top,rgba=new Uint8ClampedArray(width*height*4);
 for(let y=top;y<height;y++)for(let x=left;x<width;x++){
  const c=(Math.floor((x-left)/sx)+Math.floor((y-top)/sy)*2)%7,i=4*(y*width+x);
  rgba.set(c===6?[36,81,229,0]:[...inks[c],255],i);
 }
 return {width,height,rgba};
}
function analyze(r,opt={}){
 const a=analyseSource(r),p=opt.palette??extractPalette(a),m=classify(r,a,p),rect=opt.rect??{x:0,y:0,w:r.width,h:r.height};
 return {a,p,m,rect,s:makeSampler(r,m,rect,opt.grid??a.grid,p,opt.features??false)};
}
for(const n of [22,26,28,32,7])test('HD: integer enlargement recovers every position at '+n,()=>{
 const r=fixture(n),{a,s,rect,p}=analyze(r);
 assert.equal(a.exactGrid,true);assert.deepEqual(a.grid,{stepX:7,stepY:7,offsetX:0,offsetY:0});
 const b=s.render(n,'grid');assert.equal(exactReconstruction(r,b,rect,a.grid),true);
 assert.equal(new Set(p).size,6);assert.ok(!p.includes('#2451e5'));assert.deepEqual(b.cells.map(i=>i===-1?null:b.palette[i]),Array.from({length:n*n},(_,i)=>{
  const k=(i%n+Math.floor(i/n)*2)%7;return k===6?null:'#'+inks[k].map(v=>v.toString(16).padStart(2,'0')).join('');
 }));
});
test('HD: separate X/Y periods and phase survive transparent margins',()=>{
 const r=fixture(22,6,9,3,4),{a,s,rect}=analyze(r,{rect:{x:3,y:4,w:132,h:198}});
 assert.deepEqual(a.grid,{stepX:6,stepY:9,offsetX:3,offsetY:4});assert.equal(s.ext.w,22);assert.equal(s.ext.h,22);
 assert.ok(exactReconstruction(r,s.render(22,'grid'),rect,a.grid));
});
test('HD: deliberate manual offset changes reconstruction and fails exact certification',()=>{
 const r=fixture(),{a,rect,p,m}=analyze(r),g={...a.grid,offsetX:2};
 const s=makeSampler(r,m,rect,g,p,false);assert.equal(gridExtent(rect,g).w,23);assert.equal(exactReconstruction(r,s.render(22,'grid'),rect,g),false);
});
test('HD: direct nearest and full-cell majority choose source colors without interpolation',()=>{
 const r={width:3,height:3,rgba:new Uint8ClampedArray(36)};
 for(let i=0;i<9;i++)r.rgba.set(i===4?[255,32,22,255]:[255,255,255,255],i*4);
 const {s}=analyze(r),vote=s.render(1,'vote'),near=s.render(1,'nearest');
 assert.equal(vote.palette[vote.cells[0]],'#ffffff');assert.equal(near.palette[near.cells[0]],'#ff2016');
});
test('HD: alpha-weighted coverage does not average with transparent RGB',()=>{
 const r=fixture(7,1,1);for(let i=0;i<r.rgba.length;i+=4)r.rgba.set([190,15,42,0],i);
 r.rgba.set([255,255,255,127],0);const {a,s,p}=analyze(r);assert.equal(a.groups.length,1);assert.equal(p[0],'#ffffff');
 assert.equal(s.render(7,'nearest').count,0);r.rgba[3]=128;assert.equal(analyze(r).s.render(7,'nearest').count,1);
});
test('HD: blank and uniform inputs stay blank or uniform and cannot establish a lattice',()=>{
 const r={width:30,height:30,rgba:new Uint8ClampedArray(3600)};const z=analyze(r);
 assert.equal(z.a.exactGrid,false);assert.equal(z.s.render(22,'vote').count,0);
 r.rgba.fill(255);const w=analyze(r);assert.equal(w.s.render(22,'vote').count,484);assert.equal(w.a.exactGrid,false);
});
test('HD: locks preserve exact hex and manual recolors remap pixel classes',()=>{
 const r=fixture(7,4,4),a=analyseSource(r),original=extractPalette(a);
 const locks=original.slice().reverse();assert.deepEqual(extractPalette(a,locks),locks);
 const changed=extractPalette(a,['#123456',null,null,null,null,null]);assert.equal(changed[0],'#123456');
 const normal=analyze(r),rev=analyze(r,{palette:locks});assert.notDeepEqual(normal.s.render(7,'grid').cells,rev.s.render(7,'grid').cells);
 assert.deepEqual(restorePixels(normal.s.render(7,'grid')).rgba,restorePixels(rev.s.render(7,'grid')).rgba);
});
test('HD: six close source colors remain exact even if they share one histogram bin',()=>{
 const r=fixture(7,2,2);for(let i=0;i<r.rgba.length;i+=4)if(r.rgba[i+3]){
  const k=inks.findIndex(c=>c.every((v,j)=>v===r.rgba[i+j]));r.rgba.set([9,10,8+k,255],i);
 }
 const {s,a,rect}=analyze(r);assert.ok(exactReconstruction(r,s.render(7,'grid'),rect,a.grid));
});
test('HD: custom size limits and excessive grid density are explicit',()=>{
 const r=fixture(22,15,15),{s}=analyze(r,{grid:{stepX:1,stepY:1,offsetX:0,offsetY:0}});
 assert.throws(()=>s.render(0,'nearest'),/边长/);assert.throws(()=>s.render(65,'vote'),/边长/);assert.throws(()=>s.render(22,'grid'),/过密/);
});
test('HD: low-contrast images with more than six RGBs select six real source samples',()=>{
 const r=fixture(7,1,1);
 for(let i=0;i<49;i++)r.rgba.set([8+i%7,10,8,255],4*i);
 const {a,p}=analyze(r);assert.equal(a.sourceSlots,6);assert.equal(new Set(p).size,6);
 assert.ok(p.every(c=>/^#0[89a-e]0a08$/.test(c)));
});
test('HD: tiny enclosed highlights and supported rim survive optional feature protection',()=>{
 const r={width:60,height:60,rgba:new Uint8ClampedArray(60*60*4)};
 for(let y=0;y<60;y++)for(let x=0;x<60;x++){
  const eye=x>=20&&x<40&&y>=20&&y<40,glint=x>=22&&x<26&&y>=22&&y<26;
  r.rgba.set(eye&&!glint?[10,16,26,255]:[255,255,255,255],4*(y*60+x));
 }
 const {m,a,rect,p}=analyze(r);const render=f=>makeSampler(r,m,rect,a.grid,p,f).render(6,'vote');
 const b=render(true),plain=render(false);assert.equal(b.palette[b.cells[14]],'#ffffff');assert.equal(plain.palette[plain.cells[14]],'#0a101a');
});
test('HD: real irregular chick retains source red, orange and purple; no exact claim',async()=>{
 const raw=await file('docs/acceptance-hd/sources/chick.png');await assert.rejects(decodeNativePng(raw));
 const r=await decodeNativePng(raw,8388608),{a,p,s}=analyze(r);
 assert.equal(a.exactGrid,false);assert.ok(minimumDistance(p)>20);
 const b=s.render(22,'vote');assert.ok(b.counts.every(n=>n>0));
 for(const ref of [[249,58,92],[246,124,22],[135,116,209],[15,28,49]])
  assert.ok(p.some(c=>Math.max(...ref.map((v,i)=>Math.abs(v-parseInt(c.slice(1+2*i,3+2*i),16))))<15));
});
