import test from 'node:test';
import assert from 'node:assert/strict';
import {loadTypeScript} from './load-typescript.mjs';
const {fullCrop,normalizeCrop,dragCrop,cropControls,zoomCrop,centerCrop,containRect,imagePlan,imagePoint,targetRange,boundedTarget}=await loadTypeScript('image-geometry.ts');
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,`${a} != ${b}`);
test('crop: reverse drag preserves the exact rectangle, including non-square shape',()=>{
 const c=dragCrop({x:.9,y:.8},{x:.1,y:.2},1000,500);near(c.x,.1);near(c.y,.2);near(c.w,.8);near(c.h,.6);
 const p=imagePlan(c,1000,500,32,'contain');near(p.source.w,800);near(p.source.h,300);near(p.destination.w/p.destination.h,800/300);
});
test('crop: out-of-bounds drag clamps to the source without blank overrun',()=>{
 assert.deepEqual(dragCrop({x:.2,y:.1},{x:2,y:3},1000,800),{x:.2,y:.1,w:.8,h:.9});
 assert.deepEqual(normalizeCrop({x:-1,y:8,w:2,h:2}),fullCrop());
});
test('crop: click and subpixel drags are not zero-size selections',()=>{
 assert.equal(dragCrop({x:.1,y:.1},{x:.1,y:.9},1000,1000),null);assert.equal(dragCrop({x:0,y:0},{x:.0001,y:.5},100,100),null);
});
test('crop: derived controls do not change the mouse-selected region',()=>{
 const c={x:.123456,y:.234567,w:.333333,h:.222222},copy={...c};for(let i=0;i<10;i++)cropControls(c);assert.deepEqual(c,copy);
});
test('crop: zoom retains the selected aspect ratio and center',()=>{
 const c={x:.1,y:.2,w:.6,h:.4},z=zoomCrop(c,250);near(z.w/z.h,c.w/c.h);near(z.x+z.w/2,c.x+c.w/2);near(z.y+z.h/2,c.y+c.h/2);
});
test('crop: small mouse selection supports zoom above 500 percent',()=>{
 const c=dragCrop({x:.3,y:.3},{x:.31,y:.32},1536,1536),z=zoomCrop(c,6000);near(cropControls(z).zoom,6000);assert.ok(z.w>0&&z.h>0);
});
test('crop: center controls clamp without changing selection size',()=>{
 const c={x:.2,y:.2,w:.4,h:.6},x=centerCrop(c,'x',100),y=centerCrop(c,'y',0);near(x.x,.6);near(y.y,0);assert.equal(x.w,.4);assert.equal(y.h,.6);
});
test('contain: preserves full rectangular source with transparent letterboxing',()=>{
 const p=imagePlan(fullCrop(),800,400,32,'contain');assert.deepEqual(p.source,{x:0,y:0,w:800,h:400});assert.deepEqual(p.destination,{x:0,y:8,w:32,h:16});
});
test('cover: overlay and sample plan use centered square, with no distortion',()=>{
 const p=imagePlan({x:.1,y:.2,w:.8,h:.6},1000,500,28,'cover');assert.deepEqual(p.source,{x:350,y:100,w:300,h:300});assert.deepEqual(p.destination,{x:0,y:0,w:28,h:28});
});
test('pointer mapping: ignores source letterboxing and converts CSS-scaled canvas coordinates',()=>{
 const r={left:10,top:20,width:200,height:200};assert.equal(imagePoint(110,30,r,800,400),null);assert.deepEqual(imagePoint(110,120,r,800,400),{x:.5,y:.5});assert.deepEqual(imagePoint(999,999,r,800,400,true),{x:1,y:1});
 assert.deepEqual(containRect(400,800,400),{x:100,y:0,w:200,h:400});
});
test('boundary crop: plans always lie within original dimensions for both modes',()=>{
 for(const c of [fullCrop(),{x:.999,y:.999,w:.001,h:.001},{x:-1,y:2,w:.5,h:.3}])for(const mode of ['contain','cover']){const {source:s}=imagePlan(c,1536,1234,32,mode);assert.ok(s.x>=0&&s.y>=0&&s.w>0&&s.h>0);assert.ok(s.x+s.w<=1536+1e-8&&s.y+s.h<=1234+1e-8);}
});
test('target range: capacity is strict; metadata never edits pixel data',()=>{
 assert.deepEqual(targetRange(500,600,28),{min:500,max:600});assert.throws(()=>targetRange(500,600,22));assert.throws(()=>targetRange(600,500,32));assert.throws(()=>targetRange(0,1.5,32));assert.deepEqual(boundedTarget(500,600,22),{min:484,max:484});
});
test('geometry rejects NaN, zero regions and unsupported fitting',()=>{
 assert.throws(()=>normalizeCrop({x:NaN,y:0,w:1,h:1}));assert.throws(()=>normalizeCrop({x:0,y:0,w:0,h:1}));assert.throws(()=>zoomCrop(fullCrop(),0));assert.throws(()=>centerCrop(fullCrop(),'x',101));assert.throws(()=>imagePlan(fullCrop(),100,100,32,'stretch'));
});
