import {openStage} from '../../wechat-minigame/packed-level.mjs';
// Run from the repository root after building the commercial WeChat distribution.
import assert from 'node:assert/strict';
import {mkdir, readFile, writeFile} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {chromium} from 'playwright-core';
import {openHost} from '../../wechat-minigame/tests/operations-host.mjs';
import {rescueInputs} from '../../wechat-minigame/tests/operations-route.mjs';
import {productionAdUnits} from '../../wechat-minigame/production-ads.mjs';
import {DEFAULT_CONFIG} from '../../packages/economy/config.mjs';
import {importTypeScript} from '../v0300/difficulty-audit-save.mjs';
import {installAdvertProbe} from './advert-host.mjs';

const out=resolve(process.argv[2]??'docs/v100-rc/interaction');
await mkdir(out,{recursive:true});
const units=await productionAdUnits(),levels=JSON.parse(await readFile('wechat-minigame/generated/runtime-campaign.json','utf8')).map(openStage);
const {OperationsSession}=await importTypeScript('wechat-minigame/src/operations-session.ts');
const tools={undo:'撤回',extra:'增加槽位',grab:'随手拿',net:'捕捉网'};
const browser=await chromium.launch({channel:'chrome',args:['--allow-file-access-from-files','--autoplay-policy=no-user-gesture-required']});
const report={browser:browser.version(),environment:'Windows Chrome, offline 390 x 844 touchscreen Canvas host, shipped game.js, native SDK double',physicalDevice:false,realVideo:false,
  fixtures:'OperationsSession created an isolated starting profile with energy 2 and all four inventories set to 0 or 1, as specified by each run. SDK close events delivered twice; no live impressions or clicks.',
  errors:[],screens:[],touches:[],movies:[],cases:[],interruptions:[]};
