import test from 'node:test';
import assert from 'node:assert/strict';
import {loadTypeScript} from './load-typescript.mjs';
const {parseImageHeader,readImageDimensions,decodeSafely,MAX_UPLOAD_BYTES}=await loadTypeScript('safe-image.ts');
function png(w=32,h=28){const b=Buffer.alloc(33);Buffer.from([137,80,78,71,13,10,26,10]).copy(b);b.writeUInt32BE(13,8);b.write('IHDR',12);b.writeUInt32BE(w,16);b.writeUInt32BE(h,20);b[24]=8;b[25]=6;return b;}
function jpeg(w=32,h=28,marker=0xc0,extra=Buffer.alloc(0)){const sof=Buffer.from([255,marker,0,11,8,0,0,0,0,1,1,0x11,0]);sof.writeUInt16BE(h,5);sof.writeUInt16BE(w,7);return Buffer.concat([Buffer.from([255,216]),extra,sof,Buffer.from([255,217])]);}
function webp(kind,payload,prefix=Buffer.alloc(0)){const chunk=Buffer.alloc(8);chunk.write(kind);chunk.writeUInt32LE(payload.length,4);const content=Buffer.concat([prefix,chunk,payload,Buffer.alloc(payload.length%2)]),head=Buffer.alloc(12);head.write('RIFF');head.writeUInt32LE(content.length+4,4);head.write('WEBP',8);return Buffer.concat([head,content]);}
function vp8x(w=32,h=28,flag=0){const p=Buffer.alloc(10);p[0]=flag;p.writeUIntLE(w-1,4,3);p.writeUIntLE(h-1,7,3);return webp('VP8X',p);}
test('PNG header parses unsigned width and height',()=>assert.deepEqual(parseImageHeader(png()),{width:32,height:28,format:'png',orientation:1}));
test('PNG rejects truncated, wrong-signature, zero-size and malformed IHDR headers',()=>{
 for(const b of [png().subarray(0,25),Buffer.alloc(33),png(0,28)])assert.throws(()=>parseImageHeader(b));
 const b=png();b.writeUInt32BE(12,8);assert.throws(()=>parseImageHeader(b));b.writeUInt32BE(13,8);b[27]=9;assert.throws(()=>parseImageHeader(b));
});
test('JPEG baseline and progressive dimensions parse without absolute dependencies',()=>{
 for(const m of [0xc0,0xc2])assert.deepEqual(parseImageHeader(jpeg(71,93,m)),{width:71,height:93,format:'jpeg',orientation:1});
});
test('JPEG safely skips APP metadata and repeated marker prefixes',()=>{
 const extra=Buffer.from([255,255,224,0,6,1,2,3,4]);assert.equal(parseImageHeader(jpeg(71,93,0xc0,extra)).height,93);
});
test('JPEG malformed segment lengths and missing dimensions are rejected',()=>{
 assert.throws(()=>parseImageHeader(jpeg().subarray(0,13)));assert.throws(()=>parseImageHeader(jpeg(1,1,0xc0,Buffer.from([255,224,0,1]))));
 const b=jpeg();b[11]=9;assert.throws(()=>parseImageHeader(b));assert.throws(()=>parseImageHeader(jpeg(0,1)));
});
test('JPEG EXIF rotation swaps dimensions and remains bounded for malformed TIFF offsets',()=>{
 const tiff=Buffer.alloc(26);tiff.write('II');tiff.writeUInt16LE(42,2);tiff.writeUInt32LE(8,4);tiff.writeUInt16LE(1,8);tiff.writeUInt16LE(0x112,10);tiff.writeUInt16LE(3,12);tiff.writeUInt32LE(1,14);tiff.writeUInt16LE(6,18);
 const app=Buffer.concat([Buffer.from([255,225,0,34]),Buffer.from('Exif\0\0'),tiff]);
 assert.deepEqual(parseImageHeader(jpeg(80,40,0xc0,app)),{width:40,height:80,format:'jpeg',orientation:6});
 app.writeUInt32LE(0xffffffff,14);assert.equal(parseImageHeader(jpeg(80,40,0xc0,app)).orientation,1);
});
test('WebP extended header decodes canvas size',()=>assert.deepEqual(parseImageHeader(vp8x(913,743)),{width:913,height:743,format:'webp',orientation:1}));
test('WebP lossless VP8L dimensions parse',()=>{
 const w=643,h=429,p=Buffer.alloc(5);p[0]=0x2f;p.writeUInt32LE((w-1)|((h-1)<<14),1);assert.equal(parseImageHeader(webp('VP8L',p)).width,w);assert.equal(parseImageHeader(webp('VP8L',p)).height,h);
});
test('WebP lossy VP8 frame dimensions parse and mask scale bits',()=>{
 const p=Buffer.from([0,0,0,0x9d,1,0x2a,0,0,0,0]);p.writeUInt16LE(320|0x4000,6);p.writeUInt16LE(240,8);assert.equal(parseImageHeader(webp('VP8 ',p)).width,320);
});
test('WebP skips unknown chunks and their odd-byte padding',()=>{
 const unknown=Buffer.from([74,85,78,75,1,0,0,0,42,0]),p=Buffer.alloc(10);assert.equal(parseImageHeader(webp('VP8X',p,unknown)).width,1);
});
test('WebP rejects animation, truncation, invalid RIFF and codec signatures',()=>{
 assert.throws(()=>parseImageHeader(vp8x(32,32,2)),/动画/);
 assert.throws(()=>parseImageHeader(vp8x().subarray(0,25)));
 const b=vp8x();b.writeUInt32LE(9999,4);assert.throws(()=>parseImageHeader(b));
 assert.throws(()=>parseImageHeader(webp('VP8L',Buffer.alloc(5))));
 assert.throws(()=>parseImageHeader(webp('VP8 ',Buffer.alloc(10))));
});
test('bounded dimension reader works with browser-compatible File objects',async()=>assert.deepEqual(await readImageDimensions(new File([png(44,55)],'animal.png')),{width:44,height:55}));
test('decoder rejects empty, excessive upload, wrong MIME and dimension bombs before decoding',async()=>{
 for(const f of [new File([],'empty.png'),new File([new Uint8Array(MAX_UPLOAD_BYTES+1)],'large.png'),new File([png()],'bad.svg',{type:'image/svg+xml'}),new File([png()],'bad.jpg',{type:'image/jpeg'}),new File([png(50001,3)],'huge.png'),new File([png(11000,11000)],'huge.png')])await assert.rejects(decodeSafely(f));
});
test('decoder uses bounded resize, preserves ratio, accepts sniffed MIME, and reports native codec failures',async()=>{
 const old=globalThis.createImageBitmap;let options;
 try{
  globalThis.createImageBitmap=async(_file,o)=>{options=o;return {width:o.resizeWidth,height:o.resizeHeight,close(){}};};
  const r=await decodeSafely(new File([png(4000,2000)],'animal.png'));assert.equal(r.sampled,true);assert.equal(r.originalWidth,4000);assert.equal(options.resizeWidth,1536);assert.equal(options.resizeHeight,768);assert.equal(options.imageOrientation,'from-image');
  globalThis.createImageBitmap=async()=>{throw Error('codec error');};await assert.rejects(decodeSafely(new File([png()],'broken.png')),/解码失败/);
  let closed=false;globalThis.createImageBitmap=async()=>({width:2,height:2,close(){closed=true;}});await assert.rejects(decodeSafely(new File([png()],'bad.png')),/解码失败/);assert.equal(closed,true);
  delete globalThis.createImageBitmap;await assert.rejects(decodeSafely(new File([png()],'image.png')),/不支持缩放解码/);
 }finally{if(old)globalThis.createImageBitmap=old;else delete globalThis.createImageBitmap;}
});
test('untrusted short headers always fail with an error rather than unchecked reads',()=>{
 for(let n=0;n<32;n++)for(const input of [png(),jpeg(),vp8x()]){const b=input.subarray(0,n);try{const r=parseImageHeader(b);assert.ok(r.width>0&&r.height>0);}catch(e){assert.ok(e instanceof Error);}}
});
