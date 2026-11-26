import test from 'node:test';
import assert from 'node:assert/strict';
import {loadTypeScript} from './load-typescript.mjs';
const {convertPixels,maskBackground,recolorResult}=await loadTypeScript('image-conversion.ts');
const palette=['#000000','#ffffff','#ff0000','#00ff00','#0000ff','#ffff00'];
const opts={background:'white',tolerance:12,paletteMode:'existing',existingPalette:palette};
const W=[255,255,255,255],K=[0,0,0,255],R=[255,0,0,255],T=[255,255,255,0];
const rgba=rows=>new Uint8ClampedArray(rows.flat(2));
const animal=()=>rgba([[W,W,W,W,W],[W,K,K,K,W],[W,K,W,K,W],[W,K,K,K,W],[W,W,W,W,W]]);
test('white animal: an opaque outline preserves enclosed white fur',()=>{
 const r=convertPixels(animal(),5,5,opts);assert.equal(r.count,9);assert.equal(r.cells[12],1);assert.equal(r.cells[0],-1);
});
test('white mode: diagonal contact is not edge connectivity',()=>{
 const r=convertPixels(rgba([[W,K,K],[K,W,K],[K,K,K]]),3,3,opts);assert.equal(r.cells[0],-1);assert.equal(r.cells[4],1);
});
test('white mode: open white channel is removed, enclosed region retained',()=>{
 const a=animal();a.set(W,7*4);const r=convertPixels(a,5,5,opts);assert.equal(r.cells[12],-1);assert.equal(r.count,7);
});
test('transparent surround preserves enclosed white animal',()=>{
 const a=animal();for(let i=0;i<25;i++)if(i<5||i>=20||i%5===0||i%5===4)a.set(T,i*4);
 const r=convertPixels(a,5,5,{...opts,background:'corners'});assert.equal(r.count,9);assert.equal(r.cells[12],1);
});
test('transparency threshold remains active in white background mode',()=>{
 const a=animal();a[12*4+3]=79;assert.equal(convertPixels(a,5,5,{...opts,alphaThreshold:80}).cells[12],-1);
 a[12*4+3]=80;assert.equal(convertPixels(a,5,5,{...opts,alphaThreshold:80}).cells[12],1);
});
test('transparent channels connect near-white background to source edge',()=>{
 const a=animal();a.set(T,7*4);assert.equal(convertPixels(a,5,5,opts).cells[12],-1);
});
test('picked background and tolerance keep enclosed same-color regions',()=>{
 const a=animal();for(let i=0;i<25;i++)if(a[4*i]===255)a.set([245,240,235,255],i*4);
 const r=convertPixels(a,5,5,{...opts,background:'sample',backgroundColor:'#f6f0eb',tolerance:2});assert.equal(r.count,9);assert.notEqual(r.cells[12],-1);
});
test('complex nonuniform edge background produces a visible warning',()=>{
 const r=convertPixels(rgba([[W,R,R],[K,K,R],[K,K,W]]),3,3,opts);assert.equal(r.warnings.length,1);assert.match(r.warnings[0],/复杂背景/);
});
test('opaque-background bypass does not remove white subjects',()=>{
 assert.equal(convertPixels(animal(),5,5,{...opts,background:'none'}).count,25);
});
test('source mask does not mutate RGBA pixels',()=>{
 const a=animal(),copy=a.slice();maskBackground(a,5,5,opts);assert.deepEqual(a,copy);
});
test('empty conversion is valid preview with six colors and no fabricated pixels',()=>{
 const r=convertPixels(rgba([[W,W],[W,W]]),2,2,opts);assert.equal(r.count,0);assert.deepEqual(r.cells,[-1,-1,-1,-1]);assert.equal(r.palette.length,6);
});
test('manual recoloring preserves indices, counts and the automatic source',()=>{
 const base=convertPixels(animal(),5,5,opts),copy=structuredClone(base),p=palette.slice();p[1]='#123456';
 const changed=recolorResult(base,p);assert.deepEqual(changed.cells,base.cells);assert.equal(changed.count,9);assert.equal(changed.palette[1],'#123456');assert.deepEqual(base,copy);
 assert.deepEqual(recolorResult(base,null),base);
});
test('automatic extraction is deterministic across repeated conversions',()=>{
 const a=new Uint8ClampedArray(Array.from({length:128},(_,i)=>[i*2,(i*37)%256,(i*19)%256,255]).flat());
 const o={...opts,background:'alpha',paletteMode:'extract'},first=convertPixels(a,16,8,o);for(let i=0;i<5;i++)assert.deepEqual(convertPixels(a,16,8,o),first);
});
test('indices use nearest actual exported integer palette, not hidden centroids',()=>{
 const colors=Array.from({length:100},(_,i)=>[i*2,(i*31)%256,(i*7)%256,255]),r=convertPixels(rgba([colors]),100,1,{...opts,background:'alpha',paletteMode:'extract'});
 const rgb=r.palette.map(h=>[1,3,5].map(i=>parseInt(h.slice(i,i+2),16)));
 colors.forEach((c,i)=>{const ds=rgb.map(v=>v.reduce((s,n,k)=>s+(n-c[k])**2,0));assert.equal(ds[r.cells[i]],Math.min(...ds));});
});
test('returning to existing mode uses only its provided palette',()=>{
 const a=animal(),r=convertPixels(a,5,5,{...opts,paletteMode:'extract'}),p=palette.slice();p[1]='#abcdef';recolorResult(r,p);
 assert.deepEqual(convertPixels(a,5,5,opts).palette,palette);
});
test('conversion rejects malformed dimensions and unsafe configuration',()=>{
 for(const patch of [{tolerance:NaN},{alphaThreshold:256},{existingPalette:['#fff']},{paletteMode:'other'},{background:'sample',backgroundColor:'#zzzzzz'}])assert.throws(()=>convertPixels(animal(),5,5,{...opts,...patch}));
 assert.throws(()=>convertPixels(animal(),4,4,opts));assert.throws(()=>recolorResult(convertPixels(animal(),5,5,opts),['#ff0000']));
});