const hasPixels=r=>r.grid.filter(c=>c>=0).length;
const queues=r=>r.queue.map(c=>c.map(b=>b.id));
const latest=s=>Object.values(s.economy.ads).at(-1);
const counts=h=>h.page.evaluate(()=>({shows:adProbe.shows.length,objects:adProbe.objects.length}));
async function wait(test,description){
  const end=Date.now()+9000;
  while(Date.now()<end){const result=await test();if(result)return result;await new Promise(r=>setTimeout(r,35));}
  throw Error('Could not verify '+description);
}
async function loadStorage(h,rows){
  await h.page.evaluate(entries=>{localStorage.clear();for(const [k,v] of entries)localStorage.setItem(k,v);},rows);
  await h.page.reload();
}
async function open(stock,practice=false){
  const h=await openHost(browser,{output:out,report,beforeGame:installAdvertProbe,practiceStatus:practice?null:'completed'});
  if(!practice){
    const storage=new Map(),config=structuredClone(DEFAULT_CONFIG);
    config.energy.initial=2;
    config.initialTools=Object.fromEntries(Object.keys(tools).map(t=>[t,stock]));
    new OperationsSession(levels,storage,{config});
    storage.set('animal-catcher.wechat.capture-practice.v1','completed');
    await loadStorage(h,[...storage]);
  }
  await h.label('开始捕捉');return h;
}
async function battle(h){await h.tap('开始捕捉');await h.label('捕捉进度');await h.page.waitForTimeout(660);}
async function request(h,scene,action,{rapid=false}={}){
  const before=await counts(h),at=await h.label(action);
  await h.tap(action);
  if(rapid){
    for(let i=0;i<5;i++)await h.page.touchscreen.tap(Math.round(at.x),Math.round(at.y));
  }
  await h.page.waitForFunction(count=>adProbe.shows.length>count,before.shows);
  assert.deepEqual(await h.page.evaluate(n=>adProbe.shows.slice(n),before.shows),[units[scene]]);
  await h.page.waitForTimeout(850);
  const s=await h.saved();assert.equal(latest(s).state,'playing');assert.equal(latest(s).scene,scene);
  return latest(s).id;
}
async function close(h,id,ended){
  await h.page.evaluate(v=>adProbe.close(v),ended);
  return wait(async()=>{
    const s=await h.saved(),r=s.economy.ads[id];
    return (ended?r?.claimed && r.state==='completed':r?.claimed===false && r.state==='closed') && s;
  },'persisted SDK terminal state '+id);
}
const ledger=(s,kind,tool)=>s.economy.ledger.filter(r=>r.kind===kind&&(!tool||(kind==='ad-tool'?r.tools?.[tool]===1:r.tool===tool)));
async function runTools(h,ads){
  const initial=(await h.session()).runtime;
  const initialCounts=await counts(h);
  if(ads)await h.shot('after-rc-zero-stock');
  await h.tap(tools.undo);assert.deepEqual(await counts(h),initialCounts);
  assert.equal((await h.saved()).economy.inventory.undo,Number(!ads));
  for(const tool of ['undo','extra','grab','net']){
    if(tool==='undo'){
      await h.pick(2,0,{delay:1750});assert.notDeepEqual(queues((await h.session()).runtime),queues(initial));
    }
    const prior=(await h.session()).runtime,opening=await h.saved(),emissions=await counts(h);
    if(ads){
      assert.equal(opening.economy.inventory[tool],0);
      assert((await h.labels()).some(l=>l.t==='看视频'));
    } else {assert.equal(opening.economy.inventory[tool],1);}
    const perform=async()=>{
      let id=null;
      if(ads){
        await h.page.evaluate(t=>{adProbe.filming=true;adProbe.captureGrant=t;adProbe.snapshot=null;},tool);
        id=await request(h,tool,tools[tool],{rapid:true});
        await close(h,id,true);
      }else{await h.tap(tools[tool]);}
      if(tool==='grab'){
        await h.label('随手拿：选择可见捕捉球');
        assert.deepEqual(queues((await h.session()).runtime),queues(prior));
        assert.equal((await h.saved()).economy.inventory.grab,1);
        await h.pick(0,1,{delay:1800});
      }
      await wait(async()=>ledger(await h.saved(),'tool-use',tool).length>ledger(opening,'tool-use',tool).length,tool+' consumed only after successful use');
      const after=await h.saved(),now=(await h.session()).runtime;
      assert.equal(after.economy.inventory[tool],0);
      assert.equal(ledger(after,'tool-use',tool).length,ledger(opening,'tool-use',tool).length+1);
      if(tool==='undo')assert.deepEqual(now,initial);
      if(tool==='extra')assert.equal(now.slots.length,6);
      if(tool==='grab'){assert.equal(now.queue[0][0].id,prior.queue[0][0].id);assert(!now.queue[0].some(b=>b.id===prior.queue[0][1].id));}
      if(tool==='net')assert(hasPixels(now)<hasPixels(prior));
      assert.equal((await counts(h)).shows-emissions.shows,Number(ads));
      const observed={tool,entry:ads?'zero-stock-ad':'owned-stock',requestId:id,inventoryAfter:after.economy.inventory[tool],slots:now.slots.length,
        pixelsBefore:hasPixels(prior),pixelsAfter:hasPixels(now),acquisitions:ledger(after,'ad-tool',tool).length,uses:ledger(after,'tool-use',tool).length};
      report.cases.push(observed);
      if(ads){
        assert.equal(observed.acquisitions,1);
        if(tool==='extra'){
          // Reopen the actual durable snapshot recorded immediately after credit and before automatic consumption.
          globalThis.interruptedGrant=await h.page.evaluate(()=>adProbe.snapshot);
          assert(globalThis.interruptedGrant?.length);
        }
      }
      await h.page.waitForTimeout(650);return observed;
    };
    if(ads)await h.movie('tool-'+tool,perform);else await perform();
    if(tool==='extra'){
      const countsBefore=await counts(h);
      await h.tap(tools.extra);assert.deepEqual(await counts(h),countsBefore);
      assert.equal((await h.session()).runtime.slots.length,6);
    }
  }
  const after=await h.saved(),rt=(await h.session()).runtime;
  assert.equal(ledger(after,'tool-use').length,4);
  assert.equal(ledger(after,'ad-tool').length,ads?4:0);
  if(ads){assert.equal(new Set(Object.values(after.economy.ads).map(r=>r.id)).size,4);}
  assert.deepEqual(await h.page.evaluate(()=>adProbe.removedLabels),[]);
  await h.page.reload();await h.label('继续上次挑战');await h.tap('继续上次挑战');
  assert.deepEqual((await h.saved()).economy.inventory,after.economy.inventory);
  assert.deepEqual((await h.session()).runtime,rt);
}
async function backgroundGrant(h) {
  await battle(h);
  const id=await request(h,'extra',tools.extra);
  await h.page.evaluate(()=>testProbe.hide.forEach(fn=>fn()));
  await close(h,id,true);
  assert.equal((await h.saved()).economy.inventory.extra,1);
  assert.equal((await h.session()).runtime.slots.length,5);
  const previously=await h.page.evaluate(()=>adProbe.sounds.length);
  await h.page.evaluate(()=>testProbe.show.forEach(fn=>fn()));
  await wait(async()=>(await h.session()).runtime.slots.length===6,'foreground tool execution');
  assert.equal((await h.saved()).economy.inventory.extra,0);
  await h.pick(2,0,{delay:1200});
  const audio=await h.page.evaluate(start=>adProbe.sounds.slice(start),previously);
  assert(audio.some(row=>row.action==='playing'&&row.path==='home.mp3'),'music resumes in the host audio element');
  assert(audio.some(row=>row.action==='playing'&&row.path!=='home.mp3'),'effect plays on return');
  report.interruptions.push({request:id,lifecycle:'hide, confirmed close while hidden, show, ball selected',slotCount:6,inventory:0,realBrowserAudio:audio});
}
async function negatives(h){
  await battle(h);
  const before=await h.saved();
  const id=await request(h,'extra',tools.extra);await close(h,id,false);
  for(const [fault,expected] of [['no-fill','load-failed'],['show','play-failed']]){
    await h.page.evaluate(kind=>{adProbe.fault=kind;},fault);
    await h.tap(tools.extra);
    const s=await wait(async()=>{const v=await h.saved();return latest(v)?.state===expected&&v;},expected);
    assert.equal(latest(s).claimed,false);
    if(fault==='no-fill')await h.label('暂无可用视频，请稍后再试。');
    assert.equal((await h.session()).runtime.slots.length,5);
    report.cases.push({fault,receipt:latest(s).state,rewarded:latest(s).claimed});
    await h.page.waitForTimeout(150);
  }
  assert.deepEqual((await h.saved()).economy.inventory,before.economy.inventory);
  assert.equal(ledger(await h.saved(),'ad-tool').length,0);
  assert.deepEqual(await h.page.evaluate(()=>adProbe.removedLabels),[]);
}
async function rescue(h){
  await h.tap('+');await h.label('▷ 视频补充体力 +2');
  assert.equal((await counts(h)).shows,0);
  const id=await request(h,'energy','▷ 视频补充体力 +2');await close(h,id,true);assert.equal((await h.saved()).economy.energy.value,4);
  await h.tap('稍后再说');await battle(h);const route=await rescueInputs();
  async function pickWhenLegal(c){
    const front=(await h.session()).runtime.queue[c][0].id;
    await wait(async()=>{await h.pick(c,0,{delay:150});return (await h.session()).runtime.queue[c][0]?.id!==front;},'free capture slot');
  }
  for(const c of route.prefix)await pickWhenLegal(c);
  const gate='▷ 看视频继续捕捉';await h.label(gate);
  assert.equal((await counts(h)).shows,1);
  const revive=await request(h,'revive',gate);await close(h,revive,true);assert.equal((await h.session()).revives,1);
  const rescued=await h.session();assert.deepEqual(rescued.runtime.rescueSlots.map(b=>b?.id),route.plan.ids);
  await h.page.evaluate(()=>{particleFrames.length=0;});
  for(const c of route.path)await pickWhenLegal(c);
  const colors=zone=>[...new Set(route.events.filter(e=>(e.zone==='rescue')===zone).map(e=>levels[0].level.palette[e.color].toLowerCase()))];
  const mixed=await h.page.waitForFunction(({normal,rescue})=>particleFrames.filter(f=>normal.some(c=>f.colors.includes(c))&&rescue.some(c=>f.colors.includes(c)&&!normal.includes(c))).length||null,{normal:colors(false),rescue:colors(true)});
  report.cases.push({energy:{receipt:id,from:2,to:4},rescue:{receipt:revive,slots:route.plan.ids.length,mixedZoneFrames:await mixed.jsonValue()}});
}
let current;
try{
  for(const ads of [true,false]){
    current=await open(ads?0:1);await battle(current);await runTools(current,ads);await current.close();current=null;
  }
  current=await open(0);await loadStorage(current,globalThis.interruptedGrant);
  await current.label('继续上次挑战');await current.tap('继续上次挑战');await current.page.waitForTimeout(660);
  assert.equal((await current.saved()).economy.inventory.extra,1);assert.equal((await current.session()).runtime.slots.length,5);
  await current.tap(tools.extra);assert.equal((await current.saved()).economy.inventory.extra,0);assert.equal((await current.session()).runtime.slots.length,6);
  assert.equal((await counts(current)).shows,0);
  report.interruptions.push('Relaunch after durable grant and before use: one earned chance retained and spent without a new ad. Relaunch after use: four tool outcomes retained.');
  await current.close();current=await open(0);await negatives(current);
  await current.close();current=await open(0);await backgroundGrant(current);
  await current.close();current=await open(0);await rescue(current);
  await current.close();current=await open(0,true);await current.tap('开始捕捉');await current.label('跳过试玩');assert.deepEqual(await counts(current),{shows:0,objects:0});
  report.cases.push({practiceAds:await counts(current)});
  assert.deepEqual(report.errors,[]);report.passed=true;
}finally{
  if(current&&!report.passed)console.log('Last visible labels:',(await current.labels()).map(l=>l.t).slice(-40));
  await writeFile(join(out,'interaction.json'),JSON.stringify(report,null,2)+'\n');
  await current?.close();await browser.close();
}
console.log('RC one-tap: four zero-stock and four owned flows, interruptions, failures, duplicate callbacks, energy, rescue, trial and four videos passed.');
