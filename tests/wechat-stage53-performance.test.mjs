import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {build} from 'esbuild';

const {outputFiles}=await build({
  stdin:{resolveDir:process.cwd(),contents:`
    export {GalleryImages} from './wechat-minigame/src/gallery-images.ts';
    export {GameView} from './wechat-minigame/src/view.ts';
    export {homeImages} from './wechat-minigame/src/web-front.ts';
  `},
  bundle:true,write:false,format:'esm',platform:'neutral',
  define:{__STAGE53__:'true',__STAGE52_ART__:'true',__STAGE51_LOCAL__:'true'}
});
const {GalleryImages,GameView,homeImages}=await import('data:text/javascript;base64,'+Buffer.from(outputFiles[0].contents).toString('base64'));
const art=JSON.parse(readFileSync('campaign/v120-stage52-art/index.json','utf8'));
const next=()=>new Promise(resolve=>setImmediate(resolve));
const paths=(count,group='assets')=>Array.from({length:count},(_,i)=>group+'/'+i+'.png');
function rig(t){
  t.mock.timers.enable({apis:['setTimeout','Date'],now:Date.UTC(2026,11,15)});
  const packages=[],reads=[],images=[];
  let refreshes=0;
  const host={
    createImage(){const im={width:512,height:512};images.push(im);return im;},
    getFileSystemManager:()=>({readFile:options=>reads.push(options)}),
    loadSubpackage(options){
      packages.push(options);
      return {onProgressUpdate(fn){options.progress=n=>fn({progress:n});}};
    }
  };
  const loader=new GalleryImages(host,()=>refreshes++);
  function frame(...paths){
    loader.beginFrame();
    const result=paths.map(p=>loader.get(p));
    loader.endFrame();
    return result;
  }
  t.after(()=>loader.hide());
  return {host,loader,images,reads,packages,frame,tick:n=>t.mock.timers.tick(n),refreshes:()=>refreshes};
}

test('Stage5.3 · 默认狐狸首屏只请求主包，按当前帧补位解码且重复取图命中',async t=>{
  const h=rig(t);
  const portrait='assets/R002-hd.webp';
  const home=homeImages({animalId:'animal-forest-001',categoryId:'forest',portrait});
  assert.deepEqual(home.filter(p=>p.endsWith('-hd.webp')),[portrait]);
  assert(!home.some(p=>/mascots|animation/.test(p)));
  assert(home.length>=9&&home.every(p=>p.startsWith('assets/')));
  h.frame(...home,...home);
  assert.equal(h.images.length,4);
  assert.equal(h.packages.length,0);
  h.frame(...home);
  assert.equal(h.images.length,4);
  let read=0,image=0;
  while(image<home.length){
    assert(h.images.length>image&&h.images.length-image<=4);
    for(;read<h.reads.length;read++)h.reads[read].success({data:'image-'+read});
    const ready=h.images[image++];
    assert(ready.src);
    ready.onload();
    await next();
  }
  assert.equal(h.images.length,new Set(home).size);
  assert(h.frame(...home).every(Boolean));
  assert.equal(h.packages.length,0);
});

test('Stage5.3 · 两个并发分包，不占四个解码位，卸下的页面不补读',async t=>{
  const h=rig(t);
  const a='gallery01/x.png',b='gallery02/y.png',c='gallery03/z.png',local=paths(6);
  h.frame(a,a,b,c,...local);
  assert.deepEqual(h.packages.map(p=>p.name),['gallery01','gallery02']);
  assert.deepEqual(h.images.map(p=>p.src),local.slice(0,4));
  h.frame(b,c,...local);
  h.packages[0].success();await next();
  assert.equal(h.packages.at(-1).name,'gallery03');
  assert.equal(h.packages.length,3);
  assert(!h.images.some(im=>im.src===a));
  h.packages[1].success();h.packages[2].success();await next();
  assert.equal(h.images.length,4);
  h.images[0].onload();h.images[1].onload();await next();
  assert.deepEqual(h.images.slice(4).map(x=>x.src),[b,c]);
  h.frame(b,c);
  for(const im of h.images)im.onload?.();
  await next();
  assert.deepEqual(h.frame(b,c),h.images.slice(4));
  assert.equal(h.images.length,6);
});

