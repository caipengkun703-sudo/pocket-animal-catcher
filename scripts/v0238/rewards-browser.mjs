import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { completeLevel, emptyPlayer, verifyProof } from '../../packages/operations/model.mjs';
import { EXPERT_DATABASE } from '../../game/expert-content.mjs';

const origin=process.env.GAME_ORIGIN??'http://127.0.0.1:5268';
const out=new URL('../../docs/v0238/rewards/',import.meta.url);
await mkdir(out,{recursive:true});
const pack=JSON.parse(await readFile(new URL('../../public/expert100-v2/release.json',import.meta.url)));
const target='domestic';
const ids=new Set(pack.payload.animals.filter(a=>a.categoryId===target).map(a=>a.animalId));
const entries=pack.payload.entries.filter(e=>ids.has(e.animalId)).slice(0,5);
assert.equal(new Set(entries.map(e=>e.animalId)).size,5);
const fixture=[];
let fixturePlayer=emptyPlayer();
for(const e of entries){
  await verifyProof(e);
  fixturePlayer=completeLevel(pack.payload,fixturePlayer,e,{result:'win',usedTools:false},true).player;
  fixture.push({order:e.sortOrder,animalId:e.animalId,levelId:e.levelId,version:e.version,
    fingerprint:e.proof.fingerprint,fiveSlotVerified:true,steps:e.proof.path.length});
}

