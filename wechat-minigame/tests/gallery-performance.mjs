// Exercise the emitted game through Canvas touches and actual local PNG decoders.
import assert from 'node:assert/strict';
import {mkdir, readdir, readFile, writeFile} from 'node:fs/promises';
import {basename, join, resolve} from 'node:path';
import {chromium} from 'playwright-core';
import {openHost} from './operations-host.mjs';

const phase=process.argv[2],directory=resolve(process.argv[3]??'wechat-minigame/dist');
assert.ok(['before','after','retry'].includes(phase),'Use before, after, or retry followed by the build directory.');
const output=resolve('docs/v0263/resources/gallery-'+phase);
await mkdir(output,{recursive:true});
const cards=JSON.parse(await readFile('wechat-minigame/generated/campaign.json'));
const paths=new Map((await readdir(directory,{recursive:true})).filter(file=>file.endsWith('.png'))
  .map(file=>[basename(file),file.replaceAll('\\','/')]));
const cardPath=(card,role)=>paths.get(card.animalId+'-'+role+'.png');
assert.equal(paths.size,200);
const browser=await chromium.launch({channel:'chrome'});
const report={environment:'Windows '+browser.version()+' Chrome, 390 × 844 CSS pixels, local Canvas host, real offline PNG reads and simulated wx callbacks.',
  fixture:'One test-only migrated V1 save with stage 1 completed and collected.',phase,errors:[],screens:[],touches:[],categories:[]};
let h;
const asset=async image=>h.page.waitForFunction(p=>testProbe.art.includes(p),image);
async function swipe(){
  const cdp=await h.ctx.newCDPSession(h.page);
  try{
    const pos=y=>[{x:175,y,id:2,radiusX:5,radiusY:5}];
    await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:pos(773)});
    for(let i=1;i<=10;i++){
      await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:pos(773-i*35)});
      await h.page.waitForTimeout(18);
    }
    await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  }finally{await cdp.detach();}
}
try{
  const seed={version:1,stats:{completed:[cards[0].levelId],collected:[cards[0].animalId],inventory:{undo:3,extra:3,grab:3,net:3}},active:null};
  h=await openHost(browser,{directory,output,report,seed});
  await h.label('开始捕捉');await asset(cardPath(cards[0],'collection'));
  report.home=await h.page.evaluate(()=>({drawn:testProbe.art,requestedPackages:testProbe.loaded}));
  assert.deepEqual(report.home.requestedPackages,[]);assert.equal(report.home.drawn.length,1);
  await h.page.evaluate(fault=>{
    const make=wx.createImage.bind(wx),load=wx.loadSubpackage.bind(wx);
    window.galleryProbe={decoded:[],requests:[]};
    wx.createImage=()=>{
      const img=make(),at=performance.now();
      img.addEventListener('load',()=>galleryProbe.decoded.push({path:img.dataset.asset,elapsedMs:performance.now()-at}));
      return img;
    };
    let firstPackage='';
    wx.loadSubpackage=options=>{
      galleryProbe.requests.push({name:options.name,at:performance.now()});
      if(fault&&!firstPackage){
        firstPackage=options.name;
        let cb;
        setTimeout(()=>cb?.({progress:43}),120);
        setTimeout(()=>options.fail({errMsg:'Injected first-attempt failure'}),500);
        return {onProgressUpdate(fn){cb=fn;}};
      }
      return load(options);
    };
  },phase==='retry');
  await h.tap('我的动物');
  if(phase==='retry'){
    await h.label('40%');await h.label('正在重试');await h.shot('retry');
    const pkg=await h.page.evaluate(()=>galleryProbe.requests[0].name);
    await h.page.waitForFunction(name=>testProbe.art.some(path=>path.startsWith(name+'/')),pkg);
    report.retry=await h.page.evaluate(name=>({package:name,attempts:galleryProbe.requests.filter(r=>r.name===name),drawnAfterRetry:testProbe.art.filter(p=>p.startsWith(name+'/'))}),pkg);
    assert.equal(report.retry.attempts.length,2);assert.ok(report.retry.drawnAfterRetry.length);
  }else{
    for(const category of [...new Set(cards.map(c=>c.category))]){
      const [first,...others]=cards.filter(c=>c.category===category).sort((a,b)=>a.displayNumber-b.displayNumber);
      const owned=first.animalId===cards[0].animalId;
      await h.tap(category+(owned?' 1/25':' 0/25'));
      const selected=cardPath(first,owned?'collection':'silhouette');
      await asset(selected);await asset(cardPath(others[0],'silhouette'));
      const start=await h.page.evaluate(()=>({at:performance.now(),cards:testProbe.labels.filter(l=>/^\d{3} · /.test(l.t)).map(l=>l.t)}));
      await swipe();await h.page.waitForTimeout(180);
      const current=await h.page.evaluate(()=>({cards:testProbe.labels.filter(l=>/^\d{3} · /.test(l.t)).map(l=>l.t),
        drawn:testProbe.art,at:performance.now()}));
      assert.ok(current.cards.some(x=>!start.cards.includes(x)));
      assert.ok(current.drawn.length>0);
      report.categories.push({category,firstVisible:start.cards,afterDrag:current.cards,drawnAfterDrag:current.drawn});
    }
    await h.shot('album-after-scroll');
    await h.tap('全部 1/100');await h.tap('001 · 小鸡');await h.label('对应关卡：001 · 小鸡');
    await asset(cardPath(cards[0],'collection'));await h.shot('unlocked-detail');
    report.observations=await h.page.evaluate(()=>({subpackages:[...new Set(testProbe.loaded)],...galleryProbe}));
    await h.tap('关闭');await h.tap('返回');await h.label('开始捕捉');
  }
  report.imageErrors=await h.page.evaluate(()=>testProbe.imageErrors);
  assert.deepEqual(report.imageErrors,[]);assert.deepEqual(report.errors,[]);
  await writeFile(join(output,'results.json'),JSON.stringify(report,null,2)+'\n');
  console.log(phase,'passed',report.categories.length,'category drags and',report.screens.length,'screens');
}finally{
  await h?.close();await browser.close();
}