test('Stage5.3 · 分包进度只用真实增长续期，30 秒停滞后退避、重试并拒绝旧结果',async t=>{
  const h=rig(t),p='gallery06/sample.png';
  h.frame(p);
  const first=h.packages[0];
  h.tick(29_900);first.progress(52);
  assert.equal(h.loader.status(p),'50%');
  const refresh=h.refreshes();
  h.tick(29_900);first.progress(52);
  assert.equal(h.refreshes(),refresh);
  assert.equal(h.loader.status(p),'50%');
  h.tick(100);await next();
  assert.equal(h.loader.status(p),'正在重试');
  h.tick(1499);h.frame(p);assert.equal(h.packages.length,1);
  h.tick(1);h.frame(p);assert.equal(h.packages.length,2);
  first.progress(100);first.success();await next();
  assert.equal(h.images.length,0);
  h.packages[1].fail();await next();
  h.tick(5999);h.frame(p);assert.equal(h.packages.length,2);
  h.tick(1);h.frame(p);assert.equal(h.packages.length,3);
  h.packages[2].fail();await next();
  assert.equal(h.loader.status(p),'轻触重试');
  h.tick(120_000);h.frame(p);assert.equal(h.packages.length,3);
  h.loader.retryVisible();h.frame(p);
  assert.equal(h.packages.length,4);
  h.packages[3].success();await next();
  h.images[0].onload();await next();
  assert.equal(h.frame(p)[0],h.images[0]);
  assert.equal(h.loader.status(p),'');
});

test('Stage5.3 · 本地读取和解码各阶段无回调均能释放，旧回调不覆盖同一路径的新图',async t=>{
  const h=rig(t),p='assets/fox.webp';
  h.frame(p);
  const read0=h.reads[0],stale0=h.images[0].onload;
  h.tick(11_999);assert.equal(h.loader.status(p),'');
  h.tick(1);await next();assert.equal(h.loader.status(p),'正在重试');
  assert.equal(h.images[0].onload,null);
  h.tick(1500);h.frame(p);
  h.reads[1].success({data:'second'});
  const stale1=h.images[1].onload;
  h.tick(12_000);await next();
  h.tick(6000);h.frame(p);
  h.reads[2].success({data:'third'});h.images[2].onload();
  read0.success({data:'late'});stale0();stale1();await next();
  assert.equal(h.images[0].src,undefined);
  assert.equal(h.frame(p)[0],h.images[2]);
  assert.equal(h.images[2].src,'data:image/webp;base64,third');
  assert.equal(h.loader.status(p),'');
});

test('Stage5.3 · 背景和切页丢弃在途读取，恢复只重读当前图片',async t=>{
  const h=rig(t),p='assets/first.webp',q='assets/second.webp';
  h.frame(p);h.frame(q);
  const stale=h.images[1].onload;
  h.reads[0].success({data:'wrong-page'});
  assert.equal(h.images[0].src,undefined);
  h.loader.hide();
  const refresh=h.refreshes();
  h.reads[1].success({data:'hidden'});stale();h.tick(50_000);await next();
  assert.equal(h.refreshes(),refresh);
  assert.equal(h.images[1].src,undefined);
  h.loader.resume();h.frame(q);
  h.reads[2].success({data:'new'});h.images[2].onload();await next();
  assert.equal(h.frame(q)[0],h.images[2]);
  assert.deepEqual(h.reads.map(x=>x.filePath),[p,q,q].map(x=>x+'.bin'));
});

test('Stage5.3 · 内存警告清空后已排队的微任务与旧分包成功都不能凭空恢复解码',async t=>{
  const h=rig(t),local=paths(5),remote='gallery07/k.png';
  h.frame(...local,remote);
  const late=h.images[2].onload;
  h.images[0].onload();
  h.loader.trim();
  late();
  await next();
  assert.equal(h.images.length,4,'queued pump after trim must wait for a fresh frame');
  h.packages[0].success();await next();
  assert.equal(h.images.length,4,'stale package must not resubmit the old frame');
  assert.deepEqual(h.frame(local[0],remote),[null,null]);
  assert.deepEqual(h.images.slice(4).map(im=>im.src),[local[0],remote]);
  assert.equal(h.packages.length,1);
});

test('Stage5.3 · 大量滚动后缓存遵守容量，最早完成但仍可见的热图始终保留',async t=>{
  const h=rig(t),[hot,...other]=paths(211);
  let decoded=0,hero;
  for(let i=0;i<other.length;i+=15){
    const current=[hot,...other.slice(i,i+15)];
    h.frame(...current);
    for(let pass=0;pass<5;pass++){
      const batch=h.images.slice(decoded);
      assert(batch.length<=4);
      if(!batch.length)break;
      for(const im of batch){im.onload();decoded++;}
      await next();
    }
    const cards=h.frame(...current);
    assert(cards.every(Boolean));
    hero??=cards[0];
    assert.equal(cards[0],hero);
    assert.equal(h.loader.ready.size,16);
  }
  assert.equal(h.images.length,211);
  assert.equal(h.frame(hot,other[0])[1],null);
  h.loader.trim();
  assert.equal(h.loader.ready.size,0);
  assert.equal(h.loader.pending.size,0);
});

