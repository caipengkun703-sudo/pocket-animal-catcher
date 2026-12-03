// Real baked game.js, touch input, local isolated storage and Canvas screencast. No injected game actions.
import assert from 'node:assert/strict';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {chromium} from 'playwright-core';
import {openHost,crop} from './operations-host.mjs';
import {rescueInputs,rescueWinInputs} from './operations-route.mjs';
import {readReleaseEntries} from '../build.mjs';

const scenario=process.argv[2]||'screens';
assert.ok(['screens','result','tools','rescue','rewards','ad-grants'].includes(scenario));
const dev=['rescue','ad-grants'].includes(scenario);
const dest=resolve(process.env.AC_QA_OUTPUT??'docs/v0262','comparison',dev?'wechat-development':'wechat');
await mkdir(dest,{recursive:true});
const browser=await chromium.launch({channel:'chrome'});
const report={scenario,environment:'Windows Chrome '+browser.version()+'; emitted game.js in local file WeChat API Canvas host; simulated touch; network offline; physical phone and official DevTools simulator not represented',viewport:[390,844],crop,touches:[],fixtures:[],screens:[],movies:[],errors:[]};
const entries=await readReleaseEntries(),cards=JSON.parse(await readFile('wechat-minigame/generated/campaign.json'));
let ctx;
const open=async(seed)=>{ctx=await openHost(browser,{dev,output:dest,report,seed});await ctx.label('开始捕捉');return ctx;};
const qsum=r=>r.queue.flat().length;
const nGrid=r=>r.grid.filter(x=>x>=0).length;
const sum=async h=>(await h.saved()).economy;
async function start(h){await h.tap('开始捕捉');await h.label('捕捉槽位');}
async function asset(h,path){await h.page.waitForFunction(p=>testProbe.art.includes(p),path);}
async function wait(h,test,message,timeout=5000){
 const end=Date.now()+timeout;let value;
 while(Date.now()<end){value=await h.saved();if(test(value))return value;await h.page.waitForTimeout(100);}
 throw Error(message);
}
const invStart={undo:3,extra:3,grab:3,net:3};
try{
  if(scenario==='screens'){
    const h=await open();
    await h.tap('每日签到');await h.label('七日累计签到');await h.shot('signin');
    await h.tap('领取今日签到');await h.label('今天已领取');await h.tap('今天已领取');assert.equal((await sum(h)).signIn.count,1);
    await h.tap('关闭');await h.tap('道具背包');await h.label('撤销 × 3');await h.shot('inventory');
    await h.tap('广告获取 +1',{first:true});await h.page.waitForTimeout(250);
    assert.deepEqual((await sum(h)).inventory,invStart);
    report.productionAd={labels:(await h.labels()).map(l=>l.t).filter(x=>x.includes('广告')),inventory:(await sum(h)).inventory,ads:(await sum(h)).ads};
    assert.ok(report.productionAd.labels.some(t=>/不可用|未接入|未开放/.test(t)),'Formal mode explains unavailability');
    await h.shot('ad-unavailable');await h.tap('关闭');await h.tap('我的动物');
    await asset(h,cards[0].silhouette);await h.shot('album');
    for(const category of [...new Set(cards.map(c=>c.category))]){
      await h.tap(category+' 0/25');const first=cards.filter(c=>c.category===category).sort((a,b)=>a.displayNumber-b.displayNumber)[0];
      await h.label(String(first.displayNumber).padStart(3,'0')+' · '+first.name);await asset(h,first.silhouette);
    }
    const cdp=await h.ctx.newCDPSession(h.page);
    try{
      const pos=y=>[{x:175,y,id:2,radiusX:5,radiusY:5}];
      await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:pos(773)});
      for(let i=1;i<=8;i++)await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:pos(773-i*43)});
      await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
    }finally{await cdp.detach();}
    report.visibleAfterAlbumScroll=(await h.labels()).map(l=>l.t).filter(t=>/^0\d\d · /.test(t));assert.ok(report.visibleAfterAlbumScroll.some(t=>Number(t.slice(0,3))>=85));
    await h.tap('全部 0/100');

    await h.tap('001 · 小鸡');await asset(h,cards[0].silhouette);await h.shot('detail');
    await h.tap('关闭');await h.tap('图鉴收集奖励');await h.label('图鉴分类收集奖励');await h.shot('milestones');
    await h.tap('关闭');await h.label('我的动物图鉴');await h.tap('返回');await h.label('开始捕捉');
    await h.tap('每日签到');await h.label('七日累计签到');
    const background=(await h.labels()).map(l=>l.t);
    assert.ok(background.includes('开始捕捉')&&background.includes('动物捕捉器'));
    assert.ok(!background.includes('我的动物图鉴')&&!background.includes('图鉴分类收集奖励'));
    report.returnFromAlbum={routing:['图鉴收集奖励','关闭','返回','每日签到'],visibleHome:true,staleAlbum:false};
    await h.shot('signin-after-album');
    await h.page.reload();await h.label('开始捕捉');await h.tap('每日签到');await h.label('今天已领取');
    assert.equal((await sum(h)).ledger.filter(row=>row.kind==='sign-in').length,1);
  }
  if(scenario==='result'){
    const h=await open();await start(h);
    for(const col of entries[0].proof.path)await h.pick(col,0,{delay:30});
    await h.page.waitForFunction(()=>testProbe.labels.some(l=>l.t==='新动物解锁！'),null,{timeout:65000});
    await asset(h,cards[0].collection);await h.page.waitForTimeout(650);await h.shot('first-win');
    let save=await h.saved();assert.ok(save.player.completed[entries[0].levelId]);assert.ok(save.player.unlocked[entries[0].animalId]);report.firstSettlement=Object.values(save.settlements)[0];
    await h.page.reload();await h.label('开始捕捉');await h.tap('关卡选择');await h.tap('001 · 小鸡');
    const {prefix}=await rescueInputs();for(const col of prefix)await h.pick(col);
    await h.label('放弃挑战');const before=await sum(h);
    const reasons=(await h.labels()).filter(l=>l.t.includes('广告暂不可用')).map(l=>l.t);
    assert.ok(reasons.length);await h.tap('观看广告复活');assert.equal((await h.session()).status,'rescue-pending');
    assert.deepEqual((await sum(h)).ads,before.ads);report.productionRescue={reasons,adRows:Object.keys(before.ads).length,revives:(await h.session()).revives};
    await h.shot('rescue');await h.tap('放弃挑战');await h.label('挑战失败！');await h.shot('loss');
    save=await h.saved();assert.deepEqual(Object.keys(save.player.unlocked),[entries[0].animalId]);
    assert.ok(Object.values(save.settlements).some(s=>s.status==='lost'&&s.energyCharged===0));
  }
  if(scenario==='rewards'){
    const owned=[...new Set([...cards.slice(0,5),...cards.filter(c=>c.categoryId===cards[0].categoryId).slice(0,5)])];const old={version:1,stats:{completed:owned.map(c=>c.levelId),collected:owned.map(c=>c.animalId),inventory:invStart},active:null};
    const h=await open(old);report.fixtures.push('Isolated V1 save with actual IDs of levels 1–5 plus five unique domestic animals completed with default tools; exercises normal V2 migration.');
    await h.tap('我的动物');await asset(h,cards[0].collection);await h.tap('图鉴收集奖励');
    await h.tap('领取奖励');await h.label('已领取');await h.shot('milestone-claimed');
    await h.tap('已领取');let s=await sum(h);assert.equal(s.inventory.undo,4);assert.equal(Object.keys(s.milestones).length,1);
    await h.page.reload();await h.label('开始捕捉');s=await sum(h);assert.equal(s.ledger.filter(row=>row.kind==='milestone').length,1);
    await h.page.evaluate(k=>{
      const s=JSON.parse(localStorage.getItem(k));if(s.type==='wx-chunks')throw Error('fixture exceeds single-key size');
      s.economy.energy.value=0;s.economy.clock=s.economy.energy.anchor=Date.now();
      localStorage.setItem(k,JSON.stringify(s));
    },h.key);
    report.fixtures.push('Set only energy value and recovery anchor/clock on the disposable migrated snapshot to test insufficient energy.');
    await h.page.reload();await h.label('开始捕捉');await h.tap('关卡选择');await h.tap('006 · '+cards[5].name);await h.label('体力不足');await h.page.waitForTimeout(2800);await h.shot('energy');assert.equal((await sum(h)).activeSessionId,null);
  }
  if(scenario==='ad-grants'){
    const h=await open();
    await h.tap('道具背包');await h.tap('测试广告获取 +1',{first:true});
    await h.label('测试广告播放中');await h.page.waitForTimeout(4250);await h.tap('完整观看');
    await h.label('撤销 × 4');let e=await sum(h);assert.equal(e.ledger.filter(r=>r.kind==='ad-tool').length,1);
    const snapshot=await h.saved();
    snapshot.economy.energy.value=0;snapshot.economy.clock=snapshot.economy.energy.anchor=Date.now();
    await h.page.evaluate(({k,s})=>localStorage.setItem(k,JSON.stringify(s)),{k:h.key,s:snapshot});report.fixtures.push('Disposable player snapshot set to zero energy after a genuinely completed development test advert for one undo.');
    await h.page.reload();await h.tap('补充体力');await h.tap('测试广告补充体力');
    await h.label('测试广告播放中');await h.page.waitForTimeout(4250);await h.tap('完整观看');
    e=(await wait(h,x=>x.economy.energy.value===2,'Energy reward missing')).economy;
    assert.equal(e.ledger.filter(r=>r.kind==='ad-energy').length,1);
    assert.equal(Object.values(e.ads).filter(a=>a.claimed).length,2);
    await h.page.reload();await h.label('开始捕捉');e=await sum(h);
    assert.equal(e.inventory.undo,4);assert.equal(e.energy.value,2);
    report.grants={energy:e.energy.value,inventory:e.inventory,ledger:e.ledger.filter(x=>x.kind.startsWith('ad-'))};
  }
  if(scenario==='tools'){
    const h=await open();await start(h);
    await h.movie('four-tools',async()=>{
      const initial=(await h.session()).runtime;
      await h.tap('撤回');assert.deepEqual((await sum(h)).inventory,invStart);
      await h.tap('+1槽');await h.page.waitForTimeout(180);const expanded=(await h.session()).runtime;assert.equal(expanded.slots.length,6);
      await h.tap('+1槽');assert.equal((await sum(h)).inventory.extra,2);
      await h.pick(2,0,{delay:1400});const selected=(await h.session()).runtime;assert.equal(qsum(selected),qsum(initial)-1);
      await h.tap('撤回');await h.page.waitForTimeout(350);const undone=(await h.session()).runtime;assert.deepEqual(undone,expanded);
      await h.tap('随手拿');assert.equal((await sum(h)).inventory.grab,3);
      await h.pick(0,1,{delay:1550});const grabbed=(await h.session()).runtime;assert.equal(qsum(grabbed),qsum(undone)-1);assert.equal(grabbed.queue[0][0].id,undone.queue[0][0].id);
      await h.tap('捕捉网');await h.page.waitForTimeout(1400);const netted=(await h.session()).runtime;assert.ok(nGrid(netted)<nGrid(grabbed));
      const econ=await sum(h),usage=econ.ledger.filter(r=>r.kind==='tool-use').map(r=>({tool:r.tool,amount:r.amount}));
      assert.deepEqual(econ.inventory,{undo:2,extra:2,net:2,grab:2});assert.equal(usage.length,4);
      return {initialInventory:invStart,inventory:econ.inventory,usage,expandedSlots:expanded.slots.length,pixelsBeforeNet:nGrid(grabbed),pixelsAfterNet:nGrid(netted),grabbedSecondRowId:undone.queue[0][1].id};
    });
  }
  if(scenario==='rescue'){
    const h=await open(),route=await rescueInputs();await start(h);
    await h.movie('rescue-and-parallel-capture',async()=>{
      for(const c of route.prefix)await h.pick(c,0,{delay:180});
      await h.label('观看测试广告复活');const failed=await h.session();assert.equal(failed.status,'rescue-pending');assert.equal(failed.revives,0);
      for(const [button,adState] of [['提前关闭','closed'],['模拟失败','failed']]){
        await h.tap('观看测试广告复活');await h.label('测试广告播放中');await h.tap(button);await h.page.waitForTimeout(250);
        assert.equal((await h.session()).revives,0);const ad=Object.values((await sum(h)).ads).at(-1);
        assert.equal(ad.claimed,false);report.touches.push({observedAdState:ad.state,case:adState});
        if((await h.labels()).some(l=>l.t==='关闭'))await h.tap('关闭');
      }
      await h.tap('观看测试广告复活');await h.label('测试广告播放中');await h.page.waitForTimeout(4250);await h.tap('完整观看');
      if((await h.labels()).some(l=>l.t==='关闭'))await h.tap('关闭');
      await wait(h,s=>s?.economy.sessions[s.economy.activeSessionId]?.revives===1,'Successful dev ad must revive');
      const revived=await h.session();assert.deepEqual(revived.runtime.rescueSlots.map(b=>b?.id),route.plan.ids);
      await h.label('捕捉槽位');await h.page.waitForTimeout(250);
      await h.page.evaluate(()=>{particleFrames.length=0;});
      const before=nGrid(revived.runtime);
      for(const c of route.path)await h.pick(c,0,{delay:20});
      await h.page.waitForTimeout(1550);const after=await h.session();
      const colors=route.events.map(e=>cards[0].level.palette[e.color].toLowerCase());
      const normal=colors[0],rescueColors=[...new Set(route.events.filter(e=>e.zone==='rescue').map(e=>cards[0].level.palette[e.color].toLowerCase()))];
      const observed=await h.page.evaluate(({normal,rescueColors})=>{
        const both=particleFrames.filter(f=>f.colors.includes(normal)&&rescueColors.some(c=>f.colors.includes(c)));
        return {framesWithBothZones:both.length,peakSimultaneousColors:Math.max(0,...particleFrames.map(f=>f.colors.length)),mixedFrame:both[Math.floor(both.length/2)]??null};
      },{normal,rescueColors});
      assert.ok(observed.framesWithBothZones>0,'Real canvas emitted mixed-zone particle shapes in the same rendered frames');assert.equal(before-nGrid(after.runtime),route.events.length);
      const ledger=(await sum(h)).ledger.filter(r=>r.kind==='revive');assert.equal(ledger.length,1);
      return {route,observed,beforePixels:before,afterPixels:nGrid(after.runtime),normalColor:normal,rescueColors,reviveLedgerRows:ledger.length,simulation:'Explicit development adapter only'};
    });
    await h.page.reload();await h.label('继续上次挑战');await h.tap('继续上次挑战');await h.label('捕捉槽位');assert.equal((await h.session()).revives,1);
    const continuation=await rescueWinInputs(route);
    for(const col of continuation.path){
      const before=(await h.session()).runtime.queue[col][0].id;
      const until=Date.now()+10000;
      do{
        await h.pick(col,0,{delay:80});
        if((await h.session())?.runtime.queue[col][0]?.id!==before)break;
        assert(Date.now()<until,'Rescued proof pick did not become selectable');
      }while(true);
    }
    await h.page.waitForFunction(()=>testProbe.labels.some(l=>l.t==='新动物解锁！'),null,{timeout:65000});
    const save=await h.saved();assert.ok(save.player.unlocked[entries[0].animalId]);const settled=Object.values(save.settlements).find(s=>s.revives===1&&s.status==='won');assert.ok(settled);
    report.recoveredFirstWin={levelId:settled.levelId,animalId:settled.animalId,revives:settled.revives,energyCharged:settled.energyCharged,columns:continuation.path,generatedContinuationNodes:continuation.nodes};
    await h.shot('revived-first-win');
  }
  assert.deepEqual(report.errors,[]);report.passed=true;
}finally{
  if(!report.passed&&ctx)console.log('last labels',JSON.stringify((await ctx.labels()).map(x=>x.t).slice(-45)));
  await writeFile(join(dest,scenario+'-record.json'),JSON.stringify(report,null,2));await ctx?.close();await browser.close();
}

