import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {readFile} from 'node:fs/promises';
const result=await build({entryPoints:['wechat-minigame/src/gallery-images.ts'],bundle:true,write:false,format:'esm'});
const {GalleryImages}=await import('data:text/javascript;base64,'+Buffer.from(result.outputFiles[0].contents).toString('base64'));
const bytes=await readFile('wechat-minigame/art/rc2/textures/logo.webp');
test('原生纹理从正式包本地文件系统读取，保留 WebP 字节，后台取消在途读取',()=>{
 const paths=[],images=[],reads=[];const host={getFileSystemManager:()=>({readFile:o=>{paths.push(o.filePath);reads.push(o);}}),createImage:()=>{const im={};images.push(im);return im;}};
 const loader=new GalleryImages(host,()=>{}),path='assets/rc2/logo.webp';
 loader.beginFrame();loader.get(path);loader.endFrame();assert.deepEqual(paths,[path+'.bin']);
 loader.hide();reads.shift().success({data:bytes.toString('base64')});assert.equal(images[0].src,undefined);
 loader.resume();loader.beginFrame();loader.get(path);loader.endFrame();reads.shift().success({data:bytes.toString('base64')});
 assert.deepEqual(Buffer.from(images[1].src.split(',')[1],'base64'),bytes);images[1].onload();assert.equal(loader.get(path),images[1]);
});