const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL??'chrome'});
try{
  const context=await browser.newContext({viewport:{width:950,height:900},timezoneId:'Asia/Shanghai'});
  const tab=await context.newPage(),stale=await context.newPage(),errors=[];
  for(const p of [tab,stale])p.on('pageerror',e=>errors.push(e.message));
  const button=(page,name)=>page.getByRole('button',{name,exact:true});
  const modal=page=>page.locator('dialog[open]');
  const openHome=async p=>{await p.goto(origin+'/game/?campaign=expert100-v2');await p.locator('#frontStart:not(:disabled)').waitFor();};
  const sign=async p=>{await button(p,'每日签到').click();await modal(p).getByRole('heading',{name:'七日累计签到'}).waitFor();};
  const album=async p=>{await p.locator('#frontCollection').click();await button(p,'图鉴收集奖励').click();await modal(p).getByRole('heading',{name:'图鉴分类收集奖励'}).waitFor();};
  async function inView(locator) {
    const visible=await locator.evaluate(el=>{
      const r=el.getBoundingClientRect(),d=el.closest('dialog').getBoundingClientRect();
      return r.top>=Math.max(0,d.top)&&r.bottom<=Math.min(innerHeight,d.bottom);
    });
    assert.ok(visible,'Expected reward feedback inside visible dialog viewport');
  }
  const firstRow=page=>modal(page).locator('.economy-row').filter({hasText:'家养动物 5/5'});
  async function stored(){
    return tab.evaluate(async name=>{
      const db=await new Promise((ok,no)=>{const req=indexedDB.open(name);req.onsuccess=()=>ok(req.result);req.onerror=()=>no(req.error);});
      try {
        const state=await new Promise((ok,no)=>{const req=db.transaction('economy').objectStore('economy').get('current');req.onsuccess=()=>ok(req.result);req.onerror=()=>no(req.error);});
        const player=await new Promise((ok,no)=>{const req=db.transaction('player').objectStore('player').get('current');req.onsuccess=()=>ok(req.result);req.onerror=()=>no(req.error);});
        return {inventory:state.inventory,energy:state.energy.value,signIn:state.signIn,milestones:state.milestones,
          signReceipts:state.ledger.filter(row=>row.kind==='sign-in'),milestoneReceipts:state.ledger.filter(row=>row.kind==='milestone'),
          player:player??null,ads:state.ads};
      }finally{db.close();}
    },EXPERT_DATABASE);
  }
  const shot=async (name,source=tab)=>source.screenshot({path:fileURLToPath(new URL(name+'.png',out))});
  const served=await tab.request.get(origin+'/expert100-v2/release.json');
  assert.deepEqual((await served.json()).integrity,pack.integrity);
  await openHome(tab);await openHome(stale);
  const fresh=await stored();assert.equal(fresh.signIn.count,0);assert.equal(fresh.player,null);
  await sign(tab);await sign(stale);
  await modal(tab).getByRole('button',{name:'领取今日签到'}).click();
  await modal(tab).getByText(/累计签到 1 天/).waitFor();
  assert.ok(await modal(tab).getByRole('button',{name:'领取今日签到'}).isDisabled());
  const day1=await stored();assert.equal(day1.signIn.count,1);assert.equal(day1.signReceipts.length,1);
  assert.equal(day1.energy,5);assert.equal(day1.signReceipts[0].energy,0); // Already at cap.
  await shot('daily-claimed');
  const secondSignDialog=await modal(stale).elementHandle();
  await modal(stale).getByRole('button',{name:'领取今日签到'}).click();
  await stale.waitForFunction(old=>!old.isConnected,secondSignDialog);await secondSignDialog.dispose();
  const staleDailyShowsClaimed=await modal(stale).getByRole('button',{name:'领取今日签到'}).isDisabled();
  assert.ok(staleDailyShowsClaimed);await modal(stale).getByRole('status').filter({hasText:/已签到/}).waitFor();
  await inView(modal(stale).getByRole('status'));await shot('daily-stale-tab-reconciled',stale);
  assert.deepEqual(await stored(),day1);
  await openHome(tab);await sign(tab);assert.ok(await modal(tab).getByRole('button',{name:'领取今日签到'}).isDisabled());
  await modal(tab).getByRole('button',{name:'关闭'}).click();
  await album(tab);assert.equal(await button(tab,'领取奖励').count(),0);
  assert.equal(await modal(tab).getByRole('button',{name:'未达成'}).count(),20);
  await modal(tab).getByRole('button',{name:'关闭'}).click();

  // The only preloaded player state: five individually proof-verified domestic
  // animals. No economy grants, sign-ins, reward claims or UI outcomes are seeded.
  await tab.evaluate(async({name,player})=>{
    const db=await new Promise((ok,no)=>{const req=indexedDB.open(name);req.onsuccess=()=>ok(req.result);req.onerror=()=>no(req.error);});
    try{await new Promise((ok,no)=>{const tx=db.transaction('player','readwrite'),store=tx.objectStore('player'),q=store.get('current');
      q.onsuccess=()=>{if(q.result){tx.abort();return;}store.put(player,'current');};
      tx.onabort=()=>no(tx.error??Error('Expected unused disposable player'));tx.oncomplete=ok;
    });}finally{db.close();}
  },{name:EXPERT_DATABASE,player:fixturePlayer});
  await openHome(tab);await openHome(stale);await album(tab);await album(stale);
  assert.equal(await button(tab,'领取奖励').count(),1);assert.equal(await button(tab,'未达成').count(),19);
  await shot('milestone-available');
  await firstRow(tab).getByRole('button',{name:'领取奖励'}).click();
  await firstRow(tab).getByRole('button',{name:'已领取'}).waitFor();
  assert.ok(await firstRow(tab).getByRole('button',{name:'已领取'}).isDisabled());
  const claimed=await stored();
  assert.deepEqual(claimed.player,fixturePlayer);assert.deepEqual(claimed.inventory,{...fresh.inventory,undo:fresh.inventory.undo+1});
  assert.equal(claimed.milestoneReceipts.length,1);assert.equal(claimed.milestones['domestic-5'].count,5);
  assert.deepEqual(claimed.milestoneReceipts[0].tools,{undo:1});
  const secondMilestoneDialog=await modal(stale).elementHandle();
  await firstRow(stale).getByRole('button',{name:'领取奖励'}).click();
  await stale.waitForFunction(old=>!old.isConnected,secondMilestoneDialog);await secondMilestoneDialog.dispose();
  const staleMilestoneShowsClaimed=await firstRow(stale).getByRole('button',{name:'已领取'}).count()===1;
  assert.ok(staleMilestoneShowsClaimed);assert.ok(await firstRow(stale).getByRole('button',{name:'已领取'}).isDisabled());
  await modal(stale).getByRole('status').filter({hasText:/已领取/}).waitFor();
  await inView(modal(stale).getByRole('status'));await inView(firstRow(stale));await shot('milestone-stale-tab-reconciled',stale);
  assert.deepEqual(await stored(),claimed);
  await openHome(tab);await album(tab);
  assert.ok(await firstRow(tab).getByRole('button',{name:'已领取'}).isDisabled());
  assert.equal(await button(tab,'未达成').count(),19);assert.equal(await button(tab,'领取奖励').count(),0);
  await inView(firstRow(tab));await shot('milestone-claimed');assert.deepEqual(await stored(),claimed);
  await openHome(tab);
  const now=await tab.evaluate(()=>Date.now());
  // Exercise a second actual sign-in button under an explicitly advanced local
  // clock, so a tangible tool grant can be checked separately from day-one cap.
  await tab.clock.setFixedTime(new Date(now+86400000));
  await sign(tab);await modal(tab).getByRole('button',{name:'领取今日签到'}).click();
  await modal(tab).getByText(/累计签到 2 天/).waitFor();
  const day2=await stored();assert.equal(day2.signIn.count,2);assert.equal(day2.signReceipts.length,2);
  assert.equal(day2.inventory.undo,claimed.inventory.undo+1);assert.deepEqual(day2.signReceipts[1].tools,{undo:1});
  assert.deepEqual(day2.ads,{});assert.deepEqual(day2.player,fixturePlayer);assert.deepEqual(errors,[]);
  const report={origin,releaseDigest:pack.integrity.digest,browser:browser.version(),scope:'fresh headless Chrome context, official campaign, Asia/Shanghai',
    fixture:{method:'5 shared-engine proofs + explicit out-of-order test fixture, seeded once into an empty disposable player store; no levels physically played here',category:target,levels:fixture},
    actualUI:{day1Signed:day1.signIn,sameDaySecondTabDuplicateRejected:true,signInDisabledAfterReload:true,initialLockedMilestones:20,
      availableBeforeClaim:1,lockedAfterFixture:19,milestoneId:'domestic-5',repeatClaimSecondTabRejected:true,milestoneDisabledAfterReload:true,staleDailyShowsClaimed,staleMilestoneShowsClaimed,
      retainedFiveCollections:true,day2Clock:'test advances this page local clock by 24h',day2Signed:day2.signIn},
    receipts:{signIn:day2.signReceipts,milestone:day2.milestoneReceipts},undoBalance:[fresh.inventory.undo,claimed.inventory.undo,day2.inventory.undo],
    errors};
  await writeFile(new URL('record.json',out),JSON.stringify(report,null,2)+'\n');
  console.log('PASS: actual daily sign-in, five-animal milestone, stale-tab repeat claims, refresh persistence and next-day test-clock undo grant.');
}finally{await browser.close();}