test('Stage5.3 · 三列可视区滚动七类，逐项验证 210 对剪影和原画加载路径，详情复用当前图',async t=>{
  const h=rig(t);
  const cards=Object.entries(art.byAnimalId).map(([animalId,a])=>({
    animalId,levelId:a.levelId,name:a.name,description:a.name,categoryId:a.category,category:a.category,
    categoryOrder:a.categoryOrder,displayNumber:a.displayOrder,sortOrder:a.displayOrder,
    portrait:a.collection.path,silhouette:a.silhouette.path
  }));
  const byId=new Map(cards.map(c=>[c.animalId,c]));
  const artPaths=new Set(cards.flatMap(c=>[c.portrait,c.silhouette]));
  assert.equal(artPaths.size,420);
  const seen=new Set(),drawn=[];
  const ctx=new Proxy({
    createLinearGradient:undefined,measureText:s=>({width:s.length*11}),
    drawImage(im){drawn.push(im.src);}
  },{get:(o,key)=>key in o?o[key]:()=>{}});
  const view=new GameView(ctx,p=>h.loader.get(p),undefined,undefined,p=>h.loader.status(p));
  const size={width:390,height:844,left:0,right:0,top:88,bottom:34,pixelRatio:2};
  const paint=(categoryId,selectedId)=>{
    drawn.length=0;
    h.loader.beginFrame();
    view.draw({screen:selectedId?'detail':'album',categoryId,cards,selectedId},size,Date.now());
    h.loader.endFrame();
  };
  const data=p=>Buffer.from(p).toString('base64');
  const encoded=p=>'data:image/webp;base64,'+data(p);
  let pkg=0,read=0,img=0;
  for(const collected of [false,true]){
    for(const c of cards)c.collected=collected;
    for(const group of Object.keys(art.islands)){
      const rows=new Set();
      do{
        paint(group);
        const visible=view.regions.filter(r=>r.action.type==='detail').map(r=>byId.get(r.action.animalId));
        assert(visible.length>0&&visible.length<30);
        assert(visible.every(c=>c.categoryId===group));
        const expected=visible.map(c=>collected?c.portrait:c.silhouette);
        assert.deepEqual([...h.loader.wanted].filter(p=>artPaths.has(p)),expected);
        // Distinct payloads allow this test to catch a stale image used for another ID.
        for(let spins=0;spins<20&&(pkg<h.packages.length||img<h.images.length);spins++){
          assert(h.images.length-img<=4);
          for(;pkg<h.packages.length;pkg++)h.packages[pkg].success();
          for(;read<h.reads.length;read++){
            const job=h.reads[read];
            assert.equal(job.encoding,'base64');
            assert(job.filePath.endsWith('.webp.bin'));
            const path=job.filePath.slice(0,-4);
            if(artPaths.has(path))assert(expected.includes(path));
            job.success({data:data(path)});
          }
          for(;img<h.images.length;img++)h.images[img].onload();
          await next();
        }
        assert.equal(h.loader.pending.size,0);
        assert.equal(h.loader.downloads.size,0);
        assert(h.loader.ready.size<=16);
        paint(group);
        assert.deepEqual(drawn.slice(-expected.length),expected.map(encoded));
        for(const [i,card] of visible.entries()){
          if(rows.has(card.animalId))continue;
          rows.add(card.animalId);seen.add(expected[i]);
          paint(group,card.animalId);
          assert.equal(drawn.at(-1),encoded(expected[i]));
          assert.equal(h.reads.length,read,'detail does not reload an already visible image');
          paint(group);
        }
      }while(view.scrollBy(118));
      assert.equal(rows.size,30);
    }
  }
  assert.equal(h.packages.length,new Set(h.packages.map(p=>p.name)).size);
  assert.deepEqual(seen,artPaths);
});

test('Stage5.3 · 文件和解码错误只重试仍可见的图，切换后不预取错误页',async t=>{
  const h=rig(t),p='assets/first.webp',q='assets/second.webp';
  h.frame(p,q);
  h.reads[0].fail();
  h.reads[1].success({data:'x'});h.images[1].onerror();await next();
  assert.equal(h.loader.status(p),'正在重试');
  assert.equal(h.loader.status(q),'正在重试');
  h.frame(q);
  h.loader.retryVisible();
  h.frame(q);await next();
  h.reads[2].success({data:'ok'});h.images[2].onload();
  h.tick(12_000);await next();
  assert.equal(h.frame(q)[0],h.images[2]);
  assert.deepEqual(h.reads.map(x=>x.filePath),[p,q,q].map(x=>x+'.bin'));
});
